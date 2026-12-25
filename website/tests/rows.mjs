import assert from "node:assert/strict";
import test from "node:test";
import { asks, profileGraph } from "../src/jobs/fit.js";
import { placeSummary } from "../src/jobs/places.js";
import { linesOf, picked, rowsFor, spread, topicRows, without } from "../src/jobs/rows.js";

const profile = { full_name:"Riya Nair", goal:"Backend Engineer", skills:"Go, PostgreSQL, Kafka, Redis", introduction:"", projects:"",
  experience:"Backend Engineer · Lantern Pay · Jun 2022 – Present\n• Built a ledger in Go and PostgreSQL.\n• Moved batch jobs to Kafka" };
const graph = profileGraph(profile), units = Object.fromEntries(linesOf(graph).map(unit => [unit.text, unit.id]));
const ledger = units["Built a ledger in Go and PostgreSQL."], moved = units["Moved batch jobs to Kafka"], heading = linesOf(graph).find(unit => unit.heading).id;
let count = 0;
const role = (company, { proof = [], listed = [], score = 3.2, aligned = true, ...more } = {}) => {
  const id = "r" + ++count;
  return { id, openings:[], job:{ id, company, title:"Engineer", location:"Pune, India", workplace:"", posted:"2026-12-20T00:00:00Z", pay:"", is_open:true, fit:{ score, aligned, listed, proof:proof.map(([skill, unit]) => ({ skill, unit })) }, ...more } };
};
const go = ["Go", ledger], sql = ["PostgreSQL", ledger], kafka = ["Kafka", moved];
const shown = rows => rows.map(row => [row.kind, row.text, row.words, row.count]);

test("each row is a line of the résumé, in the person's own words", () => {
  const roles = [role("A", { proof:[go, sql] }), role("B", { proof:[go] }), role("C", { proof:[sql] }), role("D", { proof:[kafka] }), role("E", { proof:[kafka] }), role("F", { proof:[kafka] })];
  assert.deepEqual(shown(rowsFor(roles, graph, profile.goal)), [["line", "Built a ledger in Go and PostgreSQL", ["Go", "PostgreSQL"], 3], ["line", "Moved batch jobs to Kafka", ["Kafka"], 3]]);
});

test("a job stands in one row only, and a row needs three employers", () => {
  const both = role("A", { proof:[go, sql, kafka] }), rows = rowsFor([both, role("B", { proof:[go, sql] }), role("C", { proof:[go] }), role("D", { proof:[kafka] }), role("E", { proof:[kafka] })], graph, "");
  assert.equal(rows.length, 1, "two employers are left for Kafka");
  assert.equal(rows.flatMap(row => row.roles).filter(item => item === both).length, 1);
  assert.deepEqual(rowsFor([1, 2, 3, 4].map(() => role("A", { proof:[go] })), graph, ""), [], "one employer four times is one employer");
});

test("listed skills and the job they want follow, and loose matches are left out", () => {
  const roles = [...["A", "B", "C"].map(company => role(company, { listed:["Redis"] })), ...["D", "E", "F"].map(company => role(company)), ...["G", "H", "I"].map(company => role(company, { aligned:false })), ...["J", "K", "L"].map(company => role(company, { proof:[go], score:1.9 }))];
  assert.deepEqual(shown(rowsFor(roles, graph, profile.goal)), [["skills", "Redis", ["Redis"], 3], ["goal", "Backend Engineer", ["Backend Engineer"], 3]]);
  assert.deepEqual(shown(rowsFor(roles, graph, "")).map(([kind]) => kind), ["skills"]);
  assert.deepEqual(rowsFor([], graph, profile.goal), []);
  assert.deepEqual(rowsFor(["A", "B", "C"].map(company => role(company, { proof:[go], is_open:false })), graph, ""), [], "a closed job starts no row");
});

test("a job heading loses its dates, and is marked when the skill is said in other words", () => {
  const rows = rowsFor(["A", "B", "C"].map(company => role(company, { proof:[["on-call", heading]] })), graph, "");
  assert.deepEqual(shown(rows), [["line", "Backend Engineer, Lantern Pay", ["Backend Engineer"], 3]]);
});

