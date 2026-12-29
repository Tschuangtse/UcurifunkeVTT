import test from "node:test";
import assert from "node:assert/strict";
globalThis.Hooks={on(){},once(){}};
class ForcedDeletion{}
globalThis.foundry={data:{operators:{ForcedDeletion}},utils:{randomID:()=>String(++sequence).padStart(16,"0")}};
globalThis.ui={notifications:{warn(){},error(){}}};
const documents=new Map();let sequence=0;
globalThis.fromUuid=async id=>documents.get(id);
function assign(object,path,value){const keys=path.split('.'),last=keys.pop();let n=object;for(const k of keys)n=n[k]??={};if(value instanceof ForcedDeletion||last.startsWith('-='))delete n[last.replace(/^\-=/,'')];else n[last]=structuredClone(value);}
function doc(id,data={}){const d={id,uuid:id,flags:{},...data,getFlag(_s,key){return key.split('.').reduce((n,k)=>n?.[k],this.flags.ucurifunke);},async update(p){for(const[k,v]of Object.entries(p))assign(this,k,v);return this;},async setFlag(_s,k,v){return this.update({['flags.ucurifunke.'+k]:v});},async unsetFlag(_s,k){return this.update({['flags.ucurifunke.'+k]:new ForcedDeletion()});}};documents.set(id,d);return d;}
class Collection extends Map{[Symbol.iterator](){return this.values();}find(fn){return[...this].find(fn);}filter(fn){return[...this].filter(fn);}}
const{processAutomation}=await import('../src/automation-queue.js');
const{syncActorDefeat}=await import('../src/defeat.js');
await import('../src/damage-workflow.js');
function setup(){documents.clear();const gm=doc('g',{isGM:true,role:4}),attacker=doc('p',{isGM:false,role:1}),owner=doc('q',{isGM:false,role:1}),other=doc('r',{isGM:false,role:1});
 const users=new Collection([gm,attacker,owner,other].map(u=>[u.id,u]));users.activeGM=gm;
 const actor=doc('Actor.patient',{type:'npc',name:'Patient',statuses:new Set(),ownership:{q:3},system:{energies:[{key:'LE',max:30,value:30}],damage:[],attributes:[],derived:[],impairment:0},items:[],testUserPermission(u){return u.isGM||this.ownership[u.id]===3;},async toggleStatusEffect(status,{active}){if(active)this.statuses.add(status);else this.statuses.delete(status);}});
 const scene={id:'s',tokens:[]},token=doc('Scene.s.Token.t',{documentName:'Token',id:'t',actor,actorId:actor.id,name:'Patient',parent:scene,hidden:false});scene.tokens=[token];
 const c=doc('Combat.f.Combatant.c',{documentName:'Combatant',actor,token,defeated:false});Object.defineProperty(c,'isDefeated',{get(){return this.defeated||actor.statuses.has('dead');}});
 const combat={id:'f',started:true,active:true,scene,combatants:[c]};c.parent=combat;
 const message=doc('ChatMessage.damage',{documentName:'ChatMessage',author:attacker,speaker:{alias:'Angreifer'},blind:false,whisper:[],rolls:[{total:8}],flags:{ucurifunke:{exchange:{type:'damage'}}},canUserModify:u=>u.isGM||u.id===attacker.id});
 globalThis.game={user:gm,users,actors:[actor],scenes:[scene],combats:[combat],messages:new Collection([[message.id,message]])};
 return{gm,attacker,owner,other,actor,token,c,message};}
async function submit(user,kind,message,payload={}){const id=String(++sequence).padStart(16,'0');await user.setFlag('ucurifunke','automationRequests.'+id,{kind,target:message.uuid,payload,status:'pending',at:sequence});const before=console.error;console.error=()=>{};try{await processAutomation();}finally{console.error=before;}return user.getFlag('ucurifunke','automationRequests')[id];}
test('one click reserves the card without damage; confirmation subtracts armor, halves, rounds and records injury',async()=>{
 const s=setup();await submit(s.attacker,'damageOffer',s.message,{target:s.token.uuid});assert.equal(s.actor.system.energies[0].value,30);assert.equal(s.message.getFlag('ucurifunke','damageApplication').status,'pending');
 await submit(s.owner,'damageAccept',s.message,{damage:8,armor:3,resistant:true});assert.equal(s.actor.system.energies[0].value,27);assert.equal(s.actor.system.damage.length,1);assert.equal(s.actor.system.damage[0].remaining,3);assert.equal(s.message.getFlag('ucurifunke','damageApplication').status,'applied');
 await submit(s.owner,'damageAccept',s.message,{damage:100,armor:0});assert.equal(s.actor.system.energies[0].value,27);
});
test('two owners cannot confirm the same damage twice',async()=>{
 const s=setup();s.actor.ownership.r=3;await submit(s.attacker,'damageOffer',s.message,{target:s.token.uuid});
 const a=String(++sequence).padStart(16,'0'),b=String(++sequence).padStart(16,'0');
 for(const [u,id]of[[s.owner,a],[s.other,b]])await u.setFlag('ucurifunke','automationRequests.'+id,{kind:'damageAccept',target:s.message.uuid,payload:{damage:10,armor:0},status:'pending',at:sequence});
 await processAutomation();assert.equal(s.actor.system.energies[0].value,20);assert.equal(s.actor.system.damage.length,1);
});
test('outsiders cannot apply damage, and a cancelled card stays consumed without injury',async()=>{
 const s=setup();await submit(s.attacker,'damageOffer',s.message,{target:s.token.uuid});assert.equal((await submit(s.other,'damageAccept',s.message,{damage:100,armor:0})).status,'error');assert.equal(s.actor.system.energies[0].value,30);
 await submit(s.owner,'damageDismiss',s.message);assert.equal(s.message.getFlag('ucurifunke','damageApplication').status,'cancelled');
 await submit(s.attacker,'damageOffer',s.message,{target:s.token.uuid});assert.equal(s.message.getFlag('ucurifunke','damageApplication').status,'cancelled');assert.equal(s.actor.system.damage.length,0);
});
test('lethal damage marks both actor and combatant; healing reverses only automatic death',async()=>{
 const s=setup();await submit(s.attacker,'damageOffer',s.message,{target:s.token.uuid});await submit(s.owner,'damageAccept',s.message,{damage:35,armor:0});assert.equal(s.actor.system.energies[0].value,-5);assert.equal(s.actor.statuses.has('dead'),true);assert.equal(s.c.defeated,true);
 s.actor.system.energies[0].value=3;await syncActorDefeat(s.actor);assert.equal(s.actor.statuses.has('dead'),false);assert.equal(s.c.defeated,false);
 s.actor.statuses.add('dead');await syncActorDefeat(s.actor);assert.equal(s.actor.statuses.has('dead'),true);
});
