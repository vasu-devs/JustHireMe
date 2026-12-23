import { offlineAsset, modelAsset, feedAsset } from "./model-assets.mjs";
// Run with node tests/storage-browser.mjs [https://justhireme.ai/webtest].
// No accounts, real résumés or employer submissions. Use a fresh browser directory.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

const marker = "JhmPrivate927";
const resume = Buffer.from(JSON.stringify({
  basics: { name: marker, label: "Frontend Engineer", years: "4", email: marker + "@example.org" },
  skills: [{ name: "React" }], projects: [{ name: marker + " built a React and TypeScript map." }],
  extras: { unreviewed: marker + " original only" },
}, null, 2));
const dir = await mkdtemp(join(tmpdir(), "jhm-storage-"));
const remote = process.argv[2];
let server, context, page, url;
const requests = [], errors = [];
const button = (name, tab = page) => tab.getByRole("button", { name, exact: true });
const click = name => button(name).click();
const fill = (label, value) => page.getByLabel(label, { exact: true }).fill(value);
const tool = async name => { await click("Tools"); await click(name); };
const profile = (tab = page) => tab.getByRole("heading", { name: marker, exact: true }).waitFor();
const readBoard = () => page.evaluate(async () => {
  const open = indexedDB.open("justhireme.webtest");
  return new Promise((done, fail) => {
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction("notebook").objectStore("notebook").get("local");
      read.onsuccess = () => done(read.result && { personal: !!read.result.personal, original: !!read.result.original,
        saved: read.result.saved.size, searches: read.result.searches.size, documents: read.result.documents?.size });
      read.onerror = () => fail(read.error);
      db.close();
    };
  });
});

async function launch(mode = "normal") {
  await context?.close();
  context = await chromium.launchPersistentContext(dir, { headless: true });
  context.setDefaultTimeout(16000);
  context.on("request", r => {
    if (r.url().startsWith("blob:")) return;
    const u = new URL(r.url());
    requests.push(u.pathname);
    if (r.method() !== "GET" || u.origin !== new URL(url).origin ||
        JSON.stringify([r.url(), r.headers(), r.postData()]).includes(marker)) errors.push("unexpected request " + u.pathname);
    if (["fetch", "xhr"].includes(r.resourceType()) && !offlineAsset(r, url) && !modelAsset(r, url) &&
        !feedAsset(r, url)) errors.push("unexpected data GET " + u.pathname);
  });
  context.on("weberror", e => errors.push(e.error().message));
  if (mode === "blocked") await context.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", { get() { throw new Error("storage denied"); } });
  });
  if (mode === "worker") await context.addInitScript(() => {
    window.Worker = class { constructor() { throw new Error("worker unavailable"); } };
  });
  if (mode === "outage") await context.route("**/api/openings", route => route.fulfill({ status: 503 }));
  else if (!remote) await context.route("**/api/openings", route => route.fulfill({ json: {
    checked: new Date().toISOString(), jobs: [{ title: "Frontend Engineer", id: "ashby:local", company: "Example",
      location: "India", workplace: "Remote", commitment: "Full-time", posted: new Date(Date.now()-86400000).toISOString(),
      description: "Join us to develop React applications in TypeScript.",
      url: "https://jobs.ashbyhq.com/example/50fb2790-5cf3-4025-9d52-2f31b112fbc1" }],
  }}));
  page = context.pages()[0];
  page.on("websocket", socket => {
    // The local Vite client opens its own development socket.
    if (remote || new URL(socket.url()).host !== new URL(url).host) errors.push("unexpected websocket");
  });
  await page.goto(url);
  if (mode === "outage") await page.getByText("Couldn’t reach the employer boards.").waitFor();
  else await page.locator(".listing").first().waitFor();
}

async function checkSavedWork() {
  await click("Saved");
  await page.locator(".listing").first().waitFor();
  assert.equal(await page.locator(".listing").count(), 1);
  await click("Pipeline");
  await page.locator(".record").filter({ hasText: marker }).click();
  assert.equal(await page.getByLabel("Follow-up date").inputValue(), "2030-12-21");
  assert.equal(await page.getByLabel("Notes").inputValue(), marker + " note");
  await click("Close");
  await tool("Documents");
  await page.locator(".doc-line .plain").click();
  assert.equal(await page.locator('.writer [name="text"]').inputValue(), marker + " cover letter");
  await click("Close");
  await click("Find jobs");
  await click("Saved searches");
  await page.locator(".saved-search").filter({ hasText: marker }).waitFor();
  await click("Close");
}

