# Bundled Windows footer OCR

Workbench uses a static x86-64 build of Tesseract 5.5.2 with Leptonica 1.87.0 and the English model from tessdata_fast. The build uses the LSTM engine and reads the PGM images Workbench supplies over stdin. Windows provides the Universal CRT. The bundle requires no additional DLLs, registered installer, downloads, or configuration. The upstream notices are in [licenses](licenses).

Executable SHA-256 **261370acdb6abf18773bef0b4b3f4a22a2647148c7453cf31b54827e83c4328f**.

## Rebuild

Download the pinned archives and verify their SHA-256 values. Extract the five ZIPs into the same build directory, preserving each archive's layout. Place the verified English model in the bundle's tessdata directory.

| Input | SHA-256 |
|---|---|
| [LLVM-MinGW 20251216 UCRT x86-64](https://github.com/mstorsjo/llvm-mingw/releases/download/20251216/llvm-mingw-20251216-ucrt-x86_64.zip) | 2d96a4b758f7f8deaec5065833fe025aa53cfc5f704d0524002510984da0ccf4 |
| [CMake 4.2.3 Windows x86-64](https://github.com/Kitware/CMake/releases/download/v4.2.3/cmake-4.2.3-windows-x86_64.zip) | eb4ebf5155dbb05436d675706b2a08189430df58904257ae5e91bcba4c86933c |
| [Ninja 1.13.2 Windows](https://github.com/ninja-build/ninja/releases/download/v1.13.2/ninja-win.zip) | 07fc8261b42b20e71d1720b39068c2e14ffcee6396b76fb7a795fb460b78dc65 |
| [Tesseract 5.5.2 source](https://codeload.github.com/tesseract-ocr/tesseract/zip/refs/tags/5.5.2) | 449621680d529fde7a2d079805dce4687fef0a692c272be3ce431c30c69162d2 |
| [Leptonica 1.87.0 source](https://codeload.github.com/DanBloomberg/leptonica/zip/refs/tags/1.87.0) | 2cfb7ebe6036f3d017280fa9a000c9699ab28be8dff8be8e2e948e2c79917eda |
| [English model at 923915d](https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/923915d4ced2a7235221788285785a29c4a42d4a/eng.traineddata) | 7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2 |

Run the [build script](../../../tools/build_windows_ocr.ps1) from PowerShell and copy its tesseract.exe output into this directory. Retain upstream license notices with any revisions. Commit the executable and model since the ZIP packager reads the Git revision, and existing Git installations update by fast-forwarding to the release tag.

~~~powershell
.\tools\build_windows_ocr.ps1 -BuildDirectory D:\tem-ocr-build
Copy-Item -LiteralPath D:\tem-ocr-build\tesseract.exe -Destination .\tem_workbench\resources\tesseract-windows-x64\
~~~
