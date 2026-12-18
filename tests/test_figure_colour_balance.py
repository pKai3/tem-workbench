import base64
from io import BytesIO
from pathlib import Path
import tempfile
import unittest

from PIL import Image
from tem_workbench.figures import creator


class FigureColourBalanceTests(unittest.TestCase):
    def test_neutral_defaults_and_directional_balance(self):
        image = Image.new('RGB', (8, 8), (90, 130, 135))
        self.assertIs(creator._white_balance(image, {}), image)
        before = image.getpixel((0, 0))
        after = creator._white_balance(image, {'warmth': 40, 'tint': 25}).getpixel((0, 0))
        self.assertGreater(after[0], before[0])
        self.assertLess(after[2], before[2])
        self.assertLess(after[1] / after[0], before[1] / before[0])

    def test_midtones_preserve_endpoints_and_desaturation_looks_neutral(self):
        image = Image.new('RGB', (3, 1))
        image.putdata([(0, 0, 0), (50, 85, 90), (255, 255, 255)])
        result = creator._adjust_tone(image, {'midtones': 1.3, 'saturation': 0}, None)
        self.assertEqual(result.getpixel((0, 0)), (0, 0, 0))
        self.assertEqual(result.getpixel((2, 0)), (255, 255, 255))
        red, green, blue = result.getpixel((1, 0))
        self.assertEqual(red, green)
        self.assertEqual(red, blue)
        self.assertGreater(red, image.convert('L').getpixel((1, 0)))

    def test_panel_preview_and_png_share_colour_without_changing_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'original.png'
            Image.new('RGB', (40, 30), (80, 115, 125)).save(path)
            digest = creator._digest(path)
            slot = dict(path=str(path), sha256=digest, width=40, height=30, content_height=30,
                        scale_mode='keep', label_visible=False, warmth=35, tint=18, saturation=.6, midtones=1.3)
            recipe = dict(slots=[slot], columns=1, image_padding=0, scale_bar_overlay=False)
            preview = creator.panel_preview(slot, recipe=recipe)
            with Image.open(BytesIO(base64.b64decode(preview.split(',', 1)[1]))) as p, \
                 Image.open(BytesIO(creator.render(recipe))) as e:
                self.assertEqual(p.getpixel((0, 0)), e.getpixel((0, 0)))
                self.assertNotEqual(e.getpixel((0, 0)), (80, 115, 125))
            for key, value in [('warmth', 101), ('tint', True), ('saturation', -1), ('midtones', float('nan'))]:
                with self.subTest(key=key), self.assertRaisesRegex(ValueError, key.title()):
                    creator.render(dict(recipe, slots=[dict(slot, **{key: value})]))
            self.assertEqual(creator._digest(path), digest)


if __name__ == '__main__':
    unittest.main()