try {
  if (!remote) {
    server = await createServer({ root: resolve(import.meta.dirname, ".."), envFile: false,
      optimizeDeps: { entries: ["webtest/index.html"], include: ["onnxruntime-web/wasm", "@huggingface/tokenizers"] }, server: { host: "127.0.0.1", port: 5282, strictPort: true, hmr: false } });
    await server.listen();
    console.log("Temporary server", process.pid, new Date().toISOString(), server.resolvedUrls.local[0]);
  }
  url = remote || server.resolvedUrls.local[0] + "webtest/";
  await launch();
  await click("Save job");
  await button("Remove from saved").waitFor();
  await click("More job actions");
  await click("Track job");
  await fill("Notes", marker + " note");
  await fill("Follow-up date", "2030-12-21");
  await click("Save to pipeline");
  await page.getByText("Pipeline updated.").waitFor();
  await tool("Documents");
  await click("Cover letter");
  await page.getByRole("button",{name:"Edit draft",exact:true}).click();
  await fill("Document text", marker + " cover letter");
  await click("Save document");
  await page.getByText("Document saved.").waitFor();
  await click("Find jobs");
  await fill("Search jobs", marker);
  await click("Save search");
  await page.getByText("Search saved.").waitFor();
  await launch();
  await checkSavedWork();
  await click("My profile");
  await button("Delete local data").waitFor();
  assert.deepEqual(await readBoard(), { personal: false, original: false, documents: 1, searches: 1, saved: 1 });
  console.log("PASS guest restart, bookmark, follow-up, notes, document and search");

  const file = { name: marker + ".json", mimeType: "application/json", buffer: resume };
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByText("Review imported profile").waitFor();
  assert.equal((await readBoard()).original, false);
  await click("Save on this device");
  await button("My matches").waitFor();
  await click("My profile");
  await profile();
  await click("Edit profile");
  await fill("Introduction", marker + " edit");
  await click("Save on this device");
  await button("My matches").waitFor();
  await launch();
  await page.locator(".match-count").first().waitFor();
  await click("My profile");
  await profile();
  await page.getByText(marker + " edit", { exact: true }).waitFor();
  const download = page.waitForEvent("download");
  await click("Download original résumé");
  assert.deepEqual(await readFile(await (await download).path()), resume);
  await checkSavedWork();
  await tool("Activity");
  await page.locator(".event-line").filter({ hasText: "Saved profile" }).first().waitFor();
  console.log("PASS one import, edit, restart, matching, history and exact original file recovery");

  await launch("outage");
  await checkSavedWork();
  await click("My profile");
  await profile();
  console.log("PASS saved data during simulated feed outage");
  await launch("worker");
  await page.locator(".match-count").first().waitFor();
  await click("My profile");
  await profile();
  console.log("PASS on-device fallback when workers are blocked");
  const second = await context.newPage();
  await second.goto(url + "#profile");
  await profile(second);
  await button("Edit profile", second).click();
  await second.getByLabel("Full name").fill(marker + " stale");
  await page.bringToFront();
  await click("Edit profile");
  await page.locator('textarea[name="introduction"]').fill(marker + " latest");
  await click("Save on this device");
  await button("My matches").waitFor();
  await second.bringToFront();
  await button("Save on this device", second).click();
  await second.getByText(/changed in another tab/).waitFor();
  await page.bringToFront();
  await tool("Settings");
  await click("Delete local data");
  await click("Delete from this browser");
  await button("Create my profile").waitFor();
  await button("Create my profile", second).waitFor();
  assert.equal(await second.locator("dialog[open]").count(), 0);
  assert.equal(await readBoard(), undefined);
  await launch();
  await click("Saved");
  await page.getByText("Save a job to keep it here.").waitFor();
  await click("My profile");
  await button("Create my profile").waitFor();
  assert.equal(await readBoard(), undefined);
  console.log("PASS two-tab edit conflict, erase propagation and empty restart");

  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByRole("checkbox", { name: /Keep the complete/ }).uncheck();
  await click("Save on this device");
  await button("My matches").waitFor();
  assert.equal((await readBoard()).original, false);
  await click("My profile");
  await click("Edit profile");
  await fill("Full name", marker + " failed");
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(...args) {
      const request = put.apply(this, args);
      this.transaction.abort();
      return request;
    };
  });
  await click("Save on this device");
  await page.getByText(/Check available space/).waitFor();
  assert.equal(await page.getByLabel("Full name").inputValue(), marker + " failed");
  await page.reload();
  await profile();
  console.log("PASS original opt-out and aborted write preserves the last good profile");
  await launch("blocked");
  await page.getByText(/Browser storage is unavailable/).waitFor();
  await click("Save job");
  await page.getByText(/Couldn’t save changes/).waitFor();
  assert.equal(await button("Remove from saved").count(), 0);
  console.log("PASS storage denial reported without false save");
  assert.deepEqual(errors, []);
  assert.ok(requests.includes("/api/openings"));
  console.log("PASS network and script checks", requests.length, "requests,", requests.filter(x => x === "/api/openings").length, "feed GETs");
} catch (error) {
  if (page && !page.isClosed()) console.error(page.url(), errors, (await page.locator("body").innerText()).slice(-630));
  throw error;
} finally {
  await context?.close();
  await server?.close();
  await rm(dir, { recursive: true, force: true });
}
