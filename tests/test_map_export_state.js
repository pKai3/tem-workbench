const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('web/map-fft-insets.js','utf8');
const disk=new Map();let fail=false;
function session(){
 const records=new Map(disk),ctx=vm.createContext({structuredClone,AbortController,DOMException,compareRank:(a,b)=>b.rank-a.rank,setTimeout:()=>1,clearTimeout(){},
  readPreference:()=>null,writePreference:(key,value)=>records.set('preference:'+key,JSON.stringify(value)),window:{WorkbenchWorkspace:{get:key=>records.get(key),flush:async()=>{if(fail)return false;for(const [k,v]of records)disk.set(k,v);return true}}}});
 vm.runInContext(source+'\nglobalThis.state=MapExportState;globalThis.insets=MapFftInsets;',ctx);return ctx;
}
const a={phase:'BCC',rank:2,zone_3index:[0,0,1],predicted_nodes:[{q:[3,1],hkl:[1,1,0]}]},b={...a,rank:1,predicted_nodes:[{q:[1,3],hkl:[1,1,0]}]};
const display={values:{overlay:'custom','bcc-marker':'triangle'},chosenFits:['phase-1'],fitColours:{'BCC:2':'#123456'},variantColours:{},hiddenLinked:[],colours:{BCC:'#112233'},processed:true,visible:true,showBand:false};
const item={id:1,label:'A',name:'Named FFT',savedId:'region-1',roi:{x:10,y:20,w:60,h:80,polygon:[[0,0],[60,0],[40,80]]},settings:{fft_window:'hann'},points:[[.1,.2],[.7,.2],[.5,1]],extent:[-10,10,-10,10],x:.7,y:.4,size:.25,shape:'circle',colour:'#abcdef',connectors:false,display,fft:{data:{models:[a,b]},raw:{pixels:'not persisted'}},image:{src:'not persisted'},caption:'FFT'};
(async()=>{
 let ctx=session(),state=ctx.state;
 const recipe=state.recipe(item);assert.ok(!('fft'in recipe)&&!('image'in recipe),'Recipes omit FFT bitmaps/raw arrays');
 state.patch('image-A',{insets:[recipe],mapStyle:{mode:'paper'},intensity:37,scope:'one'});state.patch('image-B',{insets:[],mapStyle:{mode:'standard'},intensity:80});assert.equal(await state.flush(),true);
 ctx=session();state=ctx.state;assert.equal(state.read('image-A').insets[0].name,'Named FFT');assert.equal(state.read('image-B').intensity,80);
 assert.deepEqual(JSON.parse(JSON.stringify(state.read('image-A').insets[0].roi)),item.roi);assert.equal(state.read('image-A-new-calibration').insets.length,0);
 const restored=state.restoreDisplay({models:[b,a]},recipe.display,recipe.bindings);assert.deepEqual(Array.from(restored.chosenFits),['phase-0']);assert.equal(restored.fitColours['BCC:2'],'#123456');assert.equal(restored.values['bcc-marker'],'triangle');
 assert.throws(()=>state.restoreDisplay({models:[a]},recipe.display,recipe.bindings),/saved fit is no longer available/);
 const info={key:'image-A',captureRegion:async(roi,signal,settings,{display,bindings})=>({roi,settings,display:state.restoreDisplay({models:[b,a]},display,bindings),fft:{data:{models:[b,a]}},image:{src:'rebuilt'},caption:'Processed FFT'})};
 ctx.document={addEventListener(){}};ctx.Event=Event;vm.runInContext(fs.readFileSync('web/map-export.js','utf8')+'\nglobalThis.png=MapPngExport;',ctx);
 const opacity={min:0,max:100,value:12,dispatchEvent(){}};ctx.png.register('main',{intensity:()=>opacity});
 ctx.png.selectImage('image-A');assert.equal(ctx.png.settings().mode,'paper');assert.equal(opacity.value,37);
 ctx.png.selectImage('image-B');assert.equal(ctx.png.settings().mode,'standard');assert.equal(opacity.value,80);
 ctx.png.selectImage('image-A');assert.equal(ctx.png.settings().mode,'paper');assert.equal(opacity.value,37);
 const views=await ctx.insets.ensure(info);assert.equal(views.length,1);assert.equal(views[0].x,.7);assert.equal(views[0].shape,'circle');assert.equal(views[0].display.processed,true);
 ctx.insets.entries('image-B');assert.equal(ctx.insets.entries('image-A').length,0,'A switched image awaits fresh FFT reconstruction');assert.equal((await ctx.insets.ensure(info)).length,1);
 ctx.insets.entries('image-B');let resolve;const late=ctx.insets.ensure({...info,captureRegion:()=>new Promise(r=>resolve=r)});await Promise.resolve();ctx.insets.entries('image-B');resolve({image:{src:'late'}});await assert.rejects(late,{name:'AbortError'});assert.equal(ctx.insets.entries('image-B').length,0);
 ctx.insets.entries('image-A');await assert.rejects(ctx.insets.ensure({...info,captureRegion:async()=>{throw Error('Offline')}}),/Offline/);assert.equal(state.read('image-A').insets.length,1,'Failed restoration never erases the saved recipe');assert.equal((await ctx.insets.ensure(info,true)).length,1);
 fail=true;state.patch('image-A',{intensity:52});assert.equal(await state.flush(),false);assert.equal(session().state.read('image-A').intensity,37,'Disk failure does not claim durable success');fail=false;assert.equal(await state.flush(),true);assert.equal(session().state.read('image-A').intensity,52);
 state.patch('image-A',{insets:[]});await state.flush();assert.equal(session().state.read('image-A').insets.length,0,'Removing the last inset persists an empty layout');
 const bad='preference:tem-map-export-image-v1:broken';disk.set(bad,JSON.stringify({version:1,source:'broken',insets:[{id:1}]}));const invalid=session();assert.throws(()=>invalid.state.read('broken'),/not supported/);assert.throws(()=>invalid.state.patch('broken',{insets:[]}),/not supported/);await assert.rejects(invalid.insets.ensure({key:'broken'},true),/not supported/);assert.equal(JSON.parse(disk.get(bad)).insets.length,1);
 console.log('Per-image export recipes: restart, independent styles, full ROI/display, stable fit identity, reconstruction, cancellation, failure/retry and deletion passed.');
})().catch(error=>{console.error(error);process.exitCode=1});
