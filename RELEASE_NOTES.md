# TEM Workbench 1.0.49

- Show estimated Fiji RAM ranges before training and applying classifiers. Application checks use each target image's crop and the saved classifier, including targets larger than the training images. Low or uncertain limits prompt a review before the batch starts, with options to adjust settings, cancel or continue.
- Expose the **Fiji RAM limit** in Prepare, alongside separate training and application estimates. These ranges are advisory; leave memory available for Workbench and the operating system.
- Explain confirmed Fiji out-of-memory failures clearly, including failures previously displayed as a secondary null-pointer error, and link directly to the RAM setting.
- Accept high-depth grayscale SEM TIFFs for previews and image preparation without clipping the display to white. Read TESCAN's embedded specimen bounds, calibration and acquisition metadata while preserving original source pixels.
- Make manual crop adjustment available during image preparation and batch import, including images without a recognized footer. **Change image / crop…** opens the current image and crop for adjustment; saving a changed crop preserves the previous image's strokes and results.
- Align AZtec scale-bar display with Figures and keep scale labels separated from their bars.

Use **Check for updates → Install update and restart** after active Fiji jobs finish, then reload open Workbench pages.
