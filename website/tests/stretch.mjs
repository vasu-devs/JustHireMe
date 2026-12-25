import assert from "node:assert/strict";
import { test } from "node:test";
import { stretch } from "../src/jobs/stretch.js";

// Frames are played by hand, sixty to the second.
function stage() {
  let next, now = 0;
  Object.assign(globalThis, { devicePixelRatio:1.25, requestAnimationFrame:run => { next = run; return 1; }, cancelAnimationFrame:() => { next = null; } });
  performance.now = () => now;
  return { frame() { now += 1000 / 60; const run = next; next = null; run?.(now); return !!run; }, get moving() { return !!next; } };
}
const nodes = count => Array.from({ length:count }, () => ({ style:{} })), wide = node => parseFloat(node.style.width) + (parseFloat(node.style.marginRight) || 0);
const row = (list, on, gone) => list.map(node => ({ node, width:node === gone ? -10 : node === on ? 540 : 185 }));

test("a row is full in every frame, even when someone changes their mind half way", () => {
  const play = stage(), cards = nodes(5), spring = stretch(10);
  spring.to(row(cards, cards[0]));
  assert.equal(play.moving, false, "nothing moves on arrival");
  for (const [on, frames] of [[4, 5], [1, 4], [3, 7], [0, 200]]) {
    spring.to(row(cards, cards[on]));
    for (let i = 0; i < frames && play.moving; i++) {
      play.frame();
      if (play.moving) assert.ok(Math.abs(cards.reduce((sum, card) => sum + wide(card) + 10, 0) - 1330) < .9);
    }
  }
  assert.equal(play.moving, false);
  assert.ok(cards.every(card => card.style.width === ""), "at rest the style sheet holds the widths");
});

test("the far edge of a card that opens stands still when the card before it closes", () => {
  const play = stage(), cards = nodes(5), spring = stretch(10), edge = at => cards.slice(0, at + 1).reduce((sum, card) => sum + wide(card) + 10, -10);
  spring.to(row(cards, cards[0]));
  spring.to(row(cards, cards[2]));
  for (let i = 0; i < 12; i++) { play.frame(); assert.ok(Math.abs(edge(2) - 930) < .9, "at " + edge(2)); }
});

test("a card that folds away leaves without a jump", () => {
  const play = stage(), cards = nodes(6), spring = stretch(10), here = cards.slice(0, 5);
  spring.to(row(here, cards[1]));
  spring.to(row(cards, cards[2], cards[1]));
  for (let i = 0; i < 25; i++) play.frame();
  const left = node => { let sum = 0; for (const card of cards) { if (card === node) return sum; sum += card.gone ? 0 : wide(card) + 10; } }, before = left(cards[3]);
  cards[1].gone = true;
  spring.to(row(cards.filter(card => !card.gone), cards[2]));
  play.frame();
  assert.ok(Math.abs(left(cards[3]) - before) < 2.5, before + " to " + left(cards[3]));
});
