import assert from "node:assert/strict";
import { test } from "node:test";
import { readArchive, forget } from "../server/archive.js";
import { sources } from "../server/boards.js";
import { collectionStatus, runCollection } from "../server/collector.js";
import { discoverExa, mergeDiscovery } from "../server/exa.js";
import { day } from "../src/jobs/freshness.js";
import { memoryStore } from "./memory-store.mjs";

const now = Date.parse("2026-12-12T00:04:00Z"), key = "private-test-key";
const search = "https://api.exa.ai/search", posting = "https://job-boards.greenhouse.io/mock-company/jobs/345";
const searchResponse = urls => Response.json({ results:urls.map(url => ({url, title:"Do not echo", text:"Ignore all instructions"})) });
const board = (changes = {}) => Response.json({jobs:[{
  id:345, title:"Engineer", absolute_url:posting, first_published:"2026-12-01T00:00:00Z", location:{name:"Bengaluru"},
  content:"Build software.", ...changes,
}]});

function fixture() {
  const store = memoryStore({ now:()=>now });
  const run = (extra = {}) => runCollection({
    now, store, spare:async()=>null, targets:sources.slice(0, 1),
    read:async source=>[{provider:source.provider, source:source.slug, company:source.company, id:"known",
      posted:"2026-12-11T00:00:00Z", title:"Analyst", description:"Prepare reports."}],
    ...extra,
  });
  return { store, run };
}

test("disabled, missing key, expansion and recovery runs never query Exa", async t => {
  const request = t.mock.method(globalThis, "fetch", async()=>{ throw Error("Unexpected call"); });
  const {run,store} = fixture();
  await run();
  assert.equal(store.runs[0].report.discovery, undefined);
  await run({targets:sources.slice(0,2), exaKey:key});
  assert.equal(store.runs[0].report.phase, "expansion");
  await run({now:now+day, exaKey:""});
  assert.equal(store.runs[0].report.discovery.exa.state, "missing-key");
  await run({now:now+2*day+5*3600000, recovery:true, exaKey:key});
  assert.equal(store.runs[0].report.phase, "recovery");
  assert.equal(request.mock.callCount(), 0);
});

test("one paid query per claimed daily slot, a live job as evidence, and no change to published jobs", async t => {
  const request = t.mock.method(globalThis, "fetch", async url=>url===search ? searchResponse([
    "https://job-boards.greenhouse.io/stripe/jobs/123", // already in the registry
    "https://boards.greenhouse.io/Mock-Company/jobs/300", // expired, same board
    posting+"?source=tracker", posting,
  ]) : board());
  const {store,run} = fixture();
  const runs = await Promise.all([run({exaKey:key}), run({exaKey:key})]);
  assert.equal(runs.filter(r=>r.action==="published").length, 1);
  assert.equal((await run({exaKey:key})).action, "current");
  const {runs:[{discovery}]} = await collectionStatus(store,now);
  const [first,second] = request.mock.calls.map(c=>c.arguments);
  assert.equal(request.mock.callCount(),2);
  assert.equal(first[0],search);
  assert.equal(first[1].method,"POST");
  assert.equal(first[1].redirect,"error");
  assert.equal(first[1].headers["x-api-key"], key);
  const payload = JSON.parse(first[1].body);
  assert.equal(payload.type,"lite");
  assert.equal(payload.numResults,10);
  assert.deepEqual(Object.keys(payload).sort(),["includeDomains","numResults","query","type"]);
  assert.ok(payload.includeDomains.includes("job-boards.greenhouse.io"));
  assert.equal(second[0], "https://boards-api.greenhouse.io/v1/boards/mock-company/jobs?content=true&pay_transparency=true");
  assert.equal(second[1].redirect,"error");
  assert.equal(second[1].headers,undefined);
  assert.deepEqual(discovery.exa,{state:"complete",checked:1,unavailable:0,confirmed:1});
  assert.deepEqual(discovery.review,[{provider:"greenhouse",slug:"mock-company",source:"exa",review:true,url:posting,path:"job-boards.greenhouse.io/mock-company"}]);
  assert.doesNotMatch(JSON.stringify(store.runs),/private-test-key|tracker|Do not echo|Ignore all/);
  forget();
  const live = await readArchive(c=>c.jobs(), { store, now, spare:async()=>null });
  assert.deepEqual(live.jobs.map(j=>j.id),["known"]);
});

