import test from "node:test";
import assert from "node:assert/strict";

const hooks = new Map();
globalThis.Hooks = { on: (name, fn) => hooks.set(name, fn), once() {} };
class Graphics {
  destroy() { this.destroyed = true; }
  scale = { set: value => { this.scaling = value; } };
  position = { set: (x, y) => { this.x = x; this.y = y; } };
  clear() { return this; } lineStyle() { return this; } beginFill() { return this; }
  drawPolygon() { return this; } endFill() { return this; }
}
globalThis.PIXI = { Graphics };
const { refreshFacing } = await import("../src/token-facing.js");

test("manual facing leaves the portrait static, follows cones and never writes token data", () => {
  const token = { mesh: { angle: 90 }, children: [],
    document: { rotation: 90, getSize: () => ({ width: 100, height: 200 }) },
    addChild(child) { this.children.push(child); return child; } };
  refreshFacing(token);
  assert.equal(token.mesh.angle, 0);
  const arrow = token.children[0];
  assert.ok(arrow.x < 0); assert.equal(arrow.y, 100);
  assert.equal(arrow.rotation, Math.PI / 2);
  token.document.rotation = 0;
  refreshFacing(token);
  assert.equal(arrow.x, 50); assert.ok(arrow.y > 200);
  assert.equal(token.children.length, 1);
  const movement = { autoRotate: true, showRuler: true };
  hooks.get("preMoveToken")(token.document, movement);
  assert.equal(movement.autoRotate, false);
  assert.equal(movement.showRuler, true);
  assert.equal(token.document.rotation, 0);
});

test("the facing marker follows a constant-radius circle for every angle, token aspect ratio and distance offset", () => {
  const previous = globalThis.game;
  try {
    for (const [width, height] of [[100, 100], [100, 200], [200, 100]]) {
      for (const offset of [-30, -12, 0, 30]) {
        globalThis.game = { user: { getFlag: () => ({ distance: offset }) } };
        const token = { mesh: {}, children: [], document: { rotation: 0, getSize: () => ({ width, height }) },
          addChild(child) { this.children.push(child); return child; } };
        const expected = Math.max(width, height) / 2 + 10 + offset;
        for (let angle = 0; angle < 360; angle += 15) {
          token.document.rotation = angle;
          refreshFacing(token);
          const arrow = token.children[0];
          assert.ok(Math.abs(Math.hypot(arrow.x - width / 2, arrow.y - height / 2) - expected) < 1e-8);
          assert.equal(token.mesh.angle, 0);
        }
      }
    }
  } finally { globalThis.game = previous; }
});

test("body parts never receive a facing arrow and an existing arrow is removed when attached", () => {
  const token = { mesh: { angle: 90 }, children: [],
    document: { actor: { type: "bodypart" } },
    addChild() { throw new Error("Body parts must not create an arrow"); } };
  refreshFacing(token);
  assert.equal(token.mesh.angle, 0);
  const oldArrow = new Graphics(); oldArrow.name = "ucurifunke-facing";
  token.children.push(oldArrow);
  token.document = { actor: { type: "npc" }, getFlag: () => ({ mainId: "main" }) };
  refreshFacing(token);
  assert.equal(oldArrow.destroyed, true);
});
