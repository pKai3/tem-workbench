"""Footer cropping must not depend on the microscope, OCR or scale parsing."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image, ImageDraw

from tem_workbench.figures import creator


def specimen_with_footer(width=1280, content=960, strip=80, background=255):
    pixels = np.random.default_rng(31).integers(80, 180, (content + strip, width), dtype=np.uint8)
    pixels[content:] = background
    image = Image.fromarray(pixels)
    draw = ImageDraw.Draw(image)
    # A ruler at the boundary, too wide to be mistaken for a solid scale bar.
    ink = 255 if background < 128 else 0
    draw.rectangle((width // 2, content, width - 5, content + 5), fill=ink)
    for x in range(width // 2, width - 5, max(1, width // 25)):
        draw.line((x, content, x, content + 2), fill=background)
    draw.text((width // 2, content + 8), 'SEM image 2 mm', fill=ink)
    return image


class FooterDetectionTests(unittest.TestCase):
    def test_full_file_dimensions_cannot_suppress_pixel_footer(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / 'sample.tif'
            for origin in ('embedded', 'sidecar'):
                for ocr in ('missing', 'failed', 'unreadable'):
                    with self.subTest(origin=origin, ocr=ocr):
                        fields = ('[SemImageFile]\nDataSize=1280x1040\n'
                                  'PixelSize=3457.03\nImageName=sample.tif\n')
                        specimen_with_footer().save(path, tiffinfo={270: fields} if origin == 'embedded' else {})
                        sidecar = path.with_suffix('.txt')
                        if origin == 'sidecar':
                            sidecar.write_text(fields)
                        before = path.read_bytes()
                        error = creator._FooterOCRError('OCR unavailable', status=ocr)
                        with patch.object(creator, '_ocr_image', **(
                                {'return_value': ''} if ocr == 'unreadable' else {'side_effect': error})):
                            found = creator.inspect_image(path)
                        self.assertEqual(found['content_height'], 960)
                        self.assertEqual(found['detected_content_height'], 960)
                        self.assertTrue(found['footer_detected'])
                        self.assertEqual(found['content_height_source'], 'Image pixels')
                        self.assertEqual(found['pixel_size_nm'], 3457.03)
                        self.assertIn('PixelSize', found['pixel_size_source'])
                        self.assertIsNone(found['bar_px'])
                        self.assertIsNone(found['scale_nm'])
                        # Figure rendering uses the crop even without any OCR.
                        panel = creator._panel(found, 1280, 4 / 3, strict=True, figure_scale_bar_overlay=False)
                        np.testing.assert_array_equal(np.asarray(panel.convert('L')), np.asarray(specimen_with_footer())[:960])
                        self.assertEqual(path.read_bytes(), before)

    def test_unknown_microscope_and_formats_use_pixels_without_ocr(self):
        with tempfile.TemporaryDirectory() as temporary:
            for suffix in ('tif', 'png', 'jpg'):
                for background in (0, 64, 192, 255):
                    for strip in (16, 48, 96):
                        with self.subTest(suffix=suffix, background=background, strip=strip):
                            path = Path(temporary) / ('unknown.' + suffix)
                            image = specimen_with_footer(512, 384, strip, background).convert('RGB')
                            image.save(path)
                            with patch.object(creator, '_ocr_image', return_value='Unreadable annotation'):
                                found = creator.inspect_image(path)
                            self.assertEqual(found['content_height'], 384)
                            self.assertEqual(found['content_height_source'], 'Image pixels')
                            self.assertIsNone(found['scale_nm'])
                            self.assertIsNone(found['pixel_size_nm'])

    def test_full_size_metadata_and_overlay_only_images_remain_uncropped(self):
        for image in (Image.new('L', (512, 400), 0), Image.new('L', (512, 400), 255),
                      Image.fromarray(np.random.default_rng(42).integers(50, 200, (400, 512), dtype=np.uint8))):
            # Text over specimen pixels is not an appended footer strip.
            ImageDraw.Draw(image).text((350, 375), '20 um', fill=128)
            self.assertEqual(creator._footer_and_bar(image, recorded_footer=400), (400, None))

    def test_recorded_specimen_boundary_still_applies_without_visual_strip(self):
        image = Image.new('L', (512, 400), 128)
        self.assertEqual(creator._footer_and_bar(image, recorded_footer=384), (384, None))

    def test_dark_specimen_edge_above_light_footer_is_not_a_ruler(self):
        image = specimen_with_footer()
        ImageDraw.Draw(image).rectangle((0, 950, 1279, 959), fill=0)
        self.assertEqual(creator._footer_and_bar(image, recorded_footer=1040), (960, None))


if __name__ == '__main__':
    unittest.main()
