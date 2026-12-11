/* Shared thumbnail browsing, with a reviewed folder-to-sample import. */
(() => {
 'use strict';
 const normal=path=>String(path||'').replaceAll('\\','/').replace(/\/$/,'');
 function inFolder(parent,folder,recursive=true){parent=normal(parent);folder=normal(folder);return parent===folder||recursive&&parent.startsWith(folder+'/')}
 function folderCondition(parent,folder,fallback=''){const relative=normal(parent).slice(normal(folder).length).replace(/^\//,'');return relative?relative.split('/')[0]:fallback}
 if(typeof module==='object')module.exports={inFolder,folderCondition};
 if(typeof document==='undefined')return;
 window.SegmentationImport={mount({api,context,onCatalog,onPick,refresh,openImage,fail}){
  const $=id=>document.getElementById(id),dialog=$('seg-image-browser');
  const samplePicker=SegmentationGrouping.mount($('seg-folder-sample'),()=>({images:context().images||[],project:context().project,study:$('seg-folder-study').value}));
  $('seg-folder-study').addEventListener('input',()=>samplePicker.refresh());
  let mode='single',files=[],folders=[],selected=new Set(),review=[],busy=false,stopping=false;
  const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
  const guard=fn=>async()=>{try{$('seg-import-error').textContent='';await fn()}catch(e){$('seg-import-error').textContent=e.message;if(!dialog.open)fail(e)}};
  const options=(el,rows,value)=>{el.replaceChildren(...rows.map(([id,text])=>{const o=node('option',text);o.value=id;return o}));el.value=rows.some(r=>r[0]===value)?value:rows[0]?.[0]||''};
  function matching(){const folder=$('seg-browser-folder').value,terms=$('seg-browser-search').value.toLocaleLowerCase().split(/\s+/).filter(Boolean),type=$('seg-browser-type').value;return files.filter(row=>(!folder||inFolder(row.parent_folder,folder,$('seg-browser-subfolders').checked))&&(!type||WorkbenchImageBrowser.fileType(row)===type)&&terms.every(t=>(row.name+' '+row.relative_path).toLocaleLowerCase().includes(t))).sort((a,b)=>(a.relative_path||a.path).localeCompare(b.relative_path||b.path,undefined,{numeric:true}))}
  function controls(){
   $('seg-browser-review').disabled=busy||!selected.size||!$('seg-browser-folder').value;
   $('seg-import-run').disabled=busy||!review.some(r=>r.prepared&&r.checked&&!r.done);
   $('seg-import-stop').hidden=!busy;$('seg-import-spinner').hidden=!busy;
   $('seg-import-progress').hidden=mode!=='folder'||!review.length;
   for(const id of ['seg-browser-folder','seg-browser-subfolders','seg-browser-search','seg-browser-type','seg-folder-study','seg-folder-sample','seg-folder-condition','seg-folder-conditions','seg-folder-classes','seg-folder-trim','seg-browser-all','seg-browser-none','seg-browser-rescan'])$(id).disabled=busy;
   samplePicker.setDisabled(busy);
  }
  function render(){
   const visible=matching(),host=$('seg-browser-grid');host.replaceChildren();host.style.setProperty('--preview-size',$('seg-browser-size').value+'px');
   $('seg-browser-count').textContent=visible.length+' shown · '+(mode==='folder'?selected.size+' selected':files.length+' in project');
   for(const row of visible){const tile=WorkbenchImageBrowser.createTile(row,{label:(mode==='folder'?'Select ':'Use ')+row.name,metadata:row.relative_path});
    if(mode==='folder')tile.setAttribute('aria-pressed',String(selected.has(row.id)));
    tile.disabled=busy;tile.onclick=guard(async()=>{if(mode==='single'){dialog.close();await onPick(row.id)}else{if(selected.has(row.id))selected.delete(row.id);else selected.add(row.id);render()}});host.append(tile);
   }
   if(!visible.length)host.append(node('p','No matching images. Check Project settings or reset the filters.'));
   controls();
  }
  function changeFolder(){selected.clear();if(mode==='folder'){
    $('seg-folder-sample').value=normal($('seg-browser-folder').value).split('/').at(-1)||'';
    samplePicker.refresh();
    for(const image of matching())selected.add(image.id);
   }review=[];$('seg-folder-review').hidden=true;render()}
  async function scan(){
   $('seg-import-status').textContent='Loading project images…';const data=await api('images',{project:context().project});files=data.images;folders=data.folders||[];onCatalog(data);
   options($('seg-browser-folder'),[...(mode==='single'?[['','All folders']]:[]),...folders.map(f=>[f,f])],$('seg-browser-folder').value);
   $('seg-import-status').textContent=files.length+' project images';changeFolder();
  }
  async function open(nextMode='single'){
   mode=nextMode;review=[];selected.clear();$('seg-image-browser-title').textContent=mode==='folder'?'Add folder as sample':'Choose image';$('seg-folder-options').hidden=mode!=='folder';$('seg-browser-selection').hidden=mode!=='folder';$('seg-folder-review').hidden=true;
   const c=context();$('seg-folder-study').value=c.study_group||'';$('seg-folder-condition').value=c.condition||'';$('seg-folder-classes').value=(c.classes||['Class 1','Class 2']).join(', ');
   $('seg-browser-search').value='';$('seg-browser-type').value='';$('seg-import-error').textContent='';$('seg-import-open').hidden=true;dialog.showModal();await scan();
  }
  function cropValue(row){return row.crop.value.split(/[\s,]+/).filter(Boolean).map(Number)}
  function previewRows(){
   const body=$('seg-import-rows');body.replaceChildren();
   for(const row of review){
    const tr=node('tr'),choice=node('td'),name=node('td'),condition=node('td'),crop=node('td'),scale=node('td'),status=node('td');
    const check=node('input');check.type='checkbox';check.checked=row.checked;check.disabled=busy||!row.prepared||row.done;check.setAttribute('aria-label','Import '+row.name);check.onchange=()=>{row.checked=check.checked;controls()};choice.append(check);
    const preview=node('div');preview.className='seg-import-preview';const url=WorkbenchImageBrowser.previewUrl(row);if(url){const image=node('img');image.src=url;image.alt='';preview.append(image)}name.append(preview,node('strong',row.name));
    const cond=node('input');cond.value=row.condition;cond.setAttribute('aria-label','Condition for '+row.name);cond.disabled=busy||row.done;cond.oninput=()=>row.condition=cond.value;condition.append(cond);
    row.crop=node('input');row.crop.value=(row.roi||[]).join(', ');row.crop.setAttribute('aria-label','Crop for '+row.name);row.crop.disabled=busy||row.done;row.crop.oninput=()=>row.roi=cropValue(row);crop.append(row.crop);
    if(row.prepared){const p=row.prepared.inspection;crop.append(node('small',p.width+' × '+p.height+' px · '+(p.footer_detected?'footer detected':'no footer detected')))}
    const unit=node('select');options(unit,[['pixel','Pixels'],['nm','nm / pixel']],row.unit||'pixel');unit.disabled=busy||row.done;unit.setAttribute('aria-label','Calibration units for '+row.name);
    const number=node('input');number.type='number';number.min='0';number.step='any';number.value=row.scale||'';number.hidden=unit.value==='pixel';number.disabled=busy||row.done;number.setAttribute('aria-label','Pixel size for '+row.name);number.oninput=()=>row.scale=Number(number.value);unit.onchange=()=>{row.unit=unit.value;number.hidden=unit.value==='pixel'};scale.append(unit,number);
    status.textContent=row.done?(row.existing?'Already imported':'Imported'):row.error||(row.prepared?(row.prepared.calibration_basis||'Uncalibrated pixels'):(busy?'Preparing…':'Not prepared'));if(row.error)status.className='seg-import-row-error';
    tr.append(choice,name,condition,crop,scale,status);body.append(tr);
   }
   controls();
  }
  async function reviewFolder(){
   const c=context();if(!$('seg-folder-study').value.trim())throw new Error('Enter a study name for these images.');if(!$('seg-folder-sample').value.trim())throw new Error('Enter a sample name.');
   const plan=await api('folder-plan',{project:c.project,folder:$('seg-browser-folder').value,file_ids:[...selected],subfolders:$('seg-browser-subfolders').checked,conditions_from_folders:$('seg-folder-conditions').checked,condition:$('seg-folder-condition').value});
   review=plan.images.map(row=>({...row,checked:true}));$('seg-folder-review').hidden=false;busy=true;stopping=false;render();previewRows();
   try{for(let i=0;i<review.length&&!stopping;i++){const row=review[i];$('seg-import-status').textContent='Preparing '+(i+1)+' / '+review.length+' · '+row.name;$('seg-import-progress').value=i/review.length;
     try{const p=await api('prepare',{file_id:row.id,preview:false});row.prepared=p;row.roi=$('seg-folder-trim').checked?p.roi:[0,0,p.inspection.width,p.inspection.height];row.unit=p.pixel_size_nm?'nm':'pixel';row.scale=p.pixel_size_nm||1;row.error=''}catch(e){row.checked=false;row.error=e.message}
     previewRows();
    }}finally{busy=false;$('seg-import-progress').value=review.filter(r=>r.prepared||r.error).length/review.length;$('seg-import-status').textContent='Review the crops, calibration and conditions below before importing.';render();previewRows()}
  }
  async function importFolder(){
   const list=review.filter(r=>r.prepared&&r.checked&&!r.done),c=context(),study=$('seg-folder-study').value.trim(),sample=$('seg-folder-sample').value.trim(),classes=$('seg-folder-classes').value.split(',').map(v=>v.trim());
   if(!study||!sample)throw new Error('Enter a study and sample name.');
   if(classes.length<2||classes.length>16||classes.some(name=>!name||name.length>80)||new Set(classes).size!==classes.length)throw new Error('Enter 2–16 distinct class names, each at most 80 characters.');
   const requests=list.map(row=>{const p=row.prepared,roi=row.roi,scale=row.unit==='pixel'?1:row.scale;
    if(!roi||roi.length!==4||roi.some(n=>!Number.isInteger(n))||roi[0]<0||roi[1]<0||roi[2]<2||roi[3]<2||roi[0]+roi[2]>p.inspection.width||roi[1]+roi[3]>p.inspection.height)throw new Error('Review the crop for '+row.name);
    if(!(scale>0&&Number.isFinite(scale)))throw new Error('Review the pixel size for '+row.name);
    return{row,body:{file_id:row.id,preparation_token:p.token,roi,calibration:{pixel_width:scale,pixel_height:scale,unit:row.unit},calibration_basis:row.unit==='pixel'?'Uncalibrated pixels':'Folder import: reviewed calibration',study_group:study,sample,condition:row.condition.trim(),classes}};
   });
   busy=true;stopping=false;let processed=0;render();previewRows();
   try{for(let i=0;i<requests.length&&!stopping;i++){const {row,body}=requests[i];$('seg-import-status').textContent='Importing '+(i+1)+' / '+requests.length+' · '+row.name;$('seg-import-progress').value=i/requests.length;
     try{const result=await api('folder-import',body);row.done=result.image.id;row.existing=result.existing;row.error=''}catch(e){row.error=e.message}
     processed++;
     previewRows();
    }}finally{busy=false;await refresh();render();previewRows();const done=review.filter(r=>r.done);$('seg-import-open').hidden=!done.length;$('seg-import-progress').value=requests.length?processed/requests.length:0;$('seg-import-status').textContent=(stopping?'Stopped · ':'')+done.length+' images ready · '+review.filter(r=>r.error).length+' errors. Completed images are kept; retry skips completed rows.'}
  }
  $('seg-browser-folder').onchange=$('seg-browser-subfolders').onchange=changeFolder;
  $('seg-browser-search').oninput=$('seg-browser-type').onchange=render;$('seg-browser-size').oninput=render;
  $('seg-browser-all').onclick=()=>{for(const row of matching())selected.add(row.id);render()};$('seg-browser-none').onclick=()=>{selected.clear();render()};
  $('seg-browser-rescan').onclick=guard(scan);$('seg-browser-review').onclick=guard(reviewFolder);$('seg-import-run').onclick=guard(importFolder);
  $('seg-import-stop').onclick=()=>{stopping=true;$('seg-import-status').textContent='Stopping after the current image…'};
  $('seg-browser-close').onclick=()=>{if(busy){stopping=true;return}dialog.close()};dialog.addEventListener('cancel',e=>{if(busy){e.preventDefault();stopping=true}});
  $('seg-import-open').onclick=guard(async()=>{const row=review.find(r=>r.done);if(row){dialog.close();await openImage(row.done)}});
  $('seg-folder-trim').onchange=()=>{for(const row of review)if(row.prepared&&!row.done){const p=row.prepared;row.roi=$('seg-folder-trim').checked?p.roi:[0,0,p.inspection.width,p.inspection.height]}previewRows()};
  $('seg-folder-conditions').onchange=()=>{for(const row of review)if(!row.done)row.condition=$('seg-folder-conditions').checked?folderCondition(row.parent_folder,$('seg-browser-folder').value,$('seg-folder-condition').value):$('seg-folder-condition').value;previewRows()};
  return{open};
 }};
})();
