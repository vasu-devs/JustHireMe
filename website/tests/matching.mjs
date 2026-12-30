// What strangers' résumés taught the matcher on 26 December 2026. Everyone here is invented.
import assert from "node:assert/strict";
import test from "node:test";
import { buildIndex } from "../src/jobs/fit.js";
import { commutable } from "../src/jobs/commutes.js";
import { kindOf, kindsOf } from "../src/jobs/kinds.js";
import { personOf } from "../src/jobs/person.js";
import { readPlaces } from "../src/jobs/places.js";

const now = new Date("2026-12-25T10:00:00Z");
const job = (title, location, asks = "", more = {}) => ({ id:title + location, title, company:"Acme", location, workplace:"Hybrid", posted:"2026-12-20T00:00:00Z", is_open:true, description:asks ? "Requirements\n" + asks : "", ...more });
const steps = (jobs, profile) => buildIndex(jobs, now.getTime())(profile).map(row => Math.floor(row.fit.score));
const manager = { goal:"Marketing Manager", years:"6", region:"Pune, India", skills:"SEO, Google Analytics", experience:"Marketing Manager · Sample Foods · 2020 – Present" };

test("ordinary titles outside software name their work", () => {
  for (const [title, kind] of Object.entries({ "Customer Success Manager":"customer-success", "Customer Growth Account Executive - Austin, TX":"sales", "Territory Manager":"sales", "Supply Planner":"supply-chain", "Forklift Driver":"logistics", "Compliance Officer":"risk",
    "Senior People Business Partner":"people", "Communications Manager":"communications", "Technical Writer":"writing", "Sous Chef":"kitchen", "Guest Relations Agent":"hospitality", "Industrial Electrician":"electrician", "Executive Assistant":"administration",
    "Scientist, RNA Biology":"life-science", "IT Support Specialist":"it", "Plant Quality Engineer":"quality-control", "Security Officer":"", "Chief Information Security Officer":"security", "Team Member - Manufacturing":"trades" })) assert.equal(kindsOf(title)[0], kind, title);
  assert.deepEqual(kindsOf("Regional Director, Enterprise Sales"), ["sales", "general-management"], "what someone runs says more than that they run it");
});

test("a title in another language is read like its English one", () => {
  for (const [title, kind] of Object.entries({ "Gerente Regional de Vendas":"sales", "Softwareentwickler":"software", "Comptable":"finance", "Elektriker":"electrician", "Enfermera":"nursing" })) assert.equal(kindOf(title), kind, title);
});

test("a town within a commute is home, and a namesake is not", () => {
  const near = (a, b) => commutable(readPlaces(a).places[0], readPlaces(b).places[0]);
  assert.ok(near("Noida, India", "Gurugram, India") && near("Bath, UK", "Bristol, UK") && near("Boulder, CO", "Denver, CO") && near("Jersey City, NJ", "New York, NY"));
  assert.ok(!near("Pune, India", "Mumbai, India") && !near("Cambridge, UK", "Boston, MA") && !near("Arlington, TX", "Washington, DC"));
});

test("a job in another city waits behind one at home, and goes when they won't move", () => {
  const jobs = [job("Marketing Manager", "Pune, India"), job("Marketing Manager", "Chennai, India")], rank = move => buildIndex(jobs, now.getTime())({ ...manager, move }).map(row => row.fit.score);
  const [home, away] = rank("");
  assert.ok(home > away && away >= 2, "shown, and after the one at home: " + home + ", " + away);
  assert.deepEqual(rank("no").map(score => score >= 2), [true, false]);
  assert.ok(rank("yes")[1] > away);
  assert.ok(steps([job("Marketing Manager", "Remote, India", "", { workplace:"Remote" })], { ...manager, move:"no" })[0] >= 3, "remote is no move");
  assert.ok(steps([job("Marketing Manager", "Chennai, India")], { ...manager, region:"Pune, Chennai", move:"no" })[0] >= 3, "any city they name is home");
});

test("a place nobody can read is not taken for theirs", () => assert.ok(steps([job("Marketing Manager", "Not listed")], manager)[0] < 2));

test("a career break is neither a job nor experience", () => {
  const person = personOf({ goal:"Marketing Manager", years:"", experience:"Career break · 2021 – 2025\n\nMarketing Manager · Sample Foods · Jan 2017 – Dec 2020" }, now);
  assert.equal(Math.round(person.years), 4);
  assert.ok(!person.aims.some(aim => /break/i.test(aim.title)));
});

test("a doctorate still under way is neither eight years of work nor a first job", () => {
  const person = personOf({ goal:"Graduate Researcher", years:"", experience:"Graduate Researcher · Sample Lab · 2021 – Present" }, now);
  assert.deepEqual([person.studying, person.stage], [true, 1.8]);
});

