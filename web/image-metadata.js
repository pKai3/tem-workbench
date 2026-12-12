/* Shared acquisition fields and footer evidence for Figures and Segmentation. */
(() => {
 'use strict';
 const fields=[['magnification','Magnification','×'],['voltage_kv','Voltage','kV'],['probe','Probe',''],['working_distance','WD','mm']];
 const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
 function ocrNotice(slot){
  if(slot.ocr_status==='missing')return 'Footer OCR unavailable. '+(slot.ocr_error||'See the Tesseract instructions in SETUP.md.');
  if(slot.ocr_status==='failed')return 'Footer OCR failed. '+(slot.ocr_error||'Check Tesseract and its English language data.');
  if(slot.footer_ocr_text)return '';
  if(slot.ocr_status==='not_applicable'||slot.footer_detected===false)return 'No footer detected for OCR.';
  if(slot.ocr_status==='no_text')return 'No footer text extracted.';
  if(slot.ocr_available===false)return 'Footer OCR was unavailable during inspection. See SETUP.md and reread the footer.';
  return 'No saved footer text. Reread the footer to check OCR.';
 }
 window.WorkbenchImageMetadata={
  ocrNotice,
  fields(metadata,changed,native=false){
   const host=document.createDocumentFragment();
   for(const [key,label,unit]of fields){
    const entry=metadata[key],field=node('label',key==='probe'&&entry?.kind?(entry.kind==='number'?'Probe No.':'Probe current'):label+(entry?.unit||unit?' · '+(entry?.unit||unit):''));
    const input=node('input');input.type='number';input.min='0.000001';input.step='any';input.value=entry?.value??'';input.placeholder='Unavailable';input.title=entry?.source||'Not found in the source image';
    const source=node('small',entry?.reported?entry.source+' reported '+entry.reported:entry?.source||'Not found');
    input.onchange=()=>{metadata[key]={value:Number(input.value)>0?Number(input.value):null,unit:entry?.unit||unit,source:'Manual',...(key==='probe'?{kind:entry?.kind||'number'}:{})};source.textContent='Manual';changed()};
    field.append(input,source);host.append(field);
   }
   const field=node('label','Acquired'),input=node('input'),source=node('small',metadata.acquisition_date?.source||(native?'Not recorded in DM4':'Not found in footer, TXT or TIFF'));
   input.type='date';input.value=metadata.acquisition_date?.value||'';input.onchange=()=>{metadata.acquisition_date={value:input.value||null,source:'Manual'};source.textContent='Manual';changed()};field.append(input,source);host.append(field);return host;
  },
  footer(slot,{native=false,isCropped=()=>true}={}){
   const host=node('section');host.className='fig-footer-evidence';const head=node('div');head.className='fig-footer-head';const title=node('strong'),toggle=node('button','Full size');toggle.type='button';toggle.setAttribute('aria-pressed','false');
   toggle.onclick=()=>{const expanded=host.classList.toggle('expanded');toggle.textContent=expanded?'Fit width':'Full size';toggle.setAttribute('aria-pressed',String(expanded))};head.append(title,toggle);
   const frame=node('div');frame.className='fig-footer-frame';const image=node('img'),note=node('span','No rows are trimmed at this crop boundary.');note.className='hint';image.alt='Original metadata bar for '+(slot.name||'this image');image.onerror=()=>{image.hidden=true;note.hidden=false;note.textContent='Metadata bar preview unavailable.'};frame.append(image,note);host.append(head,frame);
   if(!native){
    host.append(node('strong','Footer OCR text'));
    const notice=ocrNotice(slot);
    if(notice)host.append(node('p',notice));
    if(slot.footer_ocr_text)host.append(node('pre',slot.footer_ocr_text));
    if(slot.footer_ocr_raw_text&&slot.footer_ocr_raw_text!==slot.footer_ocr_text){const raw=node('details');raw.className='fig-ocr-raw';raw.append(node('summary','Uncorrected OCR'),node('pre',slot.footer_ocr_raw_text));host.append(raw)}
   }
   const update=()=>{const row=Number(slot.content_height??slot.height),trimmed=!!slot.path&&row>=1&&row<Number(slot.height);title.textContent=native?'Trimmed image rows':isCropped()?'Trimmed metadata bar':'Metadata bar retained';host.hidden=native&&!trimmed;image.hidden=!trimmed;note.hidden=trimmed;toggle.hidden=!trimmed;if(trimmed)image.src='/api/figures/footer?path='+encodeURIComponent(slot.path)+'&row='+row;else image.removeAttribute('src')};update();return{element:host,update};
  }
 };
})();
