# TEM Workbench — next release

- Add the guided **Segmentation** workspace: **Import → Prepare → Train → Output → Compare**. Import multiple images, review metadata and calibration, group by sample/conditions, and prepare explicit training/application sets with thumbnails.
- Train one classifier from one or several labelled images. Autosave strokes, refine training overlays, reuse unchanged training/predictions, and apply ready classifiers to their selected images. Self-applied and shared images are identified clearly.
- Review outputs grouped by training set, with independent masks, probability cutoffs, area fractions and fullscreen controls. Loaded images stay stable during scrolling and background completion. Larger previews have a remembered size slider.
- Compare 2–4 results with training-set grouped image selectors, linked navigation for one image and optional linked zoom across different images. Export calibrated masks, overlays, area data, portable comparison HTML, or a complete study with dependencies; import a study into a chosen project.
- Release the simplified study workflow only. Advanced controls, promotion and Advanced-study entry points are hidden; existing Advanced data is not automatically deleted by an update.
- Repair desktop Python environments left stale after a Git pull, including missing **xraylib** or **lzokay**. A requirements-file change makes older installed updaters rebuild once; future updates verify installed package versions before reusing an environment. Existing environments remain available for rollback until the update succeeds.
- Share the compact Workbench header and project source/output settings across modes. Segmentation and Figures use the same image browser and metadata preparation.

Fiji with Trainable Weka Segmentation is required for training and application. Saved results can be reviewed without it. Native macOS Fiji workflows have been exercised; native Windows Fiji execution remains to be verified.

Use **Check for updates → Install update and restart**. The first update may take longer while its Python environment is rebuilt.
