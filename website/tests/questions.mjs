import test from "node:test";
import assert from "node:assert/strict";
import { experienceOf, guidedRows, guideFor, parseQuestion, questionText } from "../src/jobs/questions.js";

const remote = {workplace:"Remote", location:"Remote - India", description:"", company:"Example"};
const local = {...remote, description:"This role is remotely based in India (Karnataka, Tamil Nadu, Telangana, Maharashtra, Delhi)"};

test("questions retain keywords, cities and zero years through a saved search", () => {
  for (const [query,place,years,keywords] of [
    ["Which jobs can I do remotely from India?", "India", null, ""],
    ["Remote from Bangalore?", "Bengaluru", null, ""],
    ["Remote jobs in London?", "London", null, ""],
    ["Remote Python jobs from Kochi with 4 years of experience?", "Kochi", 4, "Python"],
    ["Remote Python jobs from Bangalore or Hyderabad with 4 years of experience?", "Bengaluru or Hyderabad", 4, "Python"],
    ["0 years of experience", "", 0, ""],
    ["Which roles fit my years of experience?", "", 4, ""],
    ["remote with 2.5 yrs", "Anywhere", 2.5, ""],
  ]) {
    const parsed = parseQuestion(query);
    assert.deepEqual(parsed, {guide:{place,years}, search_text:keywords}, query);
    assert.deepEqual(parseQuestion(questionText(parsed.guide,keywords)), parsed);
  }
  assert.deepEqual(parseQuestion("Compare Zapier and Twilio"),{compare:["Zapier","Twilio"]});
  assert.deepEqual(parseQuestion("How do these two jobs compare?"),{compare:[]});
  assert.equal(parseQuestion("Remote but not in India"),null);
  assert.equal(parseQuestion("Who is hiring?"),null);
  assert.equal(parseQuestion("300 years"),null);
  assert.equal(parseQuestion("Which jobs are remote from Bengaluru or?"),null);
  assert.equal(parseQuestion("Which jobs are remote from Bengaluru or Python?"),null);
  assert.deepEqual(parseQuestion("Which jobs for React engineers in New York or San Francisco?"),
    { region:"New York or San Francisco", search_text:"React engineers" });
});

test("city checks use employer restrictions, workplace and whole locations", () => {
  const from = place => guideFor({place,years:null});
  assert.match(from("Bengaluru")(local).reasons[0].label,/Karnataka/);
  assert.match(from("Kochi")(local).skip,/employer/);
  assert.match(from("Kochi")({...remote,description:"Remote, anywhere in India"}).reasons[0].label,/Anywhere/);
  assert.ok(from("Bengaluru")({...remote,location:"Worldwide"}).reasons);
  assert.ok(from("India")({...remote,location:"Kochi"}).reasons);
  for (const job of [
    {...remote,location:"Indiana, USA"}, {...remote,location:"Not listed"},
    {...remote,location:"Bangalore, India",workplace:"Hybrid"},
    {...remote,description:"Applicants must reside in the United States."},
    {...remote,location:"Remote (United States)"},
    {...remote,location:"London, UK"},
  ]) assert.ok(from("India")(job).skip);
});

test("experience ranges are distinct from preferences, company age and unknowns",async () => {
  const job = description => ({...remote,description});
  const range = job("Requirements\n1–3 years of experience in automation testing.");
  const soft = job("You have typically spent 8+ years building backend systems.");
  assert.equal(experienceOf(soft).label,"Typically 8+ years");
  assert.equal(experienceOf(range).label,"1–3 years");
  assert.equal(experienceOf(job("Preferred qualifications\n10 years of experience")),null);
  assert.equal(experienceOf(job("Founded 15 years ago.")),null);
  const rows = [range,soft,local,job("4+ years in security engineering.")];
  const four = await guidedRows(rows,{place:"Bengaluru",years:4});
  assert.equal(four.matches.length,1);
  assert.equal(four.excluded.reduce((n,g)=>n+g.count,0),3);
  assert.equal(four.matches[0].guidance[1].label,"4+ years");
  assert.ok(guideFor({place:"",years:3})(range).reasons);
  assert.equal(rows.some(row=>row.guidance),false);
});
