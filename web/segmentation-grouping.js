/* Existing sample choices are scoped to the selected project and study. */
(() => {
 'use strict';
 function sampleNames(images,project,study){
  return [...new Set(images.filter(image=>(!project||(image.source?.project_id||image.source?.source_id)===project)&&(image.study_group||'Ungrouped')===(study.trim()||'Ungrouped')).map(image=>image.sample).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 }
 function mount(input,getContext){
  const select=document.createElement('select'),label=input.closest('label');
  select.id=input.id+'-choice';select.setAttribute('aria-label',label.firstChild.textContent.trim());
  input.setAttribute('aria-label','New sample name');input.placeholder='New sample name';input.maxLength=150;
  label.classList.add('seg-sample-control');input.before(select);
  select.onchange=()=>{input.hidden=select.value!=='new';input.required=!input.hidden;input.value=select.value==='new'?'':select.selectedOptions[0].dataset.name||'';if(!input.hidden)input.focus()};
  function refresh(){
   const {images,project,study}=getContext(),names=sampleNames(images,project,study||''),value=input.value;
   const rows=[['','Choose sample',''],...names.map((name,i)=>['sample-'+i,name,name]),['new','Add new sample…','']];
   select.replaceChildren(...rows.map(([id,text,name])=>{const option=document.createElement('option');option.value=id;option.textContent=text;option.dataset.name=name;return option}));
   select.value=names.includes(value)?'sample-'+names.indexOf(value):value?'new':'';input.hidden=select.value!=='new';input.required=!input.hidden;
  }
  return{refresh,setDisabled:value=>{select.disabled=value;input.disabled=value}};
 }
 if(typeof module==='object')module.exports={sampleNames};
 if(typeof window!=='undefined')window.SegmentationGrouping={mount,sampleNames};
})();

/* Editable grouping rules for Basic preparation; acquisition values stay separate. */
(() => {
 'use strict';
 const definitions=[['magnification','Magnification','×','number'],['voltage_kv','Voltage','kV','number'],['working_distance','Working distance','mm','number'],['probe','Probe','','number'],['acquisition_date','Acquired','','date'],['condition','Condition label','','text']];
 const defaults=()=>({sample:true,conditions:true,fields:['magnification','voltage_kv']});
 const normalMag=value=>{const m=String(value??'').replace(/[,\s]/g,'').match(/^[x×]?(\d+(?:\.\d+)?)([km])?[x×]?$/i);return m&&Number(m[1])>0?Number(m[1])*({k:1000,m:1000000}[m[2]?.toLowerCase()]||1):null};
 const compactMag=value=>Number(value)>=1000?Number(value)/1000+'k':String(value);
 function imageValues(image,extractors,suggestedSample){
  const preparation=image.source?.preparation||{},review=image.metadata_review||{},metadata={...preparation.metadata,...review.metadata};
  let name=String(image.source?.path||image.name||'').split(/[\\/]/).at(-1);if(!/\.(?:tiff?|png|jpe?g|bmp|dm[34])$/i.test(name))name+='.tif';
  const result={sample:{value:image.sample?.trim()||(suggestedSample||extractors.inferSample(name,metadata)).value,source:image.sample?.trim()?'Image details':'Filename / metadata'},condition:{value:image.condition||'',source:'Image details'}};
  for(const [key,,unit]of definitions.filter(d=>d[0]!=='condition')){const entry=metadata[key];result[key]=entry&&typeof entry==='object'?{...entry}:{value:entry??null,unit,source:entry==null?'Unavailable':'Metadata'}}
  const filename=extractors.inferCondition(name,{}).alternatives?.[0],footerText=review.footer_ocr_text??preparation.footer_ocr_text??preparation.footer_ocr_raw_text??'';
  const match=footerText.match(/(?:[x×]\s*|\bmag(?:nification)?\s*[:=]?\s*)(\d+(?:\s*,\s*\d{3})*(?:\.\d+)?\s*[kM]?)/i)||footerText.match(/\b(\d+(?:,\d{3})*(?:\.\d+)?\s*[kM]?)\s*[x×]\b/i);
  const entry=result.magnification,manual=entry.source==='Manual';
  if(!manual&&match&&normalMag(match[1]))result.magnification={value:normalMag(match[1]),unit:'×',source:'Footer OCR'};
  else if(!manual&&!normalMag(entry.value)&&filename)result.magnification={value:normalMag(filename),unit:'×',source:'Filename fallback'};
  else result.magnification={...entry,value:normalMag(entry.value)};
  if(filename&&result.magnification.value&&normalMag(filename)!==result.magnification.value)result.magnification.note='Filename says '+filename+'; grouping uses '+compactMag(result.magnification.value)+' from '+result.magnification.source+'.';
  return result;
 }
 function sampleSuggestions(images,extractors){
  const suggestions=extractors.inferSamples(images);
  return images.map((image,i)=>{
   const name=String(image.source?.path||image.name||'').split(/[\\/]/).at(-1),metadata={...image.source?.preparation?.metadata,...image.metadata_review?.metadata},current=image.sample?.trim();
   // Saved labels remain authoritative. This explicit review action only
   // revisits empty labels and the earlier per-file filename suggestions.
   return !current||current===extractors.inferSample(name,metadata).value?suggestions[i]:null;
  });
 }
 function groupImages(images,rules,extractors){
  const groups=new Map(),compare=(a,b)=>a.localeCompare(b,undefined,{numeric:true}),samples=extractors.inferSamples(images);
  for(const [index,image] of images.entries()){
   const values=imageValues(image,extractors,samples[index]),parts=[],keys=[];if(rules.sample){parts.push(values.sample.value||'Unassigned sample');keys.push(values.sample.value||'')}
   if(rules.conditions)for(const key of rules.fields){
    const [,label,unit]=definitions.find(d=>d[0]===key)||[],entry=values[key];if(!entry||!label)continue;
    let value=entry.value;if(key==='working_distance'&&['µm','um','μm'].includes(entry.unit)&&value!=null)value=Number(value)/1000;
    keys.push([key,value??'',key==='probe'?[entry.kind||'',entry.unit||'']:'']);
    parts.push(label+': '+(value==null||value===''?'unspecified':key==='magnification'?compactMag(value)+'×':String(value)+(entry.unit||unit?' '+(key==='working_distance'?'mm':entry.unit||unit):'')));
   }
   const key=JSON.stringify(keys),label=parts.join(' · ')||'All images';
   if(!groups.has(key))groups.set(key,{key,label,sample:rules.sample?values.sample.value:'',condition:parts.slice(rules.sample?1:0).join(' · '),images:[]});groups.get(key).images.push(image);
  }
  return [...groups.values()].sort((a,b)=>compare(a.label,b.label)).map(g=>({...g,images:g.images.sort((a,b)=>compare(a.name,b.name)||compare(a.id,b.id))}));
 }
 if(typeof module==='object')Object.assign(module.exports,{definitions,defaults,imageValues,groupImages,sampleSuggestions});
 if(typeof document==='undefined')return;
 window.SegmentationSetup={mount({context,api,projectApi,refresh,changed,inspect}){
  const $=id=>document.getElementById(id),node=(tag,text,css)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(css)e.className=css;return e};
  const states=new Map();let current=null,review=null,reviewBusy=false,previewSignature='';
  const extractors=window.SegmentationImport;
  function state(){const c=context(),key=JSON.stringify(c.selection);if(!states.has(key))states.set(key,{key,scope:c.selection,rules:structuredClone(c.workflow?.grouping_rules||defaults()),revision:c.workflow?.grouping_revision||0,saved:JSON.stringify(c.workflow?.grouping_rules||defaults()),saving:null,error:''});return states.get(key)}
  function message(){if(!current)return;const dirty=JSON.stringify(current.rules)!==current.saved;$('seg-grouping-status').textContent=current.error|| (current.saving?'Saving grouping…':dirty?'Grouping not saved':'Editable anytime · use Rebuild from groups to update training sets.');$('seg-grouping-retry').hidden=!current.error}
  async function save(s=state()){
   if(s.saving)return s.saving;
   s.error='';s.saving=(async()=>{while(JSON.stringify(s.rules)!==s.saved){
    if(!context().config.study_grouping)throw new Error('Restart Workbench after Fiji jobs finish to save grouping rules.');
    const rules=structuredClone(s.rules),result=await api('study-grouping',{project:s.scope.project,name:s.scope.name,rules,revision:s.revision});s.saved=JSON.stringify(rules);s.revision=result.revision;
   }})();message();
   try{await s.saving}catch(e){s.error=e.message;throw e}finally{s.saving=null;message()}
   await refresh();if(JSON.stringify(s.rules)!==s.saved)return save(s);
  }
  function update(){const s=state();s.rules={sample:$('seg-group-sample').checked,conditions:$('seg-group-conditions').checked,fields:[...$('seg-group-fields').querySelectorAll('input:checked')].map(i=>i.value)};previewSignature='';changed();save(s).catch(()=>{})}
  const fields=$('seg-group-fields');for(const [key,label]of definitions){const l=node('label',undefined,'seg-check'),check=node('input');check.type='checkbox';check.value=key;check.onchange=update;l.append(check,node('span',label));fields.append(l)}
  $('seg-group-sample').onchange=$('seg-group-conditions').onchange=update;$('seg-grouping-retry').onclick=()=>save().catch(()=>{});
  function groups(){const c=context();return groupImages(c.images,state().rules,extractors)}
  function render(){
   const c=context();if(c.workflow?.mode!=='basic')return;const s=state();current=s;
   if(!s.saving&&JSON.stringify(s.rules)===s.saved&&(c.workflow.grouping_revision||0)>s.revision){s.rules=structuredClone(c.workflow.grouping_rules);s.revision=c.workflow.grouping_revision;s.saved=JSON.stringify(s.rules)}
   $('seg-group-sample').checked=s.rules.sample;$('seg-group-conditions').checked=s.rules.conditions;
   for(const check of fields.querySelectorAll('input')){check.checked=s.rules.fields.includes(check.value);check.disabled=!s.rules.conditions}
   const grouped=groups();$('seg-group-count').textContent=grouped.length+' suggested group'+(grouped.length===1?'':'s');message();
   const sig=JSON.stringify([s.key,s.rules,c.images]);if(sig===previewSignature)return;previewSignature=sig;const host=$('seg-group-preview');host.replaceChildren();
   for(const group of grouped){const line=node('div',undefined,'seg-group-preview-row');line.append(node('strong',group.label),node('span',group.images.map(i=>i.name).join(', '),'hint'));host.append(line)}
  }
  function showReview(){
   const c=context();review={scope:JSON.stringify(c.selection),rows:c.images.map(image=>({image:structuredClone(image),values:imageValues(image,extractors),edits:{},read:false}))};$('seg-group-values-error').textContent='';renderReview();$('seg-group-values-dialog').showModal();
  }
  function renderReview(){
   const keys=['sample','condition',...definitions.map(d=>d[0]).filter(k=>k!=='condition'&&(k==='magnification'||state().rules.fields.includes(k)))];
   const header=$('seg-group-values-head'),body=$('seg-group-values-body');header.replaceChildren(node('th','Image'));body.replaceChildren();
   for(const key of keys){const d=definitions.find(d=>d[0]===key);header.append(node('th',key==='sample'?'Sample':d[1]+(d[2]?' · '+d[2]:'')))}
   for(const row of review.rows){const tr=node('tr'),name=node('td'),open=node('button',row.image.name);open.type='button';open.onclick=()=>{if(reviewBusy||review.rows.some(r=>Object.keys(r.edits).length||r.read)){$('seg-group-values-error').textContent='Save your value changes before opening image details.';return}$('seg-group-values-dialog').close();inspect(row.image)};SegmentationImagePreview.attach(open,row.image);name.append(open);tr.append(name);
    for(const key of keys){const d=definitions.find(d=>d[0]===key),entry=row.values[key],cell=node('td'),input=node('input'),source=node('small',entry.source||'Unavailable');input.type=d?.[3]||'text';input.value=entry.value??'';input.setAttribute('aria-label',(key==='sample'?'Sample':d[1])+' for '+row.image.name);if(input.type==='number'){input.min='0.000001';input.step='any'}else input.maxLength=150;
     input.oninput=()=>{row.edits[key]=input.type==='number'?(input.value?Number(input.value):null):input.value;row.values[key]={...row.values[key],value:row.edits[key],source:'Manual'};source.textContent='Manual'};
     if(entry.note){source.title=entry.note;cell.append(node('small',entry.note,'seg-group-conflict'))}cell.append(input,source);tr.append(cell);
    }body.append(tr);
   }
  }
  $('seg-group-values-open').onclick=showReview;
  $('seg-group-suggest-samples').onclick=()=>{
   if(reviewBusy)return;let count=0;const suggestions=sampleSuggestions(review.rows.map(r=>r.image),extractors);
   review.rows.forEach((row,i)=>{const suggestion=suggestions[i];if(!suggestion||row.edits.sample!==undefined||suggestion.value===row.values.sample.value)return;row.edits.sample=suggestion.value;row.values.sample={value:suggestion.value,source:suggestion.evidence};count++});
   renderReview();$('seg-group-values-error').textContent=count?count+' sample names suggested. Review and save the changes.':'No new sample suggestions. Custom names and current edits are kept.';
  };
  $('seg-group-read-footer').onclick=async()=>{
   if(reviewBusy)return;reviewBusy=true;$('seg-group-read-footer').disabled=$('seg-group-values-save').disabled=true;
   const status=$('seg-group-values-error');status.textContent='Reading footer metadata…';let read=0,failed=0,firstError='';
   try{for(const row of review.rows){if(!row.image.source?.path)continue;const info=await projectApi('figures/inspect',{path:row.image.source.path});if(row.image.source.preparation?.sha256&&row.image.source.preparation.sha256!==info.sha256)throw new Error(row.image.name+': source changed; add it as a new image.');
    if(info.ocr_error){failed++;firstError||=WorkbenchImageMetadata.ocrNotice(info);continue}
    const previous=row.image.metadata_review||{},manual=Object.fromEntries(Object.entries(previous.metadata||{}).filter(([,v])=>v?.source==='Manual'));
    row.image.metadata_review={...previous,metadata:{...info.metadata,...manual},footer_ocr_text:info.footer_ocr_text,footer_ocr_raw_text:info.footer_ocr_raw_text,scale_ocr_text:info.scale_ocr_text,ocr_available:info.ocr_available,ocr_status:info.ocr_status,ocr_error:info.ocr_error,inspection_version:info.inspection_version};row.read=true;row.values=imageValues(row.image,extractors);for(const [k,v]of Object.entries(row.edits))row.values[k]={...row.values[k],value:v,source:'Manual'};read++;
   }status.textContent=failed?read+' images read. '+failed+' OCR errors. '+firstError:read+' images read. Review the values and save.'}catch(e){status.textContent=e.message}finally{reviewBusy=false;$('seg-group-read-footer').disabled=$('seg-group-values-save').disabled=false;renderReview()}
  };
  $('seg-group-values-save').onclick=async()=>{
   if(reviewBusy)return;reviewBusy=true;$('seg-group-values-save').disabled=true;
   try{if(review.scope!==JSON.stringify(context().selection))throw new Error('Study changed. Reopen the values table.');
    for(const row of review.rows){if(!row.read&&!Object.keys(row.edits).length)continue;const body={study:row.image.id},metadata={...row.image.source?.preparation?.metadata,...row.image.metadata_review?.metadata};
     for(const [key,value]of Object.entries(row.edits)){if(key==='sample'||key==='condition')body[key]=value;else{if(value!==null&&(!Number.isFinite(value)||value<=0)&&definitions.find(d=>d[0]===key)[3]==='number')throw new Error('Enter a positive '+key+' for '+row.image.name);metadata[key]={...row.values[key],value,source:'Manual'};delete metadata[key].note}}
     if(row.read||Object.keys(row.edits).some(k=>!['sample','condition'].includes(k)))body.metadata_review={...row.image.metadata_review,metadata};await api('organize',body);row.read=false;row.edits={};
    }$('seg-group-values-dialog').close();await refresh();previewSignature='';changed();
   }catch(e){$('seg-group-values-error').textContent=e.message}finally{reviewBusy=false;$('seg-group-values-save').disabled=false}
  };
  return{render,groups,save,rules:()=>state().rules};
 }};
})();
