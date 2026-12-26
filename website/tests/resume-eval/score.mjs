// Compare what came out with what was written, field by field.
//   node score.mjs RAW.json --people DIR [--people DIR] [--show FIELD] [--by template|person] [--json OUT]
// Every fact is right, wrong or missing. Extras that nobody wrote are counted apart, as invented.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2), every = name => args.flatMap((arg, i) => arg === "--" + name ? [args[i + 1]] : []), one = name => every(name)[0];
const people = new Map(every("people").flatMap(dir => readdirSync(dir).filter(name => name.endsWith(".json")).map(name => JSON.parse(readFileSync(dir + "/" + name, "utf8")))).map(person => [person.id, person]));

const norm = text => String(text ?? "").normalize("NFKC").toLowerCase().replace(/\u00ad/g, "").replace(/[‘’´`]/g, "'").replace(/[“”„«»]/g, '"').replace(/[‐‑–—−]/g, "-").replace(/\s+/g, " ").replace(/^[\s,;:·|•-]+|[\s,;:·|.-]+$/g, "").trim();
// Letters and digits alone: a lost space or a changed dash is not a different fact.
const tight = text => norm(text).replace(/[^\p{L}\p{M}\p{N}+#]/gu, "");
const bare = text => tight(text).normalize("NFD").replace(/\p{M}/gu, "");
const words = text => norm(text).match(/[\p{L}\p{M}\p{N}+#]+/gu) || [];
function alike(a, b) {
  const one = words(a), two = words(b), left = new Map();
  for (const word of one) left.set(word, (left.get(word) || 0) + 1);
  let shared = 0;
  for (const word of two) if (left.get(word) > 0) { shared++; left.set(word, left.get(word) - 1); }
  return one.length + two.length ? 2 * shared / (one.length + two.length) : 1;
}
const same = (a, b) => tight(a) === tight(b);
const holds = (text, part) => tight(part) !== "" && tight(text).includes(tight(part));
// A language is the same fact in German or in English, and the site matches on the English names.
const tongues = "deutsch german alemao aleman allemand tedesco duits=german|englisch english ingles anglais inglese engels ingilizce=english|spanisch spanish espanol espanhol espagnol spagnolo spaans=spanish|franzosisch french frances francais francese frans=french|italienisch italian italiano italien italiaans=italian|portugues portuguese portugiesisch portugais portoghese portugees=portuguese|polnisch polish polonais=polish|turkisch turkish turkce turc=turkish|russisch russian russe ruso russo=russian|niederlandisch dutch neerlandais nederlands holandes=dutch|arabisch arabic arabe=arabic|chinesisch chinese mandarin mandarim chinois=mandarin"
  .split("|").flatMap(row => { const [names, english] = row.split("="); return names.split(" ").map(name => [name, english]); });
const inEnglish = new Map(tongues), tongue = name => inEnglish.get(bare(name).split(/(?=\()/)[0]) || tight(name);
const link = text => norm(text).replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");

const now = { year:2026, month:12 };
const month = (iso, end) => { if (iso === "present") return now.year * 12 + now.month; const [year, at] = iso.split("-").map(Number); return year * 12 + (at ? at - 1 + (end ? 1 : 0) : 0); };
function worked(jobs) {
  const real = jobs.filter(job => !/intern|praktik|werkstudent|estagi|stage|trainee|apprentice|auszubild|becari/i.test(job.title));
  let total = 0, reached = -Infinity;
  for (const [from, to] of (real.length ? real : jobs).filter(job => job.start && job.end).map(job => [month(job.start), month(job.end, true)]).sort((a, b) => a[0] - b[0])) { total += Math.max(0, to - Math.max(from, reached)); reached = Math.max(reached, to); }
  return total / 12;
}

const fields = ["name", "email", "phone", "location", "headline", "link", "years", "summary", "job title", "employer", "job dates", "job bullets", "degree", "school", "school year", "project name", "project bullets", "skills", "certificates", "awards"];
const tally = new Map(fields.map(field => [field, { right:0, wrong:0, missing:0, invented:0 }])), notes = [], groupsOf = new Map();
let clean = 0, usable = 0, leaks = 0, refused = 0, read = 0;

const results = JSON.parse(readFileSync(args[0], "utf8"));
for (const item of results) {
  const person = people.get(item.person), group = one("by") && item[one("by")], own = { right:0, all:0 };
  const mark = (field, verdict, want, got) => {
    tally.get(field)[verdict]++;
    if (verdict !== "invented") { own.all++; if (verdict === "right") own.right++; }
    if (verdict !== "right") notes.push({ field, verdict, file:item.file, want, got });
    bad.add(verdict === "right" ? "" : field);
  };
  const bad = new Set(), omits = new Set(item.omits);
  const profile = item.profile || {}, seen = item.understood || { experience:[], projects:[], education:[], certificates:[], awards:[] };
  if (item.error) { refused++; notes.push({ field:"refused", verdict:"missing", file:item.file, want:"", got:item.error }); } else read++;
  const plain = (field, want, got, right = same(want, got)) => mark(field, right ? "right" : got ? "wrong" : "missing", want, got);

  plain("name", person.name, profile.full_name, norm(person.name) === norm(profile.full_name));
  if (person.email && !omits.has("email")) plain("email", person.email, profile.email);
  if (person.phone && !omits.has("phone")) plain("phone", person.phone, profile.phone, person.phone.replace(/\D/g, "") === String(profile.phone || "").replace(/\D/g, ""));
  if (person.place.city && !omits.has("place")) {
    const got = profile.region || "", right = [person.place.city, ...person.place.also || []].some(name => bare(name) && bare(got).includes(bare(name)));
    mark("location", right ? "right" : !got || bare(got) === bare(person.place.country) ? "missing" : "wrong", person.place.printed, got);
  }
  const latest = person.experience.filter(job => job.end === "present").concat(person.experience.slice(0, 1)).map(job => job.title);
  if (person.headline && !omits.has("headline")) plain("headline", person.headline, profile.goal, same(person.headline, profile.goal) || person.headline.split(/\s*[|·•]\s*| [–—-] /).some(part => same(part, profile.goal)));
  else if (latest.length) plain("headline", "(none printed) " + latest[0], profile.goal, latest.some(title => same(title, profile.goal)));
  else if (profile.goal) mark("headline", "invented", "", profile.goal);
  const links = person.links.map(link);
  if (links.length && !omits.has("links")) plain("link", person.links.join(" "), profile.portfolio, links.includes(link(profile.portfolio || "")));
  else if (profile.portfolio) mark("link", "invented", "", profile.portfolio);
  const long = worked(person.experience), stated = [...(person.summary + " " + person.headline).matchAll(/\b(\d{1,2})\b/g)].map(match => +match[1]);
  if (long > .4) plain("years", long.toFixed(1), profile.years, Boolean(profile.years) && (Math.abs(profile.years - long) <= (item.precision === "year" ? 1.5 : .75) || stated.includes(+profile.years)));
  else if (+profile.years > .5) mark("years", "invented", "", profile.years);
  if (person.summary && !omits.has("summary")) {
    const share = alike(person.summary.slice(0, 1800), profile.introduction);
    mark("summary", share >= .95 ? "right" : !profile.introduction ? "missing" : "wrong", person.summary, profile.introduction);
  } else if (profile.introduction) mark("summary", "invented", "", profile.introduction);

  // Pair each written entry with the one that came out most like it.
  function pair(wanted, found, near) {
    const scores = wanted.flatMap((want, i) => found.map((got, j) => ({ i, j, score:near(want, got) }))).filter(({ score }) => score > .3).sort((a, b) => b.score - a.score || a.i - b.i || a.j - b.j), left = new Map(), right = new Set();
    for (const { i, j } of scores) if (!left.has(i) && !right.has(j)) { left.set(i, j); right.add(j); }
    return { got:wanted.map((_, i) => found[left.get(i)]), extra:found.filter((_, j) => !right.has(j)) };
  }
  const every = Object.values(seen).flat().flatMap(entry => [entry.heading, ...entry.points]);
  function bullets(field, wanted, got, also = "") {
    const points = got?.points || [];
    for (const want of wanted) mark(field, points.some(point => same(point, want)) ? "right" : every.some(text => holds(text, want) || tight(text).length > 12 && holds(want, text)) ? "wrong" : "missing", want, points.find(point => alike(point, want) > .5));
    // The pages print a job's tools as one more line. That is the résumé's own text, never an invention.
    for (const point of points) if (!holds(also, point) && !holds(point, also) && !wanted.some(want => same(point, want) || holds(want, point) || holds(point, want))) mark(field, "invented", got.heading, point);
  }
  const jobs = [...person.experience, ...omits.has("volunteering") ? [] : person.volunteering];
  const when = (job, got) => {
    const start = job.start || job.end, end = job.end || job.start;
    if (!start) return null;
    const year = item.precision === "year";
    if (job.start && job.end && job.start !== job.end && !(year && job.start.slice(0, 4) === job.end.slice(0, 4))) {
      if (!got?.range) return got && /\d{4}/.test(got.dates) ? "wrong" : "missing";
      const { from, to, current } = got.range, near = (iso, at, last) => year || !iso.includes("-") ? Math.floor((at - (last && at % 12 === 0 && iso.includes("-") ? 1 : 0)) / 12) === +iso.slice(0, 4) : at === month(iso, last);
      return near(start, from) && (end === "present" ? current : !current && near(end, to, true)) ? "right" : "wrong";
    }
    return !got?.dates ? "missing" : got.dates.includes(start.slice(0, 4)) || end === "present" ? "right" : "wrong";
  };
  const { got, extra } = pair(jobs, seen.experience, (job, entry) => {
    const shared = job.bullets.filter(bullet => entry.points.some(point => same(point, bullet) || holds(point, bullet))).length;
    return (holds(entry.heading, job.title) ? 1 : alike(entry.title, job.title) * .6) + (holds(entry.heading, job.employer) ? 1 : 0) + (when(job, entry) === "right" ? 1 : 0) + (job.bullets.length ? 1.5 * shared / job.bullets.length : 0) - .8;
  });
  jobs.forEach((job, i) => {
    const entry = got[i];
    mark("job title", !entry?.title ? "missing" : same(entry.title, job.title) ? "right" : "wrong", job.title, entry?.heading);
    if (job.employer) {
      const name = entry?.employer || "", short = job.employer.replace(/\s*\([^)]*\)$/, "").split(/,\s/)[0];
      mark("employer", !name ? "missing" : same(name, job.employer) || same(name, short) ? "right" : "wrong", job.employer, name ? name + "  <  " + entry.heading : entry?.heading);
    }
    const verdict = when(job, entry);
    if (verdict) mark("job dates", verdict, job.start + " to " + job.end, entry?.heading);
    bullets("job bullets", job.bullets, entry);
  });
  for (const entry of extra) mark("job title", "invented", "", entry.heading || entry.points[0]);

  const schools = pair(person.education, seen.education, (school, entry) => { const text = [entry.heading, ...entry.points].join(" "); return (holds(text, school.degree) ? 1 : 0) + (holds(text, school.school) ? 1 : 0) + (school.end && text.includes(school.end.slice(0, 4)) ? .4 : 0); });
  person.education.forEach((school, i) => {
    const entry = schools.got[i], text = entry ? [entry.heading, ...entry.points].join(" ") : "", anywhere = every.join(" ");
    for (const [field, want] of [["degree", school.degree], ["school", school.school], ["school year", (school.end || school.start || "").slice(0, 4)]])
      if (want) mark(field, holds(text, want) ? "right" : field !== "school year" && holds(anywhere, want) ? "wrong" : text && field === "school year" && /(?:19|20)\d{2}/.test(text) ? "wrong" : "missing", want, entry?.heading);
  });
  for (const entry of schools.extra) mark("degree", "invented", "", entry.heading || entry.points[0]);

  if (!omits.has("projects")) {
    const found = pair(person.projects, seen.projects, (project, entry) => (holds(entry.heading, project.name) ? 1 : 0) + (project.bullets.length ? project.bullets.filter(bullet => entry.points.some(point => holds(point, bullet))).length / project.bullets.length : 0));
    person.projects.forEach((project, i) => {
      const entry = found.got[i];
      mark("project name", entry && same(entry.title, project.name) ? "right" : entry?.heading ? "wrong" : "missing", project.name, entry?.heading);
      bullets("project bullets", project.bullets, entry, project.link);
    });
    for (const entry of found.extra) mark("project name", "invented", "", entry.heading || entry.points[0]);
  }
  for (const kind of ["certificates", "awards"]) if (!omits.has(kind)) {
    for (const { name } of person[kind]) mark(kind, seen[kind].some(entry => holds([entry.heading, ...entry.points].join(" "), name)) ? "right" : every.some(text => holds(text, name)) ? "wrong" : "missing", name, "");
    for (const entry of seen[kind]) { const text = [entry.heading, ...entry.points].join(" "); if (!person[kind].some(({ name }) => holds(text, name))) mark(kind, "invented", "", text); }
  }

  const page = JSON.stringify([person.summary, person.headline, person.experience, person.projects, person.education, person.certificates, person.awards, person.volunteering, person.interests]);
  if (!omits.has("skills")) {
    const wanted = person.skills.flatMap(({ items }) => items), spoken = omits.has("languages") ? [] : person.languages.map(({ name }) => name);
    const pieces = name => [name, name.replace(/\s*\([^)]*\)/g, ""), ...name.match(/\(([^)]*)\)/)?.[1].split(/[,;/]/) || []].map(tight).filter(Boolean);
    const out = item.skills || [], have = new Set(out.map(({ name }) => tight(name))), allowed = new Set([...wanted.flatMap(pieces), ...spoken.map(tight), ...spoken.map(tongue)]);
    const heard = new Set(out.map(({ name }) => tongue(name)));
    for (const name of wanted) mark("skills", pieces(name).slice(0, 2).some(piece => have.has(piece)) ? "right" : "missing", name, "");
    for (const name of spoken) mark("skills", have.has(tight(name)) || heard.has(tongue(name)) ? "right" : "missing", name, "");
    // A tool named in the work itself is fair to list. A stray phrase is not.
    for (const { name, known } of out) if (!allowed.has(tight(name)) && !(known && holds(page, name.replace(/s$/, "")))) mark("skills", "invented", "", name);
  }
  const all = JSON.stringify([...Object.values(profile)]);
  for (const [label, value] of person.personal) if (tight(value).length > 4 && !holds(page + person.place.printed + person.name, value) && holds(all, value)) { leaks++; notes.push({ field:"private", verdict:"leaked", file:item.file, want:label, got:value }); }

  const matters = ["name", "email", "phone", "location", "job title", "employer", "job dates"];
  if (!item.error && !matters.some(field => bad.has(field))) usable++;
  if (!item.error && ![...bad].some(Boolean)) clean++;
  if (group) { const sum = groupsOf.get(group) || { right:0, all:0 }; sum.right += own.right; sum.all += own.all; groupsOf.set(group, sum); }
}

const percent = (n, all) => all ? (100 * n / all).toFixed(1).padStart(6) : "     –";
const total = { right:0, wrong:0, missing:0, invented:0 }, rows = {};
console.log("field".padEnd(17) + "facts   right%  wrong% missing%  invented");
for (const [field, sum] of tally) {
  const all = sum.right + sum.wrong + sum.missing;
  for (const key in total) total[key] += sum[key];
  rows[field] = { facts:all, ...sum };
  console.log(field.padEnd(17) + String(all).padStart(5) + "  " + percent(sum.right, all) + "  " + percent(sum.wrong, all) + "   " + percent(sum.missing, all) + String(sum.invented).padStart(10));
}
const all = total.right + total.wrong + total.missing;
console.log("ALL FACTS".padEnd(17) + String(all).padStart(5) + "  " + percent(total.right, all) + "  " + percent(total.wrong, all) + "   " + percent(total.missing, all) + String(total.invented).padStart(10));
console.log(`files ${results.length}, refused ${refused}; name, contact and every job right in ${usable} (${percent(usable, results.length).trim()}%); nothing to fix at all in ${clean}; private facts let through ${leaks}`);
if (one("by")) for (const [name, { right, all }] of [...groupsOf].sort((a, b) => a[1].right / a[1].all - b[1].right / b[1].all)) console.log("  " + percent(right, all) + "%  " + name);
if (one("show")) for (const note of notes.filter(({ field, file }) => (one("show") === "all" || field === one("show")) && (!one("file") || file.includes(one("file"))))) console.log(`${note.verdict.padEnd(8)} ${note.file}${one("show") === "all" ? " [" + note.field + "]" : ""}\n    want ${String(note.want).slice(0, 150)}\n    got  ${String(note.got ?? "").slice(0, 200)}`);
if (one("json")) writeFileSync(one("json"), JSON.stringify({ rows, total, files:results.length, refused, usable, clean, leaks }, null, 1));
