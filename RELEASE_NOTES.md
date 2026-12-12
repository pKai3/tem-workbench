# TEM Workbench — next release

- Reuse trained classifiers across studies from Prepare, with project/study/condition selection and portable classifier export/import. Show Apply classifiers in Prepare only when no row still needs local training.
- Add **Link phases…** beside Phase in Output and Compare. Adjust separate thresholds while viewing one combined mask and coverage; export the combined mask from the image's View & export controls. Same-image review works with a single trained classifier.
- Open Segmentation in **Import** by default. Successful batch imports close onto the image gallery; entering Prepare builds initial sets automatically. Suggest sample names from the complete filename list, including B11-1/B11-2 replicates.
- Add image removal/restore, prevent reimports caused by renamed sample labels, group historical removed copies, and block duplicate restoration. Save class-name edits when closing the Classes popup.
- Improve footer OCR for µm scale labels and voltage text. Existing saved calibrations are retained for explicit review.
- Clarify the bundled Windows Fiji setup guide, including current `Fiji/fiji-windows-x64.exe` and older `Fiji.app/ImageJ-win64.exe` layouts. Detect the current launcher in common user-folder locations. Native Fiji execution still needs Windows hardware testing.
- Include an optional standalone Beta U-Net experiment with frozen Weka masks, sample-level held-out evaluation and comparison reports. It is separate from the UI and does not add PyTorch to the desktop installation.

Use **Check for updates → Install update and restart** after active Fiji jobs finish. In Output, use **Link phases… → select phases → Apply**; each phase keeps its own slider. Bulk ZIP exports remain individual-phase masks.
