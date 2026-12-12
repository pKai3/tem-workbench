/* Pick a frozen saved model; conditions are filters because pooled models can span them. */
(() => {
 'use strict';
 function choices(config){
  return (config.classifiers||[]).flatMap(family=>{
   const workflow=(config.study_workflows||[]).find(w=>w.mode==='basic'&&JSON.stringify([w.project,w.name])===JSON.stringify(family.scope));
   if(!workflow)return[];
   const model=family.versions.at(-1);if(!model)return[];
   const index=(workflow.classifier_rows||[]).findIndex(r=>r.classifier_id===family.id),row=workflow.classifier_rows?.[index];
   const name=row?(row.name_customized?row.name:'Training set '+(index+1)):family.name;
   const inputs=model.external_training?.length?model.external_training:model.training_images||[];
   const conditions=[...new Set(inputs.map(i=>i.group?.[3]||config.studies.find(s=>s.id===i.image_id)?.condition||'Unspecified'))];
   return[{family,model,project:family.scope[0],study:family.scope[1],name,conditions:conditions.length?conditions:['Unspecified']}];
  });
 }
 if(typeof module==='object')module.exports={choices};
 if(typeof document==='undefined')return;
 window.SegmentationClassifierPicker={mount({context,api,flush,refresh}){
  const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
  const dialog=node('dialog'),heading=node('h2','Use existing classifier'),filters=node('div'),project=node('select'),study=node('select'),condition=node('select'),list=node('div'),details=node('details'),summary=node('summary','Classifier details'),description=node('p'),error=node('p'),progress=node('p'),actions=node('div'),use=node('button','Use classifier'),cancel=node('button','Cancel'),upload=node('input'),importButton=node('button','Import classifier…');
  dialog.className='seg-classifier-picker';heading.id='seg-classifier-picker-title';dialog.setAttribute('aria-labelledby',heading.id);filters.className=actions.className='seg-row';list.className='seg-classifier-choices';error.setAttribute('role','alert');progress.setAttribute('role','status');
  const help=node('span'),info=node('button','ⓘ'),popup=node('span','A separate saved copy will be used. Source updates do not change this row. Features use image pixels; images are not automatically rescaled.');help.className='settings-help';info.type='button';info.setAttribute('aria-label','About classifier reuse');popup.className='settings-help-popup';popup.setAttribute('role','tooltip');help.append(info,popup);const header=node('div');header.className='seg-popup-heading';header.append(heading,help);
  for(const [label,input]of [['Project',project],['Study',study],['Condition',condition]]){const wrap=node('label',label);input.setAttribute('aria-label',label);wrap.append(input);filters.append(wrap)}
  upload.type='file';upload.accept='.zip';upload.hidden=true;for(const b of [use,cancel,importButton])b.type='button';details.append(summary,description);actions.append(importButton,cancel,use);dialog.append(header,filters,list,details,error,progress,upload,actions);document.body.append(dialog);
  let target=null,selected=null,busy=false,items=[];
  const options=(select,rows)=>{const old=select.value;select.replaceChildren(...rows.map(([value,text])=>{const o=node('option',text);o.value=value;return o}));select.value=rows.some(r=>r[0]===old)?old:rows[0]?.[0]||''};
  function render(reset=false){
   if(reset){options(project,[['','All projects'],...(context().config.sources||[]).map(p=>[p.id,p.name])]);project.value=context().workflow.project}
   const byProject=items.filter(i=>!project.value||i.project===project.value);
   options(study,[['','All studies'],...[...new Set(byProject.map(i=>i.study))].sort().map(s=>[s,s])]);
   const byStudy=byProject.filter(i=>!study.value||i.study===study.value);
   options(condition,[['','All conditions'],...[...new Set(byStudy.flatMap(i=>i.conditions))].sort().map(s=>[s,s])]);
   const visible=byStudy.filter(i=>!condition.value||i.conditions.includes(condition.value));list.replaceChildren();
   if(!visible.includes(selected))selected=null;
   let group='';for(const item of visible){const title=(context().config.sources||[]).find(p=>p.id===item.project)?.name||item.project;const next=title+' / '+item.study;if(next!==group){list.append(node('h3',next));group=next}
    const label=node('label'),radio=node('input');radio.type='radio';radio.name='saved-classifier';radio.checked=selected===item;radio.disabled=busy;radio.onchange=()=>{selected=item;showDetails()};label.append(radio,node('span',item.name+' · '+item.conditions.join(', ')));list.append(label);
   }
   if(!visible.length)list.append(node('p','No trained classifiers match these filters. Import a classifier file or choose another project.'));
   showDetails();
  }
  function showDetails(){use.disabled=busy||!selected;description.textContent=selected?['Classes: '+selected.model.classes.join(', '),'Saved: '+new Date(selected.model.saved_at*1000).toLocaleString(),'Origin: '+(selected.model.origin?.scope?.[1]||selected.study),'Features: '+(selected.model.settings.enabled_features||[]).join(', '),'Filter scale: '+selected.model.settings.minimum_sigma+'–'+selected.model.settings.maximum_sigma+' px','Training pixel scales: '+([...new Set((selected.model.external_training||selected.model.training_images||[]).map(i=>i.calibration).filter(Boolean).map(c=>c.pixel_width+(c.pixel_height!==c.pixel_width?' × '+c.pixel_height:'')+' '+c.unit+'/px'))].join(', ')||'Unknown'),'Training inputs: '+((selected.model.external_training||selected.model.training_images||[]).map(i=>i.name||i.image_id).join(', ')||'Unknown')].join('\n'):'Select a classifier to inspect its classes and training provenance.'}
  function checkScope(){const w=context().workflow;if(!target||w?.project!==target.project||w?.name!==target.name)throw new Error('The study changed. Reopen the classifier chooser.')}
  async function save(action){if(busy)return;busy=true;error.textContent='';progress.textContent='Saving classifier…';use.disabled=cancel.disabled=importButton.disabled=true;project.disabled=study.disabled=condition.disabled=true;
   try{checkScope();await flush();checkScope();await action();await refresh();dialog.close()}
   catch(e){error.textContent=e.message}
   finally{busy=false;progress.textContent='';cancel.disabled=importButton.disabled=false;project.disabled=study.disabled=condition.disabled=false;render()}
  }
  use.onclick=()=>{const picked=selected;if(picked)save(()=>api('use-classifier',{...target,model_ref:picked.model.ref}))};
  importButton.onclick=()=>upload.click();upload.onchange=()=>{const file=upload.files[0];if(!file)return;save(async()=>{const response=await fetch('/api/segmentation/import-classifier?'+new URLSearchParams(target),{method:'POST',headers:{'Content-Type':'application/zip','X-TEM-Token':context().config.token},body:file});const value=await response.json();if(!response.ok)throw new Error(value.error||'Import failed')});upload.value=''};
  cancel.onclick=()=>dialog.close();dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault()});for(const input of [project,study,condition])input.onchange=()=>render();
  return{async open(row){if(!context().config.classifier_reuse)throw new Error('Restart Workbench after Fiji jobs finish to enable classifier reuse.');const w=context().workflow;target={project:w.project,name:w.name,row:row.id,revision:row.revision};selected=null;items=choices(context().config).sort((a,b)=>(a.project+'/'+a.study+'/'+a.name).localeCompare(b.project+'/'+b.study+'/'+b.name));error.textContent='';progress.textContent='';study.value=condition.value='';render(true);dialog.showModal()},async export(ref){if(!context().config.classifier_reuse)throw new Error('Restart Workbench after Fiji jobs finish to enable classifier export.');const record=await api('export-classifier',{model_ref:ref});const link=node('a');link.href=record.download;link.download=record.filename;link.click();return record}};
 }};
})();
