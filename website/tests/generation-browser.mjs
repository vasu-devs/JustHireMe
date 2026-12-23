// The real board in a clean browser. Intercept every external request before
// installing a fake key. No application, credential or draft leaves this test.
import assert from "node:assert/strict";
import { mkdirSync,readFileSync } from "node:fs";
import { chromium } from "playwright";
import { providers } from "../src/jobs/generation.js";
const url=process.argv[2] || "https://justhireme.ai/";
const shots=process.env.GEN_SHOTS;
if (shots) mkdirSync(shots,{recursive:true});
const browser=await chromium.launch();
const page=await browser.newPage({serviceWorkers:"block",hasTouch:true,viewport:{width:1440,height:1000},
  permissions:["clipboard-write","clipboard-read"]});
page.setDefaultTimeout(12000);
const button=(name,root=page)=>root.getByRole("button",{name,exact:true});
const shot=async name=>{if (shots) await page.screenshot({path:shots+"/"+name+".png",animations:"disabled"})};
const errors=[], calls=[], key="fixture-key-for-ui-only", title=process.env.GEN_TITLE||"Developer Relations Engineer";
const input=page.locator('.writer [name="text"]'), paper=page.locator(".paper");
page.on("pageerror",error=>errors.push(error.message));
page.on("console",msg=>{if (/violates.*policy/i.test(msg.text())) errors.push(msg.text())});
await page.route("**/*",async route=>{
  const req=route.request(), target=new URL(req.url());
  if (target.origin===new URL(url).origin){
    if (req.method()!=="GET" || /fixture-key|Asha|private@example/.test(JSON.stringify([req.url(),req.headers(),req.postData()]))) {
      errors.push("Unexpected same-origin data"); return route.abort();
    }
    return route.continue();
  }
  if (!Object.values(providers).some(provider=>provider.url===req.url())) {
    errors.push("Unexpected destination "+target.origin);return route.abort();
  }
  const headers={"access-control-allow-origin":"*","access-control-allow-headers":"authorization,content-type"};
  if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
  calls.push(req);
  if (calls.length===1) return route.fulfill({status:401,headers,json:{error:"rejected"}});
  return route.fulfill({headers,json:{choices:[{finish_reason:"stop",message:{content:"Reviewed draft "+calls.length}}]}});
});
async function noStoredKey(){
  const found=await page.evaluate(async k=>{
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open("justhireme.webtest");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });
    const data=await new Promise((resolve,reject)=>{
      const r=db.transaction("notebook").objectStore("notebook").get("local");
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });
    db.close();
    return {saved:!!data,leak:JSON.stringify([localStorage,sessionStorage,data],(_,x)=>x instanceof Map?[...x]:x).includes(k)};
  },key);
  assert.deepEqual(found,{saved:true,leak:false});
}
try {
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await button("My profile").waitFor();
  await page.locator(".listing").first().waitFor();
  assert.equal(await page.getByRole("link",{name:"Vasudev Siddh",exact:true}).getAttribute("href"),"https://www.siddhvasudev.com/");
  await shot("home");
  await button("My profile").click();
  const profile={basics:{name:"Asha Mehta",label:title,email:"private@example.org"},
    work:[{summary:"I built a Python SDK and simplified onboarding for 240 developers."}],skills:["Python","React"]};
  await page.locator('input[type=file]').first().setInputFiles({name:"example.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(profile))});
  await button("Save on this device").click();
  await page.locator(".profile-monogram").waitFor();
  await button("Tools").click();
  await button("Settings").click();
  await button("Use my API key").click();
  await shot("settings");
  await page.getByLabel("API key",{exact:true}).fill(key);
  await button("Use in this tab").click();
  await button("Find jobs").click();
  await page.getByLabel("Search jobs",{exact:true}).fill("Composio "+title);
  await page.locator(".listing").filter({hasText:title}).filter({hasText:"Composio"}).first().click();
  await paper.getByRole("heading",{name:title,exact:true}).waitFor();
  await button("More job actions").click();
  await button("Copy job link").click();
  const link=await page.evaluate(()=>navigator.clipboard.readText());
  // Shared links always point at the canonical public site.
  assert.equal(new URL(link).origin,"https://justhireme.ai");
  const slug=("composio-"+title).toLowerCase().replace(/[^a-z0-9]+/g,"-");
  assert.ok(new URL(link).pathname.startsWith("/openings/"+slug+"--"),link);
  assert.doesNotMatch(link,/Asha|private|[?#]/);
  console.log("PASS profile discovery, import and public job link",link);
  let count=0;
  for (const [i,kind] of ["Résumé","CV","Cover letter","Cold email","X DM"].entries()){
    await button(kind,paper).click();
    const original=await input.inputValue();
    assert.ok(original.includes(title));
    assert.equal(await page.locator(".writer textarea").count(),0);
    await page.getByRole("article",{name:kind+" preview"}).waitFor();
    await shot("preview-"+i);
    if(i===0 || i===3){
      await page.setViewportSize({width:390,height:844});
      assert.ok(await page.locator(".writer").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await shot("phone-"+i);
      await page.setViewportSize({width:1440,height:1000});
    }
    if(i<3){
      const waiting=page.waitForEvent("download");
      await button("Download PDF").click();
      const file=await waiting;
      assert.match(file.suggestedFilename(),/\.pdf$/);
      assert.equal(readFileSync(await file.path()).subarray(0,5).toString(),"%PDF-");
      if(shots) await file.saveAs(shots+"/draft-"+i+".pdf");
    } else {
      await button("Copy message").click();
      assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),original);
      if(i===3){
        await button("Copy subject").click();
        assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),await page.getByLabel("Subject",{exact:true}).inputValue());
      }
    }
    await button("Edit draft").click();
    await input.fill(original+"!");
    await button("Preview").click();
    assert.equal(await input.inputValue(),original+"!");
    await button("Edit draft").click();
    await input.fill(original);
    await button("Preview").click();
    const provider=i<3?providers.openai:i===3?providers.gemini:providers.openrouter;
    if (i>=3){
      await button("Change model or key").click();
      const password=page.getByLabel("API key",{exact:true});
      await password.fill("unused-fixture");
      await page.getByRole("combobox",{name:"Provider"}).click();
      await page.getByRole("option",{name:provider.name,exact:true}).click();
      assert.equal(await password.inputValue(),"");
      await password.fill(key);
      await button("Use in this tab").click();
    }
    await button("Review AI request").click();
    const review=page.getByRole("textbox",{name:"Text to send to "+provider.name,exact:true});
    const source=await review.inputValue();
    assert.ok(source.includes(title));
    assert.doesNotMatch(source,/Asha Mehta|private@example|fixture-key/);
    if (!i) await shot("review");
    if (i===4){
      await page.setViewportSize({width:360,height:800});
      await shot("mobile-review");
      assert.equal(await page.locator(".writer").evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    }
    const edited=source+"\nReviewed.";
    await review.fill(edited);
    assert.equal(calls.length,count);
    const send=button("Send to "+provider.name);
    if (!i){
      await send.click();count++;
      await page.getByText(/rejected this key/).waitFor();
      assert.equal(await input.inputValue(),original);
    }
    await send.click();count++;
    await button("Use suggestion").waitFor();
    assert.equal(calls.length,count);
    const req=calls.at(-1);
    assert.equal(req.url(),provider.url);
    assert.equal(req.headers().authorization,"Bearer "+key);
    assert.equal(req.headers().referer,undefined);
    assert.equal(req.postDataJSON().messages[1].content,edited);
    assert.equal(req.postDataJSON().model,provider.model);
    if (!i) {
      await button("Use suggestion").click();
      assert.equal(await input.inputValue(),"Reviewed draft 2");
      await button("Save document").click();
      await paper.locator("[data-saved=true]").waitFor();
    } else {
      await button("Keep current draft").click();
      assert.equal(await input.inputValue(),original);
      await button("Close").click();
    }
    await page.locator(".writer").waitFor({state:"hidden"});
    console.log("PASS simulated",provider.name,kind);
  }
  await noStoredKey();
  await page.setViewportSize({width:1440,height:1000});
  await button("CV",paper).click();
  await button("Review AI request").click();
  await button("Send to OpenRouter").waitFor();
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true})));
  await button("Use my API key").waitFor();
  assert.equal(await button("Send to OpenRouter").count(),0);
  assert.equal(calls.length,count);
  await button("Use my API key").click();
  await page.getByLabel("API key",{exact:true}).fill(key);
  await button("Use in this tab").click();
  await button("Close").click();
  console.log("PASS pagehide during request review and reconnect");
  if (!process.env.STAGED_ASSETS){
    await page.goto(link);
    await shot("public-job");
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await shot("mobile-public-job");
    await page.getByRole("link",{name:"Match my profile and draft an application"}).click();
  } else {
    await page.reload();
    await page.getByLabel("Search jobs",{exact:true}).fill("Composio "+title);
    await page.locator(".listing").filter({hasText:title}).filter({hasText:"Composio"}).first().click();
  }
  await paper.getByRole("heading",{name:title,exact:true}).waitFor();
  await button("Résumé",paper).click();
  await button("Use my API key").waitFor();
  assert.equal(await input.inputValue(),"Reviewed draft 2");
  await noStoredKey();
  assert.deepEqual(errors,[]);
  console.log("PASS saved suggestion, key cleared, no unexpected requests or errors");
} catch (e) {
  console.error(errors,(await page.locator("body").innerText()).slice(0,380));
  await shot("failure"); throw e;
} finally {await browser.close()}
