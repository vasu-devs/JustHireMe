// The collector reads each posting once, and the page ranks from what it noted. Everyone and every employer here is invented.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { brotliDecompressSync } from "node:zlib";
import { bundled, described } from "../server/archive.js";
import { encodeFeed } from "../server/feed.js";
import { minePhrases } from "../server/phrases.js";
import { adopt, jobsNaming, withFacts } from "../src/jobs/facts.js";
import { asks, openIndex, profileGraph, reader, withEvidence } from "../src/jobs/fit.js";
import { fixture } from "./board-fixture.mjs";

const now = Date.parse("2026-12-25T10:00:00Z"), read = reader(now);
const post = (title, description, more = {}) => ({ id:title, title, company:"Acme", location:"Pune, India", workplace:"Hybrid", commitment:"Full-time", posted:"2026-12-20T00:00:00Z", is_open:true, description, ...more });
const tricky = [
  post("Python Engineer", "Requirements\nReact, Vue or Angular is required.\nPython and Go are required.\nNice to have\nKafka and Redis"),
  post("Nurse, Night Shift", "Requirements\n• 2+ years of nursing or 5 years of patient care\n• Fluent in German\nWe can't sponsor visas for this role.\nTraining is provided."),
  post("Recruiter", "Recruiting and training for our sales team. Required: Excel, SQL/Python."),
  post("Graduate Analyst (Remote)", "Open to new grads. Must be authorized to work in the US. Excel, Tableau or Power BI is required.", { workplace:"Remote", location:"Remote - US" }),
  post("Staff Data Engineer", "8 years of experience with Spark, Snowflake and Airflow. Figma is not required.", { company:"Figma", posted:"2026-03-01T00:00:00Z" }),
  post("Sales Manager", ""),
];
const people = [
  { full_name:"Asha Rao", goal:"Backend Engineer", region:"Pune, India", years:"4", skills:"Go, Python, PostgreSQL, Vue, Kafka", priorities:"Docker", experience:"Backend Engineer · Lantern Pay · 2022 – Present\n• Built a ledger in Go and PostgreSQL\n• Moved batch jobs to Kafka", projects:"", introduction:"" },
  { full_name:"Tom Ellis", goal:"Data Analyst", region:"Chicago, IL", years:"1", skills:"Excel, SQL, Tableau", experience:"", projects:"Sales board\nBuilt it in Tableau with SQL", introduction:"" },
  { full_name:"Mina Park", goal:"", region:"", years:"", skills:"React, TypeScript, patient care", experience:"", projects:"", introduction:"" },
];
// What a list says, without the lines only a posting has.
const said = ({ id, matches, fit:{ checks, excerpt, brief, requirement, ...fit } }) => ({ id, matches, ...fit, years:requirement?.minimum });
const sent = async (jobs, change = list => list) => { const list = change(JSON.parse(JSON.stringify(withFacts({ jobs }, read)))); return { fine:adopt(list), jobs:list.jobs.map(({ description, ...job }, n) => ({ ...job, n })) }; };

test("a list ranks every job as its posting would, for anyone", async () => {
  const jobs = [...(await fixture(now)).jobs, ...tricky], list = await sent(jobs);
  assert.equal(list.fine, true);
  for (const person of people) {
    const full = openIndex(jobs, now).rank(person), brief = openIndex(list.jobs, now).rank(person);
    assert.deepEqual(brief.map(said), full.map(said), person.full_name);
    assert.deepEqual(brief.map(row => row.fit.band === "direct"), full.map(row => row.fit.band === "direct"));
  }
  for (const [i, job] of jobs.entries()) {
    const { checks, requirement, ...full } = asks(job), { checks:_, requirement:years, ...brief } = asks(list.jobs[i]);
    assert.deepEqual(brief, full, job.title);
    assert.equal(years?.minimum, requirement?.minimum);
  }
});

test("a list from another day keeps its own numbers, and one of another shape ranks nothing", async () => {
  const [person] = people, plain = await sent(tricky), order = list => openIndex(list.jobs, now).rank(person).map(said);
  const moved = await sent(tricky, list => {
    const { skills, kinds } = list.facts, last = skills.length - 1, end = kinds.length - 1;
    list.facts = { ...list.facts, skills:[...skills].reverse(), kinds:[...kinds].reverse() };
    for (const { facts } of list.jobs) { facts[0] = facts[0].map(skill => (last - (skill >> 4)) * 16 + skill % 16); facts[3] = facts[3].map(kind => kind < 0 ? kind : end - kind); }
    return list;
  });
  assert.equal(moved.fine, true);
  assert.deepEqual(order(moved), order(plain));
  const gone = await sent(tricky, list => { list.facts.skills[list.facts.skills.indexOf("Python")] = "Something new"; return list; });
  assert.ok(openIndex(gone.jobs, now).rank(person).every(row => !row.matches.includes("Python")), "a skill this page doesn't know is left out");
  assert.equal((await sent(tricky, list => ({ ...list, facts:{ ...list.facts, version:99 } }))).fine, false);
  assert.equal((await sent(tricky, ({ facts, ...list }) => list)).fine, false);
  assert.equal((await sent(tricky, list => { delete list.jobs[2].facts; return list; })).fine, false);
});

test("an open job shows the lines behind its match, and says the same as its card", async () => {
  const [person] = people, graph = profileGraph(person), list = await sent(tricky), [card] = openIndex(list.jobs, now).rank(person, graph), board = { profile:person, graph };
  assert.equal(card.fit.brief, true);
  assert.equal(withEvidence(card, board), card, "nothing more to say until the posting is here");
  const open = withEvidence({ ...card, description:tricky[0].description }, board);
  assert.equal(open.fit.brief, false);
  assert.ok(open.fit.excerpt);
  assert.deepEqual([open.fit.proof, open.fit.missing, open.fit.gaps, open.fit.hurdles], [card.fit.proof, card.fit.missing, card.fit.gaps, card.fit.hurdles]);
  assert.equal(withEvidence(open, board), open);
});

