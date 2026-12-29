// Who someone is, which jobs are theirs to take, and in what order. Everyone here is invented.
import assert from "node:assert/strict";
import test from "node:test";
import learned from "../src/jobs/closeness.js";
import { placed, reachable } from "../src/jobs/chance.js";
import { buildIndex } from "../src/jobs/fit.js";
import { closeness, kin, kindNames, kindsOf } from "../src/jobs/kinds.js";
import { compareIntent, searchIntent } from "../src/jobs/intent.js";
import { personOf } from "../src/jobs/person.js";
import { profileFromText } from "../src/jobs/resume.js";
import { isStretch, shortList } from "../src/jobs/rows.js";
import { vocabulary } from "../src/jobs/skills.js";

const now = new Date("2026-12-25T10:00:00Z");
const student = { goal:"AI Engineer", region:"Bengaluru, India", years:"", skills:"Python, FastAPI, LLMs, RAG, AI agents, PostgreSQL, Docker", introduction:"", projects:"",
  experience:"AI Engineering Intern · Sample Labs · Aug 2026 – Present\n• Built retrieval over support tickets with Python, LLMs and PostgreSQL\n• Served AI agents with FastAPI and Docker",
  education:"B.Tech Computer Science · Sample Institute of Technology · 2023 – 2027" };
const job = (title, asks = "Python, LLMs and FastAPI are required.", more = {}) => ({ id:title, title, company:"Acme", location:"Bengaluru, India", workplace:"Hybrid", posted:"2026-12-20T00:00:00Z", is_open:true, description:"Requirements\n" + asks, ...more });
const ranked = (jobs, profile = student) => buildIndex(jobs, now.getTime())(profile);
const steps = (jobs, profile) => ranked(jobs, profile).map(row => Math.floor(row.fit.score));

test("the map only names kinds and skills the page knows, and reads the same both ways", () => {
  assert.deepEqual(learned.kinds.map(([name]) => name), kindNames, "run scripts/learn-closeness.mjs again");
  const names = new Set(vocabulary.map(([name]) => name));
  for (const [name, rare, beside] of learned.skills) {
    assert.ok(names.has(name) && rare > 0, name);
    for (let i = 0; i < beside.length; i += 2) assert.ok(learned.skills[beside[i]] && beside[i + 1] >= 45 && beside[i + 1] <= 100, name);
  }
  assert.ok(learned.skills.length > 280, "most of the vocabulary turns up in real postings");
  for (const a of kindNames) assert.equal(closeness(a, a), 1);
  assert.equal(closeness("ai", "software"), closeness("software", "ai"));
  assert.ok(closeness("backend", "software") > closeness("backend", "platform") && closeness("backend", "platform") > closeness("backend", "marketing"));
  assert.ok(kin("PyTorch", "TensorFlow") > .5 && kin("PyTorch", "TensorFlow") === kin("TensorFlow", "PyTorch") && kin("PyTorch", "payroll") === 0);
});

test("a title is what the person is first, and what they work on second", () => {
  for (const [title, ...expected] of [["Quality Engineer (AI Agents Specialist)", "quality", "ai"], ["Senior Software Engineer, Payments", "software", ""], ["AI Engineer", "ai", ""], ["Forward Deployed Engineer - L3", "forward-deployed", ""],
    ["Manager I, Engineering", "eng-management", ""], ["Physical Therapist", "rehabilitation", ""], ["Registered Nurse-ICU", "nursing", ""], ["Chief Happiness Person", "", ""],
    ["Site Reliability Engineer", "platform", ""], ["Site Engineer", "construction", ""], ["Principal Engineer, Security", "security", ""], ["Member of Technical Staff, Machine Learning", "ml", ""], ["Product Engineer, Payments", "software", ""],
    ["Design Manager", "product-design", ""], ["Data Center Design Lead", "", ""], ["AI GTM Specialist, Model Hub", "sales", ""], ["Assistant Manager Finance (Grand Hotel)", "finance", "hospitality"],
    ["Pilates Instructor", "wellness", ""], ["Math Teacher", "teaching", ""], ["Vehicle Structures Engineer II", "mechanical", ""], ["Senior Electrical Engineer", "electrical", ""], ["Enterprise Architect - Finance, HR, Payroll", "enterprise-apps", "people"]]) assert.deepEqual(kindsOf(title), expected, title);
});

test("a licence belongs to one kind of work", () => {
  assert.equal(closeness("nursing", "physician"), 0);
  assert.equal(closeness("support", "nursing"), 0);
  assert.equal(closeness("nursing", "care-assistant"), .2);
});

