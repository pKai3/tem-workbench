"""Native-pixel report generation must not change research artifacts."""
import base64
import io
import json
from pathlib import Path
import re
import tempfile
import unittest

import numpy as np
from PIL import Image
from experiments.unet.data import normalize, sha, write
from experiments.unet.report import build_report


def fixture(root):
    dataset, predictions = root/'dataset', root/'predictions'
    dataset.mkdir(); predictions.mkdir()
    rows, results = [], []
    y, x = np.indices((769, 1025))
    raw = (x + y*.25).astype(np.float32)
    teacher = (x % 11 == 0).astype(np.uint8); teacher[0, :] = 255
    predicted = (x % 13 == 0).astype(np.uint8); predicted[0, :] = 255
    for id, sample, split in [('a', 'B11', 'train'), ('b', 'B14', 'test')]:
        source, output = dataset/id, predictions/id
        source.mkdir(); output.mkdir()
        Image.fromarray(raw).save(source/'image.tif')
        Image.fromarray(teacher).save(source/'labels.png')
        Image.fromarray(predicted).save(output/'labels.png')
        rows.append(dict(id=id, sample=sample, split=split,
                         files={name: sha(source/name) for name in ['image.tif', 'labels.png']}))
        results.append(dict(id=id, name=sample+' <thin pixels>', split=split, beta_dice=.5,
                            beta_iou=.3, teacher_beta_area_percent=9.1,
                            unet_beta_area_percent=7.7, inference_seconds=.1))
    write(dataset/'manifest.json', dict(schema='tem-unet-binary-v1', images=rows))
    write(predictions/'report.json', dict(dataset_sha256=sha(dataset/'manifest.json'),
          results=results, meaning='Synthetic viewer fixture, not trial results'))
    return dataset, predictions, raw, teacher, predicted


class UNetReportTests(unittest.TestCase):
    def test_lossless_native_pixels_and_read_only_artifacts(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dataset, predictions, raw, teacher, predicted = fixture(root)
            before = {p: sha(p) for p in root.rglob('*') if p.is_file()}
            report = build_report(dataset, predictions)
            self.assertEqual(before, {p: sha(p) for p in before})
            document = report.read_text(encoding='utf-8')
            payload = json.loads(re.search(r'type="application/json">(.*?)</script>', document).group(1))
            self.assertEqual(len(payload['images']), 2)
            expected = {'original': np.rint(normalize(raw)[0]*255).astype(np.uint8),
                        'weka': (teacher == 1)*255, 'unet': (predicted == 1)*255,
                        'ignored': (teacher == 255)*255}
            for row in payload['images']:
                self.assertEqual((row['width'], row['height']), (1025, 769))
                for key, array in expected.items():
                    with Image.open(io.BytesIO(base64.b64decode(row[key].split(',')[1]))) as im:
                        np.testing.assert_array_equal(np.array(im), array)
                self.assertTrue((predictions/row['original_tiff']).is_file())
            self.assertIn('B11 &lt;thin pixels&gt;', document)
            self.assertNotIn('<thin pixels>', document)
            self.assertNotIn('<!-- DATA -->', document)

    def test_reject_misaligned_predictions_preserves_existing_report(self):
        with tempfile.TemporaryDirectory() as tmp:
            dataset, predictions, *_ = fixture(Path(tmp))
            report = build_report(dataset, predictions); original = sha(report)
            Image.fromarray(np.zeros((768, 1025), np.uint8)).save(predictions/'b/labels.png')
            with self.assertRaisesRegex(ValueError, 'dimensions'):
                build_report(dataset, predictions)
            self.assertEqual(sha(report), original)

    def test_reject_wrong_dataset_and_exclusions(self):
        with tempfile.TemporaryDirectory() as tmp:
            dataset, predictions, *_, predicted = fixture(Path(tmp))
            predicted[0, 0] = 0
            Image.fromarray(predicted).save(predictions/'b/labels.png')
            with self.assertRaisesRegex(ValueError, 'exclusion'):
                build_report(dataset, predictions)
            report = json.loads((predictions/'report.json').read_text())
            report['dataset_sha256'] = 'different'
            write(predictions/'report.json', report)
            with self.assertRaisesRegex(ValueError, 'different frozen dataset'):
                build_report(dataset, predictions)
