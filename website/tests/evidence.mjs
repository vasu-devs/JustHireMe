import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIndex, locationMatches } from "../src/jobs/fit.js";
import openings from "../api/openings.js";
import { collect } from "../server/catalog.js";
import { decodeFeed, encodeFeed } from "../server/feed.js";

const person = {
  skills: "Python", goal: "Data Analyst", introduction: "",
  projects: "Planned hospital staffing with SQL and Tableau.\nNo experience with Java.",
  years: "2", workplace: "Remote", region: "Bangalore",
};
const opening = { title: "Reporting Specialist", description: "Use SQL, Tableau and Python to forecast demand.",
  location: "Bengaluru, India", workplace: "Remote" };

test("project evidence, named tools, adjacent roles and experience are distinct signals", () => {
  const [role, senior, unrelated] = buildIndex([
    opening, { ...opening, description: opening.description + " Minimum 8+ years of experience." },
    { ...opening, description: "Write Java and PostgreSQL. SQL is not required." },
  ])(person);
  assert.deepEqual(role.fit.proof.map(row => row.skill), ["SQL", "Tableau"]);
  assert.equal(role.fit.proof[0].line, person.projects.split("\n")[0]);
  assert.ok(role.fit.adjacent);
  assert.deepEqual(role.fit.listed, ["Python"]);
  assert.ok(role.fit.score > senior.fit.score && senior.fit.score > unrelated.fit.score);
  assert.equal(unrelated.fit.proof.length, 0);
  assert.deepEqual(unrelated.fit.gaps.sort(), ["Java", "PostgreSQL"]);
  assert.ok(locationMatches("Bangalore, India", "Bengaluru"));
});

test("matches marketing evidence without requiring a technology profile or job title", () => {
  const [sales, engineer] = buildIndex([
    { ...opening, description: "Run campaigns in Salesforce and HubSpot." }, opening,
  ])({ ...person, skills: "", goal: "", projects: "Moved contacts into HubSpot and Salesforce." });
  assert.equal(sales.fit.proof.length, 2);
  assert.ok(sales.fit.score > engineer.fit.score);
  assert.equal(sales.fit.adjacent, false);
});

test("only listed employer links are published, one bad board cannot impersonate another", async t => {
  const id = "50fb2790-5cf3-4025-9d52-2f31b112fbc2";
  const fixture = { id, title: "Lead", descriptionPlain: "A description", isListed: true,
    jobUrl: "https://jobs.ashbyhq.com/ema/" + id, publishedAt: new Date(Date.now()-86400000).toISOString() };
  t.mock.method(globalThis, "fetch", async url => {
    assert.ok(!url.includes("private-marker"));
    if (!url.includes("/ema?")) throw new Error("Unavailable");
    return { ok: true, json: async () => ({ jobs: [fixture, fixture, { ...fixture, isListed: false, title: "Secret" },
      { ...fixture, jobUrl: "https://untrusted.test/" + id }, { ...fixture, id: "wrong" }] }) };
  });
  const headers = {};
  const res = { setHeader(k, v) { headers[k] = v; }, end(body) { this.body = body; } };
  await openings({ method: "POST" }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(globalThis.fetch.mock.calls.length, 0);
  const { jobs, ...metadata } = await collect(null);
  assert.equal(metadata.partial, true);
  const feed = decodeFeed(await encodeFeed({ ...metadata, jobs, total:jobs.length }));
  assert.deepEqual(feed.jobs.map(row => [row.title, row.description]), [["Lead", "A description"]]);
  assert.doesNotMatch(JSON.stringify(feed), /Secret|untrusted|private-marker/);
});

import { profileGraph } from "../src/jobs/fit.js";
import { compose } from "../src/jobs/compose.js";
import { readFile } from "../src/jobs/resume.js";

test("desktop exports produce a profile graph independently of listings", async () => {
  const file = new File([JSON.stringify({
    n: "Test Person", skills: [{n:"Python"}],
    projects: [{ title: "Routes", stack: ["GeoTools"], impact: "Reduced detours" }],
    exp: [{ role: "Planner", co: "Town", d: "Used GeoTools to create maps." }],
    education: ["BA"], certifications: [{title:"Cartography"}], achievements:["Prize"],
  })], "local.json");
  const profile = await readFile(file);
  const graph = profileGraph(profile);
  assert.deepEqual(graph.nodes.map(n => n.kind), ["person","experience","projects","education","certificates","awards","skill","skill"]);
  const uses = graph.edges.filter(edge => edge.relation === "uses");
  assert.deepEqual(uses.map(edge => edge.from), ["experience0", "projects0"]);
  assert.ok(uses.every(edge => edge.to === "skill:GeoTools"));
  const job = { ...opening, description: "Use GeoTools to manage maps." };
  const [role] = buildIndex([job])(profile, graph);
  assert.equal(role.fit.proof[0].skill, "GeoTools");
  assert.deepEqual(profileGraph(profile), graph);
  const draft = compose(profile, role, "Résumé", graph);
  assert.match(draft, /Routes\n• Reduced detours/);
  assert.match(draft, /Planner · Town\n• Used GeoTools to create maps/);
  assert.doesNotMatch(draft, /manage maps/);
});

test("embeddings can reverse a tie and reorder evidence without inventing a skill", () => {
  const profile = { ...person, skills: "", projects: "First\nSecond", goal: "", workplace: "", region: "" };
  const graph = profileGraph(profile);
  const rank = buildIndex(["AWS", "Docker"].map(description => ({ ...opening, description })));
  const plain = rank(profile, graph);
  assert.equal(plain[0].fit.score, plain[1].fit.score);
  const [first, second] = rank(profile, graph, {
    nodes: new Map([["projects0", [1,0,0]], ["projects1", [0,1,0]]]), jobs: [[0,0,1],[0,1,0]],
  });
  assert.ok(second.fit.score > first.fit.score);
  const text = compose(profile, second, "Résumé", graph);
  assert.match(text, /Second\n\nFirst/);
  assert.doesNotMatch(text, /Docker|AWS/);
  assert.deepEqual(second.fit.proof, []);
});
