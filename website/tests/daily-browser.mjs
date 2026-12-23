import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import { handler } from "../api/submit-job.js";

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


const remote = process.argv[2];
const { DAY_FEED, DAY_SHOTS } = process.env;
let server, browser;
try {
  if (!remote) {
    server = await createServer({ root: resolve(import.meta.dirname, ".."), envFile:false,
      optimizeDeps:{entries:["index.html"], include:["d3-force","onnxruntime-web/wasm","@huggingface/tokenizers","fflate","pdfjs-dist/legacy/build/pdf.mjs"]},
      server: { host:"127.0.0.1", port:5283, strictPort:true, hmr:false } });
    await server.listen();
    console.log(server.resolvedUrls.local[0], process.pid, new Date().toISOString());
  }
  const url = remote || server.resolvedUrls.local[0];
  browser = await chromium.launch();
  for (const width of [1440,390,320,820]) {
    const page = await browser.newPage({viewport:{width, height:width<761?844:960},hasTouch:width<761});
    page.setDefaultTimeout(22000);
    const errors = [], feed = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", r => {
      if (r.url().startsWith("http") && new URL(r.url()).origin !== new URL(url).origin) errors.push(r.url());
      if (r.url().includes("/api/openings")) {
        feed.push(r.url());
        if (r.headers().cookie || r.headers().referer || r.method() !== "GET") errors.push("private feed request");
      }
    });
    if (!remote) {
      await page.route("**/api/openings*", route => {
        const i = new URL(route.request().url()).searchParams.get("part") || 0;
        return route.fulfill({path:resolve(DAY_FEED,"page"+i+".json"),contentType:"application/json"});
      });
    }
    const sandbox = process.env.TEST_QUEUE === "1" && ["justhireme.ai", "just-hire-me.vercel.app"].includes(new URL(url).hostname);
    const button = name => page.getByRole("button",{ name, exact:true });
    const shot = async name => {
      await page.evaluate(async()=>{await document.fonts.ready; await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))});
      if (DAY_SHOTS) await page.screenshot({path:resolve(DAY_SHOTS,name+width+".png"),fullPage:name==="contact"});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    };
    await page.goto(url+"#contact");
    await page.getByRole("heading",{name:"Post a job"}).waitFor();
    assert.equal(feed.length,0);
    await shot("contact");
    assert.equal(await page.locator("main .support-link").getAttribute("href"),"https://buymeacoffee.com/vasu.devs");
    assert.equal(await page.locator('main a[href^="mailto:"]').getAttribute("href"),"mailto:pls@justhireme.ai");
    if (width===1440||width===390) {
      // Exercise the production function on the test alias only. Ordinary runs never write to a live inbox.
      let posts = 0;
      page.on("request",r=>{ if(r.url().endsWith("/api/submit-job")) posts++; });
      if (!sandbox) await page.route("**/api/submit-job",async route=>{
        const request = route.request();
        const data = request.postDataJSON();
        assert.deepEqual(Object.keys(data).sort(),["authorized","company","email","location","title","url","website"]);
        const headers = {...request.headers(),host:new URL(url).host};
        const res = {setHeader(){},status(status){this.code=status;return this},json(json){this.data=json}};
        await handler({configured:()=>true, run:async()=>posts===1?1:0})({method:"POST",body:data,headers},res);
        if(res.code!==201) console.log(res.code,res.data,headers.origin);
        await route.fulfill({status:res.code,json:res.data});
      });
      const fill=async()=>{
        for (const [name,text] of Object.entries({company:"Synthetic QA",email:"board-test@example.invalid",title:"Transit analyst",location:"Delhi",url:"https://example.invalid/job/"+width+"-"+Date.now()}))
          await page.locator('form [name="'+name+'"]').fill(text);
        const checkbox = page.getByRole("checkbox");
        if (width<761) await checkbox.tap();
        else await checkbox.press("Space");
        assert.ok(await checkbox.isChecked());
      };
      await button("Submit for review").click();
      assert.equal(posts,0);
      await fill();
      await button("Submit for review").click();
      await page.getByRole("heading",{name:"Submission received"}).waitFor();
      assert.equal(posts,1);
      await button("Submit another job").click();
      assert.equal(await page.locator("form [name=email]").inputValue(),"");
    }
    await button("Back to jobs").click();
    await page.locator(".listing").first().waitFor();
    await page.locator(".filter-button").waitFor();
    await shot("find");
    console.log(width,await page.locator(".result-count h2").innerText(),feed.length,"public jobs GET");
    assert.equal(feed.length,1);
    if(width===1440||width===390){
      for (const [name,host] of [["Paytm","jobs.lever.co"],["Figma","boards.greenhouse.io"],["Ema","jobs.ashbyhq.com"]]) {
        const roles = await chooseCompany(page, name, name==="Paytm" ? () => shot("companies") : null);
        await page.getByRole("heading",{name:roles+" roles found",exact:true}).waitFor();
        await page.locator(".listing").first().click();
        const link = page.locator("a.employer-link");
        await link.waitFor();
        const dest=new URL(await link.getAttribute("href"));
        assert.equal(dest.hostname,host);
        assert.match(await link.getAttribute("rel"),/noreferrer/);
        if(name==="Paytm"){
          await button("Save job").click();
          await button("Remove from saved").waitFor();
        }
        await button("← Back to list").click();
        await button("Remove filter: "+name).click();
      }
      await button("Saved").click();
      await page.locator(".listing").first().filter({hasText:"Paytm"}).waitFor();
      await button("Find jobs").click();
      await button("Tools").click();
      await button("Post a job").click();
      await page.locator(".contact-page").waitFor();
      assert.equal(new URL(page.url()).hash,"#post-job");
      await button("Tools").click();
      await page.locator(".action-options .support-link").waitFor();
      await page.keyboard.press("Escape");
      await button("Back to jobs").click();
      await page.locator(".listing").first().waitFor();
      await page.evaluate(()=>localStorage.setItem("justhireme.lastBoardCheck","2026-01-01T00:00:00.000Z"));
      await page.reload();
      const fresh=page.getByRole("button",{name:/new since last visit/});
      await fresh.click();
      await page.locator(".spread[aria-busy=false]").waitFor();
      await button("Clear all").click();
      console.log("PASS",width,"company filtering and links, bookmark, return visit, form",sandbox?"test queue":"intercepted POST");
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally {
  await browser?.close();
  await server?.close();
}
