import { firm, spelled, tokens } from "../src/jobs/facts.js";
import { firmness } from "../src/jobs/fit.js";
import { analyzePosting } from "../src/jobs/requirements.js";
import { vocabulary } from "../src/jobs/skills.js";

// The skills our own list doesn't know, in the words employers use for them: "triage", "GST", "month-end close". A phrase
// is a skill when several employers name it after "experience with", "knowledge of" and the like, and not only by chance.
// What a job in every six mentions ("leadership", "communication") can't tell one job from another and is left out:
//
//   {"phrase":"12 4 31 …"}   which jobs of the list ask for it, as steps from one to the next, each times three plus how firmly
//
// Someone's résumé names a few of them, and no address may say which. So the file is one for everybody.
const cue = /\b(?:experienced?(?: working)? (?:with|in|using|of)|knowledge (?:of|in)|understanding of|proficien(?:t|cy) (?:with|in)|familiar(?:ity)? with|expertise (?:in|with)|skill(?:s|ed)? (?:in|with|such as|including|like)|background in|fluen(?:t|cy) in|competen(?:t|cy) (?:in|with)|certified in|certifications? (?:in|such as|like)|trained in|tools (?:like|such as|including)|such as|including|e\.g\.,?|like|ability to|hands-on|strong|excellent|proven)\s+([^.;:\n]{2,160})/gi;
const around = new Set(("a an the and or of to in on with for as at by from our your their its this that these those any all other some similar related relevant various multiple including such like etc using use both either " +
  "strong excellent good great solid deep basic advanced proven prior previous general new high large more most own work working experience knowledge skills skill ability understanding years year plus preferred required " +
  "is are be will can must have has highly well very one two first best key within across between into through over about how what when who which not no").split(" "));
// These can still open a skill: "general ledger", "first aid", "high voltage", "new product introduction".
const opening = new Set(["general", "first", "high", "new", "key"]);
const employers = 4, longest = 3;
// How many of the employers who write it name it as a skill. A word seen everywhere needs a better case than a rare one.
const convincing = (named, by, share) => share <= .16 && named / by >= (share > .05 ? .45 : .3);

function* phrasesIn(line, starts) {
  const words = tokens(line);
  for (let from = 0; from < words.length; from++) if (!starts || starts.has(words[from].word)) for (let to = from; to < Math.min(words.length, from + longest) && (to === from || words[to].next); to++)
    yield { words, from, to, name:from === to ? words[from].word : words.slice(from, to + 1).map(token => token.word).join(" ") };
}

// Who names it. Most phrases have one employer, so they get no set of their own.
const add = (list, name, company) => {
  const by = list.get(name);
  if (by === undefined) list.set(name, company);
  else if (by instanceof Set) by.add(company);
  else if (by !== company) list.set(name, new Set([by, company]));
};
const count = by => by instanceof Set ? by.size : by === undefined ? 0 : 1;

export function minePhrases(jobs) {
  const stock = new Set(vocabulary.flat().map(spelled)), named = new Map(), names = new Map();
  // Employers repeat whole paragraphs across their openings. Each line is read once, for all of that employer's jobs that have it.
  // One employer at a time: a line keeps its whole posting in memory, and the collector may use only so much.
  const employer = Map.groupBy(jobs.keys(), n => jobs[n].company);
  function* linesOf(rows) {
    const lines = new Map();
    for (const n of rows) for (const line of new Set(analyzePosting(jobs[n]).text.split("\n"))) { const at = lines.get(line); if (at) at.push(n); else lines.set(line, [n]); }
    yield* lines;
  }
  for (const [company, rows] of employer) for (const [line] of linesOf(rows)) {
    const asked = new Map();
    for (const [, list] of line.matchAll(cue)) for (const part of list.split(/\b(?:and|or|to|with|for|in|of|while|that|which|as|on|from|within|across|using|through|by|at)\b|[–—]/i))
      for (const { words, from, to, name } of phrasesIn(part))
        if ((!around.has(words[from].word) || from < to && opening.has(words[from].word)) && !around.has(words[to].word) && /^\p{L}.|^\p{N}.*\s/u.test(name) && !stock.has(name)) asked.set(name, asked.get(name) || words.slice(from, to + 1).every(token => token.proper));
    for (const [name, proper] of asked) {
      add(named, name, company);
      if (proper) add(names, name, company);
    }
  }
  // "LiveKit" is a name. Two employers are enough to know it.
  const skills = new Map();
  for (const [name, by] of named) if (count(by) >= employers || count(names.get(name)) > 1) skills.set(name, { named:count(by), asking:[] });
  named.clear();
  names.clear();
  const starts = new Set([...skills.keys()].map(name => name.split(" ")[0]));
  for (const rows of employer.values()) for (const [line, at] of linesOf(rows)) {
    const here = new Map();
    for (const { words, from, to, name } of phrasesIn(line, starts)) if (skills.has(name) && here.get(name) !== 1.5) {
      const weight = firmness(line, words[from].start, words[to].end - words[from].start);
      if (weight && !(here.get(name) >= weight)) here.set(name, weight);
    }
    // The job and how firmly it asks in one number, so that sorting puts the firmest mention of each job last.
    for (const [name, weight] of here) { const { asking } = skills.get(name), how = firm.indexOf(weight); for (const n of at) asking.push(n * 3 + how); }
  }
  const found = {};
  for (const [name, { named, asking }] of skills) {
    const steps = asking.sort((a, b) => a - b).filter((step, i) => Math.floor(step / 3) !== Math.floor(asking[i + 1] / 3)), by = new Set(steps.map(step => jobs[Math.floor(step / 3)].company));
    if (!steps.length || !convincing(named, by.size, steps.length / jobs.length)) continue;
    let last = -1;
    found[name] = steps.map(step => { const n = Math.floor(step / 3), next = (n - last) * 3 + step % 3; last = n; return next; }).join(" ");
  }
  return found;
}
