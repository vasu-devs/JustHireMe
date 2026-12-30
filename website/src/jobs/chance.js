// How likely a job is to be worth someone's time. Five questions, each answered from 0 to 1 and then multiplied, so a job that
// fails one badly can't buy its way back with the others: is it their kind of work, is it their rung, can they do what it asks,
// can they take it from where they are, and is it still fresh.
import { relatedSkill } from "./work.js";
import { closeness, inPerson, kindsOf, level, loose, plain, rarity, technical } from "./kinds.js";
import { careerLevel } from "./person.js";

const numbered = { i:1, ii:2, iii:2.7, iv:3.5, v:4, 1:1, 2:2, 3:2.7, 4:3.5, 5:4, l1:1, l2:2, l3:2.7, l4:3.4, l5:4 };
const byYears = years => years <= 1 ? 1 : years <= 2 ? 1.6 : years <= 3 ? 2 : years <= 4 ? 2.4 : years <= 5 ? 2.8 : years <= 7 ? 3.1 : years <= 9 ? 3.6 : 4.2;
const seasoned = /\bextensive (?:years|(?:\w+ ){0,3}experience)|\b(?:proven|demonstrated|strong) track record|\bdeep (?:\w+[ ,]+){0,3}(?:experience|expertise)|\bseasoned\b|\bmentor(?:ing)? (?:junior|other|engineers)/i;
const starting = /\bnew[- ]grad|\brecent(?:ly)? graduat|\buniversity grad|\bfresh(?:ers?\b| graduate)|\bentry[- ]level (?:role|position|job|engineer|opportunity)|\bno prior (?:professional |work )?experience|\b0\s*(?:-|–|to)\s*[12]\s*\+?\s*(?:years|yrs)|\b(?:class|batch) of 20\d\d\b/i;

// The rung a title names, or null. An engineering manager is never a junior, whatever number follows the name.
function titled(title, kind, commitment) {
  const text = plain(title), named = { intern:0, junior:1, senior:3, staff:4, director:5 }[level(title.replaceAll("_", " "), commitment)] ?? null;
  const number = /\b(?:engineer|developer|analyst|scientist|designer|sde|swe|associate|specialist|manager|technician|staff|administrator)(?: (?:level|l))? (i{1,3}|iv|v|[1-5]|l[1-5])\b/.exec(text)?.[1] || /\bsde ?([1-4])\b/.exec(text)?.[1];
  let rung = /\bassociate staff\b/.test(text) ? 3 : /\bsenior staff|senior principal|distinguished\b/.test(text) ? 4.6 : named;
  if (rung === 3 && /\blead\b/.test(text) || /\bteam lead(?:er)?\b/.test(text)) rung = 3.3;
  if (rung === null && number) rung = numbered[number];
  if (kind === "eng-management") return Math.max(rung ?? 4, 3.5);
  // Someone who runs managers, or a whole site or country, whatever the field. Their deputy is a rung below a manager.
  if (/\b(?:senior|sr|group) manager\b|\b(?:general|country|regional) (?:\w+ )?manager\b|\bgm\b/.test(text)) return Math.max(rung ?? 0, 3.6);
  if (/\bprincipal manager\b/.test(text)) return 4.4;
  if (/\b(?:assistant|deputy|asst) (?:\w+ ){0,2}manager\b/.test(text)) return 2.3;
  // Finding leads is where sales careers start, whatever word stands before it.
  if (kind === "sales" && /\b(?:sales|business|account) development (?:rep\w*|associate)\b|\b[sb]dr\b/.test(text) && !/\b(?:manager|lead|director|head|vp)\b/.test(text)) return Math.min(rung === 3 ? 1.8 : rung ?? 1.2, 1.8);
  if (rung === null && /\b(?:financial|finance|business|entity|corporate|group|fund|plant|regional|assistant|bank) controller\b/.test(text)) return 2.8;
  if (rung !== null) return rung < 3 && /\bmanager (?:i{1,3}|[1-3])\b/.test(text) ? 2.7 : rung;
  if (/\barchitect\b/.test(text)) return 3.2;
  if (/\bmanager\b/.test(text) && ["product", "program"].includes(kind)) return 2.5;
  if (/^associate\b/.test(text)) return 1.4;
  if (/^(?:\w+ ){0,2}manager\b|\bmanager$/.test(text) && !/\b(?:account|project|program|product|community|case|office|store|shop|night|duty|success|growth|social media)\b/.test(text)) return technical.has(kind) || !kind ? 3.5 : 2.7;
  return /\bsupervisor\b/.test(text) ? 2.3 : null;
}

