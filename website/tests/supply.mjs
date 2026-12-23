import test from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { gunzipSync,brotliDecompressSync } from "node:zlib";
import { sources,sourceFor } from "../server/boards.js";
import { boardLinks } from "../server/careers.js";
import { readBoard,normalize } from "../server/sources.js";
import { collect } from "../server/catalog.js";
import { deliver } from "../server/delivery.js";
import { postingKey,publicId } from "../src/jobs/openingLinks.js";

const now=Date.parse("2026-12-12T12:00:00Z"), signal=new AbortController().signal;
const source=slug=>sources.find(s=>s.slug===slug);
const response=data=>({ok:true,json:async()=>data});
test("all boards are unique and source URLs are fixed",()=>{
  assert.equal(new Set(sources.map(s=>s.url)).size,sources.length);
  assert.equal(new Set(sources.map(s=>s.provider+":"+s.slug)).size,sources.length);
  assert.throws(()=>sourceFor("greenhouse","test?url=bad","Test"));
  assert.throws(()=>sourceFor("workday","other","Test"));
  assert.throws(()=>sourceFor("unknown","test","Test"));
});
test("employer links agree on domain, route, ID and query",()=>{
  const link="https://www.rubrik.com/company/careers/departments/job.123?gh_jid=123";
  assert.equal(publicId(postingKey(link)),"greenhouse:rubrik:123");
  for(const u of [link+"4",link.replace(".com/",".com.example/"),link+"&next=x",
    "https://jobs.smartrecruiters.com/Wise/1-data?url=x","https://careers.bunq.com/o/../fake",
    "https://postman.wd108.myworkdayjobs.com/not-careers/job/India/Developer_JR123"])assert.equal(postingKey(u),undefined);
});
test("discovery reports a migrated or unknown board without following it",()=>{
  const text="https://jobs.ashbyhq.com/linear/abc https://jobs.ashbyhq.com/linear/def https://jobs.lever.co/newboard/1 https://jobs.lever.co.fake.org/not-an-employer";
  const result=boardLinks(text,"Linear");
  assert.deepEqual(result.map(x=>[x.slug,x.review]),[["linear",false],["newboard",true]]);
});
test("SmartRecruiters paginates and fetches details only for current public India postings",async t=>{
  const s=source("Wise"),paths=[];
  const row={id:"123",company:{identifier:"Wise"},name:"Analyst",visibility:"PUBLIC",location:{country:"in",fullLocation:"Hyderabad, , India"},
    releasedDate:"2026-12-01",ref:"https://example.invalid/never"};
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    paths.push(url);
    assert.equal(options.redirect,"error");
    if(url.endsWith("offset=0"))return response({totalFound:3,content:[row,{...row,id:"2",visibility:"PRIVATE"}]});
    if(url.endsWith("offset=2"))return response({totalFound:3,content:[{...row,id:"3",releasedDate:"2025-01-01"}]});
    assert.equal(url,s.url+"/123");
    return response({...row,postingUrl:"https://jobs.smartrecruiters.com/Wise/123-data",
      jobAd:{sections:{jobDescription:{text:"<p>Work on data.</p>"},qualifications:{title:"Requirements",text:"SQL"}}}});
  });
  const jobs=await readBoard(s,now,signal);
  assert.equal(paths.length,3);
  assert.equal(jobs.length,1);
  assert.equal(jobs[0].location,"Hyderabad, India");
  assert.equal(jobs[0].description,"Work on data.\n\nRequirements\nSQL");
});
test("Recruitee only accepts live offers on the registered career domain",()=>{
  const job={title:"Analyst",status:"published",slug:"analyst",careers_url:"https://careers.bunq.com/o/analyst",
    published_at:"2026-12-01 03:00:00 UTC",description:"Analysis",requirements:"SQL"};
  assert.equal(normalize(source("bunq"),job,now).id,"recruitee:bunq:analyst");
  assert.equal(normalize(source("channable"),job,now),undefined);
  assert.equal(normalize(source("bunq"),{...job,close_at:"2026-12-10"},now),undefined);
  assert.equal(normalize(source("bunq"),{...job,status:"draft"},now),undefined);
});
test("Workday skips pinned old jobs, follows pagination and uses absolute publication dates",async t=>{
  const s=source("postman"),path="/job/Bangalore-India/Developer_JR1234-1";
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if (url===s.url+"/jobs") {
      assert.equal(options.method,"POST");
      const {offset,searchText}=JSON.parse(options.body);
      assert.equal(searchText,"");
      return response({total:offset?0:2,jobPostings:[offset?{externalPath:path}:{postedOn:"Posted 30+ Days Ago"}]});
    }
    assert.equal(url,s.url+path);
    return response({jobPostingInfo:{externalUrl:"https://postman.wd108.myworkdayjobs.com/careers"+path,
      posted:true,canApply:true,title:"Developer",location:"Bangalore, India",startDate:"2026-12-01",jobDescription:"<p>Build.</p>"}});
  });
  const [job]=await readBoard(s,now,signal);
  assert.equal(job.id,"workday:postman:JR1234-1");
  assert.equal(job.posted,"2026-12-01T00:00:00.000Z");
});
test("partial upstream pages and rate limits never masquerade as a successful empty board",async t=>{
  t.mock.method(globalThis,"fetch",async url=>url.includes("stripe")?response({jobs:[],meta:{total:4}}):{ok:false,status:429});
  const result=await collect(null,now,readBoard,[source("stripe"),source("notion")]);
  assert.equal(result.partial,true);
  assert.deepEqual(result.boards.map(b=>[b.reason,b.attempts]),[["incomplete-list",1],["rate-limited",1]]);
});
test("large streams keep one complete JSON response with or without compression",async()=>{
  const jobs=Array.from({length:512},(_,i)=>({id:i,title:"Role",company:"Org",description:"ö".repeat(6500)}));
  for(const [header,codec] of [["gzip, br","br"],["gzip, br;q=0","gzip"],["gzip;q=0",undefined]]) {
    const data=[],headers={};
    const sink=new Writable({write(chunk,encoding,done){data.push(chunk);done()}});
    sink.setHeader=(k,v)=>{headers[k]=v};
    await deliver({jobs,total:jobs.length,pages:1},header,sink);
    assert.equal(headers["Content-Encoding"],codec);
    const bytes=Buffer.concat(data);
    const json=codec==="br"?brotliDecompressSync(bytes):codec?gunzipSync(bytes):bytes;
    const result=JSON.parse(json);
    assert.equal(result.jobs.length,jobs.length);
    assert.deepEqual(result.jobs.at(-1),jobs.at(-1));
  }
});

