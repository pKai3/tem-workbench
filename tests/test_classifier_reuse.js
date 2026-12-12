const assert=require('node:assert/strict');
const {rowState,planState,prepareApply}=require('../web/segmentation-basic.js');
const {outputCards}=require('../web/segmentation-output.js');
const {choices}=require('../web/segmentation-classifier-picker.js');
const ref={artifact:'copy1'},other={artifact:'copy2'};
const row={id:'row',source:'saved',classifier_id:'artifact-copy1',model_ref:ref,training_images:[],apply_images:['b']};
const local={id:'local',training_images:['b'],apply_images:[]};
const config={studies:[{id:'a',condition:'2k'},{id:'b',condition:'6k'}],jobs:[],image_status:{b:{training:{strokes:0},predictions:[]}},
 classifiers:[{id:'artifact-copy1',name:'Copied',scope:['p','B'],origin:{scope:['p','A'],name:'Source'},versions:[{ref,settings:{},classes:['Beta','Alpha'],saved_at:1,training_images:[],external_training:[{image_id:'a',name:'Field',group:['p','A','Ti','2k']}]}]},
 {id:'source',name:'Newer source',scope:['p','A'],versions:[{ref:{image:'a',version:'new'},settings:{},classes:['Beta','Alpha'],training_images:[{image_id:'a',group:['p','A','Ti','2k']},{image_id:'x',group:['p','A','Ti','6k']}]}]}],
 study_workflows:[{mode:'basic',project:'p',name:'A',classifier_rows:[]},{mode:'basic',project:'p',name:'B',classifier_rows:[row]}]};
assert.equal(rowState(row,config).canApply,true,'A saved classifier needs no local annotations');
assert.equal(rowState(row,config).status,'Ready to apply');
assert.equal(planState([row,local],config).trainable.length,0);
assert.equal(planState([row,local],config).applicable.length,1);
assert.equal(planState([row],config).reviewable.length,0,'Do not generate training previews for borrowed models');
assert.equal(prepareApply([row]),true);
assert.equal(prepareApply([row,local]),false,'Unlabelled local inputs must still hide Prepare Apply');
assert.equal(prepareApply([{...local,training_images:[]}]),false,'An unfinished local row is not application-only');
assert.equal(prepareApply([]),false);
const workflow=config.study_workflows[1];
config.image_status.b.predictions=[{version:'old',model_ref:other,classes:['Beta','Alpha']}];
assert.equal(rowState(row,config).applied,0,'Different artifact references do not collapse');
let cards=outputCards(config,workflow,[config.studies[1]]);
assert.equal(cards.length,1);assert.equal(cards[0].result,null);assert.deepEqual(cards[0].ref,ref);
config.image_status.b.predictions.push({version:'new',model_ref:ref,classes:['Beta','Alpha'],self_applied:false});
cards=outputCards(config,workflow,[config.studies[1]]);assert.equal(cards[0].result.version,'new');assert.equal(cards[0].self_applied,false);
const selectable=choices(config);assert.deepEqual(selectable.find(i=>i.study==='A').conditions,['2k','6k'],'A pooled classifier is searchable under all its conditions');
assert.deepEqual(selectable.find(i=>i.study==='B').conditions,['2k']);
config.study_workflows=config.study_workflows.filter(w=>w.name!=='A');
assert.equal(choices(config).length,1,'Hidden/deleted studies are not selectable');
assert.equal(rowState(row,config).canApply,true,'Deleting the source study leaves its independent copy usable');
console.log('Classifier reuse: application-only readiness, Prepare gating, pinned artifacts, scoped outputs and pooled condition filters passed.');
const {rebuiltRows}=require('../web/segmentation-basic.js');
const rebuilt=rebuiltRows([{label:'Shared condition',images:[{id:'b'},{id:'c'}]}],[row],{});
assert.equal(rebuilt[0].source,'saved');assert.deepEqual(rebuilt[0].model_ref,ref);assert.deepEqual(rebuilt[0].apply_images,['b']);
assert.deepEqual(rebuilt[1].training_images,['c'],'Group rebuilding keeps borrowed targets and groups only remaining images');
