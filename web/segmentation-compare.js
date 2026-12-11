/* Result selection is separate from model assignment and the working draft. */
(() => {
 'use strict';
 const refKey=ref=>ref?ref.image+'/'+ref.version:'';
 function commonClasses(entries){return entries.length?entries[0].classes.filter(c=>entries.every(e=>e.classes.includes(c))):[]}
 if(typeof module==='object')module.exports={commonClasses};
 if(typeof document==='undefined')return;
 window.SegmentationCompare={mount({context,api,name,onChange}){
  const $=id=>document.getElementById(id),letters=['A','B','C','D'];let selection=[],signature='';
  const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
  function scope(){const c=context(),image=c.config.studies.find(s=>s.id===c.sid);return{...c,image,images:image?c.config.studies.filter(s=>(s.source.project_id||s.source.source_id||'')===(image.source.project_id||image.source.source_id||'')&&(s.study_group||'Ungrouped')===(image.study_group||'Ungrouped')):[]}}
  function entries(){const c=scope(),same=$('comparison-mode').value==='same';return(same?(c.image?[c.image]:[]):c.images).flatMap(image=>(c.config.image_status?.[image.id]?.predictions||[]).map(p=>({...p,image:image.id,imageName:image.name,classes:p.classes||c.detail?.versions.find(v=>v.id===p.version)?.classes||[]})))}
  function options(select,rows,chosen){select.replaceChildren(...rows.map(([value,text])=>{const o=node('option',text);o.value=value;return o}));if(rows.some(r=>r[0]===chosen))select.value=chosen}
  function filtered(){const value=$('comparison-classifier').value;return entries().filter(e=>!value||($('comparison-mode').value==='same'?context().config.classifiers.find(f=>f.id===value)?.versions.some(v=>refKey(v.ref)===refKey(e.model_ref)):refKey(e.model_ref)===value))}
  function selected(){const available=filtered();return selection.map(ref=>available.find(e=>refKey(e)===ref)).filter(Boolean)}
  function render(force=false){
   const c=scope(),same=$('comparison-mode').value==='same',count=Number($('comparison-count').value),all=entries();
   const sig=JSON.stringify([c.sid,same,count,all,c.config.classifiers]);if(!force&&sig===signature)return;signature=sig;
   const current=$('comparison-classifier').value,rows=same?c.config.classifiers.filter(f=>f.versions.some(v=>all.some(e=>refKey(e.model_ref)===refKey(v.ref)))).map(f=>[f.id,f.name.replace(/ · saved classifiers$/,'')]):[...new Map(all.map(e=>[refKey(e.model_ref),[refKey(e.model_ref),name(e.model_ref)]])).values()];
   options($('comparison-classifier'),[['',same?'All classifier families':'Any classifier'],...rows],current);$('comparison-classifier-label').firstChild.textContent=same?'Classifier family':'Same classifier (optional)';
   const available=filtered(),used=new Set();selection=Array.from({length:count},(_,i)=>{
    let entry=available.find(e=>refKey(e)===selection[i]&&!used.has(same?refKey(e):e.image));
    if(!entry)entry=available.slice().reverse().find(e=>!used.has(same?refKey(e):e.image));
    if(entry)used.add(same?refKey(entry):entry.image);return entry?refKey(entry):'';
   });
   const host=$('comparison-choices');host.replaceChildren();
   selection.forEach((value,i)=>{
    const label=node('label',letters[i]+' · '+(same?'Result':'Image / result')),select=node('select');select.setAttribute('aria-label',letters[i]+' comparison result');
    options(select,[['','Choose a result'],...available.map(e=>[refKey(e),(same?'':e.imageName+' · ')+e.label+' · '+name(e.model_ref)])],value);
    select.onchange=()=>{selection[i]=select.value;renderChannels();onChange()};label.append(select);host.append(label);
   });renderChannels();
  }
  function renderChannels(){const current=$('compare-class').value;options($('compare-class'),commonClasses(selected()).map(c=>[c,c]),current)}
  for(const id of ['comparison-mode','comparison-count','comparison-classifier'])$(id).onchange=()=>{if(id==='comparison-mode'){$('comparison-classifier').value='';selection=[]}render(true);onChange()};
  $('compare-class').onchange=onChange;
  async function load(){const items=selected();if(items.length!==Number($('comparison-count').value))throw new Error('Choose a saved result for each panel.');if(!$('compare-class').value)throw new Error('These results have no shared phase name to compare.');return api('compare-items',{items:items.map(e=>({image:e.image,version:e.version})),mode:$('comparison-mode').value,channel:$('compare-class').value})}
  return{render,load};
 }};
})();
