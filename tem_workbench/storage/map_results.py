"""Latest completed map per calibrated image, independent of browser sessions.

Gzipped JSON is atomic and portable; only the two compressed candidate caches
use base64. No executable serialization or source-image writes are involved.
"""
import base64
import gzip
import hashlib
import json
import os
import tempfile
import threading
from datetime import datetime
from pathlib import Path


IDENTITY = ('id', 'sha256_pixels', 'width', 'height', 'pixel_x_nm', 'pixel_y_nm')
CACHES = ('_fit_cache', '_fit_diagnostics')


def image_key(source):
    return hashlib.sha256(json.dumps([source[k] for k in IDENTITY],
                                    separators=(',', ':')).encode()).hexdigest()


class LatestMaps:
    def __init__(self, config_path):
        self.path = Path(config_path).resolve().with_name('tem-workbench.maps')
        # Also serializes Workbench snapshots, deletes and writes, so an old
        # save cannot overtake a newer reweighting or resurrect a cleared map.
        self.lock = threading.RLock()

    def save(self, job, engine_version):
        if job['state'] != 'complete' or job.get('error') or job.get('_batch'):
            raise ValueError('Only successful interactive maps can be saved.')
        public = {k: v for k, v in job.items()
                  if not k.startswith('_') and k not in ('cancel', 'regions', 'persistence')}
        public['regions'] = [{k: v for k, v in r.items() if not k.startswith('_')}
                             for r in job['regions']]
        saved_at = datetime.now().astimezone().isoformat()
        record = dict(schema_version=1, engine_sha256=engine_version, saved_at=saved_at, job=public,
                      fits=[{k: base64.b64encode(r[k]).decode('ascii') for k in CACHES if k in r}
                            for r in job['regions']], component_map=job.get('_component_map'))
        with self.lock:
            self.path.mkdir(parents=True, exist_ok=True)
            destination = self.path / (image_key(job['source']) + '.json.gz')
            temporary = None
            try:
                with tempfile.NamedTemporaryFile(dir=self.path, prefix='.map-', delete=False) as raw:
                    temporary = Path(raw.name)
                    with gzip.open(raw, 'wt', encoding='utf-8', compresslevel=1) as output:
                        json.dump(record, output, separators=(',', ':'), allow_nan=False)
                    raw.flush()
                    os.fsync(raw.fileno())
                os.replace(temporary, destination)
            finally:
                if temporary is not None:
                    temporary.unlink(missing_ok=True)
        return saved_at

    def load(self, source):
        with self.lock:
            path = self.path / (image_key(source) + '.json.gz')
            if not path.exists():
                return None
            try:
                with gzip.open(path, 'rt', encoding='utf-8') as stream:
                    record = json.load(stream)
                job = record['job']
                if (record['schema_version'] != 1 or job['state'] != 'complete' or job.get('error')
                        or image_key(job['source']) != image_key(source)
                        or len(record['fits']) != len(job['regions'])):
                    raise ValueError('Unrecognized map record')
                for region, caches in zip(job['regions'], record['fits']):
                    for key in CACHES:
                        if key in caches:
                            region[key] = base64.b64decode(caches[key], validate=True)
                job.update(cancel=False, _analysis_version=record['engine_sha256'],
                           _component_map=record.get('component_map'),
                           persistence=dict(state='saved', restored=True, saved_at=record['saved_at']))
                if job.get('component'):
                    pool = job['component_pool']
                    job['_component_models'] = pool['models']
                    job['_component_selection'] = dict(mode=pool['selection'], sort=pool['sort'])
                return job
            except (OSError, EOFError, ValueError, KeyError, TypeError) as exc:
                raise ValueError('Saved map could not be read; its file was left untouched. ' + str(exc)) from exc

    def remove(self, source):
        with self.lock:
            (self.path / (image_key(source) + '.json.gz')).unlink(missing_ok=True)
