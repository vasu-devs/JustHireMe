// What someone typed, read the way a recruiter would hear it: a role, the skills and the employer around it,
// and the words that aren't words to look for ("fresher", "remote", "part time", "20 lpa").
import { known, plain } from "./names.js";
import { closeTo, hasWord, searchRank, searchTerms } from "./terms.js";
import { payAsked } from "./pay.js";
import { jobCategory, jobLevel } from "./facets.js";
import { isInternship, isRemote } from "./intent.js";
import { level } from "./kinds.js";
import { asksYears } from "./questions.js";
import { experienceAsked } from "./searchLimits.js";
import { askedFor } from "./fit.js";
import { vocabulary as skillNames } from "./skills.js";
import { readPlaces } from "./places.js";

const filler = /\b(?:careers?|hiring|vacancy|vacancies) *$|\b(?:i(?:'?m| am)? (?:want|need|would like|looking)(?: to| for)?(?: find| get| do)?|(?:something|anything|an? job|jobs?|work(?:ing)?) (?:with|in|as|for)|looking for|show me|find me|now hiring|urgent(?:ly)? hiring)\b/g;
const freshers = /\b(?:freshers?|first job|(?:no|zero|without(?: any)?|0) (?:prior |previous |work )?experience)\b/g;
const starts = /\b(?:(?:recent |fresh |new )?grad(?:uate)?s?(?: trainees?| program(?:me)?s?| schemes?| roles?)?|entry[- ]levels?|juniors?|jr\b\.?|trainees?|beginners?|school leavers?)(?![\p{L}\p{N}])/gu;
const studying = /\b(?:interns?|internships?|apprentice(?:ship)?s?|summer jobs?)\b/g;
const hours = [["Part-time", /\bpart[- ]?time\b/g], ["Full-time", /\bfull[- ]?time\b/g], ["Contract", /\b(?:contract(?:or|ual)?|freelancer?|freelancing)\b(?! manage| admin| law| special| analyst| negot)/g], ["Temporary", /\btemp(?:orary)?\b/g]];
// "12th pass" is how India asks for work without a degree.
const schooling = /\b(?:(?:after|with only|only) )?(?:10th|12th|tenth|twelfth)(?: (?:pass|fail|class|grade|standard))?\b|\b(?:hsc|high school|school pass|without (?:a )?degree|no degree)\b(?! teacher)/g;
const noDegree = /\b(?:10|12)(?:th)? (?:pass|std|standard|class)\b|\bhigh school (?:diploma|graduate|or equivalent|degree)|\bhsc\b|higher secondary|\b10 ?\+ ?2\b|\bged\b|\bno (?:degree|(?:prior |previous )?experience) (?:is )?(?:required|needed|necessary)/i;
const refused = /\b(?:no|without) (?:\p{L}+ )?(?:calls?|calling|selling|sales|weekends?|nights?|travel|coding|targets?|boss)\b/gu;
const humble = /\bnot (?:too |very |a |that )?senior\b|\bnon[- ]senior\b/g;
const careerExclusion = /(?:^|(?<=[\s,;(\[]))-(senior|sr|interns?|internships?)\.?(?=$|[\s,;?!\])])/g;
const seniorLevels = new Set(["senior", "staff", "director"]);
const seniorTitle = /\b(?:sr|senior(?![\s-]+(?:care|living|school|services)\b))\b/i;

function hasSeniority(job) {
  const title = (job.title || "").replaceAll("_", " ");
  return seniorTitle.test(title) || title.split(/[,()[\]|/]|\s[-–—]\s/).some(part => seniorLevels.has(level(part)));
}
// A line of work rather than a role: every job in it counts, after the ones that say the word.
const fields = { marketing:"marketing", design:"design", engineering:"engineering", finance:"finance", legal:"legal", law:"legal", healthcare:"health", hospitality:"service", retail:"service", education:"education", teaching:"education" };
const places = [["Remote", /(?<!\w)from home\b|\bonline\b(?= (?:jobs?|work|teach|tutor))|\bremote(?:ly)?\b|\bwork(?:ing)?[- ]from[- ](?:home|anywhere)\b|\bwfh\b/g], ["Hybrid", /\bhybrid\b/g], ["On-site", /\bon[- ]?site\b|\bin[- ]office\b/g]];
// These say how high a job sits. A description that mentions a senior colleague doesn't make the job senior.
const rungs = new Set("senior sr lead staff principal head director vp chief manager associate assistant executive".split(" "));
const nouns = new Set("engineer developer programmer designer manager analyst architect consultant specialist associate assistant coordinator administrator technician scientist researcher writer editor teacher trainer nurse representative executive officer operator lead tester".split(" "));

const steps = { 1:["1", "i"], 2:["2", "ii"], 3:["3", "iii"], i:["1", "i"], ii:["2", "ii"], iii:["3", "iii"] };
// What turns a role into another one: a Driver Operations Lead doesn't drive.
const elsewhere = "operations?|ops|enablement|relations|experience|success|metrics|comms|communications|programs?|recruit(?:er|ing|ment)|tool(?:s|ing)|platform|onboarding|marketing|sales|support|training|insights|refinement|understanding|growth";
const small = /^(?:an?|and|at|for|from|in|near|of|on|or|the|to|with)$/;
const skills = new Map(skillNames.flatMap(names => { const all = names.map(name => name.toLowerCase()); return all.map(name => [name, all]); }));

// The longest run of words that is the name of a job. Failing that, a word like "manager" is what the job is,
// and the words around it say which kind.
function roleIn(words, terms) {
  for (let size = Math.min(5, words.length); size; size--) for (let at = 0; at + size <= words.length; at++) {
    const said = words.slice(at, at + size).join(" "), phrase = known.has(said) ? said : said.replace(/s$/, ""), role = known.get(phrase);
    if (role && (!role.alone || size === words.length) && !(size === 1 && nouns.has(phrase) && words.length > 1)) return { ...role, phrase, at, size };
  }
  const at = words.findLastIndex(word => nouns.has(word) || nouns.has(word.replace(/s$/, "")));
  if (at < 0) return;
  const phrase = words[at].replace(/s$/, ""), names = terms.find(([word]) => word === words[at]) || [phrase];
  return { names:[phrase, ...names], phrase, at, size:1 };
}
// The words beside a role: "power bi" is one skill, and "sde 1" is a step on a ladder.
function besides(words) {
  const terms = [];
  for (let at = 0; at < words.length;) {
    const size = [3, 2].find(count => at + count <= words.length && skills.has(words.slice(at, at + count).join(" ")));
    if (size) { terms.push([...skills.get(words.slice(at, at + size).join(" "))]); at += size; }
    else { const word = words[at++]; if (steps[word]) terms.push(steps[word]); else terms.push(...searchTerms(word).filter(([word]) => !small.test(word))); }
  }
  return terms.map(term => {
    // A skill is looked for under each of its spellings: "node" is Node.js, not a node in a warehouse.
    const skill = skills.get(term.find(word => skills.has(word)));
    return Object.assign([...new Set([...term, ...skill || []])], { skill, step:term.some(word => rungs.has(word) || steps[word]) });
  });
}

// Could these letters be the first ones of a job's name? "Front" is on its way to Frontend.
const nameWords = [...new Set([...known.keys()].flatMap(name => name.split(" ")))];
export const beginsName = typed => { const last = typed.split(" ").at(-1); return nameWords.some(word => word.length > last.length && word.startsWith(last)); };

export function readSearch(typed) {
  let text = " " + typed.toLowerCase().replace(/\s+/g, " ") + " ";
  const take = pattern => { const before = text; text = text.replace(pattern, " "); return text !== before; };
  const plan = { typed:typed.trim() };
  const pay = payAsked(text);
  if (pay) { plan.pay = pay; text = pay.rest; }
  const experience = experienceAsked(text);
  if (experience) { plan.years = experience.maximum; text = experience.rest; }
  take(filler);
  plan.humble = false;
  plan.noIntern = false;
  text = text.replace(careerExclusion, (_, excluded) => {
    if (excluded.startsWith("intern")) plan.noIntern = true;
    else plan.humble = true;
    return " ";
  });
  plan.intern = take(studying);
  plan.fresher = take(freshers);
  plan.early = take(starts) || plan.fresher;
  plan.hours = hours.find(([, pattern]) => take(pattern))?.[0];
  plan.place = places.find(([, pattern]) => take(pattern))?.[0];
  plan.checkPosting = take(refused);
  plan.humble = take(humble) || plan.humble;
  plan.school = take(schooling);
  take(/\b(?:in|from|near|within|around|across)(?:\s+the)?\s*$/);
  // "UI/UX" is two words, and a comma only stands between them.
  text = text.replace(/(\p{L})\/(?=\p{L})/gu, "$1 ").replace(/[,;?!()"“”]+/g, " ").replace(/\.(?=\s)/g, " ");
  const terms = searchTerms(text), words = plain(text).split(" ").filter(Boolean), role = terms.length ? roleIn(words, terms) : null;
  plan.said = terms.map(([word]) => word).join(" ");
  plan.name = plain(plan.said);
  plan.role = role;
  plan.field = !role && terms.length === 1 && Object.hasOwn(fields, terms[0][0]) ? fields[terms[0][0]] : undefined;
  plan.words = role ? besides([...words.slice(0, role.at), ...words.slice(role.at + role.size)]) : besides(terms.map(([word]) => word));
  if (!role && !plan.words.length) plan.words = terms;
  plan.all = terms;
  plan.empty = !terms.length;
  if (role) {
    // A title can have the right words in a different order. Prepare them once for the whole list.
    if (!role.code && role.phrase.includes(" ")) role.terms = searchTerms(role.phrase);
    // "Driver II" and "Driver, Nights" are drivers. A Driver Operations Lead isn't one.
    const spaced = role.phrase.replace(/[+.*?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[ /-]+").replace(/frontend|backend/g, word => word.slice(0, -3) + "[ -]?end").replace("fullstack", "full[ -]?stack");
    role.itself = new RegExp("(?:^|[^\\p{L}\\p{N}])" + spaced + "s?(?=\\s*(?:$|[^\\p{L}\\p{N}\\s]|(?!(?:" + elsewhere + ")(?![\\p{L}\\p{N}]))\\p{L}|\\d))", "iu");
  }
  return plan;
}

// The words that narrow the list, before anything is looked up.
export function allows(plan, job) {
  if (plan.place && (plan.place === "Remote" ? !isRemote(job) : job.workplace !== plan.place)) return false;
  if (plan.hours && job.commitment !== plan.hours && !hasWord(plain(job.title), plain(plan.hours), true)) return false;
  if (plan.humble && hasSeniority(job)) return false;
  if (plan.noIntern && isInternship(job)) return false;
  if (plan.school && !noDegree.test(job.description || "")) return false;
  if (plan.years !== undefined) {
    const years = asksYears(job);
    if (years === null || years > plan.years) return false;
  }
  return !plan.intern && !plan.early || newcomer(plan, job) > 0;
}
// 3: the title says it is for someone starting out. 2: it's an internship. 1: the posting asks for no more than the limit.
// .5: a relevant role with no clear figure.
export function newcomer(plan, job) {
  const level = jobLevel(job), years = asksYears(job);
  if (years !== null && years > (plan.fresher ? 0 : 2)) return 0;
  if (isInternship(job)) return plan.intern ? 3 : 2;
  if (!plan.early || level && level !== "junior" && level !== "mid") return 0;
  if (level === "junior") return 3;
  return years !== null ? 1 : plan.role ? .5 : 0;
}

// 6: the employer has that name. 5: the title says it as typed. 4.5: by its other name. 4: by a name close to it.
// 3: title, employer and place say it together. 2: half typed, or the text asks for that skill.
// 1.5: only letters it starts with. 1: the text mentions it. 0: something is missing.
export function rankJob(plan, { title, company, name, text }, job, loose = false) {
  if (plan.empty) return 3;
  if (company && company === plan.name) return 6;
  const { role, words } = plan;
  if (!role) return hasWord(title, plan.name, true) && !words.some(term => term.skill) ? plan.field && jobCategory(job) !== plan.field ? 3 : 5 : plan.field && jobCategory(job) === plan.field ? 4 : rankWords(words, title, name, text, job, loose);
  let found = !role.alone && hasWord(title, role.phrase, true) ? role.itself.test(job.title) ? 5 : 3 : 0;
  if (!found) {
    const at = role.names.findIndex(other => hasWord(title, other, true));
    found = at >= 0 ? at < (role.near ?? 99) ? 4.5 : 4 : role.terms && searchRank(role.terms, title, "") === 3 ? 3.5 : 0;
  }
  // A translated name is what a job is called where that language is spoken.
  if (found >= 4 && found < 5 && role.spoken && !readPlaces(job.location).places.some(place => role.spoken.includes(place.country))) found = 2;
  if (!found) return (role.code ? hasWord(text, role.names[0], true) && (!words.length || searchRank(words, name, text, loose)) : searchRank(plan.all, name, text, loose)) ? 1 : 0;
  if (!words.length) return found;
  const others = rankWords(words, title, name, text, job, loose);
  // Beside a role, a word in the title is as good as it gets: "senior", "backend".
  return others >= 4 ? found : others && Math.min(found, others);
}

function rankWords(terms, title, name, text, job, loose) {
  let rank = 4;
  for (const term of terms) {
    let found = 0;
    for (const word of term) {
      found = Math.max(found, hasWord(title, word, true) ? 4 : hasWord(name, word, true) ? 3 : word.length > 2 || loose ? closeTo(name, word) : 0);
      if (found === 4) break;
    }
    // Everyone can excel, and an interaction isn't React.
    if (term.skill && found > 2 && !askedFor(job.title + "\n" + job.company, term.skill)) found = 0;
    if (!found || found < 2 && term.skill) {
      const said = term.some(word => hasWord(text, word, !loose));
      if (!said && !found) return 0;
      if (said) found = !term.skill ? 1 : askedFor(job.description || "", term.skill) || found;
      if (!found) return 0;
    }
    rank = Math.min(rank, term.step && found < 3 ? 1 : found);
  }
  return rank;
}

// A misspelt word is read as the closest one the titles, employers, places and skills use.
function distance(a, b, most) {
  let before = [], last = Array.from({ length:b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
      least = Math.min(least, row[j]);
    }
    if (least > most) return most + 1;
    before = last; last = row;
  }
  return last[b.length];
}
export function vocabulary(names) {
  const words = new Map();
  const add = (text, count) => { for (const word of text.toLowerCase().match(/\p{L}{3,}/gu) || []) words.set(word, (words.get(word) || 0) + count); };
  for (const name of names) add(name, 1);
  for (const name of known.keys()) add(name, 3);
  for (const skill of skills.keys()) add(skill, 3);
  add("remote hybrid online fresher graduate internship junior senior contract freelance temporary experience lpa lakh lakhs lac crore ctc wfh salary degree school pass", 9);
  return words;
}
// "used" counts the postings that write a word that way. Even "manger" is in a few, next to a thousand managers.
export function spelled(typed, words, used) {
  let changed = false;
  const text = typed.replace(/\p{L}{3,}/gu, typedWord => {
    const word = typedWord.toLowerCase();
    if ((words.get(word) || 0) > 2) return typedWord;
    const most = word.length < 8 ? 1 : 2;
    let best, near = most + .5, often = 0;
    for (const [other, count] of words) {
      if (count < 3 || Math.abs(other.length - word.length) > most) continue;
      // A letter left out is likelier than a wrong one, and few get the first one wrong.
      const far = distance(word, other, most) + (other.length === word.length ? .2 : 0) + (other[0] === word[0] ? 0 : .5);
      if (far < near || far === near && count > often) { best = other; near = far; often = count; }
    }
    // Two words typed as one.
    if (!best || near > 1) for (let at = 3; at <= word.length - 3; at++) if ((words.get(word.slice(0, at)) || 0) > 9 && (words.get(word.slice(at)) || 0) > 9) { best = word.slice(0, at) + " " + word.slice(at); break; }
    if (!best || !(near < 1.3 && often > 300) && used(word) > 7) return typedWord;
    changed = true;
    return best;
  });
  return changed ? text : null;
}
