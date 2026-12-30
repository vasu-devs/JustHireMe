import { version as workVersion } from "./workTerms.js";
import { dutiesOf } from "./work.js";
import { analyzePosting } from "./requirements.js";
import { kindNames } from "./kinds.js";
import { vocabulary } from "./skills.js";
import { placed } from "./chance.js";

// What a posting asks for, read once by the collector and sent with the list, so a page can rank every job without its description:
//
//   [[skill, skill, …], years, rung, [kind, kind], bits, languages, only, conditions, duties]
//
// Skills stand in the order the employer names them. Each number holds which skill it is, how firmly it is asked for,
// whether the title names it, and whether it is an alternative to the next one. Empty fields at the end are left out.
const version = 1, weights = [.35, 1, 1.5, .35], passing = 3, inTitle = 4, joined = 8;
const open = 1, first = 2, conditional = 4, either = 8;
const names = vocabulary.map(terms => terms[0]);

// `read` is the reader in fit.js.
export const withFacts = (feed, read) => ({ ...feed, facts:{ version, workVersion, skills:names, kinds:kindNames }, jobs:feed.jobs.map(job => ({ ...job, facts:pack(read(job)) })) });

function pack({ skills, groups, duties, checks, facts:{ requirement, limit, languages, standing }, limits }) {
  const linked = new Set(groups.flatMap(group => group.slice(0, -1)));
  const row = [skills.toSorted((a, b) => a.position - b.position).map(({ id, weight, passing:beside, titled }) =>
    id * 16 + (beside && !titled ? passing : weights.indexOf(weight)) + (titled ? inTitle : 0) + (linked.has(id) ? joined : 0)),
    requirement?.minimum ?? null, standing.rung, standing.kinds.map(kind => kindNames.indexOf(kind)),
    (standing.open && open) | (standing.first && first) | (checks.length && conditional) | (requirement?.either && either), languages, limit, limits, duties];
  while (!row.at(-1)?.length && typeof row.at(-1) !== "number" || row.at(-1) === 0 && row.length === 5) row.pop();
  return row;
}

// A bundled snapshot can predate the model. Fill only the new column in
// memory, keeping the original job order, dates and skill dictionary intact.
export function upgradeDuties({ facts, jobs }) {
  if (facts?.version !== version || facts.workVersion === workVersion) return;
  for (const job of jobs) {
    const row = job.facts;
    if (!row) continue;
    if (row.length > 8) row.length = 8;
    const { duties } = dutiesOf(analyzePosting(job).role);
    if (!duties.length) continue;
    const defaults = [[], null, null, [], 0, [], null, []];
    row.push(...defaults.slice(row.length), duties);
  }
  facts.workVersion = workVersion;
}

// The numbers follow the lists they came with, so a page and a collection from different days can't mix up two skills.
// Facts this page can't read rank nothing. The descriptions are read instead.
export function adopt({ facts, jobs }) {
  if (facts?.version !== version || !jobs.every(job => Array.isArray(job.facts))) return false;
  // Older lists have no duties. Never interpret indices from a different model.
  if (facts.workVersion !== workVersion) for (const job of jobs) if (job.facts.length > 8) job.facts.length = 8;
  const move = (from, to) => from.map(name => to.indexOf(name)), skills = move(facts.skills, names), kinds = move(facts.kinds, kindNames);
  const same = (at, to) => at.length === to.length && at.every((place, i) => place === i);
  if (!same(skills, names) || !same(kinds, kindNames)) for (const { facts:row } of jobs) {
    const known = [];
    let linked = 0;
    for (const skill of row[0] || []) {
      if (skills[skill >> 4] >= 0) known.push(skills[skill >> 4] * 16 + skill % 16);
      // "React, Vue or Angular" without the last one ends at Vue, not at whatever comes next.
      else if (linked && !(skill & joined) && known.at(-1) & joined) known[known.length - 1] -= joined;
      linked = skill & joined;
    }
    row[0] = known;
    row[3] = (row[3] || []).map(kind => kinds[kind]);
  }
  return true;
}

export function recall([asked = [], packed = null, rung = null, kinds = [], bits = 0, languages = [], limit = null, limits = [], duties = []], job) {
  const skills = [], groups = [];
  let group;
  asked.forEach((number, position) => {
    const id = number >> 4, code = number % 4, skill = { id, position, weight:weights[code] };
    if (code === passing) skill.passing = true;
    if (number & inTitle) skill.titled = true;
    skills.push(skill);
    group?.push(id);
    if (!(number & joined)) group = undefined;
    else if (!group) groups.push(group = [id]);
  });
  const corrected = Number.isFinite(job.years) && job.years > (packed ?? -1);
  const minimum = corrected ? job.years : packed;
  const standing = corrected ? placed(job, minimum) : { kinds:kinds.map(kind => kindNames[kind] || ""), rung,
    open:(bits & open) > 0, minimum, first:(bits & first) > 0 };
  return { job, duties, skills:skills.sort((a, b) => a.id - b.id), groups, checks:[], conditional:(bits & conditional) > 0, limits,
    facts:{ requirement:minimum === null ? null : { minimum, either:!corrected && (bits & either) > 0 }, limit, languages, standing } };
}

// Someone's own skills, the ones our list doesn't know, are looked up in a second file (see server/phrases.js).
// It is the same for everyone and read here, so no address ever says which skill is meant.
export const firm = [.35, 1, 1.5];
// Words of a line with where each starts. A comma or a bracket ends a phrase, a space doesn't.
export function tokens(line) {
  const found = [];
  for (const { 0:raw, index } of line.matchAll(/[\p{L}\p{N}+#.&'’-]+/gu)) {
    const word = raw.replace(/^[.'’&-]+|[.'’&-]+$/g, "").toLowerCase().replaceAll("’", "'"), start = index + raw.search(/[^.'’&-]/);
    if (word) found.push({ word, proper:/\p{Lu}|\d/u.test(raw), start, end:start + word.length, next:found.length > 0 && line.slice(found.at(-1).end, start) === " " });
  }
  return found;
}
export const spelled = name => tokens(name).map(token => token.word).join(" ");
export function jobsNaming(phrases, name) {
  const key = spelled(name), found = new Map();
  let at = -1;
  if (phrases && Object.hasOwn(phrases, key)) for (const step of phrases[key].split(" ")) found.set(at += Math.floor(step / 3), firm[step % 3]);
  return found;
}
