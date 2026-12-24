import test from "node:test";
import assert from "node:assert/strict";
import { GRID_DEFAULTS, normalizeGridAppearance, gridAppearance, previewGridAppearance } from "../src/scene-grid-preferences.js";

const hooks = new Map();
globalThis.Hooks = { on: (key, fn) => hooks.set(key, fn), callAll() {} };
const { refreshGridAppearance } = await import("../src/scene-grid.js");

test("personal grid appearance is disabled by default, bounded and isolated by user", () => {
  assert.deepEqual(normalizeGridAppearance(), GRID_DEFAULTS);
  assert.deepEqual(normalizeGridAppearance(null), GRID_DEFAULTS);
  assert.deepEqual(normalizeGridAppearance({ enabled: "false", color: "bad", transparency: NaN }), GRID_DEFAULTS);
  assert.equal(normalizeGridAppearance({ transparency: -50 }).transparency, 0);
  assert.equal(normalizeGridAppearance({ transparency: 200 }).transparency, 100);
  const first = { getFlag: () => ({ enabled: true, color: "#123456", transparency: 25 }) };
  const second = { getFlag: () => undefined };
  assert.equal(gridAppearance(first).enabled, true);
  assert.equal(gridAppearance(second).enabled, false);
  previewGridAppearance({ enabled: true, color: "#ffffff" });
  assert.equal(gridAppearance(first).color, "#ffffff");
  previewGridAppearance(null);
  assert.equal(gridAppearance(first).color, "#123456");
});

test("only color and alpha on the local mesh change; disabling restores current scene values", () => {
  let saved;
  const calls = [];
  const mesh = { initialize: data => calls.push(data) };
  const grid = { color: "#abc123", alpha: 0.3, type: 1, size: 100, distance: 1, style: "dashed", thickness: 2 };
  globalThis.game = { user: { getFlag: () => saved } };
  globalThis.canvas = { ready: true, scene: { grid }, interface: { grid: { mesh } } };
  const original = JSON.stringify(grid);
  refreshGridAppearance();
  assert.deepEqual(calls, [], "disabled setting does not interfere with the native mesh");
  saved = { enabled: true, color: "#ff2200", transparency: 75 };
  refreshGridAppearance();
  assert.deepEqual(calls.at(-1), { color: "#ff2200", alpha: 0.25 });
  assert.equal(JSON.stringify(grid), original);
  saved.transparency = 100;
  refreshGridAppearance();
  assert.equal(calls.at(-1).alpha, 0);
  // Another GM can update the scene while the personal override is active.
  grid.color = "#aa33ff"; grid.alpha = 0.7;
  saved.enabled = false;
  refreshGridAppearance();
  assert.deepEqual(calls.at(-1), { color: "#aa33ff", alpha: 0.7 });
  const count = calls.length;
  refreshGridAppearance();
  assert.equal(calls.length, count);
  saved.enabled = true;
  previewGridAppearance({ enabled: false }); refreshGridAppearance();
  assert.equal(calls.length, count);
  previewGridAppearance(null); refreshGridAppearance();
  assert.equal(calls.at(-1).alpha, 0);
  hooks.get("canvasTearDown")();
  canvas.ready = false;
  refreshGridAppearance();
  delete globalThis.canvas; delete globalThis.game;
});