// What a job is, whoever reads it. Before its posting is read, the title alone says.
export function placed(job, minimum = null) {
  const kinds = kindsOf(job.title), title = titled(job.title, kinds[0], job.commitment), text = job.description || "";
  const open = (title ?? 2) < 3 && (minimum ?? 0) < 3 && starting.test(job.title + "\n" + text), asked = minimum === null ? null : byYears(minimum);
  const rung = title === null ? asked === null ? open ? 1 : seasoned.test(text) ? 2.6 : 2 : open ? Math.min(asked, 1.2) : asked :
    asked === null ? title : title <= 1.4 ? Math.max(title, (title + asked) / 2) : Math.max(title, asked);
  return { kinds, rung, open, minimum, first:!inPerson.has(kinds[0]) && /\b(?:new grad(?:uate)?|graduate|trainee|apprentice|fresher)\b/i.test(job.title) };
}

const falling = (x, steep, middle) => 1 / (1 + Math.exp(steep * (x - middle)));
// Is it their rung? Reaching up gets hard quickly. Stepping down is possible, and people rarely want to.
export function reachable(person, { kinds, rung, open, minimum, first }) {
  const stage = person.preferredStage ?? person.stage;
  if (stage === null) return rung >= 3 ? .35 : rung === 0 ? .7 : .85;
  const up = rung - stage;
  let fits = up >= 0 ? falling(up, 3.2, 1.1) / falling(0, 3.2, 1.1) : rung === 0 ? person.studying || stage === .7 ? 1 : .06 : Math.max(.08, 1 - (inPerson.has(kinds[0]) ? .12 : .32) * Math.max(0, -up - .4) ** 1.2);
  if (person.wantsIntern && rung > .2 && !open) fits *= .8;
  // A desk job for new graduates is closed to someone well past that.
  if (first && (person.pastFirst ?? person.stage >= 2)) fits = Math.min(fits, .3);
  const gap = minimum === null || person.years === null ? 0 : Math.max(0, minimum - person.years);
  // A substantial stated shortfall is a stretch even when the title and skills line up.
  if (gap >= 3 || gap >= 2.5 && minimum >= person.years * 1.5) fits = Math.min(fits, .49);
  // Three years short matters more to someone with one than to someone with ten.
  const short = gap && gap / (1 + person.years * .25);
  return short > .5 ? Math.min(fits, falling(short, 1.35, 1.4) / falling(.5, 1.35, 1.4)) : fits;
}

const dull = new Set("senior sr junior jr staff principal lead i ii iii iv the of and for in to a remote hybrid intern internship graduate associate manager engineer developer specialist".split(" "));
const words = title => plain(title).split(" ").filter(word => word.length > 1);
function alike(wanted, has) {
  let shared = 0, all = 0;
  for (const word of wanted) { const weight = dull.has(word) ? .4 : 1; all += weight; if (has.has(word)) shared += weight; }
  return all ? shared / all : 0;
}
// The same, for work whose name says little: a word the title adds counts against it, and "operations" itself is no match.
const vague = new Set("operations program programme project strategy general area regional".split(" "));
function worded(wanted, has) {
  const theirs = new Set(wanted), worth = word => dull.has(word) || vague.has(word) ? .4 : 1;
  let shared = 0, all = 0;
  for (const word of theirs) { all += worth(word); if (has.has(word)) shared += worth(word); }
  for (const word of has) if (!theirs.has(word) && !dull.has(word) && !vague.has(word)) all += .3;
  return all ? shared / all : 0;
}
// What someone did long ago or in passing says less about what they do next.
const sure = weight => .4 + .6 * weight;
function titleMatcher(title, [head, tail], aims) {
  let has;
  return ({ title:goal, kind }) => {
    const near = kind && head ? closeness(kind, head) : 0;
    if (kind && head && !near) return 0;
    has ??= new Set(words(title));
    if (!aims.has(goal)) aims.set(goal, words(goal));
    const wanted = aims.get(goal);
    // Two jobs in "operations" may have nothing else in common, so there the words of the title decide.
    if (kind === head && loose.has(kind)) return .3 + .7 * worded(wanted, has);
    // In "Designer — Finance", finance describes the team. Let it inform
    // discovery without eclipsing a matching primary occupation.
    const secondary = head === kind ? .15 : .32;
    return kind && head ? .8 * (tail ? (1 - secondary) * near + secondary * closeness(kind, tail) : near) + .2 * alike(wanted, has) : .75 * alike(wanted, has);
  };
}

