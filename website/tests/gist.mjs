import { listingFacts } from "../server/listingFacts.js";
import * as titles from "../src/jobs/titles.js";
import assert from "node:assert/strict";
import test from "node:test";
import { headline, gist, howMany, listing, merge, reach, shortPay, terms } from "../src/jobs/gist.js";

let count = 0;
const job = (more = {}) => ({ id:"j" + ++count, company:"Acme", title:"Engineer", location:"London, UK", workplace:"Hybrid", commitment:"Full-time", pay:"", description:"", posted:"2026-12-20T00:00:00Z", is_open:true, ...more });
const one = (more = {}) => { const item = job(more); return { id:item.id, job:item, openings:[item] }; };

test("one role in several places is one tile, and the order stays", () => {
  const rows = [job({ title:"Nurse" }), job(), job({ title:"nurse ", location:"Leeds, UK" }), job({ company:"Other", title:"Nurse" })], roles = merge(rows);
  assert.deepEqual(roles.map(role => [role.job.company, role.job.title, role.openings.length]), [["Acme", "Nurse", 2], ["Acme", "Engineer", 1], ["Other", "Nurse", 1]]);
  // Its openings can change places, or one can close, and it's still the same role.
  assert.equal(merge([rows[2], rows[1], rows[0]])[0].id, roles[0].id);
  assert.equal(new Set(roles.map(role => role.id)).size, 3);
  assert.deepEqual(merge([]), []);
});

test("pay is short, and never says anything the posting didn't", () => {
  for (const [pay, short] of [["$156,000 - $205,000", "$156–205k"], ["OTE · $94,000 - $104,000", "OTE $94–104k"], ["Base Pay Range · $95,000—$130,000 CAD", "$95–130k CAD"],
    ["£25 - £35 per hour", "£25–£35 an hour"], ["£13.50 per hour", "£13.50 an hour"], ["$130,000 – $180,000 · depends on the place or level", "$130–180k"], ["₹30L – ₹50L • Offers Equity", "₹30–50L"], ["$90K – $1.2M", "$90k–$1.2M"], ["Annual Base Salary Range · $125,000—$125,000 USD", "$125k"], ["", ""], [undefined, ""]])
    assert.equal(shortPay(pay), short, pay);
});

test("a job says how, where and for how long in a few words", () => {
  const said = role => { const { how, place, extra } = terms(role); return [how, place, extra]; };
  assert.deepEqual(said(one()), ["Hybrid", "in London, UK", ""]);
  assert.deepEqual(said(one({ workplace:"Not listed", location:"United States" })), ["", "the US", ""]);
  assert.deepEqual(said(one({ workplace:"Remote", location:"San Francisco, CA or New York, NY" })), ["Remote", "in San Francisco, CA or New York, NY", ""]);
  assert.deepEqual(said(one({ commitment:"Internship", location:"Not listed", workplace:"Not listed" })), ["", "", "Internship"]);
  const rows = [job({ workplace:"Remote", location:"United States" }), job({ workplace:"Remote", location:"Canada" }), job({ workplace:"Remote", location:"Mexico" })];
  assert.equal(terms(merge(rows)[0]).place, "in the US and 2 more places");
  assert.equal(howMany(rows), "3 places");
  const same = [job({ location:"New York, NY" }), job({ location:"New York" }), job({ location:"New York, NY, United States" }), job({ location:"Boston, MA" })];
  assert.equal(terms(merge(same)[0]).place, "in New York, NY and 1 more place");
  assert.equal(terms(merge(same.slice(0, 3))[0]).place, "in New York, NY");
  assert.equal(howMany(same), "4 openings");
  assert.equal(terms(one({ description:"Requirements\n- 5+ years of experience in software engineering" })).extra, "5+ years");
});

test("without a résumé a tile gives what the posting asks for, and no opinion", () => {
  const { have, want, watch } = gist(job({ description:"What you'll bring\n- Experience with Python and Kubernetes\n- Fluent German\nWe do not offer visa sponsorship for this role." }));
  assert.deepEqual(have, []);
  assert.ok(want.includes("Python") && want.includes("Kubernetes"), want.join());
  assert.match(watch.join("; "), /They ask for German/);
  assert.deepEqual(gist(job()), { have:[], want:[], watch:[] });
  const heads = text => gist(job({ description:"Requirements\n- " + text })).watch.join();
  assert.equal(heads("Security clearance is required."), "You need a security clearance");
  assert.equal(heads("Active security clearance required"), "You need a security clearance");
  assert.equal(heads("No security clearance is required."), "");
  assert.equal(heads("No active security clearance required"), "");
});

test("a tile knows what every kind of work asks for, not only software", () => {
  const wants = (description, title = "Role") => gist(job({ id:title, title, description })).want;
  assert.deepEqual(wants("Who you are\n• RN license and BLS certification\n• Experience with electronic medical records", "Nurse"), ["nursing license", "BLS certification", "electronic health records"]);
  assert.deepEqual(wants("Requirements\n• Food hygiene certificate\n• A valid driver's license", "Chef"), ["food safety", "driving licence"]);
  assert.deepEqual(wants("What you bring\n• Admitted to practice in New York\n• Litigation and contract drafting", "Counsel"), ["bar admission", "litigation", "commercial contracts"]);
  assert.deepEqual(wants("You have\n• C#, .NET Core and microservices", "Developer"), ["C#", ".NET", "microservices"]);
  // The pay is in Canadian dollars. Nobody is asking for drawing software.
  assert.deepEqual(wants("Requirements\n• $90,000 CAD a year\n• We are a rail company", "Clerk"), []);
});

