"""Portable study snapshots. Import publishes only a fully verified, independent copy."""
from __future__ import annotations

import copy
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import sys
import time
import uuid
import zipfile

from .classifiers import group_path
from .store import atomic_json, read_json, digest, annotations, settings, validate_calibration, safe_file
from .workflows import Workflows
from .artifacts import Artifacts, validate_model, model_identity

SCHEMA = 'tem-workbench-study-v1'
MAX_BYTES = 32 * 1024**3
MAX_FILES = 100000
ASSIGNMENTS = ('classifier_assignments', 'classifier_assignment_choices', 'classifier_assignment_origins')
ARTIFACTS = ('image', 'classifier', 'probabilities', 'annotations', 'training_data', 'training_inputs', 'rois', 'label_image')


def import_directory():
    if sys.platform == 'darwin': base = Path.home() / 'Library/Application Support/TEM Workbench'
    elif sys.platform == 'win32': base = Path(os.environ['LOCALAPPDATA']) / 'TEMWorkbench'
    else: base = Path(os.environ.get('XDG_DATA_HOME', Path.home() / '.local/share')) / 'tem-workbench'
    return base / 'segmentation' / 'imported-studies'


def component(value):
    if not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', value):
        raise ValueError('Invalid image or version ID in study archive.')
    return value


def archive_name(value):
    if not isinstance(value, str) or '\\' in value or ':' in value:
        raise ValueError('Unsafe filename in study archive.')
    path = PurePosixPath(value)
    if path.is_absolute() or any(p in ('', '.', '..') for p in value.split('/')):
        raise ValueError('Unsafe filename in study archive.')
    if str(path) != value: raise ValueError('Unsafe filename in study archive.')
    return value


