// Where someone stands and which kinds of work they point at, read from their own profile.
import { headingParts, readEntries, readRange, yearsOf } from "./entries.js";
import { closeness, kindOf, plain } from "./kinds.js";

const early = /\b(?:intern(?:ship)?s?|trainee|apprentice|volunteer|student|teaching assistant|freelancer?|part[- ]time)\b/i;
const school = /\b(?:b\.?\s?tech|b\.?\s?e\b|b\.?\s?sc|b\.?\s?a\b|bachelor|m\.?\s?tech|m\.?\s?sc|master|mba|ph\.?\s?d|bca|mca|degree|bsn|university|college|institute)/i;
// What a title claims: 5 runs a department, 4 leads without managing or manages a team, 3 is senior and a bit over 2 runs a shift.
const claimed = title => /\b(?:director|vp|vice president|head of|chief)\b/i.test(title) ? 5 : /\b(?:principal|staff|engineering manager)\b/i.test(title) ? 4 : /\b(?:senior|sr|lead)\b/i.test(title) ? 3 : /\bsupervisor\b/i.test(title) ? 2.3 : -1;
const bare = title => title.replace(/\b(?:intern(?:ship)?|trainee|freelance|contract(?:or)?|senior|sr\.?|junior|jr\.?|lead|staff|principal)\b/gi, " ").replace(/\s+/g, " ").replace(/^[\s,–-]+|[\s,–-]+$/g, "");

// `stage` is the rung they stand on: 0 an internship, 1 a first job, 2 a few years in, 3 senior, 4 staff, 5 director. It is null when nothing says.
// `aims` are the kinds of work they could take next, each from 0 to 1 by how strongly the profile says so. `field` is
// the kind it says loudest: what they ask for, or else the job they have.
export function personOf(profile, now = new Date()) {
  const { goal = "", years:typed = "" } = profile, month = now.getFullYear() * 12 + now.getMonth();
  const work = readEntries(profile.experience, "experience").map(({ heading }) => ({ heading, span:readRange(heading, now), title:headingParts(heading).title.replace(/\(\s*\)/g, "").trim() }));
  // A degree whose last year is still ahead.
  const ends = readEntries(profile.education, "education").map(entry => [entry.heading, ...entry.points].join(" ")).filter(text => school.test(text))
    .flatMap(text => [...text.matchAll(/\b(?:19|20)\d{2}\b/g)].map(([year]) => +year));
  const finished = ends.length ? Math.max(...ends) : null, studying = finished !== null && (finished > now.getFullYear() || finished === now.getFullYear() && now.getMonth() < 5);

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
  const own = number === null || dated && number === yearsOf(work.map(job => job.heading), now) ? null : number;
  const years = studying ? Math.min(own ?? worked, dated ? Math.max(worked, .5) : 1) : own ?? (dated ? worked : finished !== null ? Math.max(0, Math.min(3, now.getFullYear() - finished)) * .5 : null);

  const wantsIntern = /\bintern(?:ship)?\b/i.test(goal), title = Math.max(claimed(goal), ...work.filter(job => job.span?.current).map(job => claimed(job.title)));
  const earned = years === null ? null : years < 1.5 ? 1 : years < 4.5 ? 2 : years < 9 ? 3 : 3.5;
  const stage = studying || wantsIntern ? .7 : title < 0 ? earned : earned === null ? title : Math.min(title, earned + 1);

  const aims = new Map(), add = (title, weight, whole = title) => {
    const key = plain(title);
    if (key && !(aims.get(key)?.weight >= weight)) aims.set(key, { title, kind:kindOf(whole) || kindOf(title), weight });
  };
  const several = /[,|/;·&]| and /.test(goal);
  for (const part of goal.split(/\s*[,|/;·]\s*|\s+(?:&|and)\s+/)) if (!several || kindOf(part)) add(bare(part), 1, part);
  if (!aims.size) add(bare(goal), 1, goal);
  work.forEach(({ title, span }, i) => add(bare(title), span?.current ? .9 : span ? Math.max(.45, .85 - .08 * (month - span.to) / 12) : Math.max(.45, .7 - .1 * i), title));
  const found = [...aims.values()], strongest = Math.max(...found.map(aim => aim.weight));
  return { years, stage, studying, finished, wantsIntern, aims:found, field:found.filter(aim => aim.kind && aim.weight === strongest).map(aim => aim.kind) };
}
