// The small public endpoints: feedback and download counts. Nothing here
// reaches GitHub or a real store.
import assert from "node:assert/strict";
import test from "node:test";
import feedback from "../api/feedback.js";
import downloads from "../api/downloads.js";
import submitJob, { handler } from "../api/submit-job.js";
import views from "../api/views.js";
import waitlist from "../api/waitlist.js";
import { carryOver } from "../server/carryover.js";
import { memoryStore } from "./memory-store.mjs";

function reply() {
  const res = { headers:{}, statusCode:200, setHeader(name, value) { this.headers[name.toLowerCase()] = value; }, status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; }, end(value) { if (value !== undefined) this.body = typeof value === "string" ? JSON.parse(value) : value; return this; }, send(value) { this.end(value); return this; } };
  return res;
}
const post = (body, headers = {}) => ({ method:"POST", body, headers:{ host:"justhireme.ai", origin:"https://justhireme.ai", "content-type":"application/json", ...headers } });

test("feedback takes only our own form, a few times an hour, and cannot notify or link", async t => {
  process.env.GITHUB_FEEDBACK_TOKEN = "test";
  const issues = [], store = memoryStore();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.endsWith("/issues")) issues.push(JSON.parse(options.body).body);
    return { ok:true, json:async () => ({ number:1, html_url:"https://example.invalid/1" }) };
  });
  const send = async (message, headers, options = { store }) => {
    const res = reply();
    await feedback(post({ message, path:"/desktop/@octocat" }, headers), res, options);
    return res.statusCode;
  };
  assert.equal(await send("A long enough message.", { origin:"https://evil.example" }), 403);
  assert.equal(await send("A long enough message.", { "sec-fetch-site":"cross-site" }), 403);
  assert.equal(await send("A long enough message.", { "content-type":"text/plain" }), 403);
  assert.equal(await send("A long enough message.", {}, { store:{ ready:false } }), 202);
  assert.equal(issues.length, 0);
  assert.equal(await send("Hello @octocat\n```\nout http://spam.example\n````\n@team"), 200);
  const [body] = issues;
  assert.match(body, /`{5}text\nHello @octocat[\s\S]*@team\n`{5}$/);
  assert.doesNotMatch(body, /Page: .*@/);
  assert.equal(await send("A second message."), 200);
  assert.equal(await send("A third message."), 200);
  assert.equal(await send("A fourth message."), 429);
  assert.equal(issues.length, 3);
});

test("a download on a fresh server does not zero the other counts, and counts a person once", async t => {
  process.env.DOWNLOAD_COUNT_BASELINE = "1000";
  t.after(() => { delete process.env.DOWNLOAD_COUNT_BASELINE; });
  const store = memoryStore();
  const get = async visitorId => {
    const res = reply();
    await downloads({ method:"POST", headers:{}, body:{ visitorId, platform:"linux" } }, res, { store });
    assert.equal(res.statusCode, 200);
    return [res.body.windows, res.body.mac, res.body.linux, res.body.total, res.body.counted];
  };
  assert.deepEqual(await get("visitor-1234567890"), [543, 304, 154, 1001, true]);
  assert.deepEqual(await get("visitor-1234567890"), [543, 304, 154, 1001, false]);
  const res = reply();
  await views({ method:"POST", headers:{}, body:{ visitorId:"visitor-1234567890" } }, res, { store });
  assert.deepEqual([res.body.counted, res.body.total], [true, 1]);
});

test("forms save once, stop after six an hour, and never claim a receipt they do not have", async t => {
  t.mock.method(console, "error", () => {});
  const store = memoryStore(), job = { company:"Example", email:"jo@example.org", title:"Cook", location:"Pune", url:"https://example.org/jobs/1", authorized:"yes" };
  const send = async (body, run = handler({ store })) => { const res = reply(); await run(post(body, { "x-forwarded-for":"203.0.113.7" }), res); return res; };
  const first = await send(job);
  assert.equal(first.statusCode, 201);
  const [row] = await store.call("inbox", { box:"job" });
  assert.deepEqual([row.id, row.company, row.url], [first.body.id, "Example", "https://example.org/jobs/1"]);
  assert.equal((await send(job)).statusCode, 409);
  for (let i = 2; i < 6; i++) assert.equal((await send({ ...job, url:"https://example.org/jobs/" + i })).statusCode, 201);
  assert.equal((await send({ ...job, url:"https://example.org/jobs/9" })).statusCode, 429);
  assert.equal((await send(job, handler({ store:{ ready:true, call:async () => { throw new Error("offline"); } } }))).statusCode, 503);
  assert.equal((await send(job, submitJob)).statusCode, 503, "no store configured");

  const join = async (body, options = { store }) => { const res = reply(); await waitlist(post(body, { "x-forwarded-for":"203.0.113.7" }), res, options); return res; };
  assert.deepEqual((await join({ email:" Jo@Example.org ", list:"ios" })).body, { joined:true, already:false, count:1 });
  assert.deepEqual((await join({ email:"jo@example.org", list:"ios" })).body, { joined:true, already:true, count:1 });
  assert.equal((await join({ email:"jo" })).statusCode, 400);
  assert.equal((await join({ email:"jo@example.org" }, { store:{ ready:false } })).statusCode, 202);
  assert.equal((await join({ email:"jo@example.org" }, { store:{ ready:true, call:async () => { throw new Error("offline"); } } })).statusCode, 500);
});