// Is it their kind of work? The closest of the things they point at.
function ofKind(person, match) {
  // Knowing nothing of what someone does, no job can be called theirs. They are asked instead.
  if (!person.aims.some(aim => aim.kind || aim.weight === 1)) return .2;
  return Math.max(...person.aims.map(aim => match(aim) * sure(aim.weight)));
}

// How far what someone knows covers one skill. A skill beside one of theirs is worth a little.
export function creditFor(has) {
  const kept = new Map();
  return name => {
    if (!kept.has(name)) kept.set(name, has.get(name) ?? .92 * Math.max(0, Math.max(0, ...[...has].map(([own, sure]) => sure * relatedSkill(own, name))) - .35));
    return kept.get(name);
  };
}
// Can they do what it asks? Rare skills say more than common ones, and a tool in the title is the job itself.
// Someone who has done this work and never wrote "copywriting" may well do it, so a missing field of work says less than a missing tool.
function able(asked, credit, kind) {
  let all = 0, got = 0, lacks = false;
  for (const { name, weight, titled, soft } of asked) {
    if (!weight) continue;
    const value = weight * (.5 + Math.min(5, rarity(name)) / 5), known = Math.max(credit(name), soft ? .2 * kind : 0);
    all += value;
    got += value * known;
    if (titled && known < .35) lacks = true;
  }
  return (got + .48) / (all + 1.2) * (lacks ? .55 : 1);
}

// Can they take it from where they are? Another city in the same country is a move, and for work done in person a long commute.
const settings = { local:1, remote:1, global:.97, moving:.86, check:.7, different:.7, unknown:.4, unclear:.4, settled:.1, restricted:0, abroad:0 };
function takeable(person, kinds, where) {
  const local = inPerson.has(kinds[0]) || inPerson.has(person.aims[0]?.kind);
  return where === "anywhere" ? 1 : where === "check" && local ? .7 : (where === "different" || where === "unclear" || where === "moving" && !person.moves) && local ? .25 : settings[where];
}

// Only a title, a stated minimum, or an explicit call for new starters can establish a career-level preference.
// Keep plausible alternatives in their existing steps, after similarly supported jobs that meet the request.
export function careerFit(person, job, { kinds, minimum, open, rung }, aims, supports) {
  const match = titleMatcher(job.title, kinds, aims);
  const options = person.goals.map(goal => {
    const grounded = supports(goal.terms);
    return { ...goal, relevance:Math.max(grounded ? .7 : 0, goal.title ? match(goal) : 0), grounded };
  });
  const grounded = options.filter(goal => goal.grounded), comparable = grounded.length ? grounded : options;
  const relevance = Math.max(.7, ...comparable.map(goal => goal.relevance));
  const closest = comparable.filter(goal => goal.relevance >= relevance);
  const targeted = (closest.length ? closest : options).some(goal => goal.target);
  const first = closest[0], years = first?.experience?.years ?? person.years;
  const early = years !== null && years <= 2;
  if (!targeted && !early) return { goal:first?.grounded ? first.text : undefined, experience:first?.experience, order:1 };
  const named = careerLevel(job.title, job.commitment);
  if (targeted) {
    const junior = (named === "junior" && rung < 3 || !named && rung <= 2 && (open || minimum !== null)) && (minimum ?? 0) <= 2;
    const possible = closest.length ? closest : options.filter(goal => !goal.title);
    const role = possible.find(goal => goal.target && (goal.target === "junior" ? junior : goal.target === named)) || closest.find(goal => !goal.target);
    const target = role?.target, matches = !!role;
    const experience = role?.experience || first?.experience, standing = experience?.stage ?? person.stage;
    // Judge a requested internship or junior role on its own terms. Keep years and the recent-graduate checks.
    const stage = matches && target === "intern" ? .7 : matches && target === "junior" ? Math.max(rung, Math.min(standing ?? 1.6, 1.6)) : undefined;
    return { matches, goal:role?.grounded ? role.text : undefined, experience, stage, order:matches ? 1 : .82 };
  }
  // An early-career profile with no level preference still benefits from a stated minimum they meet.
  const order = ["senior", "staff", "director"].includes(named) ? .83 : minimum === null ? .96 : minimum <= years ? 1 : .9;
  return { goal:first?.grounded ? first.text : undefined, experience:first?.experience, order };
}