test("the Department of Defense is no thesis defence", () => {
  const soon = new Date("2027-02-10"), at = employer => personOf({ goal:"", experience:"Program Analyst · " + employer + " · Jan 2027 – Present\n\nAnalyst · Acme · 2016 – 2026" }, soon);
  assert.deepEqual([at("Department of Defense").studying, at("Department of Defense").stage], [false, at("Department of Transport").stage]);
  assert.equal(personOf({ goal:"", education:"PhD Biology, thesis defense June 2027", experience:"Graduate Researcher · Example University · 2022 – 2026" }, soon).studying, true);
});

test("a staff sergeant is no staff engineer", () => assert.equal(personOf({ goal:"", years:"3", experience:"Staff Sergeant, Supply · Army · 2023 – Present" }, now).stage, 2));

test("without a goal, what they say of themselves and what they studied stand in for it", () => {
  assert.deepEqual(personOf({ goal:"", introduction:"Seeking a position in accounts or finance in a reputed organisation" }, now).field, ["finance"]);
  assert.deepEqual(personOf({ goal:"", education:"B.Com · Sample College · 2023 – 2026" }, now).field, ["finance"]);
  assert.ok(steps([job("Data Scientist", "Pune, India"), job("Barista", "Pune, India")], { goal:"", region:"Pune, India", skills:"Teamwork" }).every(step => step < 2), "someone we know nothing of is asked, not guessed at");
});

test("a goal copied from an earlier job doesn't hide the one they have now", () =>
  assert.deepEqual(personOf({ goal:"Support Lead", experience:"Customer Success Manager · Acme · 2022 – Present\n\nSupport Lead · Acme · 2020 – 2022" }, now).field, ["customer-success"]));

test("nobody is told they lack the work they do, or a skill they spelled another way", () => {
  const missing = (title, asks, profile) => buildIndex([job(title, "Pune, India", asks)], now.getTime())(profile)[0].fit.missing;
  assert.deepEqual(missing("Product Manager", "Product management experience is required.", { goal:"Product Manager", region:"Pune, India", skills:"SQL", experience:"Product Manager · Acme · 2021 – Present" }), []);
  assert.deepEqual(missing("Accountant", "Excel is required.", { goal:"Accountant", region:"Pune, India", skills:"MS Excel" }), []);
  assert.deepEqual(missing("Nurse", "Nursing license is required.", { goal:"Registered Nurse", region:"Pune, India", skills:"triage", experience:"Nurse · Acme · 2021 – Present" }), ["nursing license"], "a licence is never assumed");
});

test("an employer named before the title is not the job", () => {
  const person = personOf({ goal:"", years:"", experience:"Kaveri Analytics — ML Engineer · Jul 2024 – Present\n\nTarang Data Labs — Data Science Associate · Aug 2023 – Jun 2024" }, now);
  assert.deepEqual([person.aims[0].title, person.field], ["ML Engineer", ["ml"]]);
  assert.ok(person.years > 3, "all of it counts: " + person.years);
  assert.equal(personOf({ goal:"Designation: Test Engineer" }, now).aims[0].title, "Test Engineer");
});

// Vasu picked these on his own list on 25 December: nearby software after the jobs at someone's level, then AI jobs that ask for more, marked.
test("a student aiming at AI keeps software close by, and AI jobs a rung or two up as a stretch", () => {
  const student = { goal:"AI Engineer", years:"1", region:"Bengaluru, India", skills:"Python, RAG, FastAPI, Docker, PostgreSQL", education:"BTech Computer Science, expected 2027", experience:"AI Engineering Intern · Acme · Jun 2026 – Aug 2026" };
  const step = (title, asks) => steps([job(title, "Bengaluru, India", asks)], student)[0];
  assert.equal(step("AI Engineer", "4+ years of experience\nPython"), 2);
  assert.equal(step("Backend Engineer", "3+ years of experience\nPython, PostgreSQL, Kafka"), 3);
  assert.equal(step("Software Engineer", "2+ years of experience\nGo, Kubernetes"), 3);
});

test("comparing several goals keeps each job and each résumé independent", () => {
  const jobs = ["Backend Engineer", "Platform Engineer", "Operations Manager", "Regional Operations Manager", "Softwareentwickler"]
    .map(title => job(title, "Pune, India", "Python and SQL"));
  const rank = buildIndex(jobs, now.getTime());
  for (const goal of ["Backend Engineer / Platform Engineer", "Operations Manager / Program Manager", "Backend Engineer / Platform Engineer"]) {
    const profile = { goal, skills:"Python, SQL", region:"Pune, India" };
    const separate = jobs.map(row => buildIndex([row], now.getTime())(profile)[0]);
    assert.deepEqual(rank(profile), separate);
  }
});
