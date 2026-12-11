"""Classifier versions and explicit, pinned assignments over image groups."""
from __future__ import annotations

import copy
import json
import uuid

from .store import digest, safe_file


def group_path(image):
    source = image.get('source', {})
    return [source.get('project_id') or source.get('source_id') or '',
            image.get('study_group') or 'Ungrouped', image.get('sample') or 'Unassigned',
            image.get('condition', image.get('field_label', '')) or 'Unspecified']


class Classifiers:
    def __init__(self, store):
        self.store = store

    def catalog(self):
        families = {}
        for image in self.store.list():
            for vid in image['versions']:
                folder, state = self.store.version(image['id'], vid)
                if not state.get('classifier') or state.get('model_ref'):
                    continue
                family = state.get('classifier_family') or {
                    'id': 'legacy-' + image['id'], 'name': image['name'] + ' · saved classifiers'}
                entry = families.setdefault(family['id'], {**family, 'scope': group_path(image)[:2], 'versions': []})
                entry['versions'].append(dict(
                    ref={'image': image['id'], 'version': vid}, label=state['label'],
                    saved_at=state['saved_at'], classes=state['classes'],
                    settings=state.get('classifier_settings') or state['settings'],
                    training_images=state.get('training_images', []),
                    provenance=state.get('model_training_status', 'Training provenance unknown'),
                    sha256=state.get('file_sha256', {}).get(state['classifier']),
                    legacy_image=image['id'] if not state.get('training_images') else None))
        for family in families.values():
            family['versions'].sort(key=lambda v: v['saved_at'])
        return list(families.values())

    def resolve(self, ref):
        if not isinstance(ref, dict): raise ValueError('Choose a saved classifier version.')
        folder, state = self.store.version(ref.get('image'), ref.get('version'))
        if not state.get('classifier'): raise ValueError('This version has no classifier.')
        expected = state.get('file_sha256', {}).get(state['classifier'])
        if expected and digest(safe_file(folder, state['classifier'])) != expected:
            raise ValueError('Saved classifier checksum mismatch.')
        return folder, state

    @staticmethod
    def key(path): return json.dumps(path, ensure_ascii=False, separators=(',', ':'))

    def effective(self, image, assignments=None):
        assignments = self.store.index.get('classifier_assignments', {}) if assignments is None else assignments
        path = group_path(image)
        for level, scope in [('image', [*path, image['id']]), ('condition', path),
                             ('sample', path[:3]), ('study', path[:2])]:
            ref = assignments.get(self.key(scope))
            if ref: return {'level': level, 'ref': copy.deepcopy(ref)}
        return None

    def assign(self, sid, level, ref):
        image = self.store.active_study(sid)
        lengths = {'study': 2, 'sample': 3, 'condition': 4, 'image': 5}
        if level not in lengths: raise ValueError('Choose Study, Sample, Condition or Image override.')
        path = [*group_path(image), sid][:lengths[level]]
        if ref:
            self.resolve(ref)
            source = self.store.study(ref['image'])
            if group_path(source)[:2] != group_path(image)[:2]:
                raise ValueError('Choose a classifier from this study.')
            ref = {'image': ref['image'], 'version': ref['version']}
        with self.store.lock:
            assignments = self.store.index.setdefault('classifier_assignments', {})
            if ref: assignments[self.key(path)] = ref
            else: assignments.pop(self.key(path), None)
            self.store.save_index()
        return self.effective(image)

    def family(self, sid, family_id=None, name=''):
        image = self.store.study(sid)
        if family_id:
            family = next((f for f in self.catalog() if f['id'] == family_id), None)
            if not family or family['scope'] != group_path(image)[:2]:
                raise ValueError('Choose a classifier in this study.')
            return {k: family[k] for k in ('id', 'name')}
        name = str(name or image['name'] + ' classifier').strip()
        if not name or len(name) > 150: raise ValueError('Use a classifier name of 1–150 characters.')
        return {'id': uuid.uuid4().hex, 'name': name}

    def image_status(self, image):
        assigned = self.effective(image)
        predictions = []
        for vid in image['versions']:
            _, state = self.store.version(image['id'], vid)
            if state.get('probabilities'):
                predictions.append({'version': vid, 'model_ref': state.get('model_ref') or
                                    {'image': image['id'], 'version': vid}, 'label': state['label']})
        latest = predictions[-1] if predictions else None
        return {'assignment': assigned, 'latest_prediction': latest,
                'prediction_needed': bool(assigned and (not latest or latest['model_ref'] != assigned['ref'])),
                'predictions': predictions}
