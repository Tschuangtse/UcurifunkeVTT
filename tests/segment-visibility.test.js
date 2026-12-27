import test from "node:test";
import assert from "node:assert/strict";
import { segmentRevealUpdates, revealSegmentGroup } from "../src/segment-visibility.js";

function fixture() {
  const scene = { tokens: new Map() };
  const make = (id, flags = {}) => {
    const token = { id, hidden: true, parent: scene, getFlag: (_scope, key) => flags[key] };
    scene.tokens.set(id, token); return token;
  };
  const main = make("main", { segmentGroup: { id: "group", parts: [{ id: "wing" }, { id: "tail" }, { id: "missing" }, { id: "other" }] } });
  const wing = make("wing", { segment: { mainId: "main", groupId: "group" } });
  const tail = make("tail", { segment: { mainId: "main", groupId: "group" } });
  const other = make("other", { segment: { mainId: "another", groupId: "different" } });
  return { scene, main, wing, tail, other, make };
}
test("revealing any part reveals the main token and all attached parts, leaving other creatures untouched", () => {
  const { wing, main, tail, other } = fixture();
  wing.hidden = false;
  assert.deepEqual(segmentRevealUpdates(wing), [{ _id: "main", hidden: false }, { _id: "tail", hidden: false }]);
  main.hidden = false;
  assert.deepEqual(segmentRevealUpdates(main), [{ _id: "tail", hidden: false }]);
  tail.hidden = false;
  assert.deepEqual(segmentRevealUpdates(tail), []);
  assert.equal(other.hidden, true);
});
test("stale links, detached tokens and deleted main tokens never reveal unrelated tokens", () => {
  const { scene, wing, make } = fixture();
  const stale = make("stale", { segment: { mainId: "main", groupId: "old-group" } });
  assert.deepEqual(segmentRevealUpdates(stale), []);
  assert.deepEqual(segmentRevealUpdates(make("ordinary")), []);
  scene.tokens.delete("main");
  assert.deepEqual(segmentRevealUpdates(wing), []);
});
test("group reveal uses one batch with a recursion guard and does not rewrite visible members", async () => {
  const { scene, wing } = fixture();
  wing.hidden = false;
  const calls = [];
  scene.updateEmbeddedDocuments = async (...args) => calls.push(args);
  await revealSegmentGroup(wing);
  assert.deepEqual(calls, [["Token", [{ _id: "main", hidden: false }, { _id: "tail", hidden: false }], { uqSegmentVisibility: true }]]);
});

test("the actual visibility hook reveals the group once; hiding an individual token does not reveal it", async () => {
  const hooks = new Map(), previousGame = globalThis.game, previousHooks = globalThis.Hooks;
  globalThis.Hooks = { on: (key, fn) => { const entries = hooks.get(key) ?? []; entries.push(fn); hooks.set(key, entries); }, once() {} };
  const gm = { id: "gm", isGM: true };
  globalThis.game = { user: gm, users: { activeGM: gm } };
  try {
    await import("../src/segments.js");
    const { scene, main, wing, tail } = fixture();
    const handlers = hooks.get("updateToken"), calls = [];
    scene.updateEmbeddedDocuments = async (type, changes, options) => {
      calls.push(changes);
      for (const change of changes) {
        const token = scene.tokens.get(change._id); token.hidden = change.hidden;
        for (const handler of handlers) handler(token, { hidden: change.hidden }, options);
      }
    };
    wing.hidden = false;
    for (const handler of handlers) handler(wing, { hidden: false }, {});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(main.hidden, false); assert.equal(tail.hidden, false); assert.equal(calls.length, 1);
    tail.hidden = true;
    for (const handler of handlers) handler(tail, { hidden: true }, {});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(tail.hidden, true); assert.equal(calls.length, 1);
  } finally { globalThis.game = previousGame; globalThis.Hooks = previousHooks; }
});
