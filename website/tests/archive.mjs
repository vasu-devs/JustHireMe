// How much each public route reads from the store, and what happens without it.
import test from "node:test";
import assert from "node:assert/strict";
import openings from "../api/openings.js";
import { Writable } from "node:stream";
import { brotliDecompressSync } from "node:zlib";
import { failure, forget, handOut, publish, readArchive, readPart } from "../server/archive.js";
import { store } from "../server/store.js";
import { memoryStore } from "./memory-store.mjs";
import { joinFeed, lendPart, splitFeed } from "../server/feed.js";
import { jobPath } from "../src/jobs/publicLinks.js";

const now = Date.now();
// Text that does not compress away, so sizes resemble real descriptions.
const words = Array.from({length:4000},(_,i)=>(i*2654435761>>>0).toString(36));
const jobs = Array.from({length:1200},(_,i)=>({
  id:"greenhouse:example:"+(i+1), provider:"greenhouse", source:"example", company:"Example", title:"Role "+i,
  location:"Berlin, Germany", workplace:"Hybrid", commitment:"Full-time", pay:"", stale:false,
  description:Array.from({length:500},(_,k)=>words[(i*37+k*k*7+k)%4000]).join(" "),
  url:"https://job-boards.greenhouse.io/example/jobs/"+(i+1), posted:new Date(now-3600000-i*60000).toISOString(),
}));
const snapshot = { checked:new Date(now).toISOString(), retentionDays:30, boards:[{key:"greenhouse:example",count:1200}], partial:false, jobs };

async function request(path,headers={},query) {
  const chunks = [], sent = {};
  const res = new Writable({write(part,_,done){ chunks.push(part); done(); }});
  Object.assign(res,{statusCode:200,setHeader:(k,v)=>{sent[k]=v;},removeHeader:k=>{delete sent[k];}});
  const done = new Promise(resolve=>res.on("finish",resolve));
  await openings({method:"GET",headers:{"accept-encoding":"br",...headers},query},res);
  await done;
  return {status:res.statusCode,headers:sent,body:Buffer.concat(chunks)};
}
const pages = view => ({view});

