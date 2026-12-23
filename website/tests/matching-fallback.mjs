// Real public board, isolated synthetic profile. Simulate a missing model
// and a browser with workers disabled without touching the hosted service.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const url = process.argv[2] || "https://justhireme.ai/webtest";
const browser = await chromium.launch();
try {
  for (const mode of ["model","worker"]) {
    const context = await browser.newContext({serviceWorkers:"block"});
    const page = await context.newPage();
    const errors = [];
    let feed = 0, blocked = 0;
    context.on("request",r=>{
      if (r.url().startsWith("blob:")) return;
      if (r.method()!=="GET" || new URL(r.url()).origin!==new URL(url).origin ||
          /CandidateFallback/.test(JSON.stringify([r.url(),r.headers(),r.postData()]))) errors.push(r.url());
      if (new URL(r.url()).pathname==="/api/openings") feed++;
    });
    page.on("pageerror",err=>errors.push(err.message));
    if (mode==="worker") await page.addInitScript(()=>{window.Worker=class {constructor(){throw Error("Unavailable")}};});
    else await context.route("**/models/minilm/model.onnx",route=>{blocked++;return route.abort()});
    await page.goto(url+"#profile");
    const click = name=>page.getByRole("button",{name,exact:true}).click();
    const buffer = Buffer.from("CandidateFallback Test\nData Analyst\nSkills\nSQL, Tableau, Excel\nExperience\nUsed SQL and Tableau for dashboards in Excel.");
    await page.locator("input[type=file]").setInputFiles({name:"example.txt",mimeType:"text/plain",buffer});
    await page.getByText("Check your résumé",{exact:true}).waitFor();
    for (const [key,value] of Object.entries({goal:"Data Analyst",region:"Bangalore",years:"2"})) {
      const input=page.locator('input[name="'+key+'"]');
      assert.ok(await input.isVisible());
      await input.fill(value);
    }
    await click("Save on this device");
    await page.locator(".identity").waitFor();
    await click("My matches");
    await page.getByText("Graph and word matches only",{exact:true}).waitFor();
    const fit=await page.locator(".fit-notes").innerText();
    assert.ok(fit.length);
    assert.ok(await page.locator(".listing .match-count[data-band]").count());
    assert.equal(feed,1);
    if (mode==="model") assert.ok(blocked);
    assert.deepEqual(errors,[]);
    console.log("PASS",mode,"unavailable, one feed, visible preferences and graph ranking",fit);
    await context.close();
  }
} finally { await browser.close() }
