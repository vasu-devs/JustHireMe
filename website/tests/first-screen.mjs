import test from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { decodeFeed, encodeFeed, joinFeed, ordered, sendFeed, splitFeed } from "../server/feed.js";
import { withFacts } from "../src/jobs/facts.js";
import { reader } from "../src/jobs/fit.js";
import { arriving, loadCatalog, loadText, nearby, offlineCatalog, withText } from "../src/jobs/catalog.js";

process.env.TZ = "Asia/Kolkata";
const now = Date.now(), revision = "a".repeat(36);
const places = ["Pune, India","Berlin, Germany","Remote","London, UK · Paris, France"];
const rows = Array.from({length:2400},(_,i)=>({
  id:"greenhouse:example:"+(i+1), provider:"greenhouse", source:"example", company:"Test "+(i%3), title:"Role "+i, location:places[i%4],
  description:"Multiline\n₹ 🧭 "+i, url:"https://job-boards.greenhouse.io/example/jobs/"+(i+1),
  posted:new Date(now - (i%4+1)*3600000 - i*1000).toISOString(),
})).filter((_,i)=>i<1200 || i%4===0);
const feed = {jobs:rows, total:rows.length, checked:new Date(now).toISOString(), revision, boards:[]};
const ids = jobs => jobs.map(job=>job.id).sort();
const plain = body => brotliDecompressSync(body);
const json = catalog => plain(encodeFeed(catalog));
// What the site answers with: the list, and its parts by their address.
const site = (catalog=feed,tag) => {
  const { list, parts } = splitFeed(catalog);
  const answers = new Map([["/api/openings",plain(list)], ...parts.map((body,i)=>["/api/openings?part="+i+"&revision="+catalog.revision,plain(body)])]);
  const asked = [];
  const fetch = async url => {
    asked.push(url);
    if (!answers.has(url)) return new Response("{}",{status:404});
    const answer = answers.get(url);
    return typeof answer === "function" ? answer() : new Response(answer,{headers:tag && url==="/api/openings" ? {ETag:tag} : {}});
  };
  return { answers, asked, fetch, list:JSON.parse(plain(list)) };
};
const part = (site,at) => "/api/openings?part="+at+"&revision="+site.list.revision;
function shelf() {
  const saved = new Map();
  return { saved, open:async()=>({
    put:async(at,response)=>{ saved.set(at,{bytes:await response.arrayBuffer(),headers:response.headers}); },
    match:async at=>saved.has(at) ? new Response(saved.get(at).bytes,{headers:saved.get(at).headers}) : undefined,
    keys:async()=>[...saved.keys()].map(url=>({url})), delete:async at=>saved.delete(at),
  }) };
}

async function sent(body,encoding) {
  const headers = {}, parts = [];
  const sink = new Writable({write(part,_,done){ parts.push(part); done(); }});
  sink.setHeader = (key,value) => { headers[key]=value; };
  await sendFeed(body,encoding,sink);
  return {headers,bytes:Buffer.concat(parts)};
}

test("one list for every encoding, and descriptions apart from it, a country at a time",async()=>{
  assert.deepEqual(decodeFeed(encodeFeed(feed)).jobs,ordered(rows));
  const { list, parts } = splitFeed(feed);
  for (const [header,codec,open] of [["gzip, br","br",brotliDecompressSync],["gzip, br;q=0","gzip",gunzipSync],["gzip;q=0",undefined,b=>b]]) {
    const {headers,bytes} = await sent(list,header);
    assert.equal(headers["Content-Encoding"],codec);
    assert.equal(headers.Vary,"Accept-Encoding");
    const {jobs,parts:described} = JSON.parse(open(bytes));
    assert.deepEqual(ids(jobs),ids(rows));
    assert.ok(jobs.every(job=>!("description" in job)));
    // 600 jobs in India have a part of their own, 300 in Germany share one, and the rest can be taken from several countries.
    assert.deepEqual(described.map(part=>[part.place,part.jobs]).sort(),[["any",600],["in",600],["other",300]].sort());
  }
  assert.deepEqual(ids(joinFeed(list,parts).jobs),ids(rows));
  assert.throws(()=>joinFeed(list,parts.slice(1)),/Incomplete/);
  assert.throws(()=>joinFeed(list,splitFeed({...feed,revision:"b".repeat(36)}).parts),/Incomplete/);
});

