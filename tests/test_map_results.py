"""A backend restart retains numerical maps, with safe replacement and clearing."""
import copy
import gzip
import json
import tempfile
import threading
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from concurrent.futures import ThreadPoolExecutor

from tem_workbench.app.server import Workbench
from tem_workbench.storage.map_results import LatestMaps, image_key


SOURCE = dict(id='project/image', sha256_pixels='pixels', width=256, height=256,
              pixel_x_nm=.03, pixel_y_nm=.03)


def job(source=SOURCE, **updates):
    region = dict(id='1', roi=dict(x=0, y=0, w=128, h=128), leaf=True, depth=0,
                  elapsed_ms=1., classification=dict(label='unresolved'), models=[],
                  _fit_cache=b'compressed fits', _fit_diagnostics=b'cached diagnostics')
    return dict(id='map-'+source['id'], source=copy.deepcopy(source), state='complete',
                settings=dict(scale_penalty_strength=.1), grid=dict(count=2, adaptive=False),
                execution=dict(workers=1, elapsed_seconds=1.), regions=[region],
                cancel=False, processed=1, pending=0, error=None) | updates


def workbench(path):
    app = Workbench.__new__(Workbench)
    app.latest_maps = LatestMaps(path)
    app.job_lock = threading.RLock()
    app.jobs = {}
    app.engine = SimpleNamespace(version='engine-1')
    return app


class LatestMapTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.config = Path(folder.name) / '.tem-paths.json'
        self.app = workbench(self.config)
        self.job = job()
        self.app.jobs[self.job['id']] = self.job

    def test_restart_restores_full_results_and_private_caches_per_image(self):
        self.app.persist_grid(self.job['id'])
        other = job(SOURCE | dict(id='second-image'))
        other['regions'][0]['roi']['x'] = 128
        self.app.jobs = {other['id']: other}
        self.app.persist_grid(other['id'])
        restarted = workbench(self.config)
        for original in (self.job, other, self.job):
            restored = restarted.restore_grid(original['source'])
            self.assertTrue(restored['persistence']['restored'])
            self.assertTrue(restored['can_rescore'])
            self.assertEqual(restored['id'], original['id'])
            self.assertEqual(restarted.jobs[restored['id']]['regions'], original['regions'])
            public = restarted.status(restored['id'], full=True)
            self.assertNotIn('_fit_cache', public['regions'][0])
            self.assertEqual(public['source'], original['source'])
            json.dumps(public, allow_nan=False)

    def test_failed_cancelled_and_batch_runs_keep_previous_success(self):
        self.app.persist_grid(self.job['id'])
        for updates in (dict(state='error', error='failed'), dict(state='cancelled'), dict(_batch=True)):
            replacement = job(id='new-map', **updates)
            self.app.jobs = {replacement['id']: replacement}
            self.app.persist_grid(replacement['id'])
            restored = workbench(self.config).restore_grid(SOURCE)
            self.assertEqual(restored['id'], self.job['id'])

    def test_atomic_failure_preserves_previous_and_retry_saves_updated_results(self):
        self.app.persist_grid(self.job['id'])
        before = self.app.latest_maps.load(SOURCE)
        self.job['regions'][0]['roi']['x'] = 100
        with patch('tem_workbench.storage.map_results.os.replace', side_effect=OSError('Disk full')):
            self.app.persist_grid(self.job['id'])
        self.assertEqual(self.job['state'], 'complete')
        self.assertEqual(self.job['persistence']['state'], 'error')
        self.assertEqual(self.app.latest_maps.load(SOURCE)['regions'], before['regions'])
        self.assertFalse(list(self.app.latest_maps.path.glob('.map-*')))
        self.app.persist_grid(self.job['id'])
        self.assertEqual(self.job['persistence']['state'], 'saved')
        self.assertEqual(self.app.latest_maps.load(SOURCE)['regions'][0]['roi']['x'], 100)

    def test_pixel_calibration_and_dimensions_isolate_saved_map(self):
        self.app.persist_grid(self.job['id'])
        for key, value in [('id','other'), ('sha256_pixels','changed'), ('width',512),
                           ('height',512), ('pixel_x_nm',.04), ('pixel_y_nm',.04)]:
            self.assertIsNone(workbench(self.config).restore_grid(SOURCE | {key:value}))

    def test_clear_removes_disk_copy_and_prevents_late_save(self):
        self.app.persist_grid(self.job['id'])
        self.app.forget_grid(SOURCE)
        self.app.persist_grid(self.job['id'])
        self.assertIsNone(self.app.grid_summary())
        self.assertIsNone(self.app.restore_grid(SOURCE))
        self.assertIsNone(workbench(self.config).restore_grid(SOURCE))

    def test_running_job_is_not_evicted_by_saved_map(self):
        self.app.persist_grid(self.job['id'])
        live = job(SOURCE | dict(id='other'), state='running')
        self.app.jobs = {live['id']: live}
        self.assertIsNone(self.app.restore_grid(SOURCE))
        self.assertIs(self.app.jobs[live['id']], live)

    def test_clear_during_write_cannot_resurrect_the_map(self):
        entered, release = threading.Event(), threading.Event()
        save = self.app.latest_maps.save
        def delayed(*args):
            entered.set()
            if not release.wait(3):
                raise AssertionError('Write was not released')
            return save(*args)
        with ThreadPoolExecutor(2) as workers, patch.object(self.app.latest_maps, 'save', delayed):
            saving = workers.submit(self.app.persist_grid, self.job['id'])
            self.assertTrue(entered.wait(2))
            clearing = workers.submit(self.app.forget_grid, SOURCE)
            release.set()
            saving.result(timeout=3)
            clearing.result(timeout=3)
        self.app.persist_grid(self.job['id'])
        self.assertIsNone(workbench(self.config).restore_grid(SOURCE))

    def test_reweighting_updates_the_saved_map(self):
        self.app.persist_grid(self.job['id'])
        self.app.engine.rescore = lambda region, *weights: region | dict(weight=weights[0])
        self.app.rescore(self.job['id'], .25)
        restored = workbench(self.config).restore_grid(SOURCE)
        self.assertEqual(restored['settings']['scale_penalty_strength'], .25)
        disk = self.app.latest_maps.load(SOURCE)
        self.assertEqual(disk['regions'][0]['weight'], .25)
        self.assertTrue(restored['rescore']['reused_fits'])

    def test_old_engine_remains_viewable_and_exportable_without_rescoring(self):
        self.app.persist_grid(self.job['id'])
        restarted = workbench(self.config)
        restarted.engine.version = 'engine-2'
        restored = restarted.restore_grid(SOURCE)
        self.assertTrue(restored['previous_engine'])
        self.assertFalse(restored['can_rescore'])
        self.assertEqual(restored['analysis_version'], 'engine-1')
        with self.assertRaisesRegex(ValueError, 'different analysis code'):
            restarted.rescore(restored['id'], .2)

    def test_corrupt_and_unknown_records_are_preserved(self):
        self.app.persist_grid(self.job['id'])
        path = self.app.latest_maps.path / (image_key(SOURCE) + '.json.gz')
        for bad in (b'not gzip', gzip.compress(b'{"schema_version":99,"job":{}}')):
            path.write_bytes(bad)
            with self.assertRaisesRegex(ValueError, 'left untouched'):
                workbench(self.config).restore_grid(SOURCE)
            self.assertEqual(path.read_bytes(), bad)

    def test_reweighting_round_trip_matches_live_cached_fits(self):
        from tem_workbench.app.engine import Engine
        from tests.test_parallel_execution import image
        engine = Engine({})
        region = engine.analyze(image(), dict(x=0,y=0,w=256,h=256),
                                dict(enabled_phases=['BCC']), images=False, cache_candidates=True)
        region = engine.rescore(region, .2, dd_weight=.5)
        self.job.update(settings=region['settings'], regions=[region | dict(id='r', leaf=True, depth=0)])
        self.app.engine = engine
        self.app.persist_grid(self.job['id'])
        loaded = self.app.latest_maps.load(SOURCE)['regions'][0]
        self.assertEqual(loaded, self.job['regions'][0])
        with patch.object(engine, 'analyze', side_effect=AssertionError('No FFT or fitting rerun')):
            self.assertEqual(engine.rescore(loaded, .1, dd_weight=.3),
                             engine.rescore(self.job['regions'][0], .1, dd_weight=.3))
