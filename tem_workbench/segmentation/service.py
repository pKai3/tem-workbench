"""One owned Fiji process, durable jobs and a local scripting bridge."""
from __future__ import annotations
import copy
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import threading
import time
import uuid
import io
import zipfile

import numpy as np
from PIL import Image

from .store import (Store, FEATURES, atomic_json, read_json, settings, signature,
                    safe_file, annotations)

BRIDGE = Path(__file__).with_name('bridge.groovy')


class Segmentation:
    def __init__(self, app):
        self.app = app
        self.store = Store(app.config_path)
        self.root = Path(app.config_path).with_name('.tem-segmentation-runtime')
        self.lock = threading.RLock()
        self.jobs = {}
        self.process = None
        self.active = None
        self.thread = None
        self.closing = False
        if self.root.exists():
            for p in sorted(self.root.glob('*/job.json')):
                job = read_json(p)
                if job['state'] in ('queued', 'running', 'editing'):
                    job.update(state='interrupted', error='Workbench stopped. Completed checkpoints are preserved; retry this job explicitly.')
                    atomic_json(p, job)
                self.jobs[job['id']] = job
                self._recover_gui(job)

    def _recover_gui(self, job):
        path = self.root / job['id'] / 'output' / 'gui_annotations.json'
        if job.get('action') != 'gui' or not path.exists(): return
        try:
            data = read_json(path)
            if signature(data) != job.get('gui_signature'):
                draft = self.store.draft(job['study'])
                self.store.save_draft(job['study'], {**data, 'revision': draft['revision']})
                job['gui_signature'] = signature(data); self._write(job)
        except (ValueError, OSError, KeyError):
            # Keep the recovery file and make a recoverable error visible.
            job['recovery_note'] = 'Fiji annotations remain in the job folder; automatic recovery could not merge them.'

    def _write(self, job):
        with self.lock:
            atomic_json(self.root / job['id'] / 'job.json', copy.deepcopy(job))

    def configuration(self):
        cfg = {'executable': '', 'memory_gb': 8, 'threads': 2, **self.store.index.get('runtime', {})}
        if not cfg['executable']:
            choices = [Path('/Applications/Fiji/fiji'), Path('/Applications/Fiji.app/Contents/MacOS/ImageJ-macosx'),
                       Path.home() / 'Applications/Fiji/fiji', Path.home() / 'Fiji/fiji', Path('/opt/Fiji/fiji'),
                       Path.home() / 'Fiji.app' / 'ImageJ-win64.exe', Path('C:/Fiji.app/ImageJ-win64.exe')]
            cfg['executable'] = next((str(p) for p in choices if p.is_file()), '')
        p = Path(cfg['executable'])
        candidates = [parent / folder for parent in [p.parent, *list(p.parents)[1:4]] for folder in ('plugins', 'jars')]
        jars = [f for folder in candidates if folder.is_dir() for f in folder.glob('Trainable_Segmentation-*.jar')]
        return {**cfg, 'available': p.is_file(), 'weka_plugin': jars[0].name if jars else None,
                'setup_required': not p.is_file() or not jars,
                'download_url': 'https://imagej.net/software/fiji/downloads',
                'weka_help_url': 'https://imagej.net/plugins/tws/'}

    def configure(self, body):
        with self.lock:
            if self.active: raise ValueError('Finish the current Fiji session before changing its runtime.')
            executable = Path(str(body.get('executable', '')).strip()).expanduser().resolve()
            if not executable.is_file(): raise ValueError('Choose the installed Fiji executable.')
            memory = int(body.get('memory_gb', 8)); threads = int(body.get('threads', 2))
            if not 2 <= memory <= 32 or not 1 <= threads <= 16: raise ValueError('Use 2–32 GB and 1–16 threads.')
            self.store.index['runtime'] = {'executable': str(executable), 'memory_gb': memory, 'threads': threads}
            self.store.save_index()
        return self.configuration()

    def status(self):
        with self.lock:
            return {'runtime': self.configuration(), 'studies': self.store.list(),
                    'jobs': copy.deepcopy(list(self.jobs.values())[-100:]), 'active': self.active,
                    'features': FEATURES}

    def detail(self, sid):
        study = self.store.study(sid)
        with self.lock:
            editing = any(j['study'] == sid and j['action'] == 'gui' and j['state'] in ('queued', 'running', 'editing') for j in self.jobs.values())
            decoding = any(j['study'] == sid and j['action'] == 'decode' and j['state'] in ('queued', 'running') for j in self.jobs.values())
        return {'study': study, 'draft': self.store.draft(sid), 'editing_in_fiji': editing, 'decoding': decoding,
                'versions': [self.store.version(sid, vid)[1] for vid in study['versions']]}

    def save_draft(self, sid, body):
        if self.detail(sid)['editing_in_fiji']: raise ValueError('Return from Fiji before editing strokes in Workbench.')
        return self.store.save_draft(sid, body)

    def create(self, body):
        with self.app.lock:
            image = self.app.engine.load(body['file_id'])
            info = image['info']
            if info['image_kind'] != 'real_space': raise ValueError('Choose a real-space image.')
            arr = image['array']; h, w = arr.shape
            roi = [int(v) for v in body.get('roi', [0, 0, w, h])]
            x, y, cw, ch = roi
            if x < 0 or y < 0 or cw < 2 or ch < 2 or x + cw > w or y + ch > h: raise ValueError('Crop must lie within the source image.')
            study = self.store.create(self.app.engine.output_for(body['file_id']), body.get('name') or info['name'],
                                     arr[y:y+ch, x:x+cw].copy(),
                                     {'pixel_width': info['pixel_x_nm'], 'pixel_height': info['pixel_y_nm'], 'unit': 'nm'},
                                     {**info, 'roi': roi}, body.get('classes', ['Beta', 'Bright alpha', 'Other alpha']))
            return self.store.organize(study['id'], body)

    def import_session(self, body):
        if not self.configuration()['available']:
            raise ValueError('Set the Fiji executable before importing editable strokes.')
        project = body.get('project_id')
        from tem_workbench.storage.folder_paths import output_folder
        output = output_folder(self.app.engine.sources, self.app.config['output_root'], source_id=project)
        study = self.store.import_checkpoint(output, body['path'], body.get('name', ''), body.get('probabilities') or None, project)
        study = self.store.organize(study['id'], body)
        self.submit(study['id'], 'decode', {'version': study['versions'][-1], 'label': 'Import editable strokes'})
        return study

    def submit(self, sid, action, body):
        if action not in ('decode', 'checkpoint', 'train', 'predict', 'gui'): raise ValueError('Unknown segmentation action.')
        runtime = self.configuration()
        if not runtime['available']: raise ValueError('Set the Fiji executable before running this action.')
        with self.lock:
            if self.closing: raise ValueError('Workbench is shutting down.')
            if action == 'gui' and any(j['action'] == 'gui' and j['state'] in ('queued', 'running', 'editing') for j in self.jobs.values()):
                raise ValueError('Only one managed Fiji editor can be open at a time.')
            study = self.store.study(sid)
            draft = self.store.draft(sid)
            if action not in ('decode', 'gui') and self.detail(sid)['editing_in_fiji']:
                raise ValueError('Save and return from Fiji before queuing an experiment.')
            parent = body.get('version') or draft.get('parent_version')
            session, state = self.store.version(sid, parent) if parent else (None, None)
            model_session, model_state = session, state
            seen = set()
            while model_state and not model_state.get('classifier') and model_state.get('parent') not in seen:
                ancestor = model_state.get('parent')
                if not ancestor: break
                seen.add(ancestor)
                model_session, model_state = self.store.version(sid, ancestor)
            if action in ('decode', 'predict') and not session: raise ValueError('Choose a saved checkpoint.')
            if action == 'train':
                counts = [sum(s['class_index'] == c for s in draft['strokes']) for c in range(len(draft['classes']))]
                if not all(counts): raise ValueError('Add at least one stroke to every class before training.')
            cfg = settings(body.get('settings') or draft['settings'])
            if action == 'predict': cfg = state.get('classifier_settings') or state['settings']
            job_id = uuid.uuid4().hex
            jobfolder = self.root / job_id; jobfolder.mkdir(parents=True)
            output = jobfolder / 'output'; output.mkdir()
            frozen = {**draft, 'settings': cfg}
            atomic_json(jobfolder / 'annotations.json', frozen)
            request = {'action': action, 'output': str(output), 'image': str(self.store.folder(sid) / 'source.tif'),
                       'calibration': study['calibration'], 'source': study['source'], 'settings': cfg,
                       'threads': runtime['threads'], 'owner_pid': os.getpid(), 'title': study['name'],
                       'training_signature': signature({k: frozen[k] for k in ('classes', 'strokes', 'settings')})}
            if session: request['session'] = str(session)
            if action in ('checkpoint', 'gui') and model_state and model_state.get('classifier'):
                request['model_session'] = str(model_session)
            if action == 'predict': request['training_signature'] = state.get('classifier_training_signature') or state.get('training_signature')
            if action not in ('decode', 'predict'): request['annotations'] = str(jobfolder / 'annotations.json')
            atomic_json(jobfolder / 'request.json', request)
            job = dict(id=job_id, study=sid, action=action, label=body.get('label') or action.title(), parent=parent,
                       state='queued', stage='Queued', created_at=time.time(), settings=cfg,
                       training_signature=request['training_signature'], runtime=runtime, draft_revision=draft['revision'])
            self.jobs[job_id] = job; self._write(job)
            if self.thread is None or not self.thread.is_alive():
                self.thread = threading.Thread(target=self._work, name='fiji-segmentation', daemon=True); self.thread.start()
            return copy.deepcopy(job)

    def _work(self):
        while True:
            with self.lock:
                job = next((j for j in self.jobs.values() if j['state'] == 'queued'), None)
                if self.closing or job is None: self.thread = None; return
                self.active = job['id']; job.update(state='running', started_at=time.time()); self._write(job)
            try:
                self._run(job)
            except Exception as exc:
                job.update(state='cancelled' if job.get('cancel') else 'failed',
                           stage='Cancelled' if job.get('cancel') else 'Failed', error=str(exc))
            finally:
                with self.lock:
                    self._recover_gui(job)
                    job['finished_at'] = time.time(); self._write(job)
                    self.active = None; self.process = None

    def _run(self, job):
        folder = self.root / job['id']; output = folder / 'output'; runtime = job['runtime']
        command = [runtime['executable'], '--allow-multiple', '--mem=' + str(runtime['memory_gb']) + 'g']
        if job['action'] != 'gui': command.append('--headless')
        command += ['--run', str(BRIDGE), 'request=' + json.dumps(str(folder / 'request.json'))]
        options = {'start_new_session': True} if os.name != 'nt' else {'creationflags': subprocess.CREATE_NEW_PROCESS_GROUP}
        with (folder / 'fiji.log').open('w', encoding='utf-8') as log:
            process = subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, **options)
            with self.lock: self.process = process; job['pid'] = process.pid
            while process.poll() is None:
                if (output / 'progress.json').exists():
                    try:
                        progress = read_json(output / 'progress.json'); job['stage'] = progress['stage']
                        if job['action'] == 'gui' and job['stage'].startswith('Editing'): job['state'] = 'editing'
                    except (ValueError, OSError): pass
                self._recover_gui(job)
                self._write(job)
                if job.get('cancel'):
                    self._terminate(process); break
                time.sleep(.3)
            code = process.wait()
        if job.get('cancel'): job.update(state='cancelled', stage='Cancelled'); return
        result = read_json(output / 'result.json') if (output / 'result.json').exists() else {}
        if code != 0 or not result.get('ok'):
            tail = (folder / 'fiji.log').read_text(errors='replace')[-3500:]
            raise ValueError(result.get('error') or 'Fiji stopped without completing the job. ' + tail)
        if job['action'] == 'decode':
            data = read_json(output / 'annotations.json')
            _, state = self.store.version(job['study'], job['parent']); data['settings'] = state['settings']
            draft = self.store.draft(job['study'])
            if draft['revision'] != job['draft_revision']: raise ValueError('Draft changed during import; decoded strokes remain in the job folder.')
            self.store.save_draft(job['study'], {**data, 'revision': draft['revision'], 'parent_version': job['parent']})
        elif (output / 'session.json').exists():
            state = read_json(output / 'session.json'); study = self.store.study(job['study'])
            if state.get('probabilities'):
                self.store.check_probabilities(output / state['probabilities'], state['classes'], (study['height'], study['width']))
            state['parent'] = job.get('parent'); state['job'] = job['id']
            vid, stage = self.store.stage(job['study'])
            try:
                for key in ('image', 'rois', 'annotations', 'classifier', 'training_data', 'probabilities'):
                    if state.get(key): shutil.copy2(safe_file(output, state[key]), stage / state[key])
                self.store.publish(job['study'], vid, stage, state, job['label']); job['version'] = vid
                draft = self.store.draft(job['study'])
                if job['action'] == 'gui' or draft['revision'] == job['draft_revision']:
                    self.store.save_draft(job['study'], {**draft, 'parent_version': vid})
            except Exception: shutil.rmtree(stage, ignore_errors=True); raise
        job['state'] = 'complete'; job['stage'] = 'Complete'

    @staticmethod
    def _terminate(process):
        if process.poll() is not None: return
        if os.name == 'nt':
            subprocess.run(['taskkill', '/PID', str(process.pid), '/T', '/F'], capture_output=True, check=False)
        else: os.killpg(process.pid, signal.SIGTERM)
        try: process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            if os.name == 'nt': process.kill()
            else: os.killpg(process.pid, signal.SIGKILL)

    def cancel(self, jid):
        with self.lock:
            job = self.jobs[jid]
            if job['state'] == 'queued': job.update(state='cancelled', stage='Cancelled')
            elif job['state'] in ('running', 'editing'): job['cancel'] = True
            self._write(job)
            return copy.deepcopy(job)

    def return_from_fiji(self):
        with self.lock:
            if not self.active or self.jobs[self.active]['action'] != 'gui': raise ValueError('No managed Fiji editor is open.')
            atomic_json(self.root / self.active / 'output' / 'close.json', {'close': True})
            return {'saving': True}

    def export_checkpoint(self, sid, vid):
        folder, state = self.store.version(sid, vid)
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, 'w', zipfile.ZIP_DEFLATED) as archive:
            for name in ['session.json', *state.get('file_sha256', {})]:
                archive.write(safe_file(folder, name), name)
        return stream.getvalue()

    def close(self):
        with self.lock:
            self.closing = True
            if self.active:
                job = self.jobs[self.active]
                if job['action'] == 'gui':
                    atomic_json(self.root / self.active / 'output' / 'close.json', {'close': True})
                else: job['cancel'] = True
        if self.thread: self.thread.join(timeout=8)
        if self.process and self.process.poll() is None: self._terminate(self.process)

    def api(self, action, body):
        sid = body.get('study')
        if action == 'detect':
            with self.lock:
                if not self.configuration()['available']:
                    self.store.index.setdefault('runtime', {}).pop('executable', None)
                    self.store.save_index()
            return self.configuration()
        if action == 'configure': return self.configure(body)
        if action == 'organize': return self.store.organize(sid, body)
        if action == 'create': return self.create(body)
        if action == 'import': return self.import_session(body)
        if action == 'draft': return self.save_draft(sid, body['draft'])
        if action == 'run': return self.submit(sid, body['action'], body)
        if action == 'cancel': return self.cancel(body['job'])
        if action == 'return': return self.return_from_fiji()
        if action == 'restore':
            if self.detail(sid)['editing_in_fiji']: raise ValueError('Return from Fiji first.')
            folder, state = self.store.version(sid, body['version'])
            if not state.get('annotations'): return self.submit(sid, 'decode', {'version': body['version']})
            draft = self.store.draft(sid)
            data = read_json(folder / state['annotations'])
            return self.store.save_draft(sid, {**data, 'revision': draft['revision'], 'parent_version': body['version']})
        if action == 'compare': return self.store.comparison(sid, body['versions'], body['channel'])
        raise ValueError('Unknown segmentation request.')
