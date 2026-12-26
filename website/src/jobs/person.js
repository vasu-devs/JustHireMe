// Where someone stands and which kinds of work they point at, read from their own profile.
import { headingParts, readEntries, readRange, yearsOf } from "./entries.js";
import { closeness, kindOf, plain } from "./kinds.js";

// Time away from work. It is no job, and its months are no experience.
const away = /^\W*(?:planned |family |full[- ]time )?(?:career (?:break|gap)|sabbatical|parental leave|maternity|paternity|carer|caring|family (?:break|leave)|gap year|travell?ing|stay[- ]at[- ]home|homemaker)\b/i;

const roles = /\b(?:engineer|developer|programmer|manager|analyst|associate|scientist|researcher|designer|architect|lead|leader|head|director|officer|assistant|executive|specialist|consultant|advisor|coordinator|technician|nurse|teacher|tutor|intern|trainee|apprentice|representative|clerk|chef|cook|driver|supervisor|administrator|accountant|counsel|lawyer|planner|buyer|recruiter|writer|editor|founder|partner|president|sergeant|csm|sdr|sde|\w+ist)\b/;
// "Acme Analytics — ML Engineer" names the employer first. The title is the part that says what someone does.
function titleIn(heading) {
  const { title, detail } = headingParts(heading), parts = [title, ...detail.split(" · ")].map(part => part.replace(/^(?:designation|role|position|(?:job )?title)\s*:\s*/i, "").replace(/\(\s*\)/g, "").trim()).filter(Boolean);
  const named = part => roles.test(plain(part.split(",")[0])) && !/^(?:company|employer|organi[sz]ation|duration)\s*:/i.test(part);
  return !parts.length || named(parts[0]) || !named(parts[1] || "") ? parts[0] || "" : parts[1];
}
const doctoral = /\b(?:ph\.?\s?d|doctora(?:l|te)|dphil|graduate researcher)\b/i;
const early = /\b(?:intern(?:ship)?s?|(?:graduate|phd|doctoral) (?:researcher|student)|research assistant|trainee|apprentice|volunteer|student|teaching assistant|freelancer?|part[- ]time)\b/i;
const school = /\b(?:b\.?\s?tech|b\.?\s?e\b|b\.?\s?sc|b\.?\s?a\b|bachelor|m\.?\s?tech|m\.?\s?sc|master|mba|ph\.?\s?d|bca|mca|degree|bsn|university|college|institute)/i;
// What a title claims: 5 runs a department, 4 leads without managing or manages a team, 3 is senior and a bit over 2 runs a shift.
const claimed = title => /\b(?:account|art) director\b/i.test(title) ? 3.3 : /\b(?:director|vp|vice president|head of|chief)\b/i.test(title) ? 5 : /\b(?:principal|staff(?! (?:sergeant|nurse|accountant|sgt))|engineering manager)\b/i.test(title) ? 4 : /\b(?:senior|sr|lead)\b/i.test(title) ? 3 : /\bsupervisor\b/i.test(title) ? 2.3 : -1;
const bare = title => title.replace(/\b(?:intern(?:ship)?|trainee|freelance|contract(?:or)?|senior|sr\.?|junior|jr\.?|lead|staff|principal)\b/gi, " ").replace(/\s+/g, " ").replace(/^[\s,–-]+|[\s,–-]+$/g, "");

const studied = [["software", /\b(?:computer (?:science|engineering|applications?)|software|information technology|bca|mca)\b/i], ["accountant", /\b(?:b\.?com|m\.?com|commerce|accounting|finance)\b/i], ["lawyer", /\b(?:law|ll\.?b|ll\.?m)\b/i],
  ["marketing", /\bmarketing\b/i], ["human resources", /\bhuman resources?\b/i], ["mechanical", /\bmechanical\b/i], ["electrical", /\b(?:electrical|electronics)\b/i], ["civil", /\bcivil\b/i], ["biologist", /\b(?:biology|biotech\w*|biochemistry|microbiology|genetics)\b/i],
  ["data scientist", /\b(?:statistics|data science)\b/i], ["supply chain", /\b(?:logistics|supply chain)\b/i], ["designer", /\b(?:interaction|graphic|visual|product) design\b/i], ["chef", /\b(?:culinary|hotel management)\b/i]];
function hints({ introduction = "", education = "" }) {
  const found = [];
  // Short phrases name their work: "Freelance web and mobile developer", "Supply chain", "a position in accounts".
  for (const phrase of introduction.slice(0, 400).split(/[.,;:|·•\n]|\s[-–—]\s/)) {
    const words = /\b(?:position|role|career|job|work|opportunity) (?:in|as)(?: an?| the)? ([^.]{3,40}?)(?= (?:in|at|with|where|that|to)\b|$)/i.exec(phrase)?.[1] || phrase.trim();
    if (words.split(/\s+/).length <= 7 && !/[\d()]/.test(words) && kindOf(words)) found.push({ title:words, weight:.8 });
  }
  if (!found.length) for (const { heading, points } of readEntries(education, "education")) for (const [title, words] of studied) if (words.test([heading, ...points].join(" "))) found.push({ title, weight:.7 });
  return found.slice(0, 3);
}

