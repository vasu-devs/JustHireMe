import test from "node:test";
import assert from "node:assert/strict";
import { buildIndex, locationMatches, profileGraph, shortlist } from "../src/jobs/fit.js";
import { compareIntent, experienceMinimum, searchIntent } from "../src/jobs/intent.js";
import { readFile } from "../src/jobs/resume.js";

const base = { title: "Front-end Engineer", description: "Build dashboards with React and CSS.",
  location: "Bengaluru, India", workplace: "Remote", commitment: "Full-time" };
const candidate = { goal: "Frontend Developer", years: "1", region: "Bangalore", workplace: "Remote",
  projects: "Built dashboards using React and CSS." };
const compare = (profile, better, weaker) => {
  const jobs = [better, weaker].map(job => ({ ...base, ...job }));
  const [a,b] = buildIndex(jobs)(profile);
  assert.ok(a.fit.score > b.fit.score, JSON.stringify([a.fit, b.fit]));
  return [a,b];
};

test("senior and internship constraints survive stronger text overlap", () => {
  compare(candidate, {description:"React"}, {title:"Sr. Frontend Developer"});
  compare({...candidate,years:0,goal:"Recruiting Intern",projects:"Ran recruiting events in Excel."},
    {title:"Talent Acquisition Intern",description:"Schedule interviews."},
    {title:"Senior Recruiter",description:"Recruiting in Excel."});
  compare({goal:"Product Designer",years:"4",skills:"Figma"},
    {title:"Product Designer",description:"Create prototypes."},
    {title:"Director of Product Management, Design Systems",description:"Use Figma."});
  compare({goal:"Staff Accountant"}, {title:"Staff Accountant"}, {title:"Accounting Intern"});
  compare({goal:"Registered Nurse",years:2}, {title:"Registered Nurse"}, {title:"Senior Registered Nurse"});
  compare({goal:"Intern"}, {title:"Research Intern"}, {title:"Office assistant"});
});

test("region aliases respect boundaries, cities and remote restrictions", () => {
  assert.equal(locationMatches("Australia","US"),false);
  assert.equal(locationMatches("Indiana","India"),false);
  assert.ok(locationMatches("New York, USA","United States"));
  assert.ok(locationMatches("Gurugram, Haryana","India"));
  assert.ok(locationMatches("Delhi · Bengaluru","Bangalore, India"));
  assert.ok(!locationMatches("Pune, India","Bangalore, India"));
  compare(candidate,{location:"Worldwide"},{location:"US only"});
  compare(candidate,{location:"Remote India"},{workplace:"Hybrid"});
  const [,restricted] = compare(candidate,{location:"Remote"},{location:"Remote",description:"React and CSS. Must reside in the United States."});
  assert.match(restricted.fit.concerns[0],/restricted to US/);
  assert.deepEqual(compareIntent(searchIntent(candidate),{...base,location:"Not listed"}).concerns,[]);
});

test("experience distinguishes explicit minima, alternatives, company age and preferences", () => {
  assert.equal(experienceMinimum("We have 20 years of experience.\n2–5 years of professional experience.\nNice to have\n10 years in finance."),2);
  assert.equal(experienceMinimum("BS and 5 years of experience or MS and 3 years in finance."),3);
  assert.equal(experienceMinimum("3+ years building mobile applications."),3);
  assert.equal(experienceMinimum("10 years in accounting preferred. Founded 30 years ago."),null);
  const job = {...base,description:"5+ years of experience"};
  assert.deepEqual(compareIntent(searchIntent({years:""}),job).concerns,[]);
  assert.match(compareIntent(searchIntent({years:0}),job).concerns[0],/5 years/);
});

test("zero years survives JSON résumé import, missing years stay unknown", async () => {
  for (const [years,expected] of [[0,"0"],[undefined,""],["",""],[1.5,"1.5"],[100,""]]) {
    const profile = await readFile(new File([JSON.stringify({basics:{name:"Tester",years}})],"cv.json"));
    assert.equal(profile.years,expected);
  }
});

