'use strict';
const MAGMA=[[0,0,3],[0,0,4],[0,0,6],[1,0,7],[1,1,9],[1,1,11],[2,2,13],[2,2,15],[3,3,17],[4,3,19],[4,4,21],[5,4,23],[6,5,25],[7,5,27],[8,6,29],[9,7,31],[10,7,34],[11,8,36],[12,9,38],[13,10,40],[14,10,42],[15,11,44],[16,12,47],[17,12,49],[18,13,51],[20,13,53],[21,14,56],[22,14,58],[23,15,60],[24,15,63],[26,16,65],[27,16,68],[28,16,70],[30,16,73],[31,17,75],[32,17,77],[34,17,80],[35,17,82],[37,17,85],[38,17,87],[40,17,89],[42,17,92],[43,17,94],[45,16,96],[47,16,98],[48,16,101],[50,16,103],[52,16,104],[53,15,106],[55,15,108],[57,15,110],[59,15,111],[60,15,113],[62,15,114],[64,15,115],[66,15,116],[67,15,117],[69,15,118],[71,15,119],[72,16,120],[74,16,121],[75,16,121],[77,17,122],[79,17,123],[80,18,123],[82,18,124],[83,19,124],[85,19,125],[87,20,125],[88,21,126],[90,21,126],[91,22,126],[93,23,126],[94,23,127],[96,24,127],[97,24,127],[99,25,127],[101,26,128],[102,26,128],[104,27,128],[105,28,128],[107,28,128],[108,29,128],[110,30,129],[111,30,129],[113,31,129],[115,31,129],[116,32,129],[118,33,129],[119,33,129],[121,34,129],[122,34,129],[124,35,129],[126,36,129],[127,36,129],[129,37,129],[130,37,129],[132,38,129],[133,38,129],[135,39,129],[137,40,129],[138,40,129],[140,41,128],[141,41,128],[143,42,128],[145,42,128],[146,43,128],[148,43,128],[149,44,128],[151,44,127],[153,45,127],[154,45,127],[156,46,127],[158,46,126],[159,47,126],[161,47,126],[163,48,126],[164,48,125],[166,49,125],[167,49,125],[169,50,124],[171,51,124],[172,51,123],[174,52,123],[176,52,123],[177,53,122],[179,53,122],[181,54,121],[182,54,121],[184,55,120],[185,55,120],[187,56,119],[189,57,119],[190,57,118],[192,58,117],[194,58,117],[195,59,116],[197,60,116],[198,60,115],[200,61,114],[202,62,114],[203,62,113],[205,63,112],[206,64,112],[208,65,111],[209,66,110],[211,66,109],[212,67,109],[214,68,108],[215,69,107],[217,70,106],[218,71,105],[220,72,105],[221,73,104],[222,74,103],[224,75,102],[225,76,102],[226,77,101],[228,78,100],[229,80,99],[230,81,98],[231,82,98],[232,84,97],[234,85,96],[235,86,96],[236,88,95],[237,89,95],[238,91,94],[238,93,93],[239,94,93],[240,96,93],[241,97,92],[242,99,92],[243,101,92],[243,103,91],[244,104,91],[245,106,91],[245,108,91],[246,110,91],[246,112,91],[247,113,91],[247,115,92],[248,117,92],[248,119,92],[249,121,92],[249,123,93],[249,125,93],[250,127,94],[250,128,94],[250,130,95],[251,132,96],[251,134,96],[251,136,97],[251,138,98],[252,140,99],[252,142,99],[252,144,100],[252,146,101],[252,147,102],[253,149,103],[253,151,104],[253,153,105],[253,155,106],[253,157,107],[253,159,108],[253,161,110],[253,162,111],[253,164,112],[254,166,113],[254,168,115],[254,170,116],[254,172,117],[254,174,118],[254,175,120],[254,177,121],[254,179,123],[254,181,124],[254,183,125],[254,185,127],[254,187,128],[254,188,130],[254,190,131],[254,192,133],[254,194,134],[254,196,136],[254,198,137],[254,199,139],[254,201,141],[254,203,142],[253,205,144],[253,207,146],[253,209,147],[253,210,149],[253,212,151],[253,214,152],[253,216,154],[253,218,156],[253,220,157],[253,221,159],[253,223,161],[253,225,163],[252,227,165],[252,229,166],[252,230,168],[252,232,170],[252,234,172],[252,236,174],[252,238,176],[252,240,177],[252,241,179],[252,243,181],[252,245,183],[251,247,185],[251,249,187],[251,250,189],[251,252,191]];
function paletteRamp(stops){
 const rgb=stops.map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));
 return Array.from({length:256},(_,i)=>{
  const at=i/255*(rgb.length-1),lo=Math.floor(at),hi=Math.min(lo+1,rgb.length-1),t=at-lo;
  return rgb[lo].map((value,channel)=>Math.round(value+(rgb[hi][channel]-value)*t));
 });
}
// Matplotlib colour tables quantized to RGB8; see web/colormaps.LICENSE.
function paletteFromHex(hex){return hex.match(/.{6}/g).map(rgb=>[0,2,4].map(i=>parseInt(rgb.slice(i,i+2),16)))}
const SPECTRUM_PALETTES={
 magma:MAGMA,gray:paletteRamp(['#000000','#ffffff']),
 viridis:paletteFromHex('44015444025544035745055845065a45085b46095c460b5e460c5f460e61470f6247116347126547146647156747166947186a48196b481a6c481c6e481d6f481e70482071482172482273482374472575472676472777472878472a79472b7a472c7b462d7c462f7c46307d46317e45327f45347f453580453681443781443982433a83433b83433c84423d84423e854240854141864142864043874044873f45873f47883e48883e49893d4a893d4b893d4c893c4d8a3c4e8a3b508a3b518a3a528b3a538b39548b39558b38568b38578c37588c37598c365a8c365b8c355c8c355d8c345e8d345f8d33608d33618d32628d32638d31648d31658d31668d30678d30688d2f698d2f6a8d2e6b8e2e6c8e2e6d8e2d6e8e2d6f8e2c708e2c718e2c728e2b738e2b748e2a758e2a768e2a778e29788e29798e287a8e287a8e287b8e277c8e277d8e277e8e267f8e26808e26818e25828e25838d24848d24858d24868d23878d23888d23898d22898d228a8d228b8d218c8d218d8c218e8c208f8c20908c20918c1f928c1f938b1f948b1f958b1f968b1e978a1e988a1e998a1e998a1e9a891e9b891e9c891e9d881e9e881e9f881ea0871fa1871fa2861fa38620a48520a58521a68521a78422a78423a88323a98224aa8225ab8126ac8127ad8028ae7f29af7f2ab07e2bb17d2cb17d2eb27c2fb37b30b47a32b57a33b67935b77836b87738b97639b9763bba753dbb743ebc7340bd7242be7144be7045bf6f47c06e49c16d4bc26c4dc26b4fc36951c46853c56755c66657c66559c7645bc8625ec96160c96062ca5f64cb5d67cc5c69cc5b6bcd596dce5870ce5672cf5574d05477d05279d1517cd24f7ed24e81d34c83d34b86d44988d5478bd5468dd64490d64392d74195d73f97d83e9ad83c9dd93a9fd938a2da37a5da35a7db33aadb32addc30afdc2eb2dd2cb5dd2bb7dd29bade27bdde26bfdf24c2df22c5df21c7e01fcae01ecde01dcfe11cd2e11bd4e11ad7e219dae218dce218dfe318e1e318e4e318e7e419e9e419ece41aeee51bf1e51cf3e51ef6e61ff8e621fae622fde724'),
 plasma:paletteFromHex('0c078610078713068915068a18068b1b068c1d068d1f058e21058f2305902505912705922905932b05942d04942f04953104963304973404983604983804993a049a3b039a3d039b3f039c40039c42039d44039e45039e47029f49029f4a02a04c02a14e02a14f02a25101a25201a35401a35601a35701a45901a45a00a55c00a55e00a55f00a66100a66200a66400a76500a76700a76800a76a00a76c00a86d00a86f00a87000a87200a87300a87500a87601a87801a87901a87b02a87c02a77e03a77f03a78104a78204a78405a68506a68607a68807a58908a58b09a48c0aa48e0ca48f0da3900ea3920fa29310a19511a19612a09713a099149f9a159e9b179e9d189d9e199c9f1a9ba01b9ba21c9aa31d99a41e98a51f97a72197a82296a92395aa2494ac2593ad2692ae2791af2890b02a8fb12b8fb22c8eb42d8db52e8cb62f8bb7308ab83289b93388ba3487bb3586bc3685bd3784be3883bf3982c03b81c13c80c23d80c33e7fc43f7ec5407dc6417cc7427bc8447ac94579ca4678cb4777cc4876cd4975ce4a75cf4b74d04d73d14e72d14f71d25070d3516fd4526ed5536dd6556dd7566cd7576bd8586ad95969da5a68db5b67dc5d66dc5e66dd5f65de6064df6163df6262e06461e16560e26660e3675fe3685ee46a5de56b5ce56c5be66d5ae76e5ae87059e87158e97257ea7356ea7455eb7654ec7754ec7853ed7952ed7b51ee7c50ef7d4fef7e4ef0804df0814df1824cf2844bf2854af38649f38748f48947f48a47f58b46f58d45f68e44f68f43f69142f79241f79341f89540f8963ff8983ef9993df99a3cfa9c3bfa9d3afa9f3afaa039fba238fba337fba436fca635fca735fca934fcaa33fcac32fcad31fdaf31fdb030fdb22ffdb32efdb52dfdb62dfdb82cfdb92bfdbb2bfdbc2afdbe29fdc029fdc128fdc328fdc427fdc626fcc726fcc926fccb25fccc25fcce25fbd024fbd124fbd324fad524fad624fad824f9d924f9db24f8dd24f8df24f7e024f7e225f6e425f6e525f5e726f5e926f4ea26f3ec26f3ee26f2f026f2f126f1f326f0f525f0f623eff821'),
 cividis:paletteFromHex('00224d00234f00235000245200255400265500265700275900285b00285c00295e002a60002a62002b64002c66002c67002d69002e6b002f6d002f6f0030700030700031700031700432700833700b33700e347011356f14366f16366f18376f1a386f1c386e1d396e1f3a6e213b6e223b6e243c6e253d6d273d6d283e6d2a3f6d2b3f6d2c406d2e416c2f426c30426c31436c32446c34446c35456c36466c37466c38476c39486c3a486b3b496b3d4a6b3e4b6b3f4b6b404c6b414d6b424d6b434e6b444f6b454f6b46506b47516b48516b49526b4a536b4b546c4c546c4d556c4e566c4e566c4f576c50586c51586c52596c535a6c545a6c555b6d565c6d575d6d585d6d595e6d595f6d5a5f6d5b606e5c616e5d616e5e626e5f636e60646e61646f61656f62666f63666f64676f656870666970676970686a70686b71696b716a6c716b6d716c6d726d6e726e6f726e70736f70737071737172737273747373747474757475757575757676767777767878767978777979777a7a777b7b777c7b787d7c787e7d787f7d78807e78817f788280788380788481788582788583788683788784788885788986788a86788b87788c88788d89788e89788f8a77908b77918c77928c77938d77948e77958f77968f779790769891769992769a93769b93769c94769d95759e96759f9675a09775a19874a29974a39a74a49a74a59b73a69c73a79d73a89e73a99e72aa9f72aba072aca171ada271aea271afa370b0a470b1a570b2a66fb3a66fb4a76fb5a86eb6a96eb7aa6db8ab6db9ab6dbaac6cbbad6cbcae6bbdaf6bbeb06abfb06ac1b169c2b269c3b368c4b468c5b567c6b567c7b666c8b765c9b865cab964cbba64ccbb63cdbc62cebc62cfbd61d0be60d2bf60d3c05fd4c15ed5c25ed6c35dd7c35cd8c45bd9c55adac65adbc759dcc858dec957dfca56e0cb55e1cc54e2cc53e3cd52e4ce51e5cf50e6d04fe8d14ee9d24dead34cebd44becd54aedd648eed747efd846f1d944f2da43f3da42f4db40f5dc3ff6dd3df8de3bf9df3afae038fbe136fde234fde333fde534fde636fde737'),
 turbo:paletteFromHex('30123b31154232184a341b51351e5836215f37236538266c3929723a2c793b2f7f3c32853c358b3d37913e3a963f3d9c4040a14043a64145ab4148b0424bb5434eba4350be4353c24456c74458cb455bce455ed24560d64563d94666dd4668e0466be3466de64670e84673eb4675ed4678f0467af2467df4467ff64682f84584f94587fb4589fc448cfd438efd4291fe4193fe4096fe3f98fe3e9bfe3c9dfd3ba0fc39a2fc38a5fb36a8f934aaf833acf631aff52fb1f32db4f12bb6ef2ab9ed28bbeb26bde925c0e623c2e421c4e120c6df1ec9dc1dcbda1ccdd71bcfd41ad1d219d3cf18d5cc18d7ca17d9c717dac417dcc217debf18e0bd18e1ba19e3b81ae4b61be5b41de7b11ee8af20e9ac22eba924eca627eda329eea02cef9d2ff09a32f19735f39438f4913bf48d3ff58a42f68746f7834af8804df97c51f97955fa7659fb725dfb6f61fc6c65fc6869fd656dfd6271fd5f74fe5c78fe597cfe5680fe5384fe5087fe4d8bfe4b8efe4892fe4695fe4498fe429bfd409efd3ea1fc3da4fc3ba6fb3aa9fb39acfa37aef937b1f836b3f835b6f735b9f534bbf434bef334c0f233c3f133c5ef33c8ee33caed33cdeb34cfea34d1e834d4e735d6e535d8e335dae236dde036dfde36e1dc37e3da37e5d838e7d738e8d538ead339ecd139edcf39efcd39f0cb3af2c83af3c63af4c43af6c23af7c039f8be39f9bc39f9ba38fab737fbb537fbb336fcb035fcae34fdab33fda932fda631fda330fea12ffe9e2efe9b2dfe982cfd952bfd9229fd8f28fd8c27fc8926fc8624fb8323fb8022fa7d20fa7a1ff9771ef8741cf7711bf76e1af66b18f56817f46516f36315f26014f15d13ef5a11ee5810ed550fec520eea500de94d0de84b0ce6490be5460ae3440ae24209e04008de3e08dd3c07db3a07d93806d73606d63405d43205d23005d02f04ce2d04cb2b03c92903c72803c52602c32402c02302be2102bb1f01b91e01b61c01b41b01b11901ae1801ac1601a91501a61401a31201a011019d10019a0e01970d01940c01910b018e0a018b09018708018407018106027d05027a0402')
};
// Keep a common near-black floor, blending only the lowest tenth of each
// non-Magma display table. Brightness normalization and analysis stay unchanged.
for(const [name,palette]of Object.entries(SPECTRUM_PALETTES))if(name!=='magma'){
 SPECTRUM_PALETTES[name]=palette.map((rgb,i)=>{
  const t=Math.min(1,i/26),blend=t*t*(3-2*t);
  return rgb.map((value,c)=>Math.round(MAGMA[0][c]+(value-MAGMA[0][c])*blend));
 });
}
const PHASE_COLOR_OPTIONS={blue:['Blue','#79bafa'],gold:['Gold','#f4b75e'],mint:['Mint','#64e2b0'],green:['Vivid green','#39ff5a'],purple:['Purple','#b49aff'],pink:['Pink','#ff8ac3'],white:['White','#f4f7fb']};
const $=id=>document.getElementById(id), NS='http://www.w3.org/2000/svg';
const PHASES=['HCP','BCC','FCC','ORT','OMEGA'];
function materialPhaseSymbol(phase,material){return ({titanium:{HCP:'α',BCC:'β'},iron:{BCC:'α',FCC:'γ'}})[material]?.[phase]}
function phaseLabel(phase,material=$('material').value){
 return phase.split('+').map(name=>{
  const symbol=materialPhaseSymbol(name,material);
  return symbol?`${symbol} (${name})`:name==='OMEGA'?'ω':name;
 }).join(' + ');
}
function phaseControlLabel(phase,material){
 return phase==='OMEGA'?'ω (hexagonal)':phase==='ORT'?'ORT (orthorhombic)':phaseLabel(phase,material);
}
function materialAvailablePhases(material=$('material').value){
 return config?.material_presets?.[material]?.available_phases??({titanium:['HCP','BCC','OMEGA'],iron:['BCC','FCC']}[material]||PHASES);
}
function syncPhaseControlLabels(){
 const available=materialAvailablePhases();
 document.querySelector('.material-settings').dataset.material=$('material').value;
 for(const phase of PHASES){
  const label=$(phase.toLowerCase()+'-phase-label');
  if(label){label.textContent=phaseControlLabel(phase,$('material').value);label.closest('label').hidden=!available.includes(phase)}
 }
}
function fitRotationLabel(rotation){return Number.isFinite(rotation)?`${rotation.toFixed(1)}°`:''}
const PHASE_DEFAULT_COLORS={HCP:'blue',BCC:'gold',FCC:'pink',ORT:'mint',OMEGA:'purple'};
const phaseColorChoices={...PHASE_DEFAULT_COLORS};
const isHexColor=value=>typeof value==='string'&&/^#[\da-f]{6}$/i.test(value);
const isPhaseColor=value=>Object.hasOwn(PHASE_COLOR_OPTIONS,value)||isHexColor(value);
const phaseColorValue=value=>PHASE_COLOR_OPTIONS[value]?.[1]||value;
function syncCustomPhaseColor(phase){
 const field=$(phase.toLowerCase()+'-color'),choice=phaseColorChoices[phase];
 field.querySelectorAll('[data-custom-color]').forEach(option=>option.remove());
 if(isHexColor(choice)){const option=new Option('Custom',choice);option.dataset.customColor='true';field.append(option)}
}
let enabledPhases=['HCP','BCC','OMEGA'];
function materialPhases(){return config?.material_presets?.[$('material').value]?.enabled_phases??({titanium:['HCP','BCC','OMEGA'],iron:['BCC','FCC'],custom:PHASES}[$('material').value]||PHASES)}
function analysisPhases(value){return Array.isArray(value?.enabled_phases)?PHASES.filter(phase=>value.enabled_phases.includes(phase)):PHASES}
function syncReferenceControls(){
 const available=materialAvailablePhases();
 for(const input of document.querySelectorAll('.material-bar input')){
  const phase=input.id.split('-')[0].toUpperCase(),enabled=enabledPhases.includes(phase);
  input.disabled=!enabled||Boolean(config&&!config.material_presets);
  input.closest('label').hidden=!available.includes(phase);
  input.closest('label').classList.toggle('phase-disabled',!enabled);
 }
}
function setPhaseSelection(phases){
 enabledPhases=PHASES.filter(phase=>phases.includes(phase));
 for(const phase of PHASES){syncCustomPhaseColor(phase);$(phase.toLowerCase()+'-color').value=enabledPhases.includes(phase)?phaseColorChoices[phase]:'disabled'}
 syncOverlayMenus();
 syncReferenceControls();
 syncPhaseMarkerControls();
 applyPhaseColors(false);
 $('phase-search-note').textContent=phaseSearchDescription();
 document.dispatchEvent(new Event('tem-phases-changed'));
}
function fittedVectorMode(value){
 // Old measured-plane preferences now select the same fitted candidate.
 if(['winner','winner_any','passing',...PHASES,'both','all','related'].includes(value))return 'planes_'+value;
 return value;
}
function syncOverlayMenus(patternValue=$('overlay').value,vectorValue=$('reflection-vectors').value){
 vectorValue=fittedVectorMode(vectorValue);
 const winners=[['winner','Winning Fit (Passing)'],['winner_any','Winning Fit (Any)'],['passing','All passing fits']];
 const phaseChoices=enabledPhases.map(phase=>[phase,'Best '+phaseLabel(phase)]);
 if(relatedPhasesSelected())phaseChoices.push(['related',`Best ${phaseLabel('BCC')} + related ω`]);
 if(enabledPhases.length>1)phaseChoices.push(['all','Best '+enabledPhases.map(phase=>phaseLabel(phase)).join(' + ')]);
 if(enabledPhases.length>2&&enabledPhases.includes('HCP')&&enabledPhases.includes('BCC'))phaseChoices.push(['both','Best '+phaseLabel('HCP+BCC')]);
 const pattern=$('overlay'),vectors=$('reflection-vectors');
 const append=(parent,choices,prefix='',label='')=>{for(const [value,name] of choices)parent.append(new Option(label+name,prefix+value))};
 pattern.replaceChildren(new Option('None','none'));
 if(enabledPhases.length)append(pattern,[...winners,...phaseChoices]);
 append(pattern,[['geometry','Primary + Secondary Geometry'],['custom','Choose individual fits']]);
 vectors.replaceChildren(new Option('Off','off'));
 if(enabledPhases.length)for(const [label,prefix,caption] of [['Fitted A/B/C','fitted_','A/B/C · '],['Fitted planes','planes_','Fitted planes · ']]){
  const group=document.createElement('optgroup');group.label=label;
  append(group,[...winners,...phaseChoices],prefix,caption);vectors.append(group);
 }
 const restore=(select,value,fallback)=>{
  const values=[...select.options].map(option=>option.value);
  const prefix=['fitted_','planes_'].find(prefix=>value.startsWith(prefix))||'',choice=prefix?value.slice(prefix.length):value;
  if(choice==='both'&&enabledPhases.join(',')==='HCP,BCC')value=prefix+'all';
  if(choice==='all'&&enabledPhases.length===1)value=prefix+enabledPhases[0];
  select.value=values.includes(value)?value:fallback;
 };
 restore(pattern,patternValue,enabledPhases.length?'winner':'none');
 restore(vectors,vectorValue,enabledPhases.length?(vectorValue.startsWith('planes_')?'planes_winner':'fitted_winner'):'off');
}
function finishPhaseChange(previous){
 syncBetaOmegaControls();
 writePreference('tem-phase-colors',phaseColorChoices);rememberBasicControls();
 applyPhaseColors();
 if(previous.join(',')!==enabledPhases.join(','))invalidateAnalysisSettings();
}
const phaseMaps=()=>Object.fromEntries(PHASES.map(phase=>[phase,new Map()]));
const labels={beta_omega_ambiguous:'β + ω · parent ambiguous',beta_omega_candidate:'β + ω variants candidate',beta_only:'Beta candidate · no ω support in band',insufficient_parent:'Beta parent unresolved',hcp_compatible:'HCP compatible',bcc_compatible:'BCC compatible',fcc_compatible:'FCC compatible',ort_compatible:'Orthorhombic compatible',omega_compatible:'ω compatible',coexisting_candidates:'Two candidate structures',multiple_orientations:'Multiple orientations',ambiguous:'Phase ambiguous',unresolved:'Phase unresolved',insufficient:'Insufficient evidence'};
const colors={hcp_compatible:'#79bafa',bcc_compatible:'#f4b75e',fcc_compatible:'#ff8ac3',ort_compatible:'#64e2b0',omega_compatible:'#b49aff',coexisting_candidates:'#d692fa',multiple_orientations:'#64d6bb',ambiguous:'#df9da6',unresolved:'#a4adba',insufficient:'#596778'};
let mapExportBusy=false;
let componentPoolPending=null;
let detectorRaw=null,showDetectorSignal=false;
let demoPromptShown=false;
let config, meta, roi={x:0,y:0,w:684,h:684}, fileId, result=null, fftRaw=null, grid=null, jobId=null;
let trackedGrid=null,gridStarting=false;
let diffractionSettings=null, maskDrag=null;
function isDiffraction(){return meta?.image_kind==='diffraction'}
let chosenFits=new Set(), favorites=new Set();
let regionProject={revision:0,regions:[]},selectedRegionId=null,regionRequest=0;

let rescoreTimer=null, rescoreBusy=false, rescoreJobId=null, rescorePending=false, rescoreRevision=0, scalePenalty=.10, caPenalty=.10, peakEvidenceWeight=.10, missingPeakWeight=.10, brightnessGroupingWeight=.10, ddWeight=0, peakFalloff=8;
let zoneJob=null, zoneSymbols=phaseMaps();
const ZONE_SYMBOLS=['●','▲','◆','■','★','✚','✕','▼','⬟','⬢','◀','▶','✦','✳','◉','⊞','⊠','✧'];
const phaseColors=Object.fromEntries(PHASES.map(phase=>[phase,colors[phase.toLowerCase()+'_compatible']]));
let generation=0, busy=false, pending=false, timer=null, drag=null, sourceRequest=0, opened=false;
let analysisController=null;
function message(text,error=false){
 $('message').textContent=text;$('message').classList.toggle('error',error);
 if(error)exportNotice('Action failed',text,'error');
 else if(text&&!/^(Opening source|Direct diffraction:|Saved:|Drag the box)/.test(text))exportNotice('Workbench',text,'saved');
}
// Polling must not reopen an already dismissed error on every refresh.
const jobErrorNotices={};
function reportJobError(kind,key,text){
 const identity=JSON.stringify([key,text]);
 if(text&&jobErrorNotices[kind]!==identity){jobErrorNotices[kind]=identity;message(text,true)}
}
async function api(path,body,signal){const options=body?{method:'POST',headers:{'Content-Type':'application/json','X-TEM-Token':config.token},body:JSON.stringify(body)}:{};const r=await fetch('/api/'+path,{...options,signal});const data=await r.json();if(!r.ok){const error=new Error(data.error||r.statusText);error.status=r.status;throw error}return data}
function readPreference(key,fallback){
 try{
  const text=window.WorkbenchWorkspace?WorkbenchWorkspace.readRaw(key):localStorage.getItem(key);if(text===null)return fallback;
  try{return JSON.parse(text)??fallback}catch{return text} // Accept older plain-text display preferences.
 }catch{return fallback}
}
function writePreference(key,value){if(window.WorkbenchWorkspace){WorkbenchWorkspace.writeRaw(key,JSON.stringify(value));return}try{localStorage.setItem(key,JSON.stringify(value))}catch{message('Browser storage is unavailable; these preferences will last until this page closes.',true)}}
const FFT_DETECTOR_CONTROLS={'fft-smoothing':['fft_smoothing_sigma',.65,0,3],'fft-threshold-floor':['fft_threshold_floor',1.8,0,20],'fft-min-strength':['fft_minimum_enrichment',3,0,20],'fft-min-separation':['fft_minimum_separation',.5,0,3],'fft-max-peaks':['fft_max_peaks',70,4,200,true]};
const BASIC_NUMBERS={"g-max":[4,30],"fft-g-min":[0,29.9],"hcp-a":[0.15,0.65],"hcp-c":[0.20,1.20],"bcc-a":[0.20,0.65],"fcc-a":[0.20,0.65],"ort-a":[.1,2],"ort-b":[.1,2],"ort-c":[.1,2],"omega-a":[.15,1.2],"omega-c":[.15,1.2],"threshold":[0.15,0.7],"grid-workers":[0,16,true],"grid-count":[2,24,true],"grid-min":[0,null],"batch-cutoff":[0,100000000]};
Object.assign(BASIC_NUMBERS,Object.fromEntries(Object.entries(FFT_DETECTOR_CONTROLS).map(([id,[key,value,min,max,integer]])=>[id,[min,max,integer]])));
Object.assign(BASIC_NUMBERS,{"fft-tukey-alpha":[0,1],"map-window":[.1,1000],"map-spacing":[.1,1000],"map-window-percent":[.1,100],"map-spacing-percent":[1,100]});
const BASIC_FLAGS=['adaptive','check-passing','show-grid','fft-mean','map-sample-edges'];
const OVERLAY_MODES=['none','winner','winner_any','passing',...PHASES,'both','all','related','geometry','custom'];
let preferredRegionNm=readPreference('tem-region-width-nm',20);
if(typeof preferredRegionNm!=='number'||!Number.isFinite(preferredRegionNm)||preferredRegionNm<=0)preferredRegionNm=20;
function validControlNumber(id,value){
 const [min,max,integer]=BASIC_NUMBERS[id];
 return typeof value==='number'&&Number.isFinite(value)&&value>=min&&(max===null||value<=max)&&(!integer||Number.isInteger(value))&&(id!=='grid-min'||value>0)&&(id!=='grid-workers'||[0,1,2,4,8,10,12,14,16].includes(value));
}
function restoreBasicControls(){
 const saved=readPreference('tem-basic-settings',{});if(!saved||typeof saved!=='object')return;
 for(const id of Object.keys(BASIC_NUMBERS))if(validControlNumber(id,saved[id]))$(id).value=id==='batch-cutoff'?saved[id]/1000:saved[id];
 for(const id of BASIC_FLAGS)if(typeof saved[id]==='boolean')$(id).checked=saved[id];
 if(!saved['fft-window']&&typeof saved['fft-hann']==='boolean')saved['fft-window']=saved['fft-hann']?'hann':'none';
 if(saved['map-passes']==='7')saved['map-passes']='9';
 for(const [id,choices]of Object.entries({'fft-window':['hann','tukey','none'],'grid-mode':['standard','overlap','pca','nmf'],'map-layout':['hex','square'],'map-size-mode':['fixed_nm','image_percent'],'map-spacing-mode':['fixed_nm','window_percent'],'map-passes':['1','3','9']}))if(choices.includes(saved[id]))$(id).value=saved[id];
 if(['manual','auto','geometry'].includes(saved['fft-strength-mode']))$('fft-strength-mode').value=saved['fft-strength-mode'];
 if(['titanium','iron','unknown','custom'].includes(saved.material))$('material').value=saved.material;
 setPhaseSelection(Array.isArray(saved.enabled_phases)&&saved.enabled_phases.every(phase=>PHASES.includes(phase))?saved.enabled_phases:materialPhases());
 if(Number($('fft-g-min').value)>=Number($('g-max').value))$('fft-g-min').value=2.5;
 if(OVERLAY_MODES.includes(saved.overlay))syncOverlayMenus(saved.overlay);
 if($('overlay').value==='custom')$('fit-controls').open=true;
}
function rememberBasicControls(){
 const previous=readPreference('tem-basic-settings',{}),saved={};
 for(const id of Object.keys(BASIC_NUMBERS)){
  const value=$(id).value===''?NaN:Number($(id).value)*(id==='batch-cutoff'?1000:1);
  if(validControlNumber(id,value))saved[id]=value;
  else if(previous&&validControlNumber(id,previous[id]))saved[id]=previous[id];
 }
 for(const id of BASIC_FLAGS)saved[id]=$(id).checked;
 for(const id of ['fft-window','grid-mode','map-layout','map-passes','map-size-mode','map-spacing-mode'])saved[id]=$(id).value;
 saved['fft-strength-mode']=$('fft-strength-mode').value;
 if(OVERLAY_MODES.includes($('overlay').value))saved.overlay=$('overlay').value;
 saved.material=$('material').value;saved.enabled_phases=[...enabledPhases];
 if(Number(saved['fft-g-min'])>=Number(saved['g-max'])){saved['fft-g-min']=previous?.['fft-g-min']??2.5;saved['g-max']=previous?.['g-max']??10}
 if(fittingLimitsLocal)for(const id of ['g-max','fft-g-min'])saved[id]=previous?.[id]??(id==='g-max'?10:2.5);
 writePreference('tem-basic-settings',saved);
}
function rememberRegionSize(){
 if(!meta||isDiffraction())return;
 const width=roi.w*meta.pixel_x_nm;
 if(width!==preferredRegionNm){preferredRegionNm=width;writePreference('tem-region-width-nm',width)}
}
function lastImageKey(){return 'tem-last-image:'+(config.state_namespace||config.data_root)}
function favoriteKey(){return 'tem-favorites:'+(config.state_namespace||config.data_root)}
let fileSort=readPreference('tem-file-sort','name');
if(!['name','acquisition'].includes(fileSort))fileSort='name';
function acquisitionToken(file){
 const name=file.name.replace(/\.(?:dm[34]|tiff?|jpe?g|png)$/i,'');
 // Prefer the acquisition after ST/STA, ignoring magnification and suffix references.
 const tagged=name.match(/(?:^|[_\s-])(?:STA|ST)[_\s-]*(\d+)(?=$|[_\s·-])/i);
 const numbers=[...name.matchAll(/(?:^|[_\s-])(\d+)(?=$|[_\s-])/g)];
 const match=tagged||numbers.at(-1),raw=match?.[1],number=raw===undefined?null:Number(raw);
 return Number.isSafeInteger(number)?{number,raw,index:match.index+match[0].lastIndexOf(raw)}:null;
}
function acquisitionNumber(file){return acquisitionToken(file)?.number??null}
function sortedFiles(files){
 return [...files].sort((a,b)=>{
  if(fileSort==='acquisition'){
   const at=a.acquisition_timestamp,bt=b.acquisition_timestamp;
   if(Number.isFinite(at)&&Number.isFinite(bt)&&at!==bt)return at-bt;
   if(Number.isFinite(at)!==Number.isFinite(bt))return Number.isFinite(at)?-1:1;
   const an=acquisitionNumber(a),bn=acquisitionNumber(b);
   if(an!==bn){if(an===null)return 1;if(bn===null)return -1;return an-bn}
  }
  return a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'})||a.id.localeCompare(b.id);
 });
}
function imageTypeLabel(file){return ({real_space:'Real space',diffraction:'Diffraction',uncalibrated:'Uncalibrated',other:'Other'})[file.image_kind]||'Other'}
function fileBaseName(file){
 const extension=file.extension||file.id.match(/\.[^/.]+$/)?.[0]||'';
 return file.name.endsWith(' · demo')?file.name.slice(0,-7)+extension+' · demo':file.name+extension;
}
function fileDisplayName(file){
 const extension=file.extension||file.id.match(/\.[^/.]+$/)?.[0]||'';
 const name=fileBaseName(file);
 return imageTypeLabel(file)+' · '+name+((file.raster||extension.toLowerCase()==='.npz')?` (${file.relative_diffraction?'Relative only':file.calibrated?'Calibrated':'Uncalibrated'})`:'');
}
function updateRasterStatus(id,calibrated){
 const file=config.files.find(f=>f.id===id);if(!file)return;file.calibrated=calibrated;if(meta?.id===id)file.image_kind=meta.image_kind;
 renderFileList();renderFavorites();if($('image-browser').open)renderImageBrowser();
}
function projectFiles(){const id=$('source-filter').value;return config.files.filter(f=>!id||(f.source_id||'demo')===id)}
function renderProjectFilter(){
 const select=$('source-filter'),saved=WorkbenchWorkspace.get('active_project',readPreference('tem-source-filter:'+config.state_namespace,''));
 select.replaceChildren(...WorkbenchProjectTools.projectChoices(config.sources).map(option=>new Option(option.label,option.value)));
 if(config.files.some(f=>!f.source_id))select.append(new Option('Demo','demo'));
 select.value=[...select.options].some(o=>o.value===saved)?saved:'';
}
let diffractionBookmarkProject=null;
function rememberDiffractionLocation(){
 if(!meta||!fileId)return;
 const source=config.files.find(f=>f.id===fileId)?.source_id||'demo';
 const old=WorkbenchWorkspace.bookmark(source,'diffraction');
 const value={...old,file:fileId,roi:{...roi},browserFolder:old.browserFolder||''};
 WorkbenchWorkspace.remember(source,'diffraction',value);
 if(diffractionBookmarkProject==='')WorkbenchWorkspace.remember('','diffraction',value);
}
document.addEventListener('workbench-bookmark',rememberDiffractionLocation);
$('source-filter').onchange=async()=>{
 rememberDiffractionLocation();
 const selected=$('source-filter').value;
 WorkbenchWorkspace.set('active_project',selected);writePreference('tem-source-filter:'+config.state_namespace,selected);
 $('file-search').value='';renderFileList();renderFavorites();
 const bookmark=WorkbenchWorkspace.bookmark(selected,'diffraction'),files=projectFiles();
 const next=files.find(f=>f.id===bookmark.file)||files.find(f=>!f.raster||f.calibrated)||files[0];
 if(next){$('file').value=next.id;await openFile()}
 else{abandonAnalysis();++sourceRequest;meta=null;fileId=null;opened=false;result=null;document.querySelector('.workspace').hidden=true;$('metadata').textContent='No diffraction images in this project';$('run-grid').disabled=true;message('This project has no diffraction images. Switch to AZtec to browse its acquisitions.')}
};
function matchingFiles(){
 const terms=$('file-search').value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 return projectFiles().filter(f=>terms.every(term=>`${f.name} ${f.sample} ${f.source_name||''} ${f.folder||''} ${f.id}`.toLocaleLowerCase().includes(term)));
}
function renderFileList(){
 const select=$('file'),selected=select.value||fileId,files=matchingFiles(),searching=Boolean($('file-search').value.trim());
 select.replaceChildren();
 if(searching||!files.some(f=>f.id===selected))select.append(new Option(files.length?'Choose a matching image…':'No matching images',''));
 for(const sample of new Set(files.map(f=>f.sample))){
  const group=document.createElement('optgroup');group.label=sample;
  for(const f of sortedFiles(files.filter(f=>f.sample===sample)))group.append(new Option((favorites.has(f.id)?'★ ':'')+fileDisplayName(f),f.id));
  select.append(group);
 }
 if(files.some(f=>f.id===selected))select.value=selected;
 $('file-search-count').textContent=searching?`${files.length} match${files.length===1?'':'es'}`:'';
 select.disabled=!files.length;updateFileNavigation();
}
function updateFileNavigation(){
 const ids=[...$('file').options].map(option=>option.value).filter(Boolean),index=ids.indexOf($('file').value);
 $('previous-file').disabled=index<=0;
 $('next-file').disabled=!ids.length||index>=ids.length-1;
}
function jumpFile(delta){
 const ids=[...$('file').options].map(option=>option.value).filter(Boolean),index=ids.indexOf($('file').value),next=index+delta;
 if(next<0||next>=ids.length)return;
 $('file').value=ids[next];openFile();
}
$('previous-file').onclick=()=>jumpFile(-1);
$('next-file').onclick=()=>jumpFile(1);
$('material-controls').open=readPreference('tem-material-open',true)!==false;
$('material-controls').ontoggle=()=>writePreference('tem-material-open',$('material-controls').open);
$('processing-controls').open=readPreference('tem-processing-open',true)!==false;
$('processing-controls').ontoggle=()=>writePreference('tem-processing-open',$('processing-controls').open);
function clearFileSearch(){if($('source-filter').value){$('source-filter').value='';WorkbenchWorkspace.set('active_project','');if(config)renderFileList()}if($('file-search').value){$('file-search').value='';if(config)renderFileList()}}
$('file-search').oninput=()=>{if(config)renderFileList()};
$('file-search').onkeydown=event=>{
 if(event.key==='Escape'){clearFileSearch();return}
 if(event.key==='Enter'&&config){const files=matchingFiles();if(files.length===1){event.preventDefault();$('file').value=files[0].id;openFile()}else $('file').focus()}
};
$('file-sort').value=fileSort;
$('file-sort').onchange=()=>{
 fileSort=$('file-sort').value;writePreference('tem-file-sort',fileSort);
 if(config){renderFileList();renderFavorites()}
};
function renderFavorites(){
 const select=$('favorites'), rows=sortedFiles(projectFiles().filter(f=>favorites.has(f.id)));
 select.replaceChildren(new Option(rows.length?'Choose a favourite…':'No favourites yet',''));
 for(const f of rows)select.append(new Option(`★ ${f.sample} · ${fileDisplayName(f)}`,f.id));
 select.disabled=!rows.length;select.value=opened&&favorites.has(fileId)?fileId:'';
 $('favorite-count').textContent=`(${rows.length})`;
 const active=opened&&favorites.has(fileId),button=$('favorite-toggle');
 button.disabled=!opened;button.textContent=active?'★ Favourited':'☆ Favourite open image';
 button.setAttribute('aria-pressed',String(active));
 button.title=opened?`${active?'Remove from':'Add to'} favourites: ${meta.name}`:'Open an image to favourite it';
}
$('favorite-toggle').onclick=()=>{
 if(!opened)return;
 favorites.has(fileId)?favorites.delete(fileId):favorites.add(fileId);
 writePreference(favoriteKey(),[...favorites]);renderFavorites();renderFileList();
 if($('image-browser').open)renderImageBrowser();
};
$('favorites').onchange=()=>{const id=$('favorites').value;if(id){clearFileSearch();$('file').value=id;openFile()}};
function effectiveScalePenalty(){return $('material').value==='unknown'?0:scalePenalty}
function settings(){const mode=$('scenario').value;return {material:$('material').value,enabled_phases:[...enabledPhases],hcp_a:Number($('hcp-a').value),hcp_c:Number($('hcp-c').value),omega_a:Number($('omega-a').value),omega_c:Number($('omega-c').value),g_min:isDiffraction()?diffractionSettings.exclude_radius_nm_inv:Number($('fft-g-min').value),scale:Number($('model-scale').value),bcc_a:Number($('bcc-a').value),fcc_a:Number($('fcc-a').value),ort_a:Number($('ort-a').value),ort_b:Number($('ort-b').value),ort_c:Number($('ort-c').value),g_max:Number($('g-max').value),threshold:Number($('threshold').value),fft_auto_strength:Boolean(config?.fft_auto_strength&&$('fft-strength-mode').value!=='manual'),fft_auto_objective:$('fft-strength-mode').value==='geometry'?'geometry':'rank',...Object.fromEntries(Object.entries(FFT_DETECTOR_CONTROLS).map(([id,[key,defaultValue]])=>[key,config?.fft_detection_controls?Number($(id).value):defaultValue])),scale_penalty_strength:config?.scale_penalty?effectiveScalePenalty():0,ca_penalty_strength:caPenalty,...(config?.omega_positional_falloff?{omega_falloff_multiplier:Number($('omega-falloff').value)}:{}),...((isDiffraction()?config?.brightness_grouping:config?.fft_brightness_grouping)?{brightness_grouping_weight:brightnessGroupingWeight}:{}),...(config?.double_diffraction_scoring?{double_diffraction_weight:ddWeight}:{}),peak_evidence_weight:config?.peak_evidence?peakEvidenceWeight:0,...(config?.separate_peak_penalties?{missing_peak_weight:missingPeakWeight}:{}),peak_evidence_half_weight_nm_inv:config?.peak_evidence_falloff?peakFalloff:0,scale_mode:mode.startsWith('auto_')?mode:'fixed',fft_window:config?.fft_processing?($('fft-window').value==='tukey'&&!config.fft_tukey?'hann':$('fft-window').value):'hann',fft_tukey_alpha:Number($('fft-tukey-alpha').value),remove_mean:config?.fft_processing?$('fft-mean').checked:true,...(isDiffraction()?{phase_search_version:2,beta_parent_anchors:diffractionSettings.beta_parent_anchors||[],diffraction:{...JSON.parse(JSON.stringify(diffractionSettings)),smoothing_workers:Number($('diff-workers').value)}}:{})}}
function calibrationView(){
 const v=$('scenario').value,field=$('model-scale'),automatic=v.startsWith('auto_');
 updatePenaltyControls();
 field.closest('.scale-input').style.display=automatic?'none':'';
 if(isDiffraction()&&(meta?.reciprocal_calibrated===false||$('material').value==='unknown')){$('calibration-note').textContent='Direct diffraction uses relative geometry for an uncalibrated image or Unknown material. Absolute scale carries no cost. Independent HCP/ω cell ratios follow the selected fitting option; beta-related variants share their parent metric. Prediction-evidence penalties apply to every candidate.';if(automatic){field.value='1.000';field.readOnly=true}return}
 if(automatic){field.value='1.000';field.readOnly=true;
  $('calibration-note').textContent=(v==='auto_hcp_ratio'?'Each candidate fits overall reciprocal scale; HCP/ω also fits c/a, and orthorhombic fits independent cell dimensions where visible. Separate penalties rank the positional fits. No extra tight c/a limit.':v==='auto_uniform'?'Each structure fits one common prediction scale; reference cell proportions stay fixed.':'Each region fits one cubic prediction scale, HCP/ω a/c, and orthorhombic a/b/c where visible.')+` Range ×${$('material').value==='unknown'?'0.5–2.0':'0.85–1.15'} relative to reference dimensions. Measured reciprocal axes stay unchanged. Candidate model dimensions are shown below.`;return}

 if(v!=='custom')field.value='1.000';
 field.readOnly=v!=='custom';
 const scale=Number(field.value).toFixed(3);
 const explanation=v==='1'?'Nominal model sizes; stored DM4 calibration.':'Manual comparison; a better fit is not a measurement of calibration or strain.';
 $('calibration-note').textContent=`Model size ×${scale} for all structures, relative to the selected material references. ${explanation} Measured reciprocal axes stay unchanged.`;
}
function restoreCalibration(){
 const saved=readPreference('tem-scale-last',readPreference('tem-scale:'+meta.sha256_pixels,{}));
 const valid=saved&&['1','custom','auto_uniform','auto_hcp_ac','auto_hcp_ratio'].includes(saved.mode)&&(!saved.mode.startsWith('auto_')||config.scale_modes?.includes(saved.mode))&&Number.isFinite(saved.scale)&&saved.scale>=.85&&saved.scale<=1.15;
 const defaultMode=config.scale_modes?.includes('auto_hcp_ratio')?'auto_hcp_ratio':config.scale_modes?.includes('auto_hcp_ac')?'auto_hcp_ac':'1';
 $('scenario').value=valid?saved.mode:defaultMode;$('model-scale').value=valid?saved.scale:1;
 calibrationView();rememberCalibration();
}
function rememberCalibration(){writePreference('tem-scale-last',{mode:$('scenario').value,scale:Number($('model-scale').value)})}
function requestBody(){return {file_id:fileId,roi:{...roi},settings:settings()}}
function el(tag,attrs,text){const e=document.createElementNS(NS,tag);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);if(text!==undefined)e.textContent=text;return e}
// Convert labels only; numerical fits and saved three-index records stay unchanged.
function indexGcd(a,b){while(b){[a,b]=[b,a%b]}return Math.abs(a)}
function zoneIndices(model,notation=$('hcp-notation').value){
 const [u,v,w]=model.zone_3index;
 if(!['HCP','OMEGA'].includes(model.phase)||notation==='3')return [u,v,w];
 const indices=[2*u-v,2*v-u,-u-v,3*w];
 const divisor=indices.reduce((g,n)=>indexGcd(g,Math.abs(n)),0)||1;
 return indices.map(n=>n/divisor);
}
function planeIndices(model,hkl,sign=1,notation=$('hcp-notation').value){
 const [h,k,l]=hkl.map(n=>n*sign);
 // Preserve reflection order: plane indices must not be reduced by their GCD.
 return ['HCP','OMEGA'].includes(model.phase)&&notation!=='3'?[h,k,-h-k,l]:[h,k,l];
}
function indexLabel(indices,brackets='[]'){
 // Combining overlines also work in plain-text SVG tooltips.
 return brackets[0]+indices.map(n=>n<0?Array.from(String(-n),digit=>digit+'\u0305').join(''):String(n)).join(' ')+brackets[1];
}
function zoneLabel(model,notation){return indexLabel(zoneIndices(model,notation))}
function planeLabel(model,hkl,sign=1,notation){return indexLabel(planeIndices(model,hkl,sign,notation),'()')}
// Presentation preference only: do not invalidate analysis or change symbol identity.
$('hcp-notation').value=readPreference('tem-hcp-notation','4')==='3'?'3':'4';
$('hcp-notation').onchange=()=>{
 writePreference('tem-hcp-notation',$('hcp-notation').value);
 hideRegionPreview();
 if(result){
  const selected=new Set(chosenFits);
  renderModels(result);renderEvidence(result);renderFitChoices(result);
  chosenFits=selected;
  for(const box of $('fit-list').querySelectorAll('input[data-fit]'))box.checked=chosenFits.has(box.dataset.fit);
  drawFFT();
 }
 drawGrid();
};
// Per-image fitting-band overrides are display controls feeding normal analysis settings.
let fittingLimitDrag=null,fittingLimitsLocal=false;
const DEFAULT_FITTING_ANGLES={inner:Math.PI/2,outer:Math.PI/4},FITTING_ANGLE_STEP=Math.PI/12;
let fittingHandleAngles={...DEFAULT_FITTING_ANGLES};
function snappedFittingAngle(theta){return ((Math.round(theta/FITTING_ANGLE_STEP)%24+24)%24)*FITTING_ANGLE_STEP}
function restoredFittingAngles(value){return Object.fromEntries(Object.entries(DEFAULT_FITTING_ANGLES).map(([kind,fallback])=>[kind,Number.isFinite(value?.[kind])?snappedFittingAngle(value[kind]):fallback]))}
function fittingOverrideKey(){return 'tem-fitting-limits:'+meta.sha256_pixels}
function validFittingLimits(v){return v&&Number.isFinite(v.inner)&&Number.isFinite(v.outer)&&v.inner>=0&&v.outer>=4&&v.outer<=30&&v.inner<v.outer}
function savedFittingLimits(){const v=meta?readPreference(fittingOverrideKey(),null):null;return validFittingLimits(v)?v:null}
function currentFittingLimits(){return {inner:isDiffraction()?diffractionSettings.exclude_radius_nm_inv:Number($('fft-g-min').value),outer:Number($('g-max').value)}}
function currentFittingOverride(){return {...currentFittingLimits(),...(isDiffraction()?{handle_angles:{...fittingHandleAngles}}:{})}}
function rememberFittingHandles(){
 if(!meta||!isDiffraction()||!validFittingLimits(currentFittingLimits()))return;
 writePreference(fittingOverrideKey(),currentFittingOverride());fittingLimitsLocal=true;
}
function setFittingLimits(v){
 $('g-max').value=v.outer.toFixed(1);
 if(isDiffraction()){$('diff-radius').value=v.inner.toFixed(1);diffractionSettings.exclude_radius_nm_inv=v.inner}
 else $('fft-g-min').value=v.inner.toFixed(1);
}
function syncFittingOverrideButtons(){
 const saved=savedFittingLimits();
 $('remove-fitting-override').disabled=!saved;
 const current=currentFittingLimits(),baseline=saved??defaultFittingLimits();
 const angles=restoredFittingAngles(saved?.handle_angles);
 const same=['inner','outer'].every(key=>Math.abs(current[key]-baseline[key])<1e-9&&(!isDiffraction()||Math.abs(fittingHandleAngles[key]-angles[key])<1e-9));
 $('save-fitting-override').disabled=!meta||!validFittingLimits(current)||same;
 $('save-fitting-override').textContent=saved&&!same?'Update override':'Save override';
 $('fitting-override-status').textContent=saved?(same?'Saved for this image':'Override saved · unsaved changes'):same?'':'Unsaved limits';
}
function defaultFittingLimits(){
 // Legacy shared preferences may contain another image's override. Never use them here.
 return {inner:2.5,outer:10};
}
function restoreFittingLimits(){
 const saved=savedFittingLimits();fittingLimitsLocal=Boolean(saved);
 fittingHandleAngles=restoredFittingAngles(isDiffraction()?saved?.handle_angles:null);
 // Always resolve both limits: neither live controls nor detector memory is a fallback.
 setFittingLimits(saved??defaultFittingLimits());
 if(isDiffraction())syncDetectorControls();
 syncFittingOverrideButtons();
}
function fittingLimitValue(kind,value,limits){
 return Math.round(clamp(value,kind==='inner'?0:Math.max(4,limits.inner+.1),kind==='inner'?Math.min(29.9,limits.outer-.1):30)*10)/10;
}
function fittingLimitHandle(group,kind,x,y,size=8,angle=0){
 const radius=currentFittingLimits()[kind],degrees=Math.round(fittingHandleAngles[kind]*180/Math.PI);
 const handle=el('g',{'data-fitting-handle':kind,role:'slider',tabindex:0,'aria-label':kind==='inner'?'Central exclusion radius':'Outer fitting radius','aria-valuenow':radius,'aria-valuetext':`${radius} ${reciprocalUnit()}, ${degrees}°`,'pointer-events':'all',style:'cursor:move;touch-action:none'});
 handle.append(el('title',{},`Drag radially in 0.1 ${reciprocalUnit()} steps or around the centre in 15° steps. Arrow keys change radius; Shift + arrows change angle. Only radius changes recalculate fits.${isDiffraction()?' Both positions save automatically for this image.':''}`));
 // The transparent target is 30% wider/taller than the visible grip.
 handle.append(el('rect',{x:x-size*1.04,y:y-size*1.04,width:size*2.08,height:size*2.08,fill:'transparent'}));
 const grip=el('g',{transform:`rotate(${angle} ${x} ${y})`,'pointer-events':'none'});
 grip.append(el('rect',{x:x-size*.8,y:y-size*.8,width:size*1.6,height:size*1.6,rx:size*.25,fill:'#101925',stroke:'#9eceff','stroke-width':.8}));
 grip.append(el('text',{x,y:y+size*.36,fill:'#9eceff','font-size':size*1.2,'text-anchor':'middle','pointer-events':'none'},'↔'));
 handle.append(grip);group.append(handle);
}
function repaintFittingLimits(){
 if(result){
  const ex=result.spectrum.extent,qp=(x,y)=>[(x-ex[0])/(ex[1]-ex[0])*420,(ex[3]-y)/(ex[3]-ex[2])*420];
  $('fft-overlay').querySelectorAll('[data-fitting-band]').forEach(n=>n.remove());drawFittingBand(qp);
  if(typeof syncLiveCrystalScale==='function')syncLiveCrystalScale();
 }
 if(isDiffraction())drawDetector();
 syncFFTZoom();
 syncFittingOverrideButtons();
}
function finishFittingLimitDrag(cancel=false){
 const drag=fittingLimitDrag;if(!drag)return;
 if(drag.image!==fileId){fittingLimitDrag=null;return}
 if(cancel){setFittingLimits(drag.original);fittingHandleAngles={...drag.originalAngles};fittingLimitsLocal=drag.wasLocal;repaintFittingLimits();fittingLimitDrag=null;return}
 const changed=JSON.stringify(currentFittingLimits())!==JSON.stringify(drag.original);
 const angleChanged=fittingHandleAngles[drag.kind]!==drag.originalAngles[drag.kind];
 if(!changed)fittingLimitsLocal=drag.wasLocal;
 if(changed||angleChanged)rememberFittingHandles();
 repaintFittingLimits();fittingLimitDrag=null;
 if(changed)invalidateAnalysisSettings();
}
$('save-fitting-override').onclick=()=>{
 if(!meta)return;const value=currentFittingOverride();if(!validFittingLimits(value))return;
 writePreference(fittingOverrideKey(),value);fittingLimitsLocal=true;syncFittingOverrideButtons();message('Fitting limits saved for '+meta.name+'.');
};
$('remove-fitting-override').onclick=()=>{
 if(!meta)return;writePreference(fittingOverrideKey(),null);fittingLimitsLocal=false;
 fittingHandleAngles={...DEFAULT_FITTING_ANGLES};
 setFittingLimits(defaultFittingLimits());
 if(isDiffraction())rememberDiffraction();
 syncFittingOverrideButtons();invalidateAnalysisSettings();message('Image override removed; default fitting limits restored.');
};
for(const id of ['fft-g-min','diff-radius','g-max']){
 // Register before persistence handlers: typed limits, like dragged limits, belong to this image.
 for(const event of ['input','change'])$(id).addEventListener(event,()=>{fittingLimitsLocal=true;syncFittingOverrideButtons()});
}
for(const id of ['fft','overview','fft-zoom-view']){
 const host=$(id);
 const polar=(event,d)=>{
  const svg=id==='fft-zoom-view'?host.querySelector('svg'):host;
  const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse()),e=d.extent;
  const x=id==='overview'?(p.x-d.cx)*d.sx:e[0]+p.x/420*(e[1]-e[0]),y=id==='overview'?(d.cy-p.y)*d.sy:e[3]-p.y/420*(e[3]-e[2]);
  return {radius:Math.hypot(x,y),theta:Math.atan2(y,x)};
 };
 host.addEventListener('pointerdown',event=>{
  const handle=event.target.closest('[data-fitting-handle]');if(!handle||!meta||event.button!==0)return;
  if(id!=='overview'&&!result)return;
  event.preventDefault();event.stopImmediatePropagation();hideSpectrumHover();hideCentreLoupe();
  const d=id==='overview'?effectiveDetector():null;
  fittingLimitDrag={host,kind:handle.dataset.fittingHandle,image:fileId,original:currentFittingLimits(),originalAngles:{...fittingHandleAngles},wasLocal:fittingLimitsLocal,extent:result?.spectrum.extent,cx:d?.center_x,cy:d?.center_y,sx:d?.pixel_x_nm_inv,sy:d?.pixel_y_nm_inv};
  fittingLimitDrag.start=polar(event,fittingLimitDrag);host.setPointerCapture(event.pointerId);
 },true);
 host.addEventListener('pointermove',event=>{
  const d=fittingLimitDrag;if(d?.host!==host)return;
  event.preventDefault();event.stopImmediatePropagation();
  const position=polar(event,d),value=fittingLimitValue(d.kind,d.original[d.kind]+position.radius-d.start.radius,d.original);
  // Preserve the grab offset; atan2 uses reciprocal coordinates, including anisotropic calibration.
  if(position.radius>1e-9)fittingHandleAngles[d.kind]=snappedFittingAngle(d.start.radius>1e-9?d.originalAngles[d.kind]+position.theta-d.start.theta:position.theta);
  if(value!==d.original[d.kind])fittingLimitsLocal=true;
  setFittingLimits({...d.original,[d.kind]:value});repaintFittingLimits();
 },true);
 for(const name of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(name,event=>{
  if(fittingLimitDrag?.host!==host)return;event.preventDefault();event.stopImmediatePropagation();
  host.dataset.suppressFittingClick='1';setTimeout(()=>delete host.dataset.suppressFittingClick,0);finishFittingLimitDrag(name!=='pointerup');
 },true);
 host.addEventListener('click',event=>{if(host.dataset.suppressFittingClick||event.target.closest('[data-fitting-handle]')){event.preventDefault();event.stopImmediatePropagation()}},true);
 host.addEventListener('keydown',event=>{
  const handle=event.target.closest('[data-fitting-handle]');if(!handle||!['ArrowLeft','ArrowDown','ArrowRight','ArrowUp'].includes(event.key))return;
  event.preventDefault();event.stopImmediatePropagation();const kind=handle.dataset.fittingHandle,v=currentFittingLimits();
  const direction=['ArrowLeft','ArrowDown'].includes(event.key)?-1:1;
  if(event.shiftKey)fittingHandleAngles[kind]=snappedFittingAngle(fittingHandleAngles[kind]+direction*FITTING_ANGLE_STEP);
  else{
   const next=fittingLimitValue(kind,v[kind]+direction*.1,v);if(next===v[kind])return;
   fittingLimitsLocal=true;setFittingLimits({...v,[kind]:next});
  }
  rememberFittingHandles();repaintFittingLimits();
  host.querySelector(`[data-fitting-handle="${kind}"]`)?.focus();
  if(!event.shiftKey)invalidateAnalysisSettings();
 },true);
}

function clamp(v,min,max){return Math.min(max,Math.max(min,v))}
function updateBox(preserveHeight=false){if(!meta)return;if(isDiffraction()){roi={x:0,y:0,w:meta.width,h:meta.height};$('region-size').textContent=`${meta.width} × ${meta.height} px · full detector`;drawDetector();return;}const min=32,max=(preserveHeight||roi.polygon||$('region-selection')?.value==='rectangle')?meta.width:Math.min(meta.width,meta.height);roi.w=clamp(Math.round(roi.w),min,max);roi.h=(preserveHeight||roi.polygon||$('region-selection')?.value==='rectangle')?clamp(Math.round(roi.h),min,meta.height):roi.w;roi.x=clamp(Math.round(roi.x),0,meta.width-roi.w);roi.y=clamp(Math.round(roi.y),0,meta.height-roi.h);for(const[k,v]of Object.entries({x:roi.x,y:roi.y,width:roi.w,height:roi.h}))$('roi-box').setAttribute(k,v);const handle=meta.width*.018;$('roi-handle').setAttribute('width',handle);$('roi-handle').setAttribute('height',handle);$('roi-handle').setAttribute('x',roi.x+roi.w-handle/2);$('roi-handle').setAttribute('y',roi.y+roi.h-handle/2);$('roi-x').value=roi.x;$('roi-y').value=roi.y;$('roi-nm').value=(roi.w*meta.pixel_x_nm).toFixed(2);$('region-size').textContent=`${(roi.w*meta.pixel_x_nm).toFixed(2)} nm · ${roi.w} px`;rememberRegionSize();rememberDiffractionLocation();if(typeof syncRegionSelection==='function')syncRegionSelection();showLiveRegionCrop()}
// Invalidate the old result immediately; never attach it to a newly moved region.
function schedule(delay=120){generation++;pending=true;result=null;if(typeof refreshIfftSource==='function')refreshIfftSource();updateStrengthMode();hideRegionPreview();if(!isDiffraction()){$('fft-overlay').replaceChildren();$('fft-legend').hidden=true;queueLiveRegionPreview()}beginSpectrumLoading();syncSpectrumExportControls();if(isDiffraction()){drawDetector();renderTranslation()}$('save-region').disabled=true;$('phase-label').textContent='Updating…';document.querySelector('.previews').classList.add('stale');if(!timer)timer=setTimeout(()=>{timer=null;analyze()},delay)}
function abandonAnalysis(){
 analysisController?.abort();analysisController=null;busy=false;
 clearTimeout(timer);timer=null;
}
async function analyze(){
 if(busy||!meta||!pending)return;
 pending=false;busy=true;
 const controller=new AbortController();analysisController=controller;
 const version=generation,body=requestBody();
 try{
  const data=await api('analyze',body,controller.signal);
  if(controller!==analysisController)return;
  if(version===generation&&body.file_id===fileId)await renderResult(data,version,body);
 }catch(e){
  if(controller===analysisController&&version===generation&&e.name!=='AbortError'){result=null;message(e.message,true);$('phase-label').textContent='Analysis unavailable'}
 }finally{
  // An abandoned request must not clear the new image's busy state or spinner.
  if(controller===analysisController){
   analysisController=null;busy=false;syncPeakEditControls();
   if(isDiffraction())renderTranslation();
   if(version===generation&&!pending)finishSpectrumLoading();
   syncSpectrumExportControls();
   if(pending&&!timer)timer=setTimeout(()=>{timer=null;analyze()},20);
  }
 }
}
let rasterContext=null,rasterResolve=null,rasterDrag=false;
const rasterFields=['raster-x1','raster-y1','raster-x2','raster-y2'];
function rasterPoints(){const v=rasterFields.map(id=>$(id).value===''?NaN:Number($(id).value));return [[v[0],v[1]],[v[2],v[3]]]}
function rasterMeasure(){
 if(!$('raster-free-y').checked)$('raster-y2').value=$('raster-y1').value;
 const p=rasterPoints();for(const [key,value]of Object.entries({x1:p[0][0],y1:p[0][1],x2:p[1][0],y2:p[1][1]}))for(const id of ['raster-line','raster-loupe-line'])$(id).setAttribute(key,Number.isFinite(value)?value:0);
 const length=Math.hypot(p[1][0]-p[0][0],p[1][1]-p[0][1]),value=Number($('raster-value').value);
 $('raster-status').textContent=Number.isFinite(length)&&length>=1?`${length.toFixed(2)} pixels · ${(value/length).toPrecision(6)} ${$('raster-units').selectedOptions[0].text}/pixel`:'Draw the scale bar, or enter its endpoint coordinates.';
}
async function calibrateRaster(id,info){
 rasterContext={id,...info};rasterDrag=false;
 const c=info.calibration?.method==='relative_diffraction'?null:info.calibration;$('raster-kind').value=c?.image_kind||'real_space';$('raster-value').value=c?.value||5;$('raster-units').value=c?.units||'nm';
 rasterFields.forEach((key,i)=>$(key).value=c?c.points.flat()[i]:'');
 $('raster-canvas').setAttribute('viewBox',`0 0 ${info.width} ${info.height}`);
 $('raster-free-y').checked=!!c&&Math.abs(c.points[0][1]-c.points[1][1])>.001;
 $('raster-y2').disabled=!$('raster-free-y').checked;$('raster-loupe').hidden=true;
 for(const imageId of ['raster-image','raster-loupe-image']){for(const key of ['width','height'])$(imageId).setAttribute(key,info[key]);$(imageId).setAttribute('href','/api/raster-preview?id='+encodeURIComponent(id));}
 rasterMeasure();$('raster-apply').disabled=false;$('raster-dialog').showModal();
 return new Promise(resolve=>rasterResolve=resolve);
}
$('raster-dialog').addEventListener('close',()=>{const resolve=rasterResolve;rasterResolve=null;rasterContext=null;rasterDrag=false;$('raster-loupe').hidden=true;resolve?.(false)});
$('raster-close').onclick=()=>$('raster-dialog').close();
$('raster-kind').onchange=()=>{$('raster-units').value=$('raster-kind').value==='diffraction'?'nm^-1':'nm';rasterMeasure()};
for(const id of [...rasterFields,'raster-value'])$(id).oninput=rasterMeasure;
$('raster-units').onchange=()=>{
 $('raster-kind').value=['nm^-1','Å^-1'].includes($('raster-units').value)?'diffraction':'real_space';
 rasterMeasure();
};
function rasterPoint(e){const p=new DOMPoint(e.clientX,e.clientY).matrixTransform($('raster-canvas').getScreenCTM().inverse());return [clamp(p.x,0,rasterContext.width-1),clamp(p.y,0,rasterContext.height-1)]}
$('raster-free-y').onchange=()=>{$('raster-y2').disabled=!$('raster-free-y').checked;rasterMeasure()};
function rasterZoom(e,p){
 const span=64,box=$('raster-loupe');
 $('raster-loupe-view').setAttribute('viewBox',`${p[0]-span/2} ${p[1]-span/2} ${span} ${span}`);
 $('raster-loupe-coordinates').textContent=`X ${p[0].toFixed(1)} · Y ${p[1].toFixed(1)} px`;
 box.hidden=false;
 const x=e.clientX+24+210>innerWidth?e.clientX-234:e.clientX+24;
 box.style.left=`${clamp(x,8,innerWidth-218)}px`;box.style.top=`${clamp(e.clientY+24,8,innerHeight-242)}px`;
}
$('raster-canvas').onpointerdown=e=>{
 if(e.button!==0||!rasterContext)return;e.preventDefault();const p=rasterPoint(e),points=rasterPoints(),ctm=$('raster-canvas').getScreenCTM();
 const distances=points.map(q=>Math.hypot((q[0]-p[0])*ctm.a,(q[1]-p[1])*ctm.d));
 rasterDrag=Math.min(...distances)<12?(distances[0]<distances[1]?'start':'end'):'end';
 if(!(Math.min(...distances)<12))rasterFields.forEach((id,i)=>$(id).value=p[i%2].toFixed(2));
 $('raster-canvas').setPointerCapture(e.pointerId);rasterMeasure();rasterZoom(e,p);
};
$('raster-canvas').onpointermove=e=>{
 if(!rasterContext)return;const p=rasterPoint(e);
 if(rasterDrag){const start=rasterDrag==='start';$(start?'raster-x1':'raster-x2').value=p[0].toFixed(2);
  if(start||$('raster-free-y').checked)$(start?'raster-y1':'raster-y2').value=p[1].toFixed(2);
  rasterMeasure();if(!$('raster-free-y').checked)p[1]=Number($('raster-y1').value);
 }rasterZoom(e,p);
};
$('raster-canvas').onpointerup=()=>rasterDrag=false;
$('raster-canvas').onpointercancel=()=>{rasterDrag=false;$('raster-loupe').hidden=true};
$('raster-canvas').onpointerleave=()=>{if(!rasterDrag)$('raster-loupe').hidden=true};
$('raster-apply').onclick=async()=>{
 const context=rasterContext;if(!context)return;$('raster-apply').disabled=true;
 try{await api('raster-calibration',{file_id:context.id,image_kind:$('raster-kind').value,points:rasterPoints(),value:Number($('raster-value').value),units:$('raster-units').value});
  if(rasterContext!==context)return;updateRasterStatus(context.id,true);const resolve=rasterResolve;rasterResolve=null;$('raster-dialog').close();resolve?.(true);
 }catch(e){$('raster-status').textContent=e.message}finally{$('raster-apply').disabled=false}
};
$('calibrate-image').onclick=async()=>{const id=$('file').value;try{if(await calibrateRaster(id,await api('raster-info?id='+encodeURIComponent(id))))await openFile()}catch(e){message(e.message,true)}};
async function openFile(){
 rememberDiffractionLocation();document.querySelector('.workspace').hidden=false;
 if(typeof resetWindowSizeProbe==='function')resetWindowSizeProbe();
 const id=$('file').value;if(!id)return;updateFileNavigation();$('calibrate-image').hidden=!config.files.find(f=>f.id===id)?.raster;$('run-grid').disabled=true;
 rescoreRevision++;rescorePending=false;clearTimeout(rescoreTimer);
 abandonAnalysis();
 fittingLimitDrag=null;fittingLimitsLocal=false;
 $('g-max').value=10;$('fft-g-min').value=2.5;
 MapFftInsets.entries('');
 const version=++sourceRequest;generation++;pending=false;meta=null;result=null;fftRaw=null;detectorRaw=null;opened=false;drag=null;maskDrag=null;displayedDiffraction=null;snapPointer=null;radiusDrag=null;peakUndo=[];document.body.classList.remove('editing-peaks');
 scheduleOverlapPreview();syncMapLoading();finishSpectrumLoading();clearSpectrumDisplay();beginSpectrumLoading();hideRegionPreview();hoverCache.clear();syncSpectrumExportControls();resetRegionEditor();renderSavedRegions();renderFavorites();$('save-region').disabled=true;
 message('Opening source image…');
 try{
  if(config.files.find(f=>f.id===id)?.raster){
   const raster=await api('raster-info?id='+encodeURIComponent(id));if(version!==sourceRequest)return;updateRasterStatus(id,!!raster.calibration);
   if(!raster.calibration){finishSpectrumLoading();if(!await calibrateRaster(id,raster)){message('Image calibration cancelled. Select an image or use Calibrate scale bar.');return;}if(version!==sourceRequest)return;beginSpectrumLoading();}
  }
  const info=await api('open',{file_id:id});if(version!==sourceRequest)return;
  meta=info;fileId=id;opened=true;const openedFile=config.files.find(f=>f.id===id);if(openedFile){openedFile.image_kind=info.image_kind;openedFile.relative_diffraction=info.reciprocal_calibrated===false;}renderFileList();writePreference(lastImageKey(),id);grid=null;
  const band=savedFittingLimits();if(band)$('g-max').value=band.outer;
  setupImageKind();restoreFittingLimits();drawGrid();$('save-grid').disabled=true;$('cancel-grid').disabled=true;$('run-grid').disabled=isDiffraction();
  $('grid-status').textContent='Adaptive subdivides unresolved or ambiguous regions, two candidate structures, and substantial second patterns.';
  restoreCalibration();renderFavorites();updateGridSizeNote();
  reconnectGridToImage();
  $('overview').setAttribute('viewBox',`0 0 ${info.width} ${info.height}`);
  $('source-image').setAttribute('width',info.width);$('source-image').setAttribute('height',info.height);
  $('source-image').setAttribute('href','/api/preview?id='+encodeURIComponent(id));
  const calibration=isDiffraction()?`${info.pixel_x_nm_inv.toPrecision(5)} × ${info.pixel_y_nm_inv.toPrecision(5)} ${reciprocalUnit()}/px`:`${info.pixel_x_nm.toFixed(5)} nm/px`;
  $('metadata').textContent=`${info.width} × ${info.height} · ${calibration} · ${info.device}${info.is_demo?' · bundled demo':''}`;
  if(isDiffraction())roi={x:0,y:0,w:info.width,h:info.height};
  else{const size=Math.min(info.width,info.height,Math.max(32,Math.round(preferredRegionNm/info.pixel_x_nm)));roi={x:Math.round((info.width-size)/2),y:Math.round((info.height-size)/2),w:size,h:size}}
  diffractionBookmarkProject=$('source-filter').value;
  const selectedBookmark=WorkbenchWorkspace.bookmark(diffractionBookmarkProject,'diffraction');
  const bookmark=selectedBookmark.file===id?selectedBookmark:WorkbenchWorkspace.bookmark(openedFile?.source_id||'demo','diffraction');
  if(!isDiffraction()&&bookmark.file===id&&['x','y','w','h'].every(k=>Number.isFinite(bookmark.roi?.[k])))roi={...bookmark.roi};
  if(config?.saved_maps)await restoreLastMap();if(version!==sourceRequest)return;
  updateBox(true);rememberDiffractionLocation();renderSavedRegions();schedule(0);
  document.dispatchEvent(new Event('tem-image-opened'));
  message(isDiffraction()?'Direct diffraction: check the beam centre, mask the beam stop if needed, and inspect the spot fits.':'');
 }catch(e){if(version===sourceRequest){finishSpectrumLoading();syncSpectrumExportControls();message(e.message,true)}}
}

function point(event){const pt=new DOMPoint(event.clientX,event.clientY);return pt.matrixTransform($('overview').getScreenCTM().inverse())}
$('overview').addEventListener('pointerdown',e=>{if(!meta||e.button!==0)return;hideRegionPreview();if(overlapPlanning()){e.preventDefault();return}const saved=e.target.closest('.saved-region-overlay');if(saved){e.preventDefault();openSavedRegion(saved.dataset.regionId);return}if(isDiffraction()){detectorPointerDown(e);return}$('overview').focus({preventScroll:true});e.preventDefault();const cell=e.target.closest('.grid-cell');if(cell){const r=grid.regions.find(r=>r.id===cell.dataset.id);roi={...r.roi};updateBox(true);schedule(0);return}const p=point(e);const inside=p.x>=roi.x&&p.x<=roi.x+roi.w&&p.y>=roi.y&&p.y<=roi.y+roi.h;const resizing=e.target.id==='roi-handle';if(!inside&&!resizing){roi.x=p.x-roi.w/2;roi.y=p.y-roi.h/2;updateBox();schedule()}drag={mode:resizing?'resize':'move',x:p.x,y:p.y,roi:{...roi}};$('overview').setPointerCapture(e.pointerId);showDragRegionPreview(e);e.preventDefault()});
$('overview').addEventListener('pointermove',e=>{
 if(overlapPlanning()){if(meta)highlightOverlapPreview(point(e));return}
 if(isDiffraction()){detectorPointerMove(e);return}
 if(!drag){hoverComputedRegion(e);return}
 const p=point(e),previous={...roi};
 if(drag.mode==='resize'&&typeof resizeRegionSelection==='function')resizeRegionSelection(drag,p);
 else if(drag.mode==='resize')roi.w=clamp(drag.roi.w+Math.max(p.x-drag.x,p.y-drag.y),32,Math.min(meta.width-drag.roi.x,meta.height-drag.roi.y));
 else{roi.x=drag.roi.x+p.x-drag.x;roi.y=drag.roi.y+p.y-drag.y}
 updateBox();
 if(!sameRegion(previous,roi))schedule(90);
 showDragRegionPreview(e);
});
for(const name of ['pointerup','pointercancel'])$('overview').addEventListener(name,e=>{
 if(isDiffraction()){detectorPointerEnd(e);return}
 if(!drag)return;
 drag=null;hideRegionPreview();
 // Release only flushes a changed region already queued by movement. A fit
 // in flight or completed at this position stays current, without restarting.
 if(pending){clearTimeout(timer);timer=null;analyze()}
});
$('overview').addEventListener('keydown',e=>{if(overlapPlanning())return;const saved=e.target.closest('.saved-region-overlay');if(saved&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openSavedRegion(saved.dataset.regionId);return}if(!meta||isDiffraction()||e.altKey||e.ctrlKey||e.metaKey)return;const offsets={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};if(!offsets[e.key])return;const n=e.shiftKey?50:10;roi.x+=offsets[e.key][0]*n;roi.y+=offsets[e.key][1]*n;updateBox(true);schedule();e.preventDefault()});
for(const [id,key]of [['roi-x','x'],['roi-y','y'],['roi-nm','w']])$(id).addEventListener('change',()=>{if(!meta)return;const n=Number($(id).value);if(!Number.isFinite(n))return;if(key==='w'&&roi.polygon){const w=clamp(Math.round(n/meta.pixel_x_nm),32,Math.min(meta.width-roi.x,(meta.height-roi.y)*roi.w/roi.h)),scale=w/roi.w;roi.polygon=roi.polygon.map(([x,y])=>[x*scale,y*scale]);roi.h=Math.round(roi.h*scale);roi.w=w}else roi[key]=key==='w'?n/meta.pixel_x_nm:n;updateBox();schedule(0)});
$('centre').onclick=()=>{if(!meta)return;roi.x=(meta.width-roi.w)/2;roi.y=(meta.height-roi.h)/2;updateBox();schedule(0)};
function relatedDDEvidence(data){
 const model=data.beta_omega,dd=model?.double_diffraction;
 if(!dd?.profile_count)return '';
 return ` ${phaseLabel('BCC')} + ω has ${model.combined.matched_profiles} allowed profiles plus ${dd.profile_count} DD candidates.`+(data.settings?.double_diffraction_weight?` DD adds ${(model.fit.double_diffraction_bonus||0).toFixed(3)} to its rank.`:' DD weight is zero, so those candidates add no ranking credit.');
}
function patternExplanation(data){
 if(data.beta_omega?.selected)return betaOmegaSummary(data)+relatedDDEvidence(data);
 if(combinedFitSelected(data)){
  const phases=data.classification.combined_fit.phase.split('+'),same=phases.every(p=>p===phases[0]);
  return `The highest-ranked fit combines ${same?`${phases.length} ${phaseLabel(phases[0])} orientations`:phases.map(phase=>phaseLabel(phase)).join(' and ')}.`+(data.classification.ambiguity_reason==='related_pattern_tradeoff'?` ${phaseLabel('BCC')} + related ω also passes with a similar score; the phase assignment remains ambiguous.`:['brightness_group_tradeoff','additional_evidence_tradeoff'].includes(data.classification.ambiguity_reason)?' A passing single-pattern alternative scores similarly; the phase assignment remains ambiguous.':' Both patterns are displayed together; their proportions are unknown.')+relatedDDEvidence(data);
 }
 if(['brightness_group_tradeoff','additional_evidence_tradeoff'].includes(data.classification.ambiguity_reason))return 'Geometry and the enabled evidence weights favour two candidates together, but a passing single-pattern alternative scores similarly. The phase assignment remains ambiguous.';
 const label=data.classification.label;
 if(label==='coexisting_candidates')return 'Separate peak sets support passing fits of different structures. Both may contribute; their proportions are unknown.';
 if(label==='multiple_orientations')return 'Separate peak sets support multiple orientations of the same candidate structure.';
 if(data.classification.ambiguity_reason==='shared_peaks_model_tradeoff')return 'Both structures explain the same detected peaks. The leading fit also uses extra flexibility or more unsupported predictions; the phase remains ambiguous.';
 if(label==='ambiguous')return 'Different structures compete to explain the same or overlapping peaks; the phase assignment remains ambiguous.';
 if(data.periodicity.status==='multiple_periodic_patterns')return 'Additional periodicity is supported, but a second phase assignment remains unresolved.';
 if(data.periodicity.status==='predominantly_one_periodic_pattern')return ['hcp_compatible','bcc_compatible','fcc_compatible','ort_compatible','omega_compatible'].includes(label)?'One periodic pattern predominates in the geometry check.':'A periodic pattern is supported, but its phase remains unresolved.';
 return 'The geometry check could not resolve the number of periodic patterns.';
}
function scaleSummary(settings){
 const label=settings.scale_mode==='auto_hcp_ratio'?'automatic overall scale + HCP/ω c/a':settings.scale_mode==='auto_uniform'?'automatic single scale per candidate and region':settings.scale_mode==='auto_hcp_ac'?'automatic cubic single / HCP/ω a+c / ORT a+b+c per region':`fixed prediction scale ×${settings.scale.toFixed(3)}`;
 return label+(settings.scale_mode==='auto_hcp_ratio'?` · c/a penalty ${(settings.ca_penalty_strength??.10).toFixed(3)} per 5%`:'')+` · DD weight ${(settings.double_diffraction_weight??0).toFixed(2)}`+(settings.scale_mode?.startsWith('auto_')?` · scale penalty ${(settings.scale_penalty_strength??0).toFixed(3)} per 5%`:'')+` · weak bonus ${(settings.peak_evidence_weight??0).toFixed(2)} · missing penalty ${(settings.missing_peak_weight??settings.peak_evidence_weight??0).toFixed(2)} · brightness grouping ${(settings.brightness_grouping_weight??0).toFixed(2)} · missing falloff ${settings.peak_evidence_half_weight_nm_inv?settings.peak_evidence_half_weight_nm_inv+' nm⁻¹ half-weight':'off'} · ${config?.material_presets?.[settings.material]?.label??'Custom'} references · fitting band ${settings.g_min??settings.diffraction?.exclude_radius_nm_inv??3}–${settings.g_max??10} nm⁻¹`;
}
function fittedDimensions(model){
 if(model.independent_combination||model.coordinate_units==='relative'||model.related_pattern)return '—';
 if(model.phase==='ORT')return [...'abc'].map(axis=>{const v=model['fitted_'+axis+'_nm'];return axis+' '+(Number.isFinite(v)?v.toFixed(4):'unconstrained')}).join(' / ');
 const a=model.fitted_a_nm??model.nominal_a_nm/model.shared_scale;
 const c=model.fitted_c_nm??(['auto_hcp_ac','auto_hcp_ratio'].includes(model.scale_mode)?null:model.nominal_c_nm/model.shared_scale);
 return 'a '+a.toFixed(4)+(['HCP','OMEGA'].includes(model.phase)?' / c '+(c===null?'unconstrained':c.toFixed(4)):'');
}
function scaleDetails(model){
 if(model.independent_combination)return 'Combined rank; individual cell parameters are shown on the component rows.';
 if(model.coordinate_units==='relative'||model.scale_mode==='relative_geometry')return 'Relative geometry search; absolute scale is not penalized. Cell dimensions require a calibrated image.';
 if(model.phase==='ORT')return 'Orthorhombic a*/b*/c*: '+[...'abc'].map((axis,i)=>model.axis_observable?.[i]===false?'unconstrained':`×${(model['scale_'+axis]??model.shared_scale).toFixed(4)}`).join(' / ');
 const a=model.scale_a??model.shared_scale,c=model.scale_c;
 if(model.scale_mode==='auto_hcp_ratio')return `overall prediction ×${model.overall_prediction_scale.toFixed(4)}`+(['HCP','OMEGA'].includes(model.phase)?` · c/a ${model.ca_ratio_multiplier==null?'unconstrained':'×'+model.ca_ratio_multiplier.toFixed(4)} · `:' · ')+`overall cost ${(model.overall_scale_penalty??0).toFixed(3)} + c/a cost ${(model.ca_ratio_penalty??0).toFixed(3)}`;
 if(['auto_hcp_ac','auto_hcp_ratio'].includes(model.scale_mode)&&['HCP','OMEGA'].includes(model.phase))return `prediction scale a* ×${a.toFixed(4)}, c* ${c==null?'unconstrained':'×'+c.toFixed(4)}`;
 return `prediction scale ×${a.toFixed(4)}`;
}
function scalePercentages(model){
 if(model.independent_combination||model.coordinate_units==='relative'||model.scale_mode==='relative_geometry')return '—';
 const percent=value=>{if(value==null||!Number.isFinite(value)||value<=0)return 'unconstrained';const change=(value-1)*100;return (Math.abs(change)<.05?'0.0':(change>0?'+':'−')+Math.abs(change).toFixed(1))+'%'};
 // The stored scales move reciprocal predictions; the table describes real cells.
 const cellPercent=scale=>percent(Number.isFinite(scale)&&scale>0?1/scale:null);
 const a=model.scale_a??model.shared_scale;
 if(model.phase==='ORT')return [...'abc'].map((axis,i)=>axis+' '+cellPercent(model.axis_observable?.[i]===false?null:model['scale_'+axis]??model.shared_scale)).join(' / ');
 if(!['HCP','OMEGA'].includes(model.phase))return `a ${cellPercent(a)}`;
 const c=model.scale_c??(['auto_hcp_ac','auto_hcp_ratio'].includes(model.scale_mode)?null:a);
 return `a ${cellPercent(a)} / c ${cellPercent(c)}`+(model.scale_mode==='auto_hcp_ratio'?` / c/a ${percent(model.ca_ratio_multiplier)}`:'');
}
function predictionCounts(model){
 const total=model.predicted_nodes?.length??model.predicted_visible_band_node_count;
 const strong=model.matched_prediction_count??model.matched_profile_count;
 return `${strong}${model.peak_evidence?'+'+model.peak_evidence.weak_count+'w':''}/${total??'—'} ${doubleDiffractionCount(model.double_diffraction)}`;
}
function doubleDiffractionCount(report){return report&&report.status!=='unavailable'?`+${report.profile_count}DD`:'DD —'}
function doubleDiffractionCountHelp(report){
 return ' S+W/all counts strong/weak support at allowed prediction positions. DD is a separate count of additional detected profiles with candidate two-step paths, counted once per profile; it is not added to the prediction denominator, allowed coverage or acceptance screen.'+(report&&report.status!=='unavailable'?` ${report.profile_count} DD candidates${report.status==='partial'?' (partial search)':''}; geometric evidence, not proof of double diffraction.`:' DD has not been evaluated or has insufficient indexed directions.');
}
function coverageWithDD(model,peaks=result?.spectrum?.peaks){
 const report=model.double_diffraction;if(!report||report.status==='unavailable')return null;
 const allowed=new Set([...(report.allowed_profile_ids||[]),...(model.matches||[]).map(m=>m.profile_id)]);
 const extra=new Set((report.profile_ids||[]).filter(id=>!allowed.has(id)));
 if(!extra.size)return model.coverage;
 if(!peaks?.length)return null;
 const total=peaks.reduce((sum,p)=>sum+(p.weight??1),0);
 if(!(total>0))return null;
 return Math.min(1,model.coverage+peaks.reduce((sum,p)=>sum+(extra.has(p.profile_id)?p.weight??1:0),0)/total);
}
function coverageCounts(model){
 const inclusive=coverageWithDD(model);
 return `${(100*model.coverage).toFixed(0)}% | ${inclusive===null?'—':(100*inclusive).toFixed(0)+'%'}`;
}
function evidenceDescription(model){
 const e=model.peak_evidence;if(!e)return 'Original detected profiles / prediction positions.';
 const graded=e.missing_method==='detected-presence-weak-graded-v3'?` Assigned detected spots have no missing-site cost. Weak matches retain ${(e.weak_missing_equivalent_count??0).toFixed(2)} missing predictions before radial attenuation.`:e.missing_method==='graded-position-v2'?` Positional offsets retain ${(e.detected_missing_equivalent_count??0).toFixed(2)} missing predictions; weak matches retain ${(e.weak_missing_equivalent_count??0).toFixed(2)}, before radial attenuation.`:e.missing_method==='graded-weak-v1'&&e.weak_count?` Weak matches still contribute ${e.weak_missing_equivalent_count.toFixed(2)} missing predictions before radial attenuation.`:'';
 const allowance=model.position_matching?.scale_rule==='width-plus-relative-distortion-v1'?' Combines spot width with a 4% median-radius distortion allowance in quadrature, shared by all phases.':'';
 const position=e.distance_scale_nm_inv?` Positional credit falls continuously with offset (distance scale ${e.distance_scale_nm_inv.toFixed(3)} ${reciprocalUnit()}).${allowance}`:'';
 return `${e.detected_count} strong + ${e.weak_count} weak; ${e.unsupported_count} unsupported; ${e.unassessable_count} unchecked.${graded}${position} Search radius ${e.search_radius_nm_inv.toFixed(3)} ${reciprocalUnit()}; weak maxima do not count toward the initial screen.${e.half_weight_nm_inv?` Missing cost has half weight at ${e.half_weight_nm_inv} ${reciprocalUnit()}; weighted missing fraction ${(100*e.missing_factor).toFixed(1)}% (uniform ${(100*e.unweighted_missing_factor).toFixed(1)}%).`:''}`;
}
function rankDescription(m){return (m.scale_mode==='auto_hcp_ratio'&&m.phase!=='ORT'?`Scale cost: overall ${(m.overall_scale_penalty??0).toFixed(3)} + c/a ${(m.ca_ratio_penalty??0).toFixed(3)}. `:'')+`Position ${(m.position_score??m.score).toFixed(3)} + weak ${(m.weak_peak_bonus??0).toFixed(3)}${m.brightness_grouping?' + brightness '+(m.brightness_bonus??0).toFixed(3):''}${m.double_diffraction_weight?' + DD '+(m.double_diffraction_bonus??0).toFixed(3):''} − scale ${(m.scale_penalty??0).toFixed(3)} − missing ${(m.missing_peak_penalty??0).toFixed(3)} − extra patterns ${(m.additional_pattern_penalty??0).toFixed(3)} = rank ${m.score.toFixed(3)}`+(m.related_pattern&&m.additional_pattern_basis==='related_phase_family'?' The parent-linked ω variants share one addition cost; each variant still requires its own observed support.':'')}
function compareRank(a,b){
 if(!a)return b?1:0;
 if(!b)return -1;
 return b.score-a.score||b.coverage-a.coverage;
}
function candidateName(m,data=result,linked=null){return candidateLabelParts(m,data,linked).map(p=>p.text).join('')}
function candidateLabelParts(m,data=result,linked=null,rotations=false){
 const join=parts=>parts.flatMap((part,i)=>i?[{text:' + '},part]:[part]);
 if(m.related_pattern||linked){
  const model=linked||data?.beta_omega,fit=model?.fit||m,zone=model?.parent?.zone_3index||fit.zone_3index;
  const parent={text:phaseLabel('BCC')+(zone?' '+indexLabel(zone):''),color:phaseColors.BCC,colorTarget:'phase:BCC'};
  const variants=model?.components?betaOmegaComponents(model).filter(c=>c.active&&c.id!=='beta'):(fit.component_ids||[]).filter(id=>id!=='beta').map(id=>({id}));
  if(!variants.length)return fit.component_ids||model?.components?[parent]:join([parent,{text:'ω',color:phaseColors.OMEGA,colorTarget:'phase:OMEGA'}]);
  if($('omega-color-by').value==='phase')return join([parent,{text:(variants.length>1?variants.length+'×':'')+'ω',color:phaseColors.OMEGA,colorTarget:'phase:OMEGA'}]);
  return join([parent,...variants.map((c,i)=>({text:omegaVariantLabel(i+1),color:betaOmegaComponentColor(c,model),colorTarget:betaOmegaColorTarget(c)}))]);
 }
 if(m.independent_combination){
  const components=data?combinedFitComponents(data):[],used=new Set();
  const parts=m.phase.split('+').map((phase,i)=>{
   const zone=m.component_zones[i],rotation=m.component_rotations_deg?.[i];
   const component=[...components,...(data?.models||[])].find(c=>!used.has(c)&&c.phase===phase&&JSON.stringify(c.zone_3index)===JSON.stringify(zone)&&(!Number.isFinite(rotation)||Math.abs(c.rotation_deg-rotation)<1e-6));
   if(component)used.add(component);
   const style=component?independentFitStyle(component,data):{color:phaseColors[phase],colorTarget:'phase:'+phase};
   return {text:`${phaseLabel(phase)} ${zoneLabel({phase,zone_3index:zone})}`+(rotations&&Number.isFinite(rotation)?' · '+fitRotationLabel(rotation):''),...style};
  });
  // A repeated phase can be abbreviated only when its orientations share a colour.
  if($('omega-color-by').value==='phase'&&new Set(parts.map(p=>p.text)).size===1)return [{...parts[0],text:parts.length+' × '+parts[0].text}];
  return join(parts);
 }
 return [{text:`${phaseLabel(m.phase)} ${zoneLabel(m)}`,...independentFitStyle(m,data)}];
}
function renderCandidateLabel(host,m,{data=result,linked=null,suffix='',rotations=false}={}){
 host.replaceChildren();
 for(const [i,part] of candidateLabelParts(m,data,linked,rotations).entries()){
  const span=document.createElement('span');span.textContent=part.text+(i===0?suffix:'');
  span.className=part.color?'fit-label-part':'fit-label-separator';
  if(part.color)span.style.color=part.color;
  if(part.colorTarget)span.dataset.fitColorTarget=part.colorTarget;
  host.append(span);
 }
 if(typeof CrystalViewer!=='undefined')CrystalViewer.addButton(host,m,{data,linked});
}
function combinedFitComponents(data){return (data.classification?.combined_fit_components||[data.classification?.primary_model,data.classification?.secondary_model]).filter(Boolean)}
function combinedFitSelected(data){
 const c=data.classification,fit=c?.combined_fit;
 // Older results compared a union without exporting its selected flag.
 return c?.combined_fit_selected??Boolean(!data.beta_omega?.selected&&fit?.valid&&fit.score>(c.primary_model?.score??-Infinity));
}
function evidenceModels(data){return [...data.models,...(data.beta_omega?.fit?[data.beta_omega.fit]:[]),...(data.classification?.combined_fit?[data.classification.combined_fit]:[])]}
function brightnessDescription(m){
 const b=m.brightness_grouping;if(!b)return 'No integrated intensity evidence';
 const states={supported:'Supports phase grouping',single_phase:'One phase; neutral',no_grouping_gain:'No gain after complexity cost',insufficient_intensity:'Too few reliable intensities',insufficient_group_support:'Too little independent group support',fit_unavailable:'Intensity fit unavailable'};
 return (m.brightness_grouping_weight===0?'Off · ':'')+(states[b.status]||b.status);
}
function renderBrightnessEvidence(data){
 const seen=new Set(),models=evidenceModels(data).filter(m=>m.brightness_grouping).sort(compareRank).filter(m=>{
  if(m.related_pattern)return true;
  if(m.independent_combination)return true;
  if(seen.has(m.phase))return false;seen.add(m.phase);return true;
 }),container=$('brightness-table');container.replaceChildren();
 $('brightness-details').hidden=!models.length;
 if($('brightness-details').hidden)return;
 const table=document.createElement('table'),head=document.createElement('thead'),header=document.createElement('tr'),body=document.createElement('tbody');
 for(const label of ['Candidate / zone','+ Brightness','Evidence','Relative levels','Profiles']){const th=document.createElement('th');th.textContent=label;header.append(th)}
 head.append(header);table.append(head,body);container.append(table);
 for(const m of models){
  const b=m.brightness_grouping,row=document.createElement('tr');
  const groups=b.groups.map(g=>`${phaseLabel(g.phase)} ${g.relative_level.toFixed(2)}`).join(' / ')||'—';
  const ids=b.groups.map(g=>`${phaseLabel(g.phase)}: ${g.profile_ids.join(', ')}`).join(' · ')||b.reliable_profile_ids.join(', ')||'—';
  const values=[candidateName(m,data),(m.brightness_bonus??0).toFixed(3),brightnessDescription(m),groups,ids];
  for(const [i,value]of values.entries()){
   const td=document.createElement('td');td.textContent=value;
   if(i===0)renderCandidateLabel(td,m,{data});
   if(i===1){td.title=rankDescription(m);td.tabIndex=0}
   if(i===2){td.title=`${b.reliable_profile_ids.length} reliable matched / ${b.available_profiles} available profiles. `+(b.baseline_loss!=null?`One-level loss ${b.baseline_loss.toFixed(3)}; phase-level loss ${b.grouped_loss.toFixed(3)}; complexity cost ${b.complexity_cost.toFixed(3)}. Bounded support ${(100*b.factor).toFixed(1)}% × strength ${(m.brightness_grouping_weight??0).toFixed(2)}.`:'Geometry establishes groups before intensity is compared.');td.tabIndex=0}
   if(i===4&&b.shared_profile_ids.length)td.textContent+=` · shared: ${b.shared_profile_ids.join(', ')} (counted once)`;
   row.append(td);
  }
  body.append(row);
 }
}
const COVERAGE_HELP='Weighted share of original detected peak profiles assigned to this fit. Coverage counts assignments; rank discounts larger positional offsets. FFT weights use radial-background enrichment; direct spots use compressed, background-subtracted integrated intensity, with local contrast retained for unreliable measurements. Weights are capped at 1–6. Extra weak maxima are excluded. Not an intensity fraction or phase probability.';
function renderEvidence(data){
 renderBrightnessEvidence(data);
 const container=$('evidence-table');container.replaceChildren();$('evidence-details').hidden=!data.models.some(m=>m.peak_evidence);
 const table=document.createElement('table'),header=document.createElement('tr'),head=document.createElement('thead'),body=document.createElement('tbody');
 for(const label of ['Candidate / zone','Strong','Weak','No peak','Unchecked','+ Weak','− Missing']){const th=document.createElement('th');th.textContent=label;header.append(th)}
 head.append(header);table.append(head,body);container.append(table);
 for(const m of evidenceModels(data).sort(compareRank)){
  const e=m.peak_evidence;if(!e)continue;const row=document.createElement('tr');row.title=rankDescription(m)+' · '+evidenceDescription(m);
  for(const [i,value] of [candidateName(m,data),e.detected_count,e.weak_count,e.unsupported_count,e.unassessable_count,m.weak_peak_bonus.toFixed(3),m.missing_peak_penalty.toFixed(3)].entries()){const td=document.createElement('td');td.textContent=value;if(i===0)renderCandidateLabel(td,m,{data});row.append(td)}
  body.append(row);
 }
}
function screenReasons(m){
 if(m.valid)return [];
 const reasons=[];
 if(m.matched_profile_count<4)reasons.push(`${m.matched_profile_count}/4 strong profiles`);
 if(m.nonparallel_spread_sine<=.5)reasons.push('limited directions');
 if(m.coverage<=.30)reasons.push('peak coverage ≤ 30%');
 if((m.position_score??m.score)<=.20)reasons.push('position ≤ 0.20');
 if(m.score<=.20)reasons.push('rank ≤ 0.20');
 return reasons;
}
function screenLabel(m){return m.valid?'Pass':'Below\n'+(screenReasons(m)[0]||'fit screen').replace(' strong profiles',' strong').replace('peak coverage','coverage')}
function bestModel(data,phase){return data.models.find(m=>m.phase===phase&&m.valid)??data.models.find(m=>m.phase===phase)}
function overlayModels(data,choice,{vectors=false,phases=null}={}){
 if(choice==='passing'){
  const seen=new Set(),models=[...data.models.filter(m=>m.valid),...(data.classification?.combined_fit?.valid?combinedFitComponents(data):[])]
   .filter(m=>(phases||enabledPhases).includes(m.phase)).sort(compareRank).filter(m=>{
    const key=JSON.stringify([m.phase,m.predicted_nodes??[m.zone_3index,m.rotation_deg,m.shared_scale]]);
    if(seen.has(key))return false;seen.add(key);return true;
   });
  if(vectors&&(phases||enabledPhases).includes('BCC')&&(phases||enabledPhases).includes('OMEGA')&&data.beta_omega?.fit?.valid)models.push(...data.beta_omega.components.filter(c=>c.active&&c.vector_model).map(c=>c.vector_model));
  return models;
 }
 if(choice==='related')return vectors?(data.beta_omega?.components||[]).filter(c=>c.active&&c.vector_model).map(c=>c.vector_model):[];
 if(choice==='winner'||choice==='winner_any'){
  if(data.beta_omega?.selected&&(choice==='winner_any'||data.beta_omega.fit?.valid))return vectors?data.beta_omega.components.filter(c=>c.active&&c.vector_model).map(c=>c.vector_model):[];
  if(combinedFitSelected(data))return combinedFitComponents(data);
  return data.models.filter(model=>(phases||enabledPhases).includes(model.phase)&&(choice==='winner_any'||model.valid)).sort(compareRank).slice(0,1);
 }
 const selectedPhases=choice==='all'?PHASES:choice==='both'?['HCP','BCC']:PHASES.includes(choice)?[choice]:[];
 return selectedPhases.filter(phase=>(phases||enabledPhases).includes(phase)).map(phase=>bestModel(data,phase)).filter(Boolean);
}
function geometryFits(data){
 const p=data.periodicity||{};
 return [['primary_lattice','#df92ef','Primary geometry'],['secondary_lattice','#64d6bb','Secondary geometry']].flatMap(([key,color,name])=>{
  const model=p[key];
  // Older engines and saved results may retain a rejected copy of the primary.
  if(!model||(key==='secondary_lattice'&&(!p.primary_lattice?.valid||!model.valid)))return [];
  return [{key,model,color,name,geometry:true}];
 });
}
function geometryDescription(data){
 const p=data.periodicity||{};
 if(p.status==='multiple_periodic_patterns')return 'Geometry check: a substantial second periodic pattern is supported.';
 if(p.status==='predominantly_one_periodic_pattern')return 'Geometry check: one periodic pattern predominates.'+
  (geometryFits(data).some(f=>f.key==='secondary_lattice')?'':' No distinct secondary geometry detected.');
 return 'Geometry check: pattern count remains unresolved.';
}
// Shared column definitions keep both candidate tables aligned.
const FIT_COLUMNS=[["candidate","Candidate\nZone axis","Zone axes: HCP/ω use the selected 3-index [U V W] or 4-index [u v t w] notation; BCC/FCC/ORT use [u v w]. A bar means a negative index. The angle is the fitted in-plane rotation, also shown in Individual fit overlays."],["rank","Rank ↓","Rank = position + weak-peak bonus + brightness-grouping bonus + DD bonus − scale cost − missing-prediction cost − extra-pattern cost; heuristic rank, not probability; highest first"],["screen","Screen","Candidate acceptance screen; hover for all rejection reasons"],["peaks","Peaks\nS+W / all + DD","Strong + weak matches / allowed prediction positions, followed by additional double-diffraction candidate profiles. DD is separate from the prediction denominator and allowed coverage; weak maxima and DD do not count toward the four-profile screen."],["coverage","Coverage\nAllowed | +DD",COVERAGE_HELP+" The left percentage is allowed-reflection coverage; the right includes additional DD-candidate profiles using the same measured-peak weights. DD counts once per profile, is geometric evidence only, and does not change allowed coverage or the fit screen. A dash means the DD check or its weights are unavailable."],["rms","RMS\nnm⁻¹","Root-mean-square positional residual"],["position","Position","Position-weighted agreement minus chance-match allowance; before scale and peak-evidence adjustments"],["cost","Scale\ncost","Cost of automatic scale changes, subtracted from the position score"],["dimensions","Cell\nnm","Candidate model dimensions: cubic a; HCP/ω a/c; orthorhombic a/b/c. Unconstrained axes are not measurements."],["scale","Cell Δ\n%","Real-space cell change from reference: positive means larger, negative means smaller. Each axis uses 100 × (1 / reciprocal scale − 1). HCP/ω overall + c/a mode also shows the real c/a ratio change, with its sign unchanged. Unconstrained axes are not measurements."]];
function renderFitHeader(head, showToggle=false, relative=false){
 const row=document.createElement('tr');
 const columns=showToggle?[['show','Show','Toggle this overlay'],...FIT_COLUMNS]:FIT_COLUMNS;
 for(const [key,label,help]of columns){
  const cell=document.createElement('th');cell.scope='col';cell.className='col-'+key;cell.dataset.column=key;
  cell.textContent=key==='rms'&&relative?'RMS\nrel.':label;cell.title=help+(key==='coverage'?' Related combinations use the same measured-profile weights; component-only rows report unweighted assignment coverage.':key==='rank'?' Constrained combinations use the same score, with an additional-pattern cost.':'');
  if(key==='rank'){
   cell.setAttribute('aria-sort','descending');
   const helpHost=document.createElement('span'),button=document.createElement('button'),popup=document.createElement('span');
   helpHost.className='settings-help';button.type='button';button.className='settings-help-button';button.textContent='ⓘ';button.setAttribute('aria-label','About fit rank');
   popup.className='settings-help-popup';popup.setAttribute('role','tooltip');
   popup.textContent=help+'. All candidates use the same measured-peak weights and evidence checks. Shared predictions count once in a combined fit. Scores are not phase probabilities.';
   helpHost.append(button,popup);cell.append(helpHost);cell.title='';
  }
  row.append(cell);
 }
 head.replaceChildren(row);
}
function appendFitCells(row,m,{name,geometry=false,rotation=true,data=result,linked=null}){
 const values={
  candidate:name+(m&&rotation&&fitRotationLabel(m.rotation_deg)?`\n${fitRotationLabel(m.rotation_deg)}`:''),
  rank:m?m.score.toFixed(3):'—',
  screen:m?(geometry?(m.valid?'Pass':'Below'):screenLabel(m)):'No fit',
  peaks:m?(geometry?m.matched_profile_count+' peaks':predictionCounts(m)):'—',
  coverage:m?(geometry?`${(100*m.coverage).toFixed(0)}%`:coverageCounts(m)):'—',
  rms:m?m.rms_nm_inv.toFixed(3):'—',
  position:m&&!geometry?(m.position_score??m.score).toFixed(3):'—',
  cost:m&&!geometry?(m.scale_penalty??0).toFixed(3):'—',
  dimensions:m&&!geometry?fittedDimensions(m).replaceAll(' / ','\n'):'—',
  scale:m&&!geometry?scalePercentages(m).replaceAll(' / ','\n'):'—'
 };
 for(const [key,label,help]of FIT_COLUMNS){
  const cell=document.createElement('td');cell.className='col-'+key;cell.dataset.column=key;cell.dataset.label=label.replaceAll('\n',' ');
  cell.textContent=values[key];cell.title=help;
  if(m){
   if(key==='candidate')cell.className+=' '+(geometry?'geometry-fit':new Set(m.phase.split('+')).size===1?m.phase.split('+')[0].toLowerCase():m.phase.toLowerCase());
   if(key==='candidate'&&!geometry)renderCandidateLabel(cell,m,{data,linked,rotations:rotation,suffix:rotation&&fitRotationLabel(m.rotation_deg)?'\n'+fitRotationLabel(m.rotation_deg):''});
   if(key==='candidate'&&m.independent_combination)cell.title=m.phase.split('+').map((phase,i)=>`${phaseLabel(phase)} ${zoneLabel({phase,zone_3index:m.component_zones[i]})}${Number.isFinite(m.component_rotations_deg?.[i])?' · '+fitRotationLabel(m.component_rotations_deg[i]):''}`).join(' + ')+'. Joint score; components are available in Individual fit overlays.';
   if(key==='cost'&&m.scale_mode==='auto_hcp_ratio')cell.title=scaleDetails(m);
   if(key==='rank')cell.title=geometry?'Geometry-only score':rankDescription(m);
   if(key==='peaks')cell.title=geometry?'Profiles matched by a freely fitted reciprocal grid':evidenceDescription(m)+doubleDiffractionCountHelp(m.double_diffraction);
   if(key==='screen')cell.title=m.valid?'Passes the screen':geometry?'Below threshold':screenReasons(m).join('; ');
   if(!geometry&&(key==='dimensions'||key==='scale'))cell.title=scaleDetails(m)+(key==='scale'?' · '+help:'');
  }
  row.append(cell);
 }
}
renderFitHeader($('model-head'));
function renderModels(data){
 renderFitHeader($('model-head'),false,data.spectrum.coordinate_units==='relative');
 $('model-head').closest('table').classList.toggle('linked-only',false);
 $('models').replaceChildren();
 const linked=data.beta_omega;
 const ranked=analysisPhases(data.settings).map(phase=>({phase,m:bestModel(data,phase)}));
 if(linked?.fit)ranked.push({phase:'BCC + ω',m:linked.fit,linked:true});
 if(data.classification?.combined_fit)ranked.push({phase:data.classification.combined_fit.phase,m:data.classification.combined_fit});
 ranked.sort((a,b)=>compareRank(a.m,b.m));
 for(const item of ranked){
  const row=document.createElement('tr');
  if(item.linked)appendBetaOmegaFitCells(row,linked,null,data);
  else appendFitCells(row,item.m,{name:item.m?candidateName(item.m,data):phaseLabel(item.phase),data});
  $('models').append(row);
 }
 $('models').closest('.candidate-table').hidden=!$('models').children.length;
}
function renderMeasuredPeaks(data){
 const direct=data.image_kind==='diffraction',s=data.spectrum,hasIntegrated=direct||Boolean(s.photometry)||s.peaks.some(p=>Object.hasOwn(p,'integrated_intensity'));
 const radiusHelp=direct?'Half the estimated FWHM of the observation with greatest local contrast. Manual additions use a smoothing-based size estimate.':'Equivalent radius of the detected above-threshold FFT component; threshold-dependent, not a fitted FWHM.';
 const intensityHelp=direct?'Image value at the detected centre of the observation with greatest local contrast. Not integrated or background-subtracted.':'FFT power at the detected component maximum, before display contrast adjustments; arbitrary units.';
 const integratedHelp='Background-subtracted sum over each measured spot aperture, in '+(direct?'image signal × pixels':'native FFT power × bins')+'. Opposite spots are measured separately and averaged, using reliable measurements where available. Overlap and incomplete apertures are flagged; missing signal is not extrapolated. Profile IDs number integrated signal from brightest to faintest.';
 const weightHelp='Direct diffraction: 3 × square root of integrated intensity / median reliable intensity, limited to 1–6. Unreliable measurements retain the local-contrast weight. This controls matching influence, not a phase fraction or probability.';
 $('peak-radius-heading').title=radiusHelp;$('peak-intensity-heading').title=intensityHelp;
 $('peak-intensity-heading').textContent=direct?'Centre value':'Peak FFT power'+(hasIntegrated?'':' ↓');
 $('peak-intensity-heading').setAttribute('aria-sort',hasIntegrated?'none':'descending');
 $('peak-integrated-heading').hidden=!hasIntegrated;$('peak-integrated-heading').title=integratedHelp;
 $('peak-integrated-heading').setAttribute('aria-sort','descending');
 $('peak-weight-heading').title=direct?weightHelp:'FFT fitting weight uses radial-background enrichment, limited to 1–6; brightness grouping uses integrated power separately.';
 $('peaks').replaceChildren();
 const key=hasIntegrated?'integrated_intensity':'intensity';
 const orderedPeaks=[...s.peaks].sort((a,b)=>{
  const ai=Number.isFinite(a[key])?a[key]:-Infinity,bi=Number.isFinite(b[key])?b[key]:-Infinity;
  return ai===bi?a.profile_id-b.profile_id:bi-ai;
 });
 for(const p of orderedPeaks){
  const radius=p.radius_nm_inv??(Number.isFinite(p.equivalent_profile_diameter_nm_inv)?p.equivalent_profile_diameter_nm_inv/2:null);
  const intensity=Number.isFinite(p.intensity)?p.intensity.toExponential(3):'—';
  const flags=[...new Set((p.spot_measurements||[]).flatMap(m=>m.flags||[]))];
  const integrated=Number.isFinite(p.integrated_intensity)?p.integrated_intensity.toExponential(3)+(flags.length?' *':''):'—';
  const tr=document.createElement('tr');
  const values=[p.profile_id,p.g_nm_inv.toFixed(3),s.coordinate_units==='relative'?'—':(1/p.g_nm_inv).toFixed(4),p.qx.toFixed(3),p.qy.toFixed(3),Number.isFinite(radius)?radius.toFixed(3):'—',intensity,integrated,Number.isFinite(p.weight)?p.weight.toFixed(2):'—'];
  for(const [i,v] of values.entries()){
   const td=document.createElement('td');td.textContent=v;
   if(i===5)td.title=radiusHelp+(p.radius_estimated_from_smoothing?' Estimated from smoothing.':'');
   if(i===6)td.title=intensityHelp;
   if(i===7){td.hidden=!hasIntegrated;td.title=integratedHelp+(flags.length?' Measurement flags: '+flags.map(f=>f.replaceAll('_',' ')).join(', ')+'.':'');if(flags.length)td.tabIndex=0}
   if(i===8)td.title=direct?weightHelp+' This profile uses '+(p.weight_source||'local_contrast').replaceAll('_',' ')+'.':'FFT weight uses log radial enrichment, limited to 1–6.';
   tr.append(td);
  }
  $('peaks').append(tr);
 }
 $('peak-measurement-note').textContent=(s.profile_numbering==='integrated_intensity_descending'?'Peak 1 is brightest; IDs rank integrated signal and match the plot and fit assignments. ':hasIntegrated?'Sorted by integrated signal; recalculate to number peaks by brightness. ':'Sorted by peak FFT power; recalculate for integrated signal and brightness numbering. ')+(hasIntegrated?'* Measurement flags: hover or focus the value. — means unavailable. ':'')+'Opposite spots share one number.';
 $('peak-count').textContent=`(${s.peaks.length})`;
}
async function renderResult(data,version,body){const [raw,detector]=await Promise.all([decodeSpectrumImage(data.images),data.images.detector_signal16?decodeSpectrumImage({fft_log16:data.images.detector_signal16,fft_log_limits:data.images.detector_signal_limits}).then(raw=>({...raw,detector:true})):null]);if(version!==generation||body.file_id!==fileId)return;resetLiveRegionPreview();result=data;if(typeof refreshIfftSource==='function')refreshIfftSource();renderAutoStrength(data);if(data.images.crop)$('crop').src=data.images.crop;$('phase-label').textContent=labels[data.classification.label]||data.classification.label;$('phase-label').style.color=colors[data.classification.label]||'#ddd';$('timing').textContent=`${data.elapsed_ms.toFixed(0)} ms · `+(data.image_kind==='diffraction'?'direct detector spots':`ROI ${data.roi.x}, ${data.roi.y}`);$('pattern-label').textContent=patternExplanation(data);$('result-label-help').hidden=!['ambiguous','coexisting_candidates','multiple_orientations'].includes(data.classification.label);$('geometry-check').textContent=geometryDescription(data);renderModels(data);renderEvidence(data);$('result-detail').textContent=data.image_kind==='diffraction'?`${data.spectrum.observed_spot_count} observed spots · ${data.spectrum.peaks.length} independent profiles · detector sampling ${data.spectrum.df.toFixed(4)} ${reciprocalUnit()}/px. Only observed spots are marked; opposite spots count once.`:`${data.spectrum.peaks.length} independent peak profiles · FFT bins ${data.spectrum.df.toFixed(3)} nm⁻¹. Opposite spots represent the same profile.`;$('analysis-notes').hidden=!data.classification.flags.length;$('flags').replaceChildren();for(const f of data.classification.flags){const li=document.createElement('li');li.textContent=f;$('flags').append(li)}renderMeasuredPeaks(data);renderFitChoices(data);renderBetaOmega(data);result=data;if(data.image_kind==='diffraction')displayedDiffraction=data;fftRaw=raw;detectorRaw=detector;syncSignalToggle();if(!isDiffraction())cacheRegionPreview(previewKey(data.roi,data.settings),analysisPreview(data));drawFFT();if(isDiffraction()){drawDetector();renderTranslation()}document.querySelector('.previews').classList.remove('stale');spectrumResultArrived();$('save-region').disabled=version!==generation}
const MARKER_SHAPES=['circle','diamond','square','triangle','crosshair','open-crosshair','off'];
// Fraction of one animation cycle; the same value drives live CSS and GIF frames.
function markerMotionOffset(kind,phase){
 return kind==='prediction'?(phase==='HCP'?.25:phase==='BCC'?.75:.5):0;
}
function markerShape(x,y,mode,attrs={},r=7){
 const offset=markerMotionOffset(attrs['data-marker-kind'],attrs['data-marker-phase']);
 const style={class:'spectrum-marker',stroke:'#ffffff','stroke-width':1,fill:'none',
  'data-motion-offset':offset,'data-marker-shape':mode,'data-marker-radius':r,...attrs};
 if(mode==='off')return null;
 if(mode==='diamond')return el('path',{...style,d:`M${x} ${y-r}L${x+r} ${y}L${x} ${y+r}L${x-r} ${y}Z`});
 if(mode==='square')return el('rect',{...style,x:x-r,y:y-r,width:2*r,height:2*r});
 if(mode==='triangle'){const dx=r*Math.sqrt(3)/2;return el('path',{...style,d:`M${x} ${y-r}L${x+dx} ${y+r/2}L${x-dx} ${y+r/2}Z`})}
 if(mode==='open-crosshair')return el('path',{...style,'stroke-linecap':'butt',d:`M${x-r},${y}h${r/2}M${x+r/2},${y}h${r/2}M${x},${y-r}v${r/2}M${x},${y+r/2}v${r/2}`});
 if(mode==='crosshair')return el('path',{...style,d:`M${x-r},${y}h${2*r}M${x},${y-r}v${2*r}`});
 return el('circle',{...style,cx:x,cy:y,r});
}
function peakMarker(x,y,mode,attrs={}){
 return markerShape(x,y,mode,{'data-marker-kind':'measured',...attrs},mode==='open-crosshair'?8:mode==='circle'?3:4);
}
function peakNumberLabel(x,y,id,scale=1,attrs={},view=null){
 if(!(view?view.control('show-peak-numbers'):$('show-peak-numbers')).checked||id==null)return null;
 return el('text',{x:x+5*scale,y:y-5*scale,fill:'#ffffff','font-size':7*scale,stroke:'#05090e','stroke-width':1.8*scale,'paint-order':'stroke','data-profile-number':id,...attrs},String(id));
}
function syncPhaseMarkerControls(){
 const linked=relatedPhasesSelected();
 for(const phase of PHASES)$(phase.toLowerCase()+'-marker').closest('label').hidden=!(enabledPhases.includes(phase)||(linked&&['BCC','OMEGA'].includes(phase)));
 $('omega-color-by').closest('label').hidden=!enabledPhases.length;
}
// Independent orientations use stable internal colour slots in this result.
// Display names use crystallographic notation, without those slot numbers.
const fitVariantColors={};
function orientationColorKey(key){return /^(HCP|BCC|FCC|ORT|OMEGA):[1-9]\d*$/.test(key)}
function defaultOrientationColor(phase,index,colours=phaseColors){
 const base=colours[phase];if(index===1)return base;
 const [r,g,b]=[1,3,5].map(i=>parseInt(base.slice(i,i+2),16)/255),hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
 let h=d===0?0:hi===r?((g-b)/d)%6:hi===g?(b-r)/d+2:(r-g)/d+4;
 h=((h*60+(index-1)*137.508)%360+360)%360/60;
 const c=.48,x=c*(1-Math.abs(h%2-1)),m=.44;
 const rgb=h<1?[c,x,0]:h<2?[x,c,0]:h<3?[0,c,x]:h<4?[0,x,c]:h<5?[x,0,c]:[c,0,x];
 return '#'+rgb.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('');
}
function independentFitStyle(model,data=result,view=null){
 const control=view?.control||$,colours=view?.colours||phaseColors;
 const phase=model.phase,plain={name:phaseLabel(phase,data?.settings?.material),color:colours[phase],colorTarget:'phase:'+phase};
 if(control('omega-color-by').value==='phase')return plain;
 const candidates=(data?.models||[]).filter(m=>m.phase===phase).sort(compareRank);
 const index=candidates.findIndex(m=>m===model||(m.predicted_nodes&&model.predicted_nodes&&JSON.stringify(m.predicted_nodes)===JSON.stringify(model.predicted_nodes)));
 if(index<0)return plain;
 const key=phase+':'+(index+1);
 return {name:phaseLabel(phase,data?.settings?.material),color:(view?.fitColours||fitVariantColors)[key]||defaultOrientationColor(phase,index+1,colours),colorTarget:'orientation:'+key};
}
function vectorFitStyle(model,view=null){
 const data=view?.data||result,linked=data?.beta_omega,component=linked?.components.find(c=>c.vector_model===model);
 return component?{name:betaOmegaLabel(component.id,linked,data?.settings?.material),color:betaOmegaComponentColor(component,linked,view),colorTarget:betaOmegaColorTarget(component,view)}:independentFitStyle(model,data,view);
}
function weakMarker(x,y,id,view=null){
 const control=view?.control||$;
 const choice=control('weak-marker').value,mode=choice==='follow'?control('peak-marker').value:choice;
 const attrs={stroke:'#ffffff','stroke-width':1,opacity:.9,'data-marker-kind':'weak','data-weak-profile':id};
 if(choice==='follow')attrs['stroke-dasharray']='2 2';
 if(choice==='dot')return markerShape(x,y,'circle',{...attrs,fill:'#fff',stroke:'none'},1.5);
 return peakMarker(x,y,mode,attrs);
}
function rememberMarkerStyles(){
 const value={motion:$('marker-motion').value};
 for(const id of ['hcp-marker','bcc-marker','fcc-marker','ort-marker','omega-marker','omega-color-by','double-diffraction-marker','primary-geometry-marker','secondary-geometry-marker','weak-marker'])value[id]=$(id).value;
 writePreference('tem-marker-styles',value);
}
function applyMarkerAnimation(){const mode=$('marker-motion').value;document.body.classList.toggle('marker-pulse',mode==='pulse');document.body.classList.toggle('marker-bounce',mode==='bounce');document.body.classList.toggle('marker-wobble',mode==='wobble');document.body.classList.toggle('marker-rotate',mode==='rotate')}
function applyPhaseColors(redraw=true){
 for(const [phase,id,key,fallback]of [['HCP','hcp-color','hcp_compatible','blue'],['BCC','bcc-color','bcc_compatible','gold'],['FCC','fcc-color','fcc_compatible','pink'],['ORT','ort-color','ort_compatible','mint'],['OMEGA','omega-color','omega_compatible','purple']]){
  const choice=phaseColorChoices[phase]||fallback;
  const color=phaseColorValue(choice);$(id).style.color=$(id).value==='disabled'?'var(--muted)':color;
  phaseColors[phase]=color;colors[key]=color;document.documentElement.style.setProperty('--'+id,color);
 }
 if(typeof CrystalViewer!=='undefined')CrystalViewer.refreshColours?.();
 if(redraw){
  if(result)$('phase-label').style.color=colors[result.classification.label]||'#ddd';
  if(result)refreshBetaOmegaDisplay();
  drawGrid();drawFFT();
 }
}
async function decodeSpectrumImage(images){
 const img=new Image(),precise=Boolean(images.fft_log16);
 img.src=images.fft_log16||images.fft;await img.decode();
 const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
 const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
 const pixels=ctx.getImageData(0,0,img.width,img.height),maximum=precise?65535:255,histogram=new Uint32Array(maximum+1);
 for(let i=0;i<pixels.data.length;i+=4)histogram[precise?(pixels.data[i]<<8)|pixels.data[i+1]:pixels.data[i]]++;
 return {canvas,pixels,precise,histogram,maximum,limits:images.fft_log_limits||[0,1]};
}
function colourSpectrum(raw,imageKind,view=null){
 const control=view?.control||$;
 const {canvas,pixels,precise,histogram,maximum,limits}=raw,ctx=canvas.getContext('2d');
 const percentile=f=>{let sum=0;for(let i=0;i<=maximum;i++){sum+=histogram[i];if(sum>=(raw.sampleCount??canvas.width*canvas.height)*f)return i}return maximum};
 const lo=percentile(Number(control('contrast').value)/100),high=clamp(Number(control('fft-white').value)||99.8,91,100),hi=percentile(high/100);
 const linear=control('fft-curve').value==='linear'&&precise&&!raw.detector;
 const transform=code=>{if(!linear)return code;const intensity=Math.expm1(limits[0]+code/maximum*(limits[1]-limits[0]));return imageKind==='diffraction'?intensity:Math.sqrt(intensity)};
 const lowValue=transform(lo),span=Math.max(transform(hi)-lowValue,1e-12),lookup=new Uint8ClampedArray((maximum+1)*3),palette=SPECTRUM_PALETTES[control('palette').value]||MAGMA;
 for(let code=0;code<=maximum;code++){
  const v=Math.round(clamp((transform(code)-lowValue)/span,0,1)*255),rgb=palette[v];
  lookup.set(rgb,code*3);
 }
 const out=ctx.createImageData(canvas.width,canvas.height);
 for(let i=0;i<out.data.length;i+=4){if(raw.mask&&!raw.mask[i/4]){out.data.set([0,0,0,255],i);continue}const code=precise?(pixels.data[i]<<8)|pixels.data[i+1]:pixels.data[i];out.data[i]=lookup[code*3];out.data[i+1]=lookup[code*3+1];out.data[i+2]=lookup[code*3+2];out.data[i+3]=255}
 ctx.putImageData(out,0,0);return canvas.toDataURL();
}
function spectrumTicks(extent){
 const limit=Math.min(Math.abs(extent[0]),Math.abs(extent[1]));
 const step=limit<=5.5?2:limit<=12?5:10;
 const count=Math.floor(limit/step);
 return Array.from({length:count*2+1},(_,i)=>(i-count)*step);
}
function drawSpectrumAxes(extent,qp,data=result,view=null){
 const axes=view?.axes||$('fft-axes');axes.replaceChildren();
 if(view?view.processed:showDetectorSignal&&detectorRaw)axes.append(el('text',{x:0,y:-3,fill:'#aab9c8','font-size':7.5},processedSignalCaption(data)));
 for(const q of spectrumTicks(extent)){
  if(q>=extent[0]&&q<=extent[1]){
   const [x]=qp(q,0);
   axes.append(el('text',{x,y:437,fill:'#8c9eaf','font-size':10,'text-anchor':'middle'},q));
  }
  if(q>=extent[2]&&q<=extent[3]){
   const [,y]=qp(0,q);
   axes.append(el('text',{x:-7,y:y+3,fill:'#8c9eaf','font-size':10,'text-anchor':'end'},q));
  }
 }
 const [zero]=qp(0,0);
 axes.append(el('text',{x:clamp(zero+12,12,375),y:437,fill:'#8c9eaf','font-size':9,'data-axis-units':'true'},reciprocalUnit()));
}
function spectrumOverlaysVisible(){return $('show-spectrum-overlays').getAttribute('aria-pressed')!=='false'}
function syncSpectrumOverlays(){
 // An explicit SVG attribute survives enlarged/hover clones and PNG/GIF export.
 $('fft-overlay').setAttribute('display',spectrumOverlaysVisible()?'inline':'none');
 renderSpectrumLegend();syncFFTZoom();drawSnapOverlays();
 if(!$('spectrum-hover').hidden)showSpectrumHover();
}
function drawFittingBand(qp,view=null){
 const data=view?.data||result;
 const outer=(!view&&fittingLimitDrag)?currentFittingLimits().outer:(data.spectrum.g_max??data.settings.g_max??10);
 const inner=(!view&&fittingLimitDrag)?currentFittingLimits().inner:(data.spectrum.g_min??data.settings.g_min??data.settings.diffraction?.exclude_radius_nm_inv??3);
 const [cx,cy]=qp(0,0),rx=Math.abs(qp(outer,0)[0]-cx),ry=Math.abs(qp(0,outer)[1]-cy);
 const ix=Math.abs(qp(inner,0)[0]-cx),iy=Math.abs(qp(0,inner)[1]-cy);
 const group=el('svg',{x:0,y:0,width:420,height:420,viewBox:'0 0 420 420',overflow:'hidden','pointer-events':'none','data-fitting-band':`${inner}-${outer}`});
 const ellipse=`M${cx-rx} ${cy}a${rx} ${ry} 0 1 0 ${2*rx} 0a${rx} ${ry} 0 1 0 ${-2*rx} 0Z`;
 group.append(el('path',{d:'M0 0H420V420H0Z'+ellipse,fill:'#000','fill-opacity':.25,'fill-rule':'evenodd'}));
 group.append(el('ellipse',{cx,cy,rx:ix,ry:iy,fill:'#000','fill-opacity':.16}));
 for(const [r,xr,yr,description]of [[outer,rx,ry,'Outer fitting limit'],[inner,ix,iy,'Central exclusion']]){
  // Keep a handle available even when central exclusion is zero.
  const boundary=el('ellipse',{cx,cy,rx:xr,ry:yr,fill:'none',stroke:'#b3c2d0','stroke-width':.7,'stroke-dasharray':'3 3',opacity:.8});
  boundary.append(el('title',{},`${description}: ${r} ${reciprocalUnit()}. Shaded areas are excluded from fitting.`));group.append(boundary);
  const kind=r===outer?'outer':'inner',theta=(view?.fittingAngles||fittingHandleAngles)[kind],hx=cx+Math.cos(theta)*xr,hy=cy-Math.sin(theta)*yr;
  group.append(el('text',{x:clamp(hx,38,382),y:clamp(hy-10,10,410),fill:'#c2cfda','font-size':8,'text-anchor':'middle',stroke:'#05090e','stroke-width':2.5,'paint-order':'stroke'},`${r.toFixed(1)} ${reciprocalUnit()}`));
  if(!view)fittingLimitHandle(group,kind,hx,hy,6,Math.atan2(hy-cy,hx-cx)*180/Math.PI);
 }
 (view?.overlay||$('fft-overlay')).prepend(group);
}
// Diagnostic markers only: never add observations or change candidate scoring.
function drawForbiddenReflections(fits,qp,view=null){
 const control=view?.control||$;
 const host=view?document.createElement('div'):control('forbidden-list'),details=view?document.createElement('div'):control('forbidden-details');host.replaceChildren();
 const models=[...new Set(fits.filter(f=>!f.geometry).map(f=>f.model))];
 details.hidden=!models.length;
 for(const model of models){
  const report=model.forbidden_reflections,section=document.createElement('div');section.className='forbidden-fit';
  const heading=document.createElement('strong');heading.textContent=`${phaseLabel(model.phase,view?.data?.settings?.material)} ${zoneLabel(model)}`;heading.style.color=phaseColors[model.phase];section.append(heading);
  const status=document.createElement('p');
  if(!report)status.textContent='Reanalyse to check forbidden positions.';
  else if(report.status==='not_applicable')status.textContent='No absence rules for generic primitive orthorhombic.';
  else if(report.status==='unavailable')status.textContent='Not enough fitted directions to check forbidden positions.';
  else{
   status.textContent=`${report.profile_count} independent profile${report.profile_count===1?'':'s'} near forbidden positions${report.status==='partial'?' · partial check':''}.`;
   status.title=`${report.rule}. Search radius ${report.search_radius_nm_inv.toFixed(3)} nm⁻¹. Already matched allowed profiles are excluded. Not used in rank or acceptance.`;
   const rule=document.createElement('p');rule.textContent=report.rule;section.append(rule);
   const list=document.createElement('ul'),listed=new Set();
   for(const hit of report.hits){
    const plane=planeLabel(model,hit.hkl,1,control('hcp-notation').value),label=`${phaseLabel(model.phase,view?.data?.settings?.material)} ${plane} · profile ${hit.profile_id} · offset ${hit.residual_nm_inv.toFixed(3)} nm⁻¹`;
    // Conjugates are one profile; retain both actual observed positions on the image.
    if(!listed.has(hit.profile_id)){const row=document.createElement('li');row.textContent=label;list.append(row);listed.add(hit.profile_id)}
    if(!control('show-forbidden').checked||(control('double-diffraction-marker').value!=='off'&&model.double_diffraction?.hits.some(h=>h.profile_id===hit.profile_id&&Math.hypot(h.observed_q[0]-hit.observed_q[0],h.observed_q[1]-hit.observed_q[1])<1e-7)))continue;
    const[x,y]=qp(...hit.observed_q);if(x<0||x>420||y<0||y>420)continue;
    const shape=markerShape(x,y,'triangle',{stroke:'#ffbd69','stroke-width':1.4,fill:'none','data-marker-kind':'forbidden','data-marker-phase':model.phase},10);
    shape.removeAttribute('class');shape.append(el('title',{},`${label} · ${report.rule} · diagnostic only`));(view?.overlay||control('fft-overlay')).append(shape);
   }
   section.append(list);
  }
  section.append(status);host.append(section);
 }
}
function drawFitPredictions(fits,qp,overlay=$('fft-overlay'),view=null){
const control=view?.control||$;
const shownWeak=new Set(),positions=new Map();
for(const f of fits){
 const matched=new Set(f.model.matches.map(m=>m.node_index));
 for(const [nodeIndex,node] of f.model.predicted_nodes.entries()){
  const evidence=f.model.peak_evidence?.nodes.find(n=>n.node_index===nodeIndex);
  const supported=f.geometry||matched.has(nodeIndex),weak=evidence?.status==='weak';
  for(const sign of [1,-1]){
   const[x,y]=qp(sign*node.q[0],sign*node.q[1]);if(x<0||x>420||y<0||y>420)continue;
   const attrs={stroke:f.color,'stroke-width':1.2,fill:'none'};
   if(weak)attrs['stroke-dasharray']='5 3';else if(!f.model.valid)attrs['stroke-dasharray']='2 2';else if(!supported)attrs['stroke-dasharray']='1 3';
   if(evidence?.status==='unassessable')attrs.opacity=.35;
   const styleId=f.geometry?(f.model===(view?.data||result).periodicity.primary_lattice?'primary-geometry-marker':'secondary-geometry-marker'):(f.model.phase.toLowerCase()+'-marker');
   const shapeMode=control(styleId).value;
   const evidenceText=supported?'matched original detected profile':weak?`weak local maximum ${evidence.weak_id}, local contrast ${evidence.local_contrast.toFixed(1)}, offset ${evidence.offset_nm_inv.toFixed(3)} nm⁻¹`:evidence?.status==='unassessable'?'not reliably assessable':'no strong or qualifying weak maximum assigned';
   if(shapeMode!=='off'){
    const title=f.geometry?`${f.name||'Geometry'} ${indexLabel(node.coefficients_mn.map(n=>sign*n),'()')}`:`${f.name} ${planeLabel(f.model,node.hkl,sign,control('hcp-notation').value)} · ${f.model.valid?'passes screen':'below threshold'} · ${evidenceText}`;
    const entry={shapeMode,title,attrs:{...attrs,'data-marker-kind':'prediction','data-marker-phase':f.geometry?'geometry':f.model.phase,'data-marker-shape':shapeMode,'data-legend-label':f.geometry?f.name:f.name+' '+zoneLabel(f.model,control('hcp-notation').value),'data-legend-color-target':f.colorTarget||''}};
    if(f.geometry){const shape=markerShape(x,y,shapeMode,entry.attrs,7);shape.append(el('title',{},title));overlay.append(shape)}
    else{
     const match=f.model.matches.find(m=>m.node_index===nodeIndex),q=node.q.map(v=>v*sign);
     const polarity=match&&q[0]*match.observed_q[0]+q[1]*match.observed_q[1]>=0?1:-1;
     const key=match?'profile:'+match.profile_id+':'+polarity:'position:'+q.map(v=>Math.round(v*1e7)).join(',');
     if(!positions.has(key))positions.set(key,{x:0,y:0,entries:[]});
     const point=positions.get(key);point.x+=x;point.y+=y;point.entries.push(entry);
    }
   }
   if(weak){
    const observations=evidence.observed_spots?(sign===1?evidence.observed_spots:[]):[[sign*evidence.observed_q[0],sign*evidence.observed_q[1]]];
    for(const q of observations){
     const key=JSON.stringify([evidence.weak_id,...q]);if(shownWeak.has(key))continue;shownWeak.add(key);
     const [wx,wy]=qp(q[0],q[1]),mark=weakMarker(wx,wy,evidence.weak_id,view);
     if(mark){mark.append(el('title',{},'Weak detection · '+evidenceText));overlay.append(mark)}
    }
   }
  }
 }
}
 for(const {x,y,entries}of positions.values()){
  const px=x/entries.length,py=y/entries.length;
  if(entries.length>1){
   const symbol=sharedPredictionSymbols(px,py,entries,7);
   symbol.append(el('title',{},'Shared assigned spot or prediction: '+entries.map(e=>e.title).join(' / ')+'. Symbol centred on the mean fitted position; numerical fits are unchanged.'));
   overlay.append(symbol);
  }else{const entry=entries[0],shape=markerShape(px,py,entry.shapeMode,entry.attrs,7);shape.append(el('title',{},entry.title));overlay.append(shape)}
 }
}
function drawSpectrumContent(data,qp,view=null){
 const control=view?.control||$,target=view?.overlay||$('fft-overlay');
 if(!view||view.showBand!==false)drawFittingBand(qp,view);const overlay=control('overlay').value;const marker=control('peak-marker').value;if(marker!=='off'&&!betaOmegaOverlayActive(data,view))for(const p of data.spectrum.peaks){for(const q of (p.observed_spots||[[p.qx,p.qy],[-p.qx,-p.qy]])){const[x,y]=qp(q[0],q[1]);const manual=(p.manual_observed_spots||[]).some(m=>Math.hypot(m[0]-q[0],m[1]-q[1])<1e-8);const attrs={stroke:manual?'#ff8ac3':'#ffffff','stroke-width':1,fill:'none','data-measured-profile':p.profile_id,'data-manual-peak':manual?'true':'false'};const shape=peakMarker(x,y,marker,attrs);shape.append(el('title',{},`${manual?'Manual observation · ':''}Measured profile ${p.profile_id} · g ${p.g_nm_inv.toFixed(3)} ${reciprocalUnit()}`));target.append(shape);const label=peakNumberLabel(x,y,p.profile_id,1,{},view);if(label)target.append(label)}}const fits=[];
for(const model of overlayModels(data,overlay,{phases:view?.phases}))fits.push({model,...independentFitStyle(model,data,view),geometry:false});
if(overlay==='geometry')fits.push(...geometryFits(data));
if(overlay==='custom'){
 for(const key of (view?.chosenFits||chosenFits)){if(key.startsWith('phase-')){const m=data.models[Number(key.slice(6))];if(m)fits.push({model:m,...independentFitStyle(m,data,view),geometry:false})}else{const fit=geometryFits(data).find(f=>f.key===key);if(fit)fits.push(fit)}}
}
 drawFitPredictions(fits,qp,target,view);
 drawBetaOmega(data,qp,view);
 drawForbiddenReflections(fits,qp,view);
 drawDoubleDiffraction(fits,qp,view);
 drawReflectionVectors(qp,view);
 if(!view&&data.image_kind==='diffraction')drawDetectorExclusions(qp);
}
function drawFFT(){
 if(typeof syncCrystalViewerControl==='function')syncCrystalViewerControl();
 if(!peakEditing())hideSpectrumHover();
 if(!result){drawLiveSpectrumPreview();return}if(!fftRaw)return;
 $('fft-image').setAttribute('href',colourSpectrum(showDetectorSignal&&detectorRaw?detectorRaw:fftRaw,result.image_kind));$('contrast-value').textContent=$('contrast').value+'%';
 const ex=result.spectrum.extent,qp=(x,y)=>[(x-ex[0])/(ex[1]-ex[0])*420,(ex[3]-y)/(ex[3]-ex[2])*420];$('fft-overlay').replaceChildren();drawSpectrumAxes(ex,qp);drawSpectrumContent(result,qp);
 syncSpectrumOverlays();
}
// Read the rendered overlays so hidden marker types and unused evidence styles
// never acquire legend entries. Swatches stay still for easy comparison.
function renderSpectrumLegend(){
 const host=$('fft-legend'),overlay=$('fft-overlay');host.replaceChildren();
 const identities=new Map(),styles=new Map();
 const add=(map,key,label,shape,attrs={},help='',colorTarget='')=>{if(!map.has(key))map.set(key,{label,shape,attrs,help,colorTarget})};
 for(const node of overlay.querySelectorAll('[data-marker-kind]')){
  const kind=node.getAttribute('data-marker-kind'),shape=kind==='weak'&&Number(node.getAttribute('data-marker-radius'))<2?'dot':node.getAttribute('data-marker-shape');
  const stroke=node.getAttribute('stroke'),dash=node.getAttribute('stroke-dasharray');
  if(kind==='prediction'){
   const label=node.getAttribute('data-legend-label');
   const phase=node.getAttribute('data-marker-phase'),colorTarget=node.getAttribute('data-legend-color-target')||(PHASES.includes(phase)?'phase:'+phase:'');
   add(identities,colorTarget+'|'+label,label,shape,{stroke},'',colorTarget);
   const geometry=node.getAttribute('data-marker-phase')==='geometry';
   const labelStyle=node.getAttribute('data-parent-linked')==='true'?(dash?'Unmatched':'Matched'):dash==='5 3'?'Weak':dash==='2 2'?'Below screen':dash==='1 3'?'Unmatched':geometry?'Geometry':'Matched';
   add(styles,labelStyle,labelStyle,'line',{'stroke-dasharray':dash||''},dash==='5 3'?'A weak maximum is assigned. Long dashes take precedence whether the candidate passes or fails the screen.':dash==='1 3'?'Passing candidate, but no strong or qualifying weak peak is assigned at this position.':geometry?'Geometry-only fit; no crystal phase is assigned.':dash==='2 2'?'The displayed fit is below its acceptance screen.':'Strong detected peak assigned to a passing fit.');
   if(node.getAttribute('opacity')==='.35'||Number(node.getAttribute('opacity'))===.35)add(styles,'unchecked','Unchecked','line',{opacity:.35},'Faint predictions cannot be checked reliably; they are not evidence of a missing reflection.');
  }else if(kind==='assignment'){
   const label=node.getAttribute('data-legend-label');add(identities,label,label,shape,{stroke,fill:node.getAttribute('fill'),'stroke-dasharray':dash||''},'Numbers identify measured profiles in the assignment table. Shared observations do not identify a unique component.');
  }else if(kind==='double-diffraction'){
   add(identities,'double-diffraction','DD candidate',shape,{stroke:'#ffffff','stroke-dasharray':dash||''},'Double-diffraction candidate: observed peak reached by two allowed, observed reflections. Image markers retain phase/variant colours. Candidate geometry only; not used in fit ranking.');
  }else if(kind==='forbidden'){
   add(identities,'forbidden','Near forbidden position','triangle',{stroke},'Measured profile near a nominal absence of a displayed fit. Diagnostic only; not used in rank or phase acceptance.');
  }else{
   const manual=node.getAttribute('data-manual-peak')==='true';
   const label=kind==='weak'?'Weak peak':manual?'Manual peak':'Peak';
   add(identities,label,label,shape,{stroke,fill:node.getAttribute('fill')||'none','stroke-dasharray':dash||''},kind==='weak'?'Additional local maximum checked for a displayed fit; excluded from the initial strong-profile screen.':manual?'Manually added observation.':'Original detected observation. Opposite spots count as one profile.');
  }
 }
 const shared=overlay.querySelector('[data-shared-prediction]');
 if(shared)add(styles,'shared','Shared','shared',{},'Concentric shapes identify visible phases predicting the same position. Split colours identify variants within one phase. Shared spots do not establish a unique phase or variant.');
 for(const node of overlay.querySelectorAll('[data-reflection-vector]')){
  const phase=node.getAttribute('data-reflection-vector'),name=node.getAttribute('data-vector-name')||phase;
  add(identities,'vector-'+node.getAttribute('data-legend-color-target')+'|'+name,name,'arrow',{stroke:node.getAttribute('data-vector-colour')||phaseColors[phase]},'Reciprocal vectors: g in nm⁻¹ and d = 1/g in nm. These are not real-space unit-cell edges.');
 }
 if(overlay.querySelector('[data-vector-leader]'))add(styles,'leader','Label connector','line',{'stroke-dasharray':'2 2',opacity:.7},'Connects a displaced label to its vector endpoint.');
 if(overlay.querySelector('[data-exclusion-mask]'))add(styles,'mask','Excluded area','square',{stroke:'#f4b75e',fill:'#f4b75e','fill-opacity':.12},'User-defined exclusion rectangle.');
 const heading=document.createElement('strong');heading.textContent='Overlay key'+([...identities.values()].some(e=>e.colorTarget)?' · click a swatch to edit colour':'');host.append(heading);
 const entries=[...identities.values(),...styles.values()];
 if(entries.length){
  const row=document.createElement('div');row.className='spectrum-legend-row';
  for(const {label,shape,attrs,help,colorTarget} of entries){
   const item=document.createElement('span');item.className='spectrum-legend-item';if(help)item.title=help;
   const swatch=el('svg',{viewBox:'0 0 28 24',width:28,height:24,'aria-hidden':'true'});
   const base={stroke:'#dce6ef','stroke-width':1.5,fill:'none',...attrs};
   let mark;
   if(shape==='shared'){
    const segments=[...shared.querySelectorAll('[data-marker-kind="prediction"]')].map(n=>({shapeMode:n.getAttribute('data-marker-shape'),attrs:{stroke:n.getAttribute('stroke'),'data-marker-phase':n.getAttribute('data-marker-phase')}}));
    mark=sharedPredictionSymbols(14,12,segments,4.5,4,false);
   }else if(shape==='line'||shape==='arrow')mark=el('path',{...base,d:shape==='arrow'?'M3 19L24 5M16 5H24V13':'M2 12H26'});
   else {mark=markerShape(14,12,shape==='dot'?'circle':shape,base,shape==='dot'?2:7);mark.removeAttribute('class')}
   swatch.append(mark);
   if(colorTarget){
    const editor=document.createElement('label');editor.className='spectrum-colour-swatch';
    const input=document.createElement('input');input.type='color';input.value=attrs.stroke;input.dataset.legendColorTarget=colorTarget;
    const name=colorTarget==='phase:OMEGA'?'ω phase (all variants)':label.replace(/^DD candidate · /,'');
    input.setAttribute('aria-label',`Colour for ${name}`);editor.title=`Edit ${name} colour`;
    editor.append(swatch,input);item.append(editor);
   }else item.append(swatch);
   item.append(document.createTextNode(label));row.append(item);
  }
  host.append(row);
 }
 host.hidden=!spectrumOverlaysVisible()||(!identities.size&&!styles.size);
 syncSpectrumLegendZoom();
}
function syncSpectrumLegendZoom(){
 const source=$('fft-legend'),target=$('fft-zoom-legend');
 target.hidden=source.hidden;target.replaceChildren(...[...source.childNodes].map(n=>n.cloneNode(true)));
}
function editLegendColor(event){
 const target=event.target.dataset.legendColorTarget,color=event.target.value;
 if(!target||!isHexColor(color))return;
 const [kind,...parts]=target.split(':'),id=parts.join(':');
 if(kind==='variant'&&Object.hasOwn(omegaVariantColors,id)){
  omegaVariantColors[id]=color;writePreference('tem-omega-variant-colors',omegaVariantColors);
  refreshBetaOmegaDisplay();drawFFT();
 }else if(kind==='orientation'&&orientationColorKey(id)){
  fitVariantColors[id]=color;writePreference('tem-fit-variant-colors',fitVariantColors);
  refreshBetaOmegaDisplay();drawFFT();
 }else if(kind==='phase'&&PHASES.includes(id)){
  phaseColorChoices[id]=color;syncCustomPhaseColor(id);
  $(id.toLowerCase()+'-color').value=enabledPhases.includes(id)?color:'disabled';
  writePreference('tem-phase-colors',phaseColorChoices);applyPhaseColors();
 }
}
function renderFitChoices(data,preserve=false){
 const components=combinedFitComponents(data),independent=data.models.map((m,i)=>({m,key:'phase-'+i}));
 const componentEntries=components.map(c=>independent.find(({m})=>m.phase===c.phase&&JSON.stringify(m.predicted_nodes)===JSON.stringify(c.predicted_nodes))).filter(Boolean);
 const componentKeys=new Set(data.classification?.combined_fit?componentEntries.map(({key})=>key):[]);
 if(!preserve){
  chosenFits=new Set(betaOmegaOverlayActive(data)?(data.beta_omega?.components||[]).filter(c=>c.active&&($('overlay').value==='passing'||!betaOmegaHidden.has(c.id))).map(c=>'linked-'+c.id):[]);
  if(['winner','winner_any'].includes($('overlay').value)&&combinedFitSelected(data))for(const key of componentKeys)chosenFits.add(key);
  if($('overlay').value==='passing'){
   for(const {m,key}of independent)if(enabledPhases.includes(m.phase)&&(m.valid||(data.classification?.combined_fit?.valid&&componentKeys.has(key))))chosenFits.add(key);
  }
 }
 $('fit-list').replaceChildren();
 const table=document.createElement('table');table.className='model-table fit-table';
 table.classList.toggle('linked-only',Boolean(data.beta_omega?.combined&&!data.models.length&&!geometryFits(data).length));
 const head=document.createElement('thead'),body=document.createElement('tbody');
 renderFitHeader(head,true,data.spectrum.coordinate_units==='relative');table.append(head,body);$('fit-list').append(table);
 const change=()=>{$('overlay').value='custom';renderFitChoices(data,true);drawFFT()};
 const toggle=(row,key,name,keys=[key],disabled=false)=>{
  const cell=document.createElement('td'),box=document.createElement('input');
  cell.className='col-show';cell.dataset.column='show';box.type='checkbox';box.dataset.fit=key;box.setAttribute('aria-label','Overlay '+name);
  box.disabled=disabled;box.checked=keys.length>0&&keys.every(k=>chosenFits.has(k));box.indeterminate=!box.checked&&keys.some(k=>chosenFits.has(k));
  box.addEventListener('change',()=>{for(const k of keys){box.checked?chosenFits.add(k):chosenFits.delete(k);if(k.startsWith('linked-'))box.checked?betaOmegaHidden.delete(k.slice(7)):betaOmegaHidden.add(k.slice(7))}change()});
  cell.append(box);row.append(cell);
 };
 const add=(key,m,name,{geometry=false,group=null,target=body}={})=>{
  const row=document.createElement('tr');
  if(group){row.className='fit-component';row.dataset.fitGroup=group;}
  const style=geometry?null:independentFitStyle(m,data);if(style)name=style.name+' '+zoneLabel(m);
  toggle(row,key,name);appendFitCells(row,m,{name,geometry,rotation:!geometry,data});
  if(style)[...row.children].find(c=>c.dataset.column==='candidate').style.color=style.color;
  if(group){const cell=[...row.children].find(c=>c.dataset.column==='candidate');cell.title='Component of the combined fit above. Independently fitted orientation; the displayed rank and screen apply to this component alone.';}
  target.append(row);
 };
 // Every independent candidate keeps its own ranked row. Indented component
 // references share the same overlay keys, so either checkbox stays in sync.
 const entries=[...independent];
 if(data.classification?.combined_fit)entries.push({kind:'independent',m:data.classification.combined_fit});
 if(data.beta_omega?.combined)entries.push({kind:'related',m:data.beta_omega.fit||data.beta_omega.combined});
 entries.sort((a,b)=>compareRank(a.m,b.m));
 for(const entry of entries){
  if(!entry.kind){add(entry.key,entry.m,`${entry.m.phase} ${zoneLabel(entry.m)}`);continue;}
  const row=document.createElement('tr');row.className='fit-combination';row.dataset.fitGroup=entry.kind;
  if(entry.kind==='related'){
   const model=data.beta_omega,active=betaOmegaComponents(model).filter(c=>c.active);
   toggle(row,'related-combined',candidateName(model.fit||{},data,model),active.map(c=>'linked-'+c.id));
   appendBetaOmegaFitCells(row,model,null,data);body.append(row);
   for(const component of active){
    const child=document.createElement('tr');child.className='fit-component';child.dataset.fitGroup='related';
    toggle(child,'linked-'+component.id,betaOmegaLabel(component.id,model));appendBetaOmegaFitCells(child,model,component,data);body.append(child);
   }
  }else{
   toggle(row,'independent-combined',candidateName(entry.m,data),[...componentKeys],componentKeys.size!==components.length);
   appendFitCells(row,entry.m,{name:candidateName(entry.m,data),data});body.append(row);
   componentEntries.sort((a,b)=>compareRank(a.m,b.m)).forEach(({key,m})=>add(key,m,`${m.phase} ${zoneLabel(m)}`,{group:'independent'}));
  }
 }
 const geometryEntries=geometryFits(data);
 if(geometryEntries.length){
  const geometryBody=document.createElement('tbody'),heading=document.createElement('tr'),cell=document.createElement('td');
  heading.className='fit-section';cell.colSpan=FIT_COLUMNS.length+1;cell.textContent='Geometry-only checks · separate score';heading.append(cell);geometryBody.append(heading);table.append(geometryBody);
  geometryEntries.sort((a,b)=>compareRank(a.model,b.model)).forEach(({key,name,model})=>add(key,model,name,{geometry:true,target:geometryBody}));
 }
 if(!body.children.length&&!geometryEntries.length)$('fit-list').textContent='No retained candidate fits in this region.';
}

function processedSignalCaption(data){
 return data.image_kind==='diffraction'?'Processed diffraction · radial background removed · display only':
  `Processed detector signal · cutoff ${data.spectrum.profile_threshold.toFixed(3)} · minimum strength ${data.spectrum.minimum_peak_enrichment.toFixed(3)}`;
}
function syncSignalToggle(){
 const direct=isDiffraction(),active=showDetectorSignal&&Boolean(detectorRaw);
 $('fft-signal-toggle').hidden=false;
 $('fft-signal-toggle').setAttribute('aria-label',direct?'Diffraction image signal':'FFT image signal');
 $('show-original-fft').textContent=direct?'Raw':'Raw FFT';
 $('show-original-fft').title=direct?'Show the recorded detector intensity with the chosen brightness and colour settings':'Show the original FFT power with the chosen brightness and colour settings';
 $('show-detector-signal').title=direct?(config?.diffraction_processed_view?'Show smoothed log intensity with the radial background removed. Display only; native peak detection and fitting are unchanged.':'Restart TEM Workbench to enable the processed diffraction view.'):'Show the background-subtracted, smoothed signal used to detect strong profiles; display only';
 $('show-original-fft').setAttribute('aria-pressed',String(!active));
 $('show-detector-signal').setAttribute('aria-pressed',String(active));
 $('show-detector-signal').disabled=!detectorRaw;
 $('spectrum-title').textContent=active?'Processed':direct?'Diffraction space':'FFT space';
 $('fft-zoom-title').textContent=direct?(active?'Processed diffraction':'Diffraction space'):active?'Processed FFT detector signal':'FFT space';
 $('fft-curve').disabled=active||!config?.fft_log16;
 $('fft-curve').querySelector('option[value="log"]').textContent=active?(direct?'Processed intensity':'Detector response'):direct?'Log intensity':'Log power';
 $('fft-curve').querySelector('option[value="linear"]').textContent=active?(direct?'Processed intensity':'Detector response'):direct?'Linear intensity':'Linear amplitude';
}
for(const [id,active]of [['show-original-fft',false],['show-detector-signal',true]])$(id).onclick=()=>{
 showDetectorSignal=active;syncSignalToggle();drawFFT();
};
$('show-spectrum-overlays').setAttribute('aria-pressed',String(readPreference('tem-spectrum-overlays',true)!==false));
$('show-spectrum-overlays').onclick=()=>{
 const visible=!spectrumOverlaysVisible();
 $('show-spectrum-overlays').setAttribute('aria-pressed',String(visible));
 writePreference('tem-spectrum-overlays',visible);syncSpectrumOverlays();
};
function rememberFFTDisplay(){writePreference('tem-fft-display',{curve:$('fft-curve').value,background:Number($('contrast').value),white:Number($('fft-white').value)})}
function autoFFTContrast(){const linear=$('fft-curve').value==='linear'&&!(showDetectorSignal&&detectorRaw);$('contrast').value=linear?30:60;$('fft-white').value=linear?99.9:99.8;rememberFFTDisplay();drawFFT()}
$('fft-curve').onchange=autoFFTContrast;$('fft-auto').onclick=autoFFTContrast;
$('fft-white').onchange=()=>{$('fft-white').value=clamp(Number($('fft-white').value)||99.8,91,100);rememberFFTDisplay();drawFFT()};
const displayPreference=readPreference('tem-fft-display',{});
if(['log','linear'].includes(displayPreference.curve))$('fft-curve').value=displayPreference.curve;
if(Number.isFinite(displayPreference.background))$('contrast').value=clamp(displayPreference.background,0,90);
if(Number.isFinite(displayPreference.white))$('fft-white').value=clamp(displayPreference.white,91,100);
const savedPhaseColors=readPreference('tem-phase-colors',{});
for(const phase of PHASES){
 const field=$(phase.toLowerCase()+'-color');field.append(new Option('Disabled','disabled'));
 for(const [value,[name]]of Object.entries(PHASE_COLOR_OPTIONS))field.append(new Option(name,value));
 phaseColorChoices[phase]=isPhaseColor(savedPhaseColors?.[phase])?savedPhaseColors[phase]:PHASE_DEFAULT_COLORS[phase];
 syncCustomPhaseColor(phase);
 field.value=phaseColorChoices[phase];
 field.onchange=()=>{
  const previous=[...enabledPhases];
  const next=PHASES.filter(phase=>$(phase.toLowerCase()+'-color').value!=='disabled');
  if(!config?.phase_selection&&previous.join(',')!==next.join(',')){setPhaseSelection(previous);message('Restart TEM Workbench and reload to change which phases are searched.',true);return}
  if(field.value!=='disabled')phaseColorChoices[phase]=field.value;
  setPhaseSelection(next);finishPhaseChange(previous);
 };
}
setPhaseSelection(enabledPhases);
$('reset-phase-colors').onclick=()=>{
 const previous=[...enabledPhases];Object.assign(phaseColorChoices,PHASE_DEFAULT_COLORS);
 for(const key of Object.keys(fitVariantColors))delete fitVariantColors[key];writePreference('tem-fit-variant-colors',fitVariantColors);
 Object.assign(omegaVariantColors,OMEGA_VARIANT_COLORS);writePreference('tem-omega-variant-colors',omegaVariantColors);
 setPhaseSelection(config?.phase_selection?materialPhases():PHASES);finishPhaseChange(previous);
};
$('show-peak-numbers').checked=readPreference('tem-peak-numbers',false)===true;
$('show-peak-numbers').onchange=()=>{writePreference('tem-peak-numbers',$('show-peak-numbers').checked);drawFFT();if(isDiffraction())drawDetector()};
$('show-forbidden').checked=readPreference('tem-show-forbidden',true)!==false;
$('show-forbidden').onchange=()=>{writePreference('tem-show-forbidden',$('show-forbidden').checked);drawFFT()};
const savedMarkerStyles=readPreference('tem-marker-styles',{});
const savedVariantColors=readPreference('tem-omega-variant-colors',{});
for(const [key,color]of Object.entries(readPreference('tem-fit-variant-colors',{})))if(orientationColorKey(key)&&isHexColor(color))fitVariantColors[key]=color;
for(const id of Object.keys(omegaVariantColors))if(isHexColor(savedVariantColors?.[id]))omegaVariantColors[id]=savedVariantColors[id];
$('omega-color-by').value=savedMarkerStyles?.['omega-color-by']==='phase'?'phase':'variant';
$('omega-color-by').onchange=()=>{rememberMarkerStyles();refreshBetaOmegaDisplay();drawFFT()};
for(const id of ['fft-legend','fft-zoom-legend'])$(id).addEventListener('change',editLegendColor);
for(const [id,fallback]of Object.entries({'hcp-marker':'diamond','bcc-marker':'diamond','fcc-marker':'diamond','ort-marker':'diamond','omega-marker':'diamond','double-diffraction-marker':'circle','primary-geometry-marker':'square','secondary-geometry-marker':'square','weak-marker':'dot'})){
 const choices=id==='weak-marker'?[...MARKER_SHAPES,'follow','dot']:MARKER_SHAPES;
 $(id).value=choices.includes(savedMarkerStyles?.[id])?savedMarkerStyles[id]:fallback;
 $(id).onchange=()=>{rememberMarkerStyles();drawFFT()};
}
$('marker-motion').value=['off','pulse','bounce','wobble','rotate'].includes(savedMarkerStyles?.motion)?savedMarkerStyles.motion:savedMarkerStyles?.pulse===true?'bounce':savedMarkerStyles?.pulse===false?'off':'rotate';applyMarkerAnimation();
$('marker-motion').onchange=()=>{rememberMarkerStyles();applyMarkerAnimation()};
$('contrast').oninput=()=>{rememberFFTDisplay();drawFFT()};$('peak-marker').onchange=()=>{writePreference('tem-peak-marker',$('peak-marker').value);drawFFT();if(isDiffraction())drawDetector()};const savedMarker=readPreference('tem-peak-marker',null);if(MARKER_SHAPES.includes(savedMarker))$('peak-marker').value=savedMarker;$('overlay').onchange=()=>{
 if($('overlay').value==='custom')$('fit-controls').open=true;
 if(['winner','winner_any','related','passing'].includes($('overlay').value)){
  const vectors=$('reflection-vectors'),mode=$('overlay').value,automatic=vectors.value.match(/^(fitted_|planes_)?(winner|winner_any|related)$/);
  if(automatic&&(mode==='related'||automatic[2]==='related')){
   vectors.value=(automatic[1]||'')+mode;writePreference('tem-reflection-vectors',vectors.value);
  }
  betaOmegaHidden.clear();if(result)renderFitChoices(result);
 }
 drawFFT();
};$('palette').onchange=()=>{writePreference('tem-palette',$('palette').value);drawFFT()};
const oldPalette=readPreference('tem-palette',null),savedPalette=({ice:'viridis',violet:'plasma',green:'viridis'})[oldPalette]||oldPalette;if(Object.hasOwn(SPECTRUM_PALETTES,savedPalette))$('palette').value=savedPalette;
const BATCH_PNG_VIEWS={standard:[['classification','Classification + zone labels']],overlap:[['support_all','Match frequency · all phases'],['support_phases','Match frequency · each phase'],['strength_all','Match score · all phases'],['strength_phases','Match score · each phase'],['hex','Best match · averaged hex grid'],['hex_support','Match frequency · hex grid'],['hex_strength','Match score · hex grid'],['spread_phases','Placement sensitivity · each phase'],['samples','Sampling density'],['separate','Multiple-structure support'],['raw','Individual windows · classification circles']]};
function componentGridMode(){return ['pca','nmf'].includes($('grid-mode').value)?$('grid-mode').value:null}
const COMPONENT_FIELDS={'pca-count':'components','pca-normalization':'normalization','pca-combination-mode':'combination_mode','nmf-cutoff':'peak_fraction','pca-angle':'angular_sigma_deg','pca-scale':'spacing_sigma_percent','nmf-iterations':'nmf_max_iterations'};
function nmfIterationOptions(method,value){
 if(method!=='nmf')return {};
 const limit=Number(value);
 if(!Number.isInteger(limit)||limit<1||limit>10000)throw new Error('NMF iteration limit must be a whole number between 1 and 10,000.');
 if(!config?.nmf_iteration_limit&&limit!==300)throw new Error('Restart Workbench to use a different NMF iteration limit.');
 return {nmf_max_iterations:limit};
}
function componentRequest(){
 const method=componentGridMode();if(!method)return null;
 const values=Object.fromEntries(Object.entries(COMPONENT_FIELDS).map(([id,key])=>{const input=$('grid-'+id)||$(id);return [key,input.tagName==='SELECT'?input.value:Number(input.value)]}));
 const {combination_mode,peak_fraction,nmf_max_iterations,...options}=values;
 return {method,options:{...options,...nmfIterationOptions(method,nmf_max_iterations)},fit_options:{combination_mode,peak_fraction}};
}
function restoreComponentControls(component){
 if(!component)return;
 const values={nmf_max_iterations:300,...component.options,...component.fit_options};
 for(const [id,key]of Object.entries(COMPONENT_FIELDS))if(values[key]!=null){$(id).value=values[key];if($('grid-'+id))$('grid-'+id).value=values[key]}
}
function syncComponentGridControls(){
 const method=componentGridMode();$('component-grid-controls').hidden=!method;
 $('open-pca').hidden=!method;
 $('window-size-smoothing').closest('label').hidden=Boolean(method);$('window-size-check').hidden=Boolean(method);
 if($('grid-pca-combination-mode'))$('grid-pca-combination-mode').closest('label').hidden=method!=='pca';
 if($('grid-nmf-iterations')){$('grid-nmf-iterations').closest('label').hidden=method!=='nmf';$('grid-nmf-iterations').disabled=method!=='nmf'}
 if(!trackedGrid&&!gridStarting)$('grid-status').textContent=method?'Run grid to discover hypotheses and check original windows.':overlapRequest()?'Run grid to analyse overlapping windows.':'Run grid to analyse image regions.';
}
document.addEventListener('DOMContentLoaded',()=>{
 const saved=readPreference('tem-component-grid-options',{});
 for(const [id,key]of Object.entries(COMPONENT_FIELDS)){
  const original=$(id),label=document.createElement('label'),input=original.cloneNode(true);
  if(saved[key]!=null)original.value=saved[key];input.id='grid-'+id;input.value=original.value;
  const titles={'pca-count':'Components','pca-normalization':'Normalize spectra','pca-combination-mode':'PCA combinations','nmf-cutoff':'Peak cutoff','pca-angle':'Rotation σ, °','pca-scale':'Spacing σ, %','nmf-iterations':'NMF iterations'};
  const heading=document.createElement('span');heading.className='settings-heading-label';heading.textContent=titles[id];
  label.append(heading,input);$('component-grid-fields').append(label);
  const help=id==='nmf-iterations'?$('nmf-iterations-help').textContent:id==='pca-count'?$('component-grid-help').textContent:original.closest('label').title||original.title||(id==='pca-combination-mode'?'Fit individual signed features, plus selected PCs together or all their combinations. All combinations can take much longer.':'');
  if(help){const h=elHTML('span','');h.className='settings-help';h.innerHTML='<button type="button" class="settings-help-button" aria-label="About '+titles[id]+'">ⓘ</button><span class="settings-help-popup" role="tooltip"></span>';h.lastChild.textContent=help;heading.append(h)}
  const remember=()=>writePreference('tem-component-grid-options',Object.fromEntries(Object.entries(COMPONENT_FIELDS).map(([field,k])=>[k,$(field).value])));
  input.addEventListener('input',()=>{original.value=input.value;remember()});
  original.addEventListener('input',()=>{input.value=original.value;remember()});
 }
 syncComponentGridControls();
});
let batchPngSelections=readPreference('tem-batch-png-views',{});
if(!batchPngSelections||typeof batchPngSelections!=='object'||Array.isArray(batchPngSelections))batchPngSelections={};
let batchPngRowsByMode=readPreference('tem-batch-png-rows',{});
if(!batchPngRowsByMode||typeof batchPngRowsByMode!=='object'||Array.isArray(batchPngRowsByMode))batchPngRowsByMode={};
let batchPngEnabledByMode=readPreference('tem-batch-png-enabled',{});
if(typeof batchPngEnabledByMode==='boolean')batchPngEnabledByMode={standard:batchPngEnabledByMode,overlap:batchPngEnabledByMode};
if(!batchPngEnabledByMode||typeof batchPngEnabledByMode!=='object'||Array.isArray(batchPngEnabledByMode))batchPngEnabledByMode={};
const batchPngMode=()=>$('grid-mode').value==='standard'?'standard':'overlap';
function syncBatchPngEnabled(){$('batch-png').value=batchPngEnabledByMode[batchPngMode()]===false?'off':'on'}
function legacyBatchPngRow(id){
 const rows={classification:['classification','continuous','all'],support_all:['support','continuous','all'],support_phases:['support','continuous','each'],strength_all:['strength','continuous','all'],strength_phases:['strength','continuous','each'],hex:['top','hex','all'],hex_support:['support','hex','all'],hex_strength:['strength','hex','all'],spread_phases:['spread','continuous','each'],samples:['samples','continuous','all'],separate:['separate','continuous','all'],raw:['raw','centres','all']};
 const row=rows[id];return row?{mode:row[0],display:row[1],phase:row[2]}:null;
}
function batchPngRows(){
 const mode=batchPngMode();
 if(!Array.isArray(batchPngRowsByMode[mode])){
  const legacy=batchPngSelections[mode];batchPngRowsByMode[mode]=(Array.isArray(legacy)?legacy:[mode==='standard'?'classification':'support_all']).map(legacyBatchPngRow).filter(Boolean);
 }
  const rows=batchPngRowsByMode[mode],allowed=mode==='standard'?['classification']:['raw','top','support','strength','separate','spread','samples'];
  let changed=false;for(let i=rows.length-1;i>=0;i--)if(!rows[i]||typeof rows[i]!=='object'||Array.isArray(rows[i])){rows.splice(i,1);changed=true}
  for(const row of rows){
   if(!allowed.includes(row.mode)){row.mode=allowed[0];changed=true}
   const displays=batchPngDisplays(row.mode).map(([key])=>key),phases=batchPngPhases(row.mode).map(([key])=>key);
   if(!displays.includes(row.display)){row.display=displays[0];changed=true}
   if(![...phases,...(row.mode==='spread'?PHASES:['support','strength'].includes(row.mode)?PHASES:[])].includes(row.phase)){row.phase=phases[0];changed=true}
  }
  if(changed)writePreference('tem-batch-png-rows',batchPngRowsByMode);
  return rows;
}
function batchPngViews(){return batchPngRows().map(row=>({...row}))}
function batchPngDisplays(mode){return mode==='raw'?[['centres','Window centres']]:['top','support','strength'].includes(mode)?[['continuous','Continuous map'],['hex','Hex grid']]:[['continuous','Continuous map']]}
function batchPngPhases(mode,selected=null){
 if(!['support','strength','spread'].includes(mode))return [['all','All phases']];
 const choices=[...(mode==='spread'?[]:[['all','All phases']]),['each','Each phase'],...enabledPhases.map(phase=>[phase,phaseLabel(phase)])];
 if(selected&&PHASES.includes(selected)&&!enabledPhases.includes(selected))choices.push([selected,phaseLabel(selected)+' · not enabled']);
 return choices;
}
function batchPngOutputKeys(row){
 const view=row.mode==='classification'?'classification':row.display==='hex'?(row.mode==='top'?'hex':'hex_'+row.mode):row.mode;
 return (row.phase==='each'?enabledPhases:[row.phase==='all'?null:row.phase]).map(phase=>view+':'+(phase||'all'));
}
function duplicateBatchPngRows(rows=batchPngRows()){
 const seen=new Map(),duplicates=new Set();
 rows.forEach((row,index)=>{for(const key of batchPngOutputKeys(row)){if(seen.has(key)){duplicates.add(seen.get(key));duplicates.add(index)}else seen.set(key,index)}});
 return duplicates;
}
function invalidBatchPngRows(rows=batchPngRows()){return rows.some(row=>row.mode==='spread'&&Number($('map-passes').value)<2||PHASES.includes(row.phase)&&!enabledPhases.includes(row.phase))}
function saveBatchPngRows(){writePreference('tem-batch-png-rows',batchPngRowsByMode);updateBatchPngControls();syncBatchSelection()}
function updateBatchPngControls(){
 const mode=batchPngMode(),rows=batchPngRows(),box=$('batch-png-options');box.hidden=$('batch-png').value!=='on';box.replaceChildren();
 const duplicates=duplicateBatchPngRows(rows),modes=mode==='standard'?[['classification','Classification + zone labels']]:[['raw','Individual windows'],['top','Best match'],['strength','Match score'],['support','Match frequency'],['separate','Multiple-structure support'],['spread','Placement sensitivity'],['samples','Sampling density']];
 rows.forEach((row,index)=>{
  const line=document.createElement('div');line.className='batch-png-row';line.classList.toggle('duplicate',duplicates.has(index));line.classList.toggle('invalid',row.mode==='spread'&&Number($('map-passes').value)<2||PHASES.includes(row.phase)&&!enabledPhases.includes(row.phase));
  const number=document.createElement('strong');number.textContent='PNG '+(index+1);line.append(number);
  const field=(label,choices,value,change)=>{const wrap=document.createElement('label'),select=document.createElement('select');wrap.textContent=label;for(const [key,text] of choices)select.append(new Option(text,key));select.value=value;select.onchange=()=>change(select.value);wrap.append(select);line.append(wrap);return select};
  field('Mode',modes,row.mode,value=>{row.mode=value;const displays=batchPngDisplays(value).map(([key])=>key),phases=batchPngPhases(value).map(([key])=>key);if(!displays.includes(row.display))row.display=displays[0];if(!phases.includes(row.phase))row.phase=phases[0];saveBatchPngRows()});
  const display=field('Display',batchPngDisplays(row.mode),row.display,value=>{row.display=value;saveBatchPngRows()});display.disabled=batchPngDisplays(row.mode).length===1;
  const phase=field('Phase',batchPngPhases(row.mode,row.phase),row.phase,value=>{row.phase=value;saveBatchPngRows()});phase.disabled=batchPngPhases(row.mode,row.phase).length===1;
  const remove=document.createElement('button');remove.type='button';remove.className='batch-png-remove';remove.textContent='Remove';remove.setAttribute('aria-label','Remove PNG view '+(index+1));remove.onclick=()=>{rows.splice(index,1);saveBatchPngRows()};line.append(remove);
  if(duplicates.has(index)||row.mode==='spread'&&Number($('map-passes').value)<2||PHASES.includes(row.phase)&&!enabledPhases.includes(row.phase)){const warning=document.createElement('span');warning.className='batch-png-duplicate';warning.textContent=duplicates.has(index)?'Duplicate PNG view':PHASES.includes(row.phase)&&!enabledPhases.includes(row.phase)?'Enable this phase or choose another':'Placement sensitivity needs at least two passes';line.append(warning)}
  box.append(line);
 });
 const add=document.createElement('button');add.type='button';add.className='batch-png-add';add.textContent='+ Add PNG view';add.disabled=mode==='standard'&&rows.length>0;if(add.disabled)add.title='Standard grids have one PNG view.';add.onclick=()=>{
  const candidates=mode==='standard'?[{mode:'classification',display:'continuous',phase:'all'}]:[{mode:'support',display:'continuous',phase:'all'},{mode:'strength',display:'continuous',phase:'all'},{mode:'top',display:'hex',phase:'all'},{mode:'support',display:'hex',phase:'all'},{mode:'strength',display:'hex',phase:'all'},{mode:'samples',display:'continuous',phase:'all'},{mode:'separate',display:'continuous',phase:'all'},{mode:'raw',display:'centres',phase:'all'}];
  const used=new Set(rows.flatMap(batchPngOutputKeys));rows.push(candidates.find(candidate=>batchPngOutputKeys(candidate).every(key=>!used.has(key)))||candidates[0]);saveBatchPngRows();
 };box.append(add);
 if(!rows.length){const empty=document.createElement('p');empty.className='hint';empty.textContent='Add a PNG view or choose No PNG maps.';box.insertBefore(empty,add)}
}
$('batch-png').onchange=()=>{batchPngEnabledByMode[batchPngMode()]=$('batch-png').value==='on';writePreference('tem-batch-png-enabled',batchPngEnabledByMode);updateBatchPngControls();syncBatchSelection()};
let batchSelectionReady=false;
document.addEventListener('tem-phases-changed',()=>{updateBatchPngControls();syncBatchSelection()});
function overlapRequest(){
 if($('grid-mode').value==='standard')return null;
 const size_mode=$('map-size-mode').value,spacing_mode=$('map-spacing-mode').value;
 return {size_mode,spacing_mode,layout:$('map-layout').value,passes:Number($('map-passes').value),sample_edges:$('map-sample-edges').checked,
  ...(size_mode==='image_percent'?{window_percent:Number($('map-window-percent').value)}:{window_nm:Number($('map-window').value)}),
  ...(spacing_mode==='window_percent'?{spacing_percent:Number($('map-spacing-percent').value)}:{spacing_nm:Number($('map-spacing').value)})};
}
function overlapDimensions(o,info){
 const width=o.size_mode==='image_percent'?Math.min(info.width*info.pixel_x_nm,info.height*info.pixel_y_nm)*o.window_percent/100:o.window_nm;
 return {width,spacing:o.spacing_mode==='window_percent'?width*o.spacing_percent/100:o.spacing_nm};
}
function checkOverlapCapability(){
 if(componentGridMode()&&!config?.component_grid)throw new Error('Restart TEM Workbench and reload to enable PCA/NMF in Automatic grid.');
 const o=overlapRequest();
 if(o?.sample_edges&&!config?.overlap_rim_sampling)throw new Error('Restart TEM Workbench and reload to enable rim sampling.');
 if(o&&!config?.independent_overlap_spacing&&((o.size_mode==='image_percent')!==(o.spacing_mode==='window_percent')))throw new Error('Restart TEM Workbench and reload to enable independent centre spacing.');
 if(overlapRequest()?.size_mode==='image_percent'&&!config?.image_relative_overlap)throw new Error('Restart TEM Workbench and reload to enable image-relative windows.');
}
let overlapPreviewTimer=null,overlapPreviewVersion=0,overlapPreviewData=null,overlapPreviewSamples=[],overlapPreviewSelected=null;
const PREVIEW_PASS_COLOURS=['#64e2b0','#79bafa','#f4b75e','#ff8ac3','#d692fa','#00d9e8','#e4eb91','#ffa877','#e6ecf3'];
function overlapPlanning(){return !$('overlap-preview-toolbar').hidden}
function setOverlapPlanning(active){
 $('overlap-preview-toolbar').hidden=!active;
 ($('overview').closest('.image-panel')||$('crystal-source-pane')).classList.toggle('overlap-planning',active);
 syncMapOpacityControl();
 if(active)hideRegionPreview();
}
function previewCentre(sample){const r=sample.roi;return {x:r.x+r.w/2,y:r.y+r.h/2}}
function previewDistance(a,b){return Math.hypot((a.x-b.x)*meta.pixel_x_nm,(a.y-b.y)*meta.pixel_y_nm)}
function highlightOverlapPreview(p){
 if(!overlapPreviewSamples.length)return;
 let selected=null,distance=Infinity;
 for(const sample of overlapPreviewSamples){const d=previewDistance(previewCentre(sample),p);if(d<distance){distance=d;selected=sample}}
 if(selected===overlapPreviewSelected)return;
 overlapPreviewSelected=selected;
 const centre=previewCentre(selected);
 const others=overlapPreviewData.samples.filter(sample=>sample!==selected&&sample.pass_id===selected.pass_id)
  .map(sample=>({sample,distance:previewDistance(centre,previewCentre(sample))}));
 const spacing=others.length?Math.min(...others.map(entry=>entry.distance)):Infinity;
 // Pixel rounding makes the six hex neighbours slightly unequal in distance.
 const tolerance=2*Math.max(meta.pixel_x_nm,meta.pixel_y_nm);
 const neighbours=others.filter(entry=>entry.distance<=spacing+tolerance)
  .sort((a,b)=>{const ca=previewCentre(a.sample),cb=previewCentre(b.sample);return Math.atan2(ca.y-centre.y,ca.x-centre.x)-Math.atan2(cb.y-centre.y,cb.x-centre.x)});

 const group=$('overlap-preview-highlight');group.replaceChildren();
 const scale=meta.width/Math.max(1,$('overview').getBoundingClientRect().width);
 const outline=(sample,color,dash)=>{
  const r=sample.roi,attrs={x:r.x,y:r.y,width:r.w,height:r.h,fill:'none','vector-effect':'non-scaling-stroke'};
  group.append(el('rect',{...attrs,stroke:'#000','stroke-width':6,'stroke-opacity':.8}));
  group.append(el('rect',{...attrs,stroke:color,'stroke-width':3,...(dash?{'stroke-dasharray':'9 5'}:{})}));
 };
 for(const {sample:neighbour}of neighbours){
  const r=selected.roi,n=neighbour.roi,x=Math.max(r.x,n.x),y=Math.max(r.y,n.y),w=Math.min(r.x+r.w,n.x+n.w)-x,h=Math.min(r.y+r.h,n.y+n.h)-y;
  if(w>0&&h>0)group.append(el('rect',{x,y,width:w,height:h,fill:'#ffdb69','fill-opacity':.25,'data-preview-overlap':'true'}));
  outline(neighbour,'#ffdb69',true);
 }
 outline(selected,'#70f5ff',false);
 for(const {sample:neighbour}of neighbours){const n=previewCentre(neighbour);for(const [stroke,width]of [['#000',6],['#fff',2]])group.append(el('line',{x1:centre.x,y1:centre.y,x2:n.x,y2:n.y,stroke,'stroke-width':width,'vector-effect':'non-scaling-stroke'}))}
 for(const [sample,color]of [[selected,'#70f5ff'],...neighbours.map(({sample})=>[sample,'#ffdb69'])]){
  const c=previewCentre(sample);
  group.append(el('circle',{cx:c.x,cy:c.y,r:6*scale,fill:color,stroke:'#0c121a','stroke-width':2,'vector-effect':'non-scaling-stroke'}));
 }
 $('overlap-preview-pair').textContent=`Pass ${selected.pass_id+1} · window ${ (selected.roi.w*meta.pixel_x_nm).toFixed(2)} × ${(selected.roi.h*meta.pixel_y_nm).toFixed(2)} nm`+(neighbours.length?` · ${neighbours.length} neighbours ≈ ${spacing.toFixed(2)} nm from selected centre`:' · no neighbouring window in this pass');
}
function renderOverlapPreview(){
 const group=$('overlap-preview');group.replaceChildren();overlapPreviewSelected=null;
 if(!overlapPreviewData||!meta)return;
 const pass=$('overlap-preview-pass').value;
 overlapPreviewSamples=overlapPreviewData.samples.filter(s=>pass==='all'||s.pass_id===Number(pass));
 const scale=meta.width/Math.max(1,$('overview').getBoundingClientRect().width);
 const dots=el('g',{'data-preview-centres':'true'});
 for(const sample of overlapPreviewSamples){const c=previewCentre(sample);dots.append(el('circle',{cx:c.x,cy:c.y,r:4*scale,fill:PREVIEW_PASS_COLOURS[sample.pass_id%PREVIEW_PASS_COLOURS.length],stroke:'#000','stroke-width':1.5,'vector-effect':'non-scaling-stroke'}))}
 group.append(dots,el('g',{id:'overlap-preview-highlight'}));
 highlightOverlapPreview({x:meta.width/2,y:meta.height/2});
 if(!overlapPreviewSamples.length)$('overlap-preview-pair').textContent='No windows fit these settings.';
}
function scheduleOverlapPreview(){
 clearTimeout(overlapPreviewTimer);const version=++overlapPreviewVersion;
 overlapPreviewData=null;overlapPreviewSamples=[];overlapPreviewSelected=null;
 $('overlap-preview').replaceChildren();$('overlap-preview-note').textContent='';
 const options=overlapRequest(),active=Boolean(options)&&meta&&!isDiffraction();
 $('overlap-preview-control').hidden=!active;
 setOverlapPlanning(Boolean(active&&$('show-overlap-preview').checked));
 if(!active)return;
 $('grid-size-note').textContent='';$('map-window-count').textContent='— windows';
 $('overlap-preview-summary').textContent='Preparing window layout…';$('overlap-preview-pair').textContent='';$('overlap-preview-pass').disabled=true;
 if(!config?.overlap_preview){$('grid-size-note').textContent=$('overlap-preview-summary').textContent='Restart Workbench and reload to count windows.';return}
 const sourceVersion=sourceRequest;
 overlapPreviewTimer=setTimeout(async()=>{
  try{
   checkOverlapCapability();
   const data=await api('overlap-preview',{file_id:fileId,overlap:options});
   if(version!==overlapPreviewVersion||sourceVersion!==sourceRequest)return;
   overlapPreviewData=data;
   $('map-window-count').textContent=`≈ ${data.samples.length.toLocaleString()} windows`;
   $('map-window-count').title=data.grid.rim_sample_count?`${data.grid.rim_sample_count} added rim windows included`:'Window count from the actual sampling layout';
   if(!overlapPlanning())return;
   const select=$('overlap-preview-pass'),previous=select.value;
   select.replaceChildren();
   for(const pass of [...new Set(data.samples.map(s=>s.pass_id))].sort((a,b)=>a-b)){const option=document.createElement('option');option.value=String(pass);option.textContent=`Pass ${pass+1}`;select.append(option)}
   const all=document.createElement('option');all.value='all';all.textContent='All passes';select.append(all);
   if([...select.options].some(o=>o.value===previous))select.value=previous;
   select.disabled=false;
   $('overlap-preview-summary').textContent=`${data.samples.length.toLocaleString()} planned FFT windows · ${options.passes} placement pass${options.passes===1?'':'es'}`+(data.grid.rim_sample_count?` · ${data.grid.rim_sample_count} added at the rim`:'');
   renderOverlapPreview();
  }catch(error){if(version===overlapPreviewVersion&&sourceVersion===sourceRequest)$('grid-size-note').textContent=$('overlap-preview-summary').textContent=error.message}
 },180);
}
$('show-overlap-preview').onchange=scheduleOverlapPreview;
$('overlap-preview-pass').onchange=renderOverlapPreview;
$('overlap-preview-close').onclick=()=>{$('show-overlap-preview').checked=false;scheduleOverlapPreview()};
function updateOverlapSizePreview(){
 const windowOutput=$('map-window-resolved'),spacingOutput=$('map-spacing-resolved');
 windowOutput.textContent='— nm';spacingOutput.textContent='— nm';
 const o=overlapRequest();if(!o||!meta||isDiffraction())return;
 const {width,spacing}=overlapDimensions(o,meta);
 const validWindow=Number.isFinite(width)&&width>0&&(o.size_mode!=='image_percent'||(o.window_percent>=.1&&o.window_percent<=100));
 if(validWindow)windowOutput.textContent=`≈ ${width.toFixed(2)} nm`;
 if(validWindow&&Number.isFinite(spacing)&&spacing>0&&(o.spacing_mode!=='window_percent'||(o.spacing_percent>=1&&o.spacing_percent<=100)))spacingOutput.textContent=`≈ ${spacing.toFixed(2)} nm`;
}
function updateGridSizeNote(){
 syncComponentGridControls();
 if(typeof updateWindowSizeCheck==='function')updateWindowSizeCheck();
 syncZoneToggle();scheduleOverlapPreview();
 const overlap=Boolean(overlapRequest());$('overlap-controls').hidden=!overlap;
 const relative=$('map-size-mode').value==='image_percent';
 const relativeSpacing=$('map-spacing-mode').value==='window_percent';
 $('map-window').closest('label').hidden=relative;$('map-percent-label').hidden=!relative;
 $('map-spacing').closest('label').hidden=relativeSpacing;$('map-spacing-percent-label').hidden=!relativeSpacing;
 updateOverlapSizePreview();
 syncBatchPngEnabled();
 updateBatchPngControls();
 syncBatchSelection();
 for(const id of ['grid-count','grid-min','adaptive','check-passing'])$(id).closest('label').hidden=overlap;
 $('batch-panel').hidden=false;

 $('check-passing').disabled=!config?.check_passing||!$('adaptive').checked;
 const note=$('grid-size-note');
 if(!meta||isDiffraction()){note.textContent='';return}
 if(overlap)return;
 const count=Number($('grid-count').value),minimum=Number($('grid-min').value);
 if(!Number.isInteger(count)||count<2||count>24||!Number.isFinite(minimum)||minimum<=0){note.textContent='Choose 2–24 regions per side and a positive stopping limit in nm.';return}
 const extent=Math.min(meta.width,meta.height),pixel=Math.min(meta.pixel_x_nm,meta.pixel_y_nm);
 const start=extent*pixel/count,half=Math.floor(Math.ceil(extent/count)/2);
 note.textContent=`Starting regions: about ${start.toFixed(2)} nm wide. `;
 if(!$('adaptive').checked){note.textContent+='Uniform grid; no subdivision.';return}
 if(half<32||half*pixel<minimum){
  note.textContent+=`The next split would be about ${(start/2).toFixed(2)} nm, below ${half<32?'32 pixels':minimum+' nm'}. Use fewer regions per side to allow subdivision.`;
 }else{
  note.textContent+=`Unresolved, insufficient or ambiguous regions, two candidate structures, and substantial second patterns split into four; each child must remain at least ${minimum} nm and 32 pixels wide.`;
  if($('check-passing').checked)note.textContent+=' Passing regions also trial four children; keep the children when they reveal different phases/zones, a separate pattern, or a mix of passing and unresolved assignments.';
 }
}
for(const id of ['grid-count','grid-min','adaptive','check-passing','grid-mode','map-window','map-spacing','map-layout','map-passes','map-size-mode','map-spacing-mode','map-window-percent','map-spacing-percent','map-sample-edges','fft-smoothing'])$(id).addEventListener('input',updateGridSizeNote);
function renderZoneBreakdown(phase,totalArea,open){
 const found=new Map();
 for(const region of grid.regions){
  const model=region.leaf&&region.best_zones?.[phase];if(!model?.valid)continue;
  const key=zoneKey(model);
  if(!found.has(key))found.set(key,{key,model,count:0,passing:0,area:0});
  const entry=found.get(key);entry.count++;if(model.valid)entry.passing++;entry.area+=region.roi.w*region.roi.h;
 }
 const entries=[...found.values()].sort((a,b)=>b.area-a.area||a.key.localeCompare(b.key));
 const details=document.createElement('details'),summary=document.createElement('summary');
 details.className='zone-breakdown';details.dataset.phase=phase;details.open=open;
 const passing=entries.reduce((sum,e)=>sum+e.passing,0);
 summary.textContent=`${phaseLabel(phase)} zone axes · ${passing} passing fits`;summary.style.color=phaseColors[phase];details.append(summary);
 const note=document.createElement('p');note.className='hint';
 note.textContent='Passing best fits for this structure in current map regions only. Regions may appear in more than one structure list; image area here is not a phase fraction.';
 details.append(note);
 const table=document.createElement('table'),head=document.createElement('thead'),header=document.createElement('tr'),body=document.createElement('tbody');
 for(const label of ['Zone axis','Passing regions','Image area']){
  const cell=document.createElement('th');cell.scope='col';cell.textContent=label;header.append(cell);
 }
 head.append(header);table.append(head,body);details.append(table);
 for(const entry of entries){
  const row=document.createElement('tr'),symbol=zoneSymbols[phase].get(entry.key);
  row.dataset.zone=entry.key;
  const values=[(symbol?symbol+' ':'')+zoneLabel(entry.model),entry.passing,`${(100*entry.area/totalArea).toFixed(1)}%`];
  for(const [index,value]of values.entries()){
   const cell=document.createElement('td');cell.textContent=value;if(index===0)cell.style.color=phaseColors[phase];row.append(cell);
  }
  body.append(row);
 }
 if(!entries.length)note.textContent='No passing fits for this structure in the current map.';
 return details;
}
function renderGridSummary(){
 const container=$('grid-summary');
 const expanded=new Set([...container.querySelectorAll('.zone-breakdown')].filter(e=>e.open).map(e=>e.dataset.phase));
 container.replaceChildren();container.hidden=!grid;
 if(!grid)return;
 if(grid.grid.mode==='overlap'){renderOverlapSummary(container);return}
 const totalArea=grid.source.width*grid.source.height,counts={};
 for(const key of Object.keys(labels))counts[key]={count:0,area:0};
 let regionCount=0,covered=0;
 for(const region of grid.regions){
  if(!region.leaf)continue;
  const key=Object.hasOwn(counts,region.label)?region.label:'unresolved';
  const area=region.roi.w*region.roi.h;counts[key].count++;counts[key].area+=area;
  regionCount++;covered+=area;
 }
 const heading=document.createElement('h3');heading.textContent='Grid results';
 const summary=document.createElement('p');summary.className='hint';
 summary.textContent=`${regionCount} current map regions · ${(100*covered/totalArea).toFixed(1)}% image coverage · ${grid.state} · started ${grid.grid.count}×${grid.grid.count}, ${grid.grid.adaptive?'adaptive'+(grid.grid.check_passing?' + passing-region checks':''):'uniform'} · ${scaleSummary(grid.settings)}`;
 const table=document.createElement('table'),head=document.createElement('thead'),header=document.createElement('tr');
 for(const title of ['Result','Regions','Image area']){const cell=document.createElement('th');cell.scope='col';cell.textContent=title;header.append(cell)}
 head.append(header);table.append(head);const body=document.createElement('tbody');
 const add=(label,count,area,color)=>{const row=document.createElement('tr');for(const [index,value] of [label,count,`${(100*area/totalArea).toFixed(1)}%`].entries()){const cell=document.createElement('td');cell.textContent=value;if(index===0&&color)cell.style.color=color;row.append(cell)}body.append(row)};
 for(const [key,value]of Object.entries(counts))add(labels[key],value.count,value.area,colors[key]);
 if(covered<totalArea)add('Not yet covered','—',totalArea-covered);
 table.append(body);const note=document.createElement('p');note.className='hint';
 note.textContent='Area is weighted by region size. Counts include current map regions only, excluding subdivided parents. Candidate-labelled image area is not a confirmed phase fraction.';
 if(grid.rescore&&grid.grid.adaptive)note.textContent+=` Labels have been reweighted within the existing cells. Subdivision decisions and stopping reasons remain from the original run. Run a new grid to change its boundaries.`;
 if(grid.lookahead?.checked)note.textContent+=` Child checks: ${grid.lookahead.refined} parents subdivided, ${grid.lookahead.retained} retained. Trial-only children are excluded from map totals.`;
 container.append(heading,summary,table,note);
 for(const phase of analysisPhases(grid.settings))container.append(renderZoneBreakdown(phase,totalArea,expanded.has(phase)));
}
function zoneKey(model){return zoneIndices(model,'4').join(',')}
function zoneSymbol(phase,key){
 if(!zoneSymbols[phase].has(key)){
  const index=zoneSymbols[phase].size;
  zoneSymbols[phase].set(key,ZONE_SYMBOLS[index]??`◌${index+1}`);
 }
 return zoneSymbols[phase].get(key);
}
function renderClassLegend(regions=grid?.regions){
 const legend=$('class-legend'),shown=new Set(regions?.filter(r=>r.leaf).map(r=>r.label)??[]);
 legend.hidden=!$('show-grid').checked||!shown.size;
 for(const item of legend.children)item.hidden=!shown.has(item.dataset.label);
}
function renderZoneLegend(found){
 const legend=$('zone-legend');legend.replaceChildren();legend.hidden=PHASES.every(phase=>!found[phase].size);
 if(legend.hidden)return;
 const help=document.createElement('span'),button=document.createElement('button'),popup=document.createElement('span');
 help.className='settings-help';button.type='button';button.className='settings-help-button';button.textContent='ⓘ';button.setAttribute('aria-label','About zone symbols');
 popup.className='settings-help-popup';popup.setAttribute('role','tooltip');
 popup.textContent='Best candidates for '+analysisPhases(grid?.settings).map(phase=>phaseLabel(phase,grid?.settings?.material)).join(', ')+' are stacked by rank, highest at the top. Faded symbols are below the screen threshold. These are alternative fits, not proof that multiple phases are present. Legend counts and areas include passing fits only, largest area first.';
 if(grid?.grid.mode==='overlap')popup.textContent='Raw window centres show only the highest-ranked candidate. Faded symbols are below threshold. Counts include passing winners only; overlapping windows are not independent and counts are not image area.';
 help.append(button,popup);
 for(const phase of PHASES){
  if(!found[phase].size)continue;
  const group=document.createElement('div');group.className='zone-legend-group';group.style.color=phaseColors[phase];
  const title=document.createElement('strong');title.textContent=phaseLabel(phase);group.dataset.phase=phase;group.append(title);
  for(const [key,entry] of [...found[phase]].sort((a,b)=>b[1].area-a[1].area||b[1].count-a[1].count||a[0].localeCompare(b[0]))){
   const item=document.createElement('span');item.className='zone-key';
   const symbol=document.createElement('b');symbol.textContent=zoneSymbols[phase].get(key);
   const count=document.createElement('small');count.textContent='×'+entry.count;
   item.dataset.phase=phase;item.dataset.zone=key;
   item.append(symbol,document.createTextNode(zoneLabel(entry.model)),count);
   item.title=grid?.grid.mode==='overlap'?`${entry.count} passing windows`:`${entry.count} passing cells · ${(100*entry.area/(grid.source.width*grid.source.height)).toFixed(1)}% image area`;group.append(item);
  }
  if(!legend.children.length)group.append(help);
  legend.append(group);
 }
}
function renderOverlapSummary(container){
 const a=grid.aggregation;
 const title=document.createElement('h3');title.textContent=grid.grid.component_method?grid.grid.component_method.toUpperCase()+' map results':'Overlapping map results';container.append(title);
 const text=document.createElement('p');text.className='hint';
 text.textContent=`${grid.processed} / ${grid.grid.sample_count} windows · ${grid.grid.passes} placement pass(es) · ${grid.state}. `+(a?`${a.coverage_percent.toFixed(1)}% approximate sampled image coverage. `:'Aggregation appears when the run stops. ')+ 'Match frequency includes weaker passing phases and components supported by a passing β + ω fit; linked components share one joint rank. Phases can overlap. It is not a phase fraction or a probability. Failed and missing fits count as no passing support.';
 if(grid.grid.component_method)text.textContent=`${grid.processed} / ${grid.grid.sample_count} original windows checked · ${grid.grid.passes} placement ${grid.grid.passes===1?'pass':'passes'} · ${grid.state}. `+(a?`${a.coverage_percent.toFixed(1)}% sampled image coverage. `:'')+(grid.component_pool?.models?`${grid.component_pool.models.length} / ${grid.component_pool.available} accepted hypotheses. `:'All discovered hypotheses. ')+'One best passing score per phase per window. Support is not phase fraction.';
 container.append(text);
 if(!a)return;
 const table=document.createElement('table'),head=document.createElement('tr');
 for(const label of ['Phase','Mean local passing frequency','Candidate available']){const th=document.createElement('th');th.textContent=label;head.append(th)}table.append(head);
 for(const [phase,values]of Object.entries(a.phases)){const row=document.createElement('tr');for(const value of [phaseLabel(phase),(100*values.mean_support).toFixed(1)+'%',(100*values.mean_fit_presence).toFixed(1)+'%']){const td=document.createElement('td');td.textContent=value;row.append(td)}row.firstChild.style.color=phaseColors[phase];table.append(row)}container.append(table);
 const note=document.createElement('p');note.className='hint';note.textContent='Means cover sampled raster locations only. Placement sensitivity is the range of per-pass passing frequencies; it is not an error bar. Blank areas were not sampled. A smooth map does not improve the resolution set by the window. Click or hover to inspect a contributing window. JSON includes all raw fits and aggregate fields.';container.append(note);
}
// Reconstruct this display field for maps already held by an older running backend.
// Compact job records retain each phase's best passing score; no analysis is repeated.
function ensurePassingStrength(job){
 const a=job.aggregation;if(!a)return;
 const phases=job.settings.enabled_phases||['HCP','BCC','FCC'],passes=job.grid.passes;
 if([...(a.cells||[]),...(a.hex?.cells||[])].every(c=>phases.every(p=>Number.isFinite(c.phases[p]?.passing_strength))))return;
 const regions=job.regions.map(r=>({roi:r.roi,pass:r.pass_id,scores:phases.map(p=>Math.max(0,...(r.models||Object.values(r.best_zones||{})).filter(m=>m.phase===p&&m.valid).map(m=>m.score)))}));
 for(const [cells,hex]of [[a.cells,false],[a.hex?.cells||[],true]])for(const cell of cells){
  if(phases.every(p=>Number.isFinite(cell.phases[p]?.passing_strength)))continue;
  const x=hex?(cell.sample_x??cell.cx):(cell.x+.5)*job.source.width/a.width,y=hex?(cell.sample_y??cell.cy):(cell.y+.5)*job.source.height/a.height;
  const weights=new Float64Array(passes),sums=phases.map(()=>new Float64Array(passes));
  for(const r of regions){
   const dx=(x-r.roi.x-r.roi.w/2)/r.roi.w,dy=(y-r.roi.y-r.roi.h/2)/r.roi.h;
   if(Math.abs(dx)>=.5||Math.abs(dy)>=.5)continue;
   const w=Math.exp(-8*(dx*dx+dy*dy));weights[r.pass]+=w;
   r.scores.forEach((score,i)=>sums[i][r.pass]+=w*score);
  }
  const count=weights.filter(w=>w>0).length;
  phases.forEach((p,i)=>{cell.phases[p].passing_strength=Number((count?sums[i].reduce((sum,v,k)=>sum+(weights[k]?v/weights[k]:0),0)/count:0).toFixed(6))});
 }
 for(const p of phases)if(a.phases[p]&&a.cells.length)a.phases[p].mean_passing_strength=Number((a.cells.reduce((sum,c)=>sum+c.phases[p].passing_strength,0)/a.cells.length).toFixed(6));
}
function supportMapView(view){return ['support','hex_support','strength','hex_strength'].includes(view)}
function strengthMapView(view){return ['strength','hex_strength'].includes(view)}
function topMapCell(cell){
 let winner=null,score=-Infinity;
 for(const [phase,fit]of Object.entries(cell.phases))if(fit.support>0&&Number.isFinite(fit.passing_strength)&&fit.passing_strength>score){winner=phase;score=fit.passing_strength}
 return {...cell,winner};
}
function mapSupportScale(aggregation,view,phases){
 if(!$('map-normalize').checked||!supportMapView(view))return 1;
 const cells=(view.startsWith('hex_')?aggregation?.hex?.cells:aggregation?.cells)||[],metric=strengthMapView(view)?'passing_strength':'support';
 let maximum=0;
 for(const cell of cells)for(const phase of phases){const value=cell.phases[phase]?.[metric];if(Number.isFinite(value))maximum=Math.max(maximum,value)}
 return maximum;
}
function mapOpacityDescription(view,maximum){
 const strength=strengthMapView(view),metric=strength?'average passing rank':'passing frequency';
 if($('map-normalize').checked&&maximum<=0)return 'No positive passing support is available; measured areas retain only the faint baseline.';
 return $('map-normalize').checked?`Opacity is normalised to the strongest displayed ${metric} (${strength?maximum.toFixed(3):(100*maximum).toFixed(1)+'%'}), using one factor across phases. The intensity slider sets its maximum opacity; values and colour proportions are unchanged. Turn off Normalise opacity for comparisons between images.`:
  `Opacity uses a fixed 0–1 ${metric} scale${strength?', capped at 1':''}, multiplied by the intensity slider.`;
}
function selectedMapView(){
 const mode=$('map-mode').value;
 return $('map-display').value==='hex'?(mode==='top'?'hex':supportMapView(mode)?'hex_'+mode:mode):mode;
}
function syncMapDisplay(){
 const mode=$('map-mode').value,select=$('map-display'),preferred=readPreference('tem-map-display','continuous');
 const choices=mode==='raw'?[['centres','Window centres']]:[['continuous','Continuous map'],...(mode==='top'||supportMapView(mode)?[['hex','Hex grid']]:[])];
 select.replaceChildren(...choices.map(([value,label])=>new Option(label,value)));
 select.value=choices.some(([value])=>value===preferred)?preferred:choices[0][0];
 select.disabled=choices.length===1;
}
const savedMapMode=readPreference('tem-map-mode','support');
if(['support','strength','spread','separate','samples','top','raw'].includes(savedMapMode))$('map-mode').value=savedMapMode;
syncMapDisplay();
function supportTriangleLegend(phases,palette,compact=false,strength=false,opacityHelp=''){
 const svg=el('svg',{viewBox:compact?'0 0 180 120':'0 0 300 220',width:compact?180:300,height:compact?120:220,class:'support-triangle',role:'img','aria-label':'Three-phase relative support colour key: '+phases.map(p=>phaseLabel(p)).join(', ')});
 svg.append(el('title',{},'Corners show one phase; edges mix two; the centre mixes all three equally. Relative display weights, not phase fractions. '+(opacityHelp||'Opacity shows the strongest '+(strength?'mean passing score (capped at 1).':'passing frequency.'))));
 svg.append(el('image',{x:compact?45:60,y:compact?19:24,width:compact?90:180,height:compact?78:156,href:supportTriangleImage(phases.map(p=>palette[p]))}));
 const labels=compact?[[90,13],[45,114],[135,114]]:[[150,15],[60,198],[240,198]];
 for(const [i,[x,y]]of labels.entries())svg.append(el('text',{x,y,fill:palette[phases[i]],'text-anchor':'middle','font-size':compact?11:12},phaseLabel(phases[i])));
 if(!compact)svg.append(el('text',{x:150,y:217,fill:'#94a5b8','text-anchor':'middle','font-size':11},`Relative ${strength?'strength':'support'} · colour only`));
 return svg;
}
function mapCentreMarkerSize(spacingPixels){return Math.max(5,spacingPixels*.28)}
function drawComponentCentres(group,showRim,symbolStyle,opacity){
 const maps=grid.component_hypotheses;
 if(!maps||grid.regions.some(r=>!r.component_display)||typeof PcaView==='undefined')return false;
 for(const [phase,hex]of Object.entries(phaseColors))PcaView.phaseColours[phase]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
 const visible=grid.regions.filter(r=>!r.rim||showRim),local=visible.map(r=>PcaView.componentState(r)),registry=PcaView.solutionRegistry(grid.id,maps.generation);
 const winning=PcaView.winningSolutions(maps,local,ZONE_SYMBOLS,registry),models=new Map(maps.models.map(m=>[m.id,m]));
 const mode=$('pca-map-mode').value,colourBy=$('pca-map-colour').value,showSymbols=symbolStyle!=='circle';
 const ids=grid.component_pool?.models,pool=maps.models.filter(m=>!ids||ids.includes(m.id));
 for(const [i,r]of visible.entries()){
  const state=local[i],style=PcaView.rawStyle(state,models,mode,colourBy),cx=r.roi.x+r.roi.w/2,cy=r.roi.y+r.roi.h/2;
  const size=mapCentreMarkerSize(grid.grid.spacing_nm/meta.pixel_x_nm),radius=size*.6;
  const node=el('g',{class:'grid-cell','data-id':r.id,'data-hypothesis':state.winner?.model??'',role:'img','aria-label':style.winner?PcaView.hypothesisIdentity(style.winner):'Unresolved'});group.append(node);
  // Keep the centre clickable even in symbol-only display.
  node.append(el('circle',{cx,cy,r:radius,fill:'transparent'}));
  if(symbolStyle!=='zone'||!state.winner)style.colours.forEach((colour,j)=>{
   const attrs={fill:`rgb(${colour})`,'fill-opacity':opacity*(symbolStyle==='circle'?.85:.35)};
   if(style.colours.length===1){node.append(el('circle',{cx,cy,r:radius,...attrs}));return}
   const a=-Math.PI/2+j*2*Math.PI/style.colours.length,b=-Math.PI/2+(j+1)*2*Math.PI/style.colours.length;
   node.append(el('path',{d:`M ${cx} ${cy} L ${cx+radius*Math.cos(a)} ${cy+radius*Math.sin(a)} A ${radius} ${radius} 0 ${b-a>Math.PI?1:0} 1 ${cx+radius*Math.cos(b)} ${cy+radius*Math.sin(b)} Z`,...attrs}));
  });
  if(pool.length>1&&style.ambiguous){const x=cx+radius*.5,y=cy-radius,s=size*.3;node.append(el('path',{d:`M ${x} ${y} h ${s} l ${-s} ${s} Z`,fill:'#fff','fill-opacity':opacity}))}
  if(showSymbols&&state.winner)node.append(el('text',{x:cx,y:cy,fill:`rgb(${PcaView.hypothesisColour(style.winner,colourBy)})`,'font-size':size,'stroke-width':size*.15,class:'zone-marker','aria-hidden':'true'},registry.get(state.winner.model)));
 }
 const legend=$('zone-legend');legend.hidden=false;PcaView.rawLegend(legend,pool,winning,{colourBy,showSymbols});
 for(const box of [$('component-hypothesis-list'),$('pca-hypothesis-list')])for(const row of box.querySelectorAll('tr[data-hypothesis]')){
  const entry=winning.find(e=>e.model.id===Number(row.dataset.hypothesis));row.querySelector('.pca-hypothesis-symbol').textContent=showSymbols&&entry?entry.symbol+' ':'';
 }
 return true;
}
function drawOverlapMap(){
 syncMapOpacityControl();
 hideRegionPreview();$('class-legend').hidden=true;$('zone-legend').hidden=true;
 $('map-colour-key').replaceChildren();$('map-colour-key').hidden=true;
 const group=$('grid-map');group.replaceChildren();
 if(zoneJob!==grid.id){zoneJob=grid.id;zoneSymbols=phaseMaps();$('map-phase').value='all'}
 const shown=phaseMaps();let componentCentres=false;
 const select=$('map-phase'),phases=analysisPhases(grid.settings),previous=select.value;
 const view=selectedMapView(),hexView=['hex','hex_support','hex_strength'].includes(view),topView=['hex','top'].includes(view),supportView=supportMapView(view),strength=strengthMapView(view),metric=strength?'passing_strength':'support',choices=supportView?['all',...phases]:phases;
 select.replaceChildren(...choices.map(phase=>{const o=document.createElement('option');o.value=phase;o.textContent=phase==='all'?`All phases (${phases.map(p=>phaseLabel(p)).join(' + ')})`:phaseLabel(phase);return o}));if(choices.includes(previous))select.value=previous;
 const phase=select.value,a=grid.aggregation,opacity=Number($('grid-opacity').value)/100,combined=supportView&&phase==='all';
 if(strength||topView)ensurePassingStrength(grid);
 const opacityMaximum=mapSupportScale(a,view,combined?phases:[phase]),opacityScale=opacityMaximum||1,opacityHelp=supportView?mapOpacityDescription(view,opacityMaximum):'';
 const metricName=strength?'mean passing score':'passing frequency',formatted=value=>strength?value.toFixed(3):(100*value).toFixed(1)+'%';
 $('map-mode').querySelector('option[value=spread]').disabled=grid.grid.passes<2;
 if(view==='spread'&&grid.grid.passes<2){$('map-mode').value='support';syncMapDisplay();drawOverlapMap();return}
 $('map-phase-label').hidden=['raw','samples','separate','hex','top'].includes(view);
 const symbolStyle=$('map-symbol').value;$('map-symbol-label').hidden=Boolean(a)&&view!=='raw';
 $('map-rim-label').hidden=Boolean(a)&&view!=='raw';
 $('map-show-rim').disabled=!grid.regions.some(r=>r.rim);
 const showRim=grid.state==='running'||$('map-show-rim').checked;
 $('overlap-key').textContent=topView?'Highest average passing score; failed/missing fits contribute zero. Fading uses that score on a fixed 0–1 scale. Blank areas are unmeasured. Click or hover to inspect a contributing FFT window.':view==='raw'?`Raw centres: ${symbolStyle==='circle'?'classification circles':'highest-ranked zone candidate'}; click to inspect the square FFT window`:view==='separate'?'Separately supported structures in the same window · 0% → 100%':view==='samples'?'Sampling density: darker to brighter = fewer to more windows':strength?'Average best passing rank per phase, weighted within each FFT footprint then averaged equally across placement passes. Failed/missing fits count as zero. Colour blends relative strength. Not a phase fraction or probability; blank = unmeasured.':combined?`${phases.map(p=>phaseLabel(p)).join(' + ')} passing frequency · colour blends relative support · not proof of coexisting structures · blank = unmeasured`:`${phaseLabel(phase)} ${view==='spread'?'placement disagreement':'passing frequency'} · dark 0% → phase colour 100% · blank = unmeasured`;
 if(!a&&view!=='raw')$('overlap-key').textContent+=' · showing raw centres until aggregation';
 if(supportView)$('overlap-key').textContent+=' '+opacityHelp;
 if($('show-grid').checked){
  if(a&&hexView){
   if(!a.hex){$('overlap-key').textContent='Rerun or reweight this map after restarting Workbench to generate averaged hex results.'}
   else{
    const clip=el('clipPath',{id:'hex-coverage-clip','shape-rendering':'crispEdges'});
    for(const {roi:r} of grid.regions)clip.append(el('rect',{x:r.x,y:r.y,width:r.w,height:r.h}));
    const tiles=el('g',{'clip-path':'url(#hex-coverage-clip)'});group.append(clip,tiles);
    for(const [index,cell] of a.hex.cells.entries()){
     const {winner}=topMapCell(cell),fit=cell.phases[winner];
     const blend=blendSupport((combined?phases:[phase]).map(p=>[phaseColors[p],cell.phases[p]?.[metric]??0]));
     const colour=view==='hex'?phaseColors[winner]||'#596778':blend.colour,value=view==='hex'?(fit?.passing_strength||0):blend.value;
     // Adjacent hexes must serialize shared edges identically: tiny floating
     // differences otherwise leave hairline gaps even with crisp rendering.
     const points=Array.from({length:6},(_,i)=>{const angle=(30+i*60)*Math.PI/180;return `${(cell.cx+a.hex.radius_x*Math.cos(angle)).toFixed(6)},${(cell.cy+a.hex.radius_y*Math.sin(angle)).toFixed(6)}`}).join(' ');
     const label=supportView?(combined?phases:[phase]).map(p=>`${p}: ${formatted(cell.phases[p]?.[metric]??0)} ${metricName}`).join(' · ')+` · ${cell.samples} windows, ${cell.passes} passes`:winner?`${winner} · passing score ${fit.passing_strength.toFixed(3)} · ${(fit.support*100).toFixed(1)}% passing · ${cell.samples} windows, ${cell.passes} passes`:'No candidate fits';
     const node=el('polygon',{points,fill:colour,'fill-opacity':opacity*(.15+.85*clamp(value/opacityScale,0,1)),stroke:'none','shape-rendering':'crispEdges',class:'grid-cell','data-id':cell.region_id,'aria-label':label,'data-hex-index':index,'data-support-view':supportView?'true':'false'});
     tiles.append(node);
    }
   }
  }else if(a&&view!=='raw'){
   const max=Math.max(1,...a.cells.map(c=>c.samples));
   for(const [cellIndex,cell] of a.cells.entries()){if(view==='spread'&&cell.passes<2)continue;
    if(topView){
     const {winner}=topMapCell(cell),fit=cell.phases[winner],value=fit?.passing_strength||0;
     const label=winner?`${winner} · passing score ${fit.passing_strength.toFixed(3)} · ${(fit.support*100).toFixed(1)}% passing · ${cell.samples} windows, ${cell.passes} passes`:'No candidate fits';
     group.append(el('rect',{x:cell.x*meta.width/a.width,y:cell.y*meta.height/a.height,width:meta.width/a.width,height:meta.height/a.height,fill:phaseColors[winner]||'#596778','fill-opacity':opacity*(.15+.85*clamp(value,0,1)),stroke:'none','shape-rendering':'crispEdges',class:'grid-cell','data-id':cell.region_id,'data-top-index':cellIndex,'aria-label':label}));
     continue;
    }
    if(combined){
     const blend=blendSupport(phases.map(p=>[phaseColors[p],cell.phases[p]?.[metric]??0]));
     const node=el('rect',{x:cell.x*meta.width/a.width,y:cell.y*meta.height/a.height,width:meta.width/a.width,height:meta.height/a.height,fill:blend.colour,'fill-opacity':opacity*(.15+.85*clamp(blend.value/opacityScale,0,1)),stroke:'none','shape-rendering':'crispEdges',class:'grid-cell','data-id':cell.region_id,'data-support-index':cellIndex});
     node.setAttribute('aria-label',phases.map(p=>`${phaseLabel(p)}: ${formatted(cell.phases[p]?.[metric]??0)}`).join(' · ')+` ${metricName}; ${cell.samples} windows, ${cell.passes} passes`);group.append(node);
     continue;
    }
    const value=view==='separate'?cell.separate_support:view==='samples'?cell.samples/max:cell.phases[phase]?.[view==='spread'?'spread':metric]??0;
    const colour=view==='separate'?'#d692fa':view==='samples'?'#00d9e8':phaseColors[phase]||'#aaa';
    const node=el('rect',{x:cell.x*meta.width/a.width,y:cell.y*meta.height/a.height,width:meta.width/a.width,height:meta.height/a.height,fill:value>0?colour:'#596778','fill-opacity':opacity*(.15+.85*clamp(value/opacityScale,0,1)),stroke:'none','shape-rendering':'crispEdges',class:'grid-cell','data-id':cell.region_id,...(supportView?{'data-support-index':cellIndex}:{})});
    node.setAttribute('aria-label',`${phaseLabel(phase)}: ${formatted(value)}${strength?' mean passing score':''}; ${cell.samples} windows, ${cell.passes} passes`);group.append(node);
   }
  }else if(grid.component&&(componentCentres=drawComponentCentres(group,showRim,symbolStyle,opacity))){
   // Component maps retain hypotheses and passing winners, rather than zones.
   $('overlap-key').textContent='Raw centres: highest-support passing hypothesis; symbols distinguish phase, zone and orientation. Click to inspect the original FFT window.';
  }else{
   for(const r of grid.regions){
    if(r.rim&&!showRim)continue;
    const cx=r.roi.x+r.roi.w/2,cy=r.roi.y+r.roi.h/2,size=mapCentreMarkerSize(grid.grid.spacing_nm/meta.pixel_x_nm);
    const entries=analysisPhases(grid.settings).map(phase=>({phase,model:r.best_zones?.[phase]})).filter(e=>e.model).sort((a,b)=>compareRank(a.model,b.model)).slice(0,1);
    const node=el('circle',{cx,cy,r:size*.6,fill:symbolStyle==='zone'&&entries.length?'transparent':colors[r.label]||'#aaa','fill-opacity':opacity*(symbolStyle==='circle'?.85:.35),class:'grid-cell','data-id':r.id});group.append(node);
    if(symbolStyle!=='circle')for(const [i,{phase,model}]of entries.entries()){
     const key=zoneKey(model),symbol=zoneSymbol(phase,key);
     group.append(el('text',{x:cx,y:cy+(i-(entries.length-1)/2)*size,fill:phaseColors[phase],'font-size':size,'stroke-width':size*.12,class:'zone-marker','fill-opacity':model.valid?1:.38,'stroke-opacity':model.valid?.85:.38,'aria-hidden':'true'},symbol));
     if(model.valid){if(!shown[phase].has(key))shown[phase].set(key,{model,count:0,passing:0,area:0});const e=shown[phase].get(key);e.count++;e.passing++;}
    }
   }
  }
 }
 if($('show-grid').checked){
  if((!a||view==='raw')&&!componentCentres){renderClassLegend(grid.regions.filter(r=>!r.rim||showRim));renderZoneLegend(shown)}
  else if(componentCentres){/* The shared hypothesis legend was rendered above. */}
  else{
   const legend=$('zone-legend');legend.replaceChildren();legend.hidden=true;
   if(topView){
    const cells=view==='hex'?(a.hex?.cells||[]).map(topMapCell):a.cells.map(topMapCell);
    const winners=phases.filter(p=>cells.some(c=>c.winner===p));
    if(winners.length){
     const host=$('map-colour-key'),help=document.createElement('span'),button=document.createElement('button'),key=document.createElement('span'),popup=document.createElement('span');
     help.className='settings-help';button.type='button';button.className='colour-key-button';button.setAttribute('aria-label','About best-match colours');key.className='map-phase-key';
     for(const p of winners){const name=document.createElement('span');name.dataset.phase=p;name.textContent=phaseLabel(p);name.style.color=phaseColors[p];key.append(name)}
     button.append(key);popup.className='settings-help-popup';popup.setAttribute('role','tooltip');popup.textContent=$('overlap-key').textContent;
     help.append(button,popup);host.append(help);host.hidden=false;
    }
   }else if(combined&&[2,3].includes(phases.length)){
    const host=$('map-colour-key'),help=document.createElement('span'),button=document.createElement('button'),popup=document.createElement('span');
    help.className='settings-help';button.type='button';button.className='colour-key-button';button.setAttribute('aria-label','About map colours');
    if(phases.length===3)button.append(supportTriangleLegend(phases,phaseColors,true,strength,opacityHelp));
    else{
     const key=document.createElement('span'),ramp=document.createElement('span');key.className='support-pair';ramp.className='support-pair-ramp';ramp.style.background=supportBlendGradient(phases,phaseColors);key.append(ramp);
     for(const p of phases){const label=document.createElement('span');label.textContent=phaseLabel(p);label.style.color=phaseColors[p];key.append(label)}button.append(key);
    }
    popup.className='settings-help-popup';popup.setAttribute('role','tooltip');
    popup.textContent=(phases.length===3?'Corners show one phase; edges mix two; the centre mixes all three equally. ':'Each end shows one phase; the middle shows equal support. ')+(strength?'Colour uses relative mean passing score. Failed/missing fits count as zero.':'Colour uses relative passing support.')+' '+opacityHelp+' These are display weights, not phase fractions. Blank areas are unmeasured. Hover a map cell for its separate phase values.';
    help.append(button,popup);host.append(help);host.hidden=false;
   }
   if(!topView&&!(combined&&[2,3].includes(phases.length))){
    const host=$('map-colour-key'),help=document.createElement('span'),button=document.createElement('button'),popup=document.createElement('span');
    help.className='settings-help';button.type='button';button.className='colour-key-button';button.setAttribute('aria-label','About map colours');
    for(const p of combined?phases:[phase]){
     const key=document.createElement('span'),name=document.createElement('span'),ramp=document.createElement('span');key.className='support-scalar';
     const colour=view==='separate'?'#d692fa':view==='samples'?'#00d9e8':phaseColors[p];
     name.textContent=view==='separate'?'Multiple-structure support':view==='samples'?'Sampling density':phaseLabel(p);name.style.color=colour;
     ramp.className='support-pair-ramp';ramp.style.background=`linear-gradient(to right,#596778,${colour})`;
     key.append(name,ramp);button.append(key);
    }
    popup.className='settings-help-popup';popup.setAttribute('role','tooltip');
    popup.textContent=$('overlap-key').textContent+(view==='samples'?` Maximum: ${Math.max(1,...a.cells.map(c=>c.samples))} contributing windows.`:view==='spread'?' Range: 0–100 percentage points.':'');
    help.append(button,popup);host.append(help);host.hidden=false;
   }
  }
 }
 renderGridSummary();updatePenaltyControls();
}
for(const id of ['map-mode','map-display','map-phase'])$(id).onchange=()=>{
 if(id==='map-mode'){writePreference('tem-map-mode',$('map-mode').value);if($('map-mode').value==='strength')$('map-phase').value='all';syncMapDisplay()}
 if(id==='map-display')writePreference('tem-map-display',$('map-display').value);
 if(grid?.grid.mode==='overlap')drawOverlapMap();
};
const savedMapSymbol=readPreference('tem-map-symbol','zone');if(['circle','both','zone'].includes(savedMapSymbol))$('map-symbol').value=savedMapSymbol;
$('map-symbol').onchange=()=>{writePreference('tem-map-symbol',$('map-symbol').value);if(grid?.grid.mode==='overlap')drawOverlapMap()};
$('map-show-rim').checked=readPreference('tem-map-show-rim',true)!==false;
$('map-show-rim').onchange=()=>{writePreference('tem-map-show-rim',$('map-show-rim').checked);if(grid?.grid.mode==='overlap')drawOverlapMap()};
$('map-normalize').checked=readPreference('tem-map-normalize',true)!==false;
$('map-normalize').onchange=()=>{writePreference('tem-map-normalize',$('map-normalize').checked);if(grid?.grid.mode==='overlap')drawOverlapMap()};
function syncZoneToggle(){
 // Display controls follow the existing map, or the selected mode before a run.
 $('show-zones').closest('label').hidden=(grid?.grid.mode??$('grid-mode').value)!=='standard'&&Boolean(grid?.grid.mode||overlapRequest());
}
function syncMapOpacityControl(){
 const available=!isDiffraction()&&!overlapPlanning()&&$('show-grid').checked&&grid?.regions.some(r=>r.leaf);
 $('grid-opacity').disabled=!available;
 const support=grid?.grid.mode==='overlap'&&supportMapView(selectedMapView());
 $('map-normalize-label').hidden=!support;
 $('map-normalize').disabled=!available||!grid?.aggregation;
}
function drawActiveGridWindows(group,job){
 const active=job?.state==='running'&&!job.cancelling?job.active_windows||[]:[];
 const keys=new Set();
 // Separate paint layers keep every spinner above every overlapping outline.
 let outlines=group.children[0],spinners=group.children[1];
 if(!outlines){outlines=el('g',{});spinners=el('g',{});group.append(outlines);group.append(spinners)}
 for(const roi of active){
  if(![roi.x,roi.y,roi.w,roi.h].every(Number.isFinite)||roi.w<=0||roi.h<=0)continue;
  const key=`${job.id}:${roi.x},${roi.y},${roi.w},${roi.h}`;keys.add(key);
  // Retain each spinner between polls so its animation never restarts.
  if([...spinners.children].some(node=>node.dataset.window===key))continue;
  const node=el('g',{'data-window':key});
  outlines.append(el('rect',{'data-window':key,x:roi.x,y:roi.y,width:roi.w,height:roi.h,fill:'none',stroke:'#fff','stroke-opacity':.4,'stroke-width':1,'vector-effect':'non-scaling-stroke'}));
  const spinner=$('fft-loading').querySelector('.tem-diffraction-loader').cloneNode(true);
  const size=Math.min(roi.w*.65,roi.h*.65,job.source.width*.045);
  spinner.classList.add('grid-window-spinner');
  spinner.prepend(el('circle',{cx:60,cy:60,r:57,fill:'#05090e','fill-opacity':.2}));
  spinner.setAttribute('x',roi.x+(roi.w-size)/2);spinner.setAttribute('y',roi.y+(roi.h-size)/2);
  spinner.setAttribute('width',size);spinner.setAttribute('height',size);
  spinner.style.width=size+'px';spinner.style.height=size+'px';
  node.append(spinner);spinners.append(node);
 }
 for(const layer of [outlines,spinners])for(const node of [...layer.children])if(!keys.has(node.dataset.window))node.remove();
 if(!keys.size){outlines.remove();spinners.remove()}
}
function drawComponentProgress(job){
 const group=$('grid-sampling-progress'),badge=$('component-map-progress');
 const progress=job?.component_progress,running=job?.state==='running'&&job?.grid?.component_method;
 badge.hidden=!running;
 if(!running){group.replaceChildren();return}
 const done=Number(progress?.completed)||0,total=Number(progress?.total)||0,stage=progress?.stage||'Preparing';
 $('component-map-stage').textContent=`${job.grid.component_method.toUpperCase()} · ${stage==='NMF iterations'?'Iterations':stage}${total&&!stage.startsWith('Preparing')&&stage!=='Decomposing spectra'?` · ${done}/${total}`:''}`;
 const bar=$('component-map-stage-bar');
 if(total&&stage!=='Decomposing spectra'&&!stage.startsWith('Preparing')){bar.max=total;bar.value=done}else bar.removeAttribute('value');
 if(stage!=='Sampling local FFTs'||!job.sampling_map){group.replaceChildren();return}
 let image=group.firstElementChild;
 if(!image){image=el('image',{x:0,y:0,preserveAspectRatio:'none'});group.append(image)}
 if(image.getAttribute('href')!==job.sampling_map)image.setAttribute('href',job.sampling_map);
 image.setAttribute('width',job.source.width);image.setAttribute('height',job.source.height);
}
function drawGrid(){
 document.dispatchEvent(new CustomEvent('tem-grid-view-updated'));
 const liveGrid=grid&&gridMatchesSource(grid)?grid:null;
 const sampling=liveGrid?.component_progress?.stage==='Sampling local FFTs'&&liveGrid.sampling_current;
 drawActiveGridWindows($('grid-active-windows'),sampling?{...liveGrid,active_windows:[liveGrid.sampling_current]}:liveGrid);
 drawComponentProgress(liveGrid);
 syncMapOpacityControl();
 $('map-colour-key').hidden=true;
 $('overlap-display').hidden=grid?.grid.mode!=='overlap';
 syncZoneToggle();
 if(grid?.grid.mode==='overlap'){drawOverlapMap();return}
 hideRegionPreview();renderClassLegend();
 if(zoneJob!==grid?.id){zoneJob=grid?.id;zoneSymbols=phaseMaps()}
 const shown=phaseMaps();
 const group=$('grid-map');group.replaceChildren();
 const showGrid=$('show-grid').checked,showZones=$('show-zones').checked&&!$('show-zones').disabled;
 if(!grid||(!showGrid&&!showZones)){renderZoneLegend(shown);renderGridSummary();updatePenaltyControls();return}
 for(const r of grid.regions){
  if(!r.leaf)continue;
  const e=el('rect',{x:r.roi.x,y:r.roi.y,width:r.roi.w,height:r.roi.h,fill:colors[r.label]||'#aaa',stroke:'none','shape-rendering':'crispEdges',class:'grid-cell','data-id':r.id,'fill-opacity':showGrid?Number($('grid-opacity').value)/100:0});
  const descriptions=[labels[r.label]];
  for(const phase of PHASES){const m=r.best_zones?.[phase];if(m)descriptions.push(`${phaseLabel(phase)} ${zoneLabel(m)} · ${m.score_basis==='joint_rank'?'supported by β + ω joint fit':m.valid?'passes screen':'below threshold'}`)}
  e.setAttribute('role','img');e.setAttribute('aria-label',descriptions.join(' · '));group.append(e);
  const rankedZones=analysisPhases(grid.settings).map(phase=>({phase,model:r.best_zones?.[phase]}))
   .filter(entry=>entry.model).sort((a,b)=>compareRank(a.model,b.model));
  if(showZones)for(const [i,{phase,model}]of rankedZones.entries()){
   const key=zoneKey(model),symbol=zoneSymbol(phase,key);
   const size=Math.min(r.roi.w*.25,r.roi.h*Math.min(.25,.65/rankedZones.length));
   const marker=el('text',{x:r.roi.x+r.roi.w*.5,y:r.roi.y+r.roi.h*((i+1)/(rankedZones.length+1)),
    fill:phaseColors[phase],'font-size':size,'stroke-width':size*.12,
    class:'zone-marker','data-phase':phase,'data-zone-key':key,'fill-opacity':model.valid?1:.38,'stroke-opacity':model.valid ? .85 : .38,
    'aria-hidden':'true'},symbol);
   group.append(marker);
   // Count only emitted passing markers; rejected alternatives remain faded on the map.
   if(!model.valid)continue;
   if(!shown[phase].has(key))shown[phase].set(key,{model,count:0,passing:0,area:0});
   const entry=shown[phase].get(key);entry.count++;entry.area+=r.roi.w*r.roi.h;if(model.valid)entry.passing++;
  }
 }
 renderZoneLegend(shown);renderGridSummary();updatePenaltyControls();
}
$('show-zones').checked=readPreference('tem-grid-zones',true)!==false;
$('show-zones').onchange=()=>{writePreference('tem-grid-zones',$('show-zones').checked);drawGrid()};
$('show-grid').onchange=drawGrid;
function updateGridOpacity(){
 const amount=Number($('grid-opacity').value);$('grid-opacity-value').textContent=amount+'%';
 if(grid?.grid.mode==='overlap'){drawOverlapMap();return}
 for(const cell of $('grid-map').querySelectorAll('.grid-cell'))cell.setAttribute('fill-opacity',$('show-grid').checked?amount/100:0);
}
$('grid-opacity').oninput=()=>{updateGridOpacity();writePreference('tem-grid-opacity',Number($('grid-opacity').value))};
const savedOpacity=readPreference('tem-grid-opacity',12);
if(Number.isFinite(savedOpacity))$('grid-opacity').value=clamp(savedOpacity,0,100);
updateGridOpacity();
function isGridRunning(){return gridStarting||Boolean(jobId&&(trackedGrid?.id===jobId?trackedGrid.state==='running':!grid||grid.state==='running'))}
let gridRestoreRequest=0,gridRestoring=false;
const gridViewerId=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
async function restoreLastMap(){
 if(!config?.saved_maps||!meta||isDiffraction()||isGridRunning())return;
 const serial=++gridRestoreRequest,source=sourceRequest,id=fileId;
 gridRestoring=true;$('run-grid').disabled=true;$('retry-map-save').hidden=true;
 $('grid-status').textContent='Restoring saved map…';
 try{
  const {job}=await api('maps/latest?file_id='+encodeURIComponent(id)+'&viewer='+gridViewerId+'&request='+source);
  if(serial!==gridRestoreRequest||source!==sourceRequest||isGridRunning())return;
  if(job&&gridMatchesSource(job)){
   trackedGrid=job;jobId=job.id;grid=job;rememberGrid(jobId);restoreGridControls(job);
   drawGrid();gridStatus(job);updateGridProgress(job);
   if(job.persistence?.state==='saving')poll(job.id);
  }else if(!grid)$('grid-status').textContent='Run grid to create a map. Completed maps save automatically for this image.';
 }catch(error){
  if(serial!==gridRestoreRequest||source!==sourceRequest)return;
  $('grid-status').textContent=error.message;
  $('retry-map-save').hidden=false;$('retry-map-save').textContent='Retry restore';
 }finally{if(serial===gridRestoreRequest){gridRestoring=false;$('run-grid').disabled=isGridRunning()||batchRunning||!meta||isDiffraction();updatePenaltyControls()}}
}
$('retry-map-save').onclick=async()=>{
 if(!grid||!jobId||$('retry-map-save').textContent==='Retry restore'){await restoreLastMap();return}
 const id=jobId;$('retry-map-save').disabled=true;
 try{const status=await api('maps/retry',{job_id:id});if(id!==jobId)return;trackedGrid=status;if(gridMatchesSource(status))grid=status;gridStatus(status)}
 catch(error){message(error.message,true)}finally{$('retry-map-save').disabled=false}
};
function gridSessionKey(){return 'tem-grid-session:'+(config.state_namespace||config.data_root)}
function rememberGrid(id){writePreference(gridSessionKey(),id)}
function gridMatchesSource(job){
 return Boolean(meta&&fileId===job.source.id&&['sha256_pixels','width','height','pixel_x_nm','pixel_y_nm'].every(key=>meta[key]===job.source[key]));
}
function restoreGridControls(job){
 applyRegionSettings(job.settings);
 const options=job.grid,overlap=options.mode==='overlap';
 $('grid-mode').value=options.component_method||(overlap?'overlap':'standard');
 restoreComponentControls(job.component);
 if(overlap){
  $('map-sample-edges').checked=options.sample_edges===true;
  for(const [id,key,fallback]of [['map-size-mode','size_mode','fixed_nm'],['map-spacing-mode','spacing_mode','fixed_nm'],['map-layout','layout','hex'],['map-passes','passes',1]])$(id).value=options[key]??fallback;
  for(const [id,key]of [['map-window','window_nm'],['map-window-percent','window_percent'],['map-spacing','spacing_nm'],['map-spacing-percent','spacing_percent']])if(options[key]!=null)$(id).value=options[key];
 }else{
  $('grid-count').value=options.count;$('adaptive').checked=options.adaptive;$('grid-min').value=options.minimum_nm;$('check-passing').checked=options.check_passing;
 }
 $('grid-workers').value=job.execution.requested_workers??job.execution.workers;
 if(!$('grid-workers').value)$('grid-workers').value=0;
 rememberBasicControls();updateGridSizeNote();
}
async function openInitialImage(){
 const latest=config.grid_job,remembered=readPreference(gridSessionKey(),null);
 const recovery=latest&&(latest.state==='running'||latest.id===remembered)?latest:null;
 const bookmark=WorkbenchWorkspace.bookmark($('source-filter').value,'diffraction');
 const lastImage=projectFiles().find(f=>f.id===(bookmark.file||readPreference(lastImageKey(),null)));
 const activeFile=recovery&&projectFiles().find(f=>f.id===recovery.source.id);
 const initial=lastImage||activeFile||projectFiles().find(f=>f.id===config.default_file)||projectFiles().find(f=>!f.raster||f.calibrated)||projectFiles()[0];
 if(initial){$('file-search').value='';renderFileList()}
 if(!recovery)rememberGrid(null);
 if(config.saved_maps&&recovery?.state==='running'){trackedGrid=recovery;jobId=recovery.id}
 if(initial){
  $('file').value=initial.id;
  const opening=openFile(),version=sourceRequest;
  await opening;if(version!==sourceRequest)return;
 }else{document.querySelector('.workspace').hidden=true;message('No diffraction images in this project. Choose another project or switch to AZtec.');}
 if(!recovery||(config.saved_maps&&recovery.state!=='running'&&grid))return;
 trackedGrid=recovery;jobId=recovery.id;rememberGrid(jobId);
 updateGridProgress(recovery);
 if(gridMatchesSource(recovery)){restoreGridControls(recovery);schedule(0)}
 $('run-grid').disabled=true;$('cancel-grid').disabled=recovery.state!=='running';updatePenaltyControls();
 $('grid-status').textContent='Reconnecting to grid…';
 await poll(jobId);
}
function reconnectGridToImage(){
 grid=trackedGrid?.regions&&gridMatchesSource(trackedGrid)?trackedGrid:null;
 if(grid)restoreGridControls(grid);
 drawGrid();
 if(trackedGrid)gridStatus(trackedGrid);
 $('run-grid').disabled=isGridRunning()||batchRunning||!meta||isDiffraction();
 $('cancel-grid').disabled=!isGridRunning()||!jobId||trackedGrid?.cancelling;
 updatePenaltyControls();
}
function gridStatus(status=grid){
 const grid=status;
 if(!grid)return;
 const progress=grid.component_progress,bar=$('grid-progress');bar.hidden=grid.state!=='running';
 if(progress?.stage==='Decomposing spectra'||progress?.stage?.startsWith('Preparing'))bar.removeAttribute('value');
 else if(progress?.total){bar.max=progress.total;bar.value=progress.completed||0}else{bar.max=Math.max(1,grid.processed+grid.pending);bar.value=grid.processed}
 reportJobError('grid',grid.id,grid.error?'Grid stopped: '+grid.error:'');
 $('grid-status').textContent=`${grid.processed} regions analysed · ${grid.pending} pending · ${grid.cancelling?'stopping':grid.state}${grid.execution?` · ${grid.execution.workers} worker${grid.execution.workers===1?'':'s'} · ${grid.execution.elapsed_seconds.toFixed(1)} s${grid.execution.status?' · '+grid.execution.status:''}`:''}${grid.error?' — '+grid.error:''}`+(grid.rescore?` · reweighted in ${(grid.rescore.elapsed_ms/1000).toFixed(2)} s using cached fits`:'');
 if(progress&&grid.state==='running')$('grid-status').textContent=`${grid.grid.component_method.toUpperCase()} · ${progress.stage} · ${progress.completed||0}/${progress.total||0} · ${grid.execution.elapsed_seconds.toFixed(1)} s`;
 const saved=grid.persistence;
 if(saved)$('grid-status').textContent+=saved.state==='saving'?' · Saving map…':saved.state==='error'?' · Map not saved: '+saved.error:saved.restored?' · Restored saved map':' · Map saved';
 if(grid.previous_engine)$('grid-status').textContent+=' · Saved with earlier analysis code; rerun to change fitting weights.';
 $('retry-map-save').hidden=saved?.state!=='error';$('retry-map-save').textContent='Retry save';
}
let gridPollTimer=null;
async function poll(id){
 if(id!==jobId)return;
 clearTimeout(gridPollTimer);
 try{
  const status=await api('job?id='+encodeURIComponent(id));if(id!==jobId)return;
  const matchingSource=gridMatchesSource(status),running=status.state==='running';
  trackedGrid=status;grid=matchingSource?status:null;updateGridProgress(status);
  drawGrid();gridStatus(status);
  if(!matchingSource)$('grid-status').textContent+=' · '+(config.files.some(f=>f.id===status.source.id)?'Another image is open; map hidden.':'Source image unavailable or changed; map hidden.');
  $('run-grid').disabled=running||batchRunning||!meta||isDiffraction();$('cancel-grid').disabled=!running||status.cancelling;
  if(running||status.persistence?.state==='saving')gridPollTimer=setTimeout(()=>poll(id),600);
  updatePenaltyControls();
 }catch(e){if(id===jobId){
  if(e.status===400||e.status===404){
   jobId=null;grid=null;trackedGrid=null;rememberGrid(null);clearJobProgress('grid');drawGrid();
   $('grid-status').textContent=e.message;$('run-grid').disabled=batchRunning||!meta||isDiffraction();$('cancel-grid').disabled=true;updatePenaltyControls();
  }else{
   reconnectJobProgress('grid');
   $('grid-status').textContent='Grid status unavailable; reconnecting… '+e.message;
   $('run-grid').disabled=true;$('cancel-grid').disabled=false;
   gridPollTimer=setTimeout(()=>poll(id),2000);
  }
 }}
}
$('run-grid').onclick=async()=>{
 if(!meta||isDiffraction()||isGridRunning()||gridRestoring||batchRunning)return;
 if(overlapRequest()&&!config?.overlap_maps){message('Restart TEM Workbench and reload to enable overlapping maps.',true);return}
 try{
  checkOverlapCapability();
  gridStarting=true;
  gridRestoreRequest++;
  rescoreRevision++;rescorePending=false;clearTimeout(rescoreTimer);
  hideRegionPreview();$('run-grid').disabled=true;$('clear-grid').disabled=true;$('cancel-grid').disabled=true;
  const d=await api('grid',{...requestBody(),count:Number($('grid-count').value),adaptive:$('adaptive').checked,minimum_nm:Number($('grid-min').value),check_passing:$('adaptive').checked&&$('check-passing').checked,workers:Number($('grid-workers').value),overlap:overlapRequest(),component:componentRequest()});
  gridStarting=false;trackedGrid=null;jobId=d.id;rememberGrid(jobId);grid=null;drawGrid();$('cancel-grid').disabled=false;$('save-grid').disabled=true;
  $('scale-penalty').disabled=true;$('scale-penalty-slider').disabled=true;$('peak-evidence-weight').disabled=true;$('peak-evidence-slider').disabled=true;$('missing-peak-weight').disabled=true;$('missing-peak-slider').disabled=true;poll(jobId);
 }catch(e){gridStarting=false;$('run-grid').disabled=batchRunning||isDiffraction();message(e.message,true);updatePenaltyControls()}
};
$('cancel-grid').onclick=async()=>{try{await api('cancel',{job_id:jobId});$('cancel-grid').disabled=true}catch(e){message(e.message,true)}};
$('clear-grid').onclick=()=>{
 const id=jobId,running=isGridRunning();
 gridRestoreRequest++;gridRestoring=false;$('retry-map-save').hidden=true;
 rescoreRevision++;rescorePending=false;clearTimeout(rescoreTimer);
 jobId=null;trackedGrid=null;rememberGrid(null);clearJobProgress('grid');grid=null;drawGrid();
 $('run-grid').disabled=batchRunning||isDiffraction();$('cancel-grid').disabled=true;
 $('grid-status').textContent='Grid cleared. Run grid to create a new map.';
 $('grid-progress').hidden=true;
 if(id&&running)api('cancel',{job_id:id}).catch(e=>message(e.message,true));
 if(config?.saved_maps&&meta)api('maps/forget',{file_id:fileId}).catch(e=>message('The map was cleared from view, but its saved copy could not be removed. '+e.message,true));
};
const exportButtonTimers=new Map();
const exportNotice=WorkbenchExportNotice.show;
const jobProgressCards=new Map();
function syncJobProgressHost(){
 const dock=$('job-progress'),host=[...document.querySelectorAll('dialog:modal')].at(-1)||document.body;
 if(dock.parentElement!==host)host.append(dock);
 dock.hidden=!jobProgressCards.size;
 if(dock.showPopover&&!dock.hidden&&!dock.matches(':popover-open'))dock.showPopover();
 if(dock.hidePopover&&dock.hidden&&dock.matches(':popover-open'))dock.hidePopover();
 document.documentElement.style.setProperty('--job-progress-height',dock.hidden?'0px':(dock.getBoundingClientRect().height+10)+'px');
}
function clearJobProgress(kind){
 const card=jobProgressCards.get(kind);if(!card)return;
 clearTimeout(card.timer);clearTimeout(card.confirmTimer);card.container.remove();jobProgressCards.delete(kind);syncJobProgressHost();
}
function syncJobCancel(card){
 card.cancel.hidden=card.data.state!=='running';
 card.cancel.disabled=Boolean(card.cancelling||card.data.cancelling);
 card.cancel.textContent=card.cancel.disabled?'Stopping…':card.confirming?'Confirm cancel':'Cancel';
 card.cancel.title=card.confirming?'Click again to stop this job. Completed results are kept.':'Stop this job; a second click confirms.';
}
async function cancelProgressJob(kind){
 const card=jobProgressCards.get(kind);if(!card||card.data.state!=='running'||card.cancelling||card.data.cancelling)return;
 if(!card.confirming){
  card.confirming=true;card.confirmTimer=setTimeout(()=>{card.confirming=false;syncJobCancel(card)},5000);syncJobCancel(card);return;
 }
 clearTimeout(card.confirmTimer);card.confirming=false;card.cancelling=true;syncJobCancel(card);
 const id=card.data.id;
 try{
  if(card.data.cancelHandler)await card.data.cancelHandler();
  else if(kind==='grid'){await api('cancel',{job_id:id});if(jobId===id)$('cancel-grid').disabled=true}
  else renderBatch(await api('batch/cancel',{}));
 }catch(e){card.cancelling=false;syncJobCancel(card);message(e.message,true)}
}
function setJobProgress(kind,data){
 let card=jobProgressCards.get(kind);
 if(data.state!=='running'&&!card)return;
 if(!card){
  const container=document.createElement('div'),button=document.createElement('button'),cancel=document.createElement('button'),title=document.createElement('strong'),name=document.createElement('span'),detail=document.createElement('span'),progress=document.createElement('progress');
  container.className='job-progress-card';container.dataset.kind=kind;
  button.type='button';button.className='job-progress-open';cancel.type='button';cancel.className='job-progress-cancel';cancel.onclick=()=>cancelProgressJob(kind);
  name.className='job-progress-name';detail.className='job-progress-detail';progress.max=1;
  button.append(title,name,detail,progress);button.onclick=()=>returnToJob(kind);
  container.append(button,cancel);card={container,button,cancel,title,name,detail,progress,timer:null};jobProgressCards.set(kind,card);$('job-progress').append(container);
 }
 if(card.data?.id!==data.id){card.cancelling=false;card.confirming=false;clearTimeout(card.confirmTimer)}
 const changed=card.data?.id!==data.id||card.data?.state!==data.state;
 card.data=data;card.title.textContent=data.title;card.name.textContent=data.name;card.detail.textContent=data.detail;
 if(data.state!=='running'){card.confirming=false;clearTimeout(card.confirmTimer)}
 syncJobCancel(card);
 card.button.title=data.tooltip+' Click to return to this image.';
 card.progress.setAttribute('aria-label',data.title+' progress');
 if(Number.isFinite(data.fraction))card.progress.value=clamp(data.fraction,0,1);else card.progress.removeAttribute('value');
 if(changed){
  clearTimeout(card.timer);card.timer=null;
  if(data.state!=='running')card.timer=setTimeout(()=>clearJobProgress(kind),5000);
 }
 syncJobProgressHost();
}
function updateGridProgress(status){
 const count=Number(status.processed)||0,total=count+(Number(status.pending)||0),running=status.state==='running';
 const progress=status.component_progress;
 setJobProgress('grid',{id:status.id,state:status.state,cancelling:status.cancelling,sourceId:status.source.id,name:status.source.name||status.source.id,
  title:(status.grid?.component_method?.toUpperCase()||'Grid')+' · '+(status.cancelling?'stopping':status.state),detail:progress&&running?`${progress.stage} · ${progress.completed||0}/${progress.total||0}`:`${count} analysed${running?' · '+(total-count)+' pending':''}`,
  fraction:progress&&running?(progress.stage==='Decomposing spectra'||progress.stage?.startsWith('Preparing')?null:progress.total?progress.completed/progress.total:null):total?count/total:running?null:1,tooltip:status.execution?`${status.execution.workers} workers · ${status.execution.elapsed_seconds.toFixed(1)} s.`:'Grid analysis continues while you browse.'});
}
function updateBatchProgress(data){
 const finished=Number(data.finished)||0,total=Number(data.total)||0,current=data.current_grid;
 const count=Number(current?.processed)||0,pending=Number(current?.pending)||0;
 const fraction=current?.state==='running'&&count+pending?Math.min(.99,count/(count+pending)):0;
 const sourceId=data.live_grid?.source.id||data.selected_file_ids?.[finished];
 setJobProgress('batch',{id:data.started_at||data.output_directory,state:data.state,sourceId,
  title:'Batch · '+data.state,name:data.current||data.live_grid?.source.name||'Batch grids',
  detail:`${finished}/${total} images${current?.component_progress?' · '+current.component_progress.stage:current?' · '+count+' regions analysed':''}`,fraction:total?(finished+fraction)/total:null,
  tooltip:$('batch-eta').textContent||'The current image updates as the batch advances.'});
}
function reconnectJobProgress(kind){
 const card=jobProgressCards.get(kind);if(card){card.detail.textContent='Reconnecting…';card.button.title='Status is temporarily unavailable. The analysis may still be running. Click to return to the image.'}
}
async function returnToJob(kind){
 const card=jobProgressCards.get(kind),id=card?.data.sourceId;if(!card)return;
 if(card.data.openHandler){await card.data.openHandler();return}
 for(const dialog of [...document.querySelectorAll('dialog:modal')].reverse())dialog.close();
 if(id&&config?.files.some(f=>f.id===id)){
  if(fileId!==id||!meta){clearFileSearch();$('file').value=id;await openFile();if(fileId!==id)return}
  if(kind==='grid'){reconnectGridToImage();$('overview').scrollIntoView({block:'start',behavior:'smooth'})}
 }else if(kind==='grid'){message('The grid is still tracked, but its source image is unavailable.',true);return}
 if(kind==='batch'){$('batch-panel').open=true;($('batch-live').hidden?$('batch-panel'):$('batch-live')).scrollIntoView({block:'center',behavior:'smooth'})}
}
new ResizeObserver(syncJobProgressHost).observe($('job-progress'));
document.addEventListener('close',()=>{if(jobProgressCards.size)syncJobProgressHost()},true);
document.addEventListener('toggle',event=>{if(event.target.tagName==='DIALOG'&&jobProgressCards.size)syncJobProgressHost()},true);
function beginExport(id,title){
 const button=$(id);clearTimeout(exportButtonTimers.get(id));
 button.dataset.exportLabel??=button.textContent;button.dataset.exportState='busy';button.setAttribute('aria-busy','true');button.disabled=true;button.textContent='Exporting…';
 exportNotice(title,'Preparing the file…');
}
function finishExport(id,path,error=null){
 const button=$(id);button.removeAttribute('aria-busy');button.dataset.exportState=error?'error':'saved';button.textContent=error?'Export failed':'✓ Saved';
 if(error){message(error,true);exportNotice('Export failed',error,'error')}
 else{const name=path.split(/[\\/]/).pop();exportNotice('✓ Export saved · '+name,path,'saved');message('Saved: '+path)}
 exportButtonTimers.set(id,setTimeout(()=>{button.textContent=button.dataset.exportLabel;delete button.dataset.exportState},5000));
}
async function save(body,id){
 if($(id).dataset.exportState==='busy')return;
 beginExport(id,'Exporting results…');
 try{const data=await api('save',body);finishExport(id,data.path)}catch(e){finishExport(id,null,e.message)}
 finally{if(id==='save-grid')updatePenaltyControls();else $(id).disabled=!result||busy||pending}
}
$('save-region').onclick=()=>{if(result)save({file_id:fileId,roi:result.roi,settings:result.settings},'save-region')};$('save-grid').onclick=()=>{if(jobId)save({job_id:jobId},'save-grid')};
function syncMapLoading(){
 const show=Boolean(meta&&grid&&jobId&&!isDiffraction()&&(componentPoolPending===grid.id||rescorePending||(rescoreBusy&&rescoreJobId===jobId)));
 $('map-loading').hidden=!show;
 $('overview').setAttribute('aria-busy',String(show));
}
function updatePenaltyControls(){
 const automatic=$('scenario').value.startsWith('auto_'),running=isGridRunning();
 $('omega-falloff-field').hidden=!enabledPhases.includes('OMEGA');
 $('omega-falloff').disabled=$('omega-falloff-slider').disabled=running||!config?.omega_positional_falloff;
 $('reset-scale').disabled=running||rescoreBusy||rescorePending;
 const disabled=!config?.grid_rescore||!automatic||running;
 const ratioMode=$('scenario').value==='auto_hcp_ratio';
 $('ca-penalty-field').hidden=!ratioMode;
 $('ca-penalty').disabled=disabled||!ratioMode;$('ca-penalty-slider').disabled=$('ca-penalty').disabled;
 document.querySelector('label[for=scale-penalty]').textContent=ratioMode?'Overall scale penalty per 5%':'Scale penalty per 5%';
 $('scale-penalty').ariaDescription=ratioMode?'Squared log change, normalized to log(1.05). A ×1.05 or ÷1.05 overall reciprocal scale change costs this weight. Zero disables it.':'Automatic fitting only. A uniform 5% adjustment costs this weight; 10% costs four times as much. Zero disables it.';
 const unknown=$('material').value==='unknown';
 if(unknown||document.activeElement!==$('scale-penalty'))$('scale-penalty').value=effectiveScalePenalty().toFixed(2);$('scale-penalty-slider').value=effectiveScalePenalty();
 $('scale-penalty').disabled=disabled||unknown;$('scale-penalty-slider').disabled=disabled||unknown;
 if(unknown)$('scale-penalty').ariaDescription='Disabled for Unknown material; HCP/ω c/a penalty remains separate.';
 $('peak-falloff-label').textContent='Missing half-weight, '+reciprocalUnit();
 $('peak-falloff').disabled=!config?.peak_evidence_falloff||running;$('peak-falloff-slider').disabled=$('peak-falloff').disabled;
 $('peak-evidence-weight').disabled=!config?.peak_evidence||!config?.grid_rescore||running;$('peak-evidence-slider').disabled=$('peak-evidence-weight').disabled;
 $('missing-peak-weight').disabled=!config?.separate_peak_penalties||!config?.grid_rescore||running;$('missing-peak-slider').disabled=$('missing-peak-weight').disabled;
 $('dd-weight').disabled=!config?.double_diffraction_scoring||running;$('dd-slider').disabled=$('dd-weight').disabled;
 $('brightness-grouping-field').hidden=false;
 $('brightness-grouping-weight').disabled=!(isDiffraction()?config?.brightness_grouping:config?.fft_brightness_grouping)||running;$('brightness-grouping-slider').disabled=$('brightness-grouping-weight').disabled;
 const mismatch=Boolean(grid&&((grid.settings.scale_mode!=='fixed'&&effectiveScalePenalty()!==grid.settings.scale_penalty_strength)||(grid.settings.scale_mode==='auto_hcp_ratio'&&caPenalty!==(grid.settings.ca_penalty_strength??.10))||(config?.peak_evidence&&peakEvidenceWeight!==grid.settings.peak_evidence_weight||(config?.separate_peak_penalties&&missingPeakWeight!==(grid.settings.missing_peak_weight??grid.settings.peak_evidence_weight))||(config?.fft_brightness_grouping&&brightnessGroupingWeight!==(grid.settings.brightness_grouping_weight??.1))||(config?.double_diffraction_scoring&&ddWeight!==(grid.settings.double_diffraction_weight??0))||(config?.peak_evidence_falloff&&peakFalloff!==(grid.settings.peak_evidence_half_weight_nm_inv??0)))));
 const updating=rescorePending||rescoreBusy||Boolean(grid&&componentPoolPending===grid.id);
 syncMapLoading();
 $('grid-map').classList.toggle('stale',updating||mismatch);
 $('save-grid').disabled=!grid||running||updating||mismatch||$('save-grid').dataset.exportState==='busy';syncMapExportControls();
 $('clear-grid').disabled=!grid&&!jobId;
 const note=$('penalty-note');
 note.textContent=unknown?'Unknown material: overall scale penalty is off. HCP/ω c/a and peak-evidence penalties still apply.':!config?.peak_evidence?'Restart TEM Workbench and reload to enable prediction-site evidence.':running?'Finish or cancel this grid to adjust ranking weights.':updating?'Updating the map from cached fits…':mismatch?'This map still shows its previous weights; adjust a control again to retry.':grid?'Updates labels, symbols and totals from cached fits. Existing cell boundaries stay fixed.':automatic?'Zero disables a weight. Scale cost favours smaller adjustments; peak evidence checks weak and missing spots.':'Fixed scale has no scale penalty. Weak-peak bonus and missing-peak penalty are independent; zero disables only that term.';
}
function penaltyChanged(input){
 if(!input.value)return;
 const value=Number(input.value);
 const falloff=['peak-falloff','peak-falloff-slider'].includes(input.id),missing=['missing-peak-weight','missing-peak-slider'].includes(input.id),dd=['dd-weight','dd-slider'].includes(input.id);
 if(!Number.isFinite(value)||value<0||value>(falloff?30:missing?2:dd?1:.5)){message(falloff?'Use a half-weight radius from 0 to 30 nm⁻¹ (0 = off).':missing?'Use a missing-peak penalty from 0 to 2.':dd?'Use a double-diffraction weight from 0 to 1.':'Use a ranking weight from 0 to 0.5.',true);return}
 if(falloff){peakFalloff=value;if(input.id==='peak-falloff-slider')$('peak-falloff').value=value;else $('peak-falloff-slider').value=value;writePreference('tem-peak-falloff',value)}
 else if(dd){ddWeight=value;if(input.id==='dd-slider')$('dd-weight').value=value.toFixed(2);else $('dd-slider').value=value;writePreference('tem-dd-weight',value)}
 else if(['brightness-grouping-weight','brightness-grouping-slider'].includes(input.id)){brightnessGroupingWeight=value;if(input.id==='brightness-grouping-slider')$('brightness-grouping-weight').value=value.toFixed(2);else $('brightness-grouping-slider').value=value;writePreference('tem-brightness-grouping-weight',value)}
 else if(missing){missingPeakWeight=value;if(input.id==='missing-peak-slider')$('missing-peak-weight').value=value.toFixed(2);else $('missing-peak-slider').value=value;writePreference('tem-missing-peak-weight',value)}
 else if(['peak-evidence-weight','peak-evidence-slider'].includes(input.id)){peakEvidenceWeight=value;if(input.id==='peak-evidence-slider')$('peak-evidence-weight').value=value.toFixed(2);else $('peak-evidence-slider').value=value;writePreference('tem-peak-evidence-weight',value)}
 else if(['ca-penalty','ca-penalty-slider'].includes(input.id)){caPenalty=value;if(input.id==='ca-penalty-slider')$('ca-penalty').value=value.toFixed(2);else $('ca-penalty-slider').value=value;writePreference('tem-ca-penalty',value)}
 else{scalePenalty=value;if(input.id==='scale-penalty-slider')$('scale-penalty').value=value.toFixed(2);else $('scale-penalty-slider').value=value;writePreference('tem-scale-penalty',value)}
 queuePenaltyUpdate();
}
function queuePenaltyUpdate(){
 rescoreRevision++;clearTimeout(rescoreTimer);
 rescorePending=Boolean(jobId&&grid?.can_rescore);
 updatePenaltyControls();if(meta)schedule(150);
 if(rescorePending)rescoreTimer=setTimeout(rescoreGrid,140);
}
function resetScaleControls(){
 if(isGridRunning()||rescoreBusy||rescorePending)return;
 const mode=config?.scale_modes?.includes('auto_hcp_ratio')?'auto_hcp_ratio':config?.scale_modes?.includes('auto_hcp_ac')?'auto_hcp_ac':'1';
 const refit=$('scenario').value!==mode||Number($('model-scale').value)!==1||Number($('omega-falloff').value)!==1;
 $('omega-falloff').value=$('omega-falloff-slider').value=1;writePreference('tem-omega-falloff',1);
 $('scenario').value=mode;$('model-scale').value='1.000';
 scalePenalty=caPenalty=peakEvidenceWeight=missingPeakWeight=brightnessGroupingWeight=.10;ddWeight=0;peakFalloff=8;
 for(const [field,slider,key,value]of [
  ['scale-penalty','scale-penalty-slider','tem-scale-penalty',scalePenalty],
  ['ca-penalty','ca-penalty-slider','tem-ca-penalty',caPenalty],
  ['peak-evidence-weight','peak-evidence-slider','tem-peak-evidence-weight',peakEvidenceWeight],
  ['missing-peak-weight','missing-peak-slider','tem-missing-peak-weight',missingPeakWeight],
  ['brightness-grouping-weight','brightness-grouping-slider','tem-brightness-grouping-weight',brightnessGroupingWeight],
  ['dd-weight','dd-slider','tem-dd-weight',ddWeight],['peak-falloff','peak-falloff-slider','tem-peak-falloff',peakFalloff]
 ]){$(field).value=field==='peak-falloff'?value:value.toFixed(2);$(slider).value=value;writePreference(key,value)}
 calibrationView();rememberCalibration();
 if(refit)invalidateAnalysisSettings();else queuePenaltyUpdate();
 message('Scale fitting defaults restored.');
}
$('reset-scale').onclick=resetScaleControls;
async function rescoreGrid(){
 if(rescoreBusy||!rescorePending)return;
 const id=jobId,version=rescoreRevision,strength=effectiveScalePenalty(),evidenceWeight=peakEvidenceWeight,missingWeight=missingPeakWeight,brightnessWeight=brightnessGroupingWeight,ddStrength=ddWeight,caWeight=caPenalty,falloff=peakFalloff;
 rescoreBusy=true;rescoreJobId=id;rescorePending=false;updatePenaltyControls();
 try{
  const status=await api('rescore-grid',{job_id:id,scale_penalty_strength:strength,peak_evidence_weight:evidenceWeight,...(config?.separate_peak_penalties?{missing_peak_weight:missingWeight}:{}),...(config?.fft_brightness_grouping?{brightness_grouping_weight:brightnessWeight}:{}),...(config?.double_diffraction_scoring?{double_diffraction_weight:ddStrength}:{}),ca_penalty_strength:caWeight,peak_evidence_half_weight_nm_inv:falloff});
  if(id===jobId&&version===rescoreRevision){trackedGrid=status;grid=status;drawGrid();gridStatus()}
 }catch(e){if(id===jobId&&version===rescoreRevision)message(e.message,true)}
 finally{
  rescoreBusy=false;rescoreJobId=null;updatePenaltyControls();
  if(rescorePending){clearTimeout(rescoreTimer);rescoreTimer=setTimeout(rescoreGrid,0)}
 }
}
const savedOmegaFalloff=Number(readPreference('tem-omega-falloff',1));
$('omega-falloff').value=$('omega-falloff-slider').value=Number.isFinite(savedOmegaFalloff)?clamp(savedOmegaFalloff,1,5):1;
for(const id of ['omega-falloff','omega-falloff-slider'])$(id).oninput=()=>{
 const value=Number($(id).value);if(!$(id).value||!Number.isFinite(value)||value<1||value>5)return;
 $('omega-falloff').value=$('omega-falloff-slider').value=value;writePreference('tem-omega-falloff',value);
 invalidateAnalysisSettings();updatePenaltyControls();
};
const savedFalloff=readPreference('tem-peak-falloff',8);
if(Number.isFinite(savedFalloff)&&savedFalloff>=0&&savedFalloff<=30)peakFalloff=savedFalloff;
$('peak-falloff').value=peakFalloff;$('peak-falloff-slider').value=peakFalloff;
$('peak-falloff').onblur=()=>{$('peak-falloff').value=peakFalloff};
const savedCaPenalty=readPreference('tem-ca-penalty',.10);
if(Number.isFinite(savedCaPenalty)&&savedCaPenalty>=0&&savedCaPenalty<=.5)caPenalty=savedCaPenalty;
$('ca-penalty').value=caPenalty;$('ca-penalty-slider').value=caPenalty;
$('ca-penalty').onblur=()=>{$('ca-penalty').value=caPenalty};
const savedPenalty=readPreference('tem-scale-penalty',.10);
if(Number.isFinite(savedPenalty)&&savedPenalty>=0&&savedPenalty<=.5)scalePenalty=savedPenalty;
$('scale-penalty').value=scalePenalty;
$('scale-penalty-slider').value=$('scale-penalty').value;
const savedEvidenceWeight=readPreference('tem-peak-evidence-weight',.10);
if(Number.isFinite(savedEvidenceWeight)&&savedEvidenceWeight>=0&&savedEvidenceWeight<=.5)peakEvidenceWeight=savedEvidenceWeight;
$('peak-evidence-weight').value=peakEvidenceWeight;$('peak-evidence-slider').value=peakEvidenceWeight;
$('peak-evidence-weight').onblur=()=>{$('peak-evidence-weight').value=peakEvidenceWeight};
const savedMissingWeight=readPreference('tem-missing-peak-weight',peakEvidenceWeight);
missingPeakWeight=Number.isFinite(savedMissingWeight)&&savedMissingWeight>=0&&savedMissingWeight<=2?savedMissingWeight:peakEvidenceWeight;
$('missing-peak-weight').value=missingPeakWeight;$('missing-peak-slider').value=missingPeakWeight;
$('missing-peak-weight').onblur=()=>{$('missing-peak-weight').value=missingPeakWeight};
const savedDDWeight=readPreference('tem-dd-weight',0);
ddWeight=Number.isFinite(savedDDWeight)&&savedDDWeight>=0&&savedDDWeight<=1?savedDDWeight:0;
$('dd-weight').value=ddWeight;$('dd-slider').value=ddWeight;$('dd-weight').onblur=()=>{$('dd-weight').value=ddWeight};
const savedBrightnessWeight=readPreference('tem-brightness-grouping-weight',.10);
brightnessGroupingWeight=Number.isFinite(savedBrightnessWeight)&&savedBrightnessWeight>=0&&savedBrightnessWeight<=.5?savedBrightnessWeight:.10;
$('brightness-grouping-weight').value=brightnessGroupingWeight;$('brightness-grouping-slider').value=brightnessGroupingWeight;
$('brightness-grouping-weight').onblur=()=>{$('brightness-grouping-weight').value=brightnessGroupingWeight};
for(const id of ['scale-penalty','scale-penalty-slider','ca-penalty','ca-penalty-slider','peak-evidence-weight','peak-evidence-slider','missing-peak-weight','missing-peak-slider','brightness-grouping-weight','brightness-grouping-slider','dd-weight','dd-slider','peak-falloff','peak-falloff-slider'])$(id).oninput=()=>penaltyChanged($(id));
$('scale-penalty').onblur=()=>{$('scale-penalty').value=effectiveScalePenalty().toFixed(2)};
const REFERENCE_CONTROLS={'hcp-a':'hcp_a','hcp-c':'hcp_c','bcc-a':'bcc_a','fcc-a':'fcc_a','ort-a':'ort_a','ort-b':'ort_b','ort-c':'ort_c','omega-a':'omega_a','omega-c':'omega_c'};
function spectrumCrystalModels(data=result,choice=$('overlay').value){
 if(!data)return [];
 let models=choice==='custom'?[...chosenFits].flatMap(key=>key.startsWith('phase-')?[data.models[Number(key.slice(6))]]:key.startsWith('linked-')?[data.beta_omega?.components?.find(c=>c.id===key.slice(7)&&c.active)?.vector_model]:[]):overlayModels(data,choice,{vectors:true});
 const seen=new Set();
 return models.filter(m=>m&&PHASES.includes(m.phase)).map(m=>data.beta_omega?.components?.some(c=>c.id!=='beta'&&c.vector_model===m)?{...m,linked_parent_rotation:true}:m).sort((a,b)=>Number(Boolean(b.valid))-Number(Boolean(a.valid))||(b.score??0)-(a.score??0)).filter(m=>{const key=JSON.stringify([m.phase,m.zone_3index,m.predicted_nodes??m.rotation_deg]);if(seen.has(key))return false;seen.add(key);return true});
}
function syncCrystalViewerControl(){
 if(typeof CrystalViewer==='undefined')return;
 if(typeof syncLiveCrystal==='function')syncLiveCrystal();
 const button=$('view-fft-crystal');if(!button)return;
 const models=currentCrystalModels();button.disabled=busy||pending||!result||!fftRaw||!models.length;
 button.title=busy||pending?'Waiting for the current fit':models.length?'Open '+models.map(m=>phaseLabel(m.phase)+' '+zoneLabel(m)).join(' / ')+' in the fitted FFT orientation':'Select a crystal pattern overlay to view its structure';
}
function currentCrystalModels(){const models=spectrumCrystalModels();return models.length?models:spectrumCrystalModels(result,'all')}
function openCurrentCrystalViewer(anchor){
 const available=!busy&&!pending&&result&&fftRaw;
 CrystalViewer.open(available?{models:currentCrystalModels(),settings:result.settings,anchor}:{anchor});
}
$('browse-crystals').onclick=()=>openCurrentCrystalViewer($('browse-crystals'));
$('view-fft-crystal').onclick=()=>{if(!busy&&!pending&&result&&fftRaw&&currentCrystalModels().length)openCurrentCrystalViewer($('view-fft-crystal'))};
let materialDefaultPreset=readPreference('tem-reference-preset','titanium');
function materialView(){
 const selected=$('material').value,preset=config?.material_presets?.[selected];
 if(preset){materialDefaultPreset=selected;writePreference('tem-reference-preset',selected)}
 const resetPreset=config?.material_presets?.[materialDefaultPreset]||config?.material_presets?.titanium;
 $('reset-material').disabled=!resetPreset;
 $('reset-material').title='Restore '+(resetPreset?.name||materialDefaultPreset)+' lattice constants';
 // Preserve older explicit phase choices by exposing them as a custom comparison.
 if(selected!=='unknown'&&preset&&(Object.entries(REFERENCE_CONTROLS).some(([id,key])=>Math.abs(Number($(id).value)-preset.references[key])>1e-9)||enabledPhases.some(phase=>!materialAvailablePhases(selected).includes(phase))))$('material').value='custom';
 syncReferenceControls();
 syncPhaseControlLabels();
 syncOverlayMenus();
 $('phase-search-note').textContent=phaseSearchDescription();
 const note=config?.material_presets?.[$('material').value]?.note??'Custom reference cells. Changing the material or a reference recalculates this region; rerun any grid.';
 $('material-note').textContent=note+'\nCubic: a = b = c; HCP/ω: a = b, γ = 120°. Dimensions in nm.';
 if(config)$('library-note').textContent=`Exploratory ${materialAvailablePhases().map(p=>phaseLabel(p)).join('/')} comparison from a finite library of ${config.template_count||46} zone-axis templates. Untested orientations and other structures can affect the result; candidate labels are not confirmed phase identities.`;
}
function invalidateAnalysisSettings(delay=0){
 if(!meta)return;
 // A scan on another source keeps its captured settings while this image is edited.
 if(isGridRunning()&&(!trackedGrid||!gridMatchesSource(trackedGrid))){grid=null;drawGrid();schedule(delay);return}
 if(isGridRunning())api('cancel',{job_id:jobId}).catch(e=>message(e.message,true));
 rescoreRevision++;rescorePending=false;clearTimeout(rescoreTimer);jobId=null;trackedGrid=null;rememberGrid(null);clearJobProgress('grid');grid=null;drawGrid();$('save-grid').disabled=true;$('run-grid').disabled=batchRunning||isDiffraction();$('cancel-grid').disabled=true;
 $('grid-status').textContent='Settings changed. Run a new grid to use these settings.';schedule(delay);
}
function updateStrengthMode(){
 $('fft-effective-cutoff').hidden=true;
 $('fft-strength-mode').querySelector('option[value=geometry]').disabled=!config?.fft_auto_geometry;
 if(config&&!config.fft_auto_geometry&&$('fft-strength-mode').value==='geometry')$('fft-strength-mode').value='auto';
 const automatic=$('fft-strength-mode').value!=='manual';
 $('fft-strength-mode').disabled=!config?.fft_auto_strength;
 $('fft-min-strength').disabled=!config?.fft_detection_controls||automatic;
 $('fft-min-strength').hidden=automatic;
 $('fft-min-strength-slider').hidden=automatic;
 $('fft-min-strength-slider').disabled=$('fft-min-strength').disabled;
 $('fft-min-strength-slider').value=$('fft-min-strength').value;
 $('fft-auto-strength-value').hidden=!automatic;
 $('fft-auto-strength-value').textContent=config?.fft_auto_strength?'Choosing…':'Restart required';
 $('fft-auto-strength-status').hidden=!automatic||isDiffraction();
 $('fft-auto-strength-status').textContent=automatic?'Auto chooses the strength for each region; the manual value is ignored.':'';
}
function renderEffectiveCutoff(data){
 const output=$('fft-effective-cutoff'),s=data.spectrum;
 const cutoff=s?.profile_threshold,strength=s?.minimum_peak_enrichment,floor=s?.detection_threshold_floor,fraction=s?.fraction_threshold;
 output.hidden=data.image_kind==='diffraction'||!Number.isFinite(cutoff)||!Number.isFinite(strength);
 if(output.hidden)return;
 const effective=Math.max(cutoff,strength),close=(a,b)=>Math.abs(a-b)<1e-9;
 const sources=[];
 if(close(strength,effective))sources.push('Strength');
 if(close(cutoff,effective)){
  if(Number.isFinite(floor)&&close(floor,cutoff))sources.push('Floor');
  if(Number.isFinite(fraction)?close(fraction,cutoff):Number.isFinite(floor)&&cutoff>floor)sources.push('Fraction');
  if(!sources.length)sources.push('Detector');
 }
 output.textContent=`${sources.join(' + ')} → ${effective.toFixed(3)}`;
 const fractionText=Number.isFinite(fraction)?fraction.toFixed(3):Number.isFinite(floor)&&cutoff>floor?cutoff.toFixed(3):'not recorded';
 output.title=`Cutoff set by ${sources.join(' and ').toLowerCase()}. Fraction cutoff: ${fractionText}; floor: ${Number.isFinite(floor)?floor.toFixed(3):'not recorded'}; minimum strength: ${strength.toFixed(3)}. All use the smoothed, background-subtracted log-power signal. The highest value controls admission; peaks must exceed the detector cutoff. Lowering a non-limiting value will not admit more peaks. Separation and maximum profiles also apply.${s.auto_peak_strength?' Auto selected the strength; the manual value is ignored.':''}`;
}
function renderAutoStrength(data){
 renderEffectiveCutoff(data);
 const info=data.spectrum.auto_peak_strength,output=$('fft-auto-strength-status');
 output.hidden=!info||data.image_kind==='diffraction';
 if(!info)return;
 $('fft-auto-strength-value').textContent=info.status==='optimized'?`Selected ${info.selected_strength.toFixed(3)}`:'Unavailable';
 output.textContent=info.status==='optimized'?`Auto strength: ${info.selected_strength.toFixed(3)} · ${info.tested_sets} peak sets compared${info.objective==='geometry'?' · geometry objective'+(info.selection==='no_geometry'?' · no supported geometry':''):' · dominant-pattern selection'+(info.selection==='passing'?'':' · no passing fit')}`:'Auto strength unavailable: check enabled phases and image sampling.';
}
function updateFFTWindowControls(){
 const polygon=Boolean(roi?.polygon),tukey=$('fft-window').value==='tukey';
 $('fft-tukey-control').hidden=!tukey;
 $('fft-tukey-value').textContent=Math.round(Number($('fft-tukey-alpha').value)*100)+'%';
 $('fft-window').disabled=polygon||Boolean(config&&!config.fft_processing);
 $('fft-window').title=polygon?'Polygon edge fading replaces this crop window.':config&&!config.fft_tukey?'Restart Workbench to enable Tukey tapering.':'';
 $('fft-window').querySelector('option[value=tukey]').disabled=Boolean(config&&!config.fft_tukey);
 $('fft-tukey-alpha').disabled=polygon||Boolean(config&&!config.fft_tukey);
}
let fftTaperAdjusting=false;
$('fft-tukey-alpha').oninput=()=>{
 updateFFTWindowControls();
 if($('fft-tukey-alpha').disabled)return;
 fftTaperAdjusting=true;
 // Keep FFT previews flowing, but wait for a pause before expensive matching.
 clearTimeout(timer);timer=null;
 invalidateAnalysisSettings(250);
};
function resetFFTControls(){
 let changed=false;
 for(const [id,value]of [['threshold',.35],['fft-g-min',2.5],['g-max',10],...Object.entries(FFT_DETECTOR_CONTROLS).map(([id,[key,value]])=>[id,value])]){
  changed||=$(id).value===''||Number($(id).value)!==value;$(id).value=value;
 }
 changed||=$('fft-window').value!=='tukey'||Number($('fft-tukey-alpha').value)!==.5||!$('fft-mean').checked;
 $('fft-window').value='tukey';$('fft-tukey-alpha').value=.5;$('fft-mean').checked=true;updateFFTWindowControls();
 changed||=$('fft-strength-mode').value!=='manual';$('fft-strength-mode').value='manual';updateStrengthMode();
 fittingLimitsLocal=Boolean(savedFittingLimits());
 rememberBasicControls();
 // Explicit reset also repairs older persisted limits; preserve named image overrides.
 writePreference('tem-basic-settings',{...readPreference('tem-basic-settings',{}),'fft-g-min':2.5,'g-max':10});
 syncFittingOverrideButtons();if(changed)invalidateAnalysisSettings();message('FFT defaults restored.');
}
$('reset-fft').onclick=resetFFTControls;
$('reset-material').onclick=()=>{
 const key=config?.material_presets?.[materialDefaultPreset]?materialDefaultPreset:'titanium';
 const preset=config?.material_presets?.[key];if(!preset)return;
 for(const [id,name]of Object.entries(REFERENCE_CONTROLS))$(id).value=preset.references[name];
 $('material').value=key;
 const supported=enabledPhases.filter(phase=>materialAvailablePhases(key).includes(phase));
 setPhaseSelection(supported.length||!enabledPhases.length?supported:materialPhases());
 materialView();rememberBasicControls();calibrationView();updatePenaltyControls();invalidateAnalysisSettings();
 message('Material lattice defaults restored.');
};
$('material').onchange=()=>{
 const preset=config?.material_presets?.[$('material').value];
 if(preset)for(const [id,key]of Object.entries(REFERENCE_CONTROLS))$(id).value=preset.references[key];
 if($('material').value==='unknown'&&!$('scenario').value.startsWith('auto_')){$('scenario').value='auto_hcp_ratio';rememberCalibration()}
 setPhaseSelection(config?.phase_selection?materialPhases():PHASES);materialView();rememberBasicControls();calibrationView();updatePenaltyControls();invalidateAnalysisSettings();
};
for(const id of ['scenario','model-scale',...Object.keys(REFERENCE_CONTROLS),'fft-g-min','g-max','threshold',...Object.keys(FFT_DETECTOR_CONTROLS),'fft-window','fft-tukey-alpha','fft-mean','fft-strength-mode'])$(id).onchange=()=>{
 if(id==='fft-window'||id==='fft-tukey-alpha'){fftTaperAdjusting=false;clearTimeout(timer);timer=null;updateFFTWindowControls()}
 if(id==='fft-strength-mode'||id==='fft-min-strength')updateStrengthMode();
 if(id==='model-scale'&&(!$('model-scale').value||!Number.isFinite(Number($('model-scale').value))||Number($('model-scale').value)<.85||Number($('model-scale').value)>1.15)){
  if(meta)restoreCalibration();message('Use a model size between 0.850 and 1.150.',true);return;
 }
 for(const key of [...Object.keys(REFERENCE_CONTROLS),'fft-g-min','g-max','threshold',...Object.keys(FFT_DETECTOR_CONTROLS)]){
  if($(key).value===''||!validControlNumber(key,Number($(key).value))){const [low,high]=BASIC_NUMBERS[key];message(`Enter a value between ${low} and ${high} for ${$(key).closest('label').firstChild.textContent.trim()}.`,true);return}
 }
 const inner=isDiffraction()?diffractionSettings.exclude_radius_nm_inv:Number($('fft-g-min').value);
 if(inner>=Number($('g-max').value)){message('Central exclusion must be smaller than the outer fitting limit.',true);return}
 if(id in REFERENCE_CONTROLS){if($('material').value!=='unknown')$('material').value='custom';materialView()}
 if(id==='scenario'||id==='model-scale'){calibrationView();rememberCalibration()}
 if(id==='g-max'&&isDiffraction())syncDetectorControls();
 rememberBasicControls();invalidateAnalysisSettings();
};
$('fft-min-strength').oninput=()=>{
 const field=$('fft-min-strength');
 if(field.value!==''&&field.validity.valid)$('fft-min-strength-slider').value=field.value;
};
$('fft-min-strength-slider').oninput=()=>{$('fft-min-strength').value=$('fft-min-strength-slider').value};
$('fft-min-strength-slider').onchange=()=>{$('fft-min-strength').value=$('fft-min-strength-slider').value;$('fft-min-strength').onchange()};
$('model-scale').oninput=()=>{
 const field=$('model-scale'),value=Number(field.value);
 if(!field.readOnly&&field.value&&Number.isFinite(value)&&value>=.85&&value<=1.15)field.onchange();
};
$('file').onchange=openFile;
async function start(){try{config=await api('config');await WorkbenchWorkspace.configure(config);const legacyImage=config.files.find(f=>f.id===readPreference(lastImageKey(),null));if(legacyImage&&!WorkbenchWorkspace.bookmark(legacyImage.source_id||'demo','diffraction').file)WorkbenchWorkspace.remember(legacyImage.source_id||'demo','diffraction',{file:legacyImage.id});if(WorkbenchWorkspace.get('active_project',null)===null)WorkbenchWorkspace.set('active_project',readPreference('tem-source-filter:'+config.state_namespace,''));$('app-version').textContent=config.app_version?(config.app_version==='development'?'Development':'v'+config.app_version):'Version unavailable';$('app-version').title=config.app_version?'Running analysis engine version; restart Workbench after updating.':'This backend predates version reporting. Restart Workbench, then reload this page.';populateBatchProjects();populateBatchFolders();configureDiffractionWorkers();$('grid-mode').querySelector('option[value=overlap]').disabled=!config.overlap_maps;for(const mode of ['pca','nmf'])$('grid-mode').querySelector('option[value='+mode+']').disabled=!config.component_grid;$('file-search').value='';$('engine-note').hidden=Boolean(config.batch_folder_summaries&&config.batch_overlap_maps&&config.overlap_maps&&config.reciprocal_peak_edit_radii&&config.manual_diffraction_peaks&&config.batch_grids&&config.fft_auto_geometry&&config.diffraction_workers&&config.parallel_grid&&config.grid_rescore&&config.grid_zones&&config.peak_evidence&&config.peak_evidence_falloff&&config.check_passing&&config.fft_processing&&config.fft_tukey&&config.refinement_policy==='passing-children-v2'&&config.folder_picker&&config.saved_regions&&config.direct_diffraction==='direct-spots-v2'&&config.diffraction_translation==='shared-center-v1'&&config.region_previews&&config.spectrum_exports&&config.map_exports&&config.phases?.includes('OMEGA')&&config.adjustable_fitting_band&&config.adjustable_inner_limit&&config.material_presets&&config.phase_selection&&config.fft_detection_controls&&config.fft_auto_strength&&config.fft_detector_view&&config.sidecar_previews&&config.delete_regions&&config.scale_modes?.includes('auto_hcp_ratio'));$('grid-workers').disabled=!config.parallel_grid;$('grid-workers').options[0].textContent=`Auto (${config.grid_workers_default||1})`;for(const option of $('grid-workers').options)option.disabled=Number(option.value)>(config.grid_workers_max||8);if($('grid-workers').selectedOptions[0]?.disabled)$('grid-workers').value='0';$('reset-fft').disabled=!(config.fft_detection_controls&&config.fft_processing);for(const id of Object.keys(FFT_DETECTOR_CONTROLS))$(id).disabled=!config.fft_detection_controls;updateStrengthMode();if(!config.phase_selection)setPhaseSelection(PHASES);for(const phase of PHASES){const field=$(phase.toLowerCase()+'-color');field.querySelector('option[value=disabled]').disabled=!config.phase_selection;field.disabled=!config.phases?.includes(phase)}$('fft-mean').disabled=!config.fft_processing;if(!config.fft_processing)$('fft-mean').checked=true;updateFFTWindowControls();$('fft-processing-note').textContent=config.fft_detection_controls?'Changes recalculate the region; run a new grid afterwards. Separation also respects the crop-window peak width.':'Restart TEM Workbench to enable all FFT detection controls.';$('g-max').disabled=!config.adjustable_fitting_band;for(const id of ['material',...Object.keys(REFERENCE_CONTROLS)])$(id).disabled=!config.material_presets;$('fft-g-min').disabled=!config.adjustable_inner_limit;$('material').querySelector('option[value=unknown]').disabled=!config.material_presets?.unknown;materialView();$('show-zones').disabled=!config.grid_zones;updatePenaltyControls();updateGridSizeNote();for(const mode of ['auto_uniform','auto_hcp_ac','auto_hcp_ratio'])$('scenario').querySelector('option[value="'+mode+'"]').disabled=!config.scale_modes?.includes(mode);if(!config.fft_log16){$('fft-curve').value='log';$('fft-curve').disabled=true}const savedFavorites=readPreference(favoriteKey(),[]);favorites=new Set(Array.isArray(savedFavorites)?savedFavorites.filter(id=>typeof id==='string'):[]);renderFavorites();$('connection').textContent='Local Python · connected';$('data-path').textContent='Data: '+config.data_root;$('output-path').textContent='Results: '+config.output_root;setupFolderControls();renderFavorites();await loadSavedRegions();renderFileList();await openInitialImage();}catch(e){$('connection').textContent='Disconnected';message(e.message,true)}}


// Reuse the displayed spectrum and overlays; hovering never requests analysis.
let spectrumHoverTimer=null,spectrumHoverFrame=null,spectrumHoverPointer=null;
function hideSpectrumHover(){
 clearTimeout(spectrumHoverTimer);spectrumHoverTimer=null;
 cancelAnimationFrame(spectrumHoverFrame);spectrumHoverFrame=null;spectrumHoverPointer=null;
 $('spectrum-hover').hidden=true;$('spectrum-hover-content').replaceChildren();$('spectrum-hover-edits').replaceChildren();
}
function spectrumHoverPoint(){
 const pointer=spectrumHoverPointer,snapshot=peakEditing()?editSnapshot():result;
 if(!pointer?.source?.isConnected||!snapshot||!fftRaw||(!peakEditing()&&(busy||pending||spectrumLoading)))return null;
 const matrix=pointer.source.getScreenCTM();if(!matrix)return null;
 const point=new DOMPoint(pointer.x,pointer.y).matrixTransform(matrix.inverse());
 if(point.x<0||point.x>420||point.y<0||point.y>420)return null;
 return {x:point.x,y:point.y,scale:Math.hypot(matrix.a,matrix.b)};
}
function positionSpectrumHover(){
 spectrumHoverFrame=null;
 const point=spectrumHoverPoint();if(!point){hideSpectrumHover();return}
 const card=$('spectrum-hover'),view=$('spectrum-hover-view'),{x,y}=spectrumHoverPointer;
 const size=view.getBoundingClientRect().width,span=size/(point.scale*3);
 view.setAttribute('viewBox',`${point.x-span/2} ${point.y-span/2} ${span} ${span}`);
 // A small open crosshair identifies the cursor without hiding its centre pixel.
 const arm=10*span/size,gap=3*span/size;
 $('spectrum-hover-cross').setAttribute('d',`M${point.x-arm} ${point.y}h${arm-gap}M${point.x+gap} ${point.y}h${arm-gap}M${point.x} ${point.y-arm}v${arm-gap}M${point.x} ${point.y+gap}v${arm-gap}`);
 const snapshot=peakEditing()?editSnapshot():result,ex=snapshot.spectrum.extent,gx=ex[0]+point.x/420*(ex[1]-ex[0]),gy=ex[3]-point.y/420*(ex[3]-ex[2]);
 $('spectrum-hover-coords').textContent=`gₓ ${gx.toFixed(2)} · gᵧ ${gy.toFixed(2)} ${reciprocalUnit()}`;
 const box=card.getBoundingClientRect(),margin=8,offset=18;
 // The right image's preview stays upper-left; viewport edges only clamp it.
 card.style.left=clamp(x-offset-box.width,margin,Math.max(margin,innerWidth-box.width-margin))+'px';
 card.style.top=clamp(y-offset-box.height,margin,Math.max(margin,innerHeight-box.height-margin))+'px';
}
function showSpectrumHover(){
 spectrumHoverTimer=null;
 if(!spectrumHoverPoint()){hideSpectrumHover();return}
 const card=$('spectrum-hover'),content=$('spectrum-hover-content');
 // A modal is in the browser's top layer; its loupe must be there too.
 ($('fft-zoom').open?$('fft-zoom'):document.body).append(card);
 content.replaceChildren($('fft-image').cloneNode(true),$('fft-overlay').cloneNode(true));
 for(const node of content.querySelectorAll('[id]'))node.removeAttribute('id');
 for(const node of content.querySelectorAll('title'))node.remove();
 $('spectrum-hover-title').textContent=detectorToolLabel()||(isDiffraction()?'Diffraction':'FFT');
 card.hidden=false;positionSpectrumHover();
 syncSpectrumHoverRadii();
 // Keep enlarged markers in the same animation phase as the source view.
 const originals=$('fft-overlay').querySelectorAll('.spectrum-marker');
 content.querySelectorAll('.spectrum-marker').forEach((marker,index)=>{
  const original=originals[index]?.getAnimations()[0],copy=marker.getAnimations()[0];
  if(original&&copy&&original.currentTime!==null)copy.currentTime=original.currentTime;
 });
}
function hoverSpectrum(event){
 if(event.pointerType==='touch'||(event.buttons&&!peakEditing())){hideSpectrumHover();return}
 const source=event.currentTarget===$('fft')?$('fft'):$('fft-zoom-view').querySelector('svg');
 if(spectrumHoverPointer?.source!==source)hideSpectrumHover();
 spectrumHoverPointer={source,x:event.clientX,y:event.clientY};
 if(!spectrumHoverPoint()){hideSpectrumHover();return}
 if($('spectrum-hover').hidden){if(spectrumHoverTimer===null)spectrumHoverTimer=setTimeout(showSpectrumHover,180)}
 else if(spectrumHoverFrame===null)spectrumHoverFrame=requestAnimationFrame(positionSpectrumHover);
}
function pressSpectrumPreview(event){
 if(event.pointerType==='touch')hideSpectrumHover();
 else if(peakEditing())hoverSpectrum(event);
}
function syncSpectrumHoverRadii(){
 const host=$('spectrum-hover-edits');host.replaceChildren();
 if($('spectrum-hover').hidden||!peakEditing())return;
 const rings=spectrumHoverPointer?.source?.querySelector('.manual-snap-overlay');
 if(rings)host.append(clonePreviewOverlay(rings,spectrumHoverPointer.source,$('spectrum-hover-view')));
}
for(const id of ['fft','fft-zoom-view']){
 $(id).addEventListener('pointermove',hoverSpectrum);
 $(id).addEventListener('pointerdown',pressSpectrumPreview);
 for(const event of ['pointerleave','pointercancel'])$(id).addEventListener(event,hideSpectrumHover);
}
document.addEventListener('scroll',hideSpectrumHover,true);
window.addEventListener('resize',hideSpectrumHover);
window.addEventListener('blur',hideSpectrumHover);
document.addEventListener('keydown',event=>{if(event.key==='Escape')hideSpectrumHover()});

function syncFFTZoom(){
 if(!$('fft-zoom').open||radiusDrag)return;
 const previous=$('fft-zoom-view').querySelector('svg');
 if(!peakEditing())hideSpectrumHover();
 const copy=$('fft').cloneNode(true);
 for(const attribute of ['id','tabindex','aria-haspopup','aria-controls'])copy.removeAttribute(attribute);
 copy.setAttribute('role','img');copy.setAttribute('aria-label',isDiffraction()?'Enlarged diffraction pattern with current spots and crystal overlays':'Enlarged FFT with current peaks and crystal overlays');
 for(const child of copy.querySelectorAll('[id]'))child.removeAttribute('id');
 copy.classList.add('fft-enlarged');$('fft-zoom-view').replaceChildren(copy);
 if(spectrumHoverPointer?.source===previous)spectrumHoverPointer.source=copy;
 if(snapPointer?.svg===previous)snapPointer.svg=copy;
 syncSpectrumLegendZoom();drawSnapOverlays();
}
function openFFTZoom(){
 if(!(result||displayedDiffraction)||!fftRaw||!$('fft-image').getAttribute('href'))return;
 hideSpectrumHover();
 if(!$('fft-zoom').open)$('fft-zoom').showModal();
 syncFFTZoom();$('fft-zoom-close').focus();
}
$('fft').addEventListener('click',e=>editSpectrumPeak(e,$('fft')));
$('fft-zoom-view').addEventListener('click',e=>editSpectrumPeak(e,$('fft-zoom-view').querySelector('svg')));

$('fft-zoom-close').onclick=()=>{hideSpectrumHover();$('fft-zoom').close()};
$('fft-zoom').addEventListener('click',e=>{
 if(e.target!==$('fft-zoom'))return;
 const bounds=$('fft-zoom').getBoundingClientRect();
 if(e.clientX<bounds.left||e.clientX>bounds.right||e.clientY<bounds.top||e.clientY>bounds.bottom)$('fft-zoom').close();
});
$('fft-zoom').addEventListener('close',()=>{if($('fft-zoom').open)return;hideSpectrumHover();$('fft-zoom-view').replaceChildren();$('fft').focus({preventScroll:true})});

let catalogueRevision=null, cataloguePolling=false;
const seenFileEvents=new Set();
const folderBrowser=WorkbenchProjectTools.browser(api);
const chooseFolder=target=>{if(config?.folder_picker)folderBrowser.choose(target)};
const projectSettings=WorkbenchProjectTools.sources({api,getConfig:()=>config,chooseFolder,browseFolder:options=>folderBrowser.open(options),
 onRename:async data=>{config.sources=data.sources;await WorkbenchWorkspace.configure(config);renderProjectFilter();populateBatchProjects();populateBatchFolders();applyCatalogue(data)},
 onSave:async()=>{await start();message('Project sources and outputs saved.')}});
const openProjectSettings=()=>WorkbenchProjectTools.showSources($('folders-panel'));
$('open-project-settings').onclick=openProjectSettings;
$('project-settings-close').onclick=()=>$('folders-panel').close();
function showFileEvents(events){
 const fresh=events.filter(event=>{const key=JSON.stringify(event);if(seenFileEvents.has(key))return false;seenFileEvents.add(key);return true});
 if(!fresh.length)return;
 const moved=fresh.filter(e=>e.paths.length),missing=fresh.filter(e=>!e.paths.length);
 exportNotice('Image locations changed',[
  ...moved.map(e=>`${e.old[0]||e.id} → ${e.paths[0]}`),
  ...missing.map(e=>`Unavailable: ${e.old[0]}. Saved work retained.`)
 ].join('\n'),'saved');
}
function applyCatalogue(data){
 showFileEvents(data.events||[]);
 if(catalogueRevision===data.revision&&JSON.stringify(config.files)===JSON.stringify(data.files))return;
 const selected=$('file').value;
 config.files=data.files;catalogueRevision=data.revision;
 populateBatchProjects();populateBatchFolders();renderFileList();renderFavorites();
 if(matchingFiles().some(f=>f.id===selected))$('file').value=selected;
 else if(selected){$('file').value='';exportNotice('Image unavailable','The open result is retained. Reconnect its source folder or choose another image.','saved')}
 if($('image-browser').open)renderImageBrowser();
 window.RepeatRegions?.refresh();
 if(meta){const row=config.files.find(f=>f.id===meta.id);if(row){meta.name=row.name;$('source-title').textContent=meta.name}}
}
setInterval(async()=>{
 if(!config?.file_tracking||document.hidden||cataloguePolling)return;
 cataloguePolling=true;
 try{applyCatalogue(await api('catalogue'))}catch{/* reconnect on next poll */}finally{cataloguePolling=false}
},5000);

function setupFolderControls(){
 $('download-demo-pack').disabled=!config.demo_download;
 const savedDemoLink=readPreference('tem-demo-pack-url','');
 $('demo-pack-url').value=typeof savedDemoLink==='string'&&savedDemoLink.trim()?savedDemoLink:$('demo-pack-url').defaultValue;
 if(config.demo_download){renderDemoDownload(config.demo_job);if(config.demo_job?.state==='running')pollDemoDownload()}
 if(!config.files.length)offerDemoDownload();
 for(const id of ['browse-data','browse-output','apply-folders','refresh-files'])$(id).disabled=!config.folder_picker;
 $('folder-data').value=config.data_root;$('folder-output').value=config.output_root;projectSettings.render();renderProjectFilter();catalogueRevision=config.catalogue_revision;showFileEvents(config.file_events||[]);
 if(!config.folder_picker)$('folders-note').textContent='Restart TEM Workbench to enable folder selection.';
 $('browse-images').disabled=false;
 window.RepeatRegions?.configure();
 $('acquisition-map-open').disabled=!config.acquisition_map||!config.files.length;
 renderPreviewProgress(config.preview_job);
 if(config.preview_job?.state==='running')pollPreviewGeneration();
}
let previewPollTimer=null,previewStarting=false;
function renderPreviewProgress(status){
 const running=status?.state==='running';
 for(const id of ['generate-previews','browser-previews']){
  $(id).disabled=!config?.sidecar_previews||running||previewStarting;
  $(id).title=config?.sidecar_previews?'Save missing PNG previews beside the linked DM4 files; existing PNGs are kept.':'Restart TEM Workbench to enable preview generation';
 }
 $('cancel-previews').hidden=!running;
 $('apply-folders').disabled=!config?.folder_picker||running;
 const text=status?`${running?'Generating previews':status.state==='cancelled'?'Preview generation cancelled':'Previews complete'} · ${status.processed}/${status.total} files · ${status.created} saved · ${status.skipped} existing · ${status.failed} failed${status.current?' · '+status.current:''}`:
  'Save 1400 px previews beside each DM4 with the same name. Existing PNGs are kept.';
 for(const id of ['preview-progress','browser-preview-progress'])$(id).textContent=text;
 $('preview-errors').hidden=!status?.errors?.length;$('preview-error-list').replaceChildren();
 for(const error of status?.errors||[]){const li=document.createElement('li');li.textContent=error;$('preview-error-list').append(li)}
}
async function pollPreviewGeneration(){
 clearTimeout(previewPollTimer);
 try{
  const status=await api('previews');renderPreviewProgress(status);
  if(status?.state==='running'){previewPollTimer=setTimeout(pollPreviewGeneration,800);return}
  const latest=await api('config');config.files=latest.files;config.preview_job=status;renderFileList();
  if($('image-browser').open)renderImageBrowser();
  if(status)exportNotice(status.state==='cancelled'?'Preview generation cancelled':'PNG previews complete',`${status.created} saved · ${status.skipped} existing · ${status.failed} failed. Saved beside the source DM4 files.`,'saved');
 }catch(error){for(const id of ['preview-progress','browser-preview-progress'])$(id).textContent=error.message;previewPollTimer=setTimeout(pollPreviewGeneration,3000)}
}
async function generatePreviews(){
 if(!config?.sidecar_previews||previewStarting)return;
 previewStarting=true;renderPreviewProgress(null);
 try{const status=await api('previews',{});renderPreviewProgress(status);pollPreviewGeneration()}
 catch(error){previewStarting=false;renderPreviewProgress(null);message(error.message,true)}
 finally{previewStarting=false}
}
$('generate-previews').onclick=generatePreviews;$('browser-previews').onclick=generatePreviews;
$('cancel-previews').onclick=async()=>{try{await api('previews/cancel',{});pollPreviewGeneration()}catch(error){message(error.message,true)}};
let imageBrowserFolderRoot=null;
function imageBrowserFolder(file){
 if(file.folder!==undefined)return file.folder;
 const path=file.id.replaceAll('\\','/');return path.includes('/')?path.slice(0,path.lastIndexOf('/')):'.';
}
function syncImageBrowserFolders(){
 const select=$('image-browser-folder'),project=$('source-filter').value,root=(config.state_namespace||config.data_root||'')+':'+project,key='tem-image-browser-folder:'+root;
 const previous=imageBrowserFolderRoot===root?select.value:WorkbenchWorkspace.bookmark(project,'diffraction').browserFolder||readPreference(key,'');imageBrowserFolderRoot=root;
 const counts=new Map();
 for(const file of projectFiles()){
  const folder=imageBrowserFolder(file);
  if(folder==='.')counts.set('.',(counts.get('.')||0)+1);
  else{const parts=folder.split('/');for(let i=1;i<=parts.length;i++){const parent=parts.slice(0,i).join('/');counts.set(parent,(counts.get(parent)||0)+1)}}
 }
 const option=(value,text)=>{const node=document.createElement('option');node.value=value;node.textContent=text;return node};
 select.replaceChildren(option('',`All folders (${projectFiles().length})`),...[...counts].sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true,sensitivity:'base'})).map(([folder,count])=>option(folder,`${folder==='.'?'Data folder (top level)':folder} (${count})`)));
 select.value=counts.has(previous)?previous:'';
}
function imageBrowserTypeIcon(file){
 const badge=document.createElement('span'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 badge.className='image-browser-type';badge.title=imageTypeLabel(file);badge.setAttribute('aria-hidden','true');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
 const add=(tag,attrs)=>{const node=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);svg.append(node)};
 if(file.image_kind==='diffraction'){
  add('circle',{cx:12,cy:12,r:2.2});for(const [cx,cy] of [[5,5],[19,5],[5,19],[19,19],[12,3],[12,21],[3,12],[21,12]])add('circle',{cx,cy,r:1.1,fill:'currentColor',stroke:'none'});
 }else if(file.image_kind==='real_space'){
  add('rect',{x:2.5,y:3.5,width:19,height:17,rx:2});add('circle',{cx:8,cy:9,r:1.4,fill:'currentColor',stroke:'none'});add('path',{d:'M4 17l5-5 3 3 4-5 4 5'});
 }else{
  add('rect',{x:4,y:3,width:16,height:18,rx:2});add('path',{d:'M8 8h8M8 12h8M8 16h5'});
 }
 badge.append(svg);return badge;
}
function imageBrowserFormatIcon(file){
 const extension=(file.extension||file.id.match(/\.[^/.]+$/)?.[0]||'').replace(/^\./,'').toUpperCase();if(!extension)return null;
 const badge=document.createElement('span'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path'),text=document.createElement('span');
 badge.className='image-browser-format';badge.title=extension+' file';badge.setAttribute('aria-hidden','true');
 svg.setAttribute('viewBox','0 0 16 18');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.5');path.setAttribute('d','M3 1h7l3 3v13H3z M10 1v4h3');svg.append(path);
 text.textContent=extension;badge.append(svg,text);return badge;
}
function imageBrowserSidecarIcon(file){
 if((file.extension||file.id.match(/\.[^/.]+$/)?.[0]||'').toLowerCase()==='.dm4')return null;
 const badge=document.createElement('span');badge.className='image-browser-sidecar '+(file.has_sidecar?'available':'missing');
 badge.textContent='TXT';badge.title=file.has_sidecar?'Matching TXT sidecar available':'No matching TXT sidecar';
 badge.setAttribute('aria-hidden','true');return badge;
}
function imageBrowserNameParts(file){
 const stem=file.name.replace(/\.(?:dm[34]|tiff?|jpe?g|png|npz)$/i,''),token=acquisitionToken(file);
 if(!token)return {description:stem,number:null};
 const before=stem.slice(0,token.index).replace(/[_\s·-]+$/,''),after=stem.slice(token.index+token.raw.length).replace(/^[_\s·-]+/,'');
 return {description:[before,after].filter(Boolean).join(' · ')||'Image',number:token.raw};
}
const previewSizeObservers=[];
function bindPreviewSize(inputId,outputId,hostId,key,initial){
 const input=$(inputId),output=$(outputId),host=$(hostId),saved=Number(readPreference(key,initial));
 let preferred=Number.isFinite(saved)?clamp(saved,80,240):initial;
 const update=(fromInput=false)=>{
  const style=getComputedStyle(host),width=host.clientWidth-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0);
  if(width<=0){input.min='0';input.max='0';input.step='1';input.value='0';host.style.setProperty('--preview-size',preferred+'px');output.textContent=preferred+' px';return}
  const gap=parseFloat(style.columnGap)||12,extra=18;
  const minimum=Math.max(1,Math.ceil((width+gap)/(240+extra+gap)));
  const maximum=Math.max(minimum,Math.floor((width+gap)/(80+extra+gap)));
  const choices=Array.from({length:maximum-minimum+1},(_,index)=>{
   const columns=minimum+index;
   return {columns,size:Math.max(1,Math.floor((width-gap*(columns-1))/columns)-extra)};
  });
  const chosen=fromInput?choices.find(choice=>choice.columns===maximum-Number(input.value))||choices[0]
   :choices.reduce((best,choice)=>Math.abs(choice.size-preferred)<Math.abs(best.size-preferred)?choice:best,choices[0]);
  input.min='0';input.max=String(maximum-minimum);input.step='1';input.value=String(maximum-chosen.columns);
  host.style.setProperty('--preview-size',chosen.size+'px');
  output.textContent=`${chosen.size} px · ${chosen.columns}/row`;
  input.setAttribute('aria-valuetext',`${chosen.size} pixel previews, ${chosen.columns} images per row`);
  if(fromInput){preferred=chosen.size;writePreference(key,preferred)}
 };
 input.oninput=()=>update(true);
 const observer=new ResizeObserver(()=>update());observer.observe(host);previewSizeObservers.push(observer);
 window.addEventListener('resize',()=>update());
 update();return update;
}
const refreshImageBrowserSize=bindPreviewSize('image-browser-size','image-browser-size-value','image-browser-list','tem-image-browser-preview-size',160);
const refreshBatchPreviewSize=bindPreviewSize('batch-preview-size','batch-preview-size-value','batch-files','tem-batch-preview-size',80);
function imageBrowserFiles(){
 const terms=$('image-browser-search').value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 const folder=$('image-browser-folder').value;
 const files=projectFiles().filter(f=>(!folder||imageBrowserFolder(f)===folder||(folder!=='.'&&imageBrowserFolder(f).startsWith(folder+'/')))&&terms.every(term=>`${f.name} ${f.sample} ${f.source_name||''} ${f.folder||''} ${f.id}`.toLocaleLowerCase().includes(term)));
 return files;
}
function renderImageBrowser(){
 syncImageBrowserFolders();
 const files=imageBrowserFiles();
 const list=$('image-browser-list');list.replaceChildren();
 $('image-browser-count').textContent=`${files.length} image${files.length===1?'':'s'}`;
 for(const sample of new Set(files.map(f=>f.sample)))for(const file of sortedFiles(files.filter(f=>f.sample===sample))){
  const tile=document.createElement('button');tile.type='button';tile.className='image-browser-tile';tile.title=file.id;
  const sidecar=imageBrowserSidecarIcon(file);
  tile.setAttribute('aria-label','Open '+fileDisplayName(file)+(favorites.has(file.id)?' · Favourite':'')+(sidecar?file.has_sidecar?' · TXT sidecar available':' · no TXT sidecar':''));if(file.id===fileId)tile.setAttribute('aria-current','true');
  const preview=document.createElement('span');preview.className='image-browser-preview';
  const placeholder=document.createElement('span');placeholder.className='muted';placeholder.textContent=file.id.startsWith('demo/')?'Bundled demo':'No PNG preview';preview.append(placeholder);
  if(file.has_preview){
   const img=document.createElement('img');img.alt='';img.loading='lazy';img.decoding='async';
   img.src='/api/file-preview?id='+encodeURIComponent(file.id);img.onload=()=>placeholder.hidden=true;img.onerror=()=>img.remove();preview.append(img);
  }
  preview.append(imageBrowserTypeIcon(file));const format=imageBrowserFormatIcon(file);if(format)preview.append(format);if(sidecar)preview.append(sidecar);
  const name=document.createElement('strong'),parts=imageBrowserNameParts(file),description=document.createElement('span');name.className='image-browser-name';description.className='image-browser-name-text';description.textContent=parts.description;name.append(description);
  if(parts.number){const number=document.createElement('span');number.className='image-browser-number';number.textContent='#'+parts.number;name.append(number)}
  if(favorites.has(file.id)){const star=document.createElement('span');star.className='favorite-star';star.textContent='★ ';star.title='Favourite';star.setAttribute('aria-hidden','true');name.prepend(star)}
  const group=document.createElement('small');group.textContent=file.sample;
  tile.append(preview,name,group);tile.onclick=()=>{
   $('image-browser').close();$('file-search').value='';renderFileList();$('file').value=file.id;openFile();
  };list.append(window.RepeatRegions?.card(tile,file)||tile);
 }
 if(!files.length){const empty=document.createElement('p');empty.className='hint';empty.textContent='No matching images.';list.append(empty)}
}
$('browse-images').onclick=()=>{
 $('image-browser-search').value=$('file-search').value;$('image-browser-sort').value=fileSort;
 renderImageBrowser();$('image-browser').showModal();refreshImageBrowserSize();$('image-browser-search').focus();
};
$('image-browser-close').onclick=()=>$('image-browser').close();
$('image-browser-search').oninput=renderImageBrowser;
$('image-browser-folder').onchange=()=>{const project=$('source-filter').value;WorkbenchWorkspace.remember(project,'diffraction',{...WorkbenchWorkspace.bookmark(project,'diffraction'),browserFolder:$('image-browser-folder').value});renderImageBrowser()};
$('image-browser-sort').onchange=()=>{$('file-sort').value=$('image-browser-sort').value;$('file-sort').onchange();renderImageBrowser()};
$('refresh-files').onclick=async()=>{try{applyCatalogue(await api('refresh-files',{}));exportNotice('Images refreshed','Saved work and the current grid have been kept.','saved')}catch(e){message(e.message,true)}};

function resetRegionEditor(){
 selectedRegionId=null;$('region-name').value='';$('region-tags').value='';$('region-notes').value='';
 $('store-region').textContent='Save region';
}
function renderSavedRegionOverlays(){
 const layer=$('saved-regions-map');layer.replaceChildren();
 if(!meta?.sha256_pixels)return;
 for(const region of regionProject.regions){
  if(region.source.sha256_pixels!==meta.sha256_pixels)continue;
  const r=region.roi;
  if(!r||!['x','y','w','h'].every(k=>Number.isFinite(r[k]))||r.w<=0||r.h<=0)continue;
  const group=el('g',{'class':'saved-region-overlay','data-region-id':region.id,role:'button',tabindex:0,'aria-label':'Open saved region: '+region.name});
  const bounds={x:r.x,y:r.y,width:r.w,height:r.h};
  const shape=r.polygon?'polygon':'rect',attrs=r.polygon?{points:r.polygon.map(([x,y])=>`${x+r.x},${y+r.y}`).join(' ')}:bounds;
  group.append(el(shape,{...attrs,class:'saved-region-hit'}),el(shape,{...attrs,class:'saved-region-outline'}));
  layer.append(group);
 }
}
function renderSavedRegions(){
 renderSavedRegionOverlays();
 const select=$('saved-region-select'),all=$('saved-region-all').checked;
 const entries=regionProject.regions.filter(r=>all||r.source.sha256_pixels===meta?.sha256_pixels);
 select.replaceChildren(new Option('New region…',''));
 for(const region of [...entries].sort((a,b)=>a.source.name.localeCompare(b.source.name)||a.name.localeCompare(b.name))){
  const label=(all?region.source.name+' · ':'')+region.name+(region.tags.length?' ['+region.tags.join(', ')+']':'');
  select.append(new Option(label,region.id));
 }
 select.value=selectedRegionId||'';
 $('saved-region-count').textContent='('+entries.length+')';
 $('store-region').disabled=!meta||!config?.saved_regions;$('copy-region').disabled=!meta||!selectedRegionId||!config?.saved_regions;
 $('reload-regions').disabled=!config?.saved_regions;
 $('delete-region').disabled=!selectedRegionId||!config?.delete_regions;
 $('delete-region').title=config?.delete_regions?'Delete this saved entry; source images and exported files are kept.':'Restart TEM Workbench to enable deleting saved regions.';
}
async function loadSavedRegions(){
 if(!config.saved_regions){$('saved-region-note').textContent='Restart TEM Workbench to enable saved regions.';renderSavedRegions();return}
 try{regionProject=await api('regions');renderSavedRegions()}
 catch(e){$('saved-region-note').textContent=e.message;$('store-region').disabled=true;$('copy-region').disabled=true}
}
function applyRegionSettings(saved){
 betaOmegaHidden.clear();
 if(isDiffraction())$('overlay').value='winner';
 const defaults={hcp_a:.295,hcp_c:.468,bcc_a:.330,fcc_a:.417,ort_a:.3,ort_b:.4,ort_c:.5,omega_a:.4614,omega_c:.2832};
 for(const [id,key]of Object.entries(REFERENCE_CONTROLS))$(id).value=saved[key]??defaults[key];
 $('material').value=saved.material??'titanium';setPhaseSelection(migratedPhaseSelection(saved));materialView();
 if(!isDiffraction())$('fft-g-min').value=saved.g_min??3;
 $('g-max').value=saved.g_max??10;
 if(isDiffraction()&&saved.diffraction){diffractionSettings=withTranslationDefaults(JSON.parse(JSON.stringify(saved.diffraction)));diffractionSettings.beta_parent_anchors=saved.beta_parent_anchors||[];syncBetaAnchorInputs();syncDetectorControls();rememberDiffraction();}
 $('scenario').value=saved.scale_mode==='fixed'?(saved.scale===1?'1':'custom'):saved.scale_mode;
 $('model-scale').value=saved.scale??1;$('threshold').value=saved.threshold??.35;
 for(const [id,[key,defaultValue]]of Object.entries(FFT_DETECTOR_CONTROLS))$(id).value=saved[key]??defaultValue;
 $('fft-strength-mode').value=saved.fft_auto_strength?(saved.fft_auto_objective==='geometry'?'geometry':'auto'):'manual';updateStrengthMode();
 $('fft-window').value=['hann','tukey','none'].includes(saved.fft_window)?saved.fft_window:'hann';$('fft-tukey-alpha').value=saved.fft_tukey_alpha??.2;$('fft-mean').checked=saved.remove_mean!==false;updateFFTWindowControls();
 caPenalty=saved.ca_penalty_strength??.10;$('ca-penalty').value=caPenalty;$('ca-penalty-slider').value=caPenalty;writePreference('tem-ca-penalty',caPenalty);
 $('omega-falloff').value=$('omega-falloff-slider').value=saved.omega_falloff_multiplier??1;writePreference('tem-omega-falloff',Number($('omega-falloff').value));
 peakFalloff=saved.peak_evidence_half_weight_nm_inv??0;$('peak-falloff').value=peakFalloff;$('peak-falloff-slider').value=peakFalloff;writePreference('tem-peak-falloff',peakFalloff);
 scalePenalty=saved.scale_penalty_strength??.1;peakEvidenceWeight=saved.peak_evidence_weight??.1;
 ddWeight=saved.double_diffraction_weight??0;$('dd-weight').value=ddWeight;$('dd-slider').value=ddWeight;writePreference('tem-dd-weight',ddWeight);
 brightnessGroupingWeight=saved.brightness_grouping_weight??.1;$('brightness-grouping-weight').value=brightnessGroupingWeight;$('brightness-grouping-slider').value=brightnessGroupingWeight;writePreference('tem-brightness-grouping-weight',brightnessGroupingWeight);
 missingPeakWeight=saved.missing_peak_weight??peakEvidenceWeight;$('missing-peak-weight').value=missingPeakWeight;$('missing-peak-slider').value=missingPeakWeight;writePreference('tem-missing-peak-weight',missingPeakWeight);
 $('scale-penalty').value=scalePenalty;$('scale-penalty-slider').value=scalePenalty;$('peak-evidence-weight').value=peakEvidenceWeight;$('peak-evidence-slider').value=peakEvidenceWeight;
 calibrationView();rememberCalibration();rememberBasicControls();syncBetaOmegaControls();
 writePreference('tem-scale-penalty',scalePenalty);writePreference('tem-peak-evidence-weight',peakEvidenceWeight);
}
$('saved-region-all').onchange=renderSavedRegions;
$('reload-regions').onclick=loadSavedRegions;
$('new-region').onclick=()=>{resetRegionEditor();renderSavedRegions()};
async function openSavedRegion(id){
 const request=++regionRequest,imageRequest=sourceRequest;
 if(!id){resetRegionEditor();renderSavedRegions();return}
 hideRegionPreview();
 try{
  const saved=await api('regions/open',{id});if(request!==regionRequest||imageRequest!==sourceRequest)return;clearFileSearch();
  const sameImage=meta?.sha256_pixels===saved.source.sha256_pixels&&fileId===saved.source.id;
  const previousSettings=sameImage?JSON.stringify(settings()):null;
  if(!sameImage){
   $('file').value=saved.source.id;await openFile();
   if(request!==regionRequest||sourceRequest!==imageRequest+1||!meta||fileId!==saved.source.id)return;
  }
  // The server checks the pixel hash, dimensions and calibration before applying.
  selectedRegionId=id;$('region-name').value=saved.name;$('region-tags').value=saved.tags.join(', ');$('region-notes').value=saved.notes;
  $('store-region').textContent='Update region';applyRegionSettings(saved.settings);
  // Reopening a box on this image need not discard a grid with the same settings.
  if(sameImage&&previousSettings!==JSON.stringify(settings())&&(jobId||grid)){
   $('clear-grid').onclick();$('grid-status').textContent='Saved region settings restored. Run grid to create a matching map.';
  }
  roi={...saved.roi};updateBox(true);renderSavedRegions();schedule(0);
  message('Restored region and analysis settings: '+saved.name);
 }catch(e){message(e.message,true);renderSavedRegions()}
}
$('saved-region-select').onchange=() => openSavedRegion($('saved-region-select').value);
$('delete-region').onclick=async()=>{
 const id=selectedRegionId,entry=regionProject.regions.find(region=>region.id===id);
 if(!entry||!config?.delete_regions)return;
 if(!confirm(`Delete saved region “${entry.name}”? Source images and exported files will be kept.`))return;
 $('delete-region').disabled=true;
 try{
  const deleted=await api('regions/delete',{id,revision:regionProject.revision});regionProject=deleted.project;
  ++regionRequest;hideRegionPreview();hoverCache.clear();
  if(selectedRegionId===id)resetRegionEditor();
  renderSavedRegions();message('Deleted saved region: '+entry.name);
 }catch(e){message(e.message,true);renderSavedRegions()}
};
async function storeRegion(asNew=false){
 if(!meta)return;
 try{
  const request={...requestBody(),source_hash:meta.sha256_pixels,id:asNew?null:selectedRegionId,revision:regionProject.revision,
   name:$('region-name').value,tags:$('region-tags').value.split(',').map(s=>s.trim()).filter(Boolean),notes:$('region-notes').value};
  const current=sourceRequest,saved=await api('regions/save',request);regionProject=saved.project;
  if(current===sourceRequest){selectedRegionId=saved.region.id;$('store-region').textContent='Update region'}
  renderSavedRegions();message('Region saved: '+saved.region.name);
 }catch(e){message(e.message,true)}
}
$('store-region').onclick=()=>storeRegion();$('copy-region').onclick=()=>storeRegion(true);

function diffractionKey(){return 'tem-diffraction:'+meta.sha256_pixels+(meta.manual_calibration?':'+meta.pixel_x_nm_inv:'')}
const DETECTOR_FIELDS={'diff-cx':'center_x','diff-cy':'center_y','diff-sx':'pixel_x_nm_inv','diff-sy':'pixel_y_nm_inv','diff-radius':'exclude_radius_nm_inv','diff-sigma':'spot_sigma_px','diff-snr':'spot_snr','diff-shift-limit':'max_center_shift_px'};
function withTranslationDefaults(d){return {refine_center:true,max_center_shift_px:50,peak_edits:[],...d}}
function validDiffraction(d){
 if(!d||typeof d!=='object'||typeof d.refine_center!=='boolean')return false;
 if(!Object.values(DETECTOR_FIELDS).every(key=>typeof d[key]==='number'&&Number.isFinite(d[key])))return false;
 if(!(d.center_x>=0&&d.center_x<meta.width&&d.center_y>=0&&d.center_y<meta.height&&d.pixel_x_nm_inv>=1e-6&&d.pixel_x_nm_inv<=10&&d.pixel_y_nm_inv>=1e-6&&d.pixel_y_nm_inv<=10&&d.exclude_radius_nm_inv>=0&&d.exclude_radius_nm_inv<Number($('g-max').value)&&d.spot_sigma_px>=.5&&d.spot_sigma_px<=10&&d.spot_snr>=2&&d.spot_snr<=30&&d.max_center_shift_px>=1&&d.max_center_shift_px<=200))return false;
 return Array.isArray(d.masks)&&d.masks.length<=20&&d.masks.every(r=>['x','y','w','h'].every(k=>Number.isFinite(r[k]))&&r.x>=0&&r.y>=0&&r.w>0&&r.h>0&&r.x+r.w<=meta.width&&r.y+r.h<=meta.height);
}
function setupImageKind(){
 if(typeof cancelPolygonDrawing==='function')cancelPolygonDrawing(false);
 const limits=document.querySelector('.fitting-limits');
 const limitHost=isDiffraction()?document.querySelector('.diffraction-main'):$('fft-entry-second');
 if(isDiffraction())limitHost.insertBefore(limits,limitHost.querySelector('.diffraction-detection'));else limitHost.appendChild(limits);
 const direct=isDiffraction();syncSignalToggle();applyInspectorLayout();hideRegionPreview();document.body.classList.toggle('diffraction',direct);$('diffraction-controls').hidden=!direct;
 $('source-title').textContent=meta?.name||(direct?'Diffraction detector':'Real space');$('inspector-title').textContent=direct?'Pattern analysis':'Selected region';
 $('source-caption').textContent=direct?'Diffraction space':'Real space';$('spectrum-title').textContent=direct?'Diffraction space':'FFT space';$('brightness-title').textContent=direct?'Brightness':'FFT brightness';
 $('fft-zoom-title').textContent=(direct?'Diffraction space':'FFT space')+' · nm⁻¹';
 $('fft').setAttribute('aria-label',direct?'Diffraction pattern with detected spots and crystal predictions':'Region FFT with measured peaks and candidate crystal predictions');
 $('overview').setAttribute('aria-label',direct?'Diffraction detector. Choose Set beam centre to click its position or draw exclusion rectangles for the beam stop.':'Image with movable region. Drag to move; drag the lower right handle to resize. Arrow keys move by 10 pixels; Shift moves by 50 pixels.');
 $('fft-curve').querySelector('option[value="log"]').textContent=direct?'Log intensity':'Log power';
 $('fft-curve').querySelector('option[value="linear"]').textContent=direct?'Linear intensity':'Linear amplitude';
 $('detector-overlay').replaceChildren();diffractionSettings=null;$('diff-tool').value='view';syncPeakTool();hideCentreLoupe();$('centre-loupe-image').removeAttribute('href');
 if(direct){
  const c=meta.beam_center;
  diffractionSettings={center_x:c.x,center_y:c.y,pixel_x_nm_inv:meta.pixel_x_nm_inv,pixel_y_nm_inv:meta.pixel_y_nm_inv,exclude_radius_nm_inv:2.5,spot_sigma_px:2,spot_snr:9,refine_center:true,max_center_shift_px:50,masks:[]};
  const saved=withTranslationDefaults(readPreference(diffractionKey(),{}));if(validDiffraction(saved))diffractionSettings=saved;
  syncDetectorControls();
 }
 setupBetaOmegaSearch();
}
function rememberDiffraction(){if(isDiffraction()&&validDiffraction(diffractionSettings)){const saved={...diffractionSettings,phase_search_version:2};delete saved.search_beta_omega;delete saved.indexing_model;if(fittingLimitsLocal)saved.exclude_radius_nm_inv=readPreference(diffractionKey(),{}).exclude_radius_nm_inv??2.5;writePreference(diffractionKey(),saved)}}
function syncDetectorControls(){
 if(!isDiffraction()||!diffractionSettings)return;
 for(const [id,key]of Object.entries(DETECTOR_FIELDS)){
  const calibration=id==='diff-sx'||id==='diff-sy';
  const centre=id==='diff-cx'||id==='diff-cy';
  $(id).value=calibration?diffractionSettings[key].toPrecision(5):centre?diffractionSettings[key].toFixed(1):Number(diffractionSettings[key].toPrecision(9));
  if(centre)$(id).title=`Full starting centre: ${diffractionSettings[key]} px. Display rounded to one decimal place.`;
  if(calibration)$(id).title=`Full coordinate scale: ${diffractionSettings[key]} ${reciprocalUnit()}/px. Display rounded to five significant figures.`;
 }
 $('diff-snr-slider').value=diffractionSettings.spot_snr;
 $('diff-radius').max=Number($('g-max').value)-.1;
 $('diff-refine-center').checked=diffractionSettings.refine_center;
 $('diff-refine-center').disabled=!config.diffraction_translation;
 $('diff-shift-limit').disabled=!config.diffraction_translation||!diffractionSettings.refine_center;
 $('diff-cx').max=meta.width-1;$('diff-cy').max=meta.height-1;
 const c=meta.beam_center;
 $('diffraction-note').textContent=(c.pairs?`Initial centre estimate: ${c.pairs} opposite-spot pairs; pair residual ${c.residual_px.toFixed(1)} px${c.beamstop_prior?'; beam-stop shadow used to choose the centre':''}. Verify visually. `:'No reliable opposite-spot centre found: set the beam centre manually. ')+`${diffractionSettings.masks.length} exclusion rectangle(s). Calibration and centre are remembered for this image. Save a named entry to keep a reusable analysis. Fitting band: ${diffractionSettings.exclude_radius_nm_inv}–${Number($('g-max').value)} ${reciprocalUnit()}.`;
 $('diff-undo-mask').disabled=$('diff-clear-masks').disabled=!diffractionSettings.masks.length;drawDetector();renderTranslation();
}
function currentTranslation(){
 if(!isDiffraction()||!diffractionSettings||result?.image_kind!=='diffraction')return null;
 const d=result.settings.diffraction;
 // Validation rebuilds edit/mask objects; key order is not a settings change.
 const sameRecords=(a=[],b=[])=>a.length===b.length&&a.every((record,i)=>Object.keys(record).length===Object.keys(b[i]).length&&Object.keys(record).every(key=>record[key]===b[i][key]));
 if(!d||!Object.values(DETECTOR_FIELDS).every(k=>d[k]===diffractionSettings[k])||d.refine_center!==diffractionSettings.refine_center||!sameRecords(d.masks,diffractionSettings.masks)||!sameRecords(d.peak_edits,diffractionSettings.peak_edits))return null;
 return result.spectrum.center_refinement;
}
function renderTranslation(){
 const note=$('diff-translation-note'),status=$('diff-centre-result');
 const show=(text,state='fixed')=>{status.textContent=text;status.dataset.state=state;status.title=note.textContent};
 if(!isDiffraction()||!diffractionSettings){note.textContent='';show('');return}
 if(!config.diffraction_translation){note.textContent='Restart TEM Workbench to enable translation refinement.';show('Refinement unavailable','unavailable');return}
 if(!diffractionSettings.refine_center){note.textContent='Fixed at the starting centre.';show(`Fixed centre: X ${diffractionSettings.center_x.toFixed(2)} · Y ${diffractionSettings.center_y.toFixed(2)} px`);return}
 const r=currentTranslation();
 if(!r){
  const running=busy||pending;
  note.textContent=running?'Fitting a shared centre within '+diffractionSettings.max_center_shift_px+' px of the starting position…':'No completed centre refinement is available for these settings. Check any reported analysis error.';
  show(running?'Refining centre…':'Centre refinement unavailable',running?'busy':'unavailable');return;
 }
 if(!r.applied){note.textContent=r.reason;show('Centre unchanged · '+({insufficient_pairs:'too few opposite pairs',ambiguous:'ambiguous pairs',outside_limit:'outside shift limit',disabled:'refinement off'}[r.status]||'no accepted refinement'),'unavailable');return}
 const sign=n=>(n>=0?'+':'')+n.toFixed(2),[x,y]=r.fitted_center_px,[dx,dy]=r.shift_px;
 note.textContent=`Fitted centre ${x.toFixed(2)}, ${y.toFixed(2)} px · shift X ${sign(dx)}, Y ${sign(dy)} px (Y down) · ${r.pair_count} opposite pairs · pair RMS ${r.rms_before_px.toFixed(2)} → ${r.rms_after_px.toFixed(2)} px.`+(r.near_limit?' Near the shift limit.':'')+' Shared by all structures; diffraction coordinates use this centre.';
 show(`Fitted centre: X ${x.toFixed(2)} · Y ${y.toFixed(2)} px`,'refined');
}
function drawDetector(){
 syncPeakEditControls();
 const group=$('detector-overlay');group.replaceChildren();if(!isDiffraction()||!diffractionSettings)return;
 const translation=currentTranslation(),[cx,cy]=translation?.applied?translation.fitted_center_px:[diffractionSettings.center_x,diffractionSettings.center_y];
 const d={...diffractionSettings,center_x:cx,center_y:cy},cross=Math.max(meta.width,meta.height)*.014;
 if(translation?.applied&&Math.hypot(...translation.shift_px)>.25){
  const [x,y]=translation.starting_center_px,half=cross/2;
  const mark=el('path',{d:`M${x-half},${y}h${2*half}M${x},${y-half}v${2*half}M${x},${y}L${cx},${cy}`,fill:'none',stroke:'#94a5b8','stroke-width':1,'vector-effect':'non-scaling-stroke','data-centre-translation':'true'});
  mark.append(el('title',{},'Starting centre → fitted centre'));group.append(mark);
 }
 group.append(el('ellipse',{cx:d.center_x,cy:d.center_y,rx:d.exclude_radius_nm_inv/d.pixel_x_nm_inv,ry:d.exclude_radius_nm_inv/d.pixel_y_nm_inv,class:'detector-centre','stroke-dasharray':'5 4'}));
 const outer=Number($('g-max').value);
 const outerCircle=el('ellipse',{cx:d.center_x,cy:d.center_y,rx:outer/d.pixel_x_nm_inv,ry:outer/d.pixel_y_nm_inv,class:'detector-centre','data-boundary':'outer','stroke-dasharray':'9 5'});
 outerCircle.append(el('title',{},`Outer fitting limit: ${outer} ${reciprocalUnit()}`));group.append(outerCircle);
 for(const [kind,r]of [['inner',d.exclude_radius_nm_inv],['outer',outer]]){
  const size=meta.width/70,theta=fittingHandleAngles[kind],hx=d.center_x+Math.cos(theta)*r/d.pixel_x_nm_inv,hy=d.center_y-Math.sin(theta)*r/d.pixel_y_nm_inv;
  const x=clamp(hx,size*4,meta.width-size*6),y=clamp(hy-size*1.5,2*size,meta.height-size);
  group.append(el('text',{x,y,fill:'#b7d8ed','font-size':size,'text-anchor':'middle',stroke:'#05090e','stroke-width':size*.25,'paint-order':'stroke'},`${r.toFixed(1)} ${reciprocalUnit()}`));
  fittingLimitHandle(group,kind,hx,hy,size*.75,Math.atan2(hy-d.center_y,hx-d.center_x)*180/Math.PI);
 }
 group.append(el('path',{d:`M${d.center_x-cross},${d.center_y}h${2*cross}M${d.center_x},${d.center_y-cross}v${2*cross}`,class:'detector-centre','data-centre-marker':translation?.applied?'fitted':'starting'}));
 for(const peak of editableObservations()){
   const shape=markerShape(peak.x,peak.y,$('peak-marker').value,{class:'detector-observation',fill:'none',stroke:'#c58aff','stroke-width':1.5,'vector-effect':'non-scaling-stroke'},Math.max(8,meta.width/180));
   if(shape){
    shape.append(el('title',{},peak.manual?'Manually added observation':'Detected observation'));group.append(shape);
    const label=peakNumberLabel(peak.x,peak.y,peak.profile_id,Math.max(1,meta.width/420),{class:'detector-peak-number'});if(label)group.append(label);
   }
 }
 for(const rect of [...d.masks,...(maskDrag?.rect?[maskDrag.rect]:[])])group.append(el('rect',{x:rect.x,y:rect.y,width:rect.w,height:rect.h,class:'detector-mask'}));
 drawSnapOverlays();
}
function drawDetectorExclusions(qp){
 const starting=result.settings.diffraction;if(!starting)return;
 const [cxPx,cyPx]=result.spectrum.beam_center_px||[starting.center_x,starting.center_y];
 const d={...starting,center_x:cxPx,center_y:cyPx};
 const overlay=$('fft-overlay'),extent=result.spectrum.extent,pixels=420/(extent[1]-extent[0]);
 for(const r of d.masks){
  const [left,top]=qp((r.x-d.center_x)*d.pixel_x_nm_inv,(d.center_y-r.y)*d.pixel_y_nm_inv);
  const [right,bottom]=qp((r.x+r.w-d.center_x)*d.pixel_x_nm_inv,(d.center_y-r.y-r.h)*d.pixel_y_nm_inv);
  const x=clamp(left,0,420),y=clamp(top,0,420),width=clamp(right,0,420)-x,height=clamp(bottom,0,420)-y;
  if(width>0&&height>0)overlay.append(el('rect',{'data-exclusion-mask':'true',x,y,width,height,fill:'#f4b75e','fill-opacity':.12,stroke:'#f4b75e','stroke-width':.6}));
 }
}
const savedDiffWorkers=readPreference('tem-diffraction-workers',0);
$('diff-workers').value=[0,1,2,4,8,10,12,14,16].includes(savedDiffWorkers)?String(savedDiffWorkers):'0';
$('diff-workers').onchange=()=>{writePreference('tem-diffraction-workers',Number($('diff-workers').value));if(isDiffraction())schedule(0)};
function configureDiffractionWorkers(){
 const select=$('diff-workers');select.disabled=!config.diffraction_workers;
 select.options[0].textContent=`Auto (${config.diffraction_workers_default||2})`;
 for(const option of select.options)option.disabled=Number(option.value)>(config.diffraction_workers_max||8);
 if(select.selectedOptions[0]?.disabled)select.value='0';
}
function commitDetector(delay=0){syncDetectorControls();rememberDiffraction();schedule(delay)}
$('diff-refine-center').onchange=()=>{if(!isDiffraction()||!config.diffraction_translation)return;diffractionSettings.refine_center=$('diff-refine-center').checked;commitDetector()};
for(const [id,key]of Object.entries(DETECTOR_FIELDS))$(id).onchange=()=>{
 if(!isDiffraction())return;
 const updated={...diffractionSettings,[key]:$(id).value===''?NaN:Number($(id).value)};
 if(!validDiffraction(updated)){message('Enter a valid detector centre, positive calibration, exclusion radius from 0 up to the outer fitting limit, smoothing 0.5–10 px, contrast 2–30 and shift limit 1–200 px.',true);syncDetectorControls();return}
 diffractionSettings=updated;commitDetector();
};
$('diff-snr-slider').oninput=()=>{
 if(!isDiffraction())return;
 const updated={...diffractionSettings,spot_snr:Number($('diff-snr-slider').value)};
 if(!validDiffraction(updated))return;
 diffractionSettings=updated;commitDetector(120);
};
$('diff-estimate').onclick=()=>{if(!isDiffraction())return;diffractionSettings.center_x=meta.beam_center.x;diffractionSettings.center_y=meta.beam_center.y;commitDetector()};
$('diff-calibration-reset').onclick=()=>{if(!isDiffraction())return;diffractionSettings.pixel_x_nm_inv=meta.pixel_x_nm_inv;diffractionSettings.pixel_y_nm_inv=meta.pixel_y_nm_inv;commitDetector()};
$('diff-undo-mask').onclick=()=>{if(isDiffraction()){diffractionSettings.masks.pop();commitDetector()}};
$('diff-clear-masks').onclick=()=>{if(isDiffraction()){diffractionSettings.masks=[];commitDetector()}};
function hideCentreLoupe(){$('centre-loupe').hidden=true}
function detectorToolLabel(){
 if(!isDiffraction())return '';
 return {add:`Add peak · snap ${$('diff-snap').checked?'on':'off'}`,remove:'Remove peak',mask:'Mask area',center:'Set centre'}[$('diff-tool').value]||'';
}
function syncDetectorToolIndicators(){
 const label=detectorToolLabel(),tool=$('diff-tool').value;
 for(const id of ['detector-tool-indicator','spectrum-tool-indicator','zoom-tool-indicator']){
  const badge=$(id);badge.hidden=!label;badge.textContent=label;badge.setAttribute('data-tool',tool);
 }
 $('centre-loupe-title').textContent=label||'Detector preview';
 $('spectrum-hover-title').textContent=label||(isDiffraction()?'Diffraction':'FFT');
}
function clonePreviewOverlay(node,source=null,preview=null){
 const copy=node.cloneNode(true);copy.removeAttribute('id');
 for(const child of copy.querySelectorAll('[id]'))child.removeAttribute('id');
 for(const child of copy.querySelectorAll('title,.snap-radius-handle,[data-fitting-handle]'))child.remove();
 // Preview controls are visual copies; all hit testing stays in the source SVG.
 for(const child of copy.querySelectorAll('[pointer-events],[tabindex],[role]')){
  child.removeAttribute('pointer-events');child.removeAttribute('tabindex');child.removeAttribute('role');
 }
 const from=source?.getScreenCTM(),to=preview?.getScreenCTM();
 const scale=from&&to?Math.hypot(from.a,from.b)/Math.hypot(to.a,to.b):1;
 // Magnify delete buttons with the image so their outlines match source hitboxes.
 // Only informational labels keep a fixed screen size.
 if(Number.isFinite(scale)&&scale>0)for(const control of copy.querySelectorAll('text')){
  const x=Number(control.getAttribute('x')),y=Number(control.getAttribute('y'));
  control.setAttribute('transform',`translate(${x} ${y}) scale(${scale}) translate(${-x} ${-y})`);
 }
 copy.setAttribute('pointer-events','none');return copy;
}
function syncCentreLoupeOverlays(){
 const host=$('centre-loupe-overlay');host.replaceChildren();
 if($('centre-loupe').hidden||!isDiffraction())return;
 for(const node of $('detector-overlay').querySelectorAll('.detector-observation,.detector-peak-number,[data-centre-translation],[data-centre-marker]'))host.append(clonePreviewOverlay(node));
 const rings=$('overview').querySelector('.manual-snap-overlay');if(rings)host.append(clonePreviewOverlay(rings,$('overview'),$('centre-loupe-view')));
}
function prepareCentreLoupe(){
 if(!isDiffraction())return;
 const img=$('centre-loupe-image');img.setAttribute('width',meta.width);img.setAttribute('height',meta.height);
 img.setAttribute('href','/api/preview?id='+encodeURIComponent(fileId)+'&native=1');
}
function centreLoupeSpan(){
 const tool=$('diff-tool').value;
 if(!['add','remove'].includes(tool)||!diffractionSettings)return 128;
 if(tool==='add'&&!$('diff-snap').checked)return 128;
 const snapping=tool==='add'&&$('diff-snap').checked;
 const radius=Number($(snapping?'diff-snap-radius':'diff-dedupe-radius').value);
 if(!Number.isFinite(radius)||radius<.001||radius>5)return 128;
 // Keep the true footprint visible instead of clipping a large circle entirely.
 return Math.max(128,2.4*radius/Math.min(diffractionSettings.pixel_x_nm_inv,diffractionSettings.pixel_y_nm_inv));
}
function moveCentreLoupe(p,event){
 if(!isDiffraction()||!['view','center','add','remove'].includes($('diff-tool').value)){hideCentreLoupe();return}
 if(p.x<0||p.y<0||p.x>=meta.width||p.y>=meta.height){hideCentreLoupe();return}
 const x=p.x,y=p.y,loupe=$('centre-loupe');
 // Escape the image panel's containment so fixed coordinates follow the viewport.
 if(loupe.parentElement!==document.body)document.body.append(loupe);
 $('centre-loupe-title').textContent=detectorToolLabel()||'Detector preview';
 $('centre-loupe-hint').hidden=$('diff-tool').value!=='center';
 if(!$('centre-loupe-image').getAttribute('href'))prepareCentreLoupe();
 loupe.hidden=false;
 const span=centreLoupeSpan(),arm=span*56/128,gap=span*3/128;
 $('centre-loupe-view').setAttribute('viewBox',`${x-span/2} ${y-span/2} ${span} ${span}`);
 $('centre-loupe-cross').setAttribute('d',`M${x-arm},${y}h${arm-gap}M${x+gap},${y}h${arm-gap}M${x},${y-arm}v${arm-gap}M${x},${y+gap}v${arm-gap}`);
 $('centre-loupe-coords').textContent=`${x.toFixed(1)}, ${y.toFixed(1)} px`;
 syncCentreLoupeOverlays();
 const box=loupe.getBoundingClientRect(),margin=8,offset=18;
 // The left image's preview stays upper-right, without collision-driven flips.
 loupe.style.left=clamp(event.clientX+offset,margin,Math.max(margin,innerWidth-box.width-margin))+'px';
 loupe.style.top=clamp(event.clientY-offset-box.height,margin,Math.max(margin,innerHeight-box.height-margin))+'px';
}
function setDetectorTool(tool){
 $('diff-tool').value=tool;maskDrag=null;radiusDrag=null;snapPointer=null;
 hideCentreLoupe();hideSpectrumHover();syncPeakTool();drawDetector();drawSnapOverlays();
 if(tool==='center')prepareCentreLoupe();
}
$('diff-tool').onchange=()=>setDetectorTool($('diff-tool').value);
$('overview').addEventListener('pointerleave',hideCentreLoupe);
document.addEventListener('scroll',hideCentreLoupe,true);
window.addEventListener('resize',hideCentreLoupe);
function escapeDetectorTool(event){
 if(event.key!=='Escape'||!isDiffraction()||($('diff-tool').value==='view'&&!maskDrag&&!radiusDrag&&!fittingLimitDrag))return;
 finishFittingLimitDrag(true);setDetectorTool('view');
 // In the enlarged pattern, exit editing first; a second Escape closes it.
 // Other dialogs retain their normal Escape-to-close behaviour.
 const dialog=event.target.closest?.('dialog');
 if(!dialog||dialog.id==='fft-zoom')event.preventDefault();
}
document.addEventListener('keydown',escapeDetectorTool);
function detectorPointerDown(e){
 const tool=$('diff-tool').value;if(tool==='view')return;e.preventDefault();
 const p=point(e),x=clamp(p.x,0,meta.width-1),y=clamp(p.y,0,meta.height-1);
 if(tool==='add'||tool==='remove'){moveCentreLoupe(p,e);editDetectorPeak(x,y);return}
 if(tool==='center'){setDetectorCentre(x,y);return}
 if(diffractionSettings.masks.length>=20){message('Use up to 20 exclusions. Undo or clear an existing one first.',true);return}
 maskDrag={x,y,rect:null};$('overview').setPointerCapture(e.pointerId);
}
function detectorPointerMove(e){
 const p=point(e);moveCentreLoupe(p,e);if(!maskDrag)return;const x=clamp(p.x,0,meta.width),y=clamp(p.y,0,meta.height);
 maskDrag.rect={x:Math.min(maskDrag.x,x),y:Math.min(maskDrag.y,y),w:Math.abs(x-maskDrag.x),h:Math.abs(y-maskDrag.y)};drawDetector();
}
function detectorPointerEnd(e){
 if(!maskDrag)return;
 const rect=maskDrag.rect;maskDrag=null;
 if(e.type!=='pointercancel'&&rect&&rect.w>=2&&rect.h>=2){diffractionSettings.masks.push(rect);commitDetector()}else drawDetector();
}

restoreBasicControls();updateFFTWindowControls();
for(const id of [...Object.keys(BASIC_NUMBERS),...BASIC_FLAGS,'fft-window','overlay','grid-mode','map-layout','map-passes','map-size-mode','map-spacing-mode']){
 $(id).addEventListener('input',rememberBasicControls);
 $(id).addEventListener('change',rememberBasicControls);
}
// Display-only layout, cursor previews and delayed analysis feedback.
let spectrumLoadingTimer=null, spectrumLoading=false, spectrumExportBusy=false;
let hoverTimer=null, hoverKey=null, hoverVersion=0, hoverController=null, hoverPointer={x:0,y:0};
const hoverCache=new Map();
function syncSpectrumExportControls(){
 if(typeof syncCrystalViewerControl==='function')syncCrystalViewerControl();
 if(typeof syncIfftControl==='function')syncIfftControl();
 $('export-crop').disabled=!config?.crop_exports||!result||isDiffraction()||busy||pending||$('export-crop').dataset.exportState==='busy';
 $('export-crop').title=config?.crop_exports?'Save the selected crop at original pixel resolution':'Restart TEM Workbench to enable crop exports';
 syncMapExportControls();
 for(const id of ['export-png','export-gif']){$(id).disabled=spectrumExportBusy||mapExportBusy||busy||pending||!result||!fftRaw||!config?.spectrum_exports;$(id).title=config?.spectrum_exports?'Save the current view to the output folder':'Restart TEM Workbench to enable image exports'}
}
function clearSpectrumDisplay(){
 resetLiveRegionPreview();
 hideSpectrumHover();hideCentreLoupe();
 $('beta-omega-results').hidden=true;
 $('double-diffraction-details').hidden=true;
 $('fft-image').removeAttribute('href');
 $('crop').removeAttribute('src');
 for(const id of ['fft-overlay','fft-axes','fft-zoom-view','fft-legend','fft-zoom-legend'])$(id).replaceChildren();
 $('fft-legend').hidden=true;$('fft-zoom-legend').hidden=true;
 $('fft-stage').classList.add('spectrum-empty');
 $('timing').textContent='';$('phase-label').textContent='Loading…';
}
function setSpectrumSpinner(show){
 show=show&&!peakEditing()&&!(liveSpectrumPreview&&!isDiffraction());
 for(const id of ['fft-loading','fft-zoom-loading'])$(id).hidden=!show;
 document.querySelector('.previews').classList.toggle('analysis-stalled',show&&!!fftRaw);
}
function beginSpectrumLoading(){
 if(!peakEditing()||!fftRaw)hideSpectrumHover();
 if(spectrumLoading)return;
 spectrumLoading=true;$('fft-stage').setAttribute('aria-busy','true');
 // With no current image there is nothing useful to leave visible during the delay.
 if(!fftRaw){setSpectrumSpinner(true);return}
 spectrumLoadingTimer=setTimeout(()=>{spectrumLoadingTimer=null;if(spectrumLoading)setSpectrumSpinner(true)},1000);
}
function finishSpectrumLoading(){spectrumLoading=false;clearTimeout(spectrumLoadingTimer);spectrumLoadingTimer=null;setSpectrumSpinner(false);$('fft-stage').setAttribute('aria-busy','false')}
function spectrumResultArrived(){
 $('fft-stage').classList.remove('spectrum-empty');
 finishSpectrumLoading();
 // Continuous dragging can keep work queued indefinitely. Count silence since
 // the last displayed result, rather than time since the first pointer event.
 if(pending)beginSpectrumLoading();
}

function syncLargeSpectrumSize(){
 if(document.body.classList.contains('crystal-four-view'))return;
 const {width,height}=$('overview').getBoundingClientRect();
 const size=Math.min(width,height);
 if(size>0)document.querySelector('.previews').style.setProperty('--reference-preview-size',`${size}px`);
 const workspace=document.querySelector('.workspace'),sourcePanel=document.querySelector('.image-panel'),spectrumPanel=document.querySelector('.inspector');
 const sideBySide=Math.abs(sourcePanel.getBoundingClientRect().top-spectrumPanel.getBoundingClientRect().top)<1;
 let sourceGap=0,spectrumGap=0;
 if(sideBySide){
  // Subtract the previous adjustment so resize/header changes cannot accumulate.
  const sourceTop=$('source-image').getBoundingClientRect().top-(parseFloat(workspace.style.getPropertyValue('--source-image-top-gap'))||0);
  const spectrumTop=$('fft-image').getBoundingClientRect().top-(parseFloat(workspace.style.getPropertyValue('--spectrum-image-top-gap'))||0);
  const top=Math.max(sourceTop,spectrumTop);sourceGap=top-sourceTop;spectrumGap=top-spectrumTop;
 }
 workspace.style.setProperty('--source-image-top-gap',`${sourceGap}px`);
 workspace.style.setProperty('--spectrum-image-top-gap',`${spectrumGap}px`);
}
function applyInspectorLayout(){
 const four=!isDiffraction()&&inspectorLayout==='crystal';
 document.body.classList.toggle('fft-only',!isDiffraction()&&inspectorLayout!=='paired');
 document.body.classList.toggle('crystal-four-view',four);
 $('inspector-layout-control').hidden=isDiffraction();
 $('view-real-fft').setAttribute('aria-pressed',String(inspectorLayout==='paired'));
 $('view-fft-only').setAttribute('aria-pressed',String(inspectorLayout==='fft'));
 $('view-crystal-live')?.setAttribute('aria-pressed',String(four));
 setLiveCrystalLayout(four);
 syncLargeSpectrumSize();
}
if(typeof ResizeObserver!=='undefined'){
 const previewSizing=new ResizeObserver(syncLargeSpectrumSize);
 for(const element of [$('overview'),...document.querySelectorAll('.workspace>.panel>.panel-head,.image-caption,.previews figcaption')])previewSizing.observe(element);
}
else window.addEventListener('resize',syncLargeSpectrumSize);
let liveCrystal=null,liveCrystalResult=null,liveCrystalChoice='',crystalSurfaceSlots=[];
function crystalReciprocalView(data=result){
 if(!data?.spectrum?.extent)return null;
 const svg=$('fft'),bitmap=$('fft-image'),limits=fittingLimitDrag?currentFittingLimits():null;
 return {extent:[...data.spectrum.extent],viewBox:svg.getAttribute('viewBox').trim().split(/[\s,]+/).map(Number),imageRect:['x','y','width','height'].map(key=>Number(bitmap.getAttribute(key))),outerRadius:limits?.outer??data.spectrum.g_max??data.settings?.g_max??10,innerRadius:limits?.inner??data.spectrum.g_min??data.settings?.g_min??3,units:data.spectrum.coordinate_units||'nm^-1'};
}
function syncLiveCrystalScale(){if(liveCrystal&&result)liveCrystal.setReciprocalView(crystalReciprocalView(result))}
function setLiveCrystalLayout(enabled){
 const host=$('crystal-comparison');if(!host||typeof CrystalViewer==='undefined')return;
 if(enabled&&!liveCrystal){
  const move=(element,target)=>{const slot=document.createComment('Crystal comparison return position');element.before(slot);crystalSurfaceSlots.push({slot,element});target.append(element)};
  move(document.querySelector('.inspector>.panel-head'),$('crystal-comparison-toolbar'));
  move(document.querySelector('.image-panel>.image-wrap'),$('crystal-source-pane'));
  move(document.querySelector('.inspector>.previews'),$('crystal-fft-pane'));
  host.hidden=false;host.showModal();liveCrystal=CrystalViewer.open({host:$('crystal-live-view')});
  for(const selector of ['.image-panel>.panel-head','.image-panel>.image-caption'])move(document.querySelector(selector),host.querySelector('.crystal-comparison-settings'));
  syncLiveCrystal();
 }else if(!enabled&&liveCrystal){
  for(const {slot,element}of crystalSurfaceSlots)slot.replaceWith(element);crystalSurfaceSlots=[];liveCrystal.destroy();liveCrystal=null;liveCrystalResult=null;liveCrystalChoice='';host.close();
 }
}
function syncLiveCrystal(){
 if(!liveCrystal)return;
 if(!result||!fftRaw||pending){liveCrystal.setPending(busy||pending?'Updating crystal and diffraction for the selected region…':'No current fit. Select an image or move the region to update the preview.',Boolean(busy||pending));return}
 const models=currentCrystalModels();if(!models.length){liveCrystal.setPending('No crystal candidate for this region. Move the selection or enable a crystal search.');return}
 const choice=JSON.stringify(models.map(m=>[m.phase,m.zone_3index,m.rotation_deg,m.predicted_nodes]));
 if(result!==liveCrystalResult||choice!==liveCrystalChoice){liveCrystal.update({models,settings:result.settings,reciprocalView:crystalReciprocalView(result)});liveCrystalResult=result;liveCrystalChoice=choice}
 liveCrystal.setPending('');
}
const savedInspectorLayout=readPreference('tem-inspector-layout','paired');
let inspectorLayout=['fft','crystal'].includes(savedInspectorLayout)?savedInspectorLayout:'paired';
$('crystal-comparison-close').onclick=()=>$('crystal-comparison').close();
$('crystal-comparison').addEventListener('close',()=>{if(inspectorLayout==='crystal'){inspectorLayout='paired';writePreference('tem-inspector-layout','paired');applyInspectorLayout();$('view-crystal-live').focus({preventScroll:true})}});
for(const [id,layout]of [['view-real-fft','paired'],['view-fft-only','fft'],['view-crystal-live','crystal']])$(id).onclick=()=>{
 inspectorLayout=layout;writePreference('tem-inspector-layout',layout);applyInspectorLayout();
};
function hideRegionPreview(){clearTimeout(hoverTimer);hoverTimer=null;hoverKey=null;hoverVersion++;hoverController?.abort();hoverController=null;$('region-hover').hidden=true;$('region-hover').classList.remove('drag-crop')}
function regionContains(r,p){return p.x>=r.x&&p.x<r.x+r.w&&p.y>=r.y&&p.y<r.y+r.h}
function previewKey(r,values){
 const ordered=Object.keys(values).sort().map(k=>[k,values[k]]);
 return JSON.stringify([fileId,meta.sha256_pixels,meta.pixel_x_nm,meta.pixel_y_nm,config.engine,...['x','y','w','h'].map(k=>r[k]),r.polygon||null,r.edge_fade_nm??null,ordered]);
}
function analysisPreview(data){
 const candidates=analysisPhases(data.settings).map(phase=>({phase,model:bestModel(data,phase)}));
 if(data.beta_omega?.fit)candidates.push({model:data.beta_omega.fit,linked:data.beta_omega});
 if(data.classification?.combined_fit)candidates.push({model:data.classification.combined_fit});
 // Keep the same labels as the main candidate table, including repeated phases
 // and linked omega variants, without retaining the full analysis in the cache.
 const previewCandidates=candidates.map(({phase,model,linked})=>({phase,model,
  parts:model?candidateLabelParts(model,data,linked):[{text:phaseLabel(phase),color:phaseColors[phase]}]}));
 return {roi:data.roi,settings:data.settings,label:data.classification.label,
  models:Object.fromEntries(PHASES.map(phase=>[phase,bestModel(data,phase)])),candidates:previewCandidates,
  crop:data.images.crop,images:data.images,extent:data.spectrum.extent};
}
function cacheRegionPreview(key,preview){
 hoverCache.delete(key);hoverCache.set(key,preview);
 // Only the recent encoded previews are retained; no project/backup files.
 while(hoverCache.size>24)hoverCache.delete(hoverCache.keys().next().value);
}
function computedRegionAt(p,savedId){
 if(!meta||isDiffraction()||drag||busy||pending||isGridRunning()||$('run-grid').disabled||rescoreBusy||rescorePending)return null;
 if(savedId){
  const saved=regionProject.regions.find(r=>r.id===savedId);
  const identity=['sha256_pixels','width','height','pixel_x_nm','pixel_y_nm'];
  if(!saved||identity.some(k=>saved.source[k]!==meta[k]))return null;
  return {roi:{...saved.roi},settings:{...saved.settings},name:saved.name,saved:true,models:{}};
 }
 if(grid?.grid.mode!=='overlap'&&result&&result.image_kind!=='diffraction'&&['x','y','w','h'].every(k=>result.roi[k]===roi[k])&&regionContains(roi,p))return analysisPreview(result);
 if(grid&&($('show-grid').checked||$('show-zones').checked&&!$('show-zones').disabled)){
  const candidates=grid.regions.filter(r=>r.leaf&&regionContains(r.roi,p));
  if(grid.grid.mode==='overlap')candidates.sort((a,b)=>((p.x-a.roi.x-a.roi.w/2)/a.roi.w)**2+((p.y-a.roi.y-a.roi.h/2)/a.roi.h)**2-((p.x-b.roi.x-b.roi.w/2)/b.roi.w)**2-((p.y-b.roi.y-b.roi.h/2)/b.roi.h)**2);
  const cell=candidates[0];
  if(cell)return {roi:cell.roi,settings:{...grid.settings},label:cell.label,models:cell.best_zones||{}};
 }
 return null;
}
function renderRegionPreviewDetails(region){
 if(region.hex||region.top||region.support){
  const cell=region.hex||region.top||region.support,heading=$('region-hover-title'),name=$('region-hover-name'),rows=$('region-hover-models');
  const strength=region.support&&strengthMapView(selectedMapView());
  heading.textContent=region.support?(strength?'Match score':'Passing support')+' · overlapping readings':cell.winner?`${cell.winner} · highest average passing score`:'No candidate fits';heading.style.color=region.support?'#dce6ef':phaseColors[cell.winner]||'#dce6ef';
  name.hidden=false;name.textContent=`${cell.samples} windows · ${cell.passes} passes · contributing window shown below`;
  rows.replaceChildren();
  for(const [phase,fit]of Object.entries(cell.phases).filter(([,f])=>region.support||f.support>0).sort((a,b)=>b[1].passing_strength-a[1].passing_strength)){
   const row=document.createElement('div'),label=document.createElement('span'),rank=document.createElement('span'),support=document.createElement('span');
   label.textContent=phaseLabel(phase);label.style.color=phaseColors[phase];rank.textContent='Score '+fit.passing_strength.toFixed(3);support.textContent=(100*fit.support).toFixed(0)+'% passing';row.append(label,rank,support);rows.append(row);
  }
  return;
 }
 const heading=$('region-hover-title');heading.textContent=labels[region.label]||(region.saved?'Saved region':'Computed region');heading.style.color=colors[region.label]||'#dce6ef';
 const name=$('region-hover-name');name.textContent=region.name||'';name.hidden=!region.name;
 const rows=$('region-hover-models');rows.replaceChildren();
 if(!region.label){rows.textContent='Loading saved analysis…';return}
 const candidates=[...(region.candidates||analysisPhases(region.settings).map(phase=>({phase,model:region.models[phase]})))];
 candidates.sort((a,b)=>Number(Boolean(b.model?.valid))-Number(Boolean(a.model?.valid))||compareRank(a.model,b.model));
 for(const {phase,model,parts}of candidates){
  const row=document.createElement('div'),name=document.createElement('span'),rank=document.createElement('span'),status=document.createElement('span');
  if(parts){for(const part of parts){const span=document.createElement('span');span.textContent=part.text;if(part.color)span.style.color=part.color;name.append(span)}}
  else{name.textContent=phaseLabel(phase)+(model?' '+zoneLabel(model):'');name.style.color=phaseColors[phase]}
  rank.textContent=Number.isFinite(model?.score)?(model.score_basis==='joint_rank'?'Joint rank ':'Rank ')+model.score.toFixed(3):'—';rank.className='preview-rank';
  status.textContent=model?(model.score_basis==='joint_rank'?'Linked':model.valid?'Pass':'Below threshold'):'No fit';
  if(model?.score_basis==='joint_rank')row.title='Supported component of a passing β + ω joint fit; this rank belongs to the whole combination.';status.className='muted';
  row.append(name,rank,status);rows.append(row);
 }
}
function positionRegionPreview(x,y){
 const box=$('region-hover'),bounds=box.getBoundingClientRect(),gap=18;
 box.style.left=clamp(x+gap,8,Math.max(8,innerWidth-bounds.width-8))+'px';
 box.style.top=clamp(y-gap-bounds.height,8,Math.max(8,innerHeight-bounds.height-8))+'px';
}
function setRegionPreviewImage(region,src,cropped){
 const r=region.roi,img=$('region-hover-image');
 $('region-hover-view').setAttribute('viewBox',cropped?`0 0 ${r.w} ${r.h}`:`${r.x} ${r.y} ${r.w} ${r.h}`);
 img.setAttribute('width',cropped?r.w:meta.width);img.setAttribute('height',cropped?r.h:meta.height);img.setAttribute('href',src);
 if(typeof clipPolygonPreview==='function')clipPolygonPreview($('region-hover-view'),img,cropped?{...r,x:0,y:0}:r,'hover-polygon-clip');
}
async function setRegionPreviewFFT(region,version){
 const raw=await decodeSpectrumImage(region.images);if(version!==hoverVersion)return;
 $('region-hover-fft-image').setAttribute('href',colourSpectrum(raw,'real_space'));
 const axes=$('region-hover-fft-axes'),ex=region.extent;axes.replaceChildren();
 for(const q of spectrumTicks(ex)){
  if(q>=ex[0]&&q<=ex[1])axes.append(el('text',{x:(q-ex[0])/(ex[1]-ex[0])*420,y:437,'text-anchor':'middle'},q));
  if(q>=ex[2]&&q<=ex[3])axes.append(el('text',{x:-7,y:(ex[3]-q)/(ex[3]-ex[2])*420+4,'text-anchor':'end'},q));
 }
 $('region-hover-fft-status').hidden=true;
}
function hoverComputedRegion(event){
 if(event.pointerType==='touch'||event.buttons){hideRegionPreview();return}
 hoverPointer={x:event.clientX,y:event.clientY};
 const savedId=event.target?.closest('.saved-region-overlay')?.dataset.regionId;
 const region=computedRegionAt(point(event),savedId);if(!region){hideRegionPreview();return}
 const hexIndex=event.target?.closest('[data-hex-index]')?.getAttribute('data-hex-index');
 if(!savedId&&hexIndex!=null&&grid?.aggregation?.hex){
  region.hex=grid.aggregation.hex.cells[Number(hexIndex)];
  if(event.target.closest('[data-support-view]')?.dataset.supportView==='true')region.support=region.hex;
  const contributing=grid.regions.find(r=>r.id===region.hex.region_id);
  if(contributing)region.roi=contributing.roi;
 }
 const supportIndex=event.target?.closest('[data-support-index]')?.getAttribute('data-support-index');
 if(!savedId&&supportIndex!=null&&grid?.aggregation){
  region.support=grid.aggregation.cells[Number(supportIndex)];
  const contributing=grid.regions.find(r=>r.id===region.support.region_id);if(contributing)region.roi=contributing.roi;
 }
 const topIndex=event.target?.closest('[data-top-index]')?.getAttribute('data-top-index');
 if(!savedId&&topIndex!=null&&grid?.aggregation){
  region.top=topMapCell(grid.aggregation.cells[Number(topIndex)]);
  const contributing=grid.regions.find(r=>r.id===region.top.region_id);if(contributing)region.roi=contributing.roi;
 }
 const key=previewKey(region.roi,region.settings),cardKey=key+':'+(savedId||'')+':'+(hexIndex??'')+':'+(supportIndex??'')+':'+(topIndex??'');
 if(cardKey===hoverKey){positionRegionPreview(event.clientX,event.clientY);return}
 hideRegionPreview();hoverKey=cardKey;const version=hoverVersion,source=fileId;
 hoverTimer=setTimeout(async()=>{
  hoverTimer=null;if(version!==hoverVersion)return;
  const cached=region.images?region:hoverCache.get(key),preview={...region,...cached};
  const r=region.roi;renderRegionPreviewDetails(preview);
  $('region-hover-size').textContent=`${(r.w*meta.pixel_x_nm).toFixed(2)} × ${(r.h*meta.pixel_y_nm).toFixed(2)} nm · ${r.w} × ${r.h} px`+(region.saved?' · Saved settings':'');
  setRegionPreviewImage(preview,preview.crop||$('source-image').getAttribute('href'),Boolean(preview.crop));
  $('region-hover-fft-image').removeAttribute('href');$('region-hover-fft-axes').replaceChildren();
  const status=$('region-hover-fft-status');status.textContent='Loading FFT…';status.hidden=false;
  $('region-hover').hidden=false;positionRegionPreview(hoverPointer.x,hoverPointer.y);
  try{
   if(cached){await setRegionPreviewFFT(preview,version);return}
   hoverController=new AbortController();
   const data=await api('analyze',{file_id:source,roi:r,settings:region.settings},hoverController.signal);
   if(version!==hoverVersion)return;
   const detail=analysisPreview(data);cacheRegionPreview(key,detail);
   const completed={...region,...detail};renderRegionPreviewDetails(completed);setRegionPreviewImage(completed,detail.crop,true);
   await setRegionPreviewFFT(completed,version);
   if(version===hoverVersion)positionRegionPreview(hoverPointer.x,hoverPointer.y);
  }catch(error){
   if(version!==hoverVersion)return;
   status.textContent='FFT preview unavailable';status.hidden=false;
   if(region.saved&&!cached)$('region-hover-models').textContent='Analysis unavailable; click the outline to reopen.';
  }
 },180);
}
$('overview').addEventListener('pointerleave',hideRegionPreview);
document.addEventListener('scroll',hideRegionPreview,true);
window.addEventListener('resize',hideRegionPreview);
document.addEventListener('keydown',event=>{if(event.key==='Escape')hideRegionPreview()});

// PNG freezes exact marker positions; GIF renders one cycle of the chosen motion.
function markerMotionAt(mode,phase){
 phase=((phase%1)+1)%1;
 if(mode==='rotate'){
  const angles=[0,45,0,-45,0],sizes=[1.35,.85,1.35,.85,1.35],i=Math.floor(phase*4),f=phase*4-i,t=f*f*(3-2*f);
  return {rotation:angles[i]+(angles[i+1]-angles[i])*t,scale:sizes[i]+(sizes[i+1]-sizes[i])*t,x:0,y:0,opacity:1};
 }
 if(mode==='pulse')return {scale:1,x:0,y:0,opacity:.675+.325*Math.cos(phase*Math.PI*2)};
 if(!['bounce','wobble'].includes(mode))return {scale:1,x:0,y:0,opacity:1};
 const stops=[[1.35,0,0],[1.1,1,-1],[.85,0,1],[1.1,-1,-.5],[1.35,0,0]],i=Math.floor(phase*4),f=phase*4-i,t=f*f*(3-2*f),a=stops[i],b=stops[i+1];
 return {rotation:0,scale:a[0]+(b[0]-a[0])*t,x:mode==='wobble'?a[1]+(b[1]-a[1])*t:0,y:mode==='wobble'?a[2]+(b[2]-a[2])*t:0,opacity:1};
}
// Convert the visible HTML key to native SVG so PNG/GIF rasterization is
// self-contained. Legend swatches stay still while image markers animate.
function appendSpectrumExportLegend(svg){
 const host=$('fft-legend');if(host.hidden)return 452;
 const group=el('g',{'data-export-legend':'true','font-family':'Arial, sans-serif'});
 group.append(el('path',{d:'M-22 444H430',stroke:'#2a3948','stroke-width':.5}));
 group.append(el('text',{x:-22,y:453,fill:'#94a5b8','font-size':5.5},'Overlay key'));
 const measure=document.createElement('canvas').getContext('2d');measure.font='5.5px Arial';
 let y=456;
 for(const row of host.querySelectorAll('.spectrum-legend-row')){
  let x=-22;
  for(const item of row.querySelectorAll('.spectrum-legend-item')){
   const label=item.textContent,width=15+measure.measureText(label).width+9;
   if(x>-22&&x+width>430){x=-22;y+=12}
   const swatch=item.querySelector('svg').cloneNode(true);
   swatch.setAttribute('x',x);swatch.setAttribute('y',y);swatch.setAttribute('width',14);swatch.setAttribute('height',12);
   group.append(swatch,el('text',{x:x+16,y:y+8,fill:'#b9c7d7','font-size':5.5},label));x+=width;
  }
  y+=12;
 }
 svg.append(group);return y+6+12; // Includes the viewBox's -12 top edge.
}
function spectrumSnapshot(includeLegend=true){
 const svg=$('fft').cloneNode(true),markers=[...$('fft').querySelectorAll('.spectrum-marker')].map(m=>{const b=m.getBBox();return {x:b.x+b.width/2,y:b.y+b.height/2,offset:Number(m.getAttribute('data-motion-offset'))||0}});
 svg.querySelectorAll('.manual-snap-overlay,[data-fitting-handle]').forEach(n=>n.remove());
 svg.setAttribute('font-family','Arial, sans-serif');
 for(const node of [svg,...svg.querySelectorAll('[id]')])node.removeAttribute('id');
 for(const attribute of ['tabindex','role','aria-controls','aria-haspopup','aria-label'])svg.removeAttribute(attribute);
 const height=includeLegend?appendSpectrumExportLegend(svg):452;
 svg.setAttribute('viewBox',`-28 -12 464 ${height}`);
 svg.insertBefore(el('rect',{x:-28,y:-12,width:464,height,fill:'#05090e'}),svg.firstChild);
 for(const img of svg.querySelectorAll('image'))img.setAttribute('style','image-rendering:pixelated');
 return {svg,markers,height};
}
function spectrumFrameSVG(snapshot,width,mode,phase){
 const svg=snapshot.svg.cloneNode(true);svg.setAttribute('width',width);svg.setAttribute('height',Math.round(width*snapshot.height/464));
 [...svg.querySelectorAll('.spectrum-marker')].forEach((marker,i)=>{
  const centre=snapshot.markers[i],motion=markerMotionAt(mode,phase+centre.offset/(mode==='rotate'?2:1));
  marker.removeAttribute('class');marker.setAttribute('transform',`translate(${motion.x} ${motion.y}) translate(${centre.x} ${centre.y}) rotate(${motion.rotation||0}) scale(${motion.scale}) translate(${-centre.x} ${-centre.y})`);
  marker.setAttribute('stroke-opacity',motion.opacity);marker.setAttribute('fill-opacity',motion.opacity);
 });
 return new XMLSerializer().serializeToString(svg);
}
async function renderSpectrumFrame(snapshot,width,mode,phase){
 const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(spectrumFrameSVG(snapshot,width,mode,phase));await image.decode();
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=Math.round(width*snapshot.height/464);canvas.getContext('2d').drawImage(image,0,0);return canvas.toDataURL('image/png');
}
async function exportSpectrum(format){
 if(!result||!fftRaw||spectrumExportBusy||mapExportBusy||pending||busy)return;
 if(!config?.spectrum_exports){message('Restart TEM Workbench to enable PNG and GIF exports.',true);return}
 const mode=format==='gif'?$('marker-motion').value:'off',cycleMs=mode==='pulse'?1800:mode==='rotate'?2400:1200,count=mode==='off'?1:Math.round(cycleMs*30/1000);
 if(count>1&&config.spectrum_export_fps!==30){message('Restart TEM Workbench, then reload the page to enable 30 fps GIF exports.',true);return}
 if(count>(config.spectrum_export_max_frames??60)){message('Restart TEM Workbench, then reload the page to enable full-cycle Bounce + rotate GIF exports.',true);return}
 // GIF delays have 10 ms precision. Rounded frame boundaries alternate
 // 30/40 ms delays for 30 fps on average without changing the cycle length.
 const durations=Array.from({length:count},(_,i)=>10*(Math.round((i+1)*cycleMs/count/10)-Math.round(i*cycleMs/count/10)));
 spectrumExportBusy=true;syncSpectrumExportControls();const buttonId='export-'+format;beginExport(buttonId,'Exporting '+format.toUpperCase()+'…');
 const body={file_id:fileId,image_kind:result.image_kind,format,frames:[],duration_ms:count>1?durations:60};
 try{
  // Use the same size for PNG and GIF, including the longest 72-frame
  // motion cycle, within the server's aggregate decoded-pixel budget.
  const snapshot=spectrumSnapshot(),width=Math.min(2800,Math.floor(3200*464/snapshot.height),Math.floor(Math.sqrt(599_000_000/72*464/snapshot.height)));
  for(let i=0;i<count;i++){$(buttonId).textContent=`Exporting ${i+1}/${count}`;exportNotice('Exporting '+format.toUpperCase()+'…',`Preparing frame ${i+1} of ${count}`);body.frames.push(await renderSpectrumFrame(snapshot,width,mode,i/count));await new Promise(resolve=>setTimeout(resolve,0))}
  exportNotice('Saving '+format.toUpperCase()+'…','Writing to the output folder');const saved=await api('export-spectrum',body);finishExport(buttonId,saved.path);
 }catch(error){finishExport(buttonId,null,'Image export failed: '+error.message)}finally{spectrumExportBusy=false;syncSpectrumExportControls()}
}
$('export-crop').onclick=async()=>{
 if($('export-crop').disabled||!result)return;
 const body={file_id:fileId,roi:{...result.roi}};
 beginExport('export-crop','Exporting real-space crop…');
 try{const saved=await api('export-crop',body);finishExport('export-crop',saved.path)}
 catch(error){finishExport('export-crop',null,'Crop export failed: '+error.message)}
 finally{syncSpectrumExportControls()}
};
$('export-png').onclick=()=>exportSpectrum('png');$('export-gif').onclick=()=>exportSpectrum('gif');

function syncMapExportControls(){
 const mismatch=grid&&((grid.settings.scale_mode!=='fixed'&&effectiveScalePenalty()!==grid.settings.scale_penalty_strength)||(grid.settings.scale_mode==='auto_hcp_ratio'&&caPenalty!==(grid.settings.ca_penalty_strength??.10))||peakEvidenceWeight!==grid.settings.peak_evidence_weight||(config?.separate_peak_penalties&&missingPeakWeight!==(grid.settings.missing_peak_weight??grid.settings.peak_evidence_weight))||(config?.fft_brightness_grouping&&brightnessGroupingWeight!==(grid.settings.brightness_grouping_weight??.1))||(config?.double_diffraction_scoring&&ddWeight!==(grid.settings.double_diffraction_weight??0))||(config?.peak_evidence_falloff&&peakFalloff!==(grid.settings.peak_evidence_half_weight_nm_inv??0)));
 for(const id of ['export-map','export-map-grid']){
  const button=$(id);
  button.disabled=!config?.map_exports||!meta||isDiffraction()||grid?.state!=='complete'||Boolean(grid?.error)||grid?.source?.sha256_pixels!==meta?.sha256_pixels||rescoreBusy||rescorePending||componentPoolPending===grid?.id||mismatch||mapExportBusy||spectrumExportBusy;
  button.title=!config?.map_exports?'Restart TEM Workbench, then reload to enable map exports':button.disabled?'Complete a grid and finish reweighting before exporting':'Save the visible map, colours and zone legend as PNG';
 }
}
function blobDataURL(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Could not read the image.'));reader.readAsDataURL(blob)})}
function mapSnapshot(choice=MapPngExport.settings()){
 const original=$('overview'),copy=original.cloneNode(true),nodes=[original,...original.querySelectorAll('*')],copies=[copy,...copy.querySelectorAll('*')];
 const properties=['fill','fill-opacity','stroke','stroke-width','stroke-opacity','stroke-dasharray','stroke-linejoin','opacity','vector-effect','paint-order','font-family','font-size','font-weight','text-anchor','dominant-baseline'];
 nodes.forEach((node,i)=>{const style=getComputedStyle(node);for(const property of properties)copies[i].setAttribute(property,style.getPropertyValue(property))});
 for(const node of copy.querySelectorAll('#roi-box,#roi-handle,#detector-overlay,#overlap-preview,#grid-sampling-progress,#grid-active-windows,title,#saved-regions-map,#polygon-selection'))node.remove();
 const source=copy.querySelector('#source-image');
 for(const node of [copy,...copy.querySelectorAll('*')])for(const attribute of ['id','class','style','role','tabindex'])if(attribute!=='id'||node.tagName!=='clipPath')node.removeAttribute(attribute);
  const width=Math.round(1800*meta.width/Math.max(meta.width,meta.height)),height=Math.round(1800*meta.height/Math.max(meta.width,meta.height));
  copy.setAttribute('xmlns',NS);copy.setAttribute('width',width);copy.setAttribute('height',height);
  const legend=[];
  if(!$('class-legend').hidden)for(const node of $('class-legend').children)if(!node.hidden)legend.push({text:node.dataset.caption||node.textContent,colour:colors[node.dataset.label]});
  if(!$('zone-legend').hidden){
   const entries=$('zone-legend').querySelectorAll('[data-map-legend-entry]');
   if(entries.length){const items=MapPngExport.legendEntries(entries);if(items.some(item=>item.phase))legend.length=0;legend.push(...items)}
   else for(const group of $('zone-legend').querySelectorAll('.zone-legend-group'))for(const node of group.querySelectorAll('.zone-key'))legend.push({text:phaseLabel(group.dataset.phase)+' '+node.textContent,colour:phaseColors[group.dataset.phase]});
  }
  const overlap=grid.grid.mode==='overlap',view=selectedMapView(),support=overlap&&supportMapView(view);
  const phases=analysisPhases(grid.settings),shown=$('map-phase').value==='all'?phases:[$('map-phase').value];
  const blend=support&&shown.length>1?shown.map(p=>({text:phaseLabel(p),colour:phaseColors[p]})):[];
  if(support||!legend.length&&overlap)for(const item of $('map-colour-key').querySelectorAll('[data-phase]'))legend.push({text:item.textContent,colour:phaseColors[item.dataset.phase]});
  if(support&&!legend.length)legend.push(...shown.map(p=>({text:phaseLabel(p),colour:phaseColors[p]})));

  if(overlap&&view==='samples')legend.push({text:`1–${Math.max(1,...(grid.aggregation?.cells||[]).map(c=>c.samples))} windows`,colour:'#00d9e8'});
  if(overlap&&view==='separate')legend.push({text:'Separate structures',colour:'#d692fa'});
  if(overlap&&view==='spread')legend.push(...shown.map(p=>({text:phaseLabel(p),colour:phaseColors[p]})));
  return {svg:copy,source,width,height,file_id:fileId,choice,composition:{width,height,fieldNm:meta.width*meta.pixel_x_nm,legend,blend,hex:overlap&&view.startsWith('hex'),name:meta.name}};
}
function mapFftSource(){
 const key=meta&&!isDiffraction()?JSON.stringify([fileId,meta.sha256_pixels,meta.width,meta.height,meta.pixel_x_nm,meta.pixel_y_nm]):'';
 const ready=Boolean(key&&result&&fftRaw&&!busy&&!pending&&!spectrumLoading&&result.image_kind!=='diffraction');
 const source=fileId,dimensions=meta?{width:meta.width,height:meta.height}:null,values=key?structuredClone(settings()):null;
 const pointsFor=r=>(r.polygon?r.polygon.map(([x,y])=>[r.x+x,r.y+y]):[[r.x,r.y],[r.x+r.w,r.y],[r.x+r.w,r.y+r.h],[r.x,r.y+r.h]]).map(([x,y])=>[x/dimensions.width,y/dimensions.height]);
 const captureRegion=async(r,signal,savedSettings=values,{previewOnly=false,display=MapFftDisplay.defaults(),bindings}={})=>{
  const data=await api(previewOnly?'spectrum-preview':'analyze',{file_id:source,roi:r,settings:savedSettings},signal);
  return {...await MapFftDisplay.capture(data,bindings?MapExportState.restoreDisplay(data,display,bindings):structuredClone(display),!previewOnly),points:pointsFor(data.roi),roi:structuredClone(data.roi),settings:structuredClone(data.settings),extent:[...data.spectrum.extent]};
 };
 const saved=key?regionProject.regions.filter(r=>r.source.id===fileId&&['sha256_pixels','width','height','pixel_x_nm','pixel_y_nm'].every(k=>r.source[k]===meta[k])).map(r=>({id:r.id,name:r.name})):[];
 return {key,ready,dimensions,roi:key?structuredClone(roi):null,settings:values,display:MapFftDisplay.defaults(),phasePresets:enabledPhases.map(phase=>({name:phaseLabel(phase),colour:phaseColors[phase]})),saved,refreshSaved:async()=>{regionProject=await api('regions');renderSavedRegions()},captureRegion:key?captureRegion:null,save:async item=>{
  if(key!==mapFftSource().key)throw new Error('The source image changed.');
  const previous=item.savedId?regionProject.regions.find(r=>r.id===item.savedId):null;
  if(item.savedId&&!previous)throw new Error('This saved selection was removed. Add it as a new selection.');
  const response=await api('regions/save',{file_id:source,source_hash:meta.sha256_pixels,id:item.savedId||null,revision:regionProject.revision,name:item.name,roi:item.roi,settings:item.settings,tags:previous?.tags||[],notes:previous?.notes||''});
  regionProject=response.project;renderSavedRegions();
  if(selectedRegionId===response.region.id)$('region-name').value=response.region.name;
  return {...item,savedId:response.region.id,name:response.region.name,roi:response.region.roi,settings:response.region.settings};
 },captureSaved:async(id,signal)=>{
  const saved=await api('regions/open',{id},signal);
  if(saved.source.id!==source||saved.source.sha256_pixels!==JSON.parse(key)[1])throw new Error('The saved selection belongs to a different image.');
  return {...await captureRegion(saved.roi,signal,saved.settings),savedId:saved.id,name:saved.name};
 },capture:async()=>{
  if(!ready)throw new Error('Wait for the current FFT to finish.');
  // Capture the accepted numerical result and independent display preferences
  // before decoding; later main-view changes cannot relabel this inset.
  const data=structuredClone(result),r=data.roi,display=MapFftDisplay.defaults(true);
  const saved=regionProject.regions.find(entry=>entry.id===selectedRegionId&&JSON.stringify(entry.roi)===JSON.stringify(r)&&JSON.stringify(entry.settings)===JSON.stringify(data.settings));
  return {...await MapFftDisplay.capture(data,display),points:pointsFor(r),extent:[...data.spectrum.extent],roi:r,settings:data.settings,savedId:saved?.id,name:saved?.name};
 }};
}
async function renderMapPng(choice=MapPngExport.settings(),includeInsets=true){
 const snapshot=mapSnapshot(choice);
 const insets=includeInsets?await MapFftInsets.ensure(mapFftSource()):[];
 const response=await fetch(snapshot.source.getAttribute('href'));if(!response.ok)throw new Error('Source preview unavailable.');
 snapshot.source.setAttribute('href',await blobDataURL(await response.blob()));
 const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(snapshot.svg));await image.decode();
 const canvas=MapPngExport.compose({...snapshot.composition,map:image,choice:snapshot.choice});
 MapFftInsets.composite(canvas,insets,canvas.imageBounds);
 return {url:canvas.toDataURL('image/png'),file_id:snapshot.file_id,imageBounds:canvas.imageBounds};
}
function renderMapPlaceholder(choice=MapPngExport.settings()){
 if(!meta||isDiffraction())throw new Error('Select a real-space image to preview its export settings.');
 return MapPngExport.placeholder({source:$('source-image').getAttribute('href'),width:meta.width,height:meta.height,fieldNm:meta.width*meta.pixel_x_nm,name:meta.name,hex:$('map-display').value==='hex',file_id:fileId,choice});
}
MapPngExport.register('main',{ready:()=>!$('export-map').disabled,key:()=>[fileId,meta?.sha256_pixels,grid?.id,grid?.state,grid?.processed,selectedMapView(),$('grid-opacity').value].join('|'),render:choice=>renderMapPng(choice,false),placeholder:renderMapPlaceholder,intensity:()=>$('grid-opacity'),fft:mapFftSource});
async function exportMap(buttonId='export-map'){
 if($(buttonId).disabled)return;
 mapExportBusy=true;syncSpectrumExportControls();beginExport(buttonId,'Exporting map PNG…');
 try{
  const choice=MapPngExport.settings();
  if(choice.background==='transparent'&&!config.map_export_styles)throw new Error('Restart TEM Workbench, then reload to save transparent maps.');
  const rendered=await renderMapPng(choice);
  exportNotice('Saving map PNG…','Writing to the output folder');
  const data=await api('export-spectrum',{file_id:rendered.file_id,image_kind:'real_space_map',format:'png',frames:[rendered.url]});finishExport(buttonId,data.path);
 }catch(error){finishExport(buttonId,null,'Map export failed: '+error.message)}
 finally{mapExportBusy=false;syncSpectrumExportControls()}
}
for(const id of ['export-map','export-map-grid'])$(id).onclick=()=>exportMap(id);

function vectorCellRatio(model){
 if(!['HCP','OMEGA'].includes(model.phase))return '';
 const a=model.fitted_a_nm??model.nominal_a_nm/model.shared_scale;
 const c=model.fitted_c_nm??(['auto_hcp_ac','auto_hcp_ratio'].includes(model.scale_mode)?null:model.nominal_c_nm/model.shared_scale);
 return model.c_axis_visible===false||!Number.isFinite(a)||!Number.isFinite(c)||a<=0||c<=0?' · c/a unconstrained':` · c/a ${(c/a).toFixed(4)}`;
}
function vectorCellSummary(model){
 if(model.coordinate_units==='relative')return vectorCellRatio(model);
 const dimension=(axis,value)=>`${axis} ${Number.isFinite(value)&&value>0?value.toFixed(4)+' nm':'unconstrained'}`;
 const axes=model.phase==='ORT'?['a','b','c']:['HCP','OMEGA'].includes(model.phase)?['a','c']:['a'];
 const values=axes.map(axis=>{
  let value=model['fitted_'+axis+'_nm'];
  if(value==null&&!(axis==='c'&&['auto_hcp_ac','auto_hcp_ratio'].includes(model.scale_mode)))value=model['nominal_'+axis+'_nm']/model.shared_scale;
  if(model.axis_observable?.['abc'.indexOf(axis)]===false||(axis==='c'&&model.c_axis_visible===false))value=null;
  return dimension(axis,value);
 });
 return ' · '+values.join(' · ')+vectorCellRatio(model);
}
function matchedReflectionVectors(model){
 const selected=[];
 for(const match of (model.matches||[]).filter(m=>m.predicted_q&&m.hkl).sort((a,b)=>Math.hypot(...a.predicted_q)-Math.hypot(...b.predicted_q))){
  const sign=match.predicted_q[1]<0||(match.predicted_q[1]===0&&match.predicted_q[0]<0)?-1:1,q=match.predicted_q.map(v=>sign*v),g=Math.hypot(...q);
  if(!g||selected.some(s=>Math.abs(s.q[0]*q[1]-s.q[1]*q[0])/(s.g*g)<.15))continue;
  selected.push({q,g,hkl:match.hkl,sign});if(selected.length===2)break;
 }
 return selected;
}
function fittedReferenceVectors(model){
 const strong=new Set((model.matches||[]).map(m=>m.node_index)),weak=new Set((model.peak_evidence?.nodes||[]).filter(n=>n.status==='weak').map(n=>n.node_index));
 const nodes=(model.predicted_nodes||[]).map((node,i)=>({...node,i,g:Math.hypot(...node.q)})).filter(n=>n.g>0).sort((a,b)=>a.g-b.g);
 const vector=(node,sign=1)=>({q:node.q.map(v=>v*sign),g:node.g,hkl:node.hkl,sign});
 let best=null,bestScore=-Infinity;
 // Select a short, well-supported closed trio from the already fitted lattice.
 // These illustrate the fit; they do not replace its all-peak comparison.
 for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
  const a=nodes[i],b=nodes[j];if(Math.abs(a.q[0]*b.q[1]-a.q[1]*b.q[0])/(a.g*b.g)<.25)continue;
  for(const sign of [1,-1]){
   const sum=a.q.map((v,k)=>v+sign*b.q[k]);
   for(const c of nodes){if(c.i===a.i||c.i===b.i)continue;
    const cSign=sum[0]*c.q[0]+sum[1]*c.q[1]<0?-1:1;
    if(Math.hypot(sum[0]-cSign*c.q[0],sum[1]-cSign*c.q[1])>1e-4)continue;
    const score=[a,b,c].reduce((s,n)=>s+(strong.has(n.i)?100:weak.has(n.i)?10:0),0)-a.g-b.g-c.g;
    if(score>bestScore){bestScore=score;best=[{...vector(a),coefficient:1},{...vector(b,sign),coefficient:1},{...vector(c,cSign),coefficient:-1}]}
   }
  }
 }
 if(!best){
  best=[];
  for(const node of [...nodes].sort((a,b)=>Number(strong.has(b.i))-Number(strong.has(a.i))||a.g-b.g)){
   if(best.some(v=>Math.abs(v.q[0]*node.q[1]-v.q[1]*node.q[0])/(v.g*node.g)<.25))continue;
   best.push(vector(node));if(best.length===2)break;
  }
 }
 best.sort((a,b)=>b.g-a.g);
 let letter=0,length=best[0]?.g;
 return best.map(v=>{
  // Share letters only for equal fitted lengths, allowing numerical roundoff.
  if(Math.abs(v.g-length)>1e-6*Math.max(1,length)){letter++;length=v.g}
  return {...v,name:'ABC'[letter]};
 });
}
function fittedVectorSummary(vectors){
 const [a,b]=vectors;
 const angle=b?Math.acos(clamp((a.q[0]*b.q[0]+a.q[1]*b.q[1])/(a.g*b.g),-1,1))*180/Math.PI:null;
 const angleLabel=angle===null?'One direction':`∠${a.name}${b.name} ${angle.toFixed(1)}°`;
 if(vectors.length!==3)return angleLabel+' · no closed trio';
 // Repeated letters describe equal lengths, so avoid an ambiguous A = A + B equation.
 if(new Set(vectors.map(v=>v.name)).size<3)return angleLabel+' · '+vectors.map(v=>v.name).join('/');
 // Reordering lengths must also reorder the signed vector equation.
 const terms=vectors.slice(1).map(v=>({name:v.name,sign:-v.coefficient/a.coefficient})).sort((x,y)=>y.sign-x.sign);
 return `${angleLabel} · ${a.name} = ${terms[0].sign<0?'− ':''}${terms[0].name} ${terms[1].sign<0?'−':'+'} ${terms[1].name}`;
}
function vectorLabelText(value,attrs){
 const text=el('text',attrs);
 // SVG combining marks can drift onto adjacent indices with font fallback.
 // Decorate each negative index itself, keeping brackets and spaces unbarred.
 for(const part of value.split(/((?:\d\u0305)+)/)){
  if(!part)continue;
  text.append(part.includes('\u0305')
   ?el('tspan',{'text-decoration':'overline'},part.replaceAll('\u0305',''))
   :document.createTextNode(part));
 }
 if(value.includes('\u0305'))text.setAttribute('aria-label',value);
 return text;
}
function addVectorLabel(parent,attrs,lines,height,opacity){
 const group=el('g',{'font-family':'Arial, sans-serif',...attrs});
 const background=el('rect',{width:1,height,rx:2,fill:'#05090e',opacity});
 const text=lines.map(([value,size,y,fill])=>vectorLabelText(value,{x:5,y,fill,'font-size':size}));
 group.append(background,...text);parent.append(group);
 // Measure attached SVG text so boxes and collision checks use the drawn width.
 const width=Math.ceil(Math.max(...text.map(node=>node.getComputedTextLength())))+10;
 background.setAttribute('width',width);
 return {group,w:width,h:height};
}
function vectorLabelPosition(x,y,w,h,occupied,anchors){
 const candidates=[[x+10,y-h-8],[x+10,y+8],[x-w-10,y-h-8],[x-w-10,y+8],
  [x-w/2,y-h-12],[x-w/2,y+12],[x-w-12,y-h/2],[x+12,y-h/2]];
 for(let ly=5;ly<=415-h;ly+=12)for(let lx=5;lx<=415-w;lx+=12)candidates.push([lx,ly]);
 const overlap=(a,b,pad)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w+pad)-Math.max(a.x,b.x-pad))*Math.max(0,Math.min(a.y+a.h,b.y+b.h+pad)-Math.max(a.y,b.y-pad));
 let chosen=null,best=Infinity;
 for(const [lx,ly]of candidates){
  const p={x:clamp(lx,5,415-w),y:clamp(ly,5,415-h),w,h};
  const dx=x-clamp(x,p.x,p.x+w),dy=y-clamp(y,p.y,p.y+h);
  const score=occupied.reduce((sum,box)=>sum+overlap(p,box,4),0)*10000+
   anchors.reduce((sum,box)=>sum+overlap(p,box,2),0)*20+dx*dx+dy*dy+
   .03*((x-p.x-w/2)**2+(y-p.y-h/2)**2);
  if(score<best){best=score;chosen=p}
 }
 occupied.push(chosen);return chosen;
}
function drawReflectionVectors(qp,view=null){
 const control=view?.control||$,data=view?.data||result,target=view?.overlay||control('fft-overlay');
 const mode=control('reflection-vectors').value,abc=mode.startsWith('fitted_'),choice=mode.slice(7),info=control('vector-info').value;
 if(mode==='off')return;
 const models=overlayModels(data,choice,{vectors:true,phases:view?.phases}),occupied=[],groups=[];
 for(const model of models){
  const vectors=(abc?fittedReferenceVectors(model):matchedReflectionVectors(model)).map((v,i)=>({...v,name:abc?v.name:`P${i+1}`}));
  if(vectors.length)groups.push({phase:model.phase,model,vectors,style:vectorFitStyle(model,view)});
 }
 // Keep full measurements together below the zone/angle summary. Equal-length
 // fitted vectors share a letter and therefore a single measurement row.
 const panels=(info==='summary'||info==='full'?groups:[]).map(({phase,model,vectors,style})=>{
  const lines=[[style.name+' '+zoneLabel(model,control('hcp-notation').value)+(info==='full'?vectorCellSummary(model):''),10,12,style.color]];
  let baseline=26;
  if(abc){lines.push([fittedVectorSummary(vectors),9,baseline,'#dce6ef']);baseline+=13}
  const seen=new Set();
  if(info==='full')for(const {g,hkl,sign,name}of vectors){
   if(seen.has(name))continue;seen.add(name);
   const prefix=abc?name:`${phaseLabel(phase,data.settings?.material)} ${planeLabel(model,hkl,sign,control('hcp-notation').value)}`;
   lines.push([`${prefix} · g ${g.toFixed(3)} ${reciprocalUnit()}${model.coordinate_units==='relative'?'':` · d ${(1/g).toFixed(4)} nm`}`,9,baseline,'#edf5fc']);baseline+=13;
  }
  const panel=addVectorLabel(target,{'data-vector-key':phase},lines,baseline-7,.92);
  panel.group.append(el('title',{},'Distances and cell dimensions from the fitted lattice. Full details show cell parameters once in the header; unconstrained axes are not measurements.'));
  return panel;
 });
 let top=415-panels.reduce((sum,p)=>sum+p.h,0)-Math.max(0,panels.length-1)*4;
 for(const panel of panels){
  panel.group.setAttribute('transform',`translate(5 ${top})`);
  occupied.push({x:5,y:top,w:panel.w,h:panel.h});top+=panel.h+4;
 }
 const points=[[0,0],...groups.flatMap(entry=>entry.vectors.map(v=>v.q)),
  ...(data.spectrum?.peaks||[]).flatMap(p=>p.observed_spots||[[p.qx,p.qy],[-p.qx,-p.qy]])];
 const anchors=points.map(q=>{const [x,y]=qp(...q);return {x:x-8,y:y-8,w:16,h:16}});
 for(const {phase,model,vectors,style}of groups){
  for(const {q,g,sign,hkl,name}of vectors){
   const [ox,oy]=qp(0,0),[x,y]=qp(...q),dx=x-ox,dy=y-oy,length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length,color=style.color;
   const group=el('g',{'data-reflection-vector':phase,'data-vector-name':style.name+' '+zoneLabel(model,control('hcp-notation').value),'data-vector-colour':color,'data-legend-color-target':style.colorTarget});
   const line=el('path',{d:`M${ox} ${oy}L${x} ${y}M${x-7*ux+3*uy} ${y-7*uy-3*ux}L${x} ${y}L${x-7*ux-3*uy} ${y-7*uy+3*ux}`,stroke:color,'stroke-width':1.2,fill:'none'});
   if(!model.valid)line.setAttribute('stroke-dasharray','4 3');group.append(line);target.append(group);
   const identifier=abc?(groups.length===1?name:`${style.name} ${name}`):`${style.name} ${planeLabel(model,hkl,sign,control('hcp-notation').value)}`;
   const label=addVectorLabel(group,{'data-vector-label':phase},[[identifier,9.5,11,color]],16,.88);
   const {x:lx,y:ly}=vectorLabelPosition(x,y,label.w,label.h,occupied,anchors);
   label.group.setAttribute('transform',`translate(${lx} ${ly})`);
   const edgeX=clamp(x,lx,lx+label.w),edgeY=clamp(y,ly,ly+label.h),distance=Math.hypot(edgeX-x,edgeY-y);
   if(distance>12){
    const lead=el('path',{d:`M${x+8*(edgeX-x)/distance} ${y+8*(edgeY-y)/distance}L${edgeX} ${edgeY}`,stroke:color,'stroke-width':.7,'stroke-dasharray':'2 2',opacity:.7,fill:'none','data-vector-leader':phase});
    group.insertBefore(lead,label.group);
   }
   group.append(el('title',{},`${style.name} ${zoneLabel(model,control('hcp-notation').value)} · ${abc?name+': ':''}${planeLabel(model,hkl,sign,control('hcp-notation').value)} · g ${g.toFixed(3)} ${reciprocalUnit()}${model.coordinate_units==='relative'?'':` · d ${(1/g).toFixed(4)} nm`}. Fitted lattice.${abc?' Letters run from longest to shortest reciprocal length; equal lengths share a letter.':''} These are not real-space unit-cell edges.`));
  }
 }
}

const VECTOR_MODES=['off',...['winner','winner_any','passing',...PHASES,'both','all','related'].flatMap(choice=>['fitted_'+choice,'planes_'+choice])];
const savedVectors=fittedVectorMode(readPreference('tem-reflection-vectors','fitted_winner'));
syncOverlayMenus($('overlay').value,VECTOR_MODES.includes(savedVectors)?savedVectors:'fitted_winner');
$('reflection-vectors').onchange=()=>{writePreference('tem-reflection-vectors',$('reflection-vectors').value);drawFFT()};
const savedVectorInfo=readPreference('tem-vector-info','off');
$('vector-info').value=['off','summary','full'].includes(savedVectorInfo)?savedVectorInfo:'off';
$('vector-info').onchange=()=>{writePreference('tem-vector-info',$('vector-info').value);drawFFT()};

start();

let demoDownloadTimer=null;
function renderDemoDownload(job){
 const running=job?.state==='running';
 $('download-demo-pack').disabled=!config?.demo_download||running;
 $('cancel-demo-pack').hidden=!running;
 if(job&&job.state!=='idle')$('demo-pack-status').textContent=(job.message||'Downloading…')+(running?` · ${(job.bytes/1048576).toFixed(1)}${job.total?' / '+(job.total/1048576).toFixed(1):''} MB`:'');
}
async function pollDemoDownload(){
 clearTimeout(demoDownloadTimer);
 try{
  const job=await api('demo-pack');renderDemoDownload(job);
  if(job.state==='running')demoDownloadTimer=setTimeout(pollDemoDownload,750);
  else if(job.state==='complete'){
   const updated=await api('config');config.files=updated.files;renderFileList();renderFavorites();
   if(!meta&&config.files.length){$('file').value=config.files[0].id;await openFile()}
  }
 }catch(e){$('demo-pack-status').textContent=e.message;$('download-demo-pack').disabled=false}
}
$('download-demo-pack').onclick=async()=>{
 $('download-demo-pack').disabled=true;
 try{renderDemoDownload(await api('demo-pack',{url:$('demo-pack-url').value}));writePreference('tem-demo-pack-url',$('demo-pack-url').value);pollDemoDownload()}
 catch(e){$('demo-pack-status').textContent=e.message;$('download-demo-pack').disabled=false}
};
$('cancel-demo-pack').onclick=async()=>{try{await api('demo-pack/cancel',{})}catch(e){$('demo-pack-status').textContent=e.message}};

function offerDemoDownload(){
 if(demoPromptShown||!config?.demo_download||config.files.length||config.demo_job?.state==='running')return;
 demoPromptShown=true;
 $('demo-download-prompt').showModal();
}
$('demo-prompt-later').onclick=()=>$('demo-download-prompt').close();
$('demo-prompt-folder').onclick=()=>{
 $('demo-download-prompt').close();openProjectSettings();chooseFolder('source-0-path');
};
$('demo-prompt-download').onclick=()=>{
 $('demo-download-prompt').close();openProjectSettings();$('project-image-tools').open=true;$('download-demo-pack').click();
};

// Editing uses the last displayed coordinate system, never stale analysis as a new result.
let peakEditBusy=false,displayedDiffraction=null,snapPointer=null,radiusDrag=null,peakUndo=[];
function peakEditing(){return isDiffraction()&&['add','remove'].includes($('diff-tool').value)}
function syncPeakTool(){
 document.body.classList.toggle('editing-peaks',peakEditing());
 syncDetectorToolIndicators();
 for(const button of document.querySelectorAll('[data-detector-tool]'))button.setAttribute('aria-pressed',String(button.dataset.detectorTool===$('diff-tool').value));
 setSpectrumSpinner(spectrumLoading&&spectrumLoadingTimer===null);
}
for(const button of document.querySelectorAll('[data-detector-tool]'))button.onclick=()=>{
 if(button.dataset.detectorTool==='center')openCentreDialog();else setDetectorTool(button.dataset.detectorTool);
};
for(const id of ['diff-snap-radius','diff-dedupe-radius']){
 const fallback=id==='diff-snap-radius'?.5:.1,saved=readPreference('tem-'+id+'-nm-inv',fallback);$(id).value=Number.isFinite(saved)&&saved>=.001&&saved<=5?saved:fallback;
 $(id).onchange=()=>{const value=Number($(id).value);if(Number.isFinite(value)&&value>=.001&&value<=5)writePreference('tem-'+id+'-nm-inv',value);drawSnapOverlays()};
}
$('diff-snap').onchange=drawSnapOverlays;
function syncPeakEditControls(){
 const edits=diffractionSettings?.peak_edits||[];
 $('diff-undo-peak').disabled=(!edits.length&&!peakUndo.length)||peakEditBusy;
 $('diff-reset-peaks').disabled=!edits.length||peakEditBusy;
 if(isDiffraction())$('diff-peak-note').textContent=`${edits.length} peak edit(s). Click either image. Drag an add ring to re-snap, or a removal ring to resize the cleared area. Edit circles stay visible on the detector and appear on the pattern while adding/removing peaks; × deletes an edit. Manual additions count as measured evidence. ${busy||pending?'Updating fits in the background…':''}`;
}
function editSnapshot(){return result?.image_kind==='diffraction'?result:displayedDiffraction}
function effectiveDetector(){
 const d={...diffractionSettings},t=currentTranslation();
 if(t?.applied)[d.center_x,d.center_y]=t.fitted_center_px;
 else if(peakEditing()&&editSnapshot()) [d.center_x,d.center_y]=editSnapshot().spectrum.beam_center_px;
 return d;
}
function reciprocalDistance(a,b,d=effectiveDetector()){return Math.hypot((a.x-b.x)*d.pixel_x_nm_inv,(a.y-b.y)*d.pixel_y_nm_inv)}
function savedSnapRadius(edit){return edit.snap_radius_nm_inv??(edit.snap_radius_px??50)*Math.sqrt(diffractionSettings.pixel_x_nm_inv*diffractionSettings.pixel_y_nm_inv)}
function savedRemovalRadius(edit){return edit.radius_nm_inv??edit.radius_px*Math.sqrt(diffractionSettings.pixel_x_nm_inv*diffractionSettings.pixel_y_nm_inv)}
function setDetectorCentre(x,y){
 if(!isDiffraction()||!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>=meta.width||y>=meta.height)return;
 diffractionSettings.center_x=x;diffractionSettings.center_y=y;commitDetector();
}
function openCentreDialog(){
 if(!isDiffraction()||!diffractionSettings)return;
 setDetectorTool('view');
 for(const [axis,size] of [['x',meta.width],['y',meta.height]]){
  const field=$('diff-centre-'+axis);field.max=size-1;field.value=diffractionSettings['center_'+axis];
 }
 $('diff-centre-dialog').showModal();
}
$('diff-centre-form').onsubmit=event=>{
 event.preventDefault();if(!$('diff-centre-form').reportValidity())return;
 setDetectorCentre(Number($('diff-centre-x').value),Number($('diff-centre-y').value));
 $('diff-centre-dialog').close();
};
$('diff-centre-cancel').onclick=()=>$('diff-centre-dialog').close();
$('diff-centre-pick').onclick=()=>{
 $('diff-centre-dialog').close();setDetectorTool('center');
 message('Click either image to set the starting centre. Press Escape to return to View.');
};
function editableObservations(includeWeak=false){
 const snapshot=editSnapshot(),edits=diffractionSettings?.peak_edits||[],applied=snapshot?.settings.diffraction?.peak_edits||[];let points=[],common=0;
 const sameEdit=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(key=>a[key]===b[key]);
 while(common<edits.length&&common<applied.length&&sameEdit(edits[common],applied[common]))common++;
 if(snapshot){const [cx,cy]=snapshot.spectrum.beam_center_px,d=snapshot.settings.diffraction;
  points=[...(snapshot.spectrum.peaks||[]),...(includeWeak?snapshot.spectrum.weak_maxima||[]:[])].flatMap(p=>(p.observed_spots||[]).map(q=>{
   const point={x:cx+q[0]/d.pixel_x_nm_inv,y:cy-q[1]/d.pixel_y_nm_inv,profile_id:p.profile_id};
   const index=edits.findLastIndex(edit=>edit.action==='add'&&Math.hypot(point.x-edit.x,point.y-edit.y)<.01);
   return index>=0?{...point,...edits[index],index,manual:true}:point;
  }));
 }
 // The snapshot already includes its saved edits; replay only pending changes.
 edits.slice(common).forEach((edit,offset)=>{
  const distance=p=>edit.radius_nm_inv!==undefined?reciprocalDistance(p,edit):Math.hypot(p.x-edit.x,p.y-edit.y),radius=edit.radius_nm_inv??edit.radius_px;
  if(edit.action==='remove'&&edit.single){
   const nearest=points.reduce((best,p)=>!best||distance(p)<distance(best)?p:best,null);
   if(nearest&&distance(nearest)<=radius)points=points.filter(p=>p!==nearest);
  }else points=points.filter(p=>distance(p)>radius);
  if(edit.action==='add')points.push({...edit,index:common+offset,manual:true});
 });
 return points;
}
function rememberPeakUndo(){peakUndo.push(structuredClone(diffractionSettings.peak_edits||[]));if(peakUndo.length>200)peakUndo.shift()}
function inDetectorBand(x,y,d){const g=Math.hypot((x-d.center_x)*d.pixel_x_nm_inv,(d.center_y-y)*d.pixel_y_nm_inv);return x>=0&&y>=0&&x<meta.width&&y<meta.height&&g>=d.exclude_radius_nm_inv&&g<=Number($('g-max').value)&&!d.masks.some(m=>x>=m.x&&x<=m.x+m.w&&y>=m.y&&y<=m.y+m.h)}
async function editDetectorPeak(x,y){
 if(peakEditBusy||!isDiffraction())return;
 if(!config.reciprocal_peak_edit_radii){message('Restart TEM Workbench to enable reciprocal-distance peak editing.',true);return}
 const tool=$('diff-tool').value,d=effectiveDetector(),version=sourceRequest,origin={x,y};
 const radius=Number($('diff-snap-radius').value),dedupeRadius=Number($('diff-dedupe-radius').value);
 if(!Number.isFinite(radius)||radius<.001||radius>5||!Number.isFinite(dedupeRadius)||dedupeRadius<.001||dedupeRadius>5){message('Use snap and deduplication radii of 0.001–5 nm⁻¹.',true);return}
 if((diffractionSettings.peak_edits||[]).length>=200){message('Undo or reset peak edits before adding more.',true);return}
 peakEditBusy=true;syncPeakEditControls();
 try{
  const snapped=tool==='add'&&$('diff-snap').checked;
  if(tool==='remove'){
   if(x<0||y<0||x>=meta.width||y>=meta.height)throw new Error('Choose a point inside the detector image.');
  }else if(tool==='add'){
   if(snapped)({x,y}=await api('diffraction/snap',{file_id:fileId,diffraction:d,x,y,radius_nm_inv:radius,g_max:Number($('g-max').value)}));
   if(!inDetectorBand(x,y,d))throw new Error('Choose a point inside the fitting band and outside exclusions.');
  }else return;
  if(version!==sourceRequest)return;
  rememberPeakUndo();diffractionSettings.peak_edits??=[];
  diffractionSettings.peak_edits.push({action:tool,x,y,radius_nm_inv:dedupeRadius,...(tool==='add'?{snap_x:origin.x,snap_y:origin.y,snap_radius_nm_inv:radius}:{})});
  commitDetector();message(tool==='remove'?`Removing all peaks within ${dedupeRadius.toFixed(3)} nm⁻¹.`:`Added observation at ${x.toFixed(1)}, ${y.toFixed(1)} px.`);
 }catch(error){message(error.message,true)}finally{peakEditBusy=false;syncPeakEditControls();drawSnapOverlays()}
}
function detectorPoint(event,svg){
 const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
 if(svg===$('overview'))return p;
 const snapshot=editSnapshot();if(!snapshot||p.x<0||p.x>420||p.y<0||p.y>420)return null;
 const e=snapshot.spectrum.extent,[cx,cy]=snapshot.spectrum.beam_center_px,d=snapshot.settings.diffraction;
 return {x:cx+(e[0]+p.x/420*(e[1]-e[0]))/d.pixel_x_nm_inv,y:cy-(e[3]-p.y/420*(e[3]-e[2]))/d.pixel_y_nm_inv};
}
function editSpectrumPeak(event,svg){
 if(!isDiffraction()||!svg||!['add','remove','center'].includes($('diff-tool').value))return false;
 event.preventDefault();const p=detectorPoint(event,svg);
 if(p){if($('diff-tool').value==='center')setDetectorCentre(p.x,p.y);else editDetectorPeak(p.x,p.y)}
 return true;
}
function deletePeakEdit(index){
 if(!isDiffraction()||peakEditBusy||radiusDrag||!['add','remove'].includes(diffractionSettings?.peak_edits?.[index]?.action))return;
 rememberPeakUndo();diffractionSettings.peak_edits.splice(index,1);snapPointer=null;
 commitDetector();drawSnapOverlays();message('Peak edit deleted. Undo peak edit restores it.');
}
// Shared wide edge target, square radius handle and in-ring delete cross.
function appendRadiusEditControls(group,{cx,cy,rx,ry,colour,handleSize=2.8,half=4,deleteGap=0,resizeAttrs,deleteAttrs,deleteLabel}){
 group.append(el('ellipse',{cx,cy,rx,ry,fill:'none',stroke:'transparent','stroke-width':12,'vector-effect':'non-scaling-stroke','pointer-events':'stroke',class:'snap-radius-handle',...resizeAttrs}));
 group.append(el('rect',{x:cx+rx-handleSize,y:cy-handleSize,width:handleSize*2,height:handleSize*2,fill:colour,stroke:'#101925','stroke-width':1,'vector-effect':'non-scaling-stroke','pointer-events':'all',class:'snap-radius-handle',...resizeAttrs}));
 const bx=cx+rx*.55,by=cy-Math.max(ry*.55,deleteGap);
 const button=el('g',{role:'button',tabindex:0,'aria-label':deleteLabel,'pointer-events':'all',style:'cursor:pointer',...deleteAttrs});
 button.append(el('title',{},deleteLabel));
 button.append(el('rect',{x:bx-half*1.4,y:by-half*1.4,width:half*2.8,height:half*2.8,rx:half*.5,fill:'#101925',stroke:colour,'stroke-width':1,'vector-effect':'non-scaling-stroke'}));
 button.append(el('path',{d:`M${bx-half*.6},${by-half*.6}l${half*1.2},${half*1.2}M${bx+half*.6},${by-half*.6}l${-half*1.2},${half*1.2}`,stroke:colour,'stroke-width':1.5,'vector-effect':'non-scaling-stroke'}));
 group.append(button);
}
function drawSnapOverlays(){
 syncDetectorToolIndicators();
 for(const svg of [$('overview'),$('fft'),$('fft-zoom-view').querySelector('svg')].filter(Boolean)){
  // Refresh peak-edit rings without removing the independent fitting-limit controls.
  svg.querySelectorAll('.manual-snap-overlay').forEach(n=>n.remove());
  if(!isDiffraction()||!diffractionSettings)continue;
  const source=svg===$('overview'),snapshot=editSnapshot();if(!source&&(!snapshot||!peakEditing()||!spectrumOverlaysVisible()))continue;
  const d=source?diffractionSettings:snapshot.settings.diffraction,e=snapshot?.spectrum.extent,c=snapshot?.spectrum.beam_center_px;
  const sx=source?1/d.pixel_x_nm_inv:420/(e[1]-e[0]),sy=source?1/d.pixel_y_nm_inv:420/(e[3]-e[2]);
  const project=(x,y)=>source?[x,y]:[((x-c[0])*d.pixel_x_nm_inv-e[0])/(e[1]-e[0])*420,(e[3]-(c[1]-y)*d.pixel_y_nm_inv)/(e[3]-e[2])*420];
  const group=el('g',{class:'manual-snap-overlay','pointer-events':'none'});svg.append(group);
  const ring=(x,y,r,index,removal=false,legacyPixels=null)=>{
   const [cx,cy]=project(x,y),rx=legacyPixels===null?r*sx:legacyPixels*d.pixel_x_nm_inv*sx,ry=legacyPixels===null?r*sy:legacyPixels*d.pixel_y_nm_inv*sy;
   const colour=removal?'#ff879b':'#c58aff',attrs={cx,cy,rx,ry,fill:removal?colour:'none','fill-opacity':removal?.06:0,stroke:colour,'stroke-width':1.3,'vector-effect':'non-scaling-stroke'};
   const boundary=el('ellipse',{...attrs,'stroke-dasharray':index===null?'3 3':'5 3',...(index===null?{'data-hover-peak-radius':'true'}:{}),...(removal?{'data-removal-index':index}:{})});
   boundary.append(el('title',{},removal?`Peak removal radius ${r.toFixed(3)} ${reciprocalUnit()}${diffractionSettings.peak_edits?.[index]?.single?' (legacy single spot; resize to remove all within radius)':''}`:'Peak snap search'));
   group.append(boundary);
   if(index!==null){
    appendRadiusEditControls(group,{cx,cy,rx,ry,colour,handleSize:source?Math.max(meta.width/350,4):2.8,half:source?Math.max(5,meta.width/180):4,
     resizeAttrs:peakEditing()?{'data-snap-index':index}:{'pointer-events':'none'},deleteAttrs:{'data-delete-peak-edit':index},
     deleteLabel:removal?'Delete peak removal area':'Delete manual peak addition'});
   }
   if(index===null||radiusDrag?.index===index)group.append(el('text',{x:cx+rx+(source?12:4),y:cy,fill:colour,'font-size':source?Math.max(28,meta.width/85):8,stroke:'#0a1119','stroke-width':source?6:1,'paint-order':'stroke'},`${r.toFixed(3)} ${reciprocalUnit()}`));
  };
  (diffractionSettings.peak_edits||[]).forEach((edit,index)=>{
   const dragging=radiusDrag?.index===index;
   if(edit.action==='remove')ring(edit.x,edit.y,dragging?radiusDrag.radius:savedRemovalRadius(edit),index,true,!dragging&&edit.radius_nm_inv===undefined?edit.radius_px:null);
   else if(edit.action==='add')ring(edit.snap_x??edit.x,edit.snap_y??edit.y,dragging?radiusDrag.radius:savedSnapRadius(edit),index);
  });
  if(peakEditing()&&snapPointer?.svg===svg&&!radiusDrag){
   const removing=$('diff-tool').value==='remove';
   if(removing||$('diff-snap').checked){
    const r=Number($(removing?'diff-dedupe-radius':'diff-snap-radius').value);
    if(r>=.001&&r<=5)ring(snapPointer.x,snapPointer.y,r,null,removing);
   }
  }
 }
 syncSpectrumHoverRadii();syncCentreLoupeOverlays();
}
async function finishRadiusDrag(cancel=false){
 if(!config.reciprocal_peak_edit_radii){radiusDrag=null;drawSnapOverlays();message('Restart TEM Workbench to change peak radii in nm⁻¹.',true);return}
 const drag=radiusDrag;if(!drag)return;radiusDrag=null;snapPointer=null;
 if(cancel||drag.radius===drag.original){drawSnapOverlays();return}
 const edit=diffractionSettings?.peak_edits?.[drag.index];if(!edit)return;
 if(edit.action==='remove'){
  rememberPeakUndo();const updated={...edit,radius_nm_inv:drag.radius};delete updated.radius_px;delete updated.single;
  diffractionSettings.peak_edits[drag.index]=updated;commitDetector();drawSnapOverlays();message(`Removal radius ${drag.radius.toFixed(3)} nm⁻¹; removing all peaks inside.`);return;
 }
 const version=sourceRequest;peakEditBusy=true;
 try{
  const d=effectiveDetector(),p=await api('diffraction/snap',{file_id:fileId,diffraction:d,x:drag.x,y:drag.y,radius_nm_inv:drag.radius,g_max:Number($('g-max').value)});
  if(version!==sourceRequest)return;
  rememberPeakUndo();diffractionSettings.peak_edits[drag.index]={...edit,...p,snap_x:drag.x,snap_y:drag.y,snap_radius_nm_inv:drag.radius};delete diffractionSettings.peak_edits[drag.index].snap_radius_px;commitDetector();message(`Snap radius ${drag.radius.toFixed(3)} nm⁻¹; observation updated.`);
 }catch(error){message(error.message,true)}finally{peakEditBusy=false;syncPeakEditControls();drawSnapOverlays()}
}
for(const id of ['overview','fft','fft-zoom-view']){
 const host=$(id),svg=()=>id==='fft-zoom-view'?host.querySelector('svg'):host;
 host.addEventListener('pointermove',event=>{
  if(!peakEditing()||event.target.closest('[data-delete-peak-edit]'))return;
  const p=detectorPoint(event,svg());if(!p){snapPointer=null;drawSnapOverlays();return}
  if(radiusDrag?.host===host){radiusDrag.radius=Math.round(clamp(reciprocalDistance(p,radiusDrag),.001,5)*1000)/1000;event.preventDefault();event.stopImmediatePropagation()}
  // Native DOMPoint coordinates are prototype accessors, not spreadable fields.
  else snapPointer={x:p.x,y:p.y,svg:svg()};
  drawSnapOverlays();
 },true);
 host.addEventListener('pointerdown',event=>{
  if(event.target.closest('[data-delete-peak-edit]')){event.preventDefault();event.stopImmediatePropagation();return}
  const target=event.target.closest('[data-snap-index]');if(!target||!peakEditing()||peakEditBusy)return;
  event.preventDefault();event.stopImmediatePropagation();const index=Number(target.dataset.snapIndex),edit=diffractionSettings.peak_edits[index];
  const radius=edit.action==='remove'?savedRemovalRadius(edit):savedSnapRadius(edit);
  radiusDrag={host,index,x:edit.snap_x??edit.x,y:edit.snap_y??edit.y,radius,original:radius};host.setPointerCapture(event.pointerId);
 },true);
 for(const name of ['pointerup','pointercancel'])host.addEventListener(name,event=>{
  if(radiusDrag?.host!==host)return;event.preventDefault();event.stopImmediatePropagation();
  host.dataset.suppressPeakClick='1';setTimeout(()=>delete host.dataset.suppressPeakClick,0);finishRadiusDrag(name==='pointercancel');
 },true);
 host.addEventListener('click',event=>{
  const deletion=event.target.closest('[data-delete-peak-edit]');
  if(deletion){event.preventDefault();event.stopImmediatePropagation();deletePeakEdit(Number(deletion.dataset.deletePeakEdit));return}
  if(host.dataset.suppressPeakClick||event.target.closest('[data-snap-index]')){event.preventDefault();event.stopImmediatePropagation()}
 },true);
 host.addEventListener('keydown',event=>{
  const deletion=event.target.closest('[data-delete-peak-edit]');
  if(deletion&&['Enter',' '].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();deletePeakEdit(Number(deletion.dataset.deletePeakEdit))}
 },true);
 host.addEventListener('pointerleave',()=>{snapPointer=null;drawSnapOverlays()});
}
$('diff-undo-peak').onclick=()=>{if(peakUndo.length)diffractionSettings.peak_edits=peakUndo.pop();else diffractionSettings?.peak_edits?.pop();commitDetector()};
$('diff-reset-peaks').onclick=()=>{if(diffractionSettings){rememberPeakUndo();diffractionSettings.peak_edits=[];commitDetector()}};
$('reset-diffraction').onclick=()=>{
 if(!isDiffraction())return;
 const edits=diffractionSettings.peak_edits||[],c=meta.beam_center;
 diffractionSettings={center_x:c.x,center_y:c.y,pixel_x_nm_inv:meta.pixel_x_nm_inv,pixel_y_nm_inv:meta.pixel_y_nm_inv,exclude_radius_nm_inv:2.5,spot_sigma_px:2,spot_snr:9,refine_center:true,max_center_shift_px:50,masks:[],peak_edits:edits};
 $('g-max').value=10;$('diff-workers').value='0';writePreference('tem-diffraction-workers',0);rememberBasicControls();commitDetector();syncFittingOverrideButtons();message('Diffraction settings reset; peak edits kept.');
};

let batchFolderSelection=null;
let batchFiles=[],batchPollTimer=null,batchRunning=false,batchReviewReady=false;
const batchSelected=new Set();
let batchShowSelected=false;
batchSelectionReady=true;
let batchListView=readPreference('tem-batch-list-view','previews');
if(!['names','previews'].includes(batchListView))batchListView='previews';
let batchHoverTimer=null,batchHoverRow=null;
function hideBatchHover(){clearTimeout(batchHoverTimer);batchHoverRow=null;$('batch-hover').hidden=true}
function positionBatchHover(x,y){
 const host=$('batch-hover'),box=host.getBoundingClientRect(),gap=16;
 let left=x+gap;if(left+box.width>innerWidth-8)left=x-box.width-gap;
 host.style.left=Math.max(8,Math.min(left,innerWidth-box.width-8))+'px';
 host.style.top=Math.max(8,Math.min(y+gap,innerHeight-box.height-8))+'px';
}
function showBatchHover(row,x,y){
 hideBatchHover();if(!row.has_preview)return;
 batchHoverRow=row;
 batchHoverTimer=setTimeout(()=>{
  if(batchHoverRow!==row)return;
  const host=$('batch-hover'),img=$('batch-hover-image'),status=$('batch-hover-status');
  $('batch-hover-name').textContent=`${row.sample} · ${row.name}`;
  status.textContent='Loading preview…';status.hidden=false;img.hidden=true;
  img.onload=()=>{if(batchHoverRow!==row)return;img.hidden=false;status.hidden=true;positionBatchHover(x,y)};
  img.onerror=()=>{if(batchHoverRow===row)status.textContent='Preview unavailable';};
  img.src='/api/file-preview?id='+encodeURIComponent(row.id);
  host.hidden=false;positionBatchHover(x,y);
 },180);
}
function batchFolder(row){if(row.folder!==undefined)return row.folder;return row.id.includes('/')?row.id.slice(0,row.id.lastIndexOf('/')):'.'}
function populateBatchProjects(){
 const select=$('batch-project'),available=new Set((config?.files||[]).map(row=>row.source_id||'demo'));
 const previous=select.dataset.populated==='true'?select.value:WorkbenchWorkspace.get('active_project','');
 select.replaceChildren(new Option('All projects',''),...(config?.sources||[]).filter(source=>available.has(source.id)).map(source=>new Option(source.name,source.id)));
 if(available.has('demo'))select.append(new Option('Demo','demo'));
 select.value=available.has(previous)?previous:'';select.dataset.populated='true';
}
function batchProjectFiles(){const id=$('batch-project').value;return batchFiles.filter(row=>!id||(row.source_id||'demo')===id)}
function populateBatchFolders(rows=(config?.files||[]).filter(row=>!$('batch-project').value||(row.source_id||'demo')===$('batch-project').value)){
 const folders=new Set();
 for(const row of rows){const path=batchFolder(row);folders.add(path);if(path!=='.'){const parts=path.split('/');for(let i=1;i<parts.length;i++)folders.add(parts.slice(0,i).join('/'))}}
 const selectedProject=$('batch-project').value,projectName=selectedProject?rows.find(row=>(row.source_id||'demo')===selectedProject)?.source_name||'':'',projectRoots=new Set(rows.map(row=>row.source_name).filter(Boolean));
 const host=$('batch-folder-list');host.replaceChildren();
 const add=(name,path)=>{
  const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';
  check.checked=path===null?batchFolderSelection===null:Boolean(batchFolderSelection?.has(path));
  check.onchange=()=>{
   if(path===null)batchFolderSelection=check.checked?null:new Set();
   else{if(batchFolderSelection===null)batchFolderSelection=new Set();if(check.checked)batchFolderSelection.add(path);else batchFolderSelection.delete(path)}
   populateBatchFolders(rows);
   batchSelected.clear();for(const row of matchingBatchFiles())if(row.eligible)batchSelected.add(row.id);
   renderBatchFiles();
  };
  label.append(check,document.createTextNode(name));host.append(label);
 };
 add('All folders',null);
 for(const folder of [...folders].sort((a,b)=>a.localeCompare(b))){
  if(projectRoots.has(folder))continue;
  const name=folder==='.'?'Files at project root':projectName&&folder.startsWith(projectName+'/')?folder.slice(projectName.length+1):folder;
  add(name,folder);
 }
 $('batch-folder-summary').textContent=batchFolderSelection===null?'All folders':batchFolderSelection.size===0?'No folders':`${batchFolderSelection.size} folder${batchFolderSelection.size===1?'':'s'} selected`;
}
function matchesBatchFolders(row){
 const folder=batchFolder(row);
 return batchFolderSelection===null||[...batchFolderSelection].some(p=>folder===p||(p!=='.'&&folder.startsWith(p+'/')));
}
function matchingBatchFiles(){
 const terms=$('batch-search').value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 return batchProjectFiles().filter(row=>matchesBatchFolders(row)&&terms.every(term=>`${row.sample} ${row.name} ${batchFolder(row)}`.toLocaleLowerCase().includes(term)));
}
function displayedBatchFiles(){const matches=matchingBatchFiles();return batchShowSelected?matches.filter(row=>batchSelected.has(row.id)):matches}
function batchOutputPlan(){
 const selected=batchFiles.filter(row=>row.eligible&&batchSelected.has(row.id));
 const projects=new Set(selected.map(row=>row.source_id||'demo'));
 const destinations=new Set(selected.map(row=>(config?.sources||[]).find(source=>source.id===row.source_id)?.output||config?.output_root));
 const mixed=projects.size>1||destinations.size>1;
 return {mixed,root:mixed?config?.output_root:[...destinations][0]||config?.output_root};
}
function syncBatchSelection(){
 if(!batchSelectionReady)return;
 const eligible=batchFiles.filter(row=>row.eligible),selected=eligible.filter(row=>batchSelected.has(row.id)).length;
 const scoped=batchProjectFiles().filter(row=>row.eligible&&matchesBatchFolders(row)),scopedSelected=scoped.filter(row=>batchSelected.has(row.id)).length;
 $('batch-review-results').hidden=!batchReviewReady;$('batch-review-prompt').hidden=batchReviewReady;$('batch-export-step').hidden=!batchReviewReady&&!batchRunning;
 $('batch-selection-count').textContent=batchReviewReady?`${scopedSelected} / ${scoped.length} eligible images selected`:'';
 const output=batchOutputPlan(),warning=$('batch-output-warning'),needsRestart=!config?.batch_unified_output;
 warning.hidden=!batchReviewReady||batchRunning||selected===0||!output.mixed&&!needsRestart;
 if(!warning.hidden)warning.textContent=needsRestart?'⚠ Restart TEM Workbench before running another batch. This server can split batch files between output folders.':`⚠ Multiple projects or output folders selected. All batch files will go together in the fallback folder: ${output.root}/batch_…`;
 $('batch-start').disabled=batchRunning||!batchReviewReady||selected===0||needsRestart||$('batch-png').value==='on'&&(!batchPngRows().length||duplicateBatchPngRows().size>0||invalidBatchPngRows());
 const shown=matchingBatchFiles().filter(row=>row.eligible),shownSelected=shown.filter(row=>batchSelected.has(row.id)).length;
 if(batchReviewReady&&($('batch-project').value||$('batch-search').value.trim()||batchFolderSelection!==null))$('batch-selection-count').textContent+=` · ${shownSelected} / ${shown.length} matching images selected`;
 $('batch-show-all').setAttribute('aria-pressed',String(!batchShowSelected));
 $('batch-show-selected').setAttribute('aria-pressed',String(batchShowSelected));
 $('batch-select-only').disabled=!batchReviewReady||!shown.length;
 $('batch-select-all').disabled=!batchReviewReady||!shown.length||shownSelected===shown.length;
 $('batch-deselect-all').disabled=!batchReviewReady||shownSelected===0;
}
function renderBatchFiles(){
 hideBatchHover();const host=$('batch-files');host.replaceChildren();
 host.classList.toggle('batch-preview-grid',batchListView==='previews');
 $('batch-preview-size-control').hidden=batchListView!=='previews';
 for(const view of ['names','previews'])$('batch-view-'+view).setAttribute('aria-pressed',String(batchListView===view));
 const shown=displayedBatchFiles();
 if(batchReviewReady&&!shown.length){const empty=elHTML('p',batchShowSelected?'No selected images match these filters.':'No matching images.');empty.className='hint';host.append(empty)}
 for(const row of shown){
  const card=document.createElement('label');card.className=batchListView==='previews'?'batch-preview-card':'batch-name-row';card.title=row.id;
  card.classList.toggle('unavailable',!row.eligible);card.classList.toggle('selected',batchSelected.has(row.id));
  const check=document.createElement('input');check.type='checkbox';check.checked=batchSelected.has(row.id);check.disabled=!row.eligible;check.dataset.fileId=row.id;
  check.setAttribute('aria-label',`${row.eligible?'Select':'Unavailable'} ${row.sample} · ${row.name}${row.reason?' · '+row.reason:''}`);
  check.onchange=()=>{if(check.checked)batchSelected.add(row.id);else batchSelected.delete(row.id);if(batchShowSelected)renderBatchFiles();else{card.classList.toggle('selected',check.checked);syncBatchSelection()}};
  card.append(check);
  if(batchListView==='previews'){
   const preview=document.createElement('span');preview.className='image-browser-preview';
   const placeholder=elHTML('span','No PNG preview');preview.append(placeholder);
   if(row.has_preview){
    placeholder.textContent='Loading preview…';const img=document.createElement('img');img.alt='';img.loading='lazy';img.decoding='async';
    img.onload=()=>placeholder.hidden=true;img.onerror=()=>{img.remove();placeholder.textContent='Preview unavailable'};
    img.src='/api/file-preview?id='+encodeURIComponent(row.id);preview.append(img);
   }
   preview.append(imageBrowserTypeIcon(row));const format=imageBrowserFormatIcon(row);if(format)preview.append(format);card.append(preview);
  }
  const caption=document.createElement('span');caption.className='batch-file-caption';
  const name=document.createElement('strong'),parts=imageBrowserNameParts(row),description=document.createElement('span');name.className='image-browser-name';description.className='image-browser-name-text';description.textContent=(favorites.has(row.id)?'★ ':'')+parts.description;name.append(description);
  if(parts.number){const number=document.createElement('span');number.className='image-browser-number';number.textContent='#'+parts.number;name.append(number)}
  caption.append(name,elHTML('small',row.sample));
  if(row.reason)caption.append(elHTML('small',row.reason));card.append(caption);
  card.onmouseenter=e=>showBatchHover(row,e.clientX,e.clientY);
  card.onmousemove=e=>{if(!$('batch-hover').hidden)positionBatchHover(e.clientX,e.clientY)};
  card.onmouseleave=hideBatchHover;
  check.onfocus=()=>{const box=card.getBoundingClientRect();showBatchHover(row,box.right,box.top)};
  check.onblur=hideBatchHover;host.append(card);
 }
 syncBatchSelection();
 refreshBatchPreviewSize();
}
$('batch-search').oninput=renderBatchFiles;
for(const view of ['names','previews'])$('batch-view-'+view).onclick=()=>{batchListView=view;writePreference('tem-batch-list-view',view);renderBatchFiles()};
$('batch-show-all').onclick=()=>{batchShowSelected=false;renderBatchFiles()};
$('batch-show-selected').onclick=()=>{batchShowSelected=true;renderBatchFiles()};
$('batch-select-only').onclick=()=>{batchSelected.clear();for(const row of matchingBatchFiles())if(row.eligible)batchSelected.add(row.id);renderBatchFiles()};
$('batch-select-all').onclick=()=>{for(const row of matchingBatchFiles())if(row.eligible)batchSelected.add(row.id);renderBatchFiles()};
$('batch-deselect-all').onclick=()=>{for(const row of matchingBatchFiles())batchSelected.delete(row.id);renderBatchFiles()};
$('batch-files').addEventListener('scroll',hideBatchHover);
$('batch-panel').addEventListener('toggle',()=>{if(!$('batch-panel').open)hideBatchHover()});
window.addEventListener('scroll',hideBatchHover,true);window.addEventListener('resize',hideBatchHover);
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideBatchHover()});
function batchOptions(){const input=$('batch-cutoff'),cutoff=Number(input.value)*1000;if(input.value===''||!Number.isFinite(cutoff)||cutoff<0||cutoff>100000000)throw new Error('Enter a minimum magnification from 0 to 100,000 k×.');return {cutoff,inclusive:true}}
$('batch-preview').onclick=async()=>{
 try{
  if(!config.batch_grids)throw new Error('Restart TEM Workbench to enable batch grids.');
  const data=await api('batch/preview',batchOptions());batchFiles=data.files;
  populateBatchFolders();batchSelected.clear();
  for(const row of matchingBatchFiles())if(row.eligible)batchSelected.add(row.id);
  batchReviewReady=true;renderBatchFiles();
  $('batch-status').textContent=`${matchingBatchFiles().filter(row=>row.eligible).length} eligible images in the chosen project and folders. Select the images to process, then choose exports below.`;
 }catch(e){message(e.message,true)}
};
$('batch-project').onchange=()=>{batchFolderSelection=null;populateBatchFolders();batchSelected.clear();for(const row of matchingBatchFiles())if(row.eligible)batchSelected.add(row.id);renderBatchFiles()};
$('batch-cutoff').onchange=()=>{batchReviewReady=false;syncBatchSelection();$('batch-status').textContent='Review images again after changing the minimum magnification.'};
function batchTimeEstimate(data,now=Date.now()){
 if(data.state!=='running')return null;
 const started=Date.parse(data.started_at),total=Number(data.total),finished=Number(data.finished)||0;
 if(!Number.isFinite(started)||!Number.isFinite(total)||total<=0)return null;
 if(finished>=total)return {finishing:true};
 const current=data.current_grid,processed=Math.max(0,Number(current?.processed)||0),pending=Math.max(0,Number(current?.pending)||0);
 // The previous grid can remain attached briefly while its export is saved.
 // Count a partial image only while its grid is actually running.
 const fraction=current?.state==='running'&&processed+pending>0?Math.min(.99,processed/(processed+pending)):0;
 const completed=finished+fraction,elapsed=(now-started)/1000;
 if(completed<=0||elapsed<10||(finished===0&&processed<5))return {estimating:true};
 const remaining=Math.max(0,elapsed/completed*(total-completed));
 return {remaining_seconds:remaining,finish_ms:now+remaining*1000};
}
function renderBatchTimeEstimate(data){
 const host=$('batch-eta'),estimate=batchTimeEstimate(data);host.hidden=!estimate;
 if(!estimate){host.textContent='';return}
 if(estimate.finishing){host.textContent='Finishing batch exports…';return}
 if(estimate.estimating){host.textContent='Estimated finish: calculating from initial progress…';return}
 const minutes=Math.max(1,Math.ceil(estimate.remaining_seconds/60));
 const duration=minutes<60?`about ${minutes} min remaining`:`about ${Math.floor(minutes/60)} h ${minutes%60} min remaining`;
 const date=new Date(estimate.finish_ms),today=new Date();
 const time=date.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
 const day=date.toDateString()===today.toDateString()?'':date.toLocaleDateString([],{month:'short',day:'numeric'})+' ';
 host.textContent=`Estimated finish: ${day}${time} · ${duration}`;
}
function renderBatch(data){
 const failure=data.failures?.at(-1);
 const error=data.error?'Batch stopped: '+data.error:failure?`Batch image failed (${failure.file_id||'unknown image'}, ${failure.stage||'analysis'}): ${failure.error}`:'';
 reportJobError('batch',[data.output_directory,data.failures?.length||0],error);
 const running=data.state==='running';batchRunning=running;$('batch-cancel').disabled=!running;$('batch-preview').disabled=running;syncBatchSelection();
 $('batch-status').textContent=`${data.state} · ${data.finished||0}/${data.total||0} images · ${data.current||''}${data.current_grid?' · '+data.current_grid.processed+' regions analysed':''}${data.failures?.length?' · '+data.failures.length+' failure(s)':''}${data.error?' · '+data.error:''}${data.output_directory?' · Saved to '+data.output_directory:''}`;
 const progress=data.current_grid?.component_progress;
 if(progress&&running)$('batch-status').textContent+=` · ${progress.stage} ${progress.completed||0}/${progress.total||0}`;
 renderBatchTimeEstimate(data);
 updateBatchProgress(data);
 $('run-grid').disabled=running||isGridRunning()||!meta||isDiffraction();
 renderBatchMap(data);
 const phases=analysisPhases(data.settings),host=$('batch-summary'),overlap=Boolean(data.options?.overlap);host.replaceChildren();
 const percent=value=>Number.isFinite(value)?value.toFixed(1)+'%':'—';
 if(data.samples?.length){
  const table=document.createElement('table'),head=document.createElement('tr');
  for(const text of ['Sample','Images','Coverage',...phases.map(p=>p+(overlap?' support':' area'))])head.append(elHTML('th',text));table.append(head);
  for(const sample of data.samples){const tr=document.createElement('tr');for(const text of [sample.sample,sample.images,sample.coverage_percent.toFixed(1)+'%',...phases.map(p=>overlap?percent(sample.phase_support?.[p]?.pooled_support_percent):(sample.pooled_image_percent[p.toLowerCase()+'_compatible']||0).toFixed(1)+'%')])tr.append(elHTML('td',String(text)));table.append(tr)}
  host.append(table,elHTML('p',overlap?'Passing frequencies over covered raster area, pooled by covered image area. Each phase is independent; totals may exceed 100%. Overlapping windows are correlated, not phase fractions. Zone CSVs count passing windows.':'Pooled acquired-image area; ambiguous and unresolved areas remain separate in the summaries. These are candidate labels, not confirmed phase fractions.'));
 }
 if(data.folders?.length){
  const table=document.createElement('table'),head=document.createElement('tr');
  for(const text of ['Folder','Images','Coverage',...phases.map(p=>p+(overlap?' support':' area'))])head.append(elHTML('th',text));table.append(head);
  for(const row of data.folders){const tr=document.createElement('tr');for(const text of [row.folder==='.'?'Data folder':row.folder,row.images,percent(row.coverage_percent),...phases.map(p=>overlap?percent(row.phase_support?.[p]?.pooled_support_percent):percent(row.pooled_image_percent[p.toLowerCase()+'_compatible']||0))])tr.append(elHTML('td',String(text)));table.append(tr)}
  host.append(elHTML('p',data.options?.flatten_folders?'Folder summaries · subfolders combined under selected parents':'Folder summaries · each subfolder separately'),table);
 }
 if(overlap&&data.images?.length){
  const table=document.createElement('table'),head=document.createElement('tr');
  for(const text of ['Image','State','Windows','Coverage',...phases.map(p=>p+' support')])head.append(elHTML('th',text));table.append(head);
  for(const row of data.images){const tr=document.createElement('tr');for(const text of [row.image,row.state,`${row.windows}/${row.planned_windows}`,percent(row.coverage_percent),...phases.map(p=>percent(row.phase_support?.[p]?.mean_support_percent))])tr.append(elHTML('td',String(text)));table.append(tr)}
  host.append(table);
 }
 for(const failure of data.failures||[])host.append(elHTML('p',failure.file_id+' · '+failure.stage+': '+failure.error));
 if(running){clearTimeout(batchPollTimer);batchPollTimer=setTimeout(pollBatch,1000)}
}
function renderBatchMap(data){
 const live=data.live_grid,host=$('batch-live');host.hidden=!live;
 drawActiveGridWindows($('batch-active-windows'),live?{...live,id:live.job_id}:null);
 if(!live)return;
 const source=live.source,svg=$('batch-live-map'),img=$('batch-live-image'),group=$('batch-live-regions');
 $('batch-live-title').textContent=source.name;
 svg.setAttribute('viewBox',`0 0 ${source.width} ${source.height}`);img.setAttribute('width',source.width);img.setAttribute('height',source.height);
 const url='/api/batch-image?id='+encodeURIComponent(source.id);if(img.getAttribute('href')!==url)img.setAttribute('href',url);
 group.replaceChildren();const used=new Set(),palette={...colors,...data.options?.colors};
 const overlap=Boolean(data.options?.overlap),a=live.aggregation,opacity=data.options?.opacity??.2;
 if(overlap&&a){
  for(const phase of analysisPhases(data.settings))used.add(phase.toLowerCase()+'_compatible');
  for(const cell of a.cells){
   const blend=blendSupport(analysisPhases(data.settings).map(p=>[palette[p.toLowerCase()+'_compatible'],cell.phases[p]?.support??0]));
   group.append(el('rect',{x:cell.x*source.width/a.width,y:cell.y*source.height/a.height,width:source.width/a.width,height:source.height/a.height,fill:blend.colour,'fill-opacity':opacity*(.15+.85*blend.value),stroke:'none','shape-rendering':'crispEdges'}));
  }
 }else for(const region of live.regions||[]){
  const r=region.roi,color=palette[region.label]||'#94a5b8';used.add(region.label);
  group.append(overlap?el('circle',{cx:r.x+r.w/2,cy:r.y+r.h/2,r:Math.max(2,source.width/300),fill:color}):el('rect',{x:r.x,y:r.y,width:r.w,height:r.h,fill:color,'fill-opacity':opacity,stroke:'none','shape-rendering':'crispEdges'}));
 }
 $('batch-live-progress').textContent=`${live.state} · ${live.processed} ${overlap?'windows':'regions'} analysed · ${live.pending} pending${overlap?(a?' · All-phase passing frequency; colour = relative support, opacity = strongest frequency. Blending does not prove coexistence.':' · Completed window centres; frequency map appears when this image finishes.') : ''}`;
 const legend=$('batch-live-legend');legend.replaceChildren();for(const key of used){const item=elHTML('span','● '+(labels[key]||key));item.style.color=palette[key];legend.append(item)}
 const phases=analysisPhases(data.settings);
 if(overlap&&a&&phases.length===3)legend.append(supportTriangleLegend(phases,Object.fromEntries(phases.map(p=>[p,palette[p.toLowerCase()+'_compatible']]))));
}
function elHTML(tag,text){const node=document.createElement(tag);node.textContent=text;return node}
async function pollBatch(){
 clearTimeout(batchPollTimer);
 try{
  const response=await fetch('/api/batch');if(!response.ok)throw new Error('Batch status unavailable');
  const data=await response.json();
  if(data.state!=='idle')renderBatch(data);
  else{batchRunning=false;clearJobProgress('batch');$('batch-cancel').disabled=true;$('run-grid').disabled=isGridRunning()||!meta||isDiffraction();syncBatchSelection()}
 }catch(e){$('batch-status').textContent='Batch status unavailable; reconnecting…';reconnectJobProgress('batch');batchPollTimer=setTimeout(pollBatch,3000)}
}
$('batch-start').onclick=async()=>{
 try{
  checkOverlapCapability();
  const exportPng=$('batch-png').value==='on',png_views=exportPng?batchPngViews():[],pngStyle=MapPngExport.settings();
  if(exportPng&&!config.map_export_overlays)throw new Error('Restart TEM Workbench, then reload to use the new batch PNG styles.');
  if(exportPng&&!png_views.length)throw new Error('Add a PNG view, or choose No PNG maps.');
  if(exportPng&&duplicateBatchPngRows().size)throw new Error('Change or remove the duplicate PNG views.');
  if(exportPng&&invalidBatchPngRows())throw new Error('Resolve the PNG view warnings before running.');
  if(exportPng&&!config.batch_png_views)throw new Error('Restart TEM Workbench and reload to enable batch PNG choices.');
  if(overlapRequest()&&!config.batch_overlap_maps)throw new Error('Restart TEM Workbench, then reload to enable batch stability maps.');
  if(isDiffraction())throw new Error('Open a real-space image to choose the FFT processing settings for this batch.');
  if(!batchReviewReady)throw new Error('Review images after changing the cutoff.');
  if(!config.batch_folder_summaries)throw new Error('Restart TEM Workbench, then reload to enable folder summaries.');
  const file_ids=batchFiles.filter(row=>row.eligible&&batchSelected.has(row.id)).map(row=>row.id);
  if(!file_ids.length)throw new Error('Select at least one image.');
  $('batch-start').disabled=true;
  renderBatch(await api('batch/start',{...batchOptions(),file_ids,summary_folders:batchFolderSelection===null?[]:[...batchFolderSelection],flatten_folders:$('batch-flatten-folders').value==='combined',settings:settings(),overlap:overlapRequest(),component:componentRequest(),count:Number($('grid-count').value),minimum_nm:Number($('grid-min').value),adaptive:$('adaptive').checked,check_passing:$('check-passing').checked,workers:Number($('grid-workers').value),export_png:exportPng,png_views,png_style:pngStyle.mode,png_background:pngStyle.background,png_settings:pngStyle,colors:{...colors},opacity:Number($('grid-opacity').value)/100}));
 }catch(e){syncBatchSelection();message(e.message,true)}
};
$('batch-cancel').onclick=async()=>{try{renderBatch(await api('batch/cancel',{}))}catch(e){message(e.message,true)}};
renderBatchFiles();
pollBatch();

function positionSettingsTooltips(event){
 if(['pointerover','focusin'].includes(event?.type)&&!event.target.closest('.settings-help'))return;
 for(const help of document.querySelectorAll('.settings-help')){
  const popup=help.querySelector('.settings-help-popup');if(!popup||getComputedStyle(popup).display==='none')continue;
  const anchor=help.getBoundingClientRect();popup.style.position='fixed';popup.style.right='auto';
  const width=popup.getBoundingClientRect().width,height=popup.getBoundingClientRect().height;
  popup.style.left=clamp(anchor.right-width,12,Math.max(12,window.innerWidth-width-12))+'px';
  popup.style.top=(anchor.bottom+height+8<=window.innerHeight?anchor.bottom+6:Math.max(12,anchor.top-height-6))+'px';
 }
}
for(const name of ['pointerover','focusin'])document.addEventListener(name,positionSettingsTooltips);
window.addEventListener('scroll',positionSettingsTooltips,true);window.addEventListener('resize',positionSettingsTooltips);

$('raster-relative').onclick=async()=>{
 const context=rasterContext;if(!context)return;$('raster-relative').disabled=true;
 try{await api('raster-calibration',{file_id:context.id,method:'relative_diffraction'});
  if(rasterContext!==context)return;updateRasterStatus(context.id,true);const resolve=rasterResolve;rasterResolve=null;$('raster-dialog').close();resolve?.(true);
 }catch(e){$('raster-status').textContent=e.message}finally{$('raster-relative').disabled=false}
};

$('beta-anchors-apply').onclick=()=>{try{applyBetaAnchorInputs()}catch(e){message(e.message,true)}};
$('beta-anchors-clear').onclick=()=>{if(!diffractionSettings)return;diffractionSettings.beta_parent_anchors=[];syncBetaAnchorInputs();rememberDiffraction();schedule(0)};
