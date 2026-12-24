import assert from "node:assert/strict";
import test from "node:test";
import { collect, due } from "../server/catalog.js";
import { normalize } from "../server/sources.js";
import { handler, submission } from "../api/submit-job.js";

const yesterday = Date.parse("2026-09-01T10:00:00Z");
const day = 86400000;
const gh = { provider: "greenhouse", slug: "team", company: "Team" };
const lever = { provider: "lever", slug: "acme", company: "Acme" };
const row = { title: "Product Analyst", id: 7, first_published: "2026-08-28", content:"&lt;p&gt;Python &amp;amp; SQL&lt;/p&gt;",
  absolute_url: "https://job-boards.greenhouse.io/team/jobs/7", location: {name:"Remote - India"} };
const id = "50fb2790-5cf3-4025-9d52-2f31b112fbc2";
const opening = { id, text:"Data analyst", hostedUrl:"https://jobs.lever.co/acme/"+id,
  descriptionPlain:"SQL", lists:[{text:"Qualifications",content:"<li>Testing</li>"}], createdAt:yesterday, categories:{commitment:"Full-time"} };
test("employer ownership, dates, URLs and plain text", () => {
  assert.equal(normalize(gh, row, yesterday).description,"Python & SQL");
  assert.equal(normalize(gh,{...row, application_deadline:"2026-08-29"},yesterday),undefined);
  assert.equal(normalize(gh,{...row, id:8},yesterday),undefined);
  assert.equal(normalize(lever,opening,yesterday).commitment,"Full-time");
  assert.match(normalize(lever,opening,yesterday).description,/• Testing/);
  assert.equal(normalize(lever,{...opening,hostedUrl:opening.hostedUrl.replace("acme","notacme")},yesterday),undefined);
  assert.equal(normalize(lever,{...opening,hostedUrl:opening.hostedUrl+"?redirect=x"},yesterday),undefined);
});

test("daily renewal, deduplication, removals, retention during outage and expiry",async()=>{
  const a = normalize(gh,row,yesterday), b = normalize(lever,opening,yesterday);
  const run = (prior,dt,read) => collect(prior, yesterday+dt, read,[gh,lever]);
  const initial = await run(null,0,async s=>s===gh?[a,a]:[b]);
  assert.equal(initial.jobs.length,2);
  assert.equal(due(initial,yesterday+60000),false);
  assert.equal(due(initial,yesterday+day),true);
  const failOne=async s=>{if(s===gh)throw Error();return []};
  const second = await run(initial,day,failOne);
  assert.equal(second.jobs.length,1);
  assert.equal(second.jobs[0].firstSeen, initial.checked);
  assert.equal(second.jobs[0].stale,true);
  assert.equal(second.partial,true);
  assert.equal((await run(second,2*day,failOne)).jobs.length,0);
  const recovered=await run(second,day+4000000,async s=>s===gh?[a]:[b]);
  assert.equal(recovered.partial,false);
  assert.equal(recovered.jobs.find(j=>j.id===a.id).firstSeen,initial.checked);
  assert.equal(recovered.jobs.find(j=>j.id===b.id).firstSeen,recovered.checked);
});

test("only authorised employer fields can enter the private review inbox", async()=>{
  const body={title:"Role",company:"Employer",email:"team@example.org",url:"https://example.org/jobs/1",authorized:"yes",location:"India",privateProfile:"NEVER"};
  assert.equal(submission({...body,url:"javascript:alert()"}),undefined);
  assert.equal(submission({...body,url:"https://localhost/test"}),undefined);
  assert.equal(submission({...body,authorized:""}),undefined);
  const res={setHeader(){},status(code){this.code=code;return this},json(data){this.data=data}};
  const req={method:"POST",body,headers:{host:"justhireme.ai","content-type":"application/json",origin:"https://justhireme.ai"}};
  let reply="saved";
  const submit=handler({store:{ready:true,call:async(name,sent)=>{
    assert.equal(name,"submit");
    assert.equal(sent.box,"job");
    assert.ok(!JSON.stringify(sent).includes("NEVER"));
    return reply;
  }}});
  for (const [result,status] of [["saved",201],["known",409],["limited",429],[null,503]]) {
    reply=result;await submit(req,res);
    assert.equal(res.code,status);
    assert.ok(!JSON.stringify(res.data).includes(body.email));
  }
  await submit({...req,method:"GET"},res);assert.equal(res.code,405);
  await submit({...req,headers:{...req.headers,origin:"https://other.example.org"}},res);assert.equal(res.code,403);
});