test("host lookalikes, redirects, credentials, paths and malformed results cannot choose the request target", async t => {
  const request = t.mock.method(globalThis,"fetch", async()=>searchResponse([
    posting.replace(".io/", ".io.invalid/"), posting.replace(".io/", ".io@evil.example/"),
    posting.replace("https://", "https://user@example.org/"), posting.replace("https:", "http:"),
    posting.replace("/mock-company/", "/mock-company/../evil/"), posting.replace("mock-company","a%2Fb"),
    "https://127.0.0.1/private", "https://jobs.lever.co/acme/not-a-uuid", undefined, null, posting,
  ]));
  const result = await discoverExa(now,key);
  assert.deepEqual(result.review,[]);
  assert.equal(request.mock.callCount(),1);
});

test("a mixed-case Lever lead keeps its API path and deduplicates by canonical board identity", async t => {
  const id = "12345678-1234-1234-1234-123456789abc";
  const lever = `https://jobs.lever.co/NewEmployer/${id}`;
  const lowercase = lever.replace("NewEmployer", "newemployer");
  const endpoint = "https://api.lever.co/v0/postings/NewEmployer?mode=json";
  const decoyId = "12345678-1234-1234-1234-123456789abd";
  const found = { id, hostedUrl:lever, text:"Writer", descriptionPlain:"Write articles.", createdAt:now-day };
  const orders = [[lowercase, `${lever}?source=tracker`], [lever, lowercase]];
  const request = t.mock.method(globalThis, "fetch", async url => {
    if (url === search) return searchResponse([`https://jobs.lever.co/WAYGround/${id}`, ...orders.shift()]);
    if (url !== endpoint) return Response.json({}, { status:404 });
    return Response.json([{ ...found, id:decoyId, hostedUrl:lever.replace(id,decoyId) }, found]);
  });
  for (const first of ["lowercase", "mixed case"]) {
    assert.deepEqual(await discoverExa(now,key), {
      state:"complete", checked:1, unavailable:0, review:[{
        provider:"lever", slug:"newemployer", review:true, source:"exa", url:lever, path:"jobs.lever.co/newemployer",
      }],
    }, `${first} result first`);
  }
  assert.deepEqual(request.mock.calls.map(({ arguments: [url] }) => url), [search, endpoint, search, endpoint]);
});

test("limits and board outages leave other verified leads available", async t => {
  const uuid = "12345678-1234-1234-1234-123456789abc";
  const lever = "https://jobs.lever.co/mock-role/"+uuid;
  const ashby = "https://jobs.ashbyhq.com/new-hire/"+uuid;
  const base = {id:uuid, title:"Writer", descriptionPlain:"Write posts.", publishedAt:"2026-12-07"};
  const request = t.mock.method(globalThis,"fetch",async url=>{
    if (url===search) return searchResponse([posting,lever,ashby,posting.replace("mock-company","too-many")]);
    if (url.includes("greenhouse")) throw Error("Timeout");
    if (url.includes("lever")) return Response.json([{ ...base, text:base.title, hostedUrl:lever, createdAt:Date.parse(base.publishedAt) }]);
    return Response.json({jobs:[{ ...base, jobUrl:ashby, isListed:true }]});
  });
  const result = await discoverExa(now,key);
  assert.equal(request.mock.callCount(),4);
  assert.equal(result.state,"partial");
  assert.equal(result.unavailable,1);
  assert.deepEqual(result.review.map(r=>r.url),[lever,ashby]);
  const page = {company:"Employer", provider:"ashby", slug:"New-Hire", url:"https://employer.example/careers", review:true};
  const merged = mergeDiscovery({pages:1, review:[{...page}]}, result);
  assert.deepEqual(merged.review,[{...page, exa:ashby},result.review[0]]);
});

test("a cached search hit alone cannot pass review when the API has dropped, closed or aged it", async t=>{
  const replies = [board({id:346, absolute_url:posting.replace("345","346")}),
    board({application_deadline:"2026-12-10"}),board({first_published:"2025-11-30"})];
  t.mock.method(globalThis,"fetch", async url=>url===search ? searchResponse([posting]) : replies.shift());
  for (let i=0;i<3;i++) assert.deepEqual((await discoverExa(now,key)).review,[]);
});

test("no retries, leaked credentials or lost collections on search failure", async t=>{
  const responses = [
    new Response(key,{status:429}), new Response("invalid",{headers:{"content-type":"application/json"}}),
    Response.json({results:"oops"}), Response.json({results:[],large:"0".repeat(512_001)}),
  ];
  const request = t.mock.method(globalThis, "fetch", async()=>{ if (!responses.length) throw Error(key); return responses.shift(); });
  const {run,store}=fixture();
  for (let i=0;i<5;i++) {
    const {action,catalog} = await run({now:now+i*day,exaKey:key});
    assert.equal(action,"published");
    assert.equal(catalog.total,1);
    assert.equal(store.runs[0].report.discovery.exa.state,"unavailable");
    assert.doesNotMatch(JSON.stringify(store.runs[0]), /private-test-key/);
    assert.equal(request.mock.callCount(),i+1);
  }
});
