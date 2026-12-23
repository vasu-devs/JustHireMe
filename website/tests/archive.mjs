// How much each public route reads from the store, and what happens without it.
import test from "node:test";
import assert from "node:assert/strict";
import openings from "../api/openings.js";
import { Writable } from "node:stream";
import { brotliDecompressSync } from "node:zlib";
import { failure, forget, keys, publish, readArchive } from "../server/archive.js";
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

function memory() {
  const data = new Map(), reads = [], writes = [];
  let down = false;
  const one = ([op,key,...args]) => {
    const note = (list,value) => { list.push({op,key,bytes:String(value ?? "").length}); return value ?? null; };
    if (op==="GET") return note(reads,data.get(key));
    if (op==="HGET") return note(reads,data.get(key)?.get(args[0]));
    if (op==="SET") { data.set(key,args[0]); note(writes,args[0]); return "OK"; }
    if (op==="HSET") {
      const hash = data.get(key) || new Map();
      for (let i=0;i<args.length;i+=2) hash.set(args[i],args[i+1]);
      data.set(key,hash);
      note(writes,args.join(""));
      return 1;
    }
    if (op==="EVAL") {
      const count = args[0], names = args.slice(1,1+count), values = args.slice(1+count);
      if (data.get(names[0])!==values[0]) return 0;
      data.set(names[1],values[1]);
      return 1;
    }
    assert.equal(op,"EXPIRE");
    return 1;
  };
  return { data, reads, writes, set down(value) { down=value; },
    fetch:async(url,options)=>{
      assert.equal(url,"https://store.invalid/pipeline");
      if (down) return Response.json({error:"ERR max daily request limit exceeded. See https://store.invalid/secret"},{status:400});
      return Response.json(JSON.parse(options.body).map(command=>({result:one(command)})));
    } };
}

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
  process.env.UPSTASH_REDIS_REST_URL="https://store.invalid";
  process.env.UPSTASH_REDIS_REST_TOKEN="fixture";
  t.after(()=>{ delete process.env.UPSTASH_REDIS_REST_URL; delete process.env.UPSTASH_REDIS_REST_TOKEN; });
  const store = memory();
  t.mock.method(globalThis,"fetch",store.fetch);
  const log = t.mock.method(console,"error",()=>{});
  store.data.set(keys.lease,"owner");
  await assert.rejects(publish(snapshot,"someone-else"),/superseded/);
  assert.equal(store.data.has(keys.current),false);
  const manifest = await publish(snapshot,"owner");
  assert.ok(store.writes.every(write=>write.bytes<900000));

  const cost = async (query,headers) => {
    forget();
    store.reads.length = 0;
    const response = await request("/",headers,query);
    return {...response,bytes:store.reads.reduce((n,read)=>n+read.bytes,0)};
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
  assert.match(feed.headers["Vercel-CDN-Cache-Control"],/s-maxage=21600,.*stale-if-error=604800/);
  assert.equal(feed.headers["Vercel-Cache-Tag"],"jobs");

  // Twenty visitors at once on a cold instance: one manifest and one feed.
  forget();
  store.reads.length = 0;
  await Promise.all(Array.from({length:20},()=>request()));
  assert.equal(store.reads.length,1+manifest.parts);

  // The store refuses everything. The copy shipped with the release answers.
  store.down = true;
  forget();
  const body = encodeFeed({...snapshot,revision:"b".repeat(36),total:3,jobs:jobs.slice(0,3)});
  const spare = async()=>({meta:decodeFeed(body),body:async()=>body});
  assert.equal((await readArchive(c=>c.meta.total,{spare})),3);
  await assert.rejects(readArchive(c=>c,{spare:async()=>null,now:now+1}),{code:"STORE_QUOTA"});
  await assert.rejects(readArchive(c=>c,{spare,now:now+8*86400000}),/No recent catalog/);
  const logged = JSON.stringify(log.mock.calls.map(call=>call.arguments));
  assert.match(logged,/STORE_QUOTA/);
  assert.doesNotMatch(logged,/store\.invalid|fixture/);
});

test("outage codes separate a used-up plan from a bad key, bad data and no connection",()=>{
  for (const [message,code] of [["Redis request failed with 400: ERR max requests limit exceeded","STORE_QUOTA"],
    ["Redis request failed with 401: Unauthorized","STORE_AUTH"],["Missing feed:2","STORE_DATA"],["fetch failed","STORE_UNREACHABLE"]])
    assert.equal(failure(new Error(message)),code);
});
