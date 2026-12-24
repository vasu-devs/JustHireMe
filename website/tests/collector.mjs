import assert from "node:assert/strict";
import { test } from "node:test";
import { collectionStatus, runCollection } from "../server/collector.js";
import { collect } from "../server/catalog.js";
import { forget, keys, readArchive } from "../server/archive.js";
import { decodeFeed } from "../server/feed.js";
import { pruneCatalog } from "../src/jobs/catalog.js";
import { normalize, sources } from "../server/sources.js";
import { postingKey } from "../src/jobs/openingLinks.js";

const day = 86400000;
const start = Date.parse("2026-12-12T00:07:00Z");
const sourcesUnderTest = sources.slice(0, 2);
const jobs = sourcesUnderTest.map(({slug,provider,company}, i) => ({
  id:provider + ":" + i, source:slug, provider, company, title:"Developer", posted:"2026-12-10T12:00:00Z"
}));
function fetchRows(source) { return jobs.filter(job => job.source === source.slug); }

// What a visitor sees at `now`: the published feed, with expired rows dropped.
async function activeCatalog(store, now) {
  forget();
  const catalog = await readArchive(async c => decodeFeed(await c.body()), { store, now, spare:async () => null });
  const shown = pruneCatalog(catalog, now);
  return { ...shown, total:shown.jobs.length };
}

// Deterministic clock and in-memory responses for collector failure paths. The
// actual Lua transactions are also exercised by the staged deployment check.
function fixture() {
  const memory = new Map();
  const runs = [];
  async function store([op,key,value]) {
    if (op === "GET") return memory.get(key) ?? null;
    if (op === "LRANGE") return [...runs];
    if (op === "EXPIRE") return 1;
    assert.ok(["SET","HSET"].includes(op));
    memory.set(key,value);
    return "OK";
  }
  const pipe = commands => Promise.all(commands.map(store));
  async function script(lua, names, args) {
    const [token] = args;
    if (names.length === 4) {
      if (memory.has(keys.lease)) return "running";
      if (memory.has(names[1])) return "attempted";
      if ((memory.get(keys.current) || "") !== args[3]) return "changed";
      memory.set(keys.lease,token);
      memory.set(names[1],1);
      runs.unshift(args[2]);
      return "claimed";
    }
    if (memory.get(keys.lease) !== token) return 0;
    memory.delete(keys.lease);
    if (names.length === 3) {
      memory.set(keys.current,args[1]);
      runs[0] = args[3];
    } else runs[0] = args[1];
    return 1;
  }
  const run = (now, read = fetchRows, recovery = false) =>
    runCollection({ store, pipe, script, refresh() { refreshed++; }, spare:async () => null, targets:sourcesUnderTest, now, read, recovery });
  let refreshed = 0;
  return { store, pipe, script, run, memory, runs, refreshed:() => refreshed };
}

test("normal and recovery invocations cannot republish a successful day",async()=>{
  const {refreshed,run,store,runs}=fixture();
  const attempts=await Promise.all([run(start),run(start)]);
  assert.equal(attempts.filter(a=>a.action==="published").length,1);
  const first=await activeCatalog(store,start);
  assert.equal(first.total,2);
  assert.equal((await run(start+3000)).action,"current");
  assert.equal((await run(start+5*3600000,fetchRows,true)).action,"current");
  assert.equal(runs.length,1);
  assert.equal((await collectionStatus(store,start)).state,"complete");
  assert.equal((await collectionStatus(store,start+day+3*3600000)).state,"overdue");
  // A missed day keeps the last board up; after a week it is no longer honest.
  assert.equal((await activeCatalog(store,start+2*day)).total,2);
  await assert.rejects(activeCatalog(store,start+7*day),/No recent catalog/);
  assert.equal(refreshed(),1);
  assert.equal(runs.length,1);
});

test("the second schedule recovers a missed day and retries only failed sources after a partial day",async()=>{
  const {run,store}=fixture();
  assert.equal((await run(start,fetchRows,true)).action,"early");
  const first=await run(start+5*3600000,fetchRows,true);
  assert.equal(first.catalog.total,2);
  const partial=await run(start+day,source=>{
    if (source===sourcesUnderTest[1]) throw Error("upstream timeout");
    return [];
  });
  assert.deepEqual(partial.catalog.changes,{added:0,removed:1,carried:1,expired:0});
  assert.equal(partial.catalog.boards[1].attempts,2);
  const checked=[];
  const recovered=await run(start+day+5*3600000,source=>{checked.push(source.slug);return fetchRows(source)},true);
  assert.deepEqual(checked,[sourcesUnderTest[1].slug]);
  assert.equal(recovered.catalog.partial,false);
  assert.equal(recovered.catalog.total,1);
  const {jobs:rows}=await activeCatalog(store,start+day+5*3600000);
  assert.equal(rows[0].firstSeen,first.catalog.checked);
  assert.equal(rows[0].stale,false);
});

