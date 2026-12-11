/* Workbench owns source-coordinate strokes; Fiji receives immutable job snapshots. */
(() => {
 'use strict';
 function segmentDistance(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)}
 function hitStroke(p,stroke,tolerance){return stroke.points.slice(1).some((b,i)=>segmentDistance(p,stroke.points[i],b)<=tolerance+Math.max(1,stroke.stroke_width)/2)}
 function worldPoint(x,y,view,width,height){return[(x-width/2)/view.scale+view.cx,(y-height/2)/view.scale+view.cy]}
 // Weka samples freehand ROI vertices; fill pointer-event gaps in source pixels.
 function strokeSegment(a,b){const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1]));return Array.from({length:n},(_,i)=>[a[0]+(b[0]-a[0])*(i+1)/n,a[1]+(b[1]-a[1])*(i+1)/n])}
 if(typeof module==='object')module.exports={segmentDistance,hitStroke,worldPoint,strokeSegment};
 if(typeof document==='undefined')return;
 const $=id=>document.getElementById(id),colors=['#4ee0a4','#ffad66','#77adff','#eb84e4','#f4dc67','#82e7ef'];
 let config=null,sid='',detail=null,draft=null,raw=null,selectedClass=0,tool='draw',space=false,drag=null;
 let view={cx:0,cy:0,scale:1,fit:true},undo=[],redo=[],dirty=false,editGeneration=0,saving=null,saveTimer=0,loadGeneration=0,frame=0,viewer=null,lastJobs='',comparisonEpoch=0;
 const canvas=$('training-canvas');let canvasWidth=1,canvasHeight=1;
 const navigation=document.createElement('select'),navigationLabel=document.createElement('label');navigationLabel.textContent='Navigation';navigation.setAttribute('aria-label','Editor navigation');for(const mode of ['trackpad','mouse']){const option=document.createElement('option');option.value=mode;option.textContent=mode==='mouse'?'Mouse':'Trackpad';navigation.append(option)}navigation.value=SegmentationViewer.getNavigation();navigation.title='Trackpad: scroll pans, Shift-scroll zooms. Mouse: scroll zooms, Shift-scroll pans. Pinch always zooms.';navigation.onchange=()=>SegmentationViewer.setNavigation(navigation.value);window.addEventListener('segmentation-navigation',e=>{navigation.value=e.detail});navigationLabel.append(navigation);
 const zoomPicker=SegmentationViewer.zoomControl('Editor zoom',value=>{if(value==='fit')fit();else if(raw){view.scale=Number(value)/100;view.fit=false;requestDraw()}});$('fit').before(navigationLabel,zoomPicker.label);
 function fail(error){$('error').textContent=error?.message||String(error)}
 function clearError(){$('error').textContent=''}
 async function api(action,body={}){const response=await fetch('/api/segmentation/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-TEM-Token':config.token},body:JSON.stringify(body)});const value=await response.json();if(!response.ok)throw new Error(value.error||'Request failed');return value}
 const guarded=fn=>async event=>{try{clearError();await fn(event)}catch(e){fail(e)}};
 const editable=()=>Boolean(draft&&raw&&!detail.editing_in_fiji&&!detail.decoding);
 function saveStatus(text){$('save-status').textContent=text;$('save-status').dataset.dirty=String(dirty)}
 function changed(){dirty=true;editGeneration++;saveStatus('Saving…');clearTimeout(saveTimer);saveTimer=setTimeout(()=>flush().catch(fail),350)}
 async function flush(){
  clearTimeout(saveTimer);
  if(saving){await saving;if(dirty)return flush();return}
  if(!dirty||!draft)return;
  const generation=editGeneration,current=sid,snapshot=structuredClone(draft);
  saving=api('draft',{study:current,draft:snapshot}).then(value=>{if(sid===current){draft.revision=value.revision;dirty=editGeneration!==generation;saveStatus(dirty?'Saving…':'Strokes saved')}}).catch(e=>{saveStatus('Save failed — click to retry');throw e}).finally(()=>{saving=null});
  await saving;if(dirty)return flush();
 }
 $('save-status').onclick=guarded(flush);
 function remember(){undo.push(structuredClone(draft.strokes));if(undo.length>100)undo.shift();redo=[]}
 function classes(){
  $('classes').replaceChildren(...draft.classes.map((name,i)=>{const b=document.createElement('button');b.textContent=name+' · '+draft.strokes.filter(s=>s.class_index===i).length;b.style.setProperty('--class-color',colors[i%colors.length]);b.setAttribute('aria-pressed',String(i===selectedClass));b.disabled=!editable();b.onclick=()=>{selectedClass=i;classes()};return b}));
  $('stroke-count').textContent=draft.strokes.length+' editable strokes';$('undo').disabled=!editable()||!undo.length;$('redo').disabled=!editable()||!redo.length;
 }
 function controls(){
  if(!draft){$('undo').disabled=true;$('redo').disabled=true}
  $('field-details').disabled=!sid;for(const id of ['checkpoint','train','add-class','rename-class','stroke-width'])$(id).disabled=!editable();
  $('open-fiji').disabled=!editable()||Boolean(config.active);$('return-fiji').hidden=!detail?.editing_in_fiji;
  $('external-status').textContent=detail?.editing_in_fiji?'Fiji owns this edit session. Strokes are being recovered automatically.':detail?.decoding?'Importing editable strokes…':'';
  if(draft)classes();
 }
 function fillSettings(){
  $('features').replaceChildren(...config.features.map(name=>{const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=name;input.checked=draft.settings.enabled_features.includes(name);input.onchange=changeSettings;label.append(input,document.createTextNode(name.replaceAll('_',' ')));return label}));
  for(const[key,value]of Object.entries(draft.settings)){const element=$(key);if(element){if(element.type==='checkbox')element.checked=value;else element.value=value}}
 }
 function changeSettings(){if(!editable())return;draft.settings.enabled_features=[...$('features').querySelectorAll('input:checked')].map(x=>x.value);for(const key of Object.keys(draft.settings)){const e=$(key);if(e)draft.settings[key]=e.type==='checkbox'?e.checked:Number(e.value)}changed()}
 for(const id of ['minimum_sigma','maximum_sigma','membrane_thickness','membrane_patch','trees','random_features','seed','class_balance'])$(id).onchange=changeSettings;
 function options(el,rows,value){el.replaceChildren(...rows.map(([id,label])=>{const o=document.createElement('option');o.value=id;o.textContent=label;return o}));if(rows.some(r=>r[0]===value))el.value=value}
 function populate(){
  const project=$('project').value;
  options($('project'),[['','All projects'],...config.sources.map(s=>[s.id,s.name])],project);
  const studies=config.studies.filter(s=>!project||s.source.project_id===project||s.source.source_id===project);
  options($('sample'),[['','All samples'],...[...new Set(studies.map(s=>s.sample).filter(Boolean))].sort().map(s=>[s,s])],$('sample').value);
  const sample=$('sample').value;
  options($('study'),[['','Choose a field'],...studies.filter(s=>!sample||s.sample===sample).map(s=>[s.id,s.field_label?(sample?'':(s.sample||s.name)+' · ')+s.field_label:s.name])],sid);
  options($('source-image'),config.files.filter(f=>!project||f.source_id===project).map(f=>[f.id,f.name||f.path]),$('source-image').value);
 }
 async function refresh(){
  const response=await fetch('/api/segmentation/status');if(!response.ok)throw new Error('Cannot connect to Workbench');
  config=await response.json();populate();
  const sig=JSON.stringify(config.jobs.map(j=>[j.id,j.state,j.stage,j.version,j.error]));
  if(sig!==lastJobs){lastJobs=sig;renderJobs();if(sid){const d=await getDetail(sid);if(d.study.id!==sid)return;const updated=d.study.versions.length!==detail?.study.versions.length;const external=detail?.editing_in_fiji||detail?.decoding;detail=d;if((external||updated)&&!dirty&&!saving){draft=d.draft;if(external){undo=[];redo=[]}fillSettings();requestDraw()}if(updated)renderVersions();controls()}}
 }
 async function getDetail(id){const r=await fetch('/api/segmentation/study?study='+encodeURIComponent(id));const d=await r.json();if(!r.ok)throw new Error(d.error);return d}
 async function loadStudy(id){
  await flush();const generation=++loadGeneration;sid=id;if($('sample').value&&config.studies.find(s=>s.id===id)?.sample!==$('sample').value)$('sample').value='';raw=null;draft=null;undo=[];redo=[];dirty=false;comparisonEpoch++;viewer?.destroy();viewer=null;$('comparison').replaceChildren();populate();controls();
  if(!id){detail=null;$('classes').replaceChildren();$('versions').replaceChildren();$('study-info').textContent='';$('stroke-count').textContent='';saveStatus('Choose or import a study');requestDraw();return}
  const data=await getDetail(id);if(generation!==loadGeneration)return;detail=data;draft=data.draft;selectedClass=0;
  const image=new Image();image.src='/api/segmentation/image?study='+encodeURIComponent(id);await image.decode();if(generation!==loadGeneration)return;
  raw=image;fit();fillSettings();controls();renderVersions();
  $('study-info').textContent=`${data.study.width} × ${data.study.height} px · ${data.study.calibration.pixel_width} ${data.study.calibration.unit}/px`;
  saveStatus('Strokes saved');localStorage.setItem('tem-segmentation-study',sid);
 }
 function renderVersions(){
  const versions=detail?.versions||[];
  $('versions').replaceChildren(...versions.map(v=>{const row=document.createElement('div');row.className='seg-version';const title=document.createElement('strong');title.textContent=v.label;const info=document.createElement('span');info.textContent=`${v.traces?.length||0} strokes · ${v.settings.trees} trees · σ ${v.settings.minimum_sigma}–${v.settings.maximum_sigma} · ${v.probabilities?'probabilities saved':v.model_training_status}`;const restore=document.createElement('button');restore.textContent='Restore strokes';restore.onclick=guarded(async()=>{await flush();await api('restore',{study:sid,version:v.id});await loadStudy(sid)});const predict=document.createElement('button');predict.textContent='Predict';predict.disabled=!v.classifier;predict.onclick=guarded(async()=>{if(requireFiji())return;await api('run',{study:sid,action:'predict',version:v.id,label:v.label+' · prediction'});await refresh()});const download=document.createElement('button');download.textContent='Export checkpoint';download.onclick=guarded(()=>downloadUrl('/api/segmentation/checkpoint?'+new URLSearchParams({study:sid,version:v.id}),v.label.replace(/[^\w.-]/g,'_')+'.zip'));row.append(title,info,restore,predict,download);return row}));
  const predicted=versions.filter(v=>v.probabilities),rows=predicted.map(v=>[v.id,v.label]);
  options($('baseline'),rows,$('baseline').value||rows[0]?.[0]);options($('trial'),rows,$('trial').value||rows.at(-1)?.[0]);
  fillChannels();$('compare').disabled=!predicted.length;
 }
 function fillChannels(){const a=detail?.versions.find(v=>v.id===$('baseline').value),b=detail?.versions.find(v=>v.id===$('trial').value);options($('compare-class'),(a?.classes||[]).filter(c=>b?.classes.includes(c)).map(c=>[c,c]),$('compare-class').value)}
 $('baseline').onchange=fillChannels;$('trial').onchange=fillChannels;
 function renderJobs(){
  $('jobs').replaceChildren(...config.jobs.slice().reverse().slice(0,15).map(j=>{const row=document.createElement('div');row.className='seg-job';const title=document.createElement('strong');title.textContent=j.label;const state=document.createElement('span');state.textContent=j.state+' · '+j.stage;row.append(title,state);if(['queued','running','editing'].includes(j.state)){const cancel=document.createElement('button');cancel.textContent=j.action==='gui'?'Stop Fiji':'Cancel';cancel.onclick=guarded(async()=>{await api('cancel',{job:j.id});await refresh()});row.append(cancel)}if(j.error){const e=document.createElement('pre');e.textContent=j.error;row.append(e)}return row}));
 }
 function fit(){if(!raw)return;view={cx:raw.width/2,cy:raw.height/2,scale:Math.min(canvasWidth/raw.width,canvasHeight/raw.height),fit:true};requestDraw()}
 function zoom(factor,anchor=[canvasWidth/2,canvasHeight/2]){if(!raw)return;Object.assign(view,SegmentationViewer.zoomAt(view,factor,anchor,canvasWidth,canvasHeight),{fit:false});requestDraw()}
 function requestDraw(){if(raw)SegmentationViewer.syncZoom(zoomPicker.select,view.scale,view.fit);if(!frame)frame=requestAnimationFrame(draw)}
 function draw(){frame=0;const ctx=canvas.getContext('2d'),dpr=window.devicePixelRatio||1,w=Math.round(canvasWidth*dpr),h=Math.round(canvasHeight*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,canvasWidth,canvasHeight);if(!raw)return;ctx.translate(canvasWidth/2,canvasHeight/2);ctx.scale(view.scale,view.scale);ctx.translate(-view.cx,-view.cy);ctx.imageSmoothingEnabled=view.scale<1;ctx.drawImage(raw,0,0);if($('show-strokes').checked){for(const stroke of [...draft.strokes,...(drag?.stroke?[drag.stroke]:[])]){if(!stroke.points.length)continue;ctx.beginPath();ctx.strokeStyle=colors[stroke.class_index%colors.length];ctx.lineWidth=Math.max(1,stroke.stroke_width);ctx.lineCap='round';ctx.lineJoin='round';ctx.moveTo(...stroke.points[0]);for(const point of stroke.points.slice(1))ctx.lineTo(...point);if(['rectangle','oval','polygon','freehand','traced','composite'].includes((stroke.roi_type||'').toLowerCase())){ctx.closePath();ctx.save();ctx.globalAlpha=.2;ctx.fillStyle=ctx.strokeStyle;ctx.fill();ctx.restore()}ctx.stroke()}}$('canvas-status').textContent=Math.round(view.scale*100)+'% · '+(detail.editing_in_fiji?'Editing in Fiji':space||tool==='pan'?'Pan':tool==='erase'?'Erase entire stroke':draft.classes[selectedClass])}
 function point(e){const r=canvas.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]}
 function bounded(p){return[Math.max(0,Math.min(raw.width-1,p[0])),Math.max(0,Math.min(raw.height-1,p[1]))]}
 canvas.onpointerdown=e=>{if(!raw||e.button!==0&&e.button!==1)return;canvas.focus();const p=point(e),wp=worldPoint(...p,view,canvasWidth,canvasHeight);if(tool==='pan'||space||e.button===1){drag={last:p};canvas.setPointerCapture(e.pointerId);return}if(!editable())return;if(wp[0]<0||wp[1]<0||wp[0]>=raw.width||wp[1]>=raw.height)return;if(tool==='erase'){const i=draft.strokes.findLastIndex(s=>hitStroke(wp,s,5/view.scale));if(i>=0){remember();draft.strokes.splice(i,1);classes();changed();requestDraw()}return}drag={stroke:{id:crypto.randomUUID(),class_index:selectedClass,stroke_width:Math.max(1,Math.min(128,Number($('stroke-width').value)||1)),roi_type:'Freeline',points:[bounded(wp)]}};canvas.setPointerCapture(e.pointerId);requestDraw()};
 canvas.onpointermove=e=>{if(!drag)return;const p=point(e);if(drag.last){view.fit=false;view.cx-=(p[0]-drag.last[0])/view.scale;view.cy-=(p[1]-drag.last[1])/view.scale;drag.last=p}else{const wp=bounded(worldPoint(...p,view,canvasWidth,canvasHeight)),last=drag.stroke.points.at(-1);if(Math.hypot(wp[0]-last[0],wp[1]-last[1])>=.5)drag.stroke.points.push(...strokeSegment(last,wp))}requestDraw()};
 canvas.onpointerup=e=>{if(!drag)return;if(drag.stroke){remember();if(drag.stroke.points.length===1){const p=drag.stroke.points[0];drag.stroke.points.push([p[0]<raw.width-1?Math.min(raw.width-1,p[0]+.01):p[0]-.01,p[1]])}draft.strokes.push(drag.stroke);classes();changed()}drag=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);requestDraw()};
 canvas.onpointercancel=()=>{drag=null;requestDraw()};
 canvas.addEventListener('wheel',e=>{if(!raw)return;e.preventDefault();const action=SegmentationViewer.wheelAction(e,navigation.value);if(action.zoom)zoom(Math.exp(-action.delta*.012),point(e));else{view.fit=false;view.cx+=action.dx/view.scale;view.cy+=action.dy/view.scale;requestDraw()}},{passive:false});
 canvas.onkeydown=e=>{if(e.code==='Space'){e.preventDefault();space=true;requestDraw()}if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?$('redo'):$('undo')).click()}};
 window.addEventListener('keyup',e=>{if(e.code==='Space'){space=false;requestDraw()}});window.addEventListener('blur',()=>{space=false;drag=null;requestDraw()});
 new ResizeObserver(entries=>{const r=entries[0].contentRect;if(!r.width||!r.height)return;canvasWidth=r.width;canvasHeight=r.height;if(view.fit&&raw)fit();else requestDraw()}).observe(canvas.parentElement);
 for(const b of document.querySelectorAll('[data-tool]'))b.onclick=()=>{tool=b.dataset.tool;for(const x of document.querySelectorAll('[data-tool]'))x.setAttribute('aria-pressed',String(x===b));requestDraw()};
 $('fit').onclick=fit;$('native').onclick=()=>{view.scale=1;view.fit=false;requestDraw()};$('zoom-in').onclick=()=>zoom(1.5);$('zoom-out').onclick=()=>zoom(1/1.5);$('show-strokes').onchange=requestDraw;
 $('undo').onclick=()=>{if(!editable()||!undo.length)return;redo.push(structuredClone(draft.strokes));draft.strokes=undo.pop();classes();changed();requestDraw()};$('redo').onclick=()=>{if(!editable()||!redo.length)return;undo.push(structuredClone(draft.strokes));draft.strokes=redo.pop();classes();changed();requestDraw()};
 $('add-class').onclick=()=>{if(!editable()||draft.classes.length>=16)return;const name=prompt('Class name');if(!name?.trim()||draft.classes.includes(name.trim()))return;draft.classes.push(name.trim());selectedClass=draft.classes.length-1;classes();changed()};
 $('rename-class').onclick=()=>{if(!editable())return;const name=prompt('Class name',draft.classes[selectedClass]);if(!name?.trim()||draft.classes.some((c,i)=>i!==selectedClass&&c===name.trim()))return;draft.classes[selectedClass]=name.trim();classes();changed()};
 async function run(action){if(requireFiji())return;await flush();const version=draft.parent_version||detail.study.versions.at(-1);await api('run',{study:sid,action,version,settings:draft.settings,label:action==='train'?$('experiment-name').value||'Experiment '+(detail.versions.length+1):action==='checkpoint'?'Checkpoint '+(detail.versions.length+1):'Fiji edit session'});await refresh()}
 $('checkpoint').onclick=guarded(()=>run('checkpoint'));$('train').onclick=guarded(()=>run('train'));$('open-fiji').onclick=guarded(()=>run('gui'));$('return-fiji').onclick=guarded(()=>api('return'));
 $('study').onchange=guarded(()=>loadStudy($('study').value));$('project').onchange=$('sample').onchange=guarded(async()=>{populate();await loadStudy($('study').value||$('study').options[1]?.value||'')});
 $('tab-edit').onclick=()=>{$('editor').hidden=false;$('comparison-panel').hidden=true;$('tab-edit').setAttribute('aria-pressed','true');$('tab-compare').setAttribute('aria-pressed','false');requestDraw()};
 $('tab-compare').onclick=()=>{$('editor').hidden=true;$('comparison-panel').hidden=false;$('tab-edit').setAttribute('aria-pressed','false');$('tab-compare').setAttribute('aria-pressed','true')};
 $('compare').onclick=guarded(async()=>{const selected=sid,epoch=++comparisonEpoch;const data=await api('compare',{study:selected,versions:[$('baseline').value,$('trial').value],channel:$('compare-class').value});if(sid!==selected||epoch!==comparisonEpoch)return;viewer?.destroy();const result=await SegmentationViewer.mount($('comparison'),data,()=>sid===selected&&epoch===comparisonEpoch);if(result)viewer=result});
 $('portable').onclick=guarded(async()=>{if(!viewer)throw new Error('Load a comparison first.');const [js,css]=await Promise.all([fetch('/segmentation-viewer.js').then(r=>r.text()),fetch('/segmentation.css').then(r=>r.text())]);const data=JSON.stringify(viewer.snapshot()).replace(/</g,'\\u003c');const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Segmentation comparison</title><style>'+css+'</style></head><body><main class="seg-main"><h1>Segmentation comparison</h1><div id="comparison"></div></main><script>'+js+'</script><script type="application/json" id="data">'+data+'</script><script>SegmentationViewer.mount(document.getElementById("comparison"),JSON.parse(document.getElementById("data").textContent));</script></body></html>';SegmentationViewer.download('Segmentation-comparison.html',new Blob([html],{type:'text/html'}))});
 async function downloadUrl(url,name){const r=await fetch(url);if(!r.ok)throw new Error((await r.json()).error);SegmentationViewer.download(name,await r.blob())}
 for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>$(b.dataset.close).close();
 $('new-study').onclick=()=>{$('new-sample').value=$('sample').value;$('create-dialog').showModal()};$('import-session').onclick=()=>{if(requireFiji())return;$('import-sample').value=$('sample').value;$('import-dialog').showModal()};
 function requireFiji(){if(!config.runtime.setup_required)return false;$('setup-reason').textContent=config.runtime.available?'Fiji was found, but Trainable Weka Segmentation was not detected. Install or update that plugin in Fiji, then check again.':'Fiji is needed to train models and open its editor. Install Fiji to enable these actions; saved comparisons remain available.';$('setup-status').textContent='';$('setup-dialog').showModal();return true}
 $('setup-configure').onclick=()=>{$('setup-dialog').close();$('runtime-open').click()};
 $('setup-check').onclick=guarded(async()=>{await api('detect');await refresh();if(!config.runtime.setup_required)$('setup-dialog').close();else $('setup-status').textContent='Fiji with Trainable Weka Segmentation is still unavailable. Select its installed executable, or finish installation.'});
 $('field-details').onclick=()=>{if(!detail)return;$('field-sample').value=detail.study.sample||'';$('field-label').value=detail.study.field_label||detail.study.name;$('field-dialog').showModal()};
 $('field-form').onsubmit=guarded(async e=>{e.preventDefault();await api('organize',{study:sid,sample:$('field-sample').value,field_label:$('field-label').value});$('field-dialog').close();await refresh();await loadStudy(sid)});
 $('runtime-open').onclick=()=>{for(const k of ['executable','memory_gb','threads'])$(k).value=config.runtime[k];$('runtime-info').textContent=config.runtime.weka_plugin||'Choose a Fiji installation with Trainable Weka Segmentation.';$('runtime-dialog').showModal()};
 $('runtime-form').onsubmit=guarded(async e=>{e.preventDefault();await api('configure',Object.fromEntries(['executable','memory_gb','threads'].map(k=>[k,$(k).value])));$('runtime-dialog').close();await refresh();requireFiji()});
 $('create-form').onsubmit=guarded(async e=>{e.preventDefault();const body={file_id:$('source-image').value,name:$('study-name').value,sample:$('new-sample').value,field_label:$('new-field').value,classes:$('new-classes').value.split(',').map(s=>s.trim())};if($('crop').value.trim()){body.roi=$('crop').value.split(/[\s,]+/).map(Number);if(body.roi.length!==4)throw new Error('Enter four crop coordinates.')}const s=await api('create',body);$('create-dialog').close();await refresh();await loadStudy(s.id)});
 $('import-form').onsubmit=guarded(async e=>{e.preventDefault();const s=await api('import',{path:$('import-path').value,sample:$('import-sample').value,field_label:$('import-field').value,probabilities:$('import-probabilities').value,project_id:$('project').value||null});$('import-dialog').close();await refresh();await loadStudy(s.id)});
 window.addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue=''}});
 (async()=>{try{await refresh();requireFiji();const last=localStorage.getItem('tem-segmentation-study');if(config.studies.length)await loadStudy(config.studies.some(s=>s.id===last)?last:config.studies[0].id);else {saveStatus('Choose or import a study');controls()}setInterval(()=>refresh().catch(fail),2000)}catch(e){fail(e)}})();
})();
