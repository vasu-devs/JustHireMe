import test from "node:test";
import assert from "node:assert/strict";
import assist from "../api/assist.js";
import { maxSourceBytes, writingInstructions } from "../src/jobs/writingInstructions.js";

const origin = "https://justhireme.ai";
const config = {
  ASSIST_ENABLED:"true", ASSIST_HASH_SALT:"local-only-32-character-fixture-salt",
  NEON_AI_GATEWAY_BASE_URL:"https://br-winter-pond-aptw82ef-api.ai.c-2.us-east-2.aws.neon.tech",
  NEON_AI_GATEWAY_TOKEN:"synthetic-credential-for-tests",
};
const body = { kind:"Cover letter", source:"Role: Analyst\n\nMy draft:\n[[PRIVATE_1]] built a dashboard.\n" };
const answer = (content = "A better line.", finish_reason = "stop") =>
  Response.json({ choices:[{ finish_reason, message:{ content } }] });

function trial({ env, ready = true, allow = () => true, upstream = () => answer() } = {}) {
  const admissions = [], calls = [];
  const store = { ready, call:async (name, args) => { admissions.push({ name, args }); return allow(args); } };
  const gateway = async (url, opts) => { calls.push({ url, ...opts }); return upstream(); };
  const run = async (data = body, headers = {}, method = "POST") => {
    const req = { method, body:data, socket:{ remoteAddress:"203.0.113.1" },
      headers:{ origin, host:"justhireme.ai", "content-type":"application/json; charset=utf-8", ...headers } };
    const res = { headers:{}, setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
      status(status) { this.code = status; return this; }, json(data) { this.body = data; } };
    await assist(req, res, { store, gateway, env:{ ...config, ...env } });
    assert.match(res.headers["cache-control"], /no-store/);
    if (res.code !== 200) {
      assert.deepEqual(Object.keys(res.body), ["error"]);
      assert.doesNotMatch(JSON.stringify(res.body), /synthetic|PRIVATE_1|203\.0|provider message/);
    }
    return res;
  };
  return { admissions, calls, run };
}

test("status only discloses availability, disabled and misconfigured sites spend nothing", async () => {
  for (const setup of [
    { ready:false },
    ...[{ ASSIST_ENABLED:undefined }, { ASSIST_ENABLED:"false" }, { ASSIST_HASH_SALT:"too-short" }, { NEON_AI_GATEWAY_TOKEN:"" },
      { ASSIST_DAILY_PER_CLIENT:"51" }, { ASSIST_DAILY_TOTAL:"1001" }, { ASSIST_DAILY_TOTAL:"1.5" },
      { ASSIST_DAILY_PER_CLIENT:"0" }, { ASSIST_DAILY_TOTAL:"2days" },
    ].map(env => ({ env })),
    ...["http://br-a-api.ai.c-2.us-east-2.aws.neon.tech", "https://example.com", "https://neon.tech",
      "https://br-a-api.ai.c-2.us-east-2.aws.neon.tech@evil.invalid",
      ...[".evil.invalid", ":444", "/v1", "?key=x", "#foo", "/../"].map(s=>config.NEON_AI_GATEWAY_BASE_URL+s),
    ].map(url => ({ env:{ NEON_AI_GATEWAY_BASE_URL:url } })),
  ]) {
    const { run, admissions, calls } = trial(setup);
    assert.deepEqual((await run(body, {}, "GET")).body, { enabled:false });
    assert.equal((await run()).code, 503);
    assert.equal(admissions.length + calls.length, 0);
  }
  const { run, admissions, calls } = trial();
  assert.deepEqual((await run(body, {}, "GET")).body, { enabled:true });
  assert.equal((await run(body, {}, "PUT")).code, 405);
  assert.equal(admissions.length + calls.length, 0);
});

test("only local same-origin JSON, fixed task and reviewed text can reach Neon", async () => {
  const { run, admissions, calls } = trial();
  for (const headers of [
    { origin:undefined }, { origin:"https://elsewhere.invalid" }, { origin:"http://justhireme.ai" },
    { "sec-fetch-site":"cross-site" }, { authorization:"Bearer personal-api-key" }, { "content-type":"text/plain" },
  ]) assert.equal((await run(body, headers)).code, 403);
  for (const invalid of [
    null, "[", [], { ...body, model:"other" }, { ...body, key:"personal" }, { ...body, url:"https://example.com" },
    ...[1, {}, "toString", "__proto__", "chat", "cv"].map(kind=>({ ...body, kind })),
    ...["", {}, " \t ", "name@example.com", "sk-abcdefghijklmnop", "Bearer mysecrettoken1", "postgres://example", "\0"].map(source=>({ ...body, source })),
  ]) assert.equal((await run(invalid)).code, 400);
  assert.equal((await run({ ...body, source:"é".repeat(6001) })).code, 413);
  assert.equal((await run({ kind:"Résumé bullet", source:"x".repeat(2401) })).code, 413);
  assert.equal((await run(body, { "content-length":"25001" })).code, 413);
  assert.equal(admissions.length + calls.length, 0);
});

