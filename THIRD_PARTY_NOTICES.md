# Reused desktop infrastructure

The desktop release/updater, bootstrap and launcher infrastructure is adapted from [Tensile Workbench](https://github.com/pKai3/tensile-workbench), v1.0.4, commit `8f49ef024927023e71cc779c7954161f7c2b7037` (see source history for adaptations). Its MIT licence is retained in [macos/TENSILE-LICENSE](macos/TENSILE-LICENSE). TEM-specific server readiness, dependencies, environment locations, application files and icons are maintained here.

# Windows footer OCR

The Windows application bundles [Tesseract](https://github.com/tesseract-ocr/tesseract/tree/5.5.2), [Leptonica](https://github.com/DanBloomberg/leptonica/tree/1.87.0), the English model from [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast/tree/923915d4ced2a7235221788285785a29c4a42d4a), and the linked LLVM/MinGW-w64 runtimes. Source versions, build instructions and license texts are included with the [bundled files](tem_workbench/resources/tesseract-windows-x64/README.md).
