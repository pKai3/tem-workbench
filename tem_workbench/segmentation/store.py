"""Immutable checkpoints, editable annotation drafts and exact probability exports."""
from __future__ import annotations

import base64
import copy
import hashlib
import io
import json
import math
import os
from pathlib import Path
import shutil
import threading
import time
import uuid
import zipfile

import numpy as np
from PIL import Image, TiffImagePlugin

FEATURES = ('Gaussian_blur', 'Sobel_filter', 'Hessian', 'Difference_of_gaussians',
            'Membrane_projections', 'Variance', 'Mean', 'Minimum', 'Maximum', 'Median',
            'Laplacian', 'Structure', 'Entropy', 'Neighbors')
DEFAULT_SETTINGS = dict(enabled_features=list(FEATURES[:5]), minimum_sigma=1., maximum_sigma=8.,
                        membrane_thickness=3, membrane_patch=19, class_balance=True,
                        trees=200, random_features=2, seed=42)


def digest(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''): h.update(chunk)
    return h.hexdigest()


def atomic_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + '.' + uuid.uuid4().hex + '.tmp')
    try:
        with temp.open('w', encoding='utf-8') as f:
            json.dump(value, f, ensure_ascii=False, allow_nan=False, indent=2)
            f.flush(); os.fsync(f.fileno())
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def read_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def signature(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'),
                                     allow_nan=False).encode()).hexdigest()


def safe_file(folder, name):
    if not isinstance(name, str) or Path(name).name != name or name in ('', '.', '..'):
        raise ValueError('Invalid checkpoint filename.')
    target = Path(folder) / name
    if target.is_symlink(): raise ValueError('Checkpoint files cannot be symbolic links.')
    return target


def settings(value):
    result = copy.deepcopy(DEFAULT_SETTINGS)
    result.update({k: v for k, v in (value or {}).items() if k in result})
    if not result['enabled_features'] or any(f not in FEATURES for f in result['enabled_features']):
        raise ValueError('Choose supported training features.')
    result['enabled_features'] = list(dict.fromkeys(result['enabled_features']))
    for key, lo, hi in [('minimum_sigma', .5, 32), ('maximum_sigma', .5, 64)]:
        result[key] = float(result[key])
        if not math.isfinite(result[key]) or not lo <= result[key] <= hi:
            raise ValueError('Filter scales must be between 0.5 and 64 pixels.')
    if result['minimum_sigma'] > result['maximum_sigma']: raise ValueError('Minimum sigma exceeds maximum.')
    for key, lo, hi in [('trees', 1, 2000), ('random_features', 0, 128), ('seed', -2147483648, 2147483647),
                        ('membrane_thickness', 1, 64), ('membrane_patch', 3, 99)]:
        n = int(result[key])
        if n != float(result[key]) or not lo <= n <= hi: raise ValueError('Invalid ' + key.replace('_', ' ') + '.')
        result[key] = n
    if result['membrane_patch'] % 2 != 1: raise ValueError('Membrane patch size must be odd.')
    result['class_balance'] = bool(result['class_balance'])
    return result


def annotations(value, width, height):
    classes = value.get('classes', [])
    if not 2 <= len(classes) <= 16 or any(not isinstance(c, str) or not c.strip() or len(c) > 80 for c in classes):
        raise ValueError('Use 2–16 named classes.')
    if len(set(classes)) != len(classes): raise ValueError('Class names must be unique.')
    strokes = value.get('strokes', [])
    if len(strokes) > 20000: raise ValueError('Too many training strokes.')
    total = 0
    seen = set()
    for stroke in strokes:
        if not isinstance(stroke.get('id'), str) or stroke['id'] in seen: raise ValueError('Stroke IDs must be unique.')
        seen.add(stroke['id'])
        c = stroke.get('class_index')
        if not isinstance(c, int) or not 0 <= c < len(classes): raise ValueError('Invalid stroke class.')
        points = stroke.get('points', [])
        if not 2 <= len(points) <= 200000: raise ValueError('A stroke needs at least two points.')
        total += len(points)
        if total > 1000000: raise ValueError('Too many stroke points.')
        for point in points:
            if len(point) != 2 or any(not math.isfinite(float(p)) for p in point): raise ValueError('Invalid stroke coordinates.')
            if not 0 <= point[0] <= width or not 0 <= point[1] <= height: raise ValueError('Stroke lies outside the image.')
        sw = float(stroke.get('stroke_width', 1))
        if not 0 <= sw <= 128: raise ValueError('Stroke width must be 0–128 pixels.')
        if stroke.get('encoded_roi'):
            raw = base64.b64decode(stroke['encoded_roi'], validate=True)
            if len(raw) > 4000000 or raw[:4] != b'Iout': raise ValueError('Invalid ImageJ ROI data.')
    return {'classes': classes, 'strokes': strokes}


