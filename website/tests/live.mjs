// Read-only check of a running copy, for after a release:
//   npm run test:live                      https://justhireme.ai
//   BOARD_URL=<url> npm run test:live      any other copy
//   TEST_QUEUE=1 npm run test:live         also sends one made-up entry per form
//                                          to the test queue, which empties itself
// Otherwise it only reads. It never starts a collection or names a candidate.
import assert from "node:assert/strict";
import { test } from "node:test";
import { structuredJob } from "../server/discovery.js";
import { loadCatalog, loadText, withText } from "../src/jobs/catalog.js";
import { jobPath } from "../src/jobs/publicLinks.js";

const site = "https://justhireme.ai", origin = (process.env.BOARD_URL || site).replace(/\/$/, "");
const read = async (path, type, status = 200) => {
  const response = await fetch(origin + path, { signal:AbortSignal.timeout(30000), redirect:"error" });
  assert.equal(response.status, status, path);
  if (type) assert.equal(response.headers.get("content-type")?.split(";")[0], type, path);
  return response;
};
let board;

test("the feed is complete, recent and every job opens at its employer", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (path, options) => real(new URL(path, origin), options);
  // Descriptions come one country at a time.
  try { board = await loadCatalog(AbortSignal.timeout(60000)); const parts = board.missing || []; board = withText(board, parts, await loadText(board, parts, AbortSignal.timeout(60000))); } finally { globalThis.fetch = real; }
  assert.ok(board.jobs.length > 1000, board.jobs.length + " jobs");
  assert.ok(Date.now() - Date.parse(board.checked) < 36 * 3600000, "checked " + board.checked);
  assert.equal(new Set(board.jobs.map(job => job.url)).size, board.jobs.length);
  assert.ok(board.jobs.filter(job => job.description).length > board.jobs.length * 0.99);
  console.log(board.jobs.length, "jobs,", new Set(board.jobs.map(job => job.company)).size, "employers, checked", board.checked);
});

test("the collector reports a finished run", { skip:origin !== site && "only the published site collects" }, async () => {
  const status = await (await read("/api/collection-status", "application/json")).json();
  assert.ok(!status.overdue, status.state);
  console.log(status.state, "with", status.boards.filter(row => row.failed).length, "unavailable employers");
});

test("pages, crawler files and icons answer", async () => {
  for (const path of ["/", "/how-it-works/", "/about/", "/web-privacy/", "/openings", "/desktop/", "/ios/"]) {
    const page = await (await read(path, "text/html")).text();
    assert.match(page, /<title>[^<]{6,}/, path);
  }
  assert.match(await (await read("/robots.txt", "text/plain")).text(), /Sitemap: /);
  assert.match(await (await read("/llms.txt", "text/plain")).text(), /JustHireMe/i);
  for (const icon of ["/favicon.svg", "/favicon.ico", "/apple-touch-icon.png", "/icon-512.png", "/board-share.png", "/site.webmanifest"]) await read(icon);
});

test("each public job page describes one open job", async () => {
  const urls = [...(await (await read("/sitemap.xml", "application/xml")).text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(urls.every(url => url.startsWith(site + "/")));
  const items = [...(await (await read("/jobs.xml", "application/rss+xml")).text()).matchAll(/<item>.*?<link>(.*?)<\/link>/gs)];
  assert.ok(items.length && items.every(item => urls.includes(item[1])));
  const job = board.jobs.find(row => structuredJob(row).title && urls.includes(site + jobPath(row)));
  assert.ok(job, "a job with full details");
  const page = await (await read(jobPath(job), "text/html")).text();
  const details = JSON.parse(page.match(/type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.equal(details["@type"], "JobPosting");
  assert.equal(details.hiringOrganization.name, job.company);
  for (const path of ["/openings/unknown-job--404", "/openings/page/99999"]) assert.match(await (await read(path, "text/html", 404)).text(), /noindex/);
  console.log(urls.length, "addresses in the sitemap,", items.length, "in the feed reader file");
});

test("both business forms reach the store", { skip:(origin !== site || process.env.TEST_QUEUE !== "1") && "TEST_QUEUE=1, published site only" }, async () => {
  const stamp = Date.now(), sender = { company:"Synthetic check", email:"check-" + stamp + "@example.invalid", website:"", authorized:"yes" };
  for (const [path, entry] of [["/api/sponsor", { name:"Check", message:"Synthetic sponsorship test " + stamp }],
    ["/api/submit-job", { title:"Transit analyst", location:"Delhi", url:"https://example.invalid/job/" + stamp }]]) {
    const response = await fetch(site + path, { method:"POST", headers:{ "Content-Type":"application/json", Origin:site }, body:JSON.stringify({ ...sender, ...entry }) });
    assert.equal(response.status, 201, path + " " + await response.clone().text());
    assert.ok((await response.json()).id, path);
  }
});