test("someone still at university stands before their first job, whatever the empty years box says", () => {
  const person = personOf(student, now);
  assert.deepEqual([person.studying, person.stage, person.finished], [true, .7, 2027]);
  assert.ok(person.years > 0 && person.years < 1, "a few months of an internship: " + person.years);
  assert.deepEqual(person.field, ["ai"]);
  // The same résumé read a year and a half later.
  const later = personOf({ ...student, experience:student.experience.replace("Aug 2026 – Present", "Aug 2026 – Jun 2027") }, new Date("2028-06-01"));
  assert.deepEqual([later.studying, later.stage], [false, 1]);
});

test("years come from the dates, half for an internship and a fifth for another trade, unless someone says otherwise", () => {
  const work = lines => personOf({ goal:"Data Analyst", years:"", experience:lines.join("\n\n") }, now);
  assert.equal(Math.round(work(["Data Analyst · Acme · Jan 2023 – Dec 2024"]).years * 10) / 10, 2);
  assert.equal(Math.round(work(["Data Analyst Intern · Acme · Jan 2023 – Dec 2024"]).years * 10) / 10, 1);
  assert.equal(work(["Barista · Corner Cafe · Jan 2015 – Dec 2024"]).years, 1, "ten years of something else is still a first job here");
  assert.equal(Math.round(personOf({ goal:"Sales Development Representative", experience:"Sales Development Representative · Acme · Mar 2026 – Present\n\nServer · Corner Cafe · Jan 2024 – Feb 2026" }, now).years * 10) / 10, 1.3, "waiting tables is another trade");
  assert.equal(personOf({ goal:"Data Analyst", years:"6", experience:"Data Analyst · Acme · Jan 2023 – Dec 2024" }, now).years, 6);
  assert.deepEqual([personOf({ goal:"Data Analyst" }, now).years, personOf({ goal:"Data Analyst" }, now).stage], [null, null], "nothing said is not zero");
  assert.equal(personOf({ goal:"Senior Data Analyst" }, now).stage, 3);
  assert.equal(personOf({ goal:"Warehouse Supervisor", years:"9" }, now).stage, 2.3, "years on the floor are not years above it");
});

test("what a job asks for sets its rung, and a silent posting is a few years in", () => {
  const rung = (title, minimum = null, description = "") => placed({ title, description }, minimum).rung;
  assert.deepEqual([rung("AI Engineer"), rung("AI Engineer Intern"), rung("Senior AI Engineer"), rung("Principal Engineer"), rung("Engineering Manager")], [2, 0, 3, 4, 4]);
  assert.ok(rung("Software Engineer", 7) > 3 && rung("Software Engineer", 1) === 1 && rung("Software Engineer II") === 2);
  assert.equal(rung("Software Engineer", null, "We welcome new grads."), 1);
  assert.equal(rung("Senior Software Engineer", null, "We welcome new grads."), 3);
  // Running managers, a site or a company's books is not a first job, even where the posting asks for two years.
  assert.ok(rung("Senior Manager, Logistics") > 3.5 && rung("Principal Manager, Procurement") > 4 && rung("Financial Controller", 2) > 2.5);
  assert.deepEqual([rung("Senior Marketing Manager"), rung("Assistant Front Office Manager")], [3, 2.3]);
  assert.deepEqual([rung("Sales Development Representative"), rung("Senior Sales Development Representative"), rung("Manager, Sales Development")].map(at => at < 2), [true, true, false]);
});

test("a student sees first jobs in their field, then nearby software, then their own work a rung up, and nothing senior", () => {
  const jobs = [job("Senior AI Engineer"), job("Principal AI Engineer"), job("AI Engineer", "3+ years of experience.\nPython and LLMs are required."), job("Junior AI Engineer"), job("Software Engineer I", "Python and Docker are required."),
    job("Software Engineer II", "3+ years of experience.\nPython, FastAPI and Docker are required."), job("Staff Product Engineer"), job("Marketing Manager", "SEO is required."), job("AI Engineer - Hyderabad", "1+ years of experience.\nPython, LLMs and FastAPI are required.", { location:"Hyderabad, India" })];
  const rows = ranked(jobs), step = Object.fromEntries(rows.map(row => [row.title, Math.floor(row.fit.score)]));
  assert.deepEqual(step, { "Senior AI Engineer":0, "Principal AI Engineer":0, "AI Engineer":2, "Junior AI Engineer":4, "Software Engineer I":4, "Software Engineer II":3, "Staff Product Engineer":0, "Marketing Manager":0, "AI Engineer - Hyderabad":4 });
  assert.equal(rows.sort((a, b) => b.fit.score - a.fit.score)[0].title, "Junior AI Engineer");
});

