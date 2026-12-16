"""Advisory JVM heap ranges for our grayscale Weka training/review pipeline.

Allocation model: Fiji Trainable_Segmentation 4.0.0 FeatureStack.updateFeaturesMT,
createInstances and WekaSegmentation.applyClassifier. Feature pixels are floats;
classification also materialises a DenseInstance (double attributes) per pixel.
https://github.com/fiji/Trainable_Segmentation/tree/master/src/main/java/trainableSegmentation

These are planning ranges, not measured peaks or guarantees. Object layout,
forest shape, ROI sampling, temporary filters and garbage collection vary.
"""
from __future__ import annotations

import math

from .store import FEATURES, settings, signature

GIB = 1024 ** 3  # Fiji's --mem=Ng; the existing UI calls this GB.


def feature_planes(cfg):
    """Count the float planes produced by the supported grayscale features."""
    enabled = set(cfg['enabled_features'])
    if enabled - set(FEATURES):
        raise ValueError('Unrecognised training features')
    lo, hi = cfg['minimum_sigma'], cfg['maximum_sigma']
    scales, sigma = 0, lo
    while sigma <= hi:
        scales += 1
        sigma *= 2
    count = 1  # original image
    for name in enabled:
        if name == 'Hessian': count += 8 * (scales + (lo < 2))
        elif name == 'Sobel_filter': count += scales + (lo < 2)
        elif name == 'Difference_of_gaussians': count += scales * (scales - 1) // 2
        elif name == 'Membrane_projections': count += 6
        elif name in ('Structure', 'Entropy'): count += 4 * scales
        elif name == 'Neighbors':
            # Fiji casts these two settings to integers for this feature.
            sigma, maximum = int(lo), int(hi)
            if sigma < 1:
                raise ValueError('Neighbors needs a minimum scale of at least 1 for a RAM estimate')
            while sigma <= maximum:
                count += 8
                sigma *= 2
        else: count += scales
    return count


def labelled_samples(image, draft):
    """Approximate ROI samples without loading/rasterising the source image.

    Filled/imported ROIs use their bounding area, deliberately conservative.
    Line ROIs use length × brush width. Overlaps may be sampled more than once.
    """
    total = 0
    pixels = image['width'] * image['height']
    for stroke in draft['strokes']:
        points = stroke['points']
        width = max(1, stroke.get('stroke_width', 1))
        if stroke.get('encoded_roi'):
            xs, ys = zip(*points)
            area = (max(xs) - min(xs) + width + 1) * (max(ys) - min(ys) + width + 1)
        else:
            length = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(points, points[1:]))
            area = (length + 1) * width + math.pi * width ** 2 / 4
        total += min(pixels, math.ceil(area))
    return total


def pixel_memory(pixels, planes, classes, cfg, runtime):
    """Shared classification allocations, driven by the image being processed."""
    if pixels <= 0 or classes < 2: raise ValueError('Image dimensions or classifier classes unavailable')
    threads = max(1, int(runtime.get('threads', 2)))
    features = 4 * planes * pixels
    dense = (8 * (planes + 1) + 64) * pixels
    probabilities = (20 * classes + 8) * pixels
    scratch = 4 * pixels * (8 + 3 * threads + (16 if 'Neighbors' in cfg['enabled_features'] else 0))
    return features + dense + probabilities, features + dense + max(probabilities, scratch)


def application_estimate(image, model, runtime):
    """Saved model settings/classes, target crop, and model-loading allowance.

    Serialized forests are smaller than the loaded Java objects. A deliberately
    broad 4–16× allowance covers this expansion; it is not an upper bound.
    Targets' strokes/settings and training-image dimensions are irrelevant.
    """
    try:
        if not model.get('settings') or not model.get('classes'):
            raise ValueError('Classifier settings or classes unavailable')
        cfg = settings(model['settings'])
        planes = feature_planes(cfg)
        pixels = image['width'] * image['height']
        low, high = pixel_memory(pixels, planes, len(model['classes']), cfg, runtime)
        size = model.get('model_bytes')
        if size is None or size <= 0: raise ValueError('Classifier size unavailable')
        lower = 1.08 * (.4 * GIB + low + 4 * size)
        upper = 1.30 * (.75 * GIB + high + 16 * size)
        return dict(available=True, lower_gb=math.ceil(lower / GIB * 10) / 10,
                    upper_gb=math.ceil(upper / GIB * 10) / 10, feature_planes=planes,
                    largest_pixels=pixels, width=image['width'], height=image['height'])
    except (KeyError, TypeError, ValueError, OverflowError) as exc:
        return dict(available=False, reason=str(exc))


