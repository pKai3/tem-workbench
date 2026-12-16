const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {summary,stamp}=require('../web/segmentation-memory.js');
const {planState}=require('../web/segmentation-basic.js');
const rows=[{id:'a',name:'Set 1',training_images:['i']},{id:'b',name:'Set 2',training_images:['j']}];
const config={runtime:{memory_gb:8,threads:2},training_memory:{a:{available:true,lower_gb:10,upper_gb:16,fingerprint:'one'},b:{available:true,lower_gb:5,upper_gb:7,fingerprint:'two'}}};
assert.equal(summary(rows,config).upper,16,'Sequential sets use peak range, not sum');
assert.equal(summary(rows,config).level,'low');
assert.equal(summary(rows,{...config,runtime:{memory_gb:12}}).level,'tight');
assert.equal(summary(rows,{...config,runtime:{memory_gb:16}}).level,'normal');
assert.equal(summary(rows,{runtime:{memory_gb:16}}).level,'unknown','Unavailable never means safe');
assert.equal(summary([{id:'b'}],config).level,'normal','Only rows being trained affect the warning');
assert.notEqual(stamp(rows,config),stamp(rows,{...config,runtime:{memory_gb:16}}));

class Node {
 constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.classList={toggle(){}};this.hidden=false}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
 setAttribute(k,v){this[k]=v}
 addEventListener(type,callback){this.listeners[type]=callback}
 showModal(){this.open=true}
 close(){this.open=false;this.listeners.close?.()}
 focus(){this.focused=true}
}
async function main(){
 const document={body:new Node('body'),createElement:tag=>new Node(tag)},window={};let opened=0;
 vm.runInNewContext(fs.readFileSync('web/segmentation-memory.js','utf8'),{document,window});
 const host=new Node('span'),ui=window.SegmentationMemory.mount({host,openSettings(){opened++}}),dialog=document.body.children[0],actions=dialog.children.at(-1);
 const [settings,cancel,proceed]=actions.children;
 ui.update(rows,config);assert.match(host.children[0].textContent,/10.0–16.0 GB.*too low/);
 ui.update(rows,config,true);assert.equal(host.children[0].disabled,true);assert.match(host.children[0].textContent,/Updating/);
 let decision=ui.confirm(rows,config);cancel.onclick();assert.equal(await decision,false);
 decision=ui.confirm(rows,config);settings.onclick();assert.equal(await decision,false);assert.equal(opened,1);
 decision=ui.confirm(rows,config);dialog.listeners.cancel({preventDefault(){}});assert.equal(await decision,false);
 decision=ui.confirm(rows,config);proceed.onclick();assert.equal(await decision,true);
 assert.equal(await ui.confirm([rows[1]],config),true);assert.equal(dialog.open,false,'No modal when the estimate fits');

 const source=fs.readFileSync('web/segmentation-basic.js','utf8');
 const olderHost=new Node('span');
 const legacy=vm.createContext({window:{},$:()=>olderHost});
 vm.runInContext(source.slice(source.indexOf('  const memoryApi='),source.indexOf('  const memoryRows='))+'memoryUI.update();',legacy);
 assert.match(olderHost.textContent,/Restart Workbench/,'An older running engine must not break the page when it cannot serve the new asset');
 const fn=source.slice(source.indexOf('  async function trainAll(){'),source.indexOf('  async function applyAll(){'));
 async function run(confirm,change){
  const cfg={...structuredClone(config),guided_training:true,studies:[{id:'i'}],classifiers:[],jobs:[],image_status:{i:{training:{strokes:2,classes:['A','B'],counts:[1,1],settings:{}}}}};
  const current={config:cfg,memoryPending:false},events=[],fields={};
  const context=vm.createContext({busy:false,scope:'study',requireFiji:()=>false,flush:async()=>events.push('save'),refresh:async()=>events.push('refresh'),context:()=>current,
   rows:()=>[rows[0]],planState,render(){},memoryRows:r=>r,memoryApi:{stamp},rowName:()=> 'Set 1',
   $:id=>fields[id]??={},api:async(action,body)=>{events.push('run');return{}},
   memoryUI:{confirm:async()=>{events.push('confirm');assert.deepEqual(events.slice(0,2),['save','refresh']);change?.(cfg,current,context);return confirm}}});
  vm.runInContext(fn,context);
  let error;try{await context.trainAll()}catch(e){error=e}
  assert.equal(context.busy,false,'Cancel/failure restores training controls');
  return{events,error};
 }
 let result=await run(false);assert.equal(result.events.includes('run'),false);
 result=await run(true);assert.equal(result.events.filter(e=>e==='run').length,1);assert.equal(result.error,undefined);
 result=await run(true,cfg=>cfg.runtime.memory_gb=16);assert.match(result.error.message,/changed/);assert.equal(result.events.includes('run'),false);
 result=await run(true,(_,current)=>current.memoryPending=true);assert.match(result.error.message,/changed/);assert.equal(result.events.includes('run'),false);
 result=await run(true,(_,__,context)=>context.scope='another');assert.equal(result.events.includes('run'),false);
 console.log('RAM guidance: estimates, sequential sets, save-before-check, cancellation, settings shortcut, override and stale-input guards passed.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
