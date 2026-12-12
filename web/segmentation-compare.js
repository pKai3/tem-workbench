/* Result selection is separate from model assignment and the working draft. */
(() => {
 'use strict';
 const refKey=ref=>ref?.artifact?'artifact/'+ref.artifact:ref?ref.image+'/'+ref.version:'';
 function commonClasses(entries){return entries.length?entries[0].classes.filter(c=>entries.every(e=>e.classes.includes(c))):[]}
 function uniqueResults(entries){const groups=new Map();for(const e of entries){const key=e.image+'/'+(e.model_sha256||refKey(e.model_ref)||e.version);groups.set(key,e)}return [...groups.values()]}
 function groupedResults(entries,catalog,workflow,name){
  const groups=new Map(),rows=workflow?.classifier_rows||[];
  for(const entry of entries){const key=refKey(entry.model_ref)||refKey(entry),family=catalog.find(f=>f.versions.some(v=>refKey(v.ref)===refKey(entry.model_ref)));let group=groups.get(key);
   if(!group){const index=rows.findIndex(r=>r.classifier_id===family?.id);group={key,label:name(entry.model_ref),order:index>=0?index:rows.length+Math.max(0,catalog.indexOf(family)),entries:[]};groups.set(key,group)}group.entries.push(entry);
  }
  return [...groups.values()].sort((a,b)=>a.order-b.order).map(g=>({...g,entries:g.entries.slice().sort((a,b)=>a.imageName.localeCompare(b.imageName,undefined,{numeric:true}))}));
 }
 if(typeof module==='object')module.exports={commonClasses,uniqueResults,groupedResults};
 if(typeof document==='undefined')return;
 window.SegmentationCompare={mount({context,api,name,onChange}){
  const $=id=>document.getElementById(id),letters=['A','B','C','D'];let selection=[],signature='',studyKey='';const modes=new Map();let phaseNames=[],phaseScope='',phaseGroupId='';
  const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
  function scope(){const c=context(),image=c.config.studies.find(s=>s.id===c.sid);return{...c,image,images:image?c.config.studies.filter(s=>(s.source.project_id||s.source.source_id||'')===(image.source.project_id||image.source.source_id||'')&&(s.study_group||'Ungrouped')===(image.study_group||'Ungrouped')):[]}}
  function entries(){const c=scope(),same=$('comparison-mode').value==='same';let entries=uniqueResults((same?(c.image?[c.image]:[]):c.images).flatMap(image=>(c.config.image_status?.[image.id]?.predictions||[]).map(p=>({...p,image:image.id,imageName:image.name,classes:p.classes||c.detail?.versions.find(v=>v.id===p.version)?.classes||[]}))));return c.basic?SegmentationBasic.latestResults(entries,c.config.classifiers):entries}
  function options(select,rows,chosen){select.replaceChildren(...rows.map(([value,text])=>{const o=node('option',text);o.value=value;return o}));if(rows.some(r=>r[0]===chosen))select.value=chosen}
  function filtered(){const value=$('comparison-classifier').value;return entries().filter(e=>!value||($('comparison-mode').value==='same'?context().config.classifiers.find(f=>f.id===value)?.versions.some(v=>refKey(v.ref)===refKey(e.model_ref)):refKey(e.model_ref)===value))}
  function selected(){const available=filtered();return selection.map(ref=>available.find(e=>refKey(e)===ref)).filter(Boolean)}
  function render(force=false){
   const contextNow=scope(),nextKey=JSON.stringify([contextNow.image?.source.project_id||contextNow.image?.source.source_id,contextNow.image?.study_group]);
   if(nextKey!==studyKey){studyKey=nextKey;$('comparison-mode').value=modes.get(studyKey)||(contextNow.basic?'different':'same');$('comparison-classifier').value='';selection=[]}
   if($('comparison-mode').value==='same'&&entries().length===1)$('comparison-count').value='1';
   const c=scope(),same=$('comparison-mode').value==='same',count=Number($('comparison-count').value),all=entries();
   const sig=JSON.stringify([c.sid,same,count,all,c.config.classifiers,c.workflow?.classifier_rows,c.workflow?.phase_groups]);if(!force&&sig===signature)return;signature=sig;
   const current=$('comparison-classifier').value,rows=same?c.config.classifiers.filter(f=>f.versions.some(v=>all.some(e=>refKey(e.model_ref)===refKey(v.ref)))).map(f=>[f.id,c.basic?SegmentationBasic.classifierName(c.workflow,f,c.config.classifiers):f.name.replace(/ · saved classifiers$/,'')]):[...new Map(all.map(e=>[refKey(e.model_ref),[refKey(e.model_ref),name(e.model_ref)]])).values()];
   options($('comparison-classifier'),[['',c.basic?'All training sets':same?'All families':'Any classifier'],...rows],current);$('comparison-classifier-label').firstChild.textContent=c.basic?'Training set':'Classifier';
   const available=filtered(),used=new Set();selection=Array.from({length:count},(_,i)=>{
    let entry=available.find(e=>refKey(e)===selection[i]&&!used.has(same?refKey(e):e.image));
    if(!entry)entry=available.slice().reverse().find(e=>!used.has(same?refKey(e):e.image));
    if(entry)used.add(same?refKey(entry):entry.image);return entry?refKey(entry):'';
   });
   const host=$('comparison-choices');host.replaceChildren();
   selection.forEach((value,i)=>{
    const label=node('label',letters[i]),select=node('select');label.className='seg-comparison-choice';select.setAttribute('aria-label',letters[i]+' comparison result');
    const eligible=available.filter(e=>refKey(e)===value||!selection.some((other,j)=>j!==i&&(same?other===refKey(e):available.find(x=>refKey(x)===other)?.image===e.image)));
    if(same)options(select,[['','Choose another classifier'],...eligible.map(e=>[refKey(e),name(e.model_ref)])],value);
    else{options(select,[['','Choose an image']],'');for(const group of groupedResults(eligible,c.config.classifiers,c.workflow,name)){const optgroup=node('optgroup');optgroup.label=group.label;for(const e of group.entries){const option=node('option',e.imageName);option.value=refKey(e);optgroup.append(option)}select.append(optgroup)}select.value=value;}
    select.onchange=()=>{selection[i]=select.value;renderChannels();onChange()};label.append(select);host.append(label);
   });renderChannels();
  }
  function selectedGroup(){return SegmentationViewer.phaseGroups(commonClasses(selected()),context().workflow?.phase_groups).find(g=>g.id===phaseGroupId)}
  function persistPhases(){try{localStorage.setItem('tem-segmentation-compare-phases:'+phaseScope,JSON.stringify(phaseNames));localStorage.setItem('tem-segmentation-compare-group:'+phaseScope,phaseGroupId)}catch{}}
  function renderChannels(){const current=$('compare-class').value,classes=commonClasses(selected()),key=studyKey+':'+JSON.stringify(classes);options($('compare-class'),SegmentationViewer.phaseOptions(classes,context().workflow?.phase_groups),current);
   if(phaseScope!==key){phaseScope=key;phaseNames=[];phaseGroupId='';try{phaseNames=JSON.parse(localStorage.getItem('tem-segmentation-compare-phases:'+key)||'[]');phaseGroupId=localStorage.getItem('tem-segmentation-compare-group:'+key)||''}catch{}}
   const group=selectedGroup();if(group)phaseNames=group.phases.slice();else if(phaseGroupId){phaseGroupId='';phaseNames=classes.slice(0,1)}
   phaseNames=phaseNames.filter(c=>classes.includes(c));if(!phaseNames.length&&classes.length)phaseNames=[classes[0]];
   const host=$('comparison-phase-links'),scopeNow=studyKey;host.replaceChildren();
   if(classes.length)SegmentationViewer.phasePicker(host,classes,phaseNames,names=>{phaseNames=names;phaseGroupId='';persistPhases();renderChannels();onChange()},context().config.phase_groups?{workflow:context().workflow,api,groupId:group?.id,onSaved:g=>{if(studyKey!==scopeNow)return;phaseGroupId=g?.id||'';phaseNames=g?g.phases.slice():classes.slice(0,1);persistPhases();renderChannels();onChange()}}:{});
   if(phaseNames.length)$('compare-class').value=group?'group:'+group.id:phaseNames[0];if(phaseNames.length>1)host.append(node('span',(group?group.name+' = ':'')+phaseNames.join(' + ')));
  }
  for(const id of ['comparison-mode','comparison-count','comparison-classifier'])$(id).onchange=()=>{if(id==='comparison-mode'){modes.set(studyKey,$('comparison-mode').value);$('comparison-classifier').value='';selection=[]}render(true);onChange()};
  $('compare-class').onchange=()=>{const value=$('compare-class').value,group=SegmentationViewer.phaseGroups(commonClasses(selected()),context().workflow?.phase_groups).find(g=>'group:'+g.id===value);phaseGroupId=group?.id||'';phaseNames=group?group.phases.slice():[value];persistPhases();renderChannels();onChange()};
  async function load(){const items=selected();if(items.length!==Number($('comparison-count').value))throw new Error($('comparison-mode').value==='same'?(context().basic?'This image needs results from another training set, or choose Different images.':'Not enough distinct classifier versions for this image. Train another version or compare different images.'):'Choose a different image with a saved result for each panel.');if(!$('compare-class').value)throw new Error('These results have no shared phase name to compare.');const names=phaseNames.length?phaseNames:[$('compare-class').value],data=SegmentationViewer.combinePhases(await Promise.all(names.map(channel=>items.length===1?api('compare',{study:items[0].image,versions:[items[0].version],channel}).then(d=>({...d,same_image:true,entries:d.versions.map(v=>({...v,study:d.study,raw:d.raw}))})):api('compare-items',{items:items.map(e=>({image:e.image,version:e.version})),mode:$('comparison-mode').value,channel}))),names);const group=selectedGroup();if(group){data.phase_group=group;data.channel=group.name}data.selection={phase_cutoffs:items.map(e=>Object.fromEntries(names.map(name=>{let saved={};try{saved=JSON.parse(localStorage.getItem('tem-segmentation-cutoffs')||'{}')}catch{}return[name,saved[e.image+':'+e.version+':'+e.classes.indexOf(name)]??70]})))};if(context().basic)for(const entry of data.entries){entry.display_classifier_label=name(entry.model_ref);entry.display_model_warning=entry.model_warning?'Needs updating':''}return data}
  return{render,load,save:state=>{const items=selected();let saved={};try{saved=JSON.parse(localStorage.getItem('tem-segmentation-cutoffs')||'{}')}catch{}items.forEach((e,i)=>Object.entries(state.selection.phase_cutoffs[i]||{}).forEach(([name,cut])=>saved[e.image+':'+e.version+':'+e.classes.indexOf(name)]=cut));try{localStorage.setItem('tem-segmentation-cutoffs',JSON.stringify(saved))}catch{}},choices:()=>[...$('comparison-choices').children]};
 }};
})();
