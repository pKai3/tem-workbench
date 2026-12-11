/* Workbench owns source-coordinate strokes; Fiji receives immutable job snapshots. */
(() => {
 'use strict';
 function segmentDistance(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)}
 function hitStroke(p,stroke,tolerance){return stroke.points.slice(1).some((b,i)=>segmentDistance(p,stroke.points[i],b)<=tolerance+Math.max(1,stroke.stroke_width)/2)}
 function worldPoint(x,y,view,width,height){return[(x-width/2)/view.scale+view.cx,(y-height/2)/view.scale+view.cy]}
 // Weka samples freehand ROI vertices; fill pointer-event gaps in source pixels.
 function strokeSegment(a,b){const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1]));return Array.from({length:n},(_,i)=>[a[0]+(b[0]-a[0])*(i+1)/n,a[1]+(b[1]-a[1])*(i+1)/n])}
 function displayStrokeWidth(width,scale,minimumPixels){return Math.max(1,width,minimumPixels/scale)}
 function validStroke(points,scale){return points.length>1&&points.some(p=>Math.hypot(p[0]-points[0][0],p[1]-points[0][1])>=Math.max(1,3/scale))}
 function selectStrokes(selection,id,additive){const next=new Set(additive?selection:[]);if(id){if(additive&&next.has(id))next.delete(id);else next.add(id)}return next}
 function reclassStrokes(strokes,selection,classIndex){return strokes.map(stroke=>selection.has(stroke.id)?{...stroke,class_index:classIndex}:stroke)}
 function deleteStrokes(strokes,selection){return strokes.filter(stroke=>!selection.has(stroke.id))}
 function removeClass(classes,strokes,index,target=null){
  if(classes.length<=2)throw new Error('Weka needs at least two classes.');
  if(!Number.isInteger(index)||index<0||index>=classes.length)throw new Error('Choose a class to remove.');
  if(target!==null&&(!Number.isInteger(target)||target<0||target>=classes.length||target===index))throw new Error('Choose another class for these strokes.');
  return{classes:classes.filter((_,i)=>i!==index),strokes:strokes.filter(stroke=>target!==null||stroke.class_index!==index).map(stroke=>{let c=stroke.class_index===index?target:stroke.class_index;if(c>index)c--;return c===stroke.class_index?stroke:{...stroke,class_index:c}})};
 }
 const standardFeatures=['Gaussian_blur','Sobel_filter','Hessian','Difference_of_gaussians','Membrane_projections'];
 const trainingPresets={
  quick:{label:'Quick preview · 50 trees',description:'Changes tree count only. Useful for a quick trial.',settings:{trees:50}},
  standard:{label:'Default · 200 trees, σ 1–8',description:'Default features, scales and forest. Keeps your seed and class-balancing choice.',settings:{enabled_features:standardFeatures,minimum_sigma:1,maximum_sigma:8,membrane_thickness:3,membrane_patch:19,trees:200,random_features:2}},
  fine:{label:'Fine detail · σ 0.5–4',description:'Default features with finer pixel scales and a one-pixel membrane width. Keeps forest settings.',settings:{enabled_features:standardFeatures,minimum_sigma:.5,maximum_sigma:4,membrane_thickness:1,membrane_patch:19}},
  broad:{label:'Broader context · σ 1–16',description:'Default features with a larger pixel-scale range. Keeps forest settings.',settings:{enabled_features:standardFeatures,minimum_sigma:1,maximum_sigma:16,membrane_thickness:3,membrane_patch:19}},
  trees:{label:'More trees · 500',description:'Changes tree count only. Slower; more trees do not guarantee better segmentation.',settings:{trees:500}}
 };
 function applyTrainingPreset(current,key){return{...current,...structuredClone(trainingPresets[key].settings)}}
 function jobPresentation(job){return{busy:job.state==='running',active:['queued','running','editing'].includes(job.state),stage:job.state==='running'&&job.stage==='Queued'?'Starting Fiji':job.stage,value:job.state==='complete'?1:job.state==='running'?null:0}}
 function phaseOverlay(labels,scores,index,cutoff,palette){const out=new Uint8ClampedArray(labels.length*4);for(let i=0;i<labels.length;i++){if(index>=0&&scores[i]<cutoff)continue;const color=palette[index<0?labels[i]:index];out[i*4]=color[0];out[i*4+1]=color[1];out[i*4+2]=color[2];out[i*4+3]=255}return out}
 function historyKind(v){
  if(v.label?.startsWith('Imported')||v.imported_model_ref)return v.probabilities?'Imported result':'Imported session';
  if(v.action==='predict'||v.model_ref&&v.probabilities)return 'Prediction';
  const trained=v.action==='train'||!v.model_ref&&!['checkpoint','gui'].includes(v.action)&&(v.training_images?.length||v.model_training_status==='matches saved annotations and settings');
  if(trained)return v.probabilities?'Training result':'Trained model';
  if(v.probabilities)return 'Saved result';
  return 'Saved strokes';
 }
 function historyLabel(v){return historyKind(v)+' · '+v.label}
 if(typeof module==='object')module.exports={segmentDistance,hitStroke,worldPoint,strokeSegment,displayStrokeWidth,validStroke,selectStrokes,reclassStrokes,deleteStrokes,removeClass,trainingPresets,applyTrainingPreset,jobPresentation,phaseOverlay,historyKind,historyLabel};
 if(typeof document==='undefined')return;
 const $=id=>document.getElementById(id),colors=['#ff7a8a','#f3c969','#91a7ff','#d694ed','#71c8ff','#e2e6ee'];
 let config=null,sid='',detail=null,draft=null,raw=null,selectedClass=0,selectedStrokeIds=new Set(),tool='draw',space=false,drag=null;
 let view={cx:0,cy:0,scale:1,fit:true},undo=[],redo=[],dirty=false,editGeneration=0,saving=null,saveTimer=0,loadGeneration=0,frame=0,viewer=null,lastJobs='',comparisonEpoch=0;
 let resultEpoch=0,resultData=null,resultCanvas=null,resultFrame=0,resultCuts={};try{resultCuts=JSON.parse(localStorage.getItem('tem-segmentation-cutoffs')||'{}')||{}}catch{}
 let sourceImages=[],imageListEpoch=0,projectConfig=null,projectSettings=null,modelUI=null,imageImporter=null;
 let lastRemovedImage='',removingImage=false;
 const samplePickers={};
 for(const [inputId,studyId] of [['field-sample','field-study-group'],['new-sample','new-study-group'],['import-sample','import-study-group']]){
  samplePickers[inputId]=SegmentationGrouping.mount($(inputId),()=>({images:config?.studies||[],project:inputId==='field-sample'?(detail?.study.source.project_id||detail?.study.source.source_id):$('project').value,study:$(studyId).value}));
  $(studyId).addEventListener('input',()=>samplePickers[inputId].refresh());
 }
 const canvas=$('training-canvas');let canvasWidth=1,canvasHeight=1;
 const strokeVisibility=$('stroke-visibility');try{const saved=localStorage.getItem('tem-segmentation-stroke-visibility');if(['0','1','2','3','4'].includes(saved))strokeVisibility.value=saved}catch{}
 strokeVisibility.onchange=()=>{try{localStorage.setItem('tem-segmentation-stroke-visibility',strokeVisibility.value)}catch{}requestDraw()};
 const navigation=document.createElement('select'),navigationLabel=document.createElement('label');navigationLabel.textContent='Navigation';navigation.setAttribute('aria-label','Editor navigation');for(const mode of ['trackpad','mouse']){const option=document.createElement('option');option.value=mode;option.textContent=mode==='mouse'?'Mouse':'Trackpad';navigation.append(option)}navigation.value=SegmentationViewer.getNavigation();navigation.title='Trackpad: scroll pans, Shift-scroll zooms. Mouse: scroll zooms, Shift-scroll pans. Pinch always zooms.';navigation.onchange=()=>SegmentationViewer.setNavigation(navigation.value);window.addEventListener('segmentation-navigation',e=>{navigation.value=e.detail});navigationLabel.append(navigation);
 const zoomPicker=SegmentationViewer.zoomControl('Editor zoom',value=>{if(value==='fit')fit();else if(raw){view.scale=Number(value)/100;view.fit=false;requestDraw()}});$('fit').before(navigationLabel,zoomPicker.label);
 function fail(error){const text=error?.message||String(error);$('error').textContent=text;if($('create-dialog').open)$('preparation-status').textContent=text;if($('field-dialog').open)$('field-error').textContent=text;if($('removed-images-dialog').open)$('removed-images-error').textContent=text}
 async function projectApi(action,body={}){const response=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-TEM-Token':config.token},body:JSON.stringify(body)});const value=await response.json();if(!response.ok)throw new Error(value.error||'Request failed');return value}
 function clearError(){$('error').textContent=''}
 async function api(action,body={}){const response=await fetch('/api/segmentation/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-TEM-Token':config.token},body:JSON.stringify(body)});const value=await response.json();if(!response.ok)throw new Error(value.error||'Request failed');return value}
 const guarded=fn=>async event=>{try{clearError();await fn(event)}catch(e){fail(e)}};
 const editable=()=>Boolean(draft&&raw&&!detail.editing_in_fiji&&!detail.decoding);
 function saveStatus(text){$('save-status').textContent=text;$('save-status').dataset.dirty=String(dirty)}
 function changed(){dirty=true;editGeneration++;saveStatus('Saving…');modelUI?.render();clearTimeout(saveTimer);saveTimer=setTimeout(()=>flush().catch(fail),350)}
 async function flush(){
  clearTimeout(saveTimer);
  if(saving){await saving;if(dirty)return flush();return}
  if(!dirty||!draft)return;
  const generation=editGeneration,current=sid,snapshot=structuredClone(draft);
  saving=api('draft',{study:current,draft:snapshot}).then(value=>{if(sid===current){draft.revision=value.revision;dirty=editGeneration!==generation;saveStatus(dirty?'Saving…':'Strokes saved')}}).catch(e=>{saveStatus('Save failed — click to retry');throw e}).finally(()=>{saving=null});
  await saving;if(dirty)return flush();
 }
 $('save-status').onclick=guarded(flush);
 function editSnapshot(){return{strokes:structuredClone(draft.strokes),classes:[...draft.classes],selectedClass,selection:[...selectedStrokeIds]}}
 function remember(){undo.push(editSnapshot());if(undo.length>100)undo.shift();redo=[]}
 function restoreEdit(snapshot){draft.strokes=snapshot.strokes;draft.classes=snapshot.classes;selectedClass=snapshot.selectedClass;selectedStrokeIds=new Set(snapshot.selection);classes();changed();requestDraw()}
 function selectionControls(){
  const strokes=draft?.strokes.filter(stroke=>selectedStrokeIds.has(stroke.id))||[];selectedStrokeIds=new Set(strokes.map(stroke=>stroke.id));
  const classIds=new Set(strokes.map(stroke=>stroke.class_index)),value=classIds.size===1?String(strokes[0].class_index):'';
  const placeholder=strokes.length?'Mixed classes':'No selection';
  options($('selected-stroke-class'),[...(value===''?[['',placeholder]]:[]),...(draft?.classes||[]).map((name,i)=>[String(i),name])],value);
  $('selected-stroke-class').disabled=!strokes.length||!editable();$('delete-strokes').disabled=!strokes.length||!editable();$('clear-stroke-selection').disabled=!strokes.length;
  $('selection-count').textContent=strokes.length+' selected';
 }
 $('selected-stroke-class').onchange=()=>{
  if(!editable()||!selectedStrokeIds.size||$('selected-stroke-class').value==='')return;const index=Number($('selected-stroke-class').value);
  if(!Number.isInteger(index)||index<0||index>=draft.classes.length||!draft.strokes.some(stroke=>selectedStrokeIds.has(stroke.id)&&stroke.class_index!==index))return;
  remember();draft.strokes=reclassStrokes(draft.strokes,selectedStrokeIds,index);classes();changed();requestDraw();
 };
 function clearSelection(){selectedStrokeIds.clear();selectionControls();requestDraw()}
 function deleteSelection(){if(!editable()||!selectedStrokeIds.size)return;remember();draft.strokes=deleteStrokes(draft.strokes,selectedStrokeIds);selectedStrokeIds.clear();classes();changed();requestDraw()}
 $('delete-strokes').onclick=deleteSelection;$('clear-stroke-selection').onclick=clearSelection;
 document.addEventListener('keydown',e=>{
  if($('editor').hidden||!e.target.closest('#editor')||e.target.closest('input,select,textarea,[contenteditable="true"]'))return;
  if((e.key==='Delete'||e.key==='Backspace')&&selectedStrokeIds.size){e.preventDefault();deleteSelection()}
  else if(e.key==='Escape'&&selectedStrokeIds.size){e.preventDefault();clearSelection()}
 });
 function classes(){
  $('classes').replaceChildren(...draft.classes.map((name,i)=>{const b=document.createElement('button');b.textContent=name+' · '+draft.strokes.filter(s=>s.class_index===i).length;b.style.setProperty('--class-color',colors[i%colors.length]);b.setAttribute('aria-pressed',String(i===selectedClass));b.disabled=!editable();b.onclick=()=>{selectedClass=i;classes()};return b}));
  $('stroke-count').textContent=draft.strokes.length+' editable strokes';$('undo').disabled=!editable()||!undo.length;$('redo').disabled=!editable()||!redo.length;selectionControls();
 }
 function controls(){
  if(!draft){$('undo').disabled=true;$('redo').disabled=true;selectionControls()}
  $('field-details').disabled=!sid;$('source-metadata').disabled=!detail;for(const id of ['checkpoint','train','add-class','rename-class','stroke-width','apply-preset'])$(id).disabled=!editable();
  $('remove-image').disabled=!sid||removingImage||!config.image_removal||Boolean(detail?.editing_in_fiji||detail?.decoding);
  $('remove-image').title=config.image_removal?'Keep original files, strokes and results. Restore through Removed images.':'Restart Workbench to enable image removal.';
  $('open-fiji').disabled=!editable()||Boolean(config.active);$('return-fiji').hidden=!detail?.editing_in_fiji;
  $('external-status').textContent=detail?.editing_in_fiji?'Fiji owns this edit session. Strokes are being recovered automatically.':detail?.decoding?'Importing editable strokes…':'';
  if(draft)classes();
  versionControls();modelUI?.render();
 }
 function fillSettings(){
  $('features').replaceChildren(...config.features.map(name=>{const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=name;input.checked=draft.settings.enabled_features.includes(name);input.onchange=changeSettings;label.append(input,document.createTextNode(name.replaceAll('_',' ')));return label}));
  for(const[key,value]of Object.entries(draft.settings)){const element=$(key);if(element){if(element.type==='checkbox')element.checked=value;else element.value=value}}
 }
 function changeSettings(){if(!editable())return;draft.settings.enabled_features=[...$('features').querySelectorAll('input:checked')].map(x=>x.value);for(const key of Object.keys(draft.settings)){const e=$(key);if(e)draft.settings[key]=e.type==='checkbox'?e.checked:Number(e.value)}changed()}
 for(const id of ['minimum_sigma','maximum_sigma','membrane_thickness','membrane_patch','trees','random_features','seed','class_balance'])$(id).onchange=changeSettings;
 for(const[key,preset]of Object.entries(trainingPresets)){const o=document.createElement('option');o.value=key;o.textContent=preset.label;$('training-preset').append(o)}$('training-preset').value='standard';
 $('training-preset').onchange=()=>{$('preset-description').textContent=trainingPresets[$('training-preset').value].description};$('training-preset').onchange();
 $('apply-preset').onclick=()=>{if(!editable())return;draft.settings=applyTrainingPreset(draft.settings,$('training-preset').value);fillSettings();changed()};
 function options(el,rows,value){el.replaceChildren(...rows.map(([id,label])=>{const o=document.createElement('option');o.value=id;o.textContent=label;return o}));if(rows.some(r=>r[0]===value))el.value=value}
 const groupName=study=>study.study_group||'Ungrouped',sampleName=study=>study.sample||'Unassigned',conditionName=study=>study.condition??study.field_label??'';
 function populate(){
  const project=$('project').value;
  options($('project'),[['','All projects'],...config.sources.map(source=>[source.id,source.name])],project);
  let studies=config.studies.filter(study=>!project||study.source.project_id===project||study.source.source_id===project);
  const choices=(id,all,values)=>options($(id),[['',all],...[...new Set(values)].filter(Boolean).sort().map(value=>[value,value])],$(id).value);
  choices('study-group','All studies',studies.map(groupName));if($('study-group').value)studies=studies.filter(study=>groupName(study)===$('study-group').value);
  choices('sample','All samples',studies.map(sampleName));if($('sample').value)studies=studies.filter(study=>sampleName(study)===$('sample').value);
  choices('condition','All conditions',studies.map(conditionName));if($('condition').value)studies=studies.filter(study=>conditionName(study)===$('condition').value);
  options($('study'),[['','Choose an image'],...studies.map(study=>[study.id,(config.image_status?.[study.id]?.training?.pending?'🟡T ':'' )+(config.image_status?.[study.id]?.training?.saved_classifier?'🟢T ':'')+study.name+(study.field_label&&study.field_label!==study.name?' · '+study.field_label:'')])],sid);
  options($('source-image'),sourceImages.map(image=>[image.id,image.relative_path||image.name||image.path]),$('source-image').value);
  const removed=removedImages();$('removed-images-open').hidden=!removed.length;$('removed-images-open').textContent='Removed images ('+removed.length+')…';
 }
 function removedImages(){const project=$('project').value;return(config.removed_images||[]).filter(image=>!project||image.source.project_id===project||image.source.source_id===project)}
 function renderRemovedImages(){
  const host=$('removed-images-list');host.replaceChildren();
  for(const image of removedImages()){
   const row=document.createElement('div');row.className='seg-removed-row';const text=document.createElement('span');text.textContent=image.name+' · '+groupName(image)+' · '+sampleName(image)+' · '+conditionName(image);
   const restore=document.createElement('button');restore.textContent='Restore';restore.setAttribute('aria-label','Restore '+image.name);restore.onclick=guarded(async()=>{restore.disabled=true;try{await restoreRemovedImage(image.id);renderRemovedImages()}finally{restore.disabled=false}});row.append(text,restore);host.append(row);
  }
  if(!host.children.length)host.textContent='No removed images in this project.';
 }
 async function restoreRemovedImage(id){await api('restore-image',{study:id});await refresh();if(lastRemovedImage===id){lastRemovedImage='';$('image-removal-notice').hidden=true}}
 $('removed-images-open').onclick=()=>{$('removed-images-error').textContent='';renderRemovedImages();$('removed-images-dialog').showModal()};
 $('dismiss-image-removal').onclick=()=>{$('image-removal-notice').hidden=true};
 $('undo-image-removal').onclick=guarded(async()=>{const id=lastRemovedImage;if(id){await restoreRemovedImage(id);await loadStudy(id)}});
 $('remove-image').onclick=guarded(async()=>{
  const id=sid,name=detail.study.name;removingImage=true;controls();
  try{await flush();await api('remove-image',{study:id});lastRemovedImage=id;$('field-dialog').close();await refresh();await loadStudy($('study').value||$('study').options[1]?.value||'');$('image-removal-message').textContent=name+' removed from study.';$('image-removal-notice').hidden=false}
  finally{removingImage=false;controls()}
 });
 async function loadSourceImages(){const epoch=++imageListEpoch,project=$('project').value;const data=await api('images',{project});if(epoch!==imageListEpoch||project!==$('project').value)return;sourceImages=data.images;populate()}
 async function initialiseProjects(){
  const response=await fetch('/api/config');projectConfig=await response.json();if(!response.ok)throw new Error(projectConfig.error||'Cannot read project settings');await WorkbenchWorkspace.configure(projectConfig);
  const folders=WorkbenchProjectTools.browser(projectApi);
  const saved=async data=>{projectConfig={...projectConfig,...data};await refresh();projectSettings.render();await loadSourceImages()};
  projectSettings=WorkbenchProjectTools.sources({api:projectApi,getConfig:()=>projectConfig,chooseFolder:target=>folders.choose(target),browseFolder:options=>folders.open(options),onRename:saved,onSave:saved});projectSettings.render();
  $('project-settings-open').onclick=()=>WorkbenchProjectTools.showSources($('seg-project-dialog'));
 }
 async function refresh(){
  const response=await fetch('/api/segmentation/status');if(!response.ok)throw new Error('Cannot connect to Workbench');
  config=await response.json();populate();modelUI?.render();
  const sig=JSON.stringify(config.jobs.map(j=>[j.id,j.state,j.stage,j.version,j.error]));
  if(sig!==lastJobs){lastJobs=sig;renderJobs();if(sid){const d=await getDetail(sid);if(d.study.id!==sid)return;const updated=d.study.versions.length!==detail?.study.versions.length;const external=detail?.editing_in_fiji||detail?.decoding;detail=d;if((external||updated)&&!dirty&&!saving){draft=d.draft;if(external){undo=[];redo=[]}fillSettings();requestDraw()}if(updated)renderVersions();controls()}}
 }
 async function getDetail(id){const r=await fetch('/api/segmentation/study?study='+encodeURIComponent(id));const d=await r.json();if(!r.ok)throw new Error(d.error);return d}
 async function loadStudy(id,preferredVersion){
  await flush();const generation=++loadGeneration;sid=id;const target=config.studies.find(s=>s.id===id);if(target){for(const [control,value]of[['study-group',groupName(target)],['sample',sampleName(target)],['condition',conditionName(target)]])if($(control).value&&$(control).value!==value)$(control).value='';}raw=null;draft=null;detail=null;selectedStrokeIds=new Set();drag=null;undo=[];redo=[];dirty=false;resetResult();options($('saved-version'),[]);comparisonEpoch++;viewer?.destroy();viewer=null;$('comparison').replaceChildren();populate();controls();
  if(!id){detail=null;$('classes').replaceChildren();renderVersions();$('study-info').textContent='';$('stroke-count').textContent='';saveStatus('Choose or import an image');requestDraw();return}
  const data=await getDetail(id);if(generation!==loadGeneration)return;detail=data;draft=data.draft;selectedClass=0;
  const image=new Image();image.src='/api/segmentation/image?study='+encodeURIComponent(id);await image.decode();if(generation!==loadGeneration)return;
  raw=image;fit();fillSettings();controls();renderVersions(preferredVersion);
  $('study-info').textContent=`${data.study.width} × ${data.study.height} px · ${data.study.calibration.pixel_width} ${data.study.calibration.unit}/px`;
  saveStatus('Strokes saved');localStorage.setItem('tem-segmentation-study',sid);
 }
 function selectedVersion(){return detail?.versions.find(v=>v.id===$('saved-version').value)}
 function versionControls(){
  const v=selectedVersion(),ready=Boolean(v&&raw);
  $('saved-version').disabled=!detail?.versions.length;
  $('restore-version').disabled=!ready||!editable();$('export-version').disabled=!ready;
  $('version-info').textContent=v?`${v.traces?.length||0} saved strokes · ${v.settings.trees} trees · σ ${v.settings.minimum_sigma}–${v.settings.maximum_sigma} · ${v.probabilities?'probabilities saved':v.model_training_status}`:'No saved history yet';
  $('version-info').title=v?.classifier?'Classifier: '+modelUI.name(v.model_ref||{image:sid,version:v.id}):'';
 }
 function renderVersions(preferredVersion){
  const versions=detail?.versions||[];
  options($('saved-version'),versions.slice().reverse().map(v=>[v.id,historyLabel(v)]),preferredVersion||versions.at(-1)?.id);versionControls();loadResult().catch(fail);
  const predicted=versions.filter(v=>v.probabilities),rows=predicted.map(v=>[v.id,historyLabel(v)]);
  options($('baseline'),rows,$('baseline').value||rows[0]?.[0]);options($('trial'),rows,$('trial').value||rows.at(-1)?.[0]);
  fillChannels();$('compare').disabled=!predicted.length;
 }
 $('saved-version').onchange=guarded(async()=>{versionControls();await loadResult()});
 $('restore-version').onclick=guarded(async()=>{const version=selectedVersion();if(!version)return;await flush();await api('restore',{study:sid,version:version.id});await loadStudy(sid,version.id)});
 $('export-version').onclick=guarded(()=>{const version=selectedVersion();if(version)return downloadUrl('/api/segmentation/checkpoint?'+new URLSearchParams({study:sid,version:version.id}),version.label.replace(/[^\w.-]/g,'_')+'.zip')});
 function resetResult(message=''){resultEpoch++;cancelAnimationFrame(resultFrame);resultFrame=0;resultData=null;resultCanvas=null;$('result-controls').hidden=true;$('result-loading').hidden=true;$('result-legend').replaceChildren();$('result-status').textContent=message;requestDraw()}
 async function loadResult(){
  const version=selectedVersion();resetResult(version&&!version.probabilities?'This history entry has no results. Use Apply classifier to create them.':'');
  if(!version?.probabilities)return;const epoch=resultEpoch,study=sid;$('result-loading').hidden=false;
  try{
   const data=await api('result',{study,version:version.id});
   const [labels,...channels]=await Promise.all([SegmentationViewer.pixels(data.labels),...data.channels.map(c=>SegmentationViewer.pixels(c.score))]);
   if(epoch!==resultEpoch||study!==sid)return;
   resultData={...data,labels:labels.gray,channels:data.channels.map((c,i)=>({...c,gray:channels[i].gray}))};
   resultCanvas=document.createElement('canvas');resultCanvas.width=raw.width;resultCanvas.height=raw.height;
   options($('result-phase'),[['all','All phases'],...data.classes.map((name,i)=>[String(i),name])],'all');$('show-result').checked=true;$('result-controls').hidden=false;phaseChanged();
  }catch(error){if(epoch===resultEpoch){$('result-status').textContent='Prediction overlay: '+error.message;throw error}}
  finally{if(epoch===resultEpoch)$('result-loading').hidden=true}
 }
 function phaseChanged(){
  if(!resultData)return;const phase=$('result-phase').value,all=phase==='all';$('result-cutoff-control').hidden=all;$('result-export').disabled=all;
  const key=sid+':'+resultData.id+':'+phase,cut=Number(resultCuts[key]??70);$('result-cutoff').value=$('result-cutoff-number').value=Number.isFinite(cut)?Math.max(0,Math.min(100,cut)):70;scheduleResult();
 }
 function setCutoff(value){if(!resultData)return;const cut=Math.max(0,Math.min(100,Math.round(Number(value)||0)));$('result-cutoff').value=$('result-cutoff-number').value=cut;resultCuts[sid+':'+resultData.id+':'+$('result-phase').value]=cut;try{localStorage.setItem('tem-segmentation-cutoffs',JSON.stringify(resultCuts))}catch{}scheduleResult()}
 function scheduleResult(){if(!resultFrame)resultFrame=requestAnimationFrame(()=>{resultFrame=0;paintResult()})}
 function paintResult(){
  if(!resultData||!resultCanvas)return;const phase=$('result-phase').value,index=phase==='all'?-1:Number(phase),cut=Number($('result-cutoff').value),palette=resultData.classes.map((_,i)=>colors[i%colors.length].slice(1).match(/../g).map(v=>parseInt(v,16)));
  const pixels=phaseOverlay(resultData.labels,index<0?null:resultData.channels[index].gray,index,cut,palette);resultCanvas.getContext('2d').putImageData(new ImageData(pixels,resultCanvas.width,resultCanvas.height),0,0);
  $('result-status').textContent=index<0?'Saved prediction: '+resultData.label+' · highest-probability phase at each pixel':'Saved prediction: '+resultData.label+' · '+resultData.classes[index]+' ≥ '+cut+'% · whole-field selected area '+SegmentationViewer.area(resultData.channels[index].hist,cut).toFixed(2)+'%';
  $('result-legend').replaceChildren(...resultData.classes.flatMap((name,i)=>{if(index>=0&&i!==index)return[];const item=document.createElement('span');item.className='seg-phase-key';item.style.setProperty('--phase-color',colors[i%colors.length]);item.textContent=name+(index<0?' · '+(100*resultData.class_counts[i]/resultData.labels.length).toFixed(2)+'%':'');return[item]}));requestDraw();
 }
 $('result-phase').onchange=phaseChanged;$('result-cutoff').oninput=()=>setCutoff($('result-cutoff').value);$('result-cutoff-number').oninput=()=>{if($('result-cutoff-number').value!=='')setCutoff($('result-cutoff-number').value)};$('result-opacity').oninput=$('show-result').onchange=requestDraw;
 $('result-export').onclick=guarded(()=>{if(!resultData||$('result-phase').value==='all')return;const channel=resultData.classes[Number($('result-phase').value)],cutoff=$('result-cutoff').value;return downloadUrl('/api/segmentation/export?'+new URLSearchParams({study:sid,version:resultData.id,channel,cutoff,kind:'tif'}),(detail.study.name+'_'+channel+'_P'+cutoff).replace(/[^\w.-]/g,'_')+'.tif')});
 function fillChannels(){const a=detail?.versions.find(v=>v.id===$('baseline').value),b=detail?.versions.find(v=>v.id===$('trial').value);options($('compare-class'),(a?.classes||[]).filter(c=>b?.classes.includes(c)).map(c=>[c,c]),$('compare-class').value)}
 $('baseline').onchange=fillChannels;$('trial').onchange=fillChannels;
 let previousActive=new Set(),progressNotice=null,noticeTimer=0,progressPinned=false;
 function progressDetails(open){$('fiji-progress-details').hidden=!open;$('fiji-progress-toggle').setAttribute('aria-expanded',String(open))}
 $('fiji-progress-toggle').onclick=()=>{progressPinned=!progressPinned;progressDetails(progressPinned)};
 $('fiji-progress').onmouseenter=()=>progressDetails(true);
 $('fiji-progress').onmouseleave=()=>{if(!progressPinned&&!$('fiji-progress').contains(document.activeElement))progressDetails(false)};
 $('fiji-progress').onfocusin=()=>progressDetails(true);
 $('fiji-progress').onfocusout=()=>queueMicrotask(()=>{if(!progressPinned&&!$('fiji-progress').matches(':hover')&&!$('fiji-progress').contains(document.activeElement))progressDetails(false)});
 $('fiji-progress').onkeydown=e=>{if(e.key==='Escape'){progressPinned=false;progressDetails(false)}};
 $('fiji-progress-dismiss').onclick=()=>{progressNotice=null;renderJobs()};
 function showJobHistory(){$('fiji-history').showModal()}
 $('fiji-history-open').onclick=$('fiji-progress-history').onclick=showJobHistory;
 function jobRow(job){
  const presentation=jobPresentation(job),row=document.createElement('div');row.className='seg-job';row.dataset.state=job.state;
  const title=document.createElement('strong');title.textContent=job.label;
  const state=document.createElement('span'),field=config.studies.find(study=>study.id===job.study);state.textContent=(field?(field.sample||field.name)+(field.field_label?' · '+field.field_label:'')+' · ':'')+(job.state==='queued'?'Waiting':job.state==='complete'?'Finished':job.state)+' · '+presentation.stage;row.append(title,state);
  if(presentation.busy){const spinner=document.createElement('span');spinner.className='fft-spinner';spinner.setAttribute('aria-hidden','true');row.append(spinner)}
  if(presentation.active){const cancel=document.createElement('button');cancel.textContent=job.action==='gui'?'Stop Fiji':'Cancel';cancel.onclick=guarded(async()=>{await api('cancel',{job:job.id});await refresh()});row.append(cancel)}
  if(presentation.active){const progress=document.createElement('progress');progress.max=1;if(presentation.value!==null)progress.value=presentation.value;progress.setAttribute('aria-label',job.label+' · '+presentation.stage);progress.setAttribute('aria-valuetext',job.state==='running'?'Working; Fiji has not reported a percentage':job.state);row.append(progress)}
  if(job.error){const error=document.createElement('pre');error.textContent=job.error;row.append(error)}return row;
 }
 function renderJobs(){
  const jobs=config.jobs.slice().sort((a,b)=>b.created_at-a.created_at),active=jobs.filter(job=>jobPresentation(job).active).sort((a,b)=>Number(a.state==='queued')-Number(b.state==='queued')||a.created_at-b.created_at);
  const finished=jobs.find(job=>previousActive.has(job.id)&&!jobPresentation(job).active);
  previousActive=new Set(active.map(job=>job.id));
  if(finished){progressNotice=finished;clearTimeout(noticeTimer);if(finished.state==='complete'||finished.state==='cancelled')noticeTimer=setTimeout(()=>{progressNotice=null;renderJobs()},6000)}
  const current=active[0]||progressNotice,dock=$('fiji-progress');dock.hidden=!current;
  $('fiji-history-open').textContent=active.length?'Fiji jobs · '+active.length+' active':'Fiji jobs';
  if(current){
   const presentation=jobPresentation(current),waiting=active.filter(job=>job.state==='queued').length;
   $('fiji-spinner').hidden=!presentation.busy;$('fiji-activity-label').textContent='Fiji · '+(current.state==='complete'?'Finished':presentation.stage);
   $('fiji-progress-name').textContent=current.label+(waiting?' · '+waiting+' waiting':'');
   const bar=$('fiji-progress-bar');if(presentation.value===null)bar.removeAttribute('value');else bar.value=presentation.value;bar.setAttribute('aria-valuetext',presentation.busy?'Working; Fiji has not reported a percentage':current.state);
   $('active-jobs').replaceChildren(...(active.length?active:[current]).map(jobRow));$('fiji-progress-dismiss').hidden=Boolean(active.length);
  }else{progressPinned=false;progressDetails(false)}
  const rows=[];
  for(const [title,items]of[['Active / waiting',active],['History',jobs.filter(job=>!jobPresentation(job).active)]]){if(!items.length)continue;const heading=document.createElement('h3');heading.textContent=title;rows.push(heading,...items.map(jobRow))}
  $('jobs').replaceChildren(...rows);if(!jobs.length)$('jobs').textContent='No Fiji jobs yet.';
 }
 function fit(){if(!raw)return;view={cx:raw.width/2,cy:raw.height/2,scale:Math.min(canvasWidth/raw.width,canvasHeight/raw.height),fit:true};requestDraw()}
 function minimumZoom(){return SegmentationViewer.minimumZoom(canvasWidth,canvasHeight,raw.width,raw.height)}
 function zoom(factor,anchor=[canvasWidth/2,canvasHeight/2]){if(!raw)return;Object.assign(view,SegmentationViewer.zoomAt(view,factor,anchor,canvasWidth,canvasHeight,minimumZoom()),{fit:false});requestDraw()}
 function requestDraw(){if(raw){Object.assign(view,SegmentationViewer.constrainView(view,canvasWidth,canvasHeight,raw.width,raw.height));SegmentationViewer.syncZoom(zoomPicker.select,view.scale,view.fit,minimumZoom());$('native').disabled=minimumZoom()>1}if(!frame)frame=requestAnimationFrame(draw)}
 function draw(){frame=0;const ctx=canvas.getContext('2d'),dpr=window.devicePixelRatio||1,w=Math.round(canvasWidth*dpr),h=Math.round(canvasHeight*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,canvasWidth,canvasHeight);if(!raw)return;ctx.translate(canvasWidth/2,canvasHeight/2);ctx.scale(view.scale,view.scale);ctx.translate(-view.cx,-view.cy);ctx.imageSmoothingEnabled=view.scale<1;ctx.drawImage(raw,0,0);if(resultCanvas&&$('show-result').checked&&!document.body.classList.contains('seg-focus')){ctx.save();ctx.globalAlpha=Number($('result-opacity').value)/100;ctx.drawImage(resultCanvas,0,0);ctx.restore()}if($('show-strokes').checked){for(const stroke of [...draft.strokes,...(drag?.stroke?[drag.stroke]:[])]){if(!stroke.points.length)continue;ctx.beginPath();ctx.strokeStyle=colors[stroke.class_index%colors.length];ctx.lineWidth=displayStrokeWidth(stroke.stroke_width,view.scale,Number(strokeVisibility.value));ctx.lineCap='round';ctx.lineJoin='round';ctx.moveTo(...stroke.points[0]);for(const point of stroke.points.slice(1))ctx.lineTo(...point);if(['rectangle','oval','polygon','freehand','traced','composite'].includes((stroke.roi_type||'').toLowerCase())){ctx.closePath();ctx.save();ctx.globalAlpha=.2;ctx.fillStyle=ctx.strokeStyle;ctx.fill();ctx.restore()}if(selectedStrokeIds.has(stroke.id)){ctx.save();const width=ctx.lineWidth;ctx.strokeStyle='#11161d';ctx.lineWidth=width+4/view.scale;ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=width+2/view.scale;ctx.stroke();ctx.restore()}ctx.stroke()}}$('canvas-status').textContent=Math.round(view.scale*100)+'% · '+(detail.editing_in_fiji?'Editing in Fiji':space||tool==='pan'?'Pan':tool==='erase'?'Erase entire stroke':tool==='select'?selectedStrokeIds.size+' selected · Shift-click to add/remove · Delete removes':draft.classes[selectedClass])}
 function point(e){const r=canvas.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]}
 function bounded(p){return[Math.max(0,Math.min(raw.width-1,p[0])),Math.max(0,Math.min(raw.height-1,p[1]))]}
 canvas.onpointerdown=e=>{if(!raw||e.button!==0&&e.button!==1)return;canvas.focus();const p=point(e),wp=worldPoint(...p,view,canvasWidth,canvasHeight);if(tool==='pan'||space||e.button===1){drag={last:p};canvas.setPointerCapture(e.pointerId);return}if(!editable())return;if(wp[0]<0||wp[1]<0||wp[0]>=raw.width||wp[1]>=raw.height)return;if(tool==='select'||tool==='erase'){const i=draft.strokes.findLastIndex(s=>hitStroke(wp,s,5/view.scale));if(tool==='select'){selectedStrokeIds=selectStrokes(selectedStrokeIds,i>=0?draft.strokes[i].id:null,e.shiftKey||e.metaKey||e.ctrlKey);selectionControls()}else if(i>=0){remember();draft.strokes.splice(i,1);classes();changed()}requestDraw();return}drag={scale:view.scale,stroke:{id:crypto.randomUUID(),class_index:selectedClass,stroke_width:Math.max(1,Math.min(128,Number($('stroke-width').value)||1)),roi_type:'Freeline',points:[bounded(wp)]}};canvas.setPointerCapture(e.pointerId);requestDraw()};
 canvas.onpointermove=e=>{if(!drag)return;const p=point(e);if(drag.last){view.fit=false;view.cx-=(p[0]-drag.last[0])/view.scale;view.cy-=(p[1]-drag.last[1])/view.scale;drag.last=p}else{const wp=bounded(worldPoint(...p,view,canvasWidth,canvasHeight)),last=drag.stroke.points.at(-1);if(Math.hypot(wp[0]-last[0],wp[1]-last[1])>=.5)drag.stroke.points.push(...strokeSegment(last,wp))}requestDraw()};
 canvas.onpointerup=e=>{if(!drag)return;canvas.onpointermove(e);if(drag.stroke&&validStroke(drag.stroke.points,drag.scale)){remember();draft.strokes.push(drag.stroke);classes();changed()}drag=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);requestDraw()};
 canvas.onpointercancel=()=>{drag=null;requestDraw()};
 canvas.addEventListener('wheel',e=>{if(!raw)return;e.preventDefault();if(drag?.stroke)return;const action=SegmentationViewer.wheelAction(e,navigation.value);if(action.zoom)zoom(Math.exp(-action.delta*.012),point(e));else{view.fit=false;view.cx+=action.dx/view.scale;view.cy+=action.dy/view.scale;requestDraw()}},{passive:false});
 canvas.onkeydown=e=>{if(e.code==='Space'){e.preventDefault();space=true;requestDraw()}if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?$('redo'):$('undo')).click()}};
 window.addEventListener('keyup',e=>{if(e.code==='Space'){space=false;requestDraw()}});window.addEventListener('blur',()=>{space=false;drag=null;requestDraw()});
 new ResizeObserver(entries=>{const r=entries[0].contentRect;if(!r.width||!r.height)return;canvasWidth=r.width;canvasHeight=r.height;if(view.fit&&raw)fit();else requestDraw()}).observe(canvas.parentElement);
 for(const b of document.querySelectorAll('[data-tool]'))b.onclick=()=>{tool=b.dataset.tool;if(tool!=='select'){selectedStrokeIds=new Set();selectionControls()}for(const x of document.querySelectorAll('[data-tool]'))x.setAttribute('aria-pressed',String(x===b));requestDraw()};
 $('fit').onclick=fit;$('native').onclick=()=>{view.scale=1;view.fit=false;requestDraw()};$('zoom-in').onclick=()=>zoom(1.5);$('zoom-out').onclick=()=>zoom(1/1.5);$('show-strokes').onchange=requestDraw;
 $('undo').onclick=()=>{if(!editable()||!undo.length)return;redo.push(editSnapshot());restoreEdit(undo.pop())};$('redo').onclick=()=>{if(!editable()||!redo.length)return;undo.push(editSnapshot());restoreEdit(redo.pop())};
 function fillClassManager(index=selectedClass){
  options($('manage-class'),draft.classes.map((name,i)=>[String(i),name]),String(index));classManagerSelection();$('add-managed-class').disabled=draft.classes.length>=16;
 }
 function classManagerSelection(){
  const index=Number($('manage-class').value),count=draft.strokes.filter(stroke=>stroke.class_index===index).length;
  $('class-name').value=draft.classes[index];$('class-stroke-count').textContent=count+' stroke'+(count===1?'':'s')+' in this class';
  options($('class-move-target'),draft.classes.flatMap((name,i)=>i===index?[]:[[String(i),name]]),$('class-move-target').value);
  $('remove-class').disabled=draft.classes.length<=2;$('class-minimum').hidden=draft.classes.length>2;$('class-move-label').hidden=$('class-remove-action').value==='delete';
 }
 function classEdit(action){$('class-error').textContent='';try{if(editable())action()}catch(error){$('class-error').textContent=error.message}}
 function className(value,except=-1){const name=value.trim();if(!name||name.length>80)throw new Error('Use a class name of 1–80 characters.');if(draft.classes.some((c,i)=>i!==except&&c===name))throw new Error('Class names must be unique.');return name}
 function openClasses(add=false){if(!editable())return;$('class-error').textContent='';$('new-class-name').value='';fillClassManager();$('class-dialog').showModal();if(add)$('new-class-name').focus()}
 $('add-class').onclick=()=>openClasses(true);$('rename-class').onclick=()=>openClasses();
 $('manage-class').onchange=classManagerSelection;$('class-remove-action').onchange=classManagerSelection;
 $('rename-managed-class').onclick=()=>classEdit(()=>{const index=Number($('manage-class').value),name=className($('class-name').value,index);if(name===draft.classes[index])return;remember();draft.classes[index]=name;classes();changed();requestDraw();fillClassManager(index)});
 $('add-managed-class').onclick=()=>classEdit(()=>{if(draft.classes.length>=16)throw new Error('Weka supports up to 16 classes here.');const name=className($('new-class-name').value);remember();draft.classes.push(name);selectedClass=draft.classes.length-1;$('new-class-name').value='';classes();changed();requestDraw();fillClassManager()});
 $('remove-class').onclick=()=>classEdit(()=>{const index=Number($('manage-class').value),target=$('class-remove-action').value==='move'?Number($('class-move-target').value):null,next=removeClass(draft.classes,draft.strokes,index,target);remember();draft.classes=next.classes;draft.strokes=next.strokes;selectedClass=selectedClass===index?Math.min(index,draft.classes.length-1):selectedClass>index?selectedClass-1:selectedClass;classes();changed();requestDraw();fillClassManager(selectedClass)});
 async function run(action){if(requireFiji())return;await flush();const version=draft.parent_version||detail.study.versions.at(-1);await api('run',{study:sid,action,version,settings:draft.settings,label:action==='train'?$('experiment-name').value||'Experiment '+(detail.versions.length+1):action==='checkpoint'?'Saved version '+(detail.versions.length+1):'Fiji edit session'});await refresh()}
 $('checkpoint').onclick=guarded(()=>run('checkpoint'));$('train').onclick=guarded(()=>modelUI.open());$('open-fiji').onclick=guarded(()=>run('gui'));$('return-fiji').onclick=guarded(()=>api('return'));
 $('study').onchange=guarded(()=>loadStudy($('study').value));for(const id of ['project','study-group','sample','condition'])$(id).onchange=guarded(async()=>{populate();await loadStudy($('study').value||$('study').options[1]?.value||'');if(id==='project')await loadSourceImages()});
 $('tab-edit').onclick=()=>{$('editor').hidden=false;$('comparison-panel').hidden=true;$('tab-edit').setAttribute('aria-pressed','true');$('tab-compare').setAttribute('aria-pressed','false');requestDraw()};
 $('tab-compare').onclick=()=>{$('editor').hidden=true;$('comparison-panel').hidden=false;$('tab-edit').setAttribute('aria-pressed','false');$('tab-compare').setAttribute('aria-pressed','true')};
 $('compare').onclick=guarded(async()=>{const selected=sid,epoch=++comparisonEpoch;const data=await api('compare',{study:selected,versions:[$('baseline').value,$('trial').value],channel:$('compare-class').value});if(sid!==selected||epoch!==comparisonEpoch)return;viewer?.destroy();const result=await SegmentationViewer.mount($('comparison'),data,()=>sid===selected&&epoch===comparisonEpoch);if(result)viewer=result});
 $('portable').onclick=guarded(async()=>{if(!viewer)throw new Error('Load a comparison first.');const [js,css]=await Promise.all([fetch('/segmentation-viewer.js').then(r=>r.text()),fetch('/segmentation.css').then(r=>r.text())]);const data=JSON.stringify(viewer.snapshot()).replace(/</g,'\\u003c');const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Segmentation comparison</title><style>'+css+'</style></head><body><main class="seg-main"><h1>Segmentation comparison</h1><div id="comparison"></div></main><script>'+js+'</script><script type="application/json" id="data">'+data+'</script><script>SegmentationViewer.mount(document.getElementById("comparison"),JSON.parse(document.getElementById("data").textContent));</script></body></html>';SegmentationViewer.download('Segmentation-comparison.html',new Blob([html],{type:'text/html'}))});
 async function downloadUrl(url,name){const r=await fetch(url);if(!r.ok)throw new Error((await r.json()).error);SegmentationViewer.download(name,await r.blob())}
 for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>$(b.dataset.close).close();
 let preparedSource=null,preparationEpoch=0,nativeFullscreen=false;
 function setDrawingFocus(value){document.body.classList.toggle('seg-focus',value);if(value){$('tab-edit').click();canvas.focus()}requestDraw()}
 $('fullscreen-draw').onclick=async()=>{setDrawingFocus(true);try{await $('editor').requestFullscreen();nativeFullscreen=true}catch{nativeFullscreen=false}};
 async function exitDrawingFocus(){setDrawingFocus(false);if(document.fullscreenElement)await document.exitFullscreen();nativeFullscreen=false}
 $('exit-fullscreen').onclick=exitDrawingFocus;
 document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&nativeFullscreen){nativeFullscreen=false;setDrawingFocus(false)}});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('seg-focus')&&!document.querySelector('dialog[open]')){e.preventDefault();e.stopImmediatePropagation();exitDrawingFocus()}},true);
 function resetPreparation(){preparationEpoch++;preparedSource=null;$('preparation-review').hidden=true;$('preparation-status').textContent='';$('create-study').disabled=false}
 async function prepareSource(){
  resetPreparation();if(!$('prepare-source').checked)return;const epoch=preparationEpoch,file=$('source-image').value;
  $('create-study').disabled=true;$('preparation-status').textContent='Reading image, footer and metadata…';
  try{const data=await api('prepare',{file_id:file});if(epoch!==preparationEpoch||file!==$('source-image').value)return;
   preparedSource=data;$('crop').value=data.roi.join(', ');$('preparation-image').src=data.preview;$('preparation-review').hidden=false;
   $('preparation-units').value=data.pixel_size_nm?'nm':'pixel';$('preparation-scale').value=data.pixel_size_nm||'';$('preparation-scale-label').hidden=!data.pixel_size_nm;
   $('preparation-summary').textContent=(data.inspection.footer_detected?'Footer detected; specimen crop suggested.':'No footer detected; full image suggested.')+' '+(data.calibration_basis||'No physical calibration found; use pixels or enter a scale.')+' Review the crop and calibration.';
   $('preparation-metadata').textContent=JSON.stringify(data.inspection,null,2);$('preparation-status').textContent='Prepared with the Figures inspection pipeline.';previewCrop();
  }catch(error){if(epoch===preparationEpoch)$('preparation-status').textContent=error.message}
  finally{if(epoch===preparationEpoch)$('create-study').disabled=false}
 }
 function previewCrop(){if(!preparedSource)return;const values=$('crop').value.trim()?$('crop').value.split(/[\s,]+/).map(Number):preparedSource.roi,[x,y,w,h]=values,source=preparedSource.inspection,box=$('preparation-crop');const valid=values.length===4&&values.every(Number.isFinite)&&x>=0&&y>=0&&w>=2&&h>=2&&x+w<=source.width&&y+h<=source.height;box.hidden=!valid;if(valid){box.style.left=100*x/source.width+'%';box.style.top=100*y/source.height+'%';box.style.width=100*w/source.width+'%';box.style.height=100*h/source.height+'%'}}
 $('prepare-source').onchange=prepareSource;$('source-image').onchange=()=>{if($('prepare-source').checked)prepareSource();else resetPreparation()};$('crop').oninput=previewCrop;
 $('preparation-units').onchange=()=>{$('preparation-scale-label').hidden=$('preparation-units').value==='pixel'};
 $('new-study').onclick=guarded(()=>imageImporter.open('batch'));
 $('browse-source-image').onclick=guarded(()=>imageImporter.open('single'));
 $('import-sample-folder').onclick=guarded(()=>imageImporter.open('folder'));
 $('import-session').onclick=()=>{if(requireFiji())return;$('import-study-group').value=$('study-group').value;$('import-condition').value=$('condition').value;$('import-sample').value=$('sample').value;samplePickers['import-sample'].refresh();$('import-dialog').showModal()};
 $('source-metadata').onclick=()=>{if(!detail)return;$('metadata-content').textContent=JSON.stringify({source:detail.study.source,calibration:detail.study.calibration,dimensions:[detail.study.width,detail.study.height]},null,2);$('metadata-dialog').showModal()};
 function requireFiji(){if(!config.runtime.setup_required)return false;$('setup-reason').textContent=config.runtime.available?'Fiji was found, but Trainable Weka Segmentation was not detected. Install or update that plugin in Fiji, then check again.':'Fiji is needed to train models and open its editor. Install Fiji to enable these actions; saved comparisons remain available.';$('setup-status').textContent='';$('setup-dialog').showModal();return true}
 $('setup-configure').onclick=()=>{$('setup-dialog').close();$('runtime-open').click()};
 $('setup-check').onclick=guarded(async()=>{await api('detect');await refresh();if(!config.runtime.setup_required)$('setup-dialog').close();else $('setup-status').textContent='Fiji with Trainable Weka Segmentation is still unavailable. Select its installed executable, or finish installation.'});
 $('field-details').onclick=()=>{if(!detail)return;$('field-error').textContent='';$('field-study-group').value=detail.study.study_group||'';$('field-condition').value=conditionName(detail.study);$('field-sample').value=detail.study.sample||'';samplePickers['field-sample'].refresh();$('field-label').value=detail.study.field_label||detail.study.name;$('field-dialog').showModal()};
 $('field-form').onsubmit=guarded(async e=>{e.preventDefault();await api('organize',{study:sid,study_group:$('field-study-group').value,sample:$('field-sample').value,condition:$('field-condition').value,field_label:$('field-label').value});$('field-dialog').close();await refresh();await loadStudy(sid)});
 $('runtime-open').onclick=()=>{for(const k of ['executable','memory_gb','threads'])$(k).value=config.runtime[k];$('runtime-info').textContent=config.runtime.weka_plugin||'Choose a Fiji installation with Trainable Weka Segmentation.';$('runtime-dialog').showModal()};
 $('runtime-form').onsubmit=guarded(async e=>{e.preventDefault();await api('configure',Object.fromEntries(['executable','memory_gb','threads'].map(k=>[k,$(k).value])));$('runtime-dialog').close();await refresh();requireFiji()});
 $('create-form').onsubmit=guarded(async e=>{e.preventDefault();const body={file_id:$('source-image').value,name:$('study-name').value,study_group:$('new-study-group').value,sample:$('new-sample').value,condition:$('new-condition').value,field_label:$('new-field').value,classes:$('new-classes').value.split(',').map(s=>s.trim())};if($('prepare-source').checked){if(!preparedSource)throw new Error('Prepare and review the source image first.');const unit=$('preparation-units').value,scale=unit==='pixel'?1:Number($('preparation-scale').value);if(!Number.isFinite(scale)||scale<=0)throw new Error('Enter a positive pixel size or choose uncalibrated pixels.');body.preparation_token=preparedSource.token;body.calibration={pixel_width:scale,pixel_height:scale,unit};body.calibration_basis=unit==='pixel'?'Uncalibrated pixels':scale===preparedSource.pixel_size_nm?preparedSource.calibration_basis:'User-reviewed pixel size';}if($('crop').value.trim()){body.roi=$('crop').value.split(/[\s,]+/).map(Number);if(body.roi.length!==4)throw new Error('Enter four crop coordinates.')}const s=await api('create',body);$('create-dialog').close();await refresh();await loadStudy(s.id)});
 $('import-form').onsubmit=guarded(async e=>{e.preventDefault();const s=await api('import',{path:$('import-path').value,study_group:$('import-study-group').value,sample:$('import-sample').value,condition:$('import-condition').value,field_label:$('import-field').value,probabilities:$('import-probabilities').value,project_id:$('project').value||null});$('import-dialog').close();await refresh();await loadStudy(s.id)});
 window.addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue=''}});
 imageImporter=SegmentationImport.mount({api,context:()=>({images:config.studies,project:$('project').value,study_group:$('study-group').value||detail?.study.study_group||'',condition:$('condition').value||'',sample:$('sample').value||detail?.study.sample||'',classes:draft?.classes}),onCatalog:data=>{sourceImages=data.images;populate()},onPick:async id=>{resetPreparation();$('crop').value='';if(!$('create-dialog').open){$('new-study-group').value=$('study-group').value||detail?.study.study_group||'';$('new-sample').value=$('sample').value;$('new-condition').value=$('condition').value;$('create-dialog').showModal()}samplePickers['new-sample'].refresh();$('source-image').value=id;$('prepare-source').checked=true;await prepareSource()},refresh,openImage:loadStudy,fail});
 modelUI=SegmentationModels.mount({state:()=>({config,sid,detail,draft,dirty}),flush,api,refresh,openImage:loadStudy,requireFiji,fail,settings:()=>{$('training-settings').showPopover()}});
 (async()=>{try{await refresh();await initialiseProjects();requireFiji();const last=localStorage.getItem('tem-segmentation-study');if(config.studies.length)await loadStudy(config.studies.some(s=>s.id===last)?last:config.studies[0].id);else {saveStatus('Choose or import an image');controls()}setInterval(()=>refresh().catch(fail),2000)}catch(e){fail(e)}})();
})();
