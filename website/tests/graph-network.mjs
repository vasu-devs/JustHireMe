// Exercise the graph with an empty job feed and a synthetic résumé.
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
  await page.goto(url + "#graph");
  await page.getByText(/^An example\./).waitFor();
  await page.locator('[data-node="person"]').filter({hasText:"Mira Shah"}).waitFor();
  if (shots) await page.screenshot({path:resolve(shots,"example.png")});
  await page.locator('[data-node="skill:React"]').click();
  await page.locator(".network-details").getByText("Station finder").waitFor();
  await page.reload();
  await page.getByText(/^An example\./).waitFor();
  await page.getByRole("button",{name:"Upload résumé",exact:true}).waitFor();
  await page.locator('input[type=file]').setInputFiles({ name:"example.json", mimeType:"application/json",buffer:Buffer.from(JSON.stringify(profile)) });
  await click("Save on this device");
  await click("My profile");
  await click("Profile graph");
  const scene = page.locator(".network-stage");
  const node = name => scene.getByRole("button", {name,exact:true});
  const details = page.locator(".network-details");
  const search = page.getByRole("searchbox",{name:"Find a node"});
  const shot = async name => {
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    if (shots) await page.screenshot({path:resolve(shots,name+".png")});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),page.viewportSize().width);
    console.log(name,await scene.locator("text").count(),"labels");
  };
  await node("SQL").waitFor();
  assert.equal(await page.getByText(/^An example\./).count(), 0);
  assert.equal(await scene.locator('[data-node]').count(),24);
  await shot("desktop");
  const theme = await page.locator(".network").evaluate(panel => {
    const resolved = (element, property) => getComputedStyle(element)[property];
    return {
      paper: resolved(panel, "backgroundColor"),
      label: resolved(panel.querySelector("text"), "fill"),
      ink: resolved(document.body, "color"),
    };
  });
  assert.notEqual(theme.paper,theme.ink);
  assert.equal(theme.label,theme.ink);
  const coords = () => node("SQL").locator("circle").first().evaluate(el => [el.cx.baseVal.value,el.cy.baseVal.value]);
  const initial = await coords();
  await click("Zoom in");
  assert.notDeepEqual(await coords(),initial);
  await click("Fit graph");
  assert.deepEqual(await coords(),initial);
  const box = await scene.boundingBox();
  await page.mouse.move(box.x+14,box.y+14);
  await page.mouse.down();
  await page.mouse.move(box.x+70,box.y+65,{steps:4});
  await page.mouse.up();
  assert.ok(Math.abs((await coords())[0]-initial[0]-56)<1);
  await click("Fit graph");
  await click("Project");
  assert.equal(await scene.locator('[data-node^="projects"]').count(),0);
  await click("Project");
  await click("Expand graph");
  await page.getByRole("button",{name:"Exit expanded view"}).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Expand graph"}).waitFor();
  await page.mouse.move(1,1);
  await node("SQL").click();
  await details.waitFor();
  await shot("selected");
  assert.match(await details.innerText(),/Willow Rail/);
  assert.match(await details.innerText(),/staffing planner/);
  await click("Focus on connections");
  await shot("focus");
  assert.equal(await scene.locator("g[role=button]").count(),5);
  await details.getByRole("button",{name:/Hospital staffing planner/}).click();
  assert.match(await details.innerText(),/Python/);
  await click("Show full graph");
  await click("Close details");
  const dot = node("SQL").locator("circle").first();
  // Closing the details widens the graph on the next frame. Take hold of the dot once it's still.
  await dot.evaluate(el => new Promise(done => {
    let last = "", same = 0;
    (function look() {
      const {x,y} = el.getBoundingClientRect(), now = x + "," + y;
      same = now === last ? same + 1 : 0;
      last = now;
      if (same > 4) done(); else requestAnimationFrame(look);
    })();
  }));
  const origin = await dot.boundingBox();
  await page.mouse.move(origin.x+origin.width/2,origin.y+origin.height/2);
  await page.mouse.down();
  await page.mouse.move(origin.x-76,origin.y-40,{steps:8});
  // The dot follows the pointer on the next frame.
  await page.waitForFunction(([dot, x]) => dot.cx.baseVal.value < x, [await dot.elementHandle(), initial[0]-45], {timeout:1000});
  await page.mouse.up();
  assert.equal(await details.count(),0);
  await page.reload();
  await node("SQL").waitFor();
  await page.setViewportSize({width:390,height:844});
  await shot("phone");
  await search.fill("community garden");
  await page.keyboard.press("Enter");
  await details.waitFor();
  await shot("phoneSelected");
  assert.match(await details.innerText(),/volunteers/);
  await click("Close details");
  await page.setViewportSize({width:320,height:700});
  await shot("narrow");
  assert.ok(await scene.locator("text").count() >= 9);
  await click("List");
  await page.locator(".relationship").waitFor();
  await click("Graph");
  await search.fill("sql");
  await page.locator(".network-results button").first().click();
  await details.getByRole("heading",{name:"SQL", exact:true}).waitFor();
  await click("Close details");
  await page.setViewportSize({width:820,height:850});
  await shot("tablet");
  assert.deepEqual(errors,[]);
  console.log("PASS guest example, personal graph, zoom, pan, fit, filters, expand, drag, focus, search, list, phone and desktop");
} finally {
  await browser?.close();
  await server?.close();
}
