/* Editable figure recipes; original images are read only. */
(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 let config,folderBrowser,projectSettings,files=[],selectedPanel=0,currentId='',timer=0,renderVersion=0,hoverTimer=0,browserPreferred=160,indexPoll=0,indexRecords={};
 let saved={};
 const savedFigurePreview=window.WorkbenchPreviewPicker.createCache(renderSavedFigure);
 let reconnectVersion=0;
 let indexStarting=false,indexJob=null;
 let scanVersion=0,browserRoot='',previewPoll=0,previewStarting=false,previewJob=null;
 const metadataFilters=[['fig-filter-mag','magnification'],['fig-filter-kv','voltage_kv'],['fig-filter-probe','probe'],['fig-filter-wd','working_distance'],['fig-filter-date','acquisition_date']];
 const blank=()=>({schema_version:2,name:'Untitled figure',rows:1,columns:2,aspect:4/3,background:'white',match_tone:false,sharpness:1,crop_metadata:true,scale_bar_overlay:true,scale_bar_position:'left',scale_unit_mode:'free',scale_unit:'um',image_padding:36,export_scale_percent:100,metadata_overlay:[],slots:[{},{}]});
 const isPlaceholder=slot=>slot?.kind==='placeholder'&&!slot.path;
 const hasPanel=slot=>Boolean(slot?.path)||isPlaceholder(slot);
 function gridPanels(value=recipe){
  const {slots,columns}=value,rows=Math.ceil(slots.length/columns),owners=new Map(),panels=[];
  for(let index=0;index<slots.length;index++){
   const slot=slots[index];
   if(owners.has(index)){if(hasPanel(slot))throw Error(`Panel ${index+1} overlaps another panel. Move or clear it first.`);continue}
   const row=Math.floor(index/columns),column=index%columns;
   const rs=hasPanel(slot)?slot.row_span??1:1,cs=hasPanel(slot)?slot.column_span??1:1;
   if(!Number.isSafeInteger(rs)||!Number.isSafeInteger(cs)||rs<1||cs<1)throw Error('Panel spans must be positive whole numbers.');
   if(row+rs>rows||column+cs>columns)throw Error(`Panel ${index+1} extends beyond the grid. Expand the grid or reduce its span.`);
   for(let r=row;r<row+rs;r++)for(let c=column;c<column+cs;c++){
    const cell=r*columns+c;if(owners.has(cell))throw Error('Panels overlap. Move or clear them first.');owners.set(cell,index);
   }
   panels.push({index,row,column,row_span:rs,column_span:cs});
  }
  return panels;
 }
 function swapPanels(from,to){
  const slots=[...recipe.slots];[slots[from],slots[to]]=[slots[to],slots[from]];
  try{gridPanels({...recipe,slots})}catch(error){status(error.message,true);return false}
  recipe.slots=slots;selectedPanel=to;changed(true);return true;
 }
 function panelLayoutControls(slot,index,host){
  if(!hasPanel(slot))return;
  const fields=document.createElement('div');fields.className='fig-panel-fields';
  const title=document.createElement('h3');title.textContent='Panel layout';host.append(title,fields);
  for(const [key,label] of [['row_span','Rows spanned'],['column_span','Columns spanned']]){
   const input=inputField(fields,label,'number',slot[key]??1,value=>{
    const previous=slot[key];slot[key]=Number(value);
    try{gridPanels();changed(true)}catch(error){if(previous===undefined)delete slot[key];else slot[key]=previous;input.value=String(previous??1);status(error.message,true);notice.textContent=error.message;notice.hidden=false}
   },{min:'1',max:String(key==='row_span'?recipe.rows-Math.floor(index/recipe.columns):recipe.columns-index%recipe.columns),step:'1'});
   input.title='Extends down or right from this slot. Other occupied panels must be moved or cleared first.';
  }
  const notice=document.createElement('span');notice.className='fig-layout-error';notice.hidden=true;notice.setAttribute('role','alert');fields.append(notice);
  if(!slot.path)return;
  const fitLabel=document.createElement('label');fitLabel.textContent='Image fit';const fit=document.createElement('select');
  fit.add(new Option('Fill space (crop)','fill'));fit.add(new Option('Fit whole image','fit'));fit.value=slot.fit||'fill';
  fit.onchange=()=>{slot.fit=fit.value;changed(true)};fitLabel.append(fit);fields.append(fitLabel);
  const toneLabel=document.createElement('label');toneLabel.textContent='Tone group';const tone=document.createElement('select');
  tone.add(new Option('No matching','__none'));
  const groups=[...new Set(['All images',...recipe.slots.map(item=>item.tone_group).filter(Boolean)])];
  for(const group of groups)tone.add(new Option(group,'group:'+group));tone.add(new Option('New group…','__new'));
  tone.value=slot.tone_group===null?'__none':'group:'+(slot.tone_group||'All images');
  tone.title='Match brightness within this group when Match image tone is on. No matching leaves this image independent.';
  const name=document.createElement('input');name.type='text';name.maxLength=80;name.placeholder='New tone group';name.setAttribute('aria-label','New tone group');name.hidden=true;
  tone.onchange=()=>{name.hidden=tone.value!=='__new';if(!name.hidden){name.focus();return}slot.tone_group=tone.value==='__none'?null:tone.value.slice(6);changed()};
  name.onchange=()=>{const value=name.value.trim();if(value){slot.tone_group=value;changed(true)}};
  toneLabel.append(tone,name);fields.append(toneLabel);
 }
 function normaliseRecipe(value){
  if(!value||!Array.isArray(value.slots))return blank();
  const next=structuredClone(value),columns=Number(next.columns??2);
  if(!Number.isSafeInteger(columns)||columns<1)return blank();
  if(Number(next.schema_version||1)<2){
   for(const slot of next.slots)if(slot.scale_mode==='keep'&&slot.height)slot.content_height=slot.height;
   next.schema_version=2;
  }
  for(const slot of next.slots)if(slot.metadata&&typeof slot.metadata==='object')
   for(const [key,entry] of Object.entries(slot.metadata))if(entry?.source==='Filename')delete slot.metadata[key];
  next.match_tone=Boolean(next.match_tone);
  next.crop_metadata=next.crop_metadata!==false;
  next.scale_bar_overlay=next.scale_bar_overlay!==false;
  next.scale_bar_position=['left','right'].includes(next.scale_bar_position)?next.scale_bar_position:'left';
  next.scale_unit_mode=next.scale_unit_mode==='fixed'?'fixed':'free';
  next.scale_unit=['nm','um','mm'].includes(next.scale_unit)?next.scale_unit:'um';
  next.image_padding=Number.isInteger(Number(next.image_padding))&&Number(next.image_padding)>=0&&Number(next.image_padding)<=200?Number(next.image_padding):36;
  next.export_scale_percent=Number.isInteger(Number(next.export_scale_percent))&&Number(next.export_scale_percent)>=25&&Number(next.export_scale_percent)<=100?Number(next.export_scale_percent):100;
  next.sharpness=Number.isFinite(Number(next.sharpness))&&Number(next.sharpness)>=0&&Number(next.sharpness)<=3?Number(next.sharpness):1;
  next.metadata_overlay=Array.isArray(next.metadata_overlay)?next.metadata_overlay.map(key=>key==='probe_current'?'probe':key).filter(key=>['magnification','voltage_kv','probe','working_distance'].includes(key)):[];
  const rows=Number(next.rows??Math.max(1,Math.ceil(next.slots.length/columns)));
  if(!Number.isSafeInteger(rows)||rows<1||!Number.isSafeInteger(rows*columns))return blank();
  next.columns=columns;next.rows=rows;
  next.rows=Math.max(next.rows,Math.ceil(next.slots.length/columns));
  while(next.slots.length<next.rows*columns)next.slots.push({});
  return next;
 }
 const parse=(raw,fallback)=>{try{const value=JSON.parse(raw);return value&&typeof value==='object'?value:fallback}catch{return fallback}};
 const normaliseHex=value=>{const raw=String(value||'').trim().replace(/^#/,'');return /^(?:[\da-fA-F]{3}|[\da-fA-F]{6})$/.test(raw)?'#'+(raw.length===3?[...raw].map(c=>c+c).join(''):raw).toLowerCase():null};
 let recipe=blank();
 let outputHover,hoveredPanel=-1,hoveredSource='',hoverEnabled=true,hoverPoint=null;
 let previewLayout=null,requestedPreviewWidth=0;
 let detailCache=new Map(),detailPending=new Map(),dragState=null,dropTarget,panelHighlight,suppressOutputClick=false;
 let panelPreviewTimer=0,panelPreviewRevision=0;
 let annotationTool='select',selectedAnnotation=-1,annotationDrag=null;
 const annotationDefaults={arrowColor:'#ff2020',textColor:'#ffffff',width:3,size:30,text:'β'};
 let estimateTimer=0,estimateVersion=0,estimatedBytes=null,estimateExact=false,estimateError='';
 let tagRows=[];
 const colourMemory=window.WorkbenchLabelColours.create(WorkbenchWorkspace);
 const exportNotice=window.WorkbenchExportNotice.show;
 async function api(path,body){
  const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-TEM-Token':config.token},body:JSON.stringify(body)});
  const value=await response.json();if(!response.ok)throw new Error(value.error||'Request failed.');return value;
 }
 function status(text,error=false){$('fig-status').textContent=text;$('fig-error').textContent=error?text:''}
 function draft(saveNamed=false){
  WorkbenchWorkspace.writeRaw('tem-figures-draft-v1',JSON.stringify(recipe));
  WorkbenchWorkspace.writeRaw('tem-figures-current-v1',currentId);
  if(saveNamed&&currentId&&saved[currentId]){
   const renamed=saved[currentId].name!==recipe.name;
   saved[currentId]=structuredClone(recipe);
   WorkbenchWorkspace.writeRaw('tem-figures-saved-v1',JSON.stringify(saved));
   if(renamed)chooseSaved();
  }
 }
 function selectFigure(id){
  // Checkpoint the outgoing draft before a selection can replace it, including
  // drafts made by versions that did not autosave the named figure.
  draft(true);currentId=saved[id]?id:'';
  loadRecipe(currentId?saved[currentId]:blank());chooseSaved();
 }
 function sourceReference(slot){
  const companion=key=>slot[key]&&typeof slot[key]==='object'?{path:slot[key].path??null,sha256:slot[key].sha256??null}:null;
  return {path:slot.path??null,sha256:slot.sha256??null,source_project:slot.source_project??null,metadata_sidecar:companion('metadata_sidecar'),analysis:companion('analysis')};
 }
 function applySourceRepairs(target,repairs){
  const updates=new Map(repairs.map(repair=>[JSON.stringify(sourceReference(repair.before)),repair.after]));
  let count=0;
  for(const slot of target.slots||[]){
   const next=updates.get(JSON.stringify(sourceReference(slot)));if(!next)continue;
   slot.path=next.path;slot.name=next.name;
   if(Object.hasOwn(next,'source_project'))slot.source_project=next.source_project;
   for(const key of ['metadata_sidecar','analysis'])if(slot[key]&&next[key])slot[key].path=next[key].path;
   count++;
  }
  return count;
 }
 async function reconnectSources(searchFolder=''){
  if(!config.figure_source_reconnect){
   if(searchFolder)$('fig-reconnect-status').textContent='Restart Workbench to enable source recovery.';
   return;
  }
  const revision=++reconnectVersion,targets=[recipe,...Object.values(saved)].filter(target=>Array.isArray(target?.slots));
  const slots=[...new Map(targets.flatMap(target=>target.slots.filter(slot=>slot.path)
   .map(slot=>{const ref=sourceReference(slot);return [JSON.stringify(ref),ref]}))).values()];
  $('fig-reconnect').hidden=true;$('fig-reconnect-help').hidden=true;
  if(!slots.length){$('fig-reconnect-status').textContent='';$('fig-reconnect-errors').hidden=true;return}
  $('fig-reconnect-status').textContent='Checking saved sources…';$('fig-reconnect-errors').hidden=true;
  try{
   const result=await api('figures/reconnect',{slots,folder:sourceSelection().folder,search_folder:searchFolder||undefined});
   if(revision!==reconnectVersion)return;
   let draftCount=0,savedCount=0;
   for(const target of new Set(targets)){
    if(target===recipe)draftCount+=applySourceRepairs(target,result.repairs);
    else if(Object.values(saved).includes(target))savedCount+=applySourceRepairs(target,result.repairs);
   }
   if(savedCount)WorkbenchWorkspace.writeRaw('tem-figures-saved-v1',JSON.stringify(saved));
   if(draftCount)changed(true,false);
   if(draftCount||savedCount)await WorkbenchWorkspace.flush();
   if(revision!==reconnectVersion)return;
   const list=$('fig-reconnect-error-list');list.replaceChildren();
   for(const issue of result.issues){const item=document.createElement('li');item.textContent=issue.message;list.append(item)}
   $('fig-reconnect-errors').hidden=!result.issues.length;
   const missingCustom=result.issues.some(issue=>issue.custom_folder&&['missing','ambiguous'].includes(issue.kind));
   $('fig-reconnect').hidden=$('fig-reconnect-help').hidden=!missingCustom;
   const count=result.repairs.length;
   $('fig-reconnect-status').textContent=(count?`Reconnected ${count} source${count===1?'':'s'}. `:'')+
    (result.issues.length?result.issues[0].message:'All saved sources are available.');
   return result;
  }catch(error){if(revision===reconnectVersion)$('fig-reconnect-status').textContent=error.message}
 }
 function specimenSize(slot,target=recipe){
  const width=Number(slot.width),height=(typeof slot.crop_metadata==='boolean'?slot.crop_metadata:target.crop_metadata)
   ?Number(slot.content_height||slot.height):Number(slot.height);
  return [width,height];
 }
 function rotatedSize(width,height,angle){
  if(angle%90===0)return angle%180?[height,width]:[width,height];
  const a=angle*Math.PI/180,c=Math.abs(Math.cos(a)),sin=Math.abs(Math.sin(a));
  return [Math.ceil(c*width+sin*height),Math.ceil(sin*width+c*height)];
 }
 function croppedSize(slot,target=recipe){
  const [width,height]=rotatedSize(...specimenSize(slot,target),slot.rotation_deg||0),trim=slot.trim_px||{};
  return [width-(trim.left||0)-(trim.right||0),height-(trim.top||0)-(trim.bottom||0)];
 }
 function exportGeometry(){
  const ratios=recipe.slots.filter(slot=>slot.path).map(slot=>{
   const [width,height]=croppedSize(slot);
   return width>0&&height>0?width/height:null;
  }).filter(value=>value&&Number.isFinite(value)).sort((a,b)=>a-b);
  const middle=Math.floor(ratios.length/2);
  const aspect=recipe.aspect==='auto'?(ratios.length?(ratios.length%2?ratios[middle]:(ratios[middle-1]+ratios[middle])/2):4/3):Number(recipe.aspect);
  if(!Number.isFinite(aspect)||aspect<=0)return null;
  let nativeWidth=1000;
  for(const slot of recipe.slots){
   if(!slot.path)continue;
   const [width,height]=croppedSize(slot);
   const zoom=slot.fit==='fit'?1:Number(slot.zoom||1);
   if(!Number.isFinite(width)||!Number.isFinite(height)||!Number.isFinite(zoom)||width<=0||height<=0||zoom<=0)return null;
   const rs=slot.row_span??1,cs=slot.column_span??1,extent=slot.fit==='fit'?Math.max:Math.min;
   nativeWidth=Math.max(nativeWidth,Math.ceil(extent((width/zoom-(cs-1)*recipe.image_padding)/cs,(height/zoom-(rs-1)*recipe.image_padding)*aspect/rs)));
  }
  const panelWidth=Math.ceil(nativeWidth*recipe.export_scale_percent/100);
  const panelHeight=Math.ceil(panelWidth/aspect),margin=recipe.image_padding;
  const width=recipe.columns*panelWidth+(recipe.columns+1)*margin;
  const rows=Math.ceil(recipe.slots.length/recipe.columns);
  const height=rows*panelHeight+(rows+1)*margin;
  return {width,height,pixels:width*height,panelWidth,panelHeight};
 }
 function fileSize(bytes){return bytes>=1e9?`${(bytes/1e9).toFixed(1)} GB`:bytes>=1e6?`${(bytes/1e6).toFixed(1)} MB`:`${Math.round(bytes/1e3)} kB`}
 function updateExportEstimate(){
  const geometry=exportGeometry(),label=$('fig-export-dimensions');
  if(!geometry){label.dataset.error='false';label.textContent='Choose images to estimate size.';return}
  const dimensions=`${geometry.width.toLocaleString()} × ${geometry.height.toLocaleString()} px`;
  label.dataset.error=String(Boolean(estimateError));
  label.textContent=dimensions+(estimateError?` · ${estimateError}`:
   estimatedBytes!=null?` · ${estimateExact?'':'≈'}${fileSize(estimatedBytes)} PNG`:' · estimating PNG size…');
 }
 function scheduleEstimate(){
  clearTimeout(estimateTimer);const revision=++estimateVersion;
  estimatedBytes=null;estimateExact=false;estimateError='';updateExportEstimate();
  if(!recipe.slots.some(hasPanel))return;
  estimateTimer=setTimeout(async()=>{
   try{const result=await api('figures/estimate',{recipe});if(revision!==estimateVersion)return;
    estimatedBytes=result.estimated_size_bytes;estimateExact=Boolean(result.exact);updateExportEstimate()}
   catch(error){if(revision!==estimateVersion)return;estimateError=error.message;updateExportEstimate()}
  },450);
 }
 async function renderSavedFigure({item}){
  const snapshot=normaliseRecipe(item);
  const result=await api('figures/render',{recipe:snapshot,width:1000});
  return result.image;
 }
 function openSavedFigures(){
  const entries=Object.entries(saved).sort((a,b)=>a[1].name.localeCompare(b[1].name))
   .map(([id,item])=>({value:id,item}));
  window.WorkbenchPreviewPicker.open({anchor:$('fig-saved-picker'),entries,selected:currentId,
   title:'Saved figures',noun:'figure',plural:'figures',preview:savedFigurePreview,onSelect:selectFigure});
 }
 function chooseSaved(){
  const select=$('fig-saved');select.replaceChildren(new Option('New figure',''));
  for(const [id,value] of Object.entries(saved).sort((a,b)=>a[1].name.localeCompare(b[1].name)))select.add(new Option(value.name,id));
  select.value=currentId;$('fig-delete').disabled=!currentId;
  $('fig-saved-picker').textContent=(saved[currentId]?.name||'New figure')+' ▾';
  $('fig-save-note').textContent=currentId?'Changes to this figure save automatically.':'Draft saved automatically. Save figure to keep it in the list.';
 }
 function sync(){
  $('fig-name').value=recipe.name;$('fig-rows').value=String(recipe.rows);$('fig-columns').value=String(recipe.columns);$('fig-transpose').checked=!!recipe.transposed;
  $('fig-aspect').value=String(recipe.aspect);$('fig-background').value=recipe.background;
  $('fig-match-tone').checked=recipe.match_tone;
  $('fig-sharpness').value=String(recipe.sharpness);
  $('fig-sharpness-value').textContent=Number(recipe.sharpness).toFixed(1)+'×';
  $('fig-crop-on').setAttribute('aria-pressed',String(recipe.crop_metadata));
  $('fig-crop-off').setAttribute('aria-pressed',String(!recipe.crop_metadata));
  $('fig-hover-on').setAttribute('aria-pressed',String(hoverEnabled));
  $('fig-hover-off').setAttribute('aria-pressed',String(!hoverEnabled));
  $('fig-scale-bar-overlay').checked=recipe.scale_bar_overlay;
  $('fig-scale-position-control').hidden=!recipe.scale_bar_overlay;
  $('fig-scale-left').setAttribute('aria-pressed',String(recipe.scale_bar_position==='left'));
  $('fig-scale-right').setAttribute('aria-pressed',String(recipe.scale_bar_position==='right'));
  $('fig-scale-units-control').hidden=!recipe.scale_bar_overlay;
  $('fig-scale-units-free').setAttribute('aria-pressed',String(recipe.scale_unit_mode!=='fixed'));
  $('fig-scale-units-fixed').setAttribute('aria-pressed',String(recipe.scale_unit_mode==='fixed'));
  $('fig-scale-unit-label').hidden=recipe.scale_unit_mode!=='fixed';
  $('fig-scale-unit').value=recipe.scale_unit||'um';
  $('fig-image-padding').value=String(recipe.image_padding);
  $('fig-export-scale').value=String(recipe.export_scale_percent);
  $('fig-export-scale-number').value=String(recipe.export_scale_percent);
  for(const input of document.querySelectorAll('[data-figure-meta]'))input.checked=recipe.metadata_overlay.includes(input.dataset.figureMeta);
  let panels;try{panels=gridPanels()}catch(error){status(error.message,true);panels=recipe.slots.map((_,index)=>({index}))}
  const placeholders=recipe.slots.filter(isPlaceholder).length;
  $('fig-count').textContent=`${recipe.slots.filter(hasPanel).length} of ${panels.length} filled`+(placeholders?` · ${placeholders} placeholder${placeholders===1?'':'s'}`:'');
  $('fig-open-browser').disabled=!files.length;
  $('fig-export').disabled=$('fig-export').dataset?.exporting==='true'||!recipe.slots.length||panels.some(({index})=>{const slot=recipe.slots[index];return !isPlaceholder(slot)&&(!slot.path||
   recipe.scale_bar_overlay&&slot.scale_mode!=='keep'&&(slot.scale_mode==='metadata'?!slot.pixel_size_nm:!slot.scale_nm||!slot.bar_px))});
  updateExportEstimate();
 }
 function saveTags(){WorkbenchWorkspace.writeRaw('tem-figures-tags-v1',JSON.stringify(tagRows))}
 function figureColourContext(item){
  const source=String(item.name||item.label||'').replace(/\.[^.]+$/,'');
  return {label:String(item.label||source).trim(),sample:String(item.sample||source.split(/[_\s-]/)[0]||'').trim()};
 }
 function inUseFigureColours(){
  return [...recipe.slots,...Object.values(saved).flatMap(item=>item.slots||[]),...tagRows]
   .map(item=>({colour:item.label_colour||item.colour,...figureColourContext(item)})).filter(item=>normaliseHex(item.colour));
 }
 function rememberFigureColour(item){const colour=normaliseHex(item.label_colour||item.colour);if(colour)colourMemory.remember({colour,...figureColourContext(item)})}
 function applyFigureColour(index,direction){
  const source=recipe.slots[index];if(!source?.path||!['row','column'].includes(direction))return;
  const colour=normaliseHex(source.label_colour),columns=recipe.columns;
  for(const [targetIndex,target] of recipe.slots.entries()){
   if(!target.path)continue;
   const matches=direction==='row'?Math.floor(targetIndex/columns)===Math.floor(index/columns):targetIndex%columns===index%columns;
   if(matches){target.label_colour=colour;rememberFigureColour(target)}
  }
  changed(true);status(`Label shade applied to ${direction}.`);
 }
 function bindFigureColourPicker(picker,hex,item){
  picker.type='button';picker.className='fig-colour-picker';picker.title='Suggested, in-use and recent colours';
  picker.style.backgroundColor=normaliseHex(item.label_colour||item.colour)||'#0c131c';
  const open=(anchor,focus=true)=>{const entries=inUseFigureColours();colourMemory.seed(entries);const context=figureColourContext(item);
   window.WorkbenchLabelColours.open({anchor,focus,title:context.label,colour:item.label_colour||item.colour,
    choices:colourMemory.suggestions(entries,context),onSelect:colour=>{hex.value=colour;hex.oninput();hex.onchange()}})};
  for(const node of [picker,hex]){node.setAttribute('aria-haspopup','dialog');node.setAttribute('aria-expanded','false')}
  picker.onclick=()=>open(picker);hex.onclick=()=>open(hex,false);
  hex.onkeydown=event=>{if(event.key==='ArrowDown'){event.preventDefault();open(hex)}};
 }
 function tagError(message,error=true){$('fig-tags-status').textContent=message;$('fig-tags-status').dataset.error=String(error)}
 function validateTags(){
  const seen=new Set();let error='';
  for(const [index,row] of tagRows.entries()){
   const label=String(row.label||'').trim(),key=label.toLocaleLowerCase();
   const duplicate=Boolean(label&&seen.has(key));
   if(label)seen.add(key);
   const invalidColour=Boolean(row.colour&&!normaliseHex(row.colour));
   const invalidLabel=!label||label.length>120;
   const item=$('fig-tags-list').children[index];
   if(item){item.querySelector('.fig-tag-name').setAttribute('aria-invalid',String(invalidLabel||duplicate));
    item.querySelector('.fig-tag-hex').setAttribute('aria-invalid',String(invalidColour));
    item.classList.toggle('duplicate',duplicate)}
   if(!error)error=duplicate?`Duplicate tag: ${label}`:invalidColour?'Use a 6-digit hex colour.':invalidLabel?'Enter a label of 1–120 characters.':'';
  }
  $('fig-tags-export').disabled=$('fig-tags-export').dataset?.exporting==='true'||!tagRows.length||Boolean(error);
  tagError(error||`${tagRows.length} tag${tagRows.length===1?'':'s'} ready`,Boolean(error));
 }
 function tagInk(colour){
  if(!colour)return '#fff';
  const channels=[1,3,5].map(start=>parseInt(colour.slice(start,start+2),16)/255)
   .map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);
  return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722>.179?'#0b1520':'#fff';
 }
 function renderTags(){
  const list=$('fig-tags-list');list.replaceChildren();
  tagRows.forEach((row,index)=>{
   const item=document.createElement('div');item.className='fig-tag-row';
   const preview=document.createElement('span');preview.className='fig-tag-preview';
   const updatePreview=()=>{const colour=normaliseHex(row.colour);
    preview.textContent=row.label.trim()||'Tag';preview.style.background=colour||'rgba(5,10,16,.78)';preview.style.color=tagInk(colour)};
   const name=document.createElement('input');name.className='fig-tag-name';name.type='text';name.maxLength=120;
   name.placeholder='Tag text';name.setAttribute('aria-label',`Tag ${index+1} text`);name.value=row.label;
   name.oninput=()=>{row.label=name.value;updatePreview();saveTags();validateTags()};
   name.onchange=()=>rememberFigureColour(row);
   const picker=document.createElement('button');
   picker.setAttribute('aria-label',`Tag ${index+1} shade picker`);
   const hex=document.createElement('input');hex.className='fig-tag-hex';hex.type='text';hex.placeholder='Default or #RRGGBB';
   hex.setAttribute('aria-label',`Tag ${index+1} shade hex`);hex.value=row.colour||'';
   hex.oninput=()=>{row.colour=hex.value.trim();picker.style.backgroundColor=normaliseHex(row.colour)||'#0c131c';
    updatePreview();saveTags();validateTags()};
   hex.onchange=()=>{const colour=normaliseHex(row.colour);if(colour){row.colour=colour;hex.value=colour;saveTags();rememberFigureColour(row)}};
   bindFigureColourPicker(picker,hex,row);
   const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.title=`Remove tag ${index+1}`;
   remove.setAttribute('aria-label',`Remove tag ${index+1}`);remove.onclick=()=>{tagRows.splice(index,1);saveTags();renderTags()};
   updatePreview();item.append(preview,name,picker,hex,remove);list.append(item);
  });
  validateTags();
 }
 function addTagSet(rows){
  const seen=new Set(tagRows.map(row=>row.label.trim().toLocaleLowerCase()));
  const additions=rows.filter(row=>{const key=String(row.label||'').trim().toLocaleLowerCase();
   if(!key||seen.has(key))return false;seen.add(key);return true});
  if(!additions.length){tagError('No new labels found.');return}
  const existing=tagRows.length===1&&!tagRows[0].label.trim()?0:tagRows.length;
  if(existing+additions.length>500){tagError('At most 500 tags can be exported together.');return}
  if(tagRows.length===1&&!tagRows[0].label.trim())tagRows=[];
  tagRows.push(...additions);saveTags();renderTags();
 }
 function projectTags(){
  return files.map(row=>{
   const stem=String(row.name||'').replace(/\.[^.]+$/,'');
   const prefix=stem.match(/^([A-Za-z][A-Za-z0-9-]{0,30})[ _-]/)?.[1];
   return {label:String(row.sample||prefix||row.folder?.split('/').filter(Boolean).at(0)||'').trim(),colour:''};
  }).filter(row=>row.label&&row.label!=='.');
 }
 function inputField(parent,title,type,value,onchange,attrs={},live=false){
  const label=document.createElement('label');label.textContent=title;
  const input=document.createElement('input');input.type=type;
  for(const [key,item] of Object.entries(attrs))input.setAttribute(key,item);
  input.value=value??'';
  input.addEventListener(type==='range'||live?'input':'change',()=>onchange(input.value));label.append(input);parent.append(label);
  return input;
 }
 function panelColourControls(slot){
  const group=document.createElement('fieldset');group.className='fig-panel-colour';
  const title=document.createElement('legend');title.textContent='Image colour & tone';group.append(title);
  const controls=[];
  for(const [key,label,min,max,step,neutral,help] of [
   ['warmth','Warmth',-100,100,1,0,'Left: cooler (blue). Right: warmer (amber).'],
   ['tint','Tint',-100,100,1,0,'Left: greener. Right: more magenta.'],
   ['saturation','Saturation',0,2,.05,1,'0 gives greyscale; 1 keeps the original saturation.'],
   ['midtones','Midtones',.5,2,.05,1,'Below 1 darkens midtones; above 1 lifts them without moving black or white.']
  ]){
   const entry=document.createElement('label');entry.title=help;
   const caption=document.createElement('span');caption.textContent=label;
   const slider=document.createElement('input');slider.type='range';slider.min=min;slider.max=max;
   slider.step=step;slider.value=slot[key]??neutral;slider.setAttribute('aria-label',label);
   const display=document.createElement('output');
   const refresh=()=>{display.textContent=neutral===1?`${Number(slider.value).toFixed(2)}×`:String(slider.value)};
   slider.oninput=()=>{const value=Number(slider.value);
    if(value===neutral)delete slot[key];else slot[key]=value;
    refresh();changed();
   };
   refresh();controls.push({key,slider,refresh,neutral});entry.append(caption,slider,display);group.append(entry);
  }
  const reset=document.createElement('button');reset.type='button';reset.textContent='Reset colour & midtones';
  reset.onclick=()=>{
   for(const {key,slider,neutral,refresh} of controls){delete slot[key];slider.value=neutral;refresh()}
   changed();
  };group.append(reset);
  return group;
 }
 function cropPoint(event,bounds,width,height,fullHeight){
  return {
   x:Math.max(0,Math.min(width,(event.clientX-bounds.left)*width/bounds.width)),
   y:Math.max(0,Math.min(height,(event.clientY-bounds.top)*fullHeight/bounds.height))
  };
 }
 function cropEdges(first,last,width,height,aspect=0){
  let dx=last.x-first.x,dy=last.y-first.y;
  if(aspect){
   const w=Math.min(Math.abs(dx),Math.abs(dy)*aspect);
   dx=Math.sign(dx)*w;dy=Math.sign(dy)*w/aspect;
  }
  const x=Math.round(first.x+dx),y=Math.round(first.y+dy);
  const x0=Math.min(Math.round(first.x),x),x1=Math.max(Math.round(first.x),x);
  const y0=Math.min(Math.round(first.y),y),y1=Math.max(Math.round(first.y),y);
  if(x1<=x0||y1<=y0)return null;
  return {left:x0,top:y0,right:width-x1,bottom:height-y1};
 }
 function moveCrop(trim,dx,dy){
  dx=Math.max(-trim.left,Math.min(trim.right,Math.round(dx)));
  dy=Math.max(-trim.top,Math.min(trim.bottom,Math.round(dy)));
  return {left:trim.left+dx,right:trim.right-dx,top:trim.top+dy,bottom:trim.bottom-dy};
 }
 function reframeCrop(trim,width,height,aspect){
  if(!trim||!aspect)return trim;
  const w=width-trim.left-trim.right,h=height-trim.top-trim.bottom;
  if(w<=0||h<=0)return trim;
  const nextWidth=Math.min(w,h*aspect),nextHeight=nextWidth/aspect;
  const x=trim.left+(w-nextWidth)/2,y=trim.top+(h-nextHeight)/2;
  return cropEdges({x,y},{x:x+nextWidth,y:y+nextHeight},width,height)||trim;
 }
 function resizeCrop(trim,corner,p,width,height,aspect){
  const left=corner.endsWith('w'),top=corner.startsWith('n');
  const anchor={x:left?width-trim.right:trim.left,y:top?height-trim.bottom:trim.top};
  const sx=left?-1:1,sy=top?-1:1;
  let dx=Math.max(0,(p.x-anchor.x)*sx),dy=Math.max(0,(p.y-anchor.y)*sy);
  if(aspect){
   const availableX=left?anchor.x:width-anchor.x,availableY=top?anchor.y:height-anchor.y;
   dx=Math.min(availableX,availableY*aspect,(dx+dy/aspect)/(1+1/(aspect*aspect)));
   dy=dx/aspect;
  }
  return cropEdges(anchor,{x:anchor.x+sx*dx,y:anchor.y+sy*dy},width,height);
 }
 let closeInlineCrop=null;
 function setPanelSection(dialog,section){
  if(section)dialog.dataset.section=section;else delete dialog.dataset.section;
  for(const tab of dialog.querySelectorAll('.fig-section-tabs button'))
   tab.setAttribute('aria-pressed',String(tab.dataset.section===(section||'preview')));
 }
 function panelCropActions(slot,host,pane){
  const crop=document.createElement('button'),reset=document.createElement('button');
  crop.type=reset.type='button';crop.textContent='Crop';reset.textContent='Reset crop';
  const refresh=()=>{reset.hidden=!slot.rotation_deg&&!Object.values(slot.trim_px||{}).some(Boolean)};
  crop.onclick=()=>openInlineCrop(slot,pane,crop,()=>{refresh();changed()});
  reset.onclick=()=>{closeInlineCrop?.();delete slot.trim_px;delete slot.rotation_deg;refresh();crop.focus();changed()};
  refresh();host.append(crop,reset);
 }
 async function openInlineCrop(slot,pane,opener,onApply){
  if(closeInlineCrop){closeInlineCrop();return}
  const [sourceWidth,sourceHeight]=specimenSize(slot),originalHeight=Number(slot.height);
  if(!(sourceWidth>0&&sourceHeight>0&&originalHeight>=sourceHeight)){status('Reinspect this image before cropping.',true);return}
  let angle=slot.rotation_deg||0,[width,height]=rotatedSize(sourceWidth,sourceHeight,angle),fullHeight=angle?height:originalHeight;
  const dialog=$('fig-slot-dialog'),previousSection=dialog.dataset.section;
  const geometry=exportGeometry(),rs=slot.row_span??1,cs=slot.column_span??1,gap=recipe.image_padding;
  const panelRatio=geometry?(geometry.panelWidth*cs+gap*(cs-1))/(geometry.panelHeight*rs+gap*(rs-1)):4/3;
  const editor=document.createElement('div');editor.className='fig-inline-crop';
  const tools=document.createElement('div');tools.className='fig-inline-crop-tools';
  const ratioLabel=document.createElement('label');ratioLabel.textContent='Crop ratio';
  const ratio=document.createElement('select');
  const ratios=new Map([['Free',0],['Panel',panelRatio],['1:1',1],['4:3',4/3],['16:9',16/9],['3:2',1.5]]);
  for(const key of ratios.keys())ratio.add(new Option(key,key));
  ratio.value=ratios.has(slot.crop_ratio)?slot.crop_ratio:'Free';
  ratioLabel.append(ratio);
  const done=document.createElement('button');done.type='button';done.textContent='Done';
  const rotateLabel=document.createElement('label');rotateLabel.textContent='Rotation (°)';
  const rotate=document.createElement('input');rotate.type='number';rotate.min=-180;rotate.max=180;rotate.step=.1;rotate.value=angle;
  rotate.title='Positive angles rotate clockwise. Enter 0 to reset rotation.';
  rotateLabel.append(rotate);
  const left=document.createElement('button'),right=document.createElement('button');
  left.type=right.type='button';left.textContent='↶ 90°';right.textContent='↷ 90°';
  left.setAttribute('aria-label','Rotate 90 degrees counterclockwise');
  right.setAttribute('aria-label','Rotate 90 degrees clockwise');
  tools.append(ratioLabel,left,rotateLabel,right,done);

  const note=document.createElement('p');note.className='hint';note.setAttribute('role','status');
  note.textContent='Loading source image…';
  const area=document.createElement('div');area.className='fig-crop-area';
  const frame=document.createElement('div');frame.className='fig-crop-frame';frame.hidden=true;frame.tabIndex=0;
  const image=document.createElement('img');image.alt='Full source image for crop selection';image.draggable=false;
  const excluded=document.createElement('div');excluded.className='fig-crop-excluded';
  excluded.style.top=`${100*height/fullHeight}%`;excluded.hidden=height===fullHeight;
  const box=document.createElement('div');box.className='fig-crop-selection';
  for(const corner of ['nw','ne','sw','se']){
   const handle=document.createElement('span');handle.dataset.cropCorner=corner;
   handle.className='fig-crop-corner';handle.setAttribute('aria-hidden','true');box.append(handle);
  }
  const rotateHandle=document.createElement('button');rotateHandle.type='button';
  rotateHandle.className='fig-crop-rotate';rotateHandle.textContent='↻';
  rotateHandle.title='Drag to rotate';rotateHandle.setAttribute('aria-label','Drag to rotate the crop');
  box.append(rotateHandle);
  const paint=trim=>{
   box.hidden=!trim||!Object.values(trim).some(Boolean);
   if(!trim)return;
   box.style.left=`${100*trim.left/width}%`;
   box.style.right=`${100*trim.right/width}%`;
   box.style.top=`${100*trim.top/fullHeight}%`;
   box.style.bottom=`${100*(fullHeight-height+trim.bottom)/fullHeight}%`;
   rotateHandle.style.top=trim.top/fullHeight*frame.clientHeight<14?'12px':'0';
  };
  const saved=()=>slot.trim_px?{left:0,right:0,top:0,bottom:0,...slot.trim_px}:null;
  const pointIn=(p,trim)=>trim&&p.x>trim.left&&p.x<width-trim.right&&p.y>trim.top&&p.y<height-trim.bottom;
  let drag=null,disposed=false;
  const sourcePoint=event=>cropPoint(event,frame.getBoundingClientRect(),width,height,fullHeight);
  const next=(from,p)=>from.corner?resizeCrop(from.initial,from.corner,p,width,height,from.aspect):
   from.initial?moveCrop(from.initial,p.x-from.start.x,p.y-from.start.y):
   cropEdges(from.start,p,width,height,from.aspect);
  const apply=trim=>{
   if(trim&&Object.values(trim).some(Boolean))slot.trim_px=trim;else delete slot.trim_px;
   paint(saved());onApply();
  };
  const rotateTo=(value,preview=false)=>{
   if(value===''||!Number.isFinite(Number(value))){rotate.value=angle;return}
   const nextAngle=((Math.round(Number(value)*10)+1800)%3600+3600)%3600/10-180;
   const base=slot.rotation_deg||0,[baseWidth,baseHeight]=rotatedSize(sourceWidth,sourceHeight,base);
   const old=saved(),theta=(nextAngle-base)*Math.PI/180,c=Math.cos(theta),sin=Math.sin(theta);
   const w=old?baseWidth-old.left-old.right:0,h=old?baseHeight-old.top-old.bottom:0;
   const x=old?old.left+w/2-baseWidth/2:0,y=old?old.top+h/2-baseHeight/2:0;
   const swap=Math.abs(c)<1e-9;
   angle=nextAngle;rotate.value=angle.toFixed(1);
   [width,height]=rotatedSize(sourceWidth,sourceHeight,angle);fullHeight=angle?height:originalHeight;
   let trim=null;
   if(old&&angle===base)trim=old;
   else if(old){
    const dw=Math.min(width,swap?h:w),dh=Math.min(height,swap?w:h);
    const l=Math.max(0,Math.min(width-dw,width/2+x*c-y*sin-dw/2));
    const t=Math.max(0,Math.min(height-dh,height/2+x*sin+y*c-dh/2));
    trim=cropEdges({x:l,y:t},{x:l+dw,y:t+dh},width,height);
   }
   fit();
   if(angle!==base)trim=reframeCrop(trim,width,height,ratios.get(ratio.value)||0);
   if(preview||angle===base){paint(trim);return}
   if(angle)slot.rotation_deg=angle;else delete slot.rotation_deg;
   apply(trim);
  };
  rotate.onchange=()=>rotateTo(rotate.value);
  rotate.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();rotateTo(rotate.value)}};
  left.onclick=()=>rotateTo(angle-90);right.onclick=()=>rotateTo(angle+90);
  ratio.onchange=()=>{
   const aspect=ratios.get(ratio.value)||0;
   if(aspect)slot.crop_ratio=ratio.value;else delete slot.crop_ratio;
   apply(reframeCrop(saved(),width,height,aspect));
  };
  frame.onpointerdown=event=>{
   if(event.button!==0||drag)return;
   const start=sourcePoint(event),initial=saved(),corner=initial?event.target?.dataset?.cropCorner:null;
   if(event.target===rotateHandle&&initial){
    const bounds=frame.getBoundingClientRect(),cx=bounds.left+(initial.left+width-initial.right)/2*bounds.width/width,
     cy=bounds.top+(initial.top+height-initial.bottom)/2*bounds.height/fullHeight;
    drag={pointer:event.pointerId,rotation:true,cx,cy,bearing:Math.atan2(event.clientY-cy,event.clientX-cx),angle};
    frame.setPointerCapture(event.pointerId);event.preventDefault();return;
   }
   if(start.y>=height&&!corner)return;
   drag={pointer:event.pointerId,start,x:event.clientX,y:event.clientY,corner,
    initial:corner||pointIn(start,initial)&&!event.shiftKey?initial:null,aspect:ratios.get(ratio.value)||0};
   frame.setPointerCapture(event.pointerId);event.preventDefault();
  };
  // Dragging the crop frame is equivalent to turning the image the other way.
  const dragAngle=(from,event)=>from.angle-
   (Math.atan2(event.clientY-from.cy,event.clientX-from.cx)-from.bearing)*180/Math.PI;
  frame.onpointermove=event=>{
   if(drag?.rotation&&drag.pointer===event.pointerId){rotateTo(dragAngle(drag,event),true);return}
   const at=sourcePoint(event);
   if(drag?.pointer===event.pointerId)paint(next(drag,at)||saved());
   else if(!drag)frame.style.cursor=pointIn(at,saved())&&!event.shiftKey?'move':'crosshair';
  };
  frame.onpointercancel=frame.onlostpointercapture=event=>{
   if(drag?.pointer===event.pointerId){
    const rotation=drag.rotation;drag=null;
    if(rotation)rotateTo(slot.rotation_deg||0,true);else paint(saved());
   }
  };
  frame.onpointerup=event=>{
   if(drag?.pointer!==event.pointerId)return;
   const from=drag;drag=null;
   if(from.rotation){rotateTo(dragAngle(from,event));return}
   const dx=Math.abs(event.clientX-from.x),dy=Math.abs(event.clientY-from.y);
   if((from.initial?Math.max(dx,dy):Math.min(dx,dy))<3){paint(saved());return}
   const trim=next(from,sourcePoint(event));
   if(!trim){paint(saved());return}
   apply(trim);
  };
  const fit=()=>{
   if(disposed||!image.naturalWidth||!area.clientWidth||!area.clientHeight)return;
   const scale=Math.min(area.clientWidth/width,area.clientHeight/fullHeight);
   frame.style.width=`${width*scale}px`;frame.style.height=`${fullHeight*scale}px`;
   excluded.style.top=`${100*height/fullHeight}%`;excluded.hidden=height===fullHeight;
   image.style.position='absolute';
   image.style.width=`${sourceWidth*scale}px`;image.style.height=`${originalHeight*scale}px`;
   image.style.left=`${(width-sourceWidth)*scale/2}px`;
   image.style.top=`${angle?(height-sourceHeight)*scale/2:0}px`;
   image.style.transformOrigin=`50% ${50*sourceHeight/originalHeight}%`;
   image.style.clipPath=angle?`inset(0 0 ${100*(1-sourceHeight/originalHeight)}% 0)`:'';
   image.style.transform=angle?`rotate(${angle}deg)`:'';
   frame.hidden=false;
  };
  const resize=new ResizeObserver(fit);
  const cancel=event=>{event.preventDefault();closeInlineCrop?.()};
  closeInlineCrop=(restore=true)=>{
   disposed=true;resize.disconnect();dialog.removeEventListener('cancel',cancel);editor.remove();
   pane.classList.remove('fig-cropping');closeInlineCrop=null;
   if(restore){setPanelSection(dialog,previousSection);opener.focus();fitPanelPreview();schedulePanelPreview()}
  };
  done.onclick=()=>closeInlineCrop?.();
  dialog.addEventListener('cancel',cancel);
  frame.append(image,excluded,box);area.append(frame);editor.append(tools,note,area);
  pane.append(editor);pane.classList.add('fig-cropping');setPanelSection(dialog,'preview');resize.observe(area);
  done.focus();paint(saved());
  try{
   const result=await api('figures/original',{path:slot.path,display_slot:slot,recipe});if(disposed)return;
   image.onload=()=>{
    if(disposed)return;fit();frame.focus();
    note.textContent='Drag to draw or move the crop. Corners resize; ↻ rotates. Shift-drag redraws. Release to apply.';
   };
   image.onerror=()=>{if(!disposed)note.textContent='Could not display the source image.'};
   image.src=result.image;
  }catch(error){if(!disposed)note.textContent=error.message}
 }
 function panelDisplayName(slot){
  if(isPlaceholder(slot))return `Placeholder · ${slot.placeholder?.title||'Not acquired'}`;
  if(!slot.path)return 'Empty slot';
  const original=slot.name||slot.path.split(/[\\/]/).at(-1);
  return `${original}${slot.label?` [${slot.label}]`:''}`;
 }
 function fitPanelPreview(){
  const dialog=$('fig-slot-dialog'),pane=dialog.querySelector('.fig-live-preview'),frame=pane?.querySelector('.fig-annotation-frame');
  const image=frame?.querySelector('img');
  if(!dialog.open||!pane?.clientHeight||!image?.naturalWidth||pane.classList.contains('fig-cropping'))return;
  const style=getComputedStyle(pane),number=value=>parseFloat(value)||0;
  const width=pane.clientWidth-number(style.paddingLeft)-number(style.paddingRight);
  let height=pane.clientHeight-number(style.paddingTop)-number(style.paddingBottom);
  for(const child of pane.children){
   if(child===frame||child.tagName==='DIALOG')continue;
   const css=getComputedStyle(child);
   height-=child.getBoundingClientRect().height+number(css.marginTop)+number(css.marginBottom);
  }
  frame.style.width=Math.max(0,Math.min(width,(height-2)*image.naturalWidth/image.naturalHeight))+'px';
 }
 function panelPreviewWidth(){
  const dialog=$('fig-slot-dialog'),frame=dialog.querySelector('.fig-annotation-frame')||dialog.querySelector('.fig-live-preview');
  const width=frame?.getBoundingClientRect().width||800;
  return Math.min(2000,Math.max(800,Math.ceil(width*(window.devicePixelRatio||1)/64)*64));
 }
 function schedulePanelPreview(){
  clearTimeout(panelPreviewTimer);const revision=++panelPreviewRevision;
  const dialog=$('fig-slot-dialog'),slot=recipe.slots[selectedPanel],image=dialog.querySelector('.fig-live-preview img');
  const note=dialog.querySelector('.fig-live-preview-status');
  if(!dialog.open||!hasPanel(slot)||!image||!note)return;
  const preview=image.closest('.fig-live-preview');
  preview.dataset.panelPending='true';note.textContent='Updating preview…';
  panelPreviewTimer=setTimeout(async()=>{
   try{const result=await api('figures/panel',{slot:{...slot,annotations:[]},aspect:recipe.aspect,
    metadata_overlay:recipe.metadata_overlay,recipe,width:panelPreviewWidth()});
    if(revision!==panelPreviewRevision||!dialog.open)return;
    const ready=new Image();ready.src=result.image;await ready.decode();
    if(revision!==panelPreviewRevision||!dialog.open)return;
    image.src=result.image;delete preview.dataset.panelPending;note.textContent='';
   }catch(error){if(revision===panelPreviewRevision&&dialog.open)note.textContent=error.message}
  },180);
 }
 const svgNode=(tag,attributes={})=>{const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attributes))node.setAttribute(key,String(value));return node};
 const clamp=value=>Math.max(0,Math.min(1,value));
 function annotationAtoms(value){
  const atoms=[];for(let index=0;index<value.length;index++){
   let char=value[index],escaped=false;
   if(char==='\\'&&index+1<value.length){char=value[++index];escaped=true}
   if(!escaped&&(char==='_'||char==='^')&&atoms.length&&index+1<value.length){
    let script;if(value[index+1]==='{'){const end=value.indexOf('}',index+2);
     if(end<0){atoms.push({base:char,sub:'',sup:''});continue}
     script=value.slice(index+2,end);index=end;
    }else script=value[++index];
    atoms.at(-1)[char==='_'?'sub':'sup']=script;
   }else atoms.push({base:char,sub:'',sup:''});
  }return atoms;
 }
 function annotationChanged(){draft(true);sync();schedulePreview();scheduleEstimate();renderAnnotationOverlay()}
 function renderAnnotationOverlay(){
  const svg=$('fig-annotation-svg'),image=$('fig-slot-dialog').querySelector('.fig-live-preview img');
  if(!svg||!image)return;
  const slot=recipe.slots[selectedPanel],items=slot.annotations||[];
  const viewHeight=1000*(image.naturalHeight||750)/(image.naturalWidth||1000);
  const span=slot.column_span??1,base=exportGeometry()?.panelWidth||1000;
  const visual=1000/(span+(span-1)*recipe.image_padding/base);
  svg.setAttribute('viewBox',`0 0 1000 ${viewHeight}`);svg.replaceChildren();
  const measure=document.createElement('canvas').getContext('2d');
  items.forEach((item,index)=>{
   const group=svgNode('g',{'data-annotation':index});
   if(item.type==='arrow'){
    const x1=item.x1*1000,y1=item.y1*viewHeight,x2=item.x2*1000,y2=item.y2*viewHeight;
    const distance=Math.hypot(x2-x1,y2-y1)||1,ux=(x2-x1)/distance,uy=(y2-y1)/distance;
    const stroke=Math.max(2,Number(item.width||3)*visual/320),head=Math.min(distance*.55,Math.max(stroke*3,visual*.026)),wing=head*.42;
    const bx=x2-ux*head,by=y2-uy*head;
    group.append(svgNode('line',{x1,y1,x2:x2-ux*head*.8,y2:y2-uy*head*.8,stroke:item.color,'stroke-width':stroke,'stroke-linecap':'round'}));
    group.append(svgNode('polygon',{points:`${x2},${y2} ${bx-uy*wing},${by+ux*wing} ${bx+uy*wing},${by-ux*wing}`,fill:item.color}));
    group.append(svgNode('line',{x1,y1,x2,y2,stroke:'transparent','stroke-width':Math.max(20,stroke*3),'data-annotation':index}));
    if(index===selectedAnnotation)for(const [handle,x,y] of [['start',x1,y1],['end',x2,y2]])
     group.append(svgNode('circle',{cx:x,cy:y,r:9,fill:'#fff',stroke:'#111','stroke-width':2,'data-annotation':index,'data-handle':handle}));
   }else if(item.type==='text'){
    const size=Number(item.size||30)*visual/320,small=size*.68;
    let x=item.x*1000,y=item.y*viewHeight;
    for(const atom of annotationAtoms(item.text||'')){
     const base=svgNode('text',{x,y,'font-size':size,'font-family':'system-ui, sans-serif','font-weight':600,
      'dominant-baseline':'text-before-edge',fill:item.color,stroke:'#000','stroke-width':Math.max(2,visual/640),'paint-order':'stroke'});
     base.textContent=atom.base;group.append(base);
     measure.font=`600 ${size}px system-ui`;const after=x+measure.measureText(atom.base).width;
     let extra=0;for(const [key,offset] of [['sup',-.16],['sub',.47]])if(atom[key]){
      const script=svgNode('text',{x:after,y:y+size*offset,'font-size':small,'font-family':'system-ui, sans-serif','font-weight':600,
       'dominant-baseline':'text-before-edge',fill:item.color,stroke:'#000','stroke-width':Math.max(2,visual/640),'paint-order':'stroke'});
      script.textContent=atom[key];group.append(script);measure.font=`600 ${small}px system-ui`;
      extra=Math.max(extra,measure.measureText(atom[key]).width);
     }x=after+extra;
    }
    const hit=svgNode('rect',{x:item.x*1000,y:item.y*viewHeight-10,width:Math.max(24,x-item.x*1000),height:size*1.4,
     fill:'transparent','data-annotation':index});group.append(hit);
    if(index===selectedAnnotation)group.insertBefore(svgNode('rect',{x:item.x*1000-5,y:item.y*viewHeight-10,
     width:Math.max(24,x-item.x*1000)+10,height:size*1.4,fill:'none',stroke:'#5dd6da','stroke-width':2,'pointer-events':'none'}),group.firstChild);
   }
   svg.append(group);
  });
  svg.style.cursor=annotationTool==='select'?'default':'crosshair';
 }
 function annotationEditor(slot,previewPane,previewImage){
  slot.annotations=Array.isArray(slot.annotations)?slot.annotations:[];
  const frame=document.createElement('div');frame.className='fig-annotation-frame';
  const svg=svgNode('svg',{id:'fig-annotation-svg',role:'img','aria-label':'Editable annotations on this panel'});
  frame.append(previewImage,svg);previewPane.append(frame);
  previewImage.onload=()=>{fitPanelPreview();renderAnnotationOverlay()};
  const tools=document.createElement('div');tools.className='fig-annotation-tools';
  for(const [mode,label] of [['select','Select'],['arrow','Arrow'],['text','Text']]){
   const button=document.createElement('button');button.type='button';button.textContent=label;
   button.onclick=()=>{annotationTool=mode;updateControls();renderAnnotationOverlay()};tools.append(button);
   button.dataset.tool=mode;
  }
  const remove=document.createElement('button');remove.type='button';remove.textContent='Delete';
  remove.onclick=()=>{if(selectedAnnotation<0)return;slot.annotations.splice(selectedAnnotation,1);selectedAnnotation=-1;updateControls();annotationChanged()};tools.append(remove);
  previewPane.append(tools);
  const fields=document.createElement('div');fields.className='fig-annotation-fields';
  const textLabel=document.createElement('label');textLabel.textContent='Text';
  const textInput=document.createElement('input');textInput.type='text';textInput.maxLength=120;
  textInput.placeholder='β or α_p or x^{2+}';textLabel.append(textInput);fields.append(textLabel);
  const greek=document.createElement('button');greek.type='button';greek.className='fig-greek-picker';greek.textContent='Greek picker…';
  greek.setAttribute('aria-haspopup','dialog');
  const greekDialog=document.createElement('dialog');greekDialog.className='fig-greek-dialog';greekDialog.setAttribute('aria-label','Greek letters');
  const greekHead=document.createElement('div');greekHead.className='panel-head';
  const greekTitle=document.createElement('strong');greekTitle.textContent='Greek letters';
  const greekClose=document.createElement('button');greekClose.type='button';greekClose.textContent='×';greekClose.setAttribute('aria-label','Close Greek picker');
  greekClose.onclick=()=>greekDialog.close();greekHead.append(greekTitle,greekClose);greekDialog.append(greekHead);
  greek.onclick=()=>{
   greekDialog.showModal();const anchor=greek.getBoundingClientRect(),box=greekDialog.getBoundingClientRect();
   greekDialog.style.left=Math.max(8,Math.min(anchor.left,window.innerWidth-box.width-8))+'px';
   greekDialog.style.top=Math.max(8,Math.min(anchor.bottom+4,window.innerHeight-box.height-8))+'px';
  };
  const grid=document.createElement('div');grid.className='fig-greek-grid';
  let selectionStart=0,selectionEnd=0;
  const rememberSelection=()=>{selectionStart=textInput.selectionStart;selectionEnd=textInput.selectionEnd};
  for(const letter of 'αβγδεζηθικλμνξοπρστυφχψωΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩµ'){
   const button=document.createElement('button');button.type='button';button.textContent=letter;button.title=`Insert ${letter}`;
   button.onpointerdown=event=>event.preventDefault();
   button.onclick=()=>{greekDialog.close();textInput.setRangeText(letter,selectionStart,selectionEnd,'end');textInput.focus();rememberSelection();
    textInput.dispatchEvent(new Event('input',{bubbles:true}))};grid.append(button);
  }greekDialog.append(grid);
  const colourLabel=document.createElement('label');colourLabel.textContent='Colour';
  const colour=document.createElement('input');colour.type='color';colourLabel.append(colour);fields.append(colourLabel);
  const sizeLabel=document.createElement('label');sizeLabel.textContent='Text size';
  const size=document.createElement('input');size.type='number';size.min='12';size.max='72';size.value='30';sizeLabel.append(size);fields.append(sizeLabel);
  const widthLabel=document.createElement('label');widthLabel.textContent='Arrow width';
  const width=document.createElement('input');width.type='number';width.min='1';width.max='12';width.value='3';widthLabel.append(width);fields.append(widthLabel);
  fields.replaceChildren(textLabel,sizeLabel,colourLabel,widthLabel);previewPane.append(fields);
  const extras=document.createElement('div');extras.className='fig-annotation-extras';extras.append(greek);
  const help=document.createElement('span');help.className='settings-help';help.innerHTML='<button type="button" aria-label="Annotation help">?</button><span class="settings-help-popup" role="tooltip">Drag to draw an arrow; click to place text. Drag selected items or arrow ends. Use _ and ^ for subscript and superscript; braces group longer text.</span>';
  extras.append(help);previewPane.append(extras,greekDialog);
  function updateControls(){
   for(const button of tools.querySelectorAll('[data-tool]'))button.setAttribute('aria-pressed',String(button.dataset.tool===annotationTool));
   const item=slot.annotations[selectedAnnotation];remove.disabled=!item;
   textInput.value=item?.type==='text'?item.text:annotationDefaults.text;
   colour.value=item?.color||annotationDefaults[annotationTool==='arrow'?'arrowColor':'textColor'];size.value=String(item?.type==='text'?item.size:annotationDefaults.size);
   width.value=String(item?.type==='arrow'?item.width:annotationDefaults.width);
   textInput.disabled=Boolean(item&&item.type!=='text');size.disabled=Boolean(item&&item.type!=='text');greek.disabled=textInput.disabled;
   width.disabled=Boolean(item&&item.type!=='arrow');selectionStart=selectionEnd=textInput.value.length;
  }
  textInput.addEventListener('select',rememberSelection);textInput.addEventListener('keyup',rememberSelection);
  textInput.oninput=()=>{rememberSelection();annotationDefaults.text=textInput.value;const item=slot.annotations[selectedAnnotation];
   if(item?.type==='text'){item.text=textInput.value;annotationChanged()}};
  colour.oninput=()=>{const item=slot.annotations[selectedAnnotation];
   annotationDefaults[item?.type==='arrow'||!item&&annotationTool==='arrow'?'arrowColor':'textColor']=colour.value;
   if(item){item.color=colour.value;annotationChanged()}};
  size.oninput=()=>{const value=Number(size.value);if(!Number.isFinite(value)||value<12||value>72)return false;
   annotationDefaults.size=value;const item=slot.annotations[selectedAnnotation];if(item?.type==='text'){item.size=value;annotationChanged()}return true};
  size.onchange=()=>{if(!size.oninput())updateControls()};
  width.oninput=()=>{const value=Number(width.value);if(!Number.isFinite(value)||value<1||value>12)return false;
   annotationDefaults.width=value;const item=slot.annotations[selectedAnnotation];if(item?.type==='arrow'){item.width=value;annotationChanged()}return true};
  width.onchange=()=>{if(!width.oninput())updateControls()};
  const point=event=>{const box=svg.getBoundingClientRect();return {x:clamp((event.clientX-box.left)/box.width),y:clamp((event.clientY-box.top)/box.height)}};
  svg.onpointerdown=event=>{
   const at=point(event),target=event.target.closest('[data-annotation]');
   if(annotationTool==='arrow'){
    if(slot.annotations.length>=40){status('At most 40 annotations per panel.',true);return}
    selectedAnnotation=slot.annotations.push({type:'arrow',x1:at.x,y1:at.y,x2:at.x,y2:at.y,color:annotationDefaults.arrowColor,width:annotationDefaults.width})-1;
    annotationDrag={index:selectedAnnotation,mode:'end',start:at,original:structuredClone(slot.annotations[selectedAnnotation]),created:true};
   }else if(annotationTool==='text'){
    if(slot.annotations.length>=40){status('At most 40 annotations per panel.',true);return}
    selectedAnnotation=slot.annotations.push({type:'text',x:at.x,y:at.y,text:annotationDefaults.text,color:annotationDefaults.textColor,size:annotationDefaults.size})-1;
    annotationTool='select';updateControls();annotationChanged();textInput.focus();textInput.select();return;
   }else if(target){selectedAnnotation=Number(target.dataset.annotation);
    annotationDrag={index:selectedAnnotation,mode:target.dataset.handle||'move',start:at,original:structuredClone(slot.annotations[selectedAnnotation])};
   }else{selectedAnnotation=-1;updateControls();renderAnnotationOverlay();return}
   svg.setPointerCapture(event.pointerId);updateControls();renderAnnotationOverlay();event.preventDefault();
  };
  svg.onpointermove=event=>{if(!annotationDrag)return;
   const at=point(event),drag=annotationDrag,item=slot.annotations[drag.index],dx=at.x-drag.start.x,dy=at.y-drag.start.y;
   if(item.type==='text'){item.x=clamp(drag.original.x+dx);item.y=clamp(drag.original.y+dy)}
   else if(drag.mode==='move'){
    item.x1=clamp(drag.original.x1+dx);item.y1=clamp(drag.original.y1+dy);
    item.x2=clamp(drag.original.x2+dx);item.y2=clamp(drag.original.y2+dy);
   }else{item[drag.mode==='start'?'x1':'x2']=at.x;item[drag.mode==='start'?'y1':'y2']=at.y}
   renderAnnotationOverlay();
  };
  svg.onpointerup=event=>{if(!annotationDrag)return;
   if(svg.hasPointerCapture(event.pointerId))svg.releasePointerCapture(event.pointerId);
   const item=slot.annotations[annotationDrag.index];
   if(annotationDrag.created&&Math.hypot(item.x2-item.x1,item.y2-item.y1)<.005){slot.annotations.splice(annotationDrag.index,1);selectedAnnotation=-1}
   annotationDrag=null;updateControls();annotationChanged();
  };
  svg.onpointercancel=()=>{
   if(annotationDrag){
    if(annotationDrag.created){slot.annotations.splice(annotationDrag.index,1);selectedAnnotation=-1}
    else slot.annotations[annotationDrag.index]=annotationDrag.original;
   }
   annotationDrag=null;updateControls();renderAnnotationOverlay();
  };
  updateControls();renderAnnotationOverlay();
 }
 function renderCards(){
  closeInlineCrop?.();
  const host=$('fig-slot-content');host.replaceChildren();
  const heading=$('fig-slot-heading');heading.replaceChildren();
  recipe.slots.forEach((slot,index)=>{
   if(index!==selectedPanel)return;
   document.querySelector('.fig-section-tabs [data-section=edit]').hidden=!slot.path;
   if(!slot.path&&$('fig-slot-dialog').dataset.section==='edit')$('fig-slot-dialog').dataset.section='source';
   for(const tab of document.querySelectorAll('.fig-section-tabs button'))tab.setAttribute('aria-pressed',String(tab.dataset.section===($('fig-slot-dialog').dataset.section||'preview')));
   $('fig-slot-title').textContent=`Panel ${index+1} · row ${Math.floor(index/recipe.columns)+1}, column ${index%recipe.columns+1}`;
   const card=document.createElement('div');card.className='fig-panel'+(index===selectedPanel?' selected':'');
   const head=document.createElement('div');head.className='fig-panel-head';
   const title=document.createElement('strong');title.textContent=panelDisplayName(slot);
   title.title=title.textContent;
   title.tabIndex=0;title.setAttribute('role','button');title.setAttribute('aria-label',`Select panel ${index+1}`);
   const select=()=>{selectedPanel=index;renderCards();sync()};title.onclick=select;title.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select()}};
   head.append(title);
   for(const [text,delta] of [['↑',-1],['↓',1]]){
    const button=document.createElement('button');button.type='button';button.textContent=text;button.title=`Move panel ${delta<0?'up':'down'}`;
    button.disabled=index+delta<0||index+delta>=recipe.slots.length;
    button.onclick=()=>swapPanels(index,index+delta);head.append(button);
   }
   const remove=document.createElement('button');remove.type='button';remove.textContent='Clear';remove.title='Clear this slot';remove.disabled=!hasPanel(slot);
   remove.onclick=()=>{recipe.slots[index]={};changed(true)};head.append(remove);heading.append(head);
   const choose=document.createElement('button');choose.type='button';choose.textContent=hasPanel(slot)?'Replace image…':'Choose image…';
   choose.onclick=openImageBrowser;
   const columns=document.createElement('div');columns.className='fig-popup-columns';
   const sourcePane=document.createElement('section');sourcePane.className='fig-popup-section fig-popup-source';
   const editPane=document.createElement('section');editPane.className='fig-popup-section fig-popup-edit';
   const sourceTitle=document.createElement('h3');sourceTitle.textContent=isPlaceholder(slot)?'Placeholder':'Source and calibration';
   const editTitle=document.createElement('h3');editTitle.textContent='Panel adjustments';
   const sourceButtons=document.createElement('div');sourceButtons.className='fig-source-buttons';sourceButtons.append(choose);
   if(!hasPanel(slot)){
    const create=document.createElement('button');create.type='button';create.textContent='Create placeholder';
    create.onclick=()=>addPlaceholder(index);sourceButtons.append(create);
   }
   const previewPane=document.createElement('section');previewPane.className='fig-popup-section fig-live-preview';
   const previewTitle=document.createElement('h3');previewTitle.textContent='Live panel';
   const previewImage=document.createElement('img');previewImage.alt=`Preview of ${panelDisplayName(slot)}`;
   const previewStatus=document.createElement('p');previewStatus.className='hint fig-live-preview-status';
   previewStatus.setAttribute('role','status');
   if(!hasPanel(slot))previewStatus.textContent='Choose an image or create a placeholder.';
   previewPane.append(previewTitle);
   if(slot.path)annotationEditor(slot,previewPane,previewImage);
   if(isPlaceholder(slot))previewPane.append(previewImage);
   previewPane.append(previewStatus);
   sourcePane.append(sourceTitle,sourceButtons);panelLayoutControls(slot,index,sourcePane);editPane.append(editTitle);
   columns.append(sourcePane,editPane,previewPane);card.append(columns);
   if(isPlaceholder(slot)){
    columns.classList.add('fig-placeholder-columns');editPane.remove();sourceTitle.textContent='Placeholder details';
    const fields=document.createElement('div');fields.className='fig-panel-fields';
    const details=slot.placeholder??={title:'Not acquired'};
    for(const [key,label] of [['title','Heading'],['sample','Sample'],['location','Location']]){
     inputField(fields,label,'text',details[key]||'',value=>{details[key]=value;
      title.textContent=panelDisplayName(slot);title.title=title.textContent;
      previewImage.alt=`Preview of ${panelDisplayName(slot)}`;changed()}, {maxlength:'120'},true);
    }
    inputField(fields,'Target magnification ×','number',details.target_magnification_x??'',value=>{
     if(!value){details.target_magnification_x=null;changed()}
     else if(Number.isFinite(Number(value))&&Number(value)>0){details.target_magnification_x=Number(value);changed()}
    },{min:'0.000001',step:'any'},true);
    sourcePane.append(fields);
    const help=document.createElement('span');help.className='settings-help';
    const info=document.createElement('button');info.type='button';info.className='settings-help-button';info.textContent='ⓘ';info.setAttribute('aria-label','About placeholders');
    const tip=document.createElement('span');tip.className='settings-help-popup';tip.setAttribute('role','tooltip');
    tip.id='fig-placeholder-help';info.setAttribute('aria-describedby',tip.id);
    tip.textContent='Keeps this position in the saved grid and exported figure. Target magnification describes the missing acquisition. Placeholders contain no microscope data or scale calibration and are excluded from image tone matching.';
    help.append(info,tip);sourceButtons.append(help);host.append(card);return;
   }
   if(!slot.path){host.append(card);return}
   const native=slot.source_format==='dm4'||/\.dm4$/i.test(slot.path);
   const metadata=document.createElement('div');metadata.className='fig-acquisition-meta';
   const metadataTitle=document.createElement('h3');metadataTitle.textContent='Acquisition metadata';metadata.append(metadataTitle);
   slot.metadata??={};metadata.append(WorkbenchImageMetadata.fields(slot.metadata,()=>changed(),native));
   const cropOverride=document.createElement('div');cropOverride.className='fig-crop-override';
   const cropChoice=document.createElement('label'),cropCheck=document.createElement('input');cropCheck.type='checkbox';
   cropCheck.checked=typeof slot.crop_metadata==='boolean';
   cropChoice.append(cropCheck,document.createTextNode('Override figure crop'));
   const cropSwitch=document.createElement('div');cropSwitch.className='signal-toggle';
   cropSwitch.setAttribute('role','group');cropSwitch.setAttribute('aria-label','Crop metadata for this panel');
   const cropOn=document.createElement('button'),cropOff=document.createElement('button');
   cropOn.type=cropOff.type='button';cropOn.textContent='On';cropOff.textContent='Off';
   const effectiveCrop=()=>typeof slot.crop_metadata==='boolean'?slot.crop_metadata:recipe.crop_metadata;
   const updateCropSwitch=()=>{cropOn.disabled=cropOff.disabled=!cropCheck.checked;
    cropOn.setAttribute('aria-pressed',String(effectiveCrop()));cropOff.setAttribute('aria-pressed',String(!effectiveCrop()))};
   cropCheck.onchange=()=>{if(cropCheck.checked)slot.crop_metadata=effectiveCrop();else delete slot.crop_metadata;changed(true)};
   cropOn.onclick=()=>{slot.crop_metadata=true;changed(true)};cropOff.onclick=()=>{slot.crop_metadata=false;changed(true)};
   updateCropSwitch();cropSwitch.append(cropOn,cropOff);cropOverride.append(cropChoice,cropSwitch);metadata.append(cropOverride);
   const modeLabel=document.createElement('label');modeLabel.textContent='Scale display';const mode=document.createElement('select');
   if(slot.pixel_size_nm)mode.add(new Option('Recorded calibration','metadata'));
   mode.add(new Option('Printed scale bar','replace'));mode.add(new Option('No new bar','keep'));
   mode.value=slot.scale_mode||'replace';mode.onchange=()=>{slot.scale_mode=mode.value;changed(true)};
   mode.disabled=!recipe.scale_bar_overlay;
   modeLabel.append(mode);metadata.append(modeLabel);
   const keep=slot.scale_mode==='keep'||!recipe.scale_bar_overlay;
   if(slot.scale_mode==='metadata'){
    const calibration=document.createElement('label');calibration.textContent='Pixel size, nm/px';
    const value=document.createElement('input');value.type='number';value.value=slot.pixel_size_nm;value.readOnly=true;
    const source=document.createElement('small');source.textContent=slot.pixel_size_source||'Recorded calibration';
    calibration.append(value,source);metadata.append(calibration);
   }else{
   const unit=(slot.scale_nm||0)>=1000?'µm':'nm',factor=unit==='µm'?1000:1;
   const valueInput=inputField(metadata,'Printed bar value','number',slot.scale_nm?slot.scale_nm/factor:'',value=>{
    slot.scale_nm=value?Number(value)*Number(unitSelect.value==='µm'?1000:1):null;
    slot.scale_source=value?'Manual':null;changed()
   }, {min:'0.001',step:'any'});valueInput.disabled=keep;
   const unitLabel=document.createElement('label');unitLabel.textContent='Unit';const unitSelect=document.createElement('select');
   for(const name of ['nm','µm'])unitSelect.add(new Option(name,name));unitSelect.value=unit;
   unitSelect.onchange=()=>{if(slot.scale_nm)valueInput.value=slot.scale_nm/(unitSelect.value==='µm'?1000:1);changed()};
   unitSelect.disabled=keep;unitLabel.append(unitSelect);metadata.append(unitLabel);
   inputField(metadata,'Printed bar width, px','number',slot.bar_px??'',value=>{slot.bar_px=value?Number(value):null;changed()}, {min:'1',step:'1'}).disabled=keep;
   }
   const positionLabel=document.createElement('label');positionLabel.textContent='Scale bar position';const position=document.createElement('select');
   position.add(new Option(`Figure (${recipe.scale_bar_position==='left'?'Left':'Right'})`,''));
   for(const name of ['Left','Right'])position.add(new Option(name,name.toLowerCase()));position.value=slot.scale_position||'';
   position.onchange=()=>{if(position.value)slot.scale_position=position.value;else delete slot.scale_position;changed()};position.disabled=keep;
   positionLabel.append(position);metadata.append(positionLabel);
   const styleLabel=document.createElement('label');styleLabel.textContent='Scale bar style';
   const style=document.createElement('select');style.add(new Option('Standard','standard'));
   style.add(new Option('Black plaque','plaque'));style.value=slot.scale_style||'standard';style.disabled=keep;
   style.onchange=()=>{slot.scale_style=style.value;changed()};styleLabel.append(style);metadata.append(styleLabel);
   const footer=WorkbenchImageMetadata.footer(slot,{native,isCropped:effectiveCrop}),updateFooter=footer.update;metadata.append(footer.element);
   sourcePane.append(metadata);
   const sidecarNote=document.createElement('p');sidecarNote.className='hint fig-sidecar-note';
   sidecarNote.textContent=native?'Embedded DM4 metadata · original pixels':slot.metadata_sidecar?`TXT sidecar: ${slot.metadata_sidecar.path.split(/[\\/]/).at(-1)}${slot.metadata_sidecar.checks?.acquired_at?` · acquired ${slot.metadata_sidecar.checks.acquired_at.replace('T',' ')}`:''}`:'No matching TXT sidecar';
   sidecarNote.title=native?'Pixels and calibration are read from the original DM4. PNGs are used only in the image browser.':slot.metadata_sidecar?.path||'Only an exact same-name TXT in this folder is matched.';sourcePane.append(sidecarNote);
   for(const warning of slot.metadata_sidecar?.warnings||[]){const note=document.createElement('p');note.className='fig-meta-warning';note.textContent=warning;sourcePane.append(note)}
   const viewActions=document.createElement('div');viewActions.className='fig-view-actions';
   const compare=document.createElement('button');compare.type='button';compare.textContent='Compare original';compare.onclick=()=>showOriginal(slot);
   const resetZoom=document.createElement('button');resetZoom.type='button';resetZoom.textContent='Reset zoom';resetZoom.onclick=()=>{slot.zoom=1;changed(true)};
   const centre=document.createElement('button');centre.type='button';centre.textContent='Centre crop';centre.onclick=()=>{slot.center_x=.5;slot.center_y=.5;changed(true)};
   viewActions.append(compare,resetZoom,centre);panelCropActions(slot,viewActions,previewPane);editPane.append(viewActions);
   const fields=document.createElement('div');fields.className='fig-panel-fields';
   inputField(fields,'Export label','text',slot.label,value=>{slot.label=value;
    title.textContent=panelDisplayName(slot);title.title=title.textContent;
    previewImage.alt=`Preview of ${panelDisplayName(slot)}`;rememberFigureColour(slot);changed()}, {maxlength:'120'},true);
   const labelChoice=document.createElement('label');labelChoice.className='fig-label-choice';
   const labelCheck=document.createElement('input');labelCheck.type='checkbox';labelCheck.checked=slot.label_visible!==false;
   labelCheck.onchange=()=>{slot.label_visible=labelCheck.checked;changed()};
   labelChoice.append(labelCheck,document.createTextNode('Show panel label'));fields.append(labelChoice);
   const colourLabel=document.createElement('label');colourLabel.textContent='Label shade';const colourRow=document.createElement('span');colourRow.className='fig-colour-row';
   const picker=document.createElement('button');picker.setAttribute('aria-label',`Pick label shade for panel ${index+1}`);
   const hex=document.createElement('input');hex.type='text';hex.maxLength=7;hex.placeholder='#RRGGBB';hex.value=normaliseHex(slot.label_colour)||'';hex.setAttribute('aria-label',`Hex label shade for panel ${index+1}`);
   const reset=document.createElement('button');reset.type='button';reset.textContent='↺';reset.title='Use default label shade';
   hex.oninput=()=>{const colour=normaliseHex(hex.value);hex.setAttribute('aria-invalid',String(Boolean(hex.value)&&!colour));if(colour){slot.label_colour=colour;picker.style.backgroundColor=colour;changed()}else if(!hex.value){slot.label_colour=null;picker.style.backgroundColor='#0c131c';changed()}};
   hex.onchange=()=>{const colour=normaliseHex(hex.value);if(colour){hex.value=colour;rememberFigureColour(slot)}};
   bindFigureColourPicker(picker,hex,slot);
   reset.onclick=()=>{slot.label_colour=null;hex.value='';picker.style.backgroundColor='#0c131c';hex.setAttribute('aria-invalid','false');changed()};
   colourRow.append(picker,hex,reset);colourLabel.append(colourRow);fields.append(colourLabel);
   const colourActions=document.createElement('div');colourActions.className='fig-label-colour-actions';
   for(const direction of ['row','column']){
    const button=document.createElement('button');button.type='button';button.textContent=`Apply to ${direction}`;
    button.title=`Copy this label shade to every image panel in this ${direction}. Placeholders stay unchanged.`;
    button.onclick=()=>applyFigureColour(index,direction);colourActions.append(button);
   }
   colourLabel.append(colourActions);
   inputField(fields,'Zoom ×','number',slot.zoom||1,value=>{const next=Number(value);
    if(value&&next>=1&&next<=20){slot.zoom=next;changed()}}, {min:'1',max:'20',step:'0.1'},true).disabled=slot.fit==='fit';
   inputField(fields,'Brightness ×','number',slot.brightness??1,value=>{const next=Number(value);
    if(value&&next>=.25&&next<=3){slot.brightness=next;changed()}}, {min:'0.25',max:'3',step:'0.05'},true);
   inputField(fields,'Contrast ×','number',slot.contrast??1,value=>{const next=Number(value);
    if(value&&next>=.25&&next<=3){slot.contrast=next;changed()}}, {min:'0.25',max:'3',step:'0.05'},true);
   fields.append(panelColourControls(slot));
   const sharpnessControl=document.createElement('div');sharpnessControl.className='fig-panel-sharpness';
   const sharpnessChoice=document.createElement('label');const sharpnessCheck=document.createElement('input');
   sharpnessCheck.type='checkbox';sharpnessCheck.checked=slot.sharpness!=null;
   sharpnessChoice.append(sharpnessCheck,document.createTextNode('Override sharpness'));
   const sharpnessValue=document.createElement('output');
   const sharpnessSlider=document.createElement('input');sharpnessSlider.type='range';
   sharpnessSlider.min='0';sharpnessSlider.max='3';sharpnessSlider.step='0.1';
   sharpnessSlider.value=String(slot.sharpness??recipe.sharpness);sharpnessSlider.disabled=!sharpnessCheck.checked;
   const refreshSharpness=()=>{sharpnessValue.textContent=Number(sharpnessSlider.value).toFixed(1)+'×'};
   sharpnessCheck.onchange=()=>{sharpnessSlider.disabled=!sharpnessCheck.checked;
    if(sharpnessCheck.checked)slot.sharpness=Number(sharpnessSlider.value);
    else{delete slot.sharpness;sharpnessSlider.value=String(recipe.sharpness)}
    refreshSharpness();changed()};
   sharpnessSlider.oninput=()=>{slot.sharpness=Number(sharpnessSlider.value);refreshSharpness();changed()};
   refreshSharpness();sharpnessControl.append(sharpnessChoice,sharpnessValue,sharpnessSlider);fields.append(sharpnessControl);
   const rowInput=inputField(fields,'Keep rows through','number',slot.content_height,value=>{slot.content_height=Number(value);cropSlider.value=value;updateFooter();changed()}, {min:'1',max:String(slot.height),step:'1'});
   const cropSlider=inputField(fields,'Bottom crop','range',slot.content_height,value=>{slot.content_height=Number(value);rowInput.value=value;updateFooter();changed()}, {min:'1',max:String(slot.height),step:'1'});
   rowInput.disabled=cropSlider.disabled=!effectiveCrop();rowInput.title=slot.content_height_source||'Image pixels';
   const detect=document.createElement('button');detect.type='button';detect.textContent=native?'Reread metadata':'Re-detect footer';
   detect.title=native?'Reread the original DM4 metadata. Keep manual edits.':'Reread this image’s footer, printed bar and OCR. Keep manual metadata and crop edits.';
   detect.onclick=async()=>{try{status(native?'Reading DM4 metadata…':'Checking image footer…');const info=await api('figures/inspect',{path:slot.path});
    if(info.sha256!==slot.sha256)throw new Error('The source image changed. Replace this panel to use the new file.');
    if(info.ocr_error)throw new Error(WorkbenchImageMetadata.ocrNotice(info));
    if(slot.detected_content_height!=null&&slot.content_height===slot.detected_content_height)
     slot.content_height=info.content_height;
    slot.detected_content_height=info.content_height;slot.footer_detected=info.footer_detected;
    slot.content_height_source=info.content_height_source;slot.pixel_size_nm=info.pixel_size_nm;slot.pixel_size_source=info.pixel_size_source;
    if(info.pixel_size_nm&&slot.scale_source!=='Manual')slot.scale_mode='metadata';
    if(slot.bar_px===slot.bar?.w||slot.bar_px==null)slot.bar_px=info.bar_px;
    slot.bar=info.bar;
    const oldScaleSource=slot.scale_source;slot.sidecar_bar_px=info.sidecar_bar_px;
    if(!slot.scale_nm||/sidecar/i.test(oldScaleSource||'')){
     slot.scale_nm=info.scale_nm;slot.scale_source=info.scale_source}
    const manual=Object.fromEntries(Object.entries(slot.metadata||{}).filter(([,entry])=>entry?.source==='Manual'));
    slot.metadata={...info.metadata,...manual};slot.metadata_sidecar=info.metadata_sidecar;slot.footer_ocr_text=info.footer_ocr_text;
    slot.footer_ocr_raw_text=info.footer_ocr_raw_text;slot.scale_ocr_text=info.scale_ocr_text;
    slot.ocr_available=info.ocr_available;slot.ocr_status=info.ocr_status;slot.ocr_error=info.ocr_error;slot.inspection_version=info.inspection_version;
    changed(true);
    status(native?'DM4 metadata refreshed.':info.footer_detected?`Footer found at row ${info.content_height}.`:'No footer found. Set the crop row manually if needed.');
   }catch(error){status(error.message,true)}};
   sourceButtons.append(detect);
   inputField(fields,'Centre X, %','range',Math.round((slot.center_x??.5)*100),value=>{slot.center_x=Number(value)/100;changed()}, {min:'0',max:'100',step:'1'}).disabled=slot.fit==='fit';
   inputField(fields,'Centre Y, %','range',Math.round((slot.center_y??.5)*100),value=>{slot.center_y=Number(value)/100;changed()}, {min:'0',max:'100',step:'1'}).disabled=slot.fit==='fit';
   editPane.append(fields);
   const note=document.createElement('p');note.className='hint';note.textContent=`${slot.name} · ${slot.width} × ${slot.height} px · ${effectiveCrop()?slot.height-(slot.content_height||slot.height):0} bottom rows removed · ${(slot.scale_mode==='metadata'?slot.pixel_size_source:slot.scale_source)||(native?'No spatial calibration recorded':'confirm printed scale value')}${slot.analysis?` · linked analysis: ${slot.analysis.path.split(/[\\/]/).at(-1)}`:''}`;editPane.append(note);
   host.append(card);
  });
  sync();
 }
 function addPlaceholder(index){
  const empty=gridPanels().filter(entry=>!hasPanel(recipe.slots[entry.index])).map(entry=>entry.index);
  if(index==null)index=empty.includes(selectedPanel)?selectedPanel:empty[0]??-1;
  if(index<0||!recipe.slots[index]||hasPanel(recipe.slots[index])){
   status('Clear a slot or expand the grid before adding a placeholder.',true);return;
  }
  recipe.slots[index]={kind:'placeholder',placeholder:{title:'Not acquired',sample:'',location:'',target_magnification_x:null}};
  selectedPanel=index;changed(true);openSlot(index);
 }
 function openSlot(index){
  if(index<0||index>=recipe.slots.length)return;
  hideOutputHover();
  if(!hasPanel(recipe.slots[index])){selectedPanel=index;openImageBrowser();return}
  selectedPanel=index;selectedAnnotation=-1;annotationTool='select';renderCards();
  if(!$('fig-slot-dialog').open)$('fig-slot-dialog').showModal();
  schedulePanelPreview();
 }
 function previewPanelHit(event){
  const image=event.currentTarget,rect=image.getBoundingClientRect();
  if(!rect.width||!previewLayout||image.naturalWidth!==previewLayout.width||image.naturalHeight!==previewLayout.height)return null;
  if(previewLayout.panels){
   const scale=image.naturalWidth/rect.width,x=(event.clientX-rect.left)*scale,y=(event.clientY-rect.top)*scale;
   const hit=previewLayout.panels.find(panel=>x>=panel.x&&y>=panel.y&&x<panel.x+panel.width&&y<panel.y+panel.height);
   return hit?{...hit,localX:x-hit.x,localY:y-hit.y}:null;
  }
  const {panel_width:width,panel_height:height,margin,columns,rows}=previewLayout;
  const scale=image.naturalWidth/rect.width,gap=margin;
  const x=(event.clientX-rect.left)*scale-margin,y=(event.clientY-rect.top)*scale-margin;
  const column=Math.floor(x/(width+gap)),row=Math.floor(y/(height+gap));
  if(x<0||y<0||column>=columns||row>=rows||
     x%(width+gap)>=width||y%(height+gap)>=height)return null;
  return {index:row*columns+column,x:margin+column*(width+gap),
   y:margin+row*(height+gap),width,height,localX:x% (width+gap),localY:y%(height+gap)};
 }
 function highlightPanel(event){
  if(dragState?.dragging){panelHighlight.hidden=true;return}
  const hit=previewPanelHit(event);
  if(!hit){panelHighlight.hidden=true;return}
  const image=event.currentTarget,scale=image.getBoundingClientRect().width/image.naturalWidth;
  panelHighlight.style.left=hit.x*scale+'px';
  panelHighlight.style.top=hit.y*scale+'px';
  panelHighlight.style.width=hit.width*scale+'px';
  panelHighlight.style.height=hit.height*scale+'px';
  panelHighlight.hidden=false;
 }
 function hideOutputHover(){if(outputHover)outputHover.hidden=true;hoveredPanel=-1;hoverPoint=null}
 function positionOutputHover(x,y){
  window.WorkbenchImageDetail.position(outputHover,x,y);
 }
 function drawDetailZoom(source,hit,wholeFigure=false){
  outputHover.querySelector('img').src=window.WorkbenchImageDetail.draw(source,{
   x:wholeFigure?hit.x:0,y:wholeFigure?hit.y:0,width:wholeFigure?hit.width:source.naturalWidth,
   height:wholeFigure?hit.height:source.naturalHeight,u:hit.localX/hit.width,v:hit.localY/hit.height});
 }
 function showOutputHover(event){
  highlightPanel(event);
  if(!hoverEnabled||dragState?.dragging){hideOutputHover();return}
  const hit=previewPanelHit(event),slot=hit&&recipe.slots[hit.index];
  if(!slot?.path){hideOutputHover();return}
  const image=event.currentTarget;
  hoverPoint={hit,x:event.clientX,y:event.clientY};
  const key=`${renderVersion}:${hit.index}`,detail=detailCache.get(key);
  drawDetailZoom(detail||image,hit,!detail);
  outputHover.querySelector('span').textContent=`Panel ${hit.index+1} · 5× detail · ${slot.label||slot.name}`;
  hoveredPanel=hit.index;hoveredSource=image.src;
  if(!detail&&hit.width<1600&&!detailPending.has(key)){
   const request=api('figures/panel',{slot,aspect:recipe.aspect,metadata_overlay:recipe.metadata_overlay,
    recipe,width:1600}).then(result=>new Promise((resolve,reject)=>{
     const full=new Image();full.onload=()=>resolve(full);full.onerror=reject;full.src=result.image;
    })).then(full=>{if(key.startsWith(renderVersion+':')){
      detailCache.set(key,full);if(detailCache.size>8)detailCache.delete(detailCache.keys().next().value);
      if(hoverPoint?.hit.index===hit.index&&!outputHover.hidden){
       drawDetailZoom(full,hoverPoint.hit);positionOutputHover(hoverPoint.x,hoverPoint.y)}
     }}).catch(()=>{}).finally(()=>detailPending.delete(key));
   detailPending.set(key,request);
  }
  outputHover.hidden=false;
  positionOutputHover(event.clientX,event.clientY);
 }
 function startOutputDrag(event){
  if(event.button!==0)return;
  const hit=previewPanelHit(event);
  if(!hit||!hasPanel(recipe.slots[hit.index]))return;
  dragState={from:hit.index,x:event.clientX,y:event.clientY,dragging:false};
  try{event.currentTarget.setPointerCapture(event.pointerId)}catch{}
 }
 function moveOutputPointer(event){
  if(!dragState){showOutputHover(event);return}
  if(!dragState.dragging&&Math.hypot(event.clientX-dragState.x,event.clientY-dragState.y)<8)return;
  dragState.dragging=true;hideOutputHover();panelHighlight.hidden=true;
  const hit=previewPanelHit(event);
  if(!hit||hit.index===dragState.from){dropTarget.hidden=true;return}
  const image=event.currentTarget,rect=image.getBoundingClientRect(),scale=rect.width/image.naturalWidth;
  dropTarget.style.left=rect.left+hit.x*scale+'px';dropTarget.style.top=rect.top+hit.y*scale+'px';
  dropTarget.style.width=hit.width*scale+'px';dropTarget.style.height=hit.height*scale+'px';
  dropTarget.textContent=hasPanel(recipe.slots[hit.index])?'Swap panels':'Move panel';
  dropTarget.hidden=false;
 }
 function finishOutputDrag(event){
  if(!dragState)return;
  const previous=dragState;dragState=null;dropTarget.hidden=true;
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  if(!previous.dragging)return;
  suppressOutputClick=true;setTimeout(()=>{suppressOutputClick=false},0);
  const hit=previewPanelHit(event);
  if(!hit||hit.index===previous.from)return;
  swapPanels(previous.from,hit.index);
 }
 async function showOriginal(slot){
  const dialog=$('fig-original-dialog');$('fig-original-title').textContent=`Compare original · ${slot.name}`;
  $('fig-original-note').textContent=`Crop ends at row ${slot.content_height} of ${slot.height}. ${slot.scale_mode==='metadata'?`Recorded scale: ${slot.pixel_size_nm} nm/px`:`Printed bar: ${slot.bar_px||'not found'} px`}${slot.sidecar_bar_px?` (TXT: ${slot.sidecar_bar_px} px)`:''}${slot.scale_nm?` · ${slot.scale_nm>=1000?slot.scale_nm/1000+' µm':slot.scale_nm+' nm'}`:slot.scale_mode==='metadata'?'':' · value needs confirmation'}.`;
  $('fig-original-image').removeAttribute('src');$('fig-panel-image').removeAttribute('src');dialog.showModal();
  try{const [original,panel]=await Promise.all([api('figures/original',{path:slot.path}),api('figures/panel',{slot,aspect:recipe.aspect,metadata_overlay:recipe.metadata_overlay,recipe})]);
   if(!dialog.open)return;$('fig-original-image').src=original.image;$('fig-panel-image').src=panel.image;
  }catch(error){$('fig-original-note').textContent=error.message}
 }
 function figurePreviewWidth(){
  const width=document.querySelector('.fig-preview-content').getBoundingClientRect().width;
  const density=Math.max(1,Math.min(4,window.devicePixelRatio||1));
  return Math.max(320,Math.min(6000,Math.ceil(width*density/64)*64));
 }
 function refreshPreviewSize(){if(figurePreviewWidth()!==requestedPreviewWidth)schedulePreview()}
 function watchPreviewDensity(){
  matchMedia(`(resolution: ${window.devicePixelRatio||1}dppx)`).addEventListener('change',()=>{
   refreshPreviewSize();watchPreviewDensity();
  },{once:true});
 }
 function setFigurePreviewState(state){
  const content=$('fig-preview-content'),image=$('fig-preview'),loading=$('fig-preview-loading');
  content.dataset.state=state;content.setAttribute('aria-busy',String(state==='loading'));
  loading.hidden=state==='ready';loading.querySelector('.fft-spinner').hidden=state!=='loading';
  $('fig-preview-loading-text').textContent=state==='error'?'Preview unavailable.':image.getAttribute('src')?'Updating preview…':'Loading preview…';
  if(state!=='loading')image.hidden=state!=='ready';
 }
 function schedulePreview(){
  clearTimeout(timer);const revision=++renderVersion;detailCache.clear();hideOutputHover();updateExportEstimate();
  previewLayout=null;if(panelHighlight)panelHighlight.hidden=true;
  setFigurePreviewState('loading');status('Updating preview…');
  const width=figurePreviewWidth();requestedPreviewWidth=width;
  timer=setTimeout(async()=>{
   try{
    const value=await api('figures/render',{recipe,width});if(revision!==renderVersion)return;
    const ready=new Image();ready.src=value.image;await ready.decode();if(revision!==renderVersion)return;
    const image=$('fig-preview');image.src=value.image;previewLayout=value.layout;
    setFigurePreviewState('ready');status('Preview updated.');
   }catch(error){if(revision!==renderVersion)return;setFigurePreviewState('error');status(error.message,true)}
  },160);
 }
 function changed(cards=false,saveNamed=true){draft(saveNamed);if(cards)renderCards();else sync();schedulePreview();scheduleEstimate();schedulePanelPreview()}
 function populateProjects(){
  const select=$('fig-project'),remembered=WorkbenchWorkspace.readRaw('tem-figures-scope-v2'),legacy=WorkbenchWorkspace.readRaw('tem-figures-project');
  const previous=select.dataset.populated==='true'?select.value:remembered!==null?remembered:legacy!==null?(legacy||'__custom__'):WorkbenchWorkspace.get('active_project','');
  const choices=WorkbenchProjectTools.projectChoices(config.sources,{customFolder:true});
  select.replaceChildren(...choices.map(option=>new Option(option.label,option.value)));
  select.value=choices.some(option=>option.value===previous)?previous:'';select.dataset.populated='true';
  $('fig-folder-controls').hidden=select.value!=='__custom__';
 }
 function selectedRoot(){
  const project=$('fig-project').value;
  return project==='__custom__'?$('fig-folder').value:project?(config.sources||[]).find(source=>source.id===project)?.path||'':'';
 }
 function sourceSelection(){const project=$('fig-project').value;return project==='__custom__'?{folder:$('fig-folder').value}:{project}}
 function previewError(message){
  for(const prefix of ['fig-','fig-browser-'])$(prefix+'preview-status').textContent=message;
 }
 function showPreviewStatus(job){
  previewJob=job;
  const running=job?.state==='running';
  for(const prefix of ['fig-','fig-browser-']){
   $(prefix+'generate-previews').disabled=!config.sidecar_previews||running||previewStarting||!files.length;
   $(prefix+'cancel-previews').hidden=!running;
   const progress=$(prefix+'preview-progress');progress.hidden=!running;
   progress.max=Math.max(1,job?.total||1);progress.value=job?.processed||0;
   $(prefix+'preview-status').textContent=previewStarting?'Starting DM4 previews…':job?
    `${running?'Creating previews':job.state==='cancelled'?'Previews cancelled':'Previews complete'} · ${job.processed}/${job.total} · ${job.created} saved · ${job.skipped} existing · ${job.failed} failed${job.current?' · '+job.current:''}`:'';
   $(prefix+'preview-status').title=job?.data_root||'';
   $(prefix+'preview-errors').hidden=!job?.errors?.length;$(prefix+'preview-error-list').replaceChildren();
   for(const error of job?.errors||[]){const item=document.createElement('li');item.textContent=error;$(prefix+'preview-error-list').append(item)}
  }
 }
 async function pollPreviews(){
  clearTimeout(previewPoll);
  try{
   const response=await fetch('/api/previews'),job=await response.json();
   if(!response.ok)throw new Error(job?.error||'Could not read preview progress.');
   showPreviewStatus(job);
   if(job?.state==='running'){previewPoll=setTimeout(pollPreviews,800);return}
   await scan();
  }catch(error){previewError(error.message);previewPoll=setTimeout(pollPreviews,3000)}
 }
 async function generatePreviews(){
  if(previewStarting||previewJob?.state==='running')return;
  previewStarting=true;showPreviewStatus(null);
  try{
   const job=await api('figures/previews',sourceSelection());
   previewStarting=false;showPreviewStatus(job);pollPreviews();
  }catch(error){previewStarting=false;showPreviewStatus(null);previewError(error.message)}
 }
 function cachedMetadata(row){return indexRecords[row.path]?.metadata||recipe.slots.find(slot=>slot.path===row.path)?.metadata||{}}
 function formatMetadata(key,entry){
  if(!entry||entry.value==null)return '';
  if(key==='acquisition_date')return String(entry.value);
  const value=Number(entry.value);
  if(key==='magnification')return `${Math.round(value).toLocaleString()}×`;
  if(key==='voltage_kv')return `${value}kV`;
  if(key==='probe')return entry.kind==='number'?`P${value}`:`I=${value}${entry.unit||''}`;
  return `WD ${value}${entry.unit||''}`;
 }
 function refreshFilters(){
  const folder=$('fig-filter-folder'),previousFolder=folder.value,folders=new Set(['.']);
  for(const row of files){const parts=(row.folder||'.').split('/');for(let i=1;i<=parts.length;i++)folders.add(parts.slice(0,i).join('/'))}
  folder.replaceChildren(new Option('All folders',''),...Array.from(folders).sort(naturalCompare).map(value=>new Option(value==='.'?'Top folder':value,value)));
  folder.value=folders.has(previousFolder)?previousFolder:'';
  for(const [id,key] of metadataFilters){
   const select=$(id),previous=select.value,entries=new Map();
   for(const row of files){const entry=cachedMetadata(row)[key];if(entry?.value!=null)entries.set(String(entry.value),formatMetadata(key,entry))}
   const ordered=[...entries].sort((a,b)=>key==='acquisition_date'?b[0].localeCompare(a[0]):Number(a[0])-Number(b[0]));
   select.replaceChildren(new Option('All',''),...ordered.map(([value,label])=>new Option(label,value)));
   select.value=entries.has(previous)?previous:'';
  }
 }
 function indexControls(){
  const active=indexJob?.state==='running';
  for(const prefix of ['fig-','fig-browser-']){
   const folder=prefix==='fig-browser-'?$('fig-filter-folder').value:'';
   $(prefix+'preprocess').textContent=folder?'Preprocess folder':'Preprocess all folders';
   const scope=folder?(folder==='.'?'Top folder':folder):'All folders in the selected source';
   const help=scope+(folder?($('fig-filter-subfolders').checked?' · including subfolders':' · this folder only'):'');
   $(prefix+'preprocess').title=$(prefix+'reprocess-ocr').title=help;
   $(prefix+'preprocess').disabled=$(prefix+'reprocess-ocr').disabled=indexStarting||active||!files.length;
   $(prefix+'preprocess-cancel').hidden=!active;
   $(prefix+'ocr-workers').disabled=indexStarting||active;
  }
 }
 function indexMessage(message){
  for(const prefix of ['fig-','fig-browser-'])$(prefix+'preprocess-status').textContent=message;
 }
 async function startPreprocess(force=false,browser=false){
  if(indexStarting||indexJob?.state==='running')return;
  const selection={...sourceSelection(),folder_filter:browser?$('fig-filter-folder').value:'',
   include_subfolders:browser?$('fig-filter-subfolders').checked:true};
  indexStarting=true;indexControls();indexMessage('Starting metadata preprocessing…');
  try{
   const result=await api('figures/index/start',{...selection,force,workers:Number($('fig-ocr-workers').value)});
   indexStarting=false;showIndexStatus(result);refreshIndex();
  }catch(error){indexStarting=false;indexControls();indexMessage(error.message)}
 }
 function showIndexStatus(result){
  indexRecords=result.records||indexRecords;
  indexJob=result;
  const active=result.state==='running';
  if(result.state==='complete'){
   let refreshed=false;
   for(const slot of recipe.slots){
    const record=slot.path&&indexRecords[slot.path];
    if(!record||record.sha256!==slot.sha256||record.ocr_error)continue;
    const manual=Object.fromEntries(Object.entries(slot.metadata||{}).filter(([,entry])=>entry?.source==='Manual'));
    const metadata={...record.metadata,...manual};
    if(slot.footer_ocr_text===record.footer_ocr_text&&slot.footer_ocr_raw_text===record.footer_ocr_raw_text&&
       slot.ocr_status===record.ocr_status&&slot.ocr_error===record.ocr_error&&
       JSON.stringify(slot.metadata)===JSON.stringify(metadata))continue;
    slot.metadata=metadata;slot.metadata_sidecar=record.metadata_sidecar;
    slot.footer_ocr_text=record.footer_ocr_text;slot.footer_ocr_raw_text=record.footer_ocr_raw_text;
    slot.scale_ocr_text=record.scale_ocr_text;slot.ocr_available=record.ocr_available;
    slot.ocr_status=record.ocr_status;slot.ocr_error=record.ocr_error;refreshed=true;
   }
   if(refreshed)changed(true,false);
  }
  if(!active){refreshFilters();if($('fig-browser-dialog').open)renderBrowser()}
  indexControls();
  let message;
  if(active)message=`${result.force?'Reprocessing metadata':'Preprocessing'} ${result.done}/${result.total||'…'} · ${result.workers} workers · ${result.current||'scanning files'}`;
  else if(result.state==='complete'||result.state==='cancelled')message=`${result.state==='complete'?'Processed':'Stopped after'} ${result.done} images · ${result.reused} reused · ${result.failed} failed`;
  else if(result.state==='error')message=`Preprocessing failed: ${result.errors?.at(-1)||'unknown error'}`;
  else message=`${Object.keys(indexRecords).length} images indexed`;
  indexMessage(message);
  for(const prefix of ['fig-','fig-browser-']){
   const progress=$(prefix+'preprocess-progress');
   progress.hidden=!active&&result.state==='idle';progress.max=Math.max(1,result.total||1);progress.value=result.done||0;
   $(prefix+'preprocess-status').title=[result.index_path,...(result.errors||[])].filter(Boolean).join('\n');
  }
  $('fig-browser-preprocess-errors').hidden=!result.errors?.length;$('fig-browser-preprocess-error-list').replaceChildren();
  for(const error of result.errors||[]){const item=document.createElement('li');item.textContent=error;$('fig-browser-preprocess-error-list').append(item)}
 }
 async function refreshIndex(){
  clearTimeout(indexPoll);
  const selection=sourceSelection(),scope=JSON.stringify(selection);
  try{
   const result=await api('figures/index/status',selection);if(scope!==JSON.stringify(sourceSelection()))return;showIndexStatus(result);
   if(result.state==='running')indexPoll=setTimeout(refreshIndex,750);
  }catch(error){indexMessage(error.message)}
 }
 function previewUrl(row){const path=row.thumbnail_path||(browserFileType(row)==='dm4'?null:row.path);return path?'/api/figures/thumbnail?path='+encodeURIComponent(path):null}
 function hideHover(){clearTimeout(hoverTimer);$('fig-browser-hover').hidden=true}
 function positionHover(x,y){
  const host=$('fig-browser-hover'),box=host.getBoundingClientRect(),gap=16;
  let left=x+gap;if(left+box.width>innerWidth-8)left=x-box.width-gap;
  host.style.left=Math.max(8,Math.min(left,innerWidth-box.width-8))+'px';
  host.style.top=Math.max(8,Math.min(y+gap,innerHeight-box.height-8))+'px';
 }
 function showHover(row,x,y){
  hideHover();if(!previewUrl(row))return;hoverTimer=setTimeout(()=>{
   const host=$('fig-browser-hover'),img=$('fig-browser-hover-image');
   $('fig-browser-hover-name').textContent=row.name;img.src=previewUrl(row);
   host.hidden=false;positionHover(x,y);img.onload=()=>positionHover(x,y);
  },180);
 }
 function refreshBrowserSize(fromInput=false){
  const input=$('fig-browser-size'),output=$('fig-browser-size-value'),host=$('fig-browser-list');
  const style=getComputedStyle(host),width=host.clientWidth-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0);
  if(width<=0)return;
  const gap=parseFloat(style.columnGap)||12,extra=18;
  const minimum=Math.max(1,Math.ceil((width+gap)/(240+extra+gap)));
  const maximum=Math.max(minimum,Math.floor((width+gap)/(80+extra+gap)));
  const choices=Array.from({length:maximum-minimum+1},(_,index)=>{
   const columns=minimum+index;return {columns,size:Math.max(1,Math.floor((width-gap*(columns-1))/columns)-extra)};
  });
  const chosen=fromInput?choices.find(choice=>choice.columns===maximum-Number(input.value))||choices[0]
   :choices.reduce((best,choice)=>Math.abs(choice.size-browserPreferred)<Math.abs(best.size-browserPreferred)?choice:best,choices[0]);
  input.min='0';input.max=String(maximum-minimum);input.step='1';input.value=String(maximum-chosen.columns);
  host.style.setProperty('--preview-size',chosen.size+'px');output.textContent=`${chosen.size} px · ${chosen.columns}/row`;
  input.setAttribute('aria-valuetext',`${chosen.size} pixel previews, ${chosen.columns} images per row`);
  if(fromInput){browserPreferred=chosen.size;WorkbenchWorkspace.writeRaw('tem-figures-preview-size',String(browserPreferred))}
 }
 function naturalCompare(a,b){return a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'})}
 function browserFileType(row){
  const extension=(row.extension||row.name.match(/\.[^.]+$/)?.[0]||'').replace(/^\./,'').toLowerCase();
  return ['tif','tiff'].includes(extension)?'tiff':['jpg','jpeg'].includes(extension)?'jpeg':extension;
 }
 function matchingBrowserFiles(){
  const terms=$('fig-browser-search').value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const type=$('fig-filter-type').value,folder=$('fig-filter-folder').value,subfolders=$('fig-filter-subfolders').checked;
  const visible=files.filter(row=>{
   const text=(row.name+' '+(row.relative_path||row.folder||'')).toLocaleLowerCase();
   if(!terms.every(term=>text.includes(term)))return false;
   if(type&&browserFileType(row)!==type)return false;
   const parent=row.folder||'.';
   if(folder&&parent!==folder&&!(subfolders&&(folder==='.'||parent.startsWith(folder+'/'))))return false;
   const sidecar=$('fig-filter-sidecar').value;
   if(sidecar&&row.has_sidecar!==(sidecar==='yes'))return false;
   const metadata=cachedMetadata(row);
   return metadataFilters.every(([id,key])=>!$(id).value||String(metadata[key]?.value)===$(id).value);
  });
  const order=$('fig-browser-sort').value;
  return visible.sort((a,b)=>{
   if(order==='date'){
    const delta=String(cachedMetadata(b).acquisition_date?.value||'').localeCompare(String(cachedMetadata(a).acquisition_date?.value||''));
    if(delta)return delta;
   }
   if(order==='type'){const delta=naturalCompare(browserFileType(a),browserFileType(b));if(delta)return delta}
   if(order==='folder'){const delta=naturalCompare(a.folder||'.',b.folder||'.');if(delta)return delta}
   return naturalCompare(a.name,b.name)||naturalCompare(a.path,b.path);
  });
 }
 function saveBrowserSettings(){
  WorkbenchWorkspace.writeRaw('tem-figures-browser-settings',JSON.stringify({type:$('fig-filter-type').value,sort:$('fig-browser-sort').value,subfolders:$('fig-filter-subfolders').checked}));
 }
 function resetBrowserFilters(){
  $('fig-browser-search').value='';
  for(const id of ['fig-filter-type','fig-filter-folder','fig-filter-sidecar',...metadataFilters.map(([id])=>id)])$(id).value='';
  $('fig-filter-subfolders').checked=true;$('fig-browser-sort').value='folder';saveBrowserSettings();renderBrowser();
 }
 function renderBrowser(){
  hideHover();
  indexControls();
  const host=$('fig-browser-list');host.replaceChildren();
  const visible=matchingBrowserFiles();
  $('fig-browser-count').textContent=`${visible.length} of ${files.length} images`;
  for(const row of visible){
   const native=browserFileType(row)==='dm4';
   const tile=WorkbenchImageBrowser.createTile(row,{
    label:`Use ${row.name} in panel ${selectedPanel+1} · ${native?'Embedded DM4 metadata':row.has_sidecar?'TXT sidecar available':'no TXT sidecar'}`,
    metadata:(['magnification','voltage_kv','probe','working_distance','acquisition_date'].map(key=>formatMetadata(key,cachedMetadata(row)[key])).filter(Boolean).join(' · ')||(indexRecords[row.path]?(native?'No acquisition tags recorded':'No acquisition metadata'):'Run Preprocess folder'))
   });
   tile.onmouseenter=event=>showHover(row,event.clientX,event.clientY);
   tile.onmousemove=event=>{if(!$('fig-browser-hover').hidden)positionHover(event.clientX,event.clientY)};
   tile.onmouseleave=hideHover;
   tile.onfocus=()=>{const rect=tile.getBoundingClientRect();showHover(row,rect.right,rect.top)};
   tile.onblur=hideHover;
   tile.onclick=async()=>{hideHover();if(await add(row.path))$('fig-browser-dialog').close()};host.append(tile);
  }
  if(!visible.length){const empty=document.createElement('p');empty.className='hint';empty.textContent='No matching images. Try Reset filters or Rescan images.';host.append(empty)}
  refreshBrowserSize();
 }
 function openImageBrowser(){
  $('fig-browser-title').textContent=`Choose image for panel ${selectedPanel+1}`;
  refreshFilters();
  renderBrowser();$('fig-browser-dialog').showModal();refreshBrowserSize();$('fig-browser-search').focus();
 }
 async function scan(){
  const version=++scanVersion,selection=sourceSelection();
  $('fig-folder-status').textContent=$('fig-browser-scan-status').textContent='Scanning…';
  $('fig-dm4-status').textContent='';
  files=[];sync();
  indexControls();
  try{
   const result=await api('figures/list',selection);if(version!==scanVersion)return;
   const known=new Map();for(const row of config.files||[])for(const path of row.locations||[row.path])known.set(path,row);
   files=result.images.map(row=>({...row,image_kind:known.get(row.path)?.image_kind}));
   if(browserRoot!==result.folder){$('fig-filter-folder').value='';browserRoot=result.folder;indexRecords={}}
   if(Object.hasOwn(selection,'folder')){$('fig-folder').value=result.folder;WorkbenchWorkspace.writeRaw('tem-figures-folder',result.folder)}
   refreshFilters();if($('fig-browser-dialog').open)renderBrowser();
   sync();$('fig-folder-status').textContent=$('fig-browser-scan-status').textContent=`${files.length} images · DM4, TIFF, PNG, JPEG`;
   $('fig-dm4-status').textContent=result.dm4_count?`${result.dm4_count} DM4 files · ${result.dm4_missing_previews} missing PNG previews`:'';
   showPreviewStatus(previewJob);
   await refreshIndex();
  }catch(error){if(version!==scanVersion)return;$('fig-folder-status').textContent=$('fig-browser-scan-status').textContent=error.message;if($('fig-browser-dialog').open)renderBrowser()}
  if(version===scanVersion){await reconnectSources();refreshLegacySlots()}
 }
 async function add(path){
  if(!path||selectedPanel<0||!recipe.slots[selectedPanel])return;
  const index=selectedPanel,target=recipe,previous=recipe.slots[index];
  try{status('Reading image and scale bar…');const info=await api('figures/inspect',{path});
   if(recipe!==target||recipe.slots[index]!==previous)return false;
   // Selecting an unchanged source at a new path reconnects the existing panel.
   // Different source pixels start a new panel; their annotations cannot be reused.
   const sameSource=Boolean(previous.sha256)&&previous.sha256===info.sha256;
   const slot=sameSource?{...previous,path:info.path,name:info.name,metadata_sidecar:info.metadata_sidecar,analysis:info.analysis}
    :{...info,label:info.name.replace(/\.[^.]+$/,''),zoom:1,center_x:.5,center_y:.5,
      ...Object.fromEntries(['row_span','column_span','fit','tone_group'].filter(key=>Object.hasOwn(previous,key)).map(key=>[key,previous[key]]))};
   slot.source_project=WorkbenchWorkspace.projectForPath(path)||null;
   recipe.slots[index]=slot;selectedPanel=index;
   changed(true);return true;
  }catch(error){status(error.message,true);return false}
 }
 function loadRecipe(next){recipe=normaliseRecipe(next);selectedPanel=0;renderCards();draft();schedulePreview();scheduleEstimate();reconnectSources().then(()=>refreshLegacySlots())}
 async function refreshLegacySlots(){
  const current=recipe,pending=current.slots.filter(slot=>slot.path&&Number(slot.inspection_version||0)<10);
  if(!pending.length)return;
  status(`Reading footer metadata for ${pending.length} images…`);
  let updated=false;
  for(const slot of pending){
   try{
    const info=await api('figures/inspect',{path:slot.path});
    if(recipe!==current)return;
    if(!current.slots.includes(slot)||Number(slot.inspection_version||0)>=10)continue;
    if(info.sha256!==slot.sha256||info.ocr_error)continue;
    const manual=Object.fromEntries(Object.entries(slot.metadata||{}).filter(([,entry])=>entry?.source==='Manual'));
    slot.metadata={...info.metadata,...manual};slot.metadata_sidecar=info.metadata_sidecar;
    slot.footer_ocr_text=info.footer_ocr_text;slot.footer_ocr_raw_text=info.footer_ocr_raw_text;
    slot.scale_ocr_text=info.scale_ocr_text;slot.ocr_available=info.ocr_available;
    slot.ocr_status=info.ocr_status;slot.ocr_error=info.ocr_error;
    if(!slot.footer_detected&&slot.content_height===slot.height&&info.footer_detected){
     slot.content_height=info.content_height;slot.footer_detected=true;
     if(slot.bar_px==null||slot.bar_px===slot.bar?.w)slot.bar_px=info.bar_px;
     slot.bar=info.bar;
     if(slot.scale_source!=='Manual'){slot.scale_nm=info.scale_nm;slot.scale_source=info.scale_source;slot.scale_mode=info.scale_mode}
    }else if(/sidecar/i.test(slot.scale_source||'')){
     slot.scale_nm=info.scale_nm;slot.scale_source=info.scale_source;
    }
    slot.detected_content_height=info.content_height;slot.content_height_source=info.content_height_source;
    slot.pixel_size_nm=info.pixel_size_nm;slot.pixel_size_source=info.pixel_size_source;
    if(info.pixel_size_nm&&slot.scale_source!=='Manual')slot.scale_mode='metadata';
    slot.inspection_version=info.inspection_version;updated=true;
   }catch(error){status(error.message,true)}
  }
  if(updated&&recipe===current)changed(true,false);
 }
 function transposeLayout(){
  const {rows,columns,slots}=recipe;
  recipe.slots=Array.from({length:rows*columns},(_,index)=>{const slot=slots[(index%rows)*columns+Math.floor(index/rows)]||{};
   if(slot.row_span!==undefined||slot.column_span!==undefined)return {...slot,row_span:slot.column_span??1,column_span:slot.row_span??1};return slot});
  selectedPanel=(selectedPanel%columns)*rows+Math.floor(selectedPanel/columns);
  recipe.rows=columns;recipe.columns=rows;recipe.transposed=!recipe.transposed;changed(true);
 }
 function changeLayout(){
  const rows=Number($('fig-rows').value),columns=Number($('fig-columns').value),total=rows*columns;
  if(!Number.isSafeInteger(rows)||!Number.isSafeInteger(columns)||rows<1||columns<1||!Number.isSafeInteger(total)){
   status('Use positive whole numbers for rows and columns.',true);sync();return;
  }
  if(recipe.slots.slice(total).some(hasPanel)){
   status('Clear or move panels outside the new layout first.',true);sync();return;
  }
  const slots=recipe.slots.slice(0,total);while(slots.length<total)slots.push({});
  try{gridPanels({...recipe,rows,columns,slots})}catch(error){status(error.message,true);sync();return}
  recipe.rows=rows;recipe.columns=columns;recipe.transposed=false;recipe.slots=slots;
  for(let index=0;index<total;index++)recipe.slots[index]??={};
  selectedPanel=Math.min(selectedPanel,total-1);changed(true);
 }
 async function start(){
  try{
   config=await (await fetch('/api/config')).json();if(!config.token)throw new Error(config.error||'Could not connect to Workbench.');
   await WorkbenchWorkspace.configure(config);$('fig-version').textContent=config.app_version==='development'?'Development':'v'+config.app_version;
   folderBrowser=WorkbenchProjectTools.browser(api);
   projectSettings=WorkbenchProjectTools.sources({api,getConfig:()=>config,chooseFolder:target=>folderBrowser.choose(target),browseFolder:options=>folderBrowser.open(options),
    onRename:async data=>{config={...config,...data};populateProjects();scan()},
    onSave:async data=>{config={...config,...data};populateProjects();projectSettings.render();scan()}});
   saved=parse(WorkbenchWorkspace.readRaw('tem-figures-saved-v1'),{});
   const storedTags=parse(WorkbenchWorkspace.readRaw('tem-figures-tags-v1'),[]);
   tagRows=Array.isArray(storedTags)?storedTags.filter(row=>row&&typeof row.label==='string')
    .slice(0,500).map(row=>({label:row.label,colour:typeof row.colour==='string'?row.colour:''})):[];
   if(!tagRows.length)tagRows=[{label:'',colour:''}];
   browserPreferred=Math.max(80,Math.min(240,Number(WorkbenchWorkspace.readRaw('tem-figures-preview-size'))||160));
   const browserSettings=parse(WorkbenchWorkspace.readRaw('tem-figures-browser-settings'),{});
   $('fig-filter-type').value=browserSettings.type==='dm4-preview'?'dm4':['tiff','png','jpeg','dm4'].includes(browserSettings.type)?browserSettings.type:'';
   $('fig-browser-sort').value=['name','type','date'].includes(browserSettings.sort)?browserSettings.sort:'folder';
   $('fig-filter-subfolders').checked=browserSettings.subfolders!==false;
   hoverEnabled=WorkbenchWorkspace.readRaw('tem-figures-hover-detail')!=='off';
   const savedWorkers=Number(WorkbenchWorkspace.readRaw('tem-figures-ocr-workers'));
   for(const id of ['fig-ocr-workers','fig-browser-ocr-workers']){
    $(id).value=String(Number.isInteger(savedWorkers)&&savedWorkers>0?savedWorkers:4);
    $(id).onchange=()=>{
     const value=Number($(id).value),count=Number.isInteger(value)&&value>0?value:4;
     $('fig-ocr-workers').value=$('fig-browser-ocr-workers').value=String(count);
     WorkbenchWorkspace.writeRaw('tem-figures-ocr-workers',String(count));
    };
   }
   currentId=WorkbenchWorkspace.readRaw('tem-figures-current-v1')||'';if(!saved[currentId])currentId='';
   recipe=normaliseRecipe(parse(WorkbenchWorkspace.readRaw('tem-figures-draft-v1'),blank()));
   $('fig-folder').value=WorkbenchWorkspace.readRaw('tem-figures-folder')||config.sources?.[0]?.path||config.data_root||'';
   populateProjects();projectSettings.render();
   chooseSaved();renderCards();schedulePreview();scheduleEstimate();
   $('fig-browse').onclick=()=>folderBrowser.open({path:$('fig-folder').value,title:'Choose image folder',onSelect:path=>{$('fig-folder').value=path;scan()}});$('fig-scan').onclick=$('fig-browser-scan').onclick=scan;
   $('fig-reconnect').onclick=()=>folderBrowser.open({path:selectedRoot(),title:'Find moved figure sources',onSelect:path=>reconnectSources(path)});
   $('fig-project').onchange=()=>{const value=$('fig-project').value;WorkbenchWorkspace.writeRaw('tem-figures-scope-v2',value);if(value!=='__custom__')WorkbenchWorkspace.set('active_project',value);$('fig-folder-controls').hidden=value!=='__custom__';scan()};
   $('fig-project-settings').onclick=()=>WorkbenchProjectTools.showSources($('fig-project-dialog'));
   $('fig-project-close').onclick=()=>$('fig-project-dialog').close();
   $('fig-open-browser').onclick=openImageBrowser;
   $('fig-add-placeholder').onclick=()=>addPlaceholder();
   $('fig-generate-previews').onclick=$('fig-browser-generate-previews').onclick=generatePreviews;
   $('fig-cancel-previews').onclick=$('fig-browser-cancel-previews').onclick=async()=>{try{showPreviewStatus(await api('previews/cancel',{}));pollPreviews()}
    catch(error){previewError(error.message)}};
   showPreviewStatus(config.preview_job);if(config.preview_job?.state==='running')pollPreviews();
   $('fig-preprocess').onclick=()=>startPreprocess();
   $('fig-browser-preprocess').onclick=()=>startPreprocess(false,true);
   $('fig-reprocess-ocr').onclick=()=>startPreprocess(true);
   $('fig-browser-reprocess-ocr').onclick=()=>startPreprocess(true,true);
   $('fig-preprocess-cancel').onclick=$('fig-browser-preprocess-cancel').onclick=async()=>{try{await api('figures/index/cancel',{});refreshIndex()}
    catch(error){indexMessage(error.message)}};
   $('fig-browser-close').onclick=()=>{$('fig-browser-dialog').close();hideHover()};
   $('fig-browser-dialog').onclose=hideHover;
   $('fig-browser-search').oninput=renderBrowser;
   $('fig-browser-size').oninput=()=>refreshBrowserSize(true);
   for(const id of ['fig-filter-type','fig-filter-folder','fig-filter-subfolders','fig-browser-sort','fig-filter-sidecar',...metadataFilters.map(([id])=>id)])$(id).onchange=()=>{saveBrowserSettings();renderBrowser()};
   $('fig-filter-reset').onclick=resetBrowserFilters;
   new ResizeObserver(()=>{if($('fig-browser-dialog').open)refreshBrowserSize()}).observe($('fig-browser-list'));
   new ResizeObserver(refreshPreviewSize).observe(document.querySelector('.fig-preview-content'));
   window.addEventListener('resize',()=>{refreshPreviewSize();fitPanelPreview();schedulePanelPreview()});watchPreviewDensity();
   $('fig-slot-close').onclick=()=>$('fig-slot-dialog').close();
   $('fig-slot-dialog').addEventListener('close',()=>closeInlineCrop?.(false));
   for(const button of document.querySelectorAll('.fig-section-tabs button'))button.onclick=()=>{
    if(button.dataset.section!=='preview')closeInlineCrop?.();
    setPanelSection($('fig-slot-dialog'),button.dataset.section);
    fitPanelPreview();schedulePanelPreview();
   };
   $('fig-original-close').onclick=()=>$('fig-original-dialog').close();
   $('fig-original-size').oninput=()=>{$('fig-original-image').style.width=$('fig-original-size').value+'%'};
   $('fig-folder').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();scan()}};
   outputHover=document.createElement('aside');outputHover.id='fig-output-hover';outputHover.hidden=true;
   outputHover.setAttribute('aria-hidden','true');outputHover.append(document.createElement('img'),document.createElement('span'));
   document.body.append(outputHover);
   dropTarget=document.createElement('div');dropTarget.id='fig-drop-target';dropTarget.hidden=true;
   dropTarget.setAttribute('aria-hidden','true');document.body.append(dropTarget);
   panelHighlight=$('fig-panel-highlight');
   $('fig-preview').draggable=false;
   $('fig-preview').onclick=event=>{if(suppressOutputClick){suppressOutputClick=false;return}
    const hit=previewPanelHit(event);if(hit)openSlot(hit.index)};
   $('fig-preview').onpointerdown=startOutputDrag;$('fig-preview').onpointermove=moveOutputPointer;
   $('fig-preview').onpointerup=finishOutputDrag;
   $('fig-preview').onpointercancel=()=>{dragState=null;dropTarget.hidden=true;panelHighlight.hidden=true};
   $('fig-preview').onmouseleave=()=>{if(!dragState?.dragging)hideOutputHover();panelHighlight.hidden=true};
   $('fig-preview').onkeydown=event=>{if(previewLayout&&(event.key==='Enter'||event.key===' ')){event.preventDefault();openSlot(selectedPanel)}};
   $('fig-name').oninput=()=>{recipe.name=$('fig-name').value;draft(true)};
   $('fig-transpose').onchange=transposeLayout;$('fig-rows').onchange=changeLayout;$('fig-columns').onchange=changeLayout;
   for(const [id,key,transform] of [['fig-aspect','aspect',value=>value==='auto'?'auto':Number(value)],['fig-background','background',String]])$(id).onchange=()=>{recipe[key]=transform($(id).value);changed()};
   $('fig-match-tone').onchange=()=>{recipe.match_tone=$('fig-match-tone').checked;changed()};
   $('fig-crop-on').onclick=()=>{recipe.crop_metadata=true;changed(true)};
   $('fig-crop-off').onclick=()=>{recipe.crop_metadata=false;changed(true)};
   $('fig-scale-bar-overlay').onchange=()=>{recipe.scale_bar_overlay=$('fig-scale-bar-overlay').checked;changed(true)};
   $('fig-scale-left').onclick=()=>{recipe.scale_bar_position='left';changed(true)};
   $('fig-scale-right').onclick=()=>{recipe.scale_bar_position='right';changed(true)};
   $('fig-scale-units-free').onclick=()=>{recipe.scale_unit_mode='free';changed(true)};
   $('fig-scale-units-fixed').onclick=()=>{recipe.scale_unit_mode='fixed';changed(true)};
   $('fig-scale-unit').onchange=()=>{recipe.scale_unit=$('fig-scale-unit').value;changed(true)};
   $('fig-image-padding').onchange=()=>{const value=Number($('fig-image-padding').value);
    if(!$('fig-image-padding').value||!Number.isInteger(value)||value<0||value>200){sync();return}
    recipe.image_padding=value;changed()};
   $('fig-export-scale').oninput=()=>{recipe.export_scale_percent=Number($('fig-export-scale').value);changed()};
   $('fig-export-scale-number').onchange=()=>{const value=Number($('fig-export-scale-number').value);
    if(!$('fig-export-scale-number').value||!Number.isInteger(value)||value<25||value>100){sync();return}
    recipe.export_scale_percent=value;changed()};
   document.querySelector('.fig-export-help').onclick=event=>{
    const help=$('fig-export-help-text');help.hidden=!help.hidden;
    event.currentTarget.setAttribute('aria-expanded',String(!help.hidden));
   };
   $('fig-hover-on').onclick=()=>{hoverEnabled=true;WorkbenchWorkspace.writeRaw('tem-figures-hover-detail','on');sync()};
   $('fig-hover-off').onclick=()=>{hoverEnabled=false;WorkbenchWorkspace.writeRaw('tem-figures-hover-detail','off');hideOutputHover();sync()};
   $('fig-sharpness').oninput=()=>{recipe.sharpness=Number($('fig-sharpness').value);
    const inherited=$('fig-slot-dialog').querySelector('.fig-panel-sharpness input[type=range]:disabled');
    if(inherited){inherited.value=String(recipe.sharpness);
     $('fig-slot-dialog').querySelector('.fig-panel-sharpness output').textContent=recipe.sharpness.toFixed(1)+'×'}
    changed()};
   for(const input of document.querySelectorAll('[data-figure-meta]'))input.onchange=()=>{
    recipe.metadata_overlay=[...document.querySelectorAll('[data-figure-meta]:checked')].map(item=>item.dataset.figureMeta);changed()};
   $('fig-new').onclick=()=>selectFigure('');
   $('fig-saved').onchange=()=>selectFigure($('fig-saved').value);
   $('fig-saved-picker').onclick=()=>openSavedFigures();
   $('fig-save').onclick=async()=>{recipe.name=$('fig-name').value.trim()||'Untitled figure';if(!recipe.slots.some(hasPanel)){const message='Choose an image or create a placeholder before saving.';status(message,true);exportNotice('Save failed',message,'error');return}
    exportNotice('Saving figure…',recipe.name);
    currentId=currentId||crypto.randomUUID();saved[currentId]=structuredClone(recipe);draft(true);chooseSaved();
    if(await WorkbenchWorkspace.flush()===false){const message='Could not save figure to disk. Click Save failed · retry above.';status(message,true);exportNotice('Save failed',message,'error');return}status(`Saved ${recipe.name}.`);exportNotice('✓ Figure saved',recipe.name,'saved')};
   $('fig-delete').onclick=async()=>{if(!currentId)return;delete saved[currentId];currentId='';WorkbenchWorkspace.writeRaw('tem-figures-saved-v1',JSON.stringify(saved));draft();chooseSaved();
    if(await WorkbenchWorkspace.flush()===false){status('Could not save the deletion to disk. Click Save failed · retry above.',true);return}status('Saved figure deleted. Current panels remain open.')};
   $('fig-export').onclick=async()=>{
    const button=$('fig-export');if(button.dataset.exporting==='true')return;
    button.dataset.exporting='true';button.setAttribute('aria-busy','true');sync();
    const snapshot=structuredClone(recipe);status(`Exporting figure at ${snapshot.export_scale_percent}%…`);
    exportNotice('Exporting figure…',`${snapshot.name} · ${snapshot.export_scale_percent}%`);
    try{const result=await api('figures/export',{recipe:snapshot});status('Figure exported.');
     exportNotice('✓ Figure exported · '+fileSize(result.size_bytes),`${result.png}\n${result.recipe}`,'saved')}
    catch(error){status(error.message,true);exportNotice('Export failed',error.message,'error')}
    finally{delete button.dataset.exporting;button.setAttribute('aria-busy','false');sync()}
   };
   $('fig-tag-open').onclick=()=>{renderTags();$('fig-tags-dialog').showModal()};
   $('fig-tags-close').onclick=()=>$('fig-tags-dialog').close();
   $('fig-tags-add').onclick=()=>{if(tagRows.length>=500){tagError('At most 500 tags can be exported together.');return}
    tagRows.push({label:'',colour:''});saveTags();renderTags();$('fig-tags-list').lastElementChild?.querySelector('input')?.focus()};
   $('fig-tags-from-figure').onclick=()=>addTagSet(recipe.slots.filter(slot=>slot.path).map(slot=>({
    label:String(slot.label||slot.name||'').replace(/\.[^.]+$/,''),colour:normaliseHex(slot.label_colour)||''})));
   $('fig-tags-from-project').onclick=()=>addTagSet(projectTags());
   $('fig-tags-export').onclick=async()=>{
    validateTags();if($('fig-tags-export').disabled)return;
    const button=$('fig-tags-export');button.dataset.exporting='true';button.disabled=true;button.setAttribute('aria-busy','true');tagError('Exporting tags…',false);
    exportNotice('Exporting label tags…',`${tagRows.length} transparent PNGs`);
    try{const sourcePath=files[0]?.path||recipe.slots.find(slot=>slot.path)?.path;
     const result=await api('figures/tags/export',{tags:tagRows.map(row=>({label:row.label.trim(),
      colour:normaliseHex(row.colour)})),recipe,source_path:sourcePath});
     tagError(`Saved ${result.files.length} tags.`,false);exportNotice(`✓ ${result.files.length} label tags exported`,result.folder,'saved')}
    catch(error){tagError(error.message);exportNotice('Tag export failed',error.message,'error')}
    finally{delete button.dataset.exporting;button.setAttribute('aria-busy','false');button.disabled=false}
   };
   scan();
  }catch(error){setFigurePreviewState('error');status(error.message,true)}
 }
 document.addEventListener('DOMContentLoaded',start);
})();
