import { retainTargetSelection } from './gui-preferences.js';
import { canRespond } from './combat-workflow.js';

const exchange=message=>message.getFlag('ucurifunke','exchange');

// The exchange documents retain their original target until all owners finish.
export function attackComplete(message,messages,stateFor=canRespond,seen=new Set()) {
  if(seen.has(message.id))return false;
  seen.add(message.id);
  const e=exchange(message);
  if(!e||e.type!=='attack')return true;
  if(e.fumble||!e.success&&!e.critical)return true;
  const state=stateFor(message);
  if(!state||state.defense?.hiddenComparisonPending)return false;
  if(e.secretAttack&&!(message.getFlag('ucurifunke','hiddenResolution')??e.hiddenResolution)?.resolved)return false;
  if(state.canDefend&&!state.defense&&!state.intervened)return false;
  if(state.defense?.profile?.counter&&state.defense.success){
    const counter=messages.find(m=>exchange(m)?.counterOf===message.id);
    if(!counter||!attackComplete(counter,messages,stateFor,seen))return false;
  }
  if(state.intervened)return true;
  if(state.attack.profile?.noDamage&&!message.getFlag('ucurifunke','maneuverResolved'))return false;
  if(!state.attack.profile?.noDamage&&(state.damageRule?.scale??0)>0){
    const damage=messages.find(m=>exchange(m)?.type==='damage'&&exchange(m).attack===message.id);
    if(!damage||!['applied','cancelled'].includes(damage.getFlag('ucurifunke','damageApplication')?.status))return false;
  }
  for(const name of ['maneuverMovement','maneuverFollowup'])if(message.getFlag('ucurifunke',name)?.status==='pending')return false;
  return true;
}

const batches=new Map(),finished=new Set();
export function trackTargetAttack(message){
  const e=exchange(message);
  if(e?.type!=='attack'||message.blind||message.whisper?.length||e.initiator!==game.user.id||e.counterOf||finished.has(message.id))return;
  const key=e.batch??message.id;
  const batch=batches.get(key)??{ids:new Set(),targets:new Set([...game.user.targets].map(t=>t.document.uuid)),parts:e.parts??1};
  batch.ids.add(message.id);batch.parts=Math.max(batch.parts,e.parts??1);batches.set(key,batch);
}
function releaseBatch(batch){
  if(retainTargetSelection())return;
  for(const target of [...game.user.targets])if(batch.targets.has(target.document.uuid)&&![...batches.values()].some(other=>other.targets.has(target.document.uuid)))target.setTarget(false);
}
export function forgetTargetMessage(message){
  for(const[key,batch]of batches)if(batch.ids.delete(message.id)){
    batch.parts=Math.max(0,batch.parts-1);
    if(!batch.ids.size){batches.delete(key);releaseBatch(batch);}
  }
  finished.delete(message.id);
  finishTargetSelections();
}
export function finishTargetSelections(){
  for(const[key,batch]of batches){
    const roots=[...batch.ids].map(id=>game.messages.get(id)).filter(Boolean);
    if(roots.length<batch.parts||!roots.every(m=>attackComplete(m,game.messages)))continue;
    batches.delete(key);for(const id of batch.ids)finished.add(id);
    releaseBatch(batch);
  }
}
globalThis.Hooks?.on('createChatMessage',message=>{trackTargetAttack(message);finishTargetSelections();});
globalThis.Hooks?.on('deleteChatMessage',forgetTargetMessage);
globalThis.Hooks?.on('updateChatMessage',()=>finishTargetSelections());
globalThis.Hooks?.on('ucurifunkeExchangeUpdated',()=>finishTargetSelections());
globalThis.Hooks?.once('ready',()=>{
  for(const message of game.messages){const e=exchange(message);if(e?.type==='attack'&&!attackComplete(message,game.messages))trackTargetAttack(message);}
  finishTargetSelections();
});
