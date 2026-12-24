import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync } from "node:fs";
import { brands } from "../src/jobs/brands.js";
import { employers, lettering, paint, seams, squares, wall } from "../src/jobs/companies.js";

const job = (company, title, more = {}) => ({ id:company + title + (more.location || ""), company, title, location:"London, UK", posted:"2026-12-20T00:00:00Z", ...more });

test("neighbours of one colour get a line between them, and nobody else does", () => {
  const boxes = [{ x:0, y:0, w:100, h:100 }, { x:100, y:0, w:100, h:100 }, { x:200, y:0, w:100, h:100 }, { x:0, y:100, w:100, h:50 }];
  assert.deepEqual(seams(["Stripe", "Stripe", "Figma", "Stripe"], boxes).map(({ left, top }) => [left, top]), [[false, false], [true, false], [false, false], [false, true]]);
  // Corners that only touch don't count.
  assert.deepEqual(seams(["Stripe", "Stripe"], [boxes[1], { x:0, y:100, w:100, h:50 }]).map(({ left, top }) => left || top), [false, false]);
});

test("one role in several places is one role", () => {
  const [stripe, figma] = employers([job("Stripe", "Account Executive"), job("Figma", "Designer"),
    job("Stripe", "Account  executive ", { location:"Paris, France", posted:"2026-12-23T00:00:00Z" }), job("Stripe", "Engineer")]);
  assert.equal(stripe.name, "Stripe");
  assert.deepEqual(stripe.roles.map(role => [role.title, role.openings.length]), [["Account Executive", 2], ["Engineer", 1]]);
  assert.equal(stripe.roles[0].posted, "2026-12-23T00:00:00Z", "the newest place gives the age");
  assert.equal(figma.roles.length, 1);
});

test("the wall counts roles, largest first, and the total agrees with the tiles", () => {
  const board = wall([job("A", "One"), job("B", "One"), job("B", "Two"), job("B", "Two", { location:"Rome" })], false);
  assert.deepEqual(board.companies.map(({ name, count }) => [name, count]), [["B", 2], ["A", 1]]);
  assert.equal(board.total, 3);
  assert.equal(board.fitting, false);
  assert.deepEqual(board.close, []);
});

test("a profile shows what fits, then what comes close, and never a job outside its limits", () => {
  const fit = (band, score) => ({ fit:{ band, score } });
  const rows = [job("A", "Fits", fit("direct", 4.5)), job("A", "Other", fit("related", .4)), job("B", "Near", fit("related", 2.2)),
    job("C", "Too far", fit("conflict", 1.4)), job("D", "Unrelated", fit("related", .2))];
  const board = wall(rows, true);
  assert.deepEqual([board.fitting, board.none, board.total], [true, false, 1]);
  assert.deepEqual(board.companies.map(({ name, count, roles }) => [name, count, roles.length]), [["A", 1, 2]]);
  assert.deepEqual(board.close.map(company => company.name), ["B"]);
  const near = wall(rows.slice(1), true);
  assert.deepEqual([near.none, near.companies.length, near.close.length, near.total], [true, 0, 1, 1]);
  const nobody = wall([job("C", "Too far", fit("conflict", 1.4))], true);
  assert.deepEqual([nobody.none, nobody.companies.length, nobody.close.length], [true, 1, 0], "everyone is better than an empty page");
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
