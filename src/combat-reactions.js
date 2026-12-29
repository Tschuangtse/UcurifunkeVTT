import { combatForToken, viewedCombat } from "./combat-scene.js";
import { reactionPenalty, tickState, actionRuleError } from "./combat-rules.js";

export function actorCombatant(actor) {
  const source = actor?._uqOriginal ?? actor;
  const token = source?.token ?? globalThis.canvas?.tokens?.controlled?.find(t => t.actor?.uuid === source?.uuid)?.document;
  if (token) return combatForToken(token)?.combatants?.find(c => c.tokenId === token.id);
  const candidates = viewedCombat()?.combatants?.filter(c => c.actorId === source?.id) ?? [];
  return candidates.length === 1 ? candidates[0] : null;
}
export function assertCheckTurn(actor, check) {
  if (!actor || check.kind !== "combat" || check._uqActionBooked) return;
  const c = check.sourceToken ? combatForToken(check.sourceToken)?.combatants?.find(c=>c.tokenId===check.sourceToken.id) : actorCombatant(actor);
  if (!c?.parent?.started) return;
  const kind = (check.reactive ?? check.mode === "PA") ? "reaction" : "action";
  const error = actionRuleError(c, { kind,id:check.actionId??(check.mode==='PA'?'parry':undefined) });
  if (error) throw new Error(error);
}
export function applyReactionPenalty(actor, check) {
  if (!actor || !(check.kind === "combat" || check.combatContext) || check._uqReaction || !(check.reactive ?? check.mode === "PA")) return check;
  const combatant = check.sourceToken ? combatForToken(check.sourceToken)?.combatants?.find(c=>c.tokenId===check.sourceToken.id) : actorCombatant(actor);
  const state = tickState(combatant);
  const ticks = check.reactionTicks ?? state.ticks + state.pending;
  const opportunity=check.actionId==='opportunity';
  const value = opportunity?Math.max(0,ticks):reactionPenalty(ticks);
  return { ...check, _uqReaction: true, value: check.value - value,
    penalties: [...check.penalties ?? [], ...(value ? [[(opportunity?'Gelegenheitsangriff bei ':'Reaktion bei ') + ticks + " Ticks", value]] : [])] };
}
