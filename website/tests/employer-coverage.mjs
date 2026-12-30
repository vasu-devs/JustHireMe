import assert from "node:assert/strict";
import test from "node:test";
import { sources } from "../server/boards.js";
import { boardLinks } from "../server/careers.js";
import { collect } from "../server/catalog.js";
import { readBoard } from "../server/sources.js";

const now = Date.parse("2026-12-30T20:00:00Z");
const recent = "2026-12-23T08:00:00Z";
const collectBoard = source => collect(null, now, (...args) => readBoard(...args), [source], false, 60);

test("Lever keeps the exact API path and indexes eligible postings by canonical board identity", async t => {
  const apiUrl = "https://api.lever.co/v0/postings/Wayground?mode=json";
  const boardUrl = "https://jobs.lever.co/Wayground";
  const target = sources.find(source => source.provider === "lever" && source.slug === "wayground");
  assert.equal(target?.url, apiUrl);
  assert.deepEqual(boardLinks(`<a href="${boardUrl}">Careers</a>`, "Wayground"), [
    { provider:"lever", slug:"Wayground", path:"jobs.lever.co/Wayground", review:false },
  ]);

  const id = index => `071307be-363d-46f3-8246-0a8e1dd0d00${index}`;
  const row = (index, overrides = {}) => ({
    id:id(index), hostedUrl:`${boardUrl}/${id(index)}`, text:"Software Engineer, Intern",
    descriptionPlain:"Write and test software.", categories:{ location:"Bangalore", commitment:"Intern" },
    country:"IN", workplaceType:"onsite", createdAt:Date.parse(recent), ...overrides,
  });
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json([
    row(1),
    row(2),
    row(3, { hostedUrl:`https://jobs.lever.co/Sprinto/${id(3)}` }),
    row(4, { hostedUrl:`${boardUrl}/${id(8)}` }),
    row(5, { createdAt:Date.parse("2026-10-01T00:00:00Z") }),
    row(6, { text:"Join our Talent Community" }),
  ]));

  const result = await collectBoard(target);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, apiUrl);
  assert.equal(options.redirect, "error");
  assert.deepEqual(result.boards.map(({ key, failed, received, rejected, count }) => ({ key, failed, received, rejected, count })), [
    { key:"lever:wayground", failed:false, received:6, rejected:2, count:1 },
  ]);
  const [job] = result.jobs;
  assert.deepEqual([job.id, job.url, job.company, job.location, job.workplace, job.commitment], [
    `lever:${id(1)}`, `${boardUrl}/${id(1)}`, "Wayground", "Bangalore", "On-site", "Internship",
  ]);
  assert.equal(boardLinks(`<a href="${boardUrl}">Careers</a>`, "Some other employer")[0].review, true);
});

test("Mission Healthcare collects a current office opening and excludes a closed opening", async t => {
  const target = sources.find(source => source.provider === "greenhouse" && source.slug === "missionhealthcare");
  const row = (id, overrides = {}) => ({
    id, title:"Healthcare Office Specialist", absolute_url:`https://job-boards.greenhouse.io/missionhealthcare/jobs/${id}`,
    first_published:recent, content:"<p>Coordinate admissions and answer billing questions.</p>",
    location:{ name:"Carson City, NV" }, ...overrides,
  });
  t.mock.method(globalThis, "fetch", async () => Response.json({ jobs:[
    row(101), row(102, { application_deadline:"2026-12-29T08:00:00Z" }),
  ], meta:{ total:2 } }));
  const result = await collectBoard(target);
  assert.deepEqual(result.jobs.map(job => [job.id, job.company, job.location]), [
    ["greenhouse:missionhealthcare:101", "Mission Healthcare", "Carson City, NV"],
  ]);
  assert.equal(result.boards[0].count, 1);
});

test("Ashby requires a listed, recent posting with a matching ID", async t => {
  const target = sources.find(source => source.provider === "ashby" && source.slug === "handshake");
  const id = index => `5c274077-6f8b-4c6c-ba95-8ac9bdd7190${index}`;
  const row = (index, overrides = {}) => ({
    id:id(index), jobUrl:`https://jobs.ashbyhq.com/handshake/${id(index)}`, title:"Software Engineer Intern",
    descriptionPlain:"Build, test, and ship software.", location:"San Francisco, CA", isListed:true,
    publishedAt:recent, ...overrides,
  });
  t.mock.method(globalThis, "fetch", async () => Response.json({ jobs:[
    row(1),
    row(2, { isListed:false }),
    row(3, { isListed:undefined }),
    row(4, { jobUrl:`https://jobs.ashbyhq.com/handshake/${id(9)}` }),
    row(5, { publishedAt:"2026-10-01T00:00:00Z" }),
  ] }));
  const result = await collectBoard(target);
  assert.equal(result.partial, false);
  assert.deepEqual(result.jobs.map(job => job.id), [`ashby:${id(1)}`]);
});
