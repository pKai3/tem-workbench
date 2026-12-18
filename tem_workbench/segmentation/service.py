"""One owned Fiji process, durable jobs and a local scripting bridge."""
from __future__ import annotations
import copy
import hashlib
import json
import os
import re
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import threading
import time
import uuid
import io
import zipfile
import tempfile

import numpy as np
from PIL import Image

from .store import (Store, FEATURES, atomic_json, read_json, settings, signature,
                    safe_file, annotations, digest, membership_key)
from .classifiers import Classifiers, group_path
from .workflows import Workflows
from .archives import Archives, MAX_BYTES
from .output_exports import export_outputs
from .artifacts import Artifacts, MAX_CLASSIFIER_BYTES, ref_key
from .memory import study_estimates, preparation_estimates, application_estimate

BRIDGE = Path(__file__).with_name('bridge.groovy')


def fiji_failure(error, log_path, memory_gb=None):
    """Prefer an explicit JVM memory failure over a later bridge exception.

    Weka worker threads can run out of heap before applyClassifier raises a
    secondary NullPointerException. Scan the complete log in bounded chunks;
    the original exception may precede a long final stack trace.
    """
    marker = re.compile(r'\b(?:java\.lang\.)?OutOfMemoryError\b')
    exhausted = bool(marker.search(error or ''))
    tail = ''
    try:
        with log_path.open(encoding='utf-8', errors='replace') as stream:
            while chunk := stream.read(65536):
                text = tail + chunk
                exhausted = exhausted or bool(marker.search(text))
                tail = text[-3500:]
    except OSError:
        pass
    if exhausted:
        limit = f' This job used a RAM limit of {memory_gb} GB.' if memory_gb is not None else ''
        return ('Fiji ran out of memory.' + limit +
                ' Open Fiji settings → Memory limit (GB), increase the limit if your computer has enough free RAM, then retry.',
                'out_of_memory')
    return error or 'Fiji stopped without completing the job. ' + tail, None


