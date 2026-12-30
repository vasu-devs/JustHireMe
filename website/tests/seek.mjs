import test from "node:test";
import assert from "node:assert/strict";
import { demoRequest, prepareSearch } from "../src/jobs/demo.js";
import { merge } from "../src/jobs/gist.js";
import { payAsked, paysAtLeast } from "../src/jobs/pay.js";
import { allows, readSearch, spelled, vocabulary } from "../src/jobs/seek.js";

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

test("experience and place still apply to mentions and widened results", async t => {
  t.mock.method(globalThis, "fetch", () => assert.fail("search must not call a service"));
  const at = (id, title, years, extra = {}) => job(title, { id, company:id, location:"Pune, India", years, ...extra });
  const mention = "Work with a software engineer on business reporting.";
  const jobs = [at("two", "Software Engineer", 2), at("three", "Software Engineer", 3), at("unknown", "Software Engineer"),
    at("silent", "Software Engineer", null), at("overseas", "Software Engineer", 1, { location:"London, UK" }),
    at("mention-one", "Business Analyst", 1, { description:mention }), at("mention-five", "Business Analyst", 5, { description:mention }),
    at("mention-abroad", "Business Analyst", 1, { location:"London, UK", description:mention })];
  const ids = result => result.rows.map(row => row.id).sort();
  for (const [query, years, expected] of [["software engineer in India 2 years experience", 2, ["two"]],
    ["software engineer in India 2 years or less", 2, ["two"]],
    ["software engineer in India with 2 years of experience or less", 2, ["two"]],
    ["software engineer in India with 2 years of experience or fewer", 2, ["two"]],
    ["software engineer in India 2 yoe or fewer", 2, ["two"]],
    ["software engineer in India with two years or less", 2, ["two"]],
    ["software engineer in India with 0–2 years", 2, ["two"]], ["software engineer in India 3 yoe", 3, ["three", "two"]]]) {
    const first = await search(jobs, query);
    assert.equal(first.read.years, years, query);
    assert.deepEqual(ids(first), expected, query);
    assert.equal(await first.mentioned, 1, query);
    assert.deepEqual(ids(await search(jobs, query, { wide:true })), ["mention-one", ...expected], query);
  }
  assert.deepEqual(titles(await search(jobs, "software engineer in India with 2 years of experience or less React")), []);
});

test("experience does not swallow a skill, pay or number in a title", async () => {
  const at = (title, years, pay) => job(title, { location:"Pune, India", years, pay });
  const paid = [at("React Software Engineer", 2, "₹22L–₹27L"), at("React Software Engineer II", 4, "₹22L–₹27L"),
    at("React Software Engineer I", 1, "₹10L–₹15L"), at("Software Engineer", 2, "₹22L–₹27L")];
  assert.deepEqual(titles(await search(paid, "React software engineer in India 2 years experience 20 lpa")), ["React Software Engineer"]);
  const levels = [at("Software Development Engineer I", 1), at("Software Development Engineer II", 1),
    at("Data Analyst 2026", 0), at("Data Analyst 2027", 0)];
  assert.equal(readSearch("SDE 1").years, undefined);
  assert.deepEqual(titles(await search(levels, "SDE 1 India")), ["Software Development Engineer I"]);
  assert.deepEqual(titles(await search(levels, "Data Analyst 2026")), ["Data Analyst 2026"]);
});

test("beginner searches count the advert even when the title sounds junior", async () => {
  const jobs = [job("Junior Engineer", { company:"Open", years:0 }), job("Graduate Engineer", { company:"First job", years:null }),
    job("Junior Engineer", { company:"Three years", years:3 }), job("Graduate Engineer", { company:"One year", years:1 }),
    job("Engineer Intern", { company:"Five years", years:5 })];
  const companies = result => result.rows.map(row => row.company).sort();
  assert.deepEqual(companies(await search(jobs, "fresher")), ["First job", "Open"]);
  assert.deepEqual(companies(await search(jobs, "junior engineer")), ["First job", "One year", "Open"]);
});

test("the Internship filter recognises actual internship titles while preserving employment hours", async () => {
  const jobs = [job("Software Engineer, Intern", { commitment:"Full-time" }), job("Museum assistant", { commitment:"Internship" }),
    job("Intern program manager", { commitment:"Full-time" }), job("Head of Internships", { commitment:"Full-time" }),
    job("Software Engineer", { commitment:"Full-time" })];
  const expected = ["Software Engineer, Intern", "Museum assistant"].sort();
  assert.deepEqual(titles(await search(jobs, "internship")).sort(), expected);
  const result = await search(jobs, "", { job_type:"Internship" });
  assert.deepEqual(titles(result).sort(), expected);
  assert.equal(result.rows.find(row => row.title === "Software Engineer, Intern").commitment, "Full-time");
});

