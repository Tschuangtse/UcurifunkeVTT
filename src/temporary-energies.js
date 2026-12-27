import { energyRows } from "./energy.js";

export const isTemporaryEnergy = target => /^temporary\.(LE|AE|KE)$/.test(target);

// Store the actual applied deltas, not an old snapshot of the whole resource.
// Undoing one effect therefore preserves intervening damage, spending and healing.
export function temporaryEnergyPlan(type, system, previous = {}, desired = {}) {
  let ledger = structuredClone(previous);
  const energies = type === "bodypart" ? [{ ...system.health, key: "LE" }] : energyRows(system, { includeEmpty: true });
  const shift = (key, maxDelta, valueDelta = maxDelta) => {
    const row = energies.find(row => row.key === key);
    if (!row) throw new Error(`Dieser Akteur verfügt nicht über ${key}.`);
    const before = { ...row };
    row.max = Math.max(type === "bodypart" ? 1 : 0, row.max + maxDelta);
    row.value = Math.min(row.max, Math.max(type === "bodypart" || key !== "LE" ? 0 : -1000000, row.value + valueDelta));
    return { key, maxDelta: row.max - before.max, valueDelta: row.value - before.value };
  };
  const unchanged = Object.keys(previous).length === Object.keys(desired).length && Object.keys(previous).every(id => Object.hasOwn(desired, id));
  const order = [...Object.keys(previous).filter(id => Object.hasOwn(desired, id)), ...Object.keys(desired).filter(id => !Object.hasOwn(previous, id))];
  if (!unchanged) {
    // Unwind in reverse application order and rebuild the surviving effects.
    // Otherwise an intermediate AE/KE floor could swallow part of an undo when
    // positive and negative effects are removed in a different order.
    for (const entry of Object.values(ledger).reverse()) for (const delta of entry) shift(delta.key, -delta.maxDelta, -delta.valueDelta);
    ledger = {};
  }
  for (const id of unchanged ? [] : order) {
    const changes = desired[id];
    ledger[id] = [...new Set(changes.map(change => change.target.slice(10)))].map(key => {
      const amount = changes.filter(change => change.target === "temporary." + key).reduce((sum, change) => sum + change.value, 0);
      const current = energies.find(row => row.key === key);
      if (!current) throw new Error(`Dieser Akteur verfügt nicht über ${key}.`);
      // Maximum and current share the same delta, limited by the minimum maximum.
      return shift(key, Math.max(type === "bodypart" ? 1 : 0, current.max + amount) - current.max);
    });
  }
  return { ledger, ...(type === "bodypart" ? { health: { value: energies[0].value, max: energies[0].max } } : { energies }) };
}

export async function syncTemporaryEnergies(actor) {
  if (!actor || actor.type === "object" || actor.isToken && !actor.token?.parent?.tokens?.has(actor.token.id)) return;
  const desired = {};
  for (const scene of globalThis.game?.scenes ?? []) for (const token of scene.tokens) {
    if (token.actor?.uuid !== actor.uuid) continue;
    for (const effect of token.getFlag("ucurifunke", "effects") ?? []) {
      const changes = effect.kind === "continuous" ? effect.changes.filter(change => isTemporaryEnergy(change.target)) : [];
      if (changes.length) desired[`${token.parent.id}_${token.id}_${effect.id}`] = changes;
    }
  }
  const saved = actor.getFlag("ucurifunke", "temporaryEnergies") ?? [];
  const previous = Object.fromEntries(saved.map(entry => [entry.id, entry.deltas]));
  if (Object.keys(previous).length === Object.keys(desired).length && Object.keys(previous).every(id => Object.hasOwn(desired, id))) return;
  const plan = temporaryEnergyPlan(actor.type, actor.system, previous, desired);
  // An array is replaced atomically by Foundry; a nested flag object would merge
  // removed IDs back in and could cause a second undo after reconnecting.
  await actor.update({ "flags.ucurifunke.temporaryEnergies": Object.entries(plan.ledger).map(([id, deltas]) => ({ id, deltas })),
    ...(plan.health ? { "system.health": plan.health } : { "system.energies": plan.energies }) }, { uqAutomation: true });
}
