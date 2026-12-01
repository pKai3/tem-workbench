/* Compact per-image recipes live in the existing disk-backed workspace store. */
const MapExportState=(()=>{
 const cache=new Map(),listeners=new Set();let timer=null,revision=0,status='Settings saved',failed=false;
 const storageKey=key=>'tem-map-export-image-v1:'+encodeURIComponent(key);
 const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
 function validInset(item){
  return object(item)&&Number.isInteger(item.id)&&item.id>0&&typeof item.name==='string'&&object(item.roi)&&['x','y','w','h'].every(k=>Number.isFinite(item.roi[k]))&&item.roi.w>0&&item.roi.h>0&&object(item.settings)&&['x','y','size'].every(k=>Number.isFinite(item[k]))&&['square','circle'].includes(item.shape)&&object(item.display)&&object(item.display.values)&&['chosenFits','hiddenLinked'].every(k=>Array.isArray(item.display[k]))&&['colours','fitColours','variantColours'].every(k=>object(item.display[k]));
 }
 function read(key){
  if(!key)return {version:1,insets:[]};
  if(!cache.has(key)){
   const name=storageKey(key),workspace=globalThis.window?.WorkbenchWorkspace,raw=workspace?.get('preference:'+name);
   const value=raw!=null?JSON.parse(raw):typeof readPreference==='function'?readPreference(name,null):null;
   if(value&&(value.version!==1||value.source!==key||!Array.isArray(value.insets)||value.insets.length>8||!value.insets.every(validInset)||new Set(value.insets.map(i=>i.id)).size!==value.insets.length))throw new Error('Saved map export configuration is not supported. Existing settings were kept.');
   cache.set(key,value||{version:1,source:key,insets:[]});
  }
  return structuredClone(cache.get(key));
 }
 function notify(text,error=false){status=text;failed=error;for(const listener of listeners)listener(status,failed)}
 async function flush(){
  clearTimeout(timer);const turn=revision;
  try{if(await globalThis.window?.WorkbenchWorkspace?.flush()===false)throw new Error('Could not save export settings to disk.');if(turn===revision)notify('Settings saved');return true}
  catch(error){notify(error.message+' Retry saving.',true);return false}
 }
 function patch(key,changes){
  if(!key)return;
  const before=read(key),next={...before,...structuredClone(changes)};
  if(JSON.stringify(before)===JSON.stringify(next))return;
  writePreference(storageKey(key),next);cache.set(key,next);++revision;notify('Saving settings…');clearTimeout(timer);timer=setTimeout(flush,350);
 }
 // Fit indexes and colour slots are result-local. Bind them to the fitted
 // geometry so reordered/new candidates cannot silently inherit saved choices.
 function fingerprint(model){
  if(!model)return '';
  return JSON.stringify([model.phase,model.zone_3index,(model.predicted_nodes||[]).map(n=>[n.hkl,n.q.map(v=>Number(v.toFixed(6)))]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]);
 }
 function identities(data){
  const ids={};
  for(const [i,model]of (data.models||[]).entries())ids['phase-'+i]=fingerprint(model);
  for(const phase of new Set((data.models||[]).map(m=>m.phase)))
   (data.models||[]).filter(m=>m.phase===phase).sort(compareRank).forEach((m,i)=>ids['orientation:'+phase+':'+(i+1)]=fingerprint(m));
  for(const component of data.beta_omega?.components||[]){const id=fingerprint(component.vector_model||{phase:component.id==='beta'?'BCC':'OMEGA',predicted_nodes:component.predicted_nodes});ids['linked-'+component.id]=id;ids['variant:'+component.id]=id}
  for(const key of ['primary_lattice','secondary_lattice'])if(data.periodicity?.[key])ids[key]=fingerprint(data.periodicity[key]);
  return ids;
 }
 function bindings(item){
  if(!item.fft)return item.bindings||{};
  const all=identities(item.fft.data),d=item.display,keys=[...d.chosenFits,...Object.keys(d.fitColours).map(k=>'orientation:'+k),...Object.keys(d.variantColours).map(k=>'variant:'+k),...d.hiddenLinked.map(k=>'linked-'+k)];
  return Object.fromEntries(keys.filter(k=>all[k]).map(k=>[k,all[k]]));
 }
 function restoreDisplay(data,display,saved){
  if(!saved)return structuredClone(display);
  const next=structuredClone(display),available=identities(data);
  const find=key=>{if(!saved[key])return null;const group=key.startsWith('phase-')?'phase-':key.startsWith('linked-')?'linked-':key.startsWith('orientation:')?'orientation:':key.startsWith('variant:')?'variant:':key;return Object.keys(available).find(k=>k.startsWith(group)&&available[k]===saved[key])};
  next.chosenFits=(display.chosenFits||[]).map(key=>{const restored=find(key);if(!restored)throw new Error('A saved fit is no longer available. Edit this region to choose its overlays again.');return restored});
  next.hiddenLinked=(display.hiddenLinked||[]).map(key=>saved['linked-'+key]?find('linked-'+key)?.slice(7):key).filter(Boolean);
  for(const [field,prefix]of [['fitColours','orientation:'],['variantColours','variant:']]){
   const colours=Object.entries(display[field]||{});next[field]=Object.fromEntries(colours.filter(([key])=>!saved[prefix+key]));
   for(const [key,colour]of colours){const restored=find(prefix+key);if(restored)next[field][restored.slice(prefix.length)]=colour}
  }
  return next;
 }
 function recipe(item){
  const fields=['id','label','name','savedId','roi','settings','points','extent','x','y','size','shape','colour','connectors','display'];
  return {...structuredClone(Object.fromEntries(fields.filter(k=>item[k]!==undefined).map(k=>[k,item[k]]))),bindings:bindings(item)};
 }
 return {read,patch,flush,report:message=>notify(message,true),recipe,restoreDisplay,fingerprint,subscribe(listener){listeners.add(listener);listener(status,failed);return()=>listeners.delete(listener)}};
})();

/* Independent display state; both viewers call the same spectrum drawing helpers. */
const MapFftDisplay=(()=>{
 const fields=[['overlay','Pattern overlay'],['peak-marker','Measured peaks'],['show-peak-numbers','Peak numbers'],['hcp-notation','Hexagonal notation'],['hcp-marker','HCP predictions'],['bcc-marker','BCC predictions'],['fcc-marker','FCC predictions'],['ort-marker','ORT predictions'],['omega-marker','ω predictions'],['omega-color-by','Colour by'],['primary-geometry-marker','Primary geometry'],['secondary-geometry-marker','Secondary geometry'],['weak-marker','Weak detections'],['show-forbidden','Forbidden-position hits'],['double-diffraction-marker','Double diffraction'],['reflection-vectors','Vector overlay'],['vector-info','Vector info'],['contrast','Background'],['palette','Intensity'],['fft-curve','FFT brightness'],['fft-white','White point, %']];
 function defaults(current=false){
  const values=Object.fromEntries(fields.map(([id])=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value]));
  if(!current&&values.overlay==='custom')values.overlay='all';
  return {values,visible:spectrumOverlaysVisible(),processed:showDetectorSignal,showBand:true,colours:{...phaseColors},fitColours:{...fitVariantColors},variantColours:{...omegaVariantColors},chosenFits:current?[...chosenFits]:[],hiddenLinked:current?[...betaOmegaHidden]:[],fittingAngles:{...fittingHandleAngles}};
 }
 function viewFor(data,display){return {data,control:id=>({value:display.values[id],checked:display.values[id]===true}),phases:analysisPhases(data.settings),colours:display.colours,fitColours:display.fitColours,variantColours:display.variantColours,chosenFits:new Set(display.chosenFits),hiddenLinked:new Set(display.hiddenLinked),fittingAngles:display.fittingAngles,showBand:display.showBand,processed:display.processed}}
 async function render(fft,display){
  const data=fft.data,ex=data.spectrum.extent,view=viewFor(data,display),svg=el('svg',{xmlns:NS,width:1000,height:974,viewBox:'-28 -12 464 452','font-family':'Arial, sans-serif'}),overlay=el('g',{}),axes=el('g',{});
  Object.assign(view,{overlay,axes,processed:display.processed&&!!fft.detector});
  svg.append(el('rect',{x:-28,y:-12,width:464,height:452,fill:'#05090e'}),el('image',{x:0,y:0,width:420,height:420,preserveAspectRatio:'none',href:colourSpectrum(view.processed?fft.detector:fft.raw,'real_space',view)}),overlay,axes);
  // Vector labels measure attached SVG text. This host never touches the main plot.
  svg.style.cssText='position:fixed;left:-10000px;top:0;pointer-events:none;opacity:0';document.body.append(svg);
  try{
   const qp=(x,y)=>[(x-ex[0])/(ex[1]-ex[0])*420,(ex[3]-y)/(ex[3]-ex[2])*420];
   drawSpectrumAxes(ex,qp,data,view);
   if(display.visible){if(fft.analysed)drawSpectrumContent(data,qp,view);else if(display.showBand)drawFittingBand(qp,view)}
   for(const node of svg.querySelectorAll('.spectrum-marker'))node.removeAttribute('class');
   const copy=svg.cloneNode(true);copy.removeAttribute('style');
   const image=new Image();image.src=await renderSpectrumFrame({svg:copy,height:452,markers:[]},1000,'off',0);await image.decode();
   return {image,caption:view.processed?'Processed FFT · nm⁻¹':'FFT · nm⁻¹'};
  }finally{svg.remove()}
 }
 async function capture(data,display,analysed=true){
  const [raw,detector]=await Promise.all([decodeSpectrumImage(data.images),data.images.detector_signal16?decodeSpectrumImage({fft_log16:data.images.detector_signal16,fft_log_limits:data.images.detector_signal_limits}).then(raw=>({...raw,detector:true})):null]);
  const fft={data,raw,detector,analysed};return {fft,display,...await render(fft,display)};
 }
 function choices(data,display){
  if(!data?.models)return [];
  const view=viewFor(data,display),notation=display.values['hcp-notation'];
  return [...data.models.map((model,i)=>{const style=independentFitStyle(model,data,view);return {key:'phase-'+i,label:`${style.name} ${zoneLabel(model,notation)} · ${fitRotationLabel(model.rotation_deg)} · ${model.valid?'Pass':'Below'}`,target:style.colorTarget,colour:style.color}}),
   ...geometryFits(data).map(f=>({key:f.key,label:f.name,colour:f.color})),
   ...(data.beta_omega?.components||[]).filter(c=>c.active).map(c=>({key:'linked-'+c.id,label:betaOmegaLabel(c.id,data.beta_omega,data.settings?.material),target:betaOmegaColorTarget(c,view),colour:betaOmegaComponentColor(c,data.beta_omega,view)}))];
 }
 function mount(host,onChange,onScope){
  host.innerHTML='<details class="map-fft-display"><summary>FFT display & overlays</summary><div class="map-fft-display-fields"></div><details><summary>Marker styles</summary><div class="map-fft-marker-fields"></div></details><details><summary>Colours & individual fits</summary><div class="map-fft-phase-colours"></div><div class="map-fft-fit-choices"></div></details><details><summary>Brightness</summary><div class="map-fft-brightness-fields"></div></details><p class="hint">Individual fit choices apply to their own region.</p></details>';
  let item=null,locked=false,lastData=null,lastChoiceKey='';
  const inputs=new Map(),main=host.querySelector('.map-fft-display-fields');
  const add=(label,input,parent=main)=>{const wrapper=document.createElement('label');wrapper.textContent=label;wrapper.className=input.type==='checkbox'?'check':'';wrapper.append(input);parent.append(wrapper);return input};
  const scope=document.createElement('select');scope.className='map-fft-display-scope';scope.append(new Option('All FFTs','all'),new Option('This FFT','one'));add('Apply to',scope);scope.onchange=()=>onScope?.();
  const edit=(paths,individual=false)=>{if(individual)scope.value='one';onChange(paths,scope.value==='all')};
  for(const [key,label]of [['visible','Overlays'],['showBand','Fitting limits']]){const input=document.createElement('input');input.type='checkbox';input.dataset.displayFlag=key;input.onchange=()=>{if(item&&!locked){item.display[key]=input.checked;edit([[key]])}};add(label,input)}
  const signal=document.createElement('select');signal.dataset.displayFlag='processed';signal.append(new Option('Raw FFT','raw'),new Option('Processed','processed'));signal.onchange=()=>{if(item&&!locked){item.display.processed=signal.value==='processed';edit([['processed']])}};add('Signal',signal);
  const phasePreset=document.createElement('button');phasePreset.type='button';phasePreset.className='map-fft-use-phase-colours';phasePreset.textContent='Use phase colours';phasePreset.title='Use the phase colours currently set in the main viewer for every fitted overlay.';phasePreset.onclick=()=>{if(item&&!locked){item.display.colours={...phaseColors};item.display.values['omega-color-by']='phase';edit([['colours'],['values','omega-color-by']])}};main.append(phasePreset);
  for(const [id,label]of fields){
   const original=$(id),input=original.cloneNode(true);input.removeAttribute('id');input.removeAttribute('name');input.removeAttribute('aria-labelledby');input.removeAttribute('aria-describedby');input.dataset.fftControl=id;input.setAttribute('aria-label',label+' for export FFTs');
   const parent=['contrast','palette','fft-curve','fft-white'].includes(id)?host.querySelector('.map-fft-brightness-fields'):['overlay','reflection-vectors','vector-info'].includes(id)?main:host.querySelector('.map-fft-marker-fields');
   add(label,input,parent);inputs.set(id,input);
   input.addEventListener(input.type==='range'?'input':'change',()=>{if(!item||locked||!input.checkValidity())return;item.display.values[id]=input.type==='checkbox'?input.checked:input.value;edit([['values',id]],id==='overlay'&&input.value==='custom')});
  }
  function sync(next,disabled){
   item=next;locked=disabled;host.hidden=!item?.fft;if(host.hidden)return;
   const display=item.display,data=item.fft.data;
   phasePreset.disabled=scope.disabled=locked;
   for(const input of host.querySelectorAll('[data-display-flag]')){const key=input.dataset.displayFlag;input.type==='checkbox'?input.checked=display[key]:input.value=display.processed?'processed':'raw';input.disabled=locked||(key==='processed'&&!item.fft.detector)}
   if(lastData!==data){
    lastData=data;lastChoiceKey='';
    const phases=analysisPhases(data.settings),base=[['none','None'],['winner','Winning Fit (Passing)'],['winner_any','Winning Fit (Any)'],['passing','All passing fits'],...phases.map(phase=>[phase,'Best '+phaseLabel(phase,data.settings.material)]),['all','Best of each phase'],['both','Best HCP + BCC'],['related','Best BCC + related ω'],['geometry','Primary + Secondary Geometry'],['custom','Choose individual fits']];
    inputs.get('overlay').replaceChildren(...base.map(([value,label])=>new Option(label,value)));
    inputs.get('reflection-vectors').replaceChildren(new Option('Off','off'),...['fitted_','planes_'].flatMap(prefix=>base.filter(([key])=>!['none','geometry','custom'].includes(key)).map(([key,label])=>new Option((prefix==='fitted_'?'A/B/C · ':'Fitted planes · ')+label,prefix+key))));
    const colours=host.querySelector('.map-fft-phase-colours');colours.replaceChildren();
    for(const phase of phases){const input=document.createElement('input');input.type='color';input.dataset.fftPhase=phase;input.setAttribute('aria-label',phaseLabel(phase,data.settings.material)+' colour for this FFT');input.oninput=()=>{if(!locked){item.display.colours[phase]=input.value;edit([['colours',phase]])}};add(phaseLabel(phase,data.settings.material),input,colours)}
   }
   for(const [id,input]of inputs){if(document.activeElement!==input)input.type==='checkbox'?input.checked=display.values[id]:input.value=display.values[id];input.disabled=locked||(['fft-curve','fft-white'].includes(id)&&display.processed)}
   for(const input of host.querySelectorAll('[data-fft-phase]')){input.value=display.colours[input.dataset.fftPhase];input.disabled=locked}
   const entries=choices(data,display),key=JSON.stringify(entries);
   if(key!==lastChoiceKey){lastChoiceKey=key;const rows=host.querySelector('.map-fft-fit-choices');rows.replaceChildren();
    if(!entries.length){const empty=document.createElement('span');empty.textContent=item.fft.analysed?'No fitted candidates for this region.':'Fitted overlays update when the region settles.';rows.append(empty)}
    for(const entry of entries){const row=document.createElement('div'),toggle=document.createElement('input');row.className='map-fft-fit-row';toggle.type='checkbox';toggle.dataset.fftFit=entry.key;toggle.onchange=()=>{if(locked)return;const selected=new Set(item.display.chosenFits);toggle.checked?selected.add(entry.key):selected.delete(entry.key);item.display.chosenFits=[...selected];item.display.values.overlay='custom';edit([['chosenFits'],['values','overlay']],true)};add(entry.label,toggle,row);
     if(entry.target){const colour=document.createElement('input');colour.type='color';colour.value=entry.colour;colour.setAttribute('aria-label',entry.label+' colour');colour.oninput=()=>{if(locked)return;const [kind,...parts]=entry.target.split(':'),target=parts.join(':');const field=kind==='phase'?'colours':kind==='variant'?'variantColours':'fitColours';item.display[field][target]=colour.value;edit([[field,target]],kind!=='phase')};row.append(colour)}rows.append(row);
    }
   }
   for(const input of host.querySelectorAll('[data-fft-fit]')){input.checked=display.values.overlay==='custom'&&display.chosenFits.includes(input.dataset.fftFit);input.disabled=locked||!item.fft.analysed}
   for(const input of host.querySelectorAll('.map-fft-fit-row input[type=color]'))input.disabled=locked;
  }
  return {sync,scope:()=>scope.value,setScope:value=>{scope.value=value==='one'?'one':'all'}};
 }
 // Coalesce movement without restarting the preview debounce on every event.
 // Completed intermediate FFTs can display while moving; only the final exact
 // fit enables Apply/Export. Old source/session replies never reach the editor.
 function live({capture,frame,state,error,delay=280}){
  let epoch=0,revision=0,latest=null,previewTimer=null,fitTimer=null,previewRequest=null,fitRequest=null,delivered=0,finalRevision=0;
  const schedulePreview=()=>{if(latest&&!previewRequest&&!previewTimer)previewTimer=setTimeout(runPreview,40)};
  async function runPreview(){
   previewTimer=null;if(!latest||previewRequest)return;const request={...latest,epoch,controller:new AbortController()};previewRequest=request;
   try{const output=await capture(request,request.controller.signal,true);if(request.epoch===epoch&&request.revision>finalRevision&&request.revision>=delivered){delivered=request.revision;frame(output,{final:false,exact:request.revision===latest?.revision});}}
   catch(cause){if(request.epoch===epoch&&request.revision===latest?.revision&&cause.name!=='AbortError')error(cause,false)}
   finally{if(previewRequest===request){previewRequest=null;if(latest&&latest.revision>request.revision)schedulePreview()}}
  }
  async function runFit(){
   fitTimer=null;if(!latest)return;const request={...latest,epoch,controller:new AbortController()};fitRequest=request;state('fitting');
   try{const output=await capture(request,request.controller.signal,false);if(request.epoch===epoch&&request.revision===latest?.revision){finalRevision=delivered=request.revision;frame(output,{final:true,exact:true});state('ready')}}
   catch(cause){if(request.epoch===epoch&&request.revision===latest?.revision&&cause.name!=='AbortError'){state('error');error(cause,true)}}
   finally{if(fitRequest===request)fitRequest=null}
  }
  return {update(request){latest={...request,revision:++revision};clearTimeout(fitTimer);fitRequest?.controller.abort();state('preview');schedulePreview();fitTimer=setTimeout(runFit,delay)},
   close(){++epoch;latest=null;clearTimeout(previewTimer);clearTimeout(fitTimer);previewTimer=fitTimer=null;previewRequest?.controller.abort();fitRequest?.controller.abort();previewRequest=fitRequest=null}};
 }
 return {defaults,viewFor,render,capture,choices,mount,live};
})();