def training_estimate(inputs, runtime):
    """inputs are (cropped image metadata, saved draft) pairs in training order.

    The bridge pools labelled instances, processing each input sequentially,
    then trains and reviews the images. Use the largest image, not the sum of
    complete feature stacks. Independent training sets also run sequentially.
    """
    try:
        if not inputs: raise ValueError('Choose training images')
        cfg = settings(inputs[0][1]['settings'])
        planes = feature_planes(cfg)
        pixels = max(image['width'] * image['height'] for image, _ in inputs)
        if pixels <= 0: raise ValueError('Image dimensions unavailable')
        classes = len(inputs[0][1]['classes'])
        samples = sum(labelled_samples(image, draft) for image, draft in inputs)
        low, high = pixel_memory(pixels, planes, classes, cfg, runtime)
        pooled = samples * (12 * (planes + 1) + 96)
        # Forest size depends on separability; upper allowance includes class
        # balancing / ROI sampling uncertainty and per-tree nodes + indices.
        forest_low = samples * cfg['trees'] * 12
        forest_high = samples * cfg['trees'] * 64
        lower = 1.08 * (.4 * GIB + low + pooled + forest_low)
        upper = 1.30 * (.75 * GIB + high + 2 * pooled + forest_high)
        return dict(available=True, lower_gb=math.ceil(lower / GIB * 10) / 10,
                    upper_gb=math.ceil(upper / GIB * 10) / 10, feature_planes=planes,
                    largest_pixels=pixels, training_images=len(inputs), labelled_samples=samples,
                    fingerprint=signature({'inputs': [(i['id'], i['width'], i['height'], i.get('source'), d) for i, d in inputs],
                                           'runtime': runtime, 'estimator': 1}))
    except (KeyError, TypeError, ValueError, OverflowError) as exc:
        return dict(available=False, reason=str(exc))


def study_estimates(workflows, images, drafts, runtime):
    images = {i['id']: i for i in images if not i.get('removed_from_study_at')}
    estimates = {}
    for workflow in workflows:
        for row in workflow.get('classifier_rows', []):
            if row.get('source') == 'saved': continue
            ids = row.get('training_images', [])
            if any(sid not in images or sid not in drafts for sid in ids):
                estimates[row['id']] = dict(available=False, reason='A training image is unavailable')
            else:
                estimates[row['id']] = training_estimate([(images[sid], drafts[sid]) for sid in ids], runtime)
    return estimates


def preparation_estimates(workflows, images, drafts, runtime, catalog):
    """Cheap planning guidance; Apply rechecks actual saved model and pixels."""
    images = {i['id']: i for i in images if not i.get('removed_from_study_at')}
    families = {f['id']: f for f in catalog}
    estimates = {}
    for workflow in workflows:
        for row in workflow.get('classifier_rows', []):
            ids = list(dict.fromkeys(row.get('training_images', []) + row.get('apply_images', [])))
            targets = [images[sid] for sid in ids if sid in images]
            if not targets: continue
            largest = max(targets, key=lambda i: i['width'] * i['height'])
            family = families.get(row.get('classifier_id'), {})
            model = next((v for v in family.get('versions', []) if v['ref'] == row.get('model_ref')), None)
            if row.get('source') == 'saved':
                estimate = application_estimate(largest, model or {}, runtime)
            else:
                inputs = [(images[sid], drafts[sid]) for sid in row.get('training_images', []) if sid in images and sid in drafts]
                # Before a model exists, use the planned settings and labels.
                # The training range also reserves space for fitting the forest,
                # making this a conservative application planning estimate.
                estimate = training_estimate([(largest, d) if n == 0 else (i, d) for n, (i, d) in enumerate(inputs)], runtime)
            if len(targets) != len(ids): estimate = dict(available=False, reason='A target image is unavailable')
            estimates[row['id']] = {**estimate, 'target_name': largest['name'], 'targets': len(targets),
                                    'planned': row.get('source') != 'saved'}
    return estimates
