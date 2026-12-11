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
