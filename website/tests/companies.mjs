import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync } from "node:fs";
import { brands } from "../src/jobs/brands.js";
import { lettering, paint, seams, squares } from "../src/jobs/companies.js";

test("neighbours of one colour get a line between them, and nobody else does", () => {
  const boxes = [{ x:0, y:0, w:100, h:100 }, { x:100, y:0, w:100, h:100 }, { x:200, y:0, w:100, h:100 }, { x:0, y:100, w:100, h:50 }];
  assert.deepEqual(seams(["Stripe", "Stripe", "Figma", "Stripe"], boxes).map(({ left, top }) => [left, top]), [[false, false], [true, false], [false, false], [false, true]]);
  // Corners that only touch don't count.
  assert.deepEqual(seams(["Stripe", "Stripe"], [boxes[1], { x:0, y:100, w:100, h:50 }]).map(({ left, top }) => left || top), [false, false]);
});

test("tiles fill the wall exactly, without overlaps or slivers", () => {
  const weights = Array.from({ length:64 }, (_, i) => 170 - i * 2.2), boxes = squares(weights, 1948, 932);
  assert.equal(boxes.length, 64);
  assert.ok(Math.abs(boxes.reduce((sum, box) => sum + box.w * box.h, 0) - 1948 * 932) < 1);
  boxes.forEach((a, i) => {
    assert.ok(a.x >= -.01 && a.y >= -.01 && a.x + a.w <= 1948.01 && a.y + a.h <= 932.01);
    assert.ok(Math.max(a.w / a.h, a.h / a.w) < 2.6, "tile " + i + " is a sliver");
    for (const b of boxes.slice(i + 1)) assert.ok(a.x + a.w <= b.x + .01 || b.x + b.w <= a.x + .01 || a.y + a.h <= b.y + .01 || b.y + b.h <= a.y + .01);
  });
  assert.deepEqual(squares([], 100, 100), []);
  assert.equal(squares([1], 100, 50).length, 1);
});

test("lettering fits its tile and long names take two lines", () => {
  const measure = text => text.length * 40;
  assert.deepEqual(lettering("Okta", measure, 300, 200).lines, ["Okta"]);
  const long = lettering("Northwestern Medicine", measure, 160, 240);
  assert.deepEqual(long.lines, ["Northwestern", "Medicine"]);
  assert.ok(measure("Northwestern") * long.size / 100 <= 160);
});

const light = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
test("every employer’s name can be read on its colour, and the colour never changes", () => {
  for (const name of [...Object.keys(brands), "Somewhere New", "Agoda", "Ünïcode GmbH", "X"]) {
    const { back, text } = paint(name), [low, high] = [light(back), light(text)].sort((a, b) => a - b);
    assert.ok((high + .05) / (low + .05) >= 4.5, name + " " + back + " " + text);
    assert.deepEqual(paint(" " + name.toUpperCase() + " "), { back, text });
  }
  assert.ok(readdirSync(new URL("../src/jobs/employers", import.meta.url)).filter(file => file.endsWith(".webp")).length > 250);
});