test("explicit place alternatives share the location filter and keep other limits", async t => {
  t.mock.method(globalThis, "fetch", () => assert.fail("place alternatives run on this device"));
  const at = (id, title, location, years, fields = {}) => job(title, { id, company:id, location, years, ...fields });
  const mention = "Build reports alongside a software engineer.";
  const jobs = [at("bengaluru", "Software Engineer", "Bengaluru, India", 2), at("hyderabad", "Software Engineer", "Hyderabad, India", 1),
    at("pune", "Software Engineer", "Pune, India", 1), at("over", "Software Engineer", "Hyderabad, India", 5),
    at("mention", "Business Analyst", "Hyderabad, India", 1, { description:mention }),
    at("elsewhere mention", "Business Analyst", "Pune, India", 1, { description:mention }),
    at("senior", "Senior Software Engineer", "Bengaluru, India", 2)];
  const ids = result => result.rows.map(row => row.id).sort();
  const query = "software engineer in Bangalore or Hyderabad 2 years -senior";
  const first = await search(jobs, query);
  assert.deepEqual(ids(first), ["bengaluru", "hyderabad"]);
  assert.equal(await first.mentioned, 1);
  assert.deepEqual(ids(await search(jobs, query, { wide:true })), ["bengaluru", "hyderabad", "mention"]);
  assert.deepEqual(ids(await search(jobs, "software engineer 2 years -senior", { region:"Bangalore or Hyderabad" })), ids(first));

  const remote = { workplace:"Remote" };
  const from = [at("anywhere", "Software Engineer", "Remote, India", 2, remote),
    at("Telangana only", "Software Engineer", "Remote, India", 2, { ...remote, indiaAreas:"Telangana" }),
    at("Maharashtra only", "Software Engineer", "Remote, India", 2, { ...remote, indiaAreas:"Maharashtra" }),
    at("Singapore only", "Software Engineer (Singapore only)", "Remote, APAC", 2, remote), ...jobs];
  const remoteQuery = "software engineer remote from Bangalore OR Hyderabad 2 years";
  const remoteResult = await search(from, remoteQuery, { wide:true });
  assert.equal(remoteResult.read.remoteFrom, "Bengaluru or Hyderabad");
  assert.deepEqual(ids(remoteResult), ["Telangana only", "anywhere"]);
});

test("role words, workplace words and state codes do not become place alternatives", async () => {
  const at = (id, title, location, workplace = "On-site") => job(title, { id, company:id, location, workplace });
  const jobs = [at("London", "Data Analyst", "London, UK"), at("remote London", "Data Analyst", "Remote, London, UK", "Remote"),
    at("Paris", "Data Analyst", "Paris, France"), at("remote US", "Data Analyst", "Remote, US", "Remote"),
    at("London manager", "Engineer and Manager", "London, UK"), at("Paris manager", "Engineer and Manager", "Paris, France"),
    at("Portland", "Data Analyst", "Portland, OR"), at("Seattle", "Data Analyst", "Seattle, WA")];
  const ids = async query => (await search(jobs, query, { wide:true })).rows.map(row => row.id).sort();
  assert.deepEqual(await ids("analyst in London or remote"), ["remote London"]);
  assert.deepEqual(await ids("analyst in London or Paris"), ["London", "Paris", "remote London"]);
  assert.deepEqual(await ids("engineer or manager in London"), ["London manager"]);
  assert.deepEqual(await ids("data analyst in Portland, OR"), ["Portland"]);
  assert.deepEqual(await ids("data analyst in Portland, OR or Seattle, WA"), ["Portland", "Seattle"]);
});

test("explicit location wording carries across place alternatives in either order", async () => {
  const at = (id, location, workplace, years = 2) => job("Software Engineer", { id, company:id, location, workplace, years });
  const jobs = [at("Bengaluru", "Bengaluru, India", "On-site"), at("Austin", "Austin, TX", "On-site"),
    at("London", "London, UK", "On-site"), at("Reading", "Reading, UK", "On-site"),
    at("remote India", "Remote, India", "Remote"), at("remote US", "Remote, US", "Remote"),
    at("remote Brazil", "Remote, Brazil", "Remote"), at("remote US over", "Remote, US", "Remote", 5)];
  const ids = async query => (await search(jobs, query, { wide:true })).rows.map(row => row.id).sort();
  for (const where of ["Bangalore or Austin", "Austin or Bangalore"])
    assert.deepEqual(await ids("software engineer in " + where), ["Austin", "Bengaluru"]);
  for (const where of ["London or Reading", "Reading or London"])
    assert.deepEqual(await ids("software engineer in " + where), ["London", "Reading"]);
  for (const where of ["India or US", "US or India"])
    assert.deepEqual(await ids("software engineer remote from " + where + " 2 years"), ["remote India", "remote US"]);
});

