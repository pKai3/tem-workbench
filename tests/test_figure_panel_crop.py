import base64
from io import BytesIO
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image
import numpy as np

from tem_workbench.figures import creator


class FigurePanelCropTests(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.path = Path(root.name) / 'panel.png'
        source = Image.new('RGB', (400, 300), '#808080')
        source.paste('red', (0, 0, 50, 300))
        source.paste('blue', (350, 0, 400, 300))
        source.paste('lime', (0, 280, 400, 300))
        source.save(self.path)
        self.slot = dict(path=str(self.path), sha256=creator._digest(self.path),
                         width=400, height=300, content_height=280,
                         scale_mode='metadata', pixel_size_nm=10,
                         label='ST', label_visible=False, fit='fit')

    def test_crop_is_relative_to_specimen_and_resets_without_changing_source(self):
        slot = dict(self.slot, trim_px=dict(left=50, right=50, top=20, bottom=20))
        recipe = dict(slots=[slot], columns=1, aspect='auto', image_padding=0, scale_bar_overlay=False)
        self.assertEqual(creator._figure_aspect(recipe), 300/240)
        detail = creator.panel_preview(slot, recipe=recipe, width=500)
        with Image.open(BytesIO(base64.b64decode(detail.split(',')[1]))) as image:
            self.assertEqual(image.size, (500, 400))
            self.assertTrue(np.all(np.asarray(image) == 128))
        png, layout = creator._render(recipe)
        with Image.open(BytesIO(png)) as image:
            self.assertEqual(image.size, (layout['width'], layout['height']))
            self.assertTrue(np.all(np.asarray(image) == 128))
        self.assertEqual(creator.estimate_png_size(recipe)['estimated_size_bytes'], len(png))
        self.assertEqual(creator._digest(self.path), self.slot['sha256'])
        del slot['trim_px']
        self.assertEqual(creator._figure_aspect(recipe), 400/280)
        raw = creator._panel(slot, 400, 400/280, True, raw_only=True)
        self.assertEqual(raw.getpixel((0, 0)), (255, 0, 0))

    def test_invalid_crops_and_cropped_baked_bar_are_rejected(self):
        for trim in (dict(top=280), dict(left=200, right=200), dict(left=-1), dict(left=True), dict(left=1.5)):
            with self.subTest(trim=trim), self.assertRaisesRegex(ValueError, '[Cc]rop'):
                creator._panel(dict(self.slot, trim_px=trim), 400, 4/3, True)
        with self.assertRaisesRegex(ValueError, 'outside the cropped field'):
            creator._panel(dict(self.slot, scale_mode='keep', bar=dict(x=10, y=100, w=15, h=2),
                                trim_px=dict(left=30)), 400, 4/3, True)

    def test_rotation_before_trim_matches_preview_and_export_without_footer(self):
        for angle, expected in ((90, (280, 400)), (-90, (280, 400)), (12.5, (452, 360))):
            with self.subTest(angle=angle):
                slot = dict(self.slot, rotation_deg=angle, trim_px=dict(left=10, top=20))
                self.assertEqual(creator._field_size(slot, True), (expected[0]-10, expected[1]-20))
                recipe = dict(slots=[slot], columns=1, aspect='auto', image_padding=0, scale_bar_overlay=False)
                width, height = creator._field_size(slot, True)
                panel = creator._image_panel(slot, int(width), width/height, False, raw_only=True)
                self.assertEqual(panel.size, (width, height))
                self.assertFalse(np.any(np.all(np.asarray(panel) == (0, 255, 0), axis=2)))
                if angle == 90:
                    self.assertEqual(panel.getpixel((0, 0)), (255, 0, 0))
                    self.assertEqual(panel.getpixel((0, int(height)-1)), (0, 0, 255))
                png, layout = creator._render(recipe)
                self.assertEqual(creator.estimate_png_size(recipe)['estimated_size_bytes'], len(png))
                preview = creator.panel_preview(slot, recipe=recipe, width=layout['width'])
                with Image.open(BytesIO(base64.b64decode(preview.split(',')[1]))) as shown, Image.open(BytesIO(png)) as output:
                    np.testing.assert_array_equal(np.asarray(shown), np.asarray(output))
        self.assertEqual(creator._digest(self.path), self.slot['sha256'])

    def test_rotating_a_baked_scale_bar_requires_calibrated_replacement(self):
        with self.assertRaisesRegex(ValueError, 'calibrated replacement scale bar'):
            creator._image_panel(dict(self.slot, rotation_deg=90, scale_mode='keep'), 280, .7, True)


    def test_uniform_overlay_size_with_calibrated_crop_and_span(self):
        Image.new('RGB', (400, 300), '#808080').save(self.path)
        slot = dict(self.slot, sha256=creator._digest(self.path), content_height=300,
                    label_visible=True, label_colour='#ff0000', fit='fill')
        wide = dict(slot, column_span=2, trim_px=dict(left=50, right=50))
        recipe = dict(slots=[slot, wide, {}], columns=3, aspect=4/3, image_padding=0, scale_unit_mode='fixed',
                      scale_unit='nm')
        for preview in (False, True):
            with patch.object(creator, '_scale_label', wraps=creator._scale_label) as formatting:
                png, layout = creator._render(recipe, preview=preview)
            distances = [call.args[0] for call in formatting.call_args_list]
            self.assertEqual(len(distances), 2)
            with Image.open(BytesIO(png)) as image:
                pixels = np.asarray(image)
            thicknesses = []
            tags = []
            for entry, source_width, distance in zip(layout['panels'], (400, 300), distances):
                x, y, w, h = (entry[key] for key in ('x', 'y', 'width', 'height'))
                panel = pixels[y:y+h, x:x+w]
                white = np.all(panel == 255, axis=2)
                rows = white[h//2:].sum(axis=1)
                bar_length = int(rows[-np.flatnonzero(rows[::-1])[0] - 1])
                thicknesses.append(np.count_nonzero(rows == bar_length))
                self.assertAlmostEqual((bar_length - 1) * 10 * source_width / w, distance,
                                       delta=10 * source_width / w)
                tags.append(np.argwhere(np.all(panel == (255, 0, 0), axis=2)))
            self.assertEqual(thicknesses[0], thicknesses[1])
            np.testing.assert_array_equal(tags[0], tags[1])


if __name__ == '__main__':
    unittest.main()
