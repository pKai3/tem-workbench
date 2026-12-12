# Standalone Beta U-Net trial

This optional experiment distils reviewed Weka masks into a small U-Net. It runs separately from Workbench and never starts Fiji or edits a study. The first target is **Beta versus non-Beta**: Weka Beta ≥50% is class 1, its complement is class 0, and Impurities ≥90% overrides either with ignore label 255. Light/Dark Alpha probabilities and thresholds are not used. Ignored pixels remain in the greyscale input but contribute no training loss or evaluation score.

These are Weka **pseudo-labels**, not independently annotated ground truth. Teacher agreement does not establish improved scientific accuracy. Exclusion masks still come from the frozen teacher outputs: this two-class model does not learn to identify impurities. On new data, a separately reviewed exclusion mask would be needed to report material-only fractions.

## Environment

From the repository root, use an isolated Python 3.14 environment:

```sh
python3.14 -m venv .venv-unet
.venv-unet/bin/python -m pip install -r experiments/unet/requirements.txt
```

On Windows, use `py -3.14` to create the environment and `.venv-unet\Scripts\python.exe` for subsequent commands. PyTorch is optional and is not added to Workbench's installation requirements. See [PyTorch installation](https://pytorch.org/get-started/locally/) and [Apple MPS support](https://docs.pytorch.org/docs/main/notes/mps.html). `--device auto` selects CUDA, MPS or CPU; an explicit unavailable device fails rather than silently changing the run.

## Freeze, fit, inspect

```sh
.venv-unet/bin/python -m experiments.unet freeze \
  --index .tem-segmentation.json --study 'U-Net Pipeline 2' \
  --train-samples B11 --test-samples B14 \
  --output output/unet/trial/dataset

.venv-unet/bin/python -m experiments.unet train \
  --dataset output/unet/trial/dataset --output output/unet/trial/run

.venv-unet/bin/python -m experiments.unet predict \
  --dataset output/unet/trial/dataset --checkpoint output/unet/trial/run/model.pt \
  --output output/unet/trial/predictions
```

If a study name occurs in multiple projects, specify `--project PROJECT_ID`. Set `--beta-phase`, `--beta-cutoff`, `--exclude-phase` and `--exclude-cutoff` when freezing; an empty `--exclude-phase ''` disables exclusion. Use new output directories: existing datasets and runs are never overwritten. `predict` evaluates the frozen dataset, including the held-out images; it is not a general Workbench inference integration.

Freezing selects the latest completed probability result for every active image in the requested samples. It verifies probability, specimen and referenced teacher-model checksums, rejects mixed teachers or pixel scales, and records exact image/version/model references, class ordering, crop, calibration, training provenance and thresholds. Originals become `image.tif`; indexed targets become `labels.png` (0 non-Beta, 1 Beta, 255 ignore). The teacher Beta probability plane and complete result metadata are also copied. `manifest.json` hashes every frozen file. Images are split by sample **before tiling**, identical pixels across splits are rejected, and known Weka fitting on a held-out sample is rejected.

The default fixed budget is 12 epochs ×32 batches ×4 randomly cropped 256-pixel tiles, with flips and right-angle rotations. The three-level U-Net starts at 16 channels. Each original greyscale specimen is normalized using its own 1st/99th percentiles, clipped to [0,1], with no physical resampling. Training uses unweighted cross-entropy with [ignore_index=255](https://docs.pytorch.org/docs/stable/generated/torch.nn.modules.loss.CrossEntropyLoss.html). The final epoch is used without selecting on B14. The seed, software version, optimizer, model state, RNG state, loss history and run configuration are saved. GPU runs are not promised to be bitwise reproducible. Load only your own checkpoints; the reader uses [`weights_only=True`](https://docs.pytorch.org/docs/stable/generated/torch.load.html).

Inference uses overlapping native-resolution tiles with weighted blending and full edge coverage. Each image gets float `beta-probability.tif`, indexed `labels.png`, a binary `beta-mask.png`, and an interactive original/Weka/U-Net comparison. Calibration and source provenance live in the dataset manifest and JSON report; inference TIFFs do not embed physical calibration tags. `report.html` embeds lossless PNGs at the complete native pixel dimensions and opens on a held-out image. Use **100%** or zoom further, drag any pane to pan all three, adjust opacity, or switch to binary masks. Fit is only a display zoom: no specimen pixels are discarded. Keyboard arrows pan; +/− zoom; Space temporarily hides masks. PNG downloads retain native dimensions. The viewer works as one HTML file; retain the frozen dataset alongside it if you also need its Original TIFF links. Area excludes ignored pixels; the ordinary Workbench coverage display uses the whole specimen, so denominators differ slightly. Inference timing excludes image loading and report writing. It is not a measured speedup over Fiji.

To refresh a report from existing saved predictions without retraining or inference:

```sh
.venv-unet/bin/python -m experiments.unet report \
  --dataset output/unet/trial/dataset --predictions output/unet/trial/predictions
```

This replaces only the generated `report.html`; the checkpoint, probabilities, labels, frozen inputs and `report.json` measurements stay unchanged. Report generation needs NumPy/Pillow but does not import PyTorch.

## First local run: 12 December 2026

Three B11 images trained the U-Net; B14-5 was held out from both U-Net fitting and the source Weka classifier. Weka itself was fitted on B11-2. The 12-epoch Apple MPS fit took 25.35 seconds. Held-out Beta Dice agreement was **0.9142**, IoU **0.8419**, with **10.21%** U-Net Beta versus **11.28%** Weka Beta among material pixels (−1.07 percentage points). Native-resolution B14 inference took 1.40 seconds. This is one held-out image and an initial fixed-budget result, not evidence of superiority over Weka. No further tuning used B14.

Generated research files are ignored under `output/unet/beta-trial-20261212/`. The portable code and synthetic tests contain no research pixels.

```sh
.venv-unet/bin/python -m unittest tests.test_unet_trial
```

The normal Workbench environment runs the data-rule tests and skips the optional PyTorch smoke test. The isolated environment additionally tests fitting, checkpoint loading, tiled inference, dimensions and ignore-mask retention end to end.
