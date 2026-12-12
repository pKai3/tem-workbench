/* Application targets, saved model provenance, and independent mask review. */
(() => {
 'use strict';
 const key=r=>r?r.image+'/'+r.version:'';
 function outputCards(config,workflow,images){
  const byId=new Map(images.map(i=>[i.id,i])),cards=new Map();
  const familyFor=ref=>config.classifiers.find(f=>f.versions.some(v=>key(v.ref)===key(ref)));
  function add(image,family,ref,plannedInputs=[]){
   if(!image)return;
   const id=image.id+'/'+(family?.id||key(ref));if(cards.has(id))return;
   const model=family?.versions.find(v=>key(v.ref)===key(ref));
   const predictions=(config.image_status?.[image.id]?.predictions||[]).filter(p=>family?family.versions.some(v=>key(v.ref)===key(p.model_ref)):key(p.model_ref)===key(ref));
   const result=predictions.filter(p=>key(p.model_ref)===key(ref)).at(-1)||null;
   const inputs=model?.training_images?.map(i=>i.image_id)||[];
   const progress=config.jobs?.find(j=>j.study===image.id&&key(j.model_ref)===key(ref)&&['queued','running'].includes(j.state));
   cards.set(id,{id,image,family,model,ref,result,predictions,plannedInputs,progress:progress?progress.state:null,
    self_applied:result?result.self_applied:inputs.length?inputs.includes(image.id):undefined});
  }
  if(workflow?.mode==='basic'){
   for(const row of workflow.classifier_rows||[]){
    const family=config.classifiers.find(f=>f.id===row.classifier_id),model=family?.versions.at(-1),ref=model?.ref;
    const trained=model?.training_images?.map(i=>i.image_id)|| (model?.legacy_image?[model.legacy_image]:[]);
    for(const id of new Set([...(row.apply_images||[]),...(row.training_images||[]),...trained]))add(byId.get(id),family||{id:row.id,name:row.name,versions:[]},ref,row.training_images||[]);
   }
  }else for(const image of images){
   const status=config.image_status?.[image.id]||{},assigned=status.assignment?.ref;
   if(assigned)add(image,familyFor(assigned),assigned);
   for(const p of status.predictions||[])add(image,familyFor(p.model_ref),familyFor(p.model_ref)?.versions.at(-1)?.ref||p.model_ref);
  }
  return [...cards.values()];
 }
 function includedCards(cards,includeSelf){return cards.filter(c=>includeSelf||c.self_applied!==true)}
 function outputGroups(cards){
  const groups=new Map();
  for(const card of cards){
   const id=key(card.ref)||'untrained/'+card.family?.id;
   if(!groups.has(id)){
    const model=card.family?.versions?.find(v=>key(v.ref)===key(card.ref));
    const inputs=card.result?.training_image_ids?.length?card.result.training_image_ids:model?.training_images?.map(i=>i.image_id)||[];
    groups.set(id,{id,family:card.family,model,ref:card.ref,trainingIds:inputs.length?inputs:model?.legacy_image?[model.legacy_image]:card.ref?[]:card.plannedInputs||[],cards:[]});
   }
   groups.get(id).cards.push(card);
  }
  return [...groups.values()];
 }
 if(typeof module==='object')module.exports={outputCards,includedCards,outputGroups};
 if(typeof document==='undefined')return;
 window.SegmentationOutput={mount({host,context,api,fail,getCut,setCut}){
  const node=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n};
  const colors=['#65b9ff','#ffb775','#bda0ff','#73dbb1','#ef91ac','#d7cf78'];
  let signature='',scope='',epoch=0,records=[],includeSelf=true,observer=null,live=false;
  const preferences=new Map(),historical=new Map();
  const toolbar=node('div',undefined,'seg-row'),filter=node('label',undefined,'seg-check'),check=node('input');check.type='checkbox';check.checked=true;filter.append(check,node('span','Include self-applied results'));
  const counts=node('span',undefined,'seg-output-counts'),exportButton=node('button','Export area data'),csvButton=node('button','CSV');toolbar.append(node('strong','Application outputs'),filter,counts,exportButton,csvButton);
  const empty=node('p',undefined,'seg-output-empty'),grid=node('div',undefined,'seg-output-groups'),summary=node('details',undefined,'seg-output-summary');summary.open=true;
  const chart=document.createElementNS('http://www.w3.org/2000/svg','svg');chart.setAttribute('role','img');
  const table=node('table'),thead=node('thead'),tbody=node('tbody'),head=node('tr');['Image','Classifier','Phase','Cutoff','Area','Training relationship'].forEach(t=>head.append(node('th',t)));thead.append(head);table.append(thead,tbody);
  const note=node('p',undefined,'hint');summary.append(node('summary','Area fractions and cutoff curves'),note,chart,table);host.append(toolbar,empty,grid,summary);
  check.onchange=()=>{includeSelf=check.checked;signature='';render()};
  function preference(record){const id=record.card.image.id+'/'+record.card.result?.version;let p=preferences.get(id);if(!p){p={phase:record.card.result?.classes?.[0],selection:null};preferences.set(id,p)}return p}
  function selected(record){return record.channels?.find(c=>c.name===preference(record).phase)}
  function cutoff(record){const p=preference(record),i=record.card.result?.classes.indexOf(p.phase);return Number(getCut(record.card.image.id,record.card.result.version,i)??70)}
  function metadata(){const included=records.filter(r=>r.card.result),ready=included.filter(r=>selected(r));return{
   schema:'segmentation-area-review-v1',study:context().workflow?.name,include_self_applied:includeSelf,
   included_results:ready.length,pending_results:records.length-ready.length,
   excluded_self_applied:includeSelf?0:outputCards(context().config,context().workflow,context().images).filter(c=>c.self_applied===true).length,
   exported_at:new Date().toISOString(),scope:'complete specimen ROI of each image',results:ready.map(r=>({image_id:r.card.image.id,image:r.card.image.name,version:r.card.result.version,model_ref:r.card.result.model_ref,model_sha256:r.card.result.model_sha256||r.card.model?.sha256,classifier:r.modelLabel,phase:preference(r).phase,cutoff_percent:cutoff(r),selected_area_percent:SegmentationViewer.area(selected(r).hist,cutoff(r)),self_applied:r.card.self_applied??null,training_image_ids:r.card.result.training_image_ids||[],calibration:r.card.image.calibration}))};}
  function exportData(csv){const data=metadata();if(!csv){SegmentationViewer.download('segmentation-areas.json',new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));return}
   const fields=['image','classifier','phase','cutoff_percent','selected_area_percent','self_applied','version'],cell=v=>'"'+String(v??'unknown').replaceAll('"','""')+'"';
   SegmentationViewer.download('segmentation-areas.csv',new Blob([fields.join(',')+'\r\n'+data.results.map(r=>fields.map(k=>cell(r[k])).join(',')).join('\r\n')],{type:'text/csv'}));
  }
  exportButton.onclick=()=>exportData(false);csvButton.onclick=()=>exportData(true);
  function updateSummary(){
   const ready=records.filter(r=>selected(r)),pending=records.filter(r=>r.card.result&&!selected(r)),missing=records.filter(r=>!r.card.result);
   exportButton.disabled=csvButton.disabled=!ready.length||pending.length>0;
   note.textContent=ready.length+' included results · '+missing.length+' need training/application'+(pending.length?' · '+pending.length+' summaries loading':'')+'. Areas cover the entire image, regardless of zoom. S = self-applied; ? = training provenance unavailable.';
   tbody.replaceChildren();ready.forEach((r,i)=>{const row=node('tr');row.style.color=colors[i%colors.length];const c=r.card;[c.image.name,r.modelLabel,preference(r).phase,cutoff(r)+'%',SegmentationViewer.area(selected(r).hist,cutoff(r)).toFixed(2)+'%',c.self_applied===true?'S · self-applied':c.self_applied===false?'Not a training image':'? · unknown'].forEach(t=>row.append(node('td',t)));tbody.append(row)});
   chart.hidden=!ready.length;if(ready.length)SegmentationViewer.renderCutoffChart(chart,ready.map((r,i)=>({...selected(r),name:r.card.image.name,color:colors[i%colors.length]})),-1,70,ready.map(cutoff));
   summary.hidden=!records.length;
  }
  function release(r){r.loadId++;if(r.viewer){preference(r).selection=r.viewer.snapshot().selection;r.viewer.destroy();r.viewer=null}r.loaded=false;r.loading=false;r.view.replaceChildren(node('p','Scroll here to review this result.','hint'))}
  async function load(r){
   if(!live||!r.visible||r.loading||r.loaded||!r.card.result)return;const generation=epoch,id=++r.loadId;r.loading=true;r.view.textContent='Loading mask…';
   const p=preference(r),phase=p.phase;
   try{
    const data=await api('compare',{study:r.card.image.id,versions:[r.card.result.version],channel:phase});
    if(generation!==epoch||id!==r.loadId||!live)return;
    data.same_image=false;data.selection={...p.selection,cutoffs:[cutoff(r)]};data.versions[0].classifier_label=r.modelLabel;
    const viewer=await SegmentationViewer.mount(r.view,data,()=>generation===epoch&&id===r.loadId&&live,[],{single:true,onChange:selection=>{if(generation!==epoch||id!==r.loadId)return;const i=r.card.result.classes.indexOf(phase);setCut(r.card.image.id,r.card.result.version,i,selection.cutoff);p.selection=selection.selection;updateSummary()}});
    if(viewer){r.viewer=viewer;r.loaded=true}
   }catch(e){if(generation===epoch&&id===r.loadId){r.view.replaceChildren(node('p',e.message));const retry=node('button','Retry');retry.onclick=()=>load(r);r.view.append(retry)}}finally{if(id===r.loadId)r.loading=false}
  }
  async function summaries(batch,generation){
   let next=0;await Promise.all(Array.from({length:Math.min(3,batch.length)},async()=>{while(next<batch.length&&generation===epoch){const r=batch[next++];if(!r.card.result)continue;try{const data=await api('output-summary',{study:r.card.image.id,version:r.card.result.version});if(generation!==epoch)return;r.channels=data.channels;r.card.self_applied=data.self_applied;r.card.result.training_image_ids=data.training_image_ids;updateSummary()}catch(e){if(generation===epoch){r.error=e.message;r.view.textContent=e.message;note.textContent='Some summaries could not load. '+e.message}}}}));
  }
  function render(){
   const c=context();host.hidden=c.mode!=='output';if(c.mode!=='output'){if(live){live=false;epoch++;observer?.disconnect();records.forEach(release);signature=''}return}live=true;
   const nextScope=JSON.stringify([c.workflow?.project,c.workflow?.name]);if(scope!==nextScope){scope=nextScope;includeSelf=true;check.checked=true;historical.clear()}
   let all=outputCards(c.config,c.workflow,c.images);
   if(c.workflow?.mode!=='basic')all=all.map(card=>{const saved=card.predictions.find(p=>p.version===historical.get(card.id));if(!saved)return card;return{...card,result:saved,ref:saved.model_ref,self_applied:saved.self_applied}});
   const sig=JSON.stringify([scope,includeSelf,all]);if(sig===signature)return;signature=sig;epoch++;observer?.disconnect();records.forEach(release);records=[];grid.replaceChildren();
   const shown=includedCards(all,includeSelf),self=all.filter(c=>c.self_applied===true).length;counts.textContent=shown.length+' shown · '+self+' self-applied'+(!includeSelf?' excluded':' included');
   empty.hidden=shown.length>0;empty.textContent=all.length?'All selected application results are self-applied. Enable “Include self-applied results” to review them.':'Choose application targets in Prepare, then apply the trained classifiers.';
   observer=new IntersectionObserver(entries=>{for(const entry of entries){const r=records.find(r=>r.element===entry.target);if(!r)continue;r.visible=entry.isIntersecting;if(r.visible)load(r);else if(r.loaded||r.loading)release(r)}},{root:host.closest('.seg-main'),rootMargin:'160px'});
   for(const group of outputGroups(all)){
    const section=node('section',undefined,'seg-output-group'),heading=node('div',undefined,'seg-output-group-heading'),columns=node('div',undefined,'seg-output-group-columns'),training=node('div',undefined,'seg-output-training'),targets=node('div',undefined,'seg-output-targets'),cards=node('div',undefined,'seg-output-grid');
    const latest=group.family?.versions.at(-1),older=group.model&&key(group.ref)!==key(latest?.ref),label=(group.family?.name||'Unknown classifier')+(group.model?' · v'+group.model.number:' · untrained');
    section.setAttribute('aria-label',label+' application group');heading.append(node('h3',label));
    if(group.model)heading.append(node('span',older?'Older · latest v'+latest.number:'Latest',older?'seg-model-warning':'hint'));
    training.append(node('h4',group.ref?'Trained on':'Training images'));
    const inputs=node('div',undefined,'seg-output-inputs');
    for(const id of group.trainingIds){const image=c.config.studies.find(i=>i.id===id);if(image){const chip=node('span',image.name,'seg-output-input');chip.tabIndex=0;SegmentationImagePreview.attach(chip,image);inputs.append(chip)}else inputs.append(node('span','Unavailable training image','hint'))}
    if(!group.trainingIds.length)inputs.append(node('span','Training inputs unavailable','hint'));training.append(inputs);
    const visible=includedCards(group.cards,includeSelf),excluded=group.cards.length-visible.length;
    targets.append(node('h4','Applied to · '+group.cards.length+' image'+(group.cards.length===1?'':'s')+(excluded?' · '+excluded+' self-applied excluded':'')),cards);
    if(!visible.length)cards.append(node('p','Self-applied results are hidden.','hint'));
    columns.append(training,targets);section.append(heading,columns);grid.append(section);
   for(const card of visible){
    const element=node('article',undefined,'seg-output-card'),header=node('header'),title=node('h3',card.image.name),view=node('div',undefined,'seg-output-view');header.append(title);
    if(card.self_applied===true)header.append(SegmentationImagePreview.badge('S','Self-applied: this image helped train this saved classifier. This is a training result, not independent validation. Turn off Include self-applied results to exclude it from summaries and exports.'))
    const model=card.family?.versions.find(v=>key(v.ref)===key(card.ref)),modelLabel=(card.family?.name||'Unknown classifier')+(model?' · v'+model.number:' · untrained');element.append(header);
    const r={card,modelLabel,element,view,loadId:0,visible:false,loaded:false,loading:false,viewer:null};records.push(r);
    if(c.workflow?.mode!=='basic'&&card.predictions.length){const version=node('select');version.setAttribute('aria-label',card.image.name+' output version');const current=node('option','Current / assigned classifier');current.value='';version.append(current);for(const p of card.predictions.slice().reverse()){const m=card.family?.versions.find(v=>key(v.ref)===key(p.model_ref)),o=node('option',(m?'v'+m.number+' · ':'')+p.label);o.value=p.version;version.append(o)}version.value=historical.get(card.id)||'';version.onchange=()=>{historical.set(card.id,version.value);signature='';render()};element.append(version);if(model&&key(model.ref)!==key(card.family.versions.at(-1)?.ref))element.append(node('p','Older classifier · latest is v'+card.family.versions.at(-1).number,'seg-model-warning'))}
    if(card.result){
     const label=node('label','Phase','seg-output-phase'),select=node('select'),p=preference(r);if(!card.result.classes.includes(p.phase))p.phase=card.result.classes[0];for(const name of card.result.classes){const o=node('option',name);o.value=name;select.append(o)}select.value=p.phase;select.setAttribute('aria-label',card.image.name+' phase');select.onchange=()=>{p.phase=select.value;release(r);load(r);updateSummary()};label.append(select);header.append(label);view.textContent='Scroll here to review this result.';
    }else{const image=node('img');image.src='/api/segmentation/image?study='+encodeURIComponent(card.image.id);image.alt=card.image.name;image.className='seg-output-image';image.loading='lazy';view.append(node('p',card.progress==='running'?'Applying classifier…':card.progress==='queued'?'Application queued…':model?'Needs applying · no result from this classifier version.':'Needs training · no classifier yet.'),image)}
    element.append(view);cards.append(element);observer.observe(element);
   }
   }
   updateSummary();summaries(records.slice(),epoch).catch(fail);
  }
  return{render};
 }};
})();
