import test from "node:test";
import assert from "node:assert/strict";
import { actionRuleError, ownTurn, isDefeated, lifeValue, tickState } from "../src/combat-rules.js";
import { applyReactionPenalty, assertCheckTurn } from "../src/combat-reactions.js";
import { netDamage, damageRecipients } from "../src/damage-rules.js";

function participant(ticks=0) {
  return { id:"c", tokenId:"t", parent:{started:true}, actor:{id:"a",uuid:"Actor.a",type:"npc",system:{energies:[{key:"LE",value:20,max:20}]},statuses:new Set()},
    token:{id:"t",parent:{id:"s"}},pending:{}, getFlag(_s,key){return key==="data"?{ticks,complexAction:this.complexAction}:key==="pendingTicks"?this.pending:undefined;} };
}
test("actions require tick zero, reactions remain possible; hidden and dead actors cannot act",()=>{
  const c=participant(10);assert.equal(ownTurn(c),false);assert.match(actionRuleError(c,{kind:"action"}),/eigenen Zug/);
  assert.equal(actionRuleError(c,{kind:"reaction"}),null);
  c.token.hidden=true;assert.match(actionRuleError(c,{kind:"reaction"}),/Verborgene/);
  c.actor.system.energies[0].value=0;assert.equal(isDefeated(c),true);assert.match(actionRuleError(c,{kind:"reaction"}),/Besiegte/);
});
test("pending actions and unfinished complex actions cannot be bypassed at tick zero",()=>{
  const c=participant();assert.equal(ownTurn(c),true);c.pending.first={ticks:8,actionId:"melee"};assert.equal(tickState(c).pending,8);assert.equal(ownTurn(c),false);
  c.pending={};c.complexAction={duration:24,spent:8};assert.equal(ownTurn(c),false);assert.equal(ownTurn(c,{allowComplex:true}),true);
  c.parent.started=false;assert.equal(ownTurn(c,{allowComplex:true}),false);
});
test("life values support legacy data, zero, negative HP and exclude objects",()=>{
  assert.equal(lifeValue({type:"npc",system:{derived:[{key:"LE",value:23}]}}),23);
  assert.equal(lifeValue({type:"retinue",system:{companionDetails:[{name:"LE",value:"-2 / 30"}]}}),-2);
  assert.equal(lifeValue({type:"npc",system:{}}),null);
  assert.equal(lifeValue({type:"object",system:{energies:[{key:"LE",value:0}]}}),null);
});
test("parries and opportunity attacks use current reaction thresholds once, retreat is an action",()=>{
  const c=participant(20);c.sceneId="s";c.actor.token=c.token;
  const combat={started:true,scene:{id:"s"},combatants:[c]};c.parent=combat;globalThis.game={combat,combats:[combat]};
  try{
    const parry={kind:"combat",mode:"PA",value:15};assert.equal(applyReactionPenalty(c.actor,parry).value,7);
    const opportunity=applyReactionPenalty(c.actor,{kind:"combat",mode:"AT",reactive:true,value:16});assert.equal(opportunity.value,8);assert.equal(applyReactionPenalty(c.actor,opportunity).value,8);
    assert.equal(applyReactionPenalty(c.actor,{...parry,reactive:false}).value,15);
    assert.throws(()=>assertCheckTurn(c.actor,{kind:"combat",mode:"AT"}),/eigenen Zug/);assert.doesNotThrow(()=>assertCheckTurn(c.actor,parry));
  }finally{delete globalThis.game;}
});
test("resistance halves only damage left after armor and rounds .5 up",()=>{
  for(const [damage,armor,resistant,expected]of [[10,3,false,7],[10,3,true,4],[8,3,true,3],[7,3,true,2],[2,5,true,0],[0,0,false,0]])assert.equal(netDamage(damage,armor,resistant),expected);
  for(const invalid of [-1,1.5,NaN,Infinity,1000001,"5"])assert.throws(()=>netDamage(invalid,0));
});
test("damage goes to all player owners, otherwise the responsible GM",()=>{
  const users=[{id:"p",role:1,isGM:false},{id:"q",role:1,isGM:false},{id:"g",role:4,isGM:true}],gm=users[2];
  const token={actor:{testUserPermission:u=>u.id!=="g"}};assert.deepEqual(damageRecipients(token,users,gm),["p","q"]);
  token.actor.testUserPermission=()=>false;assert.deepEqual(damageRecipients(token,users,gm),["g"]);
});
