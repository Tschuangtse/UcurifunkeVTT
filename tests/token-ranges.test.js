import test from "node:test";
import assert from "node:assert/strict";
import { attackRangeCells, normalizeRanges, rangePreferences, previewRanges, RANGE_DEFAULTS } from "../src/token-range-data.js";

test("cardinal range cells follow the three-wide direct view and K/M/L distances", () => {
  const cells = attackRangeCells([{ i: 4, j: 4 }], 180);
  assert.equal(cells.length, 9);
  for (const cell of cells) {
    assert.ok(cell.j >= 3 && cell.j <= 5);
    assert.equal(cell.distance, 4 - cell.i);
    assert.equal(cell.label, ["", "K", "M", "L"][cell.distance]);
  }
});

test("diagonal range cells match the printed northeast visibility diagram", () => {
  const cells = attackRangeCells([{ i: 4, j: 4 }], 225);
  const keys = label => cells.filter(c => c.label === label).map(c => `${c.i},${c.j}`).sort();
  assert.deepEqual(keys("K"), ["3,4", "3,5", "4,5"]);
  assert.deepEqual(keys("M"), ["2,5", "2,6", "3,6"]);
  assert.deepEqual(keys("L"), ["1,6", "1,7", "2,7"]);
  // A rotated rectangle would put letters in different cells: use the raster.
  assert.equal(cells.some(c => c.i === 2 && c.j === 4), false);
});

test("all eight facings have exactly three cells in each distance and no rear/own cells", () => {
  for (let rotation = 0; rotation < 360; rotation += 45) {
    const cells = attackRangeCells([{ i: 0, j: 0 }], rotation);
    assert.equal(cells.length, 9);
    for (const label of ["K", "M", "L"]) assert.equal(cells.filter(c => c.label === label).length, 3);
    assert.equal(cells.some(c => c.i === 0 && c.j === 0), false);
    assert.deepEqual(attackRangeCells([{ i: 0, j: 0 }], rotation + 360), cells);
  }
  assert.deepEqual(attackRangeCells([{ i: 0, j: 0 }], 20), attackRangeCells([{ i: 0, j: 0 }], 0));
});

test("larger footprints start at the front edge, omit occupied cells and deduplicate", () => {
  const body = [{ i: 0, j: 0 }, { i: 0, j: 1 }, { i: 1, j: 0 }, { i: 1, j: 1 }];
  const cells = attackRangeCells(body, 0);
  assert.equal(cells.length, 12);
  assert.equal(new Set(cells.map(c => `${c.i},${c.j}`)).size, cells.length);
  for (const cell of cells) {
    assert.ok(cell.i > 1);
    assert.equal(cell.distance, cell.i - 1);
  }
  assert.deepEqual(attackRangeCells([], 0), []);
});

test("range preferences are opt-in, finite, bounded, and user-specific; preview does not persist", () => {
  assert.deepEqual(normalizeRanges(), RANGE_DEFAULTS);
  assert.deepEqual(normalizeRanges(null), RANGE_DEFAULTS);
  assert.deepEqual(normalizeRanges({ enabled: "false", color: "bad", fontSize: "", transparency: NaN }), RANGE_DEFAULTS);
  assert.equal(normalizeRanges({ fontSize: 200, transparency: -50 }).fontSize, 72);
  assert.equal(normalizeRanges({ fontSize: 200, transparency: -50 }).transparency, 0);
  assert.equal(normalizeRanges({ fontSize: -2, transparency: 200 }).fontSize, 8);
  const first = { getFlag: () => ({ enabled: true, color: "#123456", fontSize: 24, transparency: 25 }) };
  const second = { getFlag: () => undefined };
  assert.equal(rangePreferences(first).enabled, true);
  assert.equal(rangePreferences(second).enabled, false);
  previewRanges({ enabled: true, color: "#ffffff" });
  assert.equal(rangePreferences(first).color, "#ffffff");
  previewRanges(null);
  assert.equal(rangePreferences(first).color, "#123456");
  assert.equal(rangePreferences(second).color, "#000000");
});
