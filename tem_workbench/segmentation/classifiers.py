"""Classifier versions with pinned or following assignments over image groups."""
from __future__ import annotations

import copy
import base64
import json
import uuid
import zipfile

from .store import digest, safe_file, read_json, signature
from .artifacts import Artifacts


def group_path(image):
    source = image.get('source', {})
    return [source.get('project_id') or source.get('source_id') or '',
            image.get('study_group') or 'Ungrouped', image.get('sample') or 'Unassigned',
            image.get('condition', image.get('field_label', '')) or 'Unspecified']


class Classifiers:
    def __init__(self, store):
        self.store = store

    @staticmethod
    def model_bytes(folder, state):
        try: return safe_file(folder, state['classifier']).stat().st_size
        except (KeyError, OSError, ValueError): return None

    def catalog(self):
        families = {}
        for image in self.store.list():
            for vid in [*image['versions'], *image.get('deleted_versions', {})]:
                folder, state = self.store.version(image['id'], vid)
                if not state.get('classifier') or state.get('model_ref'):
                    continue
                family = state.get('classifier_family') or {
                    'id': 'legacy-' + image['id'], 'name': image['name'] + ' · saved classifiers'}
                entry = families.setdefault(family['id'], {**family, 'scope': group_path(image)[:2], 'versions': []})
                entry['versions'].append(dict(
                    deleted=vid in image.get('deleted_versions', {}),
                    ref={'image': image['id'], 'version': vid}, label=state['label'],
                    saved_at=state['saved_at'], classes=state['classes'],
                    settings=state.get('classifier_settings') or state['settings'],
                    model_bytes=self.model_bytes(folder, state),
                    training_images=state.get('training_images', []),
                    provenance=state.get('model_training_status', 'Training provenance unknown'),
                    sha256=state.get('file_sha256', {}).get(state['classifier']),
                    legacy_image=image['id'] if not state.get('training_images') else None))
        for family in families.values():
            family['versions'].sort(key=lambda v: v['saved_at'])
            for number, version in enumerate(family['versions'], 1): version['number'] = number
            family['versions'] = [v for v in family['versions'] if not v.pop('deleted')]
        result = [f for f in families.values() if f['versions']]
        for ident, entry in self.store.index.get('classifier_artifacts', {}).items():
            folder = self.store.path.parent / entry['folder']
            if not (folder / 'session.json').is_file() or not (folder / 'classifier.model').is_file(): continue
            state = read_json(folder / 'session.json')
            result.append(dict(id='artifact-' + ident, name=state['label'], scope=entry['scope'],
                artifact=True, origin=state['origin'], versions=[dict(ref={'artifact': ident}, number=1,
                    label=state['label'], saved_at=state['saved_at'], classes=state['classes'], settings=state['settings'],
                    model_bytes=self.model_bytes(folder, state),
                    training_images=[], legacy_image=None, external_training=state.get('external_training', []),
                    origin=state['origin'], provenance=state.get('model_training_status', 'Training provenance unknown'),
                    sha256=state['file_sha256']['classifier.model'])]))
        return result

    def resolve(self, ref):
        if not isinstance(ref, dict): raise ValueError('Choose a saved classifier version.')
        if 'artifact' in ref: return Artifacts(self.store).resolve(ref)
        if ref.get('version') not in self.store.study(ref.get('image'))['versions']:
            raise ValueError('Restore this deleted classifier version before using it.')
        folder, state = self.store.version(ref.get('image'), ref.get('version'))
        if not state.get('classifier'): raise ValueError('This version has no classifier.')
        expected = state.get('file_sha256', {}).get(state['classifier'])
        if expected and digest(safe_file(folder, state['classifier'])) != expected:
            raise ValueError('Saved classifier checksum mismatch.')
        return folder, state

    def scope(self, ref):
        if not isinstance(ref, dict): raise ValueError('Choose a saved classifier.')
        if ref.get('artifact'): return Artifacts(self.store).scope(ref)
        return group_path(self.store.study(ref['image']))[:2]

    @staticmethod
    def key(path): return json.dumps(path, ensure_ascii=False, separators=(',', ':'))

    def assignment_ref(self, selection, catalog=None):
        if not isinstance(selection, dict): raise ValueError('Choose a classifier.')
        if 'follow_latest' in selection:
            if selection['follow_latest'] is not True: raise ValueError('Choose Follow latest or a pinned version.')
            family = next((f for f in (self.catalog() if catalog is None else catalog)
                           if f['id'] == selection.get('family')), None)
            if not family: raise ValueError('This classifier has no available versions.')
            return copy.deepcopy(family['versions'][-1]['ref'])
        if 'artifact' in selection: return {'artifact': selection['artifact']}
        return {'image': selection.get('image'), 'version': selection.get('version')}

    def effective(self, image, assignments=None, catalog=None):
        assignments = self.store.index.get('classifier_assignments', {}) if assignments is None else assignments
        path = group_path(image)
        for level, scope in [('image', [*path, image['id']]), ('condition', path),
                             ('sample', path[:3]), ('study', path[:2])]:
            selection = assignments.get(self.key(scope))
            if selection:
                result = {'level': level, 'ref': self.assignment_ref(selection, catalog)}
                if selection.get('follow_latest'): result['selection'] = copy.deepcopy(selection)
                return result
        return None

    def assign(self, sid, level, ref):
        image = self.store.active_study(sid)
        lengths = {'study': 2, 'sample': 3, 'condition': 4, 'image': 5}
        if level not in lengths: raise ValueError('Choose Study, Sample, Condition or Image override.')
        path = [*group_path(image), sid][:lengths[level]]
        if ref:
            resolved = self.assignment_ref(ref)
            self.resolve(resolved)
            if self.scope(resolved) != group_path(image)[:2]:
                raise ValueError('Choose a classifier from this study.')
            ref = {'family': ref['family'], 'follow_latest': True} if ref.get('follow_latest') else resolved
        with self.store.lock:
            assignments = self.store.index.setdefault('classifier_assignments', {})
            if ref: assignments[self.key(path)] = ref
            else: assignments.pop(self.key(path), None)
            # An explicit "inherit" choice must not be filled again automatically.
            self.store.index.setdefault('classifier_assignment_choices', {})[self.key(path)] = True
            self.store.index.setdefault('classifier_assignment_origins', {}).pop(self.key(path), None)
            self.store.save_index()
        return self.effective(image)

    def ensure_condition_defaults(self):
        """Fill unused conditions once, preserving assignments and explicit inheritance."""
        images = {i['id']: i for i in self.store.list() if not i.get('removed_from_study_at')}
        candidates = sorted((v for f in self.catalog() for v in f['versions']),
                            key=lambda v: v['saved_at'], reverse=True)
        added = []
        with self.store.lock:
            previous = copy.deepcopy(self.store.index)
            assignments = self.store.index.setdefault('classifier_assignments', {})
            choices = self.store.index.get('classifier_assignment_choices', {})
            for model in candidates:
                if model['ref'].get('artifact'): continue
                targets = [i['image_id'] for i in model['training_images']] or [model['legacy_image']]
                source = self.store.study(model['ref']['image'])
                for sid in targets:
                    image = images.get(sid)
                    if not image or group_path(image)[:2] != group_path(source)[:2]: continue
                    path = group_path(image); key = self.key(path)
                    # Parent defaults are deliberate choices too. Image overrides remain independent.
                    if choices.get(key) or any(assignments.get(self.key(path[:n])) for n in (2, 3, 4)): continue
                    try: self.resolve(model['ref'])
                    except (ValueError, OSError, KeyError): continue
                    assignments[key] = copy.deepcopy(model['ref'])
                    self.store.index.setdefault('classifier_assignment_origins', {})[key] = 'automatic'
                    added.append(key)
            if added:
                try: self.store.save_index()
                except Exception:
                    self.store.index = previous
                    raise
        return added

    @staticmethod
    def _saved_strokes_match(folder, state, draft):
        if state.get('classes') != draft['classes']: return False
        if state.get('annotations'):
            saved = read_json(safe_file(folder, state['annotations']))
            return all(saved.get(k) == draft[k] for k in ('classes', 'strokes'))
        # Imported Fiji sessions carry encoded ROIs, rather than annotation JSON.
        traces = state.get('traces', [])
        if not state.get('rois') or len(traces) != len(draft['strokes']): return False
        with zipfile.ZipFile(safe_file(folder, state['rois'])) as rois:
            saved = sorted((t['class_index'], max(1, t.get('stroke_width', 1)), rois.read(t['file'])) for t in traces)
        current = sorted((s['class_index'], max(1, s.get('stroke_width', 1)), base64.b64decode(s.get('encoded_roi', ''))) for s in draft['strokes'])
        return saved == current

    def training_status(self, image, draft, catalog):
        trained = False; associated = False; matched = False
        current_signature = signature({k: draft[k] for k in ('classes', 'strokes')})
        for family in catalog:
            for model in family['versions']:
                inputs = [i for i in model['training_images'] if i['image_id'] == image['id']]
                if inputs:
                    trained = True
                    matched |= any(i.get('stroke_signature') == current_signature for i in inputs)
                    if not matched and any(not i.get('stroke_signature') for i in inputs):
                        folder, state = self.store.version(model['ref']['image'], model['ref']['version'])
                        if state.get('training_inputs'):
                            try:
                                with zipfile.ZipFile(safe_file(folder, state['training_inputs'])) as archive:
                                    for item in inputs:
                                        saved = json.loads(archive.read(item['annotations']))
                                        matched |= all(saved.get(k) == draft[k] for k in ('classes', 'strokes'))
                            except (ValueError, OSError, KeyError, zipfile.BadZipFile): pass
                elif model['legacy_image'] == image['id']:
                    associated = True
                    folder, state = self.store.version(image['id'], model['ref']['version'])
                    verified = state.get('model_training_status') == 'matches saved annotations and settings'
                    trained |= verified
                    # Saved-only checkpoints do not establish that edits were trained.
                    if verified or not state.get('annotations'):
                        try: matched |= self._saved_strokes_match(folder, state, draft)
                        except (ValueError, OSError, KeyError, zipfile.BadZipFile): pass
        return {'trained': trained, 'saved_classifier': associated or trained,
                'pending': bool(draft['strokes']) and not matched}

    def family(self, sid, family_id=None, name=''):
        image = self.store.study(sid)
        if family_id:
            family = next((f for f in self.catalog() if f['id'] == family_id), None)
            if family and family.get('artifact'): raise ValueError('Start a local training set instead of retraining a saved classifier copy.')
            if not family or family['scope'] != group_path(image)[:2]:
                raise ValueError('Choose a classifier in this study.')
            return {k: family[k] for k in ('id', 'name')}
        name = str(name or image['name'] + ' classifier').strip()
        if not name or len(name) > 150: raise ValueError('Use a classifier name of 1–150 characters.')
        return {'id': uuid.uuid4().hex, 'name': name}

    def image_status(self, image, catalog=None):
        assigned = self.effective(image, catalog=catalog)
        predictions = []
        for vid in image['versions']:
            _, state = self.store.version(image['id'], vid)
            if state.get('probabilities'):
                single = [i['image_id'] for i in state.get('training_images', [])] == [image['id']]
                self_trained = not state.get('model_ref') and (single or
                    not state.get('training_images') and state.get('model_training_status') == 'matches saved annotations and settings')
                provenance = self.store.result_provenance(image['id'], vid, state)
                predictions.append({'version': vid, 'model_ref': state.get('model_ref') or
                                    {'image': image['id'], 'version': vid}, 'label': state['label'],
                                    'self_trained': self_trained, 'classes': state['classes'],
                                    **provenance,
                                    'model_sha256': state.get('file_sha256', {}).get(state.get('classifier')) or provenance.get('model_sha256')})
        latest = predictions[-1] if predictions else None
        return {'assignment': assigned, 'latest_prediction': latest,
                'prediction_needed': bool(assigned and (not latest or latest['model_ref'] != assigned['ref'])),
                'predictions': predictions}
