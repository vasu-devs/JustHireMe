// Run on the deployed board with synthetic data. Does not contact employers.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { scenarios } from "./relevance-profiles.mjs";
import { modelAsset, offlineAsset, feedAsset } from "./model-assets.mjs";

// The company filter lives in the Filters sheet; its options read "Name · count".
async function chooseCompany(page, name, beforeChoose) {
  await page.locator(".filter-button").click();
  await page.locator("dialog[open] [aria-label=Company]").click();
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const option = page.getByRole("option").filter({hasText:new RegExp("^" + escaped + " · \\d+$")});
  const roles = parseInt((await option.textContent()).split(" · ").pop());
  if (beforeChoose) await beforeChoose();
  await option.click();
  await page.locator("dialog[open]").getByRole("button",{name:"Show results"}).click();
  return roles;
}

const url=process.argv[2] || "https://justhireme.ai/";
const browser=await chromium.launch();
try {
  const context=await browser.newContext({viewport:{width:1440,height:980}});
  const page=await context.newPage();
  page.setDefaultTimeout(60000);
  const errors=[],requests=[];
  context.on("request",r=>{
    if (r.url().startsWith("blob:")) return;
    if (feedAsset(r,url)) requests.push(r.url());
    if (new URL(r.url()).origin!==new URL(url).origin || r.method()!=="GET" ||
        JSON.stringify([r.url(),r.headers(),r.postData()]).includes("MarketProbe") ||
        (["fetch","xhr"].includes(r.resourceType()) && !feedAsset(r,url) && !offlineAsset(r,url) && !modelAsset(r,url))) errors.push(r.url());
  });
  page.on("pageerror",e=>errors.push(e.message));
  const click=name=>page.getByRole("button",{name,exact:true}).click();
  // Chromium may evict large decoded responses from the inspector. Observe
  // only public IDs and links as the app reads the same response once.
  await page.addInitScript(()=>{
    window.passes=[];
    window.Worker=class extends Worker {
      constructor(...args) {
        super(...args);
        this.addEventListener("message",({data})=>{
          if (data?.jobs) window.passes.push({
            phase:data.provisional?"early":data.state,
            count:data.jobs.filter(j=>j.fit).length,
            neural:data.jobs.filter(j=>j.fit?.embedded).length,
          });
        });
      }
    };
    const json=Response.prototype.json;
    Response.prototype.json=async function(...args){
      const body=await json.apply(this,args);
      if (this.url===location.origin+"/api/openings") window.observedFeed={
        revision:body.revision,total:body.total,jobs:body.jobs.map(({company,url,provider,pay,workplace,commitment})=>
          ({company,url,provider,pay,workplace,commitment})),
      };
      return body;
    };
  });
  const catalog=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/openings");
  await page.goto(url);
  const response=await catalog;
  await page.waitForFunction(()=>!!window.observedFeed);
  const {jobs,total,revision}=await page.evaluate(()=>window.observedFeed);
  await page.getByRole("heading",{name:total+" roles found",exact:true}).waitFor();
  console.log("PASS",revision,total,"openings",new Set(jobs.map(j=>j.company)).size,"employers",response.headers()["content-encoding"]);
  const link=page.locator("a.employer-link");
  for (const [label,predicate] of [["Pay listed",j=>j.pay],["Remote",j=>j.workplace==="Remote"],
    ["Full-time",j=>j.commitment==="Full-time"]]) {
    const rows=jobs.filter(predicate);
    const toggle=page.getByRole("button",{name:label,exact:true}).first();
    await toggle.click();
    await page.getByRole("heading",{name:rows.length+" roles found",exact:true}).waitFor();
    await page.locator(".listing").first().click();
    const selected=await link.getAttribute("href");
    const role=rows.find(job=>job.url===selected);
    assert.ok(role,label);
    if (label==="Pay listed") assert.equal(await page.locator(".pay dd").innerText(),role.pay);
    console.log("PASS",label,rows.length,role.company);
    await toggle.click();
    await page.getByRole("heading",{name:total+" roles found",exact:true}).waitFor();
  }
  const providers=new Set();
  for(const company of ["Stripe","Postman","Wise","bunq","Merge Money","Doxel","Razorpay"]){
    const rows=jobs.filter(j=>j.company===company);
    if (!rows.length) continue;
    await chooseCompany(page, company);
    await page.getByRole("heading",{name:rows.length+(rows.length===1?" role found":" roles found"),exact:true}).waitFor();
    await page.locator(".listing").first().click();
    await link.waitFor();
    const linkUrl=await link.getAttribute("href");
    const job=rows.find(j=>j.url===linkUrl);
    assert.ok(job,company);
    providers.add(job.provider);
    assert.match(await link.getAttribute("rel"),/noreferrer/);
    console.log("PASS",company,rows.length,job.url);
    await click("Remove filter: "+company);
  }
  assert.equal(providers.size,6);
  await page.getByLabel("Search jobs",{exact:true}).fill("Frontend");
  await page.getByLabel("Location",{exact:true}).fill("India");
  await page.locator(".listing").filter({hasText:"Doxel"}).first().click();
  assert.match(await link.getAttribute("href"),/^https:\/\/jobs\.lever\.co\/doxel\//);
  console.log("PASS Frontend search in India",await page.locator(".result-count h2").innerText());
  await click("Clear all");
  await click("My profile");
  const {goal,region,years,experience,skills}=scenarios.find(s=>s.profile.goal==="Frontend Developer").profile;
  const profile={basics:{name:"MarketProbe",label:goal,years,location:{city:region}},work:[{summary:experience}],skills:skills.split(", ")};
  await page.locator("input[type=file]").setInputFiles({name:"example.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(profile))});
  await click("Save on this device");
  await page.locator(".identity").waitFor();
  const start=Date.now();
  await click("My matches");
  await page.locator(".listing .match-count").first().waitFor();
  console.log("Initial ranking ms",Date.now()-start);
  await page.waitForFunction(()=>document.querySelector(".fit-notes")?.textContent.includes("MiniLM") &&
    !document.querySelector(".source-info")?.textContent.includes("Refining matches"),null,{timeout:180000});
  const passes=await page.evaluate(()=>window.passes);
  console.log("Worker coverage",passes);
  if (total>800) assert.ok(passes.some(p=>p.phase==="early" && p.count===96));
  assert.ok(passes.some(p=>p.phase==="loading" && p.count===total));
  assert.ok(passes.some(p=>p.phase==="ready" && p.count===total && p.neural===Math.min(total,40)));
  const top=page.locator(".listing").first();
  console.log("Top result",await top.innerText(),"refined ms",Date.now()-start);
  assert.match(await top.innerText(),/frontend|front.end/i);
  assert.equal(await top.locator(".match-count").getAttribute("data-band"),"direct");
  if (process.env.SUPPLY_SHOT) await page.screenshot({path:process.env.SUPPLY_SHOT});
  assert.equal(requests.length,1);
  assert.deepEqual(errors,[]);
  console.log("PASS one same-origin feed request, local profile graph and MiniLM");
} finally { await browser.close(); }
