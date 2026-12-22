import test from "node:test";
import assert from "node:assert/strict";

const hooks = new Map();
globalThis.Hooks = { on: (name, fn) => hooks.set(name, fn) };
class Graphics {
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
