import test from "node:test";
import assert from "node:assert/strict";
import { temporaryEnergyPlan, syncTemporaryEnergies } from "../src/temporary-energies.js";
import { validateEffect } from "../src/effect-rules.js";
import { resourceChange } from "../src/resource-updates.js";

const change = (key, value) => ({ target: "temporary." + key, mode: "add", value });
const source = () => ({ energies: ["LE", "AE", "KE"].map(key => ({ key, value: 18, max: 30 })) });
const desired = value => ({ one: ["LE", "AE", "KE"].map(key => change(key, value)) });

test("temporary targets accept positive and negative integer points only in continuous effects", () => {
  const definition = { kind: "continuous", interval: 1, duration: 60, changes: [change("LE", -10)] };
  assert.equal(validateEffect(definition).changes[0].value, -10);
  for (const patch of [{ kind: "periodic" }, { changes: [change("LE", 1.5)] },
    { changes: [{ ...change("LE", 10), mode: "percent" }] }]) assert.throws(() => validateEffect({ ...definition, ...patch }));
});

test("all three energies gain or lose current and maximum together and undo exactly", () => {
  for (const amount of [-12, 0, 10]) {
    const data = source(), before = structuredClone(data);
    const applied = temporaryEnergyPlan("character", data, {}, desired(amount));
    for (const row of applied.energies) assert.deepEqual(row, { key: row.key, max: 30 + amount, value: 18 + amount });
    const removed = temporaryEnergyPlan("character", applied, applied.ledger, {});
    assert.deepEqual(removed.energies, before.energies);
    assert.deepEqual(removed.ledger, {});
    assert.deepEqual(data, before);
  }
});

test("removing bonuses preserves intervening damage, spending and healing rather than old snapshots", () => {
  for (const amount of [-10, 10]) for (const spent of [-5, 5]) {
    const applied = temporaryEnergyPlan("character", source(), {}, desired(amount));
    for (const row of applied.energies) row.value += spent;
    const removed = temporaryEnergyPlan("character", applied, applied.ledger, {});
    assert.ok(removed.energies.every(row => row.value === 18 + spent && row.max === 30));
  }
  const base = { type: "character", name: "Held", system: { ...source(), damage: [{ source: "Wunde", original: 12, remaining: 12 }] } };
  const applied = temporaryEnergyPlan(base.type, base.system, {}, desired(10));
  base.system.energies = applied.energies;
  const damage = resourceChange(base, "LE", -6, "Angriff");
  base.system.energies = damage["system.energies"];
  const removed = temporaryEnergyPlan(base.type, base.system, applied.ledger, {});
  assert.equal(removed.energies[0].value, 12);
  assert.deepEqual(damage["system.damage"].map(row => row.remaining), [12, 6]);
});

test("stacked effects can be removed independently in either order; saturation is bounded", () => {
  for (const first of ["one", "two"]) {
    const one = desired(10), both = { ...one, two: [change("LE", -4), change("AE", -4), change("KE", -4)] };
    const initial = temporaryEnergyPlan("npc", source(), {}, one);
    const applied = temporaryEnergyPlan("npc", initial, initial.ledger, both);
    assert.ok(applied.energies.every(row => row.value === 24 && row.max === 36));
    const remaining = { ...both }; delete remaining[first];
    const partial = temporaryEnergyPlan("npc", applied, applied.ledger, remaining);
    const removed = temporaryEnergyPlan("npc", partial, partial.ledger, {});
    assert.deepEqual(removed.energies, source().energies);
  }
  const applied = temporaryEnergyPlan("retinue", source(), {}, desired(-100));
  assert.deepEqual(applied.energies.map(row => [row.max, row.value]), [[0, -12], [0, 0], [0, 0]]);
  assert.deepEqual(temporaryEnergyPlan("retinue", applied, applied.ledger, {}).energies, source().energies);
  const part = temporaryEnergyPlan("bodypart", { health: { max: 20, value: 5 } }, {}, { one: [change("LE", -30)] });
  assert.deepEqual(part.health, { max: 1, value: 0 });
  assert.deepEqual(temporaryEnergyPlan("bodypart", part, part.ledger, {}).health, { max: 20, value: 5 });
});

test("mixed bonuses and reductions at zero do not create energy when removed in either order", () => {
  for (const key of ["AE", "KE"]) for (const first of ["one", "two"]) {
    const data = { energies: [{ key, value: 5, max: 20 }] };
    const one = { one: [change(key, 10)] }, both = { ...one, two: [change(key, -20)] };
    const initial = temporaryEnergyPlan("character", data, {}, one);
    const applied = temporaryEnergyPlan("character", initial, initial.ledger, both);
    assert.deepEqual(applied.energies.find(row => row.key === key), { key, value: 0, max: 10 });
    const desired = { ...both }; delete desired[first];
    const partial = temporaryEnergyPlan("character", applied, applied.ledger, desired);
    const removed = temporaryEnergyPlan("character", partial, partial.ledger, {});
    assert.deepEqual(removed.energies.find(row => row.key === key), { key, value: 5, max: 20 });
  }
});

test("persistent ledger reconciles linked tokens, reconnects and deleted effects exactly once", async () => {
  const actor = { uuid: "Actor.held", type: "character", system: source(), saved: [], updates: 0,
    getFlag() { return this.saved; }, async update(patch, options) {
      assert.equal(options.uqAutomation, true);
      this.system.energies = patch["system.energies"];
      this.saved = patch["flags.ucurifunke.temporaryEnergies"];
      assert.ok(Array.isArray(this.saved)); this.updates++;
    } };
  const scene = { id: "scene", tokens: [] };
  const token = (id, value) => ({ id, parent: scene, actor, effects: [{ id: "fx", kind: "continuous", changes: [change("LE", value)] }],
    getFlag() { return this.effects; } });
  const first = token("first", 10), second = token("second", 4);
  scene.tokens.push(first, second);
  const previous = globalThis.game;
  globalThis.game = { scenes: [scene] };
  try {
    await syncTemporaryEnergies(actor);
    assert.deepEqual(actor.system.energies[0], { key: "LE", value: 32, max: 44 });
    await syncTemporaryEnergies(actor);
    assert.equal(actor.updates, 1);
    actor.system.energies[0].value -= 7;
    actor.saved = JSON.parse(JSON.stringify(actor.saved)); // persisted/reloaded state
    first.effects = [];
    await syncTemporaryEnergies(actor);
    assert.deepEqual(actor.system.energies[0], { key: "LE", value: 15, max: 34 });
    scene.tokens.pop(); // deleting a token also removes its resource effect
    await syncTemporaryEnergies(actor);
    assert.deepEqual(actor.system.energies[0], { key: "LE", value: 11, max: 30 });
    await syncTemporaryEnergies(actor);
    assert.equal(actor.updates, 3);
    assert.deepEqual(actor.saved, []);
  } finally { globalThis.game = previous; }
});
