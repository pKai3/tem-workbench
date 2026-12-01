const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({});
vm.runInContext(fs.readFileSync('web/map-fft-insets.js','utf8')+'\nglobalThis.insets=MapFftInsets;',context);
const {geometry,outline,connectors,paint,place}=context.insets;
const image={width:1000,height:974},item={id:1,label:'A',name:'Named selection',caption:'FFT · nm⁻¹',image,points:[[.2,.3],[.4,.3],[.4,.5],[.2,.5]],size:.32,x:.9,y:.9,colour:'#75e2df',extent:[-12,12,-12,12]};
const plain=value=>JSON.parse(JSON.stringify(value));
for(const bounds of [{x:0,y:80,width:1800,height:900},{x:0,y:240,width:900,height:1800},{x:0,y:0,width:3200,height:120},{x:0,y:0,width:120,height:3200}]){
 for(const shape of ['square','circle'])for(const x of [-1,0,.5,2])for(const y of [-1,0,.5,2]){
  const box=geometry({...item,x,y,shape},bounds);
  assert.ok(box.x>=bounds.x&&box.y>=bounds.y);
  assert.ok(box.x+box.width<=bounds.x+bounds.width&&box.y+box.height<=bounds.y+bounds.height);
  if(shape==='circle')assert.equal(box.width,box.height);
 }
}
const bounds={x:0,y:100,width:1800,height:900};
assert.deepEqual(plain(outline(item,bounds)),[[360,370],[720,370],[720,550],[360,550]],'Independent axis scaling accounts for headings and rectangular source images');
const polygon=[[0,0],[200,0],[200,50],[50,50],[50,200],[0,200]],lines=connectors(polygon,{x:300,y:300,width:100,height:100});
for(const [start]of lines)assert.ok(polygon.some((a,i)=>{const b=polygon[(i+1)%polygon.length];return Math.abs((start[0]-a[0])*(b[1]-a[1])-(start[1]-a[1])*(b[0]-a[0]))<1e-8&&start[0]>=Math.min(a[0],b[0])&&start[0]<=Math.max(a[0],b[0])&&start[1]>=Math.min(a[1],b[1])&&start[1]<=Math.max(a[1],b[1])}),'Connectors terminate on the true concave polygon boundary');
const placed=place({...item,x:0,y:0},[{...item,x:.025,y:.025}],bounds);
assert.notDeepEqual([placed.x,placed.y],[.025,.025],'A new inset avoids another inset when space is available');
const calls=[],ctx={save(){},restore(){},beginPath(){},rect(){},clip(){},moveTo(){},lineTo(){},closePath(){},stroke(){},fillRect(){},arc(...args){calls.push(['arc',...args])},drawImage(...args){calls.push(['image',...args])},fillText(...args){calls.push(['text',...args])},measureText:t=>({width:t.length*15})};
paint(ctx,[{...item,shape:'circle'}],bounds);
assert.ok(calls.some(call=>call[0]==='arc'),'Circle uses a circular clipping boundary');
assert.ok(calls.some(call=>call[0]==='text'&&call[1]==='5 nm⁻¹'),'Circle scale derives from reciprocal extent');
assert.equal(calls.filter(call=>call[0]==='text'&&call[1]==='Named selection').length,2,'Custom names replace letters on both the selection and inset');
assert.ok(!calls.some(call=>call[0]==='text'&&/^A(?: ·|$)/.test(call[1])),'Custom names have no mandatory letter prefix');
calls.length=0;paint(ctx,[{...item,name:'A'}],bounds);
assert.ok(calls.some(call=>call[0]==='text'&&call[1]==='5 nm⁻¹'),'Square micro views also carry a readable reciprocal scale');
const squareBox=geometry(item,bounds),squareScale=calls.find(call=>call[0]==='text'&&call[1]==='5 nm⁻¹');
assert.ok(squareScale[2]>squareBox.x+squareBox.width/2&&squareScale[3]>squareBox.y+squareBox.height*.85,'Square scale is inside the bottom-right corner');
assert.equal(calls.find(call=>call[0]==='image').length,10,'Square micro views crop external axes without changing reciprocal width');
assert.equal(calls.filter(call=>call[0]==='text'&&call[1]==='A').length,2,'The letter is just the default editable name');
calls.length=0;paint(ctx,[{...item,shape:'circle'}],bounds);
assert.equal(calls.find(call=>call[0]==='image').length,10,'Circular clipping crops the square FFT plot, excluding its external axes');
assert.deepEqual(item.points,[[.2,.3],[.4,.3],[.4,.5],[.2,.5]],'Composition leaves source geometry unchanged');

