export const RANGE_FONT = "Ucurifunke Range";
export const RANGE_DEFAULTS = { enabled: false, color: "#000000", fontSize: 14, transparency: 50 };
const bounded = (value, fallback, min, max) => {
  if (value === null || value === "" || !Number.isFinite(Number(value))) return fallback;
  return Math.max(min, Math.min(max, Math.round(Number(value))));
};
export function normalizeRanges(source = {}) {
  return {
    enabled: source?.enabled === true,
    color: /^#[\da-f]{6}$/i.test(source?.color ?? "") ? source.color : RANGE_DEFAULTS.color,
    fontSize: bounded(source?.fontSize, 14, 8, 72),
    transparency: bounded(source?.transparency, 50, 0, 100)
  };
}
let preview;
export function rangePreferences(user = globalThis.game?.user) {
  return preview ?? normalizeRanges(user?.getFlag?.("ucurifunke", "rangePreferences"));
}
export function previewRanges(value) {
  preview = value == null ? undefined : normalizeRanges(value);
  globalThis.Hooks?.callAll?.("ucurifunkeRangePreferences");
}

// Printed rules pp. 65–66: a three-cell-wide forward strip, including the
// staggered strip shown for diagonals. Distance is counted in square-grid cells.
// Foundry's rotation 0 points south. Intermediate angles use the nearest eighth.
export function attackRangeCells(occupied, rotation = 0) {
  if (!occupied.length) return [];
  const angle = Math.round((Number(rotation) || 0) / 45) * Math.PI / 4;
  const dx = Math.round(-Math.sin(angle)), dy = Math.round(Math.cos(angle));
  const body = new Set(occupied.map(({ i, j }) => `${i},${j}`));
  const front = Math.max(...occupied.map(({ i, j }) => j * dx + i * dy));
  const cells = new Map();
  for (const origin of occupied) for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
    const distance = Math.max(Math.abs(x), Math.abs(y));
    if (!distance || x * dx + y * dy <= 0 || Math.abs(x * dy - y * dx) > 1) continue;
    const i = origin.i + y, j = origin.j + x, key = `${i},${j}`;
    if (j * dx + i * dy <= front || body.has(key) || (cells.get(key)?.distance ?? Infinity) <= distance) continue;
    cells.set(key, { i, j, distance, label: ["", "K", "M", "L"][distance] });
  }
  return [...cells.values()];
}
