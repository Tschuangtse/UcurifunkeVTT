import { getCombatantData, isNormalizationAuthority } from './tick/data.js';
import { isConcealed, isDefeated } from './combat-rules.js';

const pending=new Set();
export function keepsMovementTrail(combatant){
  return Boolean(combatant?.parent?.started&&!isConcealed(combatant)&&!isDefeated(combatant)&&getCombatantData(combatant).ticks===0);
}
export async function clearFinishedMovement(combatant,{force=false}={}){
  const token=combatant?.token;
  if(!token||!isNormalizationAuthority()||!force&&keepsMovementTrail(combatant)||pending.has(token.uuid)||!token._source?._movementHistory?.length)return;
  pending.add(token.uuid);
  try{await token.clearMovementHistory();}catch(error){console.error('Ucurifunke | Bewegungsspur',error);}finally{pending.delete(token.uuid);}
}
globalThis.Hooks?.on('updateCombatant',combatant=>void clearFinishedMovement(combatant));
globalThis.Hooks?.on('updateCombat',combat=>{for(const c of combat.combatants)void clearFinishedMovement(c);});
globalThis.Hooks?.on('deleteCombat',combat=>{for(const c of combat.combatants)void clearFinishedMovement(c,{force:true});});
globalThis.Hooks?.on('updateToken',token=>{if(token.combatant)void clearFinishedMovement(token.combatant);});
globalThis.Hooks?.once('ready',()=>{for(const combat of game.combats)for(const c of combat.combatants)void clearFinishedMovement(c);});