/* Restorable FFT views and the map-export inset editor. Source coordinates
   are normalized independently on each axis; inset size follows the shorter side. */
const MapFftInsets=(()=>{
 const colours=['#75e2df','#ffd477','#e9a7ff','#a3e77c','#ffaaa0','#9dbfff','#f4b9da','#ffffff'];
 let sourceKey='',items=[],nextId=1,restoreTask=null,restoreController=null,restoreRevision=0,restoreError='',configurationError=false;
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
 function cancelRestore(){++restoreRevision;restoreController?.abort();restoreController=null;restoreTask=null}
 function entries(key){
  if(key!==sourceKey){
   cancelRestore();sourceKey=key;items=[];restoreError='';configurationError=false;
   try{items=MapExportState.read(key).insets.map(item=>({...item,positioned:true}));nextId=Math.max(0,...items.map(item=>item.id))+1}
   catch(error){restoreError=error.message;configurationError=true}
  }
  return items.filter(item=>item.image).map(item=>({...item}));
 }
 const needsRestore=()=>items.some(item=>!item.image);
 async function ensure(info,retry=false){
  entries(info?.key||'');if(retry){MapExportState.read(info.key);restoreError=''}if(restoreError)throw new Error(restoreError);
  if(restoreTask)return restoreTask;if(!needsRestore())return entries(sourceKey);
  const turn=++restoreRevision,key=sourceKey,controller=new AbortController();restoreController=controller;
  restoreTask=(async()=>{
   await Promise.resolve();
   try{
    for(const item of items.filter(item=>!item.image)){
     const captured=await info.captureRegion(item.roi,controller.signal,item.settings,{display:item.display,bindings:item.bindings});
     if(turn!==restoreRevision||key!==sourceKey)throw new DOMException('Source changed','AbortError');
     Object.assign(item,captured,{renderedDisplay:structuredClone(captured.display)});
    }
    return entries(key);
   }catch(error){if(turn===restoreRevision&&error.name!=='AbortError')restoreError='Could not restore FFTs: '+error.message;throw error}
   finally{if(turn===restoreRevision){restoreTask=null;restoreController=null}}
  })();
  return restoreTask;
 }
 function geometry(item,bounds){
  const width=Math.min(bounds.width,bounds.height)*clamp(item.size,.15,.6);
  // The full frame, including its label, remains inside the source image.
  const header=width*.09,total=item.shape==='circle'?width:width+header;
  const factor=Math.min(1,(bounds.height-4)/total),w=width*factor,h=total*factor;
  return {x:bounds.x+clamp(item.x*bounds.width,2,bounds.width-w-2),y:bounds.y+clamp(item.y*bounds.height,2,bounds.height-h-2),width:w,height:h,header:header*factor};
 }
 function outline(item,bounds){return item.points.map(([x,y])=>[bounds.x+x*bounds.width,bounds.y+y*bounds.height])}
 function connectors(points,box){
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
  const dx=box.x+box.width/2-cx,dy=box.y+box.height/2-cy;
  const corners=Math.abs(dx)>Math.abs(dy)?[[dx>0?box.x:box.x+box.width,box.y],[dx>0?box.x:box.x+box.width,box.y+box.height]]:[[box.x,dy>0?box.y:box.y+box.height],[box.x+box.width,dy>0?box.y:box.y+box.height]];
  // Closest points on the real polygon boundary, including concave selections.
  return corners.map(corner=>{
   let closest=null,distance=Infinity;
   points.forEach((a,i)=>{const b=points[(i+1)%points.length],dx=b[0]-a[0],dy=b[1]-a[1],t=clamp(((corner[0]-a[0])*dx+(corner[1]-a[1])*dy)/(dx*dx+dy*dy||1),0,1),p=[a[0]+t*dx,a[1]+t*dy],d=Math.hypot(p[0]-corner[0],p[1]-corner[1]);if(d<distance){distance=d;closest=p}});
   return [closest,corner];
  });
 }
 function paint(ctx,list,bounds){
  if(!list.length)return;
  const unit=Math.min(bounds.width,bounds.height)/1800,line=Math.max(1,3*unit);
  ctx.save();ctx.beginPath();ctx.rect(bounds.x,bounds.y,bounds.width,bounds.height);ctx.clip();ctx.lineJoin='round';
  const stroke=(draw,colour)=>{ctx.beginPath();draw();ctx.strokeStyle='#081018';ctx.lineWidth=line*2.5;ctx.stroke();ctx.strokeStyle=colour;ctx.lineWidth=line;ctx.stroke()};
  for(const item of list){
   const points=outline(item,bounds),box=geometry(item,bounds);
   if(item.connectors!==false)stroke(()=>{for(const [a,end]of connectors(points,box)){let b=end;if(item.shape==='circle'){const cx=box.x+box.width/2,cy=box.y+box.height/2,angle=Math.atan2(end[1]-cy,end[0]-cx);b=[cx+box.width/2*Math.cos(angle),cy+box.height/2*Math.sin(angle)]}ctx.moveTo(...a);ctx.lineTo(...b)}},item.colour);
   stroke(()=>{points.forEach((point,i)=>i?ctx.lineTo(...point):ctx.moveTo(...point));ctx.closePath()},item.colour);
   const font=Math.max(12,30*unit);ctx.font=`bold ${font}px Arial`;
   const maxWidth=Math.max(font,bounds.width*.4-font*.4);let name=item.name||item.label;
   if(ctx.measureText(name).width>maxWidth){while(name.length&&ctx.measureText(name+'…').width>maxWidth)name=name.slice(0,-1);name+='…'}
   const width=ctx.measureText(name).width+font*.4,x=clamp(Math.min(...points.map(p=>p[0])),bounds.x,bounds.x+bounds.width-width),y=clamp(Math.min(...points.map(p=>p[1]))-font*1.2,bounds.y,bounds.y+bounds.height-font*1.2);
   ctx.fillStyle='#081018';ctx.fillRect(x,y,width,font*1.2);ctx.fillStyle=item.colour;ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(name,x+font*.2,y+font*.6);
  }
  // Paint frames after every connector so no line crosses another FFT's pixels.
  for(const item of list){
   const box=geometry(item,bounds),circle=item.shape==='circle',frame=()=>circle?ctx.arc(box.x+box.width/2,box.y+box.height/2,box.width/2,0,Math.PI*2):ctx.rect(box.x,box.y,box.width,box.height);
   ctx.save();ctx.beginPath();frame();ctx.clip();ctx.fillStyle='#05090e';ctx.fillRect(box.x,box.y,box.width,box.height);
   {
    // Micro views use the plot and a readable internal reciprocal bar in both
    // shapes. External axes from the primary viewer become too small here.
    const plotY=box.y+(circle?0:box.header);
    ctx.drawImage(item.image,item.image.width*28/464,item.image.height*12/452,item.image.width*420/464,item.image.height*420/452,box.x,plotY,box.width,box.width);
    const span=item.extent?.[1]-item.extent?.[0];
    if(span>0){const target=span*.25,power=10**Math.floor(Math.log10(target)),value=[1,2,5,10].map(v=>v*power).reduce((a,b)=>Math.abs(a-target)<Math.abs(b-target)?a:b),length=box.width*value/span,y=plotY+box.width*(circle?.81:.93);
     ctx.font=`${box.width*.06}px Arial`;ctx.textAlign='center';ctx.textBaseline='bottom';const label=`${Number(value.toPrecision(3))} nm⁻¹`,w=Math.max(length,ctx.measureText(label).width)+box.width*.05,cx=circle?box.x+box.width/2:box.x+box.width*.97-w/2;ctx.fillStyle='#05090ed9';ctx.fillRect(cx-w/2,y-box.width*.08,w,box.width*.12);ctx.fillStyle='#fff';ctx.fillText(label,cx,y);ctx.fillRect(cx-length/2,y+box.width*.018,length,Math.max(1,box.width*.008));
    }
   }
   const title=`${item.name||item.label}${item.caption.startsWith('Processed')?' · processed':''}`,textY=circle?box.y+box.height*.17:box.y+box.header/2;
   ctx.font=`bold ${box.header*.65}px Arial`;ctx.textAlign=circle?'center':'left';ctx.textBaseline='middle';ctx.fillStyle='#05090ed9';
   if(circle)ctx.fillRect(box.x+box.width*.1,textY-box.header/2,box.width*.8,box.header);
   ctx.fillStyle=item.colour;ctx.fillText(title,circle?box.x+box.width/2:box.x+box.header*.3,textY,box.width*(circle?.76:.94));
   ctx.restore();stroke(frame,item.colour);
  }
  ctx.restore();
 }
 function place(item,list,bounds){
  const box=geometry(item,bounds),margin=.025,w=box.width/bounds.width,h=box.height/bounds.height;
  const regions=[...list.map(it=>geometry(it,bounds)),...list.concat(item).map(it=>{const p=outline(it,bounds),xs=p.map(p=>p[0]),ys=p.map(p=>p[1]);return {x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)}})];
  let best=null;
  for(const y of [margin,(1-h)/2,1-h-margin])for(const x of [margin,(1-w)/2,1-w-margin]){
   const candidate={x:bounds.x+x*bounds.width,y:bounds.y+y*bounds.height,width:box.width,height:box.height};
   const score=regions.reduce((sum,r)=>sum+Math.max(0,Math.min(r.x+r.width,candidate.x+candidate.width)-Math.max(r.x,candidate.x))*Math.max(0,Math.min(r.y+r.height,candidate.y+candidate.height)-Math.max(r.y,candidate.y)),0);
   if(!best||score<best.score)best={x,y,score};
  }
  return {...item,x:best.x,y:best.y};
 }
 function composite(canvas,list,bounds){
  if(!list.length)return;
  const overlay=document.createElement('canvas');overlay.width=canvas.width;overlay.height=canvas.height;
  paint(overlay.getContext('2d'),list,bounds);canvas.getContext('2d').drawImage(overlay,0,0);
 }
 function mount(dialog,{source,changed}){
  const section=document.createElement('section');section.className='map-fft-settings';
  section.innerHTML=`<div class="map-export-fields"><strong>FFT insets</strong><span class="settings-help"><button type="button" class="settings-help-button" aria-label="About FFT insets">ⓘ</button><span class="settings-help-popup" role="tooltip">Add the current FFT, choose a region here, or use a saved selection. Names and regions sync to Saved selections when added or applied. Popup region edits are independent of the main selection. FFTs update during movement; fitted overlays refresh when the box settles. Display controls apply to all active FFTs by default; choose This FFT for individual styling. Drag insets to place them; use the corner to resize. Arrow keys move; Shift moves faster; + and − resize. Applied regions and the complete export setup save automatically for this image and restore when you return. Unapplied region edits can be cancelled. Batch exports do not use inset layouts. Removing an inset keeps its saved selection.</span></span></div>
   <div class="map-export-fields"><button type="button" class="map-fft-add">Add current FFT</button><button type="button" class="map-fft-choose">Choose region</button></div>
   <div class="map-export-fields map-fft-saved-row"><label>Saved selection<select class="map-fft-saved" aria-label="Saved selection for FFT"></select></label><button type="button" class="map-fft-add-saved">Add saved FFT</button><button type="button" class="map-fft-refresh" aria-label="Refresh saved selections" title="Refresh saved selections">↻</button></div>
   <div class="map-fft-list" role="group" aria-label="FFT insets"></div>
   <div class="map-fft-controls" hidden><div class="map-export-fields"><label class="map-fft-name-label">Name<input class="map-fft-name" maxlength="120" aria-label="FFT selection name"></label></div>
   <div class="map-export-fields"><label>Shape<select class="map-fft-shape"><option value="square">Square</option><option value="circle">Circle</option></select></label><label>Size<span><input class="map-fft-size" aria-label="FFT inset size, percent" type="number" min="15" max="60" step="1"> %</span></label><label>Colour<input class="map-fft-colour" aria-label="FFT inset frame colour" type="color"></label><div class="map-fft-frame-presets" role="group" aria-label="Use a phase colour for the inset frame"></div></div>
   <div class="map-export-fields"><label class="check"><input class="map-fft-lines" type="checkbox">Connectors</label><button type="button" class="map-fft-edit">Edit region</button><button type="button" class="map-fft-remove">Remove</button></div></div>
   <div class="map-fft-display-host" hidden></div><div class="map-fft-draft" hidden><div class="map-export-fields"><button type="button" class="map-fft-apply">Add & save</button><button type="button" class="map-fft-cancel">Cancel</button></div></div>
   <span class="map-fft-status" role="status" aria-live="polite"></span><button type="button" class="map-fft-retry" hidden>Retry FFTs</button>`;
  dialog.querySelector('.map-export-options').insertBefore(section,dialog.querySelector('.map-export-options section'));
  const host=dialog.querySelector('.map-export-preview'),canvas=document.createElement('canvas'),handles=document.createElement('div');
  canvas.className='map-fft-overlay';handles.className='map-fft-handles';host.append(canvas,handles);
  let base=null,bounds=null,selected=null,loading=false,locked=false,token=0,drag=null,currentKey='',controlKey='',savedKey='',phaseKey='',errorMessage='',draft=null,draftTimer=null,controller=null,stream=null,styleSerial=0,rendering=false,stage='',regionSelected=true,insetSelected=true;
  const $=selector=>section.querySelector(selector),selectedItem=()=>items.find(item=>item.id===selected),activeItem=()=>draft||selectedItem();
  const stopRequest=()=>{if(rendering)for(const item of [...items,...(draft?[draft]:[])])if(item.renderedDisplay)item.display=structuredClone(item.renderedDisplay);++token;++styleSerial;rendering=false;stream?.close();stream=null;clearTimeout(draftTimer);controller?.abort();controller=null;loading=false};
  const displayEditor=MapFftDisplay.mount($('.map-fft-display-host'),redrawDisplay,persistLayout);
  function sync(){
   const info=source(),key=info?.key||'';
   if(key!==currentKey||key!==sourceKey){stopRequest();draft=null;errorMessage='';currentKey=key;entries(key);selected=null;controlKey='';try{displayEditor.setScope(MapExportState.read(key).scope)}catch{}invalidate()}
   if(dialog.open&&!draft&&needsRestore()&&!restoreTask&&!restoreError)ensure(info).catch(()=>{}).finally(()=>{if(dialog.open&&currentKey===sourceKey){paintPreview();sync()}});
   $('.map-fft-retry').hidden=!restoreError;$('.map-fft-retry').disabled=!!restoreTask||locked;
   $('.map-fft-add').disabled=configurationError||locked||loading||rendering||!!restoreTask||!!draft||!info?.ready||items.length>=8;
   $('.map-fft-choose').disabled=configurationError||locked||loading||rendering||!!restoreTask||!!draft||!info?.captureRegion||items.length>=8;
   const savedSignature=JSON.stringify(info?.saved||[]);
   if(savedSignature!==savedKey){savedKey=savedSignature;const value=$('.map-fft-saved').value;$('.map-fft-saved').replaceChildren();for(const row of info?.saved||[]){const option=document.createElement('option');option.value=row.id;option.textContent=row.name;$('.map-fft-saved').append(option)}if((info?.saved||[]).some(row=>row.id===value))$('.map-fft-saved').value=value}
   $('.map-fft-refresh').disabled=locked||loading||rendering||!!restoreTask||!!draft;
   $('.map-fft-saved').disabled=$('.map-fft-add-saved').disabled=configurationError||locked||loading||rendering||!!restoreTask||!!draft||!info?.saved?.length||items.length>=8;
   const signature=items.map(item=>item.id+item.name).join('|')+':'+selected;
   if(signature!==controlKey){
    controlKey=signature;$('.map-fft-list').replaceChildren();
    for(const item of items){const button=document.createElement('button');button.type='button';button.textContent=item.name||item.label;button.setAttribute('aria-pressed',String(item.id===selected));button.onclick=()=>{selected=item.id;insetSelected=true;sync();paintPreview()};$('.map-fft-list').append(button)}
   }
   const item=activeItem();$('.map-fft-controls').hidden=!item;$('.map-fft-draft').hidden=!draft;
   const presets=info?.phasePresets||[],presetKey=JSON.stringify(presets);
   if(phaseKey!==presetKey){phaseKey=presetKey;$('.map-fft-frame-presets').replaceChildren();for(const preset of presets){const button=document.createElement('button');button.type='button';button.textContent=preset.name;button.style.setProperty('--phase-colour',preset.colour);button.title='Use '+preset.name+' colour for this frame and its source outline';button.onclick=()=>{const item=activeItem();if(item){item.colour=preset.colour;update()}};$('.map-fft-frame-presets').append(button)}}
   if(item){
    for(const [selector,value]of [['.map-fft-name',item.name],['.map-fft-size',Math.round(item.size*100)],['.map-fft-shape',item.shape||'square'],['.map-fft-colour',item.colour]])if(document.activeElement!==$(selector))$(selector).value=value;
    $('.map-fft-lines').checked=item.connectors!==false;
   }
   for(const input of section.querySelectorAll('.map-fft-controls input,.map-fft-controls select,.map-fft-controls button,.map-fft-list button'))input.disabled=locked||rendering||!!restoreTask||(loading&&!draft);
   for(const button of section.querySelectorAll('.map-fft-list button'))button.disabled=locked||loading||rendering||!!restoreTask||!!draft;
   $('.map-fft-edit').hidden=$('.map-fft-remove').hidden=!!draft;
   displayEditor.sync(item||items[0],locked||loading||rendering||!!restoreTask);
   $('.map-fft-apply').disabled=locked||loading||rendering||!!restoreTask||draft?.pending||!draft?.image;$('.map-fft-apply').textContent=draft?.id?'Apply & save':'Add & save';$('.map-fft-cancel').disabled=locked;
   $('.map-fft-status').textContent=errorMessage||(!draft&&restoreError)||(restoreTask?`Restoring FFTs · ${items.filter(item=>item.image).length}/${items.length}`:'')||(rendering?'Updating FFT display…':loading?(draft?(stage==='fitting'?'Updating fitted overlays…':'Updating selection FFT…'):'Saving selection…'):draft?`${draft.roi.w} × ${draft.roi.h} px · drag the selection or its corner`:items.length?`${items.length} ${items.length===1?'inset':'insets'} · drag to place`:info?.ready?'No insets added':'Wait for the selected region’s FFT to finish.');
   changed?.();
  }
  function align(){
   if(!base||!bounds)return;
   const rect=base.getBoundingClientRect(),parent=host.getBoundingClientRect();
   for(const element of [canvas,handles]){element.style.left=(rect.left-parent.left-host.clientLeft)+'px';element.style.top=(rect.top-parent.top-host.clientTop)+'px';element.style.width=rect.width+'px';element.style.height=rect.height+'px'}
  }
  function regionPoints(r){const dimensions=source().dimensions;return (r.polygon?r.polygon.map(([x,y])=>[r.x+x,r.y+y]):[[r.x,r.y],[r.x+r.w,r.y],[r.x+r.w,r.y+r.h],[r.x,r.y+r.h]]).map(([x,y])=>[x/dimensions.width,y/dimensions.height])}
  function displayItems(){return [...items.filter(item=>item.id!==draft?.id&&item.image),...(draft?.image?[draft]:[])]}
  function paintPreview(){
   if(!base||!bounds)return;
   const list=displayItems(),ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);paint(ctx,list,bounds);canvas.hidden=false;handles.hidden=false;handles.classList.toggle('choosing',!!draft);align();
   const ids=list.map(item=>String(item.id||'draft'));
   for(const handle of [...handles.querySelectorAll('[data-inset]')])if(!ids.includes(handle.dataset.inset))handle.remove();
   for(const item of list){
    const id=String(item.id||'draft');let handle=handles.querySelector(`[data-inset="${id}"]`);
    if(!handle){handle=document.createElement('div');handle.className='map-fft-handle';handle.dataset.inset=id;handle.tabIndex=0;handle.setAttribute('role','group');handle.innerHTML='<button type="button" class="map-fft-resize" tabindex="-1" aria-label="Resize FFT inset"></button>';handles.append(handle)}
    const box=geometry(item,bounds);handle.style.left=100*box.x/canvas.width+'%';handle.style.top=100*box.y/canvas.height+'%';handle.style.width=100*box.width/canvas.width+'%';handle.style.height=100*box.height/canvas.height+'%';handle.classList.toggle('selected',insetSelected&&item===activeItem());handle.classList.toggle('circular',item.shape==='circle');handle.setAttribute('aria-label',`FFT inset ${item.name||item.label}. Arrow keys move; plus and minus resize.`);handle.setAttribute('aria-disabled',String(locked||!!draft&&item!==draft));handle.classList.toggle('updating',item===draft&&!!draft.pending);
   }
   let selection=handles.querySelector('.map-fft-selection');
   if(draft){
    if(!selection){selection=document.createElement('div');selection.className='map-fft-selection';selection.tabIndex=0;selection.setAttribute('role','group');selection.setAttribute('aria-label','Export selection. Arrow keys move; plus and minus resize.');selection.innerHTML='<span class="map-fft-selection-label">Selection</span><button type="button" class="map-fft-region-resize" tabindex="-1" aria-label="Resize export selection"></button>';handles.append(selection)}
    const dimensions=source().dimensions,r=draft.roi;selection.style.left=100*(bounds.x+r.x/dimensions.width*bounds.width)/canvas.width+'%';selection.style.top=100*(bounds.y+r.y/dimensions.height*bounds.height)/canvas.height+'%';selection.style.width=100*r.w/dimensions.width*bounds.width/canvas.width+'%';selection.style.height=100*r.h/dimensions.height*bounds.height/canvas.height+'%';selection.classList.toggle('polygon',!!r.polygon);selection.classList.toggle('editing',regionSelected);
    if(regionSelected){ctx.save();ctx.beginPath();regionPoints(r).forEach(([x,y],i)=>{const point=[bounds.x+x*bounds.width,bounds.y+y*bounds.height];i?ctx.lineTo(...point):ctx.moveTo(...point)});ctx.closePath();ctx.strokeStyle='#000';ctx.lineWidth=5;ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.setLineDash([10,8]);ctx.stroke();ctx.restore();}
   }else selection?.remove();
  }
  function invalidate(){base=null;bounds=null;drag=null;canvas.hidden=true;handles.hidden=true}
  function persistLayout(){if(!sourceKey)return;try{MapExportState.patch(sourceKey,{insets:items.map(MapExportState.recipe),scope:displayEditor.scope()})}catch(error){errorMessage='Export settings not saved: '+error.message}}
  function update(){errorMessage='';if(!needsRestore()&&!configurationError)restoreError='';persistLayout();paintPreview();sync()}
  function move(item,x,y){const box=geometry({...item,x,y},bounds);item.x=(box.x-bounds.x)/bounds.width;item.y=(box.y-bounds.y)/bounds.height}
  function newItem(captured={}){const label='ABCDEFGH'.split('').find(label=>!items.some(item=>item.label===label)),item={label,colour:colours['ABCDEFGH'.indexOf(label)],size:.32,x:.025,y:.025,shape:'square',connectors:true,positioned:!!captured.image,name:label,...captured};if(!item.name)item.name=label;return bounds&&item.image?place(item,items,bounds):item}
  async function add(capture,saved=false){
   const info=source();if(locked||loading||draft||items.length>=8)return;
   loading=true;errorMessage='';const turn=++token;controller=new AbortController();sync();
   try{
    const captured=await capture(controller.signal);if(turn!==token||!dialog.open||info.key!==source()?.key)return;
    const existing=items.find(item=>item.savedId&&item.savedId===captured.savedId);
    if(existing){Object.assign(existing,captured,{renderedDisplay:structuredClone(captured.display)});selected=existing.id;insetSelected=true;loading=false;update();return}
    let item=newItem(captured);if(!saved)item=await info.save(item);
    if(turn!==token||!dialog.open||info.key!==source()?.key)return;
    item.id=nextId++;item.renderedDisplay=structuredClone(item.display);items.push(item);selected=item.id;insetSelected=true;loading=false;update();
   }catch(error){if(turn===token){loading=false;errorMessage='Could not add FFT: '+error.message;sync()}}
  }
  async function redrawDisplay(paths,all){
   const item=activeItem()||items[0];if(!item?.fft||locked||loading)return;
   const serial=++styleSerial,display=structuredClone(item.display),targets=(all?displayItems():[item]).map(target=>{
    const next=structuredClone(target.display);
    for(const path of paths){let to=next,from=display;for(const key of path.slice(0,-1)){to=to[key];from=from[key]}to[path.at(-1)]=structuredClone(from[path.at(-1)])}
    return {item:target,fft:target.fft,display:next};
   });rendering=true;errorMessage='';sync();
   try{
    const outputs=await Promise.all(targets.map(target=>MapFftDisplay.render(target.fft,target.display)));
    if(serial!==styleSerial||!dialog.open)return;
    targets.forEach((target,i)=>{if(target.fft===target.item.fft)Object.assign(target.item,outputs[i],{display:target.display,renderedDisplay:structuredClone(target.display)})});rendering=false;update();
   }catch(error){if(serial===styleSerial){rendering=false;if(item.renderedDisplay)item.display=structuredClone(item.renderedDisplay);errorMessage='FFT display unavailable: '+error.message;sync()}}
  }
  function queueRegion(){
   ++styleSerial;rendering=false;draft.pending=true;errorMessage='';
   if(!stream){const info=source();stream=MapFftDisplay.live({
    capture:(request,signal,previewOnly)=>info.captureRegion(request.roi,signal,request.settings,{previewOnly,display:request.display}),
    state:next=>{stage=next;loading=!['ready','error'].includes(next);sync()},
    frame:(captured,{final})=>{if(!draft||!dialog.open||source()?.key!==info.key)return;
     const currentRoi=draft.roi;Object.assign(draft,captured,{roi:final?captured.roi:currentRoi,pending:!final});draft.renderedDisplay=structuredClone(captured.display);if(final)errorMessage='';
     if(!draft.positioned&&bounds){Object.assign(draft,place(draft,items,bounds));draft.positioned=true}paintPreview();sync();
    },
    error:(error,final)=>{if(!draft)return;if(final)loading=false;errorMessage=(final?'Fitted overlays unavailable: ':'FFT preview unavailable: ')+error.message;sync()}
   })}
   stream.update({roi:structuredClone(draft.roi),settings:structuredClone(draft.settings),display:structuredClone(draft.display)});paintPreview();
  }
  function startRegion(item){
   const info=source();if(locked||loading||!info?.captureRegion||(!item&&items.length>=8))return;
   stopRequest();regionSelected=true;insetSelected=false;draft=item?{...item,display:structuredClone(item.display),roi:structuredClone(item.roi)}:newItem({roi:structuredClone(info.roi),settings:structuredClone(info.settings),display:structuredClone(info.display)});if(!item){draft.roi.w=Math.min(draft.roi.w,Math.round(info.dimensions.width*.3));draft.roi.h=Math.min(draft.roi.h,Math.round(info.dimensions.height*.3));if(draft.roi.polygon)draft.roi=structuredClone(info.roi)}
   if(draft.display.values.overlay==='custom'){draft.display.values.overlay='all';draft.display.chosenFits=[]}
   queueRegion();handles.querySelector('.map-fft-selection')?.focus();
  }
  function changeRegion(r){
   const dimensions=source().dimensions,previous=draft.roi,w=clamp(Math.round(r.w),32,dimensions.width),h=clamp(Math.round(r.h),32,dimensions.height);
   draft.roi={...r,x:clamp(Math.round(r.x),0,dimensions.width-w),y:clamp(Math.round(r.y),0,dimensions.height-h),w,h};
   if(previous.polygon)draft.roi.polygon=previous.polygon.map(([x,y])=>[x*w/previous.w,y*h/previous.h]);queueRegion();
  }
  $('.map-fft-retry').onclick=()=>{ensure(source(),true).catch(()=>{}).finally(()=>{paintPreview();sync()});sync()};
  $('.map-fft-add').onclick=()=>source()?.ready&&add(()=>source().capture());
  $('.map-fft-add-saved').onclick=()=>{const id=$('.map-fft-saved').value;if(id)add(signal=>source().captureSaved(id,signal),true)};
  $('.map-fft-refresh').onclick=async()=>{try{await source().refreshSaved();errorMessage=''}catch(error){errorMessage='Could not refresh selections: '+error.message}sync()};
  $('.map-fft-choose').onclick=()=>startRegion();$('.map-fft-edit').onclick=()=>startRegion(selectedItem());
  $('.map-fft-cancel').onclick=()=>{stopRequest();draft=null;update()};
  $('.map-fft-apply').onclick=async()=>{
   if(loading||rendering||locked||draft?.pending||!draft?.image)return;loading=true;errorMessage='';const turn=++token,info=source();sync();
   try{const item=await info.save({...draft});if(turn!==token||!dialog.open)return;if(item.id)items=items.map(old=>old.id===item.id?item:old);else{item.id=nextId++;items.push(item)}selected=item.id;insetSelected=true;stream?.close();stream=null;draft=null;loading=false;update()}
   catch(error){if(turn===token){loading=false;errorMessage='Selection not saved: '+error.message;sync()}}
  };
  $('.map-fft-remove').onclick=()=>{items=items.filter(item=>item.id!==selected);selected=items.at(-1)?.id??null;update()};
  $('.map-fft-name').oninput=event=>{if(draft){draft.name=event.target.value;paintPreview()}};
  $('.map-fft-name').onchange=async event=>{
   if(draft)return;const item=selectedItem();if(!item||loading||locked)return;loading=true;errorMessage='';const turn=++token,info=source(),name=event.target.value;sync();
   try{const updated=await info.save({...item,name});if(turn!==token)return;items=items.map(old=>old.id===item.id?updated:old);loading=false;update()}
   catch(error){if(turn===token){loading=false;errorMessage='Name not saved: '+error.message;sync()}}
  };
  for(const [selector,key,read]of [['.map-fft-size','size',input=>Number(input.value)/100],['.map-fft-shape','shape',input=>input.value],['.map-fft-colour','colour',input=>input.value],['.map-fft-lines','connectors',input=>input.checked]])$(selector).oninput=event=>{if(!event.target.checkValidity())return;const item=activeItem();if(item){item[key]=read(event.target);update()}};
  handles.addEventListener('pointerdown',event=>{
   if(locked||event.button!==0||!bounds)return;
   const handle=event.target.closest('[data-inset]'),region=event.target.closest('.map-fft-selection'),rect=canvas.getBoundingClientRect(),scale=canvas.width/rect.width;
   if(handle){
    const item=handle.dataset.inset==='draft'?draft:draft?.id===Number(handle.dataset.inset)?draft:items.find(item=>item.id===Number(handle.dataset.inset));if(loading&&!draft||draft&&item!==draft)return;
    event.preventDefault();insetSelected=true;regionSelected=false;if(item.id)selected=item.id;const box=geometry(item,bounds);handle.focus();drag={type:'inset',item,pointer:event.pointerId,host:handles,startX:event.clientX,startY:event.clientY,x:(box.x-bounds.x)/bounds.width,y:(box.y-bounds.y)/bounds.height,size:item.size,scale,resize:event.target.classList.contains('map-fft-resize')};
   }else if(draft){
    event.preventDefault();
    if(!region)return;regionSelected=true;insetSelected=false;
    handles.querySelector('.map-fft-selection')?.focus();drag={type:'region',pointer:event.pointerId,host:handles,startX:event.clientX,startY:event.clientY,roi:structuredClone(draft.roi),scale,resize:event.target.classList.contains('map-fft-region-resize')};
   }else return;
   handles.setPointerCapture(event.pointerId);sync();paintPreview();
  });
  handles.addEventListener('pointermove',event=>{
   if(!drag||event.pointerId!==drag.pointer||!bounds)return;const dx=(event.clientX-drag.startX)*drag.scale,dy=(event.clientY-drag.startY)*drag.scale;
   if(drag.type==='region'){const d=source().dimensions,r=drag.roi;changeRegion({...r,x:r.x+(drag.resize?0:dx/bounds.width*d.width),y:r.y+(drag.resize?0:dy/bounds.height*d.height),w:r.w+(drag.resize?dx/bounds.width*d.width:0),h:r.h+(drag.resize?dy/bounds.height*d.height:0)})}
   else{if(drag.resize)drag.item.size=clamp(drag.size+(dx+dy)/2/Math.min(bounds.width,bounds.height),.15,.6);else move(drag.item,drag.x+dx/bounds.width,drag.y+dy/bounds.height);update()}
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])handles.addEventListener(name,event=>{if(drag&&event.pointerId===drag.pointer){drag=null;if(handles.hasPointerCapture(event.pointerId))handles.releasePointerCapture(event.pointerId)}});
  handles.addEventListener('keydown',event=>{
   if(locked||!bounds||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-'].includes(event.key))return;
   const handle=event.target.closest('[data-inset]'),region=event.target.closest('.map-fft-selection');if(!handle&&!region)return;event.preventDefault();const step=event.shiftKey?.025:.005;
   if(region&&draft){regionSelected=true;insetSelected=false;const r=draft.roi,d=source().dimensions;if(['+','=','-'].includes(event.key)){const scale=event.key==='-'?.95:1.05;changeRegion({...r,w:r.w*scale,h:r.h*scale})}else changeRegion({...r,x:r.x+(event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0)*d.width,y:r.y+(event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0)*d.height});return}
   if(loading&&!draft)return;const item=draft||(items.find(item=>item.id===Number(handle.dataset.inset)));if(!item)return;insetSelected=true;selected=item.id;
   if(['+','=','-'].includes(event.key))item.size=clamp(item.size+(event.key==='-'?-.01:.01),.15,.6);
   else{const box=geometry(item,bounds);move(item,(box.x-bounds.x)/bounds.width+(event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0),(box.y-bounds.y)/bounds.height+(event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0))}update();
  });
  host.addEventListener('pointerdown',event=>{if(locked||event.target.closest('[data-inset],.map-fft-selection'))return;insetSelected=false;regionSelected=false;if(handles.contains(document.activeElement))document.activeElement.blur();if(!draft)selected=null;sync();paintPreview()});
  handles.addEventListener('focusin',event=>{if(event.target.closest('.map-fft-selection')){regionSelected=true;insetSelected=false;paintPreview()}});
  new ResizeObserver(align).observe(host);
  return {sync,invalidate,busy:()=>loading||rendering||!!draft||!!restoreTask||needsRestore()||!!restoreError,setLocked(value){locked=value;sync()},close(){stopRequest();cancelRestore();draft=null;invalidate()},
   setPreview(rendered,image){sync();base=image;bounds=rendered.imageBounds;canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;paintPreview()},
   flatten(rendered){if(!items.length)return rendered;if(!base||!bounds)throw new Error('Wait for the map preview to finish.');const out=document.createElement('canvas');out.width=canvas.width;out.height=canvas.height;const ctx=out.getContext('2d');ctx.drawImage(base,0,0);ctx.drawImage(canvas,0,0);return {...rendered,url:out.toDataURL('image/png')}}};
 }
 return {entries,ensure,cancelRestore,geometry,outline,connectors,paint,composite,place,mount};
})();
