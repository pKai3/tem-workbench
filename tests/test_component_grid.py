"""Component maps use ordinary jobs, batch exports and source isolation."""
import copy
import base64
from io import BytesIO
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from types import SimpleNamespace

import numpy as np
from PIL import Image
from tem_workbench.app.server import Workbench
from tem_workbench.mapping.batch_grids import BatchGrids
from tem_workbench.components import component_grid
from tem_workbench.components import component_maps
from tem_workbench.components import shared_spectra
from tem_workbench.storage.map_results import LatestMaps
from test_pca_combinations import split_pattern
from test_shared_spectra import INFO, SETTINGS


class Engine:
    def __init__(self, config):
        self.config=config;self.version='test';self.loaded={};self.sources=[{}]
    def catalog(self):
        return [dict(id=k,name='700kX_OneView_'+k,sample='sample',folder='project/subfolder',source_name='project') for k in ('a','b')]
    def load(self,key):
        preview=BytesIO();Image.new('RGB',(256,256),'#888888').save(preview,format='PNG')
        return dict(info={**INFO,'id':key,'name':'700kX_OneView_'+key,'width':256,'height':256},
                    array=np.zeros((256,256)),preview=preview.getvalue())
    def validate(self,item,roi,settings):return roi,settings
    def templates_for(self,settings):return split_pattern()[1]
    def output_for(self,key):return Path(self.config['output_root'])/key


class ComponentGridTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.folder=Path(self.temp.name)
        app=self.app=Workbench.__new__(Workbench)
        app.lock=threading.RLock();app.job_lock=threading.RLock();app.jobs={};app.grid_thread=None;app.closing=False
        app.config={'output_root':str(self.folder)};app.engine=Engine(app.config)
        app.pca=shared_spectra.SharedSpectra();app.window_probe=type('Idle',(),{'running':lambda _:False})()
        app.component_batch_running=lambda:False;app.batch=BatchGrids(app)
        self.settings={**SETTINGS,'scale_mode':'fixed','enabled_phases':['BCC']}
        self.overlap=dict(window_nm=5.12,spacing_nm=5.12,layout='square',passes=1,sample_edges=True)
        self.component=dict(method='pca',options={'components':2},fit_options={'combination_mode':'together'})
        self.addCleanup(self.stop)

    def stop(self):
        self.app.batch.cancel_run()
        for job in self.app.jobs.values():job['cancel']=True
        if self.app.grid_thread:self.app.grid_thread.join(20)
        if self.app.batch.thread:self.app.batch.thread.join(20)

    def compute(self,array,info,settings,options,*_):
        result,_=split_pattern();result['source']=copy.deepcopy(info);result['settings']=settings
        result['plan']=shared_spectra.plan(info,settings,options)
        result['positions']=np.array([[s['roi'][k] for k in ('x','y','w','h')] for s in result['plan']['samples']])
        if options['method']=='nmf':
            result['scores']=np.abs(result['scores']);result['raw_spectra']=5+result['scores']@result['components']/result['area_weights'].ravel()
            result.update(contribution_share=np.array([.5,.5]),iterations=50,converged=True,relative_reconstruction_error=.01)
        return result

    def test_interactive_job_and_map_use_original_window_support(self):
        with patch.object(shared_spectra,'compute',side_effect=self.compute):
            started=self.app.grid(self.app.engine.load('a'),self.settings,20,False,5,workers=1,overlap=self.overlap,component=self.component)
            self.app.grid_thread.join(20)
        job=self.app.status(started['id'],full=True)
        self.assertEqual(job['state'],'complete',job.get('error'))
        self.assertEqual(job['processed'],4);self.assertEqual(job['pending'],0)
        self.assertFalse(job['can_rescore']);self.assertEqual(self.app.grid_summary()['grid']['component_method'],'pca')
        self.assertEqual(self.app.pca.current()['viewer']['file_id'],'a')
        auto_ids=component_grid.automatic_pool(self.app.pca.result['phase_support'])
        self.assertEqual(job['component_pool']['selection'],'auto')
        self.assertEqual(job['component_pool']['models'],auto_ids)
        expected=component_maps.aggregate(self.app.pca.result,dict(models=auto_ids))
        self.assertEqual([c['phases'] for c in job['aggregation']['cells']],[c['phases'] for c in expected['cells']])
        for row,window in zip(job['regions'],self.app.pca.result['phase_support']['windows']):
            self.assertEqual([m['score'] for m in row['models']],[m['score'] for m in window['candidates'] if m['model'] in auto_ids])
        with self.assertRaisesRegex(ValueError,'Rerun PCA/NMF'):self.app.rescore(job['id'],.1)
        json.dumps(job,allow_nan=False)
        # Main-window pool edits leave the retained full PCA checks intact;
        # all map products and compact status use the selected pool.
        retained=copy.deepcopy(self.app.pca.result['phase_support'])
        compact=self.app.status(job['id'])
        self.assertEqual(compact['component_hypotheses']['models'],[
            {k:m[k] for k in ('id','phase','zone_3index','rotation_deg')} for m in retained['models']])
        self.assertNotIn('windows',compact['component_hypotheses'])
        for row,full in zip(compact['regions'],job['regions']):
            self.assertEqual(row['component_display'],component_grid.display_state(full))
            self.assertNotIn('models',row)
        ids=[retained['models'][0]['id']]
        selected=component_grid.select_pool(self.app,job['id'],ids)
        self.assertEqual(selected['component_pool']['models'],ids)
        expected=component_maps.aggregate(self.app.pca.result,dict(models=ids))
        for actual,reference in zip(selected['aggregation']['cells'],expected['cells']):
            for phase,values in reference['phases'].items():self.assertEqual(actual['phases'][phase],values)
        self.assertEqual(self.app.pca.result['phase_support'],retained)
        empty=component_grid.select_pool(self.app,job['id'],[])
        self.assertTrue(all(c['winner'] is None for c in empty['aggregation']['hex']['cells']))
        self.assertTrue(all(r['label']=='unresolved' for r in empty['regions']))
        self.assertTrue(all(r['component_display']==dict(winner=None,passing=[],label='unresolved') for r in empty['regions']))
        all_ids=[m['id'] for m in retained['models']]
        restored=component_grid.select_pool(self.app,job['id'],all_ids)
        self.assertEqual(restored['component_pool']['models'],all_ids)
        automatic=component_grid.select_pool(self.app,job['id'],[],selection='auto')
        self.assertEqual(automatic['aggregation'],job['aggregation'])
        self.assertEqual(automatic['component_pool']['selection'],'auto')
        for invalid in ([999999],[True],'all'):
            with self.assertRaises(ValueError):component_grid.select_pool(self.app,job['id'],invalid)

    def test_auto_selection_recomputes_when_mapping_advances_during_aggregation(self):
        first=dict(phase_support=dict(models=[dict(id=0),dict(id=1)],windows=[
            dict(candidates=[dict(model=0,score=.5,valid=True)])]))
        latest=copy.deepcopy(first)
        latest['phase_support']['windows'].append(dict(candidates=[dict(model=1,score=.5,valid=True)]))
        job=dict(component=True,processed=2)
        app=SimpleNamespace(job_lock=threading.RLock(),jobs={'job':job},status=lambda _:job,
                            pca=SimpleNamespace(inspectable=lambda _:latest),persist_grid=lambda _:None)
        with patch.object(app.pca,'inspectable',side_effect=[first,latest]), \
             patch.object(component_grid,'regions',side_effect=lambda r,ids:[list(ids) for _ in r['phase_support']['windows']]), \
             patch.object(component_grid,'hypothesis_summary',return_value={}), \
             patch.object(component_grid.overlap_maps,'aggregate',side_effect=lambda j:j['regions']):
            status=component_grid.select_pool(app,'job',[],selection='auto')
        self.assertEqual(status['component_pool']['models'],[0,1])
        self.assertEqual(status['_component_models'],[0,1])
        self.assertEqual(status['regions'],[[0,1],[0,1]])

    def test_saved_component_map_restores_all_checks_without_decomposition(self):
        self.app.latest_maps = LatestMaps(self.folder / '.tem-paths.json')
        with patch.object(shared_spectra, 'compute', self.compute):
            started = self.app.grid(self.app.engine.load('a'), self.settings, 2, False, 1, workers=1,
                                    overlap=self.overlap, component=self.component)
            self.app.grid_thread.join(20)
        before = self.app.status(started['id'], full=True)
        self.assertEqual(before['persistence']['state'], 'saved')
        retained = copy.deepcopy(self.app.pca.result['phase_support'])
        self.app.jobs = {}
        self.app.pca = shared_spectra.SharedSpectra()
        with patch.object(shared_spectra, 'compute', side_effect=AssertionError('No rerun')):
            restored = self.app.restore_grid(before['source'])
            self.assertTrue(restored['persistence']['restored'])
            self.assertEqual(restored['aggregation'], before['aggregation'])
            self.assertEqual(self.app.status(restored['id'], full=True)['regions'], before['regions'])
            ids = [retained['models'][0]['id']]
            selected = component_grid.select_pool(self.app, restored['id'], ids)
            self.assertEqual(selected['component_pool']['models'], ids)
            disk = self.app.latest_maps.load(before['source'])
            self.assertEqual(disk['component_pool']['models'], ids)
            self.assertEqual(disk['_component_map']['phase_support'], retained)

    def test_existing_batch_exports_multiple_map_products_and_numeric_results(self):
        original=self.app.pca
        for method in ('pca','nmf'):
            with patch('tem_workbench.mapping.batch_grids.Engine',Engine),patch.object(shared_spectra,'compute',side_effect=self.compute),patch.object(shared_spectra,'export_staging_root',return_value=self.folder/'staging'):
                started=self.app.batch.start(dict(file_ids=['a','b'],settings=self.settings,overlap=self.overlap,
                    component={**self.component,'method':method},workers=1,export_png=True,
                    png_views=['strength_all','support_phases','hex','raw'],summary_folders=['project'],flatten_folders=True))
                self.app.batch.thread.join(30)
            status=self.app.batch.status();self.assertEqual(status['state'],'complete');self.assertEqual(status['failures'],[])
            self.assertEqual(status['finished'],2);self.assertIs(self.app.pca,original)
            folder=Path(status['output_directory'])
            self.assertEqual(folder.parent,self.folder.resolve())
            self.assertFalse((self.folder/'a').exists());self.assertFalse((self.folder/'b').exists())
            for row in status['images']:
                self.assertEqual(Path(row['data_file']).parent,Path('.'))
                self.assertEqual(set(row['png_files']),{'strength_all','support_bcc','hex','raw'})
                self.assertEqual(row['summary_folder'],'project')
                for name in row['png_files'].values():
                    with Image.open(folder/name) as png:self.assertGreater(png.width,1000);png.verify()
                for name in row['component_export']['files']:
                    self.assertTrue(Path(name).is_file())
                    self.assertTrue(Path(name).resolve().is_relative_to(folder))
                saved=json.loads((folder/row['data_file']).read_text());self.assertEqual(saved['grid']['component_method'],method)
                self.assertEqual(saved['component_pool']['selection'],'auto')
            self.assertTrue((folder/'folders.csv').is_file())
            self.assertNotIn('_component_result',next(iter(self.app.jobs.values())))

    def test_nmf_pool_selection_retains_original_checks(self):
        component={**self.component,'method':'nmf'}
        with patch.object(shared_spectra,'compute',side_effect=self.compute):
            started=self.app.grid(self.app.engine.load('a'),self.settings,20,False,5,workers=1,overlap=self.overlap,component=component)
            self.app.grid_thread.join(20)
        self.assertEqual(self.app.status(started['id'])['state'],'complete')
        maps=copy.deepcopy(self.app.pca.result['phase_support'])
        self.assertEqual(maps['kind'],'nmf_hypotheses')
        self.assertTrue(maps['models'])
        for ids in ([],[maps['models'][0]['id']],[m['id'] for m in maps['models']]):
            selected=component_grid.select_pool(self.app,started['id'],ids)
            expected=component_maps.aggregate(self.app.pca.result,dict(models=ids))
            for actual,reference in zip(selected['aggregation']['cells'],expected['cells']):
                for phase,values in reference['phases'].items():self.assertEqual(actual['phases'][phase],values)
            self.assertTrue(all(c['model'] in ids for row in self.app.status(started['id'],full=True)['regions'] for c in row['models']))
            self.assertEqual(self.app.pca.result['phase_support'],maps)

    def test_compact_display_keeps_rotations_and_excludes_failed_winners(self):
        models=[dict(model=i,phase='BCC',zone_3index=[1,-3,-1],rotation_deg=angle,score=score,valid=valid)
                for i,angle,score,valid in [(0,171.1,.5,True),(1,172.5,.6,True),(2,171.2,.9,False)]]
        row=dict(models=models,classification=dict(label='multiple_orientations'))
        self.assertEqual(component_grid.display_state(row),dict(winner=1,passing=[1,0],label='multiple'))
        models[0]['score']=.6
        self.assertEqual(component_grid.display_state(row)['winner'],0,'Ties use the same stable model ID as the detailed map')
        for m in models:m['valid']=False
        row['classification']['label']='unresolved'
        self.assertEqual(component_grid.display_state(row),dict(winner=None,passing=[],label='unresolved'))

    def test_cancel_during_sampling_remains_a_cancelled_grid(self):
        entered=threading.Event()
        def paused(*args):
            cancel=args[-2];entered.set();cancel.wait(10);shared_spectra.check_cancel(cancel)
        with patch.object(shared_spectra,'compute',side_effect=paused):
            job=self.app.grid(self.app.engine.load('a'),self.settings,20,False,5,workers=1,overlap=self.overlap,component=self.component)
            self.assertTrue(entered.wait(3));self.app.cancel_grid(job['id']);self.app.grid_thread.join(10)
        result=self.app.status(job['id']);self.assertEqual(result['state'],'cancelled');self.assertEqual(result['regions'],[])

    def test_sampling_status_shows_completed_fft_locations(self):
        entered=threading.Event();release=threading.Event()
        def paused(array,info,settings,options,cancel,progress):
            progress(1,4,'Sampling local FFTs');entered.set();release.wait(5)
            shared_spectra.check_cancel(cancel)
        with patch.object(shared_spectra,'compute',side_effect=paused):
            job=self.app.grid(self.app.engine.load('a'),self.settings,20,False,5,workers=1,overlap=self.overlap,component=self.component)
            self.assertTrue(entered.wait(3))
            for _ in range(30):
                status=self.app.status(job['id'])
                if status.get('sampling_map') is not None:break
                time.sleep(.05)
            self.assertEqual(status['component_progress']['stage'],'Sampling local FFTs')
            self.assertTrue(status['sampling_map'].startswith('data:image/png;base64,'))
            samples=shared_spectra.window_samples(shared_spectra.plan(self.app.engine.load('a')['info'],self.settings,
                component_grid.options_for(self.app.engine.load('a')['info'],self.overlap,self.component,1)[0]))
            self.assertEqual(status['sampling_current'],samples[1]['roi'])
            with Image.open(BytesIO(base64.b64decode(status['sampling_map'].split(',',1)[1]))) as overlay:
                first=samples[0]['roi']
                x=round((first['x']+first['w']/2)*overlay.width/256)
                y=round((first['y']+first['h']/2)*overlay.height/256)
                self.assertGreater(overlay.getpixel((x,y))[3],0)
            self.app.cancel_grid(job['id']);self.assertTrue(self.app.pca.cancel.wait(3));release.set();self.app.grid_thread.join(10)
        self.assertEqual(self.app.status(job['id'])['state'],'cancelled')

    def test_sampling_overlay_includes_locations_beyond_old_preview_cap(self):
        samples=[{'roi':dict(x=10+20*(i%20),y=10+20*(i//20),w=1,h=1)} for i in range(400)]
        overlay=component_grid.sampled_positions_image(samples,350,dict(width=400,height=400))
        with Image.open(BytesIO(base64.b64decode(overlay.split(',',1)[1]))) as image:
            def alpha(index):
                roi=samples[index]['roi']
                return image.getpixel((round((roi['x']+.5)*image.width/400),
                                       round((roi['y']+.5)*image.height/400)))[3]
            self.assertGreater(alpha(349),0)
            self.assertEqual(alpha(399),0)

    def test_image_relative_sampling_resolves_per_source(self):
        overlap=dict(size_mode='image_percent',window_percent=25,spacing_mode='window_percent',spacing_percent=50,layout='hex',passes=3,sample_edges=True)
        first=component_grid.options_for(INFO,overlap,self.component,2)
        second=component_grid.options_for({**INFO,'width':1024,'height':1024},overlap,self.component,2)
        self.assertEqual(second[0]['window_nm'],first[0]['window_nm']*2)
        self.assertEqual(second[0]['spacing_nm'],first[0]['spacing_nm']*2)
        self.assertEqual(first[2]['passes'],3);self.assertTrue(first[2]['sample_edges'])


if __name__=='__main__':unittest.main()
