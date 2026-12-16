const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('web/segmentation-models.js','utf8');
const fn=source.slice(source.indexOf('  async function applyRequests('),source.indexOf("  $('prediction-view').onclick="));
async function scenario({accept=true,reused=false,changed=false,move=false,force=false}={}){
 const fields={},events=[],jobs=[];let checks=0,confirmation;
 const images=[{id:'small',name:'Small'},{id:'large',name:'Large'}],config={application_memory_check:true,studies:images,jobs:[]};
 const current={config,sid:'small',path:['project','study']};
 const context=vm.createContext({context:()=>current,requireFiji:()=>false,applicationBusy:false,applicationMemory:null,reusedItems:[],predictionBatch:null,
  $:id=>fields[id]??={hidden:true,textContent:''},flush:async()=>events.push('save'),refresh:async()=>events.push('refresh'),render(){},
  assignedTo:()=>({ref:{artifact:'model'}}),modelVersion:()=>({shortName:'Classifier',family:{name:'Set 1'}}),predictionProgress:()=> 'Queued',
  window:{SegmentationMemory:{mount:()=>({confirm:async(rows,config)=>{events.push('confirm');confirmation={rows,config};if(move)current.path=['project','another'];return accept}})}},
  api:async(action,body)=>{
   events.push(action);
   if(action==='prediction-memory'){
    checks++;
    return{runtime:{memory_gb:8},entries:body.items.map((item,i)=>({id:String(i),study:item.study,name:item.study,model_ref:item.model_ref,selection:item.model_ref,
     reused:reused&&!body.force_rerun?'saved':null,estimate:{available:true,lower_gb:i?12:1,upper_gb:i?17:2,fingerprint:changed&&checks===2?'changed':'stable'}}))};
   }
   if(action==='run'){jobs.push(body);return{id:'job-'+jobs.length,state:'queued'}}
  }});
 vm.runInContext(fn,context);let result,error;
 try{result=await context.applyRequests(images.map(image=>({image,model_ref:{artifact:'model'}})),force)}catch(e){error=e}
 assert.equal(context.applicationBusy,false);
 return{jobs,result,error,events,confirmation,fields};
}
async function main(){
 let s=await scenario({accept:false});assert.equal(s.jobs.length,0);assert.equal(s.result,null);assert.equal(s.fields['prediction-notice'].hidden,true);
 assert.deepEqual(s.events.slice(0,4),['save','refresh','prediction-memory','confirm']);
 assert.equal(s.confirmation.rows.length,2,'A small training-sized image and larger target are checked together');
 assert.equal(s.confirmation.config.training_memory['1'].upper_gb,17);
 s=await scenario();assert.equal(s.jobs.length,2);assert.equal(s.jobs[1].memory_fingerprint,'stable');
 assert.equal(s.events.indexOf('run')>s.events.lastIndexOf('prediction-memory'),true,'Whole batch verified before any job');
 s=await scenario({changed:true});assert.match(s.error.message,/changed/);assert.equal(s.jobs.length,0);
 s=await scenario({move:true});assert.equal(s.jobs.length,0);assert.equal(s.fields['prediction-notice'].hidden,true);
 s=await scenario({reused:true});assert.equal(s.confirmation.rows.length,0,'Reused outputs do not request more RAM');
 s=await scenario({reused:true,force:true});assert.equal(s.confirmation.rows.length,2);assert.equal(s.jobs[0].force_rerun,true);

 const basic=fs.readFileSync('web/segmentation-basic.js','utf8'),apply=basic.slice(basic.indexOf('  async function applyAll(){'),basic.indexOf('  function openPicker('));
 let output=false;
 const context=vm.createContext({busy:false,scope:'study',requireFiji:()=>false,flush:async()=>{},refresh:async()=>{},render(){},
  context:()=>({config:{guided_training:true,studies:[{id:'large'}]}}),rows:()=>[],planState:()=>({applicable:[{targets:['large'],model:{ref:{artifact:'model'}}}],total:1}),
  models:()=>({applyRequests:async()=>null}),setMode:()=>output=true,$:()=>({})});
 vm.runInContext(apply,context);await context.applyAll();assert.equal(output,false,'Cancel keeps Prepare/Train in place and queues no later sets');
 console.log('Application RAM: all targets checked before queueing, reuse, force, cancellation, changed inputs and scope passed.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
