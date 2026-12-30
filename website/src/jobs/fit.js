import { analyzePosting, hurdles } from "./requirements.js";
import { headingParts, readEntries } from "./entries.js";
import { compareIntent, postingFacts, roleTerms, searchIntent } from "./intent.js";
import { careerFit, chanceOf, creditFor } from "./chance.js";
import { jobsNaming, recall } from "./facts.js";
import { dutiesOf, workMatcher } from "./work.js";
import { specialtyOf } from "./specialty.js";
import { kindOf } from "./kinds.js";
import { implied, spellings, standard, vocabulary } from "./skills.js";
export { locationMatches } from "./intent.js";

// The longest spelling first, so "ReactJS" isn't read as "React". Where a word ends is checked apart from
// the search: several hundred patterns that know every alphabet take seconds to prepare.
function pattern(terms) {
  return new RegExp(terms.slice().sort((a, b) => b.length - a.length).map(term => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
}
const letter = /[\p{L}\p{N}]/u;
// "C" is not in "C++", and "R" is not in "R&D".
const whole = (text, start, end) => !(start && letter.test(text[start - 1])) && !(end < text.length && (text[end] === "#" || letter.test(text[end]) || text.startsWith("++", end)));

// Tools named after everyday words. "Everyone can excel", "the REACT team" and
// "go to market" are not skills; "Excel", "in React" and "Python, Go" are.
const everyday = /^(?:react|excel|spark|swift|rust|angular|go|r|c|express|unity|spring|ruby|sketch|word|access|notion|linear|slack|teams|segment|julia|dart|chef|make|outlook|pages|numbers|flask|looker|snowflake)$/i;
const naming = /(?:\b(?:us(?:e|ed|es|ing)|with|in|via|of|like|as|microsoft|ms|google|advanced|leverag(?:e|ed|ing)|adopted|migrated to|switched to|implemented|chose|learned|learnt|know|knows)\s+|[,/(:•|]\s*)$/i;
function isTool(found, before, after) {
  if (!everyday.test(found)) return true;
  const named = naming.test(before), ends = /^\s*(?:[,/|)]|\n|$)/.test(after);
  const role = /^\s+(?:developers?|engineers?|native|js|programming|language|scripts?|services?|code|hooks|components?)\b/i.test(after);
  // "MONOPOLY GO", "Go/No-Go" and "Growth: Go beyond the brief" are not the language either.
  if (/^go$/i.test(found) && (found === "GO" && /\p{Lu}\p{L}{2,}\s+$/u.test(before) || /^\s*\/\s*no\b/i.test(after) ||
    /(?:^|[:•|–—-]\s*|\n\s*)$/.test(before) && !role && /^\s+(?!(?:and|or|is|with|experience|knowledge|proficiency|skills|required|preferred)\b)\p{Ll}/u.test(after))) return false;
  if (/^(?:go|r|c)$/i.test(found)) return /^\p{Lu}/u.test(found) && !/^(?:[-&'’.](?=\p{L})|\s+to\b)/u.test(after) &&
    !/(?:\b(?:series|vitamin|class|grade|schedule|tier|section|appendix|type)\s+|[&-])$/i.test(before) &&
    (named || role || ends || /^\s+(?:and|or)\s+\p{Lu}/u.test(after) || /\p{Lu}[\w+#.]*,?\s+(?:and|or)\s+$/u.test(before));
  if (named || role) return true;
  if (/^\p{Lu}{2,}$/u.test(found)) return ends || /\p{Lu}{2,}\s+$/u.test(before);
  return /^\p{Lu}/u.test(found) && !/^\s+(?:quickly\s+)?(?:at|in|to|as|on)\b/i.test(after);
}

const negatives = /\b(?:no (?:prior )?(?:experience (?:in|with) |knowledge of )?|never (?:used |worked with )?|without (?:using )?|unfamiliar with |(?<!machine |deep )learning |(?:plan(?:ning)?|want|hope|intend|would like) to (?:learn|study|explore) |not (?:using |familiar with |worked (?:with |in )|used |experienced (?:with |in ))?)$/i;
// Does this occurrence say the skill is used, not refused or a chance word?
function counts(text, start, length) {
  const before = text.slice(Math.max(0, start - 72), start), after = text.slice(start + length, start + length + 60);
  return isTool(text.slice(start, start + length), before, after) && !negatives.test(before) &&
    !/\b(?:never|did not|didn['’]t|(?:want|hope|plan|planning|learning|intend) to) [^.;!?\n]{0,55}$/i.test(before) &&
    !(/\b(?:sold|selling|resold|reselling)\s+$/i.test(before) && /^\s+(?:licen[cs]es?|subscriptions?|seats?)\b/i.test(after)) &&
    !/\b(?:no experience (?:in|with)|never used|without using|unfamiliar with) [\w.+# -]+(?:, | or | and )$/i.test(before) &&
    !/^\s+(?:(?:is |experience is )?(?:not required|not needed|unnecessary)|(?:or|and) [\w.+#-]+ (?:are |is )?not required)/i.test(after);
}
// Keep searching after a negated mention. The excerpt must point at the
// same positive occurrence that earned the link in the profile graph.
function* mentions(text, regex) {
  for (const match of text.matchAll(regex)) if (whole(text, match.index, match.index + match[0].length) && counts(text, match.index, match[0].length)) yield { position:match.index, length:match[0].length };
}
const positive = (text, regex) => !mentions(text, regex).next().done;
const appears = (text, regex) => [...text.matchAll(regex)].some(match => whole(text, match.index, match.index + match[0].length));

const stops = ".!?;\n";
function importance(text, position) {
  const floor = Math.max(0, position - 800), roof = Math.min(text.length, position + 120);
  let from = position, to = position;
  while (from > floor && !stops.includes(text[from - 1])) from--;
  while (to < roof && !stops.includes(text[to])) to++;
  const context = text.slice(from, to);
  const line = Math.max(floor, text.lastIndexOf("\n", position - 1) + 1);
  const heading = text.slice(position ? line : 0, Math.min(position, line + 40)).trimStart();
  if (/\b(?:preferred|nice[- ]to[- ]have|optional|bonus|a plus|desirable)\b/i.test(context) ||
    /^(?:optional|preferred|nice to have|bonus)\b/i.test(heading)) return 0.35;
  if (/\b(?:requires?|required|must have|must know|proficiency in|mandatory|essential)\b/i.test(context) ||
    /^(?:requirements|required|minimum|must have)\b/i.test(heading)) return 1.5;
  return 1;
}

// How firmly a posting asks for what stands here, or 0 when it only happens to use the word.
export const firmness = (text, position, length) => counts(text, position, length) ? importance(text, position) : 0;

// A branded tool can also be the hiring company. Only count it when the
// sentence actually asks for use of that tool.
const usingBrand = /\b(?:using|skills? (?:in|with)|proficien(?:t|cy) (?:with|in)|experience (?:using|with)|tools? (?:like|such as)|(?:design|prototype|build)(?:ing)? in|knowledge of)\s+$/i;
// Prefer an explicit requirement even when the first occurrence was optional.
function better(best, text, spot, employer) {
  if (best?.weight === 1.5 || employer && !usingBrand.test(text.slice(Math.max(0, spot.position - 48), spot.position))) return best;
  const weight = importance(text, spot.position);
  return !best || weight > best.weight ? { ...spot, weight } : best;
}

// "React, Vue or Angular": adjacent alternatives, not every skill on a line with "or".
function alternatives(text, skills) {
  const ordered = skills.toSorted((a, b) => a.position - b.position), groups = [];
  for (let i = 0; i < ordered.length; i++) {
    const group = [ordered[i]];
    let either = false;
    for (let k = i + 1; group[0].weight > 1 && k < ordered.length && ordered[k].weight > 1; k++) {
      const last = ordered[k - 1], join = text.slice(last.position + last.length, ordered[k].position).trim();
      if (!/^(?:,|,?\s*or|\/)$/i.test(join)) break;
      either ||= /or|\//i.test(join);
      group.push(ordered[k]);
    }
    if (either) { groups.push(group.map(skill => skill.id)); i += group.length - 1; }
  }
  return groups;
}
// One satisfied alternative covers the whole group. The others stay as mentions, and none is said to be required.
function choose(terms, groups, known) {
  for (const group of groups) {
    const items = group.map(id => terms.find(term => term.id === id)), kept = items.find(term => known.has(term.name)) || items[0];
    for (const term of items) if (term !== kept) term.weight = 0;
    kept.alternative = items.map(term => term.name).join(" or ");
  }
}

// Vocabulary by the first word of each spelling, so a posting is read once.
const firstWord = term => term.toLowerCase().match(/[\p{L}\p{N}]+(?:\+\+|#)?/u)?.[0];
const lexicon = new Map();
vocabulary.forEach((terms, id) => {
  const entry = { id, regex:pattern(terms), spellings:terms.map(term => term.toLowerCase()) };
  for (const word of new Set(terms.map(firstWord))) lexicon.set(word, [...(lexicon.get(word) || []), entry]);
});

// Does this text ask for a skill (2), only mention it (1), or use the word for something else (0)?
const patterns = new Map();
export function askedFor(text, terms) {
  const key = terms.join("|");
  if (!patterns.has(key)) patterns.set(key, pattern(terms));
  let times = 0;
  for (const { position } of mentions(text, patterns.get(key))) {
    const weight = importance(text, position);
    times += weight < 1 ? .5 : 1;
    if (weight > 1 || times >= 2) return 2;
  }
  return times && 1;
}
export function detectedSkills(text) {
  return vocabulary.filter(terms => positive(text, pattern(terms))).map(terms => terms[0]);
}

export const sections = {
  experience: "Experience", projects: "Projects", education: "Education",
  certificates: "Certifications", awards: "Achievements",
};

// The shared vocabulary under the candidate's own spellings, then their other skills.
function vocabularyFor(skills) {
  const names = new Set(vocabulary.flat().map(s => s.toLowerCase()));
  const extra = [...new Map(skills.map(s => [s.toLowerCase(), s])).values()].filter(s => !names.has(s.toLowerCase()));
  return [...vocabulary, ...extra.map(skill => [skill])].map((terms, id) => ({
    name: skills.find(s => terms.some(t => t.toLowerCase() === s.toLowerCase())) || terms[0],
    regex: pattern(terms), stock: id < vocabulary.length,
    // "Contoso Logistics" is an employer. Only a job title can show a field of work.
    field: terms[0] === terms[0].toLowerCase(),
  }));
}

// The reviewed profile is the source of truth. Neither openings nor inferred
// similarity can create a node or a claim that the candidate used a skill.
// Each job, project or course is one node. Its `units` are the heading and the
// points under it, so matching can cite a single point and name where it was.
export function profileGraph(profile) {
  const person = { id: "person", kind: "person", label: profile.full_name || "You",
    text: [profile.goal, profile.introduction].filter(Boolean).join(". ") };
  const nodes = [person], edges = [];
  const add = (node, relation) => {
    nodes.push(node);
    edges.push({ from: person.id, to: node.id, relation });
  };
  for (const kind of Object.keys(sections)) {
    for (const [i, { heading, points }] of readEntries(profile[kind], kind).entries()) {
      const id = kind + i, lines = [...new Set(points)];
      const units = (heading ? [heading, ...lines] : lines).map((text, n) => ({ id: n ? id + "." + n : id, text, heading: !n && !!heading }));
      add({ id, kind, text: units.map(unit => unit.text).join("\n"), heading,
        label: heading ? headingParts(heading).title || heading : lines[0], units }, kind);
    }
  }
  const entries = nodes.slice(1);
  const skills = (profile.skills || "").split(",").map(s => s.trim()).filter(Boolean);
  for (const { name, regex, field } of vocabularyFor(skills)) {
    const evidence = entries.map(entry => ({ entry, units: entry.units.filter(unit =>
      positive(field && unit.heading && entry.kind === "experience" ? headingParts(unit.text).title : unit.text, regex)) }))
      .filter(item => item.units.length);
    const declared = skills.includes(name) || positive(profile.introduction || "", regex);
    if (!declared && !evidence.length) continue;
    const id = "skill:" + name;
    add({ id, kind: "skill", label: name, text: name, declared }, "skill");
    for (const { entry, units } of evidence) edges.push({ from: entry.id, to: id, relation: "uses", units: units.map(unit => unit.id) });
  }
  return { nodes, edges };
}

// The lines of an entry that show one skill, without repeating its title.
export function usedIn(node, edge) {
  const units = node.units.filter(unit => edge.units.includes(unit.id));
  const points = units.filter(unit => !unit.heading);
  return (points.length ? points : units).map(unit => unit.heading ? headingParts(unit.text).detail || unit.text : unit.text);
}

// Every benefits section mentions "training" and "recruiting". They describe
// the work only when the title does.
// "Java" or "Figma", as against a field of work such as "accounting".
const tools = new Set(vocabulary.flatMap((terms, id) => terms[0] === terms[0].toLowerCase() ? [] : [id]));
// A field of work, unless it is a licence or a certificate, which someone has or hasn't.
const soft = name => name === name.toLowerCase() && !/licen[cs]e|certif/.test(name);
const fields = vocabulary.map(([name]) => name).filter(soft);
const everyJob = new Set(["training", "recruiting"].map(name => vocabulary.findIndex(terms => terms[0] === name)));
const peopleWork = /\b(?:train|enable|learn|teach|instruct|coach|curricul|recruit|talent|people|human|hr\b|sourc)/i;

const ageOf = (job, now) => Math.max(0, (now - Date.parse(job.posted)) / 86400000);
const available = new Set(["local", "remote", "global", "anywhere"]);
const titleGrades = new Set(["associate", "specialist", "professional"]);

// Match a role phrase in the headline. A department cannot turn one occupation into another.
function roleEvidence(title) {
  const [headline = "", ...details] = title.split(/\s[-–—|]\s|[,(\[]|\s+(?:for|supporting|to the)\s+/i)
    .map(part => [...roleTerms(part)].filter(term => !titleGrades.has(term)).join(" ")).filter(Boolean);
  const names = phrase => (` ${headline} `).includes(` ${phrase} `);
  return wanted => {
    if (!wanted.length) return false;
    const phrase = wanted.join(" ");
    if (names(phrase)) return true;
    const role = wanted.at(-1), software = role === "engineer" && wanted.at(-2) === "software";
    const specialism = wanted.slice(0, software ? -2 : -1).join(" ");
    if (!specialism) return false;
    // A generic job title can name its specialism after the role, as in "Software Engineer, Front-End".
    if (role === "engineer" && !software && names(specialism + " software engineer")) return true;
    const generic = role === "engineer" ? software ? ["software engineer"] : [role, "software engineer"] : [role];
    return generic.some(base => headline === `${base} ${specialism}` || headline === base && details.some(detail => detail === specialism || detail === phrase));
  };
}

// Reads postings one at a time: which skills each asks for and how firmly, and what else it says about who can take it.
export function reader(now = Date.now()) {
  // Employers repeat whole paragraphs across their openings: half of a real feed is text already seen. Read each line once.
  const lines = new Map();
  function spotsIn(line) {
    let spots = lines.get(line);
    if (spots) return spots;
    const lower = line.toLowerCase(), skills = new Set();
    spots = [];
    for (const name of new Set(lower.match(/[\p{L}\p{N}]+(?:\+\+|#)?/gu))) for (const skill of lexicon.get(name) || []) if (skill.spellings.some(term => lower.includes(term))) skills.add(skill);
    for (const skill of skills) for (const spot of mentions(line, skill.regex))
      spots.push({ skill, ...spot, weight:importance(line, spot.position), named:usingBrand.test(line.slice(Math.max(0, spot.position - 48), spot.position)) });
    lines.set(line, spots);
    return spots;
  }
  return function read(job) {
    const { text, role, qualifications, checks } = analyzePosting(job), found = new Map(), brands = new Map(), help = !peopleWork.test(job.title);
    let start = 0;
    for (const line of text.split("\n")) {
      for (const { skill, position, length, weight, named } of spotsIn(line)) {
        if (!brands.has(skill)) brands.set(skill, !!job.company && appears(job.company, skill.regex));
        const best = found.get(skill.id);
        if ((!best || weight > best.weight) && (named || !brands.get(skill))) found.set(skill.id, { id:skill.id, position:start + position, length, weight });
      }
      start += line.length + 1;
    }
    // A tool in the title is what the job is about, whatever the text says.
    const titled = new Set(spotsIn(job.title).map(spot => spot.skill.id).filter(id => tools.has(id))), skills = [...found.values()].sort((a, b) => a.id - b.id);
    for (const skill of skills) {
      if (help && everyJob.has(skill.id)) { skill.weight = 0.35; skill.passing = true; }
      if (titled.has(skill.id)) { skill.weight = 1.5; skill.titled = true; }
    }
    return { job, text, role, ...dutiesOf(role), qualifications, checks, conditional:checks.length > 0, skills, groups:alternatives(text, skills), limits:hurdles(job.description || ""), facts:postingFacts(job), age:ageOf(job, now) };
  };
}

// Reads every job and returns the function that ranks them.
export const buildIndex = (jobs, now) => openIndex(jobs, now).rank;

// The collector has read each posting once for everyone (see facts.js). One that comes with its description is read here.
export function openIndex(jobs, now = Date.now()) {
  const read = reader(now), entries = jobs.map(job => job.facts && !job.description ? { ...recall(job.facts, job), age:ageOf(job, now) } : read(job));
  // `extra` holds jobs someone added by hand, compared after the rest. `phrases` says which jobs name a skill
  // outside the shared vocabulary, for those whose text isn't here.
  function rank(profile, graph = profileGraph(profile), { extra = [], phrases } = {}) {
    const skills = graph.nodes.filter(node => node.kind === "skill"), vocabulary = vocabularyFor(skills.map(node => node.label));
    // Words only this candidate uses, looked up in the postings.
    const lookup = name => {
      const regex = pattern([name]), listed = jobsNaming(phrases, name);
      return entry => {
        const weight = listed.get(entry.job.n), employer = entry.job.company && (entry.text !== undefined || weight) && appears(entry.job.company, regex);
        if (entry.text === undefined) return weight && !employer ? { weight } : undefined;
        let best;
        for (const spot of mentions(entry.text, regex)) best = better(best, entry.text, spot, employer);
        return best;
      };
    };
    const others = vocabulary.filter(term => !term.stock).map(({ name }) => ({ name, find:lookup(name) }));
    const known = new Set(skills.map(node => node.label)), assumed = implied(known);
    // The lines of the profile that show each skill. One about their own work counts for more than a course.
    const units = graph.nodes.filter(node => sections[node.kind]).flatMap(node => node.units.map(unit => ({ ...unit, depth:(node.kind === "experience" || node.kind === "projects" ? 1 : 0.65) * (unit.heading ? 0.8 : 1) })));
    const place = new Map(units.map((unit, i) => [unit.id, i])), shows = new Map();
    for (const edge of graph.edges) if (edge.relation === "uses") {
      const name = edge.to.slice("skill:".length);
      shows.set(name, [...(shows.get(name) || []), ...edge.units.map(id => place.get(id))]);
    }
    // How sure we are of each skill. One shown at work or in a project counts in full.
    const deep = new Set(graph.nodes.filter(node => node.kind === "experience" || node.kind === "projects").map(node => node.id)), has = new Map([...assumed].map(name => [name, 0.7]));
    for (const { id, label } of skills) has.set(standard(label), graph.edges.some(edge => edge.relation === "uses" && edge.to === id && deep.has(edge.from)) ? 1 : 0.75);
    // "MS Excel" is Excel, and "Flutter/Dart" is both.
    for (const { label } of skills) if (standard(label) === label && !spellings.has(label.toLowerCase())) for (const name of detectedSkills(label)) if (!(has.get(name) >= .75)) { has.set(name, .75); assumed.add(name); }
    // An "iOS Engineer" who never lists iOS most likely knows it. That is a guess, so it counts half.
    const goalSkills = detectedSkills(profile.goal || "");
    for (const name of goalSkills) if (!has.has(standard(name))) has.set(standard(name), 0.5);
    const intent = searchIntent(profile, new Date(now)), { person } = intent;
    person.goals = person.goals.map(goal => ({ ...goal, terms:[...roleTerms(goal.title)].filter(term => !titleGrades.has(term)) }));
    // A product manager who never writes "product management" has done it all the same.
    for (const name of fields) if (!has.has(name) && person.done.has(kindOf(name))) { has.set(name, 0.7); assumed.add(name); }
    const aims = new Map();
    const compareWork = workMatcher(graph), specialty = specialtyOf(has, goalSkills), credit = creditFor(has), empty = !person.aims.length && !has.size && !person.wantsIntern;
    // Preferences influence ordering only. They are never evidence of a skill.
    const priorities = [...new Set((profile.priorities || "").split(",").map(s => s.trim()).filter(Boolean))].slice(0, 5).map(name => {
      const stock = vocabulary.findIndex(term => term.stock && term.name.toLowerCase() === name.toLowerCase() || spellings.get(name.toLowerCase()) === term.name), find = lookup(name);
      return { name, asked:entry => entry.text === undefined && stock >= 0 ? entry.skills.some(skill => skill.id === stock) : find(entry) };
    });
    return [...entries, ...extra.map(read)].map(entry => {
      const { job, text, facts, age } = entry;
      const career = careerFit(person, job, facts.standing, aims, person.goals.length ? roleEvidence(job.title) : () => false);
      const applicant = career.stage === undefined && !career.experience ? person : {
        ...person, ...career.experience, preferredStage:career.stage, pastFirst:person.stage >= 2,
      };
      const { where, local, workplace, blocked, concerns, requirement, shared, check, yearsUnknown } = compareIntent(applicant === person ? intent : { ...intent, person:applicant }, job, facts);
      const listed = [], proof = [], gaps = [], relevant = entry.skills.map(skill => ({ ...skill, name:vocabulary[skill.id].name }));
      for (const { name, find } of others) { const spot = find(entry); if (spot) relevant.push({ name, ...spot }); }
      choose(relevant, entry.groups, known);
      // Prefer the line that shows most of what they ask for, and one about the work to the title above it.
      const support = new Map();
      for (const { name, weight } of relevant) for (const at of shows.get(name) || []) support.set(at, (support.get(at) || 0) + weight);
      const worth = at => support.get(at) * units[at].depth, stronger = (a, b) => worth(b) - worth(a) || a - b, evidence = [...support.keys()].sort(stronger);
      let excerpt;
      for (const term of relevant) {
        const [example] = (shows.get(term.name) || []).toSorted(stronger);
        if (example !== undefined) {
          proof.push({ skill:term.name, line:units[example].text, unit:units[example].id });
          if (!excerpt && text && term.position !== undefined) {
            const { position } = term, line = text.indexOf("\n", position), start = Math.max(text.lastIndexOf("\n", position) + 1, position - 100), end = Math.min(line === -1 ? text.length : line, position + 135);
            excerpt = (start === position - 100 ? "…" : "") + text.slice(start, end).trim() + (end === position + 135 ? "…" : "");
          }
        }
        else if (known.has(term.name)) listed.push(term.name);
        else if (term.weight > 0 && !term.passing && !assumed.has(term.name)) gaps.push(term.name);
      }
      const work = blocked ? undefined : compareWork(entry.duties, relevant.filter(term => gaps.includes(term.name)));
      const needs = relevant.map(({ name, weight, titled }) => ({ name:standard(name), weight, titled, soft:soft(name) }));
      const { chance, kind, level, step } = chanceOf(applicant, job, facts.standing, { aims, asked:needs, credit, where, age, blocked,
        work:work?.value, specialty:blocked ? undefined : specialty?.(needs, entry.duties), titleSupported:!!career.goal });
      // Preferences say what someone would like more of, among the jobs that already fit.
      const knownWorkplace = !!job.workplace && job.workplace !== "Not listed";
      const arrangement = !intent.workplace || blocked ? 1 : !workplace ? .82 : available.has(where) ? 1 : .9;
      const focus = priorities.filter(term => term.asked(entry)).map(term => term.name), wish = focus.length / Math.max(1, priorities.length);
      const grounded = !profile.goal || !!career.goal, roleMatch = kind >= 0.7 && grounded && career.matches !== false;
      const short = requirement && applicant.years !== null && requirement.minimum - applicant.years >= .5;
      const sameLevel = grounded && (applicant.stage !== null || career.matches === true) && level >= 0.9 && career.matches !== false && !short;
      const matchedGoal = roleMatch && level >= 0.5 ? career.goal : undefined;
      const matches = [...new Set([...proof.map(item => item.skill), ...listed, matchedGoal].filter(Boolean))];
      const missing = relevant.filter(({ name, weight }) => weight > 1 && !known.has(name) && !assumed.has(name)).map(({ name, alternative }) => alternative || name);
      if (missing.length) concerns.push("Check requirements for " + missing.slice(0, 3).join(", "));
      if (career.matches === false && !person.wantsIntern) concerns.push("Check the career level against your target.");
      if (intent.workplace && !knownWorkplace) concerns.push("Check the working arrangement. It isn’t listed.");
      if (age > 180) concerns.push("Posted over 180 days ago. Check that applications are still open.");
      const checks = [...entry.checks];
      if (requirement?.either) checks.push("Check which experience requirement applies to your qualifications.");
      if (yearsUnknown) checks.push("Compare your experience with the stated minimum of " + requirement.minimum + " years.");
      if (check && !concerns.length && !job.stale) checks.push("Confirm the location and working arrangement.");
      const asked = relevant.filter(term => term.weight >= 1), shown = asked.filter(term => known.has(term.name));
      // One gap beside several skills already shown is no reason to hold back.
      const ready = !missing.length ? shown.length > 1 || shown.length && asked.length <= 3 : missing.length === 1 && shown.length >= 3 && shown.length >= asked.length * 0.6;
      // The step decides the order, then the chance inside it.
      const band = step >= 2 ? step === 4 && roleMatch && ready && !check && !checks.length && !entry.conditional ? "direct" : "review" : blocked || level < 0.5 ? "conflict" : "related";
      const score = empty ? 0 : step + 0.98 * (chance + (1 - chance) * 0.3 * wish) * career.order * arrangement;
      // Transfer is a reason to look, never a skill claim or a qualification.
      const connection = step >= 2 && work ? { ...work, posting:entry.lines?.[work.duty] } : undefined;
      return { ...job, matches, fit: { score, band, connection, checks, requirement, proof, evidence:evidence.slice(0, 16).map(at => units[at].id), focus, missing, aligned:kind >= 0.6 || !person.aims.length && proof.length > 1,
        roleMatch, matchedGoal, local, workplace, sameLevel, scopedYears:!!profile.years && Number(profile.years) !== applicant.years, listed, gaps, concerns, hurdles:entry.limits, shared, adjacent:Boolean(person.aims.length && !roleMatch && proof.length), excerpt, brief:text === undefined } };
    });
  }
  return { rank, read };
}

// What one posting asks of anybody, for someone who has added no résumé.
let alone, readings = 0;
export function asks(job) {
  if (!job.facts && (!alone || ++readings > 600)) { alone = reader(); readings = 0; }
  const { skills, groups, checks, facts, limits } = job.facts ? recall(job.facts, job) : alone(job);
  // In the order the employer gives them.
  const found = skills.toSorted((a, b) => a.position - b.position).map(skill => ({ ...skill, name:vocabulary[skill.id][0] }));
  choose(found, groups, new Set());
  return { ...facts, needs:found.filter(term => term.weight > 1 && !term.passing).map(term => term.alternative || term.name), checks, hurdles:limits };
}

// The list is ranked from facts. An open job has its posting, so the lines behind the match can be shown.
export function withEvidence(role, board) {
  return role?.is_open && board.graph && role.description && (!role.fit || role.fit.brief) ? buildIndex([role])(board.profile, board.graph)[0] : role;
}