test("each route reads only what it shows, and an outage never empties the board",async t=>{
  // The routes use the real client. Only what is behind it is made up.
  const held = memoryStore();
  let down = false;
  t.mock.getter(store,"ready",()=>true);
  for (const part of ["call","recall","keep"]) t.mock.method(store,part,async(...args)=>{
    if (down && part==="call") throw new Error("Store request failed with XX000: Your project has exceeded the data transfer quota.");
    return held[part](...args);
  });
  const log = t.mock.method(console,"error",()=>{});
  const token = "owner";
  assert.equal(await held.call("claim",{token,slot:"a",known:null,report:{},seconds:60}),"claimed");
  await assert.rejects(publish(snapshot,"someone-else"),/superseded/);
  assert.equal(await held.call("catalog"),null);
  await publish(snapshot,token);

  // The list was stored from elsewhere and has just been handed out. Nobody reaches the database.
  held.kept.clear();
  await handOut(await held.call("catalog"));
  forget();
  held.reads.length = 0;
  for (const query of [undefined,pages("directory"),pages("sitemap"),pages("rss"),{view:"job",slug:jobPath(jobs[5]).slice(10)}])
    assert.equal((await request("/",{},query)).status,200);
  assert.deepEqual(held.reads,[]);
  // Descriptions are kept once somebody has asked for them.
  const {meta} = await readArchive(c=>c);
  for (let i = 0; i < 2; i++) { forget(); assert.equal((await request("/",{},{part:"0",revision:meta.revision})).status,200); }
  assert.deepEqual(held.reads.map(read=>read.name),Array(meta.sizes.text[0]).fill("file"));
  // Every job is on the shelf its ID points to, and nothing else is found there.
  for (const at of [0,1,599,1198,1199]) assert.equal((await readArchive(c=>c.listing(jobPath(jobs[at]).slice(10)))).title,"Role "+at);
  for (const id of ["a","greenhouse:example:5000","zzz"]) assert.equal(await readArchive(c=>c.listing(jobPath({...jobs[0],id}).slice(10))),undefined);

  // Even when that cache has forgotten everything, a request reads only its share.
  const cost = async (query,headers) => {
    forget();
    held.kept.clear();
    held.reads.length = 0;
    const response = await request("/",headers,query);
    return {...response,bytes:held.reads.reduce((n,read)=>n+read.bytes,0)};
  };
  const list = await cost();
  assert.equal(list.status,200);
  const {revision,parts} = JSON.parse(brotliDecompressSync(list.body));
  const texts = await Promise.all(parts.map((_,i)=>cost({part:String(i),revision})));
  assert.deepEqual(joinFeed(list.body,texts.map(part=>part.body)).jobs.map(job=>job.description).sort(),jobs.map(job=>job.description).sort());
  const feed = {...list,bytes:list.bytes+texts.reduce((n,part)=>n+part.bytes,0)};
  assert.ok(list.bytes<feed.bytes/10,"the list alone read "+list.bytes+" of "+feed.bytes);
  const job = await cost({view:"job",slug:jobPath(jobs[5]).slice(10)});
  assert.equal(job.status,200);
  assert.ok(job.body.includes("Role 5"));
  assert.ok(job.bytes<feed.bytes/20,"a job page read "+job.bytes+" of "+feed.bytes);
  for (const view of ["directory","sitemap","rss"]) {
    const page = await cost(pages(view));
    assert.equal(page.status,200);
    assert.ok(page.bytes<feed.bytes/20,view+" read "+page.bytes+" of "+feed.bytes);
  }
  const again = await cost(undefined,{"if-none-match":feed.headers.ETag});
  assert.equal(again.status,304);
  assert.equal(again.body.length,0);
  // The catalog row alone. It names the first job on each shelf.
  assert.ok(again.bytes<16000,"an unchanged list read "+again.bytes);
  assert.match(feed.headers["Vercel-CDN-Cache-Control"],/s-maxage=86400,.*stale-if-error=604800/);
  assert.equal(feed.headers["Vercel-Cache-Tag"],"jobs");
  // Descriptions never change at their address. Clearing the list leaves them be.
  assert.equal(texts[0].headers["Vercel-Cache-Tag"],undefined);
  assert.match(texts[0].headers["Vercel-CDN-Cache-Control"],/s-maxage=172800/);
  for (const query of [{part:"99",revision},{part:"-1",revision},{part:"0",revision:"0".repeat(36)},{part:"0"},{part:["0","1"],revision}]) {
    const gone = await cost(query);
    assert.equal(gone.status,404,JSON.stringify(query));
    assert.ok(!held.reads.some(read=>read.name==="file"),"nothing is read for "+JSON.stringify(query));
    assert.match(gone.headers["Vercel-CDN-Cache-Control"],/s-maxage=60,/);
  }

  // Twenty visitors at once with nothing kept: one manifest and one list.
  forget();
  held.kept.clear();
  held.reads.length = 0;
  await Promise.all(Array.from({length:20},()=>request()));
  assert.deepEqual(held.reads.map(read=>read.name),["catalog",...Array(held.reads.length-1).fill("file")]);
  assert.equal(held.reads.length-1,[...held.files.keys()].filter(name=>name.includes("/list.")).length);
  // Three page views share one reading of the page index.
  held.reads.length = 0;
  for (const view of ["directory","sitemap","rss"]) assert.equal((await request("/",{},pages(view))).status,200);
  assert.equal(held.reads.length,1);

  // The store refuses everything. Vercel's cache still has the list, and once
  // that has forgotten it, the copy shipped with the release answers.
  down = true;
  forget();
  assert.equal(await readArchive(c=>c.meta.total,{spare:async()=>null}),1200);
  forget();
  held.kept.clear();
  const spare = async()=>({meta:{...snapshot,jobs:undefined,total:3},...splitFeed({...snapshot,revision:"b".repeat(36),total:3,jobs:jobs.slice(0,3)})});
  assert.equal((await readArchive(c=>c.meta.total,{spare})),3);
  await assert.rejects(readArchive(c=>c,{spare:async()=>null,now:now+1}),{code:"STORE_QUOTA"});
  await assert.rejects(readArchive(c=>c,{spare,now:now+8*86400000}),/No recent catalog/);
  assert.match(JSON.stringify(log.mock.calls.map(call=>call.arguments)),/STORE_QUOTA/);
});

