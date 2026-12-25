// Learns from a collection of postings how close two kinds of work are, and which skills stand beside each other.
//   node scripts/learn-closeness.mjs [feed.br]     data/openings.br by default
// It reads thousands of postings with the page's own model, so it takes minutes. Run it when the kinds in kinds.js or the
// vocabulary in fit.js change, or when the board starts to cover new fields. The page only reads the small table it writes.
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { decodeFeed } from "../server/feed.js";

// The model's files, from this folder instead of the site.
const site = join(import.meta.dirname, "../public"), online = globalThis.fetch;
globalThis.self ||= globalThis;
self.location ||= { origin:"http://site" };
globalThis.fetch = async (url, options) => String(url).startsWith("/models/") ? new Response(readFileSync(join(site, url))) : online(url, options);
registerHooks({ resolve:(name, context, next) => name.startsWith("http://site/") ? { url:pathToFileURL(join(site, name.slice(11))).href, shortCircuit:true } : next(name, context) });
const { load, passage } = await import("../src/jobs/embeddings.js");
const { openIndex, skillNames } = await import("../src/jobs/fit.js");
const { kindNames, kindOf } = await import("../src/jobs/kinds.js");

const { jobs } = decodeFeed(readFileSync(process.argv[2] || join(import.meta.dirname, "../data/openings.br")));
const unit = values => { const length = Math.hypot(...values) || 1; return values.map(value => value / length); };
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);

// Employers repeat themselves. One of them counts a set of skills once, and a kind of work at most fifteen times.
const count = skillNames.length, sets = new Map(), times = new Map(), postings = [];
for (let at = 0; at < jobs.length; at += 200) for (const { job, posting, skills, titled } of openIndex([]).rank.read(jobs.slice(at, at + 200))) {
  const asked = skills.filter(([id, { weight }]) => weight >= 1 || titled.has(id)).map(([id]) => id), kind = kindOf(job.title), key = job.company + "\n" + kind;
  if (asked.length > 1) sets.set(job.company + asked, asked);
  times.set(key, (times.get(key) || 0) + 1);
  if (times.get(key) <= 15) postings.push({ kind, asked, text:passage(job.title, posting.role || posting.qualifications) });
}

const seen = new Float64Array(count), together = Array.from({ length:count }, () => new Float64Array(count));
for (const asked of sets.values()) for (const a of asked) { seen[a]++; for (const b of asked) if (a !== b) together[a][b]++; }
// How much more often two skills are asked for together than chance would have it, and then how alike two skills' company is.
const company = together.map((row, a) => unit(row.map((times, b) => times < 3 ? 0 : Math.max(0, Math.log(times * sets.size / (seen[a] * seen[b]))) * times / (times + 5))));
const rarity = Float64Array.from(seen, times => Math.log((sets.size + 1) / (times + 1)));

const encode = await load(), vectors = new Map(), texts = [...new Set(postings.map(posting => posting.text))].sort((a, b) => a.length - b.length);
for (let at = 0; at < texts.length; at += 8) {
  const batch = texts.slice(at, at + 8);
  (await encode(batch)).forEach((vector, i) => vectors.set(batch[i], vector));
  if (at % 1600 === 0) console.log(at + " of " + texts.length);
}
const middle = new Float64Array(384);
for (const { text } of postings) vectors.get(text).forEach((value, i) => { middle[i] += value / postings.length; });
const groups = new Map(kindNames.map(name => [name, { size:0, work:new Float64Array(384), skills:new Float64Array(count) }]));
for (const { kind, asked, text } of postings) {
  const group = groups.get(kind);
  if (!group) continue;
  group.size++;
  vectors.get(text).forEach((value, i) => { group.work[i] += value - middle[i]; });
  const length = Math.hypot(...asked.map(id => rarity[id])) || 1;
  for (const id of asked) group.skills[id] += rarity[id] / length;
}
for (const group of groups.values()) { group.work = unit(group.work); group.skills = unit(group.skills); }

const percent = value => Math.round(100 * Math.max(0, value));
const kinds = kindNames.map((name, at) => [name, kindNames.slice(0, at).map(other => percent(.5 * Math.max(0, dot(groups.get(name).work, groups.get(other).work)) + .5 * dot(groups.get(name).skills, groups.get(other).skills)))]);
const listed = skillNames.map((_, id) => id).filter(id => seen[id]), place = new Map(listed.map((id, at) => [id, at]));
const skills = listed.map(id => [skillNames[id][0], Math.round(rarity[id] * 10) / 10,
  listed.filter(other => other < id).map(other => [place.get(other), percent(dot(company[id], company[other]))]).filter(([, close]) => close >= 45).flat()]);
const row = value => "  " + JSON.stringify(value);
writeFileSync(join(import.meta.dirname, "../src/jobs/closeness.js"), "// Written by scripts/learn-closeness.mjs from " + jobs.length.toLocaleString("en") + " postings. Don't edit it by hand.\n" +
  "// Everything here works both ways, so it is written once.\n// kinds: a kind of work, and how close it is to each kind before it, out of 100.\n// skills: a skill, how rare it is, and the ones before it that stand beside it: the place in this list, then how close.\n" +
  "export default {\n  kinds:[\n" + kinds.map(row).join(",\n") + "\n  ],\n  skills:[\n" + skills.map(row).join(",\n") + "\n  ],\n};\n");
console.log(postings.length + " postings read, " + sets.size + " sets of skills, " + skills.length + " skills");
kinds.forEach(([name], at) => console.log((name + " " + groups.get(name).size).padEnd(22), kindNames.map((other, i) => [other, i < at ? kinds[at][1][i] : kinds[i][1][at]]).filter(([other]) => other !== name)
  .sort((a, b) => b[1] - a[1]).slice(0, 6).map(pair => pair.join(" ")).join(", ")));
