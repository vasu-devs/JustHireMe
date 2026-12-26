import assert from "node:assert/strict";
import test from "node:test";
import { adopt, upgradeDuties, withFacts } from "../src/jobs/facts.js";
import { buildIndex, profileGraph, reader, withEvidence } from "../src/jobs/fit.js";
import { asking, shownIn } from "../src/jobs/rows.js";
import { creditFor } from "../src/jobs/chance.js";
import { reasonFor } from "../src/jobs/gist.js";

const now = Date.parse("2026-12-27T00:00:00Z");
const job = (description, title = "Data Analyst") => ({
  title, id:"a", company:"Example", location:"Bengaluru, India", is_open:true,
  description, posted:"2026-12-23T00:00:00Z",
});
const analyst = { goal:"Data Analyst", years:"4", region:"India", skills:"SQL, Tableau",
  experience:"Data Analyst · Example · 2022 – Present\n• Built sales dashboards in Tableau using SQL." };
const duty = "Create interactive reports to track key metrics.";
const post = job("Responsibilities\n" + duty + "\nRequirements\nLooker and SQL are required.");
const rank = (jobs, person = analyst) => buildIndex(jobs, now)(person);

test("the same tools and title rank differently when the actual work differs", () => {
  const [close, far] = rank([post, job(post.description.replace(duty, "Track sales dashboards and send reminders."))]);
  assert.ok(close.fit.score > far.fit.score);
  assert.equal(close.fit.connection.posting, duty);
  assert.equal(close.fit.connection.line, "Built sales dashboards in Tableau using SQL.");
  assert.equal(close.fit.connection.activity, "Building dashboards");
  assert.equal(far.fit.connection?.posting, undefined);
  assert.deepEqual(close.fit.missing, ["Looker"]);
  assert.deepEqual(close.fit.proof.map(item => item.skill), ["SQL"]);
  assert.deepEqual(shownIn({ job:close }), ["SQL"]);
  const roles = [{ job:close }];
  assert.deepEqual(asking(roles, ["SQL","Tableau"]), roles);
  assert.deepEqual(asking(roles, ["Tableau"], false), []);
  assert.deepEqual(asking(roles, ["Looker"]), []);
});

test("semantic neighbours need context and actions must agree", () => {
  for (const [line, duty, wrong] of [
    ["Investigated billing fraud.", "Analyze payment fraud.", "Describe the payment policy."],
    ["Tracked warehouse inventory.", "Manage warehouse stock.", "Sell warehouse stock."],
    ["Reduced customer churn.", "Improve client retention.", "Increase customer churn."],
    ["Cut p95 latency by 40%.", "Optimize response times.", "Track response times."],
    ["Resolved customer complaints.", "Handle support tickets.", "Analyze support tickets."],
    ["Reconciled bank statements.", "Prepare account reconciliations.", "Scan bank statements."],
  ]) {
    const [match, other] = rank([job(duty),job(wrong)], { ...analyst, experience:line });
    assert.equal(match.fit.connection?.posting, duty, line);
    assert.equal(other.fit.connection, undefined, wrong);
    assert.ok(match.fit.score > other.fit.score);
  }
});

test("negative statements, ambitions, coursework and skill lists are never work samples", () => {
  for (const line of ["I never built sales dashboards in Tableau.", "I want to build dashboards in Tableau.",
    "Learning to build dashboards in Tableau.", "Skills: SQL, Tableau", "Sold Tableau subscriptions."]) {
    const [result] = rank([post], { ...analyst, experience:line, education:analyst.experience });
    assert.equal(result.fit.connection, undefined, line);
  }
  const [bonus] = rank([job("Responsibilities\nAnalyze the accounts.\nNice to have\nLooker\nBenefits\nBuild interactive reports.")]);
  assert.equal(bonus.fit.connection, undefined);
});

test("related words cannot reverse the work or confuse using and building", () => {
  for (const [line, duty] of [
    ["Built frontend components.", "Build backend components."],
    ["Built back-end applications.", "Build front end applications."],
    ["Built a client using an API.", "Build a client API."],
  ]) assert.equal(rank([job(duty)], { ...analyst, experience:line })[0].fit.connection, undefined, duty);
});

test("a better duty match on a different line preserves the tool filter and its reason", () => {
  const [result] = rank([post], { ...analyst, experience:"Built sales dashboards using SQL.\n• Tracked inventory in Tableau." });
  assert.equal(result.fit.connection.posting, duty);
  assert.equal(reasonFor(result.fit, ["Tableau"]).line, "Tracked inventory in Tableau.");
  assert.equal(asking([{ job:result }], ["Tableau"]).length, 1);
  assert.equal(asking([{ job:result }], ["Tableau"], false).length, 0);
});