class Segmentation:
    def __init__(self, app):
        self.app = app
        self.store = Store(app.config_path)
        self.workflows = Workflows(self.store)
        self.classifiers = Classifiers(self.store)
        self.archives = Archives(self.store)
        self.artifacts = Artifacts(self.store)
        self.archive_exports = {}
        self.root = Path(app.config_path).with_name('.tem-segmentation-runtime')
        self.lock = threading.RLock()
        self.jobs = {}
        self.process = None
        self.active = None
        self.thread = None
        self.closing = False
        self.prepared = {}
        self.image_sources = {}
        self._pixel_hashes = {}
        self._training_hashes = {}
        if self.root.exists():
            for p in sorted(self.root.glob('*/job.json')):
                job = read_json(p)
                if job['state'] in ('queued', 'running', 'editing'):
                    job.update(state='interrupted', error='Workbench stopped. Completed checkpoints are preserved; retry this job explicitly.')
                    atomic_json(p, job)
                elif job['state'] == 'failed' and not job.get('error_code'):
                    message, code = fiji_failure(job.get('error'), p.with_name('fiji.log'), job.get('runtime', {}).get('memory_gb'))
                    if code:
                        job.update(error=message, error_code=code, stage='Out of memory')
                        atomic_json(p, job)
                self.jobs[job['id']] = job
                self._recover_gui(job)
        self.classifiers.ensure_condition_defaults()

    def _recover_gui(self, job):
        path = self.root / job['id'] / 'output' / 'gui_annotations.json'
        if job.get('action') != 'gui' or not path.exists(): return
        try:
            data = read_json(path)
            if signature(data) != job.get('gui_signature'):
                draft = self.store.draft(job['study'])
                self.store.save_draft(job['study'], {**data, 'revision': draft['revision']})
                job['gui_signature'] = signature(data); self._write(job)
        except (ValueError, OSError, KeyError):
            # Keep the recovery file and make a recoverable error visible.
            job['recovery_note'] = 'Fiji annotations remain in the job folder; automatic recovery could not merge them.'

    def _write(self, job):
        with self.lock:
            atomic_json(self.root / job['id'] / 'job.json', copy.deepcopy(job))

    def configuration(self):
        cfg = {'executable': '', 'memory_gb': 8, 'threads': 2, **self.store.index.get('runtime', {})}
        windows = sys.platform == 'win32'
        saved = cfg['executable']
        if not saved or (windows and Path(saved).suffix.lower() != '.exe'):
            home = Path.home()
            if windows:
                choices = [home / directory / launcher
                           for launcher in ('fiji-windows-x64.exe', 'ImageJ-win64.exe')
                           for directory in ('Fiji', 'Fiji.app')]
                choices += [Path('C:/Fiji') / 'fiji-windows-x64.exe', Path('C:/Fiji.app') / 'ImageJ-win64.exe']
            else:
                choices = [Path('/Applications/Fiji/fiji'), Path('/Applications/Fiji.app/Contents/MacOS/ImageJ-macosx'),
                           home / 'Applications/Fiji/fiji', home / 'Fiji/fiji', Path('/opt/Fiji/fiji')]
            cfg['executable'] = next((str(p) for p in choices if p.is_file()), saved)
        p = Path(cfg['executable'])
        available = p.is_file() and (not windows or p.suffix.lower() == '.exe')
        candidates = [parent / folder for parent in [p.parent, *list(p.parents)[1:4]] for folder in ('plugins', 'jars')]
        jars = [f for folder in candidates if folder.is_dir() for f in folder.glob('Trainable_Segmentation-*.jar')]
        return {**cfg, 'available': available, 'weka_plugin': jars[0].name if jars else None,
                'setup_required': not available or not jars,
                'download_url': 'https://imagej.net/software/fiji/downloads',
                'weka_help_url': 'https://imagej.net/plugins/tws/'}

    def configure(self, body):
        with self.lock:
            if self.active: raise ValueError('Finish the current Fiji session before changing its runtime.')
            executable = Path(str(body.get('executable', '')).strip()).expanduser().resolve()
            if sys.platform == 'win32' and executable.suffix.lower() != '.exe':
                raise ValueError('Choose the Windows Fiji .exe, such as fiji-windows-x64.exe.')
            if not executable.is_file(): raise ValueError('Choose the installed Fiji executable.')
            memory = int(body.get('memory_gb', 8)); threads = int(body.get('threads', 2))
            if not 2 <= memory <= 32 or not 1 <= threads <= 16: raise ValueError('Use 2–32 GB and 1–16 threads.')
            self.store.index['runtime'] = {'executable': str(executable), 'memory_gb': memory, 'threads': threads}
            self.store.save_index()
        return self.configuration()

    def status(self):
        with self.lock:
            deleted = self.store.index.get('deleted_studies', {})
            images = [i for i in self.store.list() if self.workflows.key(*group_path(i)[:2]) not in deleted]
            catalog = [f for f in self.classifiers.catalog() if self.workflows.key(*f['scope']) not in deleted]
            image_status = {s['id']: self.classifiers.image_status(s, catalog) for s in images}
            drafts = {}
            for image in images:
                draft = self.store.draft(image['id'])
                drafts[image['id']] = draft
                image_status[image['id']]['training'] = {
                    **self.classifiers.training_status(image, draft, catalog),
                    'classes': draft['classes'], 'revision': draft['revision'],
                    'settings': draft['settings'],
                    'stroke_signature': signature({k: draft[k] for k in ('classes', 'strokes')}),
                    'strokes': len(draft['strokes']),
                    'counts': [sum(s['class_index'] == c for s in draft['strokes']) for c in range(len(draft['classes']))]}
            runtime = self.configuration()
            workflows = self.workflows.records(catalog)
            return {'runtime': runtime, 'training_memory': study_estimates(workflows, images, drafts, runtime),
                    'application_memory_check': True,
                    'preparation_memory': preparation_estimates(workflows, images, drafts, runtime, catalog),
                    'image_removal': True, 'version_management': True,
                    'saved_version_actions': True, 'duplicate_run_guards': True, 'following_classifiers': True, 'image_details': True,
                    'study_workflows': workflows, 'basic_studies': True, 'guided_training': True, 'basic_training_rows': True, 'training_set_names': True, 'study_grouping': True, 'rebuild_training_sets': True, 'study_archives': True, 'output_archives': True,
                    'phase_groups': True, 'classifier_reuse': True, 'basic_workspace': True, 'study_removal': True, 'deleted_studies': [
                        {**copy.deepcopy(value), 'mode': self.store.index.get('study_workflows', {}).get(key, {}).get('mode', 'advanced')}
                        for key, value in deleted.items()],
                    'studies': [s for s in images if not s.get('removed_from_study_at')],
                    'removed_images': [s for s in images if s.get('removed_from_study_at')],
                    'classifiers': catalog,
                    'assignments': copy.deepcopy(self.store.index.get('classifier_assignments', {})),
                    'assignment_origins': copy.deepcopy(self.store.index.get('classifier_assignment_origins', {})),
                    'image_status': image_status,
                    'jobs': copy.deepcopy(list(self.jobs.values())[-100:]), 'active': self.active,
                    'features': FEATURES}

    def detail(self, sid):
        study = self.store.study(sid)
        with self.lock:
            editing = any(j['study'] == sid and j['action'] == 'gui' and j['state'] in ('queued', 'running', 'editing') for j in self.jobs.values())
            decoding = any(j['study'] == sid and j['action'] == 'decode' and j['state'] in ('queued', 'running') for j in self.jobs.values())
        return {'study': study, 'draft': self.store.draft(sid), 'editing_in_fiji': editing, 'decoding': decoding,
                'versions': [self.store.version(sid, vid)[1] for vid in study['versions']],
                'deleted_versions': [{'id': vid, 'label': self.store.version(sid, vid)[1]['label']}
                                     for vid in study.get('deleted_versions', {})]}

    def delete_version(self, sid, vid):
        with self.lock, self.store.lock:
            ref = {'image': sid, 'version': vid}
            if any(w.get('mode') == 'basic' and w.get('model_ref') == ref for w in self.workflows.records()):
                raise ValueError('This is the Basic study’s current classifier. Train a replacement before deleting it.')
            for path, assigned in self.store.index.get('classifier_assignments', {}).items():
                if self.classifiers.assignment_ref(assigned) == ref:
                    scope = json.loads(path)
                    raise ValueError('This classifier is assigned to ' + ' / '.join(scope[1:4]) +
                                     '. Choose another classifier or inheritance before deleting it.')
            for image in self.store.list():
                for version in image['versions']:
                    _, saved = self.store.version(image['id'], version)
                    if saved.get('model_ref') == ref:
                        raise ValueError('Used by saved version “' + saved['label'] + '” on ' + image['name'] +
                                         '. Delete that result first to remove this classifier version.')
            if any(j['state'] in ('queued', 'running', 'editing') and
                   (j['study'] == sid or j.get('model_ref') == ref) for j in self.jobs.values()):
                raise ValueError('Finish or cancel Fiji work using this image or classifier before deleting the version.')
            return self.store.set_version_deleted(sid, vid, True)

    def restore_deleted_version(self, sid, vid):
        with self.lock, self.store.lock:
            _, state = self.store.version(sid, vid)
            ref = state.get('model_ref')
            if ref and not ref.get('artifact') and ref['version'] not in self.store.study(ref['image'])['versions']:
                raise ValueError('Restore this result’s source classifier version first: ' +
                                 self.store.version(ref['image'], ref['version'])[1]['label'])
            return self.store.set_version_deleted(sid, vid, False)

    def save_draft(self, sid, body):
        if self.detail(sid)['editing_in_fiji']: raise ValueError('Return from Fiji before editing strokes in Workbench.')
        return self.store.save_draft(sid, body)

    def version_draft_state(self, sid, vid):
        study = self.store.active_study(sid)
        if vid not in study['versions']: raise ValueError('Restore this deleted version before using it.')
        folder, state = self.store.version(sid, vid)
        saved = self.version_annotations(sid, vid, folder, state)
        if saved is None: return {'matches': False}
        draft = self.store.draft(sid)
        def content(data):
            # Fiji encodes ROIs, groups them by class and rounds coordinates to float32.
            # None of those serialization changes is a new drawing edit.
            strokes = []
            for stroke in sorted(data['strokes'], key=lambda s: s['id']):
                kind = str(stroke.get('roi_type', 'Freeline')).lower().replace(' ', '').replace('-', '')
                item = {k: stroke[k] for k in ('id', 'class_index')}
                item.update(points=np.asarray(stroke['points'], dtype=np.float32).tolist(),
                            stroke_width=float(np.float32(stroke.get('stroke_width', 1))), roi_type=kind)
                if kind in ('composite', 'shape'): item['encoded_roi'] = stroke.get('encoded_roi')
                strokes.append(item)
            return {'classes': data['classes'], 'strokes': strokes,
                    'settings': settings(data.get('settings') or state['settings'])}
        return {'matches': signature(content(draft)) == signature(content(saved))}

    def version_annotations(self, sid, vid, folder, state):
        if state.get('annotations'): return read_json(safe_file(folder, state['annotations']))
        for job in reversed(list(self.jobs.values())):
            if job['study'] == sid and job.get('parent') == vid and job['action'] == 'decode' and job['state'] == 'complete':
                path = self.root / job['id'] / 'output' / 'annotations.json'
                if path.is_file(): return {**read_json(path), 'settings': state['settings']}
        return None

    def remove_image(self, sid):
        with self.lock:
            for job in self.jobs.values():
                involved = (job['study'] == sid or job.get('model_ref', {}).get('image') == sid
                            or any(i['image_id'] == sid for i in job.get('training_images', [])))
                if involved and job['state'] in ('queued', 'running', 'editing'):
                    raise ValueError('Finish or cancel Fiji jobs using this image before removing it.')
            return self.store.set_removed(sid, True)

    def images(self, body):
        from tem_workbench.storage.folder_paths import source_roots
        listing = self.app.figure_listing({'project': body.get('project')})
        engine_ids = {str(Path(path).resolve()): key for key, path in self.app.engine.files.items()}
        rows, folders = [], set()
        existing = self.store.list()
        roots = [Path(r['path']).expanduser().resolve() for r in source_roots(self.app.engine.sources)]
        for item in listing['images']:
            path = str(Path(item['path']).resolve())
            key = engine_ids.get(path) or 'figure-' + hashlib.sha256(path.encode()).hexdigest()[:24]
            parent = Path(path).parent
            row = {**item, 'id': key, 'parent_folder': str(parent), 'requires_preparation': key not in self.app.engine.files}
            row['study_memberships'] = [dict(id=i['id'], study=i.get('study_group') or 'Ungrouped',
                sample=i.get('sample') or 'Unassigned', condition=i.get('condition') or 'Unspecified',
                project=i['source'].get('project_id') or i['source'].get('source_id') or '',
                removed=bool(i.get('removed_from_study_at'))) for i in existing
                if i['source'].get('path') and str(Path(i['source']['path']).resolve()) == path]
            self.image_sources[key] = row; rows.append(row)
            for folder in [parent, *parent.parents]:
                if not any(folder.is_relative_to(root) for root in roots): break
                folders.add(str(folder))
        return {'images': rows, 'folders': sorted(folders)}

    def folder_plan(self, body):
        """Preview selected project files and proposed grouping without importing pixels."""
        folder = Path(body['folder']).expanduser().resolve()
        listing = self.images(body)
        if str(folder) not in listing['folders']: raise ValueError('Choose a folder from this project.')
        selected = body.get('file_ids')
        if selected is not None and (not isinstance(selected, list) or not selected or len(set(selected)) != len(selected)):
            raise ValueError('Select distinct images for this sample.')
        rows = []
        for item in listing['images']:
            parent = Path(item['path']).parent
            if not parent.is_relative_to(folder) or (not body.get('subfolders', True) and parent != folder): continue
            if selected is not None and item['id'] not in selected: continue
            parts = parent.relative_to(folder).parts
            condition = parts[0] if body.get('conditions_from_folders', True) and parts else body.get('condition', '')
            rows.append({**item, 'condition': condition})
        if selected is not None and set(selected) != {r['id'] for r in rows}:
            raise ValueError('Selected images changed or are outside this folder. Rescan the project.')
        if not rows: raise ValueError('No supported images selected in this folder.')
        if len(rows) > 250: raise ValueError('Import up to 250 images at a time.')
        return {'sample': body.get('sample') or folder.name, 'folder': str(folder), 'images': rows}

    def import_folder_image(self, body):
        """A retry retains completed imports; existing images and their drafts stay untouched."""
        prepared = self.prepared.get(body.get('preparation_token'))
        if not prepared or prepared['file_id'] != body.get('file_id'):
            raise ValueError('Review this source image again before importing.')
        target_path = self.source_path(body['file_id'])
        if digest(target_path) != prepared['inspection']['sha256']:
            raise ValueError('The source changed after preparation. Review its crop again.')
        roi = body.get('roi') or [0, 0, prepared['inspection']['width'], prepared['inspection']['content_height']]
        info = {**self.image_sources.get(body['file_id'], {}), **self.app.engine.file_rows.get(body['file_id'], {})}
        candidate = {'study_group': body.get('study_group'), 'source': {**info, 'path': str(target_path),
                     'roi': roi, 'preparation': {'sha256': prepared['inspection']['sha256']}}}
        # Serialize check/create with all prepared imports; create uses the same reentrant locks.
        with self.app.lock, self.store.lock:
            matches = [image for image in self.store.list() if membership_key(image) == membership_key(candidate)]
            active = next((image for image in matches if not image.get('removed_from_study_at')), None)
            if active: return {'image': active, 'existing': True}
            if matches:
                raise ValueError('This image was removed from the study. Restore it from Removed images.')
            return {'image': self.create(body), 'existing': False}

    def source_path(self, file_id):
        row = self.image_sources.get(file_id)
        path = Path(row['path']) if row else self.app.engine.files.get(file_id)
        if not path or not self.app.engine.allowed_path(path):
            raise ValueError('Choose an image from a configured project.')
        if row:
            from tem_workbench.storage import folder_paths
            from tem_workbench.storage.mode_folders import scope_allows, output_scope_allows
            roots = folder_paths.source_roots(self.app.engine.sources)
            outputs = folder_paths.output_folders(self.app.engine.sources, self.app.config['output_root'])
            if not any(Path(path).resolve().is_relative_to(Path(root['path']).resolve())
                       and scope_allows(Path(path).parent, folder_paths.folder_scope(root, 'figures'))
                       and output_scope_allows(Path(path).parent, outputs, folder_paths.folder_scope(root, 'figures'))
                       for root in roots):
                raise ValueError('This image is excluded by Figures & Segmentation folder settings. Rescan images.')
        return Path(path).resolve()

    def prepare(self, body):
        """Reuse Figures inspection; keep its metadata and source identity for review."""
        from tem_workbench.figures import creator
        file_id = body['file_id']
        with self.app.lock:
            path = self.source_path(file_id)
        inspected = creator.inspect_image(path, dm_reader=self.app.engine.dm_reader)
        scale = inspected.get('pixel_size_nm')
        basis = inspected.get('pixel_size_source')
        if not scale and inspected.get('scale_nm') and inspected.get('bar_px'):
            scale = inspected['scale_nm'] / inspected['bar_px']
            basis = inspected.get('scale_source')
        # Keep a user's existing calibration in preference to a fresh OCR estimate.
        info = None
        try:
            with self.app.lock:
                info = self.app.engine.load(file_id)['info']
        except ValueError:
            pass
        if info:
            if info['image_kind'] != 'real_space': raise ValueError('Choose a real-space image.')
            scale = info['pixel_x_nm']; basis = 'Current Workbench calibration'
        token = uuid.uuid4().hex
        record = dict(file_id=file_id, path=str(path), inspection=inspected)
        preview = creator.original_preview(path, dm_reader=self.app.engine.dm_reader) if body.get('preview', True) else None
        with self.lock:
            self.prepared[token] = record
            while len(self.prepared) > 256: self.prepared.pop(next(iter(self.prepared)))
        return dict(token=token, inspection=inspected, preview=preview,
                    roi=[0, 0, inspected['width'], inspected['content_height']],
                    pixel_size_nm=scale, calibration_basis=basis)

    def create(self, body):
        with self.app.lock:
            file_id = body['file_id']
            token = body.get('preparation_token')
            if token:
                prepared = self.prepared.get(token)
                if not prepared or prepared['file_id'] != file_id:
                    raise ValueError('Review this source image again before creating the study.')
                path = Path(prepared['path'])
                inspected = prepared['inspection']
                if self.source_path(file_id) != path or digest(path) != inspected['sha256']:
                    raise ValueError('The source changed after preparation. Review its crop again.')
                if path.suffix.lower() == '.dm4':
                    arr, _ = self.app.engine.read_dm4(path)
                else:
                    from tem_workbench.storage import raster_images
                    arr = raster_images.read(path)
                info = {**self.image_sources.get(file_id, {}), **self.app.engine.file_rows.get(file_id, {}), 'id': file_id,
                        'name': path.stem, 'path': str(path), 'image_kind': 'real_space',
                        'preparation': {**inspected, 'pipeline': 'Figures inspection',
                                        'calibration_basis': body.get('calibration_basis', 'Reviewed by user')}}
                calibration = body['calibration']
                default_roi = [0, 0, inspected['width'], inspected['content_height']]
            else:
                if file_id not in self.app.engine.files and file_id in self.image_sources:
                    raise ValueError('Enable Figures crop & metadata preparation for this image.')
                image = self.app.engine.load(file_id)
                info = image['info']
                if info['image_kind'] != 'real_space': raise ValueError('Choose a real-space image.')
                arr = image['array']
                calibration = {'pixel_width': info['pixel_x_nm'], 'pixel_height': info['pixel_y_nm'], 'unit': 'nm'}
                default_roi = [0, 0, arr.shape[1], arr.shape[0]]
            if arr.ndim != 2: raise ValueError('Choose a single 2D grayscale image.')
            h, w = arr.shape
            roi = [int(v) for v in body.get('roi', default_roi)]
            if len(roi) != 4: raise ValueError('Enter x, y, width and height for the crop.')
            x, y, cw, ch = roi
            if x < 0 or y < 0 or cw < 2 or ch < 2 or x + cw > w or y + ch > h: raise ValueError('Crop must lie within the source image.')
            if file_id in self.image_sources:
                from tem_workbench.storage.folder_paths import output_folder
                output = output_folder(self.app.engine.sources, self.app.config['output_root'], source_id=info.get('source_id'))
            else: output = self.app.engine.output_for(file_id)
            workflow = self.store.index.get('study_workflows', {}).get(Workflows.key(
                info.get('project_id') or info.get('source_id') or '', body.get('study_group') or 'Ungrouped'), {})
            if workflow.get('imported'): output = workflow['storage_root']
            study = self.store.create(output, body.get('name') or info['name'],
                                     arr[y:y+ch, x:x+cw].copy(), calibration,
                                     {**info, 'roi': roi}, body.get('classes', ['Class 1', 'Class 2']))
            study = self.store.organize(study['id'], body)
            return self.archives.retain_source(study, workflow)

    def import_session(self, body):
        if not self.configuration()['available']:
            raise ValueError('Set the Fiji executable before importing editable strokes.')
        project = body.get('project_id')
        from tem_workbench.storage.folder_paths import output_folder
        output = output_folder(self.app.engine.sources, self.app.config['output_root'], source_id=project)
        workflow = self.store.index.get('study_workflows', {}).get(Workflows.key(project, body.get('study_group') or 'Ungrouped'), {})
        if workflow.get('imported'): output = workflow['storage_root']
        study = self.store.import_checkpoint(output, body['path'], body.get('name', ''), body.get('probabilities') or None, project)
        study = self.store.organize(study['id'], body)
        study = self.archives.retain_source(study, workflow)
        self.submit(study['id'], 'decode', {'version': study['versions'][-1], 'label': 'Import editable strokes'})
        return study

    def _pixel_hash(self, path):
        """Compare specimen pixels independently of TIFF metadata and compression."""
        path = Path(path)
        stat = path.stat()
        key = (str(path), stat.st_mtime_ns, stat.st_size)
        if key not in self._pixel_hashes:
            with Image.open(path) as im: array = np.asarray(im)
            h = hashlib.sha256(str((array.shape, array.dtype.str)).encode())
            h.update(array.tobytes())
            self._pixel_hashes[key] = h.hexdigest()
        return self._pixel_hashes[key]

    def _prediction_identity(self, image_file, model_folder, state):
        return dict(pixels=self._pixel_hash(image_file),
                    classifier=digest(safe_file(model_folder, state['classifier'])),
                    classes=state['classes'], settings=state.get('classifier_settings') or state['settings'])

    @staticmethod
    def _training_input(pixels, data):
        # Stroke IDs, draft revisions and image names do not affect learning.
        strokes = [{k: v for k, v in s.items() if k != 'id'} for s in data['strokes']]
        return dict(pixels=pixels, classes=data['classes'], strokes=strokes)

    @staticmethod
    def _training_key(inputs, cfg):
        return signature({'inputs': sorted(signature(i) for i in inputs), 'settings': cfg})

    def _saved_training_identity(self, folder, state):
        if state.get('training_identity'): return state['training_identity']
        key = str(folder)
        if key not in self._training_hashes:
            inputs = []
            if state.get('training_inputs'):
                with zipfile.ZipFile(safe_file(folder, state['training_inputs'])) as archive:
                    manifest = json.loads(archive.read('manifest.json'))
                    for item in manifest['images']:
                        with Image.open(io.BytesIO(archive.read(item['image']))) as im: array = np.asarray(im)
                        h = hashlib.sha256(str((array.shape, array.dtype.str)).encode()); h.update(array.tobytes())
                        data = json.loads(archive.read(item['annotations']))
                        inputs.append(self._training_input(h.hexdigest(), data))
            elif state.get('model_training_status') == 'matches saved annotations and settings' and state.get('annotations') and state.get('image'):
                data = read_json(safe_file(folder, state['annotations']))
                inputs.append(self._training_input(self._pixel_hash(safe_file(folder, state['image'])), data))
            cfg = state.get('classifier_settings') or state['settings']
            self._training_hashes[key] = self._training_key(inputs, cfg) if inputs else None
        return self._training_hashes[key]

    def _existing_prediction(self, sid, identity):
        for vid in reversed(self.store.study(sid)['versions']):
            folder, state = self.store.version(sid, vid)
            if not state.get('probabilities') or not safe_file(folder, state['probabilities']).is_file(): continue
            saved_identity = state.get('prediction_identity')
            if not saved_identity and state.get('image'):
                model_folder, model = folder, state
                if not model.get('classifier') and state.get('model_ref'):
                    model_folder, model = self.classifiers.resolve(state['model_ref'])
                if model.get('classifier'):
                    saved_identity = self._prediction_identity(safe_file(folder, state['image']), model_folder, model)
            if saved_identity == identity: return vid
        return None

    def _alias_prediction(self, sid, vid, ref, label):
        """Reuse probability bytes while retaining the explicitly selected model provenance."""
        folder, saved = self.store.version(sid, vid)
        if (saved.get('model_ref') or {'image': sid, 'version': vid}) == ref: return vid
        version, stage = self.store.stage(sid)
        try:
            for filename in saved.get('file_sha256', {}):
                shutil.copy2(safe_file(folder, filename), stage / filename)
            state = copy.deepcopy(saved)
            for key in ('classifier_family', 'training_images', 'model_selection'): state.pop(key, None)
            state.update(model_ref=copy.deepcopy(ref), reused_result=vid, action='predict')
            self.store.publish(sid, version, stage, state, label or 'Reused classifier result')
            return version
        except Exception:
            shutil.rmtree(stage, ignore_errors=True)
            raise

    def _prediction_memory(self, study, ref, folder, state, identity, runtime, force):
        model = dict(settings=state.get('classifier_settings') or state.get('settings'),
                     classes=state.get('classes'), model_bytes=self.classifiers.model_bytes(folder, state))
        estimate = application_estimate(study, model, runtime)
        token = signature(dict(study=study['id'], source=study['source'], width=study['width'], height=study['height'],
                               identity=identity, model_ref=ref, model=model, runtime=runtime, force=force))
        return {**estimate, 'fingerprint': token}

    def prediction_memory(self, body):
        """Read-only batch preflight. Reused results do not need more Fiji RAM."""
        items = body.get('items')
        if not isinstance(items, list) or not 1 <= len(items) <= 1000:
            raise ValueError('Choose 1–1000 image/classifier applications.')
        force = body.get('force_rerun') is True
        with self.lock:
            runtime, entries, seen, models = self.configuration(), [], set(), {}
            catalog = self.classifiers.catalog()
            for item in items:
                image = self.store.active_study(item['study'])
                ref = self.classifiers.assignment_ref(item['model_ref'], catalog)
                model_key = signature(ref)
                if model_key not in models: models[model_key] = self.classifiers.resolve(ref)
                folder, state = models[model_key]
                if self.classifiers.scope(ref) != group_path(image)[:2]:
                    raise ValueError('Choose a classifier in this study.')
                key = signature([image['id'], ref])
                if key in seen: continue
                seen.add(key)
                identity = self._prediction_identity(self.store.folder(image['id']) / 'source.tif', folder, state)
                active = any(j['study'] == image['id'] and j['state'] in ('queued', 'running') and
                             (j.get('prediction_identity') == identity or
                              j.get('action') == 'predict' and j.get('model_ref') == ref and not j.get('prediction_identity'))
                             for j in self.jobs.values())
                reused = 'active' if active else 'saved' if not force and self._existing_prediction(image['id'], identity) else None
                entries.append(dict(id=key, study=image['id'], name=image['name'], model_ref=ref,
                                    selection=item['model_ref'], classifier_label=state.get('label', 'Classifier'), reused=reused,
                                    estimate=self._prediction_memory(image, ref, folder, state, identity, runtime, force)))
            return dict(runtime=runtime, entries=entries)

    def submit(self, sid, action, body):
        if action not in ('decode', 'checkpoint', 'train', 'predict', 'gui'): raise ValueError('Unknown segmentation action.')
        runtime = self.configuration()
        if not runtime['available']: raise ValueError('Set the Fiji executable before running this action.')
        with self.lock:
            if self.closing: raise ValueError('Workbench is shutting down.')
            if action == 'gui' and any(j['action'] == 'gui' and j['state'] in ('queued', 'running', 'editing') for j in self.jobs.values()):
                raise ValueError('Only one managed Fiji editor can be open at a time.')
            study = self.store.active_study(sid)
            basic_row = self.workflows.row(study, body['basic_row']) if action == 'train' and body.get('basic_row') else None
            if basic_row and basic_row.get('source') == 'saved':
                raise ValueError('This row uses a saved classifier. Apply it without training.')
            if basic_row and sid != next(iter(basic_row['training_images']), None):
                raise ValueError('Open the first training image for this row before training.')
            draft = self.store.draft(sid)
            if action not in ('decode', 'gui') and self.detail(sid)['editing_in_fiji']:
                raise ValueError('Save and return from Fiji before queuing an experiment.')
            parent = body.get('version') or draft.get('parent_version')
            if parent in study.get('deleted_versions', {}):
                if body.get('version'): raise ValueError('Restore this deleted version before using it.')
                parent = study['versions'][-1] if study['versions'] else None
            session, state = self.store.version(sid, parent) if parent else (None, None)
            saved_gui = action == 'gui' and body.get('use_saved_version') is True
            if saved_gui:
                if not state: raise ValueError('Choose a saved version to open in Fiji.')
                if not self.version_draft_state(sid, parent)['matches']:
                    raise ValueError('Save a new version or restore the selected version before opening it in Fiji.')
            model_session, model_state = session, state
            model_ref = body.get('model_ref') if action == 'predict' else None
            model_selection = copy.deepcopy(model_ref) if isinstance(model_ref, dict) and model_ref.get('follow_latest') else None
            if model_ref:
                model_ref = self.classifiers.assignment_ref(model_ref)
                model_session, model_state = self.classifiers.resolve(model_ref)
                if self.classifiers.scope(model_ref) != group_path(study)[:2]:
                    raise ValueError('Choose a classifier in this study.')
            seen = set()
            while not saved_gui and model_state and not model_state.get('classifier') and model_state.get('parent') not in seen:
                ancestor = model_state.get('parent')
                if not ancestor: break
                seen.add(ancestor)
                model_session, model_state = self.store.version(sid, ancestor)
            if action in ('decode', 'predict') and not (session or model_ref): raise ValueError('Choose a saved checkpoint.')
            training = []
            if action == 'train':
                selected = basic_row['training_images'] if basic_row else body.get('training_images', [sid])
                if not isinstance(selected, list) or not selected or len(selected) > 100 or len(set(selected)) != len(selected):
                    raise ValueError('Select 1–100 distinct training images.')
                for image_id in selected:
                    image = self.store.active_study(image_id)
                    data = copy.deepcopy(self.store.draft(image_id))
                    if group_path(image)[:2] != group_path(study)[:2]:
                        raise ValueError('Training images must belong to the same study.')
                    if self.detail(image_id)['editing_in_fiji'] or self.detail(image_id)['decoding']:
                        raise ValueError('Finish importing or editing the selected training images in Fiji first.')
                    if data['classes'] != draft['classes']:
                        raise ValueError('Training images must use the same class names in the same order: ' + image['name'])
                    if not data['strokes']: raise ValueError('Selected image has no training strokes: ' + image['name'])
                    annotations(data, image['width'], image['height'])
                    training.append((image, data))
                counts = [sum(s['class_index'] == c for _, data in training for s in data['strokes']) for c in range(len(draft['classes']))]
                if not all(counts): raise ValueError('Add at least one stroke to every class before training.')
            cfg = settings(body.get('settings') or draft['settings'])
            if saved_gui: cfg = settings(state['settings'])
            if action == 'train':
                training_identity = self._training_key([
                    self._training_input(self._pixel_hash(self.store.folder(image['id']) / 'source.tif'), data)
                    for image, data in training], cfg)
                for existing in self.jobs.values():
                    if existing.get('training_identity') == training_identity and existing['action'] == 'train' and existing['state'] in ('queued', 'running') and group_path(self.store.study(existing['study']))[:2] == group_path(study)[:2]:
                        if basic_row: self.workflows.link_row(study, basic_row['id'], existing['classifier_family']['id'])
                        return {**copy.deepcopy(existing), 'reused': True, 'reuse_reason': 'active'}
                if body.get('force_retrain') is not True:
                    for family in self.classifiers.catalog():
                        if family.get('artifact'): continue
                        if family['scope'] != group_path(study)[:2]: continue
                        for version in reversed(family['versions']):
                            folder, trained = self.store.version(version['ref']['image'], version['ref']['version'])
                            if self._saved_training_identity(folder, trained) == training_identity:
                                self.workflows.trained(study, version['ref'])
                                if basic_row: self.workflows.link_row(study, basic_row['id'], family['id'])
                                self._queue_training_review(version['ref'], [image['id'] for image, _ in training])
                                return dict(study=version['ref']['image'], action='train', state='complete', version=version['ref']['version'],
                                            model_ref=version['ref'], reused=True, reuse_reason='saved')
            if action == 'predict':
                prediction_state = model_state if model_ref else state
                if not prediction_state.get('classifier'): raise ValueError('Choose a trained classifier.')
                cfg = prediction_state.get('classifier_settings') or prediction_state['settings']
                model_ref = prediction_state.get('model_ref') or model_ref or {'image': sid, 'version': prediction_state['id']}
                identity = self._prediction_identity(self.store.folder(sid) / 'source.tif', model_session, prediction_state)
                for existing in self.jobs.values():
                    if existing['study'] == sid and existing['state'] in ('queued', 'running') and (
                            existing.get('prediction_identity') == identity or
                            existing.get('action') == 'predict' and existing.get('model_ref') == model_ref and not existing.get('prediction_identity')):
                        if model_ref != existing.get('model_ref'):
                            aliases = existing.setdefault('model_aliases', [])
                            if model_ref not in aliases: aliases.append(copy.deepcopy(model_ref)); self._write(existing)
                        return {**copy.deepcopy(existing), 'reused': True, 'reuse_reason': 'active'}
                existing_version = self._existing_prediction(sid, identity)
                if existing_version and body.get('force_rerun') is not True:
                    existing_version = self._alias_prediction(sid, existing_version, model_ref, body.get('label'))
                    return dict(study=sid, action='predict', state='complete', version=existing_version,
                                model_ref=model_ref, reused=True, reuse_reason='saved')
                if body.get('memory_fingerprint'):
                    current = self._prediction_memory(study, model_ref, model_session, prediction_state, identity,
                                                      runtime, body.get('force_rerun') is True)
                    if body['memory_fingerprint'] != current['fingerprint']:
                        raise ValueError('Target image, classifier or Fiji settings changed. Apply again to check the updated RAM estimate.')
            job_id = uuid.uuid4().hex
            jobfolder = self.root / job_id; jobfolder.mkdir(parents=True)
            output = jobfolder / 'output'; output.mkdir()
            frozen = {**draft, 'settings': cfg}
            if saved_gui: frozen = {**self.version_annotations(sid, parent, session, state), 'settings': cfg}
            # Prediction never copies the model's source-image ROIs onto another image.
            if model_ref and frozen['classes'] != model_state['classes']:
                frozen = {**frozen, 'classes': model_state['classes'], 'strokes': []}
            atomic_json(jobfolder / 'annotations.json', frozen)
            request = {'action': action, 'output': str(output), 'image': str(self.store.folder(sid) / 'source.tif'),
                       'calibration': study['calibration'], 'source': study['source'], 'settings': cfg,
                       'threads': runtime['threads'], 'owner_pid': os.getpid(), 'title': study['name'],
                       'training_signature': signature({k: frozen[k] for k in ('classes', 'strokes', 'settings')})}
            if session: request['session'] = str(session)
            if action in ('checkpoint', 'gui') and model_state and model_state.get('classifier'):
                request['model_session'] = str(model_session)
            if action == 'predict':
                request['training_signature'] = prediction_state.get('classifier_training_signature') or prediction_state.get('training_signature')
                if model_ref:
                    request['model_session'] = str(model_session)
                    request['model_ref'] = model_ref
                    request['annotations'] = str(jobfolder / 'annotations.json')
            if action not in ('decode', 'predict'): request['annotations'] = str(jobfolder / 'annotations.json')
            training_records = []
            family = None
            if action == 'train':
                family = ({'id': basic_row.get('classifier_id') or uuid.uuid4().hex, 'name': basic_row['name']}
                          if basic_row else self.classifiers.family(sid, body.get('classifier_id'), body.get('classifier_name')))
                inputs = jobfolder / 'training'; inputs.mkdir()
                for i, (image, data) in enumerate(training):
                    image_file = inputs / f'{i:03d}.tif'
                    shutil.copy2(self.store.folder(image['id']) / 'source.tif', image_file)
                    data = {**data, 'settings': cfg}
                    annotation_file = inputs / f'{i:03d}.json'; atomic_json(annotation_file, data)
                    training_records.append(dict(image_id=image['id'], name=image['name'],
                        group=group_path(image), source=image['source'], calibration=image['calibration'],
                        width=image['width'], height=image['height'], revision=data['revision'],
                        annotation_sha256=digest(annotation_file), image_sha256=digest(image_file),
                        stroke_signature=signature({k: data[k] for k in ('classes', 'strokes')}),
                        stroke_counts=[sum(s['class_index'] == c for s in data['strokes']) for c in range(len(data['classes']))],
                        image=f'{i:03d}.tif', annotations=f'{i:03d}.json'))
                atomic_json(inputs / 'manifest.json', {'images': training_records, 'classes': draft['classes'], 'settings': cfg})
                request['training_signature'] = signature({'images': training_records, 'classes': draft['classes'], 'settings': cfg})
                request['training_inputs'] = [{'image': str(inputs / r['image']), 'annotations': str(inputs / r['annotations'])} for r in training_records]
                with zipfile.ZipFile(output / 'training_inputs.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
                    for path in inputs.iterdir(): archive.write(path, path.name)
            atomic_json(jobfolder / 'request.json', request)
            job = dict(id=job_id, study=sid, action=action, label=body.get('label') or action.title(), parent=parent,
                       state='queued', stage='Queued', created_at=time.time(), settings=cfg,
                       training_signature=request['training_signature'], runtime=runtime, draft_revision=draft['revision'])
            if family: job.update(classifier_family=family, training_images=training_records)
            if basic_row:
                job['basic_row'] = basic_row['id']
                self.workflows.link_row(study, basic_row['id'], family['id'])
            if action == 'train': job.update(training_identity=training_identity, force_retrain=body.get('force_retrain') is True)
            if action == 'predict': job.update(prediction_identity=identity, force_rerun=body.get('force_rerun') is True)
            if action == 'predict' and body.get('purpose') == 'training_review': job['purpose'] = 'training_review'
            if model_ref: job['model_ref'] = copy.deepcopy(model_ref)
            elif action in ('predict', 'checkpoint') and model_state and model_state.get('classifier'):
                job['model_ref'] = model_state.get('model_ref') or {'image': sid, 'version': model_state['id']}
            if model_selection:
                job['model_selection'] = model_selection
                family = next(f for f in self.classifiers.catalog() if f['id'] == model_selection['family'])
                version = next(v for v in family['versions'] if v['ref'] == model_ref)
                job['label'] = family['name'] + ' v' + str(version['number'])
            self.jobs[job_id] = job; self._write(job)
            if self.thread is None or not self.thread.is_alive():
                self.thread = threading.Thread(target=self._work, name='fiji-segmentation', daemon=True); self.thread.start()
            return copy.deepcopy(job)

    def _queue_training_review(self, ref, image_ids):
        """The anchor already has probabilities; all other inputs need review too.

        Use the normal duplicate guard and frozen model reference. This also
        repairs missing review outputs when a saved training job is reused.
        """
        return [self.submit(image_id, 'predict', {'model_ref': ref,
                'purpose': 'training_review', 'label': 'Training review'}) for image_id in image_ids]

    def _work(self):
        while True:
            with self.lock:
                job = next((j for j in self.jobs.values() if j['state'] == 'queued'), None)
                if self.closing or job is None: self.thread = None; return
                self.active = job['id']; job.update(state='running', started_at=time.time()); self._write(job)
            try:
                self._run(job)
            except Exception as exc:
                job.update(state='cancelled' if job.get('cancel') else 'failed',
                           stage='Cancelled' if job.get('cancel') else 'Out of memory' if job.get('error_code') == 'out_of_memory' else 'Failed', error=str(exc))
            finally:
                with self.lock:
                    self._recover_gui(job)
                    job['finished_at'] = time.time(); self._write(job)
                    self.active = None; self.process = None

    def _run(self, job):
        folder = self.root / job['id']; output = folder / 'output'; runtime = job['runtime']
        command = [runtime['executable'], '--allow-multiple', '--mem=' + str(runtime['memory_gb']) + 'g']
        if job['action'] != 'gui': command.append('--headless')
        command += ['--run', str(BRIDGE), 'request=' + json.dumps(str(folder / 'request.json'))]
        options = {'start_new_session': True} if os.name != 'nt' else {'creationflags': subprocess.CREATE_NEW_PROCESS_GROUP}
        with (folder / 'fiji.log').open('w', encoding='utf-8') as log:
            process = subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, **options)
            with self.lock: self.process = process; job['pid'] = process.pid
            while process.poll() is None:
                if (output / 'progress.json').exists():
                    try:
                        progress = read_json(output / 'progress.json'); job['stage'] = progress['stage']
                        if job['action'] == 'gui' and job['stage'].startswith('Editing'): job['state'] = 'editing'
                    except (ValueError, OSError): pass
                self._recover_gui(job)
                self._write(job)
                if job.get('cancel'):
                    self._terminate(process); break
                time.sleep(.3)
            code = process.wait()
        if job.get('cancel'): job.update(state='cancelled', stage='Cancelled'); return
        result = read_json(output / 'result.json') if (output / 'result.json').exists() else {}
        if code != 0 or not result.get('ok'):
            message, error_code = fiji_failure(result.get('error'), folder / 'fiji.log', runtime.get('memory_gb'))
            if error_code:
                job['error_code'] = error_code
            raise ValueError(message)
        if job['action'] == 'decode':
            data = read_json(output / 'annotations.json')
            _, state = self.store.version(job['study'], job['parent']); data['settings'] = state['settings']
            draft = self.store.draft(job['study'])
            if draft['revision'] != job['draft_revision']: raise ValueError('Draft changed during import; decoded strokes remain in the job folder.')
            self.store.save_draft(job['study'], {**data, 'revision': draft['revision'], 'parent_version': job['parent']})
        elif (output / 'session.json').exists():
            state = read_json(output / 'session.json'); study = self.store.study(job['study'])
            if state.get('probabilities'):
                self.store.check_probabilities(output / state['probabilities'], state['classes'], (study['height'], study['width']))
            state['parent'] = job.get('parent'); state['job'] = job['id']; state['action'] = job['action']
            if job.get('classifier_family'):
                state.update(classifier_family=job['classifier_family'], training_images=job['training_images'],
                             training_inputs='training_inputs.zip', model_training_status='matches saved multi-image training snapshots')
                state['training_pixel_counts'] = read_json(output / 'training_counts.json')
            if job.get('model_ref'): state['model_ref'] = job['model_ref']
            if job.get('model_selection'): state['model_selection'] = job['model_selection']
            if job.get('prediction_identity'): state['prediction_identity'] = job['prediction_identity']
            if job.get('force_rerun'): state['force_rerun'] = True
            if job.get('training_identity'): state['training_identity'] = job['training_identity']
            if job.get('force_retrain'): state['force_retrain'] = True
            if job.get('purpose'): state['purpose'] = job['purpose']
            vid, stage = self.store.stage(job['study'])
            try:
                for key in ('image', 'rois', 'annotations', 'classifier', 'training_data', 'probabilities', 'training_inputs'):
                    if state.get(key): shutil.copy2(safe_file(output, state[key]), stage / state[key])
                self.store.publish(job['study'], vid, stage, state, job['label']); job['version'] = vid
                for ref in job.get('model_aliases', []):
                    self._alias_prediction(job['study'], vid, ref, job['label'])
                if job['action'] == 'train': self.workflows.trained(study, {'image': job['study'], 'version': vid})
                draft = self.store.draft(job['study'])
                if job['action'] == 'gui' or draft['revision'] == job['draft_revision']:
                    self.store.save_draft(job['study'], {**draft, 'parent_version': vid})
            except Exception: shutil.rmtree(stage, ignore_errors=True); raise
        self.classifiers.ensure_condition_defaults()
        job['state'] = 'complete'; job['stage'] = 'Complete'
        if job['action'] == 'train' and job.get('version'):
            # Publish the classifier before queuing its review predictions.
            # A review failure must not invalidate the successfully saved model.
            try:
                self._queue_training_review({'image': job['study'], 'version': job['version']},
                                            [i['image_id'] for i in job.get('training_images', [])])
            except (ValueError, OSError) as exc:
                job['review_error'] = 'Classifier saved; training review could not be queued: ' + str(exc)

    @staticmethod
    def _terminate(process):
        if process.poll() is not None: return
        if os.name == 'nt':
            subprocess.run(['taskkill', '/PID', str(process.pid), '/T', '/F'], capture_output=True, check=False)
        else: os.killpg(process.pid, signal.SIGTERM)
        try: process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            if os.name == 'nt': process.kill()
            else: os.killpg(process.pid, signal.SIGKILL)

    def cancel(self, jid):
        with self.lock:
            job = self.jobs[jid]
            if job['state'] == 'queued': job.update(state='cancelled', stage='Cancelled')
            elif job['state'] in ('running', 'editing'): job['cancel'] = True
            self._write(job)
            return copy.deepcopy(job)

    def return_from_fiji(self):
        with self.lock:
            if not self.active or self.jobs[self.active]['action'] != 'gui': raise ValueError('No managed Fiji editor is open.')
            atomic_json(self.root / self.active / 'output' / 'close.json', {'close': True})
            return {'saving': True}

    def export_checkpoint(self, sid, vid):
        folder, state = self.store.version(sid, vid)
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, 'w', zipfile.ZIP_DEFLATED) as archive:
            archive.writestr('session.json', json.dumps(state, indent=2))
            for name in state.get('file_sha256', {}):
                archive.write(safe_file(folder, name), name)
        return stream.getvalue()

    def compare_items(self, items, channel, mode):
        if not isinstance(items, list) or not 2 <= len(items) <= 4:
            raise ValueError('Choose two, three or four results.')
        images = [self.store.active_study(item['image']) for item in items]
        if any(group_path(s)[:2] != group_path(images[0])[:2] for s in images):
            raise ValueError('Choose images from the same study.')
        if mode not in ('same', 'different'): raise ValueError('Choose a comparison mode.')
        if mode == 'same' and len({s['id'] for s in images}) != 1:
            raise ValueError('Same-image comparison requires one image.')
        if mode == 'different' and len({s['id'] for s in images}) != len(items):
            raise ValueError('Choose a different image in every panel.')
        if len({(item['image'], item['version']) for item in items}) != len(items):
            raise ValueError('Choose distinct results for each panel.')
        catalog = self.classifiers.catalog(); entries = []
        compared_models = set()
        for item, image in zip(items, images):
            if item['version'] not in image['versions']: raise ValueError('This result has been deleted.')
            _, saved = self.store.version(item['image'], item['version'])
            ref = saved.get('model_ref') or item
            model_key = saved.get('file_sha256', {}).get(saved.get('classifier')) or ref_key(ref)
            if mode == 'same' and model_key in compared_models:
                raise ValueError('These results use the same classifier on the same image. Choose a different classifier version.')
            compared_models.add(model_key)
            result = self.store.comparison(item['image'], [item['version']], channel)
            model = next(((f, v) for f in catalog for v in f['versions'] if v['ref'] == ref), None)
            label = 'Classifier provenance unavailable'; warning = ''
            if model:
                family, version = model
                label = family['name'].removesuffix(' · saved classifiers') + ' · v' + str(version['number'])
                if version['ref'] != family['versions'][-1]['ref']:
                    warning = 'Older classifier; latest is v' + str(family['versions'][-1]['number'])
            entries.append({**result['versions'][0], 'study': image, 'raw': result['raw'],
                            **self.store.result_provenance(item['image'], item['version'], saved),
                            'model_ref': ref, 'classifier_label': label, 'model_warning': warning})
        return {'entries': entries, 'channel': channel, 'same_image': mode == 'same'}

    def close(self):
        with self.lock:
            self.closing = True
            if self.active:
                job = self.jobs[self.active]
                if job['action'] == 'gui':
                    atomic_json(self.root / self.active / 'output' / 'close.json', {'close': True})
                else: job['cancel'] = True
        if self.thread: self.thread.join(timeout=8)
        if self.process and self.process.poll() is None: self._terminate(self.process)
        for record in self.archive_exports.values(): record['path'].unlink(missing_ok=True)

    def _check_row_idle(self, body):
        if body.get('row') and any(j.get('basic_row') == body['row'] and j['state'] in ('queued', 'running') for j in self.jobs.values()):
            raise ValueError('Finish or cancel training before editing this row.')

    def use_classifier(self, body, imported=None):
        with self.lock, self.store.lock:
            self._check_row_idle(body)
            scope = [body.get('project', ''), body.get('name', '')]
            workflow = self.store.index.get('study_workflows', {}).get(self.workflows.key(*scope))
            if not workflow or workflow.get('mode') != 'basic': raise ValueError('Choose a destination study.')
            if imported is None:
                source_ref = body.get('model_ref')
                source_scope = self.classifiers.scope(source_ref)
                source_workflow = self.store.index.get('study_workflows', {}).get(self.workflows.key(*source_scope), {})
                if source_workflow.get('mode') != 'basic' or self.workflows.key(*source_scope) in self.store.index.get('deleted_studies', {}):
                    raise ValueError('Choose a classifier from an active study.')
                folder, state = self.artifacts.snapshot(source_ref)
            else: folder, state = imported
            before = copy.deepcopy(self.store.index)
            ident, entry, created = self.artifacts.stage(folder, state, scope)
            try:
                self.store.index.setdefault('classifier_artifacts', {})[ident] = entry
                row = self.workflows.update_row(*scope, {**body, 'source': 'saved', 'model_ref': {'artifact': ident}})
                return row
            except Exception:
                self.store.index = before
                if created: shutil.rmtree(entry['folder'], ignore_errors=True)
                raise

    def export_classifier(self, body):
        with self.lock:
            for token, record in list(self.archive_exports.items()):
                if record['expires'] < time.time():
                    record['path'].unlink(missing_ok=True); self.archive_exports.pop(token)
            with tempfile.NamedTemporaryFile(prefix='tem-classifier-', suffix='.zip', delete=False) as temp:
                path = Path(temp.name)
            try: state = self.artifacts.export(body.get('model_ref'), path)
            except Exception:
                path.unlink(missing_ok=True)
                raise
            token = uuid.uuid4().hex
            filename = (re.sub(r'[^\w.-]+', '_', state['label']).strip('._')[:100] or 'classifier') + '.tem-classifier.zip'
            self.archive_exports[token] = dict(path=path, filename=filename, expires=time.time() + 3600)
            return dict(download='/api/segmentation/study-archive?token=' + token, filename=filename)

    def import_classifier_upload(self, stream, size, body):
        if not 0 < size <= MAX_CLASSIFIER_BYTES: raise ValueError('Choose a classifier archive smaller than 1 GB.')
        with tempfile.TemporaryDirectory(prefix='tem-classifier-') as temporary:
            folder = Path(temporary); path = folder / 'upload.zip'
            with path.open('wb') as dst:
                remaining = size
                while remaining:
                    chunk = stream.read(min(1024 * 1024, remaining))
                    if not chunk: raise ValueError('Classifier upload was interrupted.')
                    dst.write(chunk); remaining -= len(chunk)
            state = self.artifacts.unpack(path, folder)
            return self.use_classifier(body, (folder, state))

    def export_study(self, body):
        with self.lock:
            project, name = body.get('project', ''), body.get('name', '')
            ids = {s['id'] for s in self.store.list() if group_path(s)[:2] == [project, name]}
            if any(j['state'] in ('queued', 'running', 'editing') and j['study'] in ids for j in self.jobs.values()):
                raise ValueError('Finish or cancel Fiji work in this study before exporting it.')
            review = body.get('review', {})
            if not isinstance(review, dict) or len(json.dumps(review, allow_nan=False)) > 1000000:
                raise ValueError('Invalid cutoff settings.')
            review = {k: v for k, v in review.items() if k.partition(':')[0] in ids and
                      isinstance(v, (int, float)) and 0 <= v <= 100}
            for token, record in list(self.archive_exports.items()):
                if record['expires'] < time.time():
                    record['path'].unlink(missing_ok=True); self.archive_exports.pop(token)
            with tempfile.NamedTemporaryFile(prefix='tem-study-', suffix='.zip', delete=False) as temp:
                path = Path(temp.name)
            try: manifest = self.archives.export(project, name, path, review)
            except Exception:
                path.unlink(missing_ok=True)
                raise
            token = uuid.uuid4().hex
            self.archive_exports[token] = dict(path=path, filename=name + '.tem-study.zip', expires=time.time() + 3600)
            return dict(download='/api/segmentation/study-archive?token=' + token,
                        filename=name + '.tem-study.zip', warnings=manifest['warnings'])

    def export_outputs(self, body):
        with self.lock:
            for token, record in list(self.archive_exports.items()):
                if record['expires'] < time.time():
                    record['path'].unlink(missing_ok=True); self.archive_exports.pop(token)
            with tempfile.NamedTemporaryFile(prefix='tem-outputs-', suffix='.zip', delete=False) as temp:
                path = Path(temp.name)
            try:
                manifest = export_outputs(self.store, body, path)
            except Exception:
                path.unlink(missing_ok=True)
                raise
            token = uuid.uuid4().hex
            filename = body.get('name', 'Study') + '-' + body['kind'] + '.zip'
            self.archive_exports[token] = dict(path=path, filename=filename, expires=time.time() + 3600)
            return dict(download='/api/segmentation/study-archive?token=' + token,
                        filename=filename, count=len(manifest['results']))

    def archive_download(self, token):
        with self.lock:
            record = self.archive_exports.get(token)
            if not record or record['expires'] < time.time(): raise ValueError('Study download expired. Export it again.')
            return record['path']

    def import_study_upload(self, stream, size, project, name=''):
        if not any(s['id'] == project for s in self.app.engine.sources):
            raise ValueError('Choose an existing destination project.')
        if not 0 < size <= MAX_BYTES: raise ValueError('Choose a study archive smaller than 32 GB.')
        with tempfile.TemporaryDirectory(prefix='tem-import-') as temporary:
            path = Path(temporary) / 'study.zip'
            with path.open('wb') as temp:
                remaining = size
                while remaining:
                    chunk = stream.read(min(1024 * 1024, remaining))
                    if not chunk: raise ValueError('Study upload was interrupted.')
                    temp.write(chunk); remaining -= len(chunk)
            with self.lock:
                try: return self.archives.import_study(path, project, name, basic_only=True)
                except zipfile.BadZipFile as exc: raise ValueError('Choose a valid Workbench study ZIP.') from exc

    def api(self, action, body):
        if action == 'prediction-memory': return self.prediction_memory(body)
        if action == 'export-study': return self.export_study(body)
        if action == 'export-outputs': return self.export_outputs(body)
        if action in ('delete-study', 'restore-study'):
            with self.lock:
                project, name = body.get('project', ''), body.get('name', '')
                ids = {i['id'] for i in self.store.list() if group_path(i)[:2] == [project, name]}
                if action == 'delete-study' and any(j['state'] in ('queued', 'running', 'editing') and
                        (j['study'] in ids or j.get('model_ref', {}).get('image') in ids or
                         any(i['image_id'] in ids for i in j.get('training_images', []))) for j in self.jobs.values()):
                    raise ValueError('Finish or cancel Fiji jobs using this study before deleting it.')
                return self.workflows.set_deleted(project, name, action == 'delete-study')
        if action == 'create-basic-study': return self.workflows.create(body.get('project', ''), body.get('name', ''))
        if action == 'study-grouping': return self.workflows.update_grouping(body.get('project', ''), body.get('name', ''), body)
        if action == 'study-phase-group':
            return self.workflows.update_phase_group(body.get('project', ''), body.get('name', ''), body)
        if action == 'phase-group-summary':
            return self.workflows.phase_group_summary(body['study'], body['version'], body['group_id'], body.get('cutoffs'), body.get('revision'))
        if action == 'rebuild-training-sets':
            with self.lock:
                project, name = body.get('project', ''), body.get('name', '')
                ids = {i['id'] for i in self.store.list() if group_path(i)[:2] == [project, name]}
                if any(j['state'] in ('queued', 'running', 'editing') and
                        (j.get('study') in ids or j.get('model_ref', {}).get('image') in ids or
                         any(i['image_id'] in ids for i in j.get('training_images', []))) for j in self.jobs.values()):
                    raise ValueError('Finish or cancel Fiji jobs using this study before rebuilding its training sets.')
                return self.workflows.rebuild_rows(project, name, body)
        if action == 'use-classifier': return self.use_classifier(body)
        if action == 'export-classifier': return self.export_classifier(body)
        if action == 'basic-row':
            with self.lock:
                if body.get('row') and any(j.get('basic_row') == body['row'] and j['state'] in ('queued', 'running') for j in self.jobs.values()):
                    raise ValueError('Finish or cancel training before editing this row.')
                return self.workflows.update_row(body.get('project', ''), body.get('name', ''), body)
        if action == 'promote-basic-study':
            with self.lock:
                if any(j['state'] in ('queued', 'running', 'editing') for j in self.jobs.values()):
                    raise ValueError('Finish Fiji work before making an Advanced copy.')
                return self.workflows.promote(body['project'], body['name'], body['destination'])
        sid = body.get('study')
        if action == 'detect':
            with self.lock:
                if not self.configuration()['available']:
                    self.store.index.setdefault('runtime', {}).pop('executable', None)
                    self.store.save_index()
            return self.configuration()
        if action == 'configure': return self.configure(body)
        if action == 'organize':
            image = self.store.organize(sid, body)
            self.classifiers.ensure_condition_defaults()
            return image
        if action == 'remove-image': return self.remove_image(sid)
        if action == 'restore-image':
            image = self.store.set_removed(sid, False)
            self.classifiers.ensure_condition_defaults()
            return image
        if action == 'assign': return self.classifiers.assign(sid, body['level'], body.get('model_ref'))
        if action == 'rename-version': return self.store.rename_version(sid, body['version'], body['label'])
        if action == 'delete-version': return self.delete_version(sid, body['version'])
        if action == 'restore-deleted-version': return self.restore_deleted_version(sid, body['version'])
        if action == 'images': return self.images(body)
        if action == 'folder-plan': return self.folder_plan(body)
        if action == 'folder-import': return self.import_folder_image(body)
        if action == 'prepare': return self.prepare(body)
        if action == 'create': return self.create(body)
        if action == 'import': return self.import_session(body)
        if action == 'draft': return self.save_draft(sid, body['draft'])
        if action == 'version-draft-state': return self.version_draft_state(sid, body['version'])
        if action == 'run': return self.submit(sid, body['action'], body)
        if action == 'cancel': return self.cancel(body['job'])
        if action == 'return': return self.return_from_fiji()
        if action == 'restore':
            if self.detail(sid)['editing_in_fiji']: raise ValueError('Return from Fiji first.')
            folder, state = self.store.version(sid, body['version'])
            if not state.get('annotations'): return self.submit(sid, 'decode', {'version': body['version']})
            draft = self.store.draft(sid)
            data = read_json(folder / state['annotations'])
            return self.store.save_draft(sid, {**data, 'revision': draft['revision'], 'parent_version': body['version']})
        if action == 'compare': return self.store.comparison(sid, body['versions'], body['channel'])
        if action == 'compare-items': return self.compare_items(body['items'], body['channel'], body['mode'])
        if action == 'result': return self.store.result(sid, body['version'])
        if action == 'output-summary': return self.store.output_summary(sid, body['version'])
        raise ValueError('Unknown segmentation request.')
