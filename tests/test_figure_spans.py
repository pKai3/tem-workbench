"""Spanning panels share geometry across preview/export without resampling distortion."""
import base64
from io import BytesIO
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import numpy as np
from PIL import Image
from tem_workbench.figures import creator


class FigureSpansTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.slots = []
        for index, (low, high) in enumerate(((20, 100), (100, 180), (50, 220))):
            pixels = np.tile(np.linspace(low, high, 400, dtype=np.uint8), (300, 1))
            path = self.root / f'image{index}.png'
            Image.fromarray(pixels).save(path)
            self.slots.append(dict(path=str(path), sha256=creator._digest(path), width=400,
                                   height=300, content_height=300, scale_mode='keep', label_visible=False))
        self.recipe = dict(columns=3, rows=2, aspect=4/3, image_padding=20, scale_bar_overlay=False,
                           slots=[dict(self.slots[0], row_span=2, column_span=2), {}, self.slots[1], {}, {}, self.slots[2]])

    def test_covered_slots_are_one_panel_with_identical_export_and_preview_layout(self):
        output, layout = creator._render(self.recipe)
        self.assertEqual([entry['index'] for entry in layout['panels']], [0, 2, 5])
        main, right, bottom = layout['panels']
        self.assertEqual((main['width'], main['height']), (2020, 1520))
        self.assertEqual(right['x'], main['x'] + main['width'] + 20)
        self.assertEqual(bottom['y'], right['y'] + right['height'] + 20)
        with Image.open(BytesIO(output)) as image:
            self.assertEqual(image.size, (layout['width'], layout['height']))
            self.assertNotEqual(image.getpixel((1020, 500)), (255, 255, 255), 'No internal grid gutter through a spanning image')
        result = creator.preview_result(self.recipe, width=2000)
        for actual, expected in zip(result['layout']['panels'], layout['panels']):
            self.assertEqual(actual['index'], expected['index'])
            self.assertAlmostEqual(actual['width']/actual['height'], expected['width']/expected['height'], delta=.004)
        estimate = creator.estimate_png_size(self.recipe)
        self.assertEqual((estimate['width'], estimate['height']), (layout['width'], layout['height']))
        self.assertTrue(estimate['exact'])
        self.assertEqual(estimate['estimated_size_bytes'], len(output))
        detailed = base64.b64decode(creator.panel_preview(self.recipe['slots'][0], recipe=self.recipe).split(',')[1])
        with Image.open(BytesIO(detailed)) as image:
            self.assertAlmostEqual(image.width/image.height, main['width']/main['height'], delta=.002)

    def test_overlap_bounds_invalid_spans_and_covered_placeholders_are_rejected(self):
        for slot in [self.slots[1], dict(kind='placeholder')]:
            with self.subTest(slot=slot):
                recipe = {**self.recipe, 'slots': [*self.recipe['slots']]}
                recipe['slots'][3] = slot
                with self.assertRaisesRegex(ValueError, 'overlap'):
                    creator.preview_result(recipe)
        for changes in [dict(row_span=3), dict(column_span=4), dict(row_span=0), dict(column_span=1.5), dict(row_span=True)]:
            with self.subTest(changes=changes):
                recipe = {**self.recipe, 'slots': [dict(self.recipe['slots'][0], **changes), *self.recipe['slots'][1:]]}
                with self.assertRaises(ValueError):
                    creator.estimate_png_size(recipe)

    def test_fit_keeps_all_pixels_and_fill_crops_without_stretching(self):
        path = self.root/'colours.png'
        image = Image.new('RGB', (400, 300), '#808080')
        image.paste('red', (0, 0, 40, 300)); image.paste('blue', (360, 0, 400, 300));image.save(path)
        slot = dict(self.slots[0], path=str(path), sha256=creator._digest(path))
        fitted = creator._panel(dict(slot, fit='fit', zoom=4, center_x=0), 200, .5, strict=True, background='#101820')
        self.assertEqual(fitted.size, (200, 400))
        self.assertEqual(fitted.getpixel((100, 20)), (16, 24, 32))
        self.assertGreater(fitted.getpixel((5, 200))[0], 240)
        self.assertGreater(fitted.getpixel((195, 200))[2], 240)
        filled = creator._panel(slot, 200, .5, strict=True)
        self.assertEqual(filled.getpixel((5, 200)), (128, 128, 128))
        raw = creator._panel(dict(slot, fit='fit'), 200, .5, strict=True, raw_only=True)
        self.assertEqual(raw.size, (200, 150), 'Tone statistics exclude letterboxing')

    def test_groups_match_independently_and_none_is_unchanged(self):
        recipe = dict(self.recipe, match_tone=True, slots=[dict(self.slots[0], tone_group='A'),
                     dict(self.slots[1], tone_group='A'), dict(self.slots[2], tone_group='B')])
        targets = creator._tone_targets(recipe, 4/3)
        self.assertNotEqual(targets['A'], targets['B'])
        separate = creator._tone_targets(dict(recipe, slots=[recipe['slots'][2]]), 4/3)
        self.assertEqual(targets['B'], separate['B'])
        recipe['slots'][2]['tone_group'] = None
        self.assertNotIn(None, creator._tone_targets(recipe, 4/3))
        with patch.object(creator, '_adjust_tone', wraps=creator._adjust_tone) as adjust:
            creator.preview_result(recipe)
        self.assertEqual([call.args[2] for call in adjust.call_args_list], [targets['A'], targets['A'], None])
        self.assertEqual(creator._tone_targets(dict(recipe, match_tone=False), 4/3), {})

    def test_fit_export_uses_whole_native_resolution_for_wide_spans(self):
        slot = dict(self.slots[0], width=8000, height=6000, content_height=6000, column_span=2)
        self.assertEqual(creator._export_panel_width([slot], 4/3, True, 20), 3990)
        self.assertEqual(creator._export_panel_width([dict(slot, fit='fit', zoom=4)], 4/3, True, 20), 8000)
