/* Shared Figures/Segmentation thumbnail tiles; source pixels remain untouched. */
(() => {
 'use strict';
 function browserFileType(row){
  const extension=(row.extension||row.name.match(/\.[^.]+$/)?.[0]||'').replace(/^\./,'').toLowerCase();
  return ['tif','tiff'].includes(extension)?'tiff':['jpg','jpeg'].includes(extension)?'jpeg':extension;
 }
 function previewUrl(row){const path=row.thumbnail_path||(browserFileType(row)==='dm4'?null:row.path);return path?'/api/figures/thumbnail?path='+encodeURIComponent(path):null}
 function browserTypeIcon(row){
  const badge=document.createElement('span'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  badge.className='image-browser-type';badge.title=row.image_kind==='diffraction'?'Diffraction':'Real space';badge.setAttribute('aria-hidden','true');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');
  const add=(tag,attrs)=>{const node=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);svg.append(node)};
  if(row.image_kind==='diffraction'){
   add('circle',{cx:12,cy:12,r:2.2});for(const [cx,cy] of [[5,5],[19,5],[5,19],[19,19],[12,3],[12,21],[3,12],[21,12]])add('circle',{cx,cy,r:1.1,fill:'currentColor',stroke:'none'});
  }else{add('rect',{x:2.5,y:3.5,width:19,height:17,rx:2});add('circle',{cx:8,cy:9,r:1.4,fill:'currentColor',stroke:'none'});add('path',{d:'M4 17l5-5 3 3 4-5 4 5'})}
  badge.append(svg);return badge;
 }
 function browserFormatIcon(row){
  const extension=(row.extension||row.name.match(/\.[^.]+$/)?.[0]||'').replace(/^\./,'').toUpperCase();
  const badge=document.createElement('span'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path'),text=document.createElement('span');
  badge.className='image-browser-format';badge.title=extension==='DM4'?'Original DM4 source · PNG thumbnail only':extension+' file';badge.setAttribute('aria-hidden','true');
  svg.setAttribute('viewBox','0 0 16 18');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.5');path.setAttribute('d','M3 1h7l3 3v13H3z M10 1v4h3');svg.append(path);
  text.textContent=extension;badge.append(svg,text);return badge;
 }
 function createTile(row,options={}){
   const tile=document.createElement('button');tile.type='button';tile.className='image-browser-tile';tile.title=row.path;
   const native=browserFileType(row)==='dm4';
   tile.setAttribute('aria-label',options.label||row.name);
   const picture=document.createElement('span');picture.className='image-browser-preview';
   const placeholder=document.createElement('span');placeholder.className='muted';placeholder.textContent=previewUrl(row)?'Loading preview…':'Create DM4 previews';picture.append(placeholder);
   if(previewUrl(row)){
   const image=document.createElement('img');image.alt='';image.loading='lazy';image.decoding='async';image.src=previewUrl(row);
   image.onload=()=>placeholder.hidden=true;image.onerror=()=>{placeholder.textContent='Preview unavailable';image.remove()};picture.append(image);
   }
   picture.append(browserTypeIcon(row),browserFormatIcon(row));
   if(!native){
   const sidecar=document.createElement('span');sidecar.className='image-browser-sidecar '+(row.has_sidecar?'available':'missing');
   sidecar.textContent='TXT';sidecar.title=row.has_sidecar?'Matching TXT sidecar available':'No matching TXT sidecar';
   sidecar.setAttribute('aria-hidden','true');picture.append(sidecar);
   }
   const name=document.createElement('strong');name.className='image-browser-name';
   const stem=row.name.replace(/\.[^.]+$/,''),match=stem.match(/^(.*?)[_\s-](\d+)$/);
   const description=document.createElement('span');description.className='image-browser-name-text';description.textContent=match?match[1]:stem;name.append(description);
   if(match){const number=document.createElement('span');number.className='image-browser-number';number.textContent='#'+match[2];name.append(number)}
   const group=document.createElement('small');group.textContent=row.folder&&row.folder!=='.'?row.folder:row.sample||'Selected folder';group.title=row.relative_path||row.path;
   const metadata=document.createElement('small');metadata.className='fig-browser-metadata';
   metadata.textContent=options.metadata||'';
   tile.append(picture,name,group,metadata);
   return tile;
 }
 const api={fileType:browserFileType,previewUrl,createTile};
 if(typeof module==='object')module.exports=api;
 if(typeof window!=='undefined')window.WorkbenchImageBrowser=api;
})();