def png_bytes(array):
    out = io.BytesIO(); Image.fromarray(array).save(out, format='PNG'); return out.getvalue()


def display_pixels(array):
    if array.dtype == np.uint8: return array
    if not np.isfinite(array).all(): raise ValueError('Image contains non-finite pixels.')
    lo, hi = np.percentile(array, [0.1, 99.9])
    if hi <= lo: hi = lo + 1
    return np.clip((array.astype(float) - lo) * 255 / (hi - lo), 0, 255).astype(np.uint8)


def validate_calibration(value):
    result = {k: float(value[k]) for k in ('pixel_width', 'pixel_height')}
    if any(not math.isfinite(v) or v <= 0 for v in result.values()):
        raise ValueError('Pixel calibration must be finite and positive.')
    unit = str(value.get('unit', 'pixel')).replace(r'\u00B5', 'µ').replace(r'\u00b5', 'µ')
    result['unit'] = 'um' if unit in ('µm', 'μm') else unit
    if not result['unit'] or any(c in result['unit'] for c in '\r\n'):
        raise ValueError('Invalid calibration unit.')
    return result


def membership_key(image):
    """Editable labels/calibration do not make another copy of the same specimen."""
    source = image.get('source', {})
    path, roi = source.get('path'), source.get('roi')
    checksum = source.get('preparation', {}).get('sha256') or source.get('specimen_sha256')
    if not path or not roi or not checksum:
        return image.get('id')  # Missing provenance must not collapse unrelated images.
    return signature([source.get('project_id') or source.get('source_id') or '',
                      image.get('study_group') or 'Ungrouped', str(Path(path).expanduser().resolve()), roi, checksum])


