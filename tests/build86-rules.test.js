import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.Hooks={on(){},once(){}};
const {woundPainPatch}=await import('../src/wound-pain.js');
const {reloadTimes,weaponTickFields}=await import('../src/weapon-ticks.js');
const {allowed}=await import('../src/combat-workflow.js');
const {normalizeComplexAction}=await import('../src/tick/complexActionData.js');
const {keepsMovementTrail}=await import('../src/movement-trails.js');
const {trackTargetAttack,forgetTargetMessage}=await import('../src/target-completion.js');
const base=(manual=0)=>({derived:[{key:'WS',value:7}],conditions:[{name:'Schmerz',level:manual,staged:true,suppression:0}],damage:[],energies:[{key:'LE',max:50,value:50}]});
const injury=(original,remaining=original)=>({source:'Verletzung',original,remaining});
function apply(before,after,previous,options){const patch=woundPainPatch(before,after,previous,options);return{data:{...after,conditions:patch['system.conditions']??after.conditions},state:patch['flags.ucurifunke.woundPain']??previous,patch};}
test('one wound adds one pain stage exactly once; healing to half removes it',()=>{
  const b=base(),a=apply(b,{...b,damage:[injury(13)]});assert.equal(a.data.conditions[0].level,1);
  assert.deepEqual(woundPainPatch(a.data,a.data,a.state),{});
  const healed=apply(a.data,{...a.data,damage:[injury(13,6)]},a.state);assert.equal(healed.data.conditions[0].level,0);
});
test('wounds use the same threshold and remaining-damage rule as the tracker',()=>{
  const b=base();assert.equal(apply(b,{...b,damage:[injury(7)]}).data.conditions[0].level,0);
  assert.equal(apply(b,{...b,damage:[injury(8,4)]}).data.conditions[0].level,0);
  assert.equal(apply(b,{...b,damage:[injury(8,5)]}).data.conditions[0].level,1);
});
test('healing wound pain retains unrelated pain, including while wounds exceed the cap',()=>{
  const b=base(2),hurt=apply(b,{...b,damage:Array.from({length:5},()=>injury(10))});assert.equal(hurt.data.conditions[0].level,3);assert.equal(hurt.state.manual,2);
  const healed=apply(hurt.data,{...hurt.data,damage:[]},hurt.state);assert.equal(healed.data.conditions[0].level,2);
});
test('manual pain changes and suppression remain independent of wound healing',()=>{
  const b=base(),a=apply(b,{...b,damage:[injury(10)]});const edited={...a.data,conditions:[{...a.data.conditions[0],level:2,suppression:1}]};
  const c=apply(a.data,edited,a.state,{conditionsChanged:true});assert.equal(c.state.manual,1);
  const d=apply(c.data,{...c.data,damage:[]},c.state);assert.equal(d.data.conditions[0].level,1);assert.equal(d.data.conditions[0].suppression,1);
});
test('Eisern allows four recorded pain stages and still preserves the manual part',()=>{
  const b={...base(1),hasIron:true};const a=apply(b,{...b,damage:[injury(9),injury(9),injury(9)]});assert.equal(a.data.conditions[0].level,4);
  assert.equal(apply(a.data,{...a.data,damage:[]},a.state).data.conditions[0].level,1);
});
test('reload uses full groups of five, original base, and a floor of eight',()=>{
  const item={system:{group:'Fernkampf',reload:32,technique:'Bögen'}};
  const a=value=>({system:{skills:[{name:'Bögen',group:'Fernkampf',value}]}});
  for(const [fw,expected]of[[0,32],[4,32],[5,28],[9,28],[10,24],[35,8],[100,8]])assert.equal(reloadTimes(a(fw),item).effective,expected);
  item.system.loadingSpeed=32;item.system.reload=28;assert.equal(reloadTimes(a(9),item).effective,28);
  assert.equal(weaponTickFields(item,a(9)).find(f=>f.action==='reload').base,32);
  item.system.loadingSpeed=12;assert.equal(reloadTimes(a(5),item).effective,11);
  item.system.loadingSpeed=18;assert.equal(reloadTimes(a(5),item).effective,16);
});
test('reload reduces only for the matching ranged skill',()=>{
  const a={system:{skills:[{name:'Armbrüste',group:'Fernkampf',value:20},{name:'Bögen',group:'Fernkampf',value:9}]}};
  assert.deepEqual(reloadTimes(a,{system:{group:'Fernkampf',reload:32,technique:'Bögen'}}),{base:32,skill:9,effective:28});
  assert.equal(reloadTimes(a,{system:{group:'Nahkampf',reload:32}}),null);
});
test('reload identity survives serializing a complex action with a partial last interval',()=>{
  assert.deepEqual(normalizeComplexAction({name:'Nachladen',duration:28,spent:24,actionId:'reload'}),{name:'Nachladen',duration:28,spent:24,actionId:'reload'});
});
test('approaching permits only parry, never dodge, skip or damage',()=>{
  globalThis.game={user:{isGM:true}};
  const s={attack:{action:'approach',mode:'AT',quality:9},canDefend:true,defender:{isOwner:true}};
  assert.equal(allowed(s,'parry'),true);for(const action of ['skip','damage','dodge'])assert.equal(allowed(s,action),false);
});
test('a movement trail remains at zero ticks, also while continuing a complex action',()=>{
  const c={parent:{started:true},actor:{system:{}},token:{},getFlag:()=>JSON.stringify({ticks:0,complexAction:{duration:28,spent:8}})};
  assert.equal(keepsMovementTrail(c),true);c.getFlag=()=>JSON.stringify({ticks:4});assert.equal(keepsMovementTrail(c),false);c.getFlag=()=>JSON.stringify({ticks:0});c.token.hidden=true;assert.equal(keepsMovementTrail(c),false);
});
test('deleting an unfinished attack releases its targets instead of blocking subsequent actions',()=>{
  let cleared=false;const target={document:{uuid:'token'},setTarget(value){cleared=!value;}};
  globalThis.game={user:{id:'p',getFlag:()=>false,targets:new Set([target])},messages:[]};
  const m={id:'deleted',whisper:[],getFlag:()=>({type:'attack',success:true,initiator:'p',batch:'batch',parts:1})};
  trackTargetAttack(m);forgetTargetMessage(m);assert.equal(cleared,true);
});
