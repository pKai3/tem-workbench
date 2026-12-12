import copy
import hashlib
import io
import json
from pathlib import Path
import tempfile
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import zipfile

import numpy as np
from PIL import Image

from tem_workbench.segmentation.archives import Archives
from tem_workbench.segmentation.output_exports import export_outputs
from tem_workbench.segmentation.classifiers import Classifiers, group_path
from tem_workbench.segmentation.service import Segmentation
from tem_workbench.segmentation.store import Store, atomic_json, settings, digest
from tem_workbench.segmentation.workflows import Workflows


class StudyArchiveTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name); self.store = Store(self.root / 'config.json')
        self.archives = Archives(self.store, self.root / 'appdata')
        original = self.root / 'photo.tif'
        Image.fromarray(np.arange(400, dtype=np.uint8).reshape(20, 20)).save(original)
        original.with_suffix('.txt').write_text('instrument metadata')
        self.image = self.store.create(self.root, 'Field', np.zeros((16, 16), np.uint8),
            dict(pixel_width=2, pixel_height=3, unit='nm'),
            dict(path=str(original), project_id='p1', roi=[0, 0, 16, 16]), ['Beta', 'Alpha'])
        self.sid = self.image['id']; self.store.organize(self.sid, dict(study_group='Study', sample='Ti', condition='2k'))
        draft = self.store.draft(self.sid)
        draft['strokes'] = [dict(id='stroke', class_index=0, points=[[2, 3], [4, 5]], stroke_width=2)]
        self.store.save_draft(self.sid, draft)
        vid, stage = self.store.stage(self.sid); self.vid = vid
        (stage / 'classifier.model').write_bytes(b'preserved native classifier')
        atomic_json(stage / 'annotations.json', self.store.draft(self.sid))
        a = np.full((16, 16), .7, np.float32)
        Image.fromarray(a).save(stage / 'probabilities.tif', save_all=True, append_images=[Image.fromarray(1-a)])
        self.store.publish(self.sid, vid, stage, dict(classes=['Beta','Alpha'], settings=settings({}),
            classifier='classifier.model', annotations='annotations.json', probabilities='probabilities.tif',
            classifier_family={'id':'family', 'name':'Ti model'},
            training_images=[{'image_id':self.sid, 'classes':['Beta','Alpha']}]), 'Trained')
        self.store.index['study_workflows'] = {Workflows.key('p1','Study'):
            dict(project='p1', name='Study', mode='basic', training_image=self.sid,
                 classifier_rows=[dict(id='row',name='Set',classifier_id='family',training_images=[self.sid],apply_images=[self.sid],revision=1)],
                 model_ref={'image':self.sid,'version':vid}, grouping_revision=2, classifier_rows_explicit=True,
                 grouping_rules={'sample':False,'conditions':True,'fields':['magnification','voltage_kv']})}
        self.store.index['classifier_assignments'] = {Classifiers.key(['p1','Study']): {'family':'family','follow_latest':True}}
        self.store.save_index()
        self.zip = self.root / 'study.zip'

    def export(self):
        return self.archives.export('p1','Study',self.zip,{self.sid+':'+self.vid+':Beta':73})

    def test_roundtrip_is_self_contained_independent_and_byte_exact(self):
        original_index = copy.deepcopy(self.store.index)
        original_folder = self.store.folder(self.sid)
        snapshots = {p.relative_to(original_folder):p.read_bytes() for p in original_folder.rglob('*') if p.is_file()}
        self.export()
        (self.root/'photo.tif').unlink(); (self.root/'photo.txt').unlink()
        result = self.archives.import_study(self.zip,'p2')
        imported = result['images'][0]; folder = self.store.folder(imported); image = self.store.study(imported)
        self.assertNotEqual(imported,self.sid)
        self.assertTrue(folder.is_relative_to(self.root/'appdata'))
        self.assertEqual(group_path(image),['p2','Study','Ti','2k'])
        self.assertEqual(Path(image['source']['path']).read_bytes(), zipfile.ZipFile(self.zip).read(f'originals/{self.sid}/photo.tif'))
        self.assertEqual(Path(image['source']['path']).with_suffix('.txt').read_text(),'instrument metadata')
        self.assertEqual(self.store.draft(imported), self.store.draft(self.sid))
        for path, data in snapshots.items():
            self.assertEqual((original_folder/path).read_bytes(),data,'Original study must not be modified')
            if path.name not in ('session.json','study.json'): self.assertEqual((folder/path).read_bytes(),data)
        state = self.store.version(imported,self.vid)[1]
        self.assertEqual(state['training_images'][0]['image_id'],imported)
        self.assertTrue(self.store.result_provenance(imported,self.vid)['self_applied'])
        self.assertEqual(self.store.result_provenance(imported,self.vid)['training_image_ids'],[imported])
        self.assertNotEqual(state['classifier_family']['id'],'family')
        effective = Classifiers(self.store).effective(image)
        self.assertEqual(effective['ref'],{'image':imported,'version':self.vid})
        self.assertTrue(effective['selection']['follow_latest'])
        workflow = Workflows(self.store).get(image)
        self.assertEqual(workflow['mode'],'basic'); self.assertTrue(workflow['imported'])
        self.assertEqual(workflow['training_image'],imported)
        self.assertEqual(workflow['model_ref'],effective['ref'])
        self.assertEqual(workflow['grouping_rules'],{'sample':False,'conditions':True,'fields':['magnification','voltage_kv']})
        self.assertEqual(workflow['grouping_revision'],2)
        self.assertTrue(workflow['classifier_rows_explicit'])
        row=workflow['classifier_rows'][0]
        self.assertNotEqual(row['id'],'row');self.assertNotEqual(row['classifier_id'],'family')
        self.assertEqual(row['training_images'],[imported]);self.assertEqual(row['apply_images'],[imported])
        self.assertEqual(result['review'][imported+':'+self.vid+':Beta'],73)
        self.assertEqual(original_index['classifier_assignments'][Classifiers.key(['p1','Study'])],self.store.index['classifier_assignments'][Classifiers.key(['p1','Study'])])
        self.assertEqual(self.store.mask_export(imported,self.vid,'Beta',70,'png')[0],self.store.mask_export(self.sid,self.vid,'Beta',70,'png')[0])
        restarted = Store(self.root/'config.json')
        self.assertEqual(restarted.draft(imported),self.store.draft(imported))
        # An imported study can itself be exported and imported again.
        self.archives.export('p2','Study',self.root/'again.zip')
        again = self.archives.import_study(self.root/'again.zip','p2')
        self.assertEqual(again['name'],'Study (imported)')

    def test_removed_images_and_deleted_versions_are_retained(self):
        self.store.set_removed(self.sid,True)
        image=self.store.study(self.sid); image['deleted_versions']={self.vid:123};image['versions']=[]
        atomic_json(self.store.folder(self.sid)/'study.json',image)
        self.store.index['classifier_assignments']={};self.store.index['study_workflows'][Workflows.key('p1','Study')].pop('model_ref')
        self.export(); result=self.archives.import_study(self.zip,'p2');image=self.store.study(result['images'][0])
        self.assertTrue(image['removed_from_study_at']);self.assertIn(self.vid,image['deleted_versions'])
        self.assertTrue(self.store.version(image['id'],self.vid)[0].joinpath('classifier.model').exists())

    def test_new_images_in_imported_study_stay_in_appdata_and_promotion_follows_copy(self):
        self.export();result=self.archives.import_study(self.zip,'p2')
        original=self.root/'additional.tif';array=np.ones((16,16),np.uint8);Image.fromarray(array).save(original)
        engine=SimpleNamespace(files={'extra':original},sources=[{'id':'p2'}],
            output_for=lambda _:self.root/'unused-project-output',
            load=lambda _:dict(array=array,info=dict(name='Extra',path=str(original),source_id='p2',image_kind='real_space',pixel_x_nm=2,pixel_y_nm=2)))
        service=Segmentation(SimpleNamespace(config_path=self.root/'config.json',lock=threading.RLock(),engine=engine))
        self.addCleanup(service.close)
        added=service.create(dict(file_id='extra',study_group=result['name']))
        self.assertTrue(service.store.folder(added['id']).is_relative_to(self.root/'appdata'))
        self.assertTrue(Path(added['source']['path']).is_relative_to(self.root/'appdata'))
        self.assertEqual(Path(added['source']['path']).read_bytes(),original.read_bytes())
        copy=service.workflows.promote('p2',result['name'],'Advanced copy')
        self.assertTrue(copy['imported']);self.assertEqual(copy['mode'],'advanced')
        copied=next(s for s in service.store.list() if s.get('study_group')=='Advanced copy' and s['name']=='Field')
        assigned=service.classifiers.effective(copied)
        self.assertEqual(assigned['ref']['image'],copied['id'])
        self.assertNotEqual(assigned['selection']['family'],service.classifiers.effective(service.store.study(result['images'][0]))['selection']['family'])

    def test_missing_original_is_explicit_and_specimen_remains_available(self):
        (self.root/'photo.tif').unlink()
        manifest=self.export();self.assertIn('original photo unavailable',manifest['warnings'][0])
        result=self.archives.import_study(self.zip,'p2');image=self.store.study(result['images'][0])
        self.assertEqual(Path(image['source']['path']).read_bytes(),(self.store.folder(self.sid)/'source.tif').read_bytes())

    def rewrite_zip(self, change):
        with zipfile.ZipFile(self.zip) as z: data={name:z.read(name) for name in z.namelist()}
        change(data)
        with zipfile.ZipFile(self.zip,'w') as z:
            for name,blob in data.items():z.writestr(name,blob)

    def test_corruption_traversal_and_missing_dependency_publish_nothing(self):
        index=copy.deepcopy(self.store.index)
        for case in ('hash','traversal','dependency'):
            self.export()
            def corrupt(data):
                if case=='hash':data[f'images/{self.sid}/source.png']=b'changed'
                elif case=='traversal':data['../escaped']=b'unsafe'
                else:
                    manifest=json.loads(data['manifest.json']);path=f'images/{self.sid}/versions/{self.vid}/session.json'
                    session=json.loads(data[path]);session['model_ref']={'image':'absent','version':'absent'}
                    data[path]=json.dumps(session).encode();manifest['files'][path]=hashlib.sha256(data[path]).hexdigest();data['manifest.json']=json.dumps(manifest).encode()
            self.rewrite_zip(corrupt)
            with self.assertRaises(ValueError):self.archives.import_study(self.zip,'p2')
            self.assertEqual(self.store.index,index)
            self.assertEqual(list((self.root/'appdata').iterdir()),[])
            self.assertFalse((self.root/'escaped').exists())

    def test_failed_registration_rolls_back_new_files_and_index(self):
        self.export();before=copy.deepcopy(self.store.index)
        with patch.object(self.store,'save_index',side_effect=OSError('disk unavailable')):
            with self.assertRaises(OSError):self.archives.import_study(self.zip,'p2')
        self.assertEqual(self.store.index,before);self.assertEqual(list((self.root/'appdata').iterdir()),[])

    def test_upload_requires_project_and_export_blocks_active_work(self):
        app=SimpleNamespace(config_path=self.root/'config.json',engine=SimpleNamespace(sources=[{'id':'p1'},{'id':'p2'}]))
        service=Segmentation(app);self.addCleanup(service.close);service.archives.root=self.root/'appdata'
        with self.assertRaisesRegex(ValueError,'destination project'):service.import_study_upload(io.BytesIO(b'no'),2,'missing')
        service.jobs['busy']={'study':self.sid,'state':'running'}
        with self.assertRaisesRegex(ValueError,'Finish'):service.export_study({'project':'p1','name':'Study'})
        service.jobs.clear();export=service.export_study({'project':'p1','name':'Study'})
        path=service.archive_download(export['download'].split('=')[-1]);blob=path.read_bytes()
        result=service.import_study_upload(io.BytesIO(blob),len(blob),'p2')
        self.assertEqual(result['name'],'Study')

    def test_workspace_upload_rejects_advanced_archive_without_importing_files(self):
        self.store.index['study_workflows'][Workflows.key('p1','Study')]['mode'] = 'advanced'
        self.store.save_index(); self.export()
        app=SimpleNamespace(config_path=self.root/'config.json',engine=SimpleNamespace(sources=[{'id':'p1'},{'id':'p2'}]))
        service=Segmentation(app); self.addCleanup(service.close); service.archives.root=self.root/'appdata'
        before=copy.deepcopy(service.store.index); blob=self.zip.read_bytes()
        with self.assertRaisesRegex(ValueError,'unavailable in this release'):
            service.import_study_upload(io.BytesIO(blob),len(blob),'p2')
        self.assertEqual(service.store.index,before)
        self.assertEqual(list(service.archives.root.iterdir()),[])

    def test_output_archives_preserve_cutoffs_calibration_provenance_and_self_filter(self):
        target = self.store.create(self.root, 'Field', np.zeros((16,16), np.uint8),
            self.image['calibration'], dict(project_id='p1'), ['Beta','Alpha'])
        self.store.organize(target['id'], dict(study_group='Study'))
        vid, stage = self.store.stage(target['id'])
        a = np.full((16,16), .7, np.float32)
        Image.fromarray(a).save(stage/'probabilities.tif', save_all=True, append_images=[Image.fromarray(1-a)])
        self.store.publish(target['id'], vid, stage, dict(classes=['Beta','Alpha'], settings=settings({}),
            probabilities='probabilities.tif', model_ref=dict(image=self.sid, version=self.vid)), 'Applied')
        rows = [dict(image=self.sid,version=self.vid,phase='Beta',cutoff=60),
                dict(image=target['id'],version=vid,phase='Beta',cutoff=80)]
        body = dict(project='p1',name='Study',results=rows,include_self_applied=True)
        for kind in ('tif','png','overlay'):
            with self.subTest(kind=kind):
                path = self.root / (kind+'.zip')
                manifest = export_outputs(self.store,{**body,'kind':kind},path)
                self.assertEqual([r['selected_area_percent'] for r in manifest['results']],[100,0])
                self.assertEqual([r['self_applied'] for r in manifest['results']],[True,False])
                self.assertEqual(manifest['results'][1]['training_image_ids'],[self.sid])
                self.assertEqual(manifest['results'][0]['calibration'],self.image['calibration'])
                with zipfile.ZipFile(path) as archive:
                    self.assertEqual(len(archive.namelist()),4)
                    self.assertEqual(json.loads(archive.read('manifest.json')),manifest)
                    self.assertIn('cutoff_percent',archive.read('areas.csv').decode())
                    with Image.open(io.BytesIO(archive.read(manifest['results'][0]['file']))) as im:
                        self.assertEqual(im.size,(16,16))
                        if kind=='tif':
                            self.assertEqual(float(im.tag_v2[282]),.5)
                            self.assertIn('cutoff_percent',im.tag_v2[270])
                filtered = export_outputs(self.store,{**body,'kind':kind,'include_self_applied':False},path)
                self.assertEqual(len(filtered['results']),1)
                self.assertEqual(filtered['results'][0]['image_id'],target['id'])
                self.assertEqual(filtered['excluded_self_applied'],1)

    def test_output_archive_validation_and_download_lifecycle(self):
        app=SimpleNamespace(config_path=self.root/'config.json',engine=SimpleNamespace(sources=[{'id':'p1'}]))
        service=Segmentation(app);self.addCleanup(service.close)
        body=dict(project='p1',name='Study',kind='tif',results=[dict(image=self.sid,version=self.vid,phase='Beta',cutoff=60)])
        reply=service.api('export-outputs',body)
        path=service.archive_download(reply['download'].split('=')[-1]);self.assertTrue(path.exists())
        with zipfile.ZipFile(path) as archive:self.assertEqual(len(json.loads(archive.read('manifest.json'))['results']),1)
        invalid=[{**body,'project':'different'},{**body,'kind':'bad'},
                 {**body,'results':body['results']*2},{**body,'include_self_applied':False},
                 {**body,'results':[{**body['results'][0],'cutoff':float('nan')}]},
                 {**body,'results':[{**body['results'][0],'opacity':float('nan')}]},
                 {**body,'results':[{**body['results'][0],'phase':'Unknown'}]}]
        for request in invalid:
            with self.subTest(request=request), self.assertRaises((ValueError,KeyError)):
                service.api('export-outputs',request)
        self.assertEqual(len(service.archive_exports),1,'Invalid exports do not register partial archives')
        service.close();self.assertFalse(path.exists())

    def test_calibration_edit_preserves_pixels_versions_and_invalid_save_is_atomic(self):
        folder=self.store.folder(self.sid);version=folder/'versions'/self.vid
        original={p:p.read_bytes() for p in [folder/'source.tif',folder/'draft.json',*version.iterdir()]}
        self.store.organize(self.sid,dict(calibration=dict(pixel_width=23.36,pixel_height=23.36,unit='nm'),
            metadata_review=dict(scale_nm=10000,bar_px=428,metadata={'voltage_kv':{'value':10,'source':'Manual'}})))
        for p,data in original.items():self.assertEqual(p.read_bytes(),data)
        before=(folder/'study.json').read_bytes()
        with self.assertRaises(ValueError):self.store.organize(self.sid,dict(sample='Changed',calibration=dict(pixel_width=0,pixel_height=1)))
        self.assertEqual((folder/'study.json').read_bytes(),before)
        with Image.open(io.BytesIO(self.store.mask_export(self.sid,self.vid,'Beta',70,'tif')[0])) as image:
            self.assertAlmostEqual(float(image.tag_v2[282]),1/23.36)


if __name__=='__main__':unittest.main()
