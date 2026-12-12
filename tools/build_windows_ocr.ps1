
param(
    [Parameter(Mandatory)][string]$BuildDirectory,
    [int]$Jobs = 6
)
$ErrorActionPreference = 'Stop'
$build = (Resolve-Path -LiteralPath $BuildDirectory).Path
$llvm = Join-Path $build 'llvm-mingw-20251216-ucrt-x86_64'
$cmake = Join-Path $build 'cmake-4.2.3-windows-x86_64\bin\cmake.exe'
$env:PATH = (Join-Path $llvm 'bin') + [IO.Path]::PathSeparator + $env:PATH
$prefix = Join-Path $build 'prefix'
$common = @('-G','Ninja',"-DCMAKE_MAKE_PROGRAM=$build/ninja.exe",
    '-DCMAKE_C_COMPILER=x86_64-w64-mingw32-clang',
    '-DCMAKE_CXX_COMPILER=x86_64-w64-mingw32-clang++',
    '-DCMAKE_BUILD_TYPE=Release','-DBUILD_SHARED_LIBS=OFF',
    '-DCMAKE_EXE_LINKER_FLAGS=-static -Wl,--no-insert-timestamp',
    '-DCMAKE_INSTALL_MESSAGE=LAZY',"-DCMAKE_INSTALL_PREFIX=$prefix")
function Build-Step {
    & $cmake @args
    if ($LASTEXITCODE -ne 0) { throw "CMake failed: $args" }
}
Build-Step -S "$build/leptonica-1.87.0" -B "$build/leptonica-build" @common '-DSW_BUILD=OFF' '-DBUILD_PROG=OFF' '-DENABLE_ZLIB=OFF' '-DENABLE_PNG=OFF' '-DENABLE_GIF=OFF' '-DENABLE_JPEG=OFF' '-DENABLE_TIFF=OFF' '-DENABLE_WEBP=OFF' '-DENABLE_OPENJPEG=OFF'
Build-Step --build "$build/leptonica-build" --parallel $Jobs --target install
Build-Step -S "$build/tesseract-5.5.2" -B "$build/tesseract-build" @common "-DCMAKE_PREFIX_PATH=$prefix" '-DSW_BUILD=OFF' '-DBUILD_TRAINING_TOOLS=OFF' '-DBUILD_TESTS=OFF' '-DINSTALL_CONFIGS=OFF' '-DDISABLE_ARCHIVE=ON' '-DDISABLE_CURL=ON' '-DDISABLE_TIFF=ON' '-DGRAPHICS_DISABLED=ON' '-DENABLE_NATIVE=OFF' '-DOPENMP_BUILD=OFF' '-DDISABLED_LEGACY_ENGINE=OFF' '-DENABLE_PRECOMPILED_HEADERS=OFF'
Build-Step --build "$build/tesseract-build" --parallel $Jobs --target tesseract
$engine = Join-Path $build 'tesseract-build\bin\tesseract.exe'
if (-not (Test-Path -LiteralPath $engine)) {
    $engine = (Get-ChildItem -LiteralPath "$build/tesseract-build" -Filter 'tesseract.exe' -Recurse | Select-Object -First 1).FullName
}
if (-not $engine) { throw 'The build did not produce tesseract.exe' }
& (Join-Path $llvm 'bin\llvm-strip.exe') -o (Join-Path $build 'tesseract.exe') $engine
if ($LASTEXITCODE -ne 0) { throw 'Could not strip the OCR executable' }
