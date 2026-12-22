import test from "node:test";
import assert from "node:assert/strict";

const hooks = new Map();
globalThis.Hooks = { on: (key, fn) => hooks.set(key, fn), once() {} };
class Container {
  children = [];
  addChild(child) { child.parent = this; this.children.push(child); return child; }
  destroy() { this.destroyed = true; if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); }
}
class Text extends Container {
  constructor(text) { super(); this.text = text; }
  anchor = { set() {} };
  position = { set: (x, y) => { this.x = x; this.y = y; } };
}
globalThis.PIXI = { Container, Text };
const { refreshRanges } = await import("../src/token-ranges.js");
const token = (x = 0, type = "character") => ({ x, y: 0, isOwner: true, isVisible: true, actor: { type },
  document: { rotation: 0, getSize: () => ({ width: 100, height: 100 }) } });
test("overlay is local, deduplicates selected-token cells and excludes hidden, unowned and non-acting tokens", () => {
  const first = token();
  const hidden = { ...token(1000), isVisible: false };
  const unowned = { ...token(2000), isOwner: false };
  const attached = { ...token(3000), document: { getFlag: () => ({ mainId: "parent" }) } };
  globalThis.game = { user: { getFlag: () => ({ enabled: true }) } };
  globalThis.canvas = { ready: true, interface: new Container(), tokens: { active: true,
    controlled: [first, token(), hidden, unowned, token(4000, "object"), token(5000, "bodypart"), attached] },
    grid: { type: 1, getOffset: ({ x, y }) => ({ i: Math.floor(y / 100), j: Math.floor(x / 100) }),
      getCenterPoint: ({ i, j }) => ({ x: j * 100 + 50, y: i * 100 + 50 }) } };
  const before = JSON.stringify(first);
  refreshRanges();
  const overlay = canvas.interface.children[0];
  assert.equal(overlay.children.length, 9);
  assert.equal(overlay.alpha, 0.5);
  assert.equal(overlay.eventMode, "none");
  assert.equal(overlay.interactiveChildren, false);
  assert.equal(JSON.stringify(first), before, "display never updates token or actor data");
  assert.ok(overlay.children.every(c => c.x >= -50 && c.x <= 150));
  canvas.tokens.controlled = [];
  refreshRanges();
  assert.equal(overlay.destroyed, true);
  assert.equal(canvas.interface.children.length, 0);
  canvas.tokens.controlled = [first];
  refreshRanges();
  canvas.grid.type = 2;
  refreshRanges();
  assert.equal(canvas.interface.children.length, 0, "square-grid rules are not silently applied to hexes");
  canvas.grid.type = 1;
  refreshRanges();
  hooks.get("canvasTearDown")();
  assert.equal(canvas.interface.children.length, 0);
  delete globalThis.game; delete globalThis.canvas;
});
