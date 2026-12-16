/* One advisory heap estimate shared by the training summary and preflight. */
(() => {
 'use strict';
 const range=e=>e?.available?e.lower_gb.toFixed(1)+'–'+e.upper_gb.toFixed(1)+' GB':'Unavailable';
 function summary(rows,config){
  const entries=rows.map(row=>({...row,estimate:config.training_memory?.[row.id]}));
  const known=entries.filter(e=>e.estimate?.available),unknown=entries.length-known.length;
  const lower=Math.max(0,...known.map(e=>e.estimate.lower_gb)),upper=Math.max(0,...known.map(e=>e.estimate.upper_gb));
  const limit=Number(config.runtime?.memory_gb)||0;
  return{entries,lower,upper,limit,unknown,level:unknown||!limit?'unknown':limit<lower?'low':limit<upper?'tight':'normal'};
 }
 function stamp(rows,config){return JSON.stringify([config.runtime,rows.map(r=>[r.id,r.revision,r.training_images,config.training_memory?.[r.id]?.fingerprint,r.training_images?.map(id=>config.image_status?.[id]?.training)])])}
 if(typeof module==='object')module.exports={range,summary,stamp};
 if(typeof document==='undefined')return;
 window.SegmentationMemory={stamp,mount({host,openSettings,mode='train'}){
  const applying=mode==='apply',action=applying?'applying':'training';
  const node=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n};
  const button=node('button','','seg-memory-estimate'),dialog=node('dialog',undefined,'seg-memory-dialog'),heading=node('h2','Fiji RAM estimate'),message=node('p'),table=node('table'),body=node('tbody'),notes=node('p','Approximate Java heap needed for training and reviewing these images. Sets run one at a time; the overall range is the largest set, not their sum. Feature settings, labelled pixels and processing threads affect the estimate.','hint'),caution=node('p','This is guidance, not a guarantee. Fiji and other applications also need memory outside this limit. Only raise it if your computer has enough free RAM.','hint'),actions=node('div',undefined,'seg-row');
  heading.id='seg-memory-title-'+mode;dialog.setAttribute('aria-labelledby',heading.id);button.type='button';button.title='Estimated Fiji memory. Open for details and RAM settings.';host?.append(button);
  if(applying)notes.textContent='Estimated Java heap for each target crop using its selected classifier. Images run one at a time; the overall requirement is the largest estimate, not their sum. Existing results and queued jobs are reused without another memory check.';
  const head=node('thead'),headRow=node('tr');headRow.append(node('th',applying?'Target image / classifier':'Training set'),node('th','Estimated RAM'));head.append(headRow);table.append(head,body);
  const settings=node('button','Fiji RAM settings…'),cancel=node('button','Cancel'),proceed=node('button',applying?'Apply anyway':'Train anyway');proceed.className='seg-older-action';
  for(const b of [settings,cancel,proceed])b.type='button';actions.append(settings,cancel,proceed);dialog.append(heading,message,table,notes,caution,actions);document.body.append(dialog);
  let current=null,resolve=null;
  function finish(accepted){const done=resolve;resolve=null;dialog.close();done?.(accepted)}
  dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false)});dialog.addEventListener('close',()=>{if(dialog.open)return;const done=resolve;resolve=null;done?.(false)});
  cancel.onclick=()=>finish(false);proceed.onclick=()=>finish(true);settings.onclick=()=>{finish(false);openSettings()};
  function show(s,training){
   message.textContent=s.level==='low'?'The Fiji limit of '+s.limit+' GB looks too low. Increase it before '+action+', or continue at the risk of running out of memory.':s.level==='tight'?'The Fiji limit of '+s.limit+' GB is within the estimated range, with little headroom. Consider increasing it before '+action+'.':s.level==='unknown'?'A RAM estimate is unavailable for part of this '+(applying?'application':'training')+' plan. Check the Fiji limit before continuing.':'Fiji limit: '+s.limit+' GB. It meets this planning estimate; actual usage can vary.';
   body.replaceChildren();for(const e of s.entries){const tr=node('tr'),value=node('td',range(e.estimate));value.title=e.estimate?.available?e.estimate.feature_planes+' feature planes · '+(applying?e.estimate.width+' × '+e.estimate.height+' target px':e.estimate.training_images+' training images'):e.estimate?.reason||'Restart Workbench after Fiji jobs finish to enable RAM estimates.';const label=node('td',e.name);if(applying&&e.classifier_label)label.append(node('small',e.classifier_label,'hint'));tr.append(label,value);body.append(tr)}
   proceed.hidden=!training;cancel.textContent=training?'Cancel':'Close';dialog.showModal();(training?cancel:settings).focus();
  }
  button.onclick=()=>{if(current)show(current,false)};
  return{
   update(rows,config,pending=false){
    host.hidden=!rows.length;if(!rows.length)return;
    current=summary(rows,config);button.disabled=pending;
    button.textContent=pending?'Updating RAM estimate…':current.unknown?'RAM estimate unavailable · limit '+current.limit+' GB':'RAM ≈ '+current.lower.toFixed(1)+'–'+current.upper.toFixed(1)+' GB · limit '+current.limit+' GB'+(current.level==='low'?' · too low':current.level==='tight'?' · little headroom':'');
    button.classList.toggle('seg-memory-warning',!pending&&current.level!=='normal');
    button.title=pending?'Saving edits before updating the estimate.':(current.level==='low'?'Fiji memory limit looks too low. ':current.level==='tight'?'Fiji memory limit has little headroom. ':'')+'Open RAM estimate details and Fiji settings.';
   },
   async confirm(rows,config){const s=summary(rows,config);if(!rows.length||s.level==='normal')return true;return new Promise(done=>{resolve=done;show(s,true)})}
  };
 }};
})();
