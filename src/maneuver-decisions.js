import { registerAutomation, requestAutomation, updateActorOnce } from './automation-queue.js';
import { damageRecipients } from './damage-rules.js';
import { SYSTEM_DIALOG_CLASSES } from './appearance.js';
import { queueCombatMutation, getCombatantData } from './tick/data.js';
import { combatForToken } from './combat-scene.js';
import { combatOutcome } from './maneuver-rules.js';

export async function planMovement(message,state) {
  if(!state?.token||!state.sourceToken||state.intervened||!combatOutcome(state.attack,state.defense)||message.getFlag('ucurifunke','maneuverMovement'))return;
  const selected=state.attack.profile?.selected??[],has=id=>selected.some(m=>m.id===id);
  if(!['ausfall','hammer','befreiung'].some(has))return;
  const skip=has('ausfall')&&state.defense?.mode==='skip';
  await message.setFlag('ucurifunke','maneuverMovement',{actor:skip?state.sourceToken.uuid:state.token.uuid,other:skip?state.token.uuid:state.sourceToken.uuid,direction:skip?-1:1,follow:has('ausfall')&&!skip?state.sourceToken.uuid:null,status:'pending'});
}
const movementPermission=async({user,document})=>{const state=document.getFlag('ucurifunke','maneuverMovement'),token=state&&await fromUuid(state.actor);return token?.actor?.testUserPermission(user,'OWNER');};
registerAutomation('maneuverMove',async({document:message,payload})=>{
  const state=message.getFlag('ucurifunke','maneuverMovement');if(state?.status!=='pending')return false;
  const token=await fromUuid(state.actor),other=await fromUuid(state.other);if(!token||!other)throw Error('Die beteiligten Token sind nicht mehr vorhanden.');
  if(payload.manual){await message.setFlag('ucurifunke','maneuverMovement',{...state,status:'done',manual:true});return true;}
  const scene=token.parent,size=scene.grid.size,center=t=>({x:t.x+t.width*size/2,y:t.y+t.height*size/2});
  const a=center(token),b=center(other),dx=Math.sign(a.x-b.x)*size*state.direction,dy=Math.sign(a.y-b.y)*size*state.direction;
  const x=token.x+dx,y=token.y+dy;
  const obstacle=scene.tokens.some(t=>t.id!==token.id&&x<t.x+t.width*size&&x+token.width*size>t.x&&y<t.y+t.height*size&&y+token.height*size>t.y);
  if(!token.object||obstacle||x<0||y<0||x+token.width*size>scene.width||y+token.height*size>scene.height||token.object.checkCollision({x:a.x+dx,y:a.y+dy},{origin:a,type:'move',mode:'any'}))throw Error('Die Bewegung ist blockiert oder kann in der SL-Ansicht nicht geprüft werden. Bitte räumlich manuell abhandeln.');
  const updates=[{_id:token.id,x,y}];
  if(state.follow){const source=await fromUuid(state.follow);if(source){
    const origin=center(source),sx=source.x+dx,sy=source.y+dy;
    const blocked=scene.tokens.some(t=>t.id!==source.id&&t.id!==token.id&&sx<t.x+t.width*size&&sx+source.width*size>t.x&&sy<t.y+t.height*size&&sy+source.height*size>t.y);
    if(!source.object||blocked||sx<0||sy<0||sx+source.width*size>scene.width||sy+source.height*size>scene.height||source.object.checkCollision({x:origin.x+dx,y:origin.y+dy},{origin,type:'move',mode:'any'}))throw Error('Das Nachrücken ist blockiert. Bitte räumlich manuell abhandeln.');
    updates.push({_id:source.id,x:sx,y:sy});
  }}
  await scene.updateEmbeddedDocuments('Token',updates);
  await message.setFlag('ucurifunke','maneuverMovement',{...state,status:'done'});return true;
},{canRequest:movementPermission});

