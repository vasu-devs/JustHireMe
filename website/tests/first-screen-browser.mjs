// Run after npm run build. DAY_FEED points to a public snapshot as page0.json.
// Hold back the rest of the actual wire response until the tester has used
// the first screen. No employer requests, private data or live store needed.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Writable } from "node:stream";
import { chromium } from "playwright";
import { preview } from "vite";
import { deliver } from "../server/delivery.js";
import { freshJobs } from "../src/jobs/freshness.js";

const feed = JSON.parse(await readFile(resolve(process.env.DAY_FEED,"page0.json"),"utf8"));
const now = new Date(Date.parse(feed.checked) + 1000);
const jobs = freshJobs(feed.jobs,feed.retentionDays,now.getTime());
assert.ok(jobs.length > 64 && feed.revision, "Use a complete public snapshot with more than 64 jobs.");
const chunks = [], headers = {};
const sink = new Writable({write(chunk,encoding,done) { chunks.push(chunk); done(); }});
sink.setHeader = (name,value) => { headers[name]=value; };
await deliver({...feed,jobs,total:jobs.length},"identity",sink);
const bytes = Buffer.concat(chunks);
const split = bytes.indexOf(10)+1;
assert.ok(split>0);
const rest = Promise.withResolvers();
let browser, server, mode = "paused", requests = 0;
try {
  server = await preview({
    root:resolve(import.meta.dirname,".."), configFile:false, appType:"mpa",
    build:{outDir:process.env.BOARD_DIST || "dist"},
    preview:{host:"127.0.0.1",port:0,open:false},
    plugins:[{name:"held-feed",configurePreviewServer(s) {
      s.middlewares.use(async (req,res,next)=>{
        if (req.url !== "/api/openings") return next();
        requests++;
        res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store",...headers});
        res.write(bytes.subarray(0,split));
        if (mode === "paused") await rest.promise;
        res.end(mode === "cut" ? undefined : bytes.subarray(split));
      });
    }}],
  });
  const url=server.resolvedUrls.local[0];
  console.log("First screen server",process.pid,new Date().toISOString(),url);
  browser=await chromium.launch();
  const page=await browser.newPage();
  page.setDefaultTimeout(12000);
  await page.clock.setFixedTime(now);
  const errors=[], modelRequests=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.context().on("request",request=>{
    const path=new URL(request.url());
    if(path.pathname.startsWith("/models/")) modelRequests.push(path.pathname);
    if(path.protocol.startsWith("http") && path.origin!==new URL(url).origin) errors.push(path.href);
  });
  const savedCount=()=>page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open("justhireme.webtest");
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    const read=db.transaction("notebook").objectStore("notebook").get("public-catalog:v1");
    return new Promise(resolve=>{read.onsuccess=()=>{db.close();resolve(read.result?.jobs.length || 0);};});
  });
  await page.goto(url);
  await page.getByText("20 roles so far",{exact:true}).waitFor();
  const first=await page.locator(".listing strong").first().innerText();
  await page.locator(".quick-save").first().click();
  await page.locator(".quick-save[aria-pressed=true]").first().waitFor();
  const box=page.getByRole("searchbox",{name:"Search jobs"});
  await box.fill("zero-results-894574");
  await page.locator(".spread").waitFor({state:"hidden"});
  assert.equal(await page.getByText("No roles match your search.").count(),0);
  assert.equal(await savedCount(),0);
  assert.equal(modelRequests.length,0);
  rest.resolve();
  await page.getByText("No roles match your search.").waitFor();
  assert.equal(await box.inputValue(),"zero-results-894574");
  await box.fill("");
  const count=page.getByText(jobs.length+" roles found",{exact:true});
  await count.waitFor();
  await page.locator(".quick-save[aria-pressed=true]").first().waitFor();
  assert.equal(await page.locator(".listing strong").first().innerText(),first);
  assert.equal(await savedCount(),jobs.length);
  assert.equal(requests,1);
  console.log("PASS early bookmark, query, no false empty state, complete catalog, deferred model");
  mode="cut";
  await page.reload();
  await page.getByText(/Showing a saved copy/).waitFor();
  await count.waitFor();
  assert.equal(await savedCount(),jobs.length);
  assert.equal(requests,2);
  assert.deepEqual(errors,[]);
  console.log("PASS interrupted reload kept the complete saved board");
} finally {
  rest.resolve();
  await browser?.close();
  await server?.close();
}
