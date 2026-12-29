import test from 'node:test';
import assert from 'node:assert/strict';
import { maneuverProfile } from '../src/maneuver-rules.js';
import { readCombatOptions,combatProfile } from '../src/combat-options.js';
import { renderCheckCard } from '../src/check-card.js';
import { publicHiddenAttack,compareHiddenAttack,hiddenAttackData } from '../src/hidden-combat.js';
import { dodgeOptions,damageFormula } from '../src/combat-workflow.js';

const actor={system:{attributes:[],derived:[],skills:[]},items:[]};
test('armed and unarmed maneuvers cannot be combined, including programmatic input',()=>{
  assert.throws(()=>maneuverProfile([{id:'finte',ansage:0,extra:1},{id:'tritt',ansage:2,extra:0}]),/nicht kombinierbar/);
  assert.throws(()=>readCombatOptions({'mv-finte':true,'mv-tritt':true}),/nicht kombinierbar/);
});
test('each maneuver retains its own difficulty and announcement',()=>{
  const p=maneuverProfile([{id:'finte',ansage:0,extra:2},{id:'wucht',ansage:3,extra:0}],{actor,baseTicks:8});
  assert.deepEqual(p.modifiers,[['Finte',0],['Wuchtschlag (Ansage 3)',3]]);assert.equal(p.penalty,3);
});
test('ranged input caps distance at 200 and light at eight',()=>{
  assert.equal(readCombatOptions({'ranged-distance':200,'ranged-light':8}).ranged.distance,200);
  for(const fields of[{'ranged-distance':201},{'ranged-light':9}])assert.throws(()=>readCombatOptions(fields));
});
test('target armor follows automatic defaults while explicit overrides are retained',()=>{
  const target={uuid:'Token.new',actor:{system:{naturalArmor:8},items:[]}},check={kind:'combat',mode:'AT',value:15,ticks:8};
  const options={selected:[{id:'stich',ansage:0,extra:0}],armor:3,ranged:{},initialTarget:'Token.old'};
  assert.equal(combatProfile(actor,check,options,{target}).physicalArmor,8);
  assert.equal(combatProfile(actor,check,{...options,manualArmor:true},{target}).physicalArmor,3);
});
test('a successful dodge with lower or equal quality is labelled as a lost comparison',()=>{
  for(const opposedQuality of[4,7]){const html=renderCheckCard({kind:'combat',mode:'PA',title:'Ausweichen',value:7,opposedQuality},[3],{bonus:0,penalty:0},{quality:4,success:false});assert.match(html,/Gelungen – Vergleich verloren/);}
  const miss=renderCheckCard({kind:'combat',mode:'AT',value:8,exchange:{type:'attack'}},[18],{bonus:0,penalty:0},{quality:-10,success:false});assert.ok(miss.indexOf('Der Angriff verfehlte.')>miss.indexOf('</footer>'));
});
test('surrounded blocks dodge without requiring an awareness checkbox',()=>{
  assert.equal(dodgeOptions({surrounded:true},0),null);assert.equal(dodgeOptions({running:false,posture:'0',cramped:'0'},0).ticks,0);
});
test('Schwitzkasten formulas are normalized to native Foundry dice',()=>{assert.equal(damageFormula('1W6+2'),'1d6+2');});
test('the public envelope of a blind attack contains no attack quality or dice',()=>{
  const data=publicHiddenAttack({type:'attack',success:true,quality:17,critical:true,fumble:false,dice:[1],rolls:['secret'],value:18,attacker:'Actor.a',target:'Token.b'},'ChatMessage.secret');
  for(const key of['quality','critical','fumble','dice','rolls','value'])assert.equal(data[key],undefined);
  assert.equal(data.secretAttack,'ChatMessage.secret');assert.equal(data.success,true);
});
test('hidden attacks use the same tie, critical, and failure rules without returning the secret quality',()=>{
  const attack={success:true,quality:7},defense={success:true,quality:7};
  assert.equal(compareHiddenAttack(attack,defense).hit,true);
  assert.equal(compareHiddenAttack(attack,{...defense,quality:8}).hit,false);
  assert.equal(compareHiddenAttack({...attack,critical:true},{...defense,quality:30}).hit,true);
  assert.equal(compareHiddenAttack({...attack,critical:true},{...defense,critical:true}).hit,false);
  assert.equal(compareHiddenAttack(attack,{...defense,success:false,quality:30}).hit,true);
  assert.equal(compareHiddenAttack(attack,defense).quality,undefined);
});
test('private attack hydration is limited to the GM',t=>{
  const game=globalThis.game,foundry=globalThis.foundry;t.after(()=>{globalThis.game=game;globalThis.foundry=foundry;});
  const visible={secretAttack:'ChatMessage.x',success:true},message={getFlag:()=>visible};
  globalThis.game={user:{isGM:false}};globalThis.foundry={utils:{fromUuidSync:()=>({getFlag:()=>({quality:12})})}};
  assert.equal(hiddenAttackData(message).quality,undefined);
  globalThis.game.user.isGM=true;assert.equal(hiddenAttackData(message).quality,12);
});
