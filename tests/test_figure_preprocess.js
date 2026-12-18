const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync('web/figures.js','utf8');
(async()=>{
 const fields={'fig-filter-folder':{value:'Sample/2k'},'fig-filter-subfolders':{checked:false},'fig-ocr-workers':{value:'3'}};
 let requests=[],selection={project:'paper'};
 const context={$:id=>fields[id],sourceSelection:()=>selection,indexStarting:false,indexJob:null,
  indexControls(){},indexMessage(){},showIndexStatus(){},refreshIndex(){},
  api:async(path,body)=>{requests.push({path,body:JSON.parse(JSON.stringify(body))});return {state:'running'}}};
 vm.createContext(context);
 vm.runInContext(app.slice(app.indexOf(' async function startPreprocess('),app.indexOf(' function showIndexStatus(')),context);
 await context.startPreprocess(false,true);
 assert.deepEqual(requests.at(-1).body,{project:'paper',folder_filter:'Sample/2k',include_subfolders:false,force:false,workers:3});
 fields['fig-filter-subfolders'].checked=true;
 await context.startPreprocess(true,true);
 assert.deepEqual(requests.at(-1).body,{project:'paper',folder_filter:'Sample/2k',include_subfolders:true,force:true,workers:3});
 selection={folder:'/custom'};
 await context.startPreprocess(false,true);
 assert.equal(requests.at(-1).body.folder,'/custom');
 await context.startPreprocess();
 assert.equal(requests.at(-1).body.folder_filter,'','Main toolbar must not apply a hidden browser filter');
 fields['fig-filter-folder'].value='';
 await context.startPreprocess(false,true);
 assert.equal(requests.at(-1).body.folder_filter,'');
 context.indexJob={state:'running'};
 const count=requests.length;await context.startPreprocess(true,true);assert.equal(requests.length,count);
 assert.ok(app.includes("$('fig-browser-preprocess').onclick=()=>startPreprocess(false,true)"));
 assert.ok(app.includes("$('fig-browser-reprocess-ocr').onclick=()=>startPreprocess(true,true)"));
 console.log('Figure preprocessing preserves selected folder/subfolders for ordinary and forced requests.');
})().catch(error=>{console.error(error);process.exitCode=1});
