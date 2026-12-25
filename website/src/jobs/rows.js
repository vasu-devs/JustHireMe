// The front page is made of rows. With a résumé, each is one line of it and the jobs that ask for
// what the line shows, under the person's own sentence. Without one, each is a plain topic.
import { sections } from "./fit.js";
import { headingParts } from "./entries.js";
import { jobLevel } from "./facets.js";
import { asksYears } from "./questions.js";
import { remoteLocationMatcher } from "./intent.js";
import { payLabel } from "./pay.js";

// A job that's only loosely related starts no row, and neither do two employers.
const closest = 2, few = 3, most = 4;
const employers = roles => new Set(roles.map(role => role.job.company)).size;
const tally = names => {
  const times = new Map();
  for (const name of names) times.set(name, (times.get(name) || 0) + 1);
  return [...times].sort((a, b) => b[1] - a[1]).map(([name]) => name);
};

// One employer can't fill a row. Their second job waits until everyone has had a turn.
export function spread(roles) {
  const turns = [], times = new Map();
  for (const role of roles) {
    const turn = times.get(role.job.company) || 0;
    times.set(role.job.company, turn + 1);
    (turns[turn] ||= []).push(role);
  }
  return turns.flat();
}

// A line in parts, with the words employers ask for picked out: "Moved jobs to", "Kafka", "on", "Kubernetes".
export function picked(line, words) {
  const found = words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length);
  const parts = found.length ? line.split(new RegExp("(?<![\\p{L}\\p{N}])(" + found.join("|") + ")(?![\\p{L}\\p{N}+#])", "iu")) : [line];
  return parts.map((text, i) => ({ text, on:i % 2 === 1 })).filter(part => part.text);
}

// The person's lines as they stand on their résumé, one after another.
export const linesOf = graph => graph.nodes.filter(node => sections[node.kind]).flatMap(node => node.units);

// "Registered Nurse · St. Brigid Hospital · Mar 2021 – Present" is their job there, not its dates.
function titled({ text, heading }) {
  if (!heading) return { text:text.replace(/[.;]$/, ""), words:[] };
  const { title, detail } = headingParts(text), place = detail.split(" · ")[0];
  return { text:[title, place].filter(Boolean).join(", "), words:[title] };
}

// Roles come closest first. Each stands in one row only, under the line that says the most for it.
export function rowsFor(roles, graph, goal) {
  const close = roles.filter(({ job }) => job.is_open !== false && job.fit && !job.fit.unread && job.fit.score >= closest);
  const units = new Map(linesOf(graph).map(unit => [unit.id, unit])), lines = new Map();
  for (const role of close) for (const { skill, unit } of role.job.fit.proof) {
    if (!units.has(unit)) continue;
    if (!lines.has(unit)) lines.set(unit, new Map());
    lines.get(unit).set(role, [...lines.get(unit).get(role) || [], skill]);
  }
  const taken = new Set(), rows = [];
  const add = (row, found) => {
    found.forEach(role => taken.add(role));
    rows.push({ ...row, count:found.length, employers:employers(found), roles:spread(found) });
  };
  // Each line in turn: the one that says the most for the jobs still left.
  while (rows.length < most) {
    let best;
    for (const [unit, shown] of lines) {
      const left = [...shown].filter(([role]) => !taken.has(role));
      if (rows.some(row => row.id === unit) || employers(left.map(([role]) => role)) < few) continue;
      const worth = left.slice(0, 12).reduce((sum, [role, skills]) => sum + role.job.fit.score * Math.sqrt(skills.length), 0);
      if (!best || worth > best.worth) best = { unit, left, worth };
    }
    if (!best) break;
    const { text, words } = titled(units.get(best.unit)), skills = tally(best.left.flatMap(([, skills]) => skills));
    // A skill can be there in other words. Then the whole line speaks for it.
    const said = skills.filter(skill => picked(text, [skill]).some(part => part.on));
    add({ id:best.unit, kind:"line", text, words:said.length ? said : words }, best.left.map(([role]) => role));
  }
  // Skills on their list that no line shows in use.
  const known = close.filter(role => !taken.has(role) && role.job.fit.listed.length);
  if (employers(known) >= few) {
    const words = tally(known.flatMap(role => role.job.fit.listed)).slice(0, 3), text = words.length > 1 ? words.slice(0, -1).join(", ") + " and " + words.at(-1) : words[0];
    add({ id:"skills", kind:"skills", text:text[0].toUpperCase() + text.slice(1), words }, known);
  }
  const wanted = close.filter(role => !taken.has(role) && role.job.fit.aligned);
  // Someone after the job they already do has one row for it.
  const same = goal ? rows.findIndex(row => row.words.some(word => word.toLowerCase() === goal.trim().toLowerCase())) : -1;
  if (same >= 0) {
    const [row] = rows.splice(same, 1);
    add(row, [...row.roles, ...wanted]);
  } else if (goal && employers(wanted) >= few) add({ id:"goal", kind:"goal", text:goal, words:[goal] }, wanted);
  // What the person has done comes before what they'd like, unless the jobs behind it are much further off.
  const worth = row => row.roles.slice(0, 5).reduce((sum, role) => sum + role.job.fit.score, 0) / Math.min(5, row.roles.length) + (row.kind === "line" ? .3 : 0);
  return rows.sort((a, b) => worth(b) - worth(a));
}

export const without = (rows, passed) => !passed?.size ? rows : rows.map(row => {
  const roles = row.roles.filter(role => !passed.has(role.id));
  return roles.length === row.roles.length ? row : { ...row, roles, count:roles.length, employers:employers(roles) };
});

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
  const open = place && remoteLocationMatcher(place), newest = roles.filter(role => role.job.is_open !== false).map(role => [role, Date.parse(role.job.posted) || 0]).sort((a, b) => b[1] - a[1]).map(([role]) => role);
  const near = new Map(), here = role => {
    if (!near.has(role)) near.set(role, !open || ["local", "remote", "global"].includes(open(role.job)));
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
