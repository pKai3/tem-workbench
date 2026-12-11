# Fiji / Weka segmentation

The **Segmentation** workspace keeps editable training strokes, model experiments and probability review together. It uses a separately installed Fiji with Trainable Weka Segmentation. Images and computation stay on the local computer. If Fiji or its Weka plugin is unavailable, entering this workspace opens setup guidance with the [official Fiji download](https://imagej.net/software/fiji/downloads), plugin help, executable selection and a detection retry. Saved results remain reviewable.

## Start or restore a study

Choose **New study** to use an existing calibrated real-space image from a Workbench project. An optional `x, y, width, height` crop excludes scale bars and annotations. Each study owns a copy of its specimen pixels, calibration and source identity. Models are separate per study; this version supports single 2D grayscale planes.

**Import Weka session** accepts a checkpoint folder containing `session.json`, `training_image.tif`, a class-assigned `training_rois.zip`, and any saved classifier. Exported checkpoint ZIPs should first be extracted. A bare `.model` or ARFF file cannot recover drawing strokes. Optionally select the original float probability TIFF; its channels must have the checkpoint's saved class order. Import copies and verifies checkpoint artifacts without changing the originals.

Use **Sample** and **Field / magnification** to group and switch acquisitions, such as 2k and 6k. Set these labels in **Field details** or during creation/import. Grouping never merges strokes, classifiers or probability maps. Each field needs its own appropriate training; canvas zoom changes only the displayed view. Fields are not assumed to be spatially registered.

## Edit strokes

Select a class and draw directly on the image. Width is in source pixels. **Erase stroke** removes a whole stroke; **Undo** and **Redo** work within the current editing session. **Pan** and space-drag move the view. Choose **Trackpad** for two-finger scroll to pan and Shift-scroll to zoom, or **Mouse** for wheel zoom and Shift-wheel pan. Pinch and Ctrl/Command-wheel always zoom. The mode is remembered in this browser and shared by the editor and comparison views.

The **Zoom** dropdown retains **Fit** and fixed percentage presets. Fit recentres the complete specimen crop; 100% shows one source pixel per CSS pixel. Wheel zoom stays anchored beneath the pointer, and a custom percentage appears between presets. The same controls are included in exported HTML comparisons. All measurements continue to cover the entire specimen crop.

Strokes and training settings autosave to disk. The status shows pending writes and errors, with click-to-retry. **Save checkpoint** makes an immutable version, including editable ImageJ ROIs and the last available compatible classifier. The saved classifier may predate the new strokes or settings: the version records this explicitly. **Restore strokes** returns to a checkpoint's classes, strokes and settings; subsequent experiments retain that parent version.

## Optional native Fiji editor

**Open in Fiji** launches one managed Weka editor containing the current strokes. Workbench locks its stroke controls while Fiji owns the session. A compatible saved classifier loads when its settings match; changed settings require retraining. Other Fiji processes are never attached to or stopped.

Use **Save and return from Fiji** in Workbench to create a complete checkpoint and close the managed editor. Native edits are also recovered periodically while Fiji is idle. Closing or crashing Fiji retains the latest successfully captured strokes. A malformed ROI reports an error and preserves the preceding recovery file. **Stop Fiji** cancels the owned process; use **Save and return** for normal completion.

Native GUI checkpoints conservatively mark classifier/annotation agreement as unverified, since Weka does not expose a dependable record of which subsequent edits were included in a native training run. **Train and predict** in Workbench creates an explicitly matched model/stroke/settings version.

## Compare experiments

Start with a saved baseline. Change features, pixel-scale sigma range, membrane parameters, tree count, random features per split, seed or class balancing. Name the experiment and choose **Train and predict**. Every run freezes its inputs, recalculates features from source pixels and strokes, trains a fresh FastRandomForest, and saves all float class-probability planes. ARFF is supplementary; incompatible ARFF features are never reused.

The queue runs one managed Fiji process at a time, with configurable memory and thread limits under **Fiji settings**. The initial defaults are 8 GB and two threads. Return from the native editor to let queued experiments start. Cancel affects only the owned process group. Interrupted jobs remain visible and require explicit retry; completed checkpoints are retained.

Under **Compare outputs**, choose baseline, trial and class. Views pan and zoom together. Choose overlays, masks, probability scores or changed pixels; **Hold A/B** temporarily shows A in the right pane. Cutoffs can be independent or linked. **Compare experiment settings** highlights changed settings and reports saved class stroke counts. Keep strokes fixed to isolate a parameter change.

Dark charts show area against cutoff, with both Y axes starting at zero. Each selected cutoff has a vertical line; its own curve value is emphasized. Selected area is the fraction of all specimen pixels satisfying `probability >= cutoff / 100`, independent of the visible viewport. Cutoffs in this viewer are integer percentages. The compact preview retains the exact masks for all 101 available cutoffs; original float maps remain in checkpoints.

Use **Mask TIFF** for a full-resolution calibrated binary mask, **Mask PNG** or **Overlay PNG** for images, and **Export cutoff settings** for settings and provenance. **Export comparison HTML** embeds the two maps, source preview, controls, dark charts and local image exports in one file for offline sharing. It needs no Fiji installation. No human-assessment form is included.

Probability cutoffs are classifier score thresholds, not confidence bounds. Same-field agreement or a changed selected area does not establish improved accuracy. Compare held-out regions or additional fields when evaluating model quality; image contrast alone does not independently identify a phase.

## Storage and verification

`.tem-segmentation.json` beside the folder configuration indexes studies. Study folders live beneath the project's configured output location, in `segmentation/<study-id>/`. `draft.json` is revision-checked and atomically replaced. `versions/` holds complete checkpoints with SHA-256 manifests. Temporary or failed saves are never listed as complete versions. `.tem-segmentation-runtime/` beside the configuration retains request snapshots, progress, logs and native recovery files. Keep the index and study folders together when backing up; checkpoint ZIPs are the portable interchange format.

Initial native verification used macOS ARM64, Fiji with ImageJ 1.54p, Trainable Weka Segmentation 4.0.0 and Java 21. The three 2560×1920 titanium sessions restored 31, 21 and 21 strokes with exact point/class round trips. A real native handoff returned an editable classifier checkpoint. A complete 6k retrain/prediction succeeded with 8 GB/two threads, and owned-process cancellation succeeded. Windows command/process handling is implemented but has not been exercised with a native Windows Fiji installation.

See the [maintained implementation plan](implementation-plan.md) for completion and validation status.
