"""Simple study lifecycle, with promotion by independent copy."""
from __future__ import annotations
import copy
import json
import shutil
import time
import uuid

from .classifiers import Classifiers, group_path
from .store import atomic_json, read_json


class Workflows:
    def __init__(self, store): self.store = store

    @staticmethod
    def key(project, name): return json.dumps([project, name], ensure_ascii=False, separators=(',', ':'))

    def records(self, catalog=None):
        deleted = self.store.index.get('deleted_studies', {})
        records = [copy.deepcopy(v) for k, v in self.store.index.get('study_workflows', {}).items() if k not in deleted]
        for record in records:
            if record.get('mode') == 'basic':
                rows = self.rows(record, catalog)
                record['preparation_started'] = 'classifier_rows' in record or bool(rows)
                record['classifier_rows'] = rows
        return records

    def update_phase_group(self, project, name, body):
        """Analysis-only names; never mutate a classifier or its native classes."""
        with self.store.lock:
            key = self.key(project, name)
            record = self.store.index.get('study_workflows', {}).get(key)
            if not record or key in self.store.index.get('deleted_studies', {}):
                raise ValueError('Choose an active study.')
            revision = record.get('phase_groups_revision', 0)
            if body.get('revision') != revision:
                raise ValueError('Phase groups changed in another window. Refresh before editing.')
            groups = copy.deepcopy(record.get('phase_groups', []))
            group = next((g for g in groups if g['id'] == body.get('group_id')), None)
            if body.get('group_id') and group is None:
                raise ValueError('This phase group no longer exists.')
            if body.get('remove'):
                if group is None: raise ValueError('Choose a phase group to remove.')
                groups.remove(group)
            else:
                title, phases = body.get('group_name'), body.get('phases')
                if not isinstance(title, str) or not 1 <= len(title.strip()) <= 80:
                    raise ValueError('Use a phase-group name of 1–80 characters.')
                title = title.strip()
                if any(g['id'] != body.get('group_id') and g['name'].casefold() == title.casefold() for g in groups):
                    raise ValueError('A phase group already has this name.')
                if (not isinstance(phases, list) or not 2 <= len(phases) <= 32
                        or any(not isinstance(p, str) or not p for p in phases) or len(set(phases)) != len(phases)):
                    raise ValueError('Choose at least two distinct source classes.')
                class_sets = []
                for image in self.store.list():
                    if group_path(image)[:2] != [project, name] or image.get('removed_from_study_at'): continue
                    class_sets.append(self.store.draft(image['id'])['classes'])
                    class_sets.extend(self.store.version(image['id'], v)[1]['classes'] for v in image['versions'])
                if not any(set(phases) <= set(classes) for classes in class_sets):
                    raise ValueError('Choose source classes that occur together in this study.')
                if any(title in classes for classes in class_sets):
                    raise ValueError('Use a group name different from the source class names.')
                if group is None:
                    if len(groups) >= 32: raise ValueError('Use at most 32 phase groups per study.')
                    group = dict(id=uuid.uuid4().hex); groups.append(group)
                group.update(name=title, phases=list(phases), combination='union')
            previous = copy.deepcopy(record)
            try:
                record.update(phase_groups=groups, phase_groups_revision=revision + 1)
                self.store.save_index()
            except Exception:
                record.clear(); record.update(previous); raise
            return dict(phase_groups=groups, phase_groups_revision=revision + 1,
                        group_id=None if body.get('remove') else group['id'])

    def phase_group_summary(self, sid, vid, group_id, cutoffs, revision=None):
        """Calculate the union from pixels, not from summed marginal histograms."""
        import math
        import numpy as np
        image = self.store.study(sid)
        with self.store.lock:
            record = self.store.index.get('study_workflows', {}).get(self.key(*group_path(image)[:2]), {})
            if revision is not None and revision != record.get('phase_groups_revision', 0):
                raise ValueError('Phase groups changed. Refresh before exporting.')
            group = copy.deepcopy(next((g for g in record.get('phase_groups', []) if g['id'] == group_id), None))
        if group is None: raise ValueError('Choose a saved phase group from this study.')
        if not isinstance(cutoffs, dict) or set(cutoffs) != set(group['phases']):
            raise ValueError('Supply a cutoff for every source class in the group.')
        combined, components = None, []
        for phase in group['phases']:
            cut = float(cutoffs[phase])
            if not math.isfinite(cut) or not 0 <= cut <= 100:
                raise ValueError('Cutoff must be between 0 and 100.')
            mask = self.store.probability(sid, vid, phase).astype(np.float64) >= cut / 100
            combined = mask.copy() if combined is None else combined | mask
            components.append(dict(name=phase, cutoff_percent=cut, selected_area_percent=float(mask.mean()*100)))
        return dict(phase=group['name'], phase_group=copy.deepcopy(group), phases=components,
                    combination='union', selected_area_percent=float(combined.mean()*100),
                    selected_pixels=int(combined.sum()))

    def rows(self, record, catalog=None):
        rows = copy.deepcopy(record.get('classifier_rows', []))
        if record.get('classifier_rows_explicit'): return self.named_rows(rows)
        known = {r.get('classifier_id') for r in rows}
        for family in Classifiers(self.store).catalog() if catalog is None else catalog:
            if family.get('artifact'): continue
            if family['scope'] != [record['project'], record['name']] or family['id'] in known: continue
            latest = family['versions'][-1]
            training = [i['image_id'] for i in latest['training_images']]
            if not training and latest.get('legacy_image'): training = [latest['legacy_image']]
            # Preserve actual application history; do not silently select every image.
            refs = [v['ref'] for v in family['versions']]
            targets = []
            for image in self.store.list():
                if group_path(image)[:2] != family['scope']: continue
                if any(self.store.version(image['id'], v)[1].get('model_ref') in refs for v in image['versions']): targets.append(image['id'])
            rows.append(dict(id='model-' + family['id'], name=family['name'], classifier_id=family['id'],
                             training_images=training, apply_images=targets, revision=0))
        return self.named_rows(rows)

    @staticmethod
    def named_rows(rows):
        # Earlier automatic rows inherited classifier/image names. Basic set
        # names are independent of those immutable saved model records.
        for index, row in enumerate(rows):
            if not row.get('name_customized'):
                row['name'] = 'Training set ' + str(index + 1)
        return rows

    def update_row(self, project, name, body):
        with self.store.lock:
            if self.key(project, name) in self.store.index.get('deleted_studies', {}): raise ValueError('Restore this study before editing it.')
            record = self.store.index.get('study_workflows', {}).get(self.key(project, name))
            if not record or record.get('mode') != 'basic': raise ValueError('Choose a Basic study.')
            rows = self.rows(record)
            row = next((r for r in rows if r['id'] == body.get('row')), None)
            if body.get('row') and row is None: raise ValueError('This training row no longer exists.')
            if row and body.get('revision') != row.get('revision', 0): raise ValueError('This row changed in another window. Reload before editing it.')
            if row is None:
                row = dict(id=uuid.uuid4().hex, name='Training set ' + str(len(rows) + 1), training_images=[], apply_images=[], revision=0)
                rows.append(row)
            if body.get('remove'):
                if any(f['id'] == row.get('classifier_id') for f in Classifiers(self.store).catalog()):
                    raise ValueError('Keep trained rows; their classifiers and results are still in use.')
                rows.remove(row)
            else:
                if 'source' in body:
                    if body['source'] not in ('training', 'saved'): raise ValueError('Choose a row source.')
                    if body['source'] == 'saved':
                        ref = body.get('model_ref')
                        if not isinstance(ref, dict) or not ref.get('artifact') or Classifiers(self.store).scope(ref) != [project, name]:
                            raise ValueError('Choose a saved classifier in this study.')
                        row.update(source='saved', model_ref=copy.deepcopy(ref), classifier_id='artifact-' + ref['artifact'],
                            apply_images=list(dict.fromkeys(row['training_images'] + row['apply_images'])), training_images=[])
                    else:
                        row['source'] = 'training'
                        row.pop('model_ref', None); row.pop('classifier_id', None)
                if 'row_name' in body:
                    value = body['row_name']
                    if not isinstance(value, str) or not 1 <= len(value.strip()) <= 150:
                        raise ValueError('Use a training-set name of 1–150 characters.')
                    row['name'] = value.strip()
                    row['name_customized'] = True
                eligible = {i['id'] for i in self.store.list() if group_path(i)[:2] == [project, name] and not i.get('removed_from_study_at')}
                for field in ('training_images', 'apply_images'):
                    if field not in body: continue
                    ids = body[field]
                    if row.get('source') == 'saved' and field == 'training_images' and ids:
                        raise ValueError('Switch to local training before selecting training images.')
                    if not isinstance(ids, list) or len(ids) > 250 or any(not isinstance(i, str) for i in ids) or len(ids) != len(set(ids)) or not set(ids) <= eligible:
                        raise ValueError('Choose distinct active images from this study.')
                    if field == 'training_images' and len(ids) > 100: raise ValueError('Choose at most 100 training images.')
                    row[field] = list(ids)
                row['revision'] = row.get('revision', 0) + 1
            previous = copy.deepcopy(record)
            try:
                record['classifier_rows'] = rows
                if 'source' in body: record['classifier_rows_explicit'] = True
                self.store.save_index()
            except Exception:
                record.clear(); record.update(previous); raise
            return copy.deepcopy(row)

    def rebuild_rows(self, project, name, body):
        with self.store.lock:
            key = self.key(project, name)
            record = self.store.index.get('study_workflows', {}).get(key)
            if not record or record.get('mode') != 'basic' or key in self.store.index.get('deleted_studies', {}):
                raise ValueError('Choose an active Basic study.')
            previous_rows = self.rows(record)
            if body.get('initialize') and ('classifier_rows' in record or previous_rows):
                raise ValueError('Preparation already started. Refresh to see the current training sets.')
            if body.get('expected_rows') != previous_rows or body.get('grouping_revision', 0) != record.get('grouping_revision', 0):
                raise ValueError('The preparation changed. Reopen the rebuild preview.')
            eligible = {i['id'] for i in self.store.list() if group_path(i)[:2] == [project, name] and not i.get('removed_from_study_at')}
            proposed = body.get('rows')
            saved_rows = [r for r in previous_rows if r.get('source') == 'saved']
            reserved = {sid for row in saved_rows for sid in row['apply_images']}
            if not isinstance(proposed, list) or not proposed or len(proposed) > len(eligible) + len(saved_rows):
                raise ValueError('Choose at least one group of active images.')
            rebuilt, included = [], set()
            preserved = set()
            for index, proposal in enumerate(proposed):
                if not isinstance(proposal, dict): raise ValueError('Choose valid training sets.')
                training, targets = proposal.get('training_images'), proposal.get('apply_images')
                if proposal.get('source') == 'saved':
                    original = next((r for r in saved_rows if r['id'] == proposal.get('id')), None)
                    if (not original or original['id'] in preserved or training != []
                            or proposal.get('model_ref') != original['model_ref'] or targets != original['apply_images']
                            or not set(targets) <= eligible):
                        raise ValueError('Keep saved-classifier rows and their targets unchanged in the rebuild preview.')
                    row = copy.deepcopy(original); row['revision'] = row.get('revision', 0) + 1
                    rebuilt.append(row); included.update(targets); preserved.add(original['id'])
                    continue
                for ids, limit in ((training, 100), (targets, 250)):
                    if not isinstance(ids, list) or len(ids) > limit or any(not isinstance(i, str) for i in ids) or len(ids) != len(set(ids)):
                        raise ValueError('Choose distinct images: at most 100 training and 250 additional images per set.')
                members = training + targets
                if not training or len(members) != len(set(members)) or not set(members) <= eligible or included.intersection(members) or reserved.intersection(members):
                    raise ValueError('Each active image must appear in exactly one group with at least one training image.')
                included.update(members)
                # Unchanged ordered inputs keep the model family and its settings.
                row = next((copy.deepcopy(r) for r in previous_rows if r['training_images'] == training), None)
                if row is None:
                    row = dict(id=uuid.uuid4().hex, name='Training set ' + str(index + 1), revision=0)
                row.update(training_images=list(training), apply_images=list(targets), revision=row.get('revision', 0) + 1)
                rebuilt.append(row)
            if preserved != {r['id'] for r in saved_rows}:
                raise ValueError('The rebuild must preserve every saved-classifier row.')
            if included != eligible:
                raise ValueError('The image list changed or some images are missing. Reopen the rebuild preview.')
            previous = copy.deepcopy(record)
            try:
                record['classifier_rows'] = rebuilt
                # Retain old model artifacts without regenerating retired preparation rows.
                record['classifier_rows_explicit'] = True
                self.store.save_index()
            except Exception:
                record.clear(); record.update(previous); raise
            return copy.deepcopy(rebuilt)

    def row(self, image, row_id):
        record = self.get(image)
        row = next((r for r in self.rows(record) if r['id'] == row_id), None) if record.get('mode') == 'basic' else None
        if row is None: raise ValueError('Choose a training row in this Basic study.')
        return row

    def link_row(self, image, row_id, family_id):
        with self.store.lock:
            record = self.get(image); rows = self.rows(record)
            row = next((r for r in rows if r['id'] == row_id), None)
            if row is None: raise ValueError('This training row no longer exists.')
            row['classifier_id'] = family_id
            row['revision'] = row.get('revision', 0) + 1
            # Reusing unchanged training can join an existing family. Preserve
            # every explicitly chosen target when consolidating its rows.
            for other in rows:
                if other['id'] != row_id and other.get('classifier_id') == family_id:
                    row['apply_images'] = list(dict.fromkeys(row['apply_images'] + other['apply_images']))
            previous = copy.deepcopy(record)
            try:
                record['classifier_rows'] = [r for r in rows if r['id'] == row_id or r.get('classifier_id') != family_id]
                self.store.save_index()
            except Exception:
                record.clear(); record.update(previous); raise

    def set_deleted(self, project, name, deleted=True):
        with self.store.lock:
            key = self.key(project, name)
            if key not in self.store.index.get('study_workflows', {}) and not any(group_path(i)[:2] == [project, name] for i in self.store.list()):
                raise ValueError('Choose an existing study.')
            before = copy.deepcopy(self.store.index)
            try:
                records = self.store.index.setdefault('deleted_studies', {})
                if deleted: records[key] = dict(project=project, name=name, deleted_at=time.time())
                else: records.pop(key, None)
                self.store.save_index()
            except Exception:
                self.store.index = before; raise
            return dict(project=project, name=name, deleted=deleted)

    def get(self, image):
        project, name = group_path(image)[:2]
        return self.store.index.get('study_workflows', {}).get(self.key(project, name), {})

    def update_grouping(self, project, name, body):
        rules = body.get('rules')
        allowed = {'magnification', 'voltage_kv', 'working_distance', 'probe', 'acquisition_date', 'condition'}
        if (not isinstance(rules, dict) or type(rules.get('sample')) is not bool
                or type(rules.get('conditions')) is not bool or not isinstance(rules.get('fields'), list)
                or any(not isinstance(f, str) or f not in allowed for f in rules['fields'])
                or len(set(rules['fields'])) != len(rules['fields'])):
            raise ValueError('Choose valid sample and condition grouping fields.')
        with self.store.lock:
            key = self.key(project, name)
            record = self.store.index.get('study_workflows', {}).get(key)
            if not record or record.get('mode') != 'basic' or key in self.store.index.get('deleted_studies', {}):
                raise ValueError('Choose an active Basic study.')
            if body.get('revision', 0) != record.get('grouping_revision', 0):
                raise ValueError('Grouping changed in another window. Reload before editing it.')
            before = copy.deepcopy(record)
            try:
                record['grouping_rules'] = {k: copy.deepcopy(rules[k]) for k in ('sample', 'conditions', 'fields')}
                record['grouping_revision'] = record.get('grouping_revision', 0) + 1
                self.store.save_index()
            except Exception:
                record.clear(); record.update(before); raise
            return dict(rules=copy.deepcopy(record['grouping_rules']), revision=record['grouping_revision'])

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