import { inbox } from "../scripts/job-inbox.mjs";
import { memoryStore } from "./memory-store.mjs";
test("operator list shows pending jobs without contacts, lookup requires the matching reference",async()=>{
  const store=memoryStore(), fields={company:"Team",email:"review@example.org",title:"Engineer",location:"Delhi"};
  await store.call("submit",{caller:"a",box:"job",digest:"a",id,fields});
  await store.call("submit",{caller:"a",box:"test-job",digest:"b",id:id.replace("5","6"),fields});
  const rows=await inbox(null,{store});
  assert.deepEqual(rows.map(row=>[row.id,row.company,row.title,row.location,row.email]),[[id,"Team","Engineer","Delhi",undefined]]);
  assert.equal((await inbox(id,{store}))[0].email,fields.email);
  assert.deepEqual(await inbox(id.replace("5","6"),{store}),[]);
  assert.deepEqual(await inbox("other",{store}),[]);
});

test("offline and open boards use the published window while private history stays separate", async()=>{
  const { pruneCatalog, nextExpiry } = await import("../src/jobs/catalog.js");
  const now=Date.parse("2026-12-12T12:00:00Z");
  const checked=new Date(now).toISOString();
  const base=normalize(gh,row,yesterday);
  const role=(i,age)=>({...base,id:String(i),posted:new Date(now-age).toISOString()});
  const snapshot={checked,retentionDays:7,boards:[{key:"greenhouse:team",count:3}],
    jobs:[role(1,7*day-1),role(2,day),{...role(3,day),expires:new Date(now+2).toISOString()}]};
  assert.equal(nextExpiry(snapshot),now+1);
  assert.equal(pruneCatalog(snapshot,now),snapshot);
  const update=pruneCatalog(snapshot,now+1);
  assert.deepEqual(update.jobs.map(job=>job.id),["2","3"]);
  assert.equal(update.boards[0].count,2);
  assert.equal(nextExpiry(update),now+2);
  assert.equal(pruneCatalog(update,now+2).jobs.length,1);
  assert.equal(pruneCatalog(update,now+7*day).jobs.length,0);
  assert.equal(snapshot.jobs.length,3);
  const legacy={checked,jobs:[role(1,30*day),role(2,29*day)]};
  assert.deepEqual(pruneCatalog(legacy,now).jobs.map(job=>job.id),["2"]);
});

test("sponsor requests are validated and isolated from jobs, synthetic records and candidate data", async () => {
  const body = { company:"North", name:"Morgan", email:"team@example.org", authorized:"yes",
    message:"Developer events\nNext June", privateProfile:"NEVER", url:"https://example.org/should-not-pass" };
  const req = { method:"POST", headers:{"content-type":"application/json",host:"justhireme.ai",origin:"https://justhireme.ai"},body };
  const res = { setHeader(){},status(code){this.code=code;return this},json(data){this.data=data} };
  const writes = [];
  let result = "saved";
  const submit = handler({ sponsor:true, store:{ ready:true, call:async (name,sent)=>{
    assert.equal(name,"submit");
    writes.push(sent);
    return result;
  } } });
  for (const invalid of [{name:" "},{company:""},{message:"\n"},{email:"xyz"},{message:"a".repeat(1201)},
    {website:"bot"},{name:"bad\nname"},{message:"bad\u0000text"},{authorized:"no"},{email:"user@other.invalid"}]) {
    await submit({...req,body:{...body,...invalid}},res);
    assert.equal(res.code,400);
  }
  await submit({...req,method:"GET"},res); assert.equal(res.code,405);
  await submit({...req,headers:{...req.headers,"sec-fetch-site":"cross-site"}},res); assert.equal(res.code,403);
  assert.equal(writes.length,0);
  await submit(req,res);
  assert.equal(res.code,201);
  const [sent] = writes;
  assert.deepEqual(res.data,{id:sent.id});
  assert.equal(sent.box,"sponsor");
  assert.match(sent.digest,/^[a-f0-9]{64}$/);
  assert.deepEqual(Object.keys(sent.fields).sort(),["company","email","message","name"]);
  assert.equal(sent.fields.message,body.message);
  for (const [reply,status] of [["known",409],["limited",429],[null,503]]) {
    result=reply;
    await submit(req,res); assert.equal(res.code,status);
    assert.equal(writes.at(-1).digest,sent.digest);
  }
  result="saved";
  await submit({...req,body:{...body,email:"sponsor@example.invalid"}},res);
  assert.equal(res.code,201);
  assert.equal(writes.at(-1).box,"test-sponsor");

  const store=memoryStore();
  for (const each of [sent,writes.at(-1),{...sent,box:"job",id}]) await store.call("submit",each);
  assert.deepEqual((await inbox(null,{store,sponsor:true})).map(row=>[row.id,row.company,row.email]),[[sent.id,"North",undefined]]);
  assert.equal((await inbox(sent.id,{store,sponsor:true}))[0].message,body.message);
  assert.deepEqual(await inbox("unknown",{store,sponsor:true}),[]);
});
