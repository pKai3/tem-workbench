"""Read-only Workbench adapter and frozen, sample-disjoint pseudo-label datasets."""
from __future__ import annotations
import hashlib
import json
import shutil
from pathlib import Path
import numpy as np
from PIL import Image

IGNORE = 255

def sha(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''): h.update(block)
    return h.hexdigest()

def read(path): return json.loads(Path(path).read_text())
def write(path, value): Path(path).write_text(json.dumps(value, indent=2, allow_nan=False) + '\n')

def binary_labels(beta, cutoff, exclusion=None, exclusion_cutoff=90):
    if not 0 <= cutoff <= 100 or not 0 <= exclusion_cutoff <= 100: raise ValueError('Cutoffs must be 0–100.')
    for p in [beta] + ([] if exclusion is None else [exclusion]):
        if p.shape != beta.shape or p.ndim != 2 or not np.isfinite(p).all() or p.min() < 0 or p.max() > 1:
            raise ValueError('Probabilities must be finite, aligned 2D arrays in [0,1].')
    labels = (beta.astype(np.float64) >= cutoff / 100).astype(np.uint8)
    if exclusion is not None: labels[exclusion.astype(np.float64) >= exclusion_cutoff / 100] = IGNORE
    return labels

def normalize(array):
    array = np.asarray(array, np.float32)
    if array.ndim != 2 or not np.isfinite(array).all(): raise ValueError('Use a finite greyscale specimen image.')
    lo, hi = np.percentile(array, [1, 99])
    return np.clip((array - lo) / max(float(hi-lo), 1e-6), 0, 1).astype(np.float32), [float(lo), float(hi)]

