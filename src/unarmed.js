import { combatFocus } from './combat-focus.js';
// Grundregelwerk: Waffenloser Kampf, Basisschaden 1W6, TP/KK 10/3, Geschwindigkeit 8.
export function unarmedWeapon(actor) {
  const skill=actor?.system?.skills?.find(s=>s.group==='Nahkampf'&&/Handgemenge/i.test(s.name));
  if(!skill)return null;
  const read=key=>actor.system.derived?.find(r=>r.key.toUpperCase()===key)?.value??0;
  const focus=combatFocus(actor),fw=skill.value??0,off=read('OFF'),def=read('DEF');
  return{id:'unarmed',name:'Unbewaffnet',type:'weapon',system:{group:'Nahkampf',carried:true,technique:skill.name,
    attack:fw+off+focus,parry:fw+def-focus,attackBreakdown:[fw,off,focus,0],parryBreakdown:[fw,def,-focus,0],
    speed:8,parryTicks:4,damage:'1W6',tpKk:'10/3',damageIncludesAttributeBonus:false,mobilityTolerance:0,distanceClasses:'Kurz'}};
}
export const combatWeapon=(actor,id)=>actor.items.get(id)??(id==='unarmed'?unarmedWeapon(actor):null);