test("a total outage preserves the last valid revision until a successful recovery",async()=>{
  const {run,store}=fixture();
  const prior=await run(start);
  await assert.rejects(run(start+day,()=>{throw Error("offline")}),/All boards/);
  assert.equal((await run(start+day+90000)).action,"attempted");
  const status=await collectionStatus(store,start+day);
  assert.equal(status.state,"failed");
  assert.equal(status.runs[0].step,"collect");
  assert.equal(status.revision,prior.catalog.revision);
  const recovery=await run(start+day+5*3600000,fetchRows,true);
  assert.notEqual(recovery.catalog.revision,prior.catalog.revision);
  assert.equal((await collectionStatus(store,start+day+5*3600000)).state,"complete");
});

test("interrupted runs are visible and a missing public page can be rebuilt",async()=>{
  const {run,runs,store,memory}=fixture();
  await run(start);
  runs.unshift(JSON.stringify({state:"running",started:new Date(start).toISOString()}));
  assert.equal((await collectionStatus(store,start+91000)).state,"running");
  assert.equal((await collectionStatus(store,start+331000)).state,"interrupted");
  const key=[...memory.keys()].find(k=>k.endsWith(":feed:0"));
  assert.ok(key);
  memory.delete(key);
  const rebuilt=await run(start+day);
  assert.equal(rebuilt.catalog.total,2);
  assert.equal(JSON.parse(runs[0]).rebuilt,true);
});

test("embedded application URLs are bound to employer, hostname, path and ID",async()=>{
  const row={id:1,title:"Analyst",first_published:"2026-12-10",content:"Data",absolute_url:"https://slice.careers/careers-listing?gh_jid=1"};
  const slice=sources.find(s=>s.slug==="slice");
  assert.equal(normalize(slice,row,start).company,"Slice");
  assert.equal(normalize({...slice,slug:"other"},row,start),undefined);
  assert.equal(normalize(slice,{...row,id:2},start),undefined);
  assert.equal(postingKey(row.absolute_url+"&return=x"),undefined);
  assert.equal(postingKey("https://www.observe.ai/position?gh_jid=2").slug,"observeai");
  assert.equal(postingKey("https://www.observe.ai.example.org/position?gh_jid=2"),undefined);
  const result=await collect(null,start,()=>[],sourcesUnderTest);
  assert.equal(result.partial,false);
  assert.equal(result.jobs.length,0);
});

test("age cutoff applies on successful scans, provider edits, recovery and exact boundaries", async()=>{
  const source=sourcesUnderTest[0];
  const role=age=>({...jobs[0],posted:new Date(start-age).toISOString()});
  const scan=(age,days,previous)=>collect(previous,start,()=>[role(age)],[source],false,days);
  for (const days of [7,14,30]) {
    const fresh=await scan(days*day-1,days);
    assert.equal(fresh.jobs.length,1);
    assert.equal((await scan(days*day,days)).jobs.length,0);
    assert.equal((await scan(days*day,days)).boards[0].count,0);
    for(const read of [()=>[role(0)],()=>{throw Error("offline")}]) {
      const next=await collect(fresh,start+1,read,[source],false,days);
      assert.equal(next.jobs.length,0);
      assert.equal(next.boards[0].count,0);
      assert.deepEqual(next.changes,{added:0,removed:0,carried:0,expired:1});
    }
  }
  assert.equal((await scan(30*day,90)).jobs.length,0);
  assert.equal((await scan(-1000,30)).jobs.length,0);
});

test("older stored snapshots are filtered at read time, even before the next collection",async()=>{
  const {run,store}=fixture();
  const posted=new Date(start-30*day+1000).toISOString();
  await run(start,source=>fetchRows(source).map(row=>({...row,posted})));
  assert.equal((await activeCatalog(store,start)).total,2);
  const active=await activeCatalog(store,start+1000);
  assert.equal(active.total,0);
  assert.deepEqual(active.boards.map(b=>b.count),[0,0]);
});

