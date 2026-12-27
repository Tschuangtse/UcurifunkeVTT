import test from "node:test";
import assert from "node:assert/strict";

globalThis.Hooks = { on() {}, once() {} };
const { processAutomation, serializeAutomation } = await import("../src/automation-queue.js");
const { scheduleEffectMaintenance } = await import("../src/effects.js");
const put = (object, path, value) => {
  const keys = path.split("."), last = keys.pop();
  for (const key of keys) object = object[key] ??= {};
  object[last] = value;
};
const get = (object, path) => path.split(".").reduce((value, key) => value?.[key], object);

test("actual automation handlers apply, retry, replace, remove and expire paired energy effects", async () => {
  const user = { id: "gm", isGM: true, flags: {}, getFlag(_scope, key) { return get(this.flags, key); },
    async setFlag(_scope, key, value) { put(this.flags, key, value); } };
  const actor = { uuid: "Actor.held", name: "Held", type: "character", flags: {}, updates: 0,
    system: { energies: ["LE", "AE", "KE"].map(key => ({ key, value: 18, max: 30 })) },
    getFlag(_scope, key) { return this.flags[key]; }, async update(patch) {
      this.updates++;
      this.system.energies = patch["system.energies"];
      this.flags.temporaryEnergies = patch["flags.ucurifunke.temporaryEnergies"];
    } };
  const scene = { id: "scene", tokens: [] };
  const token = { id: "token", uuid: "Scene.scene.Token.token", documentName: "Token", parent: scene, actor, flags: {},
    getFlag(_scope, key) { return this.flags[key]; }, async setFlag(_scope, key, value) { this.flags[key] = value; } };
  scene.tokens.push(token);
  let serial = 0, clock = 0;
  const combat = { id: "combat", scene, active: true, getFlag: () => clock };
  const combats = []; combats.get = id => combats.find(c => c.id === id); combats.has = id => Boolean(combats.get(id));
  const template = { uuid: "Item.effect", documentName: "Item", type: "effect", name: "Temporäre Energie", system: { toObject: () => ({
    kind: "continuous", interval: 1, duration: 10, permanent: false, changes: ["LE", "AE", "KE"].map(key => ({ target: "temporary." + key, mode: "add", value: 10 })) }) } };
  globalThis.game = { user, users: Object.assign([user], { activeGM: user }), scenes: [scene], combats };
  globalThis.foundry = { utils: { randomID: () => "fx" + ++serial } };
  globalThis.fromUuid = async uuid => uuid === token.uuid ? token : template;
  let request = 0;
  const run = async (kind, payload, retryId) => {
    const id = retryId ?? String(++request).padStart(16, "0");
    await user.setFlag("ucurifunke", "automationRequests." + id, { kind, target: token.uuid, payload, status: "pending", at: request });
    await processAutomation();
    assert.equal(user.flags.automationRequests[id].status, "done");
    return id;
  };
  try {
    const first = await run("effectApply", { sourceUuid: template.uuid });
    assert.ok(actor.system.energies.every(row => row.value === 28 && row.max === 40));
    const count = actor.updates;
    await run("effectApply", { sourceUuid: template.uuid }, first);
    assert.equal(actor.updates, count, "retry cannot apply the bonus twice");
    actor.system.energies[0].value -= 6;
    await run("effectApply", { sourceUuid: template.uuid });
    assert.equal(token.flags.effects.length, 1, "nonstackable replacement keeps one effect");
    assert.equal(actor.system.energies[0].value, 22);
    await run("effectRemove", { id: token.flags.effects[0].id });
    assert.equal(actor.system.energies[0].value, 12);
    assert.ok(actor.system.energies.every(row => row.max === 30));
    combats.push(combat);
    await run("effectApply", { sourceUuid: template.uuid });
    clock = 10;
    scheduleEffectMaintenance(combat);
    await new Promise(resolve => setImmediate(resolve));
    await serializeAutomation(() => {});
    assert.deepEqual(token.flags.effects, []);
    assert.deepEqual(actor.flags.temporaryEnergies, []);
    assert.deepEqual(actor.system.energies, [{ key: "LE", max: 30, value: 12 }, { key: "AE", max: 30, value: 18 }, { key: "KE", max: 30, value: 18 }]);
  } finally { delete globalThis.game; delete globalThis.foundry; delete globalThis.fromUuid; }
});
