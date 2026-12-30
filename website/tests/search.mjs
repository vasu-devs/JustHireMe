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
  assert.equal(rank("vp of sales", "Vice President of Sales"), 3);
  assert.equal(rank("on site", "Site Reliability Engineer Remote - US"), 0);
  for (const typed of ["on site nurse", "onsite nurse", "on-site nurse"]) assert.equal(rank(typed, "Nurse Acme On-site"), 3, typed);
});

test("the small words in a search ask for nothing", () => {
  assert.equal(rank("engineer in berlin", "Platform Engineer Acme Berlin, Germany"), 3);
  assert.equal(rank("jobs in berlin", "Accountant Acme Berlin, Germany"), 3);
  assert.equal(rank("head of sales", "Head of Sales"), 3);
  assert.deepEqual(searchTerms("work from home jobs"), [["remote"]]);
  assert.deepEqual(searchTerms("jobs"), []);
  assert.deepEqual(searchTerms("in"), [["in"]]);
  assert.deepEqual(searchTerms("jobs near me"), []);
  assert.equal(rank("chef near me", "Head Chef"), 3);
});

test("the place in a search is told apart from the role", () => {
  assert.deepEqual(placeAsked("marketing in london"), { place:"London", others:"marketing in" });
  assert.equal(placeAsked("data analyst new york").place, "New York");
  assert.equal(placeAsked("swe").place, undefined);
  assert.equal(placeAsked("per diem nurse").place, undefined);
  assert.equal(placeAsked("reading teacher").place, undefined);
  assert.equal(placeAsked("teacher in reading").place, "Reading");
  // What follows a town belongs to it, so it isn't looked for as a word.
  for (const [typed, place, others] of [["engineer austin, tx", "Austin", "engineer"], ["engineer austin tx remote", "Austin", "engineer remote"],
    ["engineer new york, ny", "New York", "engineer"], ["engineer in austin texas", "Austin", "engineer in"], ["nurse london, uk", "London", "nurse"],
    ["nurse  london   united kingdom", "London", "nurse"], ["chef birmingham, al", "Birmingham, AL", "chef"], ["analyst london or paris", "London or Paris", "analyst"],
    ["designer remote us", "United States", "designer remote"], ["jobs in the us", "United States", "jobs in the"], ["us remote jobs", "United States", "remote jobs"],
    // The letters of a place inside another word stay where they are, and a job's initials are not a state.
    ["customer success us", "United States", "customer success"], ["trust and safety us", "United States", "trust and safety"], ["parisian baker paris", "Paris", "parisian baker"],
    ["pune hr", "Pune", "hr"], ["pune, hr", "Pune", "hr"], ["bangalore ts", "Bengaluru", "ts"], ["mumbai ca", "Mumbai", "ca"], ["mumbai, ca", "Mumbai", "ca"], ["london hr", "London", "hr"], ["berlin ar", "Berlin", "ar"],
    ["boston va", "Boston", "va"], ["toronto on site", "Toronto", "on site"], ["bangalore, ka", "Bengaluru", ""], ["pune india", "Pune", ""], ["java chennai tn", "Chennai", "java"], ["react noida, up", "Noida", "react"], ["engineer cambridge uk", "Cambridge, UK", "engineer"], ["seattle wa", "Seattle", ""], ["toronto, on", "Toronto", ""]]) {
    const asked = placeAsked(typed);
    assert.equal(asked.place, place, typed);
    assert.equal(asked.others.trim().replace(/\s+/g, " "), others, typed);
  }
  for (const typed of ["us gaap accountant", "austin", "jobs near me", "work with us", "austin hr", "help us"]) assert.equal(placeAsked(typed).place, undefined, typed);
});

test("only complete, confidently named place alternatives become a location filter", () => {
  for (const [typed, place, others] of [
    ["software engineer in Bangalore or Hyderabad", "Bengaluru or Hyderabad", "software engineer in"],
    ["software engineer in Bangalore or Austin", "Bengaluru or Austin", "software engineer in"],
    ["software engineer in Austin or Bangalore", "Austin or Bengaluru", "software engineer in"],
    ["software engineer remote from India or US 2 years", "India or United States", "software engineer remote from 2 years"],
    ["software engineer remote from US or India 2 years", "United States or India", "software engineer remote from 2 years"],
    ["software engineer remote from India or US with React", "India or United States", "software engineer remote from with React"],
    ["engineer in London or Reading", "London or Reading", "engineer in"],
    ["engineer in Reading or London", "Reading or London", "engineer in"],
    ["Python jobs remote from NYC OR SF with 2 years", "New York or San Francisco", "Python jobs remote from with 2 years"],
    ["React in Portland, OR or Seattle or London, UK", "Portland or Seattle or London", "React in"],
    ["Python in New York or in the UK", "New York or UK", "Python in"],
    ["React in Portland, OR", "Portland", "React in"],
    ["React in Portland, OR with 2 years", "Portland", "React in with 2 years"],
    ["analyst in London or remote", "London", "analyst in or remote"],
    ["engineer or manager in London", "London", "engineer or manager in"],
    ["Java OR Python in Bangalore", "Bengaluru", "Java OR Python in"],
    ["engineer in Bengaluru or", "Bengaluru", "engineer in or"],
    ["engineer in Bengaluru OR Hyderabad OR", "Bengaluru", "engineer in OR Hyderabad OR"],
    ["engineer in Bengaluru or Python", "Bengaluru", "engineer in or Python"],
    ["engineer in Bengaluru or mobile", "Bengaluru", "engineer in or mobile"],
    ["engineer in Bengaluru or can work remotely", "Bengaluru", "engineer in or can work remotely"],
    ["engineer in Bengaluru or us based in London", "Bengaluru", "engineer in or us based in London"],
    ["engineer in Bengaluru or ARE hiring", "Bengaluru", "engineer in or ARE hiring"],
    ["engineer London or us", "London", "engineer or us"],
  ]) assert.deepEqual(placeAsked(typed), { place, others }, typed);
  for (const typed of ["product designer OR researcher", "OR nurse"]) assert.deepEqual(placeAsked(typed), { others:typed }, typed);
});
