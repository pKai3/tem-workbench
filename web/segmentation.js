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
 function removedImageGroups(removed,active=[]){const groups=new Map();for(const image of removed){const key=image.membership_key||image.id;if(!groups.has(key))groups.set(key,{images:[],active:active.some(i=>(i.membership_key||i.id)===key)});groups.get(key).images.push(image)}return[...groups.values()].map(g=>({...g,images:g.images.sort((a,b)=>b.created_at-a.created_at)}))}
 function phaseOverlay(labels,scores,index,cutoff,palette){const out=new Uint8ClampedArray(labels.length*4);for(let i=0;i<labels.length;i++){if(index>=0&&scores[i]<cutoff)continue;const color=palette[index<0?labels[i]:index];out[i*4]=color[0];out[i*4+1]=color[1];out[i*4+2]=color[2];out[i*4+3]=255}return out}
 function isApplicationResult(v){return v.action==='predict'||Boolean(v.model_ref&&v.probabilities)}
 function historyKind(v){
  if(v.label?.startsWith('Imported')||v.imported_model_ref)return 'Imported session';
  if(isApplicationResult(v))return 'Result';
  const trained=v.action==='train'||!v.model_ref&&!['checkpoint','gui'].includes(v.action)&&(v.training_images?.length||v.model_training_status==='matches saved annotations and settings');
  if(trained)return 'Trained classifier';
  if(v.probabilities)return 'Saved session';
  return 'Saved strokes';
 }
 function historyLabel(v,kind=historyKind(v)){
  let name=v.label.replace(/^(?:Prediction\s*[·:]\s*)+/ig,'').replace(/ · saved classifiers · v(\d+)(?: \([^)]*\))? · .*/,' v$1').replace(/^(?:Saved version|Checkpoint)\s+(\d+)$/,'#$1');
  return kind+' · '+name;
 }
 const imageProject=image=>image.source?.project_id||image.source?.source_id||'';
 const groupName=image=>image.study_group||'Ungrouped';
 const studyKey=(project,name)=>JSON.stringify([project,name]);
 function studyChoices(images,workflows=[],sources=[],project=''){
  const records=new Map();
  for(const workflow of workflows)if(workflow.mode==='basic'&&(!project||workflow.project===project))records.set(studyKey(workflow.project,workflow.name),workflow);
  return [...records].map(([key,value])=>({...value,key,label:value.name+(value.imported?' · Imported':'')+(!project?' · '+(sources.find(s=>s.id===value.project)?.name||'Unassigned project'):'')})).sort((a,b)=>a.label.localeCompare(b.label));
 }
 function basicWorkspace(status){
  const workflows=(status.study_workflows||[]).filter(w=>w.mode==='basic'),keys=new Set(workflows.map(w=>studyKey(w.project,w.name)));
  const allowed=i=>keys.has(studyKey(imageProject(i),groupName(i)));
  return {...status,study_workflows:workflows,studies:(status.studies||[]).filter(allowed),removed_images:(status.removed_images||[]).filter(allowed),classifiers:(status.classifiers||[]).filter(f=>keys.has(studyKey(...(f.scope||[])))),deleted_studies:(status.deleted_studies||[]).filter(w=>w.mode==='basic')};
 }
 function fijiFailureNotice(jobs,dismissed){
  const failures=jobs.filter(job=>job.state==='failed'&&job.action!=='decode'&&!dismissed.has(job.id))
   .sort((a,b)=>(b.finished_at||b.created_at)-(a.finished_at||a.created_at));
  const job=failures[0];
  if(!job)return null;
  const invalidLauncher=/\[WinError 193\]/i.test(job.error||'');
  const title=job.action==='train'?'Fiji training failed':job.action==='predict'?'Fiji classifier application failed':'Fiji job failed';
  const message=invalidLauncher?'Windows could not launch Fiji. In Fiji settings, select the Windows Fiji .exe that opens successfully on this computer.':job.error||'Fiji stopped before completing this job.';
  return {job,title,message,settings:invalidLauncher?'executable':job.error_code==='out_of_memory'?'memory_gb':null};
 }
 if(typeof module==='object')module.exports={removedImageGroups,segmentDistance,hitStroke,worldPoint,strokeSegment,displayStrokeWidth,validStroke,selectStrokes,reclassStrokes,deleteStrokes,removeClass,trainingPresets,applyTrainingPreset,jobPresentation,fijiFailureNotice,phaseOverlay,historyKind,historyLabel,isApplicationResult,studyChoices,studyKey,basicWorkspace};
 if(typeof document==='undefined')return;
 const $=id=>document.getElementById(id),colors=['#ff7a8a','#f3c969','#91a7ff','#d694ed','#71c8ff','#e2e6ee'];
 if(!window.SegmentationBasic||!window.SegmentationImagePreview){$('save-status').textContent='Updated workspace needs restarting';$('error').textContent='Finish any Fiji jobs, restart TEM Workbench, then reload this page.';return}
 let config=null,sid='',detail=null,draft=null,raw=null,selectedClass=0,selectedStrokeIds=new Set(),tool='draw',space=false,drag=null;
 let view={cx:0,cy:0,scale:1,fit:true},undo=[],redo=[],dirty=false,editGeneration=0,saving=null,saveTimer=0,loadGeneration=0,pendingStudyId=null,refreshGeneration=0,frame=0,viewer=null,lastJobs='',comparisonEpoch=0;
 let resultEpoch=0,resultData=null,resultCanvas=null,resultFrame=0,maskPeeking=false,resultCuts={},resultPhases={};try{resultCuts=JSON.parse(localStorage.getItem('tem-segmentation-cutoffs')||'{}')||{}}catch{}
 let sourceImages=[],imageListEpoch=0,projectConfig=null,projectSettings=null,modelUI=null,basicUI=null,imageImporter=null,comparisonUI=null,outputUI=null;
 let lastRemovedImage='',removingImage=false,lastTrainingVersion='',lastResultVersion='',renameTarget=null,lastDeletedVersion=null,workspaceMode='import',pendingVersionAction=null;
 const samplePickers={};
 for(const [inputId,studyId] of [['field-sample','field-study-group'],['new-sample','new-study-group'],['import-sample','import-study-group']]){
  samplePickers[inputId]=SegmentationGrouping.mount($(inputId),()=>({images:config?.studies||[],project:inputId==='field-sample'?(detail?.study.source.project_id||detail?.study.source.source_id):sourceProject(),study:$(studyId).value}));
  $(studyId).addEventListener('input',()=>samplePickers[inputId].refresh());
 }
 const canvas=$('training-canvas');let canvasWidth=1,canvasHeight=1;
 const strokeVisibility=$('stroke-visibility');try{const saved=localStorage.getItem('tem-segmentation-stroke-visibility');if(['0','1','2','3','4'].includes(saved))strokeVisibility.value=saved}catch{}
 strokeVisibility.onchange=()=>{try{localStorage.setItem('tem-segmentation-stroke-visibility',strokeVisibility.value)}catch{}requestDraw()};
 const navigation=document.createElement('select'),navigationLabel=document.createElement('label');navigationLabel.textContent='Navigation';navigation.setAttribute('aria-label','Editor navigation');for(const mode of ['trackpad','mouse']){const option=document.createElement('option');option.value=mode;option.textContent=mode==='mouse'?'Mouse':'Trackpad';navigation.append(option)}navigation.value=SegmentationViewer.getNavigation();navigation.title='Trackpad: scroll pans, Shift-scroll zooms. Mouse: scroll zooms, Shift-scroll pans. Pinch always zooms.';navigation.onchange=()=>SegmentationViewer.setNavigation(navigation.value);window.addEventListener('segmentation-navigation',e=>{navigation.value=e.detail});navigationLabel.append(navigation);
 const zoomPicker=SegmentationViewer.zoomControl('Editor zoom',value=>{if(value==='fit')fit();else if(raw){view.scale=Number(value)/100;view.fit=false;requestDraw()}});$('fit').before(navigationLabel,zoomPicker.label);
 function fail(error){const text=error?.message||String(error);$('error').textContent=text;if($('create-dialog').open)$('preparation-status').textContent=text;if($('field-dialog').open)$('field-error').textContent=text;if($('removed-images-dialog').open)$('removed-images-error').textContent=text;if($('deleted-versions-dialog').open)$('deleted-version-error').textContent=text}
 async function projectApi(action,body={}){const response=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-TEM-Token':config.token},body:JSON.stringify(body)});const value=await response.json();if(!response.ok)throw new Error(value.error||'Request failed');return value}
 function clearError(){$('error').textContent=''}
 async function api(action,body={}){if(action==='output-summary'&&!config.guided_training)throw new Error('Restart Workbench after Fiji jobs finish to enable output summaries.');if(body.metadata_review&&!config.image_details)throw new Error('Restart Workbench to save image metadata and calibration.');if(body.model_ref?.follow_latest&&!config.following_classifiers)throw new Error('Restart Workbench to enable Follow latest assignments.');if(action==='run'&&['train','predict'].includes(body.action)&&!config.duplicate_run_guards)throw new Error('Restart Workbench after current Fiji jobs finish to enable duplicate-run protection.');const response=await fetch('/api/segmentation/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-TEM-Token':config.token},body:JSON.stringify(body)});const value=await response.json();if(!response.ok)throw new Error(value.error||'Request failed');return value}
 const guarded=fn=>async event=>{try{clearError();await fn(event)}catch(e){fail(e)}};
 const editable=()=>Boolean(pendingStudyId===null&&draft&&raw&&!detail.editing_in_fiji&&!detail.decoding);
 function saveStatus(text){$('save-status').textContent=text;$('save-status').dataset.dirty=String(dirty)}
 function changed(){dirty=true;editGeneration++;saveStatus('Saving…');modelUI?.render();basicUI?.render();clearTimeout(saveTimer);saveTimer=setTimeout(()=>flush().catch(fail),350)}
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
  if(workspaceMode!=='train'||$('editor').hidden||!e.target.closest('#editor')||e.target.closest('input,select,textarea,[contenteditable="true"]'))return;
  if((e.key==='Delete'||e.key==='Backspace')&&selectedStrokeIds.size){e.preventDefault();deleteSelection()}
  else if(e.key==='Escape'&&selectedStrokeIds.size){e.preventDefault();clearSelection()}
 });
 function classes(){
  $('classes').replaceChildren(...draft.classes.map((name,i)=>{const b=document.createElement('button');b.textContent=name+' · '+draft.strokes.filter(s=>s.class_index===i).length;b.style.setProperty('--class-color',colors[i%colors.length]);b.setAttribute('aria-pressed',String(i===selectedClass));b.disabled=!editable();b.onclick=()=>{selectedClass=i;classes()};return b}));
  $('stroke-count').textContent=draft.strokes.length+' editable strokes';$('undo').disabled=!editable()||!undo.length;$('redo').disabled=!editable()||!redo.length;selectionControls();
 }
 function controls(){
  if(!draft){$('undo').disabled=true;$('redo').disabled=true;selectionControls()}
  $('field-details').disabled=!sid;for(const id of ['checkpoint','train','add-class','rename-class','stroke-width','apply-preset'])$(id).disabled=!editable();
  $('remove-image').disabled=!sid||removingImage||!config.image_removal||Boolean(detail?.editing_in_fiji||detail?.decoding);
  $('remove-image').title=config.image_removal?'Keep original files, strokes and results. Restore through Removed images.':'Restart Workbench to enable image removal.';
  $('open-fiji').disabled=!editable()||!selectedVersion()||Boolean(config.active)||!config.saved_version_actions;$('return-fiji').hidden=!detail?.editing_in_fiji;
  $('external-status').textContent=detail?.editing_in_fiji?'Fiji owns this edit session. Strokes are being recovered automatically.':detail?.decoding?'Importing editable strokes…':'';
  if(draft)classes();
  versionControls();modelUI?.render();basicUI?.render();
 }
 function fillSettings(){
  $('features').replaceChildren(...config.features.map(name=>{const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=name;input.checked=draft.settings.enabled_features.includes(name);input.onchange=changeSettings;label.append(input,document.createTextNode(name.replaceAll('_',' ')));return label}));
  for(const[key,value]of Object.entries(draft.settings)){const element=$(key);if(element){if(element.type==='checkbox')element.checked=value;else element.value=value}}
 }
 function changeSettings(){if(!editable())return;draft.settings.enabled_features=[...$('features').querySelectorAll('input:checked')].map(x=>x.value);for(const key of Object.keys(draft.settings)){const e=$(key);if(e)draft.settings[key]=e.type==='checkbox'?e.checked:Number(e.value)}changed()}
 for(const id of ['minimum_sigma','maximum_sigma','membrane_thickness','membrane_patch','trees','random_features','seed','class_balance']){
  const input=$(id);input.onchange=changeSettings;
  if(input.type==='number')input.oninput=()=>{if(input.value!==''&&input.validity.valid)changeSettings()};
 }
 for(const[key,preset]of Object.entries(trainingPresets)){const o=document.createElement('option');o.value=key;o.textContent=preset.label;$('training-preset').append(o)}$('training-preset').value='standard';
 $('training-preset').onchange=()=>{$('preset-description').textContent=trainingPresets[$('training-preset').value].description};$('training-preset').onchange();
 $('apply-preset').onclick=()=>{if(!editable())return;draft.settings=applyTrainingPreset(draft.settings,$('training-preset').value);fillSettings();changed()};
 function options(el,rows,value){
  // Polling must not replace a native menu's options while it is being used.
  if(el.options.length!==rows.length||rows.some(([id,label],i)=>el.options[i].value!==String(id)||el.options[i].textContent!==String(label)))el.replaceChildren(...rows.map(([id,label])=>{const o=document.createElement('option');o.value=id;o.textContent=label;return o}));
  const selected=rows.some(r=>r[0]===value)?value:rows[0]?.[0]??'';if(el.value!==selected)el.value=selected;
 }
 const sampleName=study=>study.sample||'Unassigned',conditionName=study=>study.condition??study.field_label??'';
 function selectedStudy(){try{const [project,name]=JSON.parse($('study-group').value);return{project,name}}catch{return null}}
 function studyName(){return selectedStudy()?.name||''}
 function sourceProject(){return $('project').value||selectedStudy()?.project||''}
 function populate(){
  const project=$('project').value;
  options($('project'),[['','All projects'],...config.sources.map(source=>[source.id,source.name])],project);
  let studies=config.studies.filter(study=>!project||study.source.project_id===project||study.source.source_id===project);
  const choices=(id,all,values)=>options($(id),[['',all],...[...new Set(values)].filter(Boolean).sort().map(value=>[value,value])],$(id).value);
  const groups=studyChoices([...config.studies,...config.removed_images||[]],config.study_workflows,config.sources,project);
  options($('study-group'),groups.length?groups.map(g=>[g.key,g.label]):[['','No studies']],$('study-group').value);$('study-group').disabled=!groups.length;
  const selected=selectedStudy();studies=studies.filter(image=>selected&&imageProject(image)===selected.project&&groupName(image)===selected.name);
  if(currentWorkflow()?.mode==='basic')$('sample').value=$('condition').value='';
  choices('sample','All samples',studies.map(sampleName));if($('sample').value)studies=studies.filter(study=>sampleName(study)===$('sample').value);
  choices('condition','All conditions',studies.map(conditionName));if($('condition').value)studies=studies.filter(study=>conditionName(study)===$('condition').value);
  options($('study'),[['','Choose an image'],...studies.map(study=>[study.id,(SegmentationModels.trainingBadge(config.image_status?.[study.id]?.training)?.prefix||'')+study.name+(study.field_label&&study.field_label!==study.name?' · '+study.field_label:'')])],pendingStudyId??sid);
  options($('source-image'),sourceImages.map(image=>[image.id,image.relative_path||image.name||image.path]),$('source-image').value);
  renderBasic();
  const removed=removedImageGroups(removedImages(),config.studies);for(const id of ['removed-images-open','basic-removed-images-open']){$(id).hidden=!removed.length;$(id).textContent='Removed images ('+removed.length+')…'}
 }
 function removedImages(){const selected=selectedStudy();return(config.removed_images||[]).filter(image=>selected&&imageProject(image)===selected.project&&groupName(image)===selected.name)}
 function renderRemovedImages(){
  const host=$('removed-images-list');host.replaceChildren();
  for(const group of removedImageGroups(removedImages(),config.studies)){
   const image=group.images[0],row=document.createElement('div');row.className='seg-removed-row';const text=document.createElement('span');text.textContent=image.name+(group.images.length>1?' · '+group.images.length+' saved copies':'');row.append(text);
   let chosen=image.id;if(group.images.length>1){const picker=document.createElement('select');picker.setAttribute('aria-label','Saved copy of '+image.name);for(const copy of group.images){const option=document.createElement('option');option.value=copy.id;option.textContent=new Date(copy.created_at*1000).toLocaleString()+' · '+sampleName(copy)+' · '+conditionName(copy)+' · '+(copy.versions||[]).length+' results · '+copy.calibration.pixel_width+' '+copy.calibration.unit+'/px';picker.append(option)}picker.onchange=()=>chosen=picker.value;row.append(picker)}
   const restore=document.createElement('button');restore.textContent=group.active?'Already in study':'Restore';restore.disabled=group.active;restore.setAttribute('aria-label','Restore '+image.name);restore.onclick=guarded(async()=>{restore.disabled=true;try{await restoreRemovedImage(chosen);renderRemovedImages()}finally{restore.disabled=group.active}});row.append(restore);host.append(row);
  }
  if(!host.children.length)host.textContent='No removed images in this project.';
 }
 async function restoreRemovedImage(id){await api('restore-image',{study:id});await refresh();if(lastRemovedImage===id){lastRemovedImage='';$('image-removal-notice').hidden=true}}
 $('removed-images-open').onclick=$('basic-removed-images-open').onclick=()=>{$('removed-images-error').textContent='';renderRemovedImages();$('removed-images-dialog').showModal()};
 $('dismiss-image-removal').onclick=()=>{$('image-removal-notice').hidden=true};
 $('undo-image-removal').onclick=guarded(async()=>{const id=lastRemovedImage;if(id){await restoreRemovedImage(id);await loadStudy(id)}});
 async function removeImage(id){
  if(removingImage)return;const image=config.studies.find(i=>i.id===id);if(!image)return;const name=image.name;removingImage=true;controls();
  try{await flush();await api('remove-image',{study:id});lastRemovedImage=id;if(sid===id)$('field-dialog').close();await refresh();if(sid===id)await loadStudy($('study').value||$('study').options[1]?.value||'');$('image-removal-message').textContent=name+' removed from study.';$('image-removal-notice').hidden=false}
  finally{removingImage=false;controls()}
 }
 $('remove-image').onclick=guarded(()=>removeImage(sid));
 async function loadSourceImages(){const epoch=++imageListEpoch,project=sourceProject();const data=await api('images',{project});if(epoch!==imageListEpoch||project!==sourceProject())return;sourceImages=data.images;populate()}
 async function initialiseProjects(){
  const response=await fetch('/api/config');projectConfig=await response.json();if(!response.ok)throw new Error(projectConfig.error||'Cannot read project settings');await WorkbenchWorkspace.configure(projectConfig);
  const folders=WorkbenchProjectTools.browser(projectApi);
  const saved=async data=>{projectConfig={...projectConfig,...data};await refresh();projectSettings.render();await loadSourceImages()};
  projectSettings=WorkbenchProjectTools.sources({api:projectApi,getConfig:()=>projectConfig,chooseFolder:target=>folders.choose(target),browseFolder:options=>folders.open(options),onRename:saved,onSave:saved});projectSettings.render();
  $('project-settings-open').onclick=()=>WorkbenchProjectTools.showSources($('seg-project-dialog'));
 }
 async function refresh(){
  const refreshId=++refreshGeneration,selectionGeneration=loadGeneration;
  try{
   const response=await fetch('/api/segmentation/status');if(!response.ok)throw new Error('Cannot connect to Workbench');
   const status=basicWorkspace(await response.json());if(refreshId!==refreshGeneration)return;
   const modelsChanged=JSON.stringify(config?.classifiers)!==JSON.stringify(status.classifiers);
   config=status;outputUI?.render();for(const w of config.study_workflows||[])resultCuts={...w.review_cutoffs,...resultCuts};populate();modelUI?.render();
   if(modelsChanged&&currentWorkflow()?.mode==='basic'&&pendingStudyId===null&&detail?.study.id===sid)renderVersions();
   const sig=JSON.stringify(config.jobs.map(j=>[j.id,j.state,j.stage,j.version,j.error]));
   if(sig===lastJobs)return;
   renderJobs();if(pendingStudyId!==null)return;
   if(sid){
    const generation=loadGeneration,d=await getDetail(sid);
    if(refreshId!==refreshGeneration||generation!==loadGeneration||pendingStudyId!==null||d.study.id!==sid)return;
    const updated=d.study.versions.length!==detail?.study.versions.length,external=detail?.editing_in_fiji||detail?.decoding;detail=d;
    if((external||updated)&&!dirty&&!saving){draft=d.draft;if(external){undo=[];redo=[]}fillSettings();requestDraw()}
    if(updated)renderVersions();
    controls();
   }
   lastJobs=sig;
  }catch(error){if(refreshId===refreshGeneration&&selectionGeneration===loadGeneration)throw error}
 }
 async function getDetail(id){const r=await fetch('/api/segmentation/study?study='+encodeURIComponent(id));const d=await r.json();if(!r.ok)throw new Error(d.error);return d}
 async function loadStudy(id,preferredVersion){
  if(id&&!config.studies.some(image=>image.id===id))id='';
  // Claim the selection before saving: a newer click must supersede this request
  // even while both requests are waiting for the same draft to reach disk.
  const generation=++loadGeneration;pendingStudyId=id;controls();
  try{
  await flush();if(generation!==loadGeneration)return false;
  sid=id;lastTrainingVersion='';lastResultVersion='';const target=config.studies.find(s=>s.id===id);
  if(target){
   if($('project').value&&$('project').value!==imageProject(target))$('project').value=imageProject(target);
   populate();$('study-group').value=studyKey(imageProject(target),groupName(target));
   for(const [control,value]of[['sample',sampleName(target)],['condition',conditionName(target)]])if($(control).value&&$(control).value!==value)$(control).value='';
  }
  raw=null;draft=null;detail=null;selectedStrokeIds=new Set();drag=null;undo=[];redo=[];dirty=false;resetResult();options($('saved-version'),[]);options($('result-version'),[]);comparisonEpoch++;viewer?.destroy();viewer=null;$('comparison').replaceChildren();populate();controls();
  if(!id){detail=null;$('classes').replaceChildren();renderVersions();$('study-info').textContent='';$('stroke-count').textContent='';saveStatus('Choose or import an image');requestDraw();return true}
  saveStatus('Loading '+(target?.name||'image')+'…');$('study-info').textContent='';requestDraw();
  const data=await getDetail(id);if(generation!==loadGeneration)return false;detail=data;draft=data.draft;selectedClass=0;
  const image=new Image();image.src='/api/segmentation/image?study='+encodeURIComponent(id);await image.decode();if(generation!==loadGeneration)return false;
  pendingStudyId=null;
  raw=image;fit();fillSettings();controls();renderVersions(preferredVersion);
  $('study-info').textContent=`${data.study.width} × ${data.study.height} px · ${data.study.calibration.pixel_width} ${data.study.calibration.unit}/px`;
  saveStatus('Strokes saved');localStorage.setItem('tem-segmentation-study',sid);return true;
  }catch(error){if(generation!==loadGeneration)return false;saveStatus(dirty?'Save failed — click to retry':'Image could not be loaded');throw error}
  finally{if(generation===loadGeneration){pendingStudyId=null;controls()}}
 }
 function selectedResult(){return detail?.versions.find(v=>v.id===$('result-version').value)}
 function selectedVersion(){return detail?.versions.find(v=>v.id===$('saved-version').value)}
 function versionControls(){
  const v=selectedVersion(),ready=Boolean(v&&raw);
  $('saved-version').disabled=!detail?.versions.some(v=>!isApplicationResult(v));
  for(const id of ['rename-version','delete-version']){$(id).disabled=!ready||!config.version_management;$(id).title=config.version_management?'':'Restart Workbench to manage saved versions.'}
  $('rename-result').disabled=$('delete-result').disabled=!selectedResult()||!config.version_management;
  $('deleted-versions-open').hidden=!detail?.deleted_versions?.length;
  $('restore-version').disabled=!ready||!editable();$('export-version').disabled=!ready||!config.saved_version_actions;$('open-fiji').disabled=!ready||!editable()||Boolean(config.active)||!config.saved_version_actions;
  $('version-info').textContent=v?`${v.traces?.length||0} saved strokes · ${v.settings.trees} trees · σ ${v.settings.minimum_sigma}–${v.settings.maximum_sigma} · ${v.probabilities?'probabilities saved':v.model_training_status}`:'No saved history yet';
  $('version-info').title=v?.classifier?'Classifier: '+modelUI.name(v.model_ref||{image:sid,version:v.id}):'';
 }
 function renderVersions(preferredVersion){
  const versions=detail?.versions||[],training=versions.filter(v=>!isApplicationResult(v));
  let predicted=versions.filter(v=>v.probabilities);if(currentWorkflow()?.mode==='basic')predicted=SegmentationBasic.latestResults(predicted.map(v=>({...v,model_ref:v.model_ref||{image:sid,version:v.id}})),config.classifiers);
  if(workspaceMode==='train'){
   const model=currentWorkflow()?.mode==='basic'?basicUI?.activeModel():null;
   predicted=predicted.filter(v=>model?JSON.stringify(v.model_ref||{image:sid,version:v.id})===JSON.stringify(model.ref):(currentWorkflow()?.mode==='basic'?false:(config.image_status?.[sid]?.predictions||[]).some(p=>p.version===v.id&&(p.self_applied===true||p.model_ref?.image===sid))));
  }
  const newestTraining=training.at(-1)?.id,newestResult=predicted.at(-1)?.id;
  const selectedTraining=preferredVersion||(newestTraining!==lastTrainingVersion?newestTraining:$('saved-version').value);
  options($('saved-version'),training.slice().reverse().map(v=>[v.id,historyLabel(v)]),selectedTraining);lastTrainingVersion=newestTraining;
  const selectedOutput=preferredVersion&&predicted.some(v=>v.id===preferredVersion)?preferredVersion:newestResult!==lastResultVersion?newestResult:$('result-version').value;
  options($('result-version'),predicted.slice().reverse().map(v=>[v.id,historyLabel(v,'Result')]),selectedOutput);lastResultVersion=newestResult;
  versionControls();modelUI?.render();loadResult().catch(fail);
  comparisonUI?.render();if(workspaceMode==='compare')loadComparison().catch(fail);
 }
 $('saved-version').onchange=guarded(async()=>{const v=selectedVersion();if(v?.probabilities){$('result-version').value=v.id;await loadResult()}versionControls();modelUI.render()});
 $('result-version').onchange=guarded(async()=>{await loadResult();versionControls();modelUI.render()});
 function openRename(version){if(!version)return;renameTarget={image:sid,version:version.id};$('version-name').value=version.label;$('version-name-error').textContent='';$('rename-version-dialog').showModal()}
 $('rename-version').onclick=()=>openRename(selectedVersion());$('rename-result').onclick=()=>openRename(selectedResult());
 $('rename-version-form').onsubmit=async e=>{e.preventDefault();try{await api('rename-version',{study:renameTarget.image,version:renameTarget.version,label:$('version-name').value});$('rename-version-dialog').close();await reloadVersionHistory()}catch(e){$('version-name-error').textContent=e.message}};
 async function reloadVersionHistory(){const current=sid;await refresh();const d=await getDetail(current);if(sid!==current)return;detail=d;renderVersions()}
 async function deleteVersion(version){if(!version)return;await flush();const image=sid;await api('delete-version',{study:image,version:version.id});lastDeletedVersion={image,version:version.id};$('version-deletion-message').textContent='Deleted '+historyLabel(version);$('version-deletion-notice').hidden=false;await reloadVersionHistory()}
 $('delete-version').onclick=guarded(()=>deleteVersion(selectedVersion()));$('delete-result').onclick=guarded(()=>deleteVersion(selectedResult()));
 async function restoreDeletedVersion(image,version){await api('restore-deleted-version',{study:image,version});await reloadVersionHistory()}
 $('undo-version-deletion').onclick=guarded(async()=>{if(!lastDeletedVersion)return;await restoreDeletedVersion(lastDeletedVersion.image,lastDeletedVersion.version);$('version-deletion-notice').hidden=true;lastDeletedVersion=null});
 $('dismiss-version-deletion').onclick=()=>$('version-deletion-notice').hidden=true;
 function renderDeletedVersions(){const host=$('deleted-version-list');host.replaceChildren();for(const v of detail.deleted_versions||[]){const row=document.createElement('div');row.className='seg-removed-row';const label=document.createElement('span');label.textContent=v.label;const restore=document.createElement('button');restore.textContent='Restore';restore.onclick=guarded(async()=>{await restoreDeletedVersion(sid,v.id);renderDeletedVersions()});row.append(label,restore);host.append(row)}if(!host.children.length)host.textContent='No deleted entries.'}
 $('deleted-versions-open').onclick=()=>{renderDeletedVersions();$('deleted-versions-dialog').showModal()};
 $('restore-version').onclick=guarded(async()=>{const version=selectedVersion();if(!version)return;await flush();await api('restore',{study:sid,version:version.id});await loadStudy(sid,version.id)});
 $('export-version').onclick=guarded(()=>beginVersionAction('export'));
 function resetResult(message=''){setMaskPeek(false);$('result-chart-panel').hidden=true;resultEpoch++;cancelAnimationFrame(resultFrame);resultFrame=0;resultData=null;resultCanvas=null;$('result-controls').hidden=true;$('result-loading').hidden=true;$('result-legend').replaceChildren();$('result-status').textContent=message;requestDraw()}
 async function loadResult(){
  const version=selectedResult();resetResult(version?'':currentWorkflow()?.mode==='basic'?'No review from this training set yet. Train classifiers, then review the overlay here.':'No saved output yet. Train this image or apply a classifier.');
  if(!version?.probabilities)return;const epoch=resultEpoch,study=sid;$('result-loading').hidden=false;
  try{
   const data=await api('result',{study,version:version.id});
   const [labels,...channels]=await Promise.all([SegmentationViewer.pixels(data.labels),...data.channels.map(c=>SegmentationViewer.pixels(c.score))]);
   if(epoch!==resultEpoch||study!==sid)return;
   resultData={...data,labels:labels.gray,channels:data.channels.map((c,i)=>({...c,gray:channels[i].gray}))};
   resultCanvas=document.createElement('canvas');resultCanvas.width=raw.width;resultCanvas.height=raw.height;
   options($('result-phase'),[['all','All phases'],...data.classes.map((name,i)=>[String(i),name])],resultPhases[study]||'all');$('show-result').checked=true;$('result-controls').hidden=false;phaseChanged();
  }catch(error){if(epoch===resultEpoch){$('result-status').textContent='Prediction overlay: '+error.message;throw error}}
  finally{if(epoch===resultEpoch)$('result-loading').hidden=true}
 }
 function phaseChanged(){
  if(!resultData)return;const phase=$('result-phase').value,all=phase==='all';$('result-cutoff').disabled=$('result-cutoff-number').disabled=all;$('result-export').disabled=all;$('result-phase-hint').hidden=!all;resultPhases[sid]=phase;
  const key=sid+':'+resultData.id+':'+phase,cut=Number(resultCuts[key]??70);$('result-cutoff').value=$('result-cutoff-number').value=Number.isFinite(cut)?Math.max(0,Math.min(100,cut)):70;scheduleResult();
 }
 function setCutoff(value){if(!resultData)return;const cut=Math.max(0,Math.min(100,Math.round(Number(value)||0)));$('result-cutoff').value=$('result-cutoff-number').value=cut;resultCuts[sid+':'+resultData.id+':'+$('result-phase').value]=cut;try{localStorage.setItem('tem-segmentation-cutoffs',JSON.stringify(resultCuts))}catch{}scheduleResult()}
 function scheduleResult(){if(!resultFrame)resultFrame=requestAnimationFrame(()=>{resultFrame=0;paintResult()})}
 function paintResult(){
  if(!resultData||!resultCanvas)return;const phase=$('result-phase').value,index=phase==='all'?-1:Number(phase),cut=Number($('result-cutoff').value),palette=resultData.classes.map((_,i)=>colors[i%colors.length].slice(1).match(/../g).map(v=>parseInt(v,16)));
  const pixels=phaseOverlay(resultData.labels,index<0?null:resultData.channels[index].gray,index,cut,palette);resultCanvas.getContext('2d').putImageData(new ImageData(pixels,resultCanvas.width,resultCanvas.height),0,0);
  $('result-status').textContent=index<0?'Training review · '+classifierDisplayName(selectedResult()?.model_ref||{image:sid,version:resultData.id})+' · highest-probability phase at each pixel':'Training review · '+classifierDisplayName(selectedResult()?.model_ref||{image:sid,version:resultData.id})+' · '+resultData.classes[index]+' ≥ '+cut+'% · whole-field selected area '+SegmentationViewer.area(resultData.channels[index].hist,cut).toFixed(2)+'%';
  $('result-legend').replaceChildren(...resultData.classes.map((name,i)=>{const item=document.createElement('button');item.type='button';item.className='seg-phase-key';item.style.setProperty('--phase-color',colors[i%colors.length]);item.textContent=name+(index<0?' · '+(100*resultData.class_counts[i]/resultData.labels.length).toFixed(2)+'%':'');item.setAttribute('aria-pressed',String(i===index));item.title='Review '+name+' probability mask';item.onclick=()=>{$('result-phase').value=String(i);phaseChanged()};return item}));
  $('result-area').textContent=index<0?'':SegmentationViewer.area(resultData.channels[index].hist,cut).toFixed(2)+'% selected area';
  $('result-chart-panel').hidden=false;SegmentationViewer.renderCutoffChart($('result-chart'),resultData.channels.map((c,i)=>({...c,name:resultData.classes[i],color:colors[i%colors.length]})),index,cut);requestDraw();
 }
 function setMaskPeek(value){maskPeeking=Boolean(value&&workspaceMode==='train'&&resultData);$('result-peek').setAttribute('aria-pressed',String(maskPeeking));requestDraw()}
 $('result-peek').onpointerdown=e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);setMaskPeek(true)};
 $('result-peek').onpointerup=$('result-peek').onpointercancel=()=>setMaskPeek(false);
 $('result-peek').onkeydown=e=>{if(e.code==='Space'||e.key==='Enter'){e.preventDefault();setMaskPeek(true)}};
 $('result-peek').onkeyup=e=>{if(e.code==='Space'||e.key==='Enter'){e.preventDefault();setMaskPeek(false)}};
 document.addEventListener('keydown',e=>{if(e.code==='Space'&&workspaceMode==='train'&&resultData&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!document.querySelector('dialog[open]')&&!e.target.closest('input,select,textarea,button,a,[contenteditable="true"]')){e.preventDefault();setMaskPeek(true)}});
 $('result-phase').onchange=phaseChanged;$('result-cutoff').oninput=()=>setCutoff($('result-cutoff').value);$('result-cutoff-number').oninput=()=>{if($('result-cutoff-number').value!=='')setCutoff($('result-cutoff-number').value)};$('result-opacity').oninput=$('show-result').onchange=requestDraw;
 $('result-export').onclick=guarded(()=>{if(!resultData||$('result-phase').value==='all')return;const channel=resultData.classes[Number($('result-phase').value)],cutoff=$('result-cutoff').value;return downloadUrl('/api/segmentation/export?'+new URLSearchParams({study:sid,version:resultData.id,channel,cutoff,kind:'tif'}),(detail.study.name+'_'+channel+'_P'+cutoff).replace(/[^\w.-]/g,'_')+'.tif')});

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
 const failureDismissalsKey='tem-segmentation-dismissed-fiji-errors';
 let dismissedFailures=new Set(),shownFailure=null,shownFailureKey='';
 try{dismissedFailures=new Set(JSON.parse(sessionStorage.getItem(failureDismissalsKey)||'[]'))}catch{}
 $('fiji-failure-history').onclick=showJobHistory;
 $('fiji-failure-settings').onclick=()=>{
  if(!shownFailure?.settings)return;
  $('runtime-open').click();$(shownFailure.settings)?.focus();
 };
 $('fiji-failure-dismiss').onclick=()=>{
  for(const job of config.jobs)if(job.state==='failed')dismissedFailures.add(job.id);
  dismissedFailures=new Set([...dismissedFailures].slice(-100));
  try{sessionStorage.setItem(failureDismissalsKey,JSON.stringify([...dismissedFailures]))}catch{}
  $('fiji-history-open').focus();renderFijiFailure();
 };
 function renderFijiFailure(){
  shownFailure=fijiFailureNotice(config.jobs,dismissedFailures);
  const warning=$('fiji-failure');warning.hidden=!shownFailure;
  if(!shownFailure){shownFailureKey='';return}
  const {job,title,message,settings}=shownFailure;
  const image=config.studies.find(study=>study.id===job.study)?.name;
  const detail=[image,job.label].filter((value,index,values)=>value&&values.indexOf(value)===index).join(' · ');
  const key=JSON.stringify([job.id,title,detail,message,settings]);if(key===shownFailureKey)return;shownFailureKey=key;
  $('fiji-failure-title').textContent=title;
  $('fiji-failure-message').textContent=(detail?detail+': ':'')+message;
  const button=$('fiji-failure-settings');button.hidden=!settings;
  button.textContent=settings==='memory_gb'?'Fiji RAM settings':'Fiji settings';
 }
 function jobRow(job){
  const presentation=jobPresentation(job),row=document.createElement('div');row.className='seg-job';row.dataset.state=job.state;
  const field=config.studies.find(study=>study.id===job.study),title=document.createElement('strong');title.textContent=field?.name||job.label;
  const state=document.createElement('span');state.className='seg-job-detail';const classifier=job.model_ref?modelUI?.name(job.model_ref):null;state.textContent=(classifier?'Classifier: '+classifier:job.label)+' · '+(job.state==='queued'?'Waiting':job.state==='complete'?'Finished':job.state)+' · '+presentation.stage;row.append(title,state);const notice=modelUI?.versionNotice(job.model_ref);if(notice){const warning=document.createElement('span');warning.className='seg-model-warning';warning.textContent=notice;row.append(warning)}
  if(presentation.busy){const spinner=document.createElement('span');spinner.className='fft-spinner';spinner.setAttribute('aria-hidden','true');row.append(spinner)}
  if(presentation.active){const cancel=document.createElement('button');cancel.textContent=job.action==='gui'?'Stop Fiji':'Cancel';cancel.onclick=guarded(async()=>{await api('cancel',{job:job.id});await refresh()});row.append(cancel)}
  if(presentation.active){const progress=document.createElement('progress');progress.max=1;if(presentation.value!==null)progress.value=presentation.value;progress.setAttribute('aria-label',job.label+' · '+presentation.stage);progress.setAttribute('aria-valuetext',job.state==='running'?'Working; Fiji has not reported a percentage':job.state);row.append(progress)}
  if(job.error){const error=document.createElement('pre');error.textContent=job.error;row.append(error)}
  if(job.error_code==='out_of_memory'){const settings=document.createElement('button');settings.textContent='Fiji RAM settings…';settings.onclick=()=>{if($('fiji-history').open)$('fiji-history').close();progressPinned=false;progressDetails(false);$('runtime-open').click();$('memory_gb').focus()};row.append(settings)}return row;
 }
 function renderJobs(){
  renderFijiFailure();
  const jobs=config.jobs.slice().sort((a,b)=>b.created_at-a.created_at),active=jobs.filter(job=>jobPresentation(job).active).sort((a,b)=>Number(a.state==='queued')-Number(b.state==='queued')||a.created_at-b.created_at);
  const finished=jobs.find(job=>previousActive.has(job.id)&&!jobPresentation(job).active);
  previousActive=new Set(active.map(job=>job.id));
  if(finished){progressNotice=finished;clearTimeout(noticeTimer);if(finished.state==='complete'||finished.state==='cancelled')noticeTimer=setTimeout(()=>{progressNotice=null;renderJobs()},6000)}
  const current=active[0]||progressNotice,dock=$('fiji-progress');dock.hidden=!current;
  $('fiji-history-open').textContent=active.length?'Fiji jobs · '+active.length+' active':'Fiji jobs';
  if(current){
   const presentation=jobPresentation(current),waiting=active.filter(job=>job.state==='queued').length;
   $('fiji-spinner').hidden=!presentation.busy;$('fiji-activity-label').textContent='Fiji · '+(current.state==='complete'?'Finished':presentation.stage);
   const modelNotice=modelUI?.versionNotice(current.model_ref);$('fiji-progress-name').textContent=(config.studies.find(image=>image.id===current.study)?.name||current.label)+(modelNotice?' · '+modelNotice:'')+(waiting?' · '+waiting+' waiting':'');$('fiji-progress-name').classList.toggle('seg-model-warning',Boolean(modelNotice));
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
 function draw(){frame=0;const ctx=canvas.getContext('2d'),dpr=window.devicePixelRatio||1,w=Math.round(canvasWidth*dpr),h=Math.round(canvasHeight*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,canvasWidth,canvasHeight);if(!raw)return;ctx.translate(canvasWidth/2,canvasHeight/2);ctx.scale(view.scale,view.scale);ctx.translate(-view.cx,-view.cy);ctx.imageSmoothingEnabled=view.scale<1;ctx.drawImage(raw,0,0);if(workspaceMode==='train'&&resultCanvas&&!maskPeeking&&$('show-result').checked){ctx.save();ctx.globalAlpha=Number($('result-opacity').value)/100;ctx.drawImage(resultCanvas,0,0);ctx.restore()}if(workspaceMode==='train'&&$('show-strokes').checked){for(const stroke of [...draft.strokes,...(drag?.stroke?[drag.stroke]:[])]){if(!stroke.points.length)continue;ctx.beginPath();ctx.strokeStyle=colors[stroke.class_index%colors.length];ctx.lineWidth=displayStrokeWidth(stroke.stroke_width,view.scale,Number(strokeVisibility.value));ctx.lineCap='round';ctx.lineJoin='round';ctx.moveTo(...stroke.points[0]);for(const point of stroke.points.slice(1))ctx.lineTo(...point);if(['rectangle','oval','polygon','freehand','traced','composite'].includes((stroke.roi_type||'').toLowerCase())){ctx.closePath();ctx.save();ctx.globalAlpha=.2;ctx.fillStyle=ctx.strokeStyle;ctx.fill();ctx.restore()}if(selectedStrokeIds.has(stroke.id)){ctx.save();const width=ctx.lineWidth;ctx.strokeStyle='#11161d';ctx.lineWidth=width+4/view.scale;ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=width+2/view.scale;ctx.stroke();ctx.restore()}ctx.stroke()}}$('canvas-status').textContent=Math.round(view.scale*100)+'% · '+(workspaceMode==='output'?(maskPeeking?'Original · release Space to restore mask':'Output · hold Space for original'):maskPeeking?'Original · release Space to restore mask':detail.editing_in_fiji?'Editing in Fiji':space||tool==='pan'?'Pan':tool==='erase'?'Erase entire stroke':tool==='select'?selectedStrokeIds.size+' selected · Shift-click to add/remove · Delete removes':draft.classes[selectedClass])}
 function point(e){const r=canvas.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]}
 function bounded(p){return[Math.max(0,Math.min(raw.width-1,p[0])),Math.max(0,Math.min(raw.height-1,p[1]))]}
 canvas.onpointerdown=e=>{if(!raw||e.button!==0&&e.button!==1)return;canvas.focus();const p=point(e),wp=worldPoint(...p,view,canvasWidth,canvasHeight);if(workspaceMode==='output'||tool==='pan'||space||e.button===1){drag={last:p};canvas.setPointerCapture(e.pointerId);return}if(!editable())return;if(wp[0]<0||wp[1]<0||wp[0]>=raw.width||wp[1]>=raw.height)return;if(tool==='select'||tool==='erase'){const i=draft.strokes.findLastIndex(s=>hitStroke(wp,s,5/view.scale));if(tool==='select'){selectedStrokeIds=selectStrokes(selectedStrokeIds,i>=0?draft.strokes[i].id:null,e.shiftKey||e.metaKey||e.ctrlKey);selectionControls()}else if(i>=0){remember();draft.strokes.splice(i,1);classes();changed()}requestDraw();return}drag={scale:view.scale,stroke:{id:crypto.randomUUID(),class_index:selectedClass,stroke_width:Math.max(1,Math.min(128,Number($('stroke-width').value)||1)),roi_type:'Freeline',points:[bounded(wp)]}};canvas.setPointerCapture(e.pointerId);requestDraw()};
 canvas.onpointermove=e=>{if(!drag)return;const p=point(e);if(drag.last){view.fit=false;view.cx-=(p[0]-drag.last[0])/view.scale;view.cy-=(p[1]-drag.last[1])/view.scale;drag.last=p}else{const wp=bounded(worldPoint(...p,view,canvasWidth,canvasHeight)),last=drag.stroke.points.at(-1);if(Math.hypot(wp[0]-last[0],wp[1]-last[1])>=.5)drag.stroke.points.push(...strokeSegment(last,wp))}requestDraw()};
 canvas.onpointerup=e=>{if(!drag)return;canvas.onpointermove(e);if(drag.stroke&&validStroke(drag.stroke.points,drag.scale)){remember();draft.strokes.push(drag.stroke);classes();changed()}drag=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);requestDraw()};
 canvas.onpointercancel=()=>{drag=null;requestDraw()};
 canvas.addEventListener('wheel',e=>{if(!raw)return;e.preventDefault();if(drag?.stroke)return;const action=SegmentationViewer.wheelAction(e,navigation.value);if(action.zoom)zoom(Math.exp(-action.delta*.012),point(e));else{view.fit=false;view.cx+=action.dx/view.scale;view.cy+=action.dy/view.scale;requestDraw()}},{passive:false});
 canvas.onkeydown=e=>{if(e.code==='Space'&&workspaceMode==='train'){e.preventDefault();space=true;setMaskPeek(true)}if(workspaceMode==='train'&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?$('redo'):$('undo')).click()}};
 window.addEventListener('keyup',e=>{if(e.code==='Space'){space=false;setMaskPeek(false)}});window.addEventListener('blur',()=>{space=false;drag=null;setMaskPeek(false)});
 new ResizeObserver(entries=>{const r=entries[0].contentRect;if(!r.width||!r.height)return;canvasWidth=r.width;canvasHeight=r.height;if(view.fit&&raw)fit();else requestDraw()}).observe(canvas.parentElement);
 for(const b of document.querySelectorAll('[data-tool]'))b.onclick=()=>{tool=b.dataset.tool;if(tool!=='select'){selectedStrokeIds=new Set();selectionControls()}for(const x of document.querySelectorAll('[data-tool]'))x.setAttribute('aria-pressed',String(x===b));requestDraw()};
 $('fit').onclick=fit;$('native').onclick=()=>{view.scale=1;view.fit=false;requestDraw()};$('zoom-in').onclick=()=>zoom(1.5);$('zoom-out').onclick=()=>zoom(1/1.5);$('show-strokes').onchange=requestDraw;
 $('undo').onclick=()=>{if(!editable()||!undo.length)return;redo.push(editSnapshot());restoreEdit(undo.pop())};$('redo').onclick=()=>{if(!editable()||!redo.length)return;undo.push(editSnapshot());restoreEdit(redo.pop())};
 let savingClasses=false;
 function commitClassNames(){
  const inputs=[...$('class-table-body').querySelectorAll('input')],names=inputs.map(input=>input.value.trim());
  for(const [index,name]of names.entries()){
   if(!name||name.length>80){inputs[index].focus();throw new Error('Use a class name of 1–80 characters.')}
   if(names.indexOf(name)!==index){inputs[index].focus();throw new Error('Class names must be unique.')}
  }
  if(JSON.stringify(names)===JSON.stringify(draft.classes))return;
  if(!editable())throw new Error('Finish editing in Fiji before changing class names.');
  remember();draft.classes=names;classes();changed();requestDraw();
 }
 async function closeClasses(){
  if(savingClasses)return;
  $('class-error').textContent='';let controls=[];
  try{
   commitClassNames();savingClasses=true;controls=[...$('class-dialog').querySelectorAll('button,input,select')].map(control=>[control,control.disabled]);for(const [control]of controls)control.disabled=true;
   $('class-progress').textContent='Saving classes…';await flush();$('class-dialog').close();
  }catch(error){$('class-error').textContent=error.message}
  finally{savingClasses=false;for(const [control,disabled]of controls)control.disabled=disabled;$('class-progress').textContent=''}
 }
 $('class-dialog').addEventListener('cancel',event=>{event.preventDefault();closeClasses()});
 function fillClassManager(){
  const body=$('class-table-body');body.replaceChildren();
  draft.classes.forEach((name,index)=>{
   const row=document.createElement('tr'),swatch=document.createElement('span'),nameCell=document.createElement('td'),countCell=document.createElement('td'),removeCell=document.createElement('td'),actions=document.createElement('td');
   swatch.className='seg-class-swatch';swatch.style.background=colors[index%colors.length];swatch.setAttribute('aria-hidden','true');
   const input=document.createElement('input');input.value=name;input.maxLength=80;input.setAttribute('aria-label','Name for '+name);
   const rename=document.createElement('button');rename.textContent='Rename';rename.onclick=()=>classEdit(fillClassManager);
   input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();rename.click()}};
   const nameControls=document.createElement('div');nameControls.className='seg-class-name';nameControls.append(swatch,input,rename);nameCell.append(nameControls);
   const count=draft.strokes.filter(stroke=>stroke.class_index===index).length;countCell.textContent=String(count);
   const target=document.createElement('select');target.setAttribute('aria-label','Strokes when removing '+name);options(target,[['','Choose destination…'],...draft.classes.flatMap((n,i)=>i===index?[]:[[String(i),'Move to '+n]]),['delete','Delete strokes']],'');
   const remove=document.createElement('button');remove.textContent='Remove';remove.setAttribute('aria-label','Remove '+name);remove.disabled=draft.classes.length<=2||count>0;target.onchange=()=>{remove.disabled=draft.classes.length<=2||!target.value};
   if(count)removeCell.append(target);else removeCell.textContent='No strokes';
   remove.onclick=()=>classEdit(()=>{const destination=count&&target.value!=='delete'?Number(target.value):null,next=removeClass(draft.classes,draft.strokes,index,destination);remember();draft.classes=next.classes;draft.strokes=next.strokes;selectedClass=selectedClass===index?Math.min(index,draft.classes.length-1):selectedClass>index?selectedClass-1:selectedClass;classes();changed();requestDraw();fillClassManager()});
   actions.append(remove);row.append(nameCell,countCell,removeCell,actions);body.append(row);
  });
  $('add-managed-class').disabled=draft.classes.length>=16;$('class-minimum').hidden=draft.classes.length>2;
 }
 function classEdit(action){if(savingClasses)return;$('class-error').textContent='';try{if(editable()){commitClassNames();action()}}catch(error){$('class-error').textContent=error.message}}
 function className(value,except=-1){const name=value.trim();if(!name||name.length>80)throw new Error('Use a class name of 1–80 characters.');if(draft.classes.some((c,i)=>i!==except&&c===name))throw new Error('Class names must be unique.');return name}
 function openClasses(add=false){if(!editable())return;$('class-error').textContent='';$('new-class-name').value='';fillClassManager();$('class-dialog').showModal();if(add)$('new-class-name').focus()}
 $('add-class').onclick=()=>openClasses(true);$('rename-class').onclick=()=>openClasses();
 $('add-managed-class').onclick=()=>classEdit(()=>{if(draft.classes.length>=16)throw new Error('Weka supports up to 16 classes here.');const name=className($('new-class-name').value);remember();draft.classes.push(name);selectedClass=draft.classes.length-1;$('new-class-name').value='';classes();changed();requestDraw();fillClassManager()});
 async function run(action){if(requireFiji())return;await flush();const version=detail.study.versions.includes(draft.parent_version)?draft.parent_version:detail.study.versions.at(-1);const job=await api('run',{study:sid,action,version,settings:draft.settings,label:$('experiment-name').value.trim()||'Saved version '+(detail.versions.length+1)});await refresh();return job}
 async function waitForJob(job){
  while(!['complete','failed','cancelled','interrupted'].includes(job.state)){
   await new Promise(resolve=>setTimeout(resolve,700));const response=await fetch('/api/segmentation/status');if(!response.ok)throw new Error('Cannot read Fiji progress.');const status=await response.json();job=status.jobs.find(j=>j.id===job.id);if(!job)throw new Error('Fiji job is no longer available.');$('version-action-progress').textContent=job.stage||job.state;
  }
  if(job.state!=='complete')throw new Error(job.error||'Fiji job '+job.state+'.');return job;
 }
 async function performVersionAction(action,image,version){
  if(action==='export')return downloadUrl('/api/segmentation/checkpoint?'+new URLSearchParams({study:image,version:version.id}),version.label.replace(/[^\w.-]/g,'_')+'.zip');
  await api('run',{study:image,action:'gui',version:version.id,use_saved_version:true,label:'Fiji · '+version.label});await refresh();
 }
 async function beginVersionAction(action){
  const version=selectedVersion();if(!version)return;if(action==='gui'&&requireFiji())return;await flush();
  const check=await api('version-draft-state',{study:sid,version:version.id});
  if(check.matches)return performVersionAction(action,sid,version);
  pendingVersionAction={action,image:sid,version};$('version-action-error').textContent='';$('version-action-progress').textContent='';
  $('version-action-description').textContent='Your working strokes or settings differ from “'+version.label+'”. Save them as a new version, or discard them and '+(action==='export'?'export':'open in Fiji')+' the selected version.';
  $('version-action-dialog').showModal();
 }
 async function continueVersionAction(save){
  const pending=pendingVersionAction;if(!pending)return;
  for(const id of ['version-action-save','version-action-discard','version-action-cancel'])$(id).disabled=true;
  try{
   let version=pending.version;
   if(save){if(requireFiji())throw new Error('Configure Fiji to save a version.');$('version-action-progress').textContent='Saving version…';const job=await waitForJob(await run('checkpoint'));await reloadVersionHistory();version=detail.versions.find(v=>v.id===job.version)||detail.versions.find(v=>v.id===config.jobs.find(j=>j.id===job.id)?.version);if(!version)throw new Error('Saved version could not be loaded.');$('saved-version').value=version.id;versionControls()}
   else{let restored=await api('restore',{study:pending.image,version:version.id});if(restored.action==='decode')await waitForJob(restored);await loadStudy(pending.image,version.id)}
   await performVersionAction(pending.action,pending.image,version);$('version-action-dialog').close();pendingVersionAction=null;
  }catch(error){$('version-action-error').textContent=error.message}
  finally{for(const id of ['version-action-save','version-action-discard','version-action-cancel'])$(id).disabled=false;$('version-action-progress').textContent=''}
 }
 $('version-action-save').onclick=()=>continueVersionAction(true);$('version-action-discard').onclick=()=>continueVersionAction(false);$('version-action-cancel').onclick=()=>{$('version-action-dialog').close();pendingVersionAction=null};
 $('version-action-dialog').addEventListener('cancel',e=>{if($('version-action-cancel').disabled)e.preventDefault();else pendingVersionAction=null});
 $('checkpoint').onclick=guarded(()=>run('checkpoint'));$('train').onclick=guarded(()=>basicUI.trainCurrent());$('open-fiji').onclick=guarded(()=>beginVersionAction('gui'));$('return-fiji').onclick=guarded(()=>api('return'));
 $('study').onchange=guarded(()=>loadStudy($('study').value));for(const id of ['project','study-group','sample','condition'])$(id).onchange=guarded(async()=>{if(id==='project'||id==='study-group'){modelUI.closeInline();$('prediction-notice').hidden=true}populate();const loaded=await loadStudy($('study').value||$('study').options[1]?.value||'');if(loaded&&(id==='project'||id==='study-group')){setMode('import');await loadSourceImages()}});
 function setMode(mode){
  workspaceMode=mode;canvas.setAttribute('aria-label',mode==='train'?'Training image. Hold Space to pan. Shift-click selects multiple strokes. Delete removes selected strokes.':'Output image. Hold Space to show the original; release to restore the mask.');setMaskPeek(false);document.body.dataset.segmentationMode=mode;
  $('editor').hidden=mode!=='train';$('comparison-panel').hidden=mode!=='compare';
  for(const [id,value]of[['tab-import','import'],['tab-prepare','prepare'],['tab-edit','train'],['tab-output','output'],['tab-compare','compare']])$(id).setAttribute('aria-pressed',String(mode===value));
  modelUI?.closeInline();
  drag=null;space=false;renderBasic();outputUI?.render();if(mode==='train'&&detail)renderVersions();requestDraw();if(mode==='compare')loadComparison().catch(fail);
  if(mode==='prepare')basicUI?.prepare();
 }
 $('tab-import').onclick=()=>setMode('import');$('tab-prepare').onclick=()=>setMode('prepare');
 $('tab-edit').onclick=guarded(()=>basicUI.enterTraining());$('tab-output').onclick=()=>setMode('output');$('tab-compare').onclick=()=>setMode('compare');
 async function loadComparison(){
  if(!comparisonUI)return;comparisonUI.render(true);const selected=sid,epoch=++comparisonEpoch;viewer?.destroy();viewer=null;$('comparison').replaceChildren();$('comparison-error').textContent='';$('comparison-loading').hidden=false;
  try{const data=await comparisonUI.load();if(sid!==selected||epoch!==comparisonEpoch)return;const result=await SegmentationViewer.mount($('comparison'),data,()=>sid===selected&&epoch===comparisonEpoch,comparisonUI.choices(),{onChange:state=>{comparisonUI.save(state);try{resultCuts={...resultCuts,...JSON.parse(localStorage.getItem('tem-segmentation-cutoffs')||'{}')}}catch{}}});if(result)viewer=result}
  catch(error){if(epoch===comparisonEpoch)$('comparison-error').textContent=error.message}
  finally{if(epoch===comparisonEpoch)$('comparison-loading').hidden=true}
 }
 $('portable').onclick=guarded(async()=>{if(!viewer)throw new Error('Load a comparison first.');const [js,css]=await Promise.all([fetch('/segmentation-viewer.js').then(r=>r.text()),fetch('/segmentation.css').then(r=>r.text())]);const data=JSON.stringify(viewer.snapshot()).replace(/</g,'\\u003c');const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Segmentation comparison</title><style>'+css+'</style></head><body><main class="seg-main"><h1>Segmentation comparison</h1><div id="comparison"></div></main><script>'+js+'</script><script type="application/json" id="data">'+data+'</script><script>SegmentationViewer.mount(document.getElementById("comparison"),JSON.parse(document.getElementById("data").textContent));</script></body></html>';SegmentationViewer.download('Segmentation-comparison.html',new Blob([html],{type:'text/html'}))});
 async function downloadUrl(url,name){const r=await fetch(url);if(!r.ok)throw new Error((await r.json()).error);SegmentationViewer.download(name,await r.blob())}
 for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.dataset.close==='class-dialog'?closeClasses():$(b.dataset.close).close();
 let preparedSource=null,preparationEpoch=0;
 function setDrawingFocus(value){document.body.classList.toggle('seg-focus',value);if(value){$('tab-edit').click();canvas.focus()}requestDraw()}
 $('fullscreen-draw').onclick=()=>setDrawingFocus(true);
 function exitDrawingFocus(){setDrawingFocus(false)}
 $('exit-fullscreen').onclick=exitDrawingFocus;
 // Viewport fullscreen keeps dialogs in the same document: Escape dismisses
 // the topmost popup first, then returns to the ordinary editor.
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('seg-focus')&&!document.querySelector('dialog[open],:popover-open')){e.preventDefault();e.stopImmediatePropagation();exitDrawingFocus()}},true);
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
 async function adjustSourceCrop(){
  const entered=$('crop').value.split(/[\s,]+/).map(Number);
  if(!preparedSource){$('prepare-source').checked=true;await prepareSource();if(preparedSource&&SegmentationCrop.valid?.(entered,preparedSource.inspection.width,preparedSource.inspection.height))$('crop').value=entered.join(', ')}
  if(!preparedSource)throw new Error('The source could not be prepared. Check the image error above.');
  const source=preparedSource,roi=await SegmentationCrop.open({preview:source.preview,width:source.inspection.width,height:source.inspection.height,roi:$('crop').value.split(/[\s,]+/).map(Number),suggested:source.roi,name:source.inspection.name});
  if(roi&&preparedSource===source){$('crop').value=roi.join(', ');previewCrop()}
 }
 $('adjust-source-crop').onclick=guarded(adjustSourceCrop);
 async function openSourceImage(id,existing=null){
  resetPreparation();$('crop').value='';$('study-name').value=existing?.name||'';
  $('new-study-group').value=existing?.study_group||studyName();$('new-sample').value=existing?.sample||$('sample').value;
  $('new-condition').value=existing?.condition||$('condition').value;$('new-field').value=existing?.field_label||'';
  $('new-classes').value=(draft?.classes||['Class 1','Class 2']).join(', ');
  $('create-study').textContent=existing?'Save as new image':'Create';
  if(!$('create-dialog').open)$('create-dialog').showModal();
  samplePickers['new-sample'].refresh();$('source-image').value=id;$('prepare-source').checked=true;await prepareSource();
  if(existing&&preparedSource&&$('source-image').value===id){
   if(existing.source?.roi){$('crop').value=existing.source.roi.join(', ');previewCrop()}
   const cal=existing.calibration;
   if(cal&&cal.pixel_width===cal.pixel_height){const factor={nm:1,um:1000,'µm':1000,mm:1e6}[cal.unit];$('preparation-units').value=factor?'nm':'pixel';$('preparation-scale').value=factor?cal.pixel_width*factor:1;$('preparation-scale-label').hidden=!factor}
   $('preparation-summary').textContent+=' Saving a changed crop creates a new image; the current image, strokes and results are kept.';
   await adjustSourceCrop();
  }
 }
 $('preparation-units').onchange=()=>{$('preparation-scale-label').hidden=$('preparation-units').value==='pixel'};
 function classifierDisplayName(ref){
  const workflow=currentWorkflow();if(workflow?.mode!=='basic')return modelUI.name(ref);
  const family=config.classifiers.find(f=>f.versions.some(v=>JSON.stringify(v.ref)===JSON.stringify(ref)));
  const latest=family?.versions.at(-1)?.ref,older=latest&&JSON.stringify(latest)!==JSON.stringify(ref);
  return SegmentationBasic.classifierName(workflow,family,config.classifiers)+(older?' · Needs updating':'');
 }
 function currentWorkflow(){const selected=selectedStudy();return(config?.study_workflows||[]).find(w=>w.project===selected?.project&&w.name===selected?.name)}
 function basicImages(){const w=selectedStudy();return w?config.studies.filter(i=>(i.source.project_id||i.source.source_id||'')===w.project&&groupName(i)===w.name):[]}
 function renderBasic(){
  const w=currentWorkflow(),basic=w?.mode==='basic';document.body.dataset.studyMode='basic';$('study-mode-label').textContent=w?.imported?'Imported':'';$('export-study').disabled=!selectedStudy();$('new-basic-study').disabled=!config?.basic_studies;
  $('delete-study').disabled=!selectedStudy()||!config?.study_removal;$('deleted-studies-open').hidden=!(config?.deleted_studies||[]).some(w=>!$('project').value||w.project===$('project').value);
  if(basic)for(const id of ['sample','condition'])$(id).value='';
  else{$('train').textContent='Train';$('train').title='Train on this image’s current strokes and settings.'}
  basicUI?.render();outputUI?.render();
 }
 let deletingStudy=null;
 $('delete-study').onclick=()=>{deletingStudy=selectedStudy();if(!deletingStudy)return;$('delete-study-description').textContent='Remove “'+deletingStudy.name+'” from the study list?';$('delete-study-error').textContent='';$('delete-study-dialog').showModal()};
 $('delete-study-confirm').onclick=async()=>{if(!deletingStudy)return;$('delete-study-confirm').disabled=true;try{await flush();await api('delete-study',deletingStudy);$('delete-study-dialog').close();modelUI.closeInline();await loadStudy('');await refresh();await loadStudy($('study').options[1]?.value||'');setMode('import')}catch(e){$('delete-study-error').textContent=e.message}finally{$('delete-study-confirm').disabled=false}};
 function renderDeletedStudies(){const host=$('deleted-studies-list');host.replaceChildren();for(const study of config.deleted_studies||[]){if($('project').value&&study.project!==$('project').value)continue;const row=document.createElement('div');row.className='seg-row';const name=document.createElement('span');name.textContent=study.name+' · '+(config.sources.find(p=>p.id===study.project)?.name||'Unassigned project');const restore=document.createElement('button');restore.textContent='Restore';restore.onclick=async()=>{restore.disabled=true;try{await api('restore-study',study);await refresh();renderDeletedStudies()}catch(e){$('deleted-studies-error').textContent=e.message;restore.disabled=false}};row.append(name,restore);host.append(row)}if(!host.children.length)host.textContent='No deleted studies.'}
 $('deleted-studies-open').onclick=()=>{$('deleted-studies-error').textContent='';renderDeletedStudies();$('deleted-studies-dialog').showModal()};
 $('new-basic-study').onclick=()=>{$('basic-study-title').textContent='New study';$('basic-project-label').hidden=false;options($('basic-project'),config.sources.map(p=>[p.id,p.name]),sourceProject());$('basic-study-name').value='';$('basic-study-help').textContent='Import images, plan training sets and targets, then label, train and apply.';$('basic-study-submit').textContent='Create study';$('basic-study-error').textContent='';$('basic-study-dialog').showModal()};
 $('basic-study-form').onsubmit=async e=>{e.preventDefault();$('basic-study-submit').disabled=true;try{await flush();const record=await api('create-basic-study',{project:$('basic-project').value,name:$('basic-study-name').value});$('basic-study-dialog').close();await loadStudy('');await refresh();$('project').value=record.project;populate();$('study-group').value=studyKey(record.project,record.name);$('sample').value=$('condition').value='';populate();await loadStudy($('study').options[1]?.value||'');setMode('import');await imageImporter.open('batch')}catch(error){$('basic-study-error').textContent=error.message}finally{$('basic-study-submit').disabled=false}};
 let archiveAction='import',archiveBusy=false;
 function openArchive(action){archiveAction=action;$('study-archive-form').reset();$('study-archive-close').textContent='Cancel';$('study-archive-title').textContent=action==='import'?'Import study':'Export study';$('study-import-fields').hidden=action!=='import';$('study-archive-project').required=action==='import';$('study-archive-file').required=action==='import';$('study-archive-submit').textContent=action==='import'?'Import':'Export ZIP';$('study-archive-error').textContent=$('study-archive-status').textContent='';options($('study-archive-project'),[['','Choose a project'],...config.sources.map(p=>[p.id,p.name])],sourceProject());$('study-archive-description').textContent=action==='export'?'Export “'+studyName()+'” with its original photos, drafts, all saved versions, classifiers, probabilities and cutoff settings. Files downloaded separately are not included.':'';$('study-archive-dialog').showModal()}
 $('import-study').onclick=()=>openArchive('import');$('export-study').onclick=()=>openArchive('export');
 $('study-archive-dialog').addEventListener('cancel',e=>{if(archiveBusy)e.preventDefault()});
 $('study-archive-form').onsubmit=async e=>{e.preventDefault();if(archiveBusy)return;archiveBusy=true;$('study-archive-submit').disabled=$('study-archive-close').disabled=true;$('study-archive-error').textContent='';try{if(!config.study_archives)throw new Error('Restart Workbench to enable study import and export.');await flush();$('study-archive-status').textContent=archiveAction==='import'?'Importing and verifying study…':'Preparing study archive…';if(archiveAction==='export'){const scope=selectedStudy(),record=await api('export-study',{...scope,review:resultCuts});const link=document.createElement('a');link.href=record.download;link.download=record.filename;link.textContent='Download '+record.filename;$('study-archive-status').replaceChildren(link);link.click();if(record.warnings?.length)$('study-archive-status').append(document.createElement('br'),document.createTextNode(record.warnings.join(' ')))}else{if(!config.basic_workspace)throw new Error('Restart Workbench before importing a study.');const file=$('study-archive-file').files[0];if(!file)throw new Error('Choose a study archive.');const query=new URLSearchParams({project:$('study-archive-project').value,name:$('study-archive-name').value});const response=await fetch('/api/segmentation/import-study?'+query,{method:'POST',headers:{'Content-Type':'application/zip','X-TEM-Token':config.token},body:file});const record=await response.json();if(!response.ok)throw new Error(record.error||'Import failed');resultCuts={...resultCuts,...record.review};try{localStorage.setItem('tem-segmentation-cutoffs',JSON.stringify(resultCuts))}catch{}await loadStudy('');await refresh();$('project').value=record.project;populate();$('study-group').value=studyKey(record.project,record.name);$('sample').value=$('condition').value='';populate();await loadStudy($('study').options[1]?.value||'');setMode('output');$('study-archive-status').textContent='Imported “'+record.name+'” · '+record.images.length+' images. '+(record.warnings||[]).join(' ');$('study-archive-file').value=''}}catch(error){$('study-archive-error').textContent=error.message;$('study-archive-status').textContent=''}finally{archiveBusy=false;$('study-archive-submit').disabled=$('study-archive-close').disabled=false;$('study-archive-close').textContent='Close'}};
 for(const id of ['sample','condition'])$(id).closest('label').classList.add('seg-advanced-only');
 for(const id of ['classifiers-open','import-sample-folder','import-session'])$(id).classList.add('seg-advanced-only');
 $('new-study').onclick=guarded(()=>currentWorkflow()?imageImporter.open('batch'):$('new-basic-study').click());
 $('browse-source-image').onclick=guarded(()=>imageImporter.open('single'));
 $('import-sample-folder').onclick=guarded(()=>imageImporter.open('folder'));
 $('import-session').onclick=()=>{if(requireFiji())return;$('import-study-group').value=studyName();$('import-condition').value=$('condition').value;$('import-sample').value=$('sample').value;samplePickers['import-sample'].refresh();$('import-dialog').showModal()};

 function requireFiji(){if(!config.runtime.setup_required)return false;$('setup-reason').textContent=config.runtime.available?'Fiji was found, but Trainable Weka Segmentation was not detected. Install or update that plugin in Fiji, then check again.':'Fiji is needed to train models and open its editor. Install Fiji to enable these actions; saved comparisons remain available.';$('setup-status').textContent='';$('setup-dialog').showModal();return true}
 $('setup-configure').onclick=()=>{$('setup-dialog').close();$('runtime-open').click()};
 $('setup-check').onclick=guarded(async()=>{await api('detect');await refresh();if(!config.runtime.setup_required)$('setup-dialog').close();else $('setup-status').textContent='Fiji with Trainable Weka Segmentation is still unavailable. Select its installed executable, or finish installation.'});
 const detailsUI=SegmentationDetails.mount({host:$('field-source-details'),api:projectApi,onRecrop:guarded(async()=>{
  const current=detail?.study;if(!current)return;await flush();
  const catalog=await api('images',{project:sourceProject()});sourceImages=catalog.images;populate();
  const source=sourceImages.find(row=>row.path===current.source?.path)||sourceImages.find(row=>row.id===current.source?.id);
  if(!source)throw new Error('The original source is unavailable. Reconnect its folder in Project settings before changing the crop.');
  $('field-dialog').close();await openSourceImage(source.id,current);
 })});
 $('field-details').onclick=()=>{if(!detail)return;$('field-error').textContent='';$('field-study-group').value=detail.study.study_group||'';$('field-condition').value=conditionName(detail.study);$('field-sample').value=detail.study.sample||'';samplePickers['field-sample'].refresh();$('field-label').value=detail.study.field_label||detail.study.name;$('field-dialog').showModal();detailsUI.open(detail.study)};
 $('field-form').onsubmit=guarded(async e=>{e.preventDefault();await api('organize',{study:sid,study_group:$('field-study-group').value,sample:$('field-sample').value,condition:$('field-condition').value,field_label:$('field-label').value,...detailsUI.values()});$('field-dialog').close();await refresh();await loadStudy(sid)});
 $('runtime-open').onclick=()=>{$('runtime-error').textContent='';for(const k of ['executable','memory_gb','threads'])$(k).value=config.runtime[k];$('runtime-info').textContent=config.runtime.weka_plugin||'Choose a Fiji installation with Trainable Weka Segmentation.';$('runtime-dialog').showModal()};
 $('runtime-form').onsubmit=guarded(async e=>{
  e.preventDefault();$('runtime-error').textContent='';
  try{await api('configure',Object.fromEntries(['executable','memory_gb','threads'].map(k=>[k,$(k).value])))}
  catch(error){$('runtime-error').textContent=error.message;return}
  $('runtime-dialog').close();await refresh();requireFiji();
 });
 $('create-form').onsubmit=guarded(async e=>{e.preventDefault();const body={file_id:$('source-image').value,name:$('study-name').value,study_group:$('new-study-group').value,sample:$('new-sample').value,condition:$('new-condition').value,field_label:$('new-field').value,classes:$('new-classes').value.split(',').map(s=>s.trim())};if($('prepare-source').checked){if(!preparedSource)throw new Error('Prepare and review the source image first.');const unit=$('preparation-units').value,scale=unit==='pixel'?1:Number($('preparation-scale').value);if(!Number.isFinite(scale)||scale<=0)throw new Error('Enter a positive pixel size or choose uncalibrated pixels.');body.preparation_token=preparedSource.token;body.calibration={pixel_width:scale,pixel_height:scale,unit};body.calibration_basis=unit==='pixel'?'Uncalibrated pixels':scale===preparedSource.pixel_size_nm?preparedSource.calibration_basis:'User-reviewed pixel size';}if($('crop').value.trim()){body.roi=$('crop').value.split(/[\s,]+/).map(Number);if(body.roi.length!==4)throw new Error('Enter four crop coordinates.')}const s=await api('create',body);$('create-dialog').close();await refresh();await loadStudy(s.id)});
 $('import-form').onsubmit=guarded(async e=>{e.preventDefault();const s=await api('import',{path:$('import-path').value,study_group:$('import-study-group').value,sample:$('import-sample').value,condition:$('import-condition').value,field_label:$('import-field').value,probabilities:$('import-probabilities').value,project_id:sourceProject()||null});$('import-dialog').close();await refresh();await loadStudy(s.id)});
 window.addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue=''}});
 imageImporter=SegmentationImport.mount({api,context:()=>({images:config.studies,project:sourceProject(),basic:currentWorkflow()?.mode==='basic',study_group:studyName(),condition:$('condition').value||'',sample:$('sample').value||detail?.study.sample||'',classes:draft?.classes}),onCatalog:data=>{sourceImages=data.images;populate()},onPick:id=>openSourceImage(id),refresh,openImported:async id=>{if(await loadStudy(id))setMode('import')},fail});
 modelUI=SegmentationModels.mount({state:()=>({config,sid,detail,draft,dirty,selection:selectedStudy()}),flush,api,refresh,openImage:loadStudy,requireFiji,fail,settings:()=>{$('training-settings').showPopover()}});
 basicUI=SegmentationBasic.mount({context:()=>({config:draft&&(dirty||draft.revision!==config.image_status?.[sid]?.training?.revision)?{...config,image_status:{...config.image_status,[sid]:{...config.image_status[sid],training:{...config.image_status[sid]?.training,strokes:draft.strokes.length,classes:draft.classes,counts:draft.classes.map((_,i)=>draft.strokes.filter(s=>s.class_index===i).length),settings:draft.settings,stroke_signature:'unsaved',pending:true}}}}:config,sid,draft,memoryPending:Boolean(dirty||saving||draft&&draft.revision!==config.image_status?.[sid]?.training?.revision),selection:selectedStudy(),workflow:currentWorkflow(),images:basicImages(),mode:workspaceMode}),api,projectApi,flush,refresh,openImage:loadStudy,removeImage,setMode,models:()=>modelUI,requireFiji,fail});
 outputUI=SegmentationOutput.mount({host:$('output-grid-panel'),context:()=>({config,workflow:currentWorkflow()||{...selectedStudy(),mode:'basic'},images:basicImages(),mode:workspaceMode}),api,fail,getCut:(image,version,phase)=>resultCuts[image+':'+version+':'+phase],setCut:(image,version,phase,cut)=>{resultCuts[image+':'+version+':'+phase]=cut;try{localStorage.setItem('tem-segmentation-cutoffs',JSON.stringify(resultCuts))}catch{}}});
 $('training-settings-toggle').addEventListener('click',event=>{if(currentWorkflow()?.mode==='basic'){event.preventDefault();basicUI.openSettings().catch(fail)}});
 comparisonUI=SegmentationCompare.mount({context:()=>({config,sid,detail,workflow:currentWorkflow(),basic:currentWorkflow()?.mode==='basic'}),api,name:classifierDisplayName,onChange:()=>loadComparison().catch(fail)});
 (async()=>{try{await refresh();if(!loadGeneration)saveStatus('Loading project settings…');await initialiseProjects();requireFiji();if(!loadGeneration){const last=localStorage.getItem('tem-segmentation-study');if(config.studies.length)await loadStudy(config.studies.some(s=>s.id===last)?last:config.studies[0].id);else {saveStatus('Choose or import an image');controls()}setMode('import')}setInterval(()=>refresh().catch(fail),2000)}catch(e){if(!loadGeneration)saveStatus('Connection failed — reload to retry');fail(e)}})();
})();
