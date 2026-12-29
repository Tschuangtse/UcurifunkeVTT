import test from 'node:test';
import assert from 'node:assert/strict';
import { MANEUVERS, maneuverProfile, maneuverWarnings, rangedModifiers, combatOutcome, incomingDamage, damageBounds } from '../src/maneuver-rules.js';
import { applyCombatOptions, combatProfile } from '../src/combat-options.js';
import { evaluateCheck } from '../src/checks.js';
import { attackTicks, maneuverDamage } from '../src/combat-attack.js';
import { applyReactionPenalty } from '../src/combat-reactions.js';
import { actionRuleError } from '../src/combat-rules.js';
import { unarmedWeapon } from '../src/unarmed.js';
import { weaponDamage } from '../src/weapon-damage.js';

const actor=(kk=18)=>({id:'a',system:{attributes:[{key:'KK',value:kk}],derived:[{key:'GS',value:8}],skills:[]},items:new Map()});
const choice=(id,ansage=0,extra=0)=>({id,ansage,extra});
const context={actor:actor(),target:actor(12),armor:10,baseTicks:10,targets:2};
for(const m of MANEUVERS)test('catalogue computes finite values for '+m.name,()=>{
  const p=maneuverProfile([choice(m.id,2,2)],context);assert.ok(Number.isFinite(p.penalty));assert.ok(Number.isSafeInteger(p.ticks));assert.ok(p.ticks>=0);assert.equal(p.names[0],m.name);
});
test('maneuver combinations remain selectable while conflicts warn',()=>{
  const entries=[choice('hammer'),choice('finte',0,4)];assert.ok(maneuverWarnings(entries,{skill:20,targets:1}).length);assert.doesNotThrow(()=>maneuverProfile(entries,context));
  assert.ok(maneuverWarnings([choice('wucht')],{skill:0}).some(s=>s.includes('Fertigkeitswert')));
});
test('Finte spends ticks without attack difficulty, while Wuchtschlag adds difficulty and TP',()=>{
  const f=maneuverProfile([choice('finte',0,4)],context);assert.equal(f.penalty,0);assert.equal(f.ticks,18);assert.equal(f.parryPenalty,4);assert.equal(f.defensePenalty,0);
  const w=maneuverProfile([choice('wucht',5)],context);assert.equal(w.penalty,5);assert.equal(w.damageAdd,5);assert.equal(maneuverDamage('2W6+4',w),'2W6+4+5');
});
test('Befreiungsschlag has per-target difficulty and minimum damage, Klingensturm halves PW',()=>{
  const b=maneuverProfile([choice('befreiung',2)],context);assert.equal(b.penalty,10);assert.equal(maneuverDamage('2W6+4',b),'8');assert.equal(b.sharedRoll,true);
  const options={selected:[choice('klingensturm')],armor:0,ranged:{},targetUuids:['one','two']};
  assert.equal(applyCombatOptions(actor(),{kind:'combat',mode:'AT',value:15},options).value,10);
});
test('Hammerschlag and Todesstoß alter cost and maximum damage; quicker attacks remain normal dice',()=>{
  const h=maneuverProfile([choice('hammer')],context);assert.equal(h.ticks,15);assert.equal(maneuverDamage('1W6+4',h),'10');assert.equal(h.ownOpen,true);
  const t=maneuverProfile([choice('todesstoss')],context);assert.equal(maneuverDamage('1W6+4',t),'15');
  const q=maneuverProfile([choice('schnell')],context);assert.equal(q.ticks,8);assert.equal(maneuverDamage('1W6+4',q),'1W6+4-2');
});
test('defensive maneuvers include explicit cost exceptions and unmodified manual costs',()=>{
  const a=actor(),check={kind:'combat',mode:'PA',value:15,ticks:4};
  const o=selected=>({selected,armor:0,ranged:{}});
  assert.equal(combatProfile(a,check,o([choice('meister',0,2)])).ticks,10);
  assert.equal(combatProfile(a,check,o([choice('hurtig')])).ticks,2);
  assert.equal(combatProfile(a,check,o([choice('entwaffnen-def')]),{baseTicks:6}).ticks,6);
});
test('physical armor is ignored selectively and ranged difficulty is not capped like a targeted thrust',()=>{
  assert.equal(maneuverProfile([choice('stich')],context).penalty,8);assert.equal(maneuverProfile([choice('praezise')],context).penalty,10);
});
test('ranged circumstances add their signed modifiers with full 10m steps',()=>{
  const entries=rangedModifiers({movement:3,cover:2,distance:99,aim:4,size:2,crowd:1,light:3,wind:4});assert.equal(entries.reduce((n,[,v])=>n+v,0),21);
  assert.equal(rangedModifiers({distance:9}).find(([n])=>n==='Entfernung')[1],0);
});
test('critical attacks always beat normal defense; critical defense wins against critical attack',()=>{
  const attack={success:true,critical:true,quality:-20};assert.equal(combatOutcome(attack,{success:true,quality:50}),true);assert.equal(combatOutcome(attack,{critical:true,quality:-30}),false);
  assert.deepEqual(incomingDamage({attack,defense:{critical:true},attacker:actor(100),defender:actor(1)}),{scale:0});
  assert.equal(combatOutcome({...attack,fumble:true},{quality:-100}),false);
});
test('ordinary ties hit; failed or critically failed attacks miss independently of high quality',()=>{
  assert.equal(combatOutcome({success:true,quality:4},{success:true,quality:4}),true);
  assert.equal(evaluateCheck({kind:'combat',mode:'PA',value:12,opposedQuality:7},[5]).success,false);
  const f=evaluateCheck({kind:'combat',mode:'AT',value:40},[20],0,20);assert.equal(f.fumble,true);assert.equal(f.success,false);
  const c=evaluateCheck({kind:'combat',mode:'PA',value:2,opposedQuality:100,attackCritical:true},[1],0,1);assert.equal(c.critical,true);assert.equal(c.success,true);
  const relief=evaluateCheck({kind:'combat',mode:'PA',value:6,opposedQuality:8},[5],10);assert.equal(relief.quality,6);assert.equal(relief.success,false);
});
test('strong opponents and Wuchtschlag can penetrate a parry but never a dodge',()=>{
  const s={attack:{success:true,quality:5},defense:{success:true,quality:6,mode:'parry'},attacker:actor(18),defender:actor(12)};
  assert.equal(incomingDamage(s).scale,.5);assert.equal(incomingDamage({...s,defense:{...s.defense,mode:'dodge'}}).scale,0);
  assert.equal(incomingDamage({...s,defense:{...s.defense,profile:{penetrationReduction:4}}}).reduction,4);
});
test('opportunity attacks use the full pre-action ticks without the generic reaction surcharge',()=>{
  const c=applyReactionPenalty({}, {kind:'combat',mode:'AT',value:30,reactive:true,actionId:'opportunity',reactionTicks:21});assert.equal(c.value,9);assert.equal(c.penalties.length,1);
  const combatant={parent:{started:true},actor:actor(),getFlag:(_s,key)=>key==='data'?{ticks:3,opportunityUsed:true}:undefined};assert.match(actionRuleError(combatant,{id:'opportunity',kind:'reaction'}),/Nur ein Gelegenheitsangriff/);
});
test('damage bounds and alternate dice damage remain valid formulas',()=>{
  assert.deepEqual(damageBounds('2W6+4'),{min:6,max:16});assert.deepEqual(damageBounds('1W6-2'),{min:0,max:4});assert.equal(damageBounds('evil()'),null);
  assert.equal(maneuverDamage('2W6+4',{knauf:true,actorKK:18,damageAdd:0,damageFactor:1}),'1W6+5');
});

