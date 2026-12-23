// Uses only synthetic candidate/contact details in an isolated browser.
// Pass a deployed URL to exercise the real catalog and public site.
import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { readFileSync, mkdirSync } from "node:fs";
import { offlineAsset, modelAsset, feedAsset } from "./model-assets.mjs";
import { unzipSync, strFromU8 } from "fflate";

const remote = process.argv[2], out = process.env.APP_SHOTS;
const profile = {basics:{name:"Asha Mehta", label:"Developer Relations Engineer", email:"AshaProbe@example.org",
  location:{city:"United States"},years:"4",priorities:"Python",url:"https://example.org/portfolio"},
  work:[{summary:"I built a Python SDK and a Next.js onboarding flow that cut setup time by 28%."},
    {summary:"I used React to make over 50 city maps accessible."}],
  skills:["SQL","Next.js","React","Python"],
  projects:["Transit atlas — I mapped commuter journeys in Python.","Hospital staffing — Forecast demand using SQL.",
    "Field guide — Designed a searchable plant index.","Book exchange — Created a lending portal."],
  education:["BSc in Mathematics"],certifications:["First aid"],achievements:["City fellowship"]};
let server,browser,page;
if(out) mkdirSync(out,{recursive:true});
try {
  if (!remote) {
    server = await createServer({root:resolve(import.meta.dirname,".."),envFile:false,
      optimizeDeps:{entries:["index.html"],include:["d3-force","onnxruntime-web/wasm","@huggingface/tokenizers","fflate","pdfjs-dist/legacy/build/pdf.mjs"]},
      server:{host:"127.0.0.1",port:5283,strictPort:true,hmr:false}});
    await server.listen();
    console.log("Local test",process.pid,new Date().toISOString(),server.resolvedUrls.local[0]);
  }
  const url=remote || server.resolvedUrls.local[0];
  browser=await chromium.launch();
  const context=await browser.newContext({viewport:{width:1440,height:1050},permissions:["clipboard-write","clipboard-read"]});
  const errors=[];
  context.on("request",r=>{
    if (r.url().startsWith("blob:")) return;
    if (r.method()!=="GET" || new URL(r.url()).origin!==new URL(url).origin ||
        /AshaProbe|notesProbe|testContact|28%25|RiverProbe/i.test(JSON.stringify([r.url(),r.headers(),r.postData()])) ||
        (["fetch","xhr"].includes(r.resourceType()) && !feedAsset(r,url) && !offlineAsset(r,url) && !modelAsset(r,url))) errors.push(r.url().split("?")[0]);
  });
  page=await context.newPage();
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  page.setDefaultTimeout(22000);
  if(!remote){
    const feed=JSON.parse(readFileSync(process.env.PROFILE_FEED));
    await page.route("**/api/openings",r=>r.fulfill({json:{checked:feed.checked,jobs:feed.jobs.filter(j=>j.company==="Composio")}}));
  }
  const button=name=>page.getByRole("button",{name,exact:true});
  const click=name=>button(name).click();
  const field=name=>page.getByLabel(name,{exact:true});
  const text=()=>page.locator('.writer [name="text"]').inputValue();
  const copy=async(name,expected)=>{
    await click(name);
    await page.getByText("Copied",{exact:true}).first().waitFor();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),expected);
  };
  const shot=async name=>{if(out)await page.screenshot({path:resolve(out,name+".png"),fullPage:name==="overview"})};
  await page.goto(url+"#profile");
  await page.locator("input[type=file]").setInputFiles({name:"example.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(profile))});
  await click("Save on this device");
  await click("My matches");
  await page.locator(".listing").first().waitFor();
  await field("Search jobs").fill("Composio Developer Relations Engineer");
  await page.locator(".listing").filter({hasText:"Developer Relations Engineer"}).first().click();
  await click("Match overview & documents");
  const kit=page.locator(".application-kit");
  await kit.getByText("Developer Relations Engineer",{exact:true}).waitFor();
  await kit.getByText("Your priorities here · Python").waitFor();
  assert.match(await kit.innerText(),/28%/);
  assert.match(await kit.innerText(),/TypeScript/);
  assert.match(await kit.innerText(),/hiring@composio.dev/);
  await shot("overview");
  await copy("Copy address","hiring@composio.dev");
  await copy("Copy handle","@composiohq");
  console.log("PASS board to overview, priorities, matching evidence, missing skill and employer contacts");
  await click("Adjust match");
  await field("Prioritise jobs that mention").fill("TypeScript");
  await click("Save on this device");
  await kit.getByText("Your priorities here · TypeScript").waitFor();
  await click("Add contact");
  await field("Contact name").fill("Mira Rao");
  await field("Contact email").fill("testContact@example.org");
  await field("X handle or profile URL").fill("https://x.com/RiverProbe");
  await click("Save contact");
  await kit.getByText("Mira Rao",{exact:true}).waitFor();
  await copy("Copy address","testContact@example.org");
  await copy("Copy handle","@RiverProbe");
  await click("Cold email");
  await button("Copy subject").waitFor();
  const pickLead=async label=>{
    await page.getByRole("combobox",{name:"Lead with"}).click();
    await page.getByRole("option",{name:label,exact:true}).click();
  };
  await pickLead(profile.work[1].summary);
  assert.match(await text(),/50 city maps/);
  await pickLead("Best match for this job");
  const subject=await field("Subject").inputValue();
  assert.match(subject,/Developer Relations Engineer/);
  assert.match(await text(),/Hi Mira,/);
  assert.match(await text(),/28%/);
  await shot("email");
  await copy("Copy subject",subject);
  await page.getByRole("button",{name:"Edit draft",exact:true}).click();
  await field("Document text").fill("Hi Mira, notesProbe with edits.");
  await copy("Copy message","Hi Mira, notesProbe with edits.");
  await click("Save document");
  await page.locator(".doc-line").first().waitFor();
  await click("X DM");
  const dm=await text();
  assert.ok(dm.length<=280 && dm.includes("Mira") && dm.includes("Composio") && !dm.includes("notesProbe"));
  await shot("dm");
  await copy("Copy message",dm);
  await click("Save document");
  await page.locator(".doc-line").nth(1).waitFor();
  console.log("PASS individual contact, editable subject, clipboard, cold email, separate DM");
  for(const kind of ["Résumé","CV"]){
    await click(kind);
    const doc=await text();
    assert.ok(doc.includes("AshaProbe@example.org") && doc.includes("28%") && !doc.includes("TypeScript") && !doc.includes("Mira Rao"));
    assert.equal(doc.includes("Curriculum vitae"),kind==="CV");
    assert.equal(profile.projects.filter(p=>doc.includes(p)).length,kind==="CV"?4:3);
    const waiting=page.waitForEvent("download");
    await click("Word file");
    const download=await waiting;
    const file=readFileSync(await download.path());
    const xml=strFromU8(unzipSync(file)["word/document.xml"]);
    assert.match(xml,/28%/);
    assert.doesNotMatch(xml,/notesProbe|TypeScript|Mira Rao/);
    if(out) {
      await download.saveAs(resolve(out,kind+".docx"));
      await page.pdf({path:resolve(out,kind+".pdf"),format:"A4",margin:{left:"18mm",right:"18mm",top:"16mm",bottom:"16mm"}});
    }
    await click("Save document");
    await page.locator(".writer").waitFor({state:"hidden"});
  }
  console.log("PASS distinct résumé and full CV, Word exports and PDF print layout");
  await page.reload();
  await page.locator(".doc-line .plain").filter({hasText:"Cold email"}).click();
  assert.equal(await text(),"Hi Mira, notesProbe with edits.");
  assert.equal(await field("Subject").inputValue(),subject);
  assert.match(await page.locator(".writer").innerText(),/testContact/);
  await click("Close");
  await click("Cover letter");
  assert.match(await text(),/applying for/);
  await copy("Copy text",await text());
  await click("Close");
  await click("Add a job");
  await field("Company").fill("Field Notes");
  await field("Job title").fill("Transit developer");
  await field("Job description").fill("Build accessible maps with React.\nRequired skills\nReact and TypeScript.\nMinimum 8 years of experience.\nFor accommodations email support@example.org.");
  await field("Location").fill("India");
  await click("Save to pipeline");
  await kit.getByText("Transit developer",{exact:true}).waitFor();
  const info=await kit.innerText();
  assert.ok(info.includes("React") && info.includes("TypeScript") && info.includes("8 years") && info.includes("India"));
  assert.doesNotMatch(info,/testContact|RiverProbe|support@/);
  await click("Cold email");
  assert.match(await text(),/50 city maps/);
  await click("Close");
  for(const width of [390,320]){
    await page.setViewportSize({width,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    await page.evaluate(()=>scrollTo(0,0));
    if(width===390)await shot("mobile");
    await click("Cold email");
    assert.match(await text(),/Field Notes/);
    assert.doesNotMatch(await text(),/notesProbe|Mira|TypeScript|TypeScript|Composio/);
    assert.ok(await page.locator(".writer").evaluate(e=>e.clientWidth>=e.scrollWidth-1));
    await click("Close");
  }
  assert.deepEqual(errors,[]);
  console.log("PASS saved contacts and edits across reload, pasted job, gaps, contact isolation, mobile and same-origin requests");
} catch(err) {
  console.log((await page?.locator("body").innerText())?.slice(0,700));
  if(page && out) await page.screenshot({path:resolve(out,"failure.png")});
  throw err;
} finally {await browser?.close();await server?.close();}
