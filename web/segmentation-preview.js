/* One lazy, viewport-bounded preview for image labels in either Prepare view. */
(() => {
 'use strict';
 const popup=document.createElement('aside'),image=document.createElement('img'),name=document.createElement('strong'),note=document.createElement('span');
 popup.id='seg-image-preview';popup.popover='manual';popup.setAttribute('role','tooltip');
 popup.append(image,name,note);document.body.append(popup);
 let anchor=null,timer=0,generation=0;
 const preference='tem-segmentation-prepare-thumbnails',toggles=[...document.querySelectorAll('[data-seg-thumbnail-toggle]')];
 let thumbnails=window.WorkbenchWorkspace.readRaw(preference)!=='off';
 function setThumbnails(enabled,persist=false){
  thumbnails=enabled;document.body.dataset.segThumbnails=enabled?'on':'off';
  for(const toggle of toggles)toggle.checked=enabled;
  if(enabled)for(const thumbnail of document.querySelectorAll('.seg-image-thumb'))if(!thumbnail.getAttribute('src'))thumbnail.src=thumbnail.dataset.src;
  if(persist)window.WorkbenchWorkspace.writeRaw(preference,enabled?'on':'off');
 }
 for(const toggle of toggles)toggle.addEventListener('change',()=>setThumbnails(toggle.checked,true));
 setThumbnails(thumbnails);
 function hide(){clearTimeout(timer);generation++;if(anchor)anchor.removeAttribute('aria-describedby');anchor=null;if(popup.matches(':popover-open'))popup.hidePopover();image.removeAttribute('src')}
 function position(){
  if(!anchor?.isConnected){hide();return}
  const rect=anchor.getBoundingClientRect(),box=popup.getBoundingClientRect(),gap=10;
  const left=Math.max(gap,Math.min(rect.left,window.innerWidth-box.width-gap));
  const below=rect.bottom+gap,top=below+box.height<=window.innerHeight-gap?below:Math.max(gap,rect.top-box.height-gap);
  popup.style.left=left+'px';popup.style.top=top+'px';
 }
 function show(target,delay=160){
  if(anchor===target)return;hide();anchor=target;const epoch=generation;
  timer=setTimeout(()=>{
   if(epoch!==generation||!anchor?.isConnected)return;
   name.textContent=target.dataset.previewTitle;note.textContent='Loading preview…';image.hidden=true;image.alt='';
   image.onload=()=>{if(epoch!==generation)return;image.hidden=false;note.textContent=target.dataset.previewMetadata||'';position()};
   image.onerror=()=>{if(epoch===generation){note.textContent='Preview unavailable';position()}};
   image.src='/api/segmentation/image?study='+encodeURIComponent(target.dataset.previewImage);
   target.setAttribute('aria-describedby',popup.id);popup.showPopover();position();
  },delay);
 }
 const label=target=>target instanceof Element?target.closest('[data-preview-image]'):null;
 document.addEventListener('pointerover',event=>{const target=label(event.target);if(target&&event.pointerType!=='touch')show(target)});
 document.addEventListener('pointerout',event=>{const target=label(event.target);if(target&&target===anchor&&!target.contains(event.relatedTarget)&&!target.contains(document.activeElement))hide()});
 document.addEventListener('focusin',event=>{const target=label(event.target);if(target)show(target,0)});
 document.addEventListener('focusout',event=>{if(label(event.target)===anchor)hide()});
 document.addEventListener('pointerdown',hide,true);document.addEventListener('click',hide,true);
 document.addEventListener('keydown',event=>{if(event.key==='Escape')hide()});
 document.addEventListener('scroll',hide,true);window.addEventListener('resize',hide);window.addEventListener('blur',hide);
 let badgeSequence=0;
 function badge(text,description,css='seg-self-badge'){
  const wrapper=document.createElement('span'),button=document.createElement('button'),tip=document.createElement('span');
  wrapper.className='seg-badge-help';button.type='button';button.className=css;button.textContent=text;button.setAttribute('aria-label',description);
  tip.className='seg-badge-popup';tip.id='seg-badge-help-'+(++badgeSequence);tip.popover='auto';tip.setAttribute('role','tooltip');tip.textContent=description;button.setAttribute('aria-describedby',tip.id);
  const show=()=>{if(!tip.matches(':popover-open'))tip.showPopover();const r=button.getBoundingClientRect(),box=tip.getBoundingClientRect();tip.style.left=Math.max(8,Math.min(r.left,innerWidth-box.width-8))+'px';tip.style.top=(r.bottom+box.height+8<innerHeight?r.bottom+6:Math.max(8,r.top-box.height-6))+'px'};
  const close=()=>{if(tip.matches(':popover-open'))tip.hidePopover()};
  button.onpointerenter=show;button.onfocus=show;button.onclick=e=>{e.stopPropagation();show()};button.onpointerleave=()=>{if(document.activeElement!==button)close()};button.onblur=close;
  wrapper.append(button,tip);return wrapper;
 }
 window.SegmentationImagePreview={badge,attach(target,image){
  target.dataset.previewImage=image.id;target.dataset.previewTitle=image.name;target.dataset.previewMetadata=image.width+' × '+image.height+' px';
  const thumbnail=document.createElement('img'),label=document.createElement('span');
  thumbnail.className='seg-image-thumb';thumbnail.alt='';thumbnail.loading='lazy';thumbnail.decoding='async';thumbnail.width=56;thumbnail.height=44;
  thumbnail.dataset.src='/api/segmentation/image?study='+encodeURIComponent(image.id);if(thumbnails)thumbnail.src=thumbnail.dataset.src;
  thumbnail.onerror=()=>{thumbnail.hidden=true};label.textContent=target.textContent;label.className='seg-image-label-text';
  target.classList.add('seg-image-label');target.replaceChildren(thumbnail,label);return target;
 }};
})();