test("every job is on screen before the first description, then the ones nearby, and the rest when asked",async t=>{
  const here = site(), [far] = here.list.parts.map((part,i)=>part.place==="other" ? i : -1).filter(i=>i>=0);
  let stream;
  const near = here.list.parts.findIndex(part=>part.place==="in"), bytes = here.answers.get(part(here,near)), split = bytes.indexOf("🧭")+1;
  here.answers.set(part(here,near),()=>new Response(new ReadableStream({start(controller){ stream=controller; }})));
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(options.credentials,"omit");
    assert.equal(options.referrerPolicy,"no-referrer");
    return here.fetch(url);
  });
  const early = Promise.withResolvers();
  const result = loadCatalog(undefined,{show:early.resolve});
  const preview = await early.promise;
  assert.equal(preview.preview,true);
  assert.equal(arriving(preview),true);
  assert.deepEqual(ids(preview.jobs),ids(rows));
  assert.ok(preview.jobs.every(job=>job.description===""));
  while (!stream) await new Promise(done=>setTimeout(done));
  // Cut in the middle of a character.
  stream.enqueue(bytes.subarray(0,split));
  stream.enqueue(bytes.subarray(split));
  stream.close();
  const mine = await result;
  assert.equal(mine.preview,undefined);
  assert.deepEqual(mine.missing,[far]);
  assert.ok(!here.asked.includes(part(here,far)),"nobody asked for Germany yet");
  const words = catalog => new Map(catalog.jobs.map(job=>[job.id,job.description]));
  for (const job of rows) assert.equal(words(mine).get(job.id),job.location==="Berlin, Germany" ? "" : job.description);
  const all = withText(mine,[far],await loadText(mine,[far]));
  assert.deepEqual(all.missing,[]);
  assert.equal(arriving(all),false);
  for (const job of rows) assert.equal(words(all).get(job.id),job.description);
  // What was worked out about the other jobs still holds, because they are the same objects.
  assert.ok(all.jobs.every((job,i)=>mine.jobs[i].description ? job===mine.jobs[i] : job!==mine.jobs[i]));
  assert.equal(new Set(here.asked).size,here.asked.length,"nothing is asked for twice");
});

test("a list that says what the jobs ask for is enough by itself",async t=>{
  const here = site(withFacts(feed,reader(now)));
  t.mock.method(globalThis,"fetch",here.fetch);
  const catalog = await loadCatalog(undefined,{show:()=>assert.fail("there is nothing to wait for")});
  assert.deepEqual(here.asked,["/api/openings"]);
  assert.equal(arriving(catalog),false);
  assert.equal(catalog.missing.length,here.list.parts.length);
  assert.ok(catalog.jobs.every(job=>job.facts && job.description===""));
});

test("whose descriptions come first",()=>{
  const catalog = {places:["in","us","us","any","other"],missing:[0,1,2,3,4]};
  assert.deepEqual(nearby(catalog,"in"),[0,3]);
  assert.deepEqual(nearby(catalog,"us"),[1,2,3]);
  assert.deepEqual(nearby(catalog,"de"),[3,4]);
  assert.deepEqual(nearby(catalog,""),[0,1,2,3,4]);
  assert.deepEqual(nearby({...catalog,missing:[1,3]},"in"),[3]);
});

test("a list that is cut short, repeated, old or malformed is refused",async t=>{
  const good = site().list;
  let body;
  t.mock.method(globalThis,"fetch",async()=>new Response(body));
  for (const [list,reason] of [
    [JSON.stringify(good).slice(0,-9),/./],
    [{...good,total:good.total+1},/Incomplete/],
    [{...good,parts:good.parts.slice(1)},/Incomplete/],
    [{...good,jobs:good.jobs.map(()=>good.jobs[0])},/Incomplete/],
    [{...good,parts:undefined},/Invalid/],
    [{...good,checked:new Date(now-7*86400000).toISOString()},/Invalid/],
    [{...good,checked:new Date(now+3600000).toISOString()},/Invalid/],
    [{...good,revision:"../x"},/Invalid/],
    ["<html>",/./],
    // What the site sent before the list was split.
    [json(feed),/Invalid/],
  ]) {
    body = typeof list === "string" || Buffer.isBuffer(list) ? list : JSON.stringify(list);
    await assert.rejects(loadCatalog(),reason);
  }
});

