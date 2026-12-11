/* Basic studies are planned as training-image → application-image rows. */
(() => {
 'use strict';
 const refKey=ref=>ref?ref.image+'/'+ref.version:'';
 function latestResults(entries,catalog){const latest=new Set(catalog.map(f=>refKey(f.versions.at(-1)?.ref)));return entries.filter(e=>latest.has(refKey(e.model_ref)))}
 function imageUses(rows){
  const uses=new Map();
  rows.forEach((row,index)=>{
   for(const [field,role]of [['training_images','training'],['apply_images','apply']])for(const id of row[field]||[]){
    if(!uses.has(id))uses.set(id,new Map());const families=uses.get(id),key=row.classifier_id||row.id;
    if(!families.has(key))families.set(key,{rows:new Set(),roles:new Set()});
    const use=families.get(key);use.rows.add('Row '+(index+1));use.roles.add(role);
   }
  });
  return new Map([...uses].map(([id,families])=>[id,[...families.values()].map(use=>[...use.rows].join(', ')+' · '+[...use.roles].join(' + '))]));
 }
 function rowState(row,config){
  const images=new Map(config.studies.map(i=>[i.id,i])),training=row.training_images||[],targets=row.apply_images||[];
  const family=config.classifiers.find(f=>f.id===row.classifier_id),model=family?.versions.at(-1);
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
  const applied=targets.filter(id=>(config.image_status?.[id]?.predictions||[]).some(p=>refKey(p.model_ref)===refKey(model?.ref))).length;
  const status=job?(job.state==='queued'?'Training queued':'Training…'):!training.length?'Choose training images':missing.length?'Label '+missing.length+' image'+(missing.length===1?'':'s'):!compatible?'Match class names across training images':!covered?'Add examples of every class':!model?'Ready to train':!matches?'Changes need training':'v'+model.number+' · latest';
  return{family,model,ready,matches,job,missing,applied,status,canApply:Boolean(ready&&model&&matches&&!job&&targets.length&&targets.every(id=>images.has(id)))};
 }
 function planState(rows,config){
  const states=rows.map(row=>({row,...rowState(row,config)}));
  const reviewable=states.filter(s=>s.ready&&s.model&&s.matches&&!s.job).map(s=>({...s,reviewImages:s.row.training_images.filter(id=>!(config.image_status?.[id]?.predictions||[]).some(p=>refKey(p.model_ref)===refKey(s.model.ref))&&!config.jobs.some(j=>j.study===id&&refKey(j.model_ref)===refKey(s.model.ref)&&['queued','running'].includes(j.state)))})).filter(s=>s.reviewImages.length);
  return{states,reviewable,trainable:states.filter(s=>s.ready&&!s.matches&&!s.job),applicable:states.filter(s=>s.canApply),total:states.length};
 }
 if(typeof module==='object')module.exports={rowState,latestResults,imageUses,planState};
 if(typeof document==='undefined')return;
 window.SegmentationBasic={latestResults,mount({context,api,flush,refresh,openImage,setMode,models,requireFiji,fail}){
  const $=id=>document.getElementById(id);let signature='',guideSignature='',focusedRow='',picker=null,busy=false,scope='',navigationEpoch=0;
  const node=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n};
  const guard=fn=>async()=>{try{$('basic-plan-error').textContent='';await fn()}catch(e){$('basic-plan-error').textContent=e.message;fail(e)}};
  const button=(text,fn)=>{const b=node('button',text);b.type='button';b.onclick=guard(fn);return b};
  const rows=()=>context().workflow?.classifier_rows||[];
  function activeRow(){return rows().find(r=>r.id===focusedRow)||rows().find(r=>r.training_images.includes(context().sid))}
  async function update(body){const w=context().workflow;if(!context().config.basic_training_rows)throw new Error('Restart Workbench after Fiji jobs finish to enable training rows.');return api('basic-row',{project:w.project,name:w.name,...body})}
  async function label(row,id){const generation=++navigationEpoch,key=scope;focusedRow=row.id;await flush();if(generation!==navigationEpoch||key!==scope)return;await openImage(id||rowState(row,context().config).missing[0]||row.training_images[0]);if(generation!==navigationEpoch||key!==scope)return;setMode('train');renderGuide()}
  async function trainAll(){
   if(requireFiji()||busy)return;const requestedScope=scope;await flush();await refresh();if(requestedScope!==scope)return;const c=context(),key=scope,plan=planState(rows(),c.config);if(!c.config.guided_training)throw new Error('Restart Workbench after Fiji jobs finish to enable the guided training workflow.');
   if(!plan.trainable.length&&!plan.reviewable.length){$('basic-training-notice').textContent=plan.states.every(s=>s.matches)?'All classifiers are current. Add more strokes or change settings to refine them.':'Add examples to every selected training image and cover all classes.';return}
   busy=true;render(true);let queued=0,reused=0,previews=0;
   try{
    for(const s of plan.trainable){
     if(scope!==key)break;
     const result=await api('run',{study:s.row.training_images[0],action:'train',basic_row:s.row.id,training_images:s.row.training_images,label:$('experiment-name').value.trim()||s.row.name,settings:c.config.image_status[s.row.training_images[0]].training.settings});
     result.reused?reused++:queued++;
    }
    for(const s of plan.reviewable)for(const id of s.reviewImages){if(scope!==key)break;await api('run',{study:id,action:'predict',model_ref:s.model.ref,purpose:'training_review',label:'Training review'});previews++}
    if(scope===key)$('basic-training-notice').textContent=queued+' classifiers queued'+(previews?' · '+previews+' missing training previews queued':'')+(reused?' · '+reused+' reused':'')+' · stay here to review each training image.';
   }finally{busy=false;await refresh();render(true)}
  }
  async function applyAll(){
   if(requireFiji()||busy)return;const requestedScope=scope;await flush();await refresh();if(requestedScope!==scope)return;const c=context(),key=scope,plan=planState(rows(),c.config);if(!c.config.guided_training)throw new Error('Restart Workbench after Fiji jobs finish to enable the guided training workflow.');
   if(!plan.applicable.length)return;busy=true;render(true);let count=0;
   try{
    for(const s of plan.applicable){
     if(scope!==key)break;
     const images=c.config.studies.filter(i=>s.row.apply_images.includes(i.id));
     await models().applyToImages(images,s.model.ref);count++;
    }
    if(scope===key){$('basic-training-notice').textContent=count+' / '+plan.total+' classifiers applied'+(count<plan.total?' · incomplete sets skipped':'');setMode('output')}
   }finally{busy=false;await refresh();render(true)}
  }
  function openPicker(row,field){
   const c=context();picker={row:structuredClone(row),field,project:c.workflow.project,name:c.workflow.name,selected:new Set(row[field])};
   $('basic-images-title').textContent=field==='training_images'?'Choose training images':'Choose images to apply to';$('basic-images-help').textContent=field==='training_images'?'Mark examples on each selected image. All selected images must use the same classes; training uses the first image’s settings.':'Only checked images receive this classifier. Existing matching results are reused.';
   $('basic-images-error').textContent='';const list=$('basic-images-list');list.replaceChildren();
   for(const image of c.images){
    const label=node('label',image.name,'seg-basic-image-choice'),check=node('input');
    check.type='checkbox';check.value=image.id;check.checked=picker.selected.has(image.id);
    check.onchange=()=>{if(check.checked)picker.selected.add(image.id);else picker.selected.delete(image.id)};
    SegmentationImagePreview.attach(label,image);label.prepend(check);
    const count=c.config.image_status?.[image.id]?.training?.strokes||0;
    label.querySelector('.seg-image-label-text').append(node('small',count+' strokes · '+image.width+' × '+image.height+' px'));
    list.append(label);
   }
   $('basic-images-other').hidden=field==='training_images';$('basic-images-dialog').showModal();
  }
  $('basic-images-none').onclick=()=>{picker.selected.clear();for(const input of $('basic-images-list').querySelectorAll('input'))input.checked=false};
  $('basic-images-other').onclick=()=>{picker.selected=new Set(context().images.filter(i=>!picker.row.training_images.includes(i.id)).map(i=>i.id));for(const input of $('basic-images-list').querySelectorAll('input'))input.checked=picker.selected.has(input.value)};
  $('basic-images-save').onclick=async()=>{if(!picker)return;const p=picker;$('basic-images-save').disabled=true;try{if(p.project!==context().workflow?.project||p.name!==context().workflow?.name)throw new Error('Study selection changed. Reopen the image chooser.');await update({row:p.row.id,revision:p.row.revision,[p.field]:[...p.selected]});$('basic-images-dialog').close();picker=null;await refresh();render(true)}catch(e){$('basic-images-error').textContent=e.message}finally{$('basic-images-save').disabled=false}};
  $('basic-row-add').onclick=guard(async()=>{const row=await update({});await refresh();render(true);openPicker(row,'training_images')});
  function renderGuide(){
   const c=context(),row=activeRow(),host=$('basic-training-guide');host.hidden=c.workflow?.mode!=='basic'||c.mode!=='train';if(host.hidden)return;
   const plan=planState(rows(),c.config),index=rows().findIndex(r=>r.id===row?.id),ids=row?.training_images||[];
   const guideKey=JSON.stringify([c.sid,row?.id,plan.states.map(s=>[s.row.id,s.row.training_images,s.status])]);if(guideKey!==guideSignature){guideSignature=guideKey;
   const label='Training set '+(index+1)+' of '+rows().length+' · Image '+(ids.indexOf(c.sid)+1)+' of '+ids.length;
   host.replaceChildren(node('strong',label));
   const sets=node('select');sets.setAttribute('aria-label','Training set');
   rows().forEach((r,i)=>{const o=node('option','Set '+(i+1)+' · '+rowState(r,c.config).status);o.value=r.id;o.disabled=!r.training_images.length;sets.append(o)});sets.value=row?.id||'';sets.onchange=guard(()=>labelImage(rows().find(r=>r.id===sets.value)));host.append(sets);
   const next=rows().slice(index+1).find(r=>r.training_images.length);if(next)host.append(button('Next training set →',()=>labelImage(next)));
   host.append(node('span','Training images only · these overlays help refinement, not independent validation.','hint'));
   }
   $('train').textContent='Train classifiers';$('train').title=plan.trainable.length+' sets need training; unchanged classifiers are reused';$('train').disabled=busy||(!plan.trainable.length&&!plan.reviewable.length);if(plan.reviewable.length&&!plan.trainable.length){$('train').textContent='Generate training previews';$('train').title='Reuse trained classifiers to restore missing review overlays.'}
   const apply=$('basic-apply-classifiers'),n=plan.applicable.length;apply.disabled=busy||!n;apply.textContent=n===plan.total&&n?'Apply classifiers':'Apply '+n+' of '+plan.total+' classifiers';apply.className=n===plan.total&&n?'seg-train-button':'seg-older-action';apply.title=n<plan.total?'Other sets need training or application targets. Only ready classifiers will run.':'All training sets are current.';
   $('basic-readiness').textContent=n<plan.total?(plan.total-n)+' sets need training or targets':'';
  }
  async function labelImage(row){if(row)await label(row,row.training_images[0])}
  function render(force=false){
   const c=context(),basic=c.workflow?.mode==='basic',nextScope=JSON.stringify([c.workflow?.project,c.workflow?.name]);if(scope!==nextScope){focusedRow='';scope=nextScope;signature='';guideSignature='';$('basic-training-notice').textContent='';$('basic-plan-notice').textContent=''}
   $('advanced-prepare-empty').hidden=basic||c.mode!=='prepare'||Boolean(c.sid);$('basic-plan').hidden=!basic||c.mode!=='prepare';$('basic-import-stage').hidden=c.mode!=='import';
   $('basic-import-summary').textContent=c.images.length?c.images.length+' images in this study. Add more, or continue to Prepare.':'Choose the images you want to work with.';$('basic-import-next').disabled=!c.images.length;
   $('basic-current-image').textContent=c.config.studies.find(i=>i.id===c.sid)?.name||'Choose an image in Prepare';
   const navigation=navigationImages(),index=navigation.indexOf(c.sid);$('basic-image-prev').disabled=index<=0;$('basic-image-next').disabled=index<0||index>=navigation.length-1;$('basic-image-details').disabled=!c.sid;
   renderGuide();if(!basic)return;
   const state=JSON.stringify([c.workflow,c.config.classifiers,c.config.image_status,c.config.jobs.map(j=>[j.id,j.state,j.stage]),c.sid,busy]);if(!force&&state===signature)return;signature=state;
   $('basic-row-add').disabled=!c.config.basic_training_rows;$('basic-plan-summary').textContent=c.images.length+' images · one row per training set';$('basic-prepare-next').disabled=!rows().some(r=>r.training_images.length); const body=$('basic-plan-rows');body.replaceChildren();
   const shared=imageUses(rows());
   for(const [index,row]of rows().entries()){
    const s=rowState(row,c.config),tr=node('tr'),left=node('td'),right=node('td');
    for(const [cell,field]of [[left,'training_images'],[right,'apply_images']]){
     const chips=node('div',undefined,'seg-basic-chips');for(const id of row[field]){
      const image=c.config.studies.find(i=>i.id===id),chip=button(image?.name||'Removed image',()=>field==='training_images'?label(row,id):openImage(id).then(()=>setMode('output')));chip.disabled=!image;if(image)SegmentationImagePreview.attach(chip,image);
      const uses=shared.get(id)||[],self=row.training_images.includes(id)&&row.apply_images.includes(id);if(uses.length>1||self){
       const wrapper=node('span',undefined,'seg-basic-image-use'),help=node('span',undefined,'settings-help');
       const description='Selected for '+uses.length+' classifiers: '+uses.join('; ')+'.';
       const badge=node('button',uses.length+'×','seg-shared-image-badge'),popup=node('span',description,'settings-help-popup');
       badge.type='button';badge.setAttribute('aria-label',description);popup.setAttribute('role','tooltip');
       if(uses.length>1)help.append(badge,popup);const badges=node('span',undefined,'seg-card-badges');wrapper.append(chip,badges);badges.append(help);if(self){const tag=node('span','S','seg-self-badge');tag.tabIndex=0;tag.title='Self-applied: this image is selected to train and receive this classifier.';tag.setAttribute('aria-label',tag.title);badges.append(tag)}chips.append(wrapper);
      }else chips.append(chip);
     }
     if(!row[field].length)chips.append(node('span',field==='training_images'?'Choose images to label':'Choose target images','hint'));cell.append(chips);
     const actions=node('div',undefined,'seg-row');const choose=button('Choose images…',()=>openPicker(row,field));choose.disabled=busy||Boolean(s.job);actions.append(choose);
     if(field==='training_images'){
      if(!s.model&&!s.job)actions.append(button('Remove row',async()=>{await update({row:row.id,revision:row.revision,remove:true});await refresh()}));
      cell.append(actions,node('small','Set '+(index+1)+' · '+s.status,'seg-basic-row-status'));
     }else cell.append(actions,node('small',s.model?s.applied+' / '+row.apply_images.length+' results use v'+s.model.number+' (latest)':'Train this set in the next step','seg-basic-row-status'));

    }
    tr.append(left,right);body.append(tr);
   }
   $('basic-plan-empty').hidden=Boolean(rows().length);
  }
  function navigationImages(){const c=context();return c.mode==='train'?(activeRow()?.training_images||[]):c.images.map(i=>i.id)}
  for(const[id,step]of [['basic-image-prev',-1],['basic-image-next',1]])$(id).onclick=guard(async()=>{const ids=navigationImages(),i=ids.indexOf(context().sid),id=ids[i+step];if(id)await openImage(id)});
  $('basic-prepare-next').onclick=guard(()=>labelImage(rows().find(r=>r.training_images.length)));$('basic-apply-classifiers').onclick=guard(applyAll);
  $('basic-image-details').onclick=()=>$('field-details').click();$('basic-back-prepare').onclick=() =>setMode('prepare');$('basic-import-next').onclick=()=>setMode('prepare');
  return{render,activeModel:()=>rowState(activeRow()||{},context().config).model,openSettings:async()=>{const row=activeRow();if(row?.training_images.length&&context().sid!==row.training_images[0])await label(row,row.training_images[0]);$('training-settings').showPopover()},enterTraining:async()=>{const row=activeRow()||rows().find(r=>r.training_images.length);if(row)await label(row);else setMode('prepare')},trainCurrent:()=>{const row=activeRow();if(!row||!row.training_images.includes(context().sid))throw new Error('Add this image to a training row first.');return trainAll()}};
 }};
})();
