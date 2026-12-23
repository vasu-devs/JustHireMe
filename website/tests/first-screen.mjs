import test from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { deliver, grouped } from "../server/delivery.js";
import { loadCatalog, rememberCatalog } from "../src/jobs/catalog.js";

const now = Date.now();
const rows = Array.from({length:90},(_,i)=>({
  id:"greenhouse:example:"+(i+1), provider:"greenhouse", source:"example", company:"Test "+(i%3), title:"Role "+i,
  description:"Multiline\n₹ 🧭", url:"https://job-boards.greenhouse.io/example/jobs/"+(i+1),
  posted:new Date(now - (i%4+1)*3600000).toISOString(),
}));
const feed={jobs:rows, total:rows.length, checked:new Date(now).toISOString(), pages:1, revision:"a".repeat(36)};
const ids = jobs => jobs.map(j=>j.id);
const byDate = (a,b)=>Date.parse(b.posted)-Date.parse(a.posted);
async function payload(encoding, input=feed) {
  const headers = new Headers(), data = [];
  const sink = new Writable({write(chunk,_,done){data.push(chunk);done();}});
  sink.setHeader=(key,value)=>headers.set(key,value);
  await deliver(input,encoding,sink);
  const bytes=Buffer.concat(data);
  const decoded=encoding==="br"?brotliDecompressSync(bytes):encoding==="gzip"?gunzipSync(bytes):bytes;
  return {headers,decoded};
}

test("one standard JSON response, stable ties and the same newest screen for every encoding",async()=>{
  const expected = grouped(rows).sort(byDate);
  for (const codec of ["br","gzip","identity"]) {
    const {headers,decoded}=await payload(codec);
    assert.equal(headers.get("X-JHM-Preview"),"20");
    const data=JSON.parse(decoded);
    assert.equal(data.total,rows.length);
    assert.deepEqual(data.jobs.sort(byDate),expected);
    const prefix=decoded.toString().split("\n")[0];
    assert.deepEqual(JSON.parse(prefix+"]}").jobs,expected.slice(0,20));
  }
});

test("the first screen is available before EOF, even across a split UTF-8 character",async t=>{
  const {headers,decoded}=await payload("br");
  const newline=decoded.indexOf(10)+1, split=decoded.indexOf("🧭")+1;
  let stream;
  const body=new ReadableStream({start(controller){stream=controller;}});
  t.mock.method(globalThis,"fetch",async (url,opts)=>{
    assert.equal(url,"/api/openings");
    assert.equal(opts.credentials,"omit");
    assert.equal(opts.referrerPolicy,"no-referrer");
    return new Response(body,{headers});
  });
  const early=Promise.withResolvers();
  const result=loadCatalog(undefined,{show:early.resolve});
  stream.enqueue(decoded.subarray(0,split));
  stream.enqueue(decoded.subarray(split,newline));
  const preview=await early.promise;
  assert.equal(preview.jobs.length,20);
  assert.equal(preview.jobs[0].description,"Multiline\n₹ 🧭");
  assert.equal(preview.preview,true);
  assert.equal(await rememberCatalog(preview),false);
  stream.enqueue(decoded.subarray(newline));stream.close();
  const complete=await result;
  assert.deepEqual(ids(complete.jobs.sort(byDate)),ids(grouped(rows).sort(byDate)));
  assert.equal(globalThis.fetch.mock.calls.length,1);
});

test("invalid links, truncation and an old response cannot promote an untrusted preview",async t=>{
  const poisoned={...feed,jobs:rows.map(row=>({...row,url:"https://example.org/untrusted"}))};
  const {headers,decoded}=await payload("identity",poisoned);
  let first;
  let response=new Response(decoded,{headers});
  t.mock.method(globalThis,"fetch",async()=>response);
  const result=await loadCatalog(undefined,{show:s=>{first=s;}});
  assert.equal(result.jobs.length,0);
  assert.equal(result.revision,undefined);
  assert.equal(first,undefined);
  const good=await payload("identity");
  response=new Response(good.decoded.subarray(0,good.decoded.indexOf(10)+1),{headers});
  await assert.rejects(loadCatalog(undefined,{show:s=>{first=s;}}));
  response=Response.json({...feed,checked:new Date(now-49*3600000).toISOString()});
  await assert.rejects(loadCatalog(),/Invalid/);
});

test("only a matching validator can reuse a complete saved collection",async t=>{
  const headers={ETag:'W/"one"'};
  let response=Response.json(feed,{headers});
  t.mock.method(globalThis,"fetch",async()=>response);
  const prior=await loadCatalog();
  const stored=Promise.resolve({...prior,failed:true,cached:true});
  response=Response.json(feed,{headers});
  const current=await loadCatalog(undefined,{stored});
  assert.equal(prior.jobs,current.jobs);
  assert.equal(current.failed,false);
  response=Response.json({...feed,total:100},{headers:{ETag:'W/"two"'}});
  await assert.rejects(loadCatalog(undefined,{stored}),/Incomplete/);
});

test("concurrent cold requests share one snapshot and an expiry invalidates the ETag",async t=>{
  const {default:openings}=await import("../api/openings.js");
  const {keys,pack}=await import("../server/catalog.js");
  const prior={...process.env};
  process.env.UPSTASH_REDIS_REST_URL="https://store.invalid";
  process.env.UPSTASH_REDIS_REST_TOKEN="fixture";
  t.after(()=>{
    for (const key of ["UPSTASH_REDIS_REST_URL","UPSTASH_REDIS_REST_TOKEN"]) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key]=prior[key];
    }
  });
  const manifest={...feed,pages:1,total:2,boards:[],jobs:undefined};
  const [part]=pack([{...rows[0],expires:new Date(now+3000).toISOString()},rows[1]]);
  let time=now;
  t.mock.method(Date,"now",()=>time);
  const reads=[];
  t.mock.method(globalThis,"fetch",async (url,init)=>{
    assert.equal(url,"https://store.invalid/pipeline");
    const [[command,key]]=JSON.parse(init.body);
    assert.equal(command,"GET");
    reads.push(key);
    return Response.json([{result:key===keys.current?JSON.stringify(manifest):part}]);
  });
  async function get(tag) {
    const headers={};
    const res={statusCode:200,setHeader:(name,value)=>{headers[name]=value;},end(body){this.body=body;}};
    await openings({method:"GET",headers:{"if-none-match":tag}},res);
    return {status:res.statusCode,body:res.body,headers};
  }
  const [first,second]=await Promise.all([get(),get()]);
  assert.equal(first.status,200);
  assert.equal(first.body,second.body);
  assert.equal(reads.length,2);
  assert.match(first.headers["Cache-Control"],/s-maxage=3,/);
  const unchanged=await get(first.headers.ETag);
  assert.equal(unchanged.status,304);
  assert.equal(unchanged.body,undefined);
  assert.equal(reads.length,2);
  time+=4000;
  const changed=await get(first.headers.ETag);
  assert.equal(changed.status,200);
  assert.notEqual(changed.headers.ETag,first.headers.ETag);
  assert.deepEqual(ids(JSON.parse(changed.body).jobs),[rows[1].id]);
  assert.equal(reads.length,4);
});
