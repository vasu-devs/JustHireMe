import { frugal, loadPhrases } from "./catalog.js";
import { vocabulary } from "./skills.js";

// The list knows our own skills. For anything else on a résumé there is one more file, the same for everyone (see
// server/phrases.js). It gets a few seconds, once: a list someone is already reading doesn't change its order because it came late.
const patience = 4000, stock = new Set(vocabulary.flat().map(name => name.toLowerCase()));
let held = {};

function ask(revision) {
  if (held.revision !== revision) {
    const mine = held = { revision };
    mine.file = loadPhrases(revision, AbortSignal.timeout?.(20000)).catch(() => { if (held === mine) held = {}; });
  }
  return held.file;
}

// Someone has just opened the résumé form.
export function prepare(revision) { if (revision && !frugal()) ask(revision); }

export function phrasesFor(revision, { graph, profile }) {
  const named = [...graph.nodes.filter(node => node.kind === "skill").map(node => node.label), ...(profile.priorities || "").split(",").map(name => name.trim()).filter(Boolean)];
  if (revision && !named.every(name => stock.has(name.toLowerCase()))) return Promise.race([ask(revision), new Promise(done => setTimeout(done, patience))]);
}
