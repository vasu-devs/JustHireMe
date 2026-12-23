// Run one browser against the public feed. Synthetic marker must not leave the browser.
import { chromium } from "playwright";
import { scenarios } from "./relevance-profiles.mjs";
import { offlineAsset, modelAsset, feedAsset } from "./model-assets.mjs";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const url = process.argv[2] || "https://justhireme.ai/webtest";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({viewport:{width:1440,height:980}});
  const errors = [], results = [];
  let revision;
  page.on("pageerror",error=>errors.push(error.message));
  page.on("request",r=>{
    if (r.url().startsWith("blob:")) return;
    if (r.method() !== "GET" || new URL(r.url()).origin !== new URL(url).origin ||
        JSON.stringify([r.url(),r.headers(),r.postData()]).includes("ProfileProbe") ||
        (["fetch","xhr"].includes(r.resourceType()) && !offlineAsset(r,url) && !modelAsset(r,url) && !feedAsset(r,url))) errors.push(r.url().split("?")[0]);
  });
  page.on("response",async r=>{
    if (new URL(r.url()).pathname==="/api/openings" && r.ok()) revision=(await r.json()).revision;
  });
  page.setDefaultTimeout(40000);
  await page.goto(url+"#profile");
  const click=name=>page.getByRole("button",{name,exact:true}).click();
  // A replacement résumé with no workplace preference preserves the last
  // setting. Exercise the explicit workplace scenario last to isolate it.
  for(const {profile,field} of [...scenarios].sort((a,b)=>Number(!!a.profile.workplace)-Number(!!b.profile.workplace))){
    const {goal,experience,skills,years,region,workplace}=profile;
    const body={basics:{name:"ProfileProbe",label:goal,years,location:{city:region},workplace},
      work:[{summary:experience}],skills:skills.split(", ")};
    await page.locator("input[type=file]").setInputFiles({name:"example.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(body))});
    await page.getByText("Review imported profile",{exact:true}).waitFor();
    assert.equal(await page.locator('input[name="workplace"]').inputValue(),workplace);
    assert.equal(await page.locator('input[name="years"]').inputValue(),years);
    await click("Save on this device");
    await page.locator(".identity").getByText(goal,{exact:true}).waitFor();
    const start=Date.now();
    await click("My matches");
    await page.locator(".listing").first().waitFor();
    const titles=async()=> (await page.locator(".listing strong").allTextContents()).slice(0,5);
    const initial=await titles();
    console.log(goal, "first",initial[0],Date.now()-start,"ms");
    await page.waitForFunction(()=>!!document.querySelector(".fit-notes") &&
      !document.querySelector(".source-info")?.textContent.includes("Refining matches") &&
      document.querySelector(".fit-notes").textContent.includes("MiniLM"),null,{timeout:240000});
    const top=await titles();
    assert.equal(top.length,5);
    const bylines=(await page.locator(".listing .byline").allTextContents()).slice(0,5);
    const firstExplanation=await page.locator(".fit-notes summary").innerText();
    results.push({goal,initial,top,bylines,firstExplanation,titleHits:top.filter(title=>field.test(title)).length});
    console.log("MiniLM",Date.now()-start,"ms",results.at(-1).titleHits,top[0]);
    if(process.env.MATCH_SHOTS && ["Recruiting Intern","Product Designer","Frontend Developer"].includes(goal)){
      await page.locator(".fit-notes summary").click();
      await page.screenshot({path:process.env.MATCH_SHOTS+"/"+goal.split(" ")[0]+".png"});
    }
    if(process.env.MATCH_RESULTS) writeFileSync(process.env.MATCH_RESULTS,JSON.stringify({revision,results},null,2));
    await click("My profile");
    await page.locator(".identity").waitFor();
  }
  assert.deepEqual(errors,[]);
  assert.ok(revision);
  console.log("PASS", revision, "preference profiles, model, same-origin public requests only",results.reduce((a,b)=>a+b.titleHits,0));
} finally {
  await browser.close();
}
