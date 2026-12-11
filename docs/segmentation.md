# Fiji / Weka segmentation

The **Segmentation** workspace keeps editable training strokes, versioned classifiers and probability review together. It controls a separately installed Fiji with Trainable Weka Segmentation; images and computation stay on the local computer. If Fiji or Weka is unavailable, setup guidance links the [official Fiji download](https://imagej.net/software/fiji/downloads), plugin help, executable selection and detection retry. Saved results remain reviewable.

## Projects, studies and images

The hierarchy is **Project → Study → Sample → Condition → Image → Saved version**. A study contains multiple images. Samples group specimens; conditions can describe magnification, heat treatment or another acquisition grouping. Each image owns its source pixels, specimen crop, calibration, editable strokes and results. Canvas zoom changes only the view; different acquisitions are not assumed to be registered.

**Project settings…** opens the shared project sources/output configuration available in the other modes. Its **Figures & Segmentation** folder column controls both modes, independently of TEM and AZtec. Segmentation can therefore use SEM and optical folders excluded from TEM. Output folders follow the selected project.

**Add image** opens a thumbnail browser using the same tile renderer and thumbnail service as Figures. Search by filename/subfolder and filter by folder or file type; adjust preview size. Select a single 2D grayscale source, then set its Study, Sample, Condition and optional image label. Existing labels can be changed through **Image details**. The top selectors filter existing images; **Saved version** selects the checkpoint to review.

**Sample** offers existing samples in the selected project/study and **Add new sample…**. The latter opens a name field; the new sample becomes reusable after the image is saved or imported. This selector is used in image details, single-image creation, Weka import and folder import. Conditions remain editable labels; optional immediate-subfolder grouping sets them during folder import. Filenames and image appearance do not automatically determine samples or conditions.

**Image details → Remove from study** hides the image from active image lists and training/group-prediction selection. It keeps source files, strokes, checkpoints and classifier references. Use the immediate **Undo** notice, or **Removed images → Restore** after reopening Workbench, to return it to its original study/sample/condition. Shared classifiers trained on a removed image remain usable; historical training inputs and predictions remain in the classifier panel. Removal is blocked while an active/queued Fiji job uses that image. There is no permanent-delete action here.

**Use Figures crop & metadata preparation** runs the same inspection pipeline as Figures. It retains source metadata, suggests a specimen crop excluding a detected SEM footer, and lets you review the crop and physical calibration. Existing Workbench calibration takes precedence over a fresh estimate. If no scale is available, choose uncalibrated pixels or enter a scale. This preparation is required for sources available only through the shared Figures listing. Originals and existing segmentation images are never recropped automatically.

**Add folder as sample…** imports multiple project images together:

1. Choose the folder. The sample name initially matches its name; choose the study and classes.
2. Include subfolders if desired. **Subfolders become conditions** uses the immediate child folder names, such as `2k` and `6k`; images directly in the selected folder use **Default condition**.
3. Select/deselect thumbnail tiles, then choose **Review import…**. Up to 250 images can be prepared in one batch.
4. Review each image's condition, source-pixel crop and calibration. **Trim detected footer** is optional; metadata is retained either way. Deselect unwanted images before importing.
5. Choose **Import reviewed images**. Progress and errors are shown per image. Stop finishes the current image, and retry skips completed rows. Matching existing imports retain their strokes and results.

**Import Weka session** accepts a checkpoint folder containing `session.json`, `training_image.tif`, class-assigned `training_rois.zip` and any saved classifier. Extract exported checkpoint ZIPs first. A bare `.model` or ARFF cannot recover drawing strokes. An optional original float probability TIFF must match the saved class order. Import verifies and copies artifacts without changing the originals.

## Strokes and classes

Select a class and drag on the image. **Width (image px)** changes the actual training width. A new line must extend at least three screen pixels and one source pixel from its start; clicks and tiny movements do not add strokes or undo entries. Existing saved ImageJ ROIs, including filled areas, are preserved.

**Stroke visibility** defaults to at least two screen pixels so thin traces remain visible when zoomed out. This display preference never changes training width or saved geometry. Choose **Actual width** or a one-to-four-screen-pixel minimum; the info button explains the distinction.

**Select strokes** selects a stroke; Shift/Ctrl/Command-click adds or removes selections. **Reclassify** moves selected strokes to another class. **Delete selected**, Delete/Backspace and **Erase** remove whole strokes. These changes are undoable. The selected-stroke toolbar reserves its space so selections do not move the image.

Classes occupy their own row. **+ Class** and **Classes…** add, rename or remove generic classes. Removing a class can move its strokes to another class or delete them, with Undo. At least two classes are required. The active class has a white outline; class colours remain separate from the site's cyan active-control styling.

The icon at the image's top-right opens **Fullscreen drawing**, showing the raw image with stroke/class controls. Exit with its corner icon or Escape. The full editor keeps save/open/train/settings above the image and places training settings in a popup with presets. Presets set starting parameters; inspect the settings before training.

## Batch image import

**Add images…** opens the shared thumbnail browser with multi-selection across folders and filters. Choose the study and sample, select images (up to 250), then **Review import…**. Each row has an editable condition, crop and calibration. This batch shares the chosen sample and class names; repeat for another sample or use **Add folder as sample…**.

**Suggest conditions** recognizes magnification tokens such as `0.5k`, `6kx` and `x6000`, recorded magnification, explicit condition/treatment metadata and labelled temperature/duration tokens. It also recognizes common named treatments such as aged or annealed. It does not infer experimental meaning from arbitrary numbers. Suggestions show their sources, flag conflicting magnifications and leave unknown conditions for review. Folder/default names are fallbacks. Manual edits survive changes to suggestion controls; **Apply to checked** sets a condition on the checked rows together.

Thumbnails already in the selected study show **In this study**, with sample/condition, and are skipped by Select shown. Other-study membership and removed images are labelled separately. Membership is refreshed after import. No originals or existing training are overwritten; reviewed imports retain Figures metadata and crop/calibration provenance.

## Navigation and saving

Choose **Trackpad** for two-finger scroll to pan and Shift-scroll to zoom, or **Mouse** to reverse those actions. Pinch and Ctrl/Command-wheel always zoom. Pan and space-drag also move the view. The mode is remembered and shared by the editor and comparison views.

The fixed-width **Zoom** dropdown retains **Fit** and percentage presets. Fit recentres the specimen crop. Zoom-out stops at 90% of Fit; lower presets and 100% are disabled when below that limit. Panning stops at image edges; an image smaller than the viewport stays centred on that axis. Zoom follows the pointer until a boundary is reached. Bounds adapt to resizing and are also used in exported HTML comparisons. All area measurements cover the entire specimen crop.

Strokes and settings autosave to disk with pending/error status and retry. **Save version** (previously Save checkpoint) creates an immutable version containing editable ImageJ ROIs and the last compatible classifier. The classifier can predate newer strokes/settings; provenance records that distinction. Saving a version does not retrain it. Working edits already autosave, and training automatically creates a saved version, so this action is useful mainly before substantial edits. **Restore** restores the selected version’s classes, strokes and settings. Inside **Train classifier**, the compact **Version → dropdown → Restore → Export** row sits above the training actions and selects saved image history: entries identify training results, predictions, imported results or saved strokes. Browsing history changes the displayed result without changing working strokes or classifier assignments. **Export** downloads that selected entry as a portable session ZIP; current working edits are not included.

## Classifier assignment and training

**Study & classifiers…** shows the image hierarchy with separate training selection, assigned classifier and saved-result columns. Study, Sample and Condition rows can each supply a default classifier version. Images inherit the most specific default; **Override…** is an explicit, visibly marked image exception. Removing an override restores inheritance. The first available classifier fills an unused condition default for its contributing images. Existing sessions receive defaults at startup, using the most recent available classifier. Existing condition, sample and study assignments are preserved; explicitly choosing “Inherit from parent” is remembered. Defaults remain pinned when newer classifier versions are trained. Automatic defaults are labelled in the tree.

The image selector and hierarchy show **yellow T** for current annotations without a matching saved training snapshot and **green T** when the image contributed to a saved classifier. Both can appear after further annotation edits; clearing strokes removes yellow while preserving trained history. Imported classifiers also show green, with a tooltip stating when original training inputs are unverified. Prediction-only target images do not acquire a training badge. A self-training result already counts as a saved run; its run is labelled “trained & predicted here”.

The classifier panel distinguishes:

- **Trained on:** exact saved input images, crops, calibration, stroke/class snapshots and settings used for that version. Changed current strokes are flagged. Legacy classifiers without a training manifest report their training set as unverified.
- **Applied to:** images with saved predictions produced by that exact classifier version. Assigning a model alone does not count as applying it.
- **Saved result:** the model actually used for the image's latest result. If its assignment differs, **New prediction needed** appears; existing results remain available.

To train, select labelled images using the image/group checkboxes. Selected images must belong to the same study and use identical class names/order. Each needs at least one stroke; the combined selection must cover every class. An individual image need not contain examples of every class. Up to 100 images can contribute.

Choose a new classifier name or an existing classifier family, enter a version name, and use **Train selected images**. The current image's settings apply to all selected inputs. Fiji calculates features on each image at its native dimensions, pools labelled pixels once, balances classes over that combined set if enabled, and trains one FastRandomForest. Differently sized images are supported. Different calibrations produce a warning: feature scales are in pixels and images are not automatically rescaled. Use separate classifiers where magnification or appearance requires them.

Each training run freezes source pixels and annotation JSON for all selected images in `training_inputs.zip`, with hashes and a manifest. This is separate from the current image's editable ROI archive. Original float probability maps are saved for the current image; **Apply classifier** or a hierarchy row's **Predict N images** applies the assigned models to other images. Prediction never copies training strokes onto a target image. **Select this training set** selects those images' current drafts for a new run; it does not overwrite them with historical strokes.

**Export classifier & training inputs** exports the canonical classifier checkpoint, including its frozen multi-image inputs. A target image's prediction checkpoint carries its model reference and classifier copy but does not duplicate the entire original training dataset. Keep the canonical export for complete training provenance.

## Optional native Fiji editor

**Open in Fiji** launches one managed Weka editor with the current image's strokes. Workbench locks stroke controls while Fiji owns the session. A compatible saved classifier loads when settings match; changed settings require retraining. Other Fiji processes are never attached to or stopped.

Use **Save and return from Fiji** to checkpoint and close the managed editor. Idle recovery captures native edits periodically. Closing/crashing Fiji retains the latest successful capture; malformed ROIs report an error and preserve prior recovery. **Stop Fiji** cancels the owned process; use Save and return for normal completion.

Native editing and native retraining operate on the current image. Use Workbench's **Study & classifiers…** for pooled training. Native GUI checkpoints conservatively mark classifier/annotation agreement as unverified because Weka does not expose a dependable record of which edits a native training run included.

## Results, progress and comparison

When a prediction finishes, **Train classifier** displays the multiclass overlay on the image. Each pixel receives the class with the largest original float score. Select a single phase to adjust its minimum probability cutoff and overlay opacity, view selected area, and export its mask. Result classes come from the selected saved version, independently of current draft classes.

One managed Fiji job runs at a time, with configurable memory/thread limits under **Fiji settings** (initially 8 GB/two threads). The bottom-right activity popup shows active/queued work, a spinner and the current processing stage. A phase with no measurable percentage uses an indeterminate bar. **Fiji jobs** opens historical completed/failed/cancelled jobs separately. Return from a native editor to let queued work proceed. Cancellation affects only the owned process; completed versions are retained.

**Apply classifier** uses the image’s inherited/overridden assignment, shown beside the button as **Target → Classifier** with sample/condition and the exact model version. The Version row contains no prediction action. Group prediction buttons state the number of target images. Applying a model does not learn from new strokes.

**Compare outputs** is a separate mode. Select baseline, trial and phase, then compare overlays, masks, probability scores or changed pixels with synchronized pan/zoom. **Hold A/B** temporarily displays A in the right pane. Link or independently change cutoffs; **Compare experiment settings** reports differences and saved stroke counts. Keep training selections fixed to isolate a settings change.

Dark charts show selected area against cutoff with zero Y baselines. Vertical lines mark selected cutoffs and emphasize the corresponding curve values. Area is the fraction of all specimen pixels satisfying `probability >= cutoff / 100`, independent of viewport. Integer-percentage previews preserve exact masks at all 101 available cutoffs; original float maps remain canonical.

Export calibrated full-resolution **Mask TIFF**, **Mask PNG**, **Overlay PNG**, or cutoff settings/provenance. **Export comparison HTML** embeds both maps, source preview, controls, charts and local image exports for offline sharing without Fiji or human-assessment forms.

Score thresholds are not confidence bounds. Changed selected area or same-field agreement does not establish improved segmentation accuracy. Compare held-out regions/additional fields when evaluating models; image contrast alone does not independently identify a phase.

## Storage and verification

`.tem-segmentation.json` beside the folder configuration indexes images and pinned group assignments. Image folders live under the project's output location at `segmentation/<image-id>/`; the legacy internal filename `study.json` remains for compatibility. Group labels live on image records and do not move source/checkpoint files. `draft.json` is revision-checked and atomically replaced. `versions/` holds SHA-256-verified checkpoints; incomplete saves are never listed as complete versions.

`.tem-segmentation-runtime/` retains request snapshots, progress, logs and native recovery files. Back up the index and image folders together. Exported checkpoint ZIPs are portable; original model/image identifiers in imported provenance describe the originating workspace.

Native verification used macOS ARM64, ImageJ 1.54p, Weka Segmentation 4.0.0 and Java 21. The initial three 2560×1920 titanium sessions restored 31/21/21 strokes exactly. A full 6k retrain reproduced the original beta probabilities pixel for pixel. A pooled native test combined 64×64 and 80×72 images with complementary classes into exactly 96 labelled pixels, then predicted a separate 96×48 image without copying ROIs. Native Windows Fiji execution remains unverified. See the [implementation plan](implementation-plan.md) for complete validation status.