test("duplicated evidence cannot pile up, and conflicts stay out", () => {
  const [one] = rank([post]), [twice] = rank([post], { ...analyst, projects:analyst.experience });
  assert.equal(one.fit.score, twice.fit.score);
  for (const blocked of [{ ...post, location:"London, UK" }, job(post.description,"Registered Nurse")]) {
    const [result] = rank([blocked]);
    assert.ok(result.fit.score < 2);
    assert.equal(result.fit.connection, undefined);
  }
});

test("the collector, old bundled snapshots and the opened posting agree", () => {
  const feed = withFacts({ jobs:[post] }, reader(now)), list = structuredClone(feed);
  assert.ok(adopt(list));
  const [{description, ...bare}] = list.jobs;
  const [brief] = rank([bare]), [full] = rank([post]);
  assert.equal(brief.fit.score, full.fit.score);
  assert.equal(brief.fit.connection.posting, undefined);
  assert.equal(brief.fit.connection.unit, full.fit.connection.unit);
  const opened = withEvidence({ ...brief, description }, {profile:analyst, graph:profileGraph(analyst)});
  assert.deepEqual(opened.fit.connection, full.fit.connection);
  list.facts.workVersion = "unrecognised";
  assert.ok(adopt(list));
  assert.equal(list.jobs[0].facts[8], undefined);
  upgradeDuties(list);
  assert.deepEqual(list, feed);
  assert.deepEqual(profileGraph(analyst).nodes.filter(node => node.label === "Looker"), []);
});

test("related tools get partial credit, complementary tools don't replace each other", () => {
  const credit = creditFor(new Map([["Tableau",1],["AWS",1]]));
  assert.ok(credit("Looker") > 0 && credit("Looker") < credit("Tableau"));
  assert.equal(credit("Kubernetes"), 0);
  assert.equal(credit("nursing license"), 0);
});

test("the same title and tools rank differently through a learned practice even with no shared objects", () => {
  const editor = { goal:"Content Marketing", region:"India", years:"3", skills:"Google Analytics, SEO",
    experience:"Managed content marketing and copywriting." };
  const role = line => job("Responsibilities\n" + line + "\nRequirements\nSEO and Google Analytics.", "Marketing Specialist");
  const [publishing, admin, wrongAction] = rank([role("Maintain an editorial calendar."),
    role("Maintain supplier inventory records."), role("Sell an editorial calendar.")], editor);
  assert.deepEqual(publishing.fit.proof, admin.fit.proof);
  assert.deepEqual(publishing.fit.missing, admin.fit.missing);
  assert.ok(publishing.fit.score > admin.fit.score);
  assert.ok(publishing.fit.score > wrongAction.fit.score);
  assert.equal(publishing.fit.connection.line, editor.experience);
  assert.equal(publishing.fit.connection.posting, "Maintain an editorial calendar.");
  assert.equal(wrongAction.fit.connection, undefined);
  assert.equal(admin.fit.connection, undefined);
  const listed = rank([role("Maintain an editorial calendar.")], { ...editor, experience:"", skills:"content marketing, SEO" });
  assert.equal(listed[0].fit.connection, undefined, "a listed practice is never a work sample");
});

test("an empty requirements list cannot by itself put the wrong specialty first", () => {
  const person = { goal:"Content Marketing", years:"3", region:"India", skills:"SEO, Google Analytics",
    experience:"Managed content marketing and copywriting." };
  const [strong, weak] = rank([
    job("Responsibilities\nMaintain the editorial calendar.\nRequirements\nSEO, Figma, Canva, statistics and social media.", "Content Specialist"),
    job("Responsibilities\nOrganize employee events.\nCoordinate onboarding sessions.", "Community Partner"),
  ], person);
  assert.ok(strong.fit.score > weak.fit.score);
  assert.ok(strong.fit.missing.includes("Figma"));
  assert.equal(weak.fit.connection, undefined);
});

test("matching the minimum breaks a tie within a step, and gaps still count with an identical duty", () => {
  const person = { ...analyst, years:"5" };
  const role = (years, more) => job("Responsibilities\n" + duty + "\nRequirements\n" + years + "+ years of experience.\nSQL and Tableau." + more);
  const [met, short, gaps] = rank([role(5, ""), role(6, ""), role(5, "\nRequired: Java, Spark, Scala, AWS, Airflow, ETL, Azure.")], person);
  assert.equal(Math.floor(met.fit.score), Math.floor(short.fit.score));
  assert.ok(met.fit.score > short.fit.score);
  assert.ok(met.fit.score > gaps.fit.score);
  assert.equal(met.fit.connection.posting, gaps.fit.connection.posting);
  assert.ok(gaps.fit.missing.includes("Spark"));
});