test("someone who leads is shown jobs leading first, and doing the work after", () => {
  const lead = { goal:"Engineering Manager", region:"Berlin, Germany", years:"11", skills:"Java, AWS, hiring", experience:"Engineering Manager · Sample Mobility, Berlin · 2020 – Present\n• Lead two backend teams building Java services on AWS" };
  const jobs = ["Engineering Manager", "Senior Software Engineer", "Software Engineer"].map(title => job(title, "Java and AWS are required.", { location:"Berlin, Germany" }));
  assert.deepEqual(steps(jobs, lead), [4, 3, 1], "and never the job they left years ago");
  // "Software Engineer, iOS" is an iOS job, whichever half of the title says so.
  assert.deepEqual(steps([job("Senior Software Engineer, iOS", "Swift is required.")], { ...student, goal:"Senior iOS Engineer", years:"9", education:"", skills:"Swift, SwiftUI", experience:"" }), [4]);
  // Four years in, a neighbouring kind of work is still theirs to take.
  assert.deepEqual(steps([job("Software Engineer", "Java and AWS are required.")], { ...student, goal:"Backend Engineer", years:"4", education:"", skills:"Java, AWS" }), [4]);
});

test("a place is ruled out only when all of it was read", () => {
  const at = (region, location) => compareIntent(searchIntent({ region, goal:"AI Engineer" }, now), job("AI Engineer", "", { location })).where;
  assert.equal(at("Toronto, Canada", "San Francisco HQ; Toronto Hub"), "local");
  assert.equal(at("Bengaluru, India", "Asia & Pacific; Australia"), "check");
  assert.equal(at("Toronto, Canada", "Acme HQ - New York City"), "abroad");
  assert.equal(at("Berlin, Germany", "Chicago · Seattle · Austin-based"), "abroad");
  assert.equal(at("Berlin, Germany", "Chicago · Zzyzx Yard"), "unclear");
  assert.equal(at("Berlin, Germany", "NYC-Annexe"), "unclear");
});

test("countries named in the title narrow a job listed for a whole region", () => {
  const at = (region, title, location = "Remote, APAC") => compareIntent(searchIntent({ region, goal:"AI Engineer" }, now), job(title, "", { location, workplace:"Remote" }));
  assert.deepEqual([at("Pune, India", "AI Engineer (Japan, Singapore)").where, at("Pune, India", "AI Engineer (Japan, Singapore)").blocked], ["abroad", true]);
  assert.deepEqual(at("Pune, India", "AI Engineer (New Zealand/Australia)").concerns, ["Location listed as New Zealand · Australia"]);
  assert.equal(at("Singapore", "AI Engineer (Japan, Singapore)").where, "local");
  for (const title of ["AI Engineer", "AI Engineer (APAC)", "AI Engineer (Python, India)", "AI Engineer (Agents)"]) assert.equal(at("Pune, India", title).where, "remote", title);
  assert.equal(at("Toronto, Canada", "AI Engineer, Public Sector (US)", "United States · Canada").where, "remote");
  // Where no place is listed at all, the title is the only one to say.
  assert.equal(at("Pune, India", "AI Engineer (Remote in the US)", "Not listed").blocked, true);
  assert.equal(at("Austin, TX", "AI Engineer (Remote in the US)", "Not listed").where, "remote");
  for (const code of ["CA", "DE", "IN", "GA", "AI", "m/f/d"]) assert.equal(at("Pune, India", `AI Engineer (${code})`, "Not listed").where, "unknown", code);
});

test("another city is a move for a desk job and out of reach for work done in person", () => {
  const nurse = { goal:"Registered Nurse", region:"Chicago, IL", years:"5", skills:"patient care, triage", experience:"Registered Nurse · Sample Hospital · 2021 – Present\n• Triage and patient care on a busy ward" };
  const post = location => job("Registered Nurse", "Patient care is required.\nTriage is required.", { location, workplace:"On-site" });
  assert.deepEqual(steps([post("Chicago, IL, USA"), post("Miami, FL, USA")], nurse), [4, 1]);
  const [away] = ranked([job("AI Engineer I", undefined, { location:"Mumbai, India" })]);
  assert.equal(Math.floor(away.fit.score), 4);
  assert.deepEqual([away.fit.band, away.fit.concerns], ["review", ["Location listed as Mumbai, India"]]);
  assert.ok(ranked([job("AI Engineer I", undefined, { location:"Berlin, Germany" })])[0].fit.score < 1);
});

