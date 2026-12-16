/* Basic studies are planned as training-image → application-image rows. */
(() => {
 'use strict';
 const refKey=ref=>ref?.artifact?'artifact/'+ref.artifact:ref?ref.image+'/'+ref.version:'';
 const rowName=(row,index)=>row?.name_customized?row.name:'Training set '+(index+1);
 function classifierName(workflow,family,catalog=[]){
  const rows=workflow?.classifier_rows||[],index=rows.findIndex(r=>family?.id&&(r.classifier_id===family.id||r.id===family.id));
  if(index>=0)return rowName(rows[index],index)+(family?.origin?' · from '+family.origin.scope[1]:'');
  if(!family)return 'Unassigned training set';
  const previous=catalog.filter(f=>JSON.stringify(f.scope)===JSON.stringify(family.scope)&&!rows.some(r=>r.classifier_id===f.id));
  const number=previous.findIndex(f=>f.id===family.id);
  return 'Training set '+(number>=0?number+1:1);
 }
 const targets=row=>[...new Set([...(row.training_images||[]),...(row.apply_images||[])])];
 const prepareApply=rows=>rows.length>0&&rows.every(r=>r.source==='saved'&&!r.training_images.length);
 const selectTraining=(row,ids)=>({training_images:ids,apply_images:targets(row).filter(id=>!ids.includes(id))});
 function moveImage(row,id,from){
  const to=from==='training_images'?'apply_images':'training_images';
  return{[from]:(row[from]||[]).filter(i=>i!==id),[to]:[...new Set([...(row[to]||[]),id])]};
 }
 function suggestedRows(groups,rows,status={}){
  const used=new Set(rows.flatMap(targets));
  return groups.filter(g=>!g.conflict&&g.images.length&&!g.images.some(i=>used.has(i.id))).map(g=>{
   const score=i=>{const t=status[i.id]?.training;return t?.strokes?1000+(t.counts||[]).filter(Boolean).length:0};
   const chosen=[...g.images].sort((a,b)=>score(b)-score(a))[0];
   return{training_images:[chosen.id],apply_images:g.images.filter(i=>i.id!==chosen.id).map(i=>i.id)};
  });
 }
 function rebuiltRows(groups,rows,status={}){
  const saved=rows.filter(r=>r.source==='saved'),reserved=new Set(saved.flatMap(r=>r.apply_images));
  if(saved.length){
   const localGroups=groups.map(g=>({...g,images:g.images.filter(i=>!reserved.has(i.id))})).filter(g=>g.images.length);
   return[...saved.map(r=>({...r,label:r.name,reuse:r.classifier_id})),...rebuiltRows(localGroups,rows.filter(r=>r.source!=='saved'),status)];
  }
  const selected=[...new Set(rows.flatMap(r=>r.training_images||[]))];
  return groups.filter(g=>!g.conflict&&g.images.length).map(g=>{
   const ids=new Set(g.images.map(i=>i.id));let training=selected.filter(id=>ids.has(id));
   if(!training.length)training=suggestedRows([g],[],status)[0].training_images;
   const previous=rows.find(r=>JSON.stringify(r.training_images)===JSON.stringify(training));
   return{label:g.label||g.sample+' · '+g.condition,training_images:training,apply_images:g.images.filter(i=>!training.includes(i.id)).map(i=>i.id),reuse:previous?.classifier_id||null};
  });
 }
 function initialRows(workflow,groups,status={}){
  if(workflow?.mode!=='basic'||workflow.preparation_started!==false||workflow.classifier_rows?.length||!groups.length||groups.some(g=>g.conflict))return null;
  return rebuiltRows(groups,[],status);
 }
 function latestResults(entries,catalog){const latest=new Set(catalog.map(f=>refKey(f.versions.at(-1)?.ref)));return entries.filter(e=>latest.has(refKey(e.model_ref)))}
 function imageUses(rows){
  const uses=new Map();
  rows.forEach((row,index)=>{
   for(const [field,role]of [['training_images','training'],['apply_images','apply']])for(const id of row[field]||[]){
    if(!uses.has(id))uses.set(id,new Map());const families=uses.get(id),key=row.classifier_id||row.id;
    if(!families.has(key))families.set(key,{rows:new Set(),roles:new Set()});
    const use=families.get(key);use.rows.add(rowName(row,index));use.roles.add(role);
   }
  });
  return new Map([...uses].map(([id,families])=>[id,[...families.values()].map(use=>[...use.rows].join(', ')+' · '+[...use.roles].join(' + '))]));
 }
 function rowState(row,config){
  const images=new Map(config.studies.map(i=>[i.id,i])),training=row.training_images||[],apply=targets(row);
  const family=config.classifiers.find(f=>f.id===row.classifier_id),model=row.source==='saved'?family?.versions.find(v=>refKey(v.ref)===refKey(row.model_ref)):family?.versions.at(-1);
  if(row.source==='saved'){
   const applied=apply.filter(id=>(config.image_status?.[id]?.predictions||[]).some(p=>refKey(p.model_ref)===refKey(model?.ref))).length;
   return{family,model,ready:false,matches:Boolean(model),job:null,missing:[],applied,status:model?'Ready to apply':'Classifier unavailable',targets:apply,canApply:Boolean(model&&apply.length&&apply.every(id=>images.has(id)))};
  }
  const stats=training.map(id=>config.image_status?.[id]?.training),classes=stats[0]?.classes||[];
  const missing=training.filter((id,i)=>!images.has(id)||!stats[i]?.strokes);
  const compatible=stats.every(s=>JSON.stringify(s?.classes)===JSON.stringify(classes));
  const covered=classes.length>=2&&classes.every((_,c)=>stats.reduce((sum,s)=>sum+(s?.counts?.[c]||0),0)>0);
  const ready=training.length>0&&!missing.length&&compatible&&covered;
  const trained=model?.training_images||[],recorded=trained.map(i=>i.image_id);
  let matches=Boolean(model&&recorded.length===training.length&&training.every(id=>recorded.includes(id))&&trained.every(t=>t.stroke_signature&&t.stroke_signature===config.image_status?.[t.image_id]?.training?.stroke_signature));
  if(model?.legacy_image&&training.length===1&&training[0]===model.legacy_image)matches=!stats[0]?.pending;
  if(matches&&stats[0]?.settings)matches=Object.keys(model.settings).every(k=>JSON.stringify(model.settings[k])===JSON.stringify(stats[0].settings[k]));
  const job=config.jobs.find(j=>['queued','running'].includes(j.state)&&(j.basic_row===row.id||row.classifier_id&&j.classifier_family?.id===row.classifier_id));
  const applied=apply.filter(id=>(config.image_status?.[id]?.predictions||[]).some(p=>refKey(p.model_ref)===refKey(model?.ref))).length;
  const status=job?(job.state==='queued'?'Training queued':'Training…'):!training.length?'Choose training images':missing.length?'Label '+missing.length+' image'+(missing.length===1?'':'s'):!compatible?'Match class names across training images':!covered?'Add examples of every class':!model?'Ready to train ('+stats.reduce((n,s)=>n+(s?.strokes||0),0)+' strokes)':!matches?'Changes need training':'Trained';
  return{family,model,ready,matches,job,missing,applied,status,targets:apply,canApply:Boolean(ready&&model&&matches&&!job&&apply.length&&apply.every(id=>images.has(id)))};
 }
 function planState(rows,config){
  const states=rows.map(row=>({row,...rowState(row,config)}));
  const reviewable=states.filter(s=>s.ready&&s.model&&s.matches&&!s.job).map(s=>({...s,reviewImages:s.row.training_images.filter(id=>!(config.image_status?.[id]?.predictions||[]).some(p=>refKey(p.model_ref)===refKey(s.model.ref))&&!config.jobs.some(j=>j.study===id&&refKey(j.model_ref)===refKey(s.model.ref)&&['queued','running'].includes(j.state)))})).filter(s=>s.reviewImages.length);
  return{states,reviewable,trainable:states.filter(s=>s.ready&&!s.matches&&!s.job),applicable:states.filter(s=>s.canApply),total:states.length};
 }
 if(typeof module==='object')module.exports={rowName,classifierName,rowState,latestResults,imageUses,planState,suggestedRows,rebuiltRows,initialRows,moveImage,selectTraining,prepareApply};
 if(typeof document==='undefined')return;
 window.SegmentationBasic={rowName,classifierName,latestResults,mount({context,api,projectApi,flush,refresh,openImage,removeImage,setMode,models,requireFiji,fail}){
  const $=id=>document.getElementById(id);let signature='',guideSignature='',importSignature='',focusedRow='',picker=null,rebuild=null,busy=false,scope='',navigationEpoch=0;
  const node=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n};
  const guard=fn=>async()=>{try{$('basic-plan-error').textContent='';await fn()}catch(e){$('basic-plan-error').textContent=e.message;fail(e)}};
  const button=(text,fn)=>{const b=node('button',text);b.type='button';b.onclick=guard(fn);return b};
  const setup=SegmentationSetup.mount({context,api,projectApi,refresh,changed:()=>{importSignature='';render(true)},inspect:async image=>{await flush();await openImage(image.id);$('field-details').click()}});
  const classifierPicker=SegmentationClassifierPicker.mount({context,api,flush,refresh});
  const imageGroups=()=>context().workflow?.mode==='basic'?setup.groups():SegmentationImport.groupImages(context().images);
  const rows=()=>context().workflow?.classifier_rows||[];
  // A running older engine cannot serve newly added assets until restart.
  // Keep its existing training workflow usable while displaying that need.
  const memoryApi=window.SegmentationMemory||{stamp:()=>'',mount:({host})=>({update(){host.hidden=false;host.textContent='Restart Workbench for RAM estimates';host.className='hint'},confirm:async()=>true})};
  const memoryUI=memoryApi.mount({host:$('training-memory'),openSettings:()=>{$('runtime-open').click();$('memory_gb').focus()}});
  const memoryRows=items=>items.map(row=>({...row,name:rowName(row,rows().findIndex(r=>r.id===row.id))}));
  $('prepare-memory-settings').onclick=()=>{$('runtime-open').click();$('memory_gb').focus()};
  function memoryLabel(estimate,applying=false){
   const label=node('small',undefined,'seg-basic-row-status');
   if(context().memoryPending){label.textContent='Updating RAM estimate…';return label}
   if(!estimate?.available){label.textContent='RAM estimate unavailable';label.title=estimate?.reason||'Restart Workbench after Fiji jobs finish for RAM estimates.';return label}
   const limit=context().config.runtime.memory_gb,low=limit<estimate.lower_gb,tight=limit<estimate.upper_gb;
   label.textContent='RAM ≈ '+estimate.lower_gb.toFixed(1)+'–'+estimate.upper_gb.toFixed(1)+' GB'+(low?' · limit too low':tight?' · little headroom':'');
   label.classList.toggle('seg-memory-text-warning',tight);
   label.title=applying?(estimate.planned?'Planned settings; Apply rechecks the saved classifier. ':'')+'Largest target: '+estimate.target_name+'. Targets run sequentially.':'Estimated training and review memory for this set.';
   return label;
  }
  function activeRow(){return rows().find(r=>r.id===focusedRow&&r.source!=='saved')||rows().find(r=>r.source!=='saved'&&r.training_images.includes(context().sid))}
  async function update(body){const w=context().workflow;if(!context().config.basic_training_rows)throw new Error('Restart Workbench after Fiji jobs finish to enable training rows.');return api('basic-row',{project:w.project,name:w.name,...body})}
  async function prepareInitial(){
   if(busy||context().mode!=='prepare'||!initialRows(context().workflow,imageGroups()))return;
   const key=scope;busy=true;$('basic-plan-notice').textContent='Preparing training sets…';render(true);
   try{
    await setup.save();await flush();await refresh();if(scope!==key||context().mode!=='prepare')return;
    const c=context(),suggestions=initialRows(c.workflow,imageGroups(),c.config.image_status);if(!suggestions)return;
    if(!c.config.rebuild_training_sets)throw new Error('Restart Workbench after Fiji jobs finish to enable automatic preparation.');
    await api('rebuild-training-sets',{project:c.workflow.project,name:c.workflow.name,initialize:true,expected_rows:[],grouping_revision:c.workflow.grouping_revision||0,rows:suggestions});
    await refresh();if(scope===key)$('basic-plan-notice').textContent=suggestions.length+' training set'+(suggestions.length===1?'':'s')+' prepared. You can change the training images and targets below.';
   }finally{busy=false;if(scope===key&&$('basic-plan-notice').textContent==='Preparing training sets…')$('basic-plan-notice').textContent='';render(true)}
  }
  const renameDialog=node('dialog',undefined,'seg-set-rename-dialog'),renameForm=node('form'),renameTitle=node('h2','Rename training set'),renameLabel=node('label','Training-set name'),renameInput=node('input'),renameError=node('p',undefined,'seg-output-export-error'),renameActions=node('div',undefined,'seg-row');
  let renameTarget=null;renameTitle.id='seg-set-rename-title';renameDialog.setAttribute('aria-labelledby',renameTitle.id);renameInput.required=true;renameInput.maxLength=150;renameInput.id='seg-set-name';renameLabel.htmlFor=renameInput.id;
  const renameSave=node('button','Save name'),renameCancel=node('button','Cancel');renameSave.type='submit';renameCancel.type='button';renameCancel.onclick=()=>renameDialog.close();renameActions.append(renameCancel,renameSave);renameForm.append(renameTitle,renameLabel,renameInput,renameError,renameActions);renameDialog.append(renameForm);document.body.append(renameDialog);
  function renameSet(row,index){renameTarget={row:row.id,revision:row.revision,scope};renameInput.value=rowName(row,index);renameError.textContent='';renameDialog.showModal();renameInput.focus();renameInput.select()}
  renameForm.onsubmit=async event=>{event.preventDefault();renameSave.disabled=true;try{if(renameTarget.scope!==scope)throw new Error('The study changed. Reopen Rename in the selected study.');if(!context().config.training_set_names)throw new Error('Restart Workbench after Fiji jobs finish to enable training-set renaming.');await update({row:renameTarget.row,revision:renameTarget.revision,row_name:renameInput.value});renameDialog.close();await refresh()}catch(e){renameError.textContent=e.message}finally{renameSave.disabled=false}};
  async function label(row,id){const generation=++navigationEpoch,key=scope;focusedRow=row.id;await flush();if(generation!==navigationEpoch||key!==scope)return;await openImage(id||rowState(row,context().config).missing[0]||row.training_images[0]);if(generation!==navigationEpoch||key!==scope)return;setMode('train');renderGuide()}
  async function trainAll(){
   if(requireFiji()||busy)return;busy=true;const requestedScope=scope;let queued=0,reused=0,previews=0;
   try{
    await flush();await refresh();if(requestedScope!==scope)return;const c=context(),key=scope,plan=planState(rows(),c.config);if(!c.config.guided_training)throw new Error('Restart Workbench after Fiji jobs finish to enable the guided training workflow.');
    if(!plan.trainable.length&&!plan.reviewable.length){$('basic-training-notice').textContent=plan.states.every(s=>s.matches)?'All classifiers are current. Add more strokes or change settings to refine them.':'Add examples to every selected training image and cover all classes.';return}
    render(true);
    const estimateRows=memoryRows(plan.trainable.map(s=>s.row)),estimateStamp=memoryApi.stamp(estimateRows,c.config);
    if(!await memoryUI.confirm(estimateRows,c.config))return;
    await refresh();if(scope!==key)return;
    const latest=context(),latestRows=memoryRows(planState(rows(),latest.config).trainable.map(s=>s.row));
    if(latest.memoryPending||estimateStamp!==memoryApi.stamp(latestRows,latest.config))throw new Error('Training inputs or Fiji settings changed. Review them, then click Train again for an updated RAM estimate.');
    for(const s of plan.trainable){
     if(scope!==key)break;
     const result=await api('run',{study:s.row.training_images[0],action:'train',basic_row:s.row.id,training_images:s.row.training_images,label:rowName(s.row,rows().findIndex(r=>r.id===s.row.id)),settings:c.config.image_status[s.row.training_images[0]].training.settings});
     result.reused?reused++:queued++;
    }
    if(plan.reviewable.length&&scope===key){const requests=plan.reviewable.flatMap(s=>s.reviewImages.map(id=>({image:c.config.studies.find(i=>i.id===id),model_ref:s.model.ref})));const result=await models().applyRequests(requests,false,false,'training_review');previews=result?.queued||0}
    if(scope===key)$('basic-training-notice').textContent=queued+' classifiers queued'+(previews?' · '+previews+' missing training previews queued':'')+(reused?' · '+reused+' reused':'')+' · stay here to review each training image.';
   }finally{busy=false;await refresh();render(true)}
  }
  async function applyAll(){
   if(requireFiji()||busy)return;busy=true;const requestedScope=scope;let count=0;
   try{
    await flush();await refresh();if(requestedScope!==scope)return;const c=context(),key=scope,plan=planState(rows(),c.config);if(!c.config.guided_training)throw new Error('Restart Workbench after Fiji jobs finish to enable the guided training workflow.');
    if(!plan.applicable.length)return;render(true);
    const requests=plan.applicable.flatMap(s=>c.config.studies.filter(i=>s.targets.includes(i.id)).map(image=>({image,model_ref:s.row?.source==='saved'||!s.family?s.model.ref:{family:s.family.id,follow_latest:true}})));
    const result=await models().applyRequests(requests);if(!result)return;
    count=plan.applicable.length;
    if(scope===key){$('basic-training-notice').textContent=count+' / '+plan.total+' classifiers applied'+(count<plan.total?' · incomplete sets skipped':'');setMode('output')}
   }finally{busy=false;await refresh();render(true)}
  }
  function openPicker(row,field){
   const c=context();picker={row:structuredClone(row),field,project:c.workflow.project,name:c.workflow.name,selected:new Set(row[field])};
   $('basic-images-title').textContent=field==='training_images'?'Choose training images':row.source==='saved'?'Choose application images':'Choose additional images';$('basic-images-help').textContent=field==='training_images'?'Choose one or more images. Mark examples on each, using the same classes; training uses the first image’s settings. Training images always receive their own classifier.':row.source==='saved'?'Choose images to receive the saved classifier. Their annotations do not change.':'Training images are included automatically. Choose additional images to receive this classifier. Existing matching results are reused.';
   $('basic-images-error').textContent='';const list=$('basic-images-list');list.replaceChildren();
   for(const group of imageGroups()){
    const section=node('section',undefined,'seg-picker-group'),heading=node('h3',group.label||group.sample+' · '+(group.condition||'Unspecified condition'));section.append(heading);list.append(section);
    for(const image of group.images){
    const label=node('label',image.name,'seg-basic-image-choice'),check=node('input');
    const automatic=field==='apply_images'&&row.training_images.includes(image.id);
    check.type='checkbox';check.value=image.id;check.checked=automatic||picker.selected.has(image.id);check.disabled=automatic;
    check.onchange=()=>{if(check.checked)picker.selected.add(image.id);else picker.selected.delete(image.id)};
    SegmentationImagePreview.attach(label,image);label.prepend(check);
    const count=c.config.image_status?.[image.id]?.training?.strokes||0;
    label.querySelector('.seg-image-label-text').append(node('small',(automatic?'S · included automatically · ':'')+count+' strokes · '+image.width+' × '+image.height+' px'));
    section.append(label);
   }}
   $('basic-images-other').hidden=field==='training_images';$('basic-images-dialog').showModal();
  }
  $('basic-images-none').onclick=()=>{picker.selected.clear();for(const input of $('basic-images-list').querySelectorAll('input'))input.checked=input.disabled};
  $('basic-images-other').onclick=()=>{picker.selected=new Set(context().images.filter(i=>!picker.row.training_images.includes(i.id)).map(i=>i.id));for(const input of $('basic-images-list').querySelectorAll('input'))input.checked=input.disabled||picker.selected.has(input.value)};
  $('basic-images-save').onclick=async()=>{if(!picker)return;const p=picker;$('basic-images-save').disabled=true;try{if(p.project!==context().workflow?.project||p.name!==context().workflow?.name)throw new Error('Study selection changed. Reopen the image chooser.');const selection=p.field==='training_images'?selectTraining(p.row,[...p.selected]):{[p.field]:[...p.selected]};await update({row:p.row.id,revision:p.row.revision,...selection});$('basic-images-dialog').close();picker=null;await refresh();render(true)}catch(e){$('basic-images-error').textContent=e.message}finally{$('basic-images-save').disabled=false}};
   $('basic-row-add').onclick=guard(async()=>{await update({});await refresh();render(true)});
  $('basic-build-sets').onclick=guard(async()=>{
   if(busy)return;busy=true;const key=scope;render(true);
   try{
    await setup.save();await flush();await refresh();if(scope!==key)return;
    const c=context(),suggestions=rebuiltRows(imageGroups(),rows(),c.config.image_status);
    rebuild={scope:key,project:c.workflow.project,name:c.workflow.name,expected_rows:structuredClone(rows()),grouping_revision:c.workflow.grouping_revision||0,rows:suggestions};
    $('basic-rebuild-summary').textContent=rows().length+' current set'+(rows().length===1?'':'s')+' → '+suggestions.length+' grouped set'+(suggestions.length===1?'':'s')+'. Review the training choices below; you can edit them afterwards.';
    $('basic-rebuild-membership').textContent=suggestions.some(r=>r.source==='saved')?'Saved-classifier rows keep their models and targets. Remaining images are grouped into local training sets.':'Each image belongs to one new set. Manual overlaps and target selections are replaced by these groups.';
    $('basic-rebuild-error').textContent='';const body=$('basic-rebuild-rows');body.replaceChildren();
    const names=ids=>ids.map(id=>c.images.find(i=>i.id===id)?.name||id).join(', ');
    for(const s of suggestions){const tr=node('tr'),training=node('td',s.source==='saved'?'Use saved classifier':names(s.training_images));training.append(node('small',s.source==='saved'?'Keep classifier and targets':s.reuse?'Keep classifier':'Needs training','hint'));tr.append(node('td',s.label),training,node('td',names(s.apply_images)||'Self only'));body.append(tr)}
    $('basic-rebuild-confirm').textContent=rows().length?'Rebuild sets':'Create sets';$('basic-rebuild-dialog').showModal();
   }finally{busy=false;render(true)}
  });
  $('basic-rebuild-confirm').onclick=async()=>{
   if(busy||!rebuild)return;busy=true;$('basic-rebuild-confirm').disabled=true;
   try{if(rebuild.scope!==scope)throw new Error('Study changed. Reopen the rebuild preview.');if(!context().config.rebuild_training_sets)throw new Error('Restart Workbench after Fiji jobs finish to enable rebuilding training sets.');
    await api('rebuild-training-sets',rebuild);$('basic-rebuild-dialog').close();focusedRow='';guideSignature='';$('basic-plan-notice').textContent=rebuild.rows.length+' set'+(rebuild.rows.length===1?'':'s')+' prepared.'+(rebuild.rows.every(r=>r.source==='saved')?' Saved classifiers and targets retained.':' Review the training selections, then continue to Train.');rebuild=null;await refresh();
   }catch(e){$('basic-rebuild-error').textContent=e.message}finally{busy=false;$('basic-rebuild-confirm').disabled=false;render(true)}
  };
  function renderImported(){
   const c=context(),groups=imageGroups(),sig=JSON.stringify([groups,busy,c.config.image_removal]);if(sig===importSignature)return;importSignature=sig;
   const host=$('seg-imported-images');host.replaceChildren();
   for(const group of groups){
    const section=node('section',undefined,'seg-imported-group'),heading=node('h3',(group.label||group.sample+' · '+(group.condition||'Unspecified condition'))+' · '+group.images.length+' image'+(group.images.length===1?'':'s'));
    section.append(heading);if(group.conflict){const warning=node('p','Conflicting condition metadata · review before building a set','hint');warning.title=group.evidence;section.append(warning)}
    const grid=node('div',undefined,'seg-imported-grid');
    for(const image of group.images){
     const card=button(image.name,async()=>{const generation=++navigationEpoch,key=scope;await flush();if(generation!==navigationEpoch||key!==scope)return;await openImage(image.id);if(generation!==navigationEpoch||key!==scope)return;$('field-details').click()});
     card.title='Image details · edit sample and condition';card.disabled=busy;SegmentationImagePreview.attach(card,image);
     card.querySelector('.seg-image-label-text').append(node('small',image.width+' × '+image.height+' px'));
     const wrapper=node('div',undefined,'seg-imported-card'),remove=button('Remove',async()=>{if(busy)return;busy=true;render(true);try{await removeImage(image.id)}finally{busy=false;render(true)}});
     remove.setAttribute('aria-label','Remove '+image.name+' from study');remove.title=c.config.image_removal?'Remove from this study; original files, strokes and results are kept. You can undo or restore it.':'Restart Workbench to enable image removal.';remove.disabled=busy||!c.config.image_removal;wrapper.append(card,remove);grid.append(wrapper);
    }
    section.append(grid);host.append(section);
   }
  }
  function renderGuide(){
   const c=context(),row=activeRow(),host=$('basic-training-guide');host.hidden=c.workflow?.mode!=='basic'||c.mode!=='train'||!rows().some(r=>r.source!=='saved');if(host.hidden)return;
   const trainingRows=rows().filter(r=>r.source!=='saved'),plan=planState(rows(),c.config),index=trainingRows.findIndex(r=>r.id===row?.id),ids=row?.training_images||[];
   const guideKey=JSON.stringify([c.sid,row?.id,rows().map((r,i)=>rowName(r,i)),plan.states.map(s=>[s.row.id,s.row.training_images,s.status])]);if(guideKey!==guideSignature){guideSignature=guideKey;
   const label='Training set '+(index+1)+' of '+trainingRows.length+' · Image '+(ids.indexOf(c.sid)+1)+' of '+ids.length;
   host.replaceChildren(node('strong',label));
   const sets=node('select');sets.setAttribute('aria-label','Training set');
   trainingRows.forEach(r=>{const o=node('option',rowName(r,rows().indexOf(r))+' · '+rowState(r,c.config).status);o.value=r.id;o.disabled=!r.training_images.length;sets.append(o)});sets.value=row?.id||'';sets.onchange=guard(()=>labelImage(rows().find(r=>r.id===sets.value)));host.append(sets);
   const next=trainingRows.slice(index+1).find(r=>r.training_images.length);if(next)host.append(button('Next training set →',()=>labelImage(next)));
   host.append(node('span','Training images only · these overlays help refinement, not independent validation.','hint'));
   }
   $('train').textContent='Train classifiers';$('train').title=plan.trainable.length+' sets need training; unchanged classifiers are reused';$('train').disabled=busy||(!plan.trainable.length&&!plan.reviewable.length);if(plan.reviewable.length&&!plan.trainable.length){$('train').textContent='Generate training previews';$('train').title='Reuse trained classifiers to restore missing review overlays.'}
   const apply=$('basic-apply-classifiers'),n=plan.applicable.length;apply.disabled=busy||!n;apply.textContent=n===plan.total&&n?'Apply classifiers':'Apply '+n+' of '+plan.total+' classifiers';apply.className=n===plan.total&&n?'seg-train-button':'seg-older-action';apply.title=n<plan.total?'Other sets need training or application targets. Only ready classifiers will run.':'All training sets are current.';
   $('basic-readiness').textContent=n<plan.total?(plan.total-n)+' sets need training or targets':'';
   const estimateRows=plan.trainable.length?plan.trainable.map(s=>s.row):row?[row]:[];
   memoryUI.update(memoryRows(estimateRows),c.config,c.memoryPending);
  }
  async function labelImage(row){if(row)await label(row,row.training_images[0])}
  function render(force=false){
   const c=context(),basic=c.workflow?.mode==='basic',nextScope=JSON.stringify(c.selection||[c.workflow?.project,c.workflow?.name]);if(scope!==nextScope){focusedRow='';scope=nextScope;signature='';guideSignature='';importSignature='';$('basic-training-notice').textContent='';$('basic-plan-notice').textContent=''}
   $('advanced-prepare-empty').hidden=basic||c.mode!=='prepare'||Boolean(c.sid);$('basic-plan').hidden=!basic||c.mode!=='prepare';$('basic-import-stage').hidden=c.mode!=='import';
   $('basic-import-summary').textContent=c.images.length?c.images.length+' images in this study · '+(basic?'grouped using Prepare settings.':'grouped by sample and condition.')+' Select a card to review its details.':'Choose the images you want to work with.';$('basic-import-next').disabled=!c.images.length;setup.render();renderImported();
   $('basic-current-image').textContent=c.config.studies.find(i=>i.id===c.sid)?.name||'Choose an image in Prepare';
   const navigation=navigationImages(),index=navigation.indexOf(c.sid);$('basic-image-prev').disabled=index<=0;$('basic-image-next').disabled=index<0||index>=navigation.length-1;$('basic-image-details').disabled=!c.sid;
   renderGuide();if(!basic)return;
   $('prepare-memory-settings').textContent='Fiji RAM limit: '+(c.config.runtime?.memory_gb||'—')+' GB…';
   const state=JSON.stringify([c.workflow,c.images,c.config.classifiers,c.config.image_status,c.config.runtime,c.config.preparation_memory,c.memoryPending,c.config.jobs.map(j=>[j.id,j.state,j.stage]),c.sid,busy]);if(!force&&state===signature)return;signature=state;
   const groups=imageGroups();
   const borrowed=rows().some(r=>r.source==='saved');$('basic-build-sets').disabled=busy||!c.config.basic_training_rows||!groups.length;$('basic-build-sets').textContent=rows().length?'Rebuild from groups…':'Create sets from groups…';$('basic-build-sets').title=borrowed?'Keep saved-classifier rows and their targets; rebuild local training sets for remaining images.':'Preview '+groups.length+' grouped sets, then replace the preparation rows. Saved classifiers and outputs are kept.';
   $('basic-row-add').disabled=busy||!c.config.basic_training_rows;$('basic-plan-summary').textContent=c.images.length+' images · one row per training set';$('basic-prepare-next-top').disabled=$('basic-prepare-next').disabled=busy||!rows().some(r=>r.training_images.length); const body=$('basic-plan-rows');body.replaceChildren();
   const shared=imageUses(rows());
   const direct=prepareApply(rows()),plan=planState(rows(),c.config);for(const id of ['basic-prepare-next-top','basic-prepare-next'])$(id).hidden=direct;
   for(const b of prepareButtons){b.hidden=!direct;b.disabled=busy||!plan.applicable.length;b.textContent=plan.applicable.length===plan.total?'Apply classifiers →':'Apply '+plan.applicable.length+' of '+plan.total+' classifiers →'}
   for(const [index,row]of rows().entries()){
    const s=rowState(row,c.config),tr=node('tr'),left=node('td'),right=node('td');
    const heading=node('div',undefined,'seg-basic-set-heading'),rename=button('Rename',()=>renameSet(row,index));rename.disabled=busy||Boolean(s.job);rename.setAttribute('aria-label','Rename '+rowName(row,index));heading.append(node('strong',rowName(row,index)),rename);left.append(heading);
    const sourceActions=node('div',undefined,'seg-row'),reuse=button(row.source==='saved'?'Change classifier…':'Use existing classifier…',()=>classifierPicker.open(row));reuse.disabled=busy||Boolean(s.job);sourceActions.append(reuse);
    if(s.model){const download=button('Export classifier…',async()=>{const exportScope=scope;busy=true;$('basic-plan-notice').textContent='Exporting classifier…';render(true);try{const record=await classifierPicker.export(s.model.ref),link=node('a','Download classifier');link.href=record.download;link.download=record.filename;if(scope===exportScope)$('basic-plan-notice').replaceChildren(link)}catch(e){if(scope===exportScope)$('basic-plan-notice').textContent='';throw e}finally{busy=false;render(true)}});download.disabled=busy;sourceActions.append(download)}
    left.append(sourceActions);
    if(row.source==='saved'){
     const origin=s.model?.origin;left.append(node('p',origin?'From '+origin.scope[1]+' · '+origin.name:'Saved classifier'),node('small',s.status,'seg-basic-row-status'));
     const local=button('Train here instead…',async()=>{const changed=await update({row:row.id,revision:row.revision,source:'training'});await refresh();openPicker(changed,'training_images')});local.disabled=busy;left.append(local);
    }
    for(const [cell,field]of [[left,'training_images'],[right,'apply_images']]){
     if(row.source==='saved'&&field==='training_images')continue;
     const chips=node('div',undefined,'seg-basic-chips'),ids=field==='apply_images'?row[field].filter(id=>!row.training_images.includes(id)):row[field];for(const id of ids){
      const image=c.config.studies.find(i=>i.id===id),chip=button(image?.name||'Removed image',()=>field==='training_images'?label(row,id):openImage(id).then(()=>setMode('output')));chip.disabled=!image;if(image)SegmentationImagePreview.attach(chip,image);
      const uses=shared.get(id)||[],self=row.training_images.includes(id);
       const wrapper=node('span',undefined,'seg-basic-image-use'),help=node('span',undefined,'settings-help');
       const description='Selected for '+uses.length+' classifiers: '+uses.join('; ')+'.';
       const badge=node('button',uses.length+'×','seg-shared-image-badge'),popup=node('span',description,'settings-help-popup');
       badge.type='button';badge.setAttribute('aria-label',description);popup.setAttribute('role','tooltip');
       if(uses.length>1)help.append(badge,popup);const badges=node('span',undefined,'seg-card-badges');wrapper.append(chip,badges);badges.append(help);if(self)badges.append(SegmentationImagePreview.badge('S','Self-applied automatically: this image trains and receives the same classifier. These results help refine training; they are not independent validation. Exclude them using Include self-applied results in Output before exporting.'))
       const move=button(field==='training_images'?'→':'←',async()=>{if(busy)return;busy=true;render(true);try{await update({row:row.id,revision:row.revision,...moveImage(row,id,field)});await refresh()}finally{busy=false;render(true)}});
       move.className='seg-card-move';move.title='Move '+(image?.name||'image')+(field==='training_images'?' to Apply to':' to Train on')+(s.model?' · retraining will be needed':'');move.setAttribute('aria-label',move.title);move.disabled=busy||Boolean(s.job);if(row.source!=='saved')wrapper.append(move);chips.append(wrapper);
     }
     if(!ids.length)chips.append(node('span',field==='training_images'?'Choose images to label':'No additional images','hint'));cell.append(chips);
     const actions=node('div',undefined,'seg-row');const choose=button('Choose images…',()=>openPicker(row,field));choose.disabled=busy||Boolean(s.job);actions.append(choose);
     if(field==='training_images'){
      if(!s.model&&!s.job)actions.append(button('Remove row',async()=>{await update({row:row.id,revision:row.revision,remove:true});await refresh()}));
      const group=groups.find(g=>g.images.some(i=>i.id===row.training_images[0])),same=group&&row.training_images.every(id=>group.images.some(i=>i.id===id));
      cell.append(actions,node('small',(same?(group.label||group.sample+' / '+(group.condition||'Unspecified'))+' · ':'')+s.status,'seg-basic-row-status'));
     }else cell.append(actions,node('small',s.model?s.applied+' / '+s.targets.length+' results current':'Training images are also applied automatically','seg-basic-row-status'));

    }
    if(row.source!=='saved')left.append(memoryLabel(c.config.training_memory?.[row.id]));
    right.append(memoryLabel(c.config.preparation_memory?.[row.id],true));
    tr.append(left,right);body.append(tr);
   }
   $('basic-plan-empty').hidden=Boolean(rows().length);
  }
  function navigationImages(){const c=context();return c.mode==='train'?(activeRow()?.training_images||[]):c.images.map(i=>i.id)}
  const prepareButtons=['basic-prepare-next-top','basic-prepare-next'].map(id=>{const b=button('Apply classifiers →',applyAll);b.hidden=true;b.className='seg-train-button';$(id).after(b);return b});
  for(const[id,step]of [['basic-image-prev',-1],['basic-image-next',1]])$(id).onclick=guard(async()=>{const ids=navigationImages(),i=ids.indexOf(context().sid),id=ids[i+step];if(id)await openImage(id)});
  $('basic-prepare-next-top').onclick=$('basic-prepare-next').onclick=guard(()=>labelImage(rows().find(r=>r.training_images.length)));$('basic-apply-classifiers').onclick=guard(applyAll);
  $('basic-image-details').onclick=()=>$('field-details').click();$('basic-back-prepare').onclick=() =>setMode('prepare');$('basic-import-next').onclick=()=>setMode('prepare');
  return{render,prepare:guard(prepareInitial),activeModel:()=>rowState(activeRow()||{},context().config).model,openSettings:async()=>{const row=activeRow();if(row?.training_images.length&&context().sid!==row.training_images[0])await label(row,row.training_images[0]);$('training-settings').showPopover()},enterTraining:async()=>{const row=activeRow()||rows().find(r=>r.training_images.length);if(row)await label(row);else setMode('prepare')},trainCurrent:()=>{const row=activeRow();if(!row||!row.training_images.includes(context().sid))throw new Error('Add this image to a training row first.');return trainAll()}};
 }};
})();
