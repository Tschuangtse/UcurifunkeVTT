import test from "node:test";
import assert from "node:assert/strict";

const hooks = new Map();
globalThis.Hooks = { on: (name, fn) => hooks.set(name, fn), once() {} };
const { repairBodyPartVision } = await import("../src/bodypart-tokens.js");

test("body-part tokens and prototypes cannot enable their own sight, including explicit creation overrides", () => {
  const updates = [];
  const actor = { type: "bodypart", updateSource: data => updates.push(data) };
  hooks.get("preCreateActor")(actor);
  const token = { actor, sight: { enabled: false }, updateSource: data => updates.push(data) };
  hooks.get("preCreateToken")(token);
  assert.deepEqual(updates, [{ "prototypeToken.sight.enabled": false }, { "sight.enabled": false }]);
  const changes = { sight: { enabled: true, range: 25 }, rotation: 90 };
  hooks.get("preUpdateToken")(token, changes);
  assert.deepEqual(changes, { sight: { enabled: false, range: 25 }, rotation: 90 });
  const prototype = { prototypeToken: { sight: { enabled: true }, texture: { src: "wing.png" } } };
  hooks.get("preUpdateActor")(actor, prototype);
  assert.equal(prototype.prototypeToken.sight.enabled, false);
  assert.equal(prototype.prototypeToken.texture.src, "wing.png");
  const ordinary = { sight: { enabled: true } };
  hooks.get("preUpdateToken")({ actor: { type: "npc" } }, ordinary);
  assert.equal(ordinary.sight.enabled, true);
});

test("legacy vision repair affects only body parts, preserves main tokens, and is idempotent", async t => {
  const before = globalThis.game;
  t.after(() => { globalThis.game = before; });
  const gm = { id: "gm", isGM: true };
  globalThis.game = { user: gm, users: { activeGM: gm } };
  const updates = [];
  const actor = { type: "bodypart", prototypeToken: { sight: { enabled: true } },
    update: async patch => { updates.push(patch); actor.prototypeToken.sight.enabled = false; } };
  const main = { id: "main", actor: { type: "npc" }, sight: { enabled: true } };
  const part = { id: "part", actor, sight: { enabled: true } };
  const scene = { tokens: [main, part], updateEmbeddedDocuments: async (type, changes) => {
    assert.equal(type, "Token"); updates.push(changes); part.sight.enabled = false;
  } };
  await repairBodyPartVision({ actors: [actor], scenes: [scene] });
  assert.deepEqual(updates, [{ "prototypeToken.sight.enabled": false }, [{ _id: "part", "sight.enabled": false }]]);
  assert.equal(main.sight.enabled, true);
  await repairBodyPartVision({ actors: [actor], scenes: [scene] });
  assert.equal(updates.length, 2);
});
