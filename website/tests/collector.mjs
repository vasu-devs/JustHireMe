import assert from "node:assert/strict";
import { test } from "node:test";
import { collectionStatus, newList, passOn, runCollection } from "../server/collector.js";
import { collect } from "../server/catalog.js";
import { forget, readArchive } from "../server/archive.js";
import { pruneCatalog } from "../src/jobs/catalog.js";
import { normalize, sources } from "../server/sources.js";
import { postingKey } from "../src/jobs/openingLinks.js";
import { memoryStore } from "./memory-store.mjs";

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
  const catalog = await readArchive(async c => c.jobs(), { store, now, spare:async () => null });
  const shown = pruneCatalog(catalog, now);
  return { ...shown, total:shown.jobs.length };
}

// A fixed clock and the in-memory store. tests/store.mjs checks that store
// against a real database.
function fixture() {
  let clock = start;
  const store = memoryStore({ now:() => clock });
  const run = (now, read = fetchRows, recovery = false, options = {}) => {
    clock = now;
    return runCollection({ store, spare:async () => null, targets:sourcesUnderTest, now, read, recovery, ...options });
  };
  return { store, run };
}

test("normal and recovery invocations cannot republish a successful day",async()=>{
  const {run,store}=fixture(), {runs}=store;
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

test("a board that no longer exists is not tried again the same day",async()=>{
  const {run}=fixture();
  const gone=await run(start,source=>{
    if (source===sourcesUnderTest[1]) throw Object.assign(Error("gone"),{code:"not-found",retry:false});
    return fetchRows(source);
  });
  assert.equal(gone.catalog.partial,true);
  assert.equal(gone.catalog.boards[1].reason,"not-found");
  assert.equal((await run(start+5*3600000,()=>{throw Error("nothing should be read")},true)).action,"current");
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

test("Vercel hands out a list stored elsewhere, once, and never visits an employer",async t=>{
  const visited=t.mock.method(globalThis,"fetch",async()=>{ throw new Error("offline"); });
  const {run,store}=fixture();
  let refreshed=0;
  const pass=()=>passOn({store,refresh(){ refreshed++; }});
  await assert.rejects(pass(),/No recent catalog/);
  const {catalog}=await run(start);
  store.kept.clear();
  assert.equal((await pass()).action,"passed on");
  store.reads.length=0;
  forget();
  assert.equal(await readArchive(async c=>{ await c.index(); return (await c.list()).length>0; },{store,now:start}),true);
  assert.deepEqual(store.reads,[]);
  assert.equal((await pass()).action,"current");
  assert.deepEqual([refreshed,store.reads.map(read=>read.name)],[1,["catalog"]]);
  // A new list that can't be read whole stays back, and visitors keep the one they have.
  const next=(await run(start+day)).catalog;
  store.kept.delete(next.revision+"/index.0"); store.kept.delete(next.revision+"/index");
  const index=store.files.get(next.revision+"/index");
  store.files.delete(next.revision+"/index");
  await assert.rejects(pass(),/missing/);
  forget();
  assert.equal(await readArchive(c=>c.meta.revision,{store,now:start+day}),catalog.revision);
  store.files.set(next.revision+"/index",index);
  assert.equal((await pass()).action,"passed on");
  forget();
  assert.equal(await readArchive(c=>c.meta.revision,{store,now:start+day}),next.revision);
  assert.equal(refreshed,2);
  assert.equal(visited.mock.callCount(),0);
});

test("only the scheduler may ask for the new list to be handed out",async t=>{
  const before=process.env.CRON_SECRET;
  process.env.CRON_SECRET="made up for this test";
  t.after(()=>{ if (before===undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET=before; });
  const ask=async(method,authorization)=>{ const res={setHeader(){},status(code){ this.code=code; return this; },end(){},json(){}}; await newList({method,headers:{authorization}},res); return res.code; };
  assert.equal(await ask("GET"),401);
  assert.equal(await ask("GET","Bearer something else"),401);
  assert.equal(await ask("POST","Bearer made up for this test"),405);
});

test("interrupted runs are visible and a missing public page can be rebuilt",async()=>{
  const {run,store}=fixture(), {runs}=store;
  await run(start);
  runs.unshift({slot:"killed",report:{state:"running",started:new Date(start).toISOString()}});
  assert.equal((await collectionStatus(store,start+1799000)).state,"running");
  assert.equal((await collectionStatus(store,start+1801000)).state,"interrupted");
  const feed=[...store.files.keys()].find(name=>name.endsWith("/text.0.0"));
  assert.ok(feed);
  store.files.delete(feed);
  store.kept.clear();
  const rebuilt=await run(start+day);
  assert.equal(rebuilt.catalog.total,2);
  assert.equal(runs[0].report.rebuilt,true);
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
  const posted=new Date(start-60*day+1000).toISOString();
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
  const later=start+120000, targets=[...sourcesUnderTest,extra];
  const read=s=>s===extra?[{...jobs[0],id:"new",source:extra.slug}]:fetchRows(s);
  const again=boards=>f.run(later,read,false,{targets:boards});
  const runs=await Promise.all([again(targets),again(targets)]);
  assert.equal(runs.filter(r=>r.action==="published").length,1);
  const active=await activeCatalog(f.store,later);
  assert.notEqual(active.revision,first.catalog.revision);
  assert.equal(active.total,3);
  assert.equal((await again(targets)).action,"current");
  assert.equal((await again([...targets,sources[3]])).action,"attempted");
  assert.equal(f.store.runs[0].report.phase,"expansion");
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
  // A copy too old to show doesn't take the fresh one with it.
  const stale = { ...copies[0], posted:new Date(start - 90 * day).toISOString() };
  const mixed = await collect(null, start, async () => [stale, copies[1]], board);
  assert.deepEqual(mixed.jobs.map(job => job.id), ["greenhouse:b"]);
  // One published again while the run is going keeps its place and its age.
  const again = await collect(first, start + day, async () => [{ ...copies[1], posted:new Date(start + day + 60000).toISOString() }], board);
  assert.deepEqual(again.jobs.map(job => [job.id, job.posted]), [["greenhouse:b", copies[1].posted]]);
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
