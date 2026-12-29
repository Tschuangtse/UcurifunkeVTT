// Pure rules shared by the dock, sheets, timeline and authoritative queue.
export function lifeValue(actor) {
  if (!actor || actor.type === "object") return null;
  if (actor.type === "bodypart") return Number.isFinite(actor.system?.health?.value) ? actor.system.health.value : null;
  const data = actor.system ?? {};
  const saved = data.energies?.find(row => row.key === "LE");
  if (Number.isFinite(saved?.value)) return saved.value;
  const detail = data.companionDetails?.find(row => row.name === "LE")?.value?.match(/^(-?\d+)\s*\/\s*\d+$/);
  if (detail) return Number(detail[1]);
  const derived = data.derived?.find(row => row.key === "LE")?.value;
  return Number.isFinite(derived) ? derived : null;
}

export const isDefeated = combatant => Boolean(combatant?.isDefeated || combatant?.actor?.statuses?.has("dead")
  || lifeValue(combatant?.actor) != null && lifeValue(combatant.actor) <= 0);
export const isConcealed = combatant => Boolean(combatant?.hidden || combatant?.token?.hidden);
export function tickState(combatant) {
  const raw = combatant?.getFlag?.("ucurifunke", "data");
  let data;
  try { data = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { data = {}; }
  const pending = Object.values(combatant?.getFlag?.("ucurifunke", "pendingTicks") ?? {})
    .map(value => typeof value === "object" ? value?.ticks : value)
    .filter(value => Number.isSafeInteger(value) && value > 0).reduce((sum, value) => sum + value, 0);
  return { ticks: Number(data?.ticks) || 0, pending, complexAction: data?.complexAction ?? null,opportunityUsed:Boolean(data?.opportunityUsed) };
}
export function ownTurn(combatant, { allowComplex = false } = {}) {
  if (!combatant?.parent?.started || isDefeated(combatant) || isConcealed(combatant)) return false;
  const data = tickState(combatant);
  return data.ticks === 0 && data.pending === 0 && (allowComplex || !data.complexAction);
}
export function actionRuleError(combatant, action) {
  if (isDefeated(combatant)) return "Besiegte Akteure können keine Handlungen durchführen.";
  if (isConcealed(combatant)) return "Verborgene Akteure zuerst in die Zeitleiste einordnen.";
  const effects=combatant?.token?.getFlag?.('ucurifunke','effects')??[];
  const blocks=new Set(effects.flatMap(e=>e.blocks??[]));
  if(blocks.has('all')&&action?.id!=='allow-hit')return 'Durch ein Manöver festgehalten. Zuerst Befreiung oder Loslassen wählen.';
  if(blocks.has('defensive')&&['parry','parry-maneuver','dodge','intervene'].includes(action?.id))return 'Defensive Handlungen sind bis zum nächsten eigenen Zug nicht möglich.';
  if(blocks.has('movement')&&['stand','crawl','step','run','pull-back'].includes(action?.id))return 'Bewegung ist durch ein Manöver verhindert.';
  if(action?.id==='opportunity'&&tickState(combatant).opportunityUsed)return 'Nur ein Gelegenheitsangriff bis zum nächsten eigenen Zug möglich.';
  if (action?.kind === "action" && !ownTurn(combatant)) return tickState(combatant).complexAction
    ? "Zuerst die komplexe Handlung im eigenen Zug abschließen oder abbrechen."
    : "Aktionen sind nur im eigenen Zug bei 0 Ticks möglich.";
  return null;
}

export const reactionPenalty = ticks => Math.max(0, Math.floor((Number(ticks) || 0) / 10)) * 4;