const bindPermission=async({user,document})=>{
  const s=document.getFlag('ucurifunke','bindDecision'),token=s&&await fromUuid(s.stage==='defender'?s.defender:s.attacker);
  return token?.actor?.testUserPermission(user,'OWNER');
};
registerAutomation('bindDecision',async({document:message,payload})=>{
  const s=message.getFlag('ucurifunke','bindDecision');if(!s||s.stage==='done')return;
  if(s.stage==='defender'){
    if(payload.choice==='bind'){await message.setFlag('ucurifunke','bindDecision',{...s,stage:'attacker'});return;}
    if(!['near','far'].includes(payload.choice))throw Error('Ungültige Binden-Option.');
    await message.setFlag('ucurifunke','maneuverMovement',{actor:s.defender,other:s.attacker,direction:payload.choice==='near'?-1:1,status:'pending'});
  }else if(payload.choice==='drop'){
    const token=await fromUuid(s.attacker),weapon=token?.actor.items.get(message.getFlag('ucurifunke','exchange')?.weaponId);if(weapon)await weapon.update({'system.carried':false,'system.equipped':false});
  }else if(payload.choice==='ticks'){
    const token=await fromUuid(s.attacker),combat=combatForToken(token),c=combat?.combatants.find(c=>c.tokenId===token.id);
    if(c)await queueCombatMutation(combat,async()=>{const data=getCombatantData(c);await updateActorOnce(c,'binden'+message.id,{"flags.ucurifunke.data":JSON.stringify({...data,ticks:data.ticks+6,isWaiting:false})});});
  }else throw Error('Ungültige Binden-Option.');
  await message.setFlag('ucurifunke','bindDecision',{...s,stage:'done'});
},{canRequest:bindPermission});

const dialogs=new Set(),shown=new Set();
async function offer(message,force=false){
  const move=message.getFlag('ucurifunke','maneuverMovement'),bind=message.getFlag('ucurifunke','bindDecision');
  const state=bind&&bind.stage!=='done'?bind:move?.status==='pending'?move:null;if(!state)return;
  const token=await fromUuid(state.stage?state.stage==='defender'?state.defender:state.attacker:state.actor),key=message.id+(state.stage??'move');
  if(!token||!damageRecipients(token,game.users,game.users.activeGM).includes(game.user.id)||dialogs.has(key)||shown.has(key)&&!force)return;
  dialogs.add(key);shown.add(key);
  try{
    const choices=!state.stage?[['move','Ein Feld bewegen'],['manual','Räumlich manuell abhandeln']]:state.stage==='defender'?[['near','DK verkürzen'],['far','DK vergrößern'],['bind','Waffe blockieren']]:[['ticks','6 zusätzliche Ticks'],['drop','Waffe fallen lassen']];
    const choice=await foundry.applications.api.DialogV2.wait({classes:SYSTEM_DIALOG_CLASSES,window:{title:(state.stage?'Binden · ':'Räumliche Manöverfolge · ')+token.name},position:{width:520},modal:false,rejectClose:false,
      content:`<p>${state.stage==='attacker'?'Die Waffe ist gebunden. Zusätzliche Ticks akzeptieren oder fallen lassen.':state.stage==='defender'?'Taktische Folge der gelungenen Parade wählen.':'Manöverbewegung bestätigen. Hindernisse und belegte Felder werden vor dem Verschieben geprüft. Gelegenheitsangriffe bleiben separat abzuhandeln.'}</p>`,
      buttons:choices.map(([action,label])=>({action,label,callback:()=>action}))});
    if(choice)await requestAutomation(state.stage?'bindDecision':'maneuverMove',message.uuid,state.stage?{choice}:{manual:choice==='manual'});
  }catch(error){ui.notifications.warn(error.message);}finally{dialogs.delete(key);}
}
function render(message,html){
  html.querySelector('.uq-maneuver-decisions')?.remove();const state=message.getFlag('ucurifunke','maneuverMovement'),bind=message.getFlag('ucurifunke','bindDecision');
  if(state?.status!=='pending'&&(!bind||bind.stage==='done'))return;
  const token=foundry.utils.fromUuidSync(bind&&bind.stage!=='done'?bind.stage==='defender'?bind.defender:bind.attacker:state.actor);
  if(!token||!damageRecipients(token,game.users,game.users.activeGM).includes(game.user.id))return;
  const a=document.createElement('a');a.className='uq-maneuver-decisions';a.href='#';a.textContent='Offene Manöverfolge für '+token.name+' öffnen';a.onclick=event=>{event.preventDefault();void offer(message,true);};html.querySelector('.message-content')?.append(a);
}
Hooks.on('updateChatMessage',m=>{void offer(m);for(const html of document.querySelectorAll(`[data-message-id="${m.id}"]`))render(m,html);});
Hooks.on('renderChatMessageHTML',render);
Hooks.once('ready',()=>{for(const m of game.messages)void offer(m);});