// What a title usually asks for when its posting doesn't say, from the 12,643 that do: a year for a first job, three a few years in, five for a senior.
const usual = ({ rung, open }) => open ? 1 : Math.max(0, 2.25 * rung - 1.25);
// Every year asked for beyond theirs costs nearly a third. A posting that keeps quiet is no safer than its title, but only half as sure.
function met({ years }, standing) {
  const { minimum } = standing, gap = years === null ? 0 : (minimum ?? usual(standing)) - years, lost = gap < .5 ? 0 : Math.min(.9, .3 * gap);
  return 1 - (minimum === null ? lost / 2 : lost);
}

// Weights learned from 479 jobs that were graded one by one for twelve invented people, tested each time on a person left out.
const weights = [1.62, 1.18, 1.53, 2.28, .31], cut = -1.95;
export function chanceOf(person, job, standing, { asked = [], credit, aims = new Map(), where = "anywhere", age = NaN, blocked = false, work = 0, specialty, titleSupported = false }) {
  const { kinds } = standing, kind = Math.max(titleSupported ? .7 : 0, ofKind(person, titleMatcher(job.title, kinds, aims)));
  const level = reachable(person, standing), place = takeable(person, kinds, where);
  // A comparable responsibility adds bounded evidence of ability. Never
  // change the title, seniority or eligibility tests, even for identical work.
  const skills = able(asked, credit, kind);
  // Check both directions. How much of the job is covered, and how much
  // evidence connects this particular person to its responsibilities?
  const evidence = specialty ? .55 * specialty.direct + .45 * specialty.context : skills;
  // The weaker the coverage of mandatory requirements, the less room a
  // statistical association has to compensate for them.
  const required = asked.filter(item => item.weight > 1);
  const support = required.filter(item => credit(item.name) >= .7).length;
  const unsupported = specialty && !specialty.direct && !specialty.context && !work;
  const confidence = unsupported ? 0 : Math.min(1, (support + 1) / Math.max(1, required.length));
  const coverage = skills + .35 * Math.min(evidence - skills, confidence * (1 - skills));
  const ability = coverage + (1 - coverage) * .32 * work;
  const answers = [kind, level, ability, place || .1, Number.isFinite(age) ? .82 + .18 * Math.exp(-age / 45) : .9];
  // The last time we looked, a stale job's own site didn't answer. It may be gone.
  const chance = (job.stale ? .85 : 1) / (1 + Math.exp(cut - answers.reduce((sum, answer, i) => sum + weights[i] * Math.log(Math.max(.03, answer)), 0)));
  const short = standing.minimum !== null && person.years !== null && standing.minimum - person.years >= .5;
  const step = blocked ? 0 : Math.min((person.startingOut || person.preferredStage !== undefined) && short ? 3 : 4, stepOf(person, standing, { chance, kind, level, place }));
  // If several core requirements are missing, a shared tool alone is weaker
  // evidence than an example of the same work. Confidence and the experience
  // weight order jobs within their step.
  const order = chance * met(person, standing) * (1 - .2 * (1 - confidence) * (1 - work));
  return { chance:order, kind, level, step };
}

// 4 they could take it now, 3 it's close to what they do, 2 it's their own work a rung above them, 1 it shares something, 0 it isn't for them.
function stepOf(person, { kinds, rung }, { chance, kind, level, place }) {
  if (kind < .25 || level < .03) return 0;
  // Too far to travel, or a rung they have left behind.
  if (place < .5 || level < .5 && rung < person.stage) return 1;
  // The longer someone has done one thing, the less another counts as theirs, and a rung they'd be giving up never does.
  const own = person.stage < 3 || !kinds[0] || !person.field.length || person.field.some(own => kinds.some(kind => closeness(own, kind) >= .75));
  if (chance >= .35 && level >= (rung < person.stage ? .75 : .5) && kind >= .45 && own) return 4;
  // Two whole rungs up is somebody else's job.
  if (level < .5 && level >= .07 && kind >= .6 && person.field.some(own => closeness(own, kinds[0]) >= .7)) return 2;
  return chance >= .15 && kind >= .45 ? 3 : 1;
}
