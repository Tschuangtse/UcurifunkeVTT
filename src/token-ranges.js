import { attackRangeCells, RANGE_FONT, rangePreferences } from "./token-range-data.js";
import { isBodyPartToken } from "./bodypart-tokens.js";

let overlay, frame, fontReady = false;
const clear = () => {
  if (overlay && !overlay.destroyed) overlay.destroy({ children: true });
  overlay = undefined;
};
export function refreshRanges() {
  const options = rangePreferences();
  const grid = globalThis.canvas?.grid;
  if (!canvas?.ready || grid?.type !== 1 || !canvas.tokens?.active || !options.enabled || options.transparency === 100) {
    clear(); return;
  }
  const cells = new Map();
  for (const token of canvas.tokens.controlled) {
    if (token.destroyed || token.isPreview || !token.isVisible || !token.isOwner
      || !["character", "npc", "retinue"].includes(token.actor?.type) || isBodyPartToken(token.document)) continue;
    const { width, height } = token.document.getSize();
    const start = grid.getOffset({ x: token.x + 0.01, y: token.y + 0.01 });
    const end = grid.getOffset({ x: token.x + width - 0.01, y: token.y + height - 0.01 });
    const occupied = [];
    for (let i = start.i; i <= end.i; i++) for (let j = start.j; j <= end.j; j++) occupied.push({ i, j });
    for (const cell of attackRangeCells(occupied, token.document.rotation)) {
      const key = `${cell.i},${cell.j}`;
      if ((cells.get(key)?.distance ?? Infinity) > cell.distance) cells.set(key, cell);
    }
  }
  if (!cells.size) { clear(); return; }
  if (!overlay || overlay.destroyed || overlay.parent !== canvas.interface) {
    clear();
    overlay = canvas.interface.addChild(new PIXI.Container());
    overlay.name = "ucurifunke-ranges";
    overlay.eventMode = "none";
    overlay.interactiveChildren = false;
    overlay.uqLabels = new Map();
  }
  overlay.alpha = 1 - options.transparency / 100;
  const styleKey = [options.color, options.fontSize, fontReady].join("|");
  for (const [key, label] of overlay.uqLabels) if (!cells.has(key)) {
    label.destroy(); overlay.uqLabels.delete(key);
  }
  for (const [key, cell] of cells) {
    let label = overlay.uqLabels.get(key);
    if (!label) {
      label = overlay.addChild(new PIXI.Text(cell.label));
      label.name = `range-${key}`;
      label.anchor.set(0.5);
      label.eventMode = "none";
      label.resolution = 2;
      overlay.uqLabels.set(key, label);
    }
    label.text = cell.label;
    if (label.uqStyleKey !== styleKey) {
      label.style = { fontFamily: fontReady ? RANGE_FONT : "Georgia", fontSize: options.fontSize, fill: options.color };
      label.uqStyleKey = styleKey;
    }
    const point = grid.getCenterPoint(cell);
    label.position.set(point.x, point.y);
  }
}
const schedule = () => {
  if (frame !== undefined) return;
  frame = requestAnimationFrame(() => { frame = undefined; refreshRanges(); });
};
for (const hook of ["controlToken", "refreshToken", "destroyToken", "canvasReady", "activateTokenLayer",
  "deactivateTokenLayer", "sightRefresh", "ucurifunkeRangePreferences"]) Hooks.on(hook, schedule);
Hooks.on("updateUser", user => { if (user.id === game.user.id) schedule(); });
Hooks.on("canvasTearDown", () => {
  if (frame !== undefined) cancelAnimationFrame(frame);
  frame = undefined; clear();
});
Hooks.once("ready", async () => {
  try {
    await document.fonts.load(`14px "${RANGE_FONT}"`);
    fontReady = document.fonts.check(`14px "${RANGE_FONT}"`);
    schedule();
  } catch (error) { console.warn("Ucurifunke · Reichweitenschrift", error); }
});
