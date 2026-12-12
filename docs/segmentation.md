# Fiji / Weka segmentation

The **Segmentation** workspace follows **Import → Prepare → Train → Output → Compare**. It controls a separately installed Fiji with Trainable Weka Segmentation; images and computation stay on the local computer. **Fiji settings** detects common installation locations and lets you select an executable. Saved results remain reviewable without Fiji. See [Windows Fiji installation](../SETUP.md#fiji-for-segmentation-on-windows) for folder and launcher examples. The workspace opens in **Import**, including when switching projects or studies; enter Prepare to generate initial sets automatically.

## Projects and studies

Choose a project, then **New study…**. A study contains multiple images and training sets. The selector opens one study at a time; All projects lists studies across projects without combining their images. Imported studies carry an **Imported** label.

**Project settings…** uses the shared Workbench source/output settings. The **Figures & Segmentation** folder column controls both modes independently of TEM and AZtec. Segmentation can use SEM and optical images excluded from TEM. Outputs follow the selected project.

**Delete study…** removes a study from the active list, retaining its files; **Deleted studies…** restores it. Active Fiji work blocks deletion. This normal UI action is recoverable.

**Export study…** saves a portable ZIP containing original photos, sidecars, specimen crops, drafts, all saved training history, classifiers, frozen training inputs, probabilities, preparation rows and review cutoffs. Removed images and deleted versions are included. Finish the study's Fiji jobs first. Missing originals are reported; available specimen pixels are still included. Separately downloaded files are not collected automatically.

**Import study…** asks for a ZIP and destination project, with an optional name. It verifies integrity and creates a separate study with remapped image/model references. Matching names receive an imported suffix. Bundled files and subsequently added images stay in Workbench's app-data folder, independently of the project's output folder. On macOS this is `~/Library/Application Support/TEM Workbench/segmentation/imported-studies/`. Unsupported study workflows are rejected without importing their files.

## Import

**Add images…** opens the same thumbnail browser as Figures, with search, folder/type filters and multi-selection. Images already in the study are marked. Select up to 250 images, then review inferred sample/condition, crop and physical calibration before importing. Manual corrections take precedence over suggestions.

Sample suggestions use the selected file list: `B11-1`, `B11-2`, and `B14-1` establish B11/B14 samples with numbered replicates. Plain B11 and B14 remain distinct. Explicit sample metadata wins; `_1`, `rep1`, `field1` and similar suffixes are also recognised. Magnification and named treatment tokens can separate the sample prefix from conditions. A lone ambiguous hyphen-number name stays unchanged for review. Successful imports close the dialog onto the Import gallery. Stopped or failed imports stay open with their progress and retry controls.

The Import page displays all imported images, grouped using the current Prepare settings. Each card opens **Image details**, combining sample/condition editing with Figures acquisition metadata, source evidence, footer OCR, sidecars and calibration. A sample dropdown selects an existing name or adds a new one. Review X/Y pixel sizes or the printed bar value, unit and measured width. Magnification and kV can come from the footer or metadata; conflicting evidence is flagged. Neither filename magnification nor TIFF print DPI alone establishes a physical pixel scale.

Footer cropping preserves the original image. Re-detection keeps manual corrections. Replacing an image or crop creates a new specimen input rather than changing saved training history.

**Remove** on an Import image card (also **Image details → Remove from study**) hides an image while retaining its files, strokes and saved results. Undo or **Removed images…** in Import restores it. Removal is blocked during relevant Fiji work.

## Prepare

Choose whether to group by sample, condition, and which condition fields to use. Magnification and accelerating voltage are available; working distance is off by default. Review extracted values and resolve conflicts. These groupings remain editable and also organize the Import gallery.

Entering Prepare for an unplanned study automatically creates one editable training set per group, preferring an annotated image and otherwise choosing the first image. Other group members become application targets. Returning to Prepare preserves existing plans, including deliberately emptied ones. **Create sets from groups… / Rebuild from groups…** remains available to preview and apply a new grouping, retaining existing training-image choices within each new group where possible. It preserves all saved strokes, models and results.

For already-imported filename-based samples, **Review values… → Suggest samples** stages contextual suggestions without replacing custom names or current edits. Review and save them, then use **Rebuild from groups…** if the training sets should follow the corrected groups. **Read footer metadata** refreshes acquisition values for review, retaining manual corrections. It does not change saved pixel calibration: review calibration separately in Image details. Scale-label OCR compares natural readings at multiple sizes rather than forcing a unit; unresolved unit disagreements remain unknown.

Each row has **Train on / Classifier** on the left and **Apply to** on the right. Choose one or several training images, and select the additional images that should receive that classifier. Move cards between columns with the arrow. **+ Add training row** adds a manual set. **Rename** changes a set's display name; otherwise rows use Training set 1, 2, and so on. Numbered classifier versions are kept internally for reproducibility and are hidden in this workflow.

**Use existing classifier…** lets a row use a model already trained in another study or project. The chooser groups trained sets by project and study, with a **Condition** filter that includes every condition in a pooled training set. **Classifier details** shows classes, settings and source training information. Selecting a model keeps the row's existing images as application targets and leaves their annotations unchanged. Study B receives an independent, fixed copy: later retraining, renaming or deleting Study A does not change it. Use **Change classifier…** to select an updated model, or **Train here instead…** to choose local training images.

**Export classifier…** downloads the row's saved model as a `.tem-classifier.zip`. **Use existing classifier… → Import classifier…** attaches such a file to a row, including in another installation. The package contains the native Weka model, ordered classes, inference settings and training provenance; it does not contain study photos, strokes or prediction maps. It supports applying the classifier, not resuming its original training. Complete study exports also include these independent models.

When every row uses an existing classifier, **Apply classifiers →** appears in Prepare and proceeds directly to Output. Adding any local training row hides that shortcut, including an unfinished row; use the normal Train stage for mixed studies. Reused classifiers are skipped by training. **Rebuild from groups…** previews the reused rows and retains their selected models and targets, rebuilding local training sets only for the remaining images.

Thumbnails can be toggled. Hover or focus an image label for a larger preview. **N×** means an image is used by multiple training sets; its help lists those sets. **S** means the classifier is applied to one of its own training images. Self-application is automatic; these results can be excluded from charts and exports. Self results help refinement but are not independent validation.

**Continue to Train →** appears above and below the table. Each row reports readiness and its pooled stroke count.

## Train

The guide identifies **Training set N of M · Image N of M**. Previous/Next image stays within that set; the set selector and Next training set move between sets. Label the selected training images in sequence, then use **Train classifiers**. It trains ready changed sets, freezes their inputs and settings, and generates an overlay for every training input. Unchanged models and matching predictions are reused. A force override is explicit.

**Training settings** edits the shared settings from the first training image in the set. Pooled inputs must use matching classes; their combined strokes must cover every class. Features operate in image pixels without automatically rescaling images to match physical magnification.

Select a class and draw. **Width (px)** controls the actual training footprint. **Stroke visibility** only controls its minimum screen width. Clicks and tiny movements do not create strokes. Select strokes, Shift-click to add/remove selections, Reclassify, Erase, Clear, Undo and Redo support refinement. **Classes…** shows a table for adding, renaming and removing classes, including moving or deleting their strokes. At least two classes are required.

Strokes and settings autosave, with pending/error status and retry. A yellow **T** marks untrained annotation changes; green **T** means the image contributed to a classifier and no untrained changes are detected. Hover for details. Add strokes and train again to refine a set.

Training review offers phase selection, probability cutoff, opacity and selected-area measurements below the annotation controls. These overlays are results on the classifier's training inputs. **Hold original** or hold Space to hide the mask; Space-drag still pans. The corner icon opens fullscreen with drawing and mask controls. Escape closes an open class popup/dialog before exiting fullscreen.

**Apply classifiers** sits beside Train. Green means every prepared set is ready; a partial application names the ready count and identifies incomplete training. Application uses the saved models and does not learn from target-image strokes. One managed Fiji job runs at a time; the activity popup names the target image prominently and the classifier underneath. **Fiji jobs** shows history. Cancellation only affects Workbench-owned processes.

## Output

Outputs are grouped by training set, with training images on the left and additional applications on the right. Self-applied results come first and carry **S**. Only the newest classifier per family is shown. When its output is missing, the image needs application; an older result is not silently substituted.

Each image has independent phase, cutoff, overlay and opacity controls, an area percentage, zoom and fullscreen review. **Image size** adjusts the cards and is remembered; the default is 150% of the former size. Scrolling, polling and completion of another image retain existing loaded viewers and their settings.

Navigation preference is shared at the top. Trackpad uses scroll to pan and Shift-scroll to zoom; Mouse reverses these. Pinch or Ctrl/Command-wheel zooms. Fit recentres the image. Zoom-out is bounded near Fit; panning stops at image edges. Area measurements always cover the complete specimen crop, regardless of zoom.

The area plot can be filtered by training set and phase. Include or exclude self-applied results. **Export…** consolidates CSV/JSON area data and ZIP exports of TIFF masks, PNG masks or PNG overlays. Choose training sets, phase, self inclusion and overlay opacity. Exports retain calibration, cutoffs and exact model provenance even though version numbers are hidden in the UI.

**Link phases…**, beside each image's Phase selector, saves a named analysis group in the current study. For example, name it **Alpha**, select Light Alpha and Dark Alpha, and choose **Save for study**. The group appears as **Alpha · linked** in Output and Compare wherever every component class is available, including after reload or study export/import. Use the Saved group chooser to rename, edit or remove a definition. Classifiers and their original classes stay unchanged; classifier-only exports and reuse do not carry these study settings.

Each component retains its own slider. The linked mask selects pixels passing either threshold and counts overlaps once; probabilities are not summed. The current display selection and per-image thresholds remain browser preferences. **View & export → Mask TIFF/PNG** exports the combined mask; TIFF retains the group definition, component thresholds and areas, union rule and calibration. Area CSV/JSON exports include selected saved groups alongside their component measurements; **All phases** includes all compatible groups. The area table and cutoff curves remain individual class measurements, and bulk mask ZIPs remain individual class masks. Select a native Phase to view it alone without deleting the study group.

## Compare

Compare automatically loads 1–4 selected results. A single result allows mask review with one trained classifier. Image menus are grouped by training set, with concise image names within each group.

- **Same image:** compare distinct classifiers on one image with linked pan and zoom. Changed from A and Hold A use corresponding pixels. Applying an unchanged classifier to the same pixels is not a new comparison candidate.
- **Different images:** compare distinct images using the same or different classifiers. Pan independently. Optional **Link zoom** shares numeric zoom percentages while preserving separate pan positions; Fit fits each image separately. Linked zoom does not match physical magnification or register images.

Choose a phase or saved study group shared by the selected results, or use **Link phases…** to save a named union with independent sliders. Every panel has a separate cutoff and area percentage. **Link panel cutoffs** is optional; it links the same phase across panels, while linked phases retain separate thresholds. All selected curves appear in the charts with matching panel colours; settings comparison shows frozen training settings and stroke counts.

**Export comparison HTML** embeds the selected probability maps, source previews, controls, charts and image exports for offline review. Link-zoom and cutoff preferences are retained. Per-panel mask TIFF/PNG and overlay PNG exports use that image's dimensions and calibration.

A cutoff is a model-score threshold, not a statistical confidence bound. Area is the fraction of all specimen pixels with probability at or above the chosen cutoff. Integer-percentage previews preserve masks at all 101 available cutoffs; original float probabilities remain canonical. Changed area or agreement on a training image does not establish improved accuracy. Use held-out images or regions for independent evaluation.

## Storage and verification

`.tem-segmentation.json` beside the folder configuration indexes the workspace. Image folders live under the project's output location at `segmentation/<image-id>/`; the internal filename `study.json` remains for compatibility. `draft.json` is revision checked and atomically replaced. `versions/` retains verified immutable artifacts. `.tem-segmentation-models/` beside the index stores independent classifiers; models imported with a complete study remain in that study's app-data storage. `.tem-segmentation-runtime/` holds request snapshots, progress, logs and recovery data. Back up the index, image folders and independent model folders together, or export complete studies.

Native checks used macOS ARM64, ImageJ 1.54p, Weka Segmentation 4.0.0 and Java 21. Saved strokes round-tripped exactly; a full 6k retrain reproduced baseline probabilities pixel for pixel. Pooled training combined differently sized images with complementary annotations and predicted a separate image without transferring strokes. Native Windows Fiji execution remains unverified. See the [implementation plan](implementation-plan.md) for validation and future proposals.
