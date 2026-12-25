import assert from "node:assert/strict";
import test from "node:test";
import { asks, profileGraph } from "../src/jobs/fit.js";
import { placeSummary } from "../src/jobs/places.js";
import { asking, bestFor, enoughFor, linesOf, markUp, picked, seat, skillsIn, topicRows } from "../src/jobs/rows.js";

const profile = { full_name:"Riya Nair", goal:"Backend Engineer", skills:"Go, PostgreSQL, Kafka, Redis", introduction:"", projects:"",
  experience:"Backend Engineer · Lantern Pay · Jun 2022 – Present\n• Built a ledger in Go and PostgreSQL.\n• Moved batch jobs to Kafka" };
let count = 0;
const role = (company, { proof = [], listed = [], score = 3.2, aligned = true, ...more } = {}) => {
  const id = "r" + ++count;
  return { id, openings:[], job:{ id, company, title:"Engineer", location:"Pune, India", workplace:"", posted:"2026-12-20T00:00:00Z", pay:"", is_open:true, fit:{ score, aligned, listed, proof:proof.map(skill => ({ skill })) }, ...more } };
};
const names = roles => roles.map(role => role.job.company).join(""), ids = roles => roles.map(role => role.id);

test("the jobs that fit are one list, and each fits no better than the one before", () => {
  const roles = [role("A", { score:2.4 }), role("B", { score:4.1 }), role("C", { score:1.9 }), role("D", { score:3.3 }), role("E", { score:4.6, is_open:false }), role("F", { score:3.2 })];
  assert.equal(names(bestFor(roles, "").best), "BDFA", "a loose match and a closed job are left out");
  roles[1].job.fit.unread = true;
  assert.equal(names(bestFor(roles, "").best), "DFA", "a job nobody has read makes no claim");
});

test("an employer's fourth job waits a page, and none is lost", () => {
  const roles = [...Array(6)].map((_, i) => role("A", { score:3.99 - i / 100 })), others = [...Array(30)].map((_, i) => role("B" + i, { score:3.9 - i / 100 })), { best } = bestFor([...others, ...roles], "");
  assert.deepEqual(ids(best.slice(0, 4)), ids([...roles.slice(0, 3), others[0]]));
  assert.equal(best.slice(0, 24).filter(item => item.job.company === "A").length, 3);
  assert.deepEqual(ids(best.slice(24, 27)), ids(roles.slice(3)));
  assert.equal(new Set(best).size, 36);
  const loose = role("C", { score:2.9 });
  assert.equal(bestFor([loose, ...roles], "").best.at(-1), loose, "a job a step further off never passes them");
  assert.deepEqual(ids(bestFor(roles, "").best), ids(roles), "with nobody else to show, the order is untouched");
});

test("someone who names no country gets the jobs they can take first", () => {
  const roles = [role("A", { score:4.5, location:"Berlin, Germany" }), role("B", { score:2.5 }), role("C", { score:3.5 })], { best, here } = bestFor(roles, "India");
  assert.equal(names(best), "CBA");
  assert.deepEqual([...here], ids([roles[2], roles[1]]));
  assert.equal(names(bestFor(roles, "").best), "ACB");
});

test("the skills to narrow by are ones that narrow, commonest first", () => {
  const roles = [["Go", "SQL"], ["Go", "SQL"], ["Go", "SQL"], ["Go"], ["Go"], ["Kafka"], ["Kafka"], ["Redis"], ["Kafka", "Redis"], ["Go", "Redis"]].map((proof, i) => role("C" + i, i % 2 ? { proof } : { listed:proof }));
  assert.deepEqual(skillsIn(roles), ["Go", "SQL", "Kafka", "Redis"]);
  assert.deepEqual(skillsIn(roles, 2), ["Go", "SQL"]);
  assert.deepEqual(skillsIn(roles.slice(0, 5)), [], "one that every job asks for, and nothing to set beside the other");
  assert.equal(names(asking(roles, ["Go", "Redis"])), "C9");
  assert.equal(asking(roles, []), roles);
  assert.ok(enoughFor(roles.slice(0, 1), "Nurse") && !enoughFor(roles.slice(0, 2), "") && !enoughFor([], "Nurse"));
});

test("saying no to a job brings in the next best and moves nothing else", () => {
  const roles = "abcdefghij".split("").map(id => ({ id })), first = seat(roles, [], 3, 2), off = id => roles.filter(item => item.id !== id);
  assert.deepEqual(first, [["a", "b", "c"], ["d", "e", "f"]]);
  assert.deepEqual(seat(off("b"), first, 3, 2), [["a", "c", "g"], ["d", "e", "f"]]);
  assert.deepEqual(seat(roles, first, 3, 9), [...first, ["g", "h", "i"], ["j"]], "showing more leaves the jobs already there");
  assert.deepEqual(first, [["a", "b", "c"], ["d", "e", "f"]], "what stood there before isn't changed");
  assert.deepEqual(seat([], first, 3, 2), [[], []]);
  assert.deepEqual(seat(roles.slice(0, 2), [], 3, 5), [["a", "b"]]);
});

test("the page is marked once for each word", () => {
  const on = lines => lines.map(parts => parts.filter(part => part.on).map(part => part.text));
  const lines = [profile.goal, "Backend Engineer, Lantern Pay", "Built a ledger in Go and PostgreSQL.", profile.skills];
  assert.deepEqual(on(markUp(lines, ["Backend Engineer", "Go", "PostgreSQL", "Kafka"])), [["Backend Engineer"], [], ["Go", "PostgreSQL"], ["Kafka"]]);
  assert.deepEqual(on(markUp(lines, [])), [[], [], [], []]);
  assert.equal(linesOf(profileGraph(profile)).length, 3);
});

test("only whole words are marked", () => {
  const on = (line, words) => picked(line, words).filter(part => part.on).map(part => part.text);
  assert.deepEqual(on("Django and Go services, going well", ["Go"]), ["Go"]);
  assert.deepEqual(on("Wrote C++ and C at Acme", ["C", "C++"]), ["C++", "C"]);
  assert.deepEqual(on("Ran SEO and content marketing", ["content marketing", "SEO"]), ["SEO", "content marketing"]);
  assert.equal(picked("Built <b>Go</b>", ["Go"]).map(part => part.text).join(""), "Built <b>Go</b>");
  assert.deepEqual(on("Anything", []), []);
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