class Store:
    def __init__(self, config_path):
        self.path = Path(config_path).with_name('.tem-segmentation.json')
        self.lock = threading.RLock()
        self.index = read_json(self.path) if self.path.exists() else {'schema': 1, 'studies': {}, 'runtime': {}}

    def save_index(self): atomic_json(self.path, self.index)

    def folder(self, study_id):
        try: return Path(self.index['studies'][study_id])
        except KeyError: raise ValueError('Unknown segmentation study.') from None

    def study(self, study_id): return read_json(self.folder(study_id) / 'study.json')

    def active_study(self, study_id):
        image = self.study(study_id)
        source = image.get('source', {})
        scope = [source.get('project_id') or source.get('source_id') or '', image.get('study_group') or 'Ungrouped']
        if json.dumps(scope, ensure_ascii=False, separators=(',', ':')) in self.index.get('deleted_studies', {}):
            raise ValueError('Restore this study from Deleted studies before editing or running it.')
        if image.get('removed_from_study_at'):
            raise ValueError('Restore this image from Removed images before editing or running it.')
        return image

    def set_removed(self, study_id, removed):
        """Hide/restore membership without deleting pixels, drafts or model checkpoints."""
        with self.lock:
            image = self.study(study_id)
            if removed: image.setdefault('removed_from_study_at', time.time())
            else:
                identity = membership_key(image)
                if any(other['id'] != study_id and not other.get('removed_from_study_at')
                       and membership_key(other) == identity for other in self.list()):
                    raise ValueError('This image is already in the study. Its removed copies remain saved.')
                image.pop('removed_from_study_at', None)
            atomic_json(self.folder(study_id) / 'study.json', image)
            return image

    def organize(self, study_id, value):
        """Label image groups while retaining independent pixels, strokes and results."""
        with self.lock:
            study = self.active_study(study_id)
            for key in ('study_group', 'sample', 'condition', 'field_label'):
                if key in value:
                    if not isinstance(value[key], str) or len(value[key]) > 150:
                        raise ValueError('Study, sample, condition and image labels must be text of at most 150 characters.')
                    study[key] = value[key].strip()
            if 'calibration' in value: study['calibration'] = validate_calibration(value['calibration'])
            if 'metadata_review' in value:
                review = value['metadata_review']
                if not isinstance(review, dict) or len(json.dumps(review, allow_nan=False)) > 100000:
                    raise ValueError('Invalid image metadata review.')
                allowed = ('metadata', 'scale_nm', 'bar_px', 'scale_source', 'calibration_basis',
                           'footer_ocr_text', 'footer_ocr_raw_text', 'scale_ocr_text', 'inspection_version',
                           'ocr_available', 'ocr_status', 'ocr_error')
                study['metadata_review'] = {k: copy.deepcopy(review[k]) for k in allowed if k in review}
            atomic_json(self.folder(study_id) / 'study.json', study)
            return study

    def version(self, study_id, version_id):
        study = self.study(study_id)
        if version_id not in study['versions'] and version_id not in study.get('deleted_versions', {}):
            raise ValueError('Unknown checkpoint.')
        folder = self.folder(study_id) / 'versions' / version_id
        state = read_json(folder / 'session.json')
        state['label'] = study.get('version_names', {}).get(version_id, state['label'])
        return folder, state

    def rename_version(self, sid, vid, label):
        if not isinstance(label, str) or not label.strip() or len(label.strip()) > 150:
            raise ValueError('Use a version name of 1–150 characters.')
        with self.lock:
            image = self.active_study(sid)
            if vid not in image['versions']: raise ValueError('Choose a saved version.')
            image.setdefault('version_names', {})[vid] = label.strip()
            atomic_json(self.folder(sid) / 'study.json', image)
        return self.version(sid, vid)[1]

    def set_version_deleted(self, sid, vid, deleted):
        """Change history membership only; all version artifacts remain recoverable."""
        with self.lock:
            image = self.active_study(sid)
            self.version(sid, vid)
            removed = image.setdefault('deleted_versions', {})
            if deleted:
                if vid not in image['versions']: raise ValueError('This version is already deleted.')
                image['versions'].remove(vid); removed[vid] = time.time()
            else:
                if vid not in removed: raise ValueError('This version is not deleted.')
                removed.pop(vid); image['versions'].append(vid)
                image['versions'].sort(key=lambda v: self.version(sid, v)[1]['saved_at'])
            atomic_json(self.folder(sid) / 'study.json', image)
        return image

    def list(self):
        out = []
        for sid in self.index['studies']:
            try:
                image = self.study(sid)
                out.append({**image, 'membership_key': membership_key(image)})
            except OSError: pass
        return out

    def create(self, output, name, array, calibration, source, classes):
        if array.ndim != 2 or min(array.shape) < 2: raise ValueError('Choose a single 2D grayscale image.')
        if array.size > 100_000_000: raise ValueError('Image exceeds the 100 megapixel limit.')
        annotations({'classes': classes, 'strokes': []}, array.shape[1], array.shape[0])
        calibration = validate_calibration(calibration)
        sid = uuid.uuid4().hex
        folder = Path(output) / 'segmentation' / sid
        folder.mkdir(parents=True)
        Image.fromarray(array).save(folder / 'source.tif')
        (folder / 'source.png').write_bytes(png_bytes(display_pixels(array)))
        study = dict(id=sid, name=str(name)[:150], source={**source, 'specimen_sha256': digest(folder / 'source.tif')}, calibration=calibration,
                     width=array.shape[1], height=array.shape[0], versions=[], created_at=time.time())
        atomic_json(folder / 'study.json', study)
        atomic_json(folder / 'draft.json', dict(classes=classes, strokes=[], settings=settings({}), revision=0))
        with self.lock:
            self.index['studies'][sid] = str(folder); self.save_index()
        return study

    def draft(self, sid): return read_json(self.folder(sid) / 'draft.json')

    def save_draft(self, sid, value):
        with self.lock:
            old = self.draft(sid)
            if value.get('revision') != old['revision']:
                raise ValueError('Annotations changed in another editor. Reload this study before saving.')
            s = self.active_study(sid)
            result = {**annotations(value, s['width'], s['height']), 'settings': settings(value.get('settings')),
                      'revision': old['revision'] + 1, 'saved_at': time.time()}
            parent = value.get('parent_version', old.get('parent_version'))
            if parent is not None:
                self.version(sid, parent)
                result['parent_version'] = parent
            atomic_json(self.folder(sid) / 'draft.json', result)
            return result

    def stage(self, sid):
        vid = uuid.uuid4().hex
        folder = self.folder(sid) / 'versions' / ('.pending-' + vid)
        folder.mkdir(parents=True)
        return vid, folder

    def publish(self, sid, vid, stage, state, label):
        with self.lock:
            state = dict(state, schema='workbench-weka-session-v1', id=vid, label=str(label)[:150], saved_at=time.time())
            state['file_sha256'] = {f.name: digest(f) for f in Path(stage).iterdir() if f.is_file() and f.name != 'session.json'}
            atomic_json(Path(stage) / 'session.json', state)
            destination = self.folder(sid) / 'versions' / vid
            os.replace(stage, destination)
            study = self.study(sid); study['versions'].append(vid)
            atomic_json(self.folder(sid) / 'study.json', study)
            return state

    def import_checkpoint(self, output, path, name='', probability_path=None, project_id=None):
        source = Path(path).expanduser().resolve()
        state = read_json(source / 'session.json')
        for key in ('image', 'rois'):
            f = safe_file(source, state[key])
            if not f.is_file(): raise ValueError('Checkpoint is missing ' + key + '.')
        expected = {state['rois']: state.get('training_rois_sha256'), state.get('classifier'): state.get('classifier_sha256')}
        expected.update(state.get('file_sha256', {}))
        for filename, sha in expected.items():
            if filename and sha and digest(safe_file(source, filename)) != sha:
                raise ValueError('Checkpoint checksum mismatch: ' + filename)
        with Image.open(safe_file(source, state['image'])) as im:
            if getattr(im, 'n_frames', 1) != 1: raise ValueError('Only single-plane training images are supported.')
            array = np.array(im)
        cal = state.get('calibration') or {'pixel_width': state.get('calibration_um_per_pixel', 1),
                                         'pixel_height': state.get('calibration_um_per_pixel', 1), 'unit': 'um'}
        # Legacy checkpoints use ImageJ TIFF calibration. Never infer a scale from a filename.
        if not state.get('calibration') and not state.get('calibration_um_per_pixel'):
            with Image.open(safe_file(source, state['image'])) as im:
                desc = str(im.tag_v2.get(270, ''))
                units = dict(line.split('=', 1) for line in desc.splitlines() if '=' in line)
                cal = {'pixel_width': 1 / float(im.tag_v2.get(282, 1)),
                       'pixel_height': 1 / float(im.tag_v2.get(283, 1)), 'unit': units.get('unit', 'pixel')}
        cal = validate_calibration(cal)
        classes = state['classes']
        source_meta = state.get('source') if isinstance(state.get('source'), dict) else {}
        source_name = source_meta.get('name', source.name) if source_meta else state.get('source', source.name)
        study = self.create(output, name or source_name, array, cal,
                            {**source_meta, 'name': source_name, 'source_sha256': state.get('source_sha256', source_meta.get('source_sha256')),
                             'image_sha256': digest(safe_file(source, state['image'])),
                             'roi': state.get('specimen_roi', source_meta.get('roi', [0, 0, array.shape[1], array.shape[0]])), 'project_id': project_id}, classes)
        sid = study['id']; vid, stage = self.stage(sid)
        try:
            mapped = dict(state)
            for key, filename in [('image', 'training_image.tif'), ('rois', 'training_rois.zip'),
                                  ('classifier', 'classifier.model'), ('training_data', 'training_data.arff'),
                                  ('training_inputs', 'training_inputs.zip'),
                                  ('label_image', 'training_labels.tif'), ('annotations', 'annotations.json')]:
                if state.get(key):
                    shutil.copy2(safe_file(source, state[key]), stage / filename); mapped[key] = filename
            if probability_path:
                shutil.copy2(Path(probability_path).expanduser(), stage / 'probabilities.tif')
                mapped['probabilities'] = 'probabilities.tif'
                self.check_probabilities(stage / 'probabilities.tif', classes, array.shape)
            elif state.get('probabilities'):
                shutil.copy2(safe_file(source, state['probabilities']), stage / 'probabilities.tif')
                mapped['probabilities'] = 'probabilities.tif'
                self.check_probabilities(stage / 'probabilities.tif', classes, array.shape)
            opts = state.get('classifier_options', [])
            derived = {k: opts[opts.index(flag) + 1] for k, flag in [('trees', '-I'), ('random_features', '-K'), ('seed', '-S')] if flag in opts}
            mapped['settings'] = settings({**state, **state.get('settings', {}), **derived})
            mapped['calibration'] = cal
            mapped['source'] = study['source']
            if mapped.get('model_ref'): mapped['imported_model_ref'] = mapped.pop('model_ref')
            if mapped.get('classifier_family'):
                mapped['classifier_family'] = {**mapped['classifier_family'], 'id': uuid.uuid4().hex}
            mapped['model_training_status'] = state.get('model_training_status', 'imported checkpoint')
            self.publish(sid, vid, stage, mapped, 'Imported baseline')
        except Exception:
            shutil.rmtree(stage, ignore_errors=True)
            with self.lock: self.index['studies'].pop(sid); self.save_index()
            shutil.rmtree(self.folder_from_study_output(output, sid), ignore_errors=True)
            raise
        return self.study(sid)

    @staticmethod
    def folder_from_study_output(output, sid): return Path(output) / 'segmentation' / sid

    @staticmethod
    def check_probabilities(path, classes, shape):
        planes = []
        with Image.open(path) as im:
            if im.n_frames != len(classes): raise ValueError('Probability channels do not match the saved class order.')
            for c in range(im.n_frames):
                im.seek(c); a = np.array(im, dtype=np.float32)
                if a.shape != shape or not np.isfinite(a).all() or a.min() < 0 or a.max() > 1:
                    raise ValueError('Invalid probability image.')
                planes.append(a)
        if np.max(np.abs(np.stack(planes).sum(axis=0) - 1)) > 1e-4:
            raise ValueError('Class probabilities do not sum to one.')

    def probability(self, sid, vid, channel):
        folder, state = self.version(sid, vid)
        if channel not in state['classes']: raise ValueError('Choose a class in this checkpoint.')
        if not state.get('probabilities'): raise ValueError('Run prediction for this checkpoint first.')
        with Image.open(safe_file(folder, state['probabilities'])) as im:
            im.seek(state['classes'].index(channel)); return np.array(im, dtype=np.float32)

    def score(self, sid, vid, channel):
        p = self.probability(sid, vid, channel)
        return np.floor(p.astype(np.float64) * 100).astype(np.uint8)

    def comparison(self, sid, vids, channel):
        study = self.study(sid); result = []
        for vid in vids:
            _, state = self.version(sid, vid); scores = self.score(sid, vid, channel)
            hist = np.bincount(scores.ravel(), minlength=101)
            result.append({'id': vid, 'label': state['label'], 'classes': state['classes'], 'settings': state['settings'],
                           **self.result_provenance(sid, vid, state),
                           'stroke_counts': {c: sum(t['class_index'] == i for t in state.get('traces', [])) for i, c in enumerate(state['classes'])},
                           'hist': hist.tolist(), 'score': base64.b64encode(png_bytes(scores)).decode(),
                           'model_sha256': state.get('file_sha256', {}).get('classifier.model'),
                           'training_signature': state.get('training_signature'), 'parent': state.get('parent')})
        return {'study': study, 'channel': channel, 'versions': result,
                'raw': base64.b64encode((self.folder(sid) / 'source.png').read_bytes()).decode()}

    def output_summary(self, sid, vid):
        folder, state = self.version(sid, vid)
        if not state.get('probabilities'): raise ValueError('This version has no saved output.')
        channels = []
        with Image.open(safe_file(folder, state['probabilities'])) as im:
            for index, name in enumerate(state['classes']):
                im.seek(index)
                scores = np.floor(np.array(im, dtype=np.float64) * 100).astype(np.uint8)
                channels.append({'name': name, 'hist': np.bincount(scores.ravel(), minlength=101).tolist()})
        return {**self.result_provenance(sid, vid, state), 'channels': channels}

    def result_provenance(self, sid, vid, state=None):
        """Training membership belongs to the saved model, never the current plan."""
        if state is None: _, state = self.version(sid, vid)
        ref = state.get('model_ref') or {'image': sid, 'version': vid}
        model = state
        if ref.get('artifact'):
            from .artifacts import Artifacts, pixel_digest
            _, model = Artifacts(self).metadata(ref)
            records = model.get('external_training', [])
            path = self.folder(sid) / 'source.tif'
            stat = path.stat(); cache_key = (str(path), stat.st_size, stat.st_mtime_ns)
            if not hasattr(self, '_provenance_pixels'): self._provenance_pixels = {}
            if cache_key not in self._provenance_pixels: self._provenance_pixels[cache_key] = pixel_digest(path)
            pixels = self._provenance_pixels[cache_key]
            known = bool(records)
            matched = any(r.get('image_id') == sid or r.get('pixel_sha256') == pixels for r in records)
            complete = known and all(r.get('pixel_sha256') for r in records)
            return dict(model_ref=ref, model_origin=model['origin'], model_sha256=model['file_sha256']['classifier.model'],
                        training_image_ids=[r['image_id'] for r in records],
                        external_training=records, self_applied=True if matched else False if complete else None,
                        training_membership_known=known)
        if state.get('model_ref'): _, model = self.version(ref['image'], ref['version'])
        inputs = [i['image_id'] for i in model.get('training_images', [])]
        known = bool(inputs)
        if not known and model.get('model_training_status') == 'matches saved annotations and settings':
            inputs = [ref['image']]; known = True
        return {'model_ref': ref, 'training_image_ids': inputs,
                'self_applied': sid in inputs if known else None,
                'training_membership_known': known}

    def result(self, sid, vid):
        """Winner labels use float probabilities; preview scores retain exact integer cutoffs."""
        folder, state = self.version(sid, vid)
        if not state.get('probabilities'): raise ValueError('Run prediction for this checkpoint first.')
        channels, best, labels = [], None, None
        with Image.open(safe_file(folder, state['probabilities'])) as im:
            for index, name in enumerate(state['classes']):
                im.seek(index); probability = np.array(im, dtype=np.float32)
                if best is None:
                    best = probability.copy(); labels = np.zeros(probability.shape, dtype=np.uint8)
                else:
                    selected = probability > best
                    labels[selected] = index; best[selected] = probability[selected]
                scores = np.floor(probability.astype(np.float64) * 100).astype(np.uint8)
                channels.append({'name': name, 'hist': np.bincount(scores.ravel(), minlength=101).tolist(),
                                 'score': base64.b64encode(png_bytes(scores)).decode()})
        return {**self.result_provenance(sid, vid, state), 'id': vid, 'label': state['label'], 'classes': state['classes'], 'channels': channels,
                'labels': base64.b64encode(png_bytes(labels)).decode(),
                'class_counts': np.bincount(labels.ravel(), minlength=len(channels)).tolist()}

    def mask_export(self, sid, vid, channel, cutoff, kind, opacity=.55):
        cutoff = float(cutoff)
        if not math.isfinite(cutoff) or not 0 <= cutoff <= 100: raise ValueError('Cutoff must be between 0 and 100.')
        p = self.probability(sid, vid, channel).astype(np.float64)
        mask = p >= cutoff / 100
        study = self.study(sid); _, state = self.version(sid, vid)
        meta = dict(study=study, version=vid, class_name=channel, cutoff_percent=cutoff,
                    selected_pixels=int(mask.sum()), selected_area_percent=float(mask.mean() * 100),
                    model_sha256=state.get('file_sha256', {}).get('classifier.model'),
                    rule='class_probability >= cutoff_percent / 100', scope='complete specimen ROI')
        meta.update(self.result_provenance(sid, vid, state))
        if kind == 'json': return json.dumps(meta, indent=2).encode(), 'application/json'
        image = Image.fromarray(mask.astype(np.uint8) * 255)
        stream = io.BytesIO()
        if kind == 'tif':
            cal = study['calibration']; tags = TiffImagePlugin.ImageFileDirectory_v2()
            tags[270] = 'ImageJ=1.54p\nunit=' + cal['unit'] + '\nsegmentation=' + json.dumps(meta) + '\n'
            tags[282] = TiffImagePlugin.IFDRational(1 / cal['pixel_width'])
            tags[283] = TiffImagePlugin.IFDRational(1 / cal['pixel_height']); tags[296] = 1
            image.save(stream, format='TIFF', tiffinfo=tags); mime = 'image/tiff'
        elif kind in ('png', 'overlay'):
            if kind == 'overlay':
                if not 0 <= opacity <= 1: raise ValueError('Invalid overlay opacity.')
                gray = np.array(Image.open(self.folder(sid) / 'source.png'))
                rgb = np.repeat(gray[:, :, None], 3, axis=2)
                rgb[mask] = np.rint(rgb[mask] * (1 - opacity) + np.array([0, 189, 140]) * opacity).astype(np.uint8)
                image = Image.fromarray(rgb)
            image.save(stream, format='PNG'); mime = 'image/png'
        else: raise ValueError('Unknown export format.')
        return stream.getvalue(), mime
