"""Figure panels use the printed TIFF bar and preserve source provenance."""
from pathlib import Path
from io import BytesIO
import base64
import json
import subprocess
import tempfile
import unittest
import sys
from unittest.mock import patch
import numpy as np

from PIL import Image, ImageDraw

from tem_workbench.figures import creator


class FiguresTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.path = self.root / 'Sample 8kx.tif'
        image = Image.new('L', (400, 300), 128)
        draw = ImageDraw.Draw(image)
        draw.rectangle((0, 260, 399, 299), fill=1)
        draw.rectangle((210, 266, 249, 273), fill=255)
        image.save(self.path)

    def test_high_depth_grayscale_previews_inspection_and_rendering(self):
        # A 16-bit SEM with every value above 255 used to fail thumbnail resize
        # and turn white in previews/footer detection through convert('RGB').
        pixels = np.tile(np.linspace(16000, 48000, 400, dtype=np.uint16), (300, 1))
        pixels[260:] = 12000
        pixels[266:274, 210:250] = 60000
        Image.fromarray(pixels).save(self.path)
        before = self.path.read_bytes()
        with patch.object(creator, '_footer_ocr', return_value=('', None, '')):
            found = creator.inspect_image(self.path)
        self.assertEqual(found['content_height'], 260)
        self.assertEqual(found['bar_px'], 40)
        thumbnail = creator.thumbnail(self.path, size=200)
        original = base64.b64decode(creator.original_preview(self.path).split(',')[1])
        footer = creator.footer_preview(self.path, 260)
        for encoded in (thumbnail, original, footer):
            with Image.open(BytesIO(encoded)) as image:
                self.assertEqual(image.mode, 'RGB')
                low, high = image.convert('L').getextrema()
                self.assertGreater(high-low, 100)
        panel = creator._panel({**found, 'scale_mode':'keep'}, 400, 4/3,
                              strict=False, figure_scale_bar_overlay=False)
        self.assertGreater(np.asarray(panel).std(), 20)
        self.assertEqual(self.path.read_bytes(), before)

    def test_high_depth_display_is_finite_and_preserves_ordinary_images(self):
        for dtype in ('>u2', 'int32', 'float32'):
            pixels = np.linspace(1000, 20000, 100).reshape(10,10).astype(dtype)
            displayed = np.asarray(creator._display_image(Image.fromarray(pixels)))
            self.assertEqual(displayed.dtype, np.uint8)
            self.assertEqual((displayed.min(), displayed.max()), (0,255))
        ordinary = np.arange(100,dtype=np.uint8).reshape(10,10)
        np.testing.assert_array_equal(creator._display_image(Image.fromarray(ordinary)),ordinary)
        with self.assertRaisesRegex(ValueError, 'finite'):
            creator._display_image(Image.fromarray(np.array([[1,np.nan]],dtype=np.float32)))

    def test_footer_and_bar_come_from_pixels_not_sidecar_width(self):
        self.assertNotEqual(bytes(creator._font(28).getmask('µ')), bytes(creator._font(28).getmask('□')))
        self.path.with_suffix('.txt').write_text('$$SM_MICRON_BAR 85\n$$SM_MICRON_MARKER 500nm\n')
        found = creator.inspect_image(self.path)
        self.assertEqual(found['content_height'], 260)
        self.assertEqual(found['bar_px'], 40)
        self.assertEqual(found['sidecar_bar_px'], 85)
        self.assertIsNone(found['scale_nm'])
        self.assertFalse(found['metadata_sidecar']['checks']['bar_width'])
        found['scale_nm'] = 500
        recipe = dict(name='Example', columns=1, slots=[{**found, 'zoom':1,'center_x':.5,'center_y':.5}])
        self.assertTrue(creator.render(recipe).startswith(b'\x89PNG'))
        with Image.open(BytesIO(creator.render(recipe, preview=True))) as with_bar:
            shown = np.asarray(with_bar).copy()
        recipe['scale_bar_overlay'] = False
        with Image.open(BytesIO(creator.render(recipe, preview=True))) as without_bar:
            hidden = np.asarray(without_bar).copy()
        self.assertGreater(np.count_nonzero(shown != hidden), 100)
        recipe['scale_bar_overlay'] = True
        recipe['slots'][0]['label_colour'] = '#ff0000'
        with Image.open(BytesIO(creator.render(recipe, preview=True))) as preview:
            self.assertEqual(preview.getpixel((27, 27)), (255, 0, 0))
        left = np.asarray(Image.open(BytesIO(creator.render(recipe, preview=True))).convert('L'))
        recipe['slots'][0]['scale_position'] = 'right'
        right = np.asarray(Image.open(BytesIO(creator.render(recipe, preview=True))).convert('L'))
        self.assertGreater(np.count_nonzero(right[-70:-20, -145:-25] > 240),
                           np.count_nonzero(left[-70:-20, -145:-25] > 240))
        del recipe['slots'][0]['scale_position']
        recipe['scale_bar_position'] = 'right'
        inherited_right = np.asarray(Image.open(BytesIO(creator.render(recipe, preview=True))).convert('L'))
        np.testing.assert_array_equal(inherited_right, right)
        for position in ('left', 'right'):
            full_panel = np.asarray(creator._panel({**found, 'scale_position': position},
                                                   1000, 4 / 3, strict=True))
            # The thicker bar starts at row 703; its gap below the label stays clear.
            self.assertEqual(np.count_nonzero(np.all(full_panel[698:703] > 245, axis=2)), 0)
        self.assertTrue(creator.original_preview(self.path).startswith('data:image/png;base64,'))
        panel = creator.panel_preview(recipe['slots'][0])
        with Image.open(BytesIO(base64.b64decode(panel.split(',', 1)[1]))) as image:
            self.assertEqual(image.size, (1000, 750))
        detail = creator.panel_preview(recipe['slots'][0], width=1600)
        with Image.open(BytesIO(base64.b64decode(detail.split(',', 1)[1]))) as image:
            self.assertEqual(image.size, (1600, 1200))
        output = creator.export(recipe, [dict(id='sample',path=str(self.root),output=str(self.root/'project-output'))], self.root/'fallback')
        self.assertEqual(Path(output['png']).parent, (self.root/'project-output').resolve())
        self.assertTrue(Path(output['recipe']).is_file())
        self.assertEqual(output['size_bytes'], Path(output['png']).stat().st_size)

    def test_png_size_estimate_accepts_more_than_120_megapixels(self):
        slot = creator.inspect_image(self.path)
        recipe = dict(slots=[slot], columns=1, aspect=1, image_padding=0)
        with patch.object(creator, '_export_panel_width', return_value=11000), \
             patch.object(creator, '_sampled_png_bytes_per_pixel', return_value=.1):
            estimate = creator.estimate_png_size(recipe)
        self.assertEqual((estimate['width'], estimate['height']), (11000, 11000))
        self.assertFalse(estimate['exact'])
        self.assertGreater(estimate['estimated_size_bytes'], 0)

    def test_editable_annotations_render_in_preview_and_export(self):
        found = creator.inspect_image(self.path)
        slot = {**found, 'label_visible': False, 'annotations': [
            {'type': 'arrow', 'x1': .2, 'y1': .3, 'x2': .7, 'y2': .6,
             'color': '#ff0000', 'width': 4},
            {'type': 'text', 'x': .2, 'y': .1, 'text': 'α_{p} β^2',
             'color': '#ffffff', 'size': 30},
        ]}
        recipe = {'slots': [slot], 'columns': 1, 'scale_bar_overlay': False}
        with Image.open(BytesIO(creator.render(recipe, preview=True))) as preview:
            pixels = np.asarray(preview).copy()
        self.assertGreater(np.count_nonzero((pixels[:, :, 0] > 200) &
                                            (pixels[:, :, 1] < 50) &
                                            (pixels[:, :, 2] < 50)), 100)
        with Image.open(BytesIO(creator.render(recipe))) as exported:
            full = np.asarray(exported).copy()
        self.assertGreater(full.shape[1], pixels.shape[1])
        self.assertGreater(np.count_nonzero((full[:, :, 0] > 200) &
                                            (full[:, :, 1] < 50) &
                                            (full[:, :, 2] < 50)), 100)
        self.assertEqual(creator._annotation_atoms('x_y^2')[0],
                         {'base': 'x', 'sub': 'y', 'sup': '2'})
        self.assertEqual(creator._annotation_atoms(r'x\_y')[1]['base'], '_')
        output = creator.export(recipe, [], self.root / 'output')
        manifest = json.loads(Path(output['recipe']).read_text())
        self.assertEqual(manifest['recipe']['slots'][0]['annotations'][1]['text'], 'α_{p} β^2')
        slot['annotations'][0]['x2'] = 1.5
        with self.assertRaisesRegex(ValueError, 'inside the panel'):
            creator.render(recipe, preview=True)

    def test_black_plaque_scale_style(self):
        found = creator.inspect_image(self.path)
        slot = {**found, 'scale_nm': 500, 'scale_style': 'plaque', 'scale_position': 'right'}
        panel = np.asarray(creator._panel(slot, 420, 4 / 3, strict=True))
        self.assertGreater(np.count_nonzero(np.all(panel[-100:, -190:] < 10, axis=2)), 1000)
        self.assertGreater(np.count_nonzero(np.all(panel[-100:, -190:] > 245, axis=2)), 100)

    def test_scale_bar_fits_text_without_changing_its_calibration(self):
        slot = {**creator.inspect_image(self.path), 'scale_nm': 500}
        rectangle, text = ImageDraw.ImageDraw.rectangle, ImageDraw.ImageDraw.text
        for width in (420, 1000):
            for zoom in (1, 2.5):
                for position in ('left', 'right'):
                    for style in ('standard', 'plaque'):
                        with self.subTest(width=width, zoom=zoom, position=position, style=style):
                            bars, captions = [], []
                            def record_rectangle(draw, xy, fill=None, *args, **kwargs):
                                if fill == 'white':
                                    bars.append(xy)
                                return rectangle(draw, xy, fill, *args, **kwargs)
                            def record_text(draw, xy, label, *args, **kwargs):
                                captions.append((xy, label, kwargs['font'].getbbox(label)))
                                return text(draw, xy, label, *args, **kwargs)
                            with patch.object(ImageDraw.ImageDraw, 'rectangle', record_rectangle), \
                                 patch.object(ImageDraw.ImageDraw, 'text', record_text):
                                creator._panel({**slot, 'zoom': zoom, 'scale_position': position,
                                                'scale_style': style}, width, 4 / 3, strict=True)
                            self.assertEqual(len(bars), 1)
                            self.assertEqual(len(captions), 1)
                            bar, (xy, label, bounds) = bars[0], captions[0]
                            self.assertLessEqual(bar[2] - bar[0] + 1, bounds[2] - bounds[0])
                            self.assertAlmostEqual((bar[0] + bar[2]) / 2,
                                                   xy[0] + (bounds[0] + bounds[2]) / 2, delta=1)
                            value, unit = label.split()
                            distance_nm = float(value) * (1000 if unit == 'µm' else 1)
                            self.assertEqual(distance_nm, 1000 if zoom == 1 else 200,
                                             'Keep the original distance instead of shortening it to fit text')
                            # The fixture's 40 native pixels represent 500 nm.
                            crop_width = min(400, 260 * 4 / 3) / zoom
                            nm_per_pixel = 500 / 40 * crop_width / width
                            self.assertAlmostEqual((bar[2] - bar[0]) * nm_per_pixel,
                                                   distance_nm, delta=nm_per_pixel)

    def test_shared_and_fixed_units_preserve_distances_in_all_renderers(self):
        slot = {**creator.inspect_image(self.path), 'label_visible': False}
        recipe = dict(columns=2, slots=[{**slot, 'scale_nm': 1000}, {**slot, 'scale_nm': 25}])
        self.assertEqual(creator._figure_scale_unit(recipe), 'um')
        self.assertEqual(creator._figure_scale_unit({**recipe, 'slots': recipe['slots'][1:]}), 'nm')
        for mode, unit, labels in [('free', 'nm', ['2 µm', '0.05 µm']),
                                   ('fixed', 'nm', ['2000 nm', '50 nm']),
                                   ('fixed', 'um', ['2 µm', '0.05 µm']),
                                   ('fixed', 'mm', ['0.002 mm', '0.00005 mm'])]:
            options = {**recipe, 'scale_unit_mode': mode, 'scale_unit': unit}
            expected_unit = 'um' if mode == 'free' else unit
            for preview in (False, True):
                with patch.object(creator, '_scale_label', wraps=creator._scale_label) as formatting:
                    creator.render(options, preview=preview)
                self.assertEqual([call.args for call in formatting.call_args_list],
                                 [(2000, expected_unit), (50, expected_unit)])
                self.assertEqual([creator._scale_label(*call.args) for call in formatting.call_args_list], labels)
            # A panel preview must use the whole figure's unit, not its own optimum.
            with patch.object(creator, '_scale_label', wraps=creator._scale_label) as formatting:
                creator.panel_preview(recipe['slots'][1], recipe=options)
            self.assertEqual(formatting.call_args.args, (50, expected_unit))
        output = creator.export(options, [], self.root / 'units-export')
        restored = json.loads(Path(output['recipe']).read_text())['recipe']
        self.assertEqual(restored['scale_unit_mode'], 'fixed')
        self.assertEqual(restored['scale_unit'], 'mm')
        for invalid in ({'scale_unit_mode': 'mixed'}, {'scale_unit': 'inches'}, {'scale_unit': []}):
            with self.assertRaisesRegex(ValueError, 'scale units'):
                creator.render({**recipe, **invalid}, preview=True)

    def test_missing_sidecar_needs_confirmed_scale_and_changed_source_is_rejected(self):
        found = creator.inspect_image(self.path)
        self.assertIsNone(found['scale_nm'])
        recipe = dict(slots=[found], columns=1)
        self.assertTrue(creator.render(recipe, preview=True).startswith(b'\x89PNG'))
        with self.assertRaisesRegex(ValueError, 'Confirm the printed scale'):
            creator.render(recipe)
        recipe['scale_bar_overlay'] = False
        self.assertTrue(creator.render(recipe).startswith(b'\x89PNG'))
        recipe['scale_bar_overlay'] = True
        recipe['slots'][0]['scale_nm'] = 500
        self.assertTrue(creator.render(recipe).startswith(b'\x89PNG'))
        with Image.open(self.path) as image:
            modified = image.copy()
        modified.putpixel((0, 0), 0)
        modified.save(self.path)
        with self.assertRaisesRegex(ValueError, 'changed since this panel was saved'):
            creator.render(recipe, preview=True)

    def test_adjacent_analysis_json_is_linked_by_source_metadata(self):
        companion=self.path.with_suffix('.json')
        companion.write_text(json.dumps({'source':{'id':'image-7','content_sha256':'original-hash'},'grid':{'mode':'overlap'}}))
        found=creator.inspect_image(self.path)
        self.assertEqual(found['analysis']['source_id'],'image-7')
        self.assertEqual(found['analysis']['source_sha256'],'original-hash')
        self.assertEqual(found['analysis']['method'],'overlap')
        recipe=dict(slots=[{**found,'scale_nm':500}],columns=1)
        creator.render(recipe)
        companion.write_text(companion.read_text()+'\n')
        with self.assertRaisesRegex(ValueError, 'linked analysis'):
            creator.render(recipe)

    def test_empty_slot_previews_but_blocks_export(self):
        recipe={'slots':[{'empty':True}],'columns':1}
        self.assertTrue(creator.render(recipe, preview=True).startswith(b'\x89PNG'))
        with self.assertRaisesRegex(ValueError, 'image or create a placeholder for slot 1'):
            creator.render(recipe)

    def test_display_sized_preview_reports_exact_panel_geometry(self):
        slot = {**creator.inspect_image(self.path), 'scale_nm': 500}
        recipe = dict(slots=[slot, {}], columns=2, aspect=1, image_padding=36)
        result = creator.preview_result(recipe, width=3000)
        layout = result['layout']
        with Image.open(BytesIO(base64.b64decode(result['image'].split(',')[1]))) as image:
            self.assertEqual(image.size, (layout['width'], layout['height']))
        self.assertGreater(layout['panel_width'], 1400)
        self.assertEqual(layout['panel_height'], layout['panel_width'])
        self.assertEqual(layout['width'], 2 * layout['panel_width'] + 3 * layout['margin'])
        self.assertEqual(layout['height'], layout['panel_height'] + 2 * layout['margin'])
        self.assertLessEqual(abs(layout['width'] - 3000), 3)
        self.assertEqual((layout['columns'], layout['rows']), (2, 1))
        full = {**recipe, 'slots': [slot, slot]}
        exported = creator.render(full)
        creator.preview_result(full, width=640)
        self.assertEqual(creator.render(full), exported)
        for invalid in (True, 0, float('nan'), 6001, '3000'):
            with self.assertRaisesRegex(ValueError, 'preview width'):
                creator.preview_result(recipe, width=invalid)

    def test_large_tall_preview_stays_within_pixel_budget(self):
        path = self.root / 'tall.png'
        Image.new('RGB', (100, 1000), '#777777').save(path)
        slot = dict(path=str(path), sha256=creator._digest(path), width=100, height=1000,
                    scale_mode='keep', label_visible=False)
        result = creator.preview_result(dict(slots=[slot] * 24, columns=4, aspect='auto',
                                             crop_metadata=False, scale_bar_overlay=False), width=6000)
        layout = result['layout']
        self.assertLessEqual(layout['width'] * layout['height'], creator.MAX_PREVIEW_PIXELS)
        self.assertGreater(layout['width'] * layout['height'], creator.MAX_PREVIEW_PIXELS * .9)
        self.assertEqual((layout['columns'], layout['rows']), (4, 6))

    def test_existing_rendered_image_can_keep_its_original_scale_display(self):
        path=self.root/'saved-analysis.png'
        Image.new('RGB',(200,150),'#808080').save(path)
        slot=creator.inspect_image(path)
        self.assertEqual(slot['scale_mode'],'keep')
        self.assertIsNone(slot['bar_px'])
        self.assertTrue(creator.render({'slots':[slot],'columns':1}).startswith(b'\x89PNG'))

    def test_visual_browser_thumbnail_is_small_original_image(self):
        with Image.open(BytesIO(creator.thumbnail(self.path, size=100))) as preview:
            self.assertEqual(preview.size, (100, 75))
            self.assertLess(preview.convert('L').getpixel((2, 70)), 35)

    def test_footer_preview_shows_only_rows_trimmed_from_the_panel(self):
        with Image.open(BytesIO(creator.footer_preview(self.path, 260))) as preview:
            self.assertEqual(preview.size, (400, 40))
            self.assertEqual(preview.convert('L').getpixel((220, 8)), 255)
        with self.assertRaisesRegex(ValueError, 'No footer rows'):
            creator.footer_preview(self.path, 300)

    def test_footer_text_is_metadata_source_and_txt_only_supplies_probe_current(self):
        text = '$CM_MAG 8000\n$CM_ACCEL_VOLT 5.00\n$$SM_WD 10.25\n$$SM_PROBE_NO 16\n$$SM_PROBE_CURRENT 0.00\n'
        metadata = creator._acquisition_metadata(self.path, text, '',
                                                  'x15,000 15.0kV BED-C SEM WD 9.4mm')
        self.assertEqual(metadata['magnification']['value'], 15000)
        self.assertEqual(metadata['voltage_kv']['value'], 15)
        self.assertEqual(metadata['working_distance']['value'], 9.4)
        self.assertTrue(all(metadata[key]['source'] == 'Footer OCR'
                            for key in ('magnification', 'voltage_kv', 'working_distance')))
        self.assertEqual(metadata['probe']['value'], 16)
        self.assertEqual(metadata['probe']['kind'], 'number')
        self.assertEqual(creator._metadata_lines({'metadata': metadata},
                         ['magnification', 'voltage_kv', 'probe', 'working_distance']),
                         ['15,000×', '15kV', 'P16', 'WD 9.4mm'])
        fallback = creator._acquisition_metadata(self.path, '$$SM_PROBE_CURRENT 0.25 nA', '', '')
        self.assertEqual(fallback['probe']['value'], .25)
        self.assertEqual(fallback['probe']['kind'], 'current')
        self.assertNotIn('probe', creator._acquisition_metadata(self.path, '$$SM_PROBE_CURRENT 0.00', '', ''))
        self.path.with_suffix('.txt').write_text(text)
        self.assertTrue(creator.list_images(self.root)['images'][0]['has_sidecar'])

    def test_filename_is_not_acquisition_metadata_and_date_uses_recorded_sources(self):
        classified = self.root / 'Classified ST-3.0K 5kV 20261118.tif'
        Image.new('RGB', (80, 60), '#777777').save(classified)
        inspected = creator.inspect_image(classified)
        self.assertEqual(inspected['metadata'], {})
        self.assertIsNone(inspected['scale_nm'])
        self.assertEqual(creator._acquisition_metadata(classified,
            '$CM_DATE 18/11/2026\n', '', '')['acquisition_date'],
            {'value': '2026-11-18', 'source': 'TXT $CM_DATE'})
        self.assertEqual(creator._acquisition_metadata(classified,
            '$CM_DATE 18/11/2026\n', '', '21/06/2026'),
            {'acquisition_date': {'value': '2026-06-21', 'source': 'Footer OCR'}})

    def test_working_distance_text_cannot_be_read_as_scale_bar(self):
        with Image.open(self.path) as image, patch.object(creator, '_tesseract_path', return_value='fake'), \
             patch.object(creator, '_ocr_image', return_value='x15,000 15.0kV WD 9.4mm'):
            _, scale, _ = creator._footer_ocr(image, 260, {'x': 210, 'y': 266, 'w': 40, 'h': 8})
        self.assertIsNone(scale)

    def test_windows_finds_tesseract_outside_workbench_path(self):
        for variable, directory in [('ProgramFiles', 'Tesseract-OCR'),
                                    ('ProgramFiles(x86)', 'Tesseract-OCR'),
                                    ('LOCALAPPDATA', 'Programs/Tesseract-OCR')]:
            with self.subTest(variable=variable):
                executable = self.root / variable / directory / 'tesseract.exe'
                executable.parent.mkdir(parents=True)
                executable.touch()
                with patch.object(creator.sys, 'platform', 'win32'), \
                     patch.object(creator, 'WINDOWS_OCR', self.root / 'unbundled'), \
                     patch.dict(creator.os.environ, {variable: str(self.root / variable)}, clear=True), \
                     patch.object(creator.shutil, 'which', return_value=None) as which:
                    self.assertEqual(creator._tesseract_path(), str(executable))
                    which.return_value = 'custom-tesseract'
                    self.assertEqual(creator._tesseract_path(), 'custom-tesseract')

    def test_windows_ocr_uses_bundled_engine_and_model_before_path(self):
        executable = self.root / 'tesseract.exe'
        executable.touch()
        with patch.object(creator.sys, 'platform', 'win32'), \
             patch.object(creator, 'WINDOWS_OCR', self.root), \
             patch.object(creator.shutil, 'which', return_value='external-tesseract') as which, \
             patch.object(creator.subprocess, 'run',
                          return_value=subprocess.CompletedProcess([], 0, b'2500', b'')) as run:
            self.assertEqual(creator._ocr_image(Image.new('RGB', (40, 30))), '2500')
        which.assert_not_called()
        self.assertEqual(run.call_args.args[0][0], str(executable))
        self.assertEqual(run.call_args.args[0][-2:], ['--tessdata-dir', 'tessdata'])
        self.assertEqual(run.call_args.kwargs['cwd'], self.root)
        self.assertTrue(run.call_args.kwargs['input'].startswith(b'P5\n'))

    def test_inspection_distinguishes_missing_failed_and_empty_ocr(self):
        with patch.object(creator, '_tesseract_path', return_value=None), \
             patch.object(creator.subprocess, 'run') as run:
            inspection = creator.inspect_image(self.path)
            run.assert_not_called()
        self.assertEqual(inspection['ocr_status'], 'missing')
        self.assertIn('Tesseract was not found', inspection['ocr_error'])
        self.assertFalse(inspection['ocr_available'])
        self.assertEqual(inspection['bar_px'], 40)

        with patch.object(creator, '_tesseract_path', side_effect=PermissionError('access denied')):
            inaccessible = creator.inspect_image(self.path)
        self.assertEqual(inaccessible['ocr_status'], 'failed')
        self.assertIn('Could not locate Tesseract', inaccessible['ocr_error'])

        for error, message in [(OSError('launch error'), 'launch error'),
                               (subprocess.TimeoutExpired('tesseract', 5), 'timed out'),
                               (subprocess.CompletedProcess([], 1, b'', b'Could not load eng.traineddata'),
                                'status 1. Could not load eng.traineddata')]:
            with self.subTest(error=error), patch.object(creator, '_tesseract_path', return_value='tesseract'), \
                 patch.object(creator.subprocess, 'run') as run:
                if isinstance(error, Exception):
                    run.side_effect = error
                else:
                    run.return_value = error
                inspection = creator.inspect_image(self.path)
                run.assert_called_once()
            self.assertEqual(inspection['ocr_status'], 'failed')
            self.assertIn(message, inspection['ocr_error'])
            self.assertEqual(inspection['footer_ocr_text'], '')
            self.assertEqual(inspection['bar_px'], 40)

        with patch.object(creator, '_tesseract_path', return_value='tesseract'), \
             patch.object(creator.subprocess, 'run',
                          return_value=subprocess.CompletedProcess([], 0, b'  \n', b'estimated resolution')) as run:
            inspection = creator.inspect_image(self.path)
        self.assertEqual(inspection['ocr_status'], 'no_text')
        self.assertIsNone(inspection['ocr_error'])
        self.assertEqual(run.call_args.args[0][3:5], ['-l', 'eng'])

    def test_failed_second_pass_retains_first_pass_text_but_does_not_suggest_scale(self):
        with patch.object(creator, '_ocr_image',
                          side_effect=['10um\nx2,500 20.0kV', creator._FooterOCRError('Timed out.')]) as ocr:
            inspection = creator.inspect_image(self.path)
        self.assertEqual(ocr.call_count, 2)
        self.assertEqual(inspection['ocr_status'], 'failed')
        self.assertIn('x2,500 20.0kV', inspection['footer_ocr_text'])
        self.assertEqual(inspection['metadata']['voltage_kv']['value'], 20)
        self.assertIsNone(inspection['scale_nm'])

    def test_sparse_footer_ocr_keeps_the_scale_label_and_other_text(self):
        def sparse(image, *, psm=6, whitelist=None):
            return '1um\nWD 9.4mm\nDetector BSE' if psm == 11 else ''
        with Image.open(self.path) as image, patch.object(creator, '_tesseract_path', return_value='fake'), \
             patch.object(creator, '_ocr_image', side_effect=sparse):
            text, scale, label = creator._footer_ocr(image, 260,
                                                      {'x': 210, 'y': 266, 'w': 40, 'h': 8})
        self.assertIn('Detector BSE', text)
        self.assertEqual((scale, label), (1000, '1um'))

    def test_verified_scale_reading_replaces_bad_footer_ocr_token(self):
        raw = '1pm CMM UQ 21/06/2026\nx15,000 15.0kV WD 9.4mm'
        self.assertEqual(creator._correct_footer_scale(raw, 1000),
                         '1 µm CMM UQ 21/06/2026\nx15,000 15.0kV WD 9.4mm')
        self.assertEqual(creator._correct_footer_scale('a lpm CMM UQ', 1000), '1 µm CMM UQ')
        self.assertEqual(creator._correct_footer_scale('10mm CMM UQ\nx2,500 WD 9.6mm', 10000),
                         '10 µm CMM UQ\nx2,500 WD 9.6mm')
        self.assertEqual(creator._correct_footer_scale('x2,500 WD 9.6mm', 10000),
                         'Scale label: 10 µm\nx2,500 WD 9.6mm')
        self.assertEqual(creator._correct_footer_scale('x2,500 WD: 9.6mm', 10000),
                         'Scale label: 10 µm\nx2,500 WD: 9.6mm')

    def test_scale_reader_requires_complete_length_and_does_not_guess_micro_units(self):
        for label, expected in [('10µm', 10000), ('10μm', 10000), ('10um', 10000),
                                ('10mm', 10000000), ('200nm', 200)]:
            self.assertEqual(creator._printed_scale(label), expected)
        for label in ['10pm', '10m', 'WD 9.6mm', 'x2,500 WD 9.6mm', 'abc10um',
                      '0um', '-10um', '1e3um', '1.2.3um', '10um CMM UQ']:
            with self.subTest(label=label):
                self.assertIsNone(creator._printed_scale(label))

    def test_scale_reader_checks_multiple_sizes_without_a_unit_whitelist(self):
        region = Image.new('L', (50, 20), 0)
        with patch.object(creator, '_ocr_image', side_effect=['10mm', '10um', '10µm']) as ocr:
            self.assertEqual(creator._read_scale_region(region), (10000, '10um'))
        self.assertEqual([call.args[0].size for call in ocr.call_args_list],
                         [(200, 80), (350, 140), (400, 160)])
        self.assertTrue(all('whitelist' not in call.kwargs for call in ocr.call_args_list))
        self.assertTrue(all(call.args[0].getpixel((0, 0)) == 255 for call in ocr.call_args_list))
        # True millimetres remain supported when corroborated, never globally
        # replaced by micrometres based on microscope type or magnification.
        with patch.object(creator, '_ocr_image', side_effect=['1mm', '1mm', '1pm']):
            self.assertEqual(creator._read_scale_region(region), (1000000, '1mm'))
        with patch.object(creator, '_ocr_image', side_effect=['10pm', '10um', '10µm']):
            self.assertEqual(creator._read_scale_region(region, require_candidate=True), (10000, '10um'))

    def test_larger_scale_readings_resolve_windows_micro_symbol_misread(self):
        region = Image.new('L', (50, 20))
        for readings in ({200: '10mm', 300: '10mm', 350: '10um', 400: '10um', 500: '10um'},
                         {200: '10”um', 300: '10um', 350: '10um', 400: '10um', 500: '10mm'}):
            with self.subTest(readings=readings), patch.object(
                    creator, '_ocr_image', side_effect=lambda image, **_: readings[image.width]):
                self.assertEqual(creator._read_scale_region(region), (10000, '10um'))

    def test_scale_reader_leaves_conflicting_or_uncorroborated_units_unknown(self):
        for readings in [['10mm', '10um', '10nm'], ['10pm', '10pm', '10pm'],
                         ['', '10um', ''], ['1um\n2um'] * 3]:
            with self.subTest(readings=readings), patch.object(creator, '_ocr_image', side_effect=readings):
                scale, label = creator._read_scale_region(Image.new('L', (50, 20)))
                self.assertIsNone(scale)
                self.assertTrue(label)

    def test_disputed_focused_units_do_not_fall_back_to_a_single_footer_reading(self):
        with Image.open(self.path) as image:
            ImageDraw.Draw(image).text((275, 270), '10um', fill=255, font=creator._font(14))
            with patch.object(creator, '_tesseract_path', return_value='fake'), \
                 patch.object(creator, '_ocr_image', return_value='10mm'), \
                 patch.object(creator, '_read_scale_region', return_value=(None, '10mm | 10um | 10nm')):
                text, scale, label = creator._footer_ocr(image, 260, {'x': 210, 'y': 266, 'w': 40, 'h': 8})
        self.assertEqual(text, '10mm')
        self.assertIsNone(scale)
        self.assertIn('10um', label)

    def test_voltage_ocr_correction_is_limited_to_complete_numeric_kv_fields(self):
        for text, expected in [('5.O0kV', 5), ('20.OOkV', 20), ('0.O5 kV', .05), ('5.00kV', 5)]:
            with self.subTest(text=text):
                metadata = creator._acquisition_metadata(self.path, footer_text=text)
                self.assertEqual(metadata['voltage_kv']['value'], expected)
                self.assertEqual('note' in metadata['voltage_kv'], 'O' in text)
        for text in ['O.5kV', '5O.0kV', 'prefix5.0kV', '5.O0', 'O kV', '0.O0kV', '50.0.5kV']:
            with self.subTest(text=text):
                self.assertNotIn('voltage_kv', creator._acquisition_metadata(self.path, footer_text=text))

    def test_footer_candidate_score_does_not_count_a_numeric_suffix_of_bad_voltage(self):
        line = '10pm CMM UQ 5/08/2026\nx2 ,500 5.O0kV BED-C SEM WD 9.6mm'
        sparse = '10pm CMM UQ\n5/08/2026\nx2 ,500\n5.0kV BED-C\nSEM\nWD 9.6mm'
        with Image.open(self.path) as image, patch.object(creator, '_tesseract_path', return_value='fake'), \
             patch.object(creator, '_ocr_image', side_effect=[line, sparse]):
            text, scale, _ = creator._footer_ocr(image, 260, None)
        self.assertEqual(text, sparse)
        self.assertIsNone(scale)
        self.assertEqual(creator._acquisition_metadata(self.path, footer_text=text)['voltage_kv']['value'], 5)

    def test_short_solid_sem_bars_are_detected_in_both_polarities(self):
        for background in (0, 255):
            for bar_width in (64, 172):
                with self.subTest(background=background, bar_width=bar_width):
                    image = Image.new('L', (2560, 2048), 128)
                    draw = ImageDraw.Draw(image)
                    draw.rectangle((0, 1920, 2559, 2047), fill=background)
                    draw.rectangle((2100 - bar_width, 1926, 2099, 1955), fill=255 - background)
                    draw.text((2390, 1935), '1um', fill=255 - background,
                              font=creator._font(36))
                    footer, bar = creator._footer_and_bar(image)
                    self.assertEqual(footer, 1920)
                    self.assertEqual(bar, dict(x=2100 - bar_width, y=1926, w=bar_width, h=30))
                    image.save(self.path)
                    with patch.object(creator, '_tesseract_path', return_value='fake'), \
                         patch.object(creator, '_ocr_image', return_value='1um'):
                        found = creator.inspect_image(self.path)
                    self.assertEqual(found['scale_mode'], 'replace')
                    self.assertEqual(found['scale_nm'], 1000)
                    self.assertEqual(found['bar_px'], bar_width)
                    self.assertTrue(creator.render({'slots': [found], 'columns': 1}).startswith(b'\x89PNG'))

    def test_compact_footer_glyphs_and_square_marks_are_not_scale_bars(self):
        for background in (0, 255):
            image = Image.new('L', (2560, 2048), 128)
            draw = ImageDraw.Draw(image)
            draw.rectangle((0, 1920, 2559, 2047), fill=background)
            # A connected, almost-filled text-like shape has the same bounds as
            # the real short bar, but less than the required compact-bar fill.
            draw.rectangle((2036, 1926, 2099, 1955), fill=255 - background)
            draw.rectangle((2046, 1936, 2089, 1939), fill=background)
            draw.rectangle((1000, 1926, 1029, 1955), fill=255 - background)
            self.assertEqual(creator._footer_and_bar(image), (1920, None))

    def test_thin_footer_fallback_works_in_both_polarities(self):
        for width, footer_height, background in [(1024, 32, 0), (800, 16, 255), (1920, 56, 0)]:
            with self.subTest(width=width, footer_height=footer_height, background=background):
                height = width + footer_height
                image = Image.new('L', (width, height), 128)
                draw = ImageDraw.Draw(image)
                draw.rectangle((0, width, width - 1, height - 1), fill=background)
                start, spacing = width // 2, width // 25
                for i in range(11):
                    x = start + i * spacing
                    draw.rectangle((x, width, x + 1, width + 6), fill=255 - background)
                # Metadata begins immediately, so no six-row empty strip exists.
                draw.text((2, width + 2), 'x40.0k DF 200kV', fill=255 - background)
                footer, bar = creator._footer_and_bar(image)
                self.assertEqual(footer, width)
                self.assertIsNone(bar)  # A ruler is not misrepresented as a solid bar.
        image = Image.fromarray(np.random.default_rng(19).integers(0, 256, (500, 600), dtype=np.uint8))
        self.assertEqual(creator._footer_and_bar(image), (500, None))
        self.assertEqual(creator._footer_and_bar(Image.new('L', (600, 500), 0)), (500, None))

    def test_magnification_suffixes_and_tem_footer_metadata(self):
        for text, value in [('x40.0k', 40000), ('40.0kX', 40000), ('Mag: 1.2M', 1200000), ('x8,000', 8000)]:
            found = creator._acquisition_metadata(self.path, footer_text=text + ' DF 200k¥ 2026/10/27')
            self.assertEqual(found['magnification']['value'], value)
            self.assertEqual(found['voltage_kv']['value'], 200)
            self.assertEqual(found['acquisition_date']['value'], '2026-10-27')

    def test_scale_label_below_bar_is_read_without_a_sem_specific_position(self):
        image = Image.new('L', (1024, 1056), 128)
        draw = ImageDraw.Draw(image)
        draw.rectangle((0, 1024, 1023, 1055), fill=0)
        draw.rectangle((650, 1024, 1010, 1030), fill=255)
        draw.text((940, 1038), '200nm', fill=255)
        footer, bar = creator._footer_and_bar(image, recorded_footer=1024)
        def ocr(region, *, psm=6, whitelist=None):
            return 'x40.0k DF 200kV\n200nm'
        with patch.object(creator, '_tesseract_path', return_value='fake'), patch.object(creator, '_ocr_image', side_effect=ocr):
            text, scale, label = creator._footer_ocr(image, footer, bar)
        self.assertEqual((scale, label), (200, '200nm'))
        self.assertIn('200kV', text)

    def test_recorded_hitachi_metadata_overrides_ocr_and_needs_no_ruler_measurement(self):
        description = ('[SemImageFile]\rData size=1024x1024\rPixelSize=0.549316\r'
                       'Magnification=40000\rAccelerating voltage=200000\rDate=2026/10/27\r')
        Image.new('L', (1024, 1056), 128).save(self.path, tiffinfo={270: description})
        with patch.object(creator, '_footer_ocr', return_value=('x8,000 15kV 18/11/2026', None, '')):
            found = creator.inspect_image(self.path)
        self.assertEqual(found['content_height'], 1024)
        self.assertIn('Data size', found['content_height_source'])
        self.assertEqual(found['pixel_size_nm'], .549316)
        self.assertIsNone(found['bar_px'])
        self.assertEqual(found['scale_mode'], 'metadata')
        self.assertEqual(found['metadata']['magnification']['value'], 40000)
        self.assertEqual(found['metadata']['voltage_kv']['value'], 200)
        self.assertEqual(found['metadata']['acquisition_date']['value'], '2026-10-27')
        self.assertIn('TIFF ImageDescription', found['metadata']['magnification']['source'])
        native = creator._panel(found, 500, 1, strict=True)
        equivalent = creator._panel({**found, 'scale_mode': 'replace', 'bar_px': 100,
                                     'scale_nm': 54.9316}, 500, 1, strict=True)
        np.testing.assert_array_equal(np.asarray(native), np.asarray(equivalent))

    def test_recorded_geometry_rejects_mismatched_dimensions_and_sidecars(self):
        from tem_workbench.figures import instrument_metadata
        fields = '[SemImageFile]\nData size=1024x1024\nPixelSize=0.549316\nMagnification=40000\n'
        self.assertNotIn('pixel_size_nm', instrument_metadata.read(fields, '', self.path, 512, 528))
        self.assertNotIn('content_height', instrument_metadata.read(fields, '', self.path, 1024, 900))
        self.assertNotIn('pixel_size_nm', instrument_metadata.read('', fields + 'File name=wrong.tif', self.path, 1024, 1056))
        found = instrument_metadata.read('', fields + f'File name={self.path.name}', self.path, 1024, 1056)
        self.assertEqual(found['pixel_size_nm'], .549316)
        self.assertIn('TXT', found['pixel_size_source'])
        self.assertNotIn('pixel_size_nm', instrument_metadata.read(fields + 'Calibration factor X=2\nCalibration factor Y=1', '', self.path, 1024, 1056))
        self.assertNotIn('pixel_size_nm', instrument_metadata.read(fields.replace('0.549316', 'nan'), '', self.path, 1024, 1056))

    def test_metadata_overlay_and_tone_matching_are_rendered_in_preview(self):
        first = self.root / 'bright.png'
        second = self.root / 'dim.png'
        gradient = np.tile(np.linspace(0, 1, 120), (90, 1))
        Image.fromarray(np.uint8(155 + gradient * 75)).save(first)
        Image.fromarray(np.uint8(45 + gradient * 45)).save(second)
        a, b = creator.inspect_image(first), creator.inspect_image(second)
        a['metadata'] = {'magnification': {'value': 15000, 'unit': '×', 'source': 'Footer OCR'}}
        recipe = dict(columns=2, slots=[a, b], metadata_overlay=[])
        plain = np.asarray(Image.open(BytesIO(creator.render(recipe, preview=True))).convert('L'))
        recipe['metadata_overlay'] = ['magnification']
        badged = np.asarray(Image.open(BytesIO(creator.render(recipe, preview=True))).convert('L'))
        self.assertGreater(np.count_nonzero(plain[25:80, 290:430] != badged[25:80, 290:430]), 100)
        recipe['metadata_overlay'] = []
        recipe['match_tone'] = True
        matched = np.asarray(Image.open(BytesIO(creator.render(recipe, preview=True))).convert('L'))
        left = matched[60:300, 50:400]
        right = matched[60:300, 485:835]
        self.assertLess(abs(float(np.median(left)) - float(np.median(right))), 8)
        a['brightness'] = 1.3
        adjusted = np.asarray(creator._panel(a, 420, 4 / 3, strict=False).convert('L'))
        default = np.asarray(creator._panel({**a, 'brightness': 1}, 420, 4 / 3, strict=False).convert('L'))
        self.assertGreater(float(adjusted.mean()), float(default.mean()))

    def test_sharpness_override_and_equal_panel_spacing(self):
        path = self.root / 'detail.png'
        pattern = (np.indices((315, 420)).sum(axis=0) % 2 * 255).astype(np.uint8)
        Image.fromarray(pattern).save(path)
        slot = creator.inspect_image(path)
        inherited = np.asarray(creator._panel(slot, 420, 4 / 3, strict=False, figure_sharpness=0))
        overridden = np.asarray(creator._panel({**slot, 'sharpness': 3}, 420, 4 / 3,
                                                strict=False, figure_sharpness=0))
        self.assertGreater(float(overridden.std()), float(inherited.std()))
        recipe = dict(columns=2, slots=[slot, slot], sharpness=1)
        with Image.open(BytesIO(creator.render(recipe, preview=True))) as preview:
            self.assertEqual(preview.size, (2 * 420 + 3 * 15, 315 + 2 * 15))
            self.assertEqual(preview.getpixel((0, 150)), (255, 255, 255))
            self.assertEqual(preview.getpixel((440, 150)), (255, 255, 255))
        recipe['image_padding'] = 50
        with Image.open(BytesIO(creator.render(recipe, preview=True))) as preview:
            self.assertEqual(preview.size, (2 * 420 + 3 * 21, 315 + 2 * 21))
        with Image.open(BytesIO(creator.render(recipe))) as exported:
            self.assertEqual(exported.size, (2 * 1000 + 3 * 50, 750 + 2 * 50))

    def test_full_export_preserves_native_crop_pixels(self):
        path = self.root / 'large.png'
        pixels = np.zeros((1200, 1600, 3), dtype=np.uint8)
        pixels[..., 0] = np.arange(1600, dtype=np.uint16)[None, :] % 256
        pixels[..., 1] = np.arange(1200, dtype=np.uint16)[:, None] % 256
        original = Image.fromarray(pixels, 'RGB')
        original.save(path)
        slot = dict(path=str(path), sha256=creator._digest(path), width=1600, height=1200,
                    content_height=1200, scale_mode='keep')
        panel = creator._panel(slot, 1600, 4 / 3, strict=True)
        np.testing.assert_array_equal(np.asarray(panel), pixels)
        recipe = dict(columns=1, slots=[slot], scale_bar_overlay=False)
        with Image.open(BytesIO(creator.render(recipe, preview=True))) as preview:
            self.assertEqual(preview.size, (420 + 2 * 9, 315 + 2 * 9))
        with Image.open(BytesIO(creator.render(recipe))) as exported:
            self.assertEqual(exported.size, (1600 + 2 * 36, 1200 + 2 * 36))
            self.assertEqual(exported.getpixel((36 + 800, 36 + 600)), original.getpixel((800, 600)))
        recipe['export_scale_percent'] = 50
        with Image.open(BytesIO(creator.render(recipe))) as exported:
            self.assertEqual(exported.size, (800 + 2 * 36, 600 + 2 * 36))
        with Image.open(BytesIO(creator.render(recipe, preview=True))) as preview:
            self.assertEqual(preview.size, (420 + 2 * 19, 315 + 2 * 19))
        for invalid in (24, 101, 'half'):
            recipe['export_scale_percent'] = invalid
            with self.assertRaisesRegex(ValueError, 'Export size'):
                creator.render(recipe)

    def test_transparent_tags_export_to_project_and_reject_duplicates(self):
        sources = [dict(id='sample', path=str(self.root), output=str(self.root / 'project-output'))]
        tags = [dict(label='ST', colour='#0072B2'), dict(label='STA', colour=None)]
        result = creator.export_label_tags(tags, {}, sources, self.root / 'fallback', self.path)
        self.assertEqual(Path(result['folder']).parent, (self.root / 'project-output').resolve())
        self.assertEqual(len(result['files']), 2)
        with Image.open(result['files'][0]) as tag:
            self.assertEqual(tag.mode, 'RGBA')
            self.assertEqual(tag.getpixel((0, 0))[3], 0)
            self.assertEqual(tag.getpixel((tag.width // 2, tag.height - 1))[3], 255)
        with self.assertRaisesRegex(ValueError, 'duplicate'):
            creator.export_label_tags([dict(label='ST'), dict(label='st')], {}, sources, self.root)
        with self.assertRaisesRegex(ValueError, 'Each tag'):
            creator.export_label_tags(['ST'], {}, sources, self.root)
        if sys.platform == 'darwin':
            self.assertEqual(creator._font(56, system_ui=True, semibold=True).getname(),
                             ('System Font', 'Semibold'))

    def test_png_size_estimate_samples_native_detail_and_detects_changed_source(self):
        noise = np.random.default_rng(31).integers(0, 256, (600, 800), dtype=np.uint8)
        slots = []
        for index in range(2):
            path = self.root / f'texture-{index}.png'
            Image.fromarray(np.roll(noise, index * 127, axis=1)).save(path)
            slots.append(dict(path=str(path), sha256=creator._digest(path), width=800,
                              height=600, content_height=600, scale_mode='keep'))
        recipe = dict(columns=2, slots=slots, scale_bar_overlay=False)
        for percent in (100, 50):
            recipe['export_scale_percent'] = percent
            estimate = creator.estimate_png_size(recipe)
            rendered = creator.render(recipe)
            self.assertTrue(estimate['exact'])
            self.assertEqual(estimate['estimated_size_bytes'], len(rendered))
            with Image.open(BytesIO(rendered)) as image:
                self.assertEqual((estimate['width'], estimate['height']), image.size)
        with patch.object(creator, 'MAX_EXACT_ESTIMATE_PIXELS', 0):
            sampled = creator.estimate_png_size(recipe)
        self.assertFalse(sampled['exact'])
        self.assertLess(abs(sampled['estimated_size_bytes'] / len(rendered) - 1), .4)
        with Image.open(slots[0]['path']) as original:
            changed = original.copy()
        changed.putpixel((0, 0), (changed.getpixel((0, 0)) + 1) % 256)
        changed.save(slots[0]['path'])
        with self.assertRaisesRegex(ValueError, 'changed since this panel'):
            creator.estimate_png_size(recipe)

    def test_automatic_shape_and_metadata_crop_override(self):
        slot = creator.inspect_image(self.path)
        recipe = dict(slots=[slot], columns=1, aspect='auto', crop_metadata=True)
        self.assertAlmostEqual(creator._figure_aspect(recipe), 400 / 260)
        recipe['crop_metadata'] = False
        self.assertAlmostEqual(creator._figure_aspect(recipe), 400 / 300)
        slot['crop_metadata'] = True
        self.assertAlmostEqual(creator._figure_aspect(recipe), 400 / 260)
        slot['scale_mode'] = 'keep'
        with self.assertRaisesRegex(ValueError, 'outside the cropped field'):
            creator._panel(slot, 400, 4 / 3, strict=True, figure_crop_metadata=False)
        slot['crop_metadata'] = False
        self.assertEqual(creator._panel(slot, 400, 4 / 3, strict=True,
                                        figure_crop_metadata=True).size, (400, 300))

    def test_custom_folder_finds_images_recursively_and_keeps_folder_context(self):
        nested = self.root / 'sample A' / 'site 2'
        nested.mkdir(parents=True)
        duplicate = nested / self.path.name
        Image.new('RGB', (20, 20), 'white').save(duplicate)
        (nested / 'notes.txt').write_text('not an image')
        found = creator.list_images(self.root)
        self.assertEqual([(item['name'], item['folder']) for item in found['images']],
                         [(self.path.name, '.'), (self.path.name, 'sample A/site 2')])
        self.assertEqual(found['images'][1]['relative_path'], 'sample A/site 2/Sample 8kx.tif')

    def test_figures_include_native_dm4_and_rasters_in_aztec_folders(self):
        nested = self.root / 'AZtec'
        nested.mkdir()
        (nested / 'project.oipx').touch()
        (nested / 'native.DM4').touch()
        (nested / 'missing.dm4').touch()
        for name in ('native.PNG', 'micrograph.tiff', 'photo.JPG', 'photo.jpeg', 'photo.png'):
            Image.new('RGB', (40, 40), '#888888').save(nested / name)
        found = creator.list_images(self.root)
        self.assertEqual(len(found['images']), 7)
        self.assertEqual((found['dm4_count'], found['dm4_missing_previews']), (2, 1))
        preview = next(row for row in found['images'] if row['name'] == 'native.DM4')
        self.assertEqual(preview['path'], str((nested / 'native.DM4').resolve()))
        self.assertEqual(preview['thumbnail_path'], str((nested / 'native.PNG').resolve()))
        self.assertEqual(preview['extension'], '.dm4')
        self.assertIsNone(preview['has_sidecar'])
        self.assertNotIn('native.PNG', [row['name'] for row in found['images']])
        for row in found['images']:
            if row['name'] == 'missing.dm4':
                self.assertIsNone(row['thumbnail_path'])
                with self.assertRaisesRegex(ValueError, 'Create DM4 previews'):
                    creator.thumbnail(row['path'])
            else:
                self.assertTrue(creator.thumbnail(row['path']).startswith(b'\x89PNG'))

    def test_project_scan_excludes_outputs_and_aliases_but_custom_folder_can_open_exports(self):
        output = self.root / 'results'
        output.mkdir()
        Image.new('RGB', (40, 40)).save(output / 'export.png')
        (output / 'ignored.dm4').touch()
        (self.root / 'export-alias.png').symlink_to(output / 'export.png')
        found = creator.list_images(self.root, outputs=[output])
        self.assertEqual([row['name'] for row in found['images']], [self.path.name])
        self.assertEqual(found['dm4_count'], 0)
        self.assertEqual(creator.list_images(output)['images'][0]['name'], 'export.png')

    def test_bright_footer_metadata_does_not_hide_boundary_or_force_uncropped_keep(self):
        image = Image.new('L', (400, 300), 128)
        draw = ImageDraw.Draw(image)
        draw.rectangle((0, 260, 399, 299), fill=0)
        draw.rectangle((120, 268, 260, 288), fill=255)
        draw.rectangle((300, 268, 399, 295), fill=255)
        image.save(self.path)
        found = creator.inspect_image(self.path)
        self.assertEqual(found['content_height'], 260)
        self.assertEqual(found['bar_px'], 141)
        found['scale_mode'] = 'keep'
        cropped = creator._panel(found, 400, 4 / 3, strict=False)
        self.assertGreater(cropped.convert('L').getpixel((200, 295)), 100)
        with self.assertRaisesRegex(ValueError, 'outside the cropped field'):
            creator._panel(found, 400, 4 / 3, strict=True)
        self.assertEqual(creator._panel(found, 400, 4 / 3, strict=True,
                                        figure_scale_bar_overlay=False).size, (400, 300))


if __name__ == '__main__':
    unittest.main()