test("application deadlines and fallback verification can end an opening sooner",async()=>{
  const source=sourcesUnderTest[0];
  const expires=new Date(start+day+3000).toISOString();
  const first=await collect(null,start,()=>[{...jobs[0],expires}],[source]);
  const partial=await collect(first,start+day,()=>{throw Error()},[source]);
  assert.equal(Date.parse(partial.jobs[0].staleUntil), start+2*day);
  const recovery=await collect(partial,start+day+3000,()=>[{...jobs[0],expires}],[source],true);
  assert.equal(recovery.jobs.length,0);
  assert.equal(recovery.changes.expired,1);
});

test("Lever HTML-only postings keep the job text and discard markup and scripts", () => {
  const source = sources.find(s=>s.slug==="paytm");
  const id = "5e4d2add-edeb-4602-a465-407bd1dc2828";
  const row = {id, hostedUrl:"https://jobs.lever.co/paytm/"+id, text:"Analyst", createdAt:start,
    descriptionPlain:" ", description:"<div>Research &amp; analysis</div><script>noise()</script>",
    additional:"<style>.hidden{}</style><p>India</p>"};
  assert.equal(normalize(source,row,start).description,"Research & analysis\n\nIndia");
  assert.equal(normalize(source,{...row,descriptionPlain:"Plain"},start).description,"Plain\n\nIndia");
});

test("a registry expansion is permitted once, with concurrent calls and normal cron still idempotent",async()=>{
  const f=fixture();
  const first=await f.run(start);
  const extra=sources[2];
  const options={now:start+120000,store:f.store,pipe:f.pipe,script:f.script,refresh(){},spare:async()=>null,targets:[...sourcesUnderTest,extra],
    read:s=>s===extra?[{...jobs[0],id:"new",source:extra.slug}]:fetchRows(s)};
  const runs=await Promise.all([runCollection(options),runCollection(options)]);
  assert.equal(runs.filter(r=>r.action==="published").length,1);
  const active=await activeCatalog(f.store,options.now);
  assert.notEqual(active.revision,first.catalog.revision);
  assert.equal(active.total,3);
  assert.equal((await runCollection(options)).action,"current");
  assert.equal((await runCollection({...options,targets:[...options.targets,sources[3]]})).action,"attempted");
  assert.equal(JSON.parse(f.runs[0]).phase,"expansion");
});

test("an opening published several times is shown once, under the ID people already saved", async () => {
  const copies = ["a", "b", "c"].map(id => ({ id:"greenhouse:" + id, source:"acme", provider:"greenhouse", company:"Acme", title:"Sales Associate",
    location:"Pune, India", workplace:"On-site", description:"Meet customers.", posted:"2026-12-10T12:00:00Z" }));
  const elsewhere = { ...copies[0], id:"greenhouse:d", location:"Delhi, India" };
  const board = [{ slug:"acme", provider:"greenhouse", company:"Acme" }];
  const first = await collect({ jobs:[copies[1]], boards:[] }, start, async () => [...copies, elsewhere], board);
  assert.deepEqual(first.jobs.map(job => job.id).sort(), ["greenhouse:b", "greenhouse:d"]);
  const next = await collect(first, start + day, async () => [...copies, elsewhere], board);
  assert.deepEqual(next.jobs.map(job => job.id).sort(), ["greenhouse:b", "greenhouse:d"]);
  assert.deepEqual(next.changes, { added:0, removed:0, expired:0, carried:0 });
});

test("titles and plain-text descriptions read cleanly", () => {
  const source = { slug:"acme", provider:"lever", company:"Acme" };
  const read = (text, descriptionPlain = "Build things.") => normalize(source, { id:"0f0f0f0f-1111-4222-8333-444444444444", text, descriptionPlain,
    hostedUrl:"https://jobs.lever.co/acme/0f0f0f0f-1111-4222-8333-444444444444", createdAt:start - day, categories:{ location:"Pune, India" } }, start);
  for (const [text, title] of [["SW_TypeScript_NodeJS_Developer_ECT","SW TypeScript NodeJS Developer ECT"], ["Senior Engineer ( Web Full Stack) -  Games","Senior Engineer (Web Full Stack) - Games"],
    ["R&amp;D Lead","R&D Lead"], ["Engineer, C++","Engineer, C++"]]) assert.equal(read(text).title, title);
  assert.equal(read("Lead", "Lead R&amp;D at acme.com https://acme.com/. <img src=x> New Relic&#39;s team. See docs https://acme.com/docs").description,
    "Lead R&D at acme.com. New Relic's team. See docs https://acme.com/docs");
});