class Archives:
    def __init__(self, store, root=None):
        self.store = store
        self.root = Path(root) if root is not None else import_directory()

    def retain_source(self, image, workflow):
        """New images added to imported studies keep their original photo locally too."""
        if not workflow.get('imported'): return image
        folder = Path(workflow['storage_root']) / 'originals' / image['id']
        original = Path(image['source'].get('path') or '')
        source = copy.deepcopy(image['source'])
        if original.is_file():
            folder.mkdir(parents=True, exist_ok=True)
            photo = folder / original.name; shutil.copy2(original, photo)
            source['imported_from'] = copy.deepcopy(image['source']); source['path'] = str(photo)
            sidecar = original.with_suffix('.txt')
            if sidecar.is_file(): shutil.copy2(sidecar, photo.with_suffix('.txt'))
            if source.get('preparation'):
                source['preparation']['path'] = str(photo)
                if source['preparation'].get('metadata_sidecar'):
                    source['preparation']['metadata_sidecar']['path'] = str(photo.with_suffix('.txt'))
        image = {**image, 'source': source, 'imported_study': workflow['imported']}
        atomic_json(self.store.folder(image['id']) / 'study.json', image)
        return image

    def export(self, project, name, destination, review=None):
        with self.store.lock:
            images = [s for s in self.store.list() if group_path(s)[:2] == [project, name]]
            workflow = self.store.index.get('study_workflows', {}).get(Workflows.key(project, name))
            if not images and not workflow: raise ValueError('Choose a study to export.')
            manifest = dict(schema=SCHEMA, created_at=time.time(), project=project, name=name,
                            workflow=copy.deepcopy(workflow or dict(project=project, name=name, mode='advanced')),
                            images=[], files={}, warnings=[], review=review or {})
            ids = {s['id'] for s in images}
            models = {ident: entry for ident, entry in self.store.index.get('classifier_artifacts', {}).items()
                      if entry['scope'] == [project, name]}
            manifest['models'] = list(models)
            for field in ASSIGNMENTS:
                manifest[field] = {k: copy.deepcopy(v) for k, v in self.store.index.get(field, {}).items()
                                   if json.loads(k)[:2] == [project, name]}
            with zipfile.ZipFile(destination, 'w', zipfile.ZIP_DEFLATED, compresslevel=1, allowZip64=True) as out:
                def add(path, arc):
                    archive_name(arc)
                    if arc in manifest['files']: return
                    if path.is_symlink(): raise ValueError('Study dependencies cannot be symbolic links: ' + path.name)
                    h = hashlib.sha256()
                    with path.open('rb') as source, out.open(arc, 'w', force_zip64=True) as target:
                        for chunk in iter(lambda: source.read(1024 * 1024), b''): target.write(chunk); h.update(chunk)
                    manifest['files'][arc] = h.hexdigest()
                for ident in models:
                    folder, state = Artifacts(self.store).resolve({'artifact': ident})
                    for filename in ('session.json', 'classifier.model'): add(folder / filename, f'models/{ident}/{filename}')
                for image in images:
                    sid = component(image['id']); folder = self.store.folder(sid)
                    for filename in ('study.json', 'draft.json', 'source.tif', 'source.png'):
                        add(folder / filename, f'images/{sid}/{filename}')
                    for vid in [*image['versions'], *image.get('deleted_versions', {})]:
                        component(vid); version, state = self.store.version(sid, vid)
                        ref = state.get('model_ref', {})
                        if ref.get('artifact') and ref['artifact'] not in models:
                            raise ValueError('This study is missing a saved classifier dependency.')
                        if ref.get('image', sid) not in ids:
                            raise ValueError('This study depends on a classifier in another study; include that image first.')
                        for path in sorted(version.rglob('*')):
                            if path.is_file(): add(path, f'images/{sid}/versions/{vid}/{path.relative_to(version).as_posix()}')
                    entry = {'id': sid}
                    original = Path(image.get('source', {}).get('path') or '')
                    if original.is_file():
                        arc = f'originals/{sid}/{original.name}'
                        add(original, arc); entry['original'] = arc
                        sidecar = image.get('source', {}).get('preparation', {}).get('metadata_sidecar') or {}
                        sidepath = Path(sidecar.get('path') or original.with_suffix('.txt'))
                        if sidepath.is_file():
                            sidearc = f'originals/{sid}/{original.with_suffix(".txt").name}'
                            add(sidepath, sidearc); entry['sidecar'] = sidearc
                    else:
                        manifest['warnings'].append(image['name'] + ': original photo unavailable; saved specimen pixels are included.')
                    manifest['images'].append(entry)
                out.writestr('manifest.json', json.dumps(manifest, ensure_ascii=False, allow_nan=False, indent=2))
            return manifest

    def _extract(self, source, target):
        with zipfile.ZipFile(source) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_FILES or sum(i.file_size for i in entries) > MAX_BYTES:
                raise ValueError('Study archive exceeds the 32 GB / 100,000 file limit.')
            names = set()
            for info in entries:
                archive_name(info.filename)
                mode = info.external_attr >> 16
                if info.filename in names or info.is_dir() or stat.S_ISLNK(mode) or (stat.S_IFMT(mode) not in (0, stat.S_IFREG)):
                    raise ValueError('Duplicate or unsupported file in study archive.')
                names.add(info.filename)
            if 'manifest.json' not in names or archive.getinfo('manifest.json').file_size > 32 * 1024**2:
                raise ValueError('Missing or oversized study manifest.')
            manifest = json.loads(archive.read('manifest.json'))
            if manifest.get('schema') != SCHEMA: raise ValueError('Choose a TEM Workbench study archive.')
            files = manifest.get('files', {})
            if not isinstance(files, dict) or set(files) != names - {'manifest.json'}:
                raise ValueError('Study archive does not match its manifest.')
            for name, expected in files.items():
                if not name.startswith(('images/', 'originals/', 'models/')): raise ValueError('Unexpected study archive file.')
                path = target / name; path.parent.mkdir(parents=True, exist_ok=True); h = hashlib.sha256()
                with archive.open(name) as src, path.open('xb') as dst:
                    for chunk in iter(lambda: src.read(1024 * 1024), b''): h.update(chunk); dst.write(chunk)
                if h.hexdigest() != expected: raise ValueError('Study archive file failed verification: ' + name)
            return manifest

    def import_study(self, source, project, name='', *, basic_only=False):
        if not isinstance(project, str) or not project: raise ValueError('Choose a destination project.')
        self.root.mkdir(parents=True, exist_ok=True)
        target = self.root / uuid.uuid4().hex
        target.mkdir()
        try:
            manifest = self._extract(source, target)
            if basic_only and manifest['workflow'].get('mode') != 'basic':
                raise ValueError('This archive uses a study workflow unavailable in this release. Its files have not been imported.')
            entries = manifest['images']; ids = {component(e['id']): uuid.uuid4().hex for e in entries}
            if len(ids) != len(entries): raise ValueError('Duplicate image IDs in study archive.')
            families = {}; images = {}; states = []
            model_ids = {component(ident): uuid.uuid4().hex for ident in manifest.get('models', [])}
            if len(model_ids) != len(manifest.get('models', [])): raise ValueError('Duplicate classifier artifacts.')
            for ident in model_ids:
                folder = target / 'models' / ident
                validate_model(folder, read_json(folder / 'session.json'))
            for entry in entries:
                sid = entry['id']; folder = target / 'images' / sid; image = read_json(folder / 'study.json')
                if image['id'] != sid: raise ValueError('Study image ID mismatch.')
                if group_path(image)[:2] != [manifest['project'], manifest['name']]:
                    raise ValueError('Image belongs to a different study in archive.')
                validate_calibration(image['calibration'])
                draft = read_json(folder / 'draft.json'); annotations(draft, image['width'], image['height']); settings(draft['settings'])
                for filename in ('source.tif', 'source.png'): safe_file(folder, filename).stat()
                for vid in [*image['versions'], *image.get('deleted_versions', {})]:
                    vf = folder / 'versions' / component(vid); state = read_json(vf / 'session.json')
                    if state['id'] != vid: raise ValueError('Study version ID mismatch.')
                    for key in ARTIFACTS:
                        if state.get(key): safe_file(vf, state[key]).stat()
                    for filename, expected in state.get('file_sha256', {}).items():
                        if digest(safe_file(vf, filename)) != expected: raise ValueError('Saved version failed verification.')
                    if state.get('classifier_family'):
                        families.setdefault(state['classifier_family']['id'], uuid.uuid4().hex)
                    states.append((sid, vf / 'session.json', state))
                images[sid] = image
            def remap(value):
                if not isinstance(value, dict): return copy.deepcopy(value)
                out = copy.deepcopy(value)
                if out.get('artifact'):
                    if out['artifact'] not in model_ids: raise ValueError('Missing classifier artifact dependency in archive.')
                    out['artifact'] = model_ids[out['artifact']]
                elif out.get('follow_latest'):
                    f = out['family']
                    if f in families: out['family'] = families[f]
                    elif f.startswith('artifact-') and f[9:] in model_ids: out['family'] = 'artifact-' + model_ids[f[9:]]
                    elif f.startswith('legacy-') and f[7:] in ids: out['family'] = 'legacy-' + ids[f[7:]]
                    else: raise ValueError('Missing classifier family dependency in archive.')
                elif 'image' in out and 'version' in out:
                    sid = out['image']
                    if sid not in ids: raise ValueError('Missing classifier image dependency in archive.')
                    if out['version'] not in [*images[sid]['versions'], *images[sid].get('deleted_versions', {})]:
                        raise ValueError('Missing classifier version dependency in archive.')
                    out['image'] = ids[sid]
                return out
            # Validate and rewrite every reference before registering any imported study.
            for sid, path, state in states:
                for key in ('model_ref', 'model_selection'):
                    if state.get(key): state[key] = remap(state[key])
                if state.get('classifier_family'): state['classifier_family']['id'] = families[state['classifier_family']['id']]
                for record in state.get('training_images', []):
                    if record['image_id'] not in ids: raise ValueError('Missing training image dependency in archive.')
                    record['imported_from_image'] = record['image_id']; record['image_id'] = ids[record['image_id']]
                state['imported_from'] = {'image': sid, 'version': state['id']}
                atomic_json(path, state)
            with self.store.lock:
                before = copy.deepcopy(self.store.index)
                desired = str(name or manifest['name']).strip()
                if not desired or len(desired) > 150: raise ValueError('Use a study name of 1–150 characters.')
                existing = {group_path(i)[1] for i in self.store.list() if group_path(i)[0] == project}
                existing.update(w['name'] for w in self.store.index.get('study_workflows', {}).values() if w['project'] == project)
                chosen = desired; suffix = 1
                while chosen in existing:
                    chosen = desired[:125] + (' (imported)' if suffix == 1 else f' (imported {suffix})'); suffix += 1
                provenance = dict(imported_at=time.time(), archive_sha256=digest(source), original_study=manifest['name'])
                for entry in entries:
                    sid = entry['id']; image = images[sid]; folder = target / 'images' / sid
                    original_source = copy.deepcopy(image['source'])
                    def asset(key, fallback=None):
                        arc = entry.get(key)
                        if not arc: return fallback
                        archive_name(arc)
                        if not arc.startswith('originals/') or arc not in manifest['files']:
                            raise ValueError('Missing bundled original dependency.')
                        return str(target / arc)
                    image.update(id=ids[sid], study_group=chosen, imported_study=provenance)
                    source_info = image['source']
                    source_info.update(project_id=project, source_id=project, imported_from=original_source,
                                       path=asset('original', str(folder / 'source.tif')))
                    if source_info.get('preparation'):
                        source_info['preparation']['path'] = source_info['path']
                        side = source_info['preparation'].get('metadata_sidecar')
                        if side: side['path'] = asset('sidecar', '')
                        if not entry.get('original'):
                            source_info['preparation'].update(width=image['width'], height=image['height'],
                                content_height=image['height'], sha256=digest(folder / 'source.tif'))
                    atomic_json(folder / 'study.json', image)
                workflow = copy.deepcopy(manifest['workflow'])
                if workflow.get('mode') not in ('basic', 'advanced'): raise ValueError('Unknown study mode.')
                workflow.update(project=project, name=chosen, imported=provenance, storage_root=str(target))
                if workflow.get('model_ref'): workflow['model_ref'] = remap(workflow['model_ref'])
                if workflow.get('training_image'): workflow['training_image'] = ids[workflow['training_image']]
                for row in workflow.get('classifier_rows', []):
                    row['id'] = uuid.uuid4().hex
                    for field in ('training_images', 'apply_images'):
                        if any(i not in ids for i in row.get(field, [])): raise ValueError('Missing planned image dependency in archive.')
                        row[field] = [ids[i] for i in row.get(field, [])]
                    if row.get('classifier_id'):
                        family = row['classifier_id']
                        if row.get('source') == 'saved':
                            row['model_ref'] = remap(row['model_ref'])
                            row['classifier_id'] = 'artifact-' + row['model_ref']['artifact']
                            if row['training_images']: raise ValueError('A saved classifier row cannot train local images.')
                        else:
                            row['classifier_id'] = families.get(family) or ('legacy-' + ids[family[7:]] if family.startswith('legacy-') and family[7:] in ids else uuid.uuid4().hex)
                assignments = {}
                for field in ASSIGNMENTS:
                    assignments[field] = {}
                    for key, value in manifest.get(field, {}).items():
                        scope = json.loads(key)
                        if not 2 <= len(scope) <= 5 or scope[:2] != [manifest['project'], manifest['name']]:
                            raise ValueError('Invalid assignment scope in archive.')
                        scope[:2] = [project, chosen]
                        if len(scope) == 5: scope[4] = ids[scope[4]]
                        assignments[field][json.dumps(scope, ensure_ascii=False, separators=(',', ':'))] = remap(value)
                review = {}
                for key, value in manifest.get('review', {}).items():
                    old, separator, rest = key.partition(':')
                    if old in ids and separator and isinstance(value, (int, float)) and 0 <= value <= 100:
                        review[ids[old] + ':' + rest] = value
                workflow['review_cutoffs'] = review
                atomic_json(target / 'import-manifest.json', {**manifest, 'imported_as': workflow, 'image_ids': ids})
                try:
                    for old, ident in model_ids.items():
                        folder = target / 'models' / old
                        state = read_json(folder / 'session.json'); state['id'] = ident; atomic_json(folder / 'session.json', state)
                        self.store.index.setdefault('classifier_artifacts', {})[ident] = dict(scope=[project, chosen], folder=str(folder), identity=model_identity(state))
                    for sid, image in images.items(): self.store.index['studies'][ids[sid]] = str(target / 'images' / sid)
                    for field, values in assignments.items(): self.store.index.setdefault(field, {}).update(values)
                    self.store.index.setdefault('study_workflows', {})[Workflows.key(project, chosen)] = workflow
                    self.store.save_index()
                except Exception:
                    self.store.index = before
                    raise
                return dict(project=project, name=chosen, mode=workflow['mode'], imported=provenance,
                            images=list(ids.values()), warnings=manifest.get('warnings', []), review=review)
        except Exception:
            shutil.rmtree(target, ignore_errors=True)
            raise
