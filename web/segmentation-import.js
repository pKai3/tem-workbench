/* Shared thumbnail browsing, with a reviewed folder-to-sample import. */
(() => {
 'use strict';
 const normal=path=>String(path||'').replaceAll('\\','/').replace(/\/$/,'');
 function inFolder(parent,folder,recursive=true){parent=normal(parent);folder=normal(folder);return parent===folder||recursive&&parent.startsWith(folder+'/')}
 function folderCondition(parent,folder,fallback=''){const relative=normal(parent).slice(normal(folder).length).replace(/^\//,'');return relative?relative.split('/')[0]:fallback}
 function magnification(value){
  const match=String(value??'').replace(/,/g,'').trim().match(/^(?:[x×]\s*)?(\d+(?:\.\d+)?)\s*([km])?\s*[x×]?$/i);
  if(!match)return null;const n=Number(match[1])*({k:1000,m:1000000}[match[2]?.toLowerCase()]||1);return n>0?Number((n/1000).toPrecision(8))+'k':null;
 }
 function inferCondition(name,metadata={},fallback=''){
  const stem=name.replace(/\.[^.]+$/,''),evidence=[],parts=[],magnifications=[];
  const add=(value,source)=>{if(value&&!parts.includes(value))parts.push(value);if(value)evidence.push(source+': '+value)};
  for(const m of stem.matchAll(/(?:^|[_\s-])((?:[x×]\s*\d+(?:\.\d+)?\s*[kKmM]?)|(?:\d+(?:\.\d+)?\s*[kKmM](?:[x×])?)|(?:\d+(?:\.\d+)?\s*[x×]))(?=$|[_\s.-])/g)){
   const value=magnification(m[1]);if(value&&!magnifications.includes(value))magnifications.push(value);if(value)evidence.push('Filename: '+value);
  }
  const mag=metadata.magnification,recorded=magnification(mag?.value??mag);
  if(recorded){if(!magnifications.includes(recorded))magnifications.push(recorded);evidence.push((mag?.source||'Metadata')+': '+recorded)}
  // Explicit condition fields and labelled filename tokens; never guess from bare numbers.
  for(const key of ['condition','heat_treatment','treatment','temperature','duration']){
   const entry=metadata[key];if(entry!==undefined&&entry!==null){const value=typeof entry==='object'?entry.value:entry;if(value!==undefined)add(String(value)+(entry.unit?' '+entry.unit:''),entry.source||'Metadata '+key.replaceAll('_',' '))}
  }
  const treatment=stem.match(/(?:^|[_\s-])(as[-_ ]?(?:built|cast|received)|annealed|aged|quenched|stress[-_ ]?relieved)(?=$|[_\s-])/i);
  if(treatment)add(treatment[1].replaceAll('_','-').toLowerCase(),'Filename');
  for(const m of stem.matchAll(/(?:^|[_\s-])(\d+(?:\.\d+)?)\s*(°?C|h(?:rs?)?|min)(?=$|[_\s-])/gi))add(m[1]+(m[2].toLowerCase().endsWith('c')?' °C':m[2].toLowerCase().startsWith('h')?' h':' min'),'Filename');
  if(magnifications.length)parts.push(magnifications[0]);
  return{value:parts.join(' · ')||fallback,evidence:evidence.join(' · ')||(fallback?'Folder / default: '+fallback:'No condition found; enter one or leave unspecified.'),conflict:magnifications.length>1,alternatives:magnifications};
 }
 function memberships(row,images,project,study){
  const all=row.study_memberships||images.filter(i=>normal(i.source?.path)===normal(row.path)).map(i=>({id:i.id,study:i.study_group||'Ungrouped',sample:i.sample||'Unassigned',condition:i.condition||'Unspecified',project:i.source?.project_id||i.source?.source_id||'',removed:Boolean(i.removed_from_study_at)}));
  return all.filter(i=>(!project||i.project===project)&&(!study||i.study===study));
 }
 function sampleStem(name){
  const stem=normal(name).split('/').at(-1).replace(/\.(?:tiff?|png|jpe?g|bmp|dm[34])$/i,''),condition=stem.search(/[_\s-](?:(?:[x×]\s*)?\d+(?:\.\d+)?\s*(?:[kKmM](?:[x×])?|[x×]|°?C|h(?:rs?)?|min)|as[-_ ]?(?:built|cast|received)|annealed|aged|quenched|stress[-_ ]?relieved)(?=$|[_\s-])/i);
  return{stem,prefix:condition>0?stem.slice(0,condition).replace(/[_\s-]+$/,''):stem,condition:condition>0};
 }
 const numberedSample=value=>value.match(/^(.+?)([-\s])(\d+)$/);
 const patternKey=(prefix,separator)=>JSON.stringify([prefix.replace(/\d+/g,'#'),separator]);
 function samplePatterns(names){
  const prefixes=new Set(names.map(name=>sampleStem(name).prefix)),cohorts=new Map();
  for(const prefix of prefixes){const match=numberedSample(prefix);if(!match)continue;const key=JSON.stringify([match[1],match[2]]);if(!cohorts.has(key))cohorts.set(key,{key:patternKey(match[1],match[2]),numbers:new Set()});cohorts.get(key).numbers.add(Number(match[3]))}
  return{prefixes,repeated:new Set([...cohorts.values()].filter(c=>c.numbers.size>1).map(c=>c.key))};
 }
 function sampleSuggestion(name,metadata,fallback,patterns){
  for(const key of ['sample','sample_name','specimen','specimen_name']){const entry=metadata[key],value=entry?.value??entry;if(typeof value==='string'&&value.trim())return{value:value.trim(),evidence:entry?.source||'Sample metadata'}}
  const {stem,prefix,condition}=sampleStem(name),replicate=prefix.replace(/(?:[_\s-](?:rep(?:licate)?|field|image|img)[_\s-]*|_)\d+$/i,'');
  if(replicate!==prefix&&replicate)return{value:replicate,evidence:'Filename before image number'};
  // A bare hyphen/space number is ambiguous in isolation. Repeated suffixes
  // establish a replicate pattern; matching specimen IDs inherit that pattern.
  const candidate=numberedSample(prefix);
  if(candidate&&/[a-z]/i.test(candidate[1])){
   if(patterns.repeated.has(patternKey(candidate[1],candidate[2]))||patterns.prefixes.has(candidate[1]))return{value:candidate[1],evidence:'File list: numbered replicates of '+candidate[1]};
  }
  return{value:condition?prefix:fallback||stem,evidence:condition?'Filename before condition':fallback?'Default sample':'Filename; review sample grouping'};
 }
 function inferSample(name,metadata={},fallback='',names=[]){return sampleSuggestion(name,metadata,fallback,samplePatterns([...names,name]))}
 const imageFilename=image=>normal(image.source?.path||image.path||image.name).split('/').at(-1);
 const sampleMetadata=image=>({...image.source?.preparation?.metadata,...image.metadata_review?.metadata,...image.prepared?.inspection?.metadata,...image.metadata});
 function inferSamples(images,fallback=''){
  const names=images.map(imageFilename),patterns=samplePatterns(names);
  return images.map((image,i)=>sampleSuggestion(names[i],sampleMetadata(image),fallback,patterns));
 }
 function completedImport(review,stopping){return !stopping&&review.some(r=>r.done)&&review.every(r=>!r.error&&(!r.checked||r.done))}
 function samplePlan(rows,existing){const names=[...new Set(rows.filter(r=>r.checked&&r.prepared&&!r.done).map(r=>(r.sample||'').trim()).filter(Boolean))];return{created:names.filter(n=>!existing.includes(n)),existing:names.filter(n=>existing.includes(n))}}
 function groupImages(images){
  const groups=new Map(),order=(a,b)=>a.localeCompare(b,undefined,{numeric:true});
  const suggestions=inferSamples(images);
  for(const [index,image] of images.entries()){
   const metadata={...image.source?.preparation?.metadata,...image.metadata_review?.metadata};
   let name=normal(image.source?.path).split('/').at(-1)||image.name||'';
   if(!/\.(?:tiff?|png|jpe?g|bmp|dm[34])$/i.test(name))name+='.tif';
   const sample=image.sample?.trim()||suggestions[index].value||'Unassigned';
   const inferred=inferCondition(name,metadata),condition=image.condition?.trim()||inferred.value;
   const conflict=!image.condition?.trim()&&inferred.conflict;
   // Conflicting evidence stays visible and is never silently pooled into a set.
   const key=JSON.stringify([sample,condition,conflict?image.id:'']);
   if(!groups.has(key))groups.set(key,{key,sample,condition,conflict,evidence:inferred.evidence,images:[]});
   groups.get(key).images.push(image);
  }
  return [...groups.values()].sort((a,b)=>order(a.sample,b.sample)||order(a.condition,b.condition)).map(g=>({...g,images:g.images.sort((a,b)=>order(a.name,b.name)||order(a.id,b.id))}));
 }
 if(typeof module==='object')module.exports={inFolder,folderCondition,magnification,inferCondition,inferSample,inferSamples,samplePlan,memberships,groupImages,completedImport};
 if(typeof document==='undefined')return;
 window.SegmentationImport={groupImages,inferSample,inferSamples,inferCondition,mount({api,context,onCatalog,onPick,refresh,openImported,fail}){
  const $=id=>document.getElementById(id),dialog=$('seg-image-browser');
  const samplePicker=SegmentationGrouping.mount($('seg-folder-sample'),()=>({images:context().images||[],project:context().project,study:$('seg-folder-study').value}));
  $('seg-folder-study').addEventListener('input',()=>samplePicker.refresh());
  let mode='single',files=[],folders=[],selected=new Set(),review=[],busy=false,stopping=false;
  const currentMemberships=row=>memberships(row,context().images||[],context().project,$('seg-folder-study').value.trim()||context().study_group||'Ungrouped');
  const alreadyAdded=row=>currentMemberships(row).length>0;
  const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
  const guard=fn=>async()=>{try{$('seg-import-error').textContent='';await fn()}catch(e){$('seg-import-error').textContent=e.message;if(!dialog.open)fail(e)}};
  const options=(el,rows,value)=>{el.replaceChildren(...rows.map(([id,text])=>{const o=node('option',text);o.value=id;return o}));el.value=rows.some(r=>r[0]===value)?value:rows[0]?.[0]||''};
  function matching(){const folder=$('seg-browser-folder').value,terms=$('seg-browser-search').value.toLocaleLowerCase().split(/\s+/).filter(Boolean),type=$('seg-browser-type').value;return files.filter(row=>(!folder||inFolder(row.parent_folder,folder,$('seg-browser-subfolders').checked))&&(!type||WorkbenchImageBrowser.fileType(row)===type)&&terms.every(t=>(row.name+' '+row.relative_path).toLocaleLowerCase().includes(t))).sort((a,b)=>(a.relative_path||a.path).localeCompare(b.relative_path||b.path,undefined,{numeric:true}))}
  function controls(){
   $('seg-browser-review').disabled=busy||!selected.size||(mode==='folder'&&!$('seg-browser-folder').value);
   $('seg-import-run').disabled=busy||!review.some(r=>r.prepared&&r.checked&&!r.done);
   $('seg-import-stop').hidden=!busy;$('seg-import-spinner').hidden=!busy;
   $('seg-import-progress').hidden=mode==='single'||!review.length;
   for(const id of ['seg-browser-folder','seg-browser-subfolders','seg-browser-search','seg-browser-type','seg-folder-study','seg-folder-sample','seg-folder-condition','seg-folder-conditions','seg-folder-classes','seg-folder-trim','seg-browser-all','seg-browser-none','seg-browser-rescan'])$(id).disabled=busy;
   samplePicker.setDisabled(busy);
   for(const id of ['seg-condition-infer','seg-sample-infer','seg-apply-sample','seg-apply-condition','seg-condition-bulk'])$(id).disabled=busy;
  }
  function render(){
   for(const id of selected)if(!files.some(r=>r.id===id))selected.delete(id);
   const visible=matching(),host=$('seg-browser-grid');host.replaceChildren();host.style.setProperty('--preview-size',$('seg-browser-size').value+'px');
   for(const row of files)if(alreadyAdded(row))selected.delete(row.id);
   $('seg-browser-count').textContent=visible.length+' shown · '+(mode!=='single'?selected.size+' selected':files.length+' in project');
   for(const row of visible){const memberships=currentMemberships(row),present=memberships.some(i=>!i.removed),tile=WorkbenchImageBrowser.createTile(row,{label:(present?'Already in study: ':mode!=='single'?'Select ':'Use ')+row.name,metadata:row.relative_path});
    if(mode!=='single')tile.setAttribute('aria-pressed',String(selected.has(row.id)));
    if(memberships.length){const badge=node('span',present?'In this study':'Removed from study');badge.className='seg-membership-badge';tile.append(badge);for(const i of memberships){const text=node('small',i.sample+' / '+i.condition+(i.removed?' · use Restore':''));text.className='seg-membership-detail';tile.append(text)}tile.title+='\n'+memberships.map(i=>i.study+' · '+i.sample+' · '+i.condition).join('\n')}
    else{const other=membershipsForOtherStudies(row);if(other.length)tile.append(node('small','In: '+[...new Set(other.map(i=>i.study))].join(', ')))}
    tile.setAttribute('aria-disabled',String(busy||memberships.length>0));tile.disabled=busy;tile.onclick=guard(async()=>{if(memberships.length)return;if(mode==='single'){dialog.close();await onPick(row.id)}else{if(selected.has(row.id))selected.delete(row.id);else selected.add(row.id);invalidateReview();render()}});host.append(tile);
   }
   if(!visible.length)host.append(node('p','No matching images. Check Project settings or reset the filters.'));
   controls();
  }
  function membershipsForOtherStudies(row){return memberships(row,context().images||[],context().project,'').filter(i=>!i.removed)}
  function invalidateReview(){review=[];$('seg-folder-review').hidden=true}
  function changeFolder(){if(mode!=='batch')selected.clear();if(mode==='folder'){
    $('seg-folder-sample').value=normal($('seg-browser-folder').value).split('/').at(-1)||'';
    samplePicker.refresh();
    for(const image of matching())if(!alreadyAdded(image))selected.add(image.id);
   }review=[];$('seg-folder-review').hidden=true;render()}
  async function scan(){
   $('seg-import-status').textContent='Loading project images…';const data=await api('images',{project:context().project});files=data.images;folders=data.folders||[];onCatalog(data);
   options($('seg-browser-folder'),[...(mode!=='folder'?[['','All folders']]:[]),...folders.map(f=>[f,f])],$('seg-browser-folder').value);
   $('seg-import-status').textContent=files.length+' project images';changeFolder();
  }
  async function open(nextMode='single'){
   mode=nextMode;review=[];selected.clear();$('seg-image-browser-title').textContent=mode==='folder'?'Add folder as sample':mode==='batch'?'Add images to study':'Choose image';$('seg-folder-options').hidden=mode==='single';$('seg-browser-selection').hidden=mode==='single';$('seg-folder-review').hidden=true;
   const c=context();dialog.classList.toggle('seg-basic-import',Boolean(c.basic));$('seg-folder-study').value=c.study_group||'';$('seg-folder-sample').value=mode==='batch'&&c.basic?'':c.sample||'';samplePicker.refresh();$('seg-folder-condition').value=c.condition||'';$('seg-folder-classes').value=(c.classes||['Class 1','Class 2']).join(', ');$('seg-folder-conditions').checked=mode==='folder';$('seg-folder-conditions').parentElement.hidden=mode!=='folder';
   $('seg-browser-search').value='';$('seg-browser-type').value='';$('seg-import-error').textContent='';$('seg-import-open').hidden=true;dialog.showModal();await scan();
  }
  function cropValue(row){return row.crop.value.split(/[\s,]+/).filter(Boolean).map(Number)}
  function previewRows(){
   const body=$('seg-import-rows');body.replaceChildren();
   for(const row of review){
    const tr=node('tr'),choice=node('td'),name=node('td'),sample=node('td'),condition=node('td'),crop=node('td'),scale=node('td'),status=node('td');
    const check=node('input');check.type='checkbox';check.checked=row.checked;check.disabled=busy||!row.prepared||row.done;check.setAttribute('aria-label','Import '+row.name);check.onchange=()=>{row.checked=check.checked;for(const item of review)suggestSample(item);previewRows()};choice.append(check);
    const preview=node('div');preview.className='seg-import-preview';const url=WorkbenchImageBrowser.previewUrl(row);if(url){const image=node('img');image.src=url;image.alt='';preview.append(image)}name.append(preview,node('strong',row.name));
    const sampleLabel=node('label'),sampleText=node('span','Sample for '+row.name);sampleText.className='seg-sr-only';const sampleInput=node('input');sampleInput.id='seg-import-sample-'+review.indexOf(row);sampleInput.value=row.sample||'';sampleLabel.append(sampleText,sampleInput);sample.append(sampleLabel);
    const picker=SegmentationGrouping.mount(sampleInput,()=>({images:[...(context().images||[]),...review.map(r=>({source:{project_id:context().project},study_group:$('seg-folder-study').value,sample:r.sample}))],project:context().project,study:$('seg-folder-study').value}));picker.refresh();picker.setDisabled(busy||row.done);sampleInput.setAttribute('aria-label','New sample for '+row.name);
    const edited=()=>{row.sample=sampleInput.value;row.sampleEdited=true;sampleSummary()};sampleInput.oninput=edited;sampleLabel.querySelector('select').addEventListener('change',edited);row.sampleNote=node('small');sample.append(row.sampleNote);
    const cond=node('input');cond.value=row.condition;cond.setAttribute('aria-label','Condition for '+row.name);cond.disabled=busy||row.done;cond.oninput=()=>{row.condition=cond.value;row.conditionEdited=true};condition.append(cond);
    if(row.suggestion){const source=node('small',(row.conditionEdited?'Manually edited · ':row.suggestion.conflict?'Conflicting magnifications — review: ':'')+row.suggestion.evidence);if(row.suggestion.conflict)source.className='seg-condition-conflict';condition.append(source)}
    row.crop=node('input');row.crop.value=(row.roi||[]).join(', ');row.crop.setAttribute('aria-label','Crop for '+row.name);row.crop.disabled=busy||row.done;row.crop.oninput=()=>row.roi=cropValue(row);crop.append(row.crop);
    if(row.prepared){const p=row.prepared.inspection;crop.append(node('small',p.width+' × '+p.height+' px · '+(p.footer_detected?'footer detected':'no footer detected')));
     const adjust=node('button','Adjust crop…');adjust.type='button';adjust.disabled=busy||Boolean(row.done);adjust.setAttribute('aria-label','Adjust crop for '+row.name);
     adjust.onclick=guard(async()=>{adjust.disabled=true;adjust.textContent='Loading crop…';try{
      if(!row.prepared.preview){const fresh=await api('prepare',{file_id:row.id});if(fresh.inspection.sha256!==p.sha256)throw new Error('This source changed. Review the import again.');row.prepared.preview=fresh.preview}
      const roi=await SegmentationCrop.open({preview:row.prepared.preview,width:p.width,height:p.height,roi:row.roi,suggested:row.prepared.roi,name:row.name});
      if(roi&&review.includes(row)){row.roi=roi;previewRows()}
     }finally{adjust.disabled=false;adjust.textContent='Adjust crop…'}});crop.append(adjust);
    }
    const unit=node('select');options(unit,[['pixel','Pixels'],['nm','nm / pixel']],row.unit||'pixel');unit.disabled=busy||row.done;unit.setAttribute('aria-label','Calibration units for '+row.name);
    const number=node('input');number.type='number';number.min='0';number.step='any';number.value=row.scale||'';number.hidden=unit.value==='pixel';number.disabled=busy||row.done;number.setAttribute('aria-label','Pixel size for '+row.name);number.oninput=()=>row.scale=Number(number.value);unit.onchange=()=>{row.unit=unit.value;number.hidden=unit.value==='pixel'};scale.append(unit,number);
    status.textContent=row.done?(row.existing?'Already imported':'Imported'):row.error||(row.prepared?(row.prepared.calibration_basis||'Uncalibrated pixels'):(busy?'Preparing…':'Not prepared'));if(row.error)status.className='seg-import-row-error';
    tr.append(choice,name,sample,condition,crop,scale,status);body.append(tr);
   }
   controls();sampleSummary();
  }
  function existingSamples(){return SegmentationGrouping.sampleNames(context().images||[],context().project,$('seg-folder-study').value)}
  function sampleSummary(){
   const existing=existingSamples(),plan=samplePlan(review,existing),checked=review.filter(r=>r.checked&&r.prepared&&!r.done),missing=checked.filter(r=>!r.sample?.trim()).length;
   const parts=[];
   if(plan.created.length)parts.push('Creates '+plan.created.length+' new sample group'+(plan.created.length===1?'':'s')+': '+plan.created.join(', '));
   if(plan.existing.length)parts.push((plan.created.length?'Adds to ':'All named images go into ')+plan.existing.length+' existing sample group'+(plan.existing.length===1?'':'s'));
   if(missing)parts.push(missing+' image'+(missing===1?' needs':'s need')+' a sample');
   $('seg-sample-summary').textContent=parts.join(' · ')||'No images selected for import.';
   for(const row of review)if(row.sampleNote){const name=(row.sample||'').trim();row.sampleNote.textContent=!name?'Choose a sample':existing.includes(name)?'Existing sample':'New sample group';row.sampleNote.className=!existing.includes(name)?'seg-condition-conflict':'';row.sampleNote.title=row.sampleSuggestion?.evidence||'Reviewed sample name'}
  }
  function suggestSample(row){if(row.done||row.sampleEdited)return;const names=review.filter(r=>r.checked||r.done).map(imageFilename);row.sampleSuggestion=$('seg-sample-infer').checked?inferSample(row.name,row.prepared?.inspection.metadata||{},$('seg-folder-sample').value,names):{value:$('seg-folder-sample').value,evidence:'Default sample'};row.sample=row.sampleSuggestion.value}
  async function reviewFolder(){
   const c=context();if(!$('seg-folder-study').value.trim())throw new Error('Enter a study name for these images.');
   if(selected.size>250)throw new Error('Import up to 250 images at a time.');
   const plan=mode==='folder'?await api('folder-plan',{project:c.project,folder:$('seg-browser-folder').value,file_ids:[...selected],subfolders:$('seg-browser-subfolders').checked,conditions_from_folders:$('seg-folder-conditions').checked,condition:$('seg-folder-condition').value}):{images:files.filter(r=>selected.has(r.id)&&!alreadyAdded(r)).map(r=>({...r,condition:$('seg-folder-condition').value}))};
   if(!plan.images.length)throw new Error('Choose images that are not already in this study.');
   review=plan.images.map(row=>({...row,checked:true}));$('seg-folder-review').hidden=false;busy=true;stopping=false;render();previewRows();
   try{for(let i=0;i<review.length&&!stopping;i++){const row=review[i];$('seg-import-status').textContent='Preparing '+(i+1)+' / '+review.length+' · '+row.name;$('seg-import-progress').value=i/review.length;
     try{const p=await api('prepare',{file_id:row.id,preview:false});row.prepared=p;row.roi=$('seg-folder-trim').checked?p.roi:[0,0,p.inspection.width,p.inspection.height];row.unit=p.pixel_size_nm?'nm':'pixel';row.scale=p.pixel_size_nm||1;row.error='';suggestCondition(row);suggestSample(row)}catch(e){row.checked=false;row.error=e.message}
     previewRows();
    }}finally{busy=false;$('seg-import-progress').value=review.filter(r=>r.prepared||r.error).length/review.length;$('seg-import-status').textContent='Review the sample groups, conditions, crops and calibration below before importing.';render();previewRows()}
  }
  async function importFolder(){
   const list=review.filter(r=>r.prepared&&r.checked&&!r.done),c=context(),study=$('seg-folder-study').value.trim(),classes=$('seg-folder-classes').value.split(',').map(v=>v.trim());
   if(!study)throw new Error('Enter a study name.');
   if(classes.length<2||classes.length>16||classes.some(name=>!name||name.length>80)||new Set(classes).size!==classes.length)throw new Error('Enter 2–16 distinct class names, each at most 80 characters.');
   const requests=list.map(row=>{const p=row.prepared,roi=row.roi,scale=row.unit==='pixel'?1:row.scale;
    if(!row.sample?.trim()||row.sample.trim().length>150)throw new Error('Choose a sample for '+row.name);
    if(!roi||roi.length!==4||roi.some(n=>!Number.isInteger(n))||roi[0]<0||roi[1]<0||roi[2]<2||roi[3]<2||roi[0]+roi[2]>p.inspection.width||roi[1]+roi[3]>p.inspection.height)throw new Error('Review the crop for '+row.name);
    if(!(scale>0&&Number.isFinite(scale)))throw new Error('Review the pixel size for '+row.name);
    return{row,body:{file_id:row.id,preparation_token:p.token,roi,calibration:{pixel_width:scale,pixel_height:scale,unit:row.unit},calibration_basis:row.unit==='pixel'?'Uncalibrated pixels':'Batch import: reviewed calibration',study_group:study,sample:row.sample.trim(),condition:row.condition.trim(),classes}};
   });
   busy=true;stopping=false;let processed=0;render();previewRows();
   try{for(let i=0;i<requests.length&&!stopping;i++){const {row,body}=requests[i];$('seg-import-status').textContent='Importing '+(i+1)+' / '+requests.length+' · '+row.name;$('seg-import-progress').value=i/requests.length;
     try{const result=await api('folder-import',body);row.done=result.image.id;row.existing=result.existing;row.error=''}catch(e){row.error=e.message}
     processed++;
     previewRows();
    }}finally{busy=false;await refresh();const catalog=await api('images',{project:c.project});files=catalog.images;onCatalog(catalog);render();previewRows();const done=review.filter(r=>r.done);$('seg-import-open').hidden=!done.length;$('seg-import-progress').value=requests.length?processed/requests.length:0;$('seg-import-status').textContent=(stopping?'Stopped · ':'')+done.length+' images ready · '+review.filter(r=>r.error).length+' errors. Completed images are kept; retry skips completed rows.'}
   if(completedImport(review,stopping)){await openImported(review.find(r=>r.done).done);dialog.close()}
  }
  $('seg-browser-folder').onchange=$('seg-browser-subfolders').onchange=changeFolder;
  $('seg-browser-search').oninput=$('seg-browser-type').onchange=render;$('seg-browser-size').oninput=render;
  $('seg-browser-all').onclick=()=>{for(const row of matching())if(!alreadyAdded(row))selected.add(row.id);invalidateReview();render()};$('seg-browser-none').onclick=()=>{selected.clear();invalidateReview();render()};
  $('seg-browser-rescan').onclick=guard(scan);$('seg-browser-review').onclick=guard(reviewFolder);$('seg-import-run').onclick=guard(importFolder);
  $('seg-import-stop').onclick=()=>{stopping=true;$('seg-import-status').textContent='Stopping after the current image…'};
  $('seg-browser-close').onclick=()=>{if(busy){stopping=true;return}dialog.close()};dialog.addEventListener('cancel',e=>{if(busy){e.preventDefault();stopping=true}});
  $('seg-import-open').onclick=guard(async()=>{const row=review.find(r=>r.done);if(row){await openImported(row.done);dialog.close()}});
  $('seg-folder-trim').onchange=()=>{for(const row of review)if(row.prepared&&!row.done){const p=row.prepared;row.roi=$('seg-folder-trim').checked?p.roi:[0,0,p.inspection.width,p.inspection.height]}previewRows()};
  function suggestCondition(row){
   if(row.done||row.conditionEdited)return;
   const fallback=$('seg-folder-conditions').checked?folderCondition(row.parent_folder,$('seg-browser-folder').value,$('seg-folder-condition').value):$('seg-folder-condition').value;
   row.suggestion=$('seg-condition-infer').checked?inferCondition(row.name,row.prepared?.inspection.metadata||{},fallback):null;
   row.condition=row.suggestion?row.suggestion.value:fallback;
  }
  $('seg-folder-conditions').onchange=$('seg-condition-infer').onchange=$('seg-folder-condition').oninput=()=>{for(const row of review)suggestCondition(row);previewRows()};
  $('seg-apply-condition').onclick=()=>{for(const row of review)if(row.checked&&!row.done){row.condition=$('seg-condition-bulk').value.trim();row.conditionEdited=true}previewRows()};
  $('seg-sample-infer').onchange=$('seg-folder-sample').oninput=()=>{for(const row of review)suggestSample(row);previewRows()};
  $('seg-folder-sample-choice').addEventListener('change',()=>{for(const row of review)suggestSample(row);previewRows()});
  $('seg-apply-sample').onclick=guard(()=>{if(!$('seg-folder-sample').value.trim())throw new Error('Choose a default sample first.');for(const row of review)if(row.checked&&!row.done){row.sample=$('seg-folder-sample').value.trim();row.sampleEdited=true}previewRows()});
  $('seg-folder-study').addEventListener('input',()=>{review=[];$('seg-folder-review').hidden=true;render()});
  return{open};
 }};
})();
