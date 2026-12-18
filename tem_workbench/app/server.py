"""Local-only TEM workbench. Start with: python server.py --open"""
from tem_workbench.mapping import phase_support
from tem_workbench.runtime.parallel_execution import RegionPool, worker_count, worker_limit, configure_numeric_threads
configure_numeric_threads()
from concurrent.futures import TimeoutError, CancelledError
import copy
import signal
from pathlib import Path
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, quote
from datetime import datetime
import argparse
import base64
from io import BytesIO
from PIL import Image
import errno
import json
import logging
from tem_workbench.runtime import diagnostics
import os
import platform
import sys
from importlib import metadata
import mimetypes
import time
import secrets
import shutil
import threading
import traceback
import uuid
import webbrowser
import numpy as np
from tem_workbench.analysis.crystal_templates import PHASES
from tem_workbench.analysis.materials import MATERIAL_PRESETS
from tem_workbench.app.engine import Engine, png, data_url, spectrum_images
from tem_workbench.analysis import fft_reconstruction
from tem_workbench.analysis import diffraction
from tem_workbench.analysis import peak_evidence
from tem_workbench.analysis import brightness_grouping
from tem_workbench.analysis import double_diffraction
from tem_workbench.mapping.batch_grids import BatchGrids, eligibility, safe_name
from tem_workbench.storage import demo_data
from tem_workbench.storage.demo_packs import DemoDownload
from tem_workbench.mapping import adaptive_refinement
from tem_workbench.mapping import overlap_maps
from tem_workbench.mapping.window_size_probe import WindowSizeProbe
from tem_workbench.components import shared_spectra
from tem_workbench.components.component_batch import ComponentBatch
from tem_workbench.storage import folder_paths
from tem_workbench.storage.workspace_state import WorkspaceState
from tem_workbench.storage.map_results import LatestMaps, image_key
from tem_workbench.storage.repeat_regions import RepeatRegions
from tem_workbench.storage.preview_files import PreviewBatch, sidecar_path
from tem_workbench.storage.workbench_project import Project
from tem_workbench.aztec.browser import AztecBrowser
from tem_workbench.figures import creator as figure_creator
from tem_workbench.figures.index import FigureMetadataIndex
from tem_workbench.figures.relocation import FigureSourceResolver
from tem_workbench.segmentation.service import Segmentation

from tem_workbench.paths import APP_ROOT as ROOT, RESOURCES
# Capture at import: updating files must not relabel an already running backend.
APP_VERSION = (ROOT / 'VERSION').read_text(encoding='utf-8').strip() if (ROOT / 'VERSION').is_file() else 'development'
LOG = logging.getLogger('tem_workbench')
STALE_ANALYSIS_MESSAGE = 'Analysis code changed since Workbench started. Restart Workbench, then run the grid again.'


def analysis_code_changed(*engines):
    active = [engine for engine in engines if isinstance(engine, Engine)]
    if not active:
        return False
    current = Engine.current_analysis_version()
    return any(engine.version != current for engine in active)
GRID_WAIT_LOG_SECONDS = 10

# Longest marker cycle: 2.4 seconds at 30 fps, rendered at 2800 × 2728.
SPECTRUM_MAX_FRAMES = 72
SPECTRUM_MAX_PIXELS = 600_000_000


def demo_config(demo_only=False):
    """Installed demos appear alongside locally chosen folders."""
    return {**folder_paths.DEFAULTS, 'default_file': demo_data.ID, 'demo_only': demo_only}


