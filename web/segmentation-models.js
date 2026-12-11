/* Group defaults are pinned model versions; training selection is independent. */
(() => {
 'use strict';
 const pathOf=image=>[image.source?.project_id||image.source?.source_id||'',image.study_group||'Ungrouped',image.sample||'Unassigned',image.condition??image.field_label??''].map((v,i)=>i===3&&!v?'Unspecified':v);
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const key=ref=>ref?ref.image+'/'+ref.version:'';
 function effective(image,assignments){const path=pathOf(image);for(const[level,p]of[['image',[...path,image.id]],['condition',path],['sample',path.slice(0,3)],['study',path.slice(0,2)]]){const ref=assignments[JSON.stringify(p)];if(ref)return{level,ref}}return null}
 if(typeof module==='object')module.exports={pathOf,effective,key};
 if(typeof document==='undefined')return;
 window.SegmentationModels={mount({state,flush,api,refresh,openImage,requireFiji,settings,fail}){
  const $=id=>document.getElementById(id),dialog=$('classifier-dialog');
  let selected=new Set(),familyId='',versionKey='',pendingFamily='',pendingJob='',signature='',overrideRows=new Set();
  const node=(tag,text,className)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e};
  const button=(text,action)=>{const e=node('button',text);e.type='button';e.onclick=guard(action);return e};
  const guard=action=>async()=>{try{$('classifier-error').textContent='';await action()}catch(e){$('classifier-error').textContent=e.message;if(!dialog.open)fail(e)}};
  function context(){const s=state(),image=s.config.studies.find(i=>i.id===s.sid);return{...s,image,path:image?pathOf(image):null}}
  function images(){const {config,path}=context();return path?config.studies.filter(i=>same(pathOf(i).slice(0,2),path.slice(0,2))):[]}
  function families(){const {config,path}=context();return(config.classifiers||[]).filter(f=>path&&same(f.scope,path.slice(0,2)))}
  function versions(){return families().flatMap(f=>f.versions.map((v,i)=>({...v,family:f,labelText:f.name+' · v'+(i+1)+' · '+v.label})))}
  function currentModel(){return versions().find(v=>key(v.ref)===versionKey)}
  function modelName(ref){return versions().find(v=>key(v.ref)===key(ref))?.labelText||'Saved classifier '+(ref?.version||'').slice(0,8)}
  function badgeState(image){
   const c=context(),saved=c.config.image_status?.[image.id]?.training||{};
   return image.id===c.sid&&c.draft?{...saved,pending:c.draft.strokes.length>0&&(saved.pending||c.dirty)}:saved;
  }
  function badges(image){
   const status=badgeState(image),out=[];
   for(const [show,kind,text] of [[status.pending,'pending','Training annotations have not been used in a saved classifier.'],[status.saved_classifier,'trained',status.trained?'This image contributed to a saved classifier.':'A classifier was saved with this imported image; its original training inputs are unverified.']]){
    if(!show)continue;const badge=node('span','T','seg-t-badge '+kind);badge.title=text;badge.setAttribute('aria-label',text);badge.tabIndex=0;out.push(badge);
   }
   return out;
  }
  function predictionContext(image,ref){return 'Target: '+image.name+' ('+pathOf(image).slice(2).join(' / ')+') → Classifier: '+modelName(ref)}
  function options(el,rows,value){el.replaceChildren(...rows.map(([id,text])=>{const o=node('option',text);o.value=id;return o}));el.value=rows.some(r=>r[0]===value)?value:rows[0]?.[0]||''}
  function eligible(image){const {config,draft}=context(),t=config.image_status?.[image.id]?.training;return t?.strokes>0&&same(t.classes,draft?.classes)}
  function assignmentSelect(image,level,path){
   const {config}=context(),select=node('select'),direct=config.assignments?.[JSON.stringify(path)];
   select.setAttribute('aria-label',level==='image'?'Classifier override for '+image.name:'Classifier for '+path.at(-1));
   options(select,[['',level==='study'?'No study default':'Inherit from parent'],...versions().map(v=>[key(v.ref),v.labelText])],key(direct));
   select.onchange=guard(async()=>{const ref=versions().find(v=>key(v.ref)===select.value)?.ref||null;await api('assign',{study:image.id,level,model_ref:ref});await refresh();render(true)});
   return select;
  }
  async function predictImages(list){
   if(requireFiji())return;
   const {config}=context(),items=list.map(image=>({image,assignment:effective(image,config.assignments||{})}));
   if(items.some(x=>!x.assignment))throw new Error('Assign a classifier to every image in this group first.');
   await flush();let n=0;
   try{for(const {image,assignment}of items){await api('run',{study:image.id,action:'predict',model_ref:assignment.ref,label:'Prediction · '+modelName(assignment.ref)});n++}}
   finally{$('classifier-notice').textContent=n+' prediction'+(n===1?'':'s')+' queued.';await refresh()}
  }
  function trainingCheck(list,label){
   const valid=list.filter(eligible),input=node('input');input.type='checkbox';input.setAttribute('aria-label','Train on '+label);input.disabled=!valid.length;
   input.checked=valid.length>0&&valid.every(i=>selected.has(i.id));input.indeterminate=valid.some(i=>selected.has(i.id))&&!input.checked;
   input.onchange=()=>{for(const i of valid){if(input.checked)selected.add(i.id);else selected.delete(i.id)}renderTree();renderTraining()};return input;
  }
  function renderTree(){
   const {config,path}=context(),list=images(),body=$('classifier-tree-body'),rows=[],trained=new Set(currentModel()?.training_images.map(i=>i.image_id)||[]);
   const groupRow=(members,level,p,depth)=>{
    const tr=node('tr',undefined,'seg-group-row'),check=node('td'),name=node('td'),assignment=node('td'),result=node('td');
    check.append(trainingCheck(members,p.at(-1)));name.style.paddingLeft=(8+depth*18)+'px';name.append(node('strong',p.at(-1)),node('small',members.length+(members.length===1?' image':' images')));
    assignment.append(assignmentSelect(members[0],level,p));if(config.assignment_origins?.[JSON.stringify(p)]==='automatic')assignment.append(node('small','Automatic first default'));
    const predict=button('Predict '+members.length+(members.length===1?' image':' images'),()=>predictImages(members));predict.title='Apply each image’s assigned classifier to '+p.at(-1);result.append(predict);tr.append(check,name,assignment,result);rows.push(tr);
   };
   if(!list.length){body.replaceChildren();return}
   groupRow(list,'study',path.slice(0,2),0);
   const samples=[...new Set(list.map(i=>pathOf(i)[2]))].sort();
   for(const sample of samples){const sampleImages=list.filter(i=>pathOf(i)[2]===sample);groupRow(sampleImages,'sample',[...path.slice(0,2),sample],1);
    for(const condition of [...new Set(sampleImages.map(i=>pathOf(i)[3]))].sort()){
     const members=sampleImages.filter(i=>pathOf(i)[3]===condition);groupRow(members,'condition',[...path.slice(0,2),sample,condition],2);
     for(const image of members){
      const status=config.image_status?.[image.id]||{},a=effective(image,config.assignments||{}),tr=node('tr'),check=node('td'),name=node('td'),assignment=node('td'),result=node('td');
      check.append(trainingCheck([image],image.name));name.style.paddingLeft='62px';name.append(button(image.name,async()=>{await openImage(image.id);dialog.close()}));
      name.append(...badges(image));if(trained.has(image.id))name.append(node('small','Used by selected model'));
      if(!eligible(image))name.append(node('small',status.training?.strokes?'Different classes':'No strokes'));
      else name.append(node('small',status.training.strokes+' strokes · draft r'+status.training.revision));
      if(a?.level==='image'||overrideRows.has(image.id)){
       assignment.append(node('span','Image override','seg-override-badge'),assignmentSelect(image,'image',[...pathOf(image),image.id]));
      }else{
       assignment.append(node('span',a?modelName(a.ref):'No classifier'),node('small',a?'Inherited from '+a.level:''),button('Override…',()=>{overrideRows.add(image.id);renderTree()}));
      }
      if(status.latest_prediction){result.append(node('span',modelName(status.latest_prediction.model_ref)),node('small',status.prediction_needed?'New prediction needed':status.predictions.length+' saved run'+(status.predictions.length===1?'':'s')+(status.latest_prediction.self_trained?' · trained & predicted here':'')));if(status.prediction_needed)result.classList.add('seg-needs-prediction')}
      else result.append(node('small','No prediction'));
      tr.append(check,name,assignment,result);rows.push(tr);
     }
    }
   }
   body.replaceChildren(...rows);
  }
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
   const c=context();$('image-training-status').replaceChildren(...(c.image?badges(c.image):[]));if(c.image){const status=badgeState(c.image),option=[...$('study').options].find(o=>o.value===c.sid);if(option)option.textContent=(status.pending?'🟡T ':'')+(status.saved_classifier?'🟢T ':'')+c.image.name+(c.image.field_label&&c.image.field_label!==c.image.name?' · '+c.image.field_label:'')} $('classifiers-open').disabled=!c.image;
   const a=c.image?effective(c.image,c.config.assignments||{}):null,status=c.config.image_status?.[c.sid];
   $('assigned-classifier').textContent=a?predictionContext(c.image,a.ref)+' · '+(a.level==='image'?'IMAGE OVERRIDE':'from '+a.level)+(status?.prediction_needed?' · prediction needed':''):'No assigned classifier';
   $('predict-assigned').title=a?predictionContext(c.image,a.ref):'Assign a classifier in Study & classifiers first.';
   $('predict-assigned').disabled=!a||Boolean(c.detail?.editing_in_fiji);
   if(!dialog.open)return;
   const job=c.config.jobs.find(j=>j.id===pendingJob),busy=job&&['queued','running'].includes(job.state);$('classifier-busy').hidden=!busy;$('classifier-busy-label').textContent=busy?job.stage:'';
   if(job?.state==='failed')$('classifier-error').textContent=job.error;
   const sig=JSON.stringify([c.config.classifiers,c.config.assignments,c.config.image_status,c.sid,c.config.jobs.map(j=>[j.id,j.state]),c.config.studies.map(i=>[i.id,...pathOf(i)])]);if(!force&&sig===signature)return;signature=sig;
   $('classifier-study-title').textContent=(c.path?.[1]||'Study')+' · classifiers';renderModel();
  }
  async function open(){await flush();await refresh();const {sid,config}=context();selected=new Set([sid]);overrideRows.clear();const a=config.image_status?.[sid]?.assignment,entry=versions().find(v=>key(v.ref)===key(a?.ref));familyId=entry?.family.id||'';versionKey=key(entry?.ref);$('new-classifier-name').value='';$('classifier-experiment').value=$('experiment-name').value;$('classifier-error').textContent=$('classifier-notice').textContent='';dialog.showModal();render(true)}
  $('classifiers-open').onclick=guard(open);$('classifier-close').onclick=()=>dialog.close();
  $('classifier-family').onchange=()=>{familyId=$('classifier-family').value;versionKey='';renderModel()};
  $('classifier-version').onchange=()=>{versionKey=$('classifier-version').value;renderModel()};
  $('training-use-previous').onclick=()=>{selected=new Set(currentModel()?.training_images.map(i=>i.image_id)||[]);renderModel()};
  $('training-clear').onclick=()=>{selected.clear();renderModel()};
  $('classifier-settings').onclick=()=>{dialog.close();settings()};
  $('train-selected-images').onclick=guard(async()=>{
   if(requireFiji())return;await flush();const {sid,draft}=context();
   const job=await api('run',{study:sid,action:'train',training_images:[...selected],classifier_id:familyId||undefined,classifier_name:$('new-classifier-name').value,settings:draft.settings,label:$('classifier-experiment').value||'Training '+new Date().toLocaleTimeString()});
   pendingFamily=job.classifier_family.id;pendingJob=job.id;versionKey='';$('classifier-notice').textContent='Training queued. Unused conditions will receive this classifier; existing assignments stay pinned.';await refresh();
  });
  $('predict-assigned').onclick=guard(async()=>{const image=context().image;if(image)await predictImages([image])});
  $('classifier-export').onclick=guard(async()=>{const model=currentModel();if(!model)return;const r=await fetch('/api/segmentation/checkpoint?'+new URLSearchParams({study:model.ref.image,version:model.ref.version}));if(!r.ok)throw new Error((await r.json()).error);SegmentationViewer.download((model.family.name+'_'+model.label).replace(/[^\w.-]/g,'_')+'.zip',await r.blob())});
  return{render,open,name:modelName,predictionContext};
 }};
})();
