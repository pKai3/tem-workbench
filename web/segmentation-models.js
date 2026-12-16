/* Group assignments can follow a family or pin a version; training is independent. */
(() => {
 'use strict';
 const pathOf=image=>[image.source?.project_id||image.source?.source_id||'',image.study_group||'Ungrouped',image.sample||'Unassigned',image.condition??image.field_label??''].map((v,i)=>i===3&&!v?'Unspecified':v);
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const key=ref=>ref?.artifact?'artifact/'+ref.artifact:ref?ref.image+'/'+ref.version:'';
 const selectionKey=ref=>ref?.follow_latest?'latest:'+ref.family:key(ref);
 function resolveSelection(selection,catalog=[]){return selection?.follow_latest?catalog.find(f=>f.id===selection.family)?.versions.at(-1)?.ref:selection}
 function trainingBadge(status={}){
  if(status.pending)return{kind:'pending',prefix:'🟡T ',text:'Untrained changes: current annotations do not match a saved training snapshot.'+(status.saved_classifier?' A saved classifier exists, but it does not confirm these edits were trained.':' Train a classifier to use these annotations.')};
  if(status.saved_classifier)return{kind:'trained',prefix:'🟢T ',text:status.trained?'Trained: this image contributed to a saved classifier. No untrained annotation changes are detected.':'Saved classifier: no pending annotation changes are detected. Original imported training inputs are unverified.'};
  return null;
 }
 function classifierVersions(catalog){return catalog.flatMap(f=>f.versions.map((v,i)=>{
  const number=v.number||i+1,latestNumber=f.versions.at(-1).number||f.versions.length,name=f.name.replace(/ · saved classifiers$/,'');
  return{...v,family:f,number,total:latestNumber,older:i<f.versions.length-1,latest:f.versions.at(-1),shortName:name+' v'+number,
   labelText:name+' · v'+number+(i<f.versions.length-1?' (older; latest v'+latestNumber+')':' (latest)')};
 }))}
 function olderVersionNotice(model){return model?.older?'Older classifier — v'+model.number+'; latest is v'+model.total+'.':''}
 function effective(image,assignments,catalog=[]){const path=pathOf(image);for(const[level,p]of[['image',[...path,image.id]],['condition',path],['sample',path.slice(0,3)],['study',path.slice(0,2)]]){const selection=assignments[JSON.stringify(p)];if(selection){const ref=resolveSelection(selection,catalog);return selection.follow_latest?{level,ref,selection}:{level,ref}}}return null}
 function predictionProgress(results,jobs=[]){
  const counts={};for(const result of results){const state=result.reuse_reason==='saved'?'reused':jobs.find(j=>j.id===result.id)?.state||result.state||'queued';counts[state]=(counts[state]||0)+1}
  const labels={queued:'queued',running:'running',complete:'completed',failed:'failed',cancelled:'cancelled',interrupted:'interrupted',reused:'existing result(s) reused'};
  return Object.entries(counts).map(([state,n])=>n+' '+(state==='reused'?'existing result'+(n===1?'':'s')+' reused':labels[state]||state)).join(' · ');
 }
 if(typeof module==='object')module.exports={pathOf,effective,key,selectionKey,resolveSelection,trainingBadge,classifierVersions,olderVersionNotice,predictionProgress};
 if(typeof document==='undefined')return;
 window.SegmentationModels={trainingBadge,mount({state,flush,api,refresh,openImage,requireFiji,settings,fail}){
  const $=id=>document.getElementById(id),dialog=$('classifier-dialog');
  let selected=new Set(),familyId='',versionKey='',pendingFamily='',pendingJob='',signature='',overrideRows=new Set(),applicationImage='',applicationChoice='assigned';
  let tableView=localStorage.getItem('tem-segmentation-classifier-view')==='table';
  const node=(tag,text,className)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e};
  const button=(text,action)=>{const e=node('button',text);e.type='button';e.onclick=guard(action);return e};
  const imageButton=image=>SegmentationImagePreview.attach(button(image.name,async()=>{await openImage(image.id);dialog.close();$('tab-edit').click()}),image);
  const guard=action=>async()=>{try{$('classifier-error').textContent='';await action()}catch(e){$('classifier-error').textContent=e.message;if(!dialog.open)fail(e)}};
  function context(){const s=state(),image=s.config.studies.find(i=>i.id===s.sid);return{...s,image,path:image?pathOf(image):null}}
  function images(){const {config,path}=context();return path?config.studies.filter(i=>same(pathOf(i).slice(0,2),path.slice(0,2))):[]}
  function families(){const {config,path}=context();return(config.classifiers||[]).filter(f=>path&&same(f.scope,path.slice(0,2)))}
  function versions(){return classifierVersions(families())}
  function assignedTo(image){const c=state().config;return effective(image,c.assignments||{},c.classifiers||[])}
  function assignmentName(assignment){return (assignment.selection?.follow_latest?'Follow latest · ':'Pinned · ')+modelName(assignment.ref)}
  function assignmentChoices(){return families().flatMap(f=>{
   const latest=versions().filter(v=>v.family.id===f.id).at(-1),selection={family:f.id,follow_latest:true};
   return[{selection,label:latest.family.name.replace(/ · saved classifiers$/,'')+' · Follow latest (now v'+latest.number+')'},...versions().filter(v=>v.family.id===f.id).slice().reverse().map(v=>({selection:v.ref,label:'Pinned · '+v.labelText}))];
  })}
  function modelVersion(ref){return classifierVersions(state().config.classifiers||[]).find(v=>key(v.ref)===key(ref))}
  function versionNotice(ref){return ref?olderVersionNotice(modelVersion(ref))||(!modelVersion(ref)?'Classifier version status unavailable.':''):''}
  function currentModel(){return versions().find(v=>key(v.ref)===versionKey)}
  function modelName(ref){return versions().find(v=>key(v.ref)===key(ref))?.labelText||'Saved classifier '+(ref?.version||'').slice(0,8)}
  function badgeState(image){
   const c=context(),saved=c.config.image_status?.[image.id]?.training||{};
   return image.id===c.sid&&c.draft?{...saved,pending:c.draft.strokes.length>0&&(saved.pending||c.dirty)}:saved;
  }
  function badges(image){
   const info=trainingBadge(badgeState(image));if(!info)return[];
   const help=node('span',undefined,'settings-help'),badge=node('span','T','seg-t-badge '+info.kind),popup=node('span',info.text,'settings-help-popup');
   badge.title=info.text;badge.setAttribute('aria-label',info.text);badge.tabIndex=0;popup.setAttribute('role','tooltip');help.append(badge,popup);return[help];
  }
  function predictionContext(image,ref){return 'Target: '+image.name+' ('+pathOf(image).slice(2).join(' / ')+') → Classifier: '+modelName(ref)}
  function options(el,rows,value){el.replaceChildren(...rows.map(([id,text])=>{const o=node('option',text);o.value=id;return o}));el.value=rows.some(r=>r[0]===value)?value:rows[0]?.[0]||''}
  function eligible(image){const {config,draft}=context(),t=config.image_status?.[image.id]?.training;return t?.strokes>0&&same(t.classes,draft?.classes)}
  function assignmentSelect(image,level,path){
   const {config}=context(),select=node('select'),direct=config.assignments?.[JSON.stringify(path)];
   select.setAttribute('aria-label',level==='image'?'Classifier override for '+image.name:'Classifier for '+path.at(-1));
   options(select,[['',level==='study'?'No study default':'Inherit from parent'],...assignmentChoices().map(v=>[selectionKey(v.selection),v.label])],selectionKey(direct));
   select.onchange=guard(async()=>{const ref=assignmentChoices().find(v=>selectionKey(v.selection)===select.value)?.selection||null;try{await api('assign',{study:image.id,level,model_ref:ref});await refresh()}finally{render(true)}});
   return select;
  }
  let reusedItems=[],predictionBatch=null,applicationBusy=false,applicationMemory=null;

  async function predictImages(list,overrideRef=null,force=false,append=false){
   return applyRequests(list.map(image=>({image,model_ref:overrideRef})),force,append);
  }
  async function applyRequests(requests,force=false,append=false,purpose=null){
   if(requireFiji()||applicationBusy)return null;
   applicationBusy=true;const scope=()=>{const c=context();return JSON.stringify(c.selection?[c.selection.project,c.selection.name]:c.path?.slice(0,2))},batchScope=scope();
   const oldNotice={hidden:$('prediction-notice').hidden,text:$('prediction-notice-text').textContent,force:$('prediction-force').hidden,view:$('prediction-view').hidden};
   let counts=null;
   try{
    $('prediction-notice-text').textContent='Checking target RAM…';$('prediction-notice').hidden=false;$('prediction-force').hidden=$('prediction-view').hidden=true;
    await flush();await refresh();if(scope()!==batchScope)return null;
    const items=requests.map(({image,model_ref})=>{const current=context().config.studies.find(i=>i.id===image.id);if(!current)throw new Error('A target image is no longer available.');const assigned=model_ref?{selection:model_ref}:assignedTo(current);if(!assigned)throw new Error('Assign a classifier to every image in this group first.');return{study:current.id,model_ref:assigned.selection||assigned.ref}});
    let entries=items.map((item,index)=>({...item,id:String(index),selection:item.model_ref}));
    if(context().config.application_memory_check&&window.SegmentationMemory){
     const body={items,force_rerun:force},checked=await api('prediction-memory',body);if(scope()!==batchScope)return null;
     applicationMemory??=window.SegmentationMemory.mount({mode:'apply',openSettings:()=>{if(dialog.open)dialog.close();if($('force-rerun-dialog').open)$('force-rerun-dialog').close();$('runtime-open').click();$('memory_gb').focus()}});
     const needed=checked.entries.filter(e=>!e.reused).map(e=>({...e,classifier_label:modelVersion(e.model_ref)?.family.name||e.classifier_label}));
     if(!await applicationMemory.confirm(needed,{runtime:checked.runtime,training_memory:Object.fromEntries(needed.map(e=>[e.id,e.estimate]))}))return null;
     if(scope()!==batchScope)return null;
     const verified=await api('prediction-memory',body);if(scope()!==batchScope)return null;
     const stamp=p=>JSON.stringify(p.entries.map(e=>[e.study,e.model_ref,e.estimate.fingerprint,Boolean(e.reused)]));
     if(stamp(checked)!==stamp(verified))throw new Error('Targets, classifiers or Fiji settings changed. Apply again to review the updated RAM estimate.');
     entries=verified.entries;
    }
    counts={queued:0,saved:0,active:0,results:[]};if(!append){reusedItems=[];predictionBatch=null}
    for(const entry of entries){
     if(scope()!==batchScope)break;
     const image=context().config.studies.find(i=>i.id===entry.study),ref=entry.model_ref;
     const result=await api('run',{study:entry.study,action:'predict',model_ref:entry.selection,force_rerun:force,purpose,memory_fingerprint:entry.estimate?.fingerprint,label:(force?'Forced rerun · ':'')+(modelVersion(ref)?.shortName||'Classifier application')});
     counts.results.push(result);if(result.reused){counts[result.reuse_reason]++;if(result.reuse_reason==='saved')reusedItems.push({image,ref:result.model_ref||ref,version:result.version})}else counts.queued++;
    }
    return counts;
   }finally{
    applicationBusy=false;
    if(counts){predictionBatch={results:[...(append&&predictionBatch?.scope===batchScope?predictionBatch.results:[]),...counts.results],scope:batchScope};counts.summary=predictionProgress(predictionBatch.results,context().config.jobs);$('classifier-notice').textContent=counts.summary;$('prediction-notice-text').textContent=counts.summary;$('prediction-notice').hidden=false;$('prediction-force').hidden=!reusedItems.length;$('prediction-view').hidden=!reusedItems.some(x=>x.image.id===context().sid);await refresh()}
    else if(scope()===batchScope){$('prediction-notice').hidden=oldNotice.hidden;$('prediction-notice-text').textContent=oldNotice.text;$('prediction-force').hidden=oldNotice.force;$('prediction-view').hidden=oldNotice.view}
    else $('prediction-notice').hidden=true;
    render();
   }
  }
  $('prediction-view').onclick=guard(async()=>{const result=reusedItems.find(x=>x.image.id===context().sid);if(result){await openImage(result.image.id,result.version);$('tab-output').click()}});
  $('prediction-dismiss').onclick=()=>{$('prediction-notice').hidden=true};
  $('prediction-force').onclick=()=>{const host=$('force-rerun-images');host.replaceChildren(...reusedItems.map(x=>node('li',x.image.name+' — '+modelName(x.ref))));$('force-rerun-error').textContent='';$('force-rerun-confirm').textContent='Force rerun '+reusedItems.length+' image'+(reusedItems.length===1?'':'s');$('force-rerun-dialog').showModal()};
  $('force-rerun-confirm').onclick=async()=>{const items=reusedItems.slice();$('force-rerun-confirm').disabled=true;try{const result=await applyRequests(items.map(item=>({image:item.image,model_ref:item.ref})),true);if(result)$('force-rerun-dialog').close();render();}catch(e){$('force-rerun-error').textContent=e.message}finally{$('force-rerun-confirm').disabled=false}};
  function trainingCheck(list,label){
   const valid=list.filter(eligible),input=node('input');input.type='checkbox';input.setAttribute('aria-label','Train on '+label);input.disabled=!valid.length;
   input.checked=valid.length>0&&valid.every(i=>selected.has(i.id));input.indeterminate=valid.some(i=>selected.has(i.id))&&!input.checked;
   input.onchange=()=>{for(const i of valid){if(input.checked)selected.add(i.id);else selected.delete(i.id)}renderTree();renderTraining()};return input;
  }
  function renderTree(){
   $('classifier-view-hierarchy').setAttribute('aria-pressed',String(!tableView));$('classifier-view-table').setAttribute('aria-pressed',String(tableView));
   if(tableView){renderTable();return}
   $('classifier-tree-head').replaceChildren(...['Train','Images','Assigned classifier','Saved result / run'].map(label=>{const th=node('th',label);th.scope='col';return th}));
   const {config,path}=context(),list=images(),body=$('classifier-tree-body'),rows=[],trained=new Set(currentModel()?.training_images.map(i=>i.image_id)||[]);
   const groupRow=(members,level,p,depth)=>{
    const tr=node('tr',undefined,'seg-group-row'),check=node('td'),name=node('td'),assignment=node('td'),result=node('td');
    check.append(trainingCheck(members,p.at(-1)));name.style.paddingLeft=(8+depth*18)+'px';name.append(node('strong',p.at(-1)),node('small',members.length+(members.length===1?' image':' images')));
    assignment.append(assignmentSelect(members[0],level,p));if(config.assignment_origins?.[JSON.stringify(p)]==='automatic')assignment.append(node('small','Automatic first default'));
    const predict=button('Predict '+members.length+(members.length===1?' image':' images'),()=>predictImages(members));predict.title='Apply each image’s assigned classifier to '+p.at(-1);result.append(predict);tr.append(check,name,assignment,result);rows.push(tr);
    const older=members.filter(i=>modelVersion(assignedTo(i)?.ref)?.older);
    if(older.length){const warning=node('span',older.length+' image'+(older.length===1?' uses':'s use')+' older classifiers','seg-model-warning');warning.title=older.map(i=>i.name+': '+versionNotice(assignedTo(i).ref)).join('\n');result.append(warning);predict.classList.add('seg-older-action')}
   };
   if(!list.length){body.replaceChildren();return}
   groupRow(list,'study',path.slice(0,2),0);
   const samples=[...new Set(list.map(i=>pathOf(i)[2]))].sort();
   for(const sample of samples){const sampleImages=list.filter(i=>pathOf(i)[2]===sample);groupRow(sampleImages,'sample',[...path.slice(0,2),sample],1);
    for(const condition of [...new Set(sampleImages.map(i=>pathOf(i)[3]))].sort()){
     const members=sampleImages.filter(i=>pathOf(i)[3]===condition);groupRow(members,'condition',[...path.slice(0,2),sample,condition],2);
     for(const image of members){
      const status=config.image_status?.[image.id]||{},a=assignedTo(image),tr=node('tr'),check=node('td'),name=node('td'),assignment=node('td'),result=node('td');
      check.append(trainingCheck([image],image.name));name.style.paddingLeft='62px';name.append(imageButton(image));
      name.append(...badges(image));if(trained.has(image.id))name.append(node('small','Used by selected model'));
      if(!eligible(image))name.append(node('small',status.training?.strokes?'Different classes':'No strokes'));
      else name.append(node('small',status.training.strokes+' strokes · draft r'+status.training.revision));
      if(a?.level==='image'||overrideRows.has(image.id)){
       assignment.append(node('span','Image override','seg-override-badge'),assignmentSelect(image,'image',[...pathOf(image),image.id]));
      }else{
       assignment.append(node('span',a?assignmentName(a):'No classifier'),node('small',a?'Inherited from '+a.level:''),button('Override…',()=>{overrideRows.add(image.id);renderTree()}));
      }
      if(a&&versionNotice(a.ref))assignment.append(node('span',versionNotice(a.ref),'seg-model-warning'));
      if(status.latest_prediction){result.append(node('span',modelName(status.latest_prediction.model_ref)),node('small',status.prediction_needed?'New prediction needed':status.predictions.length+' saved run'+(status.predictions.length===1?'':'s')+(status.latest_prediction.self_trained?' · trained & predicted here':'')));if(status.prediction_needed)result.classList.add('seg-needs-prediction')}
      else result.append(node('small','No prediction'));
      tr.append(check,name,assignment,result);rows.push(tr);
     }
    }
   }
   body.replaceChildren(...rows);
  }
  function renderTable(){
   const {config}=context(),host=$('classifier-tree-body');host.replaceChildren();
   $('classifier-tree-head').replaceChildren(...['Train','Image','Sample','Condition','Assigned classifier','Training','Saved result'].map(label=>{const th=node('th',label);th.scope='col';return th}));
   for(const image of images()){
    const row=node('tr'),check=node('td'),name=node('td'),assignment=node('td'),training=node('td'),result=node('td'),a=assignedTo(image),status=config.image_status?.[image.id]||{};
    check.append(trainingCheck([image],image.name));name.append(imageButton(image));
    if(a?.level==='image'||overrideRows.has(image.id))assignment.append(node('small','Image override'),assignmentSelect(image,'image',[...pathOf(image),image.id]));
    else assignment.append(node('span',a?assignmentName(a):'No classifier'),node('small',a?'From '+a.level:''),button('Override…',()=>{overrideRows.add(image.id);renderTree()}));
    if(a&&versionNotice(a.ref))assignment.append(node('span',versionNotice(a.ref),'seg-model-warning'));
    training.append(...badges(image));const trained=versions().filter(v=>v.training_images.some(i=>i.image_id===image.id));
    const evidence=node('small',trained.length?'Trained '+trained.length+' version'+(trained.length===1?'':'s'):status.training?.saved_classifier?'Imported classifier':status.training?.strokes?'Untrained strokes':'No training');evidence.title=trained.map(v=>v.labelText).join('\n');training.append(evidence);
    result.append(node('span',status.latest_prediction?modelName(status.latest_prediction.model_ref):'No result'),node('small',status.prediction_needed?'New prediction needed':status.predictions?.length?status.predictions.length+' saved run'+(status.predictions.length===1?'':'s'):''));
    row.append(check,name,node('td',pathOf(image)[2]),node('td',pathOf(image)[3]),assignment,training,result);host.append(row);
   }
  }
  for(const [id,value]of[['classifier-view-hierarchy',false],['classifier-view-table',true]])$(id).onclick=()=>{tableView=value;localStorage.setItem('tem-segmentation-classifier-view',value?'table':'hierarchy');renderTree()};
  function renderTraining(){
   const {draft,config}=context(),chosen=images().filter(i=>selected.has(i.id)&&eligible(i));selected=new Set(chosen.map(i=>i.id));
   const counts=draft?.classes.map((_,c)=>chosen.reduce((n,i)=>n+(config.image_status[i.id].training.counts[c]||0),0))||[];
   $('training-selection-summary').textContent=chosen.length+' selected · '+(draft?.classes.map((c,i)=>c+': '+counts[i]+' strokes').join(' · ')||'');
   $('train-selected-images').disabled=!chosen.length||counts.some(n=>!n);
   const scales=new Set(chosen.map(i=>JSON.stringify(i.calibration)));$('training-scale-warning').hidden=scales.size<=1;
   $('training-settings-summary').textContent=draft?draft.settings.trees+' trees · σ '+draft.settings.minimum_sigma+'–'+draft.settings.maximum_sigma+' px · '+draft.settings.enabled_features.length+' features':'';
  }
  function renderModel(){
   const all=families();if(all.some(f=>f.id===pendingFamily)&&state().config.jobs.some(j=>j.id===pendingJob&&j.state==='complete')){familyId=pendingFamily;versionKey='';pendingFamily='';$('classifier-notice').textContent='Classifier ready. Unused conditions receive a default; existing assignments are kept.'}options($('classifier-family'),[['','New classifier…'],...all.map(f=>[f.id,f.name])],familyId);familyId=$('classifier-family').value;
   const family=all.find(f=>f.id===familyId),entries=versions().filter(v=>v.family.id===familyId);
   options($('classifier-version'),entries.slice().reverse().map(v=>[key(v.ref),v.labelText]),versionKey);versionKey=$('classifier-version').value;
   $('new-classifier-label').hidden=Boolean(family);$('classifier-version-label').hidden=!family;
   const model=currentModel(),trained=$('classifier-trained-on'),applied=$('classifier-applied-to');trained.replaceChildren();applied.replaceChildren();
   $('classifier-provenance').textContent=model?model.provenance:'Select labelled images on the left to train a new classifier.';
   $('classifier-version-warning').textContent=olderVersionNotice(model);$('classifier-version-warning').hidden=!model?.older;
   if(model){
    for(const image of model.training_images){const li=node('li');li.append(node('strong',image.name),node('small','Draft r'+image.revision+' · '+image.width+' × '+image.height+' px · '+image.stroke_counts.reduce((a,b)=>a+b,0)+' strokes'));if(state().config.removed_images?.some(i=>i.id===image.image_id))li.append(node('small','Removed from active study; saved training input retained'));
     const current=state().config.image_status?.[image.image_id]?.training;if(current&&image.stroke_signature&&current.stroke_signature!==image.stroke_signature)li.append(node('small','Current strokes/classes have changed since training'));
     trained.append(li);
    }
    if(!model.training_images.length)trained.append(node('li','Imported/saved classifier: its original training set is not verified. The associated image is not proof of the training inputs.'));
    for(const image of [...state().config.studies,...state().config.removed_images||[]]){const predictions=state().config.image_status?.[image.id]?.predictions||[],matched=predictions.filter(p=>key(p.model_ref)===key(model.ref));if(matched.length){const li=node('li',image.name);li.append(node('small',matched.length+' saved result'+(matched.length===1?'':'s')+(image.removed_from_study_at?' · removed image':'')));applied.append(li)}}
    if(!applied.children.length)applied.append(node('li','No saved predictions yet.'));
   }
   $('classifier-export').disabled=!model;
   $('train-selected-images').textContent=family?'Train new version from selections':'Train selected images';
   renderTree();renderTraining();
  }
  function render(force=false){
   const c=context();if(predictionBatch){if(predictionBatch.scope!==JSON.stringify(c.path?.slice(0,2))){predictionBatch=null;$('prediction-notice').hidden=true}else{$('prediction-notice-text').textContent=predictionProgress(predictionBatch.results,c.config.jobs)}}
   const badgeInfo=c.image?trainingBadge(badgeState(c.image)):null,host=$('image-training-status'),badgeSignature=JSON.stringify(badgeInfo);
   if(host.dataset.status!==badgeSignature){host.dataset.status=badgeSignature;host.replaceChildren(...(c.image?badges(c.image):[]))}
   if(c.image){const option=[...$('study').options].find(o=>o.value===c.sid);if(option){option.textContent=(badgeInfo?.prefix||'')+c.image.name+(c.image.field_label&&c.image.field_label!==c.image.name?' · '+c.image.field_label:'');option.title=badgeInfo?.text||''}} $('classifiers-open').disabled=!c.image;
   const assigned=c.image?assignedTo(c.image):null,status=c.config.image_status?.[c.sid];
   if(applicationImage!==c.sid){applicationImage=c.sid;applicationChoice='assigned'}
   options($('application-classifier'),[['assigned',assigned?'Assigned · '+assignmentName(assigned):'Choose a classifier…'],...assignmentChoices().map(v=>[selectionKey(v.selection),v.label])],applicationChoice);applicationChoice=$('application-classifier').value;
   const choice=assignmentChoices().find(v=>selectionKey(v.selection)===applicationChoice)?.selection;
   const a=applicationChoice==='assigned'?assigned:{ref:resolveSelection(choice,c.config.classifiers),selection:choice,level:'temporary'};
   const selectedRef=a?.ref;
   $('application-target').textContent=c.image?c.image.name+' · '+pathOf(c.image).slice(2).join(' / '):'Choose an image';
   $('application-classifier').title=selectedRef?modelVersion(selectedRef)?.label||'':'';
   $('assignment-origin').textContent=applicationChoice!=='assigned'?'One-off selection · study assignments stay unchanged':assigned?(assigned.level==='image'?'Image override':'Inherited from '+assigned.level)+(status?.prediction_needed?' · new prediction needed':''):'Select a saved classifier to apply to this image.';
   $('application-classifier').title+=($('application-classifier').title?' · ':'')+$('assignment-origin').textContent;
   $('predict-assigned').title=selectedRef?predictionContext(c.image,selectedRef):'Assign a classifier in Study & classifiers first.';
   $('predict-assigned').disabled=applicationBusy||!selectedRef||Boolean(c.detail?.editing_in_fiji);
   const warning=versionNotice(selectedRef);$('assigned-model-warning').textContent=warning;$('assigned-model-warning').hidden=!warning;
   $('predict-assigned').textContent=modelVersion(selectedRef)?.older?'Apply older classifier':'Apply classifier';$('predict-assigned').classList.toggle('seg-older-action',Boolean(warning));
   const displayed=c.detail?.versions.find(v=>v.id===$('result-version').value),resultWarning=displayed?.probabilities?versionNotice(displayed.model_ref||{image:c.sid,version:displayed.id}):'';
   $('result-model-warning').textContent=resultWarning?'Displayed result: '+resultWarning:'';$('result-model-warning').hidden=!resultWarning;
   if(!dialog.open)return;
   const job=c.config.jobs.find(j=>j.id===pendingJob),busy=job&&['queued','running'].includes(job.state);$('classifier-busy').hidden=!busy;$('classifier-busy-label').textContent=busy?job.stage:'';
   if(job?.state==='failed')$('classifier-error').textContent=job.error;
   const sig=JSON.stringify([c.config.classifiers,c.config.assignments,c.config.image_status,c.sid,c.config.jobs.map(j=>[j.id,j.state]),c.config.studies.map(i=>[i.id,...pathOf(i)])]);if(!force&&sig===signature)return;signature=sig;
   $('classifier-study-title').textContent=(c.path?.[1]||'Study')+' · classifiers';renderModel();
  }
  let inline=false,openEpoch=0;
  async function open(asInline=false){const epoch=++openEpoch;await flush();await refresh();if(epoch!==openEpoch)return;const {sid,config}=context();selected=new Set(sid?[sid]:[]);overrideRows.clear();const a=config.image_status?.[sid]?.assignment,entry=versions().find(v=>key(v.ref)===key(a?.ref));familyId=entry?.family.id||'';versionKey=key(entry?.ref);$('new-classifier-name').value='';$('classifier-experiment').value=$('experiment-name').value;$('classifier-error').textContent=$('classifier-notice').textContent='';if(dialog.open)dialog.close();inline=asInline===true;dialog.dataset.inline=String(inline);if(inline)dialog.show();else dialog.showModal();render(true)}
  $('classifiers-open').onclick=guard(open);$('classifier-close').onclick=()=>dialog.close();
  $('classifier-family').onchange=()=>{familyId=$('classifier-family').value;versionKey='';renderModel()};
  $('classifier-version').onchange=()=>{versionKey=$('classifier-version').value;renderModel()};
  $('training-use-previous').onclick=()=>{selected=new Set(currentModel()?.training_images.map(i=>i.image_id)||[]);renderModel()};
  $('training-clear').onclick=()=>{selected.clear();renderModel()};
  $('classifier-settings').onclick=()=>{if(!inline)dialog.close();settings()};
  let repeatedTraining=null;
  async function trainRequest(body){
   const job=await api('run',body);
   if(job.reused){
    if(job.reuse_reason==='saved'){
     repeatedTraining={body,ref:job.model_ref};$('training-reuse-model').textContent=modelName(job.model_ref);$('training-reuse-error').textContent='';
     $('training-reuse-images').textContent=(body.training_images||[body.study]).map(id=>state().config.studies.find(i=>i.id===id)?.name||id).join(', ');
     $('training-reuse-dialog').showModal();
    }else{predictionBatch={results:[job],scope:JSON.stringify(context().path?.slice(0,2))};$('prediction-notice-text').textContent=predictionProgress([job],context().config.jobs);$('prediction-notice').hidden=false;$('prediction-force').hidden=$('prediction-view').hidden=true}
    await refresh();return null;
   }
   return job;
  }
  $('training-reuse-open').onclick=guard(async()=>{const ref=repeatedTraining.ref;$('training-reuse-dialog').close();dialog.close();await openImage(ref.image,ref.version);$('tab-output').click()});
  $('training-force-confirm').onclick=async()=>{const body={...repeatedTraining.body,force_retrain:true,label:'Forced retrain · '+repeatedTraining.body.label};$('training-force-confirm').disabled=true;try{await trainRequest(body);$('training-reuse-dialog').close();await refresh()}catch(e){$('training-reuse-error').textContent=e.message}finally{$('training-force-confirm').disabled=false}};
  $('train-selected-images').onclick=guard(async()=>{
   if(requireFiji())return;await flush();const {sid,draft}=context();
   const job=await trainRequest({study:sid,action:'train',training_images:[...selected],classifier_id:familyId||undefined,classifier_name:$('new-classifier-name').value,settings:draft.settings,label:$('classifier-experiment').value||'Training '+new Date().toLocaleTimeString()});
   if(!job)return;pendingFamily=job.classifier_family.id;pendingJob=job.id;versionKey='';$('classifier-notice').textContent='Training queued. Unused conditions will receive this classifier; existing assignments stay pinned.';await refresh();
  });
  $('application-classifier').onchange=()=>{applicationChoice=$('application-classifier').value;render()};
  $('predict-assigned').onclick=guard(async()=>{const c=context(),a=assignedTo(c.image),ref=applicationChoice==='assigned'?(a?.selection||a?.ref):assignmentChoices().find(v=>selectionKey(v.selection)===applicationChoice)?.selection;if(!ref)throw new Error('Choose a classifier.');await predictImages([c.image],ref)});
  $('classifier-export').onclick=guard(async()=>{const model=currentModel();if(!model)return;const r=await fetch('/api/segmentation/checkpoint?'+new URLSearchParams({study:model.ref.image,version:model.ref.version}));if(!r.ok)throw new Error((await r.json()).error);SegmentationViewer.download((model.family.name+'_'+model.label).replace(/[^\w.-]/g,'_')+'.zip',await r.blob())});
  async function trainCurrent(){
   if(requireFiji())return;await flush();const {sid,draft,image}=context();
   const own=versions().filter(v=>v.ref.image===sid&&(v.legacy_image===sid||v.training_images.length===1&&v.training_images[0].image_id===sid)).at(-1);
   await trainRequest({study:sid,action:'train',training_images:[sid],classifier_id:own?.family.id,classifier_name:image.name,settings:draft.settings,label:$('experiment-name').value.trim()||'Training '+new Date().toLocaleTimeString()});await refresh();
  }
  return{render,open,closeInline(){openEpoch++;if(inline){dialog.close();inline=false}},trainCurrent,trainRequest,applyToImages:predictImages,applyRequests,name:modelName,predictionContext,versionNotice};
 }};
})();