test("the old store's records move over on the first night it answers, and only once", async t => {
  const names = { UPSTASH_REDIS_REST_URL:"https://old.invalid", UPSTASH_REDIS_REST_TOKEN:"fixture", DOWNLOAD_COUNT_BASELINE:"1000", VIEW_COUNT_BASELINE:"50" };
  Object.assign(process.env, names);
  t.after(() => { for (const name of Object.keys(names)) delete process.env[name]; });
  const errors = t.mock.method(console, "error", () => {}), told = t.mock.method(console, "log", () => {}), store = memoryStore();
  const sent = { id:"50fb2790-5cf3-4025-9d52-2f31b112fbc2", received:"2026-12-01T09:00:00.000Z", company:"Example", email:"jo@example.org" };
  const old = new Map([["justhireme:views:total", "900"], ["justhireme:downloads:windows", "700"], ["justhireme:downloads:linux", "200"], ["jhm:job-inbox:" + "a".repeat(64), JSON.stringify(sent)]]);
  let down = true;
  const asked = t.mock.method(globalThis, "fetch", async (url, options) => {
    if (down) return new Response('{"error":"reached current Fixed plan limits"}', { status:403 });
    return Response.json(JSON.parse(options.body).map(([op, name,, match]) => ({ result:op === "GET" ? old.get(name) ?? null :
      op === "ZRANGE" ? name.endsWith("cloud") ? ["ada@example.org", "1764579600000"] : [] :
      [name === "0" ? "7" : "0", [...old.keys()].filter(one => one.startsWith(match.slice(0, -1)))] })));
  });
  await store.call("count", { name:"views", start:50, visitor:"new", seconds:0 });
  await carryOver(store);
  assert.equal(errors.mock.calls[0].arguments[0], "OLD_STORE_WAITING");
  assert.deepEqual(await store.call("totals", { names:["views"] }), { views:51 });
  // Fresh copies, so no count is left over from the tests above.
  const [{ default:views }, { default:downloads }] = await Promise.all([import("../api/views.js?carry"), import("../api/downloads.js?carry")]);
  const count = async (run, request) => { const res = reply(); await run({ headers:{}, ...request }, res, { store }); return res.body; };
  for (const run of [views, downloads]) assert.deepEqual(await count(run, { method:"GET" }), { configured:true, total:null }, "an unread count is never shown as zero");
  assert.deepEqual(await count(views, { method:"POST", body:{ visitorId:"early-visitor" } }), { configured:true, counted:true, total:null });
  assert.deepEqual(await count(downloads, { method:"POST", body:{ visitorId:"early-visitor", platform:"mac" } }), { configured:true, counted:true, platform:"mac", total:null });

  down = false;
  await carryOver(store);
  assert.deepEqual(told.mock.calls[0].arguments, ["OLD_STORE_CARRIED", { counters:3, waitlist:1, inbox:1 }]);
  assert.deepEqual(await store.call("totals", { names:["views", "downloads:windows", "downloads:mac", "downloads:linux"] }), { views:902, "downloads:windows":700, "downloads:mac":305, "downloads:linux":200 });
  assert.equal((await count(views, { method:"GET" })).total, 902, "nothing counted before the copy is remembered after it");
  assert.equal((await count(downloads, { method:"GET" })).total, 1205);
  assert.equal(await store.call("waiting", { list:"cloud" }), 1);
  assert.equal((await store.call("inbox", { box:"job" }))[0].company, "Example");
  const before = asked.mock.callCount();
  await carryOver(store);
  assert.equal(asked.mock.callCount(), before, "it never asks again");
});
