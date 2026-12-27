import test from "node:test";
import assert from "node:assert/strict";
import { demoRequest, prepareSearch } from "../src/jobs/demo.js";
import { merge } from "../src/jobs/gist.js";
import { payAsked, paysAtLeast } from "../src/jobs/pay.js";
import { readSearch, spelled, vocabulary } from "../src/jobs/seek.js";

const job = (title, more = {}) => ({ id:title + (more.location || "") + (more.company || ""), title, company:"Acme", location:"Austin, TX", workplace:"On-site", commitment:"Full-time",
  pay:"", description:"", posted:"2026-12-20T00:00:00Z", matches:[], is_open:true, ...more });
const filters = { search_text:"", region:"", work_filter:"", job_type:"", posted_days:0, with_pay:false, oldest_first:false, category:"", level:"", view_name:"find", best_match:true, wall:true, all:true, page_start:0 };
const search = (jobs, search_text, more) => demoRequest({ live:true, device:false, catalog:{ jobs, checked:"2026-12-24" } }, "jobs", { ...filters, search_text, ...more });
const titles = ({ rows }) => rows.map(row => row.title);

test("search preparation yields for slow work and finishes every description", async t => {
  let now = 0, reads = 0;
  t.mock.method(performance, "now", () => now);
  const jobs = Array.from({ length:400 }, (_, i) => ({
    ...job("Developer " + i),
    get description() {
      if (++reads === 192) now += 10;
      return i === 399 ? "Requirements: React." : "";
    },
  }));
  const preparing = prepareSearch(jobs);
  assert.equal(reads, 192, "fast rows do not cost a timer, slow work gives the page a turn");
  await preparing;
  assert.equal(reads, jobs.length);
  assert.deepEqual(titles(await search(jobs, "react")), ["Developer 399"]);
});

test("a role is found under the names employers use, in the title", async () => {
  const jobs = [job("Software Development Engineer II"), job("Chartered Accountant", { location:"Mumbai, India" }), job("Office Lead", { location:"Sacramento, CA" }), job("People Partner"),
    job("Driver"), job("Growth Lead", { description:"A key driver of our success." }), job("Driver Operations Lead"), job("Facilities Lead", { location:"Gurugram, HR, India" })];
  assert.deepEqual(titles(await search(jobs, "sde")), ["Software Development Engineer II"]);
  assert.deepEqual(titles(await search(jobs, "ca")), ["Chartered Accountant"]);
  assert.deepEqual(titles(await search(jobs, "hr")), ["People Partner"]);
  const drivers = await search(jobs, "driver");
  assert.deepEqual(titles(drivers), ["Driver", "Driver Operations Lead"]);
  assert.equal(await drivers.mentioned, 1);
});

test("a multiword role can change order without losing the rest of the query", async () => {
  const jobs = [job("Designer (Senior), Product"), job("Senior Product Designer"), job("Product Designer"), job("Senior Designer")];
  assert.deepEqual(titles(await search(jobs, "senior product designer")), ["Senior Product Designer", "Designer (Senior), Product"]);
  assert.deepEqual(titles(await search(jobs, "product designer")), ["Senior Product Designer", "Product Designer", "Designer (Senior), Product"]);
});

test("a skill counts when the posting asks for it", async () => {
  const jobs = [job("Web Engineer", { description:"Requirements: React and TypeScript." }), job("Analyst", { description:"You will excel at your work." }), job("Office Lead", { description:"Must have Excel." }),
    job("Reactivation Manager"), job("Excellence Lead")];
  assert.deepEqual(titles(await search(jobs, "react")), ["Web Engineer"]);
  assert.deepEqual(titles(await search(jobs, "excel")), ["Office Lead"]);
  assert.deepEqual(titles(await search(jobs, "react developer")), ["Web Engineer"]);
  // Half a word still finds what it could become.
  assert.deepEqual(titles(await search(jobs, "reactiv")), ["Reactivation Manager"]);
});

