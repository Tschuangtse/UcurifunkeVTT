import { combatWeapon } from './unarmed.js';
import { weaponCheck, postRoll } from './checks.js';
import { applyCombatOptions, combatProfile } from './combat-options.js';
import { applyConditionEffects } from './conditions.js';
import { linkAttack } from './combat-workflow.js';
import { weaponDamage, weaponDamageParts } from './weapon-damage.js';
import { damageBounds } from './maneuver-rules.js';

export function attackTicks(actor,check,modifiers,base) {
  return combatProfile(actor,check,modifiers.combat,{baseTicks:base})?.ticks??base;
}
export function maneuverDamage(formula,profile) {
  if(profile.fixedDamage!=null)return String(profile.fixedDamage);
  const bounds=damageBounds(formula);
  if(profile.knauf&&bounds){const kk=profile.actorKK??10,bonus=Math.max(0,Math.floor((kk-10)/3));if(bounds.max>9+bonus)formula='1W6+'+(3+bonus);}
  if(profile.maximum||profile.minimum){const b=damageBounds(formula);if(b)return String(Math.max(0,Math.round((profile.maximum?b.max:b.min)*profile.damageFactor+profile.damageAdd)));}
  return formula&&profile.damageAdd?formula+(profile.damageAdd<0?'':'+')+profile.damageAdd:formula;
}
export function attackDamageParts(actor, weapon, profile = {}, fallback = '') {
  const parts = weapon ? weaponDamageParts(actor, weapon) : {base:fallback, attribute:0};
  // Fixed/minimum/maximum damage and pommel strikes replace the normal weapon
  // calculation. Keep their existing rule result instead of adding it twice.
  if (profile.fixedDamage != null || profile.maximum || profile.minimum || profile.knauf)
    return {base:maneuverDamage(weapon ? weaponDamage(actor,weapon) : fallback,profile),attribute:0,modifier:0};
  return {...parts, modifier:profile.damageAdd ?? 0};
}
export async function postAttackSequence(actor,check,modifiers,{targets=[],weapon,damage,bookedTicks,booked=false,skipConditions=false}={}) {
  const uuids=modifiers.combat?.targetUuids?.length?modifiers.combat.targetUuids:targets.map(t=>t.uuid);
  const documents=uuids.map(uuid=>globalThis.foundry?.utils?.fromUuidSync?.(uuid));
  if(uuids.length&&documents.some(t=>!t?.actor))throw Error('Ein gewähltes Angriffsziel ist nicht mehr vorhanden.');
  const batch=globalThis.foundry?.utils?.randomID?.()??String(Date.now()),messages=[];
  const baseProfile=combatProfile(actor,check,modifiers.combat,{target:documents[0]});
  const repeats=baseProfile?.repeats??1;
  for(const [index,target]of (documents.length?documents:[null]).entries())for(let repeat=0;repeat<repeats;repeat++){
    const useSecondary=repeat||baseProfile?.selected.some(m=>['links','schildattacke'].includes(m.id));
    const currentWeapon=useSecondary&&baseProfile?.secondary?combatWeapon(actor,baseProfile.secondary)??weapon:weapon;
    const original=currentWeapon&&currentWeapon!==weapon?{...weaponCheck(actor,currentWeapon,check.mode),sourceToken:check.sourceToken,actionId:check.actionId,reactive:check.reactive,reactionTicks:check.reactionTicks}:check;
    let prepared=applyCombatOptions(actor,{...original,secondaryAttack:repeat>0&&baseProfile?.selected.some(m=>m.id==='doppel')},modifiers.combat,{target});
    if(!skipConditions)prepared=applyConditionEffects(actor,prepared,modifiers.conditionSituation);
    const p={...(prepared.combatProfile??{}),...(check.actionId==='approach'?{noDamage:true}:{})};
    const range=Number.parseFloat(currentWeapon?.system.reach),distance=p.ranged?.distance??0;
    if(check.mode==='FK'&&range>0&&distance>range){if(distance>range*1.5)p.fixedDamage=0;else p.damageAdd-=Math.ceil((distance-range)/(range/10)-1e-9);}
    const formula=check.actionId==='approach'?'':maneuverDamage(currentWeapon?weaponDamage(actor,currentWeapon):damage??'',p);
    let linked=linkAttack(actor,prepared,target?{uuid:target.uuid,name:target.name}:null,formula,index===0&&repeat===0?bookedTicks:0);
    const source=check.sourceToken??actor.token??globalThis.canvas?.tokens?.controlled?.find(t=>t.actor?.id===actor.id)?.document;
    const crowdTargets=target&&source?[...target.parent.tokens].filter(t=>t.id!==target.id&&t.id!==source.id&&!t.hidden&&t.actor&&Math.max(Math.abs(t.x-target.x),Math.abs(t.y-target.y))<=2*target.parent.grid.size).map(t=>t.uuid):[];
    linked={...linked,_uqActionBooked:booked||check._uqActionBooked,exchange:{...linked.exchange,batch,part:index*repeats+repeat+1,parts:Math.max(1,documents.length)*repeats,
      automatic:Boolean(target),attackerToken:source?.uuid,successOnly:check.mode==='FK'||check.actionId==='opportunity',profile:p,normalDamage:currentWeapon?weaponDamage(actor,currentWeapon):damage??'',damageParts:attackDamageParts(actor,currentWeapon,p,damage),crowdTargets,weaponId:currentWeapon?.id??check.weaponId}};
    const reuse=baseProfile?.sharedRoll&&messages[0]?.rolls?.[0]?.toJSON();
    messages.push(await postRoll(actor,linked,{...modifiers,...(reuse?{reuseRoll:reuse,reuseConfirmation:messages[0]?.rolls?.[1]?.total}:{})}));
  }
  return messages;
}