class Workbench:
    def __init__(self, config, root=ROOT, config_path=None):
        self.root = Path(root).resolve()
        self.config_path = Path(config_path or self.root/'.tem-paths.json')
        self.workspace = WorkspaceState(self.config_path)
        self.latest_maps = LatestMaps(self.config_path)
        self.config = folder_paths.resolve_config(config, self.root)
        self.engine = Engine(self.config)
        self.figure_index = FigureMetadataIndex(Path(self.config['output_root']) / 'figures' / 'image-metadata-index.json', self.engine.dm_reader)
        self.figure_resolver = FigureSourceResolver()
        self.repeat_regions = RepeatRegions(self.config_path.with_name('.tem-repeat-regions.json'))
        self.project = Project(self.root)
        self.last_preview_log = 0.
        self.token = secrets.token_urlsafe(24)
        self.lock = threading.RLock()
        self.ifft_lock = threading.Lock()
        self.ifft_cache = None
        self.preview_batch = None
        self.demo_download = DemoDownload(demo_data.DIRECTORY/'packs')
        self.jobs = {}
        self.map_restore_requests = {}
        self.grid_thread = None
        self.closing = False
        self.job_lock = threading.RLock()
        LOG.info('Scanning image source folders…')
        self.engine.catalog()
        LOG.info('Image catalogue ready: %d images.', len(self.engine.files))
        self.batch = BatchGrids(self)
        self.window_probe = WindowSizeProbe()
        self.pca = shared_spectra.SharedSpectra()
        self.component_batch = ComponentBatch(self)
        self.aztec = AztecBrowser()
        self.segmentation = Segmentation(self)
        self.watch_stop = threading.Event()
        self.watch_thread = None

    def component_batch_running(self):
        return bool(getattr(self, 'component_batch', None) and self.component_batch.running())


    def catalogue_status(self):
        return dict(files=self.engine.demo_rows + list(self.engine.file_rows.values()),
                    revision=self.engine.catalogue.revision, events=self.engine.catalogue.events,
                    namespace=self.engine.catalogue.namespace)

    def watch_sources(self):
        if self.watch_thread:
            return
        def watch():
            while not self.watch_stop.wait(15):
                try:
                    # Never mutate an active grid's source or interrupt a batch.
                    if self.batch.running() or (self.grid_thread and self.grid_thread.is_alive()) or self.window_probe.running() or self.pca.running() or self.component_batch_running():
                        continue
                    with self.lock:
                        self.engine.catalog()
                except Exception:
                    LOG.exception('Source folder refresh failed')
        self.watch_thread = threading.Thread(target=watch, name='image-folder-watch', daemon=True)
        self.watch_thread.start()

    def set_sources(self, sources, output):
        with self.lock, self.job_lock:
            if self.batch.running() or (self.grid_thread and self.grid_thread.is_alive()) or self.window_probe.running() or self.pca.running() or self.component_batch_running():
                raise ValueError('Finish or cancel the current analysis job before changing sources.')
            if self.preview_batch and self.preview_status()['state']=='running':
                raise ValueError('Finish PNG preview generation before changing sources.')
            self.workspace.read()  # Reject malformed state before changing project definitions.
            saved = folder_paths.save_sources(self.config_path, self.root, self.config, sources, output)
            migration = self.workspace.reconcile_sources(self.engine.sources, saved['sources'])
            self.config = folder_paths.resolve_config(saved, self.root)
            self.engine = Engine(self.config)
            self.engine.catalog()
            self.jobs.clear()
            return {**self.config_info(), 'workspace_patch': migration['records']}

    def rename_source(self, source_id, name):
        with self.lock:
            saved = folder_paths.rename_source(self.config_path, self.config, self.engine.sources, source_id, name)
            self.config = saved
            self.engine.settings = saved
            self.engine.sources = saved['sources']
            self.engine.catalog()
            status = self.catalogue_status()
            return {**status, 'sources': self.engine.sources}

    def analyze_interactive(self, body):
        # Snapshot mutable caches while retaining immutable source arrays. Matching
        # must not hold the catalogue lock and block opening a different image.
        with self.lock:
            original_engine = self.engine
            engine = copy.copy(original_engine)
            engine._template_cache = dict(self.engine._template_cache)
            source = self.engine.load(body['file_id'])
            item = dict(source)
            item['_diffraction_cache'] = {
                'entries': list(source.get('_diffraction_cache', {}).get('entries', []))}
        result = engine.analyze(item, body['roi'], body.get('settings', {}))
        with self.lock:
            if self.engine is original_engine:
                self.engine._template_cache.update(engine._template_cache)
                while len(self.engine._template_cache) > 4:
                    self.engine._template_cache.pop(next(iter(self.engine._template_cache)))
            if self.engine.loaded.get(body['file_id']) is source:
                source['_diffraction_cache'] = item['_diffraction_cache']
        return item, result

    def config_info(self):
        files = self.engine.catalog()
        return {'sources': self.engine.sources, 'file_tracking': True, 'repeat_region_review': True, 'state_namespace': self.engine.catalogue.namespace, 'catalogue_revision': self.engine.catalogue.revision, 'file_events': self.engine.catalogue.events, 'app_version': APP_VERSION, 'window_size_probe': True, 'shared_spectra_pca': True, 'component_workers': True, 'nmf_iteration_limit': True, 'component_batch': True, 'component_grid': True, 'reciprocal_peak_edit_radii': True, 'overlap_maps': True, 'overlap_preview': True, 'image_relative_overlap': True, 'independent_overlap_spacing': True, 'batch_png_views': True, 'overlap_max_windows': overlap_maps.MAX_WINDOWS, 'manual_diffraction_peaks': True, 'batch_grids': True, 'batch_unified_output': True, 'batch_overlap_maps': True, 'batch_folder_summaries': True, 'fft_auto_geometry': True, 'diffraction_workers': True, 'diffraction_workers_default': min(2, worker_limit()), 'diffraction_workers_max': min(16, os.cpu_count() or 1), 'acquisition_map': True, 'acquisition_comparison': True, 'demo_download': True, 'demo_job': self.demo_download.status(), 'token': self.token, 'data_root': str(self.engine.data_root),
                'parallel_grid': True, 'grid_workers_default': worker_count(), 'grid_workers_max': worker_limit(),
                'output_root': self.config['output_root'], 'app_root': str(self.root),
                'project_path': str(self.project.path), 'folder_picker': True, 'source_name_autosave': True, 'saved_regions': True,
                'figure_source_reconnect': True,
                'delete_regions': True, 'fft_detection_controls': True, 'fft_auto_strength': True, 'fft_detector_view': True, 'diffraction_processed_view': True, 'sidecar_previews': True, 'preview_job': self.preview_status(),
                'files': files, 'default_file': self.config.get('default_file'),
                'engine': self.engine.version[:12], 'phases': list(PHASES), 'phase_selection': True, 'adjustable_fitting_band': True, 'adjustable_inner_limit': True,
                'material_presets': MATERIAL_PRESETS,
                'template_count': len(self.engine.templates), 'fcc_reference': True, 'scale_modes': ['fixed', 'auto_uniform', 'auto_hcp_ac', 'auto_hcp_ratio'],
                'fft_reconstruction': True, 'crop_exports': True, 'spectrum_exports': True, 'map_exports': True, 'map_export_styles': True, 'map_export_overlays': True, 'spectrum_export_fps': 30, 'spectrum_export_max_frames': SPECTRUM_MAX_FRAMES, 'region_previews': True, 'live_spectrum_previews': True, 'fft_log16': True, 'fft_processing': True, 'fft_tukey': True, 'direct_diffraction': 'direct-spots-v2', 'diffraction_translation': 'shared-center-v1', 'phase_comparison': 'shared-evidence-v1',
                'scale_penalty': True, 'grid_rescore': True, 'grid_zones': True, 'grid_job': self.grid_summary(), 'saved_maps': True, 'overlap_rim_sampling': True, 'overlap_passing_strength': True,
                'peak_evidence': peak_evidence.VERSION, 'separate_peak_penalties': True, 'double_diffraction_scoring': True, 'brightness_grouping': True, 'fft_brightness_grouping': True, 'omega_positional_falloff': True, 'peak_evidence_falloff': True, 'check_passing': True, 'refinement_policy': adaptive_refinement.VERSION, 'bundled_demo': demo_data.ID}

    def set_folders(self, data, output):
        with self.lock, self.job_lock:
            if self.figure_index.status()['state'] == 'running':
                raise ValueError('Finish or cancel image metadata preprocessing before changing folders.')
            if self.batch.running() or self.component_batch_running():
                raise ValueError('Finish or cancel batch grids before changing folders.')
            if self.preview_batch and self.preview_status()['state'] == 'running':
                raise ValueError('Finish or cancel PNG preview generation before changing folders.')
            if any(j['state'] == 'running' for j in self.jobs.values()):
                raise ValueError('Finish or cancel the running grid before changing folders.')
            saved = folder_paths.save_locations(self.config_path, self.root, self.config, data, output)
            self.config = folder_paths.resolve_config(saved, self.root)
            self.engine = Engine(self.config)
            self.figure_index = FigureMetadataIndex(Path(self.config['output_root']) / 'figures' / 'image-metadata-index.json', self.engine.dm_reader)
            self.jobs.clear()
            self.preview_batch = None
            LOG.info('Folders changed: data=%s; output=%s', self.config['data_root'], self.config['output_root'])
            return self.config_info()

    def start_window_probe(self, body):
        with self.lock, self.job_lock:
            if self.closing or self.batch.running() or (self.grid_thread and self.grid_thread.is_alive()):
                raise ValueError('Finish or cancel the grid or batch before checking window size.')
            if self.pca.running() or self.component_batch_running():
                raise ValueError('Finish or cancel PCA first.')
            if self.window_probe.running():
                raise ValueError('Finish or cancel the current window size check first.')
            item = self.engine.load(body['file_id'])
            _, settings = self.engine.validate(item, body['roi'], body.get('settings', {}))
            # Separate template/cache state; source pixels are read-only during analysis.
            engine = Engine(copy.deepcopy(self.config))
            snapshot = {**item, 'info': copy.deepcopy(item['info'])}
            return self.window_probe.start(engine, snapshot, settings, body['anchor_nm'], body['file_id'], body.get('smoothing_mode', 'physical'))

    def start_pca(self, body):
        with self.lock, self.job_lock:
            if self.closing or self.batch.running() or (self.grid_thread and self.grid_thread.is_alive()) or self.window_probe.running() or self.component_batch_running():
                raise ValueError('Finish or cancel the grid, batch or size check before PCA.')
            item = self.engine.load(body['file_id'])
            _, settings = self.engine.validate(item, body['roi'], body.get('settings', {}))
            snapshot = {**item, 'info': copy.deepcopy(item['info'])}
            options=body.get('options', {})
            fit_options=body.get('fit_options', {})
            viewer=dict(file_id=body['file_id'],roi=body['roi'],settings=settings,options=options,fit_options=fit_options)
            pipeline=dict(templates=self.engine.templates_for(settings),options=fit_options) if body.get('automatic') else None
            return self.pca.start(snapshot, settings, options, self.engine.output_for(body['file_id']),viewer,pipeline)

    def fit_nmf(self, body, support=False):
        with self.lock, self.job_lock:
            if self.closing or self.batch.running() or (self.grid_thread and self.grid_thread.is_alive()) or self.window_probe.running() or self.component_batch_running():
                raise ValueError('Finish or cancel other analysis before fitting components.')
            result=self.pca.completed(body['id'])
            templates=copy.deepcopy(self.engine.templates_for(result['settings']))
            return self.pca.support(body['id'],templates,workers=body.get('workers')) if support else self.pca.fit(body['id'],templates,body.get('options',{}))

    def preview_status(self):
        return self.preview_batch.status() if self.preview_batch else None

    def figure_sources(self, body):
        """Shared configured-project scope; a custom folder is explicitly selected."""
        if 'folder' in body:
            if not isinstance(body['folder'], str) or not body['folder'].strip():
                raise ValueError('Choose an available image folder.')
            return [dict(path=body['folder'], name='', id='')], ()
        return (folder_paths.source_roots(folder_paths.selected_sources(self.engine.sources, body.get('project'))),
                folder_paths.output_folders(self.engine.sources, self.config['output_root']))

    def figure_listing(self, body):
        sources, outputs = self.figure_sources(body)
        images, seen, dm4_count, missing = [], set(), 0, 0
        for source in sorted(sources, key=lambda source: len(Path(source['path']).parts), reverse=True):
            listing = figure_creator.list_images(source['path'], outputs, scope=folder_paths.folder_scope(source, 'figures'))
            for item in listing['images']:
                path = Path(item['path']).resolve()
                if path in seen:
                    continue
                seen.add(path)
                row = {**item, 'source_id': source['id'], 'project': source['name']}
                if len(sources) > 1:
                    row['folder'] = source['name'] + ('/' + item['folder'] if item['folder'] != '.' else '')
                    row['relative_path'] = source['name'] + '/' + item['relative_path']
                images.append(row)
                if item['extension'] == '.dm4':
                    dm4_count += 1
                    missing += item['thumbnail_path'] is None
        return dict(folder=str(Path(sources[0]['path']).expanduser().resolve()) if len(sources) == 1 else '',
                    images=images, dm4_count=dm4_count, dm4_missing_previews=missing)

    def figure_preprocess_images(self, body):
        """Narrow the authorized listing to the browser's selected folder."""
        folder = body.get('folder_filter', '')
        subfolders = body.get('include_subfolders', True)
        if not isinstance(folder, str) or not isinstance(subfolders, bool):
            raise ValueError('Choose a folder and whether to include subfolders.')
        images = self.figure_listing(body)['images']
        if folder:
            images = [row for row in images if (row.get('folder') or '.') == folder
                      or (subfolders and (folder == '.' or (row.get('folder') or '.').startswith(folder + '/')))]
        if not images:
            raise ValueError('No images in the selected folder. Rescan images and choose the folder again.')
        return images

    def reconnect_figure_sources(self, body):
        slots = body.get('slots')
        folder = body.get('search_folder')
        if folder:
            # An explicit folder narrows a previously ambiguous search and may
            # contain rendered exports, just like the custom Figures browser.
            if not isinstance(folder, str) or not Path(folder).expanduser().is_dir():
                raise ValueError('Choose an available source folder.')
            roots = [(folder, ())]
        else:
            outputs = folder_paths.output_folders(self.engine.sources, self.config['output_root'])
            roots = [(source['path'], outputs, folder_paths.folder_scope(source, 'figures')) for source in folder_paths.source_roots(self.engine.sources)]
            if body.get('folder'):
                if not isinstance(body['folder'], str):
                    raise ValueError('Choose an available source folder.')
                roots.append((body['folder'], ()))
        result = self.figure_resolver.resolve(slots, roots)
        def project_for(path):
            if not isinstance(path, str):
                return None
            location = Path(path).expanduser().resolve()
            matches = [source for source in folder_paths.source_roots(self.engine.sources)
                       if location.is_relative_to(Path(source['path']).expanduser().resolve())]
            return max(matches, key=lambda source: len(Path(source['path']).parts))['id'] if matches else None
        for issue in result['issues']:
            ref = issue['source']
            issue['custom_folder'] = not ref.get('source_project') and not project_for(ref['path'])
            if issue['kind'] == 'missing':
                issue['message'] = (f"{Path(ref['path']).name} is missing. " +
                    ('Use Find moved files… to choose its new folder.' if issue['custom_folder'] else
                     'Check its project source folder and rescan images.'))
            elif issue['kind'] == 'ambiguous' and not issue['custom_folder']:
                issue['message'] = f"{Path(ref['path']).name}: multiple identical files found. Ignore unwanted duplicate folders in project settings, then rescan."
        for repair in result['repairs']:
            repair['after']['source_project'] = project_for(repair['after']['path'])
        return result

    def generate_previews(self, selection=None):
        with self.lock:
            if self.preview_batch and self.preview_status()['state'] == 'running':
                return self.preview_status()
            engine = self.engine
            if selection is None:
                engine.catalog()
                files = {k: v for k, v in engine.files.items() if v.suffix.lower() == '.dm4'}
                root = engine.data_root
            else:
                listing = self.figure_listing(selection)
                root = listing['folder'] or 'All projects'
                files = {item['path']: Path(item['path']) for item in listing['images'] if item['extension'] == '.dm4'}
            def render(file_id):
                with self.lock:
                    return engine.dm4_preview(files[file_id])
            self.preview_batch = PreviewBatch(files, render, root)
            self.preview_batch.start()
            return self.preview_status()

    def file_preview(self, file_id):
        with self.lock:
            if file_id in demo_data.DEMOS:
                return demo_data.preview_path(file_id).read_bytes()
            path = self.engine.files.get(file_id)
            if not path or not self.engine.allowed_path(path):
                raise ValueError('That image has no sidecar preview.')
            if path.suffix.lower() != '.dm4':
                return self.engine.file_preview(file_id)
            preview = sidecar_path(path)
            if not self.engine.allowed_path(preview):
                raise ValueError('Preview must be inside the data folder.')
            return preview.read_bytes()

    def saved_region(self, region_id):
        region = next((r for r in self.project.read()['regions'] if r['id'] == region_id), None)
        if region is None:
            raise ValueError('That saved region is unavailable.')
        with self.lock:
            item = self.engine.load(region['source']['id'])
            source = region['source']
            current = item['info']
            identity = ('sha256_pixels', 'width', 'height', 'pixel_x_nm', 'pixel_y_nm', 'pixel_x_nm_inv', 'pixel_y_nm_inv')
            if source.get('image_kind', 'real_space') != current.get('image_kind', 'real_space'):
                raise ValueError('The image type differs from the saved analysis.')
            if any(source.get(k) != current.get(k) for k in identity):
                raise ValueError('This image or its calibration differs from the saved region. The saved coordinates have not been applied.')
            self.engine.validate(item, region['roi'], region['settings'])
        LOG.info('Reopened saved region %s on %s', region['name'], source['name'])
        return {**region, 'source': {**source, **current}}

    def store_region(self, body):
        with self.lock:
            item = self.engine.load(body['file_id'])
            if body.get('source_hash') != item['info']['sha256_pixels']:
                raise ValueError('The source image changed. Reopen it before saving this region.')
            roi, settings = self.engine.validate(item, body['roi'], body.get('settings', {}))
            saved = self.project.save_region(body, item['info'], roi, settings)
        LOG.info('Saved region %s on %s', saved['region']['name'], item['info']['name'])
        return saved

    def delete_region(self, body):
        deleted = self.project.delete_region(body)
        LOG.info('Saved region deleted: %s (%s)', deleted['region']['name'], deleted['region']['id'])
        return deleted

    def grid(self, item, settings, count, adaptive, minimum, check_passing=False, workers=0, batch=False, engine=None, overlap=None, component=None):
        engine = engine or self.engine
        if analysis_code_changed(self.engine, engine):
            raise ValueError(STALE_ANALYSIS_MESSAGE)
        if component is not None:
            from tem_workbench.components import component_grid
            return component_grid.start(self, item, settings, workers, batch, engine, overlap, component)
        requested_workers = workers
        workers = worker_count(workers)
        settings = copy.deepcopy(settings)
        # Keep the selected source/engine snapshot if the open image changes.
        if (getattr(self, 'pca', None) and self.pca.running()) or self.component_batch_running():
            raise ValueError('Finish or cancel PCA first.')
        if getattr(self, 'window_probe', None) and self.window_probe.running():
            raise ValueError('Finish or cancel the window size check first.')
        if not batch and getattr(self, 'batch', None) and self.batch.running():
            raise ValueError('Finish or cancel batch grids first.')
        if item['info'].get('image_kind') == 'diffraction':
            raise ValueError('A detector diffraction pattern is not a real-space phase map. Use whole-pattern analysis with exclusions.')
        if min(.5/item['info']['pixel_x_nm'], .5/item['info']['pixel_y_nm']) < settings.get('g_max', 10.):
            raise ValueError('This image does not sample the full phase-fitting band.')
        samples, overlap_options = overlap_maps.sampling(item['info'], overlap) if overlap is not None else (None, None)
        if samples is not None:
            adaptive = check_passing = False
        if samples is None and item['info']['width'] != item['info']['height']:
            raise ValueError('Automatic grids currently require a square source image.')
        if count not in range(2, 25) or not np.isfinite(minimum) or minimum <= 0:
            raise ValueError('Use a grid of 2–24 per side and a positive stopping limit in nm.')
        bounds = np.round(np.linspace(0, item['info']['width'], count+1)).astype(int)
        if samples is None and np.diff(bounds).min() < 32:
            raise ValueError('Grid regions would be smaller than 32 pixels.')
        check_passing = bool(adaptive and check_passing)
        job = {'id': uuid.uuid4().hex, 'state': 'running', 'source': item['info'], '_batch': batch,
               'settings': settings.copy(), 'initial_settings': settings.copy(), 'grid': {'count': count, 'adaptive': adaptive, 'minimum_nm': minimum,
                                             'check_passing': check_passing,
                                             'refinement_policy': adaptive_refinement.VERSION if check_passing else 'unresolved_or_multiple_patterns' if adaptive else 'uniform'},
               'lookahead': {'checked': 0, 'refined': 0, 'retained': 0},
               'regions': [], 'active_windows': [], 'processed': 0, 'pending': count*count, 'error': None, 'cancel': False,
               'execution': {'backend': 'processes', 'workers': workers, 'requested_workers': requested_workers, 'elapsed_seconds': 0.}}
        if samples is not None:
            job['grid'] = overlap_options
            job['pending'] = len(samples)
        with self.job_lock:
            if self.closing or any(j['state'] == 'running' for j in self.jobs.values()) or (self.grid_thread is not None and self.grid_thread.is_alive()):
                raise ValueError('Cancel or finish the current grid first.')
            self.jobs = {job['id']: job}

        if samples is not None:
            LOG.info('Overlapping map: %s windows; %s centres; %s passes; window %.3g nm, spacing %.3g nm', len(samples), overlap_options['layout'], overlap_options['passes'], overlap_options['window_nm'], overlap_options['spacing_nm'])
        LOG.info("Grid %s started: %s; %s×%s; adaptive=%s; stop=%.3g nm; workers=%s", job["id"][:8], item["info"].get("name", "image"), count, count, adaptive, minimum, workers)

        def work():
            started = progress_at = waiting_at = time.monotonic()
            pool = None
            in_flight = deque()
            queue = deque(({'x': int(bounds[c]), 'y': int(bounds[r]), 'w': int(bounds[c+1]-bounds[c]), 'h': int(bounds[r+1]-bounds[r])}, 0, None, None) for r in range(count) for c in range(count))
            if samples is not None:
                queue = deque((s['roi'], 0, None, None) for s in samples)
            probes = {}

            def plan(region):
                roi = region['roi']; halfx, halfy = roi['w']//2, roi['h']//2
                can_split = min(halfx, halfy) >= 32 and min(halfx*item['info']['pixel_x_nm'], halfy*item['info']['pixel_y_nm']) >= minimum
                mixed = region['periodicity'].get('substantial_second_pattern', False)
                label = region['classification']['label']
                unresolved = label in {'unresolved', 'insufficient', 'ambiguous'}
                multiple = label in {'coexisting_candidates', 'multiple_orientations'}
                needs_split = mixed or unresolved or multiple
                review_pass = check_passing and label in adaptive_refinement.PASSING and not needs_split
                if not adaptive:
                    region['stop_reason'] = 'Fixed overlapping window.' if samples is not None else 'Uniform grid.'
                    return
                if not can_split:
                    region['stop_reason'] = 'Further subdivision would fall below the stopping size or 32 pixels.'
                    return
                if not (needs_split or review_pass):
                    region['stop_reason'] = 'Supported phase candidate with no substantial second periodic pattern.'
                    return
                probe_id = region['id']
                probes[probe_id] = {'parent': region, 'children': [], 'review': review_pass}
                if review_pass:
                    region['lookahead'] = {'state': 'checking', 'version': adaptive_refinement.VERSION}
                    region['stop_reason'] = 'Checking four children; parent remains on the map.'
                else:
                    region['stop_reason'] = 'Preparing subdivision: ' + ('no resolved phase assignment.' if unresolved else 'two candidate structures or orientations.' if multiple else 'substantial second periodic pattern.')
                for dy, hh in [(0, halfy), (halfy, roi['h']-halfy)]:
                    for dx, ww in [(0, halfx), (halfx, roi['w']-halfx)]:
                        queue.append(({'x': roi['x']+dx, 'y': roi['y']+dy, 'w': ww, 'h': hh}, region['depth']+1, region['id'], probe_id))

            try:
                LOG.info('Grid analysis settings: %s', settings)
                pool = RegionPool(item, settings, engine.settings, engine.version, workers)
                while (queue or in_flight) and not job['cancel']:
                    # Submit only a bounded window; commit in submission order.
                    # This preserves serial breadth-first IDs, tie order and splits.
                    while queue and len(in_flight) < workers and not job['cancel']:
                        task = queue.popleft()
                        if not in_flight and not job['processed']:
                            LOG.info('Grid: submitting first region %s', task[0])
                        in_flight.append((task, pool.submit(task[0])))
                    if job['cancel']:
                        break
                    states = pool.diagnostics() if hasattr(pool, 'diagnostics') else []
                    # Only workers actually analysing, not queued work or completed
                    # futures awaiting their deterministic commit order.
                    unfinished = [task[0] for task, f in in_flight if not f.done()]
                    active = [dict(s['detail']) for s in states
                              if s['stage'] == 'analyzing' and s['detail'] in unfinished]
                    with self.job_lock:
                        job['active_windows'] = active
                        job['pending'] = len(queue) + len(in_flight)
                        job['execution']['elapsed_seconds'] = round(time.monotonic()-started, 2)
                    (roi, depth, parent, probe_id), future = in_flight[0]
                    try:
                        result = future.result(timeout=.1)
                    except TimeoutError:
                        states = pool.diagnostics() if hasattr(pool, 'diagnostics') else []
                        with self.job_lock:
                            job['execution']['worker_states'] = states
                            job['execution']['status'] = ('Analyzing regions' if any(s['stage'] in {'analyzing','completed'} for s in states) else 'Starting workers')
                        if time.monotonic()-waiting_at >= GRID_WAIT_LOG_SECONDS:
                            logging.getLogger('tem_workbench.grid_diagnostics').warning(
                                'Grid waiting: %.1f s elapsed; %s regions committed; %s later results ready; workers=%s',
                                time.monotonic()-started, job['processed'], sum(f.done() for _, f in list(in_flight)[1:]), states or 'no worker initialization received')
                            waiting_at = time.monotonic()
                        continue
                    if hasattr(pool, "diagnostics"):
                        pool.diagnostics()
                    in_flight.popleft()
                    if job['cancel']:
                        break
                    with self.job_lock:
                        result.update({'id': str(len(job['regions'])), 'depth': depth, 'parent': parent,
                                       'leaf': probe_id is None, 'trial_only': probe_id is not None})
                        if samples is not None:
                            result['pass_id'] = samples[len(job['regions'])]['pass_id']
                            if samples[len(job['regions'])].get('rim'):
                                result['rim'] = True
                        job['regions'].append(result)
                        job['processed'] += 1
                        if probe_id is not None:
                            group = probes[probe_id]; group['children'].append(result)
                            result['stop_reason'] = 'Trial child; parent retained pending comparison.'
                            if len(group['children']) == 4 and not job['cancel']:
                                decision = (adaptive_refinement.review(group['parent'], group['children'], engine)
                                            if group['review'] else {'retain_children': True, 'reason': 'Unresolved or multiple-pattern parent.', 'state': 'complete'})
                                owner = group['parent']
                                retain = decision['retain_children']
                                if group['review']:
                                    owner['lookahead'] = decision
                                    job['lookahead']['checked'] += 1
                                    job['lookahead']['refined' if retain else 'retained'] += 1
                                owner['leaf'] = not retain
                                owner['stop_reason'] = ('Subdivided: ' if retain else 'Parent retained: ') + decision['reason']
                                for child in group['children']:
                                    child.update(leaf=retain, trial_only=not retain)
                                    if retain:
                                        plan(child)
                                    else:
                                        child['stop_reason'] = 'Trial only; parent retained after child comparison.'
                                del probes[probe_id]
                        elif not job['cancel']:
                            plan(result)
                        else:
                            result['stop_reason'] = 'Cancelled after this region; no further refinement.'
                        job['pending'] = len(queue) + len(in_flight)
                    if time.monotonic()-progress_at >= 5:
                        LOG.info('Grid %s: %s regions analysed; %s pending', job['id'][:8], job['processed'], job['pending'])
                        progress_at = time.monotonic()
            except CancelledError:
                job['cancel'] = True
            except Exception as exc:
                with self.job_lock:
                    job['error'] = STALE_ANALYSIS_MESSAGE if analysis_code_changed(self.engine, engine) else str(exc)
                LOG.exception('Grid analysis failed')
            finally:
                with self.job_lock:
                    job['active_windows'] = []
                if pool is not None:
                    try:
                        pool.close()
                    except Exception as exc:
                        job['error'] = job['error'] or str(exc)
                        LOG.exception('Grid worker cleanup failed')
                with self.job_lock:
                    for group in probes.values():
                        if group['review']:
                            group['parent']['lookahead'].update(state='incomplete', children_checked=len(group['children']))
                        group['parent']['stop_reason'] = 'Parent retained: child checks were interrupted.'
                        for child in group['children']:
                            child['stop_reason'] = 'Trial only; incomplete child checks.'
                    if samples is not None:
                        try:
                            job['aggregation'] = overlap_maps.aggregate(job)
                        except Exception as exc:
                            job['error'] = str(exc)
                            LOG.exception('Overlap map aggregation failed')
                    job['execution']['status'] = ''
                    job['execution']['elapsed_seconds'] = round(time.monotonic()-started, 2)
                    job['state'] = 'error' if job['error'] else 'cancelled' if job['cancel'] else 'complete'
                    if job['state'] == 'complete' and not job.get('_batch'):
                        job['persistence'] = dict(state='saving')
                    LOG.info('Grid %s %s: %s analysed; %s map regions', job['id'][:8], job['state'], job['processed'], sum(r['leaf'] for r in job['regions']))
                self.persist_grid(job['id'])
        with self.job_lock:
            self.grid_thread = threading.Thread(target=work, daemon=True, name='tem-grid')
            self.grid_thread.start()
        return {'id': job['id']}

    def cancel_grid(self, job_id):
        with self.job_lock:
            if job_id not in self.jobs:
                raise ValueError('This grid is no longer in memory.')
            self.jobs[job_id]['cancel'] = True

    def close(self):
        if getattr(self, 'segmentation', None):
            self.segmentation.close()
        if getattr(self, 'figure_index', None):
            self.figure_index.stop()
        if getattr(self, 'repeat_regions', None):
            self.repeat_regions.cancel.set()
        if self.component_batch_running():
            self.component_batch.cancel_run(self.component_batch.data['id'])
        if getattr(self, 'pca', None):
            self.pca.cancel.set()
        if getattr(self, 'watch_stop', None):
            self.watch_stop.set()
        if getattr(self, 'window_probe', None):
            self.window_probe.cancel.set()
        if getattr(self, 'batch', None):
            self.batch.cancel_run()
        with self.job_lock:
            self.closing = True
            for job in self.jobs.values():
                job['cancel'] = True
        if self.grid_thread is not None:
            self.grid_thread.join()
        if getattr(self, 'pca', None) and self.pca.thread:
            self.pca.thread.join()
        if getattr(self, 'batch', None) and self.batch.thread:
            self.batch.thread.join()
        if getattr(self, 'component_batch', None) and self.component_batch.thread:
            self.component_batch.thread.join()
        if getattr(self, 'figure_index', None) and self.figure_index.thread:
            self.figure_index.thread.join()

    @staticmethod
    def best_zones(region):
        return phase_support.best_zones(region, PHASES)

    def persist_grid(self, job_id):
        store = getattr(self, 'latest_maps', None)
        if store is None:
            return
        with store.lock:
            with self.job_lock:
                job = self.jobs.get(job_id)
                if not job or job['state'] != 'complete' or job.get('error') or job.get('_batch') or job.get('_forgotten'):
                    return
                restored = job.get('persistence', {}).get('restored', False)
                job['persistence'] = dict(state='saving', restored=restored)
                snapshot = copy.deepcopy({k: v for k, v in job.items() if k != '_rescore_token'})
                version = job.get('_analysis_version', self.engine.version)
            try:
                saved_at = store.save(snapshot, version)
                persistence = dict(state='saved', saved_at=saved_at, restored=restored)
            except Exception as exc:
                LOG.exception('Could not save latest map %s', job_id[:8])
                persistence = dict(state='error', error=str(exc), restored=restored)
            with self.job_lock:
                job['persistence'] = persistence

    def restore_grid(self, source):
        """Load one matching map lazily; an active computation keeps ownership."""
        with self.latest_maps.lock:
            with self.job_lock:
                if any(j['state'] == 'running' or j.get('persistence', {}).get('state') == 'saving' for j in self.jobs.values()):
                    return None
                current = next((j for j in self.jobs.values() if not j.get('_batch') and
                                not j.get('_forgotten') and j['state'] == 'complete' and
                                image_key(j['source']) == image_key(source)), None)
                if current is not None:
                    return self.status(current['id'])
            job = self.latest_maps.load(source)
            if job is None:
                return None
            with self.job_lock:
                # A grid may have started while the file was being read.
                if any(j['state'] == 'running' or j.get('persistence', {}).get('state') == 'saving' for j in self.jobs.values()):
                    return None
                self.jobs = {job['id']: job}
                return self.status(job['id'])

    def forget_grid(self, source):
        with self.latest_maps.lock:
            self.latest_maps.remove(source)
            with self.job_lock:
                for job in self.jobs.values():
                    if image_key(job['source']) == image_key(source):
                        job['_forgotten'] = True
                        job['cancel'] = True

    def grid_summary(self):
        """Reconnect a page to the latest interactive job without copying its fits."""
        with self.job_lock:
            job = next((j for j in self.jobs.values() if not j.get('_batch') and not j.get('_forgotten')), None)
            if job is None:
                return None
            return copy.deepcopy({key: job[key] for key in
                                  ('id', 'state', 'source', 'settings', 'grid', 'execution')})

    def status(self, job_id, full=False):
        from tem_workbench.components import component_grid
        with self.job_lock:
            job = self.jobs.get(job_id)
            if not job:
                raise ValueError('This grid is no longer in memory.')
            result = {k: v for k, v in job.items() if k not in ['cancel', 'regions'] and not k.startswith('_')}
            result['cancelling'] = bool(job['cancel'] and job['state'] == 'running')
            regions = list(job['regions'])
            result['can_rescore'] = (not job.get('component') and job['state'] != 'running' and
                                     job.get('_analysis_version') in (None, getattr(self.engine, 'version', None)) and
                                     all('_fit_cache' in r for r in regions))
            result['analysis_version'] = job.get('_analysis_version', getattr(self.engine, 'version', None))
            result['previous_engine'] = job.get('_analysis_version') not in (None, getattr(self.engine, 'version', None))
            result['regions'] = ([{k: v for k, v in r.items() if not k.startswith('_')} for r in regions] if full else
                                 [{'id': r['id'], 'roi': r['roi'], 'label': r['classification']['label'],
                                   'leaf': r['leaf'], 'depth': r['depth'], 'elapsed_ms': r['elapsed_ms'],
                                   'best_zones': self.best_zones(r), 'linked_support': phase_support.linked_summary(r), 'pass_id': r.get('pass_id'), 'rim': r.get('rim', False),
                                   **({'component_display': component_grid.display_state(r)} if job.get('component') else {})} for r in regions])
            return result

    def rescore(self, job_id, strength, evidence_weight=None, ca_penalty_strength=None, half_weight_nm_inv=None, missing_weight=None, brightness_weight=None, dd_weight=None):
        strength = float(strength)
        if not np.isfinite(strength) or not 0 <= strength <= .5:
            raise ValueError('Scale penalty must be between 0 and 0.5.')
        with self.job_lock:
            job = self.jobs.get(job_id)
            if not job:
                raise ValueError('This grid is no longer in memory.')
            if job['state'] == 'running':
                raise ValueError('Finish or cancel the grid before adjusting its penalty.')
            if job.get('component'):
                raise ValueError('Rerun PCA/NMF mapping to apply changed fitting settings.')
            if job.get('_analysis_version') not in (None, getattr(self.engine, 'version', None)):
                raise ValueError('This saved map used different analysis code. Run a new grid before adjusting fitting weights.')
            if job['settings'].get('material') == 'unknown':
                strength = 0.
            missing_weight = peak_evidence.missing_weight(job['settings']) if missing_weight is None else peak_evidence.validate_missing_weight(missing_weight)
            dd_weight = double_diffraction.validate_weight(job['settings'].get('double_diffraction_weight', 0.) if dd_weight is None else dd_weight)
            brightness_weight = brightness_grouping.validate_weight(job['settings'].get('brightness_grouping_weight', brightness_grouping.DEFAULT_WEIGHT) if brightness_weight is None else brightness_weight)
            evidence_weight = float(job['settings'].get('peak_evidence_weight', .10) if evidence_weight is None else evidence_weight)
            if not np.isfinite(evidence_weight) or not 0 <= evidence_weight <= .5:
                raise ValueError('Weak-peak bonus weight must be between 0 and 0.5.')
            ca_penalty_strength = float(job['settings'].get('ca_penalty_strength', .10) if ca_penalty_strength is None else ca_penalty_strength)
            if not np.isfinite(ca_penalty_strength) or not 0 <= ca_penalty_strength <= .5:
                raise ValueError('c/a penalty must be between 0 and 0.5.')
            half_weight_nm_inv = float(job['settings'].get('peak_evidence_half_weight_nm_inv', 0.) if half_weight_nm_inv is None else half_weight_nm_inv)
            if not np.isfinite(half_weight_nm_inv) or not 0 <= half_weight_nm_inv <= 30:
                raise ValueError('Missing-peak half-weight radius must be between 0 and 30 nm⁻¹.')
            token = job['_rescore_token'] = object()
            snapshot, engine = dict(job), self.engine

        def check_current():
            # Also called before publishing: a source change or newer request
            # must not restore a discarded job or overwrite newer weights.
            with self.job_lock:
                if self.jobs.get(job_id) is not job:
                    raise ValueError('This grid is no longer in memory.')
                if job.get('_rescore_token') is not token:
                    raise ValueError('A newer map update has replaced this request.')

        started = time.perf_counter()
        try:
            # Do the expensive work outside the shared job lock so navigation,
            # progress/status and another grid remain responsive during updates.
            # Build a replacement before publishing, so a failure cannot leave
            # half the map at the new penalty. Parent/child boundaries stay fixed.
            regions = []
            for region in snapshot['regions']:
                check_current()
                regions.append(engine.rescore(region, strength, evidence_weight, ca_penalty_strength, half_weight_nm_inv, missing_weight, brightness_weight, dd_weight))
            updated = dict(regions=regions, settings={**snapshot['settings'], 'scale_penalty_strength': strength, 'peak_evidence_weight': evidence_weight, 'missing_peak_weight': missing_weight, 'double_diffraction_weight': dd_weight, 'brightness_grouping_weight': brightness_weight, 'ca_penalty_strength': ca_penalty_strength, 'peak_evidence_half_weight_nm_inv': half_weight_nm_inv})
            check_current()
            if snapshot['grid'].get('mode') == 'overlap':
                updated['aggregation'] = overlap_maps.aggregate({**snapshot, **updated})
            updated['rescore'] = dict(strength=strength, ca_penalty_strength=ca_penalty_strength,
                peak_evidence_weight=evidence_weight, missing_peak_weight=missing_weight, double_diffraction_weight=dd_weight,
                brightness_grouping_weight=brightness_weight, peak_evidence_half_weight_nm_inv=half_weight_nm_inv,
                elapsed_ms=round((time.perf_counter()-started)*1000, 1), region_count=len(regions),
                reused_fits=True, boundaries_unchanged=True, at=datetime.now().astimezone().isoformat())
            with self.job_lock:
                check_current()
                job.update(updated)
                LOG.info('Grid %s reweighted: scale penalty %.3f; weak bonus %.3f; missing penalty %.3f', job_id[:8], strength, evidence_weight, missing_weight)
            self.persist_grid(job_id)
            return self.status(job_id)
        finally:
            with self.job_lock:
                if job.get('_rescore_token') is token:
                    job.pop('_rescore_token')

    def reconstruct_fft(self, body):
        with self.lock:
            item = self.engine.load(body['file_id'])
            roi, settings = self.engine.validate(item, body['roi'], body.get('settings', {}))
            output = self.engine.output_for(body['file_id'])
        info = item['info']
        processing = {k: settings[k] for k in ('fft_window', 'fft_tukey_alpha', 'remove_mean')}
        masks = fft_reconstruction.validate_masks(body.get('masks', {}))
        # One full-resolution complex FFT is cached; serialize large temporary arrays.
        key = (id(item['array']), json.dumps(roi,sort_keys=True), json.dumps(processing,sort_keys=True), info.get('pixel_x_nm'), info.get('pixel_y_nm'))
        with self.ifft_lock:
            if self.ifft_cache is None or self.ifft_cache[0] != key:
                z, coefficients = fft_reconstruction.prepare(item['array'], roi, info, processing)
                self.ifft_cache = (key, item['array'], z, coefficients, {})
            _, _, z, coefficients, display_cache = self.ifft_cache
            sx,sy=info['pixel_x_nm'],info['pixel_y_nm']
            if body.get('export') is not True:
                display_key=(settings['g_max'],settings['fft_smoothing_sigma'])
                if display_cache.get('key') != display_key:
                    power,signal,extent=fft_reconstruction.spectrum_view(coefficients,sx,sy,*display_key)
                    display_cache.clear()
                    display_cache.update(key=display_key,images=spectrum_images(power,signal),extent=extent)
                images,extent=display_cache['images'],display_cache['extent']
                if body.get('preview_only') is True:
                    return dict(input=data_url(png(z,max_size=720)),fft=images['fft'],images=images,extent=extent)
            filtered, transfer, imaginary = fft_reconstruction.reconstruct(coefficients,sx,sy,masks)
            limits = [float(v) for v in np.percentile(filtered,[.3,99.7])]
            recipe = dict(schema='tem-workbench-ifft',version=fft_reconstruction.VERSION,app_version=APP_VERSION,
                          engine_version=getattr(self.engine,'version',None),source=info,roi=roi,
                          processing=processing,masks=masks,pixel_size_nm=[sx,sy],
                          display_limits=limits,imaginary_residual_max=imaginary,
                          note='Real part of inverse FFT of masked complex coefficients. Input window/fade retained; no dewindowing. Not a phase identification.')
            if body.get('export') is True:
                output.mkdir(parents=True,exist_ok=True)
                stem=datetime.now().astimezone().strftime('%Y%m%d_%H%M%S')+'_'+safe_name(info['name'])+'_ifft_'+uuid.uuid4().hex[:6]
                target=output/stem
                with Path(str(target)+'.png').open('xb') as f: f.write(png(filtered,limits))
                with Path(str(target)+'.npz').open('xb') as f:
                    np.savez_compressed(f,reconstruction=filtered,transfer_mask=transfer,recipe_json=json.dumps(recipe))
                with Path(str(target)+'.json').open('x') as f: json.dump(recipe,f,indent=2)
                LOG.info('Exported inverse FFT: %s',target)
                return dict(path=str(Path(str(target)+'.png')),paths=[str(Path(str(target)+ext)) for ext in ('.png','.npz','.json')])
            return dict(input=data_url(png(z,max_size=720)),image=data_url(png(filtered,limits,max_size=720)),
                        fft=images['fft'],images=images,extent=extent,recipe=recipe,
                        rms=float(np.sqrt(np.mean(filtered.astype('float64')**2))))

    def export_crop(self, body):
        with self.lock:
            item = self.engine.load(body['file_id'])
            roi = dict(body['roi'])
            raw = self.engine.region_preview(item, roi, max_size=None)
            name = safe_name(item['info']['name'])
            output = self.engine.output_for(body['file_id'])
        stamp = datetime.now().astimezone().strftime('%Y%m%d_%H%M%S')
        location = f"x{roi['x']}_y{roi['y']}_{roi['w']}x{roi['h']}"
        output.mkdir(parents=True, exist_ok=True)
        target = output / f'{stamp}_{name}_real_space_{location}_{uuid.uuid4().hex[:6]}.png'
        with target.open('xb') as destination:
            destination.write(raw)
        LOG.info('Exported real-space crop: %s', target)
        return {'path': str(target)}

    def export_aztec(self, body):
        from tem_workbench.aztec.export import save_export
        if body.get('comparison') and body.get('targets'):
            source = self.aztec.comparison_reader(body['targets'][0]['source']).path
        else:
            source = self.aztec.source_path(body['id'])
        with self.lock:
            output = folder_paths.output_folder(self.engine.sources, self.config['output_root'], path=source)
        kind = body.get('format')
        if kind == 'data':
            result = self.aztec.process(body.get('id'), {**body, 'export_data': True})
            raw = base64.b64decode(result['data'], validate=True)
            suffix, label = 'zip', 'data'
        elif kind == 'catalogue':
            raw = json.dumps(self.aztec.catalogue(body['id']), ensure_ascii=False, indent=2).encode()
            suffix, label = 'json', 'catalogue'
        elif kind == 'png':
            frame = body.get('image')
            if not isinstance(frame, str) or not frame.startswith('data:image/png;base64,'):
                raise ValueError('Expected a PNG image.')
            raw = base64.b64decode(frame.split(',', 1)[1], validate=True)
            with Image.open(BytesIO(raw)) as image:
                if image.format != 'PNG' or image.width*image.height > 64000000:
                    raise ValueError('PNG export exceeds the supported image size.')
                image.verify()
            suffix = 'png'
            label = {'map': 'map', 'distribution': 'pixel-distribution'}.get(body.get('kind'), 'line')
            if body.get('comparison'):
                label += '-comparison'
                if body.get('kind') == 'line' and body.get('individual'):
                    from tem_workbench.mapping.batch_grids import safe_name
                    label += '-' + safe_name(str(body.get('export_label') or 'acquisition')[:80])
        else:
            raise ValueError('Choose PNG, data or catalogue export.')
        return save_export(output, source, label, suffix, raw)

    def export_spectrum(self, body):
        format_name = body.get('format')
        frames = body.get('frames')
        if format_name not in ('png', 'gif') or not isinstance(frames, list) or not frames or len(frames) > SPECTRUM_MAX_FRAMES:
            raise ValueError(f'Choose PNG or GIF with at most {SPECTRUM_MAX_FRAMES} frames.')
        if format_name == 'png' and len(frames) != 1:
            raise ValueError('PNG exports contain one frame.')
        duration = body.get('duration_ms', 60)
        if isinstance(duration, list):
            if len(duration) != len(frames):
                raise ValueError('Provide one duration for each frame.')
            duration = [int(value) for value in duration]
        else:
            duration = int(duration)
        if any(not 20 <= value <= 1000 for value in (duration if isinstance(duration, list) else [duration])):
            raise ValueError('Frame duration is outside the supported range.')
        with self.lock:
            file_id = body['file_id']
            if file_id in demo_data.DEMOS:
                name = demo_data.DEMOS[file_id]['name']
            elif file_id in self.engine.files:
                name = self.engine.files[file_id].stem
            else:
                raise ValueError('The exported image is no longer in the current collection.')
            output = self.engine.output_for(body['file_id'])
        images = []
        gif_palette = None
        previous_pixels = None
        total_pixels = 0
        for frame in frames:
            if not isinstance(frame, str) or not frame.startswith('data:image/png;base64,'):
                raise ValueError('Expected PNG image frames.')
            raw = base64.b64decode(frame.split(',', 1)[1], validate=True)
            with Image.open(BytesIO(raw)) as image:
                if image.format != 'PNG' or max(image.size) > 3200 or min(image.size) < 1:
                    raise ValueError('Export frames must be PNG images up to 3200 pixels per side.')
                total_pixels += image.width * image.height
                if total_pixels > SPECTRUM_MAX_PIXELS or (images and image.size != images[0].size):
                    raise ValueError('Export frames must have matching dimensions within the size limit.')
                rgb = image.convert('RGB')
                if format_name == 'gif':
                    if gif_palette is None:
                        # Reserve index 255 for unchanged pixels. Duplicate colour
                        # zero there so palette quantization cannot add a new colour.
                        colours = rgb.quantize(colors=255, method=Image.Quantize.FASTOCTREE).getpalette()[:765]
                        gif_palette = Image.new('P', (1, 1))
                        gif_palette.putpalette(colours + colours[:3])
                    # Quantize every frame the same way, including the first, so
                    # identical background pixels remain identical palette indices.
                    pixels = np.array(rgb.quantize(palette=gif_palette, dither=Image.Dither.NONE))
                    pixels[pixels == 255] = 0
                    delta = pixels.copy()
                    if previous_pixels is not None:
                        delta[pixels == previous_pixels] = 255
                    indexed = Image.fromarray(delta)
                    indexed.putpalette(gif_palette.getpalette())
                    images.append(indexed)
                    previous_pixels = pixels
                else:
                    images.append(image.convert('RGBA') if body.get('image_kind') == 'real_space_map' and ('A' in image.getbands() or 'transparency' in image.info) else rgb)
        safe_name = ''.join(c if c.isalnum() or c in '-_.' else '_' for c in name)[:120]
        kind = {'diffraction': 'diffraction', 'real_space_map': 'map'}.get(body.get('image_kind'), 'fft')
        stamp = datetime.now().astimezone().strftime('%Y%m%d_%H%M%S')
        output.mkdir(parents=True, exist_ok=True)
        target = output / f'{stamp}_{safe_name}_{kind}_{uuid.uuid4().hex[:6]}.{format_name}'
        with target.open('xb') as destination:
            if format_name == 'gif':
                images[0].save(destination, format='GIF', save_all=True, append_images=images[1:],
                               duration=duration, loop=0, disposal=1, transparency=255, optimize=False)
            else:
                images[0].save(destination, format='PNG')
        LOG.info('Exported %s view: %s', kind, target)
        return {'path': str(target)}

    def save(self, body):
        # A folder change must not redirect an export partway through analysis.
        with self.lock:
            return self._save(body)

    def _save(self, body):
        if body.get('job_id'):
            if self.jobs.get(body['job_id'], {}).get('state') == 'running':
                raise ValueError('Finish or cancel the grid before saving.')
            result = self.status(body['job_id'], full=True)
            kind = result['grid']['component_method']+'_map' if result['grid'].get('component_method') else 'overlap_map' if result['grid'].get('mode') == 'overlap' else 'grid'
        else:
            with self.lock:
                item = self.engine.load(body['file_id'])
                result = {'source': item['info'], 'result': self.engine.analyze(item, body['roi'], body.get('settings', {}), images=False)}
            kind = 'diffraction' if item['info'].get('image_kind') == 'diffraction' else 'region'
        output = self.engine.output_for(result['source']['id'])
        output.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().astimezone().strftime('%Y%m%d_%H%M%S')
        target = output/f"{stamp}_{safe_name(result['source']['name'])}_{kind}_{uuid.uuid4().hex[:6]}.json"
        result['saved_at'] = datetime.now().astimezone().isoformat()
        result['engine_sha256'] = result.get('analysis_version') or self.engine.version
        result['limits'] = json.loads((RESOURCES/'engine_provenance.json').read_text())['limits']
        with target.open('x') as f:
            json.dump(result, f, indent=2, allow_nan=False)
        LOG.info('Exported %s results: %s', kind, target)
        return {'path': str(target)}


