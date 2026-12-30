import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.Hooks={on(){},once(){}};
const {rangedDefaults,applyCombatOptions}=await import('../src/combat-options.js');
const {rangedCrowd,crowdParticipant}=await import('../src/ranged-crowd.js');
const {defenseCheck}=await import('../src/combat-workflow.js');
const {magicChoices,castingTicks,magicRoll,normalizeMagicAction}=await import('../src/magic-rules.js');
const {normalizeComplexAction}=await import('../src/tick/complexActionData.js');
const actor={system:{attributes:['MU','KL','IN'].map(key=>({key,value:14})),skills:[]},items:new Map()};
test('a world actor without a scene is safe in the defensive preview',()=>{
  assert.deepEqual(rangedDefaults({...actor,token:{x:0,y:0}}, {...actor,parent:null}),{movement:0,cover:0,distance:0,aim:0,size:0,crowd:0,light:0,wind:0});
});
test('crowd estimates exclude dead, defeated, hidden, object and body-part tokens',()=>{
  const scene={id:'scene',grid:{size:100,distance:1},tokens:[]};
  const token=(id,change={})=>({id,parent:scene,x:100,y:100,actor:{type:'npc',system:{energies:[{key:'LE',value:20}]},statuses:new Set()},...change});
  const source=token('source'),target=token('target'),living=token('living'),dead=token('dead');dead.actor.statuses.add('dead');
  const zero=token('zero');zero.actor.system.energies[0].value=0;
  const defeated=token('defeated'),object=token('object');object.actor.type='object';const body=token('body');body.actor.type='bodypart';
  scene.tokens=[source,target,living,dead,zero,defeated,object,body,token('hidden',{hidden:true})];
  globalThis.game={combats:[{scene,started:true,active:true,combatants:[{tokenId:'defeated',defeated:true}]}]};
  assert.deepEqual(rangedCrowd(target,source).map(t=>t.id),['living']);assert.equal(crowdParticipant(zero),false);
});
test('Finte reduces parry and alternative counter values, but not dodge',()=>{
  const attack={profile:{parryPenalty:2}},check={value:12,counterValue:20};
  const parry=defenseCheck(check,attack,'parry');assert.equal(parry.value,10);assert.equal(parry.counterValue,18);assert.deepEqual(parry.penalties,[['Finte des Angreifers',2]]);
  assert.equal(defenseCheck(check,attack,'dodge').value,12);
  const options={selected:[{id:'gegenhalten',ansage:0,extra:0}],ranged:{},armor:0};
  assert.equal(applyCombatOptions(actor,parry,options).value,10);
});
test('magic choices are grouped into three tabs and retain explicit no-check rituals',()=>{
  const a={system:{skills:[{name:'B',group:'Zauber'},{name:'A',group:'Riten'},{name:'C',group:'Rituale',castingHasCheck:false},{name:'K',group:'Körper'}]}};
  assert.deepEqual(magicChoices(a).map(c=>[c.name,c.tab,c.hasCheck]),[['A','rite',true],['B','spell',true],['C','ritual',false]]);
});
test('only explicit tick times are parsed; hours are left for manual entry',()=>{
  assert.equal(castingTicks('12 Ticks'),12);assert.equal(castingTicks(16),16);assert.equal(castingTicks('2 Stunden'),null);assert.equal(castingTicks(0),null);
});
test('rites without saved attributes use existing primary attributes and the original value',()=>{
  const a={...actor,system:{...actor.system,skills:[{name:'Ritus',group:'Riten',value:9,attributes:[]}]}};
  const check=magicRoll(a,{skillName:'Ritus',group:'Riten'});assert.equal(check.value,9);assert.deepEqual(check.attributes.map(a=>a.key),['MU','KL','IN']);
});
test('a magic action remains pending after its final interval until elapsed and rolled',()=>{
  const magic={id:'0123456789abcdef',skillName:'Flim Flam',group:'Zauber',status:'waiting',initiator:'p'};
  assert.ok(normalizeMagicAction(magic));assert.equal(normalizeMagicAction({...magic,group:'Körper'}),null);
  const action=normalizeComplexAction({name:'Magie',duration:12,spent:12,actionId:'magic',magic});assert.equal(action.magic.status,'waiting');assert.equal(action.spent,12);
  assert.equal(normalizeComplexAction({name:'Normal',duration:12,spent:12}),null);
});
