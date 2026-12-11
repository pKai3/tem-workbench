/* Distribution percentile requests update chart data without replacing maps. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('web/aztec-analysis.js','utf8'),requests=[];
const original={rows:[{acquisition:'a',tiles:['unchanged']}],distributions:[{id:'old'}]},current={result:original,signals:['V'],options:{mode:'signal',distribution_percentile:20},kind:'map',table:'XrayMapImages',comparison:true,ids:['a']};
let resolve;
const context={current,state:{file:{id:'file'}},selectedSignals:()=>['V'],acquisitionRequest:()=>({targets:['a']}),api:(action,body)=>{requests.push({action,body});return new Promise(done=>resolve=done)}};
vm.createContext(context);vm.runInContext(source.slice(source.indexOf(' async function refreshDistributions('),source.indexOf(' function mapDetails(')),context);
(async()=>{
 const pending=context.refreshDistributions(original);assert.equal(requests[0].action,'process');assert.equal(requests[0].body.map_distributions,true);assert.equal(requests[0].body.distribution_percentile,20);
 resolve({rows:[{acquisition:'replacement'}],distributions:[{id:'new'}]});assert.equal(await pending,true);
 assert.equal(current.result,original,'The displayed map result object remains in place');assert.equal(original.rows[0].tiles[0],'unchanged');assert.equal(original.distributions[0].id,'new');
 const stale=context.refreshDistributions(original),next={rows:[],distributions:[{id:'current'}]};current.result=next;resolve({distributions:[{id:'stale'}]});assert.equal(await stale,false);assert.equal(original.distributions[0].id,'new','A late chart reply cannot alter an old result');
 console.log('Distribution-only requests update exact percentile data without refreshing maps or accepting stale replies.');
})().catch(error=>{console.error(error);process.exitCode=1});
