"""Simple study lifecycle, with promotion by independent copy."""
from __future__ import annotations
import copy
import json
import shutil
import time
import uuid

from .classifiers import group_path
from .store import atomic_json, read_json


class Workflows:
    def __init__(self, store): self.store = store

    @staticmethod
    def key(project, name): return json.dumps([project, name], ensure_ascii=False, separators=(',', ':'))

    def records(self): return list(copy.deepcopy(self.store.index.get('study_workflows', {})).values())

    def get(self, image):
        project, name = group_path(image)[:2]
        return self.store.index.get('study_workflows', {}).get(self.key(project, name), {})

    def create(self, project, name):
        project, name = str(project).strip(), str(name).strip()
        if not project: raise ValueError('Choose a project for the basic study.')
        if not name or len(name) > 150: raise ValueError('Use a study name of 1–150 characters.')
        with self.store.lock:
            key = self.key(project, name)
            if key in self.store.index.get('study_workflows', {}) or any(group_path(s)[:2] == [project, name] for s in self.store.list()):
                raise ValueError('A study with this name already exists. Choose a new name; Advanced studies cannot become Basic.')
            record = dict(project=project, name=name, mode='basic', created_at=time.time())
            self.store.index.setdefault('study_workflows', {})[key] = record
            self.store.save_index()
            return copy.deepcopy(record)

    def trained(self, image, ref):
        with self.store.lock:
            record = self.get(image)
            if record.get('mode') == 'basic':
                record['model_ref'] = copy.deepcopy(ref)
                record['training_image'] = image['id']
                self.store.save_index()

    def promote(self, project, name, destination):
        destination = str(destination).strip()
        if not destination or len(destination) > 150: raise ValueError('Use an Advanced study name of 1–150 characters.')
        with self.store.lock:
            records = self.store.index.setdefault('study_workflows', {})
            original = records.get(self.key(project, name))
            if not original or original['mode'] != 'basic': raise ValueError('Only Basic studies can be promoted.')
            key = self.key(project, destination)
            if key in records or any(group_path(s)[:2] == [project, destination] for s in self.store.list()):
                raise ValueError('Choose a new name for the Advanced copy.')
            images = [s for s in self.store.list() if group_path(s)[:2] == [project, name]]
            ids = {s['id']: uuid.uuid4().hex for s in images}
            families = {}; folders = []
            index_before = copy.deepcopy(self.store.index)
            def remap(ref):
                if isinstance(ref, dict) and ref.get('follow_latest'):
                    family = ref['family']
                    if family.startswith('legacy-') and family[7:] in ids: family = 'legacy-' + ids[family[7:]]
                    return {**ref, 'family': families.get(family, family)}
                if isinstance(ref, dict) and ref.get('image') in ids: return {**ref, 'image': ids[ref['image']]}
                return ref
            try:
                for image in images:
                    source = self.store.folder(image['id']); target = source.parent / ids[image['id']]
                    folders.append(target); shutil.copytree(source, target)
                    copied = {**image, 'id': ids[image['id']], 'study_group': destination,
                              'copied_from': {'image': image['id'], 'study': name}, 'created_at': time.time()}
                    atomic_json(target / 'study.json', copied)
                    for vid in [*image['versions'], *image.get('deleted_versions', {})]:
                        path = target / 'versions' / vid / 'session.json'; state = read_json(path)
                        if state.get('model_ref'): state['model_ref'] = remap(state['model_ref'])
                        if state.get('classifier_family'):
                            family = state['classifier_family']; new_id = families.setdefault(family['id'], uuid.uuid4().hex)
                            state['classifier_family'] = {**family, 'id': new_id}
                        # Inputs are byte-identical; retain their original file/manifest provenance.
                        for record in state.get('training_images', []):
                            if record['image_id'] in ids:
                                record['copied_from_image'] = record['image_id']; record['image_id'] = ids[record['image_id']]
                        state['copied_from'] = {'image': image['id'], 'version': vid}
                        atomic_json(path, state)
                    self.store.index['studies'][copied['id']] = str(target)
                for field in ('classifier_assignments', 'classifier_assignment_choices', 'classifier_assignment_origins'):
                    mapping = self.store.index.get(field, {})
                    for path, value in list(mapping.items()):
                        scope = json.loads(path)
                        if scope[:2] == [project, name]:
                            scope[1] = destination
                            if len(scope) == 5: scope[4] = ids.get(scope[4], scope[4])
                            mapping[json.dumps(scope, ensure_ascii=False, separators=(',', ':'))] = remap(copy.deepcopy(value))
                records[key] = dict(project=project, name=destination, mode='advanced', copied_from=name,
                                    created_at=time.time(), model_ref=remap(original.get('model_ref')))
                if original.get('imported'):
                    records[key].update(imported=copy.deepcopy(original['imported']), storage_root=original['storage_root'])
                # Family IDs are all known now, including references to models on later images.
                for image in images:
                    for vid in [*image['versions'], *image.get('deleted_versions', {})]:
                        path = self.store.folder(ids[image['id']]) / 'versions' / vid / 'session.json'
                        state = read_json(path)
                        if state.get('model_selection'):
                            state['model_selection'] = remap(state['model_selection']); atomic_json(path, state)
                self.store.save_index()
            except Exception:
                self.store.index = index_before
                for folder in folders: shutil.rmtree(folder, ignore_errors=True)
                raise
            return copy.deepcopy(records[key])
