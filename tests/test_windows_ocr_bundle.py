"""Smoke-test the real Windows OCR executable and model in a release payload."""
from io import BytesIO
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from PIL import Image, ImageDraw, ImageFont

from tools.build_release import build
from workbench_updates import MAX_DOWNLOAD, installed_version, unpack_release


ROOT = Path(__file__).resolve().parents[1]
BUNDLE = Path('tem_workbench/resources/tesseract-windows-x64')


@unittest.skipUnless(sys.platform == 'win32' and (ROOT / '.git').exists(), 'Windows source checkout required')
class WindowsOCRBundleTests(unittest.TestCase):
    def test_verified_release_zip_has_working_offline_ocr(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive = build(ROOT, root)
            self.assertLessEqual(archive.stat().st_size, MAX_DOWNLOAD)
            stage = root / 'Extracted Workbénch'
            manifest = unpack_release(archive, stage, installed_version(ROOT))
            self.assertIn((BUNDLE / 'tesseract.exe').as_posix(), manifest['files'])
            self.assertIn((BUNDLE / 'tessdata/eng.traineddata').as_posix(), manifest['files'])
            bundle = stage / BUNDLE
            executable = bundle / 'tesseract.exe'
            image = Image.new('L', (300, 90), 255)
            font = ImageFont.truetype(stage / 'tem_workbench/resources/NotoSans.ttf', 44)
            ImageDraw.Draw(image).text((20, 12), 'TEM 2500', fill=0, font=font)
            stream = BytesIO()
            image.save(stream, format='PPM')
            result = subprocess.run(
                [str(executable), 'stdin', 'stdout', '-l', 'eng', '--psm', '7', '--tessdata-dir', 'tessdata'],
                input=stream.getvalue(), capture_output=True, cwd=bundle, timeout=10,
                env={**os.environ, 'PATH': str(Path(os.environ['SystemRoot']) / 'System32'),
                     'TESSDATA_PREFIX': str(root / 'missing-models')},
            )
            self.assertEqual(result.returncode, 0, result.stderr.decode('utf-8', errors='replace'))
            self.assertEqual(result.stdout.decode('utf-8').strip(), 'TEM 2500')