import { firstMatches, profileGraph, withEvidence } from "../src/jobs/fit.js";
test("early matches preserve full search, private jobs and on-demand evidence",()=>{
  const profile={goal:"Frontend Developer",region:"India",years:"2",projects:"Built dashboards with React."};
  const graph=profileGraph(profile);
  const jobs=Array.from({length:1000},(_,id)=>({id,title:"Data Analyst",location:"Berlin",is_open:true,description:"React dashboards."}));
  jobs[999]={...jobs[999],title:"Frontend Engineer",location:"Bengaluru, India"};
  const manual={...jobs[1],id:"manual",is_open:false};
  const result=firstMatches([...jobs,manual],jobs.length,profile,graph,now);
  assert.equal(result.length,1001);
  assert.equal(result.filter(j=>j.fit).length,97);
  assert.equal(result[999].fit.band,"direct");
  assert.ok(result[1000].fit);
  const other=result.find(j=>!j.fit);
  assert.deepEqual(withEvidence(other,{provisional:true,profile,graph}).fit.proof.map(x=>x.skill),["React"]);
  assert.equal(withEvidence(other,{provisional:false,profile,graph}),other);
  assert.ok(jobs.every(job=>!job.fit));
});

import { listingFacts } from "../server/listingFacts.js";
import { supplySummary } from "../server/collector.js";
import { day, freshJobs } from "../src/jobs/freshness.js";
const facts = description => listingFacts({description,workplace:"Not listed",commitment:"Other",pay:""});