test("every kind uses the shared trusted prompt and one bounded request to our branch", async () => {
  const { run, admissions, calls } = trial({ env:{ NEON_AI_GATEWAY_BASE_URL:config.NEON_AI_GATEWAY_BASE_URL + "/" } });
  for (const [kind, max] of Object.entries({
    "Résumé":2048, CV:2400, "Cover letter":1024, "Cold email":640, "X DM":512, "Résumé bullet":512,
    "Application answers":2048, "Job requirement":600,
  })) {
    const source = body.source.padEnd(maxSourceBytes(kind));
    const result = await run(JSON.stringify({ kind, source }));
    assert.equal(result.code, 200, kind);
    assert.deepEqual(result.body, { text:"A better line." });
    const call = calls.at(-1);
    assert.equal(call.url, config.NEON_AI_GATEWAY_BASE_URL + "/v1/chat/completions");
    assert.equal(call.method, "POST");
    assert.equal(call.redirect, "error");
    assert.ok(call.signal instanceof AbortSignal);
    assert.deepEqual(call.headers, { "Content-Type":"application/json", Authorization:"Bearer "+config.NEON_AI_GATEWAY_TOKEN });
    assert.deepEqual(JSON.parse(call.body), {
      model:"gpt-oss-120b", reasoning_effort:"low", max_tokens:max,
      messages:[{ role:"system", content:writingInstructions(kind) }, { role:"user", content:source }],
    });
  }
  assert.equal(calls.length, 8);
  assert.equal(admissions.length, 8);
  const first = admissions[0];
  assert.match(first.args.caller, /^[\w-]{43}$/);
  assert.deepEqual(first, { name:"admit_assist", args:{ caller:first.args.caller, individual:10, total:250 } });
});

test("Vercel supplies the network identity, never a client forwarding header or raw address", async () => {
  const { run, admissions } = trial({ env:{ VERCEL:"1", ASSIST_DAILY_PER_CLIENT:"2", ASSIST_DAILY_TOTAL:"25" } });
  assert.equal((await run(body, { "x-forwarded-for":"192.0.2.1" })).code, 503);
  assert.equal(admissions.length, 0);
  for (const [edge, forwarded] of [["192.0.2.2","192.0.2.3"],["192.0.2.2","192.0.2.4"],["192.0.2.5","192.0.2.3"]])
    assert.equal((await run(body, { "x-vercel-forwarded-for":edge, "x-forwarded-for":forwarded })).code, 200);
  const [one, two, three] = admissions.map(r=>r.args);
  assert.deepEqual(one, { caller:one.caller, individual:2, total:25 });
  assert.deepEqual(one, two);
  assert.notEqual(one.caller, three.caller);
  assert.doesNotMatch(JSON.stringify(admissions), /192\.0|dashboard|203\.0/);
});

test("quota denial, malformed database reply and database failure cannot spend a credit", async () => {
  for (const [allow, status] of [[()=>false,429], [()=>null,503], [()=>"true",503], [()=>{ throw Error("synthetic"); },503]]) {
    const { run, admissions, calls } = trial({ allow });
    assert.equal((await run()).code, status);
    assert.equal(admissions.length, 1);
    assert.equal(calls.length, 0);
  }
});

test("upstream errors, refusals and truncated answers stay private and are never retried", async () => {
  for (const [upstream, code] of [
    [()=>{ throw new Error("provider message"); },502],
    [()=>new Response("provider message", { status:429 }),429],
    [()=>new Response("provider message", { status:401 }),502],
    [()=>new Response("provider message"),502], [()=>answer(" ", "stop"),502],
    [()=>answer("unfinished", "length"),502], [()=>answer(config.NEON_AI_GATEWAY_TOKEN),502],
    [()=>answer("x".repeat(16001)),502], [()=>answer({ text:"provider message" }),502],
    [()=>Response.json({ choices:[{ finish_reason:"stop", message:{ content:"failed", refusal:"refused" } }] }),502],
  ]) {
    const { run, admissions, calls } = trial({ upstream });
    assert.equal((await run()).code, code);
    assert.equal(admissions.length, 1);
    assert.equal(calls.length, 1);
  }
});

test("a reviewed form batch crosses the sponsored route once with no personal provider key", async () => {
  const { sponsoredWrite } = await import("../src/jobs/sponsored.js");
  const { draftRequest, draftAnswers } = await import("../src/jobs/formWriter.js");
  const profile = { full_name:"Test Writer", email:"writer@example.org", experience:"Built a dashboard. Remove this example." };
  const fields = [{ draft:true, id:"question_1", label:"Tell us about a project.", type:"long", options:[] }];
  const batch = draftRequest(fields, { content:"We build dashboards." }, { title:"Analyst", company:"Example" }, profile);
  const source = batch.source.replace("Remove this example.", "Edited before sending.");
  const { run, calls } = trial({ upstream:()=>answer(JSON.stringify({ answers:[{ n:1, answer:"I built a dashboard." }] })) });
  async function send(url, options) {
    assert.equal(url, "/api/assist");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.deepEqual(options.headers, { "Content-Type":"application/json" });
    assert.deepEqual(JSON.parse(options.body), { kind:"Application answers", source });
    const res = await run(options.body);
    return Response.json(res.body, { status:res.code });
  }
  const write = (kind, text, signal) => sponsoredWrite(kind, text, signal, send);
  const result = await draftAnswers({ ...batch, fields, source, hosted:true }, profile, null, undefined, write);
  assert.equal(result.get("question_1").value, "I built a dashboard.");
  assert.equal(calls.length, 1);
  const message = JSON.parse(calls[0].body).messages[1].content;
  assert.equal(message, source);
  assert.match(message, /Edited before sending/);
  assert.doesNotMatch(message, /Test Writer|writer@example|Remove this example/);
});
