// Test the production build, not the dev client. With no URL, pass DAY_FEED
// pointing at a directory containing the complete public response in page0.json.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";
import { strToU8, zipSync, unzipSync, strFromU8 } from "fflate";
import { offlineAsset, feedAsset } from "./model-assets.mjs";

const [remote] = process.argv.slice(2);
const dir = await mkdtemp(join(tmpdir(), "jhm-offline-test-"));
const marker = "LocalCandidate7283";
const lines = ["Anika Roy","Software Engineer", marker+"@example.org","Skills","SQL, TypeScript, React",
  "Experience","Built a "+marker+" service with SQL and React.","Projects","Tracked journeys using TypeScript."];
let context, server, page, url, disconnected = false;
const leaks = [], errors = [], requests = [];
const button = name => page.getByRole("button",{name,exact:true});
const click = name => button(name).click();
const shot = async name => {
  if (process.env.OFFLINE_SHOTS) await page.screenshot({path:join(process.env.OFFLINE_SHOTS,name+".png")});
};
async function open(offline) {
  await context?.close();
  disconnected = offline;
  context = await chromium.launchPersistentContext(dir,{headless:true,offline,viewport:{width:1440,height:1000},
    permissions:["clipboard-read","clipboard-write"]});
  context.setDefaultTimeout(24000);
  context.on("weberror",error=>errors.push(error.error().message));
  context.on("request",r=>{
    if (r.url().startsWith("blob:")) return;
    const u = new URL(r.url());
    requests.push(u.pathname);
    const feed = feedAsset(r,url);
    const script = u.pathname === "/pageviews.js" && offlineAsset(r,url) ||
      r.resourceType() === "script" && !r.postData() && !r.headers().referer &&
      (u.pathname === "/pageviews.js" || (!disconnected && u.pathname === "/_vercel/insights/script.js"));
    if (u.origin !== new URL(url).origin || r.method() !== "GET" ||
        JSON.stringify([r.url(),r.headers(),r.postData()]).includes(marker) ||
        (!feed && (u.search || !script && u.pathname !== "/" && !/^\/(?:webtest(?:\/|\/index\.html|-sw\.js)?|(?:(?:favicon|justhireme)\.svg|favicon\.ico|site\.webmanifest|(?:apple-touch-icon|icon-(?:32|96|192|512))\.png)|(?:webtest\/)?assets\/[^/]+|(?:ios\/)?fonts\/[^/]+|models\/minilm\/[^/]+)$/.test(u.pathname))) ||
        (r.serviceWorker() && !offlineAsset(r,url)) || disconnected && feed) leaks.push(u.pathname);
  });
  page = context.pages()[0];
  page.on("console",m=>{if(["warning","error"].includes(m.type())) console.log(m.type(),m.text().slice(0,170));});
  page.on("websocket",()=>leaks.push("socket"));
  await page.goto(url);
  await page.locator(".listing").first().waitFor();
}
async function ready() {
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:70000});
  const state = await page.evaluate(async()=>{
    const channel=new MessageChannel();
    return new Promise(resolve=>{
      channel.port1.onmessage=e=>resolve(e.data);
      navigator.serviceWorker.controller.postMessage("webtest-offline-status",[channel.port2]);
      setTimeout(()=>resolve(null),6000);
    });
  });
  assert.deepEqual(state,{appReady:true,modelReady:true});
  const files=await page.evaluate(async()=> (await Promise.all((await caches.keys()).filter(k=>k.startsWith("justhireme-webtest-"))
    .map(async k=>(await (await caches.open(k)).keys()).map(r=>new URL(r.url).pathname)))).flat());
  assert.ok(files.some(s=>s.includes("pdf.worker.")) && files.some(s=>s.includes("model.onnx")));
  assert.equal(files.some(s=>s.includes("api/")),false);
  console.log("PASS static package",files.length,"files, no API responses in Cache Storage");
}
try {
  if (!remote) {
    server = await preview({root:resolve(import.meta.dirname,".."),configFile:false,appType:"mpa",
      preview:{host:"127.0.0.1",port:5296,strictPort:true,open:false},plugins:[{name:"public-fixture",configurePreviewServer(s){
        s.middlewares.use(async (req,res,next)=>{
          if (disconnected) {
            // Chromium can check its own service worker for updates despite
            // Playwright's offline emulation. Refuse even this static request.
            if (req.method==="GET" && req.url==="/webtest-sw.js" && req.headers["service-worker"]==="script")
              console.log("Blocked browser update check while disconnected");
            else leaks.push("offline network "+req.url);
            res.statusCode=503;res.end();return;
          }
          const path=new URL(req.url,"http://test");
          if(path.pathname!=="/api/openings")return next();
          res.setHeader("Content-Type","application/json");
          res.end(await readFile(join(process.env.DAY_FEED,"page"+Number(path.searchParams.get("part"))+".json")));
        });
      }}]});
    console.log("Test server",process.pid,new Date().toISOString(),server.resolvedUrls.local[0]);
  }
  url = remote || server.resolvedUrls.local[0];
  await open(false);
  const count=await page.locator(".result-count h2").innerText();
  await ready();
  await click("Tools");
  await click("Settings");
  await page.getByText("Available offline",{exact:true}).waitFor();
  await shot("storage");
  await click("Find jobs");
  assert.equal(requests.filter(path=>path==="/api/openings").length,1);
  console.log("PASS one public jobs GET",count);
  await context.setOffline(true);
  disconnected=true;
  await click("My profile");
  const blank=await context.newPage();
  await blank.setContent(lines.map(s=>"<p>"+s+"</p>").join(""));
  const pdf=await blank.pdf();
  await blank.close();
  const docx=Buffer.from(zipSync({"word/document.xml":strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+
    lines.map(s=>"<w:p><w:r><w:t>"+s+"</w:t></w:r></w:p>").join("")+"</w:body></w:document>")}));
  for(const [ext,buffer] of [["pdf",pdf],["docx",docx],["txt",Buffer.from(lines.join("\n"))]]){
    await page.locator('input[type=file]').setInputFiles({name:marker+"."+ext,mimeType:"application/octet-stream",buffer});
    await page.getByText("Check your résumé",{exact:true}).waitFor();
    assert.match(await page.locator('[name="experience"]').inputValue(),new RegExp(marker));
    await click("Save on this device");
    // The name is identical across all three imports. Wait for the
    // committed replacement before the next upload or browser restart.
    await page.getByRole("dialog").waitFor({state:"hidden"});
    await page.locator(".resume-file .file-info small").filter({hasText:ext.toUpperCase()+" · "}).waitFor();
    await page.getByRole("heading",{name:"Anika Roy",exact:true}).waitFor();
  }
  console.log("PASS PDF, DOCX and text readers opened for the first time offline");
  await open(true);
  assert.equal(await page.locator(".result-count h2").innerText(),count);
  await page.getByText(/Showing a saved copy/).waitFor();
  await page.locator(".match-count").first().waitFor();
  await page.waitForFunction(()=>!document.querySelector(".source-info")?.textContent.includes("Refining matches"),null,{timeout:90000});
  await shot("offline-board");
  assert.match(await page.locator(".fit-notes").textContent(), /MiniLM/);
  console.log("PASS entire catalog and on-device MiniLM after an offline browser restart");
  await click("My profile");
  const dl=page.waitForEvent("download");
  await click("Download original résumé");
  assert.deepEqual(await readFile(await (await dl).path()),Buffer.from(lines.join("\n")));
  await click("Profile graph");
  await click("List");
  await click("SQL");
  assert.match(await page.locator(".graph-reading").innerText(),new RegExp(marker));
  await click("My matches");
  await click("Save job");
  await button("Remove from saved").waitFor();
  await click("Match overview & documents");
  await page.getByRole("heading",{name:"Match overview"}).waitFor();
  await click("Add contact");
  await page.getByLabel("Contact name").fill("Taylor");
  await page.getByLabel("Contact email").fill(marker+"-contact@example.org");
  await page.getByLabel("X handle or profile URL").fill("@offlinetest");
  await click("Save contact");
  await page.getByText("Taylor",{exact:true}).waitFor();
  for (const kind of ["Résumé","CV","Cover letter","Cold email","X DM"]){
    await click(kind);
    const text=await page.locator('.writer [name="text"]').inputValue();
    assert.ok(text.trim());
    const msg=["Cold email","X DM"].includes(kind);
    if(msg) assert.match(text,/Taylor/);
    await click(msg?"Copy message":"Copy text");
    await page.getByText("Copied",{exact:true}).first().waitFor();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),text);
    if(kind==="Résumé"||kind==="CV"){
      const waiting=page.waitForEvent("download");
      await click("Word file");
      const bytes=await readFile(await (await waiting).path());
      assert.match(strFromU8(unzipSync(bytes)["word/document.xml"]),new RegExp(marker));
      const pdfBytes=await page.pdf({format:"A4"});
      assert.ok(pdfBytes.length>5000);
    }
    await click("Save document");
    await page.locator(".writer").waitFor({state:"hidden"});
  }
  console.log("PASS original, graph, contact, clipboard, five document types, Word and PDF offline");
  await page.reload();
  await page.locator(".doc-line").nth(4).waitFor();
  await page.locator(".doc-line .plain").filter({hasText:"Cold email"}).click();
  assert.match(await page.locator('.writer [name="text"]').inputValue(),/Taylor/);
  assert.match(await page.locator(".writer").innerText(),new RegExp(marker+"-contact"));
  await click("Close");
  await click("Saved");
  await page.locator(".listing").first().waitFor();
  assert.equal(await page.locator(".listing").count(),1);
  console.log("PASS saved drafts, contact and bookmark on second offline reload");
  assert.deepEqual(leaks,[]);
  assert.deepEqual(errors,[]);
  await click("Find jobs");
  disconnected=false;
  const refreshed=page.waitForResponse(r=>r.url()===new URL("/api/openings",url).href&&r.ok());
  await context.setOffline(false);
  await refreshed;
  await page.getByText(/Showing a saved copy/).waitFor({state:"hidden"});
  await page.locator(".listing").first().waitFor();
  assert.deepEqual(leaks,[]);
  assert.deepEqual(errors,[]);
  console.log("PASS reconnect, no candidate payloads, only same-origin static files and public feed requests");
  // A truncated response must never replace the last complete job list.
  await page.route("**/api/openings", route=>route.fulfill({json:{checked:new Date().toISOString(),total:2,jobs:[]}}));
  await click("Refresh");
  await page.getByText(/Showing a saved copy/).waitFor();
  assert.equal(await page.locator(".result-count h2").innerText(),count);
  await page.evaluate(async () => {
    const db=await new Promise(resolve=>{
      const request=indexedDB.open("justhireme.webtest");
      request.onsuccess=()=>resolve(request.result);
    });
    await new Promise((resolve,reject)=>{
      const tx=db.transaction("notebook","readwrite");
      const store=tx.objectStore("notebook"), key="public-catalog:v1";
      const read=store.get(key);
      read.onsuccess=()=>store.put({...read.result,checked:new Date(Date.now()-49*3600000).toISOString()},key);
      tx.oncomplete=resolve;
      tx.onabort=reject;
    });
    db.close();
  });
  await context.setOffline(true);
  disconnected=true;
  await page.reload();
  await page.getByText("Your saved jobs and profile are still available.").waitFor();
  assert.equal(await page.locator(".listing").count(),0);
  await click("My profile");
  await page.getByRole("heading",{name:"Anika Roy",exact:true}).waitFor();
  assert.deepEqual(leaks,[]);
  assert.deepEqual(errors,[]);
  console.log("PASS truncated feed rejected, expired job list hidden, profile retained");
} catch(e) {
  console.error("errors",errors.slice(-5),"unexpected",leaks.slice(-5),requests.slice(-8));
  if(page && !page.isClosed()){
    await shot("failure").catch(()=>{});
    console.error((await page.locator("body").innerText({timeout:1000}).catch(()=>"")).slice(0,420));
  }
  throw e;
} finally {
  await context?.close();
  await server?.close();
  await rm(dir,{recursive:true,force:true});
}
