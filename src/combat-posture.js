import { CATEGORIES } from "./actions/actions.js";

export function combatPosture(actor) {
  return actor?.statuses?.has("prone") ? 4 : actor?.statuses?.has("kneeling") ? 2 : 0;
}
export function assertPostureAction(actor, actionId) {
  if (combatPosture(actor) !== 4) return;
  if (CATEGORIES.find(row => row.id === "offensive").actions.some(action => action.id === actionId))
    throw new Error("Liegend sind keine offensiven Handlungen möglich.");
  if (actionId === "parry-maneuver") throw new Error("Liegend sind keine Manöver möglich.");
}
export function applyCombatPosture(actor, check) {
  if (!actor || !(check.kind === "combat" || check.combatContext)) return check;
  const posture = combatPosture(actor);
  if (posture === 4 && ["AT", "FK"].includes(check.mode)&&!check.maneuverEscape) throw new Error("Liegend sind keine offensiven Handlungen möglich.");
  if (posture === 4 && check.maneuver) throw new Error("Liegend sind keine Manöver möglich.");
  if (!posture || check._uqPosture) return check;
  return { ...check, _uqPosture: true, value: check.value - posture,
    penalties: [...check.penalties ?? [], ["Körperlage: " + (posture === 4 ? "Liegend" : "Kniend"), posture]] };
}
