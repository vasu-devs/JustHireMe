import { firmness } from "./fit.js";
import { merge, reasonFor } from "./gist.js";
import { bestFor, isStretch, shortList } from "./rows.js";
import { skillDemand } from "./demand.js";
import { vocabulary } from "./skills.js";

// Start with the same shortlist as For you. Show a sentence once, preferring
// an actual responsibility over a related tool or a skill used in context.
export function workExamples({ roles, passed }, place) {
  const { best } = bestFor(merge(roles), place);
  const examples = [];
  for (const role of shortList(best.filter(role => !passed?.has(role.id)))) {
    const reason = reasonFor(role.job.fit);
    if (reason) examples.push({ job:role.job, reason, stretch:isStretch(role) });
  }
  const order = ({ reason, stretch }) => (stretch ? 4 : 0) +
    (reason.duty != null ? (reason.activity ? 0 : 1) : reason.transfer ? 2 : 3);
  const seen = new Set(), connected = examples.some(({ reason }) => !reason.skill);
  return examples.sort((a, b) => order(a) - order(b)).filter(({ reason }) => {
    if (connected && reason.skill || seen.has(reason.line) || seen.has(reason.unit)) return false;
    seen.add(reason.line);
    seen.add(reason.unit);
    return true;
  });
}

export function markSentence(line) {
  return text => {
    const at = text.indexOf(line);
    if (at < 0) return [];
    return [{ text:text.slice(0, at) }, { text:line, skill:0 }, { text:text.slice(at + line.length) }].filter(piece => piece.text);
  };
}

// Where a résumé says what jobs ask for, so those words can be marked on it.
const letter = /[\p{L}\p{N}]/u;
const whole = (text, start, end) => !letter.test(text[start - 1] || "") && !letter.test(text[end] || "") && text[end] !== "#" && !text.startsWith("++", end);
function pattern(skill) {
  const name = skill.toLowerCase(), terms = vocabulary.find(terms => terms.some(term => term.toLowerCase() === name)) || [skill];
  return new RegExp(terms.toSorted((a, b) => b.length - a.length).map(term => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
}

// Reads a line as pieces: plain words, and words that name one of these skills (`skill` is its place in the list).
// "Go to market" is not the language, so the ranking's own judgement of each word is asked.
export function marker(skills) {
  const patterns = skills.map(pattern);
  return text => {
    const found = [];
    patterns.forEach((regex, skill) => {
      for (const { index:from, 0:words } of text.matchAll(regex)) {
        const to = from + words.length;
        if (whole(text, from, to) && firmness(text, from, words.length)) found.push({ from, to, skill });
      }
    });
    const pieces = [];
    let at = 0;
    for (const { from, to, skill } of found.sort((a, b) => a.from - b.from || b.to - a.to)) {
      if (from < at) continue;
      if (from > at) pieces.push({ text:text.slice(at, from) });
      pieces.push({ text:text.slice(from, to), skill });
      at = to;
    }
    if (pieces.length && at < text.length) pieces.push({ text:text.slice(at) });
    return pieces;
  };
}

const written = ["introduction", "experience", "projects", "education", "certificates", "awards", "skills"];

// The five skills on this résumé that the most jobs ask for, and the three it doesn't have.
export function wanted(profile, board) {
  const { groups, onProfile } = skillDemand({ ...board, live:true }), lines = written.flatMap(key => (profile[key] || "").split(/\n| · /));
  const asks = [], gaps = [];
  // Each one has to keep a mark of its own: "React Native" alone is no mark for React.
  const marked = skill => {
    const names = [...asks.map(ask => ask.skill), skill], seen = new Set(lines.flatMap(marker(names)).map(piece => piece.skill));
    return names.every((_, i) => seen.has(i));
  };
  for (const { skill, jobs } of groups) {
    const mine = onProfile.has(skill.toLowerCase()), list = mine ? asks : gaps;
    if (list.length < (mine ? 5 : 3) && (!mine || marked(skill))) list.push({ skill, jobs:jobs.length });
  }
  return { asks, gaps };
}
