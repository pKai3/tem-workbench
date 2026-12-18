"""Persistent figure metadata preprocessing across folder scans."""
from pathlib import Path
import tempfile
import threading
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from PIL import Image, ImageDraw

from tem_workbench.figures import creator
from tem_workbench.figures.index import FigureMetadataIndex


class FigureMetadataIndexTests(unittest.TestCase):
    def test_preprocess_scope_respects_folder_subfolders_and_project_exclusions(self):
        from tem_workbench.app.server import Workbench
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            source = root / 'source'
            for relative in ('top.png', 'A/one.png', 'A/nested/two.png', 'A20/other.png', 'A/output/export.png'):
                path = source / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                Image.new('L', (80, 60), 128).save(path)
            app = SimpleNamespace(config={'output_root': str(root / 'output')}, engine=SimpleNamespace(sources=[
                dict(id='project', name='Project', path=str(source), output=str(source / 'A/output'))]))
            app.figure_sources = lambda body: Workbench.figure_sources(app, body)
            app.figure_listing = lambda body: Workbench.figure_listing(app, body)
            scope = dict(project='project', folder_filter='A', include_subfolders=False)
            select = lambda body: Workbench.figure_preprocess_images(app, body)
            names = lambda body: {Path(row['path']).name for row in select(body)}
            self.assertEqual(names(scope), {'one.png'})
            self.assertEqual(names({**scope, 'include_subfolders': True}), {'one.png', 'two.png'})
            self.assertEqual(names({**scope, 'folder_filter': '.'}), {'top.png'})
            self.assertEqual(names({**scope, 'folder_filter': ''}), {'top.png','one.png','two.png','other.png'})
            self.assertEqual(names(dict(folder=str(source/'A'), folder_filter='nested')), {'two.png'})
            for invalid in ('missing', 'A2', '../', 123):
                with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                    select({**scope, 'folder_filter': invalid})
            # Exercise the actual worker, including forced reprocessing: only
            # the selected file is inspected, never another cached/project row.
            index = FigureMetadataIndex(root/'metadata.json')
            with patch.object(creator, 'inspect_image', wraps=creator.inspect_image) as inspect:
                index.start(None, force=True, image_loader=lambda:select(scope))
                index.thread.join(timeout=15)
            self.assertEqual(index.status()['state'], 'complete')
            self.assertEqual(index.status()['done'], 1)
            self.assertEqual([Path(call.args[0]).name for call in inspect.call_args_list], ['one.png'])

    def test_failed_ocr_is_reported_and_retried_without_forcing_a_rescan(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            image = Image.new('L', (120, 100), 128)
            ImageDraw.Draw(image).rectangle((0, 80, 119, 99), fill=0)
            source = (root / 'image.png').resolve()
            image.save(source)
            index_path = root / 'metadata.json'
            index = FigureMetadataIndex(index_path)
            with patch.object(creator, '_tesseract_path', return_value=None):
                index.start(root)
                index.thread.join(timeout=15)
            failed = index.status(root)
            self.assertEqual(failed['failed'], 1)
            self.assertIn('Tesseract was not found', failed['errors'][0])
            self.assertEqual(failed['records'][str(source)]['ocr_status'], 'missing')

            reopened = FigureMetadataIndex(index_path)
            with patch.object(creator, '_ocr_image', return_value='x2,500 20.0kV'):
                reopened.start(root)
                reopened.thread.join(timeout=15)
            repaired = reopened.status(root)
            self.assertEqual((repaired['reused'], repaired['failed']), (0, 0))
            record = repaired['records'][str(source)]
            self.assertEqual(record['ocr_status'], 'read')
            self.assertIsNone(record['ocr_error'])
            self.assertEqual(record['metadata']['magnification']['value'], 2500)

    def test_project_preprocessing_excludes_output_images(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            output = root / 'output'; output.mkdir()
            Image.new('RGB', (80, 60), '#888888').save(root / 'source.png')
            Image.new('RGB', (80, 60), '#777777').save(output / 'export.png')
            index = FigureMetadataIndex(output / 'index.json')
            index.start(root, outputs=[output])
            index.thread.join(timeout=15)
            self.assertEqual(index.status(root)['state'], 'complete')
            self.assertEqual(index.status(root)['total'], 1)
            self.assertEqual(set(index.status(root)['records']), {str((root / 'source.png').resolve())})

    def test_selected_worker_count_processes_images_concurrently(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            for number in range(4):
                Image.new('RGB', (80, 60), '#777777').save(root / f'{number}.png')
            index = FigureMetadataIndex(root / 'index.json')
            original = creator.inspect_image
            lock = threading.Lock()
            active = maximum = 0

            def inspect(path, **options):
                nonlocal active, maximum
                with lock:
                    active += 1
                    maximum = max(maximum, active)
                try:
                    time.sleep(.04)
                    return original(path, **options)
                finally:
                    with lock:
                        active -= 1

            with patch('tem_workbench.figures.creator.inspect_image', side_effect=inspect):
                index.start(root, workers=3)
                index.thread.join(timeout=15)
            self.assertEqual(index.status(root)['state'], 'complete')
            self.assertEqual(index.status(root)['workers'], 3)
            self.assertGreaterEqual(maximum, 2)

    def test_preprocess_persists_reuses_and_refreshes_changed_images(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / 'images'
            nested = source / 'sample'
            nested.mkdir(parents=True)
            first = source / 'A_8k_5kV.png'
            second = nested / 'B_15k_15kV.png'
            Image.new('RGB', (80, 60), '#777777').save(first)
            Image.new('RGB', (80, 60), '#999999').save(second)
            index_path = root / 'output' / 'image-metadata-index.json'
            index = FigureMetadataIndex(index_path)
            index.start(source)
            index.thread.join(timeout=15)
            first_run = index.status(source)
            self.assertEqual((first_run['state'], first_run['done'], first_run['reused']), ('complete', 2, 0))
            self.assertEqual(first_run['records'][str(first.resolve())]['metadata'], {})
            self.assertEqual(first_run['records'][str(second.resolve())]['metadata'], {})
            self.assertTrue(index_path.is_file())

            reopened = FigureMetadataIndex(index_path)
            reopened.start(source)
            reopened.thread.join(timeout=15)
            self.assertEqual(reopened.status(source)['reused'], 2)
            reopened.start(source, force=True)
            reopened.thread.join(timeout=15)
            self.assertEqual(reopened.status(source)['reused'], 0)
            reopened.records[str(first.resolve())]['inspection_version'] = creator.INSPECTION_VERSION - 1
            reopened.start(source)
            reopened.thread.join(timeout=15)
            self.assertEqual(reopened.status(source)['reused'], 1)
            self.assertEqual(reopened.records[str(first.resolve())]['inspection_version'], creator.INSPECTION_VERSION)
            Image.new('RGB', (80, 60), '#333333').save(second)
            reopened.start(source)
            reopened.thread.join(timeout=15)
            self.assertEqual(reopened.status(source)['reused'], 1)
            self.assertEqual(len(reopened.status(source)['records']), 2)


if __name__ == '__main__':
    unittest.main()
