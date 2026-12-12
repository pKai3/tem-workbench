"""Independent, immutable Weka classifiers and portable inference packages."""
from __future__ import annotations

import copy
import hashlib
import io
import json
import math
from pathlib import Path
import re
import shutil
import stat
import time
import uuid
import zipfile

import numpy as np
from PIL import Image

from .store import atomic_json, read_json, digest, settings, annotations, safe_file, signature

SCHEMA = 'tem-workbench-classifier-v1'
MAX_CLASSIFIER_BYTES = 1024 ** 3


def ref_key(ref):
    return json.dumps(ref or {}, sort_keys=True, separators=(',', ':'))


def model_identity(state):
    return signature({k: state.get(k) for k in ('classes', 'settings', 'origin', 'external_training', 'file_sha256')})


def pixel_digest(image):
    with Image.open(image) as im: array = np.asarray(im)
    h = hashlib.sha256(str((array.shape, array.dtype.str)).encode())
    h.update(array.tobytes())
    return h.hexdigest()


def validate_model(folder, state):
    if not isinstance(state, dict) or state.get('schema') != SCHEMA:
        raise ValueError('Choose a TEM Workbench classifier archive.')
    annotations({'classes': state.get('classes', []), 'strokes': []}, 1, 1)
    cfg = state.get('settings')
    if not isinstance(cfg, dict) or cfg != settings(cfg) or state.get('classifier_settings', cfg) != cfg:
        raise ValueError('Classifier inference settings are incomplete or inconsistent.')
    if state.get('classifier') != 'classifier.model': raise ValueError('Invalid classifier filename.')
    hashes = state.get('file_sha256')
    if not isinstance(hashes, dict) or set(hashes) != {'classifier.model'}:
        raise ValueError('Invalid classifier checksum manifest.')
    expected = hashes['classifier.model']
    if not expected or digest(safe_file(folder, 'classifier.model')) != expected:
        raise ValueError('Saved classifier checksum mismatch.')
    if not isinstance(state.get('origin'), dict) or not isinstance(state.get('external_training', []), list):
        raise ValueError('Invalid classifier provenance.')
    origin = state['origin']; scope = origin.get('scope')
    if (not isinstance(scope, list) or len(scope) != 2 or any(not isinstance(s, str) or len(s) > 200 for s in scope)
            or not isinstance(origin.get('name'), str) or not 1 <= len(origin['name']) <= 250
            or not isinstance(state.get('label'), str) or not 1 <= len(state['label']) <= 250
            or not isinstance(state.get('saved_at'), (int, float)) or not math.isfinite(state['saved_at'])
            or origin.get('model_sha256') != expected):
        raise ValueError('Invalid classifier origin metadata.')
    if len(state.get('external_training', [])) > 100: raise ValueError('Too many classifier training records.')
    for record in state.get('external_training', []):
        if not isinstance(record, dict) or not isinstance(record.get('image_id'), str):
            raise ValueError('Invalid classifier training provenance.')
        if record.get('group') is not None and (not isinstance(record['group'], list) or len(record['group']) != 4 or any(not isinstance(s, str) for s in record['group'])):
            raise ValueError('Invalid classifier training conditions.')
        if record.get('pixel_sha256') is not None and not re.fullmatch(r'[a-f0-9]{64}', str(record['pixel_sha256'])):
            raise ValueError('Invalid training pixel checksum.')
    return state


