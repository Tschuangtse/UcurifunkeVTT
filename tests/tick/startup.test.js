import test from "node:test";
import assert from "node:assert/strict";

const ready = [];
const hooks = new Map();
globalThis.Hooks = { on: (name, fn) => { const callbacks = hooks.get(name) ?? []; callbacks.push(fn); hooks.set(name, callbacks); }, once: (name, fn) => { if (name === "ready") ready.push(fn); } };
globalThis.foundry = { applications: { api: { ApplicationV2: class {
  rendered = false;
  async render() { this.rendered = true; }
}, HandlebarsApplicationMixin: base => base } } };
await import("../../src/tick/main.js");
const { getTimelineApp, setTimelineApp } = await import("../../src/tick/state.js");

test("player startup waits for the combat tracker to select its encounter before opening the timeline", async () => {
  const combat = { id: "fight", started: true, combatants: [], scene: { id: "scene", tokens: [] },
    getFlag: (_scope, key) => key === "events" ? [{ id: "event", name: "Ereignis", ticks: 0 }] : undefined };
  let selected = null, trackerRendered = false;
  globalThis.game = { user: { isGM: false }, combats: [combat], get combat() { return selected; } };
  globalThis.ui = { combat: { render: async options => {
    assert.equal(options.force, true);
    await Promise.resolve();
    selected = combat; trackerRendered = true;
  } } };
  try {
    await ready.at(-1)();
    assert.equal(trackerRendered, true);
    assert.equal(getTimelineApp().rendered, true);
  } finally { setTimelineApp(null); delete globalThis.game; delete globalThis.ui; }
});

test("startup without an encounter keeps the timeline closed", async () => {
  globalThis.game = { user: { isGM: false }, combats: [], combat: null };
  globalThis.ui = { combat: { render: async () => {} } };
  try {
    await ready.at(-1)();
    assert.equal(getTimelineApp().rendered, false);
  } finally { setTimelineApp(null); delete globalThis.game; delete globalThis.ui; }
});

test("an open timeline survives a temporarily missing combat and refreshes when the tracker returns", async () => {
  let renders = 0;
  const app = { rendered: true, render: async () => { renders++; }, fitToTimeline() {},
    close: () => assert.fail("A data refresh must not close the timeline") };
  globalThis.game = { user: { isGM: false }, combat: null, combats: [] };
  setTimelineApp(app);
  try {
    await hooks.get("updateToken").at(-1)();
    assert.equal(renders, 1);
    const combat = { combatants: [], scene: { tokens: [] }, getFlag: (_scope, key) => key === "events" ? [{ id: "event", ticks: 0 }] : undefined };
    game.combat = combat;
    await hooks.get("renderCombatTracker").at(-1)();
    assert.equal(renders, 2);
    app.rendered = false;
    await hooks.get("renderCombatTracker").at(-1)();
    assert.equal(renders, 2, "manual close is respected");
  } finally { setTimelineApp(null); delete globalThis.game; }
});