test("what a job page says about a match never contradicts where the job stands", () => {
  const titles = ["AI Engineer", "Senior AI Engineer", "AI Engineering Intern", "Graduate Software Engineer", "Backend Engineer", "Platform Engineer", "Head of AI", "Data Analyst", "Nurse", "Office Manager"];
  const asks = ["", "Python and LLMs are required.", "5+ years of experience.\nPython is required.", "Rust and Java are required."], places = ["Bengaluru, India", "Pune, India", "Berlin, Germany", "Remote"];
  const people = [student, { ...student, goal:"Backend Engineer", years:"6", education:"" }, { goal:"Data Analyst", years:"2", region:"London", skills:"SQL, Excel" }, { goal:"Office Manager", region:"India", workplace:"Remote" }];
  for (const person of people) for (const { title, fit } of ranked(titles.flatMap(title => asks.flatMap(ask => places.map(location => job(title, ask, { location, workplace:location === "Remote" ? "Remote" : "Hybrid" })))), person)) {
    const step = Math.floor(fit.score), said = title + " " + JSON.stringify([step, fit.band, fit.concerns]);
    assert.ok(step < 5 && fit.score >= 0, said);
    assert.equal(step >= 2, ["direct", "review"].includes(fit.band), said);
    if (fit.band === "direct") assert.ok(step === 4 && fit.roleMatch, said);
    if (step === 2) assert.ok(fit.concerns.some(text => /years? of experience|seniority/.test(text)), said);
  }
});

test("of jobs alike, the one asking for years they have comes first, then one just out of reach, then one that doesn't say, then one far off", () => {
  const helper = { goal:"Customer Support Specialist", region:"Bengaluru, India", years:"1", skills:"Zendesk, Excel", experience:"Customer Support Associate · Sample Software · Dec 2025 – Present\n• Answered billing tickets in Zendesk" };
  const asking = (id, years) => job("Customer Support Specialist", years + "\nZendesk is required.", { id }), order = (jobs, profile) => ranked(jobs, profile).map((row, i) => [row.fit.score, jobs[i].id]).sort((a, b) => b[0] - a[0]).map(([, id]) => id);
  const jobs = [asking("three", "3+ years of experience."), asking("quiet", ""), asking("two", "2+ years of experience."), asking("one", "1+ years of experience.")];
  assert.deepEqual(order(jobs, helper), ["one", "two", "quiet", "three"]);
  // A closer fit doesn't lift a job asking for more years, or one that doesn't say, over one they could take today.
  const today = job("Customer Support Specialist", "1+ years of experience.\nZendesk, Salesforce, Intercom and SQL are required.", { id:"today" });
  for (const years of ["3+ years of experience.", "2+ years of experience.", ""]) assert.deepEqual(order([job("Customer Support Specialist", years + "\nZendesk and Excel are required.", { id:"closer" }), today], helper), ["today", "closer"], years || "says nothing");
  // It only orders the jobs. None moves to another step, and none leaves.
  assert.deepEqual(new Set(steps([jobs[1], jobs[2], jobs[3]], helper)), new Set([4]));
  assert.ok(ranked(jobs, { ...helper, years:"", experience:"" }).every(row => row.fit.score > 0), "nobody is judged on years they never gave");
});

test("a job's place depends on the person and the job, never on the jobs around it", () => {
  const jobs = [job("Software Engineer"), job("AI Engineer"), job("Data Engineer", "Kafka and Python are required.")], together = ranked(jobs);
  jobs.forEach((one, i) => assert.deepEqual(ranked([one])[0].fit, together[i].fit));
  // Written "Postgres" or "PostgreSQL", it is the same skill.
  const [a, b] = ["Postgres", "PostgreSQL"].map(name => ranked([job("AI Engineer", "PostgreSQL and SQL are required.")], { ...student, skills:name, experience:"" })[0].fit);
  assert.equal(a.score, b.score);
  assert.deepEqual(a.missing, []);
});

test("the front page is fifty jobs at most, and ten of them at most are a stretch", () => {
  const role = (id, score) => ({ id, job:{ fit:{ score } } }), many = (name, count, score) => [...Array(count)].map((_, i) => role(name + i, score - i / 1000));
  const long = shortList([...many("now", 70, 4.6), ...many("near", 30, 3.5), ...many("up", 25, 2.2)]);
  assert.deepEqual([long.length, long.filter(isStretch).length, long.at(-1).id], [50, 10, "up9"]);
  assert.deepEqual(shortList([...many("now", 3, 4.6), ...many("up", 25, 2.2)]).length, 13, "a short list stays short");
  assert.equal(shortList(many("near", 60, 3.5)).length, 50);
});

test("a résumé read from a file gives the same person", () => {
  const profile = profileFromText(["Asha Sample", "Data Analyst", "Leeds, United Kingdom", "", "Skills", "SQL, Excel, Tableau", "", "Experience", "Data Analyst · Sample Travel, Leeds · Sep 2024 – Present", "• Built Tableau dashboards on SQL models", "", "Education", "BSc Mathematics · Sample University · 2021 – 2024"].join("\n"));
  const person = personOf(profile, now);
  assert.deepEqual([person.studying, person.stage, person.field], [false, 2, ["analytics"]]);
  assert.ok(reachable(person, placed({ title:"Data Analyst" }, 2)) > .9 && reachable(person, placed({ title:"Head of Data" })) < .07);
});
