import * as tickApi from "../tick/data.js";
import { actionTickCost } from "../effect-values.js";
import { viewedCombat } from "../combat-scene.js";
import { actionRuleError } from "../combat-rules.js";
import { ACTIONS, LEGACY_ACTIONS } from "./actions.js";

export const MODULE_ID = "ucurifunke-quick-combat-actions";
export const SETTINGS_SCOPE = "ucurifunke";
export const OWNERSHIP_ERROR = "Keine Berechtigung für diesen Akteur.";

// Token identity matters: multiple tokens can share the same actor.
export function getSelection(game, canvas) {
  if (!game.user) return { error: OWNERSHIP_ERROR };
  const combat = viewedCombat(game);
  if (!combat?.started) return { error: "Kein laufender Kampf ausgewählt." };
  if (!canvas?.ready || !canvas.scene) return { error: "Keine Szene aktiv." };
  const selected = canvas.tokens?.controlled ?? [];
  if (selected.length !== 1) return { error: "Genau ein Token auswählen." };
  const token = selected[0];
  if (["object", "bodypart"].includes(token.actor?.type)) return { error: "Gegenstände können keine Handlungen durchführen." };
  if (!game.user.isGM && !token.document?.isOwner) return { error: OWNERSHIP_ERROR };
  const sceneId = token.document?.parent?.id ?? canvas.scene.id;
  const combatants = [...(combat.combatants ?? [])].filter(candidate =>
    candidate.tokenId === token.id && (candidate.sceneId ?? combat.scene?.id) === sceneId
  );
  if (combatants.length !== 1) return { error: "Der ausgewählte Token muss eindeutig zur Turnorder dieses Kampfes gehören." };
  return { combat, combatant: combatants[0], token, sceneId,actorUuid:combatants[0].actor?.uuid };
}

export function assertSameSelection(expected, current) {
  if (current.error) throw new Error(current.error);
  if (current.combat !== expected.combat || current.combatant.id !== expected.combatant.id
    || current.token.id !== expected.token.id || current.sceneId !== expected.sceneId) {
    throw new Error("Kampf oder Tokenauswahl wurde geändert. Bitte die Handlung erneut wählen.");
  }
}

export function assertActionReference(expected, game, canvas) {
  const participants=[...(expected.combat?.combatants??[])].filter(c=>c.tokenId===expected.token.id&&(c.sceneId??expected.sceneId)===expected.sceneId);
  if (!canvas?.ready || canvas.scene?.id !== expected.sceneId || viewedCombat(game) !== expected.combat
    || !expected.combat.started || ![...expected.combat.combatants].includes(expected.combatant)
    || participants.length!==1||participants[0]!==expected.combatant
    || expected.combatant.tokenId !== expected.token.id || expected.token.destroyed
    || expected.actorUuid&&expected.combatant.actor?.uuid!==expected.actorUuid
    || expected.token.document?.parent?.tokens?.get&&expected.token.document.parent.tokens.get(expected.token.id)!==expected.token.document) {
    throw new Error("Der ursprüngliche Kampf oder Token ist nicht mehr verfügbar.");
  }
  if (!game.user?.isGM && !expected.token.document?.isOwner) throw new Error(OWNERSHIP_ERROR);
}

export async function addActionTicks(expected, ticks, { game, canvas, actionId, modified=false, fixed=false, loadApi = () => tickApi }) {
  if (!Number.isInteger(ticks) || ticks < 0 || ticks > (modified?1000000:32)) throw new Error("Ungültige Tickkosten.");
  assertActionReference(expected, game, canvas);
  const ruleError = actionRuleError(expected.combatant, ACTIONS.get(actionId) ?? LEGACY_ACTIONS.get(actionId));
  if (ruleError) throw new Error(ruleError);
  const api = await loadApi();
  // Recheck permissions and identity before persisting.
  assertActionReference(expected, game, canvas);
  const changedRule = actionRuleError(expected.combatant, ACTIONS.get(actionId) ?? LEGACY_ACTIONS.get(actionId));
  if (changedRule) throw new Error(changedRule);
  if (ticks === 0 && !actionId && actionTickCost(0,expected.token.document,actionId)===0) return 0;
  return actionId ? api.queueActionTicks(expected.combatant, ticks, {actionId,...(fixed?{fixed:true}:{})}) : api.queueActionTicks(expected.combatant, ticks);
}
