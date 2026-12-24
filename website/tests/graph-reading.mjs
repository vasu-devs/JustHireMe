// Test the graph with long entries, repeated skills and no job feed.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

import { profile } from "./graph-fixture.mjs";
const shots = process.env.GRAPH_DIR;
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
  const page = await browser.newPage({ viewport: { width: 1360, height: 940 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.log(error.message); });
  await page.route("**/api/openings", route => route.fulfill({json:{checked:new Date().toISOString(),jobs:[]}}));
  const click = name => page.getByRole("button", {name,exact:true}).click();
  await page.goto(url + "#profile");
  await page.getByRole("button",{name:"Upload résumé",exact:true}).waitFor();
  await page.locator('input[type=file]').setInputFiles({ name:"example.json", mimeType:"application/json",buffer:Buffer.from(JSON.stringify(profile)) });
  await click("Save on this device");
  await click("My profile");
  await click("Profile graph");
  await click("List");
  await page.locator(".relationship").waitFor();
  await page.evaluate(() => document.fonts.ready);
  const shot = async (width, name) => {
    await page.setViewportSize({width,height:width > 750 ? 940 : 844});
    if (shots) await page.screenshot({path:resolve(shots,name + width + ".png")});
    const clipped = await page.locator(".relationship *").evaluateAll(els => els.filter(el => el.clientWidth && el.scrollWidth > el.clientWidth+1).map(el => el.className));
    console.log(width, "clipped elements", clipped.length);
    assert.deepEqual(clipped, []);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
  };
  await click("SQL");
  const reading = page.locator(".graph-reading");
  assert.equal(await reading.getByRole("listitem").count(),3);
  assert.match(await reading.innerText(), /evening rush/);
  assert.match(await reading.innerText(), /last-minute shift changes/);
  await shot(1360,"graph");
  await shot(390,"graph");
  await click("Show examples for Python");
  assert.match(await reading.innerText(), /Weather archive/);
  assert.doesNotMatch(await reading.innerText(), /Product analyst/);
  await click("Choose a skill");
  await page.getByRole("searchbox",{name:"Find a skill"}).fill("interaction");
  await page.keyboard.press("Enter");
  await reading.getByText("Where did you use Interaction design?").waitFor();
  await shot(320,"unlinked");
  await click("Choose a skill");
  await click("All entries");
  assert.equal(await reading.getByRole("listitem").count(),11);
  assert.match(await reading.innerText(), /readers who use keyboards and screen readers/);
  assert.match(await reading.innerText(), /City fellowship/);
  await shot(320,"all");
  await shot(820,"all");
  await shot(1360,"all");
  await page.getByRole("searchbox",{name:"Find a skill"}).fill("postgre");
  await click("PostgreSQL");
  assert.match(await reading.innerText(), /Weather archive/);
  assert.doesNotMatch(await reading.innerText(), /Hospital staffing planner/);
  await click("Edit profile");
  await page.getByRole("dialog").waitFor();
  await click("Close");
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server?.close();
}