def freeze(args):
    index_path = Path(args.index).resolve(); index = read(index_path)
    train, test = set(args.train_samples), set(args.test_samples)
    if not train or not test or train & test: raise ValueError('Choose disjoint, nonempty training and held-out sample groups.')
    output = Path(args.output).resolve()
    if output.exists(): raise ValueError('Choose a new dataset directory; frozen datasets are not overwritten.')
    candidates = []
    for sid, folder in index['studies'].items():
        folder = Path(folder); image = read(folder/'study.json'); source = image.get('source', {})
        if image.get('removed_from_study_at') or image.get('study_group') != args.study: continue
        if args.project is not None and (source.get('project_id') or source.get('source_id') or '') != args.project: continue
        if image.get('sample') not in train | test: continue
        candidates.append((sid, folder, image))
    if not candidates or {im['sample'] for _,_,im in candidates} != train | test:
        raise ValueError('Every requested sample must have active images in this study.')
    scopes = {im['source'].get('project_id') or im['source'].get('source_id') or '' for _,_,im in candidates}
    if len(scopes) != 1: raise ValueError('Study name is ambiguous; specify --project.')
    calibration = {json.dumps(im['calibration'], sort_keys=True) for _,_,im in candidates}
    if len(calibration) != 1: raise ValueError('Pixel scales differ. Review a physical resampling recipe before this trial.')
    output.mkdir(parents=True)
    manifest = dict(schema='tem-unet-binary-v1', label_source='Weka pseudo-labels; not independent human ground truth',
        study=args.study, project=next(iter(scopes)), classes=['non-Beta','Beta'], ignore_index=IGNORE,
        recipe=dict(beta_phase=args.beta_phase, beta_cutoff=args.beta_cutoff, exclude_phase=args.exclude_phase,
                    exclude_cutoff=args.exclude_cutoff, rule='Beta >= cutoff; all remaining material is non-Beta; exclusions override both',
                    normalization='per-image percentiles 1 and 99, clip to [0,1]', resampling='none; identical pixel scales'),
        split=dict(train=sorted(train), test=sorted(test), unit='sample; split before tiles; no test-based model selection'), images=[])
    model_hashes, pixel_groups = set(), {}
    try:
        for sid, folder, image in sorted(candidates, key=lambda row: row[2]['name']):
            completed = [(vid, read(folder/'versions'/vid/'session.json')) for vid in image['versions']]
            completed = [(vid,s) for vid,s in completed if s.get('probabilities')]
            if not completed: raise ValueError(f"No completed probability output for {image['name']}.")
            vid, state = max(completed, key=lambda pair: pair[1]['saved_at']); vf = folder/'versions'/vid
            ref = state.get('model_ref') or dict(image=sid, version=vid)
            if 'artifact' in ref:
                mf = index_path.parent / index['classifier_artifacts'][ref['artifact']]['folder']; model = read(mf/'session.json')
                inputs = model.get('external_training', [])
            else:
                mf = Path(index['studies'][ref['image']])/'versions'/ref['version']; model = read(mf/'session.json')
                inputs = model.get('training_images', [])
            model_hash = sha(mf/model.get('classifier','classifier.model')); model_hashes.add(model_hash)
            if model_hash != model['file_sha256'][model.get('classifier','classifier.model')]: raise ValueError('Teacher model checksum mismatch.')
            probability_path = vf/state['probabilities']; probability_hash = sha(probability_path)
            if probability_hash != state['file_sha256'][state['probabilities']]: raise ValueError('Probability checksum mismatch.')
            def probability(name):
                if name not in state['classes']: raise ValueError(f'Missing phase {name}.')
                with Image.open(probability_path) as im:
                    im.seek(state['classes'].index(name)); return np.array(im, np.float32)
            labels = binary_labels(probability(args.beta_phase), args.beta_cutoff,
                                   probability(args.exclude_phase) if args.exclude_phase else None, args.exclude_cutoff)
            with Image.open(folder/'source.tif') as im: array = np.array(im)
            if array.shape != labels.shape or array.shape != (image['height'],image['width']): raise ValueError('Source and label dimensions differ.')
            _, limits = normalize(array)
            pixel_hash = hashlib.sha256(array.tobytes()+str(array.shape).encode()+str(array.dtype).encode()).hexdigest()
            split = 'train' if image['sample'] in train else 'test'
            if pixel_hash in pixel_groups and pixel_groups[pixel_hash] != split: raise ValueError('Identical source pixels occur in both splits.')
            pixel_groups[pixel_hash] = split
            if split == 'test' and any(r.get('image_id') == sid or r.get('group',[None]*3)[2:3] == [image['sample']] for r in inputs):
                raise ValueError('Held-out sample helped train Weka; choose an independent sample.')
            target = output/sid; target.mkdir(); shutil.copy2(folder/'source.tif', target/'image.tif')
            if image['source'].get('specimen_sha256') and sha(target/'image.tif') != image['source']['specimen_sha256']:
                raise ValueError('Specimen checksum mismatch.')
            Image.fromarray(labels).save(target/'labels.png')
            # Preserve the reviewed teacher channel and version record, not mutable live pointers.
            Image.fromarray(probability(args.beta_phase)).save(target/'teacher-beta.tif')
            write(target/'result.json', state)
            counts = np.bincount(labels.ravel(), minlength=256)
            if not counts[:2].sum(): raise ValueError('All pixels excluded in an image.')
            manifest['images'].append(dict(id=sid,name=image['name'],sample=image['sample'],split=split,version=vid,
                source=image['source'],calibration=image['calibration'],shape=list(array.shape),model_ref=ref,
                model_sha256=model_hash,probabilities_sha256=probability_hash,normalization_limits=limits,
                teacher_self_applied=any(r.get('image_id')==sid for r in inputs),teacher_training=inputs,
                counts=dict(non_beta=int(counts[0]),beta=int(counts[1]),ignored=int(counts[255])),
                files={name:sha(target/name) for name in ['image.tif','labels.png','teacher-beta.tif','result.json']}))
        if len(model_hashes) != 1: raise ValueError('Selected outputs use different teachers; choose one reviewed model.')
        manifest['teacher_model_sha256'] = next(iter(model_hashes)); write(output/'manifest.json',manifest)
    except Exception:
        shutil.rmtree(output)  # Only this newly created, incomplete export.
        raise
    print(json.dumps({'dataset':str(output),'images':[{k:r[k] for k in ['name','split','counts']} for r in manifest['images']]}), flush=True)
    return manifest

def load_dataset(folder):
    folder=Path(folder); manifest=read(folder/'manifest.json')
    if manifest['schema']!='tem-unet-binary-v1': raise ValueError('Unsupported dataset schema.')
    samples={part:{r['sample'] for r in manifest['images'] if r['split']==part} for part in ['train','test']}
    if not all(samples.values()) or samples['train'] & samples['test']: raise ValueError('Sample split leaks or is empty.')
    for row in manifest['images']:
        for name, expected in row['files'].items():
            if sha(folder/row['id']/name)!=expected: raise ValueError('Frozen dataset checksum mismatch: '+name)
    return manifest
