import copy
import base64
import io
import json
from pathlib import Path
import tempfile
import threading
import time
from types import SimpleNamespace
import unittest
import zipfile
from unittest.mock import patch

import numpy as np
from PIL import Image

from tem_workbench.segmentation.store import Store, settings, atomic_json, annotations, validate_calibration, signature
from tem_workbench.segmentation.service import Segmentation, fiji_failure
from tem_workbench.segmentation.classifiers import Classifiers, group_path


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

    def test_inline_results_preserve_class_order_float_winners_and_cutoffs(self):
        vid, stage = self.store.stage(self.sid)
        probabilities = [np.full((16,16), p, np.float32) for p in (.334, .335, .331)]
        Image.fromarray(probabilities[0]).save(stage/'probabilities.tif', save_all=True,
            append_images=[Image.fromarray(p) for p in probabilities[1:]])
        state = dict(classes=['Beta','Bright Alpha','Dark Alpha'], settings=settings({}), probabilities='probabilities.tif')
        self.store.publish(self.sid, vid, stage, state, 'Close probabilities')
        data = self.store.result(self.sid, vid)
        decode = lambda text: np.array(Image.open(io.BytesIO(base64.b64decode(text))))
        self.assertTrue(np.all(decode(data['labels']) == 1), 'Use float argmax, not ties introduced by score encoding')
        self.assertEqual(data['class_counts'], [0,256,0])
        self.assertEqual([c['name'] for c in data['channels']], state['classes'])
        for channel, probability in zip(data['channels'], probabilities):
            scores = decode(channel['score'])
            self.assertEqual(sum(channel['hist']), 256)
            for cutoff in range(101):
                self.assertTrue(np.array_equal(scores >= cutoff, probability.astype(float) >= cutoff/100))
        with self.assertRaisesRegex(ValueError, 'prediction'):
            self.store.result(self.sid, self.checkpoint(False))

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

    def test_runtime_reports_worker_memory_failure_before_secondary_null_pointer(self):
        service = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        service.store.index['runtime'] = {'memory_gb': 16}
        job = dict(id='memory-failure', study=self.sid, action='train', state='queued',
                   runtime={'executable':'fiji', 'memory_gb':8, 'threads':2})
        service.jobs[job['id']] = job
        folder = service.root/job['id']
        secondary = 'java.lang.NullPointerException: classifiedSlices[i] is null'
        atomic_json(folder/'output'/'result.json', {'ok':False, 'error':secondary})
        # The original error crosses a read boundary and is far outside the log tail.
        log = 'x'*65526 + '\njava.lang.OutOfMemoryError: Java heap space\n' + ('stack trace\n'*7000) + secondary
        before = (self.store.folder(self.sid)/'draft.json').read_bytes()
        def launch(*args, **kwargs):
            kwargs['stdout'].write(log); kwargs['stdout'].flush()
            return SimpleNamespace(pid=123, poll=lambda:0, wait=lambda:0)
        with patch('tem_workbench.segmentation.service.subprocess.Popen', side_effect=launch):
            service._work()
        self.assertEqual(job['state'], 'failed')
        self.assertEqual(job['stage'], 'Out of memory')
        self.assertEqual(job['error_code'], 'out_of_memory')
        self.assertIn('RAM limit of 8 GB', job['error'])
        self.assertIn('Fiji settings → Memory limit (GB)', job['error'])
        self.assertNotIn('NullPointerException', job['error'])
        self.assertEqual((folder/'fiji.log').read_text(), log)
        self.assertEqual(json.loads((folder/'output'/'result.json').read_text())['error'], secondary)
        self.assertEqual(json.loads((folder/'job.json').read_text())['error'], job['error'])
        self.assertEqual((self.store.folder(self.sid)/'draft.json').read_bytes(), before)
        self.assertEqual(self.store.study(self.sid)['versions'], [])

    def test_memory_diagnosis_requires_explicit_evidence_and_handles_missing_log(self):
        path = self.root/'missing.log'
        secondary = 'java.lang.NullPointerException: classifiedSlices[i] is null'
        self.assertEqual(fiji_failure(secondary, path, 8), (secondary, None))
        error, code = fiji_failure('java.lang.OutOfMemoryError: GC overhead limit exceeded', path, 16)
        self.assertEqual(code, 'out_of_memory')
        self.assertIn('RAM limit of 16 GB', error)
        path.write_text('Unsupported image type\n')
        self.assertEqual(fiji_failure('Cannot open input image', path, 8), ('Cannot open input image', None))
        self.assertEqual(fiji_failure(None, path), ('Fiji stopped without completing the job. Unsupported image type\n', None))

    def test_restart_clarifies_saved_memory_failure_without_retrying(self):
        folder = self.root/'.tem-segmentation-runtime'/'old-failure'
        atomic_json(folder/'job.json', dict(id='old-failure', study=self.sid, action='train', state='failed',
                    stage='Failed', error='java.lang.NullPointerException', runtime={'memory_gb':8}))
        (folder/'fiji.log').write_text('Exception in thread "Thread-2" java.lang.OutOfMemoryError: Java heap space\n')
        service = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        self.assertEqual(service.jobs['old-failure']['state'], 'failed')
        self.assertEqual(service.jobs['old-failure']['error_code'], 'out_of_memory')
        self.assertIsNone(service.thread)
        saved = (folder/'job.json').read_bytes()
        Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        self.assertEqual((folder/'job.json').read_bytes(), saved)

    def test_sample_fields_keep_independent_drafts_and_models(self):
        first=self.checkpoint()
        other=self.store.create(self.root,'Field 2',np.zeros((16,16),np.uint8),self.study['calibration'],{},['Beta','Alpha'])
        for sid,label in ((self.sid,'6k'),(other['id'],'2k')):
            self.store.organize(sid,{'sample':'Ti-3Fe','field_label':label})
        self.assertEqual(self.store.study(other['id'])['versions'],[])
        self.assertEqual(self.store.draft(other['id'])['strokes'],[])
        with self.assertRaisesRegex(ValueError,'Unknown checkpoint'):
            self.store.probability(other['id'],first,'Beta')

    def model_fixture(self, sid=None):
        sid = sid or self.sid
        vid, stage = self.store.stage(sid)
        (stage / 'classifier.model').write_bytes(b'fixed model')
        self.store.publish(sid, vid, stage, dict(classes=['Beta','Alpha'], settings=settings({}),
            classifier='classifier.model', model_training_status='unknown imported training'), 'Model fixture')
        return {'image':sid, 'version':vid}

    def test_classifier_assignment_inherits_and_image_override_is_explicit(self):
        self.store.organize(self.sid, dict(study_group='Study',sample='A',condition='6k'))
        other=self.store.create(self.root,'Replicate',np.zeros((16,16),np.uint8),self.study['calibration'],{},['Beta','Alpha'])
        self.store.organize(other['id'],dict(study_group='Study',sample='A',condition='6k'))
        a,b=self.model_fixture(),self.model_fixture(); models=Classifiers(self.store)
        for level,ref in [('study',a),('sample',b),('condition',a),('image',b)]:
            models.assign(self.sid,level,ref)
            result=models.effective(self.store.study(self.sid));self.assertEqual(result,{'level':level,'ref':ref})
        self.assertEqual(models.effective(self.store.study(other['id'])),{'level':'condition','ref':a})
        models.assign(self.sid,'image',None)
        self.assertEqual(models.effective(self.store.study(self.sid))['level'],'condition')
        restarted=Classifiers(Store(self.root/'.tem-paths.json'))
        self.assertEqual(restarted.effective(self.store.study(self.sid))['ref'],a)
        self.store.organize(other['id'],dict(study_group='Elsewhere'))
        with self.assertRaisesRegex(ValueError,'this study'):models.assign(other['id'],'study',a)
        self.assertEqual(group_path(self.store.study(self.sid)),['','Study','A','6k'])

    def test_follow_latest_resolves_new_versions_and_keeps_pinned_overrides(self):
        models=Classifiers(self.store);first=self.model_fixture()
        selection={'family':models.catalog()[0]['id'],'follow_latest':True}
        models.assign(self.sid,'study',selection)
        self.assertEqual(models.effective(self.store.study(self.sid))['ref'],first)
        second=self.model_fixture()
        self.assertEqual(models.effective(self.store.study(self.sid))['ref'],second)
        self.assertEqual(Classifiers(Store(self.root/'.tem-paths.json')).effective(self.store.study(self.sid))['ref'],second)
        models.assign(self.sid,'image',first)
        self.assertEqual(models.effective(self.store.study(self.sid)),{'level':'image','ref':first})
        models.assign(self.sid,'image',None)
        self.assertEqual(models.effective(self.store.study(self.sid))['selection'],selection)
        with self.assertRaises(ValueError):models.assign(self.sid,'study',{'family':selection['family'],'follow_latest':'true'})
        self.store.organize(self.sid,{'study_group':'Other'})
        other=self.store.create(self.root,'Target',np.zeros((16,16),np.uint8),self.study['calibration'],{},['Beta','Alpha'])
        with self.assertRaisesRegex(ValueError,'this study'):models.assign(other['id'],'study',selection)

    def test_follow_latest_prediction_freezes_resolved_version_at_submission(self):
        first=self.model_fixture();service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        selection={'family':service.classifiers.catalog()[0]['id'],'follow_latest':True}
        service.classifiers.assign(self.sid,'condition',selection)
        service.thread=SimpleNamespace(is_alive=lambda:True)
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            job=service.submit(self.sid,'predict',{'model_ref':selection})
        second=self.model_fixture()
        self.assertEqual(job['model_ref'],first)
        self.assertEqual(job['model_selection'],selection)
        self.assertEqual(service.classifiers.effective(service.store.study(self.sid))['ref'],second)
        service.jobs={}
        with self.assertRaisesRegex(ValueError,'assigned'):service.delete_version(self.sid,second['version'])

    def test_changing_assignment_preserves_result_provenance_and_marks_stale(self):
        models=Classifiers(self.store);a,b=self.model_fixture(),self.model_fixture()
        vid,stage=self.store.stage(self.sid)
        state=dict(classes=['Beta','Alpha'],settings=settings({}),probabilities='not-read.tif',model_ref=a)
        self.store.publish(self.sid,vid,stage,state,'Prediction A')
        original=(self.store.folder(self.sid)/'versions'/vid/'session.json').read_bytes()
        models.assign(self.sid,'study',a)
        self.assertFalse(models.image_status(self.store.study(self.sid))['prediction_needed'])
        models.assign(self.sid,'study',b)
        status=models.image_status(self.store.study(self.sid));self.assertTrue(status['prediction_needed'])
        self.assertEqual(status['latest_prediction']['model_ref'],a)
        self.assertEqual(original,(self.store.folder(self.sid)/'versions'/vid/'session.json').read_bytes())
        catalog=models.catalog();self.assertEqual(len(catalog),1)
        self.assertEqual(catalog[0]['versions'][0]['training_images'],[],'Do not invent training evidence for imported models')

    def trained_fixture(self, inputs=None):
        draft = self.store.draft(self.sid)
        vid, stage = self.store.stage(self.sid)
        (stage / 'classifier.model').write_bytes(b'trained model')
        atomic_json(stage / 'annotations.json', draft)
        state = dict(classes=draft['classes'], settings=draft['settings'], classifier='classifier.model',
                     annotations='annotations.json', probabilities='probabilities.tif',
                     model_training_status='matches saved annotations and settings')
        if inputs is not None: state['training_images'] = inputs
        self.store.publish(self.sid, vid, stage, state, 'Trained fixture')
        return {'image': self.sid, 'version': vid}

    def test_first_condition_default_is_pinned_and_explicit_inheritance_is_respected(self):
        self.store.organize(self.sid, dict(study_group='Study', sample='A', condition='6k'))
        model = self.model_fixture(); models = Classifiers(self.store)
        self.assertEqual(len(models.ensure_condition_defaults()), 1)
        self.assertEqual(models.effective(self.store.study(self.sid)), {'level':'condition','ref':model})
        self.model_fixture()
        self.assertEqual(models.ensure_condition_defaults(), [])
        self.assertEqual(models.effective(self.store.study(self.sid))['ref'], model)
        models.assign(self.sid, 'condition', None)
        restarted = Classifiers(Store(self.root / '.tem-paths.json'))
        self.assertEqual(restarted.ensure_condition_defaults(), [])
        self.assertIsNone(restarted.effective(self.store.study(self.sid)))

    def test_defaults_preserve_parent_assignment_and_removed_images(self):
        model = self.model_fixture(); models = Classifiers(self.store)
        models.assign(self.sid, 'study', model)
        self.assertEqual(models.ensure_condition_defaults(), [])
        self.assertEqual(models.effective(self.store.study(self.sid))['level'], 'study')
        models.assign(self.sid, 'study', None)
        self.store.set_removed(self.sid, True)
        self.assertEqual(models.ensure_condition_defaults(), [])

    def test_pooled_training_badges_defaults_and_self_prediction(self):
        self.store.organize(self.sid, dict(study_group='Study', sample='A', condition='6k'))
        other=self.store.create(self.root,'Other',np.zeros((16,16),np.uint8),self.study['calibration'],{},['Beta','Alpha'])
        self.store.organize(other['id'],dict(study_group='Study', sample='A', condition='2k'))
        inputs=[]
        for sid in (self.sid,other['id']):
            draft=self.store.draft(sid)
            draft['strokes']=[dict(id='line',class_index=0,points=[[1,1],[2,2]],stroke_width=1)]
            draft=self.store.save_draft(sid,draft)
            inputs.append(dict(image_id=sid,stroke_signature=signature({k:draft[k] for k in ('classes','strokes')})))
        ref=self.trained_fixture(inputs); models=Classifiers(self.store)
        self.assertFalse(models.image_status(self.store.study(self.sid))['latest_prediction']['self_trained'])
        self.assertEqual(len(models.ensure_condition_defaults()),2)
        for sid in (self.sid,other['id']):
            image=self.store.study(sid); draft=self.store.draft(sid)
            self.assertEqual(models.effective(image)['ref'],ref)
            self.assertEqual(models.training_status(image,draft,models.catalog()),
                             dict(trained=True,saved_classifier=True,pending=False))
        draft=self.store.draft(other['id']); draft['strokes'][0]['class_index']=1
        self.assertTrue(models.training_status(other,draft,models.catalog())['pending'])
        draft['strokes']=[]
        self.assertEqual(models.training_status(other,draft,models.catalog()),
                         dict(trained=True,saved_classifier=True,pending=False))
        self.assertEqual(models.image_status(other)['predictions'],[])
        # A single-image training result already IS a saved run; no extra prediction is needed.
        self.trained_fixture([inputs[0]])
        result=models.image_status(self.store.study(self.sid))
        self.assertEqual(len(result['predictions']),2)
        self.assertTrue(result['latest_prediction']['self_trained'])

    def test_prediction_target_does_not_get_training_badge(self):
        other=self.store.create(self.root,'Other',np.zeros((16,16),np.uint8),self.study['calibration'],{},['Beta','Alpha'])
        model=self.model_fixture();vid,stage=self.store.stage(other['id'])
        (stage/'classifier.model').write_bytes(b'model copy')
        self.store.publish(other['id'],vid,stage,dict(classes=['Beta','Alpha'],settings=settings({}),
            classifier='classifier.model',model_ref=model,probabilities='probabilities.tif'),'Prediction')
        models=Classifiers(self.store)
        self.assertEqual(models.training_status(other,self.store.draft(other['id']),models.catalog()),
                         dict(trained=False,saved_classifier=False,pending=False))

    def test_remove_restore_keeps_artifacts_groups_and_shared_classifier_references(self):
        self.store.organize(self.sid, dict(study_group='Study',sample='A',condition='6k'))
        model = self.model_fixture()
        other = self.store.create(self.root,'Replicate',np.zeros((16,16),np.uint8),self.study['calibration'],{},['Beta','Alpha'])
        self.store.organize(other['id'],dict(study_group='Study',sample='A',condition='6k'))
        Classifiers(self.store).assign(other['id'],'condition',model)
        folder = self.store.folder(self.sid)
        protected = {p:p.read_bytes() for p in folder.rglob('*') if p.is_file() and p.name != 'study.json'}
        original = self.store.study(self.sid)
        service = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        removed = service.api('remove-image', {'study':self.sid})
        self.assertTrue(removed['removed_from_study_at'])
        state = service.status()
        self.assertEqual([i['id'] for i in state['studies']],[other['id']])
        self.assertEqual(state['removed_images'][0]['id'],self.sid)
        self.assertEqual(state['image_status'][other['id']]['assignment']['ref'],model)
        self.assertEqual(state['classifiers'][0]['versions'][0]['ref'],model)
        service.thread = SimpleNamespace(is_alive=lambda:True)
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            job = service.submit(other['id'],'predict',{'model_ref':model})
            self.assertEqual(job['model_ref'],model)
            with self.assertRaisesRegex(ValueError,'Restore this image'):service.submit(self.sid,'train',{})
            with self.assertRaisesRegex(ValueError,'Restore this image'):service.submit(other['id'],'train',{'training_images':[self.sid]})
        with self.assertRaisesRegex(ValueError,'Restore this image'):service.save_draft(self.sid,service.store.draft(self.sid))
        with self.assertRaisesRegex(ValueError,'Restore this image'):service.store.organize(self.sid,{'sample':'Changed'})
        restarted = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        restored = restarted.api('restore-image',{'study':self.sid})
        self.assertEqual(restored,original)
        self.assertEqual(len(restarted.status()['studies']),2)
        self.assertFalse(restarted.status()['removed_images'])
        self.assertEqual({p:p.read_bytes() for p in protected},protected)

    def test_removal_waits_for_jobs_using_target_training_or_model_image(self):
        service = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        for extra in ({'study':self.sid}, {'training_images':[{'image_id':self.sid}]}, {'model_ref':{'image':self.sid}}):
            for state in ('queued','running','editing'):
                service.jobs={'job':{'study':'other','state':state,**extra}}
                with self.assertRaisesRegex(ValueError,'Finish or cancel'):service.remove_image(self.sid)
                self.assertNotIn('removed_from_study_at',self.store.study(self.sid))
        service.jobs={}
        original=(self.store.folder(self.sid)/'study.json').read_bytes()
        with patch('tem_workbench.segmentation.store.atomic_json',side_effect=OSError('Disk unavailable')):
            with self.assertRaises(OSError):service.remove_image(self.sid)
        self.assertEqual((self.store.folder(self.sid)/'study.json').read_bytes(),original)

    def test_pooled_training_freezes_each_image_once_and_combines_class_coverage(self):
        other=self.store.create(self.root,'Second size',np.zeros((20,24),np.uint8),self.study['calibration'],{},['Beta','Alpha'])
        for i,sid in enumerate([self.sid,other['id']]):
            draft=self.store.draft(sid);draft['strokes']=[dict(id='stroke',class_index=i,points=[[1,1],[3,3]],stroke_width=1)]
            self.store.save_draft(sid,draft)
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'));service.thread=SimpleNamespace(is_alive=lambda:True)
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            job=service.submit(self.sid,'train',{'training_images':[self.sid,other['id']],'classifier_name':'Shared'})
            with self.assertRaisesRegex(ValueError,'distinct'):service.submit(self.sid,'train',{'training_images':[self.sid,self.sid]})
        request=json.loads((service.root/job['id']/'request.json').read_text())
        self.assertEqual(len(request['training_inputs']),2)
        frozen=Path(request['training_inputs'][1]['annotations']).read_bytes()
        draft=service.store.draft(other['id']);draft['strokes']=[];service.store.save_draft(other['id'],draft)
        self.assertEqual(frozen,Path(request['training_inputs'][1]['annotations']).read_bytes())
        self.assertEqual(job['training_images'][1]['width'],24)
        self.assertEqual(job['training_images'][0]['stroke_counts'],[1,0])
        self.assertEqual(job['training_images'][1]['stroke_counts'],[0,1])
        with zipfile.ZipFile(service.root/job['id']/'output'/'training_inputs.zip') as archive:
            self.assertEqual(set(archive.namelist()),{'000.tif','000.json','001.tif','001.json','manifest.json'})
            self.assertEqual(json.loads(archive.read('001.json'))['strokes'][0]['class_index'],1)
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            with self.assertRaisesRegex(ValueError,'no training strokes'):service.submit(self.sid,'train',{'training_images':[self.sid,other['id']]})

    def test_cross_image_prediction_keeps_target_strokes_and_saved_model_settings(self):
        ref=self.model_fixture()
        other=self.store.create(self.root,'Target',np.zeros((20,24),np.uint8),self.study['calibration'],{},['One','Two'])
        before=self.store.draft(other['id'])
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'));service.thread=SimpleNamespace(is_alive=lambda:True)
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            job=service.submit(other['id'],'predict',{'model_ref':ref})
        request=json.loads((service.root/job['id']/'request.json').read_text())
        frozen=json.loads(Path(request['annotations']).read_text())
        self.assertEqual(frozen['classes'],['Beta','Alpha']);self.assertEqual(frozen['strokes'],[])
        self.assertEqual(service.store.draft(other['id']),before)
        self.assertEqual(job['model_ref'],ref)
        self.assertEqual(request['model_session'],str(self.store.folder(self.sid)/'versions'/ref['version']))

    def test_pooled_class_order_and_group_must_match(self):
        other=self.store.create(self.root,'Other',np.zeros((16,16),np.uint8),self.study['calibration'],{},['Alpha','Beta'])
        for sid in [self.sid,other['id']]:
            draft=self.store.draft(sid);draft['strokes']=[dict(id='stroke',class_index=0,points=[[1,1],[3,3]])];self.store.save_draft(sid,draft)
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'));service.thread=SimpleNamespace(is_alive=lambda:True)
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            with self.assertRaisesRegex(ValueError,'same class names'):service.submit(self.sid,'train',{'training_images':[self.sid,other['id']]})
            service.store.organize(other['id'],dict(study_group='Different'))
            with self.assertRaisesRegex(ValueError,'same study'):service.submit(self.sid,'train',{'training_images':[self.sid,other['id']]})

    def test_figures_preparation_retains_metadata_and_reviewed_crop(self):
        source = self.root / 'specimen.tif'
        pixels = np.full((256,256),120,dtype=np.uint8); pixels[200:] = 0
        Image.fromarray(pixels).save(source)
        def uncalibrated(_): raise ValueError('Calibrate first')
        engine = SimpleNamespace(files={'image':source}, file_rows={'image':{'source_id':'project'}},
                                 allowed_path=lambda path:Path(path).resolve()==source.resolve(), dm_reader=None,
                                 load=uncalibrated, output_for=lambda _:self.root)
        service = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json',engine=engine,lock=threading.RLock()))
        with patch('tem_workbench.figures.creator._footer_ocr',return_value=('15 kV',None,'')):
            prepared = service.prepare({'file_id':'image'})
        self.assertEqual(prepared['roi'],[0,0,256,200])
        self.assertTrue(prepared['inspection']['footer_detected'])
        body = dict(file_id='image',preparation_token=prepared['token'],
                    calibration={'pixel_width':2,'pixel_height':2,'unit':'nm'},roi=[5,7,80,90])
        study = service.create(body)
        self.assertEqual([study['width'],study['height']],[80,90])
        self.assertEqual(study['source']['roi'],[5,7,80,90])
        self.assertEqual(study['source']['preparation']['metadata'],prepared['inspection']['metadata'])
        self.assertEqual(study['source']['preparation']['sha256'],prepared['inspection']['sha256'])
        self.assertEqual(service.store.draft(study['id'])['classes'],['Class 1','Class 2'])
        self.assertEqual(study['calibration']['pixel_width'],2)
        with Image.open(source) as image:self.assertEqual(image.size,(256,256))
        with Image.open(service.store.folder(study['id'])/'source.tif') as image:
            np.testing.assert_array_equal(np.asarray(image),pixels[7:97,5:85])
        with self.assertRaisesRegex(ValueError,'configured project'):service.prepare({'file_id':'other'})
        with self.assertRaisesRegex(ValueError,'Review this source'):service.create({**body,'file_id':'other'})
        source.write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError,'source changed'):service.create(body)

    def test_manual_crop_of_high_depth_image_without_detectable_footer(self):
        source = self.root / 'other-sem.tif'
        pixels = (np.arange(120*160).reshape(120,160) + 12000).astype(np.uint16)
        Image.fromarray(pixels).save(source)
        before = source.read_bytes()
        def uncalibrated(_): raise ValueError('Calibrate first')
        engine = SimpleNamespace(files={'image':source}, file_rows={'image':{}}, dm_reader=None,
            allowed_path=lambda path:Path(path).resolve()==source.resolve(), load=uncalibrated,
            output_for=lambda _:self.root)
        service = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json',engine=engine,lock=threading.RLock()))
        self.addCleanup(service.close)
        with patch('tem_workbench.figures.creator._footer_and_bar',return_value=(120,None)):
            prepared=service.prepare({'file_id':'image'})
        self.assertFalse(prepared['inspection']['footer_detected'])
        self.assertEqual(prepared['roi'],[0,0,160,120])
        body=dict(file_id='image',preparation_token=prepared['token'],roi=[7,9,71,83],
                  calibration={'pixel_width':1,'pixel_height':1,'unit':'pixel'})
        study=service.create(body)
        with Image.open(service.store.folder(study['id'])/'source.tif') as crop:
            np.testing.assert_array_equal(np.asarray(crop),pixels[9:92,7:78])
        other=service.create({**body,'roi':[0,0,160,120]})
        self.assertNotEqual(other['id'],study['id'])
        self.assertEqual(service.store.study(study['id'])['source']['roi'],[7,9,71,83])
        self.assertEqual(source.read_bytes(),before)

    def test_full_file_metadata_does_not_leave_footer_in_prepared_specimen(self):
        from tests.test_footer_detection import specimen_with_footer
        source = self.root / 'sem.tif'
        specimen_with_footer().save(source)
        source.with_suffix('.txt').write_text('[SemImageFile]\nDataSize=1280x1040\nPixelSize=3457.03\n')
        before = source.read_bytes()
        def uncalibrated(_): raise ValueError('Calibrate first')
        engine = SimpleNamespace(files={'image':source}, file_rows={'image':{}}, dm_reader=None,
            allowed_path=lambda path:Path(path).resolve()==source.resolve(), load=uncalibrated,
            output_for=lambda _:self.root)
        service = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json',engine=engine,lock=threading.RLock()))
        self.addCleanup(service.close)
        with patch('tem_workbench.figures.creator._ocr_image',return_value=''):
            prepared = service.prepare({'file_id':'image'})
        self.assertEqual(prepared['roi'],[0,0,1280,960])
        self.assertTrue(prepared['inspection']['footer_detected'])
        self.assertEqual(prepared['pixel_size_nm'],3457.03)
        created = service.create(dict(file_id='image',preparation_token=prepared['token'],roi=prepared['roi'],
                                      calibration={'pixel_width':3457.03,'pixel_height':3457.03,'unit':'nm'}))
        with Image.open(service.store.folder(created['id'])/'source.tif') as crop:
            np.testing.assert_array_equal(np.asarray(crop),np.asarray(specimen_with_footer())[:960])
        self.assertEqual(source.read_bytes(),before)

    def test_folder_plan_respects_scope_and_groups_immediate_subfolders(self):
        from tem_workbench.figures.creator import list_images
        root=(self.root/'sources').resolve();root.mkdir()
        for relative in ['Sample/one.tif','Sample/6k/two.tif','Sample/6k/repeat/three.tif','Sample20/outside.tif']:
            path=root/relative;path.parent.mkdir(parents=True,exist_ok=True);Image.fromarray(np.zeros((20,20),np.uint8)).save(path)
        sources=[{'id':'project','name':'Project','path':str(root)}]
        engine=SimpleNamespace(files={},sources=sources,allowed_path=lambda p:Path(p).resolve().is_relative_to(root))
        app=SimpleNamespace(config_path=self.root/'.tem-paths.json',engine=engine,
            figure_listing=lambda body:{**list_images(root),'images':[{**r,'source_id':'project'} for r in list_images(root)['images']]})
        service=Segmentation(app)
        plan=service.folder_plan({'folder':str(root/'Sample')})
        self.assertEqual(plan['sample'],'Sample');self.assertEqual(len(plan['images']),3)
        self.assertEqual({r['name']:r['condition'] for r in plan['images']},{'one.tif':'','two.tif':'6k','three.tif':'6k'})
        self.assertEqual(len(service.folder_plan({'folder':str(root/'Sample'),'subfolders':False})['images']),1)
        fixed=service.folder_plan({'folder':str(root/'Sample'),'conditions_from_folders':False,'condition':'As received'})
        self.assertTrue(all(r['condition']=='As received' for r in fixed['images']))
        outside=next(r['id'] for r in service.images({})['images'] if r['name']=='outside.tif')
        with self.assertRaisesRegex(ValueError,'outside this folder'):service.folder_plan({'folder':str(root/'Sample'),'file_ids':[outside]})
        with self.assertRaisesRegex(ValueError,'from this project'):service.folder_plan({'folder':str(self.root)})
        self.assertEqual(len(service.store.list()),1,'Previewing must not create segmentation images')

    def test_image_browser_membership_reports_study_and_removed_state(self):
        source=self.root/'browser.tif';Image.fromarray(np.zeros((16,16),np.uint8)).save(source)
        image=self.store.create(self.root,'Browser image',np.zeros((16,16),np.uint8),self.study['calibration'],
                                {'path':str(source),'project_id':'project'},['Beta','Alpha'])
        self.store.organize(image['id'],dict(study_group='Study',sample='A',condition='6k'))
        sources=[{'id':'project','name':'Project','path':str(self.root)}]
        app=SimpleNamespace(config_path=self.root/'.tem-paths.json',engine=SimpleNamespace(files={},sources=sources),
            figure_listing=lambda body:{'images':[dict(path=str(source),name=source.name)]})
        service=Segmentation(app)
        membership=service.images({})['images'][0]['study_memberships'][0]
        self.assertEqual(membership,dict(id=image['id'],study='Study',sample='A',condition='6k',project='project',removed=False))
        service.remove_image(image['id'])
        self.assertTrue(service.images({})['images'][0]['study_memberships'][0]['removed'])

    def test_folder_import_retry_keeps_existing_strokes_and_detects_changed_source(self):
        source=self.root/'batch.tif';Image.fromarray(np.full((32,32),100,np.uint8)).save(source)
        def load(_):raise ValueError('Uncalibrated')
        engine=SimpleNamespace(files={'image':source},file_rows={},allowed_path=lambda p:Path(p).resolve()==source.resolve(),
                               dm_reader=None,load=load,output_for=lambda _:self.root)
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json',engine=engine,lock=threading.RLock()))
        prepared=service.prepare({'file_id':'image','preview':False});self.assertIsNone(prepared['preview'])
        body=dict(file_id='image',preparation_token=prepared['token'],study_group='Folder study',sample='Sample',condition='6k',
                  calibration={'pixel_width':1,'pixel_height':1,'unit':'pixel'},roi=prepared['roi'])
        first=service.import_folder_image(body);self.assertFalse(first['existing'])
        sid=first['image']['id'];draft=service.store.draft(sid)
        draft['strokes']=[dict(id='kept',class_index=0,points=[[1,1],[3,3]])];service.store.save_draft(sid,draft)
        again=service.import_folder_image(body);self.assertTrue(again['existing']);self.assertEqual(again['image']['id'],sid)
        self.assertEqual(service.store.draft(sid)['strokes'][0]['id'],'kept')
        renamed = {**body, 'sample':'B11', 'condition':'Corrected'}
        self.assertEqual(service.import_folder_image(renamed)['image']['id'], sid)
        service.remove_image(sid)
        with self.assertRaisesRegex(ValueError,'Restore it from Removed images'):service.import_folder_image(renamed)
        service.store.set_removed(sid,False)
        source.write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError,'source changed'):service.import_folder_image(body)

    def test_restore_duplicate_guard_preserves_history_and_scope(self):
        source={'path':str(self.root/'original.tif'),'roi':[0,0,16,16],'preparation':{'sha256':'original-hash'}}
        first=self.store.create(self.root,'First',np.zeros((16,16),np.uint8),self.study['calibration'],source,['Beta','Alpha'])
        second=self.store.create(self.root,'Second',np.zeros((16,16),np.uint8),self.study['calibration'],source,['Beta','Alpha'])
        self.store.organize(second['id'],{'sample':'Renamed'})
        self.store.set_removed(second['id'],True)
        with self.assertRaisesRegex(ValueError,'already in the study'):self.store.set_removed(second['id'],False)
        self.assertTrue(self.store.study(second['id'])['removed_from_study_at'])
        self.store.organize(first['id'],{'study_group':'Other study'})
        self.store.set_removed(second['id'],False)
        self.assertNotIn('removed_from_study_at',self.store.study(second['id']))

    def test_version_rename_delete_restore_preserves_files_and_export_name(self):
        vid = self.checkpoint()
        service = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        folder, _ = service.store.version(self.sid, vid)
        before = {p.name:p.read_bytes() for p in folder.iterdir()}
        draft = service.store.draft(self.sid)
        service.store.rename_version(self.sid, vid, 'Reviewed baseline')
        with zipfile.ZipFile(io.BytesIO(service.export_checkpoint(self.sid, vid))) as archive:
            self.assertEqual(json.loads(archive.read('session.json'))['label'], 'Reviewed baseline')
        service.delete_version(self.sid, vid)
        self.assertEqual(service.detail(self.sid)['versions'], [])
        self.assertEqual(service.store.draft(self.sid), draft)
        service = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        self.assertEqual(service.detail(self.sid)['deleted_versions'][0]['label'], 'Reviewed baseline')
        service.restore_deleted_version(self.sid, vid)
        self.assertEqual(service.store.study(self.sid)['versions'], [vid])
        self.assertEqual({p.name:p.read_bytes() for p in folder.iterdir()}, before)
        with self.assertRaises(ValueError): service.store.rename_version(self.sid, vid, ' ')

    def test_delete_models_preserves_references_and_stable_version_numbers(self):
        first = self.model_fixture(); second = self.model_fixture()
        service = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        with self.assertRaisesRegex(ValueError, 'assigned'): service.delete_version(self.sid, second['version'])
        service.classifiers.assign(self.sid, 'condition', None)
        vid, stage = service.store.stage(self.sid)
        service.store.publish(self.sid, vid, stage, dict(classes=['Beta','Alpha'], settings=settings({}), model_ref=first, action='predict'), 'Applied result')
        with self.assertRaisesRegex(ValueError, 'Used by saved'): service.delete_version(self.sid, first['version'])
        service.delete_version(self.sid, vid)
        service.delete_version(self.sid, first['version'])
        self.assertEqual(service.classifiers.catalog()[0]['versions'][0]['number'], 2)
        with self.assertRaisesRegex(ValueError, 'deleted'): service.classifiers.resolve(first)
        with self.assertRaisesRegex(ValueError, 'source classifier'): service.restore_deleted_version(self.sid, vid)
        service.restore_deleted_version(self.sid, first['version'])
        service.restore_deleted_version(self.sid, vid)
        service.jobs['busy'] = dict(study=self.sid, state='running', model_ref=second)
        with self.assertRaisesRegex(ValueError, 'Finish or cancel'): service.delete_version(self.sid, second['version'])

    def test_saved_version_action_uses_selected_strokes_and_settings(self):
        draft = self.store.draft(self.sid)
        draft['strokes'] = [dict(id='original', class_index=0, points=[[1,1],[2,2]], stroke_width=2)]
        draft = self.store.save_draft(self.sid, draft)
        vid, stage = self.store.stage(self.sid); atomic_json(stage/'annotations.json', draft)
        self.store.publish(self.sid, vid, stage, dict(classes=draft['classes'],settings=draft['settings'],annotations='annotations.json'), 'Saved training')
        service = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        service.thread = SimpleNamespace(is_alive=lambda:True)
        self.assertTrue(service.version_draft_state(self.sid,vid)['matches'])
        frozen=json.loads((stage.parent/vid/'annotations.json').read_text())
        frozen['strokes'][0].update(encoded_roi=base64.b64encode(b'Iout'+bytes(60)).decode(),roi_type='Freeline',points=[[1.0,1.0],[2.0,2.0]])
        atomic_json(stage.parent/vid/'annotations.json',frozen)
        self.assertTrue(service.version_draft_state(self.sid,vid)['matches'])
        changed = service.store.draft(self.sid);changed['settings']['trees']=500
        service.store.save_draft(self.sid, changed)
        self.assertFalse(service.version_draft_state(self.sid,vid)['matches'])
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            with self.assertRaisesRegex(ValueError,'Save a new version'): service.submit(self.sid,'gui',{'version':vid,'use_saved_version':True})
            service.api('restore',{'study':self.sid,'version':vid})
            job=service.submit(self.sid,'gui',{'version':vid,'use_saved_version':True,'settings':{'trees':999}})
        request=json.loads((service.root/job['id']/'request.json').read_text())
        frozen=json.loads(Path(request['annotations']).read_text())
        self.assertEqual(request['settings']['trees'],200)
        self.assertEqual(frozen['strokes'][0]['id'],draft['strokes'][0]['id'])
        self.assertEqual(frozen['strokes'][0]['points'],draft['strokes'][0]['points'])
        self.assertEqual(request['session'],str(self.store.folder(self.sid)/'versions'/vid))

    def test_basic_study_training_and_promotion_retains_independent_original(self):
        service = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        record=service.workflows.create('project','Simple set')
        self.assertEqual(record['mode'],'basic')
        service.store.organize(self.sid,{'study_group':'Simple set','sample':'A'})
        image=service.store.study(self.sid);image['source']['project_id']='project'
        atomic_json(service.store.folder(self.sid)/'study.json',image)
        self.store.index=service.store.index
        model=self.model_fixture()
        service.workflows.trained(service.store.study(self.sid),model)
        original={p.relative_to(service.store.folder(self.sid)):p.read_bytes() for p in service.store.folder(self.sid).rglob('*') if p.is_file()}
        promoted=service.workflows.promote('project','Simple set','Advanced copy')
        self.assertEqual(promoted['mode'],'advanced')
        copies=[s for s in service.store.list() if s.get('study_group')=='Advanced copy']
        self.assertEqual(len(copies),1);self.assertNotEqual(copies[0]['id'],self.sid)
        self.assertEqual(promoted['model_ref']['image'],copies[0]['id'])
        self.assertEqual({p.relative_to(service.store.folder(self.sid)):p.read_bytes() for p in service.store.folder(self.sid).rglob('*') if p.is_file()},original)
        copy_draft=service.store.draft(copies[0]['id']);copy_draft['settings']['trees']=50
        service.store.save_draft(copies[0]['id'],copy_draft)
        self.assertEqual(service.store.draft(self.sid)['settings']['trees'],200)
        with self.assertRaisesRegex(ValueError,'cannot become Basic'): service.workflows.create('project','Advanced copy')
        with self.assertRaisesRegex(ValueError,'Only Basic'): service.workflows.promote('project','Advanced copy','Again')
        restarted=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        self.assertEqual(restarted.workflows.get(restarted.store.study(self.sid))['mode'],'basic')

    def test_basic_grouping_persists_without_changing_training_sets(self):
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        service.workflows.create('project','Grouping')
        record=service.workflows.records()[0]
        rules=dict(sample=True, conditions=True, fields=['magnification','voltage_kv'])
        result=service.api('study-grouping',dict(project='project',name='Grouping',revision=0,rules=rules))
        self.assertEqual(result['revision'],1)
        self.assertEqual(service.workflows.records()[0].get('classifier_rows'),record.get('classifier_rows'))
        restarted=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        self.assertEqual(restarted.workflows.records()[0]['grouping_rules'],rules)
        with self.assertRaisesRegex(ValueError,'another window'):
            service.api('study-grouping',dict(project='project',name='Grouping',revision=0,rules=rules))
        for invalid in [dict(rules,fields=['unknown']),dict(rules,sample='yes'),dict(rules,fields=['probe','probe'])]:
            with self.assertRaisesRegex(ValueError,'valid sample'):
                service.api('study-grouping',dict(project='project',name='Grouping',revision=1,rules=invalid))
        with patch.object(service.store,'save_index',side_effect=OSError('disk full')):
            with self.assertRaises(OSError):
                service.api('study-grouping',dict(project='project',name='Grouping',revision=1,rules=dict(rules,sample=False)))
        self.assertEqual(service.workflows.records()[0]['grouping_rules'],rules)
        self.assertEqual(service.workflows.records()[0]['grouping_revision'],1)

    def test_basic_rows_persist_and_allow_pooled_training(self):
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'));service.thread=SimpleNamespace(is_alive=lambda:True)
        service.workflows.create('project','Plan')
        other=service.store.create(self.root,'Other',np.zeros((20,24),np.uint8),self.study['calibration'],{},['Beta','Alpha'])
        for index,sid in enumerate([self.sid,other['id']]):
            image=service.store.study(sid);image.update(study_group='Plan');image['source']['project_id']='project';atomic_json(service.store.folder(sid)/'study.json',image)
            draft=service.store.draft(sid);draft['strokes']=[dict(id='stroke',class_index=index,points=[[1,1],[3,3]],stroke_width=1)];service.store.save_draft(sid,draft)
        service.jobs['unrelated']=dict(id='unrelated',state='running',study=self.sid)
        row=service.api('basic-row',dict(project='project',name='Plan',training_images=[self.sid,other['id']],apply_images=[other['id']]))
        service.jobs.clear()
        self.assertEqual(row['training_images'],[self.sid,other['id']])
        estimate=service.status()['training_memory'][row['id']]
        self.assertTrue(estimate['available'])
        self.assertEqual(estimate['training_images'],2)
        self.assertEqual(estimate['largest_pixels'],24*20)
        with self.assertRaisesRegex(ValueError,'another window'):service.api('basic-row',dict(project='project',name='Plan',row=row['id'],revision=0,apply_images=[]))
        with self.assertRaisesRegex(ValueError,'distinct active'):service.api('basic-row',dict(project='project',name='Plan',row=row['id'],revision=row['revision'],apply_images=['unknown']))
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            job=service.submit(self.sid,'train',{'basic_row':row['id']})
        self.assertEqual([i['image_id'] for i in job['training_images']],[self.sid,other['id']])
        self.assertEqual(job['basic_row'],row['id'])
        saved=service.workflows.row(service.store.study(self.sid),row['id'])
        self.assertEqual(saved['classifier_id'],job['classifier_family']['id'])
        self.assertEqual(saved['apply_images'],[other['id']])
        with self.assertRaisesRegex(ValueError,'Finish or cancel training'):service.api('basic-row',dict(project='project',name='Plan',row=row['id'],revision=saved['revision'],apply_images=[]))
        restarted=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        self.assertEqual(restarted.workflows.row(restarted.store.study(self.sid),row['id']),saved)

    def test_basic_set_names_preserve_classifier_and_results(self):
        service, _, _, _, body = self.rebuild_fixture()
        row = body['expected_rows'][0]
        before = copy.deepcopy(service.classifiers.catalog())
        versions = copy.deepcopy(service.store.study(self.sid)['versions'])
        legacy = copy.deepcopy(row)
        legacy['name'] = '1.5Fe_2k'
        self.assertEqual(service.workflows.named_rows([legacy])[0]['name'], 'Training set 1')
        saved = service.api('basic-row', dict(project='project', name='Rebuild', row=row['id'],
            revision=row['revision'], row_name='  Fine structure  '))
        self.assertEqual(saved['name'], 'Fine structure')
        self.assertTrue(saved['name_customized'])
        self.assertEqual(saved['classifier_id'], row['classifier_id'])
        self.assertEqual(service.classifiers.catalog(), before)
        self.assertEqual(service.store.study(self.sid)['versions'], versions)
        self.assertEqual(service.workflows.row(service.store.study(self.sid), row['id']), saved)
        for value in ['', '   ', 'x' * 151, None]:
            with self.assertRaisesRegex(ValueError, '1–150'):
                service.api('basic-row', dict(project='project', name='Rebuild', row=row['id'],
                    revision=saved['revision'], row_name=value))
        with self.assertRaisesRegex(ValueError, 'another window'):
            service.api('basic-row', dict(project='project', name='Rebuild', row=row['id'],
                revision=row['revision'], row_name='Stale edit'))
        with patch.object(service.store, 'save_index', side_effect=OSError('disk')):
            with self.assertRaises(OSError):
                service.api('basic-row', dict(project='project', name='Rebuild', row=row['id'],
                    revision=saved['revision'], row_name='Not saved'))
        self.assertEqual(service.workflows.row(service.store.study(self.sid), row['id']), saved)
        restarted = Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        self.addCleanup(restarted.close)
        self.assertEqual(restarted.workflows.row(restarted.store.study(self.sid), row['id']), saved)

    def rebuild_fixture(self):
        model=self.prediction_fixture()
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        self.addCleanup(service.close)
        service.workflows.create('project','Rebuild')
        image=service.store.study(self.sid);image['study_group']='Rebuild';image['source']['project_id']='project'
        atomic_json(service.store.folder(self.sid)/'study.json',image)
        other=service.store.create(self.root,'Target',np.zeros((20,24),np.uint8),self.study['calibration'],{'project_id':'project'},['Beta','Alpha'])
        service.store.organize(other['id'],{'study_group':'Rebuild'})
        record=service.workflows.get(image);rows=service.workflows.rows(record)
        body=dict(project='project',name='Rebuild',expected_rows=rows,grouping_revision=0,
                  rows=[dict(training_images=[self.sid],apply_images=[other['id']])])
        return service,image,other,model,body

    def test_rebuild_training_sets_reuses_models_and_preserves_history(self):
        service,image,other,model,body=self.rebuild_fixture()
        files={p:p.read_bytes() for p in service.store.folder(self.sid).rglob('*') if p.is_file()}
        catalog=service.classifiers.catalog()
        result=service.api('rebuild-training-sets',body)
        self.assertEqual(result[0]['classifier_id'],body['expected_rows'][0]['classifier_id'])
        self.assertEqual(result[0]['id'],body['expected_rows'][0]['id'])
        body.update(expected_rows=result,rows=[dict(training_images=[self.sid,other['id']],apply_images=[])])
        merged=service.api('rebuild-training-sets',body)
        self.assertNotIn('classifier_id',merged[0])
        self.assertEqual(service.workflows.rows(service.workflows.get(image)),merged,'Old model must not regenerate a retired row')
        self.assertEqual(service.classifiers.catalog(),catalog)
        self.assertEqual({p:p.read_bytes() for p in files},files,'Drafts and saved model/results stay byte-identical')
        restarted=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'));self.addCleanup(restarted.close)
        self.assertEqual(restarted.workflows.rows(restarted.workflows.get(image)),merged)

    def test_initial_preparation_is_atomic_and_preserves_deliberately_empty_plans(self):
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        self.addCleanup(service.close)
        service.workflows.create('project','Initial')
        image=service.store.study(self.sid);image['study_group']='Initial';image['source']['project_id']='project'
        atomic_json(service.store.folder(self.sid)/'study.json',image)
        self.assertFalse(service.workflows.records()[0]['preparation_started'])
        body=dict(project='project',name='Initial',initialize=True,expected_rows=[],grouping_revision=0,
                  rows=[dict(training_images=[self.sid],apply_images=[])])
        with patch.object(service.store,'save_index',side_effect=OSError('disk full')):
            with self.assertRaises(OSError):service.api('rebuild-training-sets',body)
        self.assertFalse(service.workflows.records()[0]['preparation_started'])
        row=service.api('rebuild-training-sets',body)[0]
        self.assertTrue(service.workflows.records()[0]['preparation_started'])
        with self.assertRaisesRegex(ValueError,'already started'):service.api('rebuild-training-sets',body)
        service.api('basic-row',dict(project='project',name='Initial',row=row['id'],revision=row['revision'],remove=True))
        restarted=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'));self.addCleanup(restarted.close)
        record=restarted.workflows.records()[0]
        self.assertEqual(record['classifier_rows'],[])
        self.assertTrue(record['preparation_started'])
        with self.assertRaisesRegex(ValueError,'already started'):restarted.api('rebuild-training-sets',body)

    def test_rebuild_rejects_stale_partial_and_busy_previews_and_rolls_back(self):
        service,image,other,model,body=self.rebuild_fixture()
        original=copy.deepcopy(service.workflows.get(image))
        invalid=[dict(body,expected_rows=[]),dict(body,grouping_revision=9),dict(body,rows=[]),
                 dict(body,rows=[dict(training_images=[self.sid],apply_images=[])]),
                 dict(body,rows=[dict(training_images=[self.sid],apply_images=[self.sid,other['id']])]),
                 dict(body,rows=[dict(training_images=[self.sid],apply_images=['other-study'])])]
        for bad in invalid:
            with self.assertRaises(ValueError):service.api('rebuild-training-sets',bad)
            self.assertEqual(service.workflows.get(image),original)
        service.jobs['busy']=dict(state='running',study=other['id'],training_images=[])
        with self.assertRaisesRegex(ValueError,'Finish or cancel'):service.api('rebuild-training-sets',body)
        service.jobs.clear()
        with patch.object(service.store,'save_index',side_effect=OSError('disk full')):
            with self.assertRaises(OSError):service.api('rebuild-training-sets',body)
        self.assertEqual(service.workflows.get(image),original)

    def test_basic_reused_training_preserves_chosen_targets(self):
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        service.workflows.create('project','Plan')
        image=service.store.study(self.sid);image.update(study_group='Plan');image['source']['project_id']='project';atomic_json(service.store.folder(self.sid)/'study.json',image)
        other=service.store.create(self.root,'Target',np.zeros((20,24),np.uint8),self.study['calibration'],{'project_id':'project'},['Beta','Alpha'])
        other.update(study_group='Plan');atomic_json(service.store.folder(other['id'])/'study.json',other)
        first=service.api('basic-row',dict(project='project',name='Plan',training_images=[self.sid],apply_images=[self.sid]))
        second=service.api('basic-row',dict(project='project',name='Plan',training_images=[self.sid],apply_images=[other['id']]))
        service.workflows.link_row(image,first['id'],'family')
        service.workflows.link_row(image,second['id'],'family')
        rows=service.workflows.rows(service.workflows.get(image))
        self.assertEqual(len(rows),1)
        self.assertEqual(set(rows[0]['apply_images']),{self.sid,other['id']})

    def test_study_deletion_is_recoverable_and_blocks_running_work(self):
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        image=service.store.study(self.sid);image.update(study_group='Plan');image['source']['project_id']='project';atomic_json(service.store.folder(self.sid)/'study.json',image)
        original={str(p):p.read_bytes() for p in service.store.folder(self.sid).rglob('*') if p.is_file()}
        service.jobs['busy']=dict(id='busy',study=self.sid,state='running')
        with self.assertRaisesRegex(ValueError,'Finish or cancel'):service.api('delete-study',dict(project='project',name='Plan'))
        service.jobs.clear();service.api('delete-study',dict(project='project',name='Plan'))
        status=service.status();self.assertEqual(status['studies'],[]);self.assertEqual(status['deleted_studies'][0]['name'],'Plan')
        with self.assertRaisesRegex(ValueError,'Restore this study'):service.store.active_study(self.sid)
        self.assertEqual({str(p):p.read_bytes() for p in service.store.folder(self.sid).rglob('*') if p.is_file()},original)
        service.api('restore-study',dict(project='project',name='Plan'));self.assertEqual(service.status()['studies'][0]['id'],self.sid)

    def test_comparison_supports_four_results_and_independent_image_geometry(self):
        versions=[self.checkpoint() for _ in range(4)]
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        data=service.compare_items([{'image':self.sid,'version':v} for v in versions],'Beta','same')
        self.assertEqual(len(data['entries']),4);self.assertTrue(data['same_image'])
        other=service.store.create(self.root,'Different size',np.zeros((10,20),np.uint8),
            {'pixel_width':2,'pixel_height':3,'unit':'nm'},{},['Beta','Alpha'])
        vid,stage=service.store.stage(other['id']);a=np.ones((10,20),np.float32)*.25
        Image.fromarray(a).save(stage/'probabilities.tif',save_all=True,append_images=[Image.fromarray(1-a)])
        service.store.publish(other['id'],vid,stage,dict(classes=['Beta','Alpha'],settings=settings({}),probabilities='probabilities.tif'),'Other result')
        items=[{'image':self.sid,'version':versions[0]},{'image':other['id'],'version':vid}]
        data=service.compare_items(items,'Beta','different')
        self.assertFalse(data['same_image']);self.assertEqual(data['entries'][1]['study']['width'],20)
        self.assertEqual(data['entries'][1]['study']['calibration']['pixel_height'],3)
        self.assertEqual(sum(data['entries'][1]['hist']),200)
        with self.assertRaisesRegex(ValueError,'different image'):service.compare_items([items[0],items[0]],'Beta','different')
        with self.assertRaisesRegex(ValueError,'one image'):service.compare_items(items,'Beta','same')
        with self.assertRaisesRegex(ValueError,'two, three or four'):service.compare_items(items[:1],'Beta','same')

    def test_missing_fiji_reports_setup_and_official_download(self):
        self.store.index['runtime']={'executable':str(self.root/'missing-fiji')};self.store.save_index()
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        cfg=service.configuration()
        self.assertFalse(cfg['available']);self.assertTrue(cfg['setup_required'])
        self.assertEqual(cfg['download_url'],'https://imagej.net/software/fiji/downloads')

    def prediction_fixture(self, model_bytes=b'model', model_ref=None):
        vid, stage = self.store.stage(self.sid)
        (stage/'classifier.model').write_bytes(model_bytes)
        with Image.open(self.store.folder(self.sid)/'source.tif') as im:
            # Different TIFF metadata must not disguise identical input pixels.
            im.save(stage/'training_image.tif', compression='tiff_deflate')
        a=np.full((16,16),.7,np.float32)
        Image.fromarray(a).save(stage/'probabilities.tif',save_all=True,append_images=[Image.fromarray(1-a)])
        state=dict(classes=['Beta','Alpha'],settings=settings({}),classifier='classifier.model',
                   image='training_image.tif',probabilities='probabilities.tif')
        if model_ref: state['model_ref']=model_ref
        self.store.publish(self.sid,vid,stage,state,'Training result')
        return {'image':self.sid,'version':vid}

    def test_prediction_reuses_training_result_and_force_is_explicit(self):
        model=self.prediction_fixture()
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        service.thread=SimpleNamespace(is_alive=lambda:True)
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            for force in (False, 'true', 1):
                result=service.submit(self.sid,'predict',{'model_ref':model,'force_rerun':force})
                self.assertTrue(result['reused']);self.assertEqual(result['version'],model['version'])
                self.assertEqual(service.jobs,{})
            job=service.submit(self.sid,'predict',{'model_ref':model,'force_rerun':True})
            self.assertTrue(job['force_rerun']);self.assertEqual(len(service.jobs),1)
            again=service.submit(self.sid,'predict',{'model_ref':model,'force_rerun':True})
            self.assertEqual(again['id'],job['id']);self.assertEqual(again['reuse_reason'],'active')
        self.assertEqual(service.store.study(self.sid)['versions'],[model['version']])

    def test_application_memory_preflight_is_read_only_and_skips_reused_work(self):
        model=self.prediction_fixture()
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        service.thread=SimpleNamespace(is_alive=lambda:True)
        other=service.store.create(self.root,'Larger target',np.zeros((24,32),np.uint8),self.study['calibration'],{},['Different','Target classes'])
        runtime={'available':True,'memory_gb':8,'threads':2}
        body=dict(items=[dict(study=self.sid,model_ref=model),dict(study=other['id'],model_ref=model)])
        with patch.object(service,'configuration',return_value=runtime):
            checked=service.api('prediction-memory',body)
            self.assertEqual([e['reused'] for e in checked['entries']],['saved',None])
            self.assertEqual(service.jobs,{})
            entry=checked['entries'][1]
            self.assertEqual(entry['estimate']['largest_pixels'],32*24)
            self.assertEqual(entry['estimate']['feature_planes'],62)
            forced=service.api('prediction-memory',dict(items=body['items'][:1],force_rerun=True))
            self.assertIsNone(forced['entries'][0]['reused'])
            request=dict(model_ref=model,memory_fingerprint=entry['estimate']['fingerprint'])
            runtime['memory_gb']=16
            with self.assertRaisesRegex(ValueError,'Fiji settings changed'):service.submit(other['id'],'predict',request)
            self.assertEqual(service.jobs,{})
            runtime['memory_gb']=8
            job=service.submit(other['id'],'predict',request)
            self.assertEqual(job['state'],'queued')
            self.assertEqual(service.api('prediction-memory',body)['entries'][1]['reused'],'active')

    def test_application_memory_rejects_changed_pixels_or_following_model(self):
        model=self.prediction_fixture()
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        service.thread=SimpleNamespace(is_alive=lambda:True)
        other=service.store.create(self.root,'Target',np.zeros((20,24),np.uint8),self.study['calibration'],{},['A','B'])
        selection=dict(family='legacy-'+self.sid,follow_latest=True)
        body=dict(items=[dict(study=other['id'],model_ref=selection)])
        with patch.object(service,'configuration',return_value={'available':True,'memory_gb':8,'threads':2}):
            original=service.api('prediction-memory',body)['entries'][0]
            Image.fromarray(np.ones((20,24),np.float32)).save(service.store.folder(other['id'])/'source.tif')
            with self.assertRaisesRegex(ValueError,'Target image'):
                service.submit(other['id'],'predict',dict(model_ref=selection,memory_fingerprint=original['estimate']['fingerprint']))
            checked=service.api('prediction-memory',body)['entries'][0]
            self.prediction_fixture(b'newer model')
            with self.assertRaisesRegex(ValueError,'classifier or Fiji'):
                service.submit(other['id'],'predict',dict(model_ref=selection,memory_fingerprint=checked['estimate']['fingerprint']))
            self.assertEqual(service.jobs,{})

    def test_changed_pixels_or_model_can_run_and_same_content_versions_reuse(self):
        model=self.prediction_fixture()
        clone=self.prediction_fixture()
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        service.thread=SimpleNamespace(is_alive=lambda:True)
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            self.assertTrue(service.submit(self.sid,'predict',{'model_ref':clone})['reused'])
            Image.fromarray(np.zeros((16,16),np.uint8)).save(self.store.folder(self.sid)/'source.tif')
            changed=service.submit(self.sid,'predict',{'model_ref':model})
            self.assertNotIn('reused',changed)
            newer=self.prediction_fixture(b'new model')
            # Remove only the fixture's probability file to represent a model with no prediction.
            folder,_=self.store.version(self.sid,newer['version']);(folder/'probabilities.tif').unlink()
            different=service.submit(self.sid,'predict',{'model_ref':newer})
            self.assertNotIn('reused',different);self.assertNotEqual(changed['id'],different['id'])

    def test_comparison_rejects_reapplication_of_same_classifier(self):
        model=self.prediction_fixture();repeat=self.prediction_fixture(model_ref=model)
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        with self.assertRaisesRegex(ValueError,'same classifier'):
            service.compare_items([model,repeat],'Beta','same')
        other=self.prediction_fixture(b'different model')
        self.assertEqual(len(service.compare_items([model,other],'Beta','same')['entries']),2)

    def test_training_reuses_frozen_inputs_and_allows_explicit_force_or_edits(self):
        draft=self.store.draft(self.sid)
        draft['strokes']=[dict(id='a',class_index=0,points=[[1,1],[3,3]],stroke_width=1),
                          dict(id='b',class_index=1,points=[[8,8],[10,10]],stroke_width=1)]
        self.store.save_draft(self.sid,draft)
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        service.thread=SimpleNamespace(is_alive=lambda:True)
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            first=service.submit(self.sid,'train',{})
            active=service.submit(self.sid,'train',{'force_retrain':True})
            self.assertEqual(active['id'],first['id']);self.assertEqual(active['reuse_reason'],'active')
            service.jobs[first['id']]['state']='complete'
            vid,stage=service.store.stage(self.sid)
            (stage/'classifier.model').write_bytes(b'model')
            (stage/'training_inputs.zip').write_bytes((service.root/first['id']/'output'/'training_inputs.zip').read_bytes())
            # Reconstruct pre-guard sessions from their frozen inputs, not current drafts.
            service.store.publish(self.sid,vid,stage,dict(classifier='classifier.model',classes=draft['classes'],
                settings=first['settings'],training_inputs='training_inputs.zip',training_images=first['training_images'],
                classifier_family=first['classifier_family']),'Existing training')
            reused=service.submit(self.sid,'train',{'label':'Renamed experiment'})
            self.assertTrue(reused['reused']);self.assertEqual(reused['version'],vid)
            self.assertEqual(len([j for j in service.jobs.values() if j['action']=='train']),1)
            self.assertEqual(len([j for j in service.jobs.values() if j.get('purpose')=='training_review']),1, 'Reuse repairs a missing training overlay without retraining')
            forced=service.submit(self.sid,'train',{'force_retrain':True})
            self.assertTrue(forced['force_retrain']);service.jobs[forced['id']]['state']='complete'
            changed=service.submit(self.sid,'train',{'settings':{**draft['settings'],'seed':99}})
            self.assertNotIn('reused',changed)
            changed_draft=service.store.draft(self.sid);changed_draft['strokes'][0]['points'][0]=[2,1]
            service.store.save_draft(self.sid,changed_draft)
            self.assertNotIn('reused',service.submit(self.sid,'train',{}))
            changed_draft=service.store.draft(self.sid);changed_draft['classes'][0]='New Beta'
            service.store.save_draft(self.sid,changed_draft)
            self.assertNotIn('reused',service.submit(self.sid,'train',{}))
            Image.fromarray(np.zeros((16,16),np.uint8)).save(self.store.folder(self.sid)/'source.tif')
            self.assertNotIn('reused',service.submit(self.sid,'train',{}))

    def test_saved_multi_image_membership_drives_self_application(self):
        other=self.store.create(self.root,'Training B',np.zeros((16,16),np.uint8),self.study['calibration'],{},['Beta','Alpha'])
        target=self.store.create(self.root,'Independent',np.zeros((16,16),np.uint8),self.study['calibration'],{},['Beta','Alpha'])
        ref=self.trained_fixture([{'image_id':self.sid},{'image_id':other['id']}])
        for sid,expected in [(self.sid,True),(other['id'],True),(target['id'],False)]:
            if sid==self.sid: vid=ref['version']
            else:
                vid,stage=self.store.stage(sid)
                a=np.full((16,16),.7,np.float32)
                Image.fromarray(a).save(stage/'probabilities.tif',save_all=True,append_images=[Image.fromarray(1-a)])
                self.store.publish(sid,vid,stage,dict(classes=['Beta','Alpha'],settings=settings({}),model_ref=ref,probabilities='probabilities.tif'),'Apply')
            provenance=self.store.result_provenance(sid,vid)
            self.assertIs(provenance['self_applied'],expected)
            self.assertEqual(provenance['training_image_ids'],[self.sid,other['id']])
            draft=self.store.draft(sid);draft['strokes']=[];self.store.save_draft(sid,draft)
            self.assertEqual(self.store.result_provenance(sid,vid),provenance)
            if sid!=self.sid:
                self.assertIs(self.store.output_summary(sid,vid)['self_applied'],expected)
                meta=json.loads(self.store.mask_export(sid,vid,'Beta',70,'json')[0])
                self.assertIs(meta['self_applied'],expected)
                self.assertEqual(meta['model_ref'],ref)
        unknown=self.prediction_fixture()
        self.assertIsNone(self.store.result_provenance(self.sid,unknown['version'])['self_applied'])

    def test_training_review_queues_every_input_but_reuses_existing_predictions(self):
        ref=self.prediction_fixture()
        other=self.store.create(self.root,'Second input',np.zeros((16,16),np.uint8),self.study['calibration'],{},['Beta','Alpha'])
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'));service.thread=SimpleNamespace(is_alive=lambda:True)
        with patch.object(service,'configuration',return_value={'available':True,'threads':2}):
            first=service._queue_training_review(ref,[self.sid,other['id']])
            again=service._queue_training_review(ref,[self.sid,other['id']])
        self.assertEqual(first[0]['reuse_reason'],'saved')
        self.assertEqual(first[1]['purpose'],'training_review')
        self.assertEqual(first[1]['model_ref'],ref)
        self.assertEqual(again[1]['reuse_reason'],'active')
        self.assertEqual(len(service.jobs),1)

    def test_windows_current_and_legacy_fiji_discovery(self):
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        wrong=self.root/'Fiji'/'fiji'
        wrong.parent.mkdir(exist_ok=True);wrong.touch()
        original=Path.is_file
        with patch('tem_workbench.segmentation.service.sys.platform','win32'), patch.object(Path,'home',return_value=self.root), patch.object(Path,'is_file',lambda p:original(p) if self.root in p.parents else False):
            self.assertFalse(service.configuration()['available'])
            with self.assertRaisesRegex(ValueError,r'Windows Fiji \.exe'):
                service.configure({'executable':str(wrong)})
            for directory,launcher in [('Fiji','fiji-windows-x64.exe'),('Fiji.app','ImageJ-win64.exe')]:
                executable=self.root/directory/launcher;executable.parent.mkdir(exist_ok=True);executable.touch()
                plugins=executable.parent/'plugins';plugins.mkdir(exist_ok=True);(plugins/'Trainable_Segmentation-4.0.0.jar').touch()
                for saved in ('',str(wrong)):
                    service.store.index['runtime']={'executable':saved}
                    cfg=service.configuration()
                    self.assertEqual(cfg['executable'],str(executable));self.assertFalse(cfg['setup_required'])
                    self.assertEqual(service.store.index['runtime']['executable'],saved)
                executable.unlink()
            self.assertFalse(service.configuration()['available'])

    def test_fiji_without_weka_reports_plugin_setup(self):
        executable=self.root/'Fiji'/'fiji-windows-x64.exe';executable.parent.mkdir();executable.touch()
        self.store.index['runtime']={'executable':str(executable)};self.store.save_index()
        service=Segmentation(SimpleNamespace(config_path=self.root/'.tem-paths.json'))
        self.assertTrue(service.configuration()['setup_required'])
        plugins=executable.parent/'plugins';plugins.mkdir();(plugins/'Trainable_Segmentation-4.0.0.jar').touch()
        self.assertFalse(service.configuration()['setup_required'])


if __name__ == '__main__': unittest.main()