def make_handler(app):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def send(self, content, mime='application/json', status=200):
            self.response_status=status
            if not isinstance(content, bytes):
                content = json.dumps(content, allow_nan=False).encode()
            self.send_response(status)
            self.send_header('Content-Type', mime)
            self.send_header('Content-Length', str(len(content)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'")
            self.end_headers()
            try:
                self.wfile.write(content)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def check_origin(self):
            hosts = {f'127.0.0.1:{self.server.server_port}', f'localhost:{self.server.server_port}'}
            if self.headers.get('Host') not in hosts:
                raise ValueError('Local requests only.')
            origin = self.headers.get('Origin')
            if origin and origin not in {f'http://{h}' for h in hosts}:
                raise ValueError('Open the workbench from its local address.')

        def do_GET(self):
            try:
                self.check_origin()
                url=urlparse(self.path); query=parse_qs(url.query)
                if url.path in ('/segmentation', '/segmentation.js', '/segmentation-models.js', '/segmentation-compare.js', '/segmentation-grouping.js', '/segmentation-import.js', '/segmentation-crop.js', '/image-browser.js', '/segmentation-viewer.js', '/segmentation.css'):
                    name = 'segmentation.html' if url.path == '/segmentation' else url.path[1:]
                    self.send((ROOT/'web'/name).read_bytes(), mimetypes.guess_type(name)[0] or 'text/plain')
                elif url.path in ('/segmentation-classifier-picker.js', '/image-metadata.js', '/segmentation-details.js', '/segmentation-basic.js', '/segmentation-memory.js', '/segmentation-preview.js', '/segmentation-output.js'):
                    self.send((ROOT/'web'/url.path[1:]).read_bytes(), 'application/javascript')
                elif url.path == '/api/segmentation/study-archive':
                    path = app.segmentation.archive_download(query.get('token', [''])[0])
                    with path.open('rb') as archive:
                        self.send_response(200)
                        self.send_header('Content-Type', 'application/zip')
                        filename = app.segmentation.archive_exports[query['token'][0]]['filename']
                        self.send_header('Content-Disposition', "attachment; filename=\"study.tem-study.zip\"; filename*=UTF-8''" + quote(filename, safe=''))
                        self.send_header('Content-Length', str(path.stat().st_size))
                        self.send_header('Cache-Control', 'no-store')
                        self.end_headers()
                        shutil.copyfileobj(archive, self.wfile)
                elif url.path == '/api/segmentation/status':
                    self.send({**app.segmentation.status(), 'token': app.token,
                               'sources': app.engine.sources, 'files': list(app.engine.file_rows.values())})
                elif url.path == '/api/segmentation/study':
                    self.send(app.segmentation.detail(query['study'][0]))
                elif url.path == '/api/segmentation/image':
                    self.send((app.segmentation.store.folder(query['study'][0])/'source.png').read_bytes(), 'image/png')
                elif url.path == '/api/segmentation/export':
                    data, mime = app.segmentation.store.mask_export(query['study'][0], query['version'][0],
                        query['channel'][0], float(query['cutoff'][0]), query.get('kind',['tif'])[0], float(query.get('opacity',['.55'])[0]))
                    self.send(data, mime)
                elif url.path == '/api/segmentation/checkpoint':
                    data = app.segmentation.export_checkpoint(query['study'][0], query['version'][0])
                    self.send(data, 'application/zip')
                elif url.path == '/workspace-state.js':
                    try:
                        saved = app.workspace.read()
                    except (ValueError, OSError) as exc:
                        saved = {'records': {}, 'path': str(app.workspace.path), 'error': str(exc)}
                    bootstrap = 'window.WorkbenchWorkspaceData=' + json.dumps(saved).replace('<', '\\u003c') + ';\n'
                    self.send(bootstrap.encode() + (ROOT/'web/workspace-state.js').read_bytes(), 'application/javascript')
                elif url.path == '/api/workspace':
                    self.send(app.workspace.read())
                elif url.path == '/api/aztec/config':
                    LOG.info('AZtec viewer connected: version=%s', APP_VERSION)
                    self.send({'token': app.token, 'app_version': APP_VERSION,
                               'sources': app.engine.sources, 'data_root': str(app.engine.data_root),
                               'output_root': app.config['output_root'], 'folder_picker': True,
                               'source_name_autosave': True, 'aztec_output_exports': True})
                elif url.path == '/project-tools.js':
                    self.send((ROOT/'web/project-tools.js').read_bytes(), 'application/javascript')
                elif url.path == '/aztec-distributions.js':
                    self.send((ROOT/'web/aztec-distributions.js').read_bytes(), 'application/javascript')
                elif url.path == '/image-detail.js':
                    self.send((ROOT/'web/image-detail.js').read_bytes(), 'application/javascript')
                elif url.path in ('/eds', '/eds/', '/aztec/'):
                    self.send_response(308)
                    self.send_header('Location', '/aztec' + ('?' + url.query if url.query else ''))
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                elif url.path in ('/aztec', '/aztec.js', '/aztec-analysis.js', '/aztec-quantification.js', '/aztec-export.js', '/aztec-ipf-legend.js', '/aztec.css', '/figures', '/figures.js', '/figures.css'):
                    name = {'/aztec': 'aztec.html', '/aztec.js': 'aztec.js', '/aztec-analysis.js': 'aztec-analysis.js', '/aztec-quantification.js': 'aztec-quantification.js', '/aztec-export.js': 'aztec-export.js', '/aztec-ipf-legend.js': 'aztec-ipf-legend.js', '/aztec.css': 'aztec.css', '/figures': 'figures.html', '/figures.js': 'figures.js', '/figures.css': 'figures.css'}[url.path]
                    self.send((ROOT / 'web' / name).read_bytes(), mimetypes.guess_type(name)[0] or 'text/plain')
                elif url.path == '/api/config':
                    LOG.info('Viewer connected: version=%s', APP_VERSION)
                    with app.lock:
                        self.send({**app.config_info(), 'diagnostics': True})
                elif url.path == '/api/catalogue':
                    with app.lock:
                        self.send(app.catalogue_status())
                elif url.path == '/api/repeat-regions':
                    with app.lock:
                        self.send(app.repeat_regions.status(list(app.engine.file_rows.values())))
                elif url.path == '/api/raster-preview':
                    with app.lock:
                        preview = app.engine.raster_preview(query['id'][0])
                    self.send(preview, 'image/png')
                elif url.path == '/api/raster-info':
                    with app.lock:
                        self.send(app.engine.raster_info(query['id'][0]))
                elif url.path == '/api/regions':
                    self.send(app.project.read())
                elif url.path == '/api/demo-pack':
                    self.send(app.demo_download.status())
                elif url.path == '/api/batch-image':
                    self.send(app.batch.preview(query['id'][0]), 'image/png')
                elif url.path == '/api/previews':
                    self.send(app.preview_status())
                elif url.path == '/api/acquisition-map':
                    with app.lock:
                        data = app.engine.acquisition_locations(query['id'][0])
                    self.send(data)
                elif url.path == '/api/acquisition-crop':
                    with app.lock:
                        preview = app.engine.acquisition_reference_crop(query['id'][0], {k: query[k][0] for k in ('x', 'y', 'w', 'h')})
                    self.send(preview, 'image/png')
                elif url.path == '/api/acquisition-preview':
                    with app.lock:
                        file_id = query['id'][0]
                        if file_id in demo_data.DEMOS:
                            preview = app.file_preview(file_id)
                        else:
                            preview = app.engine.file_preview(file_id)
                    self.send(preview, 'image/png')
                elif url.path == '/api/file-preview':
                    self.send(app.file_preview(query['id'][0]), 'image/png')
                elif url.path == '/api/figures/thumbnail':
                    self.send(figure_creator.thumbnail(query['path'][0]), 'image/png')
                elif url.path == '/api/figures/footer':
                    self.send(figure_creator.footer_preview(query['path'][0], query['row'][0], dm_reader=app.engine.dm_reader), 'image/png')
                elif url.path == '/api/batch':
                    self.send(app.batch.status())
                elif url.path == '/api/pca':
                    self.send(app.pca.status(query['id'][0]))
                elif url.path == '/api/pca/batch':
                    self.send(app.component_batch.status())
                elif url.path == '/api/pca/current':
                    self.send(app.pca.current())
                elif url.path == '/api/pca/live':
                    self.send(app.pca.live(query['id'][0],int(query.get('revision',[-1])[0]),int(query.get('windows',[0])[0]),query.get('generation',[''])[0]))
                elif url.path == '/api/pca/result':
                    LOG.info('Viewer reattached to component result: %s', query['id'][0][:8])
                    self.send(shared_spectra.summary(app.pca.inspectable(query['id'][0])))
                elif url.path == '/api/window-size':
                    self.send(app.window_probe.status(query['id'][0]))
                elif url.path == '/api/job':
                    self.send(app.status(query['id'][0]))
                elif url.path == '/api/maps/latest':
                    with app.lock:
                        viewer = query.get('viewer', [''])[0][:128]
                        request = int(query.get('request', ['0'])[0])
                        if viewer and request < app.map_restore_requests.get(viewer, -1):
                            self.send({'job': None})
                        else:
                            if viewer:
                                app.map_restore_requests[viewer] = request
                                if len(app.map_restore_requests) > 128:
                                    del app.map_restore_requests[next(iter(app.map_restore_requests))]
                            source = app.engine.load(query['file_id'][0])['info']
                            self.send({'job': app.restore_grid(source)})
                elif url.path == '/api/region-preview':
                    with app.lock:
                        item=app.engine.loaded.get(query['id'][0])
                        if item is None:
                            raise ValueError('That source is no longer open.')
                        preview=app.engine.region_preview(item, {k:query[k][0] for k in ('x','y','w','h')})
                    self.send(preview, 'image/png')
                elif url.path == '/api/preview':
                    with app.lock:
                        item=app.engine.load(query['id'][0])
                        preview=app.engine.native_preview(item) if query.get('native') == ['1'] else item['preview']
                    self.send(preview, 'image/png')
                else:
                    path = {'/': ROOT/'web/index.html', '/export-notice.js': ROOT/'web/export-notice.js', '/app.js': ROOT/'web/app.js', '/map-export.js': ROOT/'web/map-export.js', '/map-fft-insets.js': ROOT/'web/map-fft-insets.js', '/crystal-viewer.js': ROOT/'web/crystal-viewer.js', '/kinematic-diffraction.js': ROOT/'web/kinematic-diffraction.js', '/crystal-viewer.css': ROOT/'web/crystal-viewer.css', '/popup-controls.js': ROOT/'web/popup-controls.js', '/diagnostics.js': ROOT/'web/diagnostics.js', '/region-selection.js': ROOT/'web/region-selection.js', '/fft-masking.js': ROOT/'web/fft-masking.js', '/live-preview.js': ROOT/'web/live-preview.js', '/favicon.svg': ROOT/'web/favicon.svg', '/favicon.ico': ROOT/'web/favicon.svg', '/style.css': ROOT/'web/style.css', '/acquisition-map.js': ROOT/'web/acquisition-map.js', '/repeat-regions.js': ROOT/'web/repeat-regions.js', '/window-size.js': ROOT/'web/window-size.js', '/shared-spectra.js': ROOT/'web/shared-spectra.js', '/component-batch.js': ROOT/'web/component-batch.js', '/phase-blend.js': ROOT/'web/phase-blend.js', '/beta-omega.js': ROOT/'web/beta-omega.js', '/double-diffraction.js': ROOT/'web/double-diffraction.js'}.get(url.path)
                    if not path:
                        self.send({'error':'Not found'}, status=404); return
                    self.send(path.read_bytes(), mimetypes.guess_type(path.name)[0] or 'text/plain')
            except Exception as exc:
                LOG.warning('Request %s failed: %s', self.path.split('?')[0], exc,
                            exc_info=isinstance(exc, OSError))
                self.send({'error': str(exc)}, status=400)

        def do_POST(self):
            request_started=time.monotonic();self.response_status=500;body={}
            try:
                self.check_origin()
                if self.headers.get('X-TEM-Token') != app.token:
                    self.send({'error': 'Reload the workbench to reconnect.'}, status=403); return
                size=int(self.headers.get('Content-Length', 0))
                url = urlparse(self.path)
                if url.path == '/api/segmentation/import-classifier':
                    query = parse_qs(url.query)
                    if self.headers.get('Content-Type', '').split(';')[0] != 'application/zip':
                        raise ValueError('Expected a classifier ZIP upload.')
                    fields = {key: query.get(key, [''])[0] for key in ('project', 'name', 'row')}
                    fields['revision'] = int(query.get('revision', ['0'])[0])
                    self.send(app.segmentation.import_classifier_upload(self.rfile, size, fields))
                    return
                if url.path == '/api/segmentation/import-study':
                    query = parse_qs(url.query)
                    if self.headers.get('Content-Type', '').split(';')[0] != 'application/zip':
                        raise ValueError('Expected a study ZIP upload.')
                    self.send(app.segmentation.import_study_upload(self.rfile, size,
                              query.get('project', [''])[0], query.get('name', [''])[0]))
                    return
                segmentation_request = self.path.startswith('/api/segmentation/')
                figure_recipe_request = self.path in ('/api/figures/render', '/api/figures/panel',
                                                     '/api/figures/estimate', '/api/figures/export')
                limit = 256*1024*1024 if self.path in ('/api/export-spectrum', '/api/aztec/export') else (16*1024*1024 if segmentation_request or figure_recipe_request or self.path in ('/api/workspace', '/api/repeat-regions/start', '/api/figures/reconnect') else 65536)
                if size <= 0 or size > limit or self.headers.get('Content-Type', '').split(';')[0] != 'application/json':
                    raise ValueError('Expected a small JSON request.')
                body=json.loads(self.rfile.read(size))
                if not isinstance(body, dict):
                    raise ValueError('Expected a JSON object.')
                if self.path != '/api/diagnostics':
                    LOG.info('Action %s started: %s',self.path,diagnostics.request_details(body))
                if segmentation_request:
                    self.send(app.segmentation.api(self.path.rsplit('/', 1)[-1], body))
                elif self.path == '/api/diagnostics':
                    self.send(diagnostics.browser_events(body))
                elif self.path == '/api/workspace':
                    self.send(app.workspace.patch(body.get('records'), body.get('only_missing') is True))
                elif self.path == '/api/repeat-regions/start':
                    with app.lock:
                        app.repeat_regions.start(app.engine, body.get('ids'), body.get('search_all') is True)
                        self.send(app.repeat_regions.status(list(app.engine.file_rows.values())))
                elif self.path == '/api/repeat-regions/decision':
                    with app.lock:
                        self.send(app.repeat_regions.decide(body.get('key'), body.get('decision'), list(app.engine.file_rows.values())))
                elif self.path == '/api/repeat-regions/cancel':
                    app.repeat_regions.cancel.set()
                    with app.lock:
                        self.send(app.repeat_regions.status(list(app.engine.file_rows.values())))
                elif self.path == '/api/aztec/browse':
                    self.send(app.aztec.browse(body.get('path'), app.root, app.engine.sources, body.get('project'),
                                              outputs=folder_paths.output_folders(app.engine.sources, app.config['output_root'])))
                elif self.path == '/api/figures/list':
                    self.send(app.figure_listing(body))
                elif self.path == '/api/figures/reconnect':
                    self.send(app.reconnect_figure_sources(body))
                elif self.path == '/api/figures/previews':
                    self.send(app.generate_previews(body))
                elif self.path == '/api/figures/index/status':
                    sources, outputs = app.figure_sources(body)
                    scopes = [(Path(source['path']).expanduser().resolve(), folder_paths.folder_scope(source, 'figures')) for source in sources]
                    self.send(app.figure_index.status(folders=[root for root, _ in scopes], source_scopes=scopes, outputs=outputs))
                elif self.path == '/api/figures/index/start':
                    self.send(app.figure_index.start(None, force=body.get('force') is True,
                                                     workers=body.get('workers', 4),
                                                     image_loader=lambda: app.figure_preprocess_images(body)))
                elif self.path == '/api/figures/index/cancel':
                    self.send(app.figure_index.stop())
                elif self.path == '/api/figures/inspect':
                    self.send(figure_creator.inspect_image(body['path'], dm_reader=app.engine.dm_reader))
                elif self.path == '/api/figures/original':
                    self.send({'image': figure_creator.original_preview(body['path'], dm_reader=app.engine.dm_reader,
                                                                          display_slot=body.get('display_slot'),
                                                                          recipe=body.get('recipe'))})
                elif self.path == '/api/figures/render':
                    self.send(figure_creator.preview_result(body['recipe'], width=body.get('width'), dm_reader=app.engine.dm_reader))
                elif self.path == '/api/figures/estimate':
                    self.send(figure_creator.estimate_png_size(body['recipe'], dm_reader=app.engine.dm_reader))
                elif self.path == '/api/figures/panel':
                    self.send({'image': figure_creator.panel_preview(body['slot'], body.get('aspect', 4 / 3),
                                                                     body.get('metadata_overlay'), body.get('recipe'),
                                                                     body.get('width', 1000), dm_reader=app.engine.dm_reader)})
                elif self.path == '/api/figures/export':
                    self.send(figure_creator.export(body['recipe'], app.engine.sources, app.config['output_root'], dm_reader=app.engine.dm_reader))
                elif self.path == '/api/figures/tags/export':
                    self.send(figure_creator.export_label_tags(body['tags'], body.get('recipe', {}),
                                                               app.engine.sources, app.config['output_root'],
                                                               body.get('source_path')))
                elif self.path == '/api/aztec/files':
                    self.send(app.aztec.files(app.engine.sources, body.get('project'),
                                             outputs=folder_paths.output_folders(app.engine.sources, app.config['output_root'])))
                elif self.path == '/api/aztec/export':
                    self.send(app.export_aztec(body))
                elif self.path == '/api/aztec/open':
                    self.send(app.aztec.open(body['path']))
                elif self.path == '/api/aztec/comparison-catalogue':
                    self.send(app.aztec.comparison_catalogue(body['path']))
                elif self.path == '/api/aztec/comparison-thumbnail':
                    self.send(app.aztec.comparison_thumbnail(body['path'], body['acquisition'], body['kind'], body.get('image')))
                elif self.path == '/api/aztec/project-overviews':
                    self.send(app.aztec.project_overviews(body['path']))
                elif self.path == '/api/aztec/preview':
                    self.send(app.aztec.preview(body['id'], body['dataset'], body.get('row', 0), body.get('unsigned', False), body.get('energy_low'), body.get('energy_high'), body.get('quant_measure')))
                elif self.path == '/api/aztec/site':
                    self.send(app.aztec.site(body['id'], body['site'], body.get('image')))
                elif self.path == '/api/aztec/process':
                    self.send(app.aztec.process(body.get('id'), body))
                elif self.path == '/api/browse-folders':
                    self.send(folder_paths.browse(body.get('path'), app.root))
                elif self.path == '/api/sources':
                    self.send(app.set_sources(body['sources'], body['output_root']))
                elif self.path == '/api/sources/rename':
                    self.send(app.rename_source(body['source_id'], body['name']))
                elif self.path == '/api/refresh-files':
                    with app.lock:
                        if app.batch.running() or (app.grid_thread and app.grid_thread.is_alive()) or app.window_probe.running() or app.pca.running() or app.component_batch_running():
                            raise ValueError('Finish or cancel analysis before refreshing sources.')
                        app.engine.catalog()
                        self.send(app.catalogue_status())
                elif self.path == '/api/folders':
                    self.send(app.set_folders(body['data_root'], body['output_root']))
                elif self.path == '/api/demo-pack':
                    self.send(app.demo_download.start(body['url']))
                elif self.path == '/api/demo-pack/cancel':
                    app.demo_download.cancel.set()
                    self.send(app.demo_download.status())
                elif self.path == '/api/previews':
                    self.send(app.generate_previews())
                elif self.path == '/api/previews/cancel':
                    if app.preview_batch:
                        app.preview_batch.cancel.set()
                    self.send(app.preview_status())
                elif self.path == '/api/regions/save':
                    self.send(app.store_region(body))
                elif self.path == '/api/regions/delete':
                    self.send(app.delete_region(body))
                elif self.path == '/api/regions/open':
                    self.send(app.saved_region(body['id']))
                elif self.path == '/api/raster-calibration':
                    with app.lock:
                        self.send(app.engine.calibrate_raster(body['file_id'], body))
                elif self.path == '/api/pca/batch/preview':
                    with app.lock:
                        self.send({'files': app.engine.catalog()})
                elif self.path == '/api/pca/batch/start':
                    self.send(app.component_batch.start(body))
                elif self.path == '/api/pca/batch/cancel':
                    self.send(app.component_batch.cancel_run(body['id']))
                elif self.path == '/api/pca':
                    self.send(app.start_pca(body))
                elif self.path == '/api/pca/fit':
                    self.send(app.fit_nmf(body))
                elif self.path == '/api/pca/support':
                    self.send(app.fit_nmf(body,support=True))
                elif self.path == '/api/pca/map':
                    self.send(app.pca.stability_map(body['id'],body.get('options',{})))
                elif self.path == '/api/grid/component-pool':
                    from tem_workbench.components.component_grid import select_pool
                    self.send(select_pool(app, body['id'], body['models'], body.get('selection','manual'),body.get('sort','coverage')))
                elif self.path == '/api/pca/group-preview':
                    from tem_workbench.components.nmf_fitting import group_preview
                    self.send(group_preview(app.pca.inspectable(body['id']), body['components']))
                elif self.path == '/api/pca/group':
                    from tem_workbench.components.nmf_fitting import group_detail
                    result=app.pca.inspectable(body['id'])
                    with app.lock:
                        templates=copy.deepcopy(app.engine.templates_for(result['settings']))
                    self.send(group_detail(result,body['components'],templates,body.get('options',{})))
                elif self.path == '/api/pca/lobe':
                    from tem_workbench.components.pca_fitting import lobe_detail
                    result=app.pca.inspectable(body['id'])
                    with app.lock:
                        templates=copy.deepcopy(app.engine.templates_for(result['settings']))
                    self.send(lobe_detail(result,body['component'],body['side'],templates,body.get('options',{})))
                elif self.path == '/api/pca/window-fit':
                    from tem_workbench.components.pca_fitting import window_detail
                    self.send(window_detail(app.pca.inspectable(body['id']),body['index'],body['model']))
                elif self.path == '/api/pca/combination':
                    from tem_workbench.components.pca_fitting import combination_detail
                    result=app.pca.inspectable(body['id'])
                    with app.lock:
                        templates=copy.deepcopy(app.engine.templates_for(result['settings']))
                    self.send(combination_detail(result,body['components'],body['index'],templates,body.get('options',{})))
                elif self.path == '/api/pca/cancel':
                    with app.pca.lock:
                        app.pca.status(body['id'])
                        app.pca.cancel.set()
                    self.send({'cancelled': True})
                elif self.path == '/api/pca/sample':
                    self.send(shared_spectra.sample(app.pca.inspectable(body['id']), body['index'], body['components']))
                elif self.path == '/api/pca/export':
                    with app.pca.lock:
                        result = app.pca.completed(body['id'])
                        folder = app.pca.folder
                    self.send(shared_spectra.export(result, folder))
                elif self.path == '/api/window-size':
                    self.send(app.start_window_probe(body))
                elif self.path == '/api/window-size/cancel':
                    app.window_probe.status(body['id'])
                    app.window_probe.cancel.set()
                    self.send({'cancelled': True})
                elif self.path == '/api/open':
                    with app.lock:
                        item=app.engine.load(body['file_id'])
                    LOG.info('Opened image: %s (%s×%s)', item['info']['name'], item['info']['width'], item['info']['height'])
                    self.send(item['info'])
                elif self.path == '/api/spectrum-preview':
                    with app.lock:
                        engine = app.engine
                        item = engine.loaded.get(body['file_id'])
                        if item is None:
                            raise ValueError('That source is no longer open.')
                    self.send(engine.spectrum_preview(item, body['roi'], body.get('settings', {})))
                elif self.path == '/api/analyze':
                    item, result = app.analyze_interactive(body)
                    if time.monotonic()-app.last_preview_log >= 1:
                        app.last_preview_log = time.monotonic()
                        if result.get('image_kind') == 'diffraction':
                            d=result['settings']['diffraction']
                            cx, cy = result['spectrum']['beam_center_px']
                            shift = result['spectrum']['center_refinement']
                            LOG.info('Diffraction %s: centre %.2f,%.2f px; translation %s (%+.2f,%+.2f px); %s profiles; %s exclusions; %s; %.0f ms', item['info']['name'], cx, cy, shift['status'], *shift['shift_px'], len(result['spectrum']['peaks']), len(d['masks']), result['classification']['label'], result['elapsed_ms'])
                        else:
                            LOG.info('Region %s at %s,%s (%s px): %s; %.0f ms', item['info']['name'], result['roi']['x'], result['roi']['y'], result['roi']['w'], result['classification']['label'], result['elapsed_ms'])
                    self.send(result)
                elif self.path == '/api/diffraction/snap':
                    # Loaded detector arrays are immutable. Retain a local reference so a
                    # small snap search need not wait for the long analysis lock. A cache
                    # miss still uses the lock; switching sources cannot invalidate item.
                    item = app.engine.loaded.get(body['file_id'])
                    if item is None:
                        with app.lock:
                            item = app.engine.load(body['file_id'])
                    if item['info']['image_kind'] != 'diffraction':
                        raise ValueError('Peak editing currently applies to diffraction only.')
                    d=diffraction.validate(item['info'], body.get('diffraction', {}))
                    gmax=float(body.get('g_max',10))
                    if not 4<=gmax<=30:raise ValueError('Invalid fitting limit.')
                    d['g_max']=gmax
                    self.send(diffraction.snap_peak(item['array'],d,float(body['x']),float(body['y']),float(body.get('radius_px',50)),radius_nm_inv=body.get('radius_nm_inv')))
                elif self.path == '/api/batch/preview':
                    cutoff=float(body.get('cutoff',400000))
                    if not 0<=cutoff<=100000000:raise ValueError('Invalid magnification cutoff.')
                    with app.lock:
                        self.send({'files':[eligibility(row,cutoff,body.get('inclusive',True)) for row in app.engine.catalog()]})
                elif self.path == '/api/batch/start':
                    self.send(app.batch.start(body))
                elif self.path == '/api/batch/cancel':
                    app.batch.cancel_run()
                    self.send(app.batch.status())
                elif self.path == '/api/overlap-preview':
                    with app.lock:
                        item = app.engine.load(body['file_id'])
                        if item['info']['image_kind'] == 'diffraction':
                            raise ValueError('Overlapping maps require a real-space image.')
                        samples, options = overlap_maps.sampling(item['info'], body.get('overlap'))
                    self.send({'samples': samples, 'grid': options})
                elif self.path == '/api/grid':
                    with app.lock:
                        item=app.engine.load(body['file_id'])
                        _, settings=app.engine.validate(item, body['roi'], body.get('settings', {}))
                        started = app.grid(item, settings, int(body.get('count', 20)), bool(body.get('adaptive', True)), float(body.get('minimum_nm', 5)), bool(body.get('check_passing', False)), body.get('workers', 0), overlap=body.get('overlap'), component=body.get('component'))
                    self.send(started)
                elif self.path == '/api/rescore-grid':
                    self.send(app.rescore(body['job_id'], body['scale_penalty_strength'], body.get('peak_evidence_weight'), body.get('ca_penalty_strength'), body.get('peak_evidence_half_weight_nm_inv'), body.get('missing_peak_weight'), body.get('brightness_grouping_weight'), body.get('double_diffraction_weight')))
                elif self.path == '/api/cancel':
                    app.cancel_grid(body['job_id'])
                    LOG.info('Grid %s cancellation requested', body['job_id'][:8])
                    self.send({'ok':True})
                elif self.path == '/api/maps/forget':
                    with app.lock:
                        source = app.engine.load(body['file_id'])['info']
                        app.forget_grid(source)
                    self.send({'ok': True})
                elif self.path == '/api/maps/retry':
                    app.persist_grid(body['job_id'])
                    self.send(app.status(body['job_id']))
                elif self.path == '/api/ifft':
                    self.send(app.reconstruct_fft(body))
                elif self.path == '/api/export-crop':
                    self.send(app.export_crop(body))
                elif self.path == '/api/export-spectrum':
                    self.send(app.export_spectrum(body))
                elif self.path == '/api/save':
                    self.send(app.save(body))
                else:
                    self.send({'error':'Not found'}, status=404)
            except (ValueError, KeyError, TypeError) as exc:
                LOG.warning('Request %s failed: %s', self.path, exc)
                self.send({'error': str(exc)}, status=400)
            except Exception as exc:
                LOG.exception('Request %s failed: %s', self.path.split('?')[0], exc)
                self.send({'error': str(exc)}, status=500)
            finally:
                if self.path != '/api/diagnostics':
                    LOG.info('Action %s finished: HTTP %s · %.0f ms',self.path,self.response_status,1000*(time.monotonic()-request_started))
    return Handler


def log_runtime_info():
    """Startup diagnostics without importing optional readers or dumping config secrets."""
    LOG.info('Starting TEM Workbench')
    LOG.info('Python: %s (%s)', platform.python_version(), platform.python_implementation())
    LOG.info('Python executable: %s', sys.executable)
    LOG.info('Environment: %s; base: %s; virtual environment: %s',
             sys.prefix, sys.base_prefix, sys.prefix != sys.base_prefix)
    LOG.info('Platform: %s %s; architecture: %s; logical CPUs: %s; PID: %s',
             platform.system(), platform.release(), platform.machine(), os.cpu_count(), os.getpid())
    versions = []
    for package in ('numpy', 'scipy', 'Pillow', 'h5py', 'ncempy', 'lzokay', 'xraylib'):
        try:
            version = metadata.version(package)
        except metadata.PackageNotFoundError:
            version = 'not installed'
        versions.append(f'{package} {version}')
    LOG.info('Dependencies: %s', '; '.join(versions))
    LOG.info('Application folder: %s', ROOT)
    LOG.info('Parallel defaults: grid %s workers; diffraction smoothing %s threads; '
             'maximum %s workers; numeric-library thread limit 1 per process',
             worker_count(), min(2, worker_limit()), worker_limit())


def main(argv=None, desktop_ready=None):
    logging.basicConfig(level=logging.INFO, format='%(asctime)s · %(levelname)s · %(message)s', datefmt='%H:%M:%S')
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config', type=Path, help='Optional settings for external TEM data')
    parser.add_argument('--demo', action='store_true', help='Use only installed demo images, without local data settings')
    parser.add_argument('--port', type=int, default=8767)
    parser.add_argument('--open', action='store_true')
    parser.add_argument('--fallback-port', action='store_true', help='Use the next free local port if the default is occupied')
    args=parser.parse_args(argv)
    started = time.perf_counter()
    log_runtime_info()
    LOG.info('Application version: %s', APP_VERSION)
    # Native launchers use terminate; allow orderly worker/mmap cleanup on POSIX.
    if hasattr(signal, 'SIGTERM'):
        def stop_backend(*_):
            raise SystemExit(0)
        signal.signal(signal.SIGTERM, stop_backend)
    config_path = args.config or ROOT/'.tem-paths.json'
    if args.config and not config_path.is_file() and not args.demo:
        parser.error('The specified configuration file does not exist.')
    config = demo_config(demo_only=args.demo) if args.demo or not config_path.is_file() else json.loads(config_path.read_text())
    LOG.info('Configuration: %s', 'demo-only defaults' if args.demo else
             str(config_path) if config_path.is_file() else f'defaults ({config_path} absent)')
    app=Workbench(config, config_path=config_path)
    LOG.info('Data folder: %s', app.engine.data_root)
    LOG.info('Output folder: %s', app.config['output_root'])
    LOG.info('Project state: %s', app.project.path)
    LOG.info('Analysis engine: %s; templates: %s; catalogued images: %s',
             app.engine.version[:12], len(app.engine.templates), len(app.engine.catalog()))
    ports = range(args.port, min(args.port+20, 65536)) if args.fallback_port and args.port else [args.port]
    server = None
    for port in ports:
        try:
            server = ThreadingHTTPServer(('127.0.0.1', port), make_handler(app))
            break
        except OSError as exc:
            if exc.errno != errno.EADDRINUSE or not args.fallback_port:
                raise
    if server is None:
        parser.error('No free local port in the supported range.')
    url=f'http://127.0.0.1:{server.server_port}/'
    print(f'TEM Workbench: {url}', flush=True)
    print(f'Data: {app.engine.data_root}', flush=True)
    if desktop_ready:
        desktop_ready(server, url)
    if os.environ.get('TEM_DESKTOP_READY_FILE') and os.environ.get('TEM_DESKTOP_NONCE'):
        from workbench_updates import write_json
        write_json(Path(os.environ['TEM_DESKTOP_READY_FILE']),
                   {'nonce': os.environ['TEM_DESKTOP_NONCE'], 'url': url, 'pid': os.getpid()})
    LOG.info('Ready: %s (startup %.2f s)', url, time.perf_counter() - started)
    app.watch_sources()
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        app.close()
        LOG.info('TEM Workbench stopped')
        server.server_close()


if __name__ == '__main__':
    import multiprocessing
    multiprocessing.freeze_support()
    main()