class Artifacts:
    def __init__(self, store):
        self.store = store
        self.root = store.path.with_name('.tem-segmentation-models')

    def metadata(self, ref):
        ident = ref.get('artifact')
        if not isinstance(ident, str) or not re.fullmatch(r'[a-f0-9]{32}', ident):
            raise ValueError('Choose a saved classifier.')
        entry = self.store.index.get('classifier_artifacts', {}).get(ident)
        if not entry: raise ValueError('This saved classifier is unavailable.')
        folder = Path(entry['folder'])
        state = read_json(folder / 'session.json')
        return folder, state

    def resolve(self, ref):
        folder, state = self.metadata(ref)
        return folder, validate_model(folder, state)

    def scope(self, ref):
        self.resolve(ref)
        return self.store.index['classifier_artifacts'][ref['artifact']]['scope']

    def snapshot(self, ref):
        from .classifiers import Classifiers, group_path
        from .workflows import Workflows
        models = Classifiers(self.store)
        folder, state = models.resolve(ref)
        if ref.get('artifact'): return folder, copy.deepcopy(state)
        image = self.store.study(ref['image'])
        catalog = models.catalog()
        family = next((f for f in catalog if any(v['ref'] == ref for v in f['versions'])), None)
        if not family: raise ValueError('Choose a trained classifier from the list.')
        scope = group_path(image)[:2]
        workflow = self.store.index.get('study_workflows', {}).get(models.key(scope), {})
        rows = Workflows(self.store).rows(workflow, catalog) if workflow else []
        row = next((r for r in rows if r.get('classifier_id') == family['id']), None)
        label = row['name'] if row else family['name']
        records = copy.deepcopy(state.get('training_images', []))
        if not records and state.get('model_training_status') == 'matches saved annotations and settings':
            records = [dict(image_id=image['id'], name=image['name'], group=group_path(image), calibration=image['calibration'])]
            if state.get('image'): records[0]['pixel_sha256'] = pixel_digest(safe_file(folder, state['image']))
        if state.get('training_inputs'):
            with zipfile.ZipFile(safe_file(folder, state['training_inputs'])) as archive:
                for record in records:
                    if record.get('image'):
                        record['pixel_sha256'] = pixel_digest(io.BytesIO(archive.read(record['image'])))
        # No filenames in these records are dependencies of the inference package.
        for record in records:
            for key in ('image', 'annotations'): record.pop(key, None)
        cfg = copy.deepcopy(state.get('classifier_settings') or state['settings'])
        model_hash = digest(safe_file(folder, state['classifier']))
        return folder, dict(schema=SCHEMA, classifier='classifier.model', classes=state['classes'],
            settings=cfg, classifier_settings=cfg, label=label, saved_at=state['saved_at'],
            origin=dict(scope=scope, name=label, ref=ref, saved_at=state['saved_at'],
                        model_sha256=model_hash),
            external_training=records, training_membership_known=bool(records),
            training_signature=state.get('classifier_training_signature') or state.get('training_signature'),
            training_identity=state.get('training_identity'),
            model_training_status=state.get('model_training_status', 'Training provenance unknown'),
            file_sha256={'classifier.model': model_hash})

    def stage(self, source, state, scope):
        """Stage without publishing; caller saves the artifact and row in one transaction."""
        identity = model_identity(state)
        for ident, entry in self.store.index.get('classifier_artifacts', {}).items():
            if entry['scope'] == scope and entry.get('identity') == identity:
                self.resolve({'artifact': ident})
                return ident, entry, False
        ident = uuid.uuid4().hex
        folder = self.root / ident
        folder.mkdir(parents=True)
        try:
            shutil.copy2(safe_file(source, state['classifier']), folder / 'classifier.model')
            copied = {**copy.deepcopy(state), 'id': ident, 'copied_at': time.time()}
            atomic_json(folder / 'session.json', copied)
            validate_model(folder, copied)
        except Exception:
            shutil.rmtree(folder, ignore_errors=True)
            raise
        return ident, dict(scope=scope, folder=str(folder), identity=identity), True

    def export(self, ref, destination):
        folder, state = self.snapshot(ref)
        with zipfile.ZipFile(destination, 'w', zipfile.ZIP_DEFLATED, allowZip64=True) as out:
            out.write(safe_file(folder, state['classifier']), 'classifier.model')
            out.writestr('manifest.json', json.dumps(state, indent=2, allow_nan=False))
        return state

    @staticmethod
    def unpack(source, target):
        with zipfile.ZipFile(source) as archive:
            entries = archive.infolist()
            if len(entries) != 2 or {i.filename for i in entries} != {'manifest.json', 'classifier.model'}:
                raise ValueError('Choose a classifier archive containing a model and manifest.')
            if sum(i.file_size for i in entries) > MAX_CLASSIFIER_BYTES or archive.getinfo('manifest.json').file_size > 8 * 1024**2:
                raise ValueError('Classifier archive is too large.')
            for info in entries:
                mode = info.external_attr >> 16
                if info.is_dir() or stat.S_IFMT(mode) not in (0, stat.S_IFREG):
                    raise ValueError('Unsupported classifier archive entry.')
            state = json.loads(archive.read('manifest.json'))
            with archive.open('classifier.model') as src, (target / 'classifier.model').open('xb') as dst:
                shutil.copyfileobj(src, dst, 1024 * 1024)
        return validate_model(target, state)