test("a job linking anywhere but its employer’s page is dropped, and that list is not kept",async t=>{
  const here = site({...feed,jobs:rows.map((row,i)=>i ? row : {...row,url:"https://example.org/untrusted"})}), offline = shelf();
  t.mock.method(globalThis,"fetch",here.fetch);
  globalThis.caches = offline;
  t.after(()=>{ delete globalThis.caches; });
  const partial = await loadCatalog();
  assert.equal(partial.jobs.length,rows.length-1);
  assert.equal(partial.partial,true);
  await new Promise(done=>setTimeout(done,50));
  assert.ok(!offline.saved.has("/api/openings"));
});

test("descriptions from another day never reach a job",async t=>{
  // Yesterday's list, and a part that has been replaced by today's.
  const old = site(), today = site({...feed,revision:"b".repeat(36),jobs:rows.map(row=>({...row,description:"Today, "+row.title}))});
  old.answers.set(part(old,0),today.answers.get(part(today,0)));
  t.mock.method(globalThis,"fetch",old.fetch);
  const catalog = await loadCatalog();
  assert.equal(catalog.stuck,true);
  assert.equal(catalog.jobs.length,rows.length,"every job is still listed");
  assert.ok(catalog.jobs.every(job=>!job.description.startsWith("Today")));
});

test("a collection that goes out between the list and its descriptions is taken whole, once",async t=>{
  const old = site(), today = site({...feed,revision:"b".repeat(36),jobs:rows.map(row=>({...row,description:"Today, "+row.title}))});
  let lists = 0;
  t.mock.method(globalThis,"fetch",async(url,{cache})=>{
    if (url === "/api/openings") return lists++ ? (assert.equal(cache,"reload"),today.fetch(url)) : new Response(old.answers.get(url));
    return today.fetch(url);
  });
  const catalog = await loadCatalog();
  assert.equal(catalog.revision,"b".repeat(36));
  assert.equal(catalog.stuck,undefined);
  assert.ok(catalog.jobs.filter(job=>job.location==="Pune, India").every(job=>job.description==="Today, "+job.title));
  // The same thing twice in a row is an outage. Don't go round and round.
  lists = 0;
  t.mock.method(globalThis,"fetch",async url=>url === "/api/openings" ? (lists++,new Response(old.answers.get(url))) : new Response("",{status:404}));
  assert.equal((await loadCatalog()).stuck,true);
  assert.equal(lists,2);
});

test("a part that is cut short or fails leaves every job listed, and can be asked for again",async t=>{
  const here = site(), near = here.list.parts.findIndex(part=>part.place==="in"), whole = here.answers.get(part(here,near));
  t.mock.method(globalThis,"fetch",here.fetch);
  for (const broken of [whole.subarray(0,whole.length-3),()=>new Response("",{status:503}),()=>{ throw new TypeError("offline"); }]) {
    here.answers.set(part(here,near),broken);
    const catalog = await loadCatalog();
    assert.equal(catalog.stuck,true);
    assert.equal(catalog.preview,undefined);
    assert.equal(catalog.jobs.length,rows.length);
    here.answers.set(part(here,near),whole);
    const healed = withText(catalog,catalog.missing,await loadText(catalog,catalog.missing));
    assert.deepEqual(healed.missing,[]);
    assert.ok(healed.jobs.every(job=>job.description));
  }
});

test("a part that goes silent is dropped and asked for once more, and never waited for without end",async t=>{
  const here = site(), wait = setTimeout;
  t.mock.method(globalThis,"setTimeout",(done,ms,...rest)=>wait(done,ms > 1000 ? 20 : ms,...rest));
  let near = part(here,here.list.parts.findIndex(part=>part.place==="in")), whole = here.answers.get(near), silent = 1, asked = 0;
  t.mock.method(globalThis,"fetch",async(url,{signal})=>{
    if (url !== near || asked++ >= silent) return here.fetch(url);
    // A few descriptions come, and then nothing.
    return new Response(new ReadableStream({start(stream){ stream.enqueue(whole.subarray(0,200)); signal.addEventListener("abort",()=>stream.error(signal.reason)); }}));
  });
  const catalog = await loadCatalog();
  assert.equal(asked,2);
  assert.ok(!catalog.stuck && catalog.jobs.filter(job=>job.location==="Pune, India").every(job=>job.description));
  silent = 9; asked = 0;
  const stuck = await loadCatalog();
  assert.equal(asked,2);
  assert.equal(stuck.stuck,true);
  assert.equal(stuck.jobs.length,rows.length);
  // The same goes for the list itself.
  near = "/api/openings"; whole = here.answers.get(near); silent = 1; asked = 0;
  assert.equal((await loadCatalog()).jobs.length,rows.length);
  assert.equal(asked,2);
});

