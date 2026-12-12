# U-Net for alloy segmentation

**Design proposal · based on [Workbench v1.0.46 at `eed18e4`](https://github.com/pKai3/tem-workbench/tree/eed18e4afd7b831d96a8b843cab3beb6a8517ab9).** The [implementation plan](implementation-plan.md#u-net-promotion--future-proposal-not-part-of-this-release) tracks approval and priority. The [released workflow](segmentation.md) uses Fiji and Trainable Weka Segmentation.

## What would change for the operator?

Start with a saved Weka training set. In **Output**, choose **Prepare U-Net dataset**. Reserve independent specimens before opening suggested masks for correction. On the training specimens, review representative regions and correct Weka’s suggestions. Train a second model on the original grayscale pixels paired with those labels. Once trained, U-Net can segment a new micrograph directly, without running Weka first.

The proposed first experiment measures **β area fraction in two-phase α + β titanium backscattered-electron (BSE) images**. It tests whether one model can handle changes in contrast and lath morphology across specimens. Other image types, phase systems and measurements need their own evidence.

```mermaid
flowchart TD
    S["Images and acquisition records"] --> G["Lock specimen groups before tiling"]
    W["Saved Weka model"] -->|Training history| G
    G -->|Train| R["Review regions and correct labels"]
    W -->|Suggested masks| R
    R --> D["Freeze crops, labels and ignored pixels"]
    D --> U["Train U-Net locally"]
    G -->|Validation| V["Independent human masks"]
    V --> C["Select checkpoint and cutoffs"]
    U --> C
    C --> M["Freeze both models and settings"]
    G -->|Test| T["Unseen specimens with blind labels"]
    M --> E["Score Weka and U-Net on identical pixels"]
    T --> E
    E --> O["Compare overlap and phase-fraction error"]
```

| Stage | Proposed behaviour |
| --- | --- |
| Import | Keep the existing footer removal and crop review. Confirm specimen identity, acquisition, modality and X/Y pixel size. |
| Prepare | Show the pinned Weka teacher, class mapping, split by specimen and labelled area by source. Preview exclusions before freezing. |
| Train | Review image/mask pairs, paint corrections or mark uncertain pixels, then explicitly train or resume. Show progress, errors and cancellation. |
| Output | Keep separate Weka and U-Net result groups. Apply a selected U-Net to chosen compatible crops. Allow review of saved maps even without either runtime. |
| Compare | Link the same crop and phase across models. Show differences, the independent reference where available, and separate counts for training, validation and test groups. |

The Output action would open a draft in Prepare. Corrections would live in a separate revision-checked layer so the Weka strokes stay intact. The operator could preview the labelled area, ignore mask and class balance before freezing the dataset. A direct engine selector remains an alternative. Neither path needs the retired Advanced study workflow.

## What the papers establish

[Brooke et al. (2026)](https://doi.org/10.1007/s40192-026-00489-8) used 36 manually refined image/mask pairs from 17 samples for their titanium model. Their reference 15 is [Ronneberger, Fischer and Brox (2015)](https://arxiv.org/abs/1505.04597), the source of the encoder, decoder and skip connections. Brooke et al. started from thresholded images. Using reviewed Weka predictions as initial labels is a Workbench proposal.

**Why measure two outcomes?** In [Figure 4 and Table 1](https://link.springer.com/article/10.1007/s40192-026-00489-8), six withheld regions came from samples represented in training. Only region **g** came from an unseen sample. There, U-Net had lower Dice loss than OpenCV (0.028 versus 0.044), yet its α area differed from the manual mask by 3.35 percentage points versus 0.01 for OpenCV. Opposing errors can cancel in an area total. The study did not benchmark Weka.

The authors link [training data and weights](https://doi.org/10.5281/zenodo.23148510). Treat those as a possible external benchmark. File contents, preprocessing, class polarity and reuse terms need verification before any import. The pilot can train locally without that package.

## Build the dataset

1. **Pin one teacher version.** Resolve its saved model reference, checksum, ordered classes and every pooled input. Verify each chosen output against that teacher, source pixels and crop. Read float planes from the saved result. Use `source.tif` for image data. The contrast-adjusted PNG, overlay and integer preview scores lose information.
2. **Assign whole groups.** Group by confirmed physical specimen, joining related acquisitions, overlapping fields, replicates, reimports, identical pixels and recrops of one source. Keep every connected group in one split. Mutable Prepare groups, filenames and magnification are insufficient evidence of independence. Put groups already used to fit Weka, tune cutoffs or guide corrections into training or exclude them. Lock the split before sampling, normalization fitting or augmentation.
3. **Collect independent references.** For validation and test, annotate preselected regions on original pixels with both predictions hidden. Freeze reference masks before revealing results. Exclude unlabelled pixels. Corrections made while viewing a prediction stay marked as assisted. Unknown teacher history, uncertain group separation or insufficient independent groups restrict the run to exploratory review.
4. **Map classes explicitly.** The [recorded Ti–3Fe example](https://github.com/pKai3/tem-workbench/blob/eed18e4afd7b831d96a8b843cab3beb6a8517ab9/docs/implementation-plan.md#L243) has Beta, Bright Alpha and Dark Alpha. For a confirmed two-phase crop, map Beta to β and add both α probability planes **before** thresholding. Preserve the original three channels. Require explicit mapping of every class and reject an incompatible two-phase interpretation.

For training, store aligned label and origin arrays in specimen coordinates. Show counts for each class and origin. The following rules apply in order.

| Pixel | Training rule |
| --- | --- |
| Outside the selected region, excluded, contradictory or padded | Ignore in every loss term. Resolve conflicts before using the pixel. |
| Human label or correction | Use the recorded class within its actual pixel footprint. Keep assisted edits distinct from blind labels. |
| Reviewed Weka suggestion | Optionally use the unique winning mapped class if it clears its frozen class cutoff. Retain teacher identity and a separately recorded loss weight. |
| Remaining pixels, including gaps between strokes | Ignore. Never infer background from missing strokes. |

For example, Weka scores of `0.40, 0.35, 0.25` in the order above yield β = 0.40 and α = 0.60. With a 0.70 suggestion cutoff this pixel is ignored until corrected. An explicit β correction would teach β. Accepting an entire suggested region still leaves its unchanged pixels labelled as generated.

## Network and training recipe

Use the alloy paper’s binary [U-Net with a ResNet-18 encoder](https://smp.readthedocs.io/en/latest/models.html#unet) as the starting point. The encoder learns context as resolution decreases. Skip connections return fine boundaries to the matching decoder stages. The proposed tensor sizes below show spatial width × height and feature channels for one tile.

```text
Image 256×256 × 3                              β logit 256×256 × 1
       ↓                                                 ↑
       │                                        Decode 256×256 × 16
       ↓                                                 ↑
Encode 128×128 × 64 ──────── skip ────────────→ Decode 128×128 × 32
       ↓                                                 ↑
Encode   64×64 × 64 ──────── skip ────────────→ Decode   64×64 × 64
       ↓                                                 ↑
Encode   32×32 × 128 ─────── skip ────────────→ Decode   32×32 × 128
       ↓                                                 ↑
Encode   16×16 × 256 ─────── skip ────────────→ Decode   16×16 × 256
       ↓                                                 ↑
       └────────────────── 8×8 × 512 ────────────────────┘
```

- **Scale and intensity.** Keep native sampling for the pilot. Record both pixel pitches in common units, magnification evidence and the accepted acquisition range. Reject unknown or out-of-range scale for validated use. Fit intensity clipping bounds on training pixels only, scale to [0, 1], repeat grayscale into three channels and apply the pinned encoder normalization. Use identical constants on every tile. Never use viewer zoom or per-tile contrast.
- **Fit.** Start from the paper’s ImageNet initialization, 256 × 256 tiles, Adam at 0.0001, batch 4 and up to 100 epochs. Pin the initialization checksum. Use one raw logit per pixel. The paper’s foreground was α. The proposed local model learns β as positive, so its sigmoid gives the β probability `p`. Record this choice in the model.
- **Supervision.** The paper used binary Dice loss. For Workbench, try masked soft Dice on sigmoid probabilities plus masked binary cross-entropy on logits. The second term penalizes false β predictions even on all-α tiles. Weight each valid pixel once in the intersection and each Dice mass, and normalize cross-entropy by total valid weight. Skip zero-weight tiles and require both phases across the training set. Save loss weights, smoothing constant and sampling rules. Transform images, labels and ignore masks together.
- **Selection.** Select the checkpoint on validation groups only. Start at 50% for β and freeze any validation-selected threshold per model before testing. Keep operator review cutoffs separate from the benchmark. A future multiclass model would need one logit per ordered class, softmax and a separate validation run.

## Apply a frozen model

1. Predict overlapping 256 × 256 tiles at stride 128. Reflect the bottom and right edges repeatedly until at least one tile fits and the grid is complete. Use a fixed traversal order. Blend sigmoid probabilities with positive separable weights `w(i) = sin²(π(i + 0.5) / 256)` per axis. Divide by accumulated weight at each pixel, verify full coverage and trim to the exact crop. Never stitch binary masks.
2. Optionally repeat for a horizontal flip, vertical flip and 180° rotation. Undo each transform on its stitched map before averaging all four probabilities. Keep a per-pixel variance map. With four views, report **flip consistency** as `100 × (1 − mean population variance / 0.25)` following the paper’s Eq. 3. Omit it for a single pass. A consistently wrong prediction can also have zero variance.
3. Save ordered float32 TIFF planes `[Beta, Alpha] = [p, 1 − p]` at the original dimensions. Check finite values, bounds and per-pixel sums within `1e-4`. Preserve the crop origin and both calibration axes. Flag subsequent calibration changes and keep the inference snapshot reproducible.
4. For a two-phase measurement use **one partition**. Assign β when `p ≥ cutoff / 100`, otherwise α. This resolves ties once. Keep Workbench’s existing independent per-phase cutoffs for exploratory overlays and single-mask exports. Those masks can overlap or leave gaps. Record the rule and denominator with every measurement.

## Workbench integration

| Boundary in v1.0.46 | Proposed extension |
| --- | --- |
| [Server](../tem_workbench/app/server.py) and [segmentation service](../tem_workbench/segmentation/service.py) | Add `unet-preview` and `unet-freeze` actions under `/api/segmentation/`. Dispatch `run` by engine before the Fiji availability check. Default existing requests to Weka. Use the same status, cancellation and single-job queue. |
| [Workflows](../tem_workbench/segmentation/workflows.py) and [classifier catalogue](../tem_workbench/segmentation/classifiers.py) | Add study-scoped U-Net families with their own dataset and application targets. Preserve Weka rows, assignments, draft parents and latest-model selection. Resolve a pinned model by engine and checksum. Never invoke `promote-basic-study` or link the candidate into a Weka row. |
| [Store](../tem_workbench/segmentation/store.py) and [archives](../tem_workbench/segmentation/archives.py) | Add explicit model and prediction schemas alongside the Weka session reader. Stage, hash, verify and publish atomically. Extend study archives for datasets, weights, predictions and evaluation reports. Validate dependencies before remapping local IDs. Keep v1 studies readable and reject unsupported schemas before registration. |
| [Output](../web/segmentation-output.js), [Compare](../web/segmentation-compare.js) and [exports](../tem_workbench/segmentation/output_exports.py) | Enumerate candidate families alongside training rows. Resolve model hashes through the pinned reference in place of the fixed `classifier.model` filename. Preserve **S** for direct training inputs and self-exclusion across charts and exports. Show teacher exposure, split and unknown history separately. |

**Comparison after retraining.** Ordinary browsing would keep its latest-model rule. Opening an evaluation would load the two exact saved versions, even after a newer Weka model appears. Today Compare matches class names literally. Project the saved class mapping on the server using float planes before creating preview scores, charts or portable HTML. This lets a three-class Weka model supply the same α and β views as U-Net.

**Local execution.** Run a separate optional Python worker with pinned PyTorch and segmentation-models-pytorch versions. Leave the ordinary desktop install unchanged. Probe the selected GPU and offer a bounded CPU fallback. Check batch size, memory and disk before launch. Accumulate in strips for large images. Include the store’s full-plane validation cost in the limit until a streaming validator exists.

**Isolation.** The service writes a job snapshot containing only training and validation inputs. The training worker fits on training pixels and uses validation for selection. A separate evaluation job receives frozen models and the reserved images. Only the scorer receives test labels. Changes to a test mask create a new evaluation record without invalidating training.

| Immutable record | Contents used for replay and duplicate detection |
| --- | --- |
| Dataset | Source and crop pixel hashes, ROI, calibration, specimen groups and split, teacher and output hashes, class mapping, cutoffs, review revisions, training labels, origin maps and validation references |
| Training run | Dataset hash, model architecture, initialization, recipe, seed, code and library versions, device, validation history, chosen checkpoint and weights hash |
| Prediction | Engine, exact model and weights, target pixels and calibration, preprocessing, tiling, transforms, class order and probability checksum |
| Evaluation | Both frozen model references, human reference hashes, eligibility and exclusions, cutoffs, per-group results and counts |

Derive duplicate keys from input content and settings, independent of local archive IDs. Verify outputs by checksum. A changed correction creates a new dataset. A changed display cutoff reuses the probabilities. On interruption, retain the last complete local checkpoint with weights, epoch, optimizer, sampler and random state. Resume explicitly only with matching inputs and runtime. Failed or cancelled work must leave the previous model and results available.

## How to decide whether it helps

Run the pinned Weka and U-Net models on the same untouched test specimens. Compare each with the same blind masks. Report β Dice and intersection over union, false-positive and missed-pixel maps, and signed and absolute β area error in percentage points. Use identical valid pixels for both models. Limit area claims to fully annotated regions. Mark empty overlap denominators unavailable. Report coverage, exclusions and results per specimen before averaging specimens equally.

An absent **S** badge alone cannot establish independence. On validation groups, where coverage permits, compare training on human labels alone with training that also uses Weka suggestions. Agree on acceptable phase-fraction error and mask overlap before opening the test results. If a test specimen informs retraining, retire it from subsequent independent tests. Defer lath width, mean linear intercept and 3D interpretation until separately validated.

**Checks before adoption.** Exercise duplicate and recropped images, edited group names, unknown ancestry, cutoff ties, reversed polarity, odd image sizes, seam artefacts and anisotropic calibration. Verify cancellation, resume, archive round trips, offline review, failure rollback and unchanged Weka behaviour. Measure memory, run time and prediction reproducibility on native Windows and macOS using bounded CPU execution and each supported accelerator.

**Design check on `eed18e4`.** Overlap blending and inverse flips reproduced synthetic probability fields exactly at 29 × 13, 256 × 256, 513 × 377 and 2560 × 1914. On the 513 × 377 fixture the existing store preserved the crop and unequal X/Y calibration across all 101 integer β cutoff exports. These checks exercised array geometry and the current TIFF contract only. No network was trained and no segmentation accuracy was measured.
