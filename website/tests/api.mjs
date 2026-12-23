// The small public endpoints: feedback and download counts. Nothing here
// reaches GitHub or a real store.
import assert from "node:assert/strict";
import test from "node:test";
import feedback from "../api/feedback.js";
import downloads from "../api/downloads.js";

function reply() {
  const res = { headers:{}, statusCode:200, setHeader(name, value) { this.headers[name.toLowerCase()] = value; }, status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; }, end(value) { if (value !== undefined) this.body = typeof value === "string" ? JSON.parse(value) : value; return this; }, send(value) { this.end(value); return this; } };
  return res;
}
const post = (body, headers = {}) => ({ method:"POST", body, headers:{ host:"justhireme.ai", origin:"https://justhireme.ai", "content-type":"application/json", ...headers } });

test("feedback takes only our own form, a few times an hour, and cannot notify or link", async t => {
  process.env.GITHUB_FEEDBACK_TOKEN = "test";
  const issues = [], counts = new Map();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.endsWith("/issues")) issues.push(JSON.parse(options.body).body);
    return { ok:true, json:async () => ({ number:1, html_url:"https://example.invalid/1" }) };
  });
  const run = async (script, names, limits) => {
    if (names.some((name, i) => (counts.get(name) || 0) >= Number(limits[i]))) return 0;
    for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
    return 1;
  };
  const send = async (message, headers, options = { run, configured:() => true }) => {
    const res = reply();
    await feedback(post({ message, path:"/desktop/@octocat" }, headers), res, options);
    return res.statusCode;
  };
  assert.equal(await send("A long enough message.", { origin:"https://evil.example" }), 403);
  assert.equal(await send("A long enough message.", { "sec-fetch-site":"cross-site" }), 403);
  assert.equal(await send("A long enough message.", { "content-type":"text/plain" }), 403);
  assert.equal(await send("A long enough message.", {}, { run, configured:() => false }), 202);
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

test("a download on a fresh server does not zero the other counts", async t => {
  process.env.UPSTASH_REDIS_REST_URL = "https://store.example.invalid";
  process.env.UPSTASH_REDIS_REST_TOKEN = "test";
  const totals = [959, 537, 270];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const commands = JSON.parse(options.body);
    return { ok:true, status:200, json:async () => commands.length > 1 ? totals.map(result => ({ result })) : [{ result:[1, 271] }] };
  });
  const res = reply();
  await downloads({ method:"POST", headers:{}, body:{ visitorId:"visitor-1234567890", platform:"linux" } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual([res.body.windows, res.body.mac, res.body.linux, res.body.total], [959, 537, 271, 1767]);
});