test("a connection that breaks is tried twice more, and a server that answers is taken at its word",async t=>{
  const here = site(), near = part(here,here.list.parts.findIndex(part=>part.place==="in")), wait = setTimeout;
  t.mock.method(globalThis,"setTimeout",(done,ms,...rest)=>wait(done,ms > 100 ? 5 : ms,...rest));
  let broken, times, status, asked = 0;
  t.mock.method(globalThis,"fetch",async(url,{signal})=>{
    if (url !== broken || asked++ >= times) return here.fetch(url);
    if (status) return new Response("",{status});
    // Halfway through, or before anything came.
    if (asked % 2) return new Response(new ReadableStream({start(stream){ stream.enqueue(here.answers.get(url).subarray(0,200)); wait(()=>stream.error(new TypeError("network error")),1); }}));
    throw new TypeError("Failed to fetch");
  });
  for (broken of ["/api/openings",near]) {
    times = 2; asked = 0;
    const catalog = await loadCatalog();
    assert.equal(asked,3);
    assert.ok(!catalog.stuck && catalog.jobs.length === rows.length);
  }
  broken = "/api/openings";
  times = 9; asked = 0;
  await assert.rejects(loadCatalog(),TypeError);
  assert.equal(asked,3);
  status = 503; asked = 0;
  await assert.rejects(loadCatalog(),error=>error.status===503);
  assert.equal(asked,1);
  // Someone who has left isn't asked for.
  status = 0; asked = 0;
  const gone = new AbortController(), leaving = loadCatalog(gone.signal);
  gone.abort();
  await assert.rejects(leaving);
  await new Promise(done=>wait(done,40));
  assert.ok(asked <= 1);
});

test("one unreachable employer is ordinary, a tenth of them is worth saying",async t=>{
  let boards = Array.from({length:20},(_,i)=>({key:"greenhouse:"+i,failed:i<2}));
  t.mock.method(globalThis,"fetch",async url=>site({...feed,partial:true,boards}).fetch(url));
  assert.equal((await loadCatalog()).partial,false);
  boards[2].failed = true;
  assert.equal((await loadCatalog()).partial,true);
});

test("the offline copy is compressed, holds what was read, and never mixes two days",async t=>{
  const here = site(feed,'W/"one"'), offline = shelf(), far = here.list.parts.findIndex(part=>part.place==="other");
  let source = here;
  t.mock.method(globalThis,"fetch",url=>source.fetch(url));
  globalThis.caches = offline;
  t.after(()=>{ delete globalThis.caches; });
  const kept = Promise.withResolvers();
  const first = await loadCatalog(undefined,{kept:kept.resolve});
  assert.equal(await kept.promise,revision);
  assert.ok(offline.saved.get("/api/openings").bytes.byteLength < JSON.stringify(here.list).length/2);
  const stored = await offlineCatalog();
  assert.equal(stored.cached && stored.failed,true);
  assert.deepEqual(ids(stored.jobs),ids(first.jobs));
  assert.deepEqual(stored.missing,[far]);
  assert.equal(stored.jobs[0].description,first.jobs[0].description);
  // The same collection again: nothing but the list is asked for, and its jobs are reused.
  here.asked.length = 0;
  const again = await loadCatalog(undefined,{stored:Promise.resolve(stored)});
  assert.equal(again.jobs,stored.jobs);
  assert.equal(again.failed,false);
  assert.deepEqual(here.asked,["/api/openings"]);
  // Something read once is read from this device the next time, even with no connection.
  // It is shown first and kept a moment later.
  await loadText(again,[far]);
  while (![...offline.saved.keys()].some(url=>url.includes("part="+far+"&"))) await new Promise(done=>setTimeout(done,5));
  here.asked.length = 0;
  assert.ok((await loadText(again,[far])).size>0);
  assert.deepEqual(here.asked,[]);
  // A new day replaces the list and every part of the old one.
  source = site({...feed,revision:"b".repeat(36)},'W/"two"');
  const next = Promise.withResolvers();
  await loadCatalog(undefined,{stored:Promise.resolve(stored),kept:next.resolve});
  await next.promise;
  assert.ok([...offline.saved.keys()].every(url=>url==="/api/openings" || url.endsWith("&revision="+"b".repeat(36))));
  assert.equal((await offlineCatalog()).revision,"b".repeat(36));
});