test("when the store refuses a new list's descriptions, the release lends those it knows",async t=>{
  const held = memoryStore(), log = t.mock.method(console,"error",()=>{});
  await held.call("claim",{token:"a",slot:"a",known:null,report:{},seconds:60});
  const { revision } = await publish({...snapshot,jobs:jobs.slice(0,40)},"a",{store:held});
  await handOut(await held.call("catalog"),held);
  forget();
  const refusing = {...held,ready:true,call:async(name,values)=>{ if (name==="file") throw new Error("Store request failed with P0001: Daily read limit reached"); return held.call(name,values); }};
  for (const name of [...held.kept.keys()]) if (name.includes("/text.")) held.kept.delete(name);
  // This release left before the first ten jobs arrived, and still has ten that have gone.
  const known = jobs.slice(10,50), lend = async(list,at)=>lendPart(list,at,known);
  const spare = async()=>({meta:{...snapshot,revision:"b".repeat(36)},part:async()=>undefined,lend}), ask = (at,from=revision,copy=spare)=>readPart(at,from,{store:refusing,spare:copy});
  const { body, lent } = await ask(0), part = JSON.parse(brotliDecompressSync(body));
  assert.equal(lent,true);
  assert.equal(part.revision,revision);
  assert.deepEqual(new Map(part.text),new Map(jobs.slice(10,40).map(job=>[job.id,job.description])));
  // The browser reads one description a line, up to a last line of its own.
  assert.equal(brotliDecompressSync(body).toString().split("\n").length,32);
  assert.match(JSON.stringify(log.mock.calls.map(call=>call.arguments)),/JOBS_PART_LENT.*STORE_QUOTA/);
  // Nothing is lent for a list that isn't the live one, a part that isn't there, or a release with no words for it.
  assert.equal((await ask(0,"0".repeat(36))).body,undefined);
  assert.equal((await ask(9)).body,undefined);
  assert.equal((await ask(0,revision,async()=>({...await spare(),lend:async list=>lendPart(list,0,jobs.slice(60))}))).body,undefined);
  assert.equal((await ask(0,revision,async()=>null).catch(error=>error)).code,"STORE_QUOTA");
  // The store answers again.
  forget();
  const whole = await readPart(0,revision,{store:{...held,ready:true},spare});
  assert.equal(whole.lent,false);
  assert.equal(JSON.parse(brotliDecompressSync(whole.body)).text.length,40);
});

test("outage codes separate a used-up plan from a bad key, bad data and no connection",()=>{
  for (const [message,code] of [["Store request failed with XX000: Your project has exceeded the compute time quota.","STORE_QUOTA"],
    ["Store request failed with 28P01: password authentication failed for user …","STORE_AUTH"],["Store request failed with 42883: function jhm.catalog() does not exist","STORE_SETUP"],
    ["Incomplete catalog","STORE_DATA"],["Store request failed with ENOTFOUND: getaddrinfo ENOTFOUND …","STORE_UNREACHABLE"]])
    assert.equal(failure(new Error(message)),code);
});

test("someone who took the last list still gets its descriptions, and a list from before the split is not read",async t=>{
  const held = memoryStore();
  t.mock.getter(store,"ready",()=>true);
  for (const part of ["call","recall","keep"]) t.mock.method(store,part,(...args)=>held[part](...args));
  const first = {...snapshot,jobs:jobs.slice(0,40)}, second = {...snapshot,jobs:jobs.slice(20,60)};
  const run = async (snapshot,slot,prior) => { await held.call("claim",{token:slot,slot,known:prior?.revision ?? null,report:{},seconds:60}); return publish(snapshot,slot,{prior}); };
  const one = await run(first,"a"), two = await run(second,"b",one);
  forget();
  const words = async revision => JSON.parse(brotliDecompressSync((await request("/",{},{part:"0",revision})).body)).text.map(([id])=>id);
  assert.ok((await words(one.revision)).includes(jobs[0].id));
  assert.ok(!(await words(two.revision)).includes(jobs[0].id));
  assert.equal((await request("/",{},{part:"0",revision:one.revision})).status,200);
  const three = await run(first,"c",two);
  forget();
  held.kept.clear();
  assert.equal((await request("/",{},{part:"0",revision:one.revision})).status,404);
  assert.equal((await request("/",{},{part:"0",revision:three.revision})).status,200);
  // The first release with parts finds a collection in the old shape.
  const { sizes, previous, ...old } = three;
  forget();
  held.kept.set("catalog.kinds",{...old,slices:3});
  assert.equal(await readArchive(c=>c.shipped,{spare:async()=>({meta:snapshot,shipped:true})}),true);
});
