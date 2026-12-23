// Synthetic candidate and postings, real MiniLM runtime and browser storage.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import { offlineAsset, modelAsset } from "./model-assets.mjs";

const marker = "Willow Rail";
const body = [
  "Asha Mehta", "Skills", "SQL, Python, React, Figma",
  "Work Experience", "Willow Rail — Built a commuter dashboard with React and SQL.",
  "Projects", "Atlas — Planned truck routes for freight deliveries with Python.",
  "Rounds — Scheduled nurses and doctors for hospital wards using SQL.",
  "Education", "BSc in Mathematics", "Certifications", "First aid",
].join("\n");
let jobs = [
  ["Garden", "Grow tomatoes and potatoes on an organic vegetable farm."],
  ["Transit", "Coordinate cargo shipments and dispatch lorry drivers."],
  ["Health", "Organise physician shifts and staffing for medical clinics."],
].map(([company,description], i) => ({
  id: "ashby:" + i, company, title: "Coordinator", description, location: "India", workplace: "Remote",
  commitment: "Full-time", posted: new Date(Date.now()-(i+1)*86400000).toISOString(),
  url: "https://jobs.ashbyhq.com/example/50fb2790-5cf3-4025-9d52-2f31b112fbc" + i,
}));
const remote = process.argv[2];
let server, browser;
try {
  if (!remote) {
    server = await createServer({ root: resolve(import.meta.dirname, ".."), envFile: false,
      optimizeDeps: { entries: ["webtest/index.html"], include: ["d3-force", "onnxruntime-web/wasm", "@huggingface/tokenizers", "fflate", "pdfjs-dist/legacy/build/pdf.mjs"] },
      server: { host: "127.0.0.1", port: 5283, strictPort: true, hmr: false } });
    await server.listen();
    console.log(server.resolvedUrls.local[0], process.pid, new Date().toISOString());
  }
  const url = remote || server.resolvedUrls.local[0] + "webtest/";
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", e => { console.log(e.message); errors.push(e.message); });
  page.on("console", m => { if (["warning", "error"].includes(m.type())) console.log(m.text().slice(0, 180)); });
  const feed = new URL("/api/openings", url).href;
  page.context().on("request", request => {
    if (request.url().startsWith("blob:")) return;
    if (request.method() !== "GET" || new URL(request.url()).origin !== new URL(url).origin ||
        /Asha|Mehta|Willow|Rounds/i.test(JSON.stringify([request.url(),request.headers(),request.postData()])) ||
        (["fetch","xhr"].includes(request.resourceType()) && request.url() !== feed && !offlineAsset(request,url) && !modelAsset(request,url))) {
      errors.push(new URL(request.url()).pathname);
    }
  });
  await page.route(feed, r => r.fulfill({ json: { jobs, checked: new Date().toISOString() } }));
  const click = name => page.getByRole("button", { name, exact: true }).click();
  const status = value => page.locator('.model-state[data-state="' + value + '"]').waitFor({timeout:60000});
  await page.goto(url + "#profile");
  const chooser = page.waitForEvent("filechooser");
  await click("Upload résumé");
  await (await chooser).setFiles({ name: "example.txt", mimeType: "text/plain", buffer: Buffer.from(body) });
  await click("Save on this device");
  await page.getByRole("heading",{ name: "Asha Mehta" }).waitFor();
  await click("Profile graph");
  await click("List");
  await click("SQL");
  const graph = page.locator(".relationship");
  const reading = page.locator(".graph-reading");
  assert.match(await reading.innerText(), /Willow Rail/);
  assert.match(await reading.innerText(), /Rounds/);
  assert.doesNotMatch(await reading.innerText(), /Atlas/);
  assert.doesNotMatch(await graph.innerText(), /Coordinator|Garden|Health|Transit/);
  await status("ready");
  if (process.env.GRAPH_SHOT) await page.screenshot({ path: process.env.GRAPH_SHOT, fullPage: true });
  await click("My matches");
  const first = await page.locator(".listing").first().innerText();
  console.log("Highest ranked job", first.split("\n").slice(0, 3));
  assert.doesNotMatch(first, /Garden/);
  await click("Tools");
  await click("Documents");
  for (const [name, earlier, later] of [["Transit","Atlas","Rounds"], ["Health","Rounds","Atlas"]]) {
    await page.getByRole("combobox",{ name: "Target job" }).click();
    await page.getByRole("option",{ name: "Coordinator · " + name }).click();
    await click("Résumé");
    await status("ready");
    const area = page.locator('.writer [name="text"]');
    const text = await area.inputValue();
    assert.ok(text.includes(earlier) && text.indexOf(earlier) < text.indexOf(later), text);
    assert.ok(text.includes(marker) && text.includes("First aid"));
    assert.doesNotMatch(text, /physician|dispatch|organic/);
    console.log("PASS", name, earlier, "first in résumé");
    await page.getByRole("button",{name:"Edit draft",exact:true}).click();
    await area.fill("My reviewed " + name);
    await click("Save document");
  }
  jobs = [];
  await page.goto(url + "#graph");
  await page.reload();
  await click("List");
  await click("SQL");
  await status("ready");
  assert.match(await reading.innerText(), /Willow Rail/);
  assert.match(await reading.innerText(), /Rounds/);
  await click("Tools");
  await click("Documents");
  await page.locator("button").filter({hasText: "Health"}).first().click();
  assert.equal(await page.locator('.writer [name="text"]').inputValue(), "My reviewed Health");
  assert.deepEqual(errors, []);
  console.log("PASS real model, local-only requests, graph without jobs, saved draft after reload");
} finally {
  await browser?.close();
  await server?.close();
}