test("words about the work narrow the list instead of being looked for", async () => {
  const jobs = [job("Software Engineer", { description:"5+ years of experience required." }), job("Graduate Engineer"), job("Software Engineer Intern", { commitment:"Internship" }),
    job("Support Associate", { description:"0-1 years of experience." }), job("Nurse", { commitment:"Part-time", workplace:"Remote", location:"Remote, India" })];
  assert.deepEqual(new Set(titles(await search(jobs, "fresher"))), new Set(["Graduate Engineer", "Software Engineer Intern", "Support Associate"]));
  assert.equal(titles(await search(jobs, "entry level jobs"))[0], "Graduate Engineer");
  assert.deepEqual(titles(await search(jobs, "internship")), ["Software Engineer Intern"]);
  assert.deepEqual(titles(await search(jobs, "part time nurse work from home")), ["Nurse"]);
  assert.deepEqual(titles(await search(jobs, "i'm looking for a job as a nurse")), ["Nurse"]);
  const floor = [job("Warehouse Associate"), job("Warehouse Manager", { description:"5+ years of experience required." }), job("Kitchen Assistant", { description:"High school diploma or equivalent." }), job("Growth Manager"), job("Online Tutor", { workplace:"Remote", location:"Remote" })];
  assert.deepEqual(titles(await search(floor, "no experience warehouse")), ["Warehouse Associate"]);
  assert.deepEqual(titles(await search(floor, "jobs after 12th")), ["Kitchen Assistant"]);
  assert.deepEqual(titles(await search(floor, "marketing")), ["Growth Manager"]);
  assert.deepEqual(titles(await search(floor, "online teaching jobs from home")), ["Online Tutor"]);
  assert.equal(titles(await search(floor, "acme careers")).length, 5);
});

test("a figure asks for at least that much", async () => {
  for (const [typed, sign, amount] of [[" 20 lpa ", "₹", 2e6], [" 10-15 lpa java ", "₹", 1e6], [" 150k ", "", 150000], [" $100,000 ", "$", 100000], [" $30 an hour ", "$", 62400], [" 50000 per month ", "₹", 600000]]) {
    const asked = payAsked(typed);
    assert.deepEqual([asked.sign, asked.amount], [sign, amount], typed);
  }
  for (const typed of [" 401k ", " 3d artist ", " 2026 graduate ", " 24/7 support "]) assert.equal(payAsked(typed), undefined, typed);
  assert.equal(paysAtLeast("Annual Salary · $45/hour", { sign:"$", amount:90000 }), true);
  assert.equal(paysAtLeast("₹12L–₹18L", { sign:"₹", amount:2e6 }), false);
  assert.equal(paysAtLeast("₹12L–₹18L", { sign:"", amount:150000 }), false);
  const jobs = [job("Engineer", { pay:"₹20L–₹25L", location:"Pune, India" }), job("Designer", { pay:"₹8L–₹12L", location:"Pune, India" }), job("Writer", { location:"Pune, India" }), job("Teacher")];
  const found = await search(jobs, "20 lpa");
  assert.deepEqual(titles(found), ["Engineer"]);
  assert.equal(found.read.silent, "pay");
  assert.equal(found.mentioned, 1);
  // When nobody gives a figure, the ones that don't are shown for what they are.
  const writers = await search(jobs, "writer 8 lpa");
  assert.deepEqual([titles(writers), writers.read.only], [["Writer"], "pay"]);
});

test("a misspelt search is read as the closest one, and says so", async () => {
  const jobs = [...Array(4)].flatMap((_, i) => [job("Software Engineer", { company:"Firm " + i }), job("Data Analyst", { company:"Firm " + i, location:"Mumbai, India" })]);
  const found = await search(jobs, "sofware enginer");
  assert.equal(found.read.fixed, "software engineer");
  assert.equal(found.rows.length, 4);
  assert.equal((await search(jobs, "dta analist")).read.fixed, "data analyst");
  assert.equal((await search(jobs, "software engineer")).read.fixed, undefined);
  // A word the postings use is a word, however few have it in the title.
  const words = vocabulary(["Cook", "Manager"]);
  assert.equal(spelled("cobol", words, () => 0), null);
  assert.equal(spelled("climate", words, () => 9), null);
});

test("what isn't here is said, with where it can be found", async () => {
  const jobs = [job("Nurse", { location:"Chicago, IL" }), job("Accountant", { location:"Pune, India", description:"We use Google Sheets." })];
  const nurses = await search(jobs, "nurse in pune");
  assert.equal(nurses.rows.length, 0);
  assert.deepEqual(nurses.read.elsewhere, { place:"Pune", words:"nurse", count:1 });
  const google = await search(jobs, "google");
  assert.equal(google.read.only, true);
  assert.equal((await search(jobs, "accountant in pune")).read.elsewhere, undefined);
});

