import copy
import io
import json
from pathlib import Path
import shutil
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import zipfile

import numpy as np
from PIL import Image

from tem_workbench.segmentation.service import Segmentation
from tem_workbench.segmentation.store import atomic_json, settings, read_json
from tem_workbench.segmentation.artifacts import Artifacts, pixel_digest
from tem_workbench.segmentation.workflows import Workflows


class ClassifierReuseTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.service = Segmentation(SimpleNamespace(config_path=self.root/'config.json', engine=SimpleNamespace(sources=[{'id':'p'}])))
        self.addCleanup(self.service.close)
        self.store = self.service.store
        self.service.archives.root = self.root/'imports'
        self.service.thread = SimpleNamespace(is_alive=lambda:True, join=lambda **_:None)
        self.images = []
        for name, value in [('A', 30), ('B', 80)]:
            self.service.workflows.create('p', name)
            image = self.store.create(self.root, name, np.full((16,16), value, np.uint8),
                {'pixel_width':2,'pixel_height':2,'unit':'nm'}, {'project_id':'p'}, ['Beta','Alpha'])
            self.store.organize(image['id'], {'study_group':name,'sample':'Ti','condition':'2k'})
            self.images.append(image['id'])
        self.a,self.b = self.images
        self.ref = self.model()
        self.row = self.service.workflows.update_row('p','B', {'training_images':[self.b]})
        self.runtime = patch.object(self.service, 'configuration', return_value={'available':True,'memory_gb':2,'threads':1,'executable':'test'})
        self.runtime.start(); self.addCleanup(self.runtime.stop)

    def model(self, content=b'model one'):
        vid, stage = self.store.stage(self.a)
        (stage/'classifier.model').write_bytes(content)
        record = dict(image_id=self.a, name='A', group=['p','A','Ti','2k'], pixel_sha256=pixel_digest(self.store.folder(self.a)/'source.tif'))
        self.store.publish(self.a, vid, stage, dict(classifier='classifier.model',classes=['Beta','Alpha'],settings=settings({}),
            classifier_family={'id':'family','name':'Ti classifier'},training_images=[record]), 'Trained')
        return {'image':self.a,'version':vid}

    def use(self, ref=None, row=None):
        row = row or self.row
        return self.service.use_classifier(dict(project='p',name='B',row=row['id'],revision=row['revision'],model_ref=ref or self.ref))

    def prediction(self, ref, identity=None):
        vid, stage = self.store.stage(self.b)
        a = np.full((16,16),.8,np.float32)
        Image.fromarray(a).save(stage/'probabilities.tif',save_all=True,append_images=[Image.fromarray(1-a)])
        self.store.publish(self.b,vid,stage,dict(classes=['Beta','Alpha'],settings=settings({}),probabilities='probabilities.tif',
            model_ref=ref, prediction_identity=identity), 'Applied')
        return vid

    def test_copy_keeps_targets_drafts_and_exact_model_after_source_changes(self):
        original = (self.store.folder(self.b)/'draft.json').read_bytes()
        row = self.use(); self.assertEqual(row['training_images'],[]);self.assertEqual(row['apply_images'],[self.b])
        self.assertEqual(row['source'],'saved')
        folder, model = self.service.classifiers.resolve(row['model_ref'])
        self.assertEqual((folder/'classifier.model').read_bytes(),b'model one')
        self.model(b'model two')
        self.service.workflows.set_deleted('p','A')
        self.assertEqual((folder/'classifier.model').read_bytes(),b'model one')
        job = self.service.submit(self.b,'predict',{'model_ref':row['model_ref']})
        request = read_json(self.service.root/job['id']/'request.json')
        self.assertEqual(request['model_session'],str(folder));self.assertEqual(request['settings'],model['settings'])
        self.assertEqual((self.store.folder(self.b)/'draft.json').read_bytes(),original)
        with self.assertRaisesRegex(ValueError,'without training'):
            self.service.submit(self.b,'train',{'basic_row':row['id']})
        with self.assertRaisesRegex(ValueError,'local training set'):
            self.service.classifiers.family(self.b,row['classifier_id'])
        self.assertEqual(len(self.service.status()['study_workflows']),1)

    def test_stale_edits_failure_rollback_and_scope_validation(self):
        before = copy.deepcopy(self.store.index)
        with patch.object(self.store,'save_index',side_effect=OSError('disk full')):
            with self.assertRaises(OSError):self.use()
        self.assertEqual(self.store.index,before);self.assertEqual(list(self.service.artifacts.root.iterdir()),[])
        row = self.use(); count=len(self.store.index['classifier_artifacts'])
        with self.assertRaisesRegex(ValueError,'another window'):self.use()
        self.assertEqual(len(self.store.index['classifier_artifacts']),count)
        with self.assertRaisesRegex(ValueError,'in this study'):
            self.service.submit(self.a,'predict',{'model_ref':row['model_ref']})
        with self.assertRaisesRegex(ValueError,'local training'):
            self.service.workflows.update_row('p','B',{'row':row['id'],'revision':row['revision'],'training_images':[self.b]})
        with self.assertRaisesRegex(ValueError,'preparation changed'):
            self.service.workflows.rebuild_rows('p','B',{})
        switched=self.service.workflows.update_row('p','B',{'row':row['id'],'revision':row['revision'],'source':'training'})
        self.assertNotIn('classifier_id',switched);self.assertEqual(switched['apply_images'],[self.b])
        self.assertEqual(len(self.service.workflows.records()[-1]['classifier_rows']),1)

    def test_classifier_file_and_study_archive_work_without_original_study(self):
        download = self.service.export_classifier({'model_ref':self.ref})
        self.assertTrue(download['filename'].endswith('.tem-classifier.zip'))
        self.assertTrue(self.service.archive_download(download['download'].split('=')[-1]).is_file())
        archive = self.root/'classifier.zip';self.service.artifacts.export(self.ref,archive)
        with zipfile.ZipFile(archive) as z:self.assertEqual(set(z.namelist()),{'manifest.json','classifier.model'})
        blob=archive.read_bytes()
        row=self.service.import_classifier_upload(io.BytesIO(blob),len(blob),dict(project='p',name='B',row=self.row['id'],revision=self.row['revision']))
        self.prediction(row['model_ref'])
        original = self.store.folder(self.a);self.store.index['studies'].pop(self.a);shutil.rmtree(original)
        study_archive=self.root/'study.zip';self.service.archives.export('p','B',study_archive)
        result=self.service.archives.import_study(study_archive,'p','C')
        workflow=self.store.index['study_workflows'][Workflows.key('p','C')];copied=workflow['classifier_rows'][0]
        self.assertNotEqual(copied['model_ref'],row['model_ref']);self.assertEqual(copied['training_images'],[])
        folder,state=self.service.classifiers.resolve(copied['model_ref'])
        self.assertEqual((folder/'classifier.model').read_bytes(),b'model one');self.assertEqual(state['origin']['scope'],['p','A'])
        target=result['images'][0];version=self.store.study(target)['versions'][-1]
        provenance=self.store.result_provenance(target,version)
        self.assertEqual(provenance['model_ref'],copied['model_ref']);self.assertFalse(provenance['self_applied'])
        second=self.root/'second.zip';self.service.artifacts.export(copied['model_ref'],second)
        with zipfile.ZipFile(second) as z:self.assertEqual(json.loads(z.read('manifest.json'))['origin'],state['origin'])

    def test_self_application_uses_pixels_and_unknown_stays_unknown(self):
        row=self.use();vid=self.prediction(row['model_ref'])
        self.assertFalse(self.store.result_provenance(self.b,vid)['self_applied'])
        shutil.copy2(self.store.folder(self.a)/'source.tif',self.store.folder(self.b)/'source.tif')
        self.assertTrue(self.store.result_provenance(self.b,vid)['self_applied'])
        folder,state=self.service.classifiers.resolve(row['model_ref'])
        state['external_training']=[];atomic_json(folder/'session.json',state)
        self.assertIsNone(self.store.result_provenance(self.b,vid)['self_applied'])

    def test_archive_corruption_and_traversal_register_nothing(self):
        path=self.root/'model.zip';self.service.artifacts.export(self.ref,path)
        with zipfile.ZipFile(path) as z:files={n:z.read(n) for n in z.namelist()}
        before=copy.deepcopy(self.store.index)
        for bad in ({**files,'classifier.model':b'corrupted'},{**files,'../bad':b'unsafe'}):
            blob=io.BytesIO()
            with zipfile.ZipFile(blob,'w') as z:
                for name,data in bad.items():z.writestr(name,data)
            with self.assertRaises(ValueError):self.service.import_classifier_upload(io.BytesIO(blob.getvalue()),len(blob.getvalue()),dict(project='p',name='B'))
            self.assertEqual(self.store.index,before)

    def test_rebuild_preserves_saved_rows_and_only_groups_remaining_images(self):
        row = self.use()
        extra = self.store.create(self.root,'Extra',np.zeros((16,16),np.uint8),
            {'pixel_width':2,'pixel_height':2,'unit':'nm'},{'project_id':'p'},['Beta','Alpha'])
        self.store.organize(extra['id'],{'study_group':'B'})
        current = self.service.workflows.rows(self.store.index['study_workflows'][Workflows.key('p','B')])
        proposal = [copy.deepcopy(row),{'training_images':[extra['id']],'apply_images':[]}]
        body = {'expected_rows':current,'rows':proposal}
        rebuilt = self.service.workflows.rebuild_rows('p','B',body)
        self.assertEqual(rebuilt[0]['model_ref'],row['model_ref'])
        self.assertEqual(rebuilt[0]['apply_images'],[self.b])
        self.assertEqual(rebuilt[1]['training_images'],[extra['id']])
        body['expected_rows'] = rebuilt;body['rows'] = [proposal[1]]
        with self.assertRaisesRegex(ValueError,'every saved-classifier'):
            self.service.workflows.rebuild_rows('p','B',body)

    def test_saved_and_pending_prediction_reuse_preserves_selected_reference(self):
        row=self.use();folder,model=self.service.classifiers.resolve(row['model_ref'])
        identity=self.service._prediction_identity(self.store.folder(self.b)/'source.tif',folder,model)
        old=self.prediction(self.ref,identity)
        result=self.service.submit(self.b,'predict',{'model_ref':row['model_ref']})
        self.assertEqual(result['reuse_reason'],'saved');self.assertNotEqual(result['version'],old)
        self.assertEqual(self.store.version(self.b,old)[1]['model_ref'],self.ref)
        self.assertEqual(self.store.version(self.b,result['version'])[1]['model_ref'],row['model_ref'])
        self.assertTrue(np.array_equal(self.store.probability(self.b,old,'Beta'),self.store.probability(self.b,result['version'],'Beta')))
        self.assertEqual(self.service.submit(self.b,'predict',{'model_ref':row['model_ref']})['version'],result['version'])
        job=self.service.submit(self.b,'predict',{'model_ref':row['model_ref'],'force_rerun':True})
        reused=self.service.submit(self.b,'predict',{'model_ref':row['model_ref']})
        self.assertEqual(reused['id'],job['id']);self.assertEqual(reused['reuse_reason'],'active')
        another=self.use(self.model(),row)
        pending=self.service.submit(self.b,'predict',{'model_ref':another['model_ref']})
        self.assertEqual(pending['id'],job['id'])
        self.assertEqual(pending['model_ref'],row['model_ref'],'The queued model remains frozen')
        self.assertEqual(pending['model_aliases'],[another['model_ref']])


if __name__ == '__main__': unittest.main()