// `stage` is the rung they stand on: 0 an internship, 1 a first job, 2 a few years in, 3 senior, 4 staff, 5 director. It is null when nothing says.
// `aims` are the kinds of work they could take next, each from 0 to 1 by how strongly the profile says so. `field` is
// the kind it says loudest: what they ask for, or else the job they have.
export function personOf(profile, now = new Date()) {
  const { years:typed = "" } = profile, goal = (profile.goal || "").replace(/^(?:designation|role|position|(?:job )?title)\s*:\s*/i, ""), month = now.getFullYear() * 12 + now.getMonth();
  const listed = readEntries(profile.experience, "experience"), work = listed.map(({ heading }) => ({ heading, span:readRange(heading, now), title:titleIn(heading) })).filter(({ title, heading }) => !away.test(title) && !away.test(heading));
  // A degree whose last year is still ahead.
  const ends = readEntries(profile.education, "education").map(entry => [entry.heading, ...entry.points].join(" ")).filter(text => school.test(text))
    .flatMap(text => [...text.matchAll(/\b(?:19|20)\d{2}\b/g)].map(([year]) => +year));
  // "Expected May 2027", wherever it stands.
  for (const text of [profile.introduction, profile.education, ...work.map(job => job.heading)]) for (const [, year] of (text || "").matchAll(/\b(?:expect\w+|graduat(?:ing|ion)|(?:thesis|dissertation|ph\.?\s?d|doctoral|viva) defen[cs]e|anticipated)\b[^\n]{0,30}?\b(20\d{2})\b/gi)) ends.push(+year);
  const finished = ends.length ? Math.max(...ends) : null, studying = work.some(job => job.span?.current && doctoral.test(job.title)) || finished !== null && (finished > now.getFullYear() || finished === now.getFullYear() && now.getMonth() < 5);

  // Each month at work counts once. An internship, freelancing and work beside a degree count half, and another trade a fifth, up to a year in all.
  const wanted = kindOf(goal), months = new Map(), elsewhere = new Map();
  for (const { heading, span, title } of work) {
    if (!span) continue;
    const kind = kindOf(title), weight = early.test(heading) || studying ? .5 : 1, counted = wanted && kind && closeness(wanted, kind) < .3 && closeness(kind, wanted) < .3 ? elsewhere : months;
    for (let at = span.from; at < span.to; at++) counted.set(at, Math.max(counted.get(at) || 0, weight));
  }
  const dated = work.some(job => job.span), total = spent => [...spent.values()].reduce((sum, weight) => sum + weight, 0) / 12, worked = total(months) + Math.min(1, total(elsewhere) * .2);
  // The number in the profile was counted from the same dates, unless someone changed it.
  const said = String(typed ?? "").trim(), number = said && Number.isFinite(+said) && +said >= 0 ? +said : null;
  const own = number === null || dated && number === yearsOf(listed.map(entry => entry.heading), now) ? null : number;
  const years = studying ? Math.min(own ?? worked, dated ? Math.max(worked, .5) : 1) : own ?? (dated ? worked : finished !== null ? Math.max(0, Math.min(3, now.getFullYear() - finished)) * .5 : null);

  const wantsIntern = /\bintern(?:ship)?\b/i.test(goal), title = Math.max(claimed(goal) >= 3 || !/[,|/;]/.test(goal) ? claimed(goal) : -1, ...work.filter(job => job.span?.current).map(job => claimed(job.title)));
  const earned = years === null ? null : years < 1.5 ? 1 : years < 4.5 ? 2 : years < 9 ? 3 : 3.5;
  // Someone finishing a doctorate starts above a first job.
  const stage = studying && !wantsIntern && doctoral.test([goal, profile.introduction, profile.education, ...work.map(job => job.heading)].join("\n")) ? 1.8 : studying || wantsIntern ? .7 : title < 0 ? earned : earned === null ? title : Math.min(title, earned + 1);

  const aims = new Map(), add = (title, weight, whole = title) => {
    const key = plain(title);
    if (key && !(aims.get(key)?.weight >= weight)) aims.set(key, { title, kind:kindOf(whole) || kindOf(title), weight });
  };
  const several = /[,|/;·&]| and /.test(goal);
  for (const part of goal.split(/\s*[,|/;·]\s*|\s+(?:&|and)\s+/)) if (!several || kindOf(part)) add(bare(part), 1, part);
  if (!aims.size) add(bare(goal), 1, goal);
  // A goal copied word for word from an earlier job is no plan to go back to it. What they do now counts as much.
  const current = work.find(job => job.span?.current), before = work.some(job => job !== current && plain(job.title) === plain(goal) && plain(goal));
  if (before && current && kindOf(current.title)) { for (const aim of aims.values()) aim.weight = .8; add(bare(current.title), 1, current.title); }
  work.forEach(({ title, span }, i) => add(bare(title), span?.current ? .9 : span ? Math.max(.45, .85 - .08 * (month - span.to) / 12) : Math.max(.45, .7 - .1 * i), title));
  // Nothing they did or asked for names a kind of work. What they say about themselves may, and then what they studied.
  if (![...aims.values()].some(aim => aim.kind)) for (const { title, weight } of hints(profile)) add(title, weight);
  // Someone who asks for one kind of work has left the others behind.
  if (goal) { const after = [...aims.values()].filter(aim => aim.weight === 1 && aim.kind).map(aim => aim.kind);
    if (after.length) for (const aim of aims.values()) if (aim.weight < 1 && aim.kind && after.every(kind => closeness(kind, aim.kind) < .45)) aim.weight *= .5; }
  // A goal nobody can place says less than a job somebody can.
  const found = [...aims.values()], strongest = Math.max(...found.filter(aim => aim.kind).map(aim => aim.weight));
  return { years, stage, studying, finished, wantsIntern, done:new Set(work.map(job => kindOf(job.title)).filter(Boolean)), aims:found, field:found.filter(aim => aim.kind && aim.weight === strongest).map(aim => aim.kind) };
}
