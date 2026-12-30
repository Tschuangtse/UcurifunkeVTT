import { lifeValue } from './combat-rules.js';

export function crowdParticipant(token) {
  if(!token?.actor||token.hidden||['object','bodypart'].includes(token.actor.type))return false;
  if(token.actor.statuses?.has('dead')||lifeValue(token.actor)!=null&&lifeValue(token.actor)<=0)return false;
  return ![...(globalThis.game?.combats??[])].some(c=>c.started&&(c.active!==false||c===game.combat)&&c.scene?.id===token.parent?.id&&c.combatants?.some(p=>p.tokenId===token.id&&p.defeated));
}
export function rangedCrowd(target,source) {
  const scene=target?.parent,size=scene?.grid?.size;
  if(!scene?.tokens||!size||!source)return [];
  const center=t=>({x:t.x+(t.width??1)*size/2,y:t.y+(t.height??1)*size/2}),point=center(target);
  return [...scene.tokens].filter(t=>t.id!==target.id&&t.id!==source.id&&crowdParticipant(t)
    &&Math.max(Math.abs(center(t).x-point.x),Math.abs(center(t).y-point.y))<=2*size);
}
