import test from "node:test";
import assert from "node:assert/strict";
import { viewedCombat, combatForToken } from "../src/combat-scene.js";
import { getSelection } from "../src/actions/combat.js";
import { setTimelineApp } from "../src/tick/state.js";
const hooks = new Map();
globalThis.Hooks = { on: (name, fn) => hooks.set(name, fn), once() {} };
const { initializeCombatMarkerDefault } = await import("../src/combat-marker-default.js");
const { refreshTimelineHover } = await import("../src/tick/timelineHover.js");
test("valid viewed encounter survives transient tracker rendering, but deleted encounters do not", () => {
  const combat = { id: "combat", started: true, active: false, scene: { id: "scene" }, combatants: [{ id: "participant", tokenId: "token", sceneId: "scene" }] };
  globalThis.game = { user: { isGM: false }, combat: null, combats: new Map([[combat.id, combat]]) };
  globalThis.ui = { combat: { viewed: combat } };
  try {
    assert.equal(viewedCombat(), combat);
    assert.equal(combatForToken({ parent: { id: "scene" } }, [combat]), combat);
    assert.equal(combatForToken({ parent: { id: "other" } }, [combat]), null);
    const selected = getSelection(game, { ready: true, scene: { id: "scene" }, tokens: { controlled: [{ id: "token", document: { isOwner: true, parent: { id: "scene" } } }] } });
    assert.equal(selected.combat, combat);
    game.combats.delete(combat.id);
    assert.equal(viewedCombat(), null);
  } finally { delete globalThis.game; delete globalThis.ui; }
});
test("marker migration disables the native marker once and preserves the option to re-enable it", async () => {
  const gm = { id: "gm", isGM: true }, writes = [];
  let migrated = false, config = { resource: "system.LE", skipDefeated: true, turnMarker: { enabled: true, animation: "spin", src: "custom.svg" } };
  globalThis.game = { user: gm, users: { activeGM: gm }, settings: {
    get: (scope) => scope === "core" ? config : migrated,
    set: async (scope, key, value) => { writes.push([scope, key, value]); if (scope === "core") config = value; else migrated = value; }
  } };
  try {
    await initializeCombatMarkerDefault();
    assert.equal(config.turnMarker.enabled, false);
    assert.equal(config.turnMarker.src, "custom.svg"); assert.equal(config.skipDefeated, true);
    config.turnMarker.enabled = true;
    await initializeCombatMarkerDefault();
    assert.equal(config.turnMarker.enabled, true); assert.equal(writes.length, 2);
  } finally { delete globalThis.game; }
});
test("hover highlights only the matching timeline card in the current scene and clears on exit or minimize", () => {
  const highlighted = new Set();
  const cards = ["one", "two"].map(id => ({ dataset: { combatantId: id }, classList: { toggle: (_class, enabled) => enabled ? highlighted.add(id) : highlighted.delete(id) } }));
  globalThis.game = { combat: { combatants: new Map([["one", { tokenId: "token", sceneId: "scene" }], ["two", { tokenId: "other", sceneId: "scene" }]]) } };
  globalThis.canvas = { scene: { id: "scene" } };
  const app = { rendered: true, minimized: false, element: { querySelectorAll: () => cards } };
  setTimelineApp(app);
  try {
    hooks.get("hoverToken")({ id: "token", isVisible: true, document: { parent: { id: "scene" } } }, true);
    assert.deepEqual([...highlighted], ["one"]);
    refreshTimelineHover(); assert.deepEqual([...highlighted], ["one"]);
    app.minimized = true; refreshTimelineHover(); assert.equal(highlighted.size, 0);
    app.minimized = false;
    hooks.get("hoverToken")({ id: "token", isVisible: true, document: { parent: { id: "otherScene" } } }, true);
    assert.equal(highlighted.size, 0);
    hooks.get("hoverToken")({}, false); assert.equal(highlighted.size, 0);
  } finally { setTimelineApp(null); delete globalThis.game; delete globalThis.canvas; }
});