test("only whole words are marked", () => {
  const on = (line, words) => picked(line, words).filter(part => part.on).map(part => part.text);
  assert.deepEqual(on("Django and Go services, going well", ["Go"]), ["Go"]);
  assert.deepEqual(on("Wrote C++ and C at Acme", ["C", "C++"]), ["C++", "C"]);
  assert.deepEqual(on("Ran SEO and content marketing", ["content marketing", "SEO"]), ["SEO", "content marketing"]);
  assert.equal(picked("Built <b>Go</b>", ["Go"]).map(part => part.text).join(""), "Built <b>Go</b>");
  assert.deepEqual(on("Anything", []), []);
});

test("an employer's second job waits its turn", () => {
  const [a, b, c, d] = ["A", "A", "B", "A"].map(company => role(company));
  assert.deepEqual(spread([a, b, c, d]), [a, c, b, d]);
});

test("topics are near and new, never repeat a job, and say so when they aren't near", () => {
  const now = Date.parse("2026-12-25T10:00:00Z"), at = hours => new Date(now - hours * 3600000).toISOString();
  const fresh = "ABCDEFG".split("").map((company, i) => role(company, { posted:at(i + 1), workplace:"Remote", pay:i % 2 ? "$100,000" : "" }));
  const abroad = "KLMNOP".split("").map((company, i) => role(company, { posted:at(i / 2), location:"Berlin, Germany" }));
  const rows = topicRows([...abroad, ...fresh], "India", now);
  assert.deepEqual(rows.map(row => [row.id, row.place]).slice(0, 1), [["new", "India"]]);
  assert.deepEqual(rows[0].roles, fresh, "newest first, and nothing from abroad while there is enough at home");
  const firsts = rows.flatMap(row => row.roles.slice(0, 6));
  assert.equal(new Set(firsts).size, firsts.length);
  assert.equal(topicRows(abroad, "India", now)[0].place, "", "jobs elsewhere aren't said to be in India");
  assert.deepEqual(topicRows(fresh.map(item => ({ ...item, job:{ ...item.job, posted:at(60) } })), "India", now)[0].id, "week", "with nothing from today, this week's");
  assert.deepEqual(topicRows([], "India", now), []);
});

test("a first job asks for no senior and no years", () => {
  const now = Date.parse("2026-12-25T10:00:00Z"), first = (company, title, years = null) => role(company, { title, years, posted:"2026-11-01T00:00:00Z" });
  const right = [first("A", "Junior Analyst"), first("B", "Marketing Intern"), first("C", "Graduate Engineer, entry level", 1)];
  const rows = topicRows([...right, first("D", "Senior Associate Intern Lead"), first("E", "Junior Associate", 2)], "", now);
  assert.deepEqual(rows.map(row => [row.id, row.roles.map(item => item.job.company)]), [["first", ["A", "B", "C"]]]);
});

test("someone after the job they already do has one row for it", () => {
  const roles = [...["A", "B", "C"].map(company => role(company, { proof:[["on-call", heading]] })), ...["D", "E", "F"].map(company => role(company))];
  assert.deepEqual(shown(rowsFor(roles, graph, "backend engineer")), [["line", "Backend Engineer, Lantern Pay", ["Backend Engineer"], 6]]);
});

test("a service that reconciles payments isn't bookkeeping", () => {
  const known = text => profileGraph({ ...profile, experience:text, skills:"" }).nodes.flatMap(node => node.skills || []).join().toLowerCase() + JSON.stringify(asks({ title:"Role", description:"Requirements\n- " + text })).toLowerCase();
  assert.doesNotMatch(known("Built a reconciliation service in Go"), /account reconcil/);
  assert.doesNotMatch(known("Medication reconciliation on a busy ward"), /account reconcil/);
  assert.match(known("Prepared bank reconciliations every month"), /reconcil/);
});

test("the place someone can go to is named first", () => {
  assert.match(placeSummary("Berlin, Germany; Paris, France; London, United Kingdom", 2, "uk"), /^London/);
  assert.match(placeSummary("Berlin, Germany; Paris, France; London, United Kingdom", 2), /^Berlin/);
});

test("saying no to jobs never takes their row away", () => {
  const roles = ["A", "B", "C"].map(company => role(company, { proof:[go] })), rows = rowsFor(roles, graph, "");
  assert.deepEqual(without(rows, new Set([roles[0].id, roles[2].id])).map(row => [row.count, row.employers, row.roles.length]), [[1, 1, 1]]);
  assert.equal(without(rows, undefined), rows);
});
