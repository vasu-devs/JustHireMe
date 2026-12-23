import test from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { decodeFeed, encodeFeed, ordered, sendFeed } from "../server/feed.js";
import { loadCatalog, offlineCatalog } from "../src/jobs/catalog.js";

const now = Date.now();
const rows = Array.from({length:90},(_,i)=>({
  id:"greenhouse:example:"+(i+1), provider:"greenhouse", source:"example", company:"Test "+(i%3), title:"Role "+i,
  description:"Multiline\n₹ 🧭 "+i, url:"https://job-boards.greenhouse.io/example/jobs/"+(i+1),
  posted:new Date(now - (i%4+1)*3600000 - i*1000).toISOString(),
}));
const feed = {jobs:rows, total:rows.length, checked:new Date(now).toISOString(), revision:"a".repeat(36), boards:[]};
const ids = jobs => jobs.map(job=>job.id).sort();
const json = catalog => brotliDecompressSync(encodeFeed(catalog));
const serve = (bytes,tag) => new Response(bytes,{headers:tag ? {ETag:tag} : {}});

async function sent(body,encoding) {
  const headers = {}, parts = [];
  const sink = new Writable({write(part,_,done){ parts.push(part); done(); }});
  sink.setHeader = (key,value) => { headers[key]=value; };
  await sendFeed(body,encoding,sink);
  return {headers,bytes:Buffer.concat(parts)};
}

test("one valid JSON document, the same for every encoding, with descriptions after the list",async()=>{
  const body = encodeFeed(feed);
  assert.deepEqual(decodeFeed(body).jobs, ordered(rows));
  for (const [header,codec,open] of [["gzip, br","br",brotliDecompressSync],["gzip, br;q=0","gzip",gunzipSync],["gzip;q=0",undefined,b=>b]]) {
    const {headers,bytes} = await sent(body,header);
    assert.equal(headers["Content-Encoding"],codec);
    assert.equal(headers.Vary,"Accept-Encoding");
    const text = open(bytes).toString();
    assert.equal(JSON.parse(text).text.length,90);
    const list = JSON.parse(text.split("\n")[0]+"]}");
    assert.deepEqual(ids(list.jobs),ids(rows));
    assert.ok(list.jobs.every(job=>!("description" in job)));
    // The newest openings lead, so their descriptions arrive first.
    assert.equal(list.jobs[0].id,rows[0].id);
  }
});

test("every job is on screen before the first description, even across a split character",async t=>{
  const bytes = json(feed), newline = bytes.indexOf(10)+1, split = bytes.indexOf("🧭")+1;
  let stream;
  const body = new ReadableStream({start(controller){ stream=controller; }});
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(url,"/api/openings");
    assert.equal(options.credentials,"omit");
    assert.equal(options.referrerPolicy,"no-referrer");
    return serve(body);
  });
  const early = Promise.withResolvers();
  const result = loadCatalog(undefined,{show:early.resolve});
  stream.enqueue(bytes.subarray(0,newline));
  const preview = await early.promise;
  assert.equal(preview.preview,true);
  assert.deepEqual(ids(preview.jobs),ids(rows));
  assert.ok(preview.jobs.every(job=>job.description===""));
  stream.enqueue(bytes.subarray(newline,split));
  stream.enqueue(bytes.subarray(split));
  stream.close();
  const complete = await result;
  assert.equal(complete.preview,undefined);
  assert.equal(complete.jobs.find(job=>job.id===rows[7].id).description,rows[7].description);
  assert.equal(globalThis.fetch.mock.calls.length,1);
});

test("truncated, duplicated, stale and malformed feeds are refused whole",async t=>{
  const bytes = json(feed), lines = bytes.toString().split("\n");
  let body;
  t.mock.method(globalThis,"fetch",async()=>serve(body));
  for (const [text,reason] of [
    [bytes.subarray(0,bytes.length-3),/Incomplete/],
    [bytes.subarray(0,bytes.indexOf(10)+1),/Incomplete/],
    [lines.toSpliced(3,1).join("\n"),/Incomplete/],
    [json({...feed,total:91}),/Incomplete/],
    [json({...feed,jobs:[rows[0],rows[0]],total:2}),/Incomplete/],
    [json({...feed,checked:new Date(now-7*86400000).toISOString()}),/Invalid/],
    [json({...feed,checked:new Date(now+3600000).toISOString()}),/Invalid/],
    [json({...feed,revision:"../x"}),/Invalid/],
    ["<html>",/./],
  ]) {
    body = text;
    await assert.rejects(loadCatalog(),reason);
  }
  // A link that isn't the employer's own is dropped and never kept offline.
  body = json({...feed,jobs:rows.map((row,i)=>i ? row : {...row,url:"https://example.org/untrusted"})});
  const partial = await loadCatalog();
  assert.equal(partial.jobs.length,89);
  assert.equal(partial.revision,undefined);
});

test("one unreachable employer is ordinary, a tenth of them is worth saying",async t=>{
  let boards;
  t.mock.method(globalThis,"fetch",async()=>serve(json({...feed,partial:true,boards})));
  boards = Array.from({length:20},(_,i)=>({key:"greenhouse:"+i,failed:i<2}));
  assert.equal((await loadCatalog()).partial,false);
  boards[2].failed = true;
  assert.equal((await loadCatalog()).partial,true);
});

test("the offline copy is compressed, separate from the notebook and reused by its validator",async t=>{
  const saved = new Map();
  t.mock.method(globalThis,"fetch",async()=>serve(json(feed),'W/"one"'));
  globalThis.caches = { open:async()=>({
    put:async(key,response)=>{ saved.set(key,{bytes:await response.arrayBuffer(),headers:response.headers}); },
    match:async key=>saved.has(key) ? new Response(saved.get(key).bytes,{headers:saved.get(key).headers}) : undefined,
  }) };
  t.after(()=>{ delete globalThis.caches; });
  const kept = Promise.withResolvers();
  const first = await loadCatalog(undefined,{kept:kept.resolve});
  assert.equal(await kept.promise,feed.revision);
  assert.ok(saved.get("/api/openings").bytes.byteLength < json(feed).length/2);
  const stored = await offlineCatalog();
  assert.equal(stored.cached && stored.failed,true);
  assert.deepEqual(ids(stored.jobs),ids(first.jobs));
  assert.equal(stored.jobs[0].description,first.jobs[0].description);
  const again = await loadCatalog(undefined,{stored:Promise.resolve(stored)});
  assert.equal(again.jobs,stored.jobs);
  assert.equal(again.failed,false);
});
