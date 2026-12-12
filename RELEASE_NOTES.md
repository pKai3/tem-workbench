# TEM Workbench 1.0.48

- Bundle Tesseract and English language data with Windows updates. Footer OCR now works offline without a separate Tesseract install or PATH setup, and reports missing or failed OCR separately from a successful read with no text.
- Improve reading of µm labels and footer voltage on the supplied Ti images. Use **Image details → Re-detect footer** to refresh previously imported images; existing saved calibration stays as entered.
- Save named linked-phase groups, such as Alpha = Light Alpha + Dark Alpha, within a study. Output and Compare share those groups, retain separate class cutoffs, and show one union mask. Area CSV/JSON exports keep the combined measurement and individual class measurements. The Link phases toolbar also aligns correctly in narrow cards.
- Replace the standalone Beta U-Net trial's reduced-size montage with a full-resolution, synchronized viewer. It embeds lossless native-size images and masks with pan, zoom and export controls; the saved model, predictions and scores are unchanged.

Use **Check for updates → Install update and restart** after active Fiji jobs finish. Study phase groups belong to the study's analysis settings; trained classifiers keep their original classes.
