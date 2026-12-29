import test from "node:test";
import assert from "node:assert/strict";
import { getCombatantAndEventsList, normalizeTicks } from "../../src/tick/data.js";
import { canRollInitiative, revealAtTicks } from "../../src/tick/initiative.js";

function fixture(){
  const c={id:"fight",scene:{id:"scene",tokens:[]},started:true,flags:{totalTicks:0,tickBaselineEstablished:true,events:[]},
    getFlag(_s,k){return this.flags[k];},async update(p){for(const[k,v]of Object.entries(p))this.flags[k.split('.').at(-1)]=v;},
    async updateEmbeddedDocuments(_t,rows){for(const r of rows)this.combatants.find(c=>c.id===r._id).data=JSON.parse(r['flags.ucurifunke.data']);}};
  const actors=[0,5].map((ticks,i)=>({id:String(i),parent:c,tokenId:String(i),sceneId:"scene",name:"Actor "+i,isOwner:true,
    actor:{type:"npc",system:{energies:[{key:"LE",value:20,max:20}]},statuses:new Set()},
    token:{hidden:i===0,async update(p){Object.assign(this,p);}},data:{ticks},getFlag(_s,k){return k==="data"?this.data:undefined;},
    async setFlag(_s,_k,data){this.data=JSON.parse(data);},async update(p){Object.assign(this,p);}}));c.combatants=actors;
  globalThis.game={combat:c,combats:[c],user:{id:"gm",isGM:true},users:{activeGM:{id:"gm"}}};return{c,actors};
}
test("hidden participants remain for the GM, pause normalization, and never leak to players",async()=>{
  const{c,actors}=fixture();const list=getCombatantAndEventsList();assert.equal(list.length,2);assert.equal(list[0].isWaiting,true);assert.equal(list[0].canWait,false);
  await normalizeTicks(c);assert.equal(c.flags.totalTicks,5);assert.equal(actors[0].data.ticks,0);
  game.user.isGM=false;assert.deepEqual(getCombatantAndEventsList().map(c=>c.id),["1"]);
});
test("a hidden token may enter a running battle at ten and becomes visible",async()=>{
  const{actors}=fixture();const c=actors[0];assert.equal(canRollInitiative(c),true);await revealAtTicks(c,10);assert.equal(c.data.ticks,5);assert.equal(c.token.hidden,false);assert.equal(canRollInitiative(c),false);
});
test("dead hidden participants cannot reveal or join",async()=>{
  const{actors}=fixture();actors[0].actor.system.energies[0].value=0;assert.equal(canRollInitiative(actors[0]),false);assert.equal(await revealAtTicks(actors[0],10),false);assert.equal(actors[0].token.hidden,true);assert.equal(getCombatantAndEventsList().length,1);
});
