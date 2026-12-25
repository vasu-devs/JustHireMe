import test from "node:test";
import assert from "node:assert/strict";
import { sources,sourceFor } from "../server/boards.js";
import { boardLinks } from "../server/careers.js";
import { readBoard,normalize } from "../server/sources.js";
import { collect } from "../server/catalog.js";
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
  const s=source("Endava"),paths=[];
  const row={id:"123",company:{identifier:"Endava"},name:"Analyst",visibility:"PUBLIC",location:{country:"in",fullLocation:"Hyderabad, , India"},
    releasedDate:"2026-12-01",ref:"https://example.invalid/never"};
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    paths.push(url);
    assert.equal(options.redirect,"error");
    if(url.endsWith("offset=0"))return response({totalFound:3,content:[row,{...row,id:"2",visibility:"PRIVATE"}]});
    if(url.endsWith("offset=2"))return response({totalFound:3,content:[{...row,id:"3",releasedDate:"2025-01-01"}]});
    assert.equal(url,s.url+"/123");
    return response({...row,postingUrl:"https://jobs.smartrecruiters.com/Endava/123-data",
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
test("an employer from one country only has to name the town",()=>{
  const s=sources.find(({slug,provider})=>slug==="tcs" && provider==="greenhouse");
  const job={id:1,title:"Nurse",absolute_url:"https://job-boards.greenhouse.io/tcs/jobs/1",first_published:"2026-12-01T00:00:00Z",content:"Care at home.",location:{name:"Cambridge"}};
  const at=name=>normalize(s,{...job,location:{name}},now).location;
  assert.equal(at("Cambridge"),"Cambridge, United Kingdom");
  assert.equal(at("Postcodes - CM, SS, CO"),"Postcodes - CM, SS, CO, United Kingdom");
  for (const said of ["Remote - US","Chicago, IL","Hybrid - Mumbai, India","Leeds, United Kingdom","Europe"]) assert.equal(at(said),said);
  assert.equal(normalize({...s,home:undefined},job,now).location,"Cambridge");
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
import { buildIndex, openIndex, profileGraph, promising, withEvidence } from "../src/jobs/fit.js";
test("only jobs within reach are read, and the others keep their place and explain themselves when opened",()=>{
  const profile={goal:"Frontend Developer",region:"India",years:"2",projects:"Built dashboards with React."};
  const graph=profileGraph(profile);
  const jobs=Array.from({length:1000},(_,id)=>({id,title:"Data Analyst",location:"Berlin",is_open:true,description:"React dashboards."}));
  jobs[999]={...jobs[999],title:"Frontend Engineer",location:"Bengaluru, India"};
  jobs[500]={...jobs[500],title:"Frontend Engineer",location:"Remote",workplace:"Remote"};
  const manual={...jobs[1],id:"manual",is_open:false};
  const scope=promising(jobs,profile), index=openIndex(jobs,now);
  assert.equal(scope.length,202);
  assert.deepEqual(scope.slice(0,2),[999,500]);
  scope.forEach(index.read);
  const result=index.rank(profile,graph,undefined,undefined,index.rank.read([manual]),scope);
  assert.equal(result.length,1001);
  assert.equal(result.filter(j=>j.fit.unread).length,798);
  assert.equal(result[999].fit.band,"direct");
  assert.equal(result[1000].fit.unread,undefined);
  const other=result.find(j=>j.fit.unread);
  assert.equal(other.fit.band,"conflict");
  assert.deepEqual(other.fit.concerns,["Location listed as Berlin, Germany"]);
  assert.deepEqual(withEvidence(other,{provisional:false,profile,graph}).fit.proof.map(x=>x.skill),["React"]);
  assert.equal(withEvidence(result[999],{provisional:false,profile,graph}),result[999]);
  assert.deepEqual(withEvidence(jobs[3],{provisional:true,profile,graph}).fit.proof.map(x=>x.skill),["React"]);
  assert.ok(jobs.every(job=>!job.fit));
  // What was read earlier must not change the answer.
  jobs.forEach((_,i)=>index.read(i));
  assert.deepEqual(index.rank(profile,graph,undefined,undefined,index.rank.read([manual]),scope).map(j=>j.fit.score),result.map(j=>j.fit.score));
});

import { listingFacts } from "../server/listingFacts.js";
import { structuredPay } from "../server/payFacts.js";
import { supplySummary } from "../server/collector.js";
import { day, freshJobs } from "../src/jobs/freshness.js";
const facts = description => listingFacts({description,workplace:"Not listed",commitment:"Other",pay:""});

test("pay and job filters accept employer statements without rewriting structured fields",()=>{
  const description="This is a full-time role.\n#LI-Hybrid\nBase Pay Range\n$95,000—$130,000 CAD";
  const result=facts(description);
  assert.equal(result.workplace,"Hybrid");
  assert.equal(result.commitment,"Full-time");
  assert.equal(result.pay,"$95,000 – $130,000 CAD");
  assert.equal(facts("This is a hybrid role.").workplace,"Hybrid");
  assert.equal(facts("Job type: Part time\nLocation: Remote (India)").commitment,"Part-time");
  assert.equal(facts("This role is fully remote.").workplace,"Remote");
  assert.equal(facts("Salary: £25 - £35 per hour.").pay,"£25 – £35 per hour");
  assert.equal(facts("Base pay: $80,000-$94,000. OTE: $100,000-$122,000").pay,"$80,000 – $94,000");
  assert.match(facts("For Spain based hires: Estimated annual salary is between €94,000 - €130,000.").pay,/local pay/);
  const job={description,workplace:"On-site",commitment:"Internship",pay:"$20/hr",years:null};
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
    "Base Pay Range\n$1—$1 USD", "Salary: ₹65—₹75 INR",
  ]) assert.deepEqual(facts(text),{description:text,workplace:"Not listed",commitment:"Other",pay:"",years:null},text);
});

test("the years a posting asks for are read once, by the collector",()=>{
  const read=facts("Requirements\n• 3+ years of experience in sales");
  assert.equal(read.years,3);
  assert.equal(listingFacts({...read,description:"No experience needed."}).years,null);
  assert.equal("years" in listingFacts({title:"Analyst",description:""}),false);
  // So is the country a remote job takes people from. Other jobs are where they are.
  const home=listingFacts({title:"Analyst",description:"You must reside in the United States.",workplace:"Remote",location:"Remote",commitment:"Full-time",pay:""});
  assert.equal(home.only,"us");
  assert.equal(listingFacts({...home,description:"Work from anywhere."}).only,null);
  assert.equal("only" in listingFacts({...home,workplace:"On-site"}),false);
  assert.equal(listingFacts(home),home);
});

test("where the work happens is read from the opening itself, not from the company's habits",()=>{
  const where=(description,title="Analyst")=>listingFacts({title,description,workplace:"Not listed",commitment:"Full-time",pay:"$1"}).workplace;
  for(const [text,mode] of [
    ["This role follows a hybrid schedule, with a minimum 3 days per week in the office.","Hybrid"],["You’ll work from our Melbourne or Sydney office three days a week.","Hybrid"],
    ["This is a full-time, in-office position based in our Arlington, VA office 5 days per week.","On-site"],["Job Type: Hybrid","Hybrid"],["#LI - hybrid","Hybrid"],["In this remote position, you have the freedom to choose where you live.","Remote"],
    ["This is a full-time, hybrid role which will require you to work from our London office 3 days per week.","Hybrid"],["You will be onsite. Work from the office five days a week.","On-site"],
    ["Catered lunch at the office 3 days per week.","Not listed"],["As a perk, we have up to four weeks per year of fully remote work!","Not listed"],["Installation & Customer Training (On-Site)","Not listed"],
    ["Location: New York City or Remote","Not listed"],["You will secure hybrid cloud environments and remote teams.","Not listed"],["Available to work a minimum of 3 days per week, weekends included.","Not listed"],
  ]) assert.equal(where(text),mode,text);
  assert.equal(where("Build things.","Account Executive (Remote)"),"Remote");
  assert.equal(where("Build things.","Remote Sensing Engineer"),"Not listed");
});

test("busy boards keep the shorter deadline on the server, during outages and offline",async()=>{
  const s=source("BoschGroup");
  const row={id:"test",provider:s.provider,source:s.slug,posted:new Date(now-29*day).toISOString()};
  let requestDays;
  const first=await collect(null,now,(_s,_n,_signal,_stats,days)=>{requestDays=days;return [row]},[s]);
  assert.equal(requestDays,30);
  assert.equal(Date.parse(first.jobs[0].expires),now+day);
  const second=await collect(first,now+100,()=>{throw Error("offline")},[s]);
  assert.equal(second.jobs[0].stale,true);
  assert.equal(freshJobs(second.jobs,60,now+day).length,0);
  const edited=await collect(first,now+day,()=>[{...row,posted:new Date(now).toISOString()}],[s]);
  assert.equal(edited.jobs.length,0);
  const earlier=await collect(null,now,()=>[{...row,expires:new Date(now+500).toISOString()}],[s]);
  assert.equal(Date.parse(earlier.jobs[0].expires),now+500);
  // Everyone else’s stay for two months, unless the setting says less.
  const other=source("gitlab"), asked=async(...rest)=>{ let seen; await collect(null,now,(_s,_n,_signal,_stats,days)=>{seen=days;return []},[other],false,...rest); return seen; };
  assert.equal(await asked(),60);
  assert.equal(await asked(14),14);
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

test("a Greenhouse job shows a real place, a page we can open and an honest contract",()=>{
  const role=over=>normalize(source("cloudflare"),{id:7,title:"Account Executive",first_published:"2026-12-10",content:"<p>Sell.</p>",
    absolute_url:"https://boards.greenhouse.io/cloudflare/jobs/7?gh_jid=7",location:{name:"Hybrid"},...over},now);
  const stated=role({metadata:[{name:"Job Posting Location",value:["London, United Kingdom"]}],offices:[{name:"Austin, US"}]});
  assert.equal(stated.location,"London, United Kingdom");
  assert.equal(stated.workplace,"Hybrid");
  assert.equal(role({offices:[{name:"Lisbon",location:"Lisbon, Portugal"},{name:"In-Office"}]}).location,"Lisbon");
  assert.equal(role({location:{name:"Paris, France"},offices:[{name:"Austin, US"}]}).location,"Paris, France");
  assert.deepEqual([role({}).location,role({}).workplace],["Not listed","Hybrid"]);
  assert.equal(role({absolute_url:"https://careers.example.com/open?role=7"}).url,"https://job-boards.greenhouse.io/cloudflare/jobs/7");
  for (const [title,commitment] of [["Contract Manager","Other"],["Smart Contract Engineer","Other"],["Designer (Contract)","Contract"],
    ["Recruiter - 6 Month Contract","Contract"],["Data Intern","Internship"],["Internal Auditor","Other"]])
    assert.equal(role({title}).commitment,commitment,title);
});
test("a paragraph about benefits is not pay, and an empty bullet is not a line",()=>{
  const role=over=>normalize(source("palantir"),{id:"0a1b2c3d-0000-4000-8000-000000000000",text:"Engineer",createdAt:now-day,
    hostedUrl:"https://jobs.lever.co/palantir/0a1b2c3d-0000-4000-8000-000000000000",categories:{location:"London, United Kingdom"},
    descriptionPlain:"Build.",lists:[{text:"You will",content:"<li><p>Ship</p></li><li></li><li>Learn</li>"}],...over},now);
  assert.equal(role({salaryDescriptionPlain:"£70,000 - £95,000 a year"}).pay,"£70,000 - £95,000 a year");
  assert.equal(role({salaryDescriptionPlain:"We offer generous benefits, equity and 401k matching."}).pay,"");
  assert.equal(role({}).description,"Build.\n\nYou will\n\n• Ship\n• Learn");
});
test("a detail board reads only new jobs, keeps the newest and saves what a deadline allows",async t=>{
  const s=source("Endava"),opened=[];
  let stop;
  const row=i=>({id:String(i),company:{identifier:"Endava"},visibility:"PUBLIC",location:{country:"in"},releasedDate:new Date(now-i*60000).toISOString()});
  const rows=Array.from({length:200},(_,i)=>row(i+1));
  t.mock.method(globalThis,"fetch",async url=>{
    if (url.includes("offset=")) {
      const from=Number(url.split("offset=")[1]);
      return response({totalFound:200,content:rows.slice(from,from+100)});
    }
    const id=url.split("/").at(-1);
    opened.push(Number(id));
    if (id==="5") return {ok:false,status:404};
    if (opened.length===stop) limit.abort();
    return response({...row(id),name:"Analyst "+id,postingUrl:"https://jobs.smartrecruiters.com/Endava/"+id+"-analyst",jobAd:{sections:{jobDescription:{text:"Work."}}}});
  });
  const stats={};
  const jobs=await readBoard(s,now,signal,stats,30);
  assert.equal(jobs.length,149);
  assert.equal(stats.limited,true);
  assert.equal(Math.max(...opened),150);
  opened.length=0;
  const known=new Map(jobs.filter(job=>job.title!=="Analyst 9").map(job=>[job.id,{...job,stale:true}]));
  const again=await readBoard(s,now,signal,{},30,known);
  assert.deepEqual(opened.sort((a,b)=>a-b),[5,9]);
  assert.equal(again.length,149);
  assert.ok(again.every(job=>!("stale" in job)));
  opened.length=0;
  stop=20;
  const limit=new AbortController(),cut={};
  const partial=await readBoard(s,now,limit.signal,cut,30);
  assert.ok(partial.length>=18 && partial.length<=22,String(partial.length));
  assert.equal(cut.limited,true);
});
test("one employer's jobs in several countries are read country by country",async t=>{
  const s=source("Wise"),asked=[];
  t.mock.method(globalThis,"fetch",async url=>{
    asked.push(new URL(url).searchParams.get("country"));
    return response({totalFound:0,content:[]});
  });
  assert.deepEqual(await readBoard(s,now,signal,{},30),[]);
  assert.deepEqual(asked,["in","gb"]);
});
test("pay set by region is given as the whole span, and says it depends on the place",()=>{
  assert.equal(facts("Pay range\nZone A: $150,000 - $180,000 USD\nZone B: $130,000 - $160,000 USD").pay,"$130,000 – $180,000 · depends on the place or level");
});

test("pay is read from the many ways employers write it, and other money never is",()=>{
  for (const [text,pay] of [
    ["Pay Range:\n\n$26.92—$40.38 USD","$26.92 – $40.38 per hour"],
    ["Hourly rate: £13.50 per hour","£13.50 per hour"],
    ["The base salary for this role starts at $104,000 per year.","From $104,000"],
    ["Salary range: 86,400 - $108,000","$86,400 – $108,000"],
    ["For this position the salary range is $120k-150k.","$120,000 – $150,000"],
    ["The OTE range for this role is:\n$115,000—$185,000 USD","OTE · $115,000 – $185,000"],
    ["You will manage a budget of $400,000 - $500,000.",undefined],
    ["We raised $40,000,000 to build this.",undefined],
    ["Salary depends on experience. Referral bonus of $2,000.",undefined],
    ["Intern pay: $20 - $30 per hour.\nDirector pay range: $180 - $220 per hour.","See pay ranges in description"],
  ]) assert.equal(facts(text).pay||undefined,pay,text);
});

test("the pay an employer fills in is used as it is",()=>{
  const cents=(title,low,high,currency="USD")=>({title,min_cents:low*100,max_cents:high*100,currency_type:currency});
  assert.equal(structuredPay([cents("Base Salary",146500,198300)]),"$146,500 – $198,300");
  assert.equal(structuredPay([cents("San Francisco",180000,220000),cents("Austin",150000,190000)]),"$150,000 – $220,000 · depends on the place or level");
  assert.equal(structuredPay([cents("Hiring Range",26.92,40.38)]),"$26.92 – $40.38 per hour");
  assert.equal(structuredPay([cents("On-target earnings",115000,185000)]),"OTE · $115,000 – $185,000");
  assert.equal(structuredPay([cents("Monthly pay",4200,5200,"EUR")]),"€4,200 – €5,200 per month");
  for (const nothing of [undefined,[],[cents("Pay",1,1)],[cents("Pay",50000,40000)],[cents("Pay",50000,60000,"XYZ")]]) assert.equal(structuredPay(nothing),"");
});