test("skills our own list doesn't know come from what several employers call one", () => {
  const firms = ["Oak", "Elm", "Ash", "Fir", "Yew", "Bay", "Box"], filler = [...Array(40)].map((_, i) => post("Clerk " + i, "Answer the phone and open the post.", { company:"Firm " + i }));
  const more = ["general ledger", "first aid", "high voltage"].flatMap(name => firms.slice(0, 5).map(company => post(name + " " + company, "Requirements\nExperience with " + name + ".\nGeneral and first impressions count.", { company })));
  assert.deepEqual(["general ledger", "first aid", "high voltage"].map(name => jobsNaming(minePhrases([...more, ...filler, ...filler.map((job, i) => ({ ...job, company:"Shop " + i }))]), name).size), [5, 5, 5]);
  const jobs = [...firms.map((company, i) => post("Accountant " + i, i < 4 ? "Requirements\nExperience with month-end close and GST." : "Month-end close happens here." + (i < 6 ? "\nNice to have\nExperience with LedgerKit" : ""), { company })), ...filler];
  const words = minePhrases(jobs);
  assert.deepEqual([...jobsNaming(words, "Month-End Close")], [[0, 1.5], [1, 1.5], [2, 1.5], [3, 1.5], [4, 1], [5, 1], [6, 1]]);
  assert.deepEqual([...jobsNaming(words, "ledgerkit")], [[4, .35], [5, .35]], "a name needs only two employers");
  assert.ok(Object.values(words).every(Boolean), "a skill nobody asks for isn't sent");
  for (const name of ["phone", "Excel", "constructor", "", "nobody asks for this"]) assert.equal(jobsNaming(words, name).size, 0, name);
  assert.equal(jobsNaming(undefined, "gst").size, 0);

  const person = { full_name:"Leena Shah", goal:"Accountant", region:"India", years:"3", skills:"GST, month-end close", priorities:"LedgerKit", experience:"Accountant · Oak Books · 2023 – Present\n• Ran the month-end close", projects:"", introduction:"" };
  const { jobs:list } = JSON.parse(JSON.stringify(withFacts({ jobs }, read))), slim = list.map(({ description, ...job }, n) => ({ ...job, n }));
  adopt({ ...withFacts({ jobs }, read), jobs:slim });
  const index = openIndex(slim, now), known = index.rank(person, undefined, { phrases:words }), blind = index.rank(person), full = openIndex(jobs, now).rank(person);
  assert.deepEqual(known.slice(0, 7).map(said), full.slice(0, 7).map(said));
  assert.deepEqual(known[0].fit.proof.map(item => item.skill), ["month-end close"]);
  assert.deepEqual([known[0].fit.listed, known[4].fit.focus, blind[0].fit.proof], [["GST"], ["LedgerKit"], []]);
});

test("the copy that ships with a release ranks as fast as a fresh list", async () => {
  const { jobs } = await fixture(now);
  const folder = await mkdtemp(join(tmpdir(), "jhm-copy-")), file = pathToFileURL(join(folder, "openings.br"));
  try {
    const { feed, phrases } = described({ checked:new Date(now).toISOString(), retentionDays:30, boards:[], jobs });
    await writeFile(file, encodeFeed({ ...feed, phrases }));
    const copy = await bundled(file), list = JSON.parse(brotliDecompressSync(await copy.list()));
    assert.equal(list.phrases, undefined, "the file about skills is a download of its own");
    assert.ok(adopt(list));
    assert.deepEqual(JSON.parse(brotliDecompressSync(await copy.part("skills", copy.meta.revision))), { revision:copy.meta.revision, phrases });
    assert.equal(await copy.part("skills", "another day"), undefined);
  } finally { await rm(folder, { recursive:true }); }
});

test("a list with a skill this page doesn't know keeps the others apart", async () => {
  const { jobs, fine } = await sent([tricky[0]], list => { list.facts.skills = list.facts.skills.map(name => name === "Angular" ? "Something newer" : name); return list; });
  assert.ok(fine);
  assert.deepEqual(asks(jobs[0]).needs, ["React or Vue", "Python", "Go"]);
  const bare = { ...jobs[0], facts:[] };
  assert.deepEqual([asks(bare).needs, openIndex([bare], now).rank(people[0]).length], [[], 1], "a posting that says nothing is still a job");
});

test("someone's own skills are looked up on data saver too, and never named in an address", async t => {
  const asked = [], revision = "a".repeat(36), graph = profileGraph({ ...people[2], skills:"React, triage" }), id = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable:true, value:{ connection:{ saveData:true } } });
  t.after(() => Object.defineProperty(globalThis, "navigator", id));
  t.mock.method(globalThis, "fetch", async address => { asked.push(address); return new Response(JSON.stringify({ revision, phrases:{ triage:"2" } })); });
  const { phrasesFor, prepare } = await import("../src/jobs/phrases.js");
  prepare(revision);
  assert.equal(phrasesFor(revision, { graph:profileGraph({ ...people[2], skills:"React" }), profile:{} }), undefined);
  assert.deepEqual(asked, [], "nothing is fetched ahead, or for someone whose skills we know");
  assert.deepEqual(await phrasesFor(revision, { graph, profile:{} }), { triage:"2" });
  await phrasesFor(revision, { graph, profile:{} });
  assert.deepEqual(asked, ["/api/openings?part=skills&revision=" + revision]);
});
