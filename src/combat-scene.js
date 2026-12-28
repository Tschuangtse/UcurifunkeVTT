// V14's native Token HUD can create scene-less encounters. Recover their
// scene from the participants instead of depending on the GM's viewed canvas.
export function viewedCombat(context = globalThis.game) {
  if (context?.combat) return context.combat;
  // game.combat falls back to active encounters while the tracker is rendering,
  // even though its selected encounter is still valid. Keep bookings attached
  // to that selection rather than treating a UI render as ending the fight.
  if (context !== globalThis.game) return null;
  const selected = globalThis.ui?.combat?.viewed;
  return selected && (!context?.combats?.has || context.combats.has(selected.id)) ? selected : null;
}
export function encounterSceneId(combat) {
  if (combat?.scene?.id) return combat.scene.id;
  const ids = new Set([...(combat?.combatants ?? [])].map(entry => entry.sceneId ?? entry.token?.parent?.id).filter(Boolean));
  return ids.size === 1 ? [...ids][0] : null;
}

export function combatForToken(token, combats = globalThis.game?.combats ?? []) {
  const active = [...combats].filter(combat => combat.active && encounterSceneId(combat) === token?.parent?.id)
    .sort((a,b) => Number(b.started) - Number(a.started) || a.id.localeCompare(b.id))[0] ?? null;
  if (active) return active;
  const selected = viewedCombat();
  return selected?.started && encounterSceneId(selected) === token?.parent?.id ? selected : null;
}

export function tokensForCombat(combat) {
  return combat?.scene?.tokens ?? globalThis.game?.scenes?.get?.(encounterSceneId(combat))?.tokens ?? [];
}
