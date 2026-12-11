/* One lazy, viewport-bounded preview for image labels in either Prepare view. */
(() => {
 'use strict';
 const popup=document.createElement('aside'),image=document.createElement('img'),name=document.createElement('strong'),note=document.createElement('span');
 popup.id='seg-image-preview';popup.popover='manual';popup.setAttribute('role','tooltip');
 popup.append(image,name,note);document.body.append(popup);
 let anchor=null,timer=0,generation=0;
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
 document.addEventListener('pointerout',event=>{const target=label(event.target);if(target&&target===anchor&&!target.contains(event.relatedTarget)&&document.activeElement!==target)hide()});
 document.addEventListener('focusin',event=>{const target=label(event.target);if(target)show(target,0)});
 document.addEventListener('focusout',event=>{if(label(event.target)===anchor)hide()});
 document.addEventListener('pointerdown',hide,true);document.addEventListener('click',hide,true);
 document.addEventListener('keydown',event=>{if(event.key==='Escape')hide()});
 document.addEventListener('scroll',hide,true);window.addEventListener('resize',hide);window.addEventListener('blur',hide);
 window.SegmentationImagePreview={attach(target,image){target.dataset.previewImage=image.id;target.dataset.previewTitle=image.name;target.dataset.previewMetadata=image.width+' × '+image.height+' px';return target}};
})();
