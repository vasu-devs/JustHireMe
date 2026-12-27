// The front page. With a résumé it is one list, the job that fits best at the top, and the person's
// skills narrow it. Everyone's jobs are rows of plain topics.
import { sections } from "./fit.js";
import { jobLevel } from "./facets.js";
import { asksYears } from "./questions.js";
import { remoteLocationMatcher } from "./intent.js";
import { payLabel } from "./pay.js";

// The matcher's steps: 4 they could take it now, 3 it's close to what they do, 2 it's their own work but it asks for more than they have.
// Below that a job is only loosely related.
const close = 2, few = 3, page = 24, most = 50, reaching = 10;
const stepOf = role => Math.min(4, Math.floor(role.job.fit?.score || 0));
export const isStretch = role => stepOf(role) === 2;

// Someone with nothing to aim at and next to nothing found is better asked than shown a guess.
export const enoughFor = (best, goal) => best.length >= (goal ? 1 : few);

// Could someone in this country take the job?
const openTo = place => { const open = remoteLocationMatcher(place); return role => ["local", "remote", "global"].includes(open(role.job)); };

// The jobs that fit, best first. Someone whose résumé names no country gets the ones they can take from here, then the rest.
export function bestFor(roles, place) {
  const fits = roles.filter(({ job }) => job.is_open !== false && job.fit?.score >= close).sort((a, b) => b.job.fit.score - a.job.fit.score);
  // Making room for other employers never lifts a job over one the matcher puts a whole step closer.
  const inTurn = roles => [4, 3, 2].flatMap(step => takeTurns(roles.filter(role => stepOf(role) === step)));
  if (!place) return { best:inTurn(fits), place:"", here:null };
  const open = openTo(place), here = new Set(fits.filter(open));
  return { best:[...inTurn([...here]), ...inTurn(fits.filter(role => !here.has(role)))], place, here:new Set([...here].map(role => role.id)) };
}

// The page is a short list, not everything that could fit. The last few places go to the next rung of their own work.
export function shortList(roles) {
  const above = roles.filter(isStretch).slice(0, reaching), rest = roles.filter(role => !isStretch(role)).slice(0, most - above.length), kept = new Set([...rest, ...above]);
  return roles.filter(role => kept.has(role));
}

// An employer's fourth waits for the next page, so one of them can't fill the first.
function takeTurns(roles, most = 3) {
  let left = roles;
  const found = [];
  while (left.length) {
    const times = new Map(), later = [], taken = [];
    for (const role of left) {
      const already = times.get(role.job.company) || 0;
      if (taken.length === page || already === most) { later.push(role); continue; }
      times.set(role.job.company, already + 1);
      taken.push(role);
    }
    // With nobody else left, their jobs simply follow.
    if (taken.length < page) return [...found, ...taken, ...later];
    found.push(...taken);
    left = later;
  }
  return found;
}

export const shownIn = ({ job }) => [...new Set([...job.fit.proof.map(item => item.skill), ...job.fit.listed])];
// Related tools can keep a role in the shortlist without ever becoming
// a direct match, a résumé highlight or a claim in an application.
const relevantTo = (role, related) => {
  const connection = related && role.job.fit.connection, skills = shownIn(role);
  if (!connection) return skills;
  for (const { transfer } of [connection, ...connection.otherTransfers || []])
    if (transfer && !skills.includes(transfer.from)) skills.push(transfer.from);
  return skills;
};
export const asking = (roles, wanted, related = true) => !wanted.length ? roles : roles.filter(role => {
  const has = relevantTo(role, related);
  return wanted.every(skill => has.includes(skill));
});

// The skills worth narrowing by: ones that several of these jobs ask for, and not nearly all of them.
export function skillsIn(roles, limit = 9) {
  const times = new Map();
  for (const role of roles) for (const skill of relevantTo(role, true)) times.set(skill, (times.get(skill) || 0) + 1);
  const useful = [...times].filter(([, count]) => count >= few && count <= roles.length * .9).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([skill]) => skill);
  return useful.length > 1 ? useful : [];
}

// Jobs sit in lanes of so many. When one goes, the next best takes the free place at the end of its lane and every other job stays put.
export function seat(roles, lanes, size, deep) {
  const here = new Map(roles.map(role => [role.id, role]));
  const next = lanes.map(lane => lane.filter(id => here.has(id))), taken = new Set(next.flat()), queue = roles.filter(role => !taken.has(role.id)).map(role => role.id);
  for (const lane of next) while (lane.length < size && queue.length) lane.push(queue.shift());
  while (next.length < deep && queue.length) next.push(queue.splice(0, size));
  return next;
}

// A line in parts, with the words employers ask for picked out: "Moved jobs to", "Kafka", "on", "Kubernetes".
export function picked(line, words) {
  const found = words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length);
  const parts = found.length ? line.split(new RegExp("(?<![\\p{L}\\p{N}])(" + found.join("|") + ")(?![\\p{L}\\p{N}+#])", "iu")) : [line];
  return parts.map((text, i) => ({ text, on:i % 2 === 1 })).filter(part => part.text);
}

// The same for a whole page. Each word is picked out where it first stands.
export function markUp(texts, words) {
  let left = words;
  return texts.map(text => {
    const parts = picked(text, left), found = new Set(parts.filter(part => part.on).map(part => part.text.toLowerCase()));
    left = left.filter(word => !found.has(word.toLowerCase()));
    return parts;
  });
}

// The person's lines as they stand on their résumé, one after another.
export const linesOf = graph => graph.nodes.filter(node => sections[node.kind]).flatMap(node => node.units);

const day = 86400000;
// What anyone might look for first. Each leads to the same jobs through the search and its filters.
const topics = [
  ["new", "New today", ({ job }, now) => now - Date.parse(job.posted) < day, { posted_days:1 }],
  ["week", "New this week", ({ job }, now) => now - Date.parse(job.posted) < 7 * day, { posted_days:7 }],
  ["home", "Work from home", ({ job }) => job.workplace === "Remote", { work_filter:"Remote" }],
  ["pay", "They tell you the pay", ({ job }) => !!payLabel(job.pay), { with_pay:true }],
  ["first", "First job", ({ job }) => ["junior", "intern"].includes(jobLevel(job)) && !/\b(?:senior|sr|lead|manager)\b/i.test(job.title) && (asksYears(job) || 0) < 2, { search_text:"entry level" }],
];
const enough = 12;
export function topicRows(roles, place, now = Date.now()) {
  const open = place && openTo(place), newest = roles.filter(role => role.job.is_open !== false).map(role => [role, Date.parse(role.job.posted) || 0]).sort((a, b) => b[1] - a[1]).map(([role]) => role);
  const near = new Map(), here = role => {
    if (!near.has(role)) near.set(role, !open || open(role));
    return near.get(role);
  };
  const used = new Set(), rows = [];
  for (const [id, text, fits, filters] of topics) {
    if (id === "week" && rows.length) continue;
    // One job from each employer, near ones before any other, and none that another row already shows.
    const pick = (test, seen) => {
      const found = [];
      for (const role of newest) {
        if (found.length === enough) break;
        if (used.has(role) || seen.has(role.job.company) || !fits(role, now) || !test(role)) continue;
        seen.add(role.job.company);
        found.push(role);
      }
      return found;
    };
    const seen = new Set(), close = pick(here, seen), found = close.length < few && open ? [...close, ...pick(role => !here(role), seen)] : close;
    if (found.length < few) continue;
    found.slice(0, 6).forEach(role => used.add(role));
    rows.push({ id, kind:"topic", text, words:[], place:found === close && place || "", filters, roles:found });
  }
  return rows;
}
