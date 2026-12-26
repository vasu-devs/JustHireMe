import { firmness } from "./fit.js";
import { skillDemand } from "./demand.js";
import { vocabulary } from "./skills.js";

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