const app=fs.readFileSync('web/app.js','utf8'),requests=[],originalRoi={x:20,y:30,w:80,h:60,polygon:[[0,0],[80,0],[30,60]],edge_fade_nm:1};
const meta={sha256_pixels:'source-hash',width:400,height:200,pixel_x_nm:.02,pixel_y_nm:.02};
const saved={id:'saved-1',name:'Stored selection',source:{...meta,id:'image'},roi:originalRoi,settings:{fft_window:'none',remove_mean:false},tags:['keep'],notes:'Keep this note'};
const nodes={};let deferred=null;
const adapter=vm.createContext({structuredClone,JSON,Map,Number,Math,Image:class{constructor(){this.width=1000;this.height=974}async decode(){}},
 enabledPhases:['BCC'],phaseLabel:p=>p,phaseColors:{BCC:'#00ff00'},meta,fileId:'image',result:{roi:originalRoi,settings:saved.settings,spectrum:{extent:[-10,10,-10,10]},image_kind:'real_space'},fftRaw:{},busy:false,pending:false,spectrumLoading:false,showDetectorSignal:false,roi:originalRoi,selectedRegionId:'saved-1',regionProject:{revision:3,regions:[saved]},
 MapFftDisplay:{defaults:()=>({values:{overlay:'all'}}),capture:async(data,display,analysed)=>{if(deferred)await deferred;return {image:{width:1000,height:974},caption:'FFT · nm⁻¹',display,fft:{data,analysed}}}},
 isDiffraction:()=>false,settings:()=>({fft_window:'hann',remove_mean:true}),NS:'svg',el:()=>({append(){}}),spectrumTicks:()=>[],colourSpectrum:()=> 'png',decodeSpectrumImage:async()=>({}),spectrumSnapshot:()=>({}),renderSpectrumFrame:async()=>deferred?await deferred:'snapshot',renderSavedRegions(){},loadSavedRegions(){},$:id=>nodes[id]??=( {value:''}),
 api:async(path,body)=>{requests.push({path,body:structuredClone(body)});if(path==='regions/open')return structuredClone(saved);if(path==='spectrum-preview'||path==='analyze')return {roi:body.roi,settings:body.settings,spectrum:{extent:[-12,12,-12,12]},images:{}};if(path==='regions/save'){const region={...saved,name:body.name,roi:body.roi,settings:body.settings};return {region,project:{revision:4,regions:[region]}}} }
});
vm.runInContext(app.slice(app.indexOf('function mapFftSource(){'),app.indexOf('async function renderMapPng(')),adapter);
(async()=>{
 const source=vm.runInContext('mapFftSource()',adapter),captured=await source.captureSaved('saved-1');
 assert.equal(captured.savedId,'saved-1');assert.equal(captured.name,'Stored selection');
 assert.deepEqual(requests.find(r=>r.path==='analyze').body.settings,saved.settings,'Saved FFT processing is independent of the current controls');
 await source.captureRegion(originalRoi,null,saved.settings,{previewOnly:true});
 assert.ok(requests.some(r=>r.path==='spectrum-preview'),'Live frames use the lightweight spectrum endpoint');
 assert.deepEqual(plain(captured.points),[[.05,.15],[.25,.15],[.125,.45]],'Saved polygon coordinates use its ROI origin');
 const moved={...captured,name:'Renamed',roi:{...captured.roi,x:50}};await source.save(moved);
 const write=requests.find(r=>r.path==='regions/save').body;
 assert.equal(write.id,'saved-1');assert.equal(write.revision,3);assert.equal(write.roi.x,50);assert.deepEqual(write.tags,['keep']);assert.equal(write.notes,'Keep this note');
 assert.deepEqual(adapter.roi,originalRoi,'Editing an export selection never moves the main selection');
 assert.equal(adapter.regionProject.regions[0].name,'Renamed');
 let resolve;deferred=new Promise(r=>{resolve=r});const pending=source.capture();adapter.result=null;resolve('snapshot');
 const frozen=await pending;assert.deepEqual(plain(frozen.extent),[-10,10,-10,10],'Current FFT geometry freezes before asynchronous rendering');
 adapter.meta={...meta,sha256_pixels:'different'};await assert.rejects(source.save(moved),/source image changed/);
 console.log('Map FFT insets: rectangular coordinates, bounds, polygon connectors, circular scale, saved settings, linked names/geometry and source isolation passed.');
})().catch(error=>{console.error(error);process.exitCode=1});
