const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {removedImageGroups,studyChoices,studyKey,basicWorkspace}=require('../web/segmentation.js');
const source=fs.readFileSync('web/segmentation.js','utf8');
const section=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject}};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const fields={},requests=[],decodes=[],saves=[],storage=new Map();
 const node=()=>({value:'',options:[],replacements:0,textContent:'',dataset:{},replaceChildren(...children){this.options=children;this.value=children[0]?.value||'';this.replacements++}});
 const $=id=>fields[id]??=(node());
 const images=[['a','p','First','A'],['b','p','First','B'],['c','q','Second','C']].map(([id,project,study,sample])=>({id,name:id,source:{project_id:project},study_group:study,sample,condition:'6k',versions:[],width:32,height:32,calibration:{pixel_width:1,unit:'pixel'}}));
 const context=vm.createContext({console,structuredClone,clearTimeout,encodeURIComponent,Set,Map,
  $,document:{createElement:()=>node()},removedImageGroups,studyChoices,studyKey,basicWorkspace,
  imageProject:i=>i.source.project_id,groupName:i=>i.study_group,
  config:{sources:[{id:'p',name:'One'},{id:'q',name:'Two'}],studies:images,jobs:[],study_workflows:[{project:'p',name:'First',mode:'basic'},{project:'q',name:'Second',mode:'basic'}],removed_images:[]},
  sid:'a',pendingStudyId:null,loadGeneration:0,refreshGeneration:0,detail:null,draft:null,raw:null,dirty:false,saving:null,saveTimer:0,editGeneration:0,
  undo:[],redo:[],selectedStrokeIds:new Set(),drag:null,viewer:null,comparisonEpoch:0,selectedClass:0,lastTrainingVersion:'',lastResultVersion:'',lastJobs:'[]',resultCuts:{},
  sourceImages:[],modelUI:null,outputUI:null,SegmentationModels:{trainingBadge:()=>null},
  currentWorkflow:()=>null,renderBasic(){},removedImages:()=>[],controls(){},resetResult(){},requestDraw(){},fillSettings(){},renderVersions(){},fit(){},renderJobs(){},setMode(){},
  localStorage:{setItem:(k,v)=>storage.set(k,v)},
  Image:class{decode(){const d=deferred();decodes.push({image:this,...d});return d.promise}},
  fetch(url){const d=deferred();requests.push({url,...d});return d.promise},
  api(action,body){const d=deferred();saves.push({action,body,...d});return d.promise}
 });
 for(const [start,end]of [[' function saveStatus('," $('save-status').onclick"],[' function options(',' function removedImages('],[' async function refresh(',' function selectedResult(']])vm.runInContext(section(start,end),context);
 context.detail={study:images[0],draft:{strokes:[{id:'original'}],revision:1},versions:[]};context.draft=context.detail.draft;
 $('project').value='p';$('study-group').value=studyKey('p','First');context.populate();
 const reply=(request,value)=>request.resolve({ok:true,json:async()=>value});
 const data=id=>({study:images.find(i=>i.id===id),draft:{strokes:[{id}],revision:1},versions:[]});
 async function finish(id){const request=requests.findLast(r=>r.url.endsWith('study='+id));assert(request,'Expected detail request for '+id);reply(request,data(id));await tick();const decode=decodes.findLast(d=>d.image.src.endsWith('study='+id));assert(decode);decode.resolve();await tick()}
 return{c:context,$,images,requests,decodes,saves,storage,reply,data,finish};
}
async function main(){
 // A routine two-second refresh must leave native menu nodes intact.
 {
  const f=fixture();f.$('sample').value='A';f.c.populate();
  const counts=Object.fromEntries(['project','study-group','sample','condition','study'].map(id=>[id,f.$(id).replacements]));
  for(let i=0;i<5;i++)f.c.populate();
  for(const[id,count]of Object.entries(counts))assert.equal(f.$(id).replacements,count,'Unchanged '+id+' menu was rebuilt');
  assert.equal(f.$('sample').value,'A');assert.equal(f.$('study').value,'a');
 }
 // Fast project/sample changes while autosave is pending: save the old image
 // exactly once, then load only the last requested image, without a bounce.
 {
  const f=fixture();f.c.dirty=true;
  f.$('sample').value='B';f.c.populate();const first=f.c.loadStudy('b');
  f.$('project').value='q';f.c.populate();const last=f.c.loadStudy('c');
  f.c.populate();assert.equal(f.$('project').value,'q');assert.equal(f.$('study').value,'c');
  assert.equal(f.c.sid,'a','Do not redirect the in-flight draft save');
  assert.equal(f.saves.length,1);assert.equal(f.saves[0].body.study,'a');assert.equal(f.saves[0].body.draft.strokes[0].id,'original');
  f.saves[0].resolve({revision:2});await tick();
  assert.equal(await first,false);assert.equal(f.requests.length,1);assert.match(f.requests[0].url,/study=c$/);
  await f.finish('c');assert.equal(await last,true);assert.equal(f.c.sid,'c');assert.equal(f.c.draft.strokes[0].id,'c');assert.equal(f.$('project').value,'q');assert.equal(f.$('study-group').value,studyKey('q','Second'));
 }
 // Slower detail/image responses (including failures) cannot replace the new
 // image, its draft, selection or remembered location.
 for(const staleStage of ['detail','decode']){
  const f=fixture();const first=f.c.loadStudy('b');await tick();
  if(staleStage==='decode'){f.reply(f.requests[0],f.data('b'));await tick()}
  f.$('project').value='q';f.c.populate();const last=f.c.loadStudy('c');await tick();await f.finish('c');await last;
  (staleStage==='detail'?f.requests[0]:f.decodes[0]).reject(new Error('Obsolete request failed'));
  assert.equal(await first,false);assert.equal(f.c.sid,'c');assert.equal(f.c.draft.strokes[0].id,'c');assert.match(f.c.raw.src,/study=c$/);assert.equal(f.storage.get('tem-segmentation-study'),'c');
 }
 // Poll responses arriving out of order do not roll back the image catalogue.
 {
  const f=fixture(),first=f.c.refresh(),last=f.c.refresh();
  f.reply(f.requests[1],{...f.c.config,marker:'new'});await last;
  f.reply(f.requests[0],{...f.c.config,marker:'old'});await first;
  assert.equal(f.c.config.marker,'new');
 }
 // A poll started on image A must not overwrite a newly loaded image C.
 {
  const f=fixture(),poll=f.c.refresh();f.reply(f.requests[0],{...f.c.config,jobs:[{id:'job',state:'complete'}]});await tick();
  const oldDetail=f.requests[1];assert.match(oldDetail.url,/study=a$/);
  f.$('project').value='q';const last=f.c.loadStudy('c');await tick();await f.finish('c');await last;
  f.reply(oldDetail,f.data('a'));await poll;
  assert.equal(f.c.detail.study.id,'c');assert.equal(f.c.draft.strokes[0].id,'c');
 }
 // A newer model trained elsewhere must retire old Basic results even when
 // this target image has no new saved version or changed job of its own.
 {
  const f=fixture();let renders=0;f.c.currentWorkflow=()=>({mode:'basic'});f.c.renderVersions=()=>renders++;
  const poll=f.c.refresh();f.reply(f.requests[0],{...f.c.config,classifiers:[{id:'family',scope:['p','First'],versions:[{number:2}]}]});await poll;
  assert.equal(renders,1);
  f.c.pendingStudyId='b';const next=f.c.refresh();f.reply(f.requests[1],{...f.c.config,classifiers:[{id:'family',scope:['p','First'],versions:[{number:3}]}]});await next;
  assert.equal(renders,1,'Do not redraw the old image while selection is pending');
 }
 // Clearing the selection also supersedes an in-flight image load.
 {
  const f=fixture(),first=f.c.loadStudy('b');await tick();assert.equal(await f.c.loadStudy(''),true);
  f.reply(f.requests[0],f.data('b'));assert.equal(await first,false);assert.equal(f.c.sid,'');assert.equal(f.c.raw,null);assert.equal(f.c.pendingStudyId,null);
 }
 console.log('Segmentation navigation: stable menus, draft-safe rapid switching, stale response rejection and polling races passed.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
