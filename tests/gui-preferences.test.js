import test from "node:test";
import assert from "node:assert/strict";
import { FACING_DESIGNS, normalizeFacing, facingPreferences, previewFacing, guiTabVisible, rollSoundsEnabled } from "../src/gui-preferences.js";

test("arrow preferences have safe compatible defaults and only allow the specified sizes and distances", () => {
  assert.deepEqual(normalizeFacing(), { design: "yellow", scale: 1, distance: 0 });
  for (const scale of [0.5, 0.75, 1, 1.25]) assert.equal(normalizeFacing({ scale }).scale, scale);
  assert.equal(Object.keys(FACING_DESIGNS).length, 10);
  assert.deepEqual(normalizeFacing({ design: "<invalid>", scale: 3, distance: NaN }), { design: "yellow", scale: 1, distance: 0 });
  assert.equal(normalizeFacing({ distance: -80 }).distance, -30);
  assert.equal(normalizeFacing({ distance: 80 }).distance, 30);
  assert.equal(normalizeFacing({ distance: 2.5 }).distance, 0);
});

test("arrow preview is local and temporary; saved preferences and tab visibility remain user-bound", () => {
  const first = { facingPreferences: { design: "wood", scale: 0.75, distance: -10 }, guiShowMagic: false };
  const second = { facingPreferences: { design: "blue", scale: 1.25, distance: 15 } };
  const user = source => ({ getFlag: (_scope, key) => source[key] });
  assert.equal(facingPreferences(user(first)).design, "wood");
  assert.equal(facingPreferences(user(second)).design, "blue");
  previewFacing({ design: "stone", scale: 0.5 });
  assert.equal(facingPreferences(user(first)).design, "stone");
  assert.equal(first.facingPreferences.design, "wood");
  previewFacing(null);
  assert.equal(facingPreferences(user(first)).design, "wood");
  assert.equal(guiTabVisible("magic", user(first)), false);
  assert.equal(guiTabVisible("magic", user(second)), true);
  assert.equal(guiTabVisible("clerical", user(first)), true);
});

test("sound preference migrates from the legacy browser value until this user explicitly chooses", t => {
  const before = globalThis.game;
  t.after(() => { globalThis.game = before; });
  let choice;
  globalThis.game = { user: { getFlag: () => choice }, settings: { get: () => false } };
  assert.equal(rollSoundsEnabled(), false);
  choice = true; assert.equal(rollSoundsEnabled(), true);
  choice = false; assert.equal(rollSoundsEnabled(), false);
});
