export const FACING_DESIGNS = {
  yellow: { label: "Einfarbig: Gelb", color: "#ffe6a3" },
  cyan: { label: "Einfarbig: Cyan", color: "#27e5ee" },
  red: { label: "Einfarbig: Rot", color: "#eb4747" },
  white: { label: "Einfarbig: Weiß", color: "#ffffff" },
  black: { label: "Einfarbig: Schwarz", color: "#17131b", outline: "#f6eddc", outlineWidth: 0.5 },
  blue: { label: "Einfarbig: Blau", color: "#4389f5" },
  green: { label: "Einfarbig: Grün", color: "#44ce70" },
  marble: { label: "Marmor", color: "#e5e0d7", outline: "#6e5635", outlineWidth: 0.5, texture: "assets/themes/white-marble.webp" },
  stone: { label: "Stein", color: "#92958f", outlineWidth: 0.5, texture: "assets/facing/stone.svg" },
  wood: { label: "Holz", color: "#a97942", outline: "#3b2515", outlineWidth: 0.5, texture: "assets/themes/wood.webp" }
};
export const FACING_SCALES = [0.5, 0.75, 1, 1.25];
export function normalizeFacing(source = {}) {
  return {
    design: Object.hasOwn(FACING_DESIGNS, source?.design) ? source.design : "yellow",
    scale: FACING_SCALES.includes(Number(source?.scale)) ? Number(source.scale) : 1,
    distance: Number.isInteger(Number(source?.distance)) ? Math.max(-30, Math.min(30, Number(source.distance))) : 0
  };
}
let facingPreview;
export function facingPreferences(user = globalThis.game?.user) {
  return facingPreview ?? normalizeFacing(user?.getFlag?.("ucurifunke", "facingPreferences"));
}
export function previewFacing(value) {
  facingPreview = value == null ? undefined : normalizeFacing(value);
  globalThis.Hooks?.callAll?.("ucurifunkeFacingPreferences");
}
export function guiTabVisible(tab, user = globalThis.game?.user) {
  return user?.getFlag?.("ucurifunke", tab === "magic" ? "guiShowMagic" : "guiShowClerical") !== false;
}
export function rollSoundsEnabled() {
  return globalThis.game?.user?.getFlag?.("ucurifunke", "guiRollSounds")
    ?? globalThis.game?.settings?.get?.("ucurifunke", "rollSounds") ?? true;
}
export function retainTargetSelection(user = globalThis.game?.user) {
  return user?.getFlag?.('ucurifunke', 'retainTargetSelection') === true;
}
let actionDockPreview;
export function actionDockAlwaysVisible(user = globalThis.game?.user) {
  return actionDockPreview ?? user?.getFlag?.("ucurifunke", "alwaysShowActionDock") === true;
}
export function previewActionDock(value) {
  actionDockPreview = value == null ? undefined : value === true;
  globalThis.Hooks?.callAll?.("ucurifunkeActionDockPreferences");
}
