import test from "node:test";
import assert from "node:assert/strict";
import { applyCombatPosture, assertPostureAction } from "../src/combat-posture.js";
import { dodgeCheck, evaluateCheck } from "../src/checks.js";
import { applyConditionEffects } from "../src/conditions.js";
import { dodgeFieldsFor } from "../src/combat-workflow.js";
const actor = (...statuses) => ({ statuses: new Set(statuses), system: { attributes: [], skills: [], derived: [{ key: "DEF", value: 10 }], reaction: 2, impairment: 0 } });
test("kneeling affects all combat rolls, lying penalizes defense and prohibits offense and maneuvers", () => {
  for (const mode of ["AT", "FK", "PA"]) assert.equal(applyCombatPosture(actor("kneeling"), { kind: "combat", mode, value: 14 }).value, 12);
  const lying = actor("prone", "kneeling");
  assert.equal(applyCombatPosture(lying, { kind: "combat", mode: "PA", value: 14 }).value, 10);
  for (const mode of ["AT", "FK"]) assert.throws(() => applyCombatPosture(lying, { kind: "combat", mode, value: 14 }));
  assert.throws(() => applyCombatPosture(lying, { kind: "combat", mode: "PA", maneuver: true, value: 14 }));
  for (const id of ["melee", "opportunity", "ranged", "approach", "retreat", "ram", "parry-maneuver"]) assert.throws(() => assertPostureAction(lying, id));
  for (const id of ["stand", "crawl", "dodge", "parry"]) assert.doesNotThrow(() => assertPostureAction(lying, id));
  assert.equal(applyCombatPosture(lying, { kind: "skill", value: 14 }).value, 14);
});
test("posture penalties are applied once through condition and roll paths; dodge manual and token posture do not stack", () => {
  for (const [status, penalty] of [["kneeling", 2], ["prone", 4]]) {
    const a = actor(status);
    const check = applyConditionEffects(a, { kind: "combat", mode: "PA", value: 14 });
    assert.equal(check.value, 14 - penalty);
    assert.equal(applyCombatPosture(a, check).value, check.value);
    const dodge = dodgeCheck(a, { posture: penalty, ticks: 10 });
    assert.equal(dodge.value, 12 - penalty - 4);
    assert.equal(applyConditionEffects(a, dodge).value, dodge.value);
    assert.match(dodgeFieldsFor(a), new RegExp(`value="${penalty}" selected`));
  }
});
test("parry responses require higher quality than the attack, including the zero-quality boundary", () => {
  for (const [attack, die, success] of [[0, 10, false], [0, 9, true], [5, 5, false], [5, 4, true], [0, 11, false]]) {
    const result = evaluateCheck({ kind: "combat", mode: "PA", value: 10, opposedQuality: attack }, [die]);
    assert.equal(result.quality, 10 - die); assert.equal(result.success, success);
  }
});