test("the jobs someone can take from where they are come first", async () => {
  const jobs = [job("Data Analyst", { posted:"2026-12-23T00:00:00Z" }), job("Data Analyst", { location:"Pune, India" }), job("Analyst, Data", { location:"Remote, India", workplace:"Remote" }), job("Data Analyst", { company:"Beta", location:"Boston, MA" })];
  const found = await search(jobs, "data analyst", { near:"India" });
  // One role in two cities is one tile, shown by the nearer.
  assert.deepEqual(found.rows.map(row => row.location), ["Pune, India", "Austin, TX", "Remote, India", "Boston, MA"]);
  assert.equal(found.read.near, "India");
  assert.equal((await search(jobs, "data analyst")).rows[0].location, "Austin, TX");
});

test("a selected company's openings follow the profile score, even across locations and match labels", async () => {
  const jobs = [
    job("Designer", { location:"Pune, India", fit:{ score:0.1, band:"related" } }),
    job("Writer", { location:"Pune, India", fit:{ score:0.3, band:"conflict" } }),
    job("Designer", { fit:{ score:4.7 } }),
    job("Researcher", { fit:{ score:3.2 } }),
    job("Analyst", { fit:{ score:3.2 }, posted:"2026-12-23T00:00:00Z" }),
    job("Manager", { company:"Beta", fit:{ score:4.9 } }),
  ];
  const options = { employer:"Acme", near:"India" };
  const { rows } = await search(jobs, "", options);
  assert.deepEqual(rows.map(row => row.fit.score), [4.7, 3.2, 3.2, 0.3, 0.1]);
  assert.deepEqual(merge(rows).map(role => role.job.title), ["Designer", "Analyst", "Researcher", "Writer"]);
  assert.deepEqual(merge(rows)[0].openings.map(job => job.location), ["Austin, TX", "Pune, India"]);
  const unrated = jobs.map(({ fit, ...job }) => job);
  assert.deepEqual(titles(await search(unrated, "", options)), ["Designer", "Writer", "Analyst", "Designer", "Researcher"]);
});

test("words beside a role stay words", () => {
  assert.equal(readSearch("ca").role.phrase, "ca");
  assert.equal(readSearch("ca office").role, undefined);
  assert.equal(readSearch("senior product designer").role.phrase, "product designer");
  assert.equal(readSearch("contract manager").hours, undefined);
  assert.equal(readSearch("freelance designer").hours, "Contract");
});

test("on arrival no employer takes more than three of the first 24 tiles", async () => {
  const start = Date.parse("2026-12-24T12:00:00Z");
  const at = (company, n, hours) => job(company + " role " + n, { company, location:"Pune, India", posted:new Date(start - hours * 3600000).toISOString() });
  const few = Array.from({ length:12 }, (_, i) => at("Few" + i, 0, 30 + i)), many = Array.from({ length:20 }, (_, i) => at("Hotels", i, i / 10)), many2 = Array.from({ length:6 }, (_, i) => at("Bank", i, 26)), rest = Array.from({ length:15 }, (_, i) => at("Late" + i, 0, 44));
  const share = (rows, name, most) => rows.slice(0, most).filter(row => row.company === name).length;
  const { rows } = await search([...many, ...many2, ...few, ...rest], "", { wall:true, all:true });
  assert.equal(rows.length, 53);
  assert.equal(new Set(rows.map(row => row.id)).size, 53);
  assert.equal(rows[0].company, "Hotels");
  assert.equal(share(rows, "Hotels", 24), 3);
  assert.equal(share(rows, "Bank", 24), 3);
  // The others follow, still two in any nine while there is anyone else to show.
  assert.equal(share(rows.slice(24), "Hotels", 9), 2, rows.slice(24, 33).map(row => row.company).join());
  // Someone who asked for that employer gets its jobs, and a board with nobody else on it still fills up.
  assert.equal(share((await search([...many, ...few], "hotels", { wall:true, all:true })).rows, "Hotels", 20), 20);
  assert.equal((await search(many, "", { wall:true, all:true })).rows.length, 20);
});
