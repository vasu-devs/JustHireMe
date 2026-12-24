import test from "node:test";
import assert from "node:assert/strict";
import { searchRank, searchTerms } from "../src/jobs/terms.js";
import { placeAsked } from "../src/jobs/questions.js";

const rank = (typed, name, description = "", loose) => searchRank(searchTerms(typed), name.toLowerCase(), description.toLowerCase(), loose);

test("a search finds whole words, not letters inside other words", () => {
  assert.equal(rank("react", "Partnerships Manager", "You interact with proactive clinics."), 0);
  assert.equal(rank("react", "Frontend Engineer", "Build in React and TypeScript."), 1);
  assert.equal(rank("java", "Web Engineer", "Write JavaScript every day."), 0);
  assert.equal(rank("go", "Governance Lead", "Set goals."), 0);
  assert.equal(rank("api", "Engineer", "Design public APIs."), 1);
  assert.equal(rank("c", "Engineer", "Write C++ and C#."), 0);
  assert.equal(rank("c++", "Engineer", "Write C++ and C#."), 1);
  assert.equal(rank(".net", "Engineer", "ASP.NET services"), 1);
});

test("what the title says comes before what the description mentions", () => {
  assert.equal(rank("java engineer", "Java Engineer Acme"), 3);
  assert.equal(rank("java", "JavaScript Engineer"), 2);
  assert.equal(rank("remote react", "React Developer Acme Remote"), 3);
  assert.equal(rank("nurse python", "Staff Nurse", "Python helps."), 1);
  assert.equal(rank("nurse python", "Staff Nurse", "Kindness helps."), 0);
});

test("different spellings of a role are the same search", () => {
  for (const typed of ["frontend", "front end", "Front-End"]) for (const title of ["Frontend Engineer", "Front End Engineer", "Front-end Engineer"])
    assert.equal(rank(typed, title), 3, typed + " / " + title);
  assert.equal(rank("full stack", "Full-Stack Developer"), 3);
  assert.equal(rank("ml engineer", "Machine Learning Engineer"), 3);
});

test("a half-typed word still finds something", () => {
  assert.equal(rank("engin", "Software Engineer"), 2);
  assert.equal(rank("kubern", "Engineer", "Run Kubernetes."), 0);
  assert.equal(rank("kubern", "Engineer", "Run Kubernetes.", true), 1);
});

test("a job is found by the other name for it", () => {
  assert.equal(rank("frontend developer", "Frontend Engineer Merge Money"), 3);
  assert.equal(rank("software developer", "Senior Software Engineer"), 3);
  assert.equal(rank("software developer", "Field Marketing Manager", "Our software helps every developer."), 1);
  assert.equal(rank("technical recruiter", "Technical Talent Acquisition Partner"), 3);
  assert.equal(rank("developer", "Sales Engineer"), 0);
});

test("the small words in a search ask for nothing", () => {
  assert.equal(rank("engineer in berlin", "Platform Engineer Acme Berlin, Germany"), 3);
  assert.equal(rank("jobs in berlin", "Accountant Acme Berlin, Germany"), 3);
  assert.equal(rank("head of sales", "Head of Sales"), 3);
  assert.deepEqual(searchTerms("work from home jobs"), [["remote"]]);
  assert.deepEqual(searchTerms("jobs"), []);
  assert.deepEqual(searchTerms("in"), [["in"]]);
});

test("the place in a search is told apart from the role", () => {
  assert.deepEqual(placeAsked("marketing in london"), { place:"London", others:"marketing in  " });
  assert.equal(placeAsked("data analyst new york").place, "New York");
  assert.equal(placeAsked("swe").place, undefined);
  assert.equal(placeAsked("per diem nurse").place, undefined);
  assert.equal(placeAsked("reading teacher").place, undefined);
  assert.equal(placeAsked("teacher in reading").place, "Reading");
});
