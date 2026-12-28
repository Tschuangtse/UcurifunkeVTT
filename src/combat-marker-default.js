import { automationAuthority } from "./automation-queue.js";

export async function initializeCombatMarkerDefault() {
  if (!automationAuthority() || game.settings.get("ucurifunke", "combatMarkerDefaultApplied")) return;
  const saved = game.settings.get("core", "combatTrackerConfig");
  const config = saved.toObject?.() ?? structuredClone(saved);
  if (config.turnMarker?.enabled !== false) await game.settings.set("core", "combatTrackerConfig", {
    ...config, turnMarker: { ...config.turnMarker, enabled: false }
  });
  await game.settings.set("ucurifunke", "combatMarkerDefaultApplied", true);
}
Hooks.once("init", () => game.settings.register("ucurifunke", "combatMarkerDefaultApplied", {
  scope: "world", config: false, type: Boolean, default: false
}));
Hooks.once("ready", () => { void initializeCombatMarkerDefault().catch(error => console.error("Ucurifunke · Kampfmarker", error)); });
