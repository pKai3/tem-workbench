"""Batch mask/overlay exports from immutable results and explicit review cutoffs."""
from __future__ import annotations
import csv
import io
import json
import math
import re
import zipfile

from .classifiers import Classifiers, group_path
from .artifacts import ref_key


def export_outputs(store, body, destination):
    kind = body.get('kind')
    if kind not in ('tif', 'png', 'overlay'):
        raise ValueError('Choose TIFF masks, PNG masks or PNG overlays.')
    rows = body.get('results')
    if not isinstance(rows, list) or not 0 < len(rows) <= 10000:
        raise ValueError('Choose between 1 and 10,000 image / phase selections.')
    project, name = body.get('project', ''), body.get('name', '')
    include_self = body.get('include_self_applied', True)
    if not isinstance(include_self, bool):
        raise ValueError('Choose whether to include self-applied results.')
    manifest = dict(schema='segmentation-output-export-v1', study=name, project=project,
                    kind=kind, include_self_applied=include_self, results=[], excluded_self_applied=0)
    models = {ref_key(v['ref']): dict(classifier_id=f['id'], classifier=f['name'], model_version=v['number'])
              for f in Classifiers(store).catalog() for v in f['versions']}
    seen = set()
    with zipfile.ZipFile(destination, 'w', zipfile.ZIP_DEFLATED, allowZip64=True) as archive:
        for row in rows:
            if not isinstance(row, dict):
                raise ValueError('Invalid result selection.')
            sid, vid, phase = row.get('image'), row.get('version'), row.get('phase')
            if not all(isinstance(v, str) and v for v in (sid, vid, phase)):
                raise ValueError('Each export needs an image, result and phase.')
            if (sid, vid, phase) in seen:
                raise ValueError('A result phase was selected more than once.')
            seen.add((sid, vid, phase))
            study = store.study(sid)
            if group_path(study)[:2] != [project, name]:
                raise ValueError('Every exported image must belong to the selected study.')
            cutoff, opacity = float(row.get('cutoff', 70)), float(row.get('opacity', .55))
            if not math.isfinite(opacity) or not 0 <= opacity <= 1:
                raise ValueError('Overlay opacity must be between 0 and 100%.')
            metadata = json.loads(store.mask_export(sid, vid, phase, cutoff, 'json')[0])
            if metadata.get('self_applied') is True and not include_self:
                manifest['excluded_self_applied'] += 1
                continue
            ref = metadata.get('model_ref') or {}
            model = models.get(ref_key(ref), {})
            stem = re.sub(r'[^\w.-]', '_', study['name'] + '_' + model.get('classifier', 'classifier') + '_v' + str(model.get('model_version', '?')) + '_' + phase)[:150]
            filename = f'{len(manifest["results"])+1:04d}_{stem}_P{cutoff:g}.{ "tif" if kind == "tif" else "png"}'
            blob, _ = store.mask_export(sid, vid, phase, cutoff, kind, opacity)
            archive.writestr(filename, blob)
            manifest['results'].append(dict(file=filename, image=study['name'], image_id=sid,
                version=vid, phase=phase, cutoff_percent=cutoff, overlay_opacity=opacity, **model,
                selected_area_percent=metadata['selected_area_percent'], calibration=study['calibration'],
                **{k: metadata.get(k) for k in ('model_ref', 'model_sha256', 'self_applied', 'training_image_ids', 'model_origin', 'external_training')}))
        if not manifest['results']:
            raise ValueError('No results remain after excluding self-applied images.')
        archive.writestr('manifest.json', json.dumps(manifest, indent=2, allow_nan=False))
        stream = io.StringIO(newline='')
        fields = ['file', 'image', 'image_id', 'version', 'classifier', 'model_version', 'phase', 'cutoff_percent', 'selected_area_percent', 'self_applied']
        writer = csv.DictWriter(stream, fields, extrasaction='ignore'); writer.writeheader(); writer.writerows(manifest['results'])
        archive.writestr('areas.csv', stream.getvalue())
    return manifest
