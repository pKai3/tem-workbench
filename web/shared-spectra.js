/* Source-bound exploratory PCA/NMF; component activity is not phase abundance. */
const PcaView={
 nmfStatus(r){return `NMF ${r.iterations} / ${r.iteration_limit??r.plan?.nmf_max_iterations??300} iterations · ${r.converged?'converged':'iteration limit reached'} · reconstruction error ${(100*r.relative_reconstruction_error).toFixed(2)}%`},
 mergeLive(previous,update){
  if(!update)return null;
  const offset=update.window_offset??0,prior=previous?.generation===update.generation?previous.windows:[];
  if(offset>prior.length)throw new Error('Live map update is missing earlier windows.');
  return {...update,windows:[...prior.slice(0,offset),...update.windows]};
 },
 sourceLabel(model){
  const sources=[...(model.sources?.length?model.sources:[model])];
  if(sources.every(s=>s.kind!=='combination')){
   sources.sort((a,b)=>a.component-b.component||a.side.localeCompare(b.side));
   return 'PC '+[...new Set(sources.map(s=>`${s.component+1}${s.side==='positive'?'+':'−'}`))].join(', ');
  }
  const labels=[...new Set(sources.map(s=>s.kind==='combination'?`PC ${s.components.map(i=>i+1).join('+')}`:`PC ${s.component+1}${s.side==='positive'?'+':'−'}`))];
  return labels.slice(0,3).join(' / ')+(labels.length>3?` / ${labels.length-3} more sources`:'');
 },
 topHypotheses(maps,n){
  return [...maps.models].sort((a,b)=>(maps.model_passing_counts?.[b.id]||0)-(maps.model_passing_counts?.[a.id]||0)||(maps.model_mean_support?.[b.id]||0)-(maps.model_mean_support?.[a.id]||0)||a.id-b.id).slice(0,Math.max(1,Math.floor(n)||1));
 },
 orderedHypotheses(maps,mode='coverage'){
  const remaining=this.topHypotheses(maps,maps.models.length);
  if(mode==='passing')return remaining;
  const scores=new Map(remaining.map(m=>[m.id,new Map()])),best=new Map(),ordered=[];
  maps.windows.forEach((window,i)=>{
   for(const c of window.candidates)if(c.valid&&Number.isFinite(c.score)&&scores.has(c.model)){
    const values=scores.get(c.model);values.set(i,Math.max(values.get(i)??-Infinity,c.score));
   }
  });
  while(remaining.length){
   let winner=0,winnerKey=null;
   remaining.forEach((model,i)=>{
    let added=0,improved=0,gain=0;
    for(const [wi,score] of scores.get(model.id)){
     const previous=best.get(wi);if(previous!==undefined&&score<=previous)continue;
     if(previous===undefined)added++;else improved++;
     gain+=score-(previous??0);
    }
    const key=mode==='coverage'?[added,improved,gain]:mode==='better'?[improved,added,gain]:[added+improved,added,gain];
    // Equal benefit keeps the passing-count/mean-score/id order.
    const firstDifference=winnerKey?key.findIndex((value,j)=>value!==winnerKey[j]):-1;
    if(!winnerKey||(firstDifference>=0&&key[firstDifference]>winnerKey[firstDifference])){winner=i;winnerKey=key}
   });
   const [model]=remaining.splice(winner,1);ordered.push(model);
   for(const [wi,score] of scores.get(model.id))best.set(wi,Math.max(best.get(wi)??-Infinity,score));
  }
  return ordered;
 },
 hypothesisPools(maps,ranked=this.topHypotheses(maps,maps.models.length)){
  const added=ranked.map(()=>0),improved=ranked.map(()=>0);
  for(const window of maps.windows){
   const passing=new Map();
   for(const c of window.candidates)if(c.valid&&Number.isFinite(c.score))passing.set(c.model,Math.max(passing.get(c.model)??-Infinity,c.score));
   let best=-Infinity;
   ranked.forEach((model,i)=>{
    const score=passing.get(model.id);if(score==null||score<=best)return;
    if(best===-Infinity)added[i]++;else improved[i]++;
    best=score;
   });
  }
  let supported=0;
  return added.map((count,i)=>({count:i+1,supported:supported+=count,newlySupported:count,improved:improved[i]}));
 },
 autoHypothesisCount(maps,ranked=this.orderedHypotheses(maps)){
  const pools=this.hypothesisPools(maps,ranked),available=pools.at(-1)?.supported||0;
  if(!available)return 0;
  return pools.find(p=>p.supported>=.99*available).count;
 },
 supportPercent(count,total){return `${(total?100*count/total:0).toFixed(1)}%`},
 solutionRegistry(run,generation){
  const key=JSON.stringify([run,generation]);
  if(this.symbolRun!==key){this.symbolRun=key;this.solutionSymbols=new Map()}
  return this.solutionSymbols;
 },
 componentState(region){
  const state=region.component_display;
  return {winner:state.winner==null?null:{model:state.winner},passing:state.passing.map(model=>({model})),label:state.label};
 },
 restoreComponentDisplay(grid,maps){
  // A refreshed page can repair the display of a retained pre-fix backend job.
  if(!grid?.component||grid.component_hypotheses||!maps)return grid;
  const windows=new Map(maps.windows.map(w=>[String(w.index),w])),ids=grid.component_pool?.models??maps.models.map(m=>m.id);
  if(grid.regions.some(r=>!windows.has(String(r.id))))return grid;
  const {generation,models,model_passing_counts,model_mean_support}=maps;
  return {...grid,component_hypotheses:{generation,models,model_passing_counts,model_mean_support},regions:grid.regions.map(r=>{
   const state=this.localHypotheses(windows.get(String(r.id)),ids);
   return {...r,component_display:{winner:state.winner?.model??null,passing:state.passing.map(c=>c.model),label:state.label}};
  })};
 },
 rawStyle(state,models,mode='best',colourBy='phase'){
  const shown=mode==='best'?(state.winner?[state.winner]:[]):state.passing;
  const colours=[...new Map(shown.map(c=>{const m=models.get(c.model);return [colourBy==='phase'?m.phase:m.id,this.hypothesisColour(m,colourBy)]})).values()];
  return {colours:colours.length?colours:[[65,72,80]],winner:state.winner?models.get(state.winner.model):null,ambiguous:state.label==='ambiguous'};
 },
 hypothesisIdentity(model){return `${model.phase==='OMEGA'?'ω':model.phase} ${zoneLabel(model)} · ${model.rotation_deg.toFixed(1)}°`},
 rawLegend(host,pool,winning,{colourBy='phase',showSymbols=true}={}){
  host.replaceChildren();
  const legend=document.createElement('div');legend.className='zone-legend-group component-type-key';
  for(const entry of new Map([...pool].sort((a,b)=>a.id-b.id).map(m=>[colourBy==='phase'?m.phase:m.id,{label:colourBy==='phase'?(m.phase==='OMEGA'?'ω':m.phase):this.hypothesisIdentity(m),colour:this.hypothesisColour(m,colourBy)}])).values()){
   const item=document.createElement('span');item.dataset.mapLegendEntry='true';item.dataset.legendSymbol='●';item.textContent='● '+entry.label;item.style.color=`rgb(${entry.colour})`;legend.append(item);
  }
  const unresolved=document.createElement('span');unresolved.dataset.mapLegendEntry='true';unresolved.dataset.legendSymbol='●';unresolved.textContent='● Unresolved';unresolved.style.color='#8c96a0';legend.append(unresolved);
  const help=(parent,label,text,iconOnly=false)=>{
   const wrap=document.createElement('span'),button=document.createElement('button'),popup=document.createElement('span');wrap.className='settings-help';button.type='button';button.className=iconOnly?'settings-help-button':'pca-legend-help pca-ambiguity-key';button.textContent=iconOnly?'ⓘ':label;button.setAttribute('aria-label','About '+label.toLowerCase());popup.className='settings-help-popup';popup.id=host.id+'-raw-'+(iconOnly?'symbols':'ambiguity')+'-help';button.setAttribute('aria-describedby',popup.id);popup.setAttribute('role','tooltip');popup.textContent=text;wrap.append(button,popup);parent.append(wrap);
  };
  if(pool.length>1)help(legend,'Competing explanations','Small white triangles flag passing hypotheses that explain mostly the same peaks with similar scores. The symbol always identifies the highest-support passing fit. A rejected fit cannot replace it. This does not establish coexistence.');
  host.append(legend);
  if(showSymbols&&winning.length){
   const group=document.createElement('div');group.className='zone-legend-group pca-solution-key';
   for(const entry of winning){
    const item=document.createElement('span'),symbol=document.createElement('b'),count=document.createElement('small');item.className='zone-key';item.dataset.mapLegendEntry='true';item.style.color=`rgb(${this.hypothesisColour(entry.model,colourBy)})`;
    Object.assign(item.dataset,{mapLegendKind:'solution',legendSymbol:entry.symbol,legendPhase:entry.model.phase==='OMEGA'?'ω':entry.model.phase,legendZone:zoneLabel(entry.model),legendAngle:entry.model.rotation_deg.toFixed(1)+'°',legendCount:'×'+entry.count});
    symbol.textContent=entry.symbol+' ';count.textContent='×'+entry.count;item.append(symbol,document.createTextNode(this.hypothesisIdentity(entry.model)+' '),count);group.append(item);
   }
   help(group,'Solution symbols','Each symbol identifies one retained phase, zone and orientation hypothesis. Only the highest-support passing fit receives a symbol at each centre. Counts are locally winning visible windows, not all passing windows or image area. Hidden rim points are excluded. Symbols and counts agree between the main map and inspector.',true);host.append(group);
  }
 },
 winningSolutions(maps,local,palette,registry){
  const counts=new Map();
  for(const state of local)if(state.winner)counts.set(state.winner.model,(counts.get(state.winner.model)||0)+1);
  return this.topHypotheses(maps,maps.models.length).filter(m=>counts.has(m.id)).map(model=>{
   if(!registry.has(model.id))registry.set(model.id,palette[registry.size]??`◌${registry.size+1}`);
   return {model,symbol:registry.get(model.id),count:counts.get(model.id)};
  });
 },
 localHypotheses(window,ids){
  const pool=new Set(ids),passing=window.candidates.filter(c=>pool.has(c.model)&&c.valid).sort((a,b)=>b.score-a.score||a.model-b.model);
  if(!passing.length)return {passing,winner:null,label:'unresolved',independent:[]};
  if(window.pool_comparisons){
   const decision=window.pool_comparisons[passing[0].model];
   const independent=decision.multiple.filter(id=>pool.has(id));
   const label=independent.length?'multiple':decision.ambiguous.some(id=>pool.has(id))?'ambiguous':decision.label;
   return {passing,winner:passing[0],label,independent:[passing[0].model,...independent]};
  }
  const angles=new Map((window.peak_positions||[]).map(([id,x,y])=>[id,Math.atan2(y,x)]));
  const independent=profiles=>{
   const a=[...profiles].map(id=>angles.get(id)).filter(Number.isFinite);
   return a.length>=3&&a.length/Math.max(window.peak_count,1)>.15&&a.some(x=>a.some(y=>Math.abs(Math.sin(x-y))>.5));
  };
  const chosen=[passing[0]];
  for(const candidate of passing.slice(1)){
   const trial=[...chosen,candidate];
   if(trial.every(c=>{const used=new Set(trial.filter(o=>o!==c).flatMap(o=>o.profiles));return independent(new Set(c.profiles.filter(id=>!used.has(id))))}))chosen.push(candidate);
  }
  const base=new Set(passing[0].profiles),rivals=passing.slice(1).filter(c=>passing[0].score-c.score<.08&&c.profiles.filter(id=>base.has(id)).length/Math.max(base.size,1)>.6);
  return {passing,winner:passing[0],label:chosen.length>1?'multiple':rivals.length?'ambiguous':'single',independent:chosen.map(c=>c.model)};
 },
 hypothesisColour(model,mode='phase'){
  if(mode==='phase')return this.phaseColours[model.phase]||[210,210,210];
  const h=(model.id*137.508+205)%360,s=.65,l=.65,c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(h/60%2-1)),m=l-c/2;
  const rgb=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
  return rgb.map(v=>Math.round((v+m)*255));
 },
 phaseColours:{BCC:[54,255,88],HCP:[121,188,255],OMEGA:[255,181,74],FCC:[255,121,198],ORT:[102,223,188]},
 supportColour(window,phase='all'){
  if(phase!=='all')return window.candidates.some(c=>c.phase===phase&&c.valid)?(this.phaseColours[phase]||[210,210,210]):[65,72,80];
  if(window.label==='ambiguous')return [230,155,170];
  if(!window.phases.length)return [110,120,130];
  const colours=window.phases.map(p=>this.phaseColours[p]||[210,210,210]);
  return [0,1,2].map(i=>Math.round(colours.reduce((sum,c)=>sum+c[i],0)/colours.length));
 },
 values(data,mode,component,selected){
  if(mode==='residual')return data.residual;
  if(mode==='component')return data.components[component].scores;
  if(data.decomposition==='nmf')return data.components[0].scores.map((row,y)=>row.map((_,x)=>selected.reduce((sum,i)=>sum+data.components[i].scores[y][x],0)));
  return data.components[0].scores.map((row,y)=>row.map((_,x)=>Math.sqrt(selected.reduce((sum,i)=>sum+data.components[i].scores[y][x]**2,0))));
 },
 colour(value,scale,signed){
  const t=Math.max(-1,Math.min(1,value/Math.max(scale,1e-20)));
  return signed?[Math.round(30+225*Math.max(t,0)),Math.round(30+115*Math.abs(t)),Math.round(30+225*Math.max(-t,0))]:[Math.round(255*Math.max(t,0)),Math.round(215*Math.sqrt(Math.max(t,0))),Math.round(165*t*t)];
 },
 mapRange(values,enhanced){
  const sorted=values.flat().filter(Number.isFinite).sort((a,b)=>a-b),max=sorted.at(-1)||0;
  const percentile=q=>{const x=(sorted.length-1)*q,i=Math.floor(x);return sorted[i]+(sorted[Math.min(i+1,sorted.length-1)]-sorted[i])*(x-i)};
  const low=percentile(.02),high=percentile(.98),uniform=max-(sorted[0]||0)<=Math.max(Math.abs(max)*1e-6,1e-20);
  return {low:enhanced&&!uniform?low:0,high:enhanced&&!uniform&&high>low?high:max,uniform};
 },
 mapColour(value,low,high){
  const t=Math.max(0,Math.min(1,(value-low)/Math.max(high-low,1e-20)));
  const stops=[[25,20,85],[35,90,180],[15,185,195],[150,220,90],[255,240,90]],x=t*4,i=Math.min(3,Math.floor(x));
  return stops[i].map((v,c)=>Math.round(v+(stops[i+1][c]-v)*(x-i)));
 },
 palette(t,name){
  const sequential=typeof SPECTRUM_PALETTES==='undefined'?null:SPECTRUM_PALETTES[name==='grey'?'gray':name];
  if(sequential)return sequential[Math.round(Math.max(0,Math.min(1,t))*255)];
  const divergent={rdbu:[[33,102,172],[146,197,222],[247,247,247],[244,165,130],[178,24,43]],purplegreen:[[118,42,131],[194,165,207],[247,247,247],[166,219,160],[27,120,55]]};
  const stops=divergent[name]||[[0,0,0],[255,255,255]],x=Math.max(0,Math.min(1,t))*(stops.length-1),i=Math.min(stops.length-2,Math.floor(x));
  return stops[i].map((v,c)=>Math.round(v+(stops[i+1][c]-v)*(x-i)));
 },
 signedRange(values){
  const high=Math.max(1e-20,...values.flat().filter(Number.isFinite).map(Math.abs));
  return {low:-high,high};
 },
 scoreRms(component){
  const scores=component.scores.flat();
  return Math.sqrt(scores.reduce((sum,v)=>sum+v*v,0)/Math.max(1,scores.length));
 },
 sharedPcaRanges(data){
  // Scores carry PCA amplitude; unit-length eigenvectors alone do not.
  return {map:this.signedRange(data.components.flatMap(c=>c.scores)),
   spectrum:this.signedRange(data.components.map(c=>c.spectrum.limits.map(v=>v*this.scoreRms(c))))};
 },
 spectrumLevel(code,limits,multiplier,range){
  const value=(limits[0]+code/254*(limits[1]-limits[0]))*multiplier;
  return Math.max(0,Math.min(1,(value-range.low)/Math.max(range.high-range.low,1e-20)));
 },
 topCount(value,total){return Math.max(1,Math.min(total,Math.floor(Number(value)||1)))},
 signalRasterCache:new WeakMap(),
 signalRaster(plan){
  if(this.signalRasterCache.has(plan))return this.signalRasterCache.get(plan);
  const rois=this.windows(plan),[h,w]=plan.image_shape,width=100,height=Math.max(1,Math.round(100*h/w)),indices=[];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const px=(x+.5)*w/width,py=(y+.5)*h/height;let best=-1,distance=Infinity;
   rois.forEach((r,i)=>{if(px<r.x||px>=r.x+r.w||py<r.y||py>=r.y+r.h)return;const d=(px-r.x-r.w/2)**2+(py-r.y-r.h/2)**2;if(d<distance){distance=d;best=i}});indices.push(best);
  }
  const raster={width,height,indices};this.signalRasterCache.set(plan,raster);return raster;
 },
 windows(plan){
  if(plan.samples)return plan.samples.map(s=>s.roi);
  const [w,h]=plan.window_pixels;return plan.ys.flatMap(y=>plan.xs.map(x=>({x,y,w,h})));
 },
 nearest(plan,x,y,indices=null){
  const windows=this.windows(plan),ids=indices||windows.map((_,i)=>i);
  return ids.reduce((best,i)=>{const r=windows[i],b=windows[best];return !b||(r.x+r.w/2-x)**2+(r.y+r.h/2-y)**2<(b.x+b.w/2-x)**2+(b.y+b.h/2-y)**2?i:best},-1);
 },
 visibleWindows(plan,windows,showRim,running){return windows.filter(w=>running||showRim||!plan.samples?.[w.index]?.rim)},
 neighbour(plan,index,direction,indices=null){
  const windows=this.windows(plan),r=windows[index],dx={ArrowLeft:-1,ArrowRight:1}[direction]||0,dy={ArrowUp:-1,ArrowDown:1}[direction]||0;
  let best=index,distance=Infinity;
  (indices||windows.map((_,i)=>i)).forEach(i=>{const w=windows[i],x=w.x-r.x,y=w.y-r.y,along=x*dx+y*dy,across=Math.abs(x*dy-y*dx);if(along<=0||across>along*.6)return;const d=along+2*across;if(d<distance){best=i;distance=d}});return best;
 }

};
// Adapt the sampled spectrum's scalar raster to the main FFT contrast renderer.
const sampledSpectrumCache=new WeakMap();
function sampledSpectrumRaster(spec){
 if(sampledSpectrumCache.has(spec))return sampledSpectrumCache.get(spec);
 const canvas=document.createElement('canvas');canvas.width=canvas.height=spec.size;
 const pixels=canvas.getContext('2d').createImageData(spec.size,spec.size),bytes=atob(spec.raster),histogram=new Uint32Array(255),mask=new Uint8Array(bytes.length);
 let sampleCount=0;
 for(let i=0;i<bytes.length;i++){
  const code=bytes.charCodeAt(i);pixels.data.set([code,code,code,255],i*4);
  if(code<255){histogram[code]++;mask[i]=1;sampleCount++}
 }
 const raw={canvas,pixels,histogram,mask,sampleCount,maximum:254,precise:false,limits:spec.limits};
 sampledSpectrumCache.set(spec,raw);return raw;
}
function sampledSpectrumUrl(spec,reference=null){
 if(!spec.raster)return spec.image;
 const raw=sampledSpectrumRaster(spec),basis=reference?.raster?sampledSpectrumRaster(reference):raw;
 return colourSpectrum({...raw,histogram:basis.histogram,sampleCount:basis.sampleCount},'fft');
}
function drawComponentFitOverlay(overlay,detail,chosen){
 overlay.replaceChildren();
 if($('show-spectrum-overlays').getAttribute('aria-pressed')==='false')return;
 const qp=(x,y)=>[(x/detail.g_max+1)*210,(1-y/detail.g_max)*210];
 const fits=[...chosen].map(i=>({model:detail.candidates[i],...independentFitStyle(detail.candidates[i],{models:detail.candidates})}));
 drawFitPredictions(fits,qp,overlay);
 for(const peak of detail.peaks)for(const sign of [1,-1]){
  const [x,y]=qp(sign*peak.qx,sign*peak.qy),mark=peakMarker(x,y,$('peak-marker').value,{'data-profile-id':peak.profile_id});
  if(mark){overlay.append(mark);const number=peakNumberLabel(x,y,peak.profile_id+1);if(number)overlay.append(number)}
 }
}
if(typeof module!=='undefined')module.exports=PcaView;
if(typeof document!=='undefined'){
 const initPca=()=>{
  let snapshot=null,context='',job=null,data=null,selected=new Set(),index=0,epoch=0,sampleEpoch=0,pollTimer=null,sourceImage=null,exporting=false,groupEpoch=0,pipeline=null,cancelRequested=false,liveRevision=0;
  let inspectorRender=null,sampleImages=null,fitComponents=null;
  let aggregateView=null,aggregateKey="",aggregateFamily="",aggregatePending="",aggregateError="",aggregateEpoch=0,mapHit=null,preferredMapDisplay="hex";
  let restoreEpoch=0,pendingView=null;
  const dialog=$('pca-dialog'),form=$('pca-form');
  const savedWorkers=readPreference('tem-pca-workers',0);
  $('pca-workers').value=[0,1,2,4,8,10,12,14,16].includes(savedWorkers)?String(savedWorkers):'0';
  $('pca-workers').onchange=()=>writePreference('tem-pca-workers',Number($('pca-workers').value));
  const workerOptions=()=>({workers:config?.component_workers?Number($('pca-workers').value):1});
  let section='signals';
  let solutionSymbols=new Map(),symbolModels=null,poolSummaries=[],hypothesisOrder=[],manualPool=false,automaticPool=true;
  const selectedHypotheses=new Set();
  const expandedSignals=new Set();
  let linkedJob=null,poolRequestKey='',poolRequestEpoch=0,reconnectingGrid=null;
  const linkedGrid=()=>Boolean(grid?.component&&grid.id===job?.id&&snapshot?.file_id===fileId);
  function syncLinkedPool(){
   const linked=linkedGrid(),maps=data?.phase_support,control=$('component-map-top');
   $('component-pool-control').hidden=!grid?.component;
   $('component-hypotheses').hidden=!linked||!maps;
   if(!linked){$('component-pool-status').hidden=true;componentPoolPending=null;syncMapLoading()}
   control.disabled=!linked||!maps;
   if(!linked&&grid?.component&&grid.persistence?.restored){
    const pool=grid.component_pool;
    control.replaceChildren(new Option(`Saved (${pool?.models?.length||0} of ${pool?.available||0})`,'saved'));
    $('component-pool-status').hidden=false;
    $('component-pool-status').textContent='Saved map ready. Detailed component spectra require a new run.';
   }
   if(!linked||!maps||pendingView)return;
   const source=$('pca-map-top');
   const ids=hypothesisOrder.filter(m=>selectedHypotheses.has(m.id)).map(m=>m.id).sort((a,b)=>a-b);
   const value=manualPool?'custom':automaticPool?'auto':String(ids.length);
   if(control.options.length!==source.options.length)control.replaceChildren(...[...source.options].map(o=>new Option(o.textContent,o.value)));
   control.querySelector('[value="auto"]').textContent=source.querySelector('[value="auto"]').textContent;
   control.querySelector('[value="custom"]').textContent=`Custom (${ids.length})`;
   control.querySelector('[value="custom"]').disabled=true;control.value=value;
   $('component-hypotheses-summary').textContent=`Hypotheses · ${ids.length} of ${maps.models.length} selected`;
   $('component-map-sort').value=$('pca-map-sort').value;
   updateHypothesisRows($('component-hypothesis-list'),maps);
   // Numerical fits stay retained. Only the displayed grid pool changes.
   const key=JSON.stringify([job.id,maps.generation,ids,automaticPool&&!manualPool,$('pca-map-sort').value,grid.state==='running'?null:maps.windows.length]);
   if(key===poolRequestKey)return;
   poolRequestKey=key;const serial=++poolRequestEpoch,id=job.id;
   $('component-pool-status').hidden=true;componentPoolPending=id;updatePenaltyControls();
   api('grid/component-pool',{id,models:ids,selection:automaticPool&&!manualPool?'auto':'manual',sort:$('pca-map-sort').value}).then(status=>{
    if(serial!==poolRequestEpoch||!linkedGrid()||job.id!==id)return;
    componentPoolPending=null;trackedGrid=status;grid=status;drawGrid();gridStatus();updatePenaltyControls();
   }).catch(error=>{
    if(serial!==poolRequestEpoch||!linkedGrid()||job.id!==id)return;
    componentPoolPending=null;poolRequestKey='';updatePenaltyControls();$('component-pool-status').hidden=false;$('component-pool-status').textContent=error.message;
   });
  }
  function syncLinkedControls(fromMain=true){
   if(!linkedGrid())return;
   const pairs=[['grid-opacity','nmf-map-opacity','opacity'],['map-mode','pca-map-metric','mode'],
    ['map-display','pca-map-display'],['map-phase','nmf-map-phase'],['map-symbol','pca-map-symbols'],
    ['map-show-rim','pca-map-rim','check'],['map-normalize','pca-map-normalize','check'],['grid-workers','pca-workers']];
   for(const [main,detail,type]of pairs){
    const a=$(fromMain?main:detail),b=$(fromMain?detail:main);
    if(type==='check'){b.checked=a.checked;continue}
    let value=a.value;
    if(type==='opacity')value=String(Number(value)*(fromMain ? .01 : 100));
    if(type==='mode')value=(fromMain?{top:'best',support:'frequency'}:{best:'top',frequency:'support'})[value]||value;
    if(b.tagName!=='SELECT'||[...b.options].some(o=>o.value===value))b.value=value;
   }
   if(fromMain)preferredMapDisplay=readPreference('tem-map-display','hex');
   else{
    writePreference('tem-grid-opacity',Number($('grid-opacity').value));
    writePreference('tem-map-mode',$('map-mode').value);
    if($('pca-map-display').value!=='centres')writePreference('tem-map-display',$('pca-map-display').value);
    for(const [id,key]of [['map-show-rim','tem-map-show-rim'],['map-normalize','tem-map-normalize']])writePreference(key,$(id).checked);
    writePreference('tem-map-symbol',$('map-symbol').value);syncMapDisplay();updateGridOpacity();
   }
   rememberViewer();
  }
  $('component-map-top').onchange=()=>{selectTopHypotheses($('component-map-top').value);syncLinkedPool();drawPhaseMap();rememberViewer()};
  $('component-map-sort').onchange=()=>{$('pca-map-sort').value=$('component-map-sort').value;orderHypotheses(data.phase_support);drawPhaseMap();rememberViewer()};
  document.addEventListener('tem-grid-view-updated',()=>{
   if(linkedGrid())grid=PcaView.restoreComponentDisplay(grid,data?.phase_support);
   syncLinkedPool();
   if(!grid?.component){linkedJob=null;return}
   if(!linkedGrid()){
    if(reconnectingGrid===grid.id)return;
    reconnectingGrid=grid.id;
    reconnect().finally(()=>{reconnectingGrid=null;if(linkedGrid()){syncLinkedControls();syncLinkedPool()}});
    return;
   }
   if(linkedJob!==grid.id){linkedJob=grid.id;syncLinkedControls()}
   syncLinkedPool();
  });
  for(const id of ['grid-opacity','map-mode','map-display','map-phase','map-symbol','map-show-rim','map-normalize','grid-workers'])$(id).addEventListener(id==='grid-opacity'?'input':'change',()=>{syncLinkedControls();drawPhaseMap()});
  for(const id of ['nmf-map-opacity','pca-map-metric','pca-map-display','nmf-map-phase','pca-map-symbols','pca-map-rim','pca-map-normalize','pca-workers'])$(id).addEventListener(id==='nmf-map-opacity'?'input':'change',()=>syncLinkedControls(false));
  for(const id of ['pca-map-mode','pca-map-colour'])$(id).addEventListener('change',()=>{if(linkedGrid())drawGrid()});
  const isPca=()=>data?.decomposition==='pca';
  const sourceLabel=g=>isPca()?PcaView.sourceLabel(g):`NMF ${g.components.map(i=>i+1).join(' + ')}`;
  const hypothesisIdentity=(m,rotation=m.rotation_deg)=>`${m.phase==='OMEGA'?'ω':m.phase} ${zoneLabel(m)} · ${rotation.toFixed(1)}°`;
  const hypothesisLabel=m=>`${hypothesisIdentity(m)} · ${m.sources?.length>2?m.sources.length+' sources':sourceLabel(m)}`;
  function showSection(next,scroll=false){
   section=next;
   for(const panel of dialog.querySelectorAll('[data-pca-panel]'))panel.hidden=panel.dataset.pcaPanel!==section;
   for(const button of dialog.querySelectorAll('[data-pca-tab]')){const active=button.dataset.pcaTab===section;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1}
   const mapAvailable=Boolean(data&&section==='signals');
   $('pca-inspect').hidden=!mapAvailable;$('pca-reference').hidden=!data||section!=='signals';
   if(mapAvailable)inspect();
   if(section==='support'&&data)drawPhaseMap();
   if(scroll)dialog.scrollTop=0;
  }
  for(const button of dialog.querySelectorAll('[data-pca-tab]'))button.onclick=()=>showSection(button.dataset.pcaTab,true);
  $('pca-navigation').onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;const tabs=[...dialog.querySelectorAll('[data-pca-tab]')].filter(b=>!b.hidden),current=tabs.indexOf(document.activeElement);if(current<0)return;e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(current+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;showSection(tabs[next].dataset.pcaTab);tabs[next].focus()};
  $('pca-window-preview').onclick=()=>{$('pca-inspect').open=!$('pca-inspect').open;if($('pca-inspect').open)$('pca-inspect').scrollIntoView({block:'nearest'})};
  $('pca-inspect').ontoggle=()=>$('pca-window-preview').setAttribute('aria-expanded',String($('pca-inspect').open));
  const sourceContext=()=>JSON.stringify([fileId,meta?.sha256_pixels,meta?.pixel_x_nm,meta?.pixel_y_nm,settings()]);
  const notify=(message,error=false)=>{$('pca-status').textContent=message;$('pca-status').classList.toggle('error',error)};
  const running=()=>job?.state==='running'||pipeline!==null;
  const canInspect=()=>Boolean(data&&(!running()||['fit','support'].includes(pipeline?.stage||job?.operation)));
  const inspector=$('nmf-group-detail');
  function closeInspector(){groupEpoch++;inspectorRender=null;if(inspector.open)inspector.close()}
  inspector.addEventListener('close',()=>{groupEpoch++});
  $('pca-batch-open').onclick=()=>{
   let requested;try{requested=options()}catch(error){notify(error.message,true);return}
   $('grid-mode').value=$('pca-method').value;
   restoreComponentControls({options:requested,fit_options:{combination_mode:$('pca-combination-mode').value,peak_fraction:Number($('nmf-cutoff').value)}});
   const dimensions=meta?overlapDimensions(overlapRequest(),meta):null;
   // Retain image/window-relative batch sizing when the inspector still shows
   // that source's resolved dimensions. An intentional edit becomes fixed nm.
   if(!dimensions||Math.abs(dimensions.width-Number($('pca-window').value))>1e-6){$('map-size-mode').value='fixed_nm';$('map-window').value=$('pca-window').value}
   if(!dimensions||Math.abs(dimensions.spacing-Number($('pca-spacing').value))>1e-6){$('map-spacing-mode').value='fixed_nm';$('map-spacing').value=$('pca-spacing').value}
   for(const [target,source]of [['map-layout','pca-sampling'],['map-passes','pca-passes'],['grid-workers','pca-workers']])$(target).value=$(source).value;
   $('map-sample-edges').checked=$('pca-rim').checked;
   updateGridSizeNote();rememberBasicControls();dialog.close();$('batch-panel').open=true;$('batch-panel').scrollIntoView({block:'start'});
  };
  function controls(){
   const blocked=running()||batchRunning||isGridRunning();
   for(const field of form.querySelectorAll('input,select'))field.disabled=blocked||exporting;
   $('pca-workers').disabled=blocked||exporting||!config?.component_workers;
   $('pca-workers').options[0].textContent=`Auto (${config?.grid_workers_default||1})`;
   $('pca-run').disabled=blocked||exporting||!snapshot;
   $('pca-progress').hidden=!running();
   $('nmf-build-map').disabled=!data?.fits||data.fits.completed!==data.fits.total||blocked||exporting;
   $('nmf-fit').disabled=!data||blocked||exporting;$('nmf-cutoff').disabled=blocked||exporting;
   $('pca-cancel').disabled=!running();$('pca-export').disabled=!data||blocked||exporting;
   const pca=$('pca-method').value==='pca';
   $('nmf-iterations-label').hidden=pca;$('nmf-iterations').disabled=pca||blocked||exporting;
   $('nmf-iteration-status').hidden=!data||data.decomposition!=='nmf';for(const id of ['pca-combination-scope','pca-combination-help'])$(id).hidden=!pca;
   for(const check of dialog.querySelectorAll('.pca-fit-check input'))check.disabled=blocked||exporting;
   $('pca-refit-selected').hidden=!data||!isPca();$('pca-refit-selected').disabled=blocked||exporting||!fitComponents?.size;
   if(data&&isPca()&&!running()&&fitComponents){const fitted=data.fits?.feature_components||data.components.map(c=>c.index);$('pca-fit-selection-note').textContent=!fitComponents.size?'Select at least one PC for fitting.':fitted.length!==fitComponents.size||fitted.some(i=>!fitComponents.has(i))?'Selection changed · refit to update crystal fits and mapping.':''}
   updateMapStatus($('pca-map-metric').value==='raw');
   updateMapExportControls();
  }
  function combinationOptions(){
   if(!data&&!fitComponents)return {combination_mode:$('pca-combination-mode').value};
   const k=data?.components.length||Number($('pca-count').value),ids=fitComponents?[...fitComponents].filter(i=>i<k).sort((a,b)=>a-b):Array.from({length:k},(_,i)=>i);
   if(!ids.length)throw new Error('Select at least one PC for fitting on the Signals cards.');
   return {combination_mode:$('pca-combination-mode').value,combination_components:ids,feature_components:ids};
  }
  function clearResults(){aggregateEpoch++;aggregateView=null;aggregateKey=aggregateFamily=aggregatePending=aggregateError="";mapHit=null;fitComponents=null;closeInspector();liveRevision=0;spectrumEpoch++;groupPreviews.clear();data=null;selected.clear();$('pca-results').hidden=true;$('pca-navigation').hidden=true;$('pca-setup').open=true;sampleEpoch++;groupEpoch++;sourceImage=null;controls()}
  function options(){return {...workerOptions(),method:$('pca-method').value,window_nm:Number($('pca-window').value),spacing_nm:Number($('pca-spacing').value),layout:$('pca-sampling').value,passes:Number($('pca-passes').value),sample_edges:$('pca-rim').checked,components:Number($('pca-count').value),angular_sigma_deg:Number($('pca-angle').value),spacing_sigma_percent:Number($('pca-scale').value),normalization:$('pca-normalization').value,...nmfIterationOptions($('pca-method').value,$('nmf-iterations').value)}}
  const palette=signed=>$('pca-palette').value==='auto'?(signed?'rdbu':$('palette').value):$('pca-palette').value;
  const sharedPca=()=>data?.decomposition!=='nmf'&&$('pca-scale-shared').getAttribute('aria-pressed')==='true';
  let sharedRanges=null;
  function spectrumDisplay(component){
   const signed=data.decomposition!=='nmf',limits=component.spectrum.limits;
   return sharedPca()?{multiplier:PcaView.scoreRms(component),range:sharedRanges.spectrum,signed}:
    {multiplier:1,range:{low:limits[0],high:limits[1]},signed};
  }
  function spectrumCanvas(canvas,component){
   const spec=component.spectrum,ctx=canvas.getContext('2d');
   if(!spec.raster){const img=new Image();img.onload=()=>ctx.drawImage(img,0,0,canvas.width,canvas.height);img.src=spec.image;return}
   canvas.width=canvas.height=spec.size;
   const display=spectrumDisplay(component),bytes=atob(spec.raster),pixels=ctx.createImageData(spec.size,spec.size),lut=Array.from({length:255},(_,i)=>PcaView.palette(PcaView.spectrumLevel(i,spec.limits,display.multiplier,display.range),palette(display.signed)));
   for(let i=0;i<bytes.length;i++){const v=bytes.charCodeAt(i),c=v===255?[5,10,15]:lut[v];pixels.data.set([...c,255],i*4)}
   ctx.putImageData(pixels,0,0);
  }
  function paintMap(canvas,values,signed,outline=false){
   const p=data.plan,[height,width]=p.image_shape,ctx=canvas.getContext('2d'),scale=Math.min(canvas.width/width,canvas.height/height),ox=(canvas.width-width*scale)/2,oy=(canvas.height-height*scale)/2;
   ctx.fillStyle='#050a0f';ctx.fillRect(0,0,canvas.width,canvas.height);
   if(sourceImage?.complete&&sourceImage.naturalWidth)ctx.drawImage(sourceImage,ox,oy,width*scale,height*scale);
   const range=signed?(sharedPca()?sharedRanges.map:PcaView.signedRange(values)):PcaView.mapRange(values,$('pca-contrast').value==='variation'),[w,h]=p.window_pixels,[dx,dy]=[p.spacing_nm[0]/p.pixel_nm[0],p.spacing_nm[1]/p.pixel_nm[1]];
   ctx.globalAlpha=Number($('pca-opacity').value);
   const flat=values.flat(),raster=PcaView.signalRaster(p),layer=document.createElement('canvas');layer.width=raster.width;layer.height=raster.height;
   const paint=layer.getContext('2d'),pixels=paint.createImageData(layer.width,layer.height);
   raster.indices.forEach((i,pixel)=>{if(i<0)return;const colour=PcaView.palette((flat[i]-range.low)/Math.max(range.high-range.low,1e-20),palette(signed));pixels.data.set([...colour,255],pixel*4)});
   paint.putImageData(pixels,0,0);ctx.imageSmoothingEnabled=false;ctx.drawImage(layer,ox,oy,width*scale,height*scale);
   ctx.globalAlpha=1;
   if(outline){const r=PcaView.windows(p)[index];ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.strokeRect(ox+r.x*scale,oy+r.y*scale,w*scale,h*scale)}
   return range;
  }
  function rangeKey(container,range,signed){
   const bar=document.createElement('span');bar.className='pca-colourbar';bar.style.background=`linear-gradient(to right,${Array.from({length:9},(_,i)=>`rgb(${PcaView.palette(i/8,palette(signed)).join(',')})`).join(',')})`;
   const text=document.createElement('span');text.textContent=`${range.low.toPrecision(3)}${signed?' · 0 ·':' →'} ${range.high.toPrecision(3)}${range.uniform?' · uniform':''}`;
   container.replaceChildren(bar,text);
  }
  function drawOverview(){
   const box=$('pca-overview');box.replaceChildren();
   const signed=data.decomposition!=='nmf';
   for(const c of data.components){
    const card=document.createElement('article');card.className='pca-signal';card.classList.toggle('expanded',expandedSignals.has(c.index));
    const title=document.createElement('button');title.type='button';title.className='pca-signal-heading';title.dataset.signal=String(c.index);title.textContent=`${signed?'PC':'NMF'} ${c.index+1} · ${(100*c.variance).toFixed(1)}% ${signed?'variance':'signal share'}`;
    title.style.setProperty('--signal-share',`${Math.max(0,Math.min(1,c.variance))*100}%`);title.setAttribute('aria-expanded',String(expandedSignals.has(c.index)));
    title.title=(signed?'Share of total variance after mean subtraction.':'Share of reconstructed area-weighted log-power signal across sampled windows; spectra may be unit-normalized. Includes shared background. Not explained variance, distinct-peak importance, area or phase fraction.')+' Header fill uses the full 0–100% scale. Click to enlarge or restore this card.';
    title.onclick=()=>{if(expandedSignals.has(c.index))expandedSignals.delete(c.index);else expandedSignals.add(c.index);drawOverview();box.querySelector(`[data-signal="${c.index}"]`).focus({preventScroll:true})};
    const map=document.createElement('canvas');map.width=map.height=350;map.setAttribute('aria-label',title.textContent+' spatial map');map.setAttribute('role','img');map.className='pca-mini-map';map.dataset.component=String(c.index);map.tabIndex=0;map.title='Click a location to inspect its spectrum; arrow keys move between windows';map.onclick=selectMapWindow;map.onkeydown=stepMapWindow;
    const key=document.createElement('div');key.className='pca-mini-key';const range=paintMap(map,c.scores,signed,true);rangeKey(key,range,signed);
    const label=document.createElement('div');label.className='hint';label.textContent=`${sharedPca()?'RMS contribution':'Spectrum'} · ±${data.plan.g_max} nm⁻¹`;
    label.classList.add('pca-spectrum-heading');
    for(const side of signed?['positive','negative']:[null]){const fits=document.createElement('button');fits.type='button';fits.className='pca-card-fits';fits.textContent=side?'Fit '+(side==='positive'?'+':'−'):'Fits';fits.setAttribute('aria-label',side?`Inspect ${side} features of PC ${c.index+1}`:`Inspect crystal fits for NMF ${c.index+1}`);fits.onclick=()=>side?inspectLobe(c.index,side):inspectComponent(c.index);label.append(fits)}
    const spectrum=document.createElement('canvas');spectrum.setAttribute('role','img');spectrum.setAttribute('aria-label',title.textContent+' spectrum');spectrumCanvas(spectrum,c);if(!signed)componentAction(spectrum,c.index);
    const heading=document.createElement('div');heading.className='pca-card-header';heading.append(title);
    if(signed){const choice=document.createElement('label'),check=document.createElement('input');choice.className='pca-fit-check';check.type='checkbox';check.checked=fitComponents?.has(c.index)??true;check.disabled=running()||exporting;check.setAttribute('aria-label',`Use PC ${c.index+1} in fitting`);choice.title='Use this PC’s positive/negative features and selected combinations in the next fit. Display and decomposition stay unchanged.';
     check.onchange=()=>{if(!fitComponents)fitComponents=new Set(data.components.map(c=>c.index));if(check.checked)fitComponents.add(c.index);else fitComponents.delete(c.index);controls()};choice.append(check);heading.append(choice)}
    card.append(heading,map,key,label,spectrum);
    if(signed){const spectralKey=document.createElement('div');spectralKey.className='pca-mini-key';rangeKey(spectralKey,spectrumDisplay(c).range,true);card.append(spectralKey)}
    box.append(card);
   }
  }
  let spectrumEpoch=0;
  const groupPreviews=new Map();
  function selectedSpectrumGroup(){return [...selected].sort((a,b)=>a-b)}
  function inspectSelectedSpectrum(){
   inspectGroup({components:selectedSpectrumGroup()});
  }
  function drawSelectedSpectrum(mode,overview){
   const serial=++spectrumEpoch,canvas=$('pca-spectrum'),label=$('pca-spectrum-label');
   const group=mode==='group',nmf=data.decomposition==='nmf';
   $('pca-spectrum-key').hidden=true;
   canvas.closest('figure').hidden=mode==='residual'||(group&&!nmf);
   $('nmf-inspect-component').hidden=!nmf;
   if(overview||canvas.closest('figure').hidden)return;
   const ids=selectedSpectrumGroup(),name=`NMF ${ids.map(i=>i+1).join(' + ')} combined spectrum`,key=job.id+':'+ids.join(',');
   canvas.setAttribute('role','button');canvas.tabIndex=0;canvas.title='Inspect this group’s detected peaks and crystal fits';
   canvas.onclick=inspectSelectedSpectrum;
   canvas.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();inspectSelectedSpectrum()}};
   canvas.setAttribute('aria-label',name);label.textContent=name+' · loading…';
   canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
   if(!groupPreviews.has(key)){
    if(groupPreviews.size>64)groupPreviews.clear();
    groupPreviews.set(key,api('pca/group-preview',{id:job.id,components:ids}).catch(error=>{groupPreviews.delete(key);throw error}));
   }
   groupPreviews.get(key).then(result=>{
    if(serial!==spectrumEpoch)return;
    spectrumCanvas(canvas,result);label.textContent=name+(result.cooccurring_windows?'':' · no co-occurring windows');
   }).catch(error=>{if(serial===spectrumEpoch)label.textContent=name+' · '+error.message});
  }
  function drawMap(){
   if(!data)return;
   sharedRanges=data.decomposition==='nmf'?null:PcaView.sharedPcaRanges(data);
   const overview=$('pca-layout').value==='overview';
   $('pca-signal-scale-label').hidden=data.decomposition==='nmf'||!overview;
   $('pca-overview').hidden=!overview;$('pca-summary-view').hidden=overview;
   const mode=$('pca-layout').value;
   $('pca-map-group-label').hidden=mode!=='group';
   $('pca-map-contrast-label').hidden=overview&&data.decomposition!=='nmf';
   if(!overview){const values=PcaView.values(data,mode,0,[...selected]);const range=paintMap($('pca-map'),values,false,true);rangeKey($('pca-map-key'),range,false);$('pca-map-label').textContent=mode==='group'?'Group activity':'Unexplained variation'}
   drawSelectedSpectrum(mode,overview);
   if(overview)drawOverview();drawPhaseMap();
  }
  async function inspect(){
   if(!canInspect()||!selected.size||$('pca-inspect').hidden)return;
   const serial=++sampleEpoch,jobId=job.id;
   $('pca-sample-label').textContent=`Window ${index+1} of ${data.plan.count} · loading spectra…`;
   try{
    const r=await api('pca/sample',{id:jobId,index,components:[...selected].sort((a,b)=>a-b)});
    if(serial!==sampleEpoch||job?.id!==jobId)return;
    sampleImages=r;renderSpectrumPreviews();
    $('pca-sample-label').textContent=`Window ${index+1} of ${data.plan.count} · X ${r.roi[0]}, Y ${r.roi[1]} · ${r.roi[2]} × ${r.roi[3]} px`;
    $('pca-sample-note').textContent=`These views use the same intensity range. Reconstruction uses ${r.selected.length} selected component(s)${data.decomposition==='nmf'?'':' plus the mean'}. ${(100*r.negative_fraction).toFixed(1)}% of reconstructed bins are negative and displayed black.`;
   }catch(e){if(serial===sampleEpoch)notify(e.message,true)}
  }
  function showResult(r,{keepInspector=false}={}){
   const first=!data;
   if(first){$('pca-setup').open=false;section='signals';expandedSignals.clear();$('pca-layout').value='overview'}
   data=r;if(first&&!fitComponents)fitComponents=new Set(r.fits?.feature_components||snapshot?.fit_options?.feature_components||r.components.map(c=>c.index));
   if(first||!keepInspector)closeInspector();if(first){selected=new Set(r.components.map(c=>c.index));index=Math.floor(r.plan.count/2)}
   $('pca-results').hidden=false;$('pca-navigation').hidden=false;$('pca-group').replaceChildren();$('pca-map-group').replaceChildren();
   const pca=r.decomposition==='pca';
   $('pca-smoothed-input').hidden=!(r.plan.angular_sigma_deg>0||r.plan.spacing_sigma_percent>0);
   $('pca-tab-support').textContent='Mapping';
   $('nmf-support-heading').textContent='Mapping';
   $('nmf-fit').textContent=pca?'Fit selected scope':'Fit all combinations';
   $('nmf-build-map').textContent='Update mapping';
   $('nmf-cutoff-label').textContent='Peak cutoff';
    $('nmf-fit-help').textContent=pca?'Individual positive/negative features are fitted separately. Selected combinations reconstruct the mean plus actual signed scores times loadings at each sampled window. Up to five distinct candidates per phase per source/subset are retained, with an exact source window. Select PCs on the Signals cards; choose combination fitting in Analysis settings. Original-window support is checked separately.':'Every nonempty NMF subset is fitted with captured phase and scale settings. Weighted sums use mean coefficients in co-occurring windows, or global means if none. Ranks use position minus scale cost, without main-analysis photometric penalties.';
   $('nmf-fit-help').textContent+=' Peak cutoff is the fraction of the strongest maximum above the median at the same reciprocal radius: default 0.35. Higher values reject more weak/background maxima. This cutoff applies only to component features and combinations. Original windows use the main FFT processing settings. It is not a distance or an absolute brightness threshold. Matching uses the same native FFT taper-response width as ordinary FFT fits; optional decomposition smoothing does not widen it.';
   $('nmf-map-phase-label').textContent='Phase';
   $('nmf-map-help').textContent=pca?'The ticked hypotheses form the map pool. Best local match colours each window centre by its highest-support passing member; all locally supported shows every passing pool member. No passing member means unresolved. A white corner marks close competing explanations of shared peaks. Multiple patterns require at least three unique nonparallel profiles and over 15% of detected profiles per pattern. Passing overlays alone are not proof of coexistence or phase fractions. All hypotheses are checked against every original unbroadened window with ±3°/±3% refinement (rotation only for fixed scale), regardless of PCA score.':'Ticked hypotheses form the map pool. Near-identical group fits share one representative and the union of eligible windows. Best local match shows the highest passing local score; all locally supported shows each passing pool member. Activity determines eligibility, not phase presence. White triangles indicate competing explanations; colours are not phase fractions.';
   showSection(section);
   r.components.forEach(c=>{
    for(const host of ['pca-group','pca-map-group']){
     const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=selected.has(c.index);check.value=String(c.index);check.setAttribute('aria-label',`${host==='pca-group'?'Reconstruct with':'Group map component'} ${c.index+1}`);label.append(check,document.createTextNode(String(c.index+1)));$(host).append(label);
     check.onchange=()=>{if(check.checked)selected.add(c.index);else if(selected.size>1)selected.delete(c.index);else{check.checked=true;return}for(const other of dialog.querySelectorAll('#pca-group input,#pca-map-group input'))other.checked=selected.has(Number(other.value));drawMap();inspect()};
    }
   });
   sampleImages=null;renderSpectrumPreviews();
   $('pca-mean-label').textContent=r.decomposition==='nmf'?'Mean NMF reconstruction':'PCA baseline';
   if(r.phase_support?.scoring_version==='native-fft-window-v1')$('nmf-map-help').textContent='Ticked hypotheses form the map pool. Each is checked against every original image window with the ordinary FFT peak detection, measured-peak weights, refinement, scale bounds and all ranking/screening terms. Component scores or factor activity do not gate acceptance. Best local match shows the highest passing rank; all locally supported shows every passing member. White corners and separate-pattern labels use the ordinary phase comparison. Features only provide starting geometries; discovery can still miss an orientation. Colours are not phase fractions.';
   $('pca-mean-help').textContent=pca?'Average of the inputs after optional smoothing and per-window normalization. PCA subtracts this baseline before finding components and adds it back during reconstruction. It can differ from the original average even when smoothing is zero. The display reverses reciprocal-area weighting, but does not restore each window’s original brightness. The two mean images use independent display ranges.':'Average spectrum reconstructed by all NMF factors, in the normalized input representation. NMF does not subtract a mean. This can differ from the original average because of normalization, optional smoothing and reconstruction error. The two images use independent display ranges.';
   $('pca-band').textContent=`${r.plan.g_min}–${r.plan.g_max} nm⁻¹ · +qx right, +qy up · centre excluded`;
   $('nmf-iteration-status').textContent=r.decomposition==='nmf'?PcaView.nmfStatus(r):'';
   notify(r.decomposition==='nmf'?`${r.plan.count} windows · NMF ${r.iterations} iterations · relative reconstruction error ${(100*r.relative_reconstruction_error).toFixed(1)}%${r.converged?'':' · iteration limit reached'}. Bars show signal shares, not phase fractions.`:`${r.plan.count} windows · ${(r.explained*100).toFixed(1)}% of variance retained. Components are not phases.`);
   $('nmf-fitting').hidden=false;showFits();showPhaseMaps();
   sourceImage=new Image();sourceImage.onload=drawMap;sourceImage.src='/api/file-preview?id='+encodeURIComponent(snapshot.file_id);
   controls();drawMap();
  }
  function applyLive(update){
   if(!data||!update.changed)return;
   liveRevision=update.revision;
   const fitsChanged=update.fit_status!==data.fit_status||update.fits?.completed!==data.fits?.completed;
   data.fit_status=update.fit_status;data.fits=update.fits;
   data.phase_support_status=update.phase_support_status;
   data.phase_support=PcaView.mergeLive(data.phase_support,update.phase_support);
   if(fitsChanged)showFits();
   showPhaseMaps();drawPhaseMap();
   $('pca-inspect').hidden=section!=='signals';
  }
  async function poll(serial){
   try{
    const next=await api('pca?id='+encodeURIComponent(job.id));if(serial!==epoch)return;job=next;
    if(job.automatic)pipeline=job.state==='running'?{stage:job.operation}:null;
    controls();
    if(!data&&job.has_result){const result=await api('pca/result?id='+encodeURIComponent(job.id));if(serial!==epoch)return;showResult(result);restoreView()}
    $('pca-progress').max=Math.max(1,job.total);$('pca-progress').value=job.completed;
    notify(`${job.stage} · ${job.completed}/${job.total} · ${job.elapsed_seconds}s${job.execution?` · ${job.execution.workers} worker${job.execution.workers===1?'':'s'}`:''}${job.state==='running'&&job.operation==='support'?' · crystal fits ready to inspect':''}`);
    if(job.state==='running'){
     if(data&&job.result_revision!==undefined&&job.result_revision!==liveRevision){
      const maps=data.phase_support;
      const update=await api('pca/live?id='+encodeURIComponent(job.id)+'&revision='+liveRevision+'&windows='+(maps?.windows.length||0)+'&generation='+encodeURIComponent(maps?.generation||''));
      if(serial!==epoch)return;applyLive(update);restoreView();
     }
     pollTimer=setTimeout(()=>poll(serial),600);
    }
    else if(job.state==='complete'){
     const result=await api('pca/result?id='+encodeURIComponent(job.id));if(serial!==epoch)return;
     const stage=pipeline?.stage||job.operation;
     const failure=stage==='fit'&&result.fit_status!=='complete'?result.fit_status||'incomplete':stage==='support'&&result.phase_support_status!=='complete'?result.phase_support_status||'incomplete':null;
     if(failure||stage==='support')pipeline=null;
     showResult(result,{keepInspector:['fit','support'].includes(stage)});
     restoreView();rememberViewer();
     if(failure){notify(`Analysis stopped: ${failure}. Completed results are retained.`,failure!=='cancelled');return}
     if(stage==='decomposition'&&pipeline)await startStage('fit',serial);
     else if(stage==='fit'&&pipeline)await startStage('support',serial);
     else if(stage==='support')notify(`${isPca()?'PCA':'NMF'} analysis complete · signals, crystal fits and ${isPca()?'original-window checks':'phase maps'} ready.`);
    }else{pipeline=null;controls();notify(job.state==='error'?job.error:'Analysis cancelled.',job.state==='error')}
   }catch(e){if(serial===epoch){
    if(!e.status||e.status>=500){notify('Connection interrupted · reconnecting to the analysis…',true);pollTimer=setTimeout(()=>poll(serial),1500)}
    else{pipeline=null;job={...job,state:'error'};controls();notify(e.message,true)}
   }}
  }
  async function startStage(stage,serial){
   const body={id:job.id,...workerOptions()};if(stage==='fit')body.options={peak_fraction:pipeline?.cutoff??Number($('nmf-cutoff').value),...workerOptions(),...(isPca()?combinationOptions():{})};
   if(pipeline)pipeline.stage=stage;
   if(stage==='fit'){closeInspector();sampleEpoch++;data.fits=null;data.fit_status='running';showFits()}
   data.phase_support=null;data.phase_support_status=stage==='support'?'running':null;symbolModels=null;showPhaseMaps();
   job={...job,state:'running',operation:stage};controls();$('pca-progress').value=0;
   notify(stage==='fit'?(isPca()?'Stage 2/3 · fitting PCA features and selected combinations…':'Stage 2/3 · fitting all crystal combinations…'):'Stage 3/3 · checking original windows · crystal fits are ready to inspect');
   const response=await api('pca/'+stage,body);if(serial!==epoch)return;job=response;
   if(cancelRequested)await api('pca/cancel',{id:job.id});
   poll(serial);
  }
  const viewerKey=()=>`tem-pca-viewer:${config?.state_namespace||'default'}`;
  const viewControlIds=['pca-layout','pca-palette','pca-opacity','pca-contrast','pca-map-mode','pca-map-colour','pca-map-sort','pca-map-top','nmf-map-phase','nmf-map-opacity','pca-map-metric','pca-map-display','pca-map-symbols','pca-workers'];
  function savedViewer(){try{const saved=readPreference(viewerKey(),null);return typeof saved==='string'?JSON.parse(saved):saved}catch{return null}}
  function rememberViewer(){
   if(!job?.id||!snapshot||pendingView)return;
   writePreference(viewerKey(),{id:job.id,file_id:snapshot.file_id,open:dialog.open,section,index,
    selected:[...selected],hypotheses:[...selectedHypotheses],manualPool,fitComponents:fitComponents?[...fitComponents]:null,normalise:$('pca-map-normalize').checked,showRim:$('pca-map-rim').checked,shared:sharedPca(),
    controls:Object.fromEntries(viewControlIds.map(id=>[id,$(id).value]))});
  }
  function restoreView(){
   if(!pendingView||!data)return;
   const view=pendingView;
   for(const [id,value] of Object.entries(view.controls||{}))if(viewControlIds.includes(id)&&$(id).value!==String(value))$(id).value=String(value);
   index=Math.max(0,Math.min(data.plan.count-1,Number(view.index)||0));if(view.fitComponents)fitComponents=new Set(view.fitComponents.filter(i=>i<data.components.length));$('pca-map-normalize').checked=!!view.normalise;
   $('pca-map-rim').checked=view.showRim??true;
   const ids=(view.selected||[]).filter(i=>data.components.some(c=>c.index===i));if(ids.length)selected=new Set(ids);
   for(const check of dialog.querySelectorAll('#pca-group input,#pca-map-group input'))check.checked=selected.has(Number(check.value));
   $('pca-scale-shared').setAttribute('aria-pressed',String(!!view.shared));$('pca-scale-individual').setAttribute('aria-pressed',String(!view.shared));
   showSection(['signals','fits','support'].includes(view.section)?view.section:'signals');
   if(data.phase_support){
    orderHypotheses(data.phase_support);
    if(view.manualPool){manualPool=true;selectedHypotheses.clear();for(const id of view.hypotheses||[])if(data.phase_support.models.some(m=>m.id===id))selectedHypotheses.add(id)}
    else selectTopHypotheses(view.controls?.['pca-map-top']??'auto');
   }
   controls();drawMap();
   // A saved map selection is applied after the first map snapshot arrives.
   if(data.phase_support||view.section!=='support'||!running())pendingView=null;
  }
  async function reconnect({reopen=false}={}){
   const source=fileId,serial=++restoreEpoch;
   if(!meta||isDiffraction()||!config?.shared_spectra_pca)return false;
   try{
    const retained=await api('pca/current');
    if(serial!==restoreEpoch||source!==fileId)return true;
    if(!retained?.viewer||retained.viewer.file_id!==source)return false;
    if(retained.job.id===job?.id&&data){controls();rememberViewer();return true}
    const saved=savedViewer(),view=saved?.id===retained.job.id?saved:null;
    clearTimeout(pollTimer);const pollEpoch=++epoch;pipeline=null;clearResults();
    job=retained.job;snapshot=retained.viewer;context=sourceContext();cancelRequested=false;
    pipeline=job.automatic&&job.state==='running'?{stage:job.operation}:null;
    pendingView=view;
    const fields={method:'pca-method',window_nm:'pca-window',spacing_nm:'pca-spacing',components:'pca-count',angular_sigma_deg:'pca-angle',spacing_sigma_percent:'pca-scale',normalization:'pca-normalization',layout:'pca-sampling',passes:'pca-passes'};
    for(const [key,id] of Object.entries(fields))if(snapshot.options[key]!==undefined)$(id).value=snapshot.options[key];
    $('nmf-iterations').value=String(snapshot.options.nmf_max_iterations??300);
    $('nmf-cutoff').value=snapshot.fit_options.peak_fraction??.35;
    $('pca-workers').value=String(snapshot.fit_options.workers??snapshot.options.workers??1);
    $('pca-combination-mode').value=snapshot.fit_options.combination_mode??'together';
    $('pca-rim').checked=snapshot.options.sample_edges??false;
    $('pca-run').textContent='Run '+$('pca-method').value.toUpperCase();
    $('pca-source').textContent=`${meta.name} · retained run · ${snapshot.settings.g_min}–${snapshot.settings.g_max} nm⁻¹ · ${snapshot.settings.fft_window} window`;
    if(reopen&&view?.open&&!dialog.open){dialog.showModal();document.documentElement.classList.add('pca-open')}
    controls();notify('Reconnecting to retained analysis…');
    await poll(pollEpoch);return true;
   }catch(e){
    if(serial!==restoreEpoch)return true;
    if(!e.status||e.status>=500){notify('Connection interrupted · reconnecting to the analysis…',true);clearTimeout(pollTimer);pollTimer=setTimeout(()=>reconnect({reopen}),1500);return true}
    notify(e.message,true);return false;
   }
  }
  document.addEventListener('tem-image-opened',()=>{
   if(snapshot&&snapshot.file_id!==fileId){++epoch;clearTimeout(pollTimer);pipeline=null;job=null;snapshot=null;pendingView=null;clearResults();if(dialog.open)dialog.close()}
   reconnect({reopen:true});
  });
  window.addEventListener('pagehide',rememberViewer);
  // Save after the control's own handler updates the selection.
  for(const name of ['click','change','input'])dialog.addEventListener(name,()=>{pendingView=null;queueMicrotask(rememberViewer)});
  dialog.addEventListener('close',rememberViewer);
  $('open-pca').onclick=async()=>{
   dialog.showModal();document.documentElement.classList.add('pca-open');
   if(await reconnect())return;
   if(!meta||isDiffraction()||!config?.shared_spectra_pca){snapshot=null;controls();notify(!config?.shared_spectra_pca?'Restart the feature-branch backend to enable this workspace.':'Select a calibrated real-space image for local FFT PCA / NMF.',true);return}
   if(!running()&&context!==sourceContext()){
    context=sourceContext();snapshot=JSON.parse(JSON.stringify(requestBody()));job=null;clearResults();
    const physical=Math.min(meta.width*meta.pixel_x_nm,meta.height*meta.pixel_y_nm);
    $('pca-window').value=(physical*.1).toFixed(3);$('pca-spacing').value=(physical*.05).toFixed(3);
    if(componentGridMode()){
     const sampling=overlapRequest(),size=overlapDimensions(sampling,meta);$('pca-method').value=componentGridMode();
     $('pca-window').value=size.width;$('pca-spacing').value=size.spacing;
     $('pca-sampling').value=sampling.layout;$('pca-passes').value=sampling.passes;$('pca-rim').checked=sampling.sample_edges;
     $('pca-workers').value=$('grid-workers').value;
    }
    $('pca-source').textContent=`${meta.name} · whole image · ${snapshot.settings.g_min}–${snapshot.settings.g_max} nm⁻¹ · ${snapshot.settings.fft_window} window`;
    notify('Uses the current FFT window and fitting band. Run continues through crystal fitting and original-window checks.');
   }
   controls();
   rememberViewer();
  };
  form.onsubmit=async event=>{
   event.preventDefault();if(!snapshot||running())return;
   const serial=++epoch;clearTimeout(pollTimer);cancelRequested=false;pipeline={stage:'decomposition',cutoff:Number($('nmf-cutoff').value)};clearResults();job={state:'running'};controls();notify('Starting decomposition…');$('pca-progress').value=0;
   try{const response=await api('pca',{...snapshot,options:options(),automatic:true,fit_options:{...workerOptions(),peak_fraction:Number($('nmf-cutoff').value),...($('pca-method').value==='pca'?combinationOptions():{})}});if(serial!==epoch)return;job=response;pendingView=null;rememberViewer();if(cancelRequested)await api('pca/cancel',{id:job.id});poll(serial)}
   catch(e){if(serial===epoch){pipeline=null;job=null;controls();notify(e.message,true);if(!e.status||e.status>=500)reconnect()}}
  };
  $('pca-method').onchange=()=>{$('pca-run').textContent='Run '+$('pca-method').value.toUpperCase();controls()};
  $('pca-combination-mode').onchange=controls;
  $('pca-cancel').onclick=async()=>{cancelRequested=true;pipeline=null;if(!job?.id)return;try{await api('pca/cancel',{id:job.id});notify('Cancelling after the current FFT, matrix step or template fit…')}catch(e){notify(e.message,true)}};
  $('pca-close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{closeInspector();document.documentElement.classList.remove('pca-open')});
  for(const id of ['pca-opacity','pca-contrast','pca-layout','pca-palette'])$(id).addEventListener('input',drawMap);
  $('pca-refit-selected').onclick=()=>{$('pca-fit-selection-note').textContent='';$('nmf-fit').click()};
  function refreshWindowSelection(canvas){
   if(section==='signals')$('pca-inspect').open=true;
   const component=canvas.dataset.component;drawMap();
   const target=canvas.id==='nmf-phase-map'?canvas:component===undefined?$('pca-map'):$('pca-overview').querySelector(`[data-component="${component}"]`);target?.focus({preventScroll:true});inspect();
  }
  function selectMapWindow(event){
   if(!canInspect())return;const canvas=event.currentTarget,box=canvas.getBoundingClientRect(),p=data.plan,[h,w]=p.image_shape;
   const scale=Math.min(box.width/w,box.height/h),ox=(box.width-w*scale)/2,oy=(box.height-h*scale)/2;
   const x=(event.clientX-box.left-ox)/scale,y=(event.clientY-box.top-oy)/scale;
   if(x<0||y<0||x>w||y>h)return;
   const hit=canvas.id==='nmf-phase-map'&&$('pca-map-metric').value!=='raw'?aggregateCell(x,y):null;
   if(canvas.id==='nmf-phase-map'&&$('pca-map-metric').value!=='raw'&&!hit)return;
   const next=hit?Number(hit.region_id):PcaView.nearest(p,x,y,canvas.id==='nmf-phase-map'?visibleMapWindows().map(w=>w.index):null);if(next>=0){index=next;refreshWindowSelection(canvas)}
  };
  function stepMapWindow(event){
   if(!canInspect()||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
   event.preventDefault();index=PcaView.neighbour(data.plan,index,event.key,event.currentTarget.id==='nmf-phase-map'&&$('pca-map-metric').value==='raw'?visibleMapWindows().map(w=>w.index):null);refreshWindowSelection(event.currentTarget);
  };
  $('pca-map').onclick=selectMapWindow;$('pca-map').onkeydown=stepMapWindow;
  function nativeValidation(){return data?.phase_support?.scoring_version==='native-fft-window-v1'}
  function componentFitColumns(original=false){
   const overrides={
    rank:[original?'Support ↓':'Rank ↓',`Position − scale cost${original?' (source fit + local refinement)':''}. Highest first; not a phase probability. Main-analysis weak-peak, missing-prediction, brightness and DD terms are not used here.`],
    peaks:['Matched\nprofiles','Assigned / detected profiles. Opposite spots count once. Original-window checks count only close assignments; feature search also admits displaced assignments with decreasing credit.'],
    coverage:['Coverage\nObserved | predicted','Assigned / detected profiles | assigned / predicted profiles. These are unweighted profile counts, not the main interface’s allowed / DD coverage.'],
    cost:['Scale\ncost',original?'Source-fit scale cost plus the local-refinement scale cost, subtracted from position.':'Scale cost subtracted from position.'],
   };
   if(original&&nativeValidation()){delete overrides.rank;delete overrides.cost;overrides.peaks=['Matched\nprofiles','Assigned / detected native FFT profiles; the ordinary four-width assignment rule and positional credit apply.'];overrides.coverage=['Coverage\nObserved | predicted','Measured-peak weighted coverage | assigned / predicted profiles. Ordinary FFT detector and fitting weights.']}
   return FIT_COLUMNS.map(([key,label,help])=>[key,...(overrides[key]||[label,help])]);
  }
  function componentFitHeader(table,{original=false,show=false,source=false}={}){
   table.className='model-table component-fit-table'+(show?' fit-table':'');
   const head=table.createTHead().insertRow();
   for(const [key,label,help] of [...(show?[['show','Show','Toggle this overlay']]:[]),...componentFitColumns(original)]){
    const cell=document.createElement('th');cell.scope='col';cell.className='col-'+key;cell.dataset.column=key;cell.textContent=key==='candidate'&&source?'Source / candidate\nZone axis':label;cell.title=help;
    if(key==='rank'){
     cell.setAttribute('aria-sort','descending');cell.title='';
     const host=document.createElement('span'),button=document.createElement('button'),popup=document.createElement('span');host.className='settings-help';button.type='button';button.className='settings-help-button';button.textContent='ⓘ';button.setAttribute('aria-label',original?'About window support score':'About component fit rank');popup.className='settings-help-popup';popup.setAttribute('role','tooltip');popup.textContent=help;host.append(button,popup);cell.append(host);
    }
    head.append(cell);
   }
  }
  function componentFitCells(row,m,peakCount,{original=false}={}){
   const assigned=m?(m.matches?new Set(m.matches.map(match=>match.node_index)).size:m.matched_profile_count):0;
   const total=m?.predicted_nodes?.length??m?.predicted_visible_band_node_count;
   const values={candidate:m?`${m.phase==='OMEGA'?'ω':m.phase} ${zoneLabel(m)}\n${m.rotation_deg.toFixed(1)}°`:'No fit',rank:m?.score?.toFixed(3)??'—',screen:m?(m.valid?'Pass':'Below'):'—',
    peaks:m?`${m.matched_profile_count}/${peakCount}`:`0/${peakCount}`,coverage:m?`${(100*m.coverage).toFixed(0)}% | ${total?(100*assigned/total).toFixed(0)+'%':'—'}`:'—',rms:m?.rms_nm_inv?.toFixed(3)??'—',
    position:m?(m.position_score??m.score).toFixed(3):'—',cost:m?((m.scale_penalty??0)+(original?(m.local_scale_penalty??0):0)).toFixed(3):'—',
    dimensions:m?fittedDimensions(m).replaceAll(' / ','\n'):'—',scale:m?scalePercentages(m).replaceAll(' / ','\n'):'—'};
   for(const [key,label,help] of componentFitColumns(original)){
    const cell=row.insertCell();cell.className='col-'+key;cell.dataset.column=key;cell.dataset.label=label.replaceAll('\n',' ');cell.textContent=values[key];cell.title=help;
    if(!m)continue;
    if(key==='candidate'){cell.style.color=phaseColors[m.phase]||'#ddd';if(typeof CrystalViewer!=='undefined')CrystalViewer.addButton(cell,m,{settings:snapshot?.settings})}
    if(key==='screen')cell.title=m.valid?'Passes the screen':m.rejection_reasons?.join('; ')||'Below screen';
    if(key==='coverage')cell.title=`Observed-profile coverage | ${assigned} of ${total??'unknown'} predicted profiles assigned. Opposite spots count once.${original?(nativeValidation()?' Ordinary weighted observed coverage; displaced assignments lose positional credit.':' Only close assignments are counted.'):' Unassigned predictions do not incur a missing-peak cost in this screen.'}`;
    if(key==='peaks'&&m.position_matching?.distance_scale_nm_inv)cell.title+=` Match ${original?'≤':'<'} ${(m.position_matching.distance_scale_nm_inv*(original&&!nativeValidation()?1:4)).toFixed(3)} nm⁻¹.`;
    if(key==='cost'&&!(original&&nativeValidation()))cell.title+=` Source ${(m.scale_penalty??0).toFixed(4)}${original?' + local '+(m.local_scale_penalty??0).toFixed(4):''}.`;
    if(key==='dimensions'||key==='scale')cell.title=scaleDetails(m)+(m.scale_note?' · '+m.scale_note:'')+' · '+help;
   }
  }
  function showFits(){
   const box=$('nmf-fit-results');box.replaceChildren();
   const fits=data?.fits;
   $('nmf-fit-count').textContent=isPca()?(fits?.combination_count?`${2*(fits?.feature_components?.length??data.components.length)} sides + ${fits.combination_count} combinations × ${fits.combination_windows} windows`:`${2*(fits?.feature_components?.length??data?.components.length??0)} signed sides`):`${2**(data?.components.length||0)-1} combinations`;
   $('nmf-fit-note').textContent=fits?`${fits.completed}/${fits.total} ${isPca()?'source fits':'combinations'} · ${data.fit_status||'complete'}. ${isPca()?'Feature and reconstruction fits are hypotheses; see Mapping for original-data support.':'Position − scale ranks; main-analysis photometric penalties are not used.'}`:isPca()?'Individual features and the selected combination scope will be fitted.':'Every nonempty combination will be fitted. Results remain experimental.';
   if(!fits)return;
   const sorted=fits.groups.filter(g=>g.completed_windows!==0||g.candidates.length).sort((a,b)=>(b.candidates[0]?.score??-Infinity)-(a.candidates[0]?.score??-Infinity));
   const table=document.createElement('table');componentFitHeader(table,{source:true});
   const body=table.createTBody();
   function appendRows(records){for(const group of records){
    const row=body.insertRow(),model=group.candidates[0];
    componentFitCells(row,model,group.peak_count);
    const cell=row.querySelector('.col-candidate'),actions=document.createElement('div'),button=document.createElement('button');actions.className='component-fit-source';button.type='button';button.textContent=isPca()?sourceLabel(group):'NMF '+group.components.map(i=>i+1).join(' + ');actions.append(button);cell.prepend(actions);button.title=isPca()?(group.kind==='combination'?`Inspect the score-weighted reconstruction from window ${group.window+1}`:'Inspect this signed feature’s crystal hypotheses'):'Show this group’s activity map and combined spectrum';button.onclick=()=>isPca()?inspectGroup(group):selectGroupMap(group);
    if(group.kind==='combination'&&group.completed_windows<group.total_windows){const note=document.createElement('span');note.className='hint';note.textContent=`${group.completed_windows}/${group.total_windows} windows · provisional`;actions.append(note)}
    if(!isPca()){const inspectButton=document.createElement('button');inspectButton.type='button';inspectButton.textContent='Fits';inspectButton.title='Inspect crystal fits for this group';inspectButton.onclick=()=>inspectGroup(group);actions.append(inspectButton);const count=document.createElement('span');count.className='hint';count.textContent=`${group.cooccurring_windows} co-occurring windows`;count.title='Windows where all selected factors exceed 20% of their own maximum; not proof of coexisting phases.';actions.append(count)}
   }}
   let shown=0;const more=document.createElement('button');more.type='button';
   const page=()=>{appendRows(sorted.slice(shown,shown+100));shown+=100;more.hidden=shown>=sorted.length;more.textContent=`Show next ${Math.min(100,sorted.length-shown)} combinations`};
   more.onclick=page;page();box.append(table,more);
  }
  function selectGroupMap(group){
   selected=new Set(group.components);
   for(const input of dialog.querySelectorAll('#pca-group input,#pca-map-group input'))input.checked=selected.has(Number(input.value));
   $('pca-layout').value='group';
   showSection('signals',true);drawMap();inspect();
  }
  function renderSpectrumPreviews(){
   if(data){$('pca-mean').src=sampledSpectrumUrl(data.mean);$('pca-raw-mean').src=sampledSpectrumUrl(data.raw_mean)}
   if(sampleImages){
    $('pca-original').src=sampledSpectrumUrl(sampleImages.raw);
    $('pca-processed').src=sampledSpectrumUrl(sampleImages.processed,sampleImages.raw);
    $('pca-reconstruction').src=sampledSpectrumUrl(sampleImages.reconstruction,sampleImages.raw);
   }
  }
  function sharedDisplayControl(id,label,host){
   const source=$(id),input=source.cloneNode(true);input.id='pca-shared-'+id;input.removeAttribute('aria-label');input.removeAttribute('aria-describedby');
   if(source.tagName==='BUTTON'){
    input.onclick=()=>source.click();host.append(input);return;
   }
   input.value=source.value;if(source.type==='checkbox')input.checked=source.checked;
   const field=document.createElement('label');field.textContent=label;
   if(source.type==='checkbox')field.className='check';field.append(input);host.append(field);
   const event=['range','number'].includes(source.type)?'input':'change';
   input.addEventListener(event,()=>{source.value=input.value;if(source.type==='checkbox')source.checked=input.checked;source.dispatchEvent(new Event(event,{bubbles:true}))});
  }
  function inspectorControls(phases){
   const display=$('nmf-group-display'),markers=$('nmf-group-marker-controls');display.replaceChildren();markers.replaceChildren();
   for(const [id,label]of [['palette','Intensity'],['contrast','Background, %'],['fft-white','White point, %'],['show-spectrum-overlays','Overlays']])sharedDisplayControl(id,label,display);
   for(const [id,label]of [['peak-marker','Peaks'],...phases.map(p=>[p.toLowerCase()+'-marker',phaseLabel(p)]),['show-peak-numbers','Peak numbers'],['marker-motion','Motion']])sharedDisplayControl(id,label,markers);
  }
  function syncInspectorControls(){
   for(const input of $('nmf-group-detail').querySelectorAll('[id^="pca-shared-"]')){
    const source=$(input.id.slice('pca-shared-'.length));input.value=source.value;
    if(source.type==='checkbox')input.checked=source.checked;
    if(source.hasAttribute('aria-pressed'))input.setAttribute('aria-pressed',source.getAttribute('aria-pressed'));
   }
  }
  for(const id of ['palette','contrast','fft-white','show-spectrum-overlays','peak-marker','show-peak-numbers','marker-motion','omega-color-by',...PHASES.map(p=>p.toLowerCase()+'-marker')]){
   const source=$(id),event=source.tagName==='BUTTON'?'click':['range','number'].includes(source.type)?'input':'change';
   source.addEventListener(event,()=>{syncInspectorControls();inspectorRender?.();if(['palette','contrast','fft-white'].includes(id)){renderSpectrumPreviews();if(id==='palette')drawMap()}});
  }
  for(const mode of ['individual','shared'])$('pca-scale-'+mode).onclick=()=>{
   for(const choice of ['individual','shared'])$('pca-scale-'+choice).setAttribute('aria-pressed',String(choice===mode));drawMap();
  };
  // Keep signed contrast options, and reuse every sequential palette from the main image.
  $('pca-palette').replaceChildren(new Option('Automatic','auto'),new Option('Red–blue','rdbu'),new Option('Purple–green','purplegreen'),...Array.from($('palette').options,o=>new Option(o.text,o.value)));
  function componentAction(canvas,component){
   const enabled=data?.decomposition==='nmf';canvas.setAttribute('role',enabled?'button':'img');canvas.tabIndex=enabled?0:-1;
   canvas.title=enabled?'Inspect detected peaks and crystal fits':'';
   canvas.onclick=enabled?()=>inspectComponent(component):null;
   canvas.onkeydown=enabled?event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();inspectComponent(component)}}:null;
  }
  function inspectComponent(component){
   const group=data?.fits?.groups.find(g=>g.components.length===1&&g.components[0]===component);
   inspectGroup(group||{components:[component],support_checks:[]});
  }
  function inspectLobe(component,side){
   inspectGroup(data?.fits?.groups.find(g=>g.component===component&&g.side===side)||{component,side,components:[component]});
  }
  $('nmf-inspect-component').onclick=inspectSelectedSpectrum;
  $('nmf-group-close').onclick=closeInspector;
  async function inspectGroup(group,windowModel=null){
   if(!canInspect()||(windowModel!==null&&!data.phase_support?.windows[index]))return;const serial=++groupEpoch,jobId=job.id;
   const pane=inspector,status=$('nmf-group-status');$('nmf-group-content').hidden=true;$('nmf-group-toolbar').replaceChildren();
   const original=windowModel!==null,windowIndex=index,combination=group.kind==='combination';
   const hypothesis=original?data.phase_support.models[windowModel]:null;
   $('nmf-group-label').textContent=original?`Window ${windowIndex+1} · ${hypothesisIdentity(hypothesis)} · original-window fit`:`${sourceLabel(group)} · crystal fits`;
   $('nmf-group-source-help').hidden=!original;
   if(original)$('nmf-group-source-note').textContent=`Hypothesis sources: ${sourceLabel(hypothesis)}. These sources produced matching crystal geometry and were merged into one hypothesis. ${isPca()?'PC numbers joined by + identify a mean-plus-score-weighted reconstruction; a trailing + or − identifies one signed feature of a component.':nativeValidation()?'NMF source groups propose the geometry; every retained hypothesis is checked in every original window.':'NMF source groups determine eligible windows; overlapping groups are not additional crystal orientations.'} This view tests the retained crystal hypothesis against window ${windowIndex+1}’s original spectrum, with ${nativeValidation()?'the ordinary FFT detector, rotation/scale refinement and acceptance rules':'bounded local refinement'}. It does not add these source spectra together.`;
   $('nmf-group-spectrum').setAttribute('aria-label',$('nmf-group-label').textContent+' spectrum with detected peaks and predictions');
   status.textContent='Detecting peaks and fitting candidates…';status.classList.remove('error');if(!pane.open){pane.showModal();$('nmf-group-close').focus()}$('nmf-group-body').scrollTop=0;
   try{
    const detail=await api(original?'pca/window-fit':combination?'pca/combination':isPca()?'pca/lobe':'pca/group',original?{id:jobId,index:windowIndex,model:windowModel}:{id:jobId,components:group.components,component:group.component,side:group.side,index:group.window,options:{peak_fraction:Number($('nmf-cutoff').value)}});
    if(serial!==groupEpoch||job?.id!==jobId)return;
    if(original&&detail.candidates[0]){
     $('nmf-group-label').textContent=`Window ${windowIndex+1} · ${hypothesisIdentity(detail.candidates[0])} · original-window fit`;
     $('nmf-group-spectrum').setAttribute('aria-label',$('nmf-group-label').textContent+' spectrum with detected peaks and predictions');
    }
    status.textContent=`${detail.peaks.length} detected profiles · ${original&&nativeValidation()?'FFT threshold':'feature cutoff'} ${detail.peak_fraction} · ${detail.phases.join(' + ')||'no phases'}${isPca()?(original?(nativeValidation()?' · original native FFT':' · original polar-sampled spectrum')+(detail.component_score==null?'':` · PC ${detail.component+1} score `+detail.component_score.toPrecision(3)):combination?` · mean + score-weighted PCs · source window ${detail.window+1}`:' · '+group.side+' deviations from the mean'):original?(nativeValidation()?' · original native FFT':' · original polar-sampled spectrum'):' · '+detail.cooccurring_windows+' co-occurring windows'}`;
    $('nmf-group-content').hidden=false;
    const support=$('nmf-support');support.replaceChildren();
    const note=document.createElement('p');note.className='hint settings-heading-label';note.textContent=original?'Original-window support':'Partial-match screen';
    const help=document.createElement('span'),helpButton=document.createElement('button'),helpText=document.createElement('span');help.className='settings-help';helpButton.type='button';helpButton.className='settings-help-button';helpButton.textContent='ⓘ';helpButton.setAttribute('aria-label','About the partial-match screen');helpText.className='settings-help-popup';helpText.setAttribute('role','tooltip');
    helpText.textContent='Pass requires at least four assigned profiles, directional spread, over 30% observed-profile coverage and rank above 0.20. It does not require every prediction to have a peak. NMF uses position minus scale cost, with no missing-prediction, weak-peak, brightness or double-diffraction terms. Solid outlines are assigned; faint dotted outlines are unassigned. Assignments can be displaced and lose positional credit. Neither components nor co-occurrence establish phases.';help.append(helpButton,helpText);note.append(help);$('nmf-group-toolbar').append(note);
    if(original)helpText.textContent='Original-window support requires four close profiles, directional spread, more than 30% prediction coverage and support above 0.20 after chance and scale costs. Refinement is limited to ±3° and ±3% scale (rotation only in fixed mode). Solid predictions have close assignments; others are dotted. '+(isPca()?'PCA scores do not gate these checks.':'NMF activity determines eligible windows; this view checks the actual original spectrum.');
    else if(isPca())helpText.textContent='This is a fit to one side of a signed deviation from the mean, not to an absolute diffraction pattern. Pass is a partial observed-profile screen; original-window support is checked separately. PCA sign is arbitrary: reversing both loading and scores swaps the labels. Same-phase orientations remain separate.';
    if(original&&nativeValidation())helpText.textContent='Native original-window FFT: the ordinary peak detector, measured-peak weights, refinement, scale bounds, weak/missing evidence, brightness and double-diffraction settings apply. Component features propose the starting crystal geometry; component scores do not decide whether a window passes. Assigned displaced peaks lose positional credit without also being counted as missing.';
    if(!original)helpText.textContent+=' Near-duplicate fits of the same phase and zone keep only the higher rank: interior predictions must pair within one matching width, allowing reflections to cross a fitting-limit boundary. Different matched-peak subsets alone do not create a new solution.';
    if(original)helpText.textContent+=' Repeated geometries use one best representative and retain every source. Support counts are not added.'+(isPca()?' The displayed PC score belongs to the representative source.':'');
    if(combination&&!original)helpText.textContent='This spectrum is the PCA mean plus selected signed score-weighted loadings for the named source window, with area weighting and normalization reversed. It is a partial reconstruction, not the original spectrum. Candidate support is checked separately in every original window. Scores: '+detail.components.map((c,i)=>`PC ${c+1}: ${detail.coefficients[i].toPrecision(4)}`).join('; ')+`. Negative reconstructed pixels: ${(100*detail.negative_fraction).toFixed(1)}%.`;
    if(detail.tolerance_nm_inv&&!(original&&nativeValidation()))helpText.textContent+=original?` Counted matches must lie within ${detail.tolerance_nm_inv.toFixed(3)} nm⁻¹ (one native FFT taper-response width, including any omega multiplier). Farther assignments contribute decreasing positional credit out to ${(4*detail.tolerance_nm_inv).toFixed(3)} nm⁻¹ but do not count toward the four-profile minimum. Opposite spots count as one profile.`:` The base matching width is ${detail.tolerance_nm_inv.toFixed(3)} nm⁻¹, from the native FFT taper response. Search assignments extend to four widths with decreasing positional credit; omega uses its configured multiplier. Native original-window checks use the ordinary FFT detector and assignment screen. Opposite spots count as one profile.`;
    if(original&&nativeValidation())helpText.textContent+=` Assignment reach ${(4*detail.tolerance_nm_inv).toFixed(3)} nm⁻¹, with decreasing credit on the ${detail.tolerance_nm_inv.toFixed(3)} nm⁻¹ width. Opposite spots count as one profile.`;
    if(!isPca()&&!original&&!detail.cooccurring_windows){const warning=document.createElement('p');warning.textContent='No co-occurring windows: this sum uses global means and is hypothetical.';$('nmf-group-toolbar').append(warning)}
    const chosen=new Set(detail.candidates.length?[0]:[]),svg=$('nmf-group-spectrum');svg.replaceChildren();
    const background=el('image',{width:420,height:420}),overlay=el('g',{});svg.append(background,overlay);
    function draw(){if(serial===groupEpoch&&pane.open)drawComponentFitOverlay(overlay,detail,chosen)}
    inspectorRender=()=>{if(serial!==groupEpoch||!pane.open)return;background.setAttribute('href',sampledSpectrumUrl(detail.spectrum));draw()};
    inspectorControls(detail.phases);inspectorRender();
    const buttons=document.createElement('div'),checks=[];
    for(const [text,select] of [['Best fit',()=>detail.candidates.length?[0]:[]],['All passing',()=>detail.candidates.flatMap((m,i)=>m.valid?[i]:[])],['Peaks only',()=>[]]]){const button=document.createElement('button');button.type='button';button.textContent=text;button.onclick=()=>{chosen.clear();select().forEach(i=>chosen.add(i));checks.forEach((c,i)=>c.checked=chosen.has(i));draw()};buttons.append(button)}
    $('nmf-group-toolbar').append(buttons);
    if(!detail.candidates.length){const empty=document.createElement('p');empty.textContent='No candidate survived the search gates. This does not establish that the phase is absent.';empty.title='The search seeds from the strongest 16 profiles, rejects initial coverage below 20%, and needs enough compatible reflections. Diffuse maxima can crowd out useful seeds.';support.append(empty)}
    else{
     const wrap=document.createElement('div');wrap.className='nmf-fit-results';const table=document.createElement('table');componentFitHeader(table,{original,show:true});
     const body=table.createTBody();
     detail.candidates.forEach((m,i)=>{const row=body.insertRow(),check=document.createElement('input');check.type='checkbox';check.checked=chosen.has(i);check.setAttribute('aria-label',`Overlay ${m.phase} [${m.zone_3index.join(' ')}] ${m.rotation_deg.toFixed(1)} degrees`);check.onchange=()=>{if(check.checked)chosen.add(i);else chosen.delete(i);draw()};const toggle=row.insertCell();toggle.className='col-show';toggle.dataset.column='show';toggle.append(check);checks.push(check);
      componentFitCells(row,m,detail.peaks.length,{original});
     });wrap.append(table);support.append(wrap);
    }
    for(const check of original?[]:group.support_checks||[]){const b=document.createElement('button');b.type='button';b.textContent=`Window ${check.window+1}: ${check.matched}/${check.peak_count} matched`;b.title='Check of the best combination model against the original window, without refitting';b.onclick=()=>{closeInspector();index=check.window;selectGroupMap(group)};support.append(b)}
   }catch(e){if(serial===groupEpoch){status.textContent=e.message;status.classList.add('error')}}
  }
  function selectTopHypotheses(value){
   automaticPool=value==='auto';
   const count=automaticPool?PcaView.autoHypothesisCount(data.phase_support,hypothesisOrder):Math.max(0,Number(value)||0);
   manualPool=false;selectedHypotheses.clear();hypothesisOrder.slice(0,count).forEach(m=>selectedHypotheses.add(m.id));
   $('pca-map-top').value=automaticPool?'auto':String(Math.min(count,hypothesisOrder.length));
  }
  function updateHypothesisRows(box,maps){
   const models=new Map(maps.models.map(m=>[m.id,m]));
   for(const row of box.querySelectorAll('tr[data-hypothesis]')){
    const id=Number(row.dataset.hypothesis);row.classList.toggle('selected',selectedHypotheses.has(id));
    row.querySelector('input').checked=selectedHypotheses.has(id);
    row.querySelector('button').style.color=phaseColors[models.get(id).phase];
   }
  }
  function renderHypothesisList(maps,box){
   if(!box){renderHypothesisList(maps,$('pca-hypothesis-list'));if(linkedGrid())renderHypothesisList(maps,$('component-hypothesis-list'));return}
   const scroll=box.scrollTop,focused=box.contains(document.activeElement)?{id:document.activeElement.closest('tr')?.dataset.hypothesis,tag:document.activeElement.tagName.toLowerCase()}:null;box.replaceChildren();
   const table=document.createElement('table'),head=table.createTHead().insertRow();
   for(const [label,help] of [['Show','Include this hypothesis in the map'],['Hypothesis / rotation','Click the name to show only this hypothesis'],['Passing','Percentage of all checked windows where this hypothesis passes'],['Cumulative\npassing','Unique windows supported by this row and every row above it, irrespective of ticks. Shared passing windows count once. The map summary reports the actual checked pool.'],['New','Newly supported windows when added after every hypothesis above it'],['Better','Already-supported windows whose best passing local score increases when added after every hypothesis above it']]){
    const cell=document.createElement('th');cell.textContent=label;cell.title=help;cell.scope='col';head.append(cell);
   }
   const body=table.createTBody();
   hypothesisOrder.forEach((model,i)=>{
    const row=body.insertRow();row.dataset.hypothesis=String(model.id);
    const check=document.createElement('input');check.type='checkbox';check.dataset.hypothesis=String(model.id);check.setAttribute('aria-label','Show '+hypothesisLabel(model));
    check.onchange=()=>{manualPool=true;if(check.checked)selectedHypotheses.add(model.id);else selectedHypotheses.delete(model.id);drawPhaseMap();rememberViewer()};row.insertCell().append(check);
    const cell=row.insertCell(),button=document.createElement('button');button.type='button';button.className='pca-hypothesis-name';button.title='Show only this hypothesis · '+sourceLabel(model)+' · '+scaleDetails(model);button.setAttribute('aria-label','Show only '+hypothesisLabel(model));
    const symbol=document.createElement('span');symbol.className='pca-hypothesis-symbol';button.append(symbol,document.createTextNode(`${i+1}. ${model.phase==='OMEGA'?'ω':model.phase} ${zoneLabel(model)}\n${model.rotation_deg.toFixed(1)}°`));cell.append(button);
    if(typeof CrystalViewer!=='undefined')CrystalViewer.addButton(cell,model,{settings:snapshot?.settings});
    button.onclick=()=>{manualPool=true;selectedHypotheses.clear();selectedHypotheses.add(model.id);drawPhaseMap();rememberViewer()};
    const gain=poolSummaries[i];for(const value of [maps.model_passing_counts[model.id]||0,gain.supported,gain.newlySupported,gain.improved])row.insertCell().textContent=PcaView.supportPercent(value,maps.windows.length);
   });box.append(table);updateHypothesisRows(box,maps);box.scrollTop=scroll;if(focused?.id)box.querySelector(`tr[data-hypothesis="${focused.id}"] ${focused.tag}`)?.focus({preventScroll:true});
   if(!hypothesisOrder.length){const empty=document.createElement('p');empty.className='hint';empty.textContent='No retained hypotheses.';box.append(empty)}
  }
  function orderHypotheses(maps,reset=false){
   if(reset&&linkedGrid()&&grid.component_pool?.sort)$('pca-map-sort').value=grid.component_pool.sort;
   const top=$('pca-map-top'),count=reset?'auto':manualPool?selectedHypotheses.size:automaticPool?'auto':top.value;
   hypothesisOrder=PcaView.orderedHypotheses(maps,$('pca-map-sort').value);poolSummaries=PcaView.hypothesisPools(maps,hypothesisOrder);
   const custom=new Option('Custom selection','custom');custom.disabled=true;
   if(top.options.length!==poolSummaries.length+3)top.replaceChildren(new Option('Auto','auto'),custom,new Option('None','0'),...poolSummaries.map(pool=>new Option(String(pool.count),String(pool.count))));
   top.querySelector('[value="auto"]').textContent=`Auto (${PcaView.autoHypothesisCount(maps,hypothesisOrder)})`;
   top.disabled=!maps.models.length;$('pca-map-sort').disabled=!maps.models.length;
   if(reset||!manualPool)selectTopHypotheses(count);else{const available=new Set(hypothesisOrder.map(m=>m.id));for(const id of selectedHypotheses)if(!available.has(id))selectedHypotheses.delete(id)}
   if(reset&&linkedGrid()&&grid.component_pool?.selection==='manual'&&Array.isArray(grid.component_pool?.models)){
    manualPool=true;selectedHypotheses.clear();for(const id of grid.component_pool.models)if(maps.models.some(m=>m.id===id))selectedHypotheses.add(id);
   }
   renderHypothesisList(maps);
  }
  function showPhaseMaps(){
   const maps=data?.phase_support;
   $('nmf-phase-panel').hidden=!maps;
   $('nmf-map-status').textContent=data?.phase_support_status?`Mapping: ${data.phase_support_status}${maps?' · '+maps.windows.length+'/'+(maps.total??data.plan.count)+' windows checked':''}`:'';
   $('nmf-map-status').classList.toggle('error',String(data?.phase_support_status).startsWith('error'));
   const select=$('nmf-map-phase'),previous=select.value;
   if(!maps)return;
   if([...select.options].map(o=>o.value).join(',')!==['all',...maps.phases].join(','))select.replaceChildren(new Option('All phases','all'),...maps.phases.map(p=>new Option(p,p)));select.value=[...select.options].some(o=>o.value===previous)?previous:'all';
   {
    // Older NMF snapshots retained phase winners only; expose their available
    // support without inventing unrecorded alternatives. Update mapping to rebuild.
    if(!maps.model_passing_counts){
     maps.model_passing_counts={};maps.model_mean_support={};
     for(const m of maps.models){const values=maps.windows.flatMap(w=>w.candidates.filter(c=>c.model===m.id&&c.valid).map(c=>c.score));maps.model_passing_counts[m.id]=values.length;maps.model_mean_support[m.id]=values.length?values.reduce((a,b)=>a+b,0)/values.length:0}
    }
    const identity=maps.generation||maps.models,reset=symbolModels!==identity;symbolModels=identity;solutionSymbols=PcaView.solutionRegistry(job.id,maps.generation);
    orderHypotheses(maps,reset);
    syncLinkedPool();
    $('nmf-map-counts').textContent=`${maps.windows.length} original windows checked · ${maps.models.length} retained hypotheses`;
    return;
   }
  }
  function requestAggregate(maps,ids,colour){
   ids=[...ids].sort((a,b)=>a-b);
   const family=JSON.stringify([job.id,maps.generation,ids,colour]);
   const key=JSON.stringify([job.id,maps.generation,maps.windows.length,ids,colour]);
   if(aggregateKey===key){
    if(aggregatePending){aggregateEpoch++;aggregatePending='';aggregateError=''}
    return aggregateView;
   }
   if(aggregatePending!==key){
    aggregatePending=key;aggregateError='';const serial=++aggregateEpoch,jobId=job.id;
    api('pca/map',{id:jobId,options:{models:ids,colour_by:colour}}).then(value=>{
     if(serial!==aggregateEpoch||job?.id!==jobId)return;
     aggregateView=value;aggregateKey=key;aggregateFamily=family;aggregatePending='';drawPhaseMap();
    }).catch(error=>{if(serial===aggregateEpoch){aggregateError=error.message;drawPhaseMap()}});
   }
   // New checked windows may replace the same view without blanking it first.
   // A different run, hypothesis pool or colour grouping must wait for its own map.
   return aggregateFamily===family?aggregateView:null;
  }
  function aggregateCell(x,y){
   if(!mapHit||!mapHit.data.footprints.some(r=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h))return null;
   const {data:a,hex}=mapHit,[height,width]=data.plan.image_shape;
   if(!hex){const ix=Math.floor(x/width*a.width),iy=Math.floor(y/height*a.height);return a.cells.find(c=>c.x===ix&&c.y===iy)}
   return a.hex.cells.reduce((best,c)=>!best||((c.cx-x)/a.hex.radius_x)**2+((c.cy-y)/a.hex.radius_y)**2<((best.cx-x)/a.hex.radius_x)**2+((best.cy-y)/a.hex.radius_y)**2?c:best,null);
  }
  function updateMapStatus(raw){
   const checking=!['error','cancelled'].includes(job?.state)&&(data?.phase_support_status==='running'||job?.state==='running'&&(job.operation==='support'||pipeline?.stage==='support'));
   const error=raw?'':aggregateError,busy=checking||(!raw&&!!aggregatePending);
   const status=$('pca-aggregation-status');status.hidden=!busy&&!error;status.classList.toggle('error',!!error);
   const message=$('pca-aggregation-message'),text=error||'Updating map…';if(message.textContent!==text)message.textContent=text;
  }
  function visibleMapWindows(){
   const windows=data?.phase_support?.windows||[];
   return $('pca-map-metric').value==='raw'?PcaView.visibleWindows(data.plan,windows,$('pca-map-rim').checked,running()):windows;
  }
  function updateMapExportControls(){
   const raw=$('pca-map-metric').value==='raw';
   $('pca-export-map').disabled=!config?.map_exports||!data?.phase_support?.windows.length||!sourceImage?.complete||!sourceImage.naturalWidth||running()||exporting||(!raw&&!!(aggregatePending||aggregateError));
   $('pca-export-map').title='Save the displayed map and legend to the output folder';
  }
  function paintAggregate(ctx,a,metric,colourBy,phase,scale,ox,oy){
   const canvas=ctx.canvas,[height,width]=data.plan.image_shape,hex=$('pca-map-display').value==='hex';
   const cells=hex?a.hex.cells:a.cells,keys=colourBy==='phase'&&phase!=='all'?a.keys.filter(k=>k===phase):a.keys;
   const colours=Object.fromEntries(keys.map(k=>[k,colourBy==='hypothesis'?PcaView.hypothesisColour(data.phase_support.models.find(m=>String(m.id)===k),'hypothesis'):PcaView.phaseColours[k]||[210,210,210]]));
   const colourHex=rgb=>'#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
   const field=metric==='strength'?'passing_strength':metric==='spread'?'spread':'support';
   const maximum=metric==='samples'?Math.max(1,...cells.map(c=>c.samples)):$('pca-map-normalize').checked?cells.reduce((maximum,c)=>keys.reduce((value,k)=>Math.max(value,c.phases[k]?.[field]||0),maximum),1e-20):1;
   const layer=document.createElement('canvas');layer.width=hex?canvas.width:a.width;layer.height=hex?canvas.height:a.height;const paint=layer.getContext('2d'),pixels=paint.createImageData(layer.width,layer.height);
   const pixel=(x,y,rgba)=>pixels.data.set(rgba,4*(y*layer.width+x));
   for(const c of cells){
    if(metric==='spread'&&c.passes<2)continue;
    let colour,value;
    if(metric==='best'){
     const available=keys.filter(k=>c.phases[k].support>0).sort((a,b)=>c.phases[b].passing_strength-c.phases[a].passing_strength);
     const winner=available[0];colour=winner?colourHex(colours[winner]):'#596778';value=winner?c.phases[winner].passing_strength:0;
    }else if(metric==='samples'){colour='#00d9e8';value=c.samples/maximum}
    else {const blend=blendSupport(keys.map(k=>[colourHex(colours[k]),c.phases[k]?.[field]||0]));colour=blend.colour;value=blend.value/maximum}
    const rgba=[1,3,5].map(i=>parseInt(colour.slice(i,i+2),16));rgba.push(Math.round(255*(.15+.85*Math.max(0,Math.min(1,value)))));
    if(hex){
     const cx=ox+c.cx*scale,cy=oy+c.cy*scale,rx=a.hex.radius_x*scale,ry=a.hex.radius_y*scale;
     for(let y=Math.max(0,Math.floor(cy-ry));y<Math.min(layer.height,Math.ceil(cy+ry));y++)for(let x=Math.max(0,Math.floor(cx-rx));x<Math.min(layer.width,Math.ceil(cx+rx));x++){
      const dx=Math.abs(x+.5-cx)/rx,dy=Math.abs(y+.5-cy)/ry;
      if(dx<=Math.sqrt(3)/2+1e-8&&dy<=1-dx/Math.sqrt(3)+1e-8)pixel(x,y,rgba);
     }
    }else pixel(c.x,c.y,rgba);
   }
   paint.putImageData(pixels,0,0);ctx.save();ctx.beginPath();for(const r of a.footprints)ctx.rect(ox+r.x*scale,oy+r.y*scale,r.w*scale,r.h*scale);ctx.clip();
   ctx.globalAlpha=Number($('nmf-map-opacity').value);ctx.imageSmoothingEnabled=true;
   if(hex)ctx.drawImage(layer,0,0);else ctx.drawImage(layer,ox,oy,width*scale,height*scale);
   ctx.restore();
   mapHit={data:a,hex,keys,metric};
  }
  function drawPhaseMap(options={}){
   if(!options.canvas)syncLinkedPool();
   if(section!=='support')return;
   const maps=data?.phase_support;if(!maps)return;
   const metric=$('pca-map-metric').value,raw=metric==='raw';mapHit=null;
   const display=$('pca-map-display');display.querySelector('[value=centres]').hidden=!raw;if(raw){if(display.value!=='centres')preferredMapDisplay=display.value;display.value='centres'}else if(display.value==='centres')display.value=preferredMapDisplay;
   display.disabled=raw;$('pca-map-mode-label').hidden=!raw;
   $('pca-normalize-label').hidden=!['strength','frequency'].includes(metric);
   $('pca-map-metric').querySelector('[value=spread]').disabled=(data.plan.grid?.passes||1)<2;
   if(metric==='spread'&&(data.plan.grid?.passes||1)<2){$('pca-map-metric').value='frequency';drawPhaseMap();return}
   for(const [phase,hex]of Object.entries(phaseColors))PcaView.phaseColours[phase]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
   const canvas=options.canvas||$('nmf-phase-map'),ctx=canvas.getContext('2d'),p=data.plan,[height,width]=p.image_shape;
   const scale=Math.min(canvas.width/width,canvas.height/height),ox=(canvas.width-width*scale)/2,oy=(canvas.height-height*scale)/2;
   ctx.fillStyle='#050a0f';ctx.fillRect(0,0,canvas.width,canvas.height);
   if(sourceImage?.complete&&sourceImage.naturalWidth)ctx.drawImage(sourceImage,ox,oy,width*scale,height*scale);
   const mode=$('pca-map-mode').value,colourBy=$('pca-map-colour').value;
   $('pca-map-colour-label').hidden=false;$('pca-map-symbols-label').hidden=!raw;
   $('pca-map-rim-label').hidden=!raw;$('pca-map-rim').disabled=!p.samples?.some(s=>s.rim);
   $('pca-hypotheses').hidden=false;$('nmf-map-select-label').hidden=raw||colourBy==='hypothesis';$('nmf-phase-content').classList.add('pca-hypotheses-layout');
   const [w,h]=p.window_pixels,[dx,dy]=[p.spacing_nm[0]/p.pixel_nm[0],p.spacing_nm[1]/p.pixel_nm[1]],phase=$('nmf-map-phase').value;
   const pool=hypothesisOrder.filter(m=>selectedHypotheses.has(m.id)),ids=pool.map(m=>m.id),single=pool.length===1,model=single?pool[0]:null;
   const local=maps.windows.map(win=>PcaView.localHypotheses(win,ids)),modelsById=new Map(maps.models.map(m=>[m.id,m]));
   const visible=visibleMapWindows(),symbolStyle=$('pca-map-symbols').value,showSymbols=raw&&symbolStyle!=='circle';
   const winning=PcaView.winningSolutions(maps,visible.map(w=>local[w.index]),ZONE_SYMBOLS,solutionSymbols);
   {
    const top=$('pca-map-top');top.value=manualPool?'custom':automaticPool?'auto':String(pool.length);top.querySelector('[value="custom"]').textContent=`Custom (${pool.length})`;
    const winners=new Set(winning.map(entry=>entry.model.id));
    for(const row of $('pca-hypothesis-list').querySelectorAll('[data-hypothesis]')){
     const id=Number(row.dataset.hypothesis);if(row.tagName==='INPUT'){row.checked=selectedHypotheses.has(id);continue}
     row.classList.toggle('selected',selectedHypotheses.has(id));row.querySelector('button').style.color=`rgb(${PcaView.hypothesisColour(maps.models[id],colourBy)})`;
     row.querySelector('.pca-hypothesis-symbol').textContent=showSymbols&&winners.has(id)?solutionSymbols.get(id)+' ':'';
    }
   }
   const aggregated=raw?null:requestAggregate(maps,ids,colourBy);
   updateMapStatus(raw);
   updateMapExportControls();
   if(aggregated)paintAggregate(ctx,aggregated,metric,colourBy,phase,scale,ox,oy);
   ctx.globalAlpha=Number($('nmf-map-opacity').value);
   const rois=PcaView.windows(p);
   if(raw)for(const win of visible){
    const r=rois[win.index],cx=r.x+w/2,cy=r.y+h/2;
    const state=local[win.index],{colours}=PcaView.rawStyle(state,modelsById,mode,colourBy);
    const x=ox+cx*scale,y=oy+cy*scale,size=mapCentreMarkerSize(dx)*scale,radius=size*.6;
    if(symbolStyle!=='zone'||!state.winner){
     ctx.save();ctx.globalAlpha*=symbolStyle==='circle'?.85:.35;
     colours.forEach((colour,j)=>{ctx.fillStyle=`rgb(${colour.join(',')})`;ctx.beginPath();ctx.moveTo(x,y);ctx.arc(x,y,radius,-Math.PI/2+j*2*Math.PI/colours.length,-Math.PI/2+(j+1)*2*Math.PI/colours.length);ctx.closePath();ctx.fill()});ctx.restore();
    }
    if(!single&&state.label==='ambiguous'){
     const s=size*.3;ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(x+radius*.5,y-radius);ctx.lineTo(x+radius*.5+s,y-radius);ctx.lineTo(x+radius*.5,y-radius+s);ctx.closePath();ctx.fill();
    }
    if(showSymbols&&state.winner){
     const symbol=solutionSymbols.get(state.winner.model);
     ctx.save();ctx.globalAlpha=1;ctx.font=`${size}px "Arial Unicode MS","Segoe UI Symbol",sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';ctx.lineWidth=size*.15;ctx.strokeStyle='#07101b';ctx.fillStyle=`rgb(${PcaView.hypothesisColour(maps.models[state.winner.model],colourBy)})`;
     ctx.strokeText(symbol,x,y,size*1.4);ctx.fillText(symbol,x,y,size*1.4);ctx.restore();
    }
   }
   ctx.globalAlpha=1;const roi=rois[index];
   if(options.selection!==false&&(!raw||visible.some(win=>win.index===index))){ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.strokeRect(ox+roi.x*scale,oy+roi.y*scale,w*scale,h*scale)}
   const key=$('nmf-map-key');key.replaceChildren();
   if(raw)PcaView.rawLegend(key,pool,winning,{colourBy,showSymbols});
   let legend=raw?[]:[...new Map(pool.map(m=>[colourBy==='phase'?m.phase:m.id,{label:colourBy==='phase'?(m.phase==='OMEGA'?'ω':m.phase):hypothesisIdentity(m),colour:PcaView.hypothesisColour(m,colourBy)}])).values()];
   if(!raw)legend.push({label:'Unresolved',colour:[140,150,160]});
   if(!raw&&aggregated){legend=metric==='samples'?[{label:'Sampling density',colour:[0,217,232]}]:mapHit.keys.map(k=>({label:aggregated.colour_by==='hypothesis'?hypothesisIdentity(maps.models.find(m=>String(m.id)===k)):k,colour:aggregated.colour_by==='hypothesis'?PcaView.hypothesisColour(maps.models.find(m=>String(m.id)===k),'hypothesis'):PcaView.phaseColours[k]||[210,210,210]}))}
   if(maps.windows.length<(maps.total??p.count))key.append(document.createTextNode('Uncoloured: not checked yet · '));
   for(const entry of legend){const item=document.createElement('span');item.textContent='● '+entry.label+'  ';item.style.color=`rgb(${entry.colour})`;key.append(item)}
   function legendHelp(host,label,text,id,iconOnly=false){
    const help=document.createElement('span'),button=document.createElement('button'),popup=document.createElement('span');help.className='settings-help';button.type='button';button.className=iconOnly?'settings-help-button':'pca-legend-help'+(id==='pca-map-ambiguity-help'?' pca-ambiguity-key':'');button.textContent=iconOnly?'ⓘ':label+(id==='pca-map-ambiguity-help'?'':' ⓘ');button.setAttribute('aria-label','About '+label.toLowerCase());button.setAttribute('aria-describedby',id);popup.className='settings-help-popup';popup.id=id;popup.setAttribute('role','tooltip');popup.textContent=text;help.append(button,popup);host.append(help);
   }
   if(!raw){
    if(legend.length===2&&['strength','frequency'].includes(metric)){const ramp=document.createElement('span');ramp.className='pca-stability-ramp';const colours=Object.fromEntries(legend.map(e=>[e.label,'#'+e.colour.map(v=>v.toString(16).padStart(2,'0')).join('')]));ramp.style.background=supportBlendGradient(legend.map(e=>e.label),colours);ramp.title='Colour blends relative support between the two displayed entries. Opacity indicates support; not phase proportions.';key.append(ramp)}
    const labels={strength:'Match score',frequency:'Match frequency',best:'Best match',spread:'Placement sensitivity',samples:'Sampling density'};
    legendHelp(key,labels[metric],`Each location combines completed original windows covering it, weighted toward their centres. Each placement pass is normalized separately, then passes are averaged equally. Match frequency counts passing support; Match score averages the best passing local score, with failed/missing fits as zero. Best match uses the highest average passing score, with failed/missing fits contributing zero; opacity uses that score on a fixed 0–1 scale. Placement sensitivity is the range of passing frequencies across at least two passes. Density counts contributing windows. Colours blend relative support, not phase fractions. Unchecked/unsampled areas stay blank. Continuous display interpolates the sampled map, not the FFTs. Click to inspect a real contributing window. ${$('pca-map-normalize').checked?'Opacity is relative to the strongest displayed value, with one factor across phases.':'Opacity uses a fixed 0–1 scale, multiplied by the slider.'}`,'pca-stability-help');
   }
   const win=maps.windows[index];
   const selectedCandidate=model?win?.candidates.find(c=>c.model===model.id):null;
   const state=local[index],descriptions={unresolved:'unresolved',single:'one supported pattern',multiple:'separate patterns supported',ambiguous:'competing explanations'};

   {
    const supported=local.filter(s=>s.winner).length,summary=`${supported}/${maps.windows.length} windows (${PcaView.supportPercent(supported,maps.windows.length)})`;
    $('nmf-map-counts').textContent=`${manualPool?'Selected':automaticPool?'Auto':'Top'} ${pool.length} of ${maps.models.length} hypotheses · ${summary} supported by this pool${maps.windows.length<(maps.total??p.count)?' · '+(maps.total??p.count)+' total · provisional':''}`;
    if(!manualPool&&automaticPool)$('nmf-map-counts').textContent+=' · retains ≥99% of available coverage';
    if(!manualPool&&!automaticPool&&pool.length>1){const gain=poolSummaries[pool.length-1];$('nmf-map-counts').textContent+=` · Last addition: +${PcaView.supportPercent(gain.newlySupported,maps.windows.length)} newly supported · ${PcaView.supportPercent(gain.improved,maps.windows.length)} better fit`}
   }
   const box=$('nmf-map-evidence');box.replaceChildren();
   if(!win){$('nmf-map-window').textContent=`Window ${index+1} · not checked yet`;return}
   $('nmf-map-window').textContent=`Window ${index+1} · ${single?(selectedCandidate?.valid?'supported':'below support'):descriptions[state.label]} · ${win.peak_count} profiles${selectedCandidate?.component_score!=null?` · PC ${selectedCandidate.component+1} score `+selectedCandidate.component_score.toPrecision(3):''}`;
   const table=document.createElement('table'),head=table.createTHead().insertRow();
   ['Fit at this window','Window score','Screen','Matched predictions','Prediction coverage'].forEach(t=>{const th=document.createElement('th');th.textContent=t;head.append(th);if(t==='Window score')legendHelp(th,'Window score',(nativeValidation()?'Ordinary FFT rank after native peak detection, permitted scale/rotation refinement and all captured scoring terms.':'How well this hypothesis fits the selected original spectrum after bounded rotation/scale refinement.')+' Higher is better; failed fits remain listed for comparison. The star marks the best passing member of the selected map pool. This is not a PCA component weight, intensity fraction or phase percentage.','pca-window-score-help',true)});
   const displayed=single?(selectedCandidate?[selectedCandidate]:[]):win.candidates.filter(c=>ids.includes(c.model)).sort((a,b)=>Number(b.valid)-Number(a.valid)||b.score-a.score);
   for(const c of displayed){const row=table.insertRow(),model=maps.models[c.model],button=document.createElement('button');button.type='button';button.textContent=`${c.model===state.winner?.model&&!single?'★ ':''}${hypothesisIdentity(model,c.rotation_deg??model.rotation_deg)}`;button.onclick=()=>inspectGroup(data.fits.groups[model.group],isPca()||maps.kind==='nmf_hypotheses'?model.id:null);button.title='Inspect fit · '+sourceLabel(model);row.insertCell().append(button);
    [c.score.toFixed(3),c.valid?'Pass':'Below',`${c.profiles.length}/${c.predicted_count??win.peak_count}`,`${Math.round((c.predicted_coverage??c.coverage)*100)}%`].forEach(t=>row.insertCell().textContent=t);
    row.title=`[${model.zone_3index.join(' ')}] at ${(c.rotation_deg??model.rotation_deg).toFixed(1)}°; local rotation ${(c.rotation_adjustment_deg??0).toFixed(2)}°, reciprocal scale ×${(c.local_scale??1).toFixed(4)}; RMS ${c.rms_nm_inv.toFixed(3)} nm⁻¹.${isPca()?'':' Distinct profiles: '+(win.unique_profiles[c.phase]||[]).length+'.'}`;
   }
   box.append(table);
   if(model?.sources?.length){
    const sources=document.createElement('div');sources.className='pca-controls pca-source-links';sources.append(document.createTextNode('Feature sources'));
    for(const source of model.sources){const group={...data.fits.groups[source.group],window:source.window??data.fits.groups[source.group].window},button=document.createElement('button');button.type='button';button.textContent=sourceLabel(group)+(group.kind==='combination'?` · W${group.window+1}`:'');button.onclick=()=>inspectGroup(group);sources.append(button)}
    box.append(sources);
   }
   if(!win.candidates.length){const note=document.createElement('p');note.textContent='No eligible group fit matched this window.';box.append(note)}
  }
  for(const id of ['pca-map-metric','pca-map-display','pca-map-normalize'])$(id).onchange=drawPhaseMap;
  $('nmf-phase-map').onmousemove=event=>{
   const canvas=event.currentTarget,box=canvas.getBoundingClientRect(),[h,w]=data?.plan.image_shape||[1,1],scale=Math.min(box.width/w,box.height/h);
   const cell=aggregateCell((event.clientX-box.left-(box.width-w*scale)/2)/scale,(event.clientY-box.top-(box.height-h*scale)/2)/scale);
   canvas.title=cell?`${cell.samples} windows · ${cell.passes} ${cell.passes===1?'pass':'passes'} · `+mapHit.keys.map(k=>`${mapHit.data.colour_by==='hypothesis'?hypothesisIdentity(data.phase_support.models.find(m=>String(m.id)===k)):k}: ${(100*cell.phases[k].support).toFixed(1)}% passing · score ${cell.phases[k].passing_strength.toFixed(3)}`).join(' · '):'';
  };
  $('nmf-map-phase').onchange=drawPhaseMap;
  $('pca-map-mode').onchange=drawPhaseMap;
  $('pca-map-top').onchange=()=>{selectTopHypotheses($('pca-map-top').value);drawPhaseMap()};
  $('pca-map-sort').onchange=()=>{if(!data?.phase_support)return;orderHypotheses(data.phase_support);drawPhaseMap()};
  $('pca-map-colour').onchange=drawPhaseMap;
  $('pca-map-symbols').onchange=drawPhaseMap;
  $('pca-map-rim').onchange=drawPhaseMap;
  $('nmf-map-opacity').oninput=drawPhaseMap;
  $('nmf-phase-map').onclick=selectMapWindow;$('nmf-phase-map').onkeydown=stepMapWindow;
  async function mapPng(choice=MapPngExport.settings(),includeInsets=true){
   const insets=includeInsets?await MapFftInsets.ensure(mapFftSource()):[];
   const p=data.plan,[h,w]=p.image_shape,map=document.createElement('canvas');
   map.width=Math.round(1800*w/Math.max(w,h));map.height=Math.round(1800*h/Math.max(w,h));
   drawPhaseMap({canvas:map,selection:false});
   const metric=$('pca-map-metric').value,key=$('nmf-map-key'),items=metric==='raw'?[...key.querySelectorAll('[data-map-legend-entry]')]:[...key.children].filter(n=>n.style.color);
   const legend=MapPngExport.legendEntries(items);
   const blend=['strength','frequency'].includes(metric)&&$('pca-map-colour').value==='phase'?legend.map(e=>({...e,colour:phaseColors[e.text==='ω'?'OMEGA':e.text]||e.colour})):[];
   const canvas=MapPngExport.compose({map,fieldNm:w*p.pixel_nm[0],legend,blend,hex:metric!=='raw'&&$('pca-map-display').value==='hex',name:$('pca-source').textContent.split(' · ')[0],choice});
   if(includeInsets)MapFftInsets.composite(canvas,insets,canvas.imageBounds);
   return {url:canvas.toDataURL('image/png'),file_id:snapshot.file_id,imageBounds:canvas.imageBounds};
  }
  function mapPlaceholder(choice){
   if(!data?.plan||!snapshot?.file_id)return renderMapPlaceholder(choice);
   const p=data.plan,[height,width]=p.image_shape;
   return MapPngExport.placeholder({source:'/api/file-preview?id='+encodeURIComponent(snapshot.file_id),width,height,fieldNm:width*p.pixel_nm[0],name:$('pca-source').textContent.split(' · ')[0],hex:$('pca-map-display').value==='hex',file_id:snapshot.file_id,choice});
  }
  MapPngExport.register('detail',{ready:()=>!$('pca-export-map').disabled,key:()=>[snapshot?.file_id,job?.id,job?.result_revision,$('pca-map-metric').value,$('pca-map-display').value].join('|'),render:choice=>mapPng(choice,false),placeholder:mapPlaceholder,intensity:()=>$('nmf-map-opacity'),fft:mapFftSource});
  $('pca-export-map').onclick=async()=>{
   if($('pca-export-map').disabled)return;
   exporting=true;controls();beginExport('pca-export-map','Exporting map PNG…');
   try{if(MapPngExport.settings().background==='transparent'&&!config.map_export_styles)throw new Error('Restart TEM Workbench, then reload to save transparent maps.');const body={file_id:snapshot.file_id,image_kind:'real_space_map',format:'png',frames:[(await mapPng()).url]};const saved=await api('export-spectrum',body);finishExport('pca-export-map',saved.path)}
   catch(error){finishExport('pca-export-map',null,'Map export failed: '+error.message)}
   finally{exporting=false;controls()}
  };
  for(const [id,stage] of [['nmf-build-map','support'],['nmf-fit','fit']])$(id).onclick=async()=>{
   if(!data||running())return;const serial=++epoch;cancelRequested=false;
   try{pipeline={stage,cutoff:Number($('nmf-cutoff').value)};await startStage(stage,serial)}
   catch(e){if(serial===epoch){pipeline=null;job={...job,state:'complete'};controls();notify(e.message,true)}}
  };
  $('pca-export').onclick=async()=>{
   if(!data||exporting)return;exporting=true;controls();notify('Exporting spectra, fits and provenance…');
   try{const r=await api('pca/export',{id:job.id});notify((r.warning?r.warning+' ':'Export complete: ')+r.files.join(' · '),Boolean(r.warning))}catch(e){notify(e.message,true)}finally{exporting=false;controls()}
  };
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initPca);else initPca();
}