test("career exclusions remove named levels without mistaking a hyphenated role or a mention", async () => {
  const jobs = [job("Software Engineer"), job("Senior Software Engineer"), job("Sr. Software Engineer"),
    job("Staff Software Engineer"), job("Software Engineer, Intern"), job("Head of Internships, Software Engineer"),
    job("Front-End Software Engineer"), job("Application Engineer, Senior Care"),
    job("Business Analyst", { description:"Work with a software engineer." }),
    job("Senior Business Analyst", { description:"Work with a software engineer." }),
    job("Business Analyst Intern", { commitment:"Full-time", description:"Work with a software engineer." })];
  for (const word of ["-senior", "-sr"]) {
    const result = await search(jobs, "software engineer " + word, { wide:true });
    assert.deepEqual(titles(result).sort(), ["Business Analyst", "Business Analyst Intern", "Front-End Software Engineer",
      "Head of Internships, Software Engineer", "Software Engineer", "Software Engineer, Intern"].sort());
  }
  for (const word of ["-intern", "-internship"]) {
    const result = await search(jobs, "software engineer " + word, { wide:true });
    assert.ok(titles(result).includes("Head of Internships, Software Engineer"));
    assert.ok(titles(result).includes("Senior Software Engineer"));
    assert.ok(!titles(result).includes("Software Engineer, Intern"));
    assert.ok(!titles(result).includes("Business Analyst Intern"));
  }
  assert.deepEqual(titles(await search(jobs, "front-end software engineer")), ["Front-End Software Engineer"]);
  assert.ok(titles(await search(jobs, "senior software engineer")).includes("Senior Software Engineer"));
  assert.deepEqual(titles(await search([jobs[7]], "application engineer -senior")), ["Application Engineer, Senior Care"]);
});

test("career exclusions read punctuated and mixed title evidence independently", async () => {
  const candidates = [job("Software Engineer"), job("Front-End Software Engineer"), job("Software Engineer, Senior Care"),
    job("Head_Of_Internships, Software Engineer"), job("Senior_Software_Engineer"), job("Sr._Software_Engineer"),
    job("Senior Software Engineer, Graduate Program"), job("Principal Software Engineer - Graduate Program"),
    job("Senior Software Engineer", { commitment:"Internship" }), job("Software_Engineer_Intern", { commitment:"Full-time" }),
    job("Software Engineer", { company:"Internship programme", commitment:"Internship" })];
  for (const query of ["software engineer -senior,-intern", "software engineer -intern;-sr", "software engineer (-senior, -internship)"]) {
    const plan = readSearch(query);
    assert.equal(plan.humble, true);
    assert.equal(plan.noIntern, true);
    assert.equal(plan.intern, false);
    assert.deepEqual(candidates.filter(job => allows(plan, job)), candidates.slice(0, 4), query);
    const found = await search(candidates, query, { wide:true });
    assert.ok(found.rows.some(job => job.title === "Software Engineer"));
    assert.ok(found.rows.every(job => candidates.slice(0, 4).some(allowed => allowed.id === job.id)));
  }
  assert.equal(readSearch("front-end software engineer").noIntern, false);
  assert.equal(readSearch("software engineer - senior").humble, false);
});

test("work preferences flag the posting while explicit location and experience still apply", async () => {
  const jobs = [job("Software Engineer", { company:"Valid", location:"Bengaluru, India", years:2, description:"Occasional travel and customer calls required." }),
    job("Software Engineer", { company:"Too much experience", location:"Bengaluru, India", years:4 }),
    job("Software Engineer", { company:"Elsewhere", location:"Pune, India", years:2 })];
  const found = await search(jobs, "software engineer in Bangalore 2 years no travel no calls", { wide:true });
  assert.deepEqual(found.rows.map(row => row.company), ["Valid"]);
  assert.equal(found.read.years, 2);
  assert.equal(found.read.checkPosting, true);
  assert.equal((await search(jobs, "software engineer in Bangalore 2 years")).read.checkPosting, false);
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
