/* Source-pixel crop editing, independent of automatic footer detection. */
(() => {
 'use strict';
 const valid=(roi,width,height)=>Array.isArray(roi)&&roi.length===4&&roi.every(Number.isInteger)&&roi[0]>=0&&roi[1]>=0&&roi[2]>=2&&roi[3]>=2&&roi[0]+roi[2]<=width&&roi[1]+roi[3]<=height;
 const point=(x,y,rect,width,height)=>[Math.round(Math.max(0,Math.min(width,(x-rect.left)*width/rect.width))),Math.round(Math.max(0,Math.min(height,(y-rect.top)*height/rect.height)))];
 function dragCrop(roi,start,end,handle,width,height){
  const dx=end[0]-start[0],dy=end[1]-start[1];
  if(handle==='move')return[Math.max(0,Math.min(width-roi[2],roi[0]+dx)),Math.max(0,Math.min(height-roi[3],roi[1]+dy)),roi[2],roi[3]];
  let [left,top,w,h]=roi,right=left+w,bottom=top+h;
  if(handle==='draw'){
   left=Math.min(start[0],end[0]);right=Math.max(start[0],end[0]);top=Math.min(start[1],end[1]);bottom=Math.max(start[1],end[1]);
   left=Math.min(left,width-2);top=Math.min(top,height-2);right=Math.max(left+2,right);bottom=Math.max(top+2,bottom);
  }else{
   if(handle.includes('w'))left=Math.max(0,Math.min(right-2,left+dx));
   if(handle.includes('e'))right=Math.min(width,Math.max(left+2,right+dx));
   if(handle.includes('n'))top=Math.max(0,Math.min(bottom-2,top+dy));
   if(handle.includes('s'))bottom=Math.min(height,Math.max(top+2,bottom+dy));
  }
  return[left,top,right-left,bottom-top];
 }
 if(typeof module!=='undefined')module.exports={valid,point,dragCrop};
 if(typeof document==='undefined')return;
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el};
 window.SegmentationCrop={valid,open({preview,width,height,roi,suggested,name='Image'}){
  return new Promise(resolve=>{
   const dialog=node('dialog'),heading=node('h2','Adjust crop · '+name),status=node('p'),stage=node('div'),image=node('img'),box=node('div'),fields=node('div'),actions=node('div'),help=node('p','Drag the crop to move it; drag its edges or corners to resize. Coordinates use original image pixels.');
   dialog.className='seg-crop-dialog';dialog.setAttribute('aria-label','Adjust specimen crop');heading.className='seg-crop-heading';status.setAttribute('role','status');status.textContent='Loading original image…';
   stage.className='seg-crop-stage';box.className='seg-crop-box';box.dataset.handle='move';image.alt='Original image for crop adjustment';image.draggable=false;
   fields.className=actions.className='seg-row';help.className='hint';
   let crop=valid(roi,width,height)?[...roi]:[0,0,width,height],drag=null,drawNew=false,loaded=false;
   const inputs=['X','Y','Width','Height'].map((label,i)=>{const field=node('label',label),input=node('input');input.type='number';input.step='1';input.min=i<2?'0':'2';input.setAttribute('aria-label','Crop '+label);input.oninput=()=>{crop=inputs.map(el=>Number(el.value));render(false)};field.append(input);fields.append(field);return input});
   const button=(label,action)=>{const b=node('button',label);b.type='button';b.onclick=action;actions.append(b);return b};
   const full=button('Full image',()=>{crop=[0,0,width,height];render()}),auto=button('Suggested crop',()=>{crop=[...suggested];render()}),draw=button('Draw new crop',()=>{drawNew=!drawNew;draw.setAttribute('aria-pressed',String(drawNew));stage.classList.toggle('drawing',drawNew)});
   full.title='Include every source pixel';auto.hidden=!valid(suggested,width,height);draw.setAttribute('aria-pressed','false');
   const apply=button('Use crop',()=>{if(loaded&&valid(crop,width,height)){dialog.returnValue='use';dialog.close()}});apply.className='primary';button('Cancel',()=>dialog.close());
   for(const handle of ['nw','n','ne','e','se','s','sw','w']){const grip=node('span');grip.className='seg-crop-handle '+handle;grip.dataset.handle=handle;grip.setAttribute('aria-hidden','true');box.append(grip)}
   function render(sync=true){
    const okay=valid(crop,width,height);apply.disabled=!loaded||!okay;box.hidden=!okay;
    if(okay){box.style.left=100*crop[0]/width+'%';box.style.top=100*crop[1]/height+'%';box.style.width=100*crop[2]/width+'%';box.style.height=100*crop[3]/height+'%'}
    if(sync)inputs.forEach((input,i)=>input.value=crop[i]);
    status.textContent=!loaded?'Loading original image…':okay?`${width} × ${height} px · crop ${crop[2]} × ${crop[3]} px`:'Enter a crop inside the image, at least 2 pixels per side.';
   }
   stage.onpointerdown=e=>{
    if(!loaded||e.button!==0||!valid(crop,width,height))return;
    e.preventDefault();const start=point(e.clientX,e.clientY,stage.getBoundingClientRect(),width,height);
    drag={roi:[...crop],start,handle:drawNew?'draw':e.target.dataset.handle||'draw',id:e.pointerId};stage.setPointerCapture(e.pointerId);
   };
   stage.onpointermove=e=>{if(!drag||e.pointerId!==drag.id)return;crop=dragCrop(drag.roi,drag.start,point(e.clientX,e.clientY,stage.getBoundingClientRect(),width,height),drag.handle,width,height);render()};
   stage.onpointerup=e=>{if(!drag)return;stage.onpointermove(e);drag=null;drawNew=false;draw.setAttribute('aria-pressed','false');stage.classList.remove('drawing');if(stage.hasPointerCapture(e.pointerId))stage.releasePointerCapture(e.pointerId)};
   stage.onpointercancel=()=>{if(drag){crop=drag.roi;drag=null;render()}};
   image.onload=()=>{loaded=true;render()};image.onerror=()=>{loaded=false;apply.disabled=true;status.textContent='The original preview could not be loaded. Close and retry.'};
   dialog.addEventListener('close',()=>{const result=dialog.returnValue==='use'?[...crop]:null;dialog.remove();resolve(result)},{once:true});
   stage.append(image,box);dialog.append(heading,actions,fields,status,stage,help);document.body.append(dialog);render();dialog.showModal();image.src=preview;
  });
 }};
})();