test("with a résumé a tile says what overlaps, what doesn't and what to check, in plain words", () => {
  const fit = { score:3.2, band:"review", proof:[{ skill:"React", line:"Built it in React" }], listed:["Figma", "react"], missing:["Go or Rust"], gaps:["Rust", "SQL"],
    concerns:["Posting mentions 7+ years", "Location listed as Chennai, India", "Location listed as United States", "Check requirements for degree", "Posting asks for German", "Remote work restricted to US", "Workplace is On-site"], hurdles:["They don’t sponsor visas"] };
  const read = gist(job({ fit }), { years:"6", region:"Bengaluru", workplace:"Remote" });
  assert.deepEqual(read.have, ["React", "Figma"]);
  assert.deepEqual(read.want, ["Go or Rust", "SQL"]);
  assert.equal(read.proof.get("React"), "Built it in React");
  assert.deepEqual(read.watch, ["They ask for 7 years. You have 6", "It’s in Chennai, India. You said Bengaluru", "It’s in the US. You said Bengaluru", "They ask for German", "You have to live in the US", "It’s on-site. You said remote", "They don’t sponsor visas"]);
});

test("a long list is cut short and says by how much", () => {
  assert.equal(listing([], 4), "");
  assert.equal(listing(["React"], 4), "React");
  assert.equal(listing(["React", "SQL", "Excel"], 4), "React, SQL and Excel");
  assert.equal(listing(["a", "b", "c", "d", "e"], 4), "a, b, c, d, +1 more");
});

test("more colour always means a better score, and no match means no colour", () => {
  assert.equal(reach(), 0);
  assert.equal(reach({ score:0 }), 0);
  let last = 0;
  for (let score = .02; score < 5; score += .02) {
    const now = reach({ score });
    assert.ok(now >= last && now <= 100, score.toFixed(2) + " gives " + now + " after " + last);
    last = now;
  }
  assert.equal(last, 100);
});

test("a title is shown the way a person would write it", () => {
  assert.equal(headline({ title:"SW_TypeScript_NodeJS_Developer_ECT" }), "SW TypeScript NodeJS Developer ECT");
  assert.equal(headline({ title:"Senior Software Engineer - Systems" }), "Senior Software Engineer\u00a0- Systems");
  assert.equal(headline({ title:"Front-end Engineer" }), "Front-end Engineer");
  for (const [title, location, written] of [
    ["HEAD OF HR OPERATIONS", "", "Head of HR Operations"], ["SDET II", "", "SDET II"], ["associate legal counsel", "", "Associate legal counsel"], ["iOS Engineer", "", "iOS Engineer"],
    ["Sales Manager (x/f/m)", "Hamburg, Germany", "Sales Manager"], ["Product Management - UPI | Experience : 3- 6 Years", "Noida", "Product Management\u00a0- UPI"], ["Team Lead (Hi-Cart / CAM )", "", "Team Lead (Hi-Cart / CAM)"],
    ["Account Executive, Retail- Modesto, CA", "Modesto, CA", "Account Executive, Retail"], ["Head of CMC, Cambridge, MA", "Cambridge, MA", "Head of CMC"], ["Architect (Seoul, South Korea)", "Seoul, South Korea", "Architect"], ["Manager (Bangkok-based)", "Bangkok, Thailand", "Manager"],
    // A place it isn't in, or one that comes with something else, stays.
    ["Account Executive - Paris", "London, UK", "Account Executive\u00a0- Paris"], ["Regional Manager, Brazil (Strategic)", "São Paulo, Brazil", "Regional Manager, Brazil (Strategic)"], ["Team Manager - Paris ou Nantes", "Nantes, France", "Team Manager\u00a0- Paris ou Nantes"], ["Engineer, Platform", "Berlin", "Engineer, Platform"],
  ]) assert.equal(headline({ title, location }), written);
  // The collector sends that name when it differs, worked out afresh each day. The page trusts it.
  const listed = listingFacts({ title:"Account Executive - Pune", location:"Pune, India", description:"Sell.", called:"Old name" });
  assert.equal(listed.called, "Account Executive");
  assert.equal(headline({ ...listed, part:0 }), "Account Executive");
  assert.ok(!("called" in listingFacts({ title:"Account Executive", location:"Pune, India", description:"Sell.", called:"Old name" })));
  assert.equal(merge([job({ title:"Rep - Yakima, WA", location:"Yakima, WA" }), job({ title:"Rep - Lima, OH", location:"Lima, OH" }), job({ title:"Rep, Retail - Lima, OH", location:"Lima, OH" })]).length, 3);
  assert.equal(merge([job({ title:"Sales Rep - Yakima, WA", location:"Yakima, WA" }), job({ title:"Sales Rep - Lima, OH", location:"Lima, OH" }), job({ title:"Sales Rep, Retail - Lima, OH", location:"Lima, OH" })]).length, 2);
});

test("a dash in a title has a space on both sides or neither", () => {
  const { plainTitle:said } = titles;
  assert.equal(said("Associate- Customer Success"), "Associate - Customer Success");
  assert.equal(said("Senior Associate -Payroll"), "Senior Associate - Payroll");
  assert.equal(said("Senior Engineer– Data"), "Senior Engineer – Data");
  for (const title of ["Full- and Part-Time Host", "Pre- Sales Engineer", "Mid-Market Account Executive", "Engineer - Data"]) assert.equal(said(title), title);
});
