/* Shared by the local workspace and self-contained offline comparisons. */
(() => {
 'use strict';
 const area=(hist,cutoff)=>100*hist.slice(cutoff).reduce((a,b)=>a+b,0)/hist.reduce((a,b)=>a+b,0);
 const threshold=(scores,cutoff)=>Uint8Array.from(scores,v=>v>=cutoff?255:0);
 // Union after independent thresholds: overlap belongs to the linked mask once.
 function linkedMask(channels,cutoffs){
  if(!channels.length)return new Uint8Array();
  const n=channels[0].gray.length,out=new Uint8Array(n);
  for(const c of channels){if(c.gray.length!==n)throw new Error('Linked phase dimensions differ.');const cut=cutoffs[c.name];if(!Number.isInteger(cut)||cut<0||cut>100)throw new Error('Invalid linked phase cutoff.');for(let p=0;p<n;p++)if(c.gray[p]>=cut)out[p]=255}
  return out;
 }
 const maskArea=mask=>mask.length?100*mask.reduce((n,v)=>n+(v?1:0),0)/mask.length:0;
 function combinePhases(results,names){
  if(!results.length||results.length!==names.length)throw new Error('Choose at least one phase.');
  const first=results[0],entries=d=>d.entries||d.versions;
  const combined=entries(first).map((entry,i)=>({...entry,phases:results.map((d,j)=>{const v=entries(d)[i];if(!v||v.id!==entry.id||(v.study?.id||d.study?.id)!==(entry.study?.id||first.study?.id))throw new Error('Phase results do not match.');return{name:names[j],score:v.score,hist:v.hist}})}));
  return{...first,channel:names.join(' + '),phase_names:names,...(first.entries?{entries:combined}:{versions:combined})};
 }
 function phaseGroups(classes,groups=[]){return (Array.isArray(groups)?groups:[]).filter(g=>g&&typeof g.id==='string'&&typeof g.name==='string'&&Array.isArray(g.phases)&&g.phases.length>1&&g.phases.every(p=>classes.includes(p)))}
 function phaseOptions(classes,groups=[]){return [...classes.map(c=>[c,c]),...phaseGroups(classes,groups).map(g=>['group:'+g.id,g.name+' · linked'])]}
 function phasePicker(host,classes,selected,onApply,settings={}){
  const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
  const details=el('details'),summary=el('summary','Link phases…'),box=el('div');details.className='seg-phase-picker';box.className='seg-phase-picker-body';details.append(summary,box);host.append(details);
  const workflow=settings.workflow,persistent=Boolean(workflow&&settings.api),groups=phaseGroups(classes,workflow?.phase_groups);
  let chooser,title,error,remove,busy=false;
  if(persistent){
   const label=el('label','Saved group');chooser=el('select');chooser.setAttribute('aria-label','Saved phase group');
   for(const[value,text]of [['','New group'],...groups.map(g=>[g.id,g.name])]){const o=el('option',text);o.value=value;chooser.append(o)}label.append(chooser);box.append(label);
   const named=el('label','Group name');title=el('input');title.maxLength=80;title.placeholder='e.g. Alpha';named.append(title);box.append(named);
   summary.title='Save a named group for this study. Source classes and their thresholds stay separate.';
  }
  const fields=classes.map(name=>{const label=el('label'),input=el('input');input.type='checkbox';input.checked=selected.includes(name);label.className='seg-check';label.append(input,document.createTextNode(name));box.append(label);return{name,input}});
  const apply=el('button',persistent?'Save for study':'Apply');apply.type='button';
  const update=()=>{apply.disabled=busy||fields.filter(f=>f.input.checked).length<(persistent?2:1)||(persistent&&!title.value.trim());if(remove)remove.disabled=busy||!chooser.value};
  fields.forEach(f=>f.input.onchange=update);
  if(persistent){
   error=el('p');error.className='seg-phase-error';error.setAttribute('role','alert');
   remove=el('button','Remove group');remove.type='button';
   const fill=()=>{const g=groups.find(g=>g.id===chooser.value);title.value=g?.name||'';if(g)fields.forEach(f=>f.input.checked=g.phases.includes(f.name));update()};
   chooser.onchange=fill;title.oninput=update;chooser.value=settings.groupId||'';fill();
   async function save(deleting){busy=true;apply.textContent=deleting?'Removing…':'Saving…';error.textContent='';update();chooser.disabled=title.disabled=true;fields.forEach(f=>f.input.disabled=true);
    try{const result=await settings.api('study-phase-group',{project:workflow.project,name:workflow.name,revision:workflow.phase_groups_revision||0,group_id:chooser.value||undefined,group_name:title.value,phases:fields.filter(f=>f.input.checked).map(f=>f.name),remove:deleting});Object.assign(workflow,{phase_groups:result.phase_groups,phase_groups_revision:result.phase_groups_revision});details.open=false;settings.onSaved?.(result.phase_groups.find(g=>g.id===result.group_id)||null)}
    catch(e){error.textContent=e.message}finally{busy=false;apply.textContent='Save for study';chooser.disabled=title.disabled=false;fields.forEach(f=>f.input.disabled=false);update()}
   }
   apply.onclick=()=>save(false);remove.onclick=()=>save(true);box.append(apply,remove,error);
  }else{apply.onclick=()=>{const names=fields.filter(f=>f.input.checked).map(f=>f.name);if(names.length){details.open=false;onApply(names)}};box.append(apply)}
  update();return details;
 }
 function wheelAction(event,mode='trackpad'){
  const unit=event.deltaMode===1?16:event.deltaMode===2?800:1;
  const dx=(event.deltaX||0)*unit,dy=(event.deltaY||0)*unit;
  return{zoom:Boolean(event.ctrlKey||event.metaKey||(mode==='mouse'?!event.shiftKey:event.shiftKey)),dx,dy,delta:dy||dx};
 }
 const minimumZoom=(width,height,imageWidth,imageHeight)=>.9*Math.min(width/imageWidth,height/imageHeight);
 function constrainView(view,width,height,imageWidth,imageHeight,sharedMinimum=null){
  const minimum=sharedMinimum??minimumZoom(width,height,imageWidth,imageHeight),scale=Math.max(minimum,Math.min(Math.max(32,minimum/.9),view.scale));
  const center=(value,size,viewport)=>{const half=viewport/(2*scale);return half>=size/2?size/2:Math.max(half,Math.min(size-half,value))};
  return{cx:center(view.cx,imageWidth,width),cy:center(view.cy,imageHeight,height),scale};
 }
 function zoomAt(view,factor,anchor,width,height,minimum=.02){
  const scale=Math.max(minimum,Math.min(Math.max(32,minimum/.9),view.scale*factor)),x=anchor[0]-width/2,y=anchor[1]-height/2;
  return{cx:view.cx+x/view.scale-x/scale,cy:view.cy+y/view.scale-y/scale,scale};
 }
 function changeViews(views,index,changes,sameImage,linkZoom=false,zooming=false){
  if(sameImage)views.forEach(v=>Object.assign(v,changes));
  else{Object.assign(views[index],changes);if(linkZoom&&zooming&&'scale' in changes)views.forEach((v,i)=>{if(i!==index)v.scale=changes.scale})}
 }
 let navigationFallback='trackpad';
 function getNavigation(fallback=navigationFallback){try{return localStorage.getItem('tem-segmentation-navigation')==='mouse'?'mouse':localStorage.getItem('tem-segmentation-navigation')==='trackpad'?'trackpad':fallback}catch{return fallback}}
 function setNavigation(mode){navigationFallback=mode==='mouse'?'mouse':'trackpad';try{localStorage.setItem('tem-segmentation-navigation',navigationFallback)}catch{}window.dispatchEvent(new CustomEvent('segmentation-navigation',{detail:navigationFallback}))}
 function zoomControl(name,onchange){const label=document.createElement('label'),select=document.createElement('select');label.textContent='Zoom';select.setAttribute('aria-label',name);for(const [value,text]of[['fit','Fit'],...[10,25,50,75,100,150,200,400,800,1600,3200].map(v=>[String(v),v+'%']),['custom','Custom']]){const o=document.createElement('option');o.value=value;o.textContent=text;o.disabled=value==='custom';select.append(o)}select.onchange=()=>onchange(select.value);label.append(select);return{label,select}}
 function syncZoom(select,scale,fit,minimum=.02){const percent=scale*100;for(const o of select.options)if(o.value!=='fit'&&o.value!=='custom')o.disabled=Number(o.value)/100<minimum-1e-10;const preset=[...select.options].find(o=>o.value!=='fit'&&o.value!=='custom'&&Math.abs(Number(o.value)-percent)<.01);select.querySelector('[value=custom]').textContent=Number(percent.toFixed(1))+'%';select.value=fit?'fit':preset?.value||'custom'}
 function tiff(bytes,width,height,metadata){
  const encode=s=>new TextEncoder().encode(s+'\0'),desc=encode('ImageJ=1.54p\nunit='+metadata.calibration.unit+'\nsegmentation='+JSON.stringify(metadata)+'\n');
  const tags=[256,257,258,259,262,270,273,277,278,279,282,283,296,339],start=8+2+tags.length*12+4,descAt=start,xAt=(descAt+desc.length+1)&~1,yAt=xAt+8,dataAt=yAt+8;
  const buffer=new ArrayBuffer(dataAt+bytes.length),v=new DataView(buffer),out=new Uint8Array(buffer);out.set([73,73]);v.setUint16(2,42,true);v.setUint32(4,8,true);v.setUint16(8,tags.length,true);
  const entries={256:[4,1,width],257:[4,1,height],258:[3,1,8],259:[3,1,1],262:[3,1,1],270:[2,desc.length,descAt],273:[4,1,dataAt],277:[3,1,1],278:[4,1,height],279:[4,1,bytes.length],282:[5,1,xAt],283:[5,1,yAt],296:[3,1,1],339:[3,1,1]};
  tags.forEach((tag,i)=>{const at=10+12*i,[type,n,value]=entries[tag];v.setUint16(at,tag,true);v.setUint16(at+2,type,true);v.setUint32(at+4,n,true);if(type===3)v.setUint16(at+8,value,true);else v.setUint32(at+8,value,true)});
  out.set(desc,descAt);out.set(bytes,dataAt);
  [metadata.calibration.pixel_width,metadata.calibration.pixel_height].forEach((size,i)=>{const resolution=1/size,denominator=Math.max(1,Math.min(1e6,Math.floor(4e9/resolution)));v.setUint32(xAt+i*8,Math.round(resolution*denominator),true);v.setUint32(xAt+i*8+4,denominator,true)});
  return buffer;
 }
 function cutoffCurve(hist){const total=hist.reduce((a,b)=>a+b,0),curve=Array(hist.length);let selected=0;for(let t=hist.length-1;t>=0;t--){selected+=hist[t];curve[t]=total?100*selected/total:0}return curve}
 function renderCutoffChart(svg,channels,selected,cutoff,cutoffs=null){
  svg.replaceChildren();const W=1000,H=220,m={l:58,r:24,t:34,b:38},x=t=>m.l+t/100*(W-m.l-m.r),y=a=>H-m.b-a/100*(H-m.t-m.b);
  svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.setAttribute('aria-label','Selected area versus minimum probability; both axes run from zero to 100 percent');
  const add=(tag,attrs,text)=>{const e=svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg',tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));if(text!==undefined)e.textContent=text;svg.append(e);return e};
  const curves=channels.map(c=>cutoffCurve(c.hist));
  add('text',{x:m.l,y:18,fill:'#c8d5e1','font-size':12},cutoffs?'Application results · selected cutoffs marked':selected<0?'Phase probability curves · choose a phase to review its mask':channels[selected].name+' · '+curves[selected][cutoff].toFixed(2)+'% selected at ≥ '+cutoff+'% probability');
  for(let n=0;n<=100;n+=20){add('line',{x1:m.l,x2:W-m.r,y1:y(n),y2:y(n),stroke:'#354352'});add('text',{x:m.l-8,y:y(n)+4,'text-anchor':'end',fill:'#a8b9ca','font-size':11},n+'%');add('text',{x:x(n),y:H-m.b+18,'text-anchor':'middle',fill:'#a8b9ca','font-size':11},n)}
  add('text',{x:W/2,y:H-3,'text-anchor':'middle',fill:'#c8d5e1','font-size':12},'Minimum phase probability (%)');
  curves.forEach((curve,i)=>add('polyline',{points:curve.map((v,t)=>`${x(t)},${y(v)}`).join(' '),fill:'none',stroke:channels[i].color,'stroke-width':selected===i?3:2,opacity:selected<0||selected===i?1:.2,'data-phase':channels[i].name}));
  if(cutoffs)curves.forEach((curve,i)=>{const cut=cutoffs[i],color=channels[i].color;add('line',{x1:x(cut),x2:x(cut),y1:m.t,y2:H-m.b,stroke:color,opacity:.5});add('circle',{cx:x(cut),cy:y(curve[cut]),r:5,fill:color})});
  if(selected>=0){const color=channels[selected].color,percent=curves[selected][cutoff];add('line',{x1:x(cutoff),x2:x(cutoff),y1:m.t,y2:H-m.b,stroke:color,'stroke-dasharray':'4 3'});add('circle',{cx:x(cutoff),cy:y(percent),r:5,fill:color});const right=cutoff>80;add('text',{x:x(cutoff)+(right?-10:10),y:Math.max(m.t+14,Math.min(H-m.b-8,y(percent)-10)),fill:color,'font-size':14,'font-weight':700,'text-anchor':right?'end':'start'},percent.toFixed(2)+'%')}
 }
 function download(name,blob){const link=document.createElement('a'),url=URL.createObjectURL(blob);link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
 if(typeof module==='object')module.exports={phaseGroups,phaseOptions,linkedMask,maskArea,combinePhases,area,cutoffCurve,threshold,tiff,wheelAction,zoomAt,minimumZoom,constrainView,changeViews};
 if(typeof document==='undefined')return;
 async function pixels(base64){const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);const rgba=ctx.getImageData(0,0,c.width,c.height).data;return{image,gray:Uint8Array.from({length:c.width*c.height},(_,i)=>rgba[i*4])}}
 async function mount(root,data,isCurrent=()=>true,choices=[],options={}){
  const entries=data.entries||data.versions.map(v=>({...v,study:data.study,raw:data.raw}));
  const sameImage=data.same_image??true,letters=['A','B','C','D'],colors=['#65b9ff','#ffb775','#bda0ff','#73dbb1'];
  const rawCache=new Map();
  const versions=await Promise.all(entries.map(async v=>{if(!rawCache.has(v.study.id))rawCache.set(v.study.id,pixels(v.raw));const channels=await Promise.all((v.phases||[{name:data.channel,score:v.score,hist:v.hist}]).map(async c=>({...c,...await pixels(c.score)})));const raw=await rawCache.get(v.study.id);if(channels.some(c=>c.gray.length!==raw.gray.length))throw new Error('Mask and image dimensions differ.');return{...v,...channels[0],channels,raw}}));
  if(!isCurrent())return null;root.replaceChildren();root.className='seg-viewer'+(options.single?' seg-output-viewer':'');
  const cuts=versions.map((_,i)=>data.selection?.cutoffs?.[i]??70),multi=versions[0].channels.length>1;
  const phaseCuts=versions.map((v,i)=>Object.fromEntries(v.channels.map(c=>[c.name,Math.max(0,Math.min(100,Math.round(data.selection?.phase_cutoffs?.[i]?.[c.name]??cuts[i])))])));
  cuts.forEach((_,i)=>cuts[i]=phaseCuts[i][versions[i].channels[0].name]);
  const masks=[],areas=[];
  const views=versions.map((v,i)=>({cx:v.study.width/2,cy:v.study.height/2,scale:0,...(data.selection?.views?.[i]||data.selection?.view)}));
  let opacity=data.selection?.opacity??.55,mode=data.selection?.display||'overlay',linked=Boolean(data.selection?.link_cutoffs),blink=false,peek=false,raf=0,computeFrame=0,destroyed=false;
  let linkZoom=false;if(!sameImage&&!options.single){try{linkZoom=localStorage.getItem('tem-segmentation-comparison-link-zoom')==='true'}catch{}linkZoom=data.selection?.link_zoom??linkZoom}
  const phaseFields=[],captions=[],canvases=[],buffers=[],observers=[],zoomPickers=[];
  const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
  function button(text,action){const b=node('button',text);b.type='button';b.onclick=action;return b}
  const controls=node('div');controls.className='seg-row seg-comparison-tools';if(!options.single)root.append(controls);
  const navigationLabel=node('label','Navigation'),navigation=node('select');navigation.setAttribute('aria-label','Comparison navigation');
  for(const mode of ['trackpad','mouse']){const o=node('option',mode==='mouse'?'Mouse':'Trackpad');o.value=mode;navigation.append(o)}
  navigation.value=getNavigation(data.selection?.navigation||'trackpad');navigation.onchange=()=>setNavigation(navigation.value);
  const navigationChanged=e=>{navigation.value=e.detail};window.addEventListener('segmentation-navigation',navigationChanged);navigationLabel.append(navigation);
  const link=node('label');link.className='seg-check';const check=node('input');check.type='checkbox';check.checked=linked;check.onchange=()=>{linked=check.checked;if(linked){for(const c of versions[0].channels)selectCut(0,phaseCuts[0][c.name],c.name)}};link.append(check,document.createTextNode('Link panel cutoffs'));
  const opacityLabel=node('label','Opacity'),op=node('input');op.type='range';op.min=0;op.max=100;op.step=5;op.value=opacity*100;op.oninput=()=>{opacity=Number(op.value)/100;compute()};opacityLabel.append(op);
  const display=node('select');display.setAttribute('aria-label','Comparison display');for(const [value,text]of [['overlay','Overlay'],['mask','Mask'],...(!multi?[['probability','Probability']]:[]),...(sameImage&&versions.length>1?[['difference','Changed from A']]:[])]){const o=node('option',text);o.value=value;display.append(o)}if(multi&&mode==='probability')mode='overlay';display.value=mode;display.onchange=()=>{mode=display.value;compute()};
  const original=button('Hold original · Space',()=>{});original.title='Hold to hide the masks; release to restore them';original.setAttribute('aria-pressed','false');
  const showOriginal=value=>{peek=value;original.setAttribute('aria-pressed',String(value));schedule()};
  original.onpointerdown=e=>{if(e.button!==0)return;original.setPointerCapture(e.pointerId);showOriginal(true)};original.onpointerup=original.onpointercancel=original.onlostpointercapture=()=>showOriginal(false);
  original.onkeydown=e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();showOriginal(true)}};original.onkeyup=e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();showOriginal(false)}};
  const keyDown=e=>{if(root.getClientRects().length&&e.code==='Space'&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&!document.querySelector('dialog[open]')&&!e.target.closest('input,select,textarea,button,a,[contenteditable]')){e.preventDefault();showOriginal(true)}};
  const keyUp=e=>{if(e.code==='Space')showOriginal(false)},blur=()=>showOriginal(false);
  document.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('blur',blur);
  controls.append(...(options.single?[]:[navigationLabel]),display,opacityLabel,...(options.single||versions.length===1?[]:[link]),original);
  const viewNotice=node('span',sameImage?'Linked pan / zoom':'Independent pan');
  if(!sameImage&&!options.single){const zoomLink=node('label','Link zoom'),zoomCheck=node('input');zoomLink.className='seg-check';zoomLink.title='Share zoom percentages; pan each image independently. Fit fits each image separately. This does not match physical magnification.';zoomCheck.type='checkbox';zoomCheck.checked=linkZoom;zoomCheck.setAttribute('aria-label','Link zoom');zoomCheck.onchange=()=>{linkZoom=zoomCheck.checked;try{localStorage.setItem('tem-segmentation-comparison-link-zoom',String(linkZoom))}catch{}if(linkZoom){const rect=canvases[0].getBoundingClientRect();setView(0,{scale:views[0].scale||Math.min(rect.width/versions[0].study.width,rect.height/versions[0].study.height)},true)}else schedule()};zoomLink.append(zoomCheck);controls.append(zoomLink)}
  if(!options.single&&versions.length>1)controls.append(viewNotice);
  function zoomMinimum(index){const min=i=>{const rect=canvases[i].getBoundingClientRect(),v=versions[i].study;return minimumZoom(rect.width,rect.height,v.width,v.height)};return linkZoom?Math.max(...canvases.map((_,i)=>min(i))):min(index)}
  function setView(index,changes,zooming=false){if(linkZoom&&zooming&&changes.scale){const minimum=zoomMinimum(index);changes={...changes,scale:Math.max(minimum,Math.min(Math.max(32,minimum/.9),changes.scale))}}changeViews(views,index,changes,sameImage,linkZoom,zooming);schedule()}
  function addZoomControls(host,index,label){const v=versions[index],picker=zoomControl(label,value=>setView(index,value==='fit'?{cx:v.study.width/2,cy:v.study.height/2,scale:0}:{scale:Number(value)/100},true));zoomPickers[index]=picker;host.append(picker.label);if(!options.single)host.append(button('Fit',()=>setView(index,{cx:v.study.width/2,cy:v.study.height/2,scale:0},true)),button('100%',()=>setView(index,{scale:1},true)),button('+',()=>zoom(index,1.5)),button('−',()=>zoom(index,1/1.5)))}
  if(sameImage){addZoomControls(controls,0,'Comparison zoom');const hold=button('Hold A',()=>{});hold.onpointerdown=e=>{hold.setPointerCapture(e.pointerId);blink=true;schedule()};hold.onpointerup=hold.onpointercancel=()=>{blink=false;schedule()};if(versions.length>1)controls.append(hold)}
  const pair=node('div');pair.className='seg-view-pair';pair.style.setProperty('--comparison-count',versions.length);root.append(pair);
  versions.forEach((version,i)=>{
   const col=node('section'),header=node('header'),title=node('h3',letters[i]+' · '+version.study.name),model=node('div',version.display_classifier_label||version.classifier_label||version.label),caption=node('strong'),canvas=node('canvas');
   col.style.setProperty('--comparison-color',colors[i]);col.className='seg-comparison-card';header.className='seg-comparison-heading';model.className='seg-panel-model';caption.className='selected-area';canvas.setAttribute('aria-label',letters[i]+' · '+version.study.name+' comparison image');canvas.tabIndex=0;
   const badges=node('span');badges.className='seg-panel-badges';header.append(title,model,badges);title.title=title.textContent;model.title=model.textContent;
   if(version.self_applied){const explanation='Self-applied: this image helped train this classifier. This is training feedback, not independent validation.';if(window.SegmentationImagePreview)badges.append(SegmentationImagePreview.badge('S',explanation));else{const badge=node('span','S');badge.className='seg-self-badge';badge.title=explanation;badge.tabIndex=0;badges.append(badge)}}
   const warningText=version.display_model_warning??version.model_warning;if(warningText){const warning=node('span','!');warning.className='seg-model-warning';warning.title=warningText;warning.setAttribute('aria-label',warningText);warning.tabIndex=0;badges.append(warning);model.textContent+=' · '+warningText;model.title=model.textContent}
   if(choices[i]){choices[i].title='Choose the image and classifier for panel '+letters[i];header.append(choices[i])}col.append(header);
   const cutoffRow=node('div');cutoffRow.className='seg-panel-mask'+(multi?' seg-linked-mask':'');
   version.channels.forEach(channel=>{
    const cutoff=node('label',multi?channel.name+' (%)':'Cutoff (%)');cutoff.className='seg-panel-cutoff';const field=node('input');field.type='number';field.min=0;field.max=100;field.step=1;field.value=phaseCuts[i][channel.name];field.setAttribute('aria-label',letters[i]+' '+channel.name+' probability cutoff percent');field.oninput=()=>{if(field.value!=='')selectCut(i,Number(field.value),channel.name)};
    const range=node('input');range.type='range';range.min=0;range.max=100;range.step=1;range.value=field.value;range.setAttribute('aria-label',letters[i]+' '+channel.name+' cutoff slider');range.oninput=()=>selectCut(i,Number(range.value),channel.name);phaseFields.push({i,name:channel.name,field,range});cutoff.append(field,range);cutoffRow.append(cutoff);
   });cutoffRow.append(caption);col.append(cutoffRow);
   const nav=node('div');nav.className='seg-row seg-panel-navigation';
   if(!sameImage){addZoomControls(nav,i,letters[i]+' zoom');if(!options.single)col.append(nav)}
   col.append(canvas);pair.append(col);captions.push(caption);canvases.push(canvas);buffers.push(node('canvas'));
   const exports=node('div');exports.className='seg-row';exports.append(button('Mask TIFF',()=>exportMask(i,'tif')),button('Mask PNG',()=>exportMask(i,'png')),button('Overlay PNG',()=>exportMask(i,'overlay')));
   if(options.single){
    const popup=node('div');popup.className='seg-output-options';popup.popover='auto';popup.setAttribute('aria-label',version.study.name+' view and export options');
    const more=button('View & export',()=>{if(popup.matches(':popover-open'))popup.hidePopover();else{popup.showPopover();const rect=more.getBoundingClientRect(),box=popup.getBoundingClientRect();popup.style.left=Math.max(8,Math.min(rect.right-box.width,window.innerWidth-box.width-8))+'px';popup.style.top=Math.max(8,rect.top-box.height-6)+'px'}});
    more.setAttribute('aria-expanded','false');popup.addEventListener('toggle',()=>more.setAttribute('aria-expanded',String(popup.matches(':popover-open'))));
    original.textContent='Hold original';original.title='Hold to show the original image. Space also hides the mask.';
    nav.append(original,more);popup.append(controls,exports);col.append(nav,popup);
   }else col.append(exports);
  });
  const note=node('p',(multi?'Linked mask = pixels passing any selected phase cutoff; overlaps count once. ':'')+'Areas cover each complete specimen crop at every zoom level. Probability cutoffs are model-score thresholds.'+(sameImage&&versions.length>1?' Changed from A: magenta = A only; cyan = this panel only.':''));note.className='hint';if(!options.single)root.append(note);
  const details=node('details'),summary=node('summary','Compare training settings'),table=node('table');details.append(summary,table);if(!options.single)root.append(details);
  const rows=[['Setting',...versions.map((v,i)=>letters[i]+' · '+(v.display_classifier_label||v.classifier_label||v.label))],...Object.keys(versions[0].settings).map(k=>[k.replaceAll('_',' '),...versions.map(v=>Array.isArray(v.settings[k])?v.settings[k].join(', ').replaceAll('_',' '):String(v.settings[k]))]),['Saved strokes',...versions.map(v=>Object.entries(v.stroke_counts||{}).map(([k,n])=>k+': '+n).join(', ')||'Unavailable')]];
  rows.forEach((row,i)=>{const tr=node('tr');if(i&&new Set(row.slice(1)).size>1)tr.className='seg-difference';row.forEach(text=>tr.append(node(i?'td':'th',text)));table.append(tr)});
  const legend=node('div');legend.className='seg-chart-legend';versions.forEach((v,i)=>{const item=node('span',letters[i]+' · '+v.study.name+' · '+(v.display_classifier_label||v.classifier_label||v.label));item.style.color=colors[i];legend.append(item)});if(!options.single)root.append(legend);
  const charts=node('div');charts.className='seg-chart-grid';if(!options.single)root.append(charts);const chartNodes=(options.single?[]:multi?[false]:[false,true]).map(()=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('role','img');charts.append(svg);return svg});
  if(!options.single)root.append(button('Export cutoff settings',()=>download('segmentation-cutoffs.json',new Blob([JSON.stringify(metadata(),null,2)],{type:'application/json'}))));
  function metadata(){return{channel:data.channel,phase_group:data.phase_group||null,same_image:sameImage,versions:versions.map((v,i)=>({id:v.id,study:v.study,label:v.label,model_ref:v.model_ref,classifier:v.classifier_label,model_sha256:v.model_sha256,training_signature:v.training_signature,self_applied:v.self_applied,training_image_ids:v.training_image_ids,settings:v.settings,cutoff_percent:multi?null:cuts[i],phases:v.channels.map(c=>({name:c.name,cutoff_percent:phaseCuts[i][c.name],selected_area_percent:area(c.hist,phaseCuts[i][c.name])})),combination:multi?'union':'single',selected_area_percent:areas[i]})),scope:'complete specimen ROI of each image',exported_at:new Date().toISOString()}}
  function selectCut(i,value,name=versions[i].channels[0].name){const cut=Math.max(0,Math.min(100,Math.round(value||0)));phaseCuts[i][name]=cut;if(linked)phaseCuts.forEach(row=>{if(name in row)row[name]=cut});cuts.forEach((_,j)=>cuts[j]=phaseCuts[j][versions[j].channels[0].name]);phaseFields.forEach(f=>f.field.value=f.range.value=phaseCuts[f.i][f.name]);if(!computeFrame)computeFrame=requestAnimationFrame(()=>{computeFrame=0;if(!destroyed)compute()})}
  function selectionState(){return{cutoffs:cuts.slice(),phase_cutoffs:phaseCuts.map(c=>({...c})),views:views.map(v=>({...v})),opacity,display:mode,navigation:navigation.value,link_zoom:linkZoom,link_cutoffs:linked}}
  function paint(index,target,displayMode=mode){const v=versions[index],w=v.study.width,h=v.study.height;target.width=w;target.height=h;const ctx=target.getContext('2d'),im=ctx.createImageData(w,h),out=im.data,scores=v.gray;
   for(let p=0;p<v.raw.gray.length;p++){const g=v.raw.gray[p],selected=Boolean(masks[index][p]);let r=g,green=g,b=g;if(displayMode==='mask')r=green=b=selected?255:0;else if(displayMode==='probability')r=green=b=Math.round(scores[p]*2.55);else if(displayMode==='difference'&&index>0&&sameImage){const aa=Boolean(masks[0][p]),bb=selected;if(aa!==bb){r=aa?255:50;green=aa?70:220;b=aa?200:255}}else if(selected){r=Math.round(g*(1-opacity));green=Math.round(g*(1-opacity)+189*opacity);b=Math.round(g*(1-opacity)+140*opacity)}out[p*4]=r;out[p*4+1]=green;out[p*4+2]=b;out[p*4+3]=255}ctx.putImageData(im,0,0);
  }
  function compute(){versions.forEach((v,i)=>{masks[i]=linkedMask(v.channels,phaseCuts[i]);areas[i]=maskArea(masks[i])});versions.forEach((v,i)=>{paint(i,buffers[i]);captions[i].textContent=areas[i].toFixed(2)+'%'+(multi?' combined area':' area');captions[i].title=v.channels.map(c=>c.name+' ≥ '+phaseCuts[i][c.name]+'%').join(' OR ')});renderCharts();schedule();options.onChange?.({cutoff:cuts[0],hist:versions[0].hist,area:areas[0],phases:versions[0].channels.map(c=>({name:c.name,cutoff:phaseCuts[0][c.name]})),selection:selectionState()})}
  function schedule(){if(!raf)raf=requestAnimationFrame(draw)}
  function draw(){raf=0;canvases.forEach((canvas,i)=>{const v=versions[i],view=views[i],w=v.study.width,h=v.study.height,rect=canvas.getBoundingClientRect(),dpr=window.devicePixelRatio||1,cw=Math.round(rect.width*dpr),ch=Math.round(rect.height*dpr);if(!cw||!ch)return;if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch}if(view.scale)Object.assign(view,constrainView(view,rect.width,rect.height,w,h,linkZoom?zoomMinimum(i):null));else{view.cx=w/2;view.cy=h/2}const scale=view.scale||Math.min(rect.width/w,rect.height/h),ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,rect.width,rect.height);if(zoomPickers[i])syncZoom(zoomPickers[i].select,scale,!view.scale,zoomMinimum(i));ctx.translate(rect.width/2,rect.height/2);ctx.scale(scale,scale);ctx.translate(-view.cx,-view.cy);ctx.imageSmoothingEnabled=scale<1;ctx.drawImage(peek?v.raw.image:buffers[blink&&sameImage?0:i],0,0)})}
  function zoom(i,factor,anchor){const canvas=canvases[i],v=versions[i],view=views[i],rect=canvas.getBoundingClientRect(),scale=view.scale||Math.min(rect.width/v.study.width,rect.height/v.study.height);setView(i,zoomAt({...view,scale},factor,anchor||[rect.width/2,rect.height/2],rect.width,rect.height,zoomMinimum(i)),true)}
  canvases.forEach((canvas,i)=>{let drag=null;const v=versions[i],scale=()=>views[i].scale||Math.min(canvas.clientWidth/v.study.width,canvas.clientHeight/v.study.height);canvas.onpointerdown=e=>{if(e.button!==0)return;drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)};canvas.onpointermove=e=>{if(!drag)return;const s=scale();setView(i,{scale:s,cx:views[i].cx-(e.clientX-drag[0])/s,cy:views[i].cy-(e.clientY-drag[1])/s});drag=[e.clientX,e.clientY]};canvas.onpointerup=canvas.onpointercancel=()=>{drag=null};canvas.addEventListener('wheel',e=>{e.preventDefault();const action=wheelAction(e,navigation.value);if(action.zoom){const rect=canvas.getBoundingClientRect();zoom(i,Math.exp(-action.delta*.012),[e.clientX-rect.left,e.clientY-rect.top])}else{const s=scale();setView(i,{scale:s,cx:views[i].cx+action.dx/s,cy:views[i].cy+action.dy/s})}},{passive:false});const observer=new ResizeObserver(schedule);observer.observe(canvas);observers.push(observer)});
  function renderCharts(){
   if(multi){const rows=versions.flatMap((v,i)=>v.channels.map((c,j)=>({...c,name:letters[i]+' · '+c.name,color:colors[(i*v.channels.length+j)%colors.length],cut:phaseCuts[i][c.name]})));for(const svg of chartNodes)renderCutoffChart(svg,rows,-1,70,rows.map(c=>c.cut));return}
   const curves=versions.map(v=>Array.from({length:101},(_,t)=>area(v.hist,t)));
   chartNodes.forEach((svg,detail)=>{svg.replaceChildren();const W=640,H=390,m={l:52,r:28,t:34,b:48},lo=detail?Math.max(0,Math.min(...cuts)-10):0,hi=detail?Math.min(100,Math.max(Math.max(...cuts)+10,lo+20)):100,ymax=detail?Math.max(10,Math.min(100,Math.ceil(Math.max(...curves.map(c=>c[lo]))*1.1/5)*5)):100;
    const x=t=>m.l+(t-lo)/(hi-lo)*(W-m.l-m.r),y=v=>H-m.b-v/ymax*(H-m.t-m.b);svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.setAttribute('aria-label',(detail?'Selected cutoff range':'Full cutoff range')+'; selected area axis starts at zero');
    const add=(tag,attrs,text)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;svg.append(n);return n};
    add('text',{x:m.l,y:20,fill:'#eef4fa','font-size':14},detail?'Selected cutoffs · area (%)':'Full range · area (%)');
    for(let i=0;i<=5;i++){const v=i*ymax/5;add('line',{x1:m.l,x2:W-m.r,y1:y(v),y2:y(v),stroke:'#354352'});add('text',{x:m.l-8,y:y(v)+4,fill:'#a8b9ca','text-anchor':'end','font-size':12},Number(v.toFixed(1)))}
    const step=detail?5:20;for(let t=Math.ceil(lo/step)*step;t<=hi;t+=step){add('line',{x1:x(t),x2:x(t),y1:m.t,y2:H-m.b,stroke:'#354352'});add('text',{x:x(t),y:H-m.b+20,fill:'#a8b9ca','text-anchor':'middle','font-size':12},t)}
    add('text',{x:W/2,y:H-7,fill:'#c8d5e1','text-anchor':'middle','font-size':13},'Probability cutoff (%)');
    curves.forEach((curve,i)=>{add('polyline',{points:curve.map((v,t)=>t>=lo&&t<=hi?`${x(t)},${y(v)}`:'').filter(Boolean).join(' '),fill:'none',stroke:colors[i],'stroke-width':2.5});add('line',{x1:x(cuts[i]),x2:x(cuts[i]),y1:m.t,y2:H-m.b,stroke:colors[i],opacity:.55});if(detail)add('text',{x:x(cuts[i]),y:m.t+14+i*14,fill:colors[i],'font-size':13,'text-anchor':'middle'},letters[i]+' '+cuts[i]+'%')});
    const used=[];cuts.forEach((cut,j)=>curves.forEach((curve,i)=>{const primary=i===j;add('circle',{cx:x(cut),cy:y(curve[cut]),r:primary?5:3,fill:colors[i],opacity:primary?1:.45});if(!detail)return;const left=j===0||x(cut)>W-110,tx=x(cut)+(left?-12:12);let ty=y(curve[cut]);for(let k=0;k<12;k++){const candidate=y(curve[cut])+Math.ceil(k/2)*21*(k%2?1:-1);if(candidate<m.t+28||candidate>H-m.b-8)continue;if(!used.some(p=>Math.abs(p[0]-tx)<80&&Math.abs(p[1]-candidate)<20)){ty=candidate;break}}used.push([tx,ty]);add('line',{x1:x(cut),y1:y(curve[cut]),x2:tx,y2:ty,stroke:colors[i],opacity:primary?1:.4});add('text',{x:tx,y:ty+4,fill:colors[i],stroke:'#171e27','stroke-width':3,'paint-order':'stroke','font-size':primary?16:12,'font-weight':primary?700:400,opacity:primary?1:.55,'text-anchor':left?'end':'start'},curve[cut].toFixed(2)+'%')}));
   });
  }
  function exportMask(i,kind){const v=versions[i],name=(v.study.name+'_'+v.label+'_'+v.channels.map(c=>c.name+'_P'+phaseCuts[i][c.name]).join('_OR_')).replace(/[^\w.-]/g,'_');if(kind==='tif'){const bytes=masks[i];download(name+'.tif',new Blob([tiff(bytes,v.study.width,v.study.height,{...metadata(),calibration:v.study.calibration,selected_image:v.study.id,selected_version:v.id,cutoff_percent:multi?null:cuts[i],phases:v.channels.map(c=>({name:c.name,cutoff_percent:phaseCuts[i][c.name],selected_area_percent:area(c.hist,phaseCuts[i][c.name])})),combination:multi?'union':'single',selected_pixels:bytes.reduce((a,b)=>a+(b?1:0),0)})],{type:'image/tiff'}));return}const c=node('canvas');paint(i,c,kind==='overlay'?'overlay':'mask');c.toBlob(blob=>download(name+'_'+kind+'.png',blob),'image/png')}
  compute();return{snapshot:()=>({...data,selection:selectionState()}),destroy:()=>{destroyed=true;document.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',blur);window.removeEventListener('segmentation-navigation',navigationChanged);cancelAnimationFrame(raf);cancelAnimationFrame(computeFrame);observers.forEach(o=>o.disconnect())}};
 }
 window.SegmentationViewer={phaseGroups,phaseOptions,linkedMask,maskArea,combinePhases,phasePicker,mount,download,area,cutoffCurve,renderCutoffChart,threshold,tiff,wheelAction,zoomAt,minimumZoom,constrainView,getNavigation,setNavigation,zoomControl,syncZoom,pixels};
})();
