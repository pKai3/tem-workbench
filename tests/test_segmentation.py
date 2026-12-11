import copy
import io
import json
from pathlib import Path
import tempfile
import threading
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image

from tem_workbench.segmentation.store import Store, settings, atomic_json, annotations, validate_calibration
from tem_workbench.segmentation.service import Segmentation


class SegmentationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.store = Store(self.root / '.tem-paths.json')
        self.study = self.store.create(self.root, 'Test', np.arange(256, dtype=np.uint8).reshape(16, 16),
            {'pixel_width': .0078125, 'pixel_height': .015625, 'unit': 'um'}, {'id': 'original', 'roi': [2, 4, 16, 16]}, ['Beta', 'Alpha'])
        self.sid = self.study['id']

    def checkpoint(self, probabilities=True):
        vid, stage = self.store.stage(self.sid)
        state = dict(classes=['Beta', 'Alpha'], settings=settings({}), image='training_image.tif')
        Image.fromarray(np.zeros((16, 16), np.uint8)).save(stage / state['image'])
        if probabilities:
            a = np.linspace(0, 1, 256, dtype=np.float32).reshape(16, 16)
            Image.fromarray(a).save(stage / 'probabilities.tif', save_all=True, append_images=[Image.fromarray(1-a)])
            state['probabilities'] = 'probabilities.tif'
        self.store.publish(self.sid, vid, stage, state, 'Baseline')
        return vid

    def test_draft_concurrent_edits_cannot_overwrite(self):
        draft = self.store.draft(self.sid)
        other = copy.deepcopy(draft)
        draft['strokes'] = [dict(id='first', class_index=0, points=[[1, 1], [2, 2]], stroke_width=2)]
        self.store.save_draft(self.sid, draft)
        with self.assertRaisesRegex(ValueError, 'another editor'): self.store.save_draft(self.sid, other)
        self.assertEqual(self.store.draft(self.sid)['strokes'][0]['id'], 'first')

    def test_invalid_annotations_leave_last_saved_state(self):
        original = (self.store.folder(self.sid) / 'draft.json').read_bytes()
        bad = self.store.draft(self.sid)
        bad['strokes'] = [dict(id='bad', class_index=3, points=[[1, 1], [2, 2]])]
        with self.assertRaises(ValueError): self.store.save_draft(self.sid, bad)
        self.assertEqual(original, (self.store.folder(self.sid) / 'draft.json').read_bytes())
        bad['strokes'][0].update(class_index=0, points=[[float('nan'), 0], [2, 2]])
        with self.assertRaises(ValueError): self.store.save_draft(self.sid, bad)

    def test_all_integer_masks_equal_float_probabilities(self):
        vid = self.checkpoint(); p = self.store.probability(self.sid, vid, 'Beta').astype(float)
        scores = self.store.score(self.sid, vid, 'Beta')
        for cutoff in range(101): self.assertTrue(np.array_equal(scores >= cutoff, p >= cutoff / 100))
        data = self.store.comparison(self.sid, [vid], 'Beta')
        self.assertEqual(sum(data['versions'][0]['hist']), 256)

    def test_mask_tiff_preserves_full_dimensions_calibration_and_provenance(self):
        vid = self.checkpoint()
        blob, mime = self.store.mask_export(self.sid, vid, 'Beta', 70, 'tif')
        with Image.open(io.BytesIO(blob)) as im:
            self.assertEqual(im.size, (16, 16)); self.assertEqual(im.mode, 'L')
            self.assertEqual(float(im.tag_v2[282]), 128); self.assertEqual(float(im.tag_v2[283]), 64)
            meta = json.loads(im.tag_v2[270].split('segmentation=')[1])
            self.assertEqual(meta['selected_pixels'], int(np.count_nonzero(np.array(im))))
            self.assertEqual(meta['study']['source']['roi'], [2, 4, 16, 16])
        self.assertEqual(mime, 'image/tiff')

    def test_missing_or_wrong_channel_rejected(self):
        with self.assertRaisesRegex(ValueError, 'prediction'): self.store.probability(self.sid, self.checkpoint(False), 'Beta')
        with self.assertRaisesRegex(ValueError, 'class'): self.store.probability(self.sid, self.checkpoint(), 'Unknown')

    def test_checkpoints_are_immutable_and_survive_restart(self):
        first = self.checkpoint(); folder, state = self.store.version(self.sid, first)
        original = (folder / 'session.json').read_bytes()
        self.checkpoint()
        restarted = Store(self.root / '.tem-paths.json')
        self.assertEqual(len(restarted.study(self.sid)['versions']), 2)
        self.assertEqual(original, (folder / 'session.json').read_bytes())

    def test_partial_checkpoint_is_not_published(self):
        first = self.checkpoint(); _, pending = self.store.stage(self.sid)
        (pending / 'partial.model').write_bytes(b'partial')
        restarted = Store(self.root / '.tem-paths.json')
        self.assertEqual(restarted.study(self.sid)['versions'], [first])

    def test_invalid_probability_sum_is_rejected(self):
        path = self.root / 'bad.tif'; plane = Image.fromarray(np.ones((16,16),np.float32))
        plane.save(path, save_all=True, append_images=[plane])
        with self.assertRaisesRegex(ValueError, 'sum'): self.store.check_probabilities(path, ['a','b'], (16,16))

    def test_settings_validate_scales_and_membrane_dimensions(self):
        self.assertEqual(settings({'seed':-1710441600})['seed'],-1710441600)
        with self.assertRaises(ValueError): settings({'minimum_sigma':16,'maximum_sigma':8})
        with self.assertRaises(ValueError): settings({'membrane_patch':20})
        with self.assertRaises(ValueError): settings({'enabled_features':['made_up']})

    def test_legacy_imagej_unit_escape_is_normalized_and_scale_validated(self):
        value = validate_calibration({'pixel_width': .1, 'pixel_height': .2, 'unit': r'\u00B5m'})
        self.assertEqual(value, {'pixel_width': .1, 'pixel_height': .2, 'unit': 'um'})
        for bad in (0, -1, float('nan'), float('inf')):
            with self.assertRaises(ValueError):
                validate_calibration({'pixel_width': bad, 'pixel_height': 1, 'unit': 'nm'})

    def test_failed_atomic_draft_replace_retains_previous_bytes(self):
        path = self.store.folder(self.sid) / 'draft.json'
        original = path.read_bytes()
        with patch('tem_workbench.segmentation.store.os.replace', side_effect=OSError('disk unavailable')):
            with self.assertRaises(OSError): self.store.save_draft(self.sid, self.store.draft(self.sid))
        self.assertEqual(path.read_bytes(), original)
        self.assertEqual(list(path.parent.glob('*.tmp')), [])
        self.store.save_draft(self.sid, self.store.draft(self.sid))

    def test_probability_channels_follow_saved_class_names(self):
        vid = self.checkpoint()
        beta = self.store.probability(self.sid, vid, 'Beta')
        alpha = self.store.probability(self.sid, vid, 'Alpha')
        self.assertTrue(np.array_equal(alpha, 1-beta))

    def test_restored_strokes_keep_the_chosen_parent(self):
        first = self.checkpoint(); self.checkpoint()
        draft = self.store.draft(self.sid); draft['parent_version'] = first
        saved = self.store.save_draft(self.sid, draft)
        saved['settings']['trees'] = 300
        self.assertEqual(self.store.save_draft(self.sid, saved)['parent_version'], first)

    def test_prediction_uses_classifier_settings_not_later_draft_settings(self):
        vid, stage = self.store.stage(self.sid)
        state = dict(classes=['Beta','Alpha'], settings=settings({'trees':500}),
                     classifier_settings=settings({'trees':20}), classifier='classifier.model',
                     classifier_training_signature='trained-strokes', training_signature='later-strokes')
        (stage / 'classifier.model').write_bytes(b'model fixture')
        self.store.publish(self.sid, vid, stage, state, 'Changed draft')
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        service.thread=SimpleNamespace(is_alive=lambda:True)
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            job=service.submit(self.sid,'predict',{'version':vid})
        request=json.loads((service.root/job['id']/'request.json').read_text())
        self.assertEqual(request['settings']['trees'],20)
        self.assertEqual(request['training_signature'],'trained-strokes')

    def test_runtime_executes_queue_sequentially_and_keeps_completed_jobs(self):
        app = SimpleNamespace(config_path=self.root/'.tem-paths.json')
        service = Segmentation(app)
        counts = {'active':0,'peak':0}; seen=[]
        def run(job):
            counts['active']+=1;counts['peak']=max(counts['peak'],counts['active'])
            time.sleep(.02);seen.append(job['label']);counts['active']-=1
            if job['label']=='bad':raise ValueError('Expected failure')
            job['state']='complete'
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}),patch.object(service,'_run',side_effect=run):
            for name in ['first','bad','last']:service.submit(self.sid,'checkpoint',{'label':name})
            while service.thread and service.thread.is_alive():time.sleep(.01)
        self.assertEqual(counts['peak'],1);self.assertEqual(seen,['first','bad','last'])
        self.assertEqual([j['state'] for j in service.jobs.values()],['complete','failed','complete'])

    def test_runtime_restart_marks_unfinished_job_interrupted(self):
        folder=self.root/'.tem-segmentation-runtime'/'job'
        atomic_json(folder/'job.json',dict(id='job',study=self.sid,action='train',state='running'))
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        self.assertEqual(service.jobs['job']['state'],'interrupted')

    def test_sample_fields_keep_independent_drafts_and_models(self):
        first=self.checkpoint()
        other=self.store.create(self.root,'Field 2',np.zeros((16,16),np.uint8),self.study['calibration'],{},['Beta','Alpha'])
        for sid,label in ((self.sid,'6k'),(other['id'],'2k')):
            self.store.organize(sid,{'sample':'Ti-3Fe','field_label':label})
        self.assertEqual(self.store.study(other['id'])['versions'],[])
        self.assertEqual(self.store.draft(other['id'])['strokes'],[])
        with self.assertRaisesRegex(ValueError,'Unknown checkpoint'):
            self.store.probability(other['id'],first,'Beta')

    def test_missing_fiji_reports_setup_and_official_download(self):
        self.store.index['runtime']={'executable':str(self.root/'missing-fiji')};self.store.save_index()
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        cfg=service.configuration()
        self.assertFalse(cfg['available']);self.assertTrue(cfg['setup_required'])
        self.assertEqual(cfg['download_url'],'https://imagej.net/software/fiji/downloads')

    def test_fiji_without_weka_reports_plugin_setup(self):
        executable=self.root/'Fiji'/'fiji';executable.parent.mkdir();executable.touch()
        self.store.index['runtime']={'executable':str(executable)};self.store.save_index()
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        self.assertTrue(service.configuration()['setup_required'])
        plugins=executable.parent/'plugins';plugins.mkdir();(plugins/'Trainable_Segmentation-4.0.0.jar').touch()
        self.assertFalse(service.configuration()['setup_required'])


if __name__ == '__main__': unittest.main()
