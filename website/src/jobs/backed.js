// Checks what a draft says against the person's own résumé: quotations have to be there, and so do the numbers.
// `plain`, `quoted` and `numbers` come from OpenJobs (src/agent.ts), Copyright (c) 2026 Tsenta, MIT License.
// The full notice is in public/LICENSE-openjobs.txt. Rewritten here without types.

// Compare words, not formatting: case, curly quotes, dashes, bullets and Markdown marks are ignored.
const plain = value => " " + value.normalize("NFKC").toLowerCase().replace(/\p{Cf}/gu, "")
  .replace(/[\u2018\u2019\u201b\u2032]/g, "'").replace(/[\u201c\u201d\u201f\u2033]/g, '"')
  .replace(/[\u2010-\u2015\u2212]/g, "-")
  .replace(/[*_`#>•·▪●◦]+/g, " ")
  .replace(/\s+/g, " ").trim() + " ";

// A quote must appear in the résumé as whole words. End punctuation on the quote is ignored.
export function quoted(resume, quote) {
  const text = plain(resume), needle = plain(quote).trim().replace(/[.,;:!?]+$/, "");
  if (!/[\p{L}\p{N}]/u.test(needle)) return false;
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1)) {
    const before = text[at - 1] ?? " ", after = text[at + needle.length] ?? " ";
    // "lead the migration" taken from "did not lead the migration" reverses its meaning.
    const negated = /\b(?:not|never|no|without|n't)\s*$/.test(text.slice(Math.max(0, at - 12), at));
    if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after) && !negated) return true;
  }
  return false;
}

const figures = value => [...value.normalize("NFKC").matchAll(/(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*%)?/g)]
  .map(match => match[0].replace(/[,\s]/g, ""));

// A one-line rewrite must preserve every occurrence, including percentage signs.
export const sameFigures = (original, reply) => figures(original).sort().join("|") === figures(reply).sort().join("|");

// For longer drafts, flag only new values. "30%" matches "30".
const numbers = value => new Set(figures(value).map(n => n.replace("%","")));

// The numbers and quotations in `text` that neither the résumé nor the question has.
export function unsupported(text, resume, known = "") {
  const own = numbers(resume + " " + known);
  return [...[...numbers(text)].filter(value => !own.has(value)),
    ...[...text.matchAll(/["\u201c]([^"\u201c\u201d]{12,200})["\u201d]/g)].map(match => match[1]).filter(quote => !quoted(resume + " " + known, quote)).map(quote => "“" + quote + "”")];
}
