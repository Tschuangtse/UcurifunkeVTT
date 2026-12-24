export const GRID_DEFAULTS = { enabled: false, color: "#000000", transparency: 50 };
export function normalizeGridAppearance(source = {}) {
  const transparency = source?.transparency;
  return {
    enabled: source?.enabled === true,
    color: /^#[\da-f]{6}$/i.test(source?.color ?? "") ? source.color : GRID_DEFAULTS.color,
    transparency: transparency !== null && transparency !== "" && Number.isFinite(Number(transparency))
      ? Math.max(0, Math.min(100, Math.round(Number(transparency)))) : GRID_DEFAULTS.transparency
  };
}
let preview;
export function gridAppearance(user = globalThis.game?.user) {
  return preview ?? normalizeGridAppearance(user?.getFlag?.("ucurifunke", "gridAppearance"));
}
export function previewGridAppearance(value) {
  preview = value == null ? undefined : normalizeGridAppearance(value);
  globalThis.Hooks?.callAll?.("ucurifunkeGridAppearance");
}
