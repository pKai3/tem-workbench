"""Regenerate a portable native-resolution review without fitting or inference."""
from __future__ import annotations
import base64
import html
import io
import json
import os
from pathlib import Path
from urllib.parse import quote
import numpy as np
from PIL import Image
from .data import IGNORE, load_dataset, normalize, read, sha


def png_url(array):
    stream = io.BytesIO()
    Image.fromarray(array).save(stream, format='PNG')
    return 'data:image/png;base64,' + base64.b64encode(stream.getvalue()).decode('ascii')


def build_report(dataset, predictions):
    dataset, predictions = Path(dataset).resolve(), Path(predictions).resolve()
    manifest = load_dataset(dataset); report = read(predictions/'report.json')
    if report['dataset_sha256'] != sha(dataset/'manifest.json'):
        raise ValueError('Report belongs to a different frozen dataset.')
    by_id = {r['id']: r for r in manifest['images']}; images = []
    for result in report['results']:
        row = by_id[result['id']]; source = dataset/row['id']
        with Image.open(source/'image.tif') as im: raw = np.array(im)
        with Image.open(source/'labels.png') as im: teacher = np.array(im)
        with Image.open(predictions/row['id']/'labels.png') as im: predicted = np.array(im)
        if raw.shape != teacher.shape or raw.shape != predicted.shape or raw.ndim != 2:
            raise ValueError('Report source and masks must have the same native dimensions.')
        if not np.isin(teacher, [0,1,IGNORE]).all() or not np.isin(predicted, [0,1,IGNORE]).all():
            raise ValueError('Invalid indexed labels.')
        if not np.array_equal(teacher == IGNORE, predicted == IGNORE):
            raise ValueError('Report exclusion masks differ.')
        gray = np.rint(normalize(raw)[0]*255).astype(np.uint8)
        try: original_tiff = quote(Path(os.path.relpath(source/'image.tif', predictions)).as_posix(), safe='/')
        except ValueError: original_tiff = None  # Different Windows drives; PNG remains embedded.
        images.append(dict(id=row['id'],name=result['name'],split=result['split'],width=raw.shape[1],height=raw.shape[0],
            original=png_url(gray),weka=png_url((teacher == 1).astype(np.uint8)*255),
            unet=png_url((predicted == 1).astype(np.uint8)*255),ignored=png_url((teacher == IGNORE).astype(np.uint8)*255),
            original_tiff=original_tiff))
    if not images: raise ValueError('No images to review.')
    def number(value, digits=4, suffix=''):
        return '—' if value is None else f'{value:.{digits}f}'+suffix
    table = []
    for index, r in enumerate(report['results']):
        cells = [r['split'],number(r['beta_dice']),number(r['beta_iou']),number(r['teacher_beta_area_percent'],2,'%'),
                 number(r['unet_beta_area_percent'],2,'%'),number(r['inference_seconds'],2,' s')]
        table.append('<tr><td><button data-image="'+str(index)+'">'+html.escape(r['name'])+'</button></td>'+''.join('<td>'+html.escape(c)+'</td>' for c in cells)+'</tr>')
    payload = dict(images=images,teacher_cutoff=manifest.get('recipe',{}).get('beta_cutoff',50))
    template = Path(__file__).with_name('report.html').read_text(encoding='utf-8')
    script = Path(__file__).with_name('report.js').read_text(encoding='utf-8')
    document = template.replace('<!-- SUMMARY -->',html.escape(report['meaning'])).replace('<!-- ROWS -->','\n'.join(table))
    document = document.replace('<!-- DATA -->',json.dumps(payload,separators=(',',':')).replace('<','\\u003c'))
    document = document.replace('/* VIEWER */',script)
    # Replace only this generated document; model, probabilities and metrics stay untouched.
    temporary = predictions/'report.html.tmp'; temporary.write_text(document,encoding='utf-8'); temporary.replace(predictions/'report.html')
    return predictions/'report.html'
