/* The same acquisition metadata and footer evidence used by Figures. */
(() => {
 'use strict';
 const n=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
 window.SegmentationDetails={mount({host,api,onRecrop}){
  let image=null,slot=null,mode='pixel',epoch=0,x=null,y=null,barValue=null,barWidth=null,barUnit=null;
  const factor=unit=>({nm:1,um:1000,'µm':1000,mm:1e6})[unit]||1;
  function input(parent,label,value,type='number'){const field=n('label',label),control=n('input');control.type=type;control.value=value??'';if(type==='number'){control.min='0.000001';control.step='any'}field.append(control);parent.append(field);return control}
  function render(){
   host.replaceChildren();const heading=n('h3','Source and calibration'),actions=n('div');actions.className='seg-row';
   const detect=n('button','Re-detect footer'),recrop=n('button','Change image / crop…');detect.type=recrop.type='button';detect.disabled=!slot.path;recrop.onclick=onRecrop;
   detect.onclick=async()=>{detect.disabled=true;error.textContent='Reading footer metadata…';const generation=epoch;try{const preserved=calibration();const info=await api('figures/inspect',{path:slot.path});if(generation!==epoch)return;if(slot.sha256&&info.sha256!==slot.sha256)throw new Error('The original image has changed. Add it as a new image before using it.');if(info.ocr_error)throw new Error(WorkbenchImageMetadata.ocrNotice(info));image={...image,calibration:preserved};if(mode==='bar'){slot.scale_nm=Number(barValue.value)*factor(barUnit.value);slot.bar_px=Number(barWidth.value);slot.scale_source='Manual'}const manual=Object.fromEntries(Object.entries(slot.metadata||{}).filter(([,entry])=>entry?.source==='Manual'));slot={...info,metadata:{...info.metadata,...manual},...(slot.scale_source==='Manual'?{scale_nm:slot.scale_nm,bar_px:slot.bar_px,scale_source:'Manual'}:{})};render()}catch(e){error.textContent=e.message}finally{detect.disabled=false}};
   actions.append(detect,recrop);const error=n('p');error.setAttribute('role','alert');host.append(heading,actions,error);
   const path=n('p',slot.path||'Original source unavailable; the specimen image is retained.');path.className='hint seg-source-path';host.append(path);
   const fields=n('div');fields.className='seg-detail-fields';slot.metadata??={};fields.append(WorkbenchImageMetadata.fields(slot.metadata,()=>{},/\.dm4$/i.test(slot.path||'')));host.append(fields);
   const cal=n('div');cal.className='seg-detail-fields';const label=n('label','Calibration'),select=n('select');for(const [value,text]of[['pixel','Pixel size'],['bar','Printed scale bar'],['none','Uncalibrated pixels']])select.add(new Option(text,value));select.value=mode;label.append(select);cal.append(label);
   const current=image.calibration,scale=factor(current.unit);x=input(cal,'Pixel size X · nm/px',current.pixel_width*scale);y=input(cal,'Pixel size Y · nm/px',current.pixel_height*scale);
   const unit=slot.scale_nm>=1e6?'mm':slot.scale_nm>=1000?'um':'nm';barValue=input(cal,'Printed bar value',slot.scale_nm?slot.scale_nm/factor(unit):'');const unitField=n('label','Unit');barUnit=n('select');for(const [v,t]of[['nm','nm'],['um','µm'],['mm','mm']])barUnit.add(new Option(t,v));barUnit.value=unit;unitField.append(barUnit);cal.append(unitField);barWidth=input(cal,'Printed bar width · px',slot.bar_px);
   const total=n('strong');total.className='seg-calibration-summary';
   const update=()=>{mode=select.value;for(const e of [x,y])e.disabled=mode!=='pixel';for(const e of [barValue,barUnit,barWidth])e.disabled=mode!=='bar';try{const c=calibration();total.textContent=mode==='none'?'Uncalibrated pixels':Number(c.pixel_width.toPrecision(7))+(c.pixel_height!==c.pixel_width?' × '+Number(c.pixel_height.toPrecision(7)):'')+' nm/px'}catch{total.textContent='Enter a positive calibration'}};
   select.onchange=update;for(const e of [x,y,barValue,barWidth,barUnit])e.addEventListener('input',update);update();host.append(cal,total);
   const roi=image.source.roi||[0,0,image.width,image.height],crop=n('p','Specimen crop: '+roi.join(', ')+' · '+image.width+' × '+image.height+' px');crop.className='hint';host.append(crop);
   const help=n('p','Calibration edits apply to this image and future exports. Saved training versions keep their original metadata. Changing the source or crop creates a new image.');help.className='hint';host.append(help);
   const footerSlot={...slot,content_height:roi[1]+roi[3]};host.append(WorkbenchImageMetadata.footer(footerSlot,{native:/\.dm4$/i.test(slot.path||'')}).element);
   const sidecar=slot.metadata_sidecar;host.append(n('p',sidecar?'TXT sidecar: '+sidecar.path.split(/[\\/]/).at(-1)+(sidecar.checks?.acquired_at?' · acquired '+sidecar.checks.acquired_at:''):'No matching TXT sidecar'));for(const warning of sidecar?.warnings||[])host.append(n('p',warning));
   const raw=n('details');raw.append(n('summary','Full source metadata'),n('pre',JSON.stringify({source:image.source,review:image.metadata_review,calibration:image.calibration},null,2)));host.append(raw);
  }
  function calibration(){if(mode==='none')return{pixel_width:1,pixel_height:1,unit:'pixel'};const a=mode==='bar'?Number(barValue.value)*factor(barUnit.value)/Number(barWidth.value):Number(x.value),b=mode==='bar'?a:Number(y.value);if(!Number.isFinite(a)||!Number.isFinite(b)||a<=0||b<=0)throw new Error('Enter a finite, positive pixel calibration.');return{pixel_width:a,pixel_height:b,unit:'nm'}}
  return{
   async open(record){const generation=++epoch;image=record;slot=null;host.replaceChildren(n('p','Reading source metadata…'));mode=record.calibration.unit==='pixel'?'none':record.metadata_review?.calibration_basis==='Printed scale bar'?'bar':'pixel';try{let info=record.source.preparation;if(!info&&record.source.path)info=await api('figures/inspect',{path:record.source.path});if(generation!==epoch)return;slot={...structuredClone(info||{}),...structuredClone(record.metadata_review||{}),path:record.source.path||info?.path};render()}catch(e){if(generation!==epoch)return;slot={...structuredClone(record.source.preparation||{}),...structuredClone(record.metadata_review||{}),path:record.source.path};render();host.prepend(n('p','Could not reread the source: '+e.message))}},
   values(){if(!slot)throw new Error('Wait for the image metadata to load.');const review={...slot,calibration_basis:mode==='bar'?'Printed scale bar':mode==='none'?'Uncalibrated pixels':'Manually reviewed pixel size'};if(mode==='bar'){review.scale_nm=Number(barValue.value)*factor(barUnit.value);review.bar_px=Number(barWidth.value);review.scale_source='Manual'}return{calibration:calibration(),metadata_review:review}}
  };
 }};
})();