test('Binden uses the selected current distance class, not an undefined attack field',()=>{
  for(const [distanceClassPenalty,expected]of [[0,4],[2,6],[4,8]])assert.equal(maneuverProfile([choice('binden')],{...context,distanceClassPenalty}).penalty,expected);
});

test('unarmed attacks have rulebook values even without an imported weapon entry',()=>{
  const a=actor(18);a.system.skills=[{name:'Handgemenge',group:'Nahkampf',value:6}];a.system.derived.push({key:'OFF',value:8},{key:'DEF',value:7});a.system.combatFocus=1;
  const w=unarmedWeapon(a);assert.equal(w.system.attack,15);assert.equal(w.system.parry,12);assert.equal(w.system.speed,8);assert.equal(w.system.parryTicks,4);assert.equal(weaponDamage(a,w),'1W6+2');
  assert.equal(unarmedWeapon(actor()),null);
});

test('offhand penalties can be reduced explicitly and apply to the second double attack only',()=>{
  const a=actor(),check={kind:'combat',mode:'AT',value:20};
  const o={selected:[choice('doppel')],armor:0,ranged:{},offhandReduction:4};
  assert.equal(applyCombatOptions(a,check,o).value,16);
  assert.equal(applyCombatOptions(a,{...check,secondaryAttack:true},o).value,12);
  assert.equal(applyCombatOptions(a,{...check,secondaryAttack:true},{...o,offhandReduction:8}).value,16);
});

test('double-attack preview and booking both use slower weapon plus two ticks',()=>{
  const a=actor();a.items.set('slow',{system:{speed:12}});const check={kind:'combat',mode:'AT',value:20,ticks:8};
  const combat={selected:[choice('doppel')],secondary:'slow',ranged:{},armor:0};
  assert.equal(combatProfile(a,check,combat).ticks,14);assert.equal(attackTicks(a,check,{combat},8),14);
});

test('Wuchtschlag penetrates only within the strength and defense-quality limits',()=>{
  const s={attack:{success:true,quality:4,profile:{wuchtschlag:5}},defense:{success:true,quality:7,mode:'parry'},attacker:actor(13),defender:actor(12)};
  assert.equal(incomingDamage(s).scale,.5);assert.equal(incomingDamage({...s,defense:{...s.defense,quality:8}}).scale,0);
  assert.equal(incomingDamage({...s,attacker:actor(12)}).scale,0);
});
