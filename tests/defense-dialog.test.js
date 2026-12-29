import test from "node:test";
import assert from "node:assert/strict";
globalThis.Hooks={on(){},once(){}};
const docs=new Map();let sequence=0,dialogs=[];
class ForcedDeletion{}
globalThis.foundry={data:{operators:{ForcedDeletion}},utils:{fromUuidSync:id=>docs.get(id)},applications:{api:{DialogV2:{async wait(options){dialogs.push(options);return null;}}}}};
globalThis.document={querySelectorAll:()=>[]};
globalThis.fromUuid=async id=>docs.get(id);
globalThis.ui={notifications:{warn(){},info(){}}};
const {offerDefense,canRespond,allowed}=await import('../src/combat-workflow.js');
const {processAutomation}=await import('../src/automation-queue.js');
class Collection extends Map{[Symbol.iterator](){return this.values();}filter(fn){return[...this].filter(fn);}find(fn){return[...this].find(fn);}}
function doc(id,data={}){const d={id,uuid:id,flags:{},...data,getFlag(_s,k){return k.split('.').reduce((n,k)=>n?.[k],this.flags.ucurifunke);},async setFlag(_s,k,value){const parts=k.split('.');let n=this.flags.ucurifunke??={};for(const p of parts.slice(0,-1))n=n[p]??={};n[parts.at(-1)]=value;},async unsetFlag(_s,k){const parts=k.split('.');let n=this.flags.ucurifunke;for(const p of parts.slice(0,-1))n=n?.[p];if(n)delete n[parts.at(-1)];}};docs.set(id,d);return d;}
function setup(){docs.clear();dialogs=[];const gm=doc('gm',{isGM:true,role:4}),owner=doc('owner',{isGM:false,role:1}),attacker=doc('attacker',{isGM:false,role:1}),other=doc('other',{isGM:false,role:1});
 const users=new Collection([gm,owner,attacker,other].map(u=>[u.id,u]));users.activeGM=gm;
 const defender={name:'Ziel',items:[],system:{skills:[],derived:[],attributes:[]},owners:new Set(['owner']),testUserPermission(u){return this.owners.has(u.id)||u.isGM;},get isOwner(){return this.testUserPermission(game.user);}};
 const token=doc('Token.target',{actor:defender,name:'Ziel',parent:{id:'scene'},hidden:false});
 const source=doc('Actor.source',{name:'Angreifer',isOwner:true});
 const message=doc('ChatMessage.attack',{documentName:'ChatMessage',isContentVisible:true,blind:false,whisper:[],flags:{ucurifunke:{exchange:{type:'attack',mode:'AT',quality:4,success:true,target:token.uuid,attacker:source.uuid,defenseDialog:true}}}});
 globalThis.game={user:owner,users,messages:new Collection([[message.id,message]])};return{gm,owner,attacker,other,token,defender,message};}

test('only target owners receive the automatic defense dialog; closing has no combat side effects',async()=>{
 const s=setup();for(const user of[s.attacker,s.other,s.gm]){game.user=user;await offerDefense(s.message);}assert.equal(dialogs.length,0);
 game.user=s.owner;await offerDefense(s.message);assert.equal(dialogs.length,1);assert.match(dialogs[0].window.title,/Ziel/);assert.match(dialogs[0].content,/Angreifer/);assert.deepEqual(dialogs[0].buttons.map(b=>b.action),['skip']);assert.equal(s.message.getFlag('ucurifunke','defenseClaim'),undefined);
 await offerDefense(s.message);assert.equal(dialogs.length,2,'a closed dialog can be reopened');
});
test('without player ownership only the responsible GM gets the dialog',async()=>{
 const s=setup();s.defender.owners.clear();await offerDefense(s.message);assert.equal(dialogs.length,0);game.user=s.gm;await offerDefense(s.message);assert.equal(dialogs.length,1);
});
test('private, missed, defended and successfully intercepted attacks do not prompt',async()=>{
 const s=setup(),exchange=s.message.getFlag('ucurifunke','exchange');
 s.message.blind=true;await offerDefense(s.message);s.message.blind=false;s.message.whisper=['gm'];await offerDefense(s.message);s.message.whisper=[];exchange.success=false;await offerDefense(s.message);exchange.success=true;
 const response=doc('response',{blind:false,whisper:[],flags:{ucurifunke:{exchange:{type:'intervention',attack:s.message.id,success:true}}}});game.messages.set(response.id,response);await offerDefense(s.message);assert.equal(dialogs.length,0);
});
test('the attacker must await defense and cannot roll damage after successful defense or interception',()=>{
 const s=setup();game.user=s.attacker;assert.equal(allowed(canRespond(s.message),'damage'),false);
 const response=doc('response',{blind:false,whisper:[],flags:{ucurifunke:{exchange:{type:'defense',attack:s.message.id,success:false}}}});game.messages.set(response.id,response);assert.equal(allowed(canRespond(s.message),'damage'),true);
 response.flags.ucurifunke.exchange.success=true;assert.equal(allowed(canRespond(s.message),'damage'),false);
 game.messages.delete(response.id);delete s.message.flags.ucurifunke.exchange.target;assert.equal(allowed(canRespond(s.message),'damage'),true,'untargeted attacks retain manual damage rolls');
});
test('only one owner can claim a defense before any ticks are booked',async()=>{
 const s=setup();s.defender.owners.add(s.other.id);game.user=s.gm;
 for(const user of[s.owner,s.other])await user.setFlag('ucurifunke','automationRequests.'+String(++sequence).padStart(16,'0'),{kind:'claimDefense',target:s.message.uuid,status:'pending',payload:{},at:sequence});
 await processAutomation();const claim=s.message.getFlag('ucurifunke','defenseClaim');assert.equal(claim.user,s.owner.id);
 assert.equal(Object.values(s.owner.getFlag('ucurifunke','automationRequests'))[0].result,claim.id);assert.equal(Object.values(s.other.getFlag('ucurifunke','automationRequests'))[0].result,false);
});
test('only the claiming owner releases a defense, including after the target is hidden',async()=>{
 const s=setup();s.defender.owners.add(s.other.id);game.user=s.gm;
 const submit=async(user,kind,payload={})=>{const id=String(++sequence).padStart(16,'0');await user.setFlag('ucurifunke','automationRequests.'+id,{kind,target:s.message.uuid,status:'pending',payload,at:sequence});await processAutomation();return user.getFlag('ucurifunke','automationRequests')[id];};
 const claimed=await submit(s.owner,'claimDefense');assert.equal(claimed.status,'done');
 await submit(s.other,'releaseDefense',{id:claimed.result});assert.ok(s.message.getFlag('ucurifunke','defenseClaim'));
 s.token.hidden=true;const released=await submit(s.owner,'releaseDefense',{id:claimed.result});assert.equal(released.status,'done');assert.equal(s.message.getFlag('ucurifunke','defenseClaim'),undefined);
});
