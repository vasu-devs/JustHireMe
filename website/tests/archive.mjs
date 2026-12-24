// How much each public route reads from the store, and what happens without it.
import test from "node:test";
import assert from "node:assert/strict";
import openings from "../api/openings.js";
import { Writable } from "node:stream";
import { brotliDecompressSync } from "node:zlib";
import { failure, forget, publish, readArchive } from "../server/archive.js";
import { store } from "../server/store.js";
import { memoryStore } from "./memory-store.mjs";
import { encodeFeed, decodeFeed } from "../server/feed.js";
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
  for (const part of ["call","file","save","tidy"]) t.mock.method(store,part,async(...args)=>{
    if (down) throw new Error("Store request failed with 402: exceed_egress_quota");
    return held[part](...args);
  });
  const log = t.mock.method(console,"error",()=>{});
  const token = "owner";
  assert.equal(await held.call("claim",{token,slot:"a",known:null,report:{},seconds:60}),"claimed");
  await assert.rejects(publish(snapshot,"someone-else"),/superseded/);
  assert.equal(await held.call("catalog"),null);
  await publish(snapshot,token);

  const cost = async (query,headers) => {
    forget();
    held.reads.length = 0;
    const response = await request("/",headers,query);
    return {...response,bytes:held.reads.reduce((n,read)=>n+read.bytes,0)};
  };
  const feed = await cost();
  assert.equal(feed.status,200);
  assert.equal(decodeFeed(feed.body).jobs.length,1200);
  const job = await cost({view:"job",slug:jobPath(jobs[5]).slice(10)});
  assert.equal(job.status,200);
  assert.ok(job.body.includes("Role 5"));
  assert.ok(job.bytes<10000,"a job page read "+job.bytes);
  for (const view of ["directory","sitemap","rss"]) {
    const page = await cost(pages(view));
    assert.equal(page.status,200);
    assert.ok(page.bytes<feed.bytes/20,view+" read "+page.bytes+" of "+feed.bytes);
  }
  const again = await cost(undefined,{"if-none-match":feed.headers.ETag});
  assert.equal(again.status,304);
  assert.equal(again.body.length,0);
  assert.ok(again.bytes<2000);
  assert.match(feed.headers["Vercel-CDN-Cache-Control"],/s-maxage=86400,.*stale-if-error=604800/);
  assert.equal(feed.headers["Vercel-Cache-Tag"],"jobs");

  // Twenty visitors at once on a cold instance: one manifest and one feed.
  forget();
  held.reads.length = 0;
  await Promise.all(Array.from({length:20},()=>request()));
  assert.equal(held.reads.length,2);
  // Three page views need the manifest just read and the page index, once each.
  held.reads.length = 0;
  for (const view of ["directory","sitemap","rss"]) assert.equal((await request("/",{},pages(view))).status,200);
  assert.equal(held.reads.length,1);

  // The store refuses everything. The copy shipped with the release answers.
  down = true;
  forget();
  const body = encodeFeed({...snapshot,revision:"b".repeat(36),total:3,jobs:jobs.slice(0,3)});
  const spare = async()=>({meta:decodeFeed(body),body:async()=>body});
  assert.equal((await readArchive(c=>c.meta.total,{spare})),3);
  await assert.rejects(readArchive(c=>c,{spare:async()=>null,now:now+1}),{code:"STORE_QUOTA"});
  await assert.rejects(readArchive(c=>c,{spare,now:now+8*86400000}),/No recent catalog/);
  assert.match(JSON.stringify(log.mock.calls.map(call=>call.arguments)),/STORE_QUOTA/);
});

test("a refusal is explained without the address or the key, and no settings means no request",async t=>{
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
  t.after(()=>{ for (const [name,value] of Object.entries({SUPABASE_URL,SUPABASE_SECRET_KEY})) value===undefined ? delete process.env[name] : process.env[name]=value; });
  const sent = t.mock.method(globalThis,"fetch",async()=>Response.json({message:"Invalid key for https://store.invalid/rest"},{status:401}));
  delete process.env.SUPABASE_URL;
  assert.equal(store.ready,false);
  await assert.rejects(store.call("catalog"),/Store missing/);
  assert.equal(sent.mock.callCount(),0);
  process.env.SUPABASE_URL="https://store.invalid/";
  process.env.SUPABASE_SECRET_KEY="fixture";
  await assert.rejects(store.call("catalog"),error=>/401: Invalid key/.test(error.message) && !/store\.invalid|fixture/.test(error.message));
  assert.equal(sent.mock.calls[0].arguments[0],"https://store.invalid/rest/v1/rpc/jhm_catalog");
});

test("outage codes separate a used-up plan from a bad key, bad data and no connection",()=>{
  for (const [message,code] of [["Store request failed with 402: exceed_egress_quota","STORE_QUOTA"],
    ["Store request failed with 401: Unauthorized","STORE_AUTH"],["Store request failed with 404: Could not find the function public.jhm_catalog","STORE_SETUP"],["Incomplete catalog","STORE_DATA"],["fetch failed","STORE_UNREACHABLE"]])
    assert.equal(failure(new Error(message)),code);
});
