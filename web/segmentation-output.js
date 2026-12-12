/* Application targets, saved model provenance, and independent mask review. */
(() => {
 'use strict';
 const basicNames=typeof module==='object'?require('./segmentation-basic.js'):window.SegmentationBasic;
 const key=r=>r?.artifact?'artifact/'+r.artifact:r?r.image+'/'+r.version:'';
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
   const progress=config.jobs?.find(j=>j.study===image.id&&(key(j.model_ref)===key(ref)||(j.model_aliases||[]).some(r=>key(r)===key(ref)))&&['queued','running'].includes(j.state));
   cards.set(id,{id,image,family,model,ref,result,predictions,plannedInputs,progress:progress?progress.state:null,
    displayName:workflow?.mode==='basic'?basicNames.classifierName(workflow,family,config.classifiers):null,self_applied:result?result.self_applied:inputs.length?inputs.includes(image.id):undefined});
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
    groups.set(id,{id,displayName:card.displayName,family:card.family,model,ref:card.ref,trainingIds:inputs.length?inputs:model?.legacy_image?[model.legacy_image]:card.ref?[]:card.plannedInputs||[],cards:[]});
   }
   groups.get(id).cards.push(card);
  }
  return [...groups.values()].map(g=>({...g,cards:g.cards.sort((a,b)=>Number(b.self_applied===true)-Number(a.self_applied===true))}));
 }
 if(typeof module==='object')module.exports={outputCards,includedCards,outputGroups};
 if(typeof document==='undefined')return;
 window.SegmentationOutput={mount({host,context,api,fail,getCut,setCut}){
  const node=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n};
  const button=(text,fn)=>{const n=node('button',text);n.type='button';n.onclick=fn;return n};
  const select=(label,rows)=>{const wrap=node('label',label),input=node('select');input.setAttribute('aria-label',label);wrap.append(input);options(input,rows);return{wrap,input}};
  function options(input,rows){const sig=JSON.stringify(rows);if(input.dataset.options===sig)return;input.dataset.options=sig;const value=input.value;input.replaceChildren(...rows.map(([value,text])=>{const o=node('option',text);o.value=value;return o}));if(rows.some(r=>r[0]===value))input.value=value}
  const colors=['#65b9ff','#ffb775','#bda0ff','#73dbb1','#ef91ac','#d7cf78'];
  let scope='',renderSignature='',epoch=0,records=[],includeSelf=true,live=false,fullscreen=null,exportBusy=false;
  let savedPhases={};try{savedPhases=JSON.parse(localStorage.getItem('tem-segmentation-linked-phases')||'{}')}catch{}
  const preferences=new Map(),historical=new Map(),groups=new Map(),byId=new Map();
  const toolbar=node('div',undefined,'seg-row seg-output-toolbar'),filter=node('label',undefined,'seg-check'),check=node('input');check.type='checkbox';check.checked=true;filter.append(check,node('span','Include self-applied results'));
  const navigation=select('Navigation',[['trackpad','Trackpad'],['mouse','Mouse']]);navigation.input.value=SegmentationViewer.getNavigation();navigation.input.onchange=()=>SegmentationViewer.setNavigation(navigation.input.value);window.addEventListener('segmentation-navigation',e=>navigation.input.value=e.detail);
  const sizeLabel=node('label','Image size','seg-output-size'),sizeSlider=node('input'),sizeValue=node('output');sizeSlider.type='range';sizeSlider.min=75;sizeSlider.max=250;sizeSlider.step=5;sizeSlider.setAttribute('aria-label','Output image size');
  let imageSize=150;try{const saved=Number(localStorage.getItem('tem-segmentation-output-size'));if(saved>=75&&saved<=250)imageSize=saved}catch{}sizeSlider.value=imageSize;
  function resizeImages(){const value=Number(sizeSlider.value);host.style.setProperty('--seg-output-width',360*value/100+'px');sizeValue.textContent=value+'%';sizeSlider.setAttribute('aria-valuetext',value+' percent');try{localStorage.setItem('tem-segmentation-output-size',String(value))}catch{}}
  sizeSlider.oninput=resizeImages;sizeLabel.append(sizeSlider,sizeValue);resizeImages();
  const counts=node('span',undefined,'seg-output-counts'),exportButton=button('Export…',openExport);toolbar.append(node('strong','Application outputs'),filter,counts,sizeLabel,navigation.wrap,exportButton);
  const empty=node('p',undefined,'seg-output-empty'),grid=node('div',undefined,'seg-output-groups'),summary=node('details',undefined,'seg-output-summary');summary.open=true;
  const plotControls=node('div',undefined,'seg-row'),plotSet=select('Training set',[['','All training sets']]),plotPhase=select('Plot phase',[['','Selected phases (separate)'],['*','All phases']]);plotControls.append(plotSet.wrap,plotPhase.wrap);
  const chart=document.createElementNS('http://www.w3.org/2000/svg','svg');chart.setAttribute('role','img');
  const legend=node('div',undefined,'seg-chart-legend'),table=node('table'),thead=node('thead'),tbody=node('tbody'),head=node('tr');['Image','Classifier','Phase','Cutoff','Area','Training relationship'].forEach(t=>head.append(node('th',t)));thead.append(head);table.append(thead,tbody);
  const note=node('p',undefined,'hint');summary.append(node('summary','Area fractions and cutoff curves'),plotControls,note,legend,chart,table);host.append(toolbar,empty,grid,summary);
  check.onchange=()=>{includeSelf=check.checked;render()};plotSet.input.onchange=plotPhase.input.onchange=updateSummary;
  function preference(r){const id=r.card.image.id+'/'+r.card.result?.version;let p=preferences.get(id);if(!p){p={phase:r.card.result?.classes?.[0],selection:null,...savedPhases[id]};preferences.set(id,p)}return p}
  function persistPreference(r){savedPhases[r.card.image.id+'/'+r.card.result?.version]=preference(r);try{localStorage.setItem('tem-segmentation-linked-phases',JSON.stringify(savedPhases))}catch{}}
  function namedGroup(r){return SegmentationViewer.phaseGroups(r.card.result?.classes||[],context().workflow?.phase_groups).find(g=>g.id===preference(r).groupId)}
  function phases(r){const p=preference(r);return namedGroup(r)?.phases||(p.phases?.length?p.phases:[p.phase])}
  function choosePhase(r,value){release(r);const p=preference(r),g=SegmentationViewer.phaseGroups(r.card.result.classes,context().workflow?.phase_groups).find(g=>'group:'+g.id===value);p.groupId=g?.id;p.phases=g?g.phases.slice():[value];p.phase=p.phases[0];persistPreference(r);renderPhasePicker(r);r.visible=true;load(r);updateSummary()}

  function cutoff(r,phase=preference(r).phase){return Number(getCut(r.card.image.id,r.card.result.version,r.card.result.classes.indexOf(phase))??70)}
  function reviewRows(set,phase,self){return records.filter(r=>r.card.result&&(self||r.card.self_applied!==true)&&(!set||r.groupId===set)).flatMap(r=>(r.channels||[]).filter(c=>phase==='*'||(phase?(context().workflow?.phase_groups||[]).find(g=>'group:'+g.id===phase)?.phases.includes(c.name)||c.name===phase:phases(r).includes(c.name))).map(channel=>({r,channel,cut:cutoff(r,channel.name)})))}
  function metadata(set=plotSet.input.value,phase=plotPhase.input.value,self=includeSelf){const rows=reviewRows(set,phase,self);return{
   schema:'segmentation-area-review-v1',phase_groups_revision:context().workflow?.phase_groups_revision||0,phase_groups:context().workflow?.phase_groups||[],study:context().workflow?.name,include_self_applied:self,training_set:set||null,phase_filter:phase||'selected per image',
   included_results:rows.length,exported_at:new Date().toISOString(),scope:'complete specimen ROI of each image',results:rows.map(({r,channel,cut})=>({image_id:r.card.image.id,image:r.card.image.name,version:r.card.result.version,model_ref:r.card.result.model_ref,model_sha256:r.card.result.model_sha256||r.card.model?.sha256,model_origin:r.card.model?.origin||null,classifier:r.modelLabel,phase:channel.name,measurement:'class',cutoff_percent:cut,selected_area_percent:SegmentationViewer.area(channel.hist,cut),self_applied:r.card.self_applied??null,training_image_ids:r.card.result.training_image_ids||[],calibration:r.card.image.calibration}))};}
  async function exportData(csv){const set=exportSet.input.value,phase=exportPhase.input.value,self=exportSelf.checked,data=metadata(set,phase,self),jobs=[];
   for(const r of records.filter(r=>r.card.result&&(self||r.card.self_applied!==true)&&(!set||r.groupId===set))){
    const available=SegmentationViewer.phaseGroups(r.card.result.classes,context().workflow?.phase_groups),chosen=phase==='*'?available:phase?available.filter(g=>'group:'+g.id===phase):available.filter(g=>g.id===preference(r).groupId);
    for(const g of chosen)jobs.push({base:data.results.find(row=>row.image_id===r.card.image.id&&row.version===r.card.result.version),image:r.card.image.id,version:r.card.result.version,g,cutoffs:Object.fromEntries(g.phases.map(name=>[name,cutoff(r,name)]))});
   }
   let next=0;const combined=new Array(jobs.length);await Promise.all(Array.from({length:Math.min(3,jobs.length)},async()=>{while(next<jobs.length){const index=next++,{base,image,version,g,cutoffs}=jobs[index],result=await api('phase-group-summary',{study:image,version,group_id:g.id,cutoffs,revision:data.phase_groups_revision});combined[index]={...base,...result,measurement:'group',cutoff_percent:null,phase_cutoffs:cutoffs}}}));
   data.results.push(...combined);data.included_results=data.results.length;
   if(!csv){SegmentationViewer.download('segmentation-areas.json',new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));return}
   const fields=['image','classifier','phase','cutoff_percent','selected_area_percent','self_applied','version','measurement','phase_cutoffs'],cell=v=>'"'+String(v===null?'':typeof v==='object'?JSON.stringify(v):v??'').replaceAll('"','""')+'"';
   SegmentationViewer.download('segmentation-areas.csv',new Blob([fields.join(',')+'\r\n'+data.results.map(r=>fields.map(k=>cell(r[k])).join(',')).join('\r\n')],{type:'text/csv'}));
  }
  function filterOptions(){const sets=[['','All training sets'],...[...groups].map(([id,g])=>[id,g.label])],phases=[['','Selected phases (separate)'],['*','All phases'],...SegmentationViewer.phaseOptions([...new Set(records.flatMap(r=>r.card.result?.classes||[]))],context().workflow?.phase_groups)];for(const s of [plotSet,exportSet])options(s.input,sets);for(const p of [plotPhase,exportPhase])options(p.input,phases)}
  function updateSummary(){
   const rows=reviewRows(plotSet.input.value,plotPhase.input.value,includeSelf),shown=records.filter(r=>(includeSelf||r.card.self_applied!==true)&&(!plotSet.input.value||r.groupId===plotSet.input.value)),pending=shown.filter(r=>r.card.result&&!r.channels),missing=shown.filter(r=>!r.card.result);
   note.textContent=rows.length+' phase measurements · '+missing.length+' need training/application'+(pending.length?' · '+pending.length+' summaries loading':'')+'. Whole-image areas; zoom does not change them.';
   tbody.replaceChildren();legend.replaceChildren();rows.forEach(({r,channel,cut},i)=>{const row=node('tr'),color=colors[i%colors.length];row.style.color=color;const c=r.card;[c.image.name,r.displayLabel,channel.name,cut+'%',SegmentationViewer.area(channel.hist,cut).toFixed(2)+'%',c.self_applied===true?'S · self-applied':c.self_applied===false?'Not a training image':'? · unknown'].forEach(t=>row.append(node('td',t)));tbody.append(row);const label=node('span',c.image.name+' · '+channel.name+' · '+r.displayLabel);label.style.color=color;legend.append(label)});
   chart.hidden=!rows.length;if(rows.length)SegmentationViewer.renderCutoffChart(chart,rows.map(({r,channel},i)=>({...channel,name:r.card.image.name+' · '+channel.name,color:colors[i%colors.length]})),-1,70,rows.map(x=>x.cut));
   summary.hidden=!records.length;exportButton.disabled=!records.some(r=>r.card.result);if(exportDialog.open)updateExport();
  }
  function release(r){r.loadId++;if(r.viewer){preference(r).selection=r.viewer.snapshot().selection;r.viewer.destroy();r.viewer=null}r.loaded=false;r.loading=false}
  async function load(r){
   if(!live||!r.visible||r.loading||r.loaded||!r.card.result)return;const generation=epoch,id=++r.loadId;r.loading=true;r.view.replaceChildren(node('p','Loading mask…','hint'));
   const p=preference(r),names=phases(r);
   try{
    const data=SegmentationViewer.combinePhases(await Promise.all(names.map(channel=>api('compare',{study:r.card.image.id,versions:[r.card.result.version],channel}))),names);
    if(generation!==epoch||id!==r.loadId)return;
    const group=namedGroup(r);if(group){data.phase_group=group;data.channel=group.name}
    data.same_image=false;data.selection={...p.selection,cutoffs:[cutoff(r)],phase_cutoffs:[Object.fromEntries(names.map(name=>[name,cutoff(r,name)]))]};data.versions[0].classifier_label=r.modelLabel;data.versions[0].display_classifier_label=r.displayLabel;
    const viewer=await SegmentationViewer.mount(r.view,data,()=>generation===epoch&&id===r.loadId,[],{single:true,onChange:selection=>{if(generation!==epoch||id!==r.loadId)return;for(const c of selection.phases||[{name:names[0],cutoff:selection.cutoff}])setCut(r.card.image.id,r.card.result.version,r.card.result.classes.indexOf(c.name),c.cutoff);p.selection=selection.selection;persistPreference(r);updateSummary()}});
    if(viewer){r.viewer=viewer;r.loaded=true}
   }catch(e){if(generation===epoch&&id===r.loadId)r.view.replaceChildren(node('p',e.message),button('Retry',()=>load(r)))}finally{if(id===r.loadId)r.loading=false}
  }
  async function summaries(batch,generation){
   let next=0;await Promise.all(Array.from({length:Math.min(3,batch.length)},async()=>{while(next<batch.length&&generation===epoch){const r=batch[next++],version=r.card.result?.version;if(!version)continue;try{const data=await api('output-summary',{study:r.card.image.id,version});if(generation!==epoch||r.card.result?.version!==version)continue;r.channels=data.channels;r.card.self_applied=data.self_applied;r.card.result.training_image_ids=data.training_image_ids;updateSummary()}catch(e){if(generation===epoch&&r.card.result?.version===version){r.error=e.message;note.textContent='Some summaries could not load. '+e.message}}}}));
  }
  const observer=new IntersectionObserver(entries=>{for(const entry of entries){const r=byId.get(entry.target.dataset.outputId);if(!r)continue;r.visible=entry.isIntersecting||r===fullscreen;if(r.visible)load(r)}},{root:host.closest('.seg-main'),rootMargin:'160px'});
  function closeFullscreen(){if(!fullscreen)return;const r=fullscreen;fullscreen=null;r.element.classList.remove('seg-output-fullscreen');r.slot.style.height='';r.full.textContent='⛶';r.full.setAttribute('aria-label','Fullscreen '+r.card.image.name);document.body.classList.remove('seg-output-focus');r.full.focus({preventScroll:true})}
  function openFullscreen(r){if(fullscreen===r){closeFullscreen();return}closeFullscreen();fullscreen=r;r.slot.style.height=r.element.getBoundingClientRect().height+'px';r.element.classList.add('seg-output-fullscreen');r.full.textContent='×';r.full.setAttribute('aria-label','Exit fullscreen');document.body.classList.add('seg-output-focus');r.visible=true;load(r);r.full.focus()}
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&fullscreen&&!document.querySelector('dialog[open],:popover-open')){e.preventDefault();e.stopImmediatePropagation();closeFullscreen()}},true);
  function createRecord(card){
   const slot=node('div',undefined,'seg-output-slot'),element=node('article',undefined,'seg-output-card'),header=node('header'),title=node('h3',card.image.name),badges=node('span'),view=node('div',undefined,'seg-output-view'),phase=node('label','Phase','seg-output-phase'),phaseSelect=node('select');phase.append(phaseSelect);
   const r={card,slot,element,header,title,badges,view,phase,phaseSelect,loadId:0,visible:false,loaded:false,loading:false,viewer:null,stamp:''};
   r.modelCaption=node('span',undefined,'seg-output-fullscreen-model');
   const full=button('⛶',()=>openFullscreen(r));full.className='seg-output-fullscreen-button';full.title='Fullscreen image and mask controls';full.setAttribute('aria-label','Fullscreen '+card.image.name);r.full=full;
   r.phaseLinks=node('span',undefined,'seg-output-phase-links');header.append(title,badges,r.modelCaption,phase,r.phaseLinks,full);element.append(header,view);slot.append(element);element.dataset.outputId=card.id;byId.set(card.id,r);observer.observe(element);
   phaseSelect.onchange=()=>choosePhase(r,phaseSelect.value);return r;
  }
  function renderPhasePicker(r){r.phaseLinks.replaceChildren();if(!r.card.result)return;const workflow=context().workflow,group=namedGroup(r),scopeNow=scope;
   SegmentationViewer.phasePicker(r.phaseLinks,r.card.result.classes,phases(r),names=>{release(r);const p=preference(r);p.groupId=undefined;p.phases=names;p.phase=names[0];r.phaseSelect.value=names[0];persistPreference(r);renderPhasePicker(r);r.visible=true;load(r);updateSummary()},context().config.phase_groups?{workflow,api,groupId:group?.id,onSaved:g=>{if(scope!==scopeNow)return;if(g){preference(r).groupId=g.id;preference(r).phase=g.phases[0];preference(r).phases=g.phases.slice();persistPreference(r)}renderSignature='';render()}}:{});
   if(phases(r).length>1)r.phaseLinks.append(node('span',(group?group.name+' = ':'')+phases(r).join(' + '),'seg-linked-caption'));
  }
  function updateRecord(r,card,basic){
   const stamp=JSON.stringify([card.result?.version,card.ref,card.result?.classes,card.image.pixel_sha256,context().workflow?.phase_groups]);
   const changed=r.stamp!==stamp;if(changed){release(r);r.channels=null;r.pendingImage=null;r.stamp=stamp}
   r.card=card;r.modelLabel=(card.family?.name||'Unknown classifier')+(card.model?' · v'+card.model.number:' · untrained');r.displayLabel=card.displayName||r.modelLabel;r.title.textContent=card.image.name;r.modelCaption.textContent=basic?r.displayLabel:r.modelLabel+(card.model?(key(card.ref)===key(card.family?.versions.at(-1)?.ref)?' · latest':' · older; latest v'+card.family.versions.at(-1).number):'');
   if(r.self!==card.self_applied){r.self=card.self_applied;r.badges.replaceChildren();if(card.self_applied===true)r.badges.append(SegmentationImagePreview.badge('S','Self-applied: this image helped train this classifier. Exclude self-applied results to omit them from summaries and exports.'))}
   if(!basic&&card.predictions.length){if(!r.versions){r.versions=node('select');r.versions.setAttribute('aria-label',card.image.name+' output version');r.versions.onchange=()=>{historical.set(card.id,r.versions.value);render()};r.element.insertBefore(r.versions,r.view)}options(r.versions,[['','Current / assigned classifier'],...card.predictions.slice().reverse().map(p=>[p.version,(card.family?.versions.find(v=>key(v.ref)===key(p.model_ref))?.number?'v'+card.family.versions.find(v=>key(v.ref)===key(p.model_ref)).number+' · ':'')+p.label])]);r.versions.value=historical.get(card.id)||''}
   r.phase.hidden=r.phaseLinks.hidden=!card.result;
   if(card.result){const p=preference(r);if(p.groupId&&!namedGroup(r)){p.groupId=undefined;p.phases=[p.phase];persistPreference(r)}if(!card.result.classes.includes(p.phase))p.phase=card.result.classes[0];p.phases=(p.phases||[p.phase]).filter(name=>card.result.classes.includes(name));if(!p.phases.length)p.phases=[p.phase];if(changed)renderPhasePicker(r);options(r.phaseSelect,SegmentationViewer.phaseOptions(card.result.classes,context().workflow?.phase_groups));r.phaseSelect.value=namedGroup(r)?'group:'+p.groupId:p.phase;r.phaseSelect.setAttribute('aria-label',card.image.name+' phase');if(changed)r.view.replaceChildren(node('p','Scroll here to review this result.','hint'))}
   else{if(!r.pendingImage){r.pendingImage=node('img');r.pendingImage.src='/api/segmentation/image?study='+encodeURIComponent(card.image.id);r.pendingImage.alt=card.image.name;r.pendingImage.className='seg-output-image';r.pendingImage.loading='lazy';r.pendingText=node('p');r.view.replaceChildren(r.pendingText,r.pendingImage)}r.pendingText.textContent=card.progress==='running'?'Applying classifier…':card.progress==='queued'?'Application queued…':card.model?(card.predictions.length?'Needs updating · apply the current classifier.':'Needs applying · no result yet.'):'Needs training · no classifier yet.'}
   return changed&&Boolean(card.result);
  }
  function place(parent,children){children.forEach((child,i)=>{if(parent.children[i]!==child)parent.insertBefore(child,parent.children[i]||null)})}
  function render(){
   const c=context(),nextScope=JSON.stringify([c.workflow?.project,c.workflow?.name]);host.hidden=c.mode!=='output';live=!host.hidden;
   if(nextScope!==scope){closeFullscreen();scope=nextScope;renderSignature='';epoch++;observer.disconnect();records.forEach(release);records=[];byId.clear();groups.clear();grid.replaceChildren();includeSelf=true;check.checked=true;historical.clear();preferences.clear()}
   if(!live){closeFullscreen();return}
   let all=outputCards(c.config,c.workflow,c.images);
   if(c.workflow?.mode!=='basic')all=all.map(card=>{const saved=card.predictions.find(p=>p.version===historical.get(card.id));if(!saved)return card;return{...card,result:saved,ref:saved.model_ref,model:card.family?.versions.find(v=>key(v.ref)===key(saved.model_ref)),self_applied:saved.self_applied}});
   for(const r of records){const saved=r.viewer?.snapshot().selection.phase_cutoffs?.[0];if(saved&&Object.entries(saved).some(([name,cut])=>cut!==cutoff(r,name)))release(r)}
   const signature=JSON.stringify([all,includeSelf,c.workflow?.phase_groups]);if(signature===renderSignature){records.filter(r=>r.visible).forEach(load);return}renderSignature=signature;
   const ids=new Set(all.map(c=>c.id));for(const[id,r]of byId)if(!ids.has(id)){if(fullscreen===r)closeFullscreen();observer.unobserve(r.element);release(r);r.slot.remove();byId.delete(id)}
   const nextGroups=outputGroups(all),groupIds=new Set(nextGroups.map(g=>g.id)),batch=[];for(const[id,g]of groups)if(!groupIds.has(id)){g.section.remove();groups.delete(id)}
   for(const group of nextGroups){
    let g=groups.get(group.id);if(!g){g={section:node('section',undefined,'seg-output-group'),heading:node('div',undefined,'seg-output-group-heading'),training:node('div',undefined,'seg-output-training'),targetTitle:node('h4'),cards:node('div',undefined,'seg-output-grid')};const columns=node('div',undefined,'seg-output-group-columns'),targets=node('div',undefined,'seg-output-targets');targets.append(g.targetTitle,g.cards);columns.append(g.training,targets);g.section.append(g.heading,columns);groups.set(group.id,g)}
    const latest=group.family?.versions.at(-1),older=group.model&&key(group.ref)!==key(latest?.ref),label=group.displayName||(group.family?.name||'Unknown classifier')+(group.model?' · v'+group.model.number:' · untrained');g.label=label;
    const stamp=JSON.stringify([label,older,latest?.number,group.trainingIds,group.trainingIds.map(id=>c.config.studies.find(i=>i.id===id)?.name)]);if(g.stamp!==stamp){g.stamp=stamp;g.section.setAttribute('aria-label',label+' application group');g.heading.replaceChildren(node('h3',label));if(group.model)g.heading.append(node('span',group.displayName?(older?'Needs updating':'Trained'):(older?'Older · latest v'+latest.number:'Latest'),older?'seg-model-warning':'hint'));g.training.replaceChildren(node('h4',group.ref?'Trained on':'Training images'));const inputs=node('div',undefined,'seg-output-inputs');for(const id of group.trainingIds){const image=c.config.studies.find(i=>i.id===id);if(image){const chip=node('span',image.name,'seg-output-input');chip.tabIndex=0;SegmentationImagePreview.attach(chip,image);inputs.append(chip)}else inputs.append(node('span','Unavailable training image','hint'))}if(group.model?.origin){inputs.replaceChildren(node('span','From '+group.model.origin.scope[1]+' · '+group.model.origin.name,'hint'));for(const input of group.model.external_training||[])inputs.append(node('span',input.name||input.image_id,'seg-output-input'))}else if(!group.trainingIds.length)inputs.append(node('span','Training inputs unavailable','hint'));g.training.append(inputs)}
    const children=[];for(const card of group.cards){const r=byId.get(card.id)||createRecord(card);if(updateRecord(r,card,c.workflow?.mode==='basic'))batch.push(r);r.groupId=group.id;r.element.hidden=!includeSelf&&card.self_applied===true;children.push(r.slot);if(r.visible)load(r)}place(g.cards,children);
    const excluded=includeSelf?0:group.cards.filter(c=>c.self_applied===true).length;g.targetTitle.textContent='Applied to · '+group.cards.length+' images'+(excluded?' · '+excluded+' self-applied hidden':'');
   }
   place(grid,nextGroups.map(g=>groups.get(g.id).section));records=[...byId.values()];filterOptions();
   const shown=includedCards(all,includeSelf),self=all.filter(c=>c.self_applied===true).length;counts.textContent=shown.length+' shown · '+self+' self-applied'+(!includeSelf?' excluded':' included');empty.hidden=shown.length>0;empty.textContent=all.length?'All application results are self-applied. Enable “Include self-applied results” to review them.':'Choose application targets in Prepare, then apply the trained classifiers.';
   updateSummary();summaries(batch,epoch).catch(fail);
  }
  // One export scope serves area data, masks and overlays. Images use their own cutoffs.
  const exportDialog=node('dialog',undefined,'seg-output-export-dialog'),exportHeading=node('div',undefined,'seg-popup-heading'),exportSet=select('Export training set',[['','All training sets']]),exportPhase=select('Export phase',[['','Selected phases (separate)'],['*','All phases']]),exportSelf=node('input'),exportOpacity=node('input'),exportInfo=node('p',undefined,'hint'),exportError=node('p',undefined,'seg-output-export-error'),exportActions=node('div',undefined,'seg-output-export-actions');
  exportDialog.setAttribute('aria-label','Export application outputs');exportHeading.append(node('h2','Export outputs'),button('×',()=>{if(!exportBusy)exportDialog.close()}));exportSelf.type='checkbox';const selfLabel=node('label',undefined,'seg-check');selfLabel.append(exportSelf,node('span','Include self-applied results'));exportOpacity.type='number';exportOpacity.min=0;exportOpacity.max=100;exportOpacity.value=55;const opacityLabel=node('label','Overlay opacity (%)');opacityLabel.append(exportOpacity);
  const exportFields=node('div',undefined,'seg-row');exportFields.append(exportSet.wrap,exportPhase.wrap,selfLabel,opacityLabel);exportDialog.append(exportHeading,exportFields,exportInfo,exportActions,exportError);document.body.append(exportDialog);
  exportDialog.addEventListener('cancel',e=>{if(exportBusy)e.preventDefault()});exportSet.input.onchange=exportPhase.input.onchange=exportSelf.onchange=updateExport;
  for(const[label,kind]of [['Area data · CSV','csv'],['Area data · JSON','json'],['All masks · TIFF ZIP','tif'],['All masks · PNG ZIP','png'],['All overlays · PNG ZIP','overlay']])exportActions.append(button(label,async()=>{if(exportBusy)return;exportError.textContent='';if(kind==='csv'||kind==='json'){exportBusy=true;updateExport();try{await exportData(kind==='csv')}catch(e){exportError.textContent=e.message}finally{exportBusy=false;updateExport()}return}exportBusy=true;updateExport();try{const c=context(),rows=reviewRows(exportSet.input.value,exportPhase.input.value,exportSelf.checked);if(!c.config.output_archives)throw new Error('Restart Workbench after Fiji jobs finish to enable bulk image exports.');const result=await api('export-outputs',{project:c.workflow.project,name:c.workflow.name,kind,include_self_applied:exportSelf.checked,results:rows.map(({r,channel,cut})=>({image:r.card.image.id,version:r.card.result.version,phase:channel.name,cutoff:cut,opacity:Number(exportOpacity.value)/100}))});const link=node('a','Download '+result.filename);link.href=result.download;link.download=result.filename;exportError.replaceChildren(link);link.click()}catch(e){exportError.textContent=e.message}finally{exportBusy=false;updateExport()}}));
  function updateExport(){const rows=reviewRows(exportSet.input.value,exportPhase.input.value,exportSelf.checked),pending=records.filter(r=>r.card.result&&!r.channels&&(exportSelf.checked||r.card.self_applied!==true)&&(!exportSet.input.value||r.groupId===exportSet.input.value));exportInfo.textContent=exportBusy?'Preparing export…':rows.length+' image / phase selections'+(pending.length?' · waiting for '+pending.length+' summaries':'')+'. Area data includes selected saved groups and their source classes. ZIPs contain individual phase masks. Use each image’s View & export for its linked mask.';for(const b of exportActions.children)b.disabled=exportBusy||!rows.length||Boolean(pending.length);for(const input of [exportSet.input,exportPhase.input,exportSelf,exportOpacity])input.disabled=exportBusy}
  function openExport(){filterOptions();exportSet.input.value=plotSet.input.value;exportPhase.input.value=plotPhase.input.value;exportSelf.checked=includeSelf;exportError.textContent='';updateExport();exportDialog.showModal()}
  return{render};
 }};
})();
