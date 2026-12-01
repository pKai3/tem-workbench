# TEM Workbench — next release

- Add multiple movable square or circular FFT insets to map exports, with connecting lines and editable names. Use the current selection, choose a region directly in the export popup, or reuse a saved selection.
- Preview FFT changes live while moving a region. Customize overlays using the main FFT viewer's controls, apply changes to all FFTs or one inset, and reuse phase colours. Small inset scale bars fit their shape; square scale bars sit at the bottom right.
- Save each image's complete export configuration, including FFT regions, placement, names, processing and overlay choices. Applied names and regions also sync to Saved selections.
- Automatically save the latest successful interactive map for each image and restore it after restarting Workbench. Preserve ordinary cached fits for reweighting and retain the previous completed map if a replacement fails or is cancelled. Clear grid removes the saved map; save and restore failures offer Retry.

Ordinary, adaptive, overlapping and PCA/NMF main maps are retained. Detailed PCA/NMF component spectra remain session data and require a new run after restart. Source microscopy files and numerical fitting algorithms are unchanged.

Use **Check for updates → Install update and restart**.