test("pay and job filters accept employer statements without rewriting structured fields",()=>{
  const description="This is a full-time role.\n#LI-Hybrid\nBase Pay Range\n$95,000—$130,000 CAD";
  const result=facts(description);
  assert.equal(result.workplace,"Hybrid");
  assert.equal(result.commitment,"Full-time");
  assert.equal(result.pay,"Base Pay Range · $95,000—$130,000 CAD");
  assert.equal(facts("This is a hybrid role.").workplace,"Hybrid");
  assert.equal(facts("Job type: Part time\nLocation: Remote (India)").commitment,"Part-time");
  assert.equal(facts("This role is fully remote.").workplace,"Remote");
  assert.equal(facts("Salary: £25 - £35 per hour.").pay,"Salary · £25 - £35 per hour");
  assert.match(facts("Base pay: $80,000-$94,000. OTE: $100,000-$122,000").pay,/ranges in description/);
  assert.match(facts("For Spain based hires: Estimated annual salary is between €94,000 - €130,000.").pay,/local pay/);
  const job={description,workplace:"On-site",commitment:"Internship",pay:"$20/hr"};
  assert.equal(listingFacts(job),job);
  assert.deepEqual(listingFacts(result),result);
});

test("generic benefits, quotas, contradictions and negated work arrangements stay unknown",()=>{
  for(const text of [
    "Hybrid cloud. Full-time employees receive benefits. Remote teams get a budget of $400-$500.",
    "We do not offer remote work. Salary depends on experience. Revenue target $200k-$300k.",
    "This is a hybrid cloud migration. This role is not remote.",
    "This role is remote or hybrid.", "This is a hybrid role. #LI-Remote",
    "No remote work. #LI-Remote", "Location: Remote / On-site", "This is a remote support role.",
    "Job type: Full-time\nJob type: Part-time", "Salary: ₹10 - ₹20 lakh",
    "Base Pay Range\n$1—$1 USD", "Annual Base Salary Range: $37.50—$65.40 USD", "Salary: ₹65—₹75 INR",
  ]) assert.deepEqual(facts(text),{description:text,workplace:"Not listed",commitment:"Other",pay:""},text);
});

test("weekly boards keep the shorter deadline on the server, during outages and offline",async()=>{
  const s=source("BoschGroup");
  const row={id:"test",provider:s.provider,source:s.slug,posted:new Date(now-6*day).toISOString()};
  let requestDays;
  const first=await collect(null,now,(_s,_n,_signal,_stats,days)=>{requestDays=days;return [row]},[s]);
  assert.equal(requestDays,7);
  assert.equal(Date.parse(first.jobs[0].expires),now+day);
  const second=await collect(first,now+100,()=>{throw Error("offline")},[s]);
  assert.equal(second.jobs[0].stale,true);
  assert.equal(freshJobs(second.jobs,30,now+day).length,0);
  const edited=await collect(first,now+day,()=>[{...row,posted:new Date(now).toISOString()}],[s]);
  assert.equal(edited.jobs.length,0);
  const earlier=await collect(null,now,()=>[{...row,expires:new Date(now+500).toISOString()}],[s]);
  assert.equal(Date.parse(earlier.jobs[0].expires),now+500);
});

test("substantial SmartRecruiters qualifications can contain the whole role",()=>{
  const row={id:"123",company:{identifier:"Eurofins"},name:"Analyst",visibility:"PUBLIC",location:{country:"in"},
    releasedDate:"2026-12-10",postingUrl:"https://jobs.smartrecruiters.com/Eurofins/123-analyst"};
  const role=text=>normalize(source("Eurofins"),{...row,jobAd:{sections:{jobDescription:{text:"<p> </p>"},
    qualifications:{title:"Requirements",text},additionalInformation:{text:"Other information ".repeat(20)}}}},now);
  assert.equal(role("N/A"),undefined);
  assert.equal(role("<br>".repeat(100)),undefined);
  const detail="Manage analytical studies, write SQL queries and document findings for clinical trials. Present results to the clinical research team.";
  assert.ok(role(detail).description.startsWith("Requirements\n"+detail));
});

test("publication metrics exclude stale boards, reviewed items and older new imports",()=>{
  const row=age=>({provider:"greenhouse",source:"example",company:"Example",posted:new Date(now-age).toISOString(),firstSeen:new Date(now).toISOString()});
  const summary=supplySummary({boards:[{key:"greenhouse:example",verified:new Date(now).toISOString()}],
    jobs:[row(100),row(day),row(7*day),{...row(500),stale:true},{...row(1000),provider:"reviewed"}]},now);
  assert.deepEqual(summary.verified,{jobs:3,employers:1});
  assert.deepEqual(summary.posted24h,{jobs:1,employers:1});
  assert.deepEqual(summary.posted7d,{jobs:2,employers:1});
  assert.equal(summary.carried,1);
});
