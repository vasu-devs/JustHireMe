// The cards in a row share its width. Every card is pulled by a spring of the same strength, so what one gains the
// others give up: the row stays full, and a change of mind carries on from the speed it had.
const beat = .4, damp = .78, pull = (2 * Math.PI / beat) ** 2, drag = 2 * damp * Math.sqrt(pull);

export function stretch(gap) {
  let cards = new Map(), frame = 0, then = 0;
  const wear = (node, width) => { node.style.width = Math.max(0, width) + "px"; node.style.marginRight = width < 0 ? Math.max(-gap, width) + "px" : ""; };
  function tick(now) {
    for (let left = Math.min(32, now - then) / 1000; left > 0; left -= .002) for (const card of cards.values()) {
      const time = Math.min(.002, left);
      card.speed += (pull * (card.to - card.at) - drag * card.speed) * time;
      card.at += card.speed * time;
    }
    then = now;
    if ([...cards.values()].every(card => Math.abs(card.to - card.at) < .3 && Math.abs(card.speed) < 6)) return finish();
    // Edges fall on whole pixels of the screen, so one that stands still doesn't shimmer.
    const grid = devicePixelRatio || 1, snap = edge => Math.round(edge * grid) / grid;
    let edge = 0;
    for (const [node, card] of cards) { const from = snap(edge); edge += card.at + gap; wear(node, snap(edge) - from - gap); }
    frame = requestAnimationFrame(tick);
  }
  // At rest the style sheet holds the widths, so a row follows the window without any of this.
  function finish() {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const [node, card] of cards) {
      card.at = card.to;
      card.speed = 0;
      node.style.width = node.style.marginRight = "";
      if (card.lean) wear(node, card.to);
    }
  }
  // Every card in order, with the width it comes to. A card that leans has a width the style sheet doesn't know.
  function to(list, still) {
    const before = cards;
    let left = 0;
    // A card that folded away hands on the last of its width.
    for (const [node, card] of before) if (card.to < 0 && !list.some(item => item.node === node)) left += Math.max(0, card.at + gap);
    cards = new Map(list.map(({ node, width, lean }) => { const { at = width, speed = 0 } = before.get(node) || {}; return [node, { at, speed, to:width, lean }]; }));
    if (still) return finish();
    if (left) for (const card of cards.values()) if (card.at !== card.to) { card.at += left; break; }
    if (frame || [...cards.values()].every(card => card.at === card.to)) return;
    then = performance.now();
    frame = requestAnimationFrame(tick);
  }
  return { to, stop:() => cancelAnimationFrame(frame) };
}