test("no credit for a negated skill, repeated positive mention still produces evidence", () => {
  const profile = {projects:"No experience with Java or Python.\nNo React in v1. Later built the UI in React."};
  const [opening] = buildIndex([{...base,description:"React is not required.\nJava or Python. Build a UI in React."}])(profile);
  assert.deepEqual(opening.fit.proof.map(x=>x.skill),["React"]);
  assert.doesNotMatch(opening.fit.excerpt,/not required/);
  assert.deepEqual(opening.fit.gaps,["Python","Java"]);
});

test("evidence beats lists, optional skills aren't requirements, stale jobs rank lower", () => {
  compare({projects:"Wrote SQL reports",skills:"Excel"},{description:"SQL"},{description:"Excel"});
  const [nice,must] = compare(candidate,{description:"Required: React.\nNice to have\nJava"},
    {description:"Required: React and Java."});
  assert.deepEqual(nice.fit.concerns,[]);
  assert.match(must.fit.concerns.join(" "),/Java/);
  const [alternative] = buildIndex([{...base,description:"Required: React or Angular."}])(candidate);
  assert.deepEqual(alternative.fit.concerns,[]);
  compare(candidate,{}, {stale:true});
});

test("name and workplace alone never supply a skill match", () => {
  const rank = buildIndex([base]);
  const [empty] = rank({workplace:"Remote",region:"India"});
  assert.deepEqual(empty.matches,[]);
  assert.equal(empty.fit.score,0);
  assert.deepEqual(rank({...candidate,full_name:"Alice"}),rank({...candidate,full_name:"Bob"}));
});

test("a misleading vector cannot erase a major conflict and unselected jobs retain their evidence", () => {
  const graph = profileGraph(candidate);
  const jobs = [base, {...base,location:"Canada",description:"8 years of experience with React, CSS."}, {...base, title:"Backend"}];
  const rank = buildIndex(jobs);
  const initial = rank(candidate,graph);
  const refined = rank(candidate,graph,{nodes:new Map([["projects0",[1,0]]]),jobs:[[0,1],[1,0]]},initial);
  assert.ok(refined[0].fit.score > refined[1].fit.score);
  assert.equal(refined[2],initial[2]);
  assert.equal(refined[2].fit.embedded,false);
  const rows = Array.from({length:105},(_,i)=>({fit:{score:i}}));
  const batch = shortlist(rows,103);
  assert.deepEqual(batch,Array.from({length:42},(_,i)=>i+63));
});

test("newly scraped old listings don't displace equally relevant new jobs", () => {
  const now = Date.parse("2026-12-10T18:00:00Z");
  const [old, fresh, different] = buildIndex([
    {...base,posted:"2024-11-01",firstSeen:new Date(now).toISOString()},
    {...base,posted:"2026-12-09"},
    {...base,posted:"2026-12-10",title:"Account Executive",description:"Close enterprise sales."},
  ],now)(candidate);
  assert.ok(fresh.fit.score > old.fit.score && old.fit.score > different.fit.score);
  assert.match(old.fit.concerns.join(" "),/180 days/);
});

test("when exact roles are scarce, job duties outweigh one generic tool", () => {
  const profile = {goal:"Accountant",years:"1",experience:"Managed accounting in Excel."};
  compare(profile, {title:"Finance Associate",description:"Accounting, Excel and payroll."},
    {title:"Campaign Manager",description:"Excel"});
  compare(profile, {title:"Finance Associate",description:"Accounting, Excel and payroll."},
    {title:"Senior Accountant",description:"Accounting. 3 years of experience."});
  // Naming a minimum never moves a senior job up.
  const [silent, asks] = buildIndex(["", "3 years of experience"].map(description => ({...base,title:"Senior Accountant",description})))(profile);
  assert.ok(asks.fit.score <= silent.fit.score);
});
