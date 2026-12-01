const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
let now=0,sequence=0;const timers=new Map();
const context=vm.createContext({AbortController,setTimeout:(fn,ms)=>{const id=++sequence;timers.set(id,{at:now+ms,fn});return id},clearTimeout:id=>timers.delete(id)});
vm.runInContext(fs.readFileSync('web/map-fft-insets.js','utf8')+'\nglobalThis.live=MapFftDisplay.live;',context);
async function advance(ms){const end=now+ms;for(;;){const due=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;now=due[1].at;timers.delete(due[0]);due[1].fn();await Promise.resolve();await Promise.resolve()}now=end;await Promise.resolve();await Promise.resolve()}
const requests=[],frames=[],states=[],errors=[];
const stream=context.live({capture:(request,signal,preview)=>new Promise((resolve,reject)=>requests.push({request,signal,preview,resolve,reject})),frame:(data,flags)=>frames.push({data,...flags}),state:s=>states.push(s),error:(e,final)=>errors.push({e,final})});
(async()=>{
 stream.update({roi:{x:1}});await advance(40);assert.equal(requests.length,1);
 for(let x=2;x<=6;x++){stream.update({roi:{x}});await advance(30)}
 assert.equal(requests.length,1,'Movement coalesces behind the running preview');
 requests[0].resolve('intermediate');await advance(0);
 assert.equal(frames[0].data,'intermediate','An intermediate frame displays during continuous movement');assert.equal(frames[0].exact,false);
 await advance(40);assert.equal(requests[1].request.roi.x,6,'The next preview uses the latest region');
 requests[1].resolve('latest preview');await advance(0);assert.equal(frames.at(-1).final,false);
 await advance(280);assert.equal(requests[2].preview,false,'Full fitting follows a quiet interval');
 stream.update({roi:{x:7}});assert.equal(requests[2].signal.aborted,true);requests[2].resolve('stale fit');await advance(0);
 assert.ok(!frames.some(f=>f.data==='stale fit'),'Outdated fits cannot replace a newer region');
 await advance(280);const exact=requests.find(r=>r.request.roi.x===7&&!r.preview),preview=requests.find(r=>r.request.roi.x===7&&r.preview);
 exact.resolve('exact fit');await advance(0);preview.resolve('late preview');await advance(0);
 assert.equal(frames.at(-1).data,'exact fit');assert.equal(frames.at(-1).final,true);assert.equal(states.at(-1),'ready');
 stream.update({roi:{x:8}});await advance(280);requests.find(r=>r.request.roi.x===8&&!r.preview).reject(new Error('Fit failed'));await advance(0);
 assert.equal(states.at(-1),'error');assert.equal(errors[0].final,true);
 const count=frames.length;stream.close();requests.find(r=>r.request.roi.x===8&&r.preview).resolve('closed reply');await advance(500);
 assert.equal(frames.length,count,'Closing the popup discards late frames');
 console.log('Map FFT live updates: continuous movement, coalescing, exact fits, out-of-order replies, failure and close cancellation passed.');
})().catch(error=>{console.error(error);process.exitCode=1});
