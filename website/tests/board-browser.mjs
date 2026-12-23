import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

const remote = process.argv[2];
const shots = process.env.BOARD_SHOTS;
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
  const errors = [];
  for (const width of [1440,390,320,820,1024,2024]) {
    const phone = width < 761;
    const page = await browser.newPage({ viewport: { width, height: phone ? 844 : width === 2024 ? 1128 : 940 }, hasTouch: phone });
    page.setDefaultTimeout(10000);
    page.on("pageerror", e => { errors.push(e.message); console.log(e.message); });
    page.on("request", r => {
      if (r.url().startsWith("http") && new URL(r.url()).origin !== new URL(url).origin) errors.push(r.url());
    });
    if (!remote && process.env.BOARD_FEED) await page.route("**/api/openings", r => r.fulfill({path:process.env.BOARD_FEED, contentType:"application/json"}));
    const button = name => page.getByRole("button",{name,exact:true});
    const shot = async name => {
      await page.evaluate(() => document.fonts.ready);
      if (shots) await page.screenshot({path:resolve(shots, name+width+".png")});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
    };
    await page.goto(url);
    const first = page.locator(".listing").first();
    await first.waitFor();
    await page.waitForFunction(() => [...document.images].every(img => img.complete && img.naturalWidth));
    await shot("find");
    const dialog = page.getByRole("dialog");
    await button("Filters").click();
    const bounds = await dialog.boundingBox();
    await page.mouse.click(bounds.x + 12, bounds.y + 12);
    assert.ok(await dialog.isVisible(), "Clicking dialog padding must keep it open");
    if (phone) await page.touchscreen.tap(2, 2);
    else await page.mouse.click(2, 2);
    await dialog.waitFor({state:"hidden"});
    assert.equal(await page.locator(".paper").count(),0);
    if (width >= 1440) assert.ok(await page.locator(".listing").evaluateAll(rows =>
      rows[0].getBoundingClientRect().top === rows[2].getBoundingClientRect().top));
    if (phone) await first.tap();
    else await first.click();
    assert.ok(await first.isHidden());
    await page.locator(".collapse-job").click();
    await first.waitFor();
    await first.click();
    await page.locator(".paper").waitFor();
    if (phone) await shot("role");
    console.log(width, await page.locator(".paper h2").innerText());
    assert.equal(await page.locator(".paper").evaluate(element => element.scrollWidth <= element.clientWidth),true);
    assert.equal(await page.locator(".facts,.terms").filter({hasText:"Not listed"}).count(),0);
    if (width === 1440 || width === 390) {
      const title = await page.locator(".paper h2").innerText();
      const original = await page.locator(".posting").innerText();
      for (const name of ["Responsibilities", "Qualifications"]) {
        if (!await button(name).count()) continue;
        await button(name).click();
        const focused = await page.locator(".posting").innerText();
        assert(focused && focused.length < original.length && original.includes(focused));
        await shot(name);
        await button("Full description").click();
        assert.equal(await page.locator(".posting").innerText(),original);
        console.log(width, name, "and back");
      }
      await button("Save job").click();
      await button("Remove from saved").waitFor();
      await button("Compare").click();
      await page.getByRole("dialog").waitFor();
      await page.keyboard.press("Escape");
      await button("Next job").click();
      await page.waitForFunction(old => document.querySelector(".paper h2").innerText !== old,title);
      await button("Previous job").click();
      await button("Remove from saved").waitFor();
      await button("← Back to list").click();
      await button("Saved").click();
      await page.locator(".listing strong").filter({hasText:title}).first().waitFor();
      await page.reload();
      await page.locator(".listing strong").filter({hasText:title}).first().waitFor();
      await button("Find jobs").click();
      await page.getByRole("combobox",{name:"Workplace"}).click();
      await page.getByRole("option",{name:"Remote",exact:true}).click();
      await page.getByRole("heading",{name:"Remote jobs",exact:true}).waitFor();
      await page.locator(".spread[aria-busy=false] .terms").first().filter({hasText:"Remote"}).waitFor();
      await shot("remote");
      await button("Clear all").click();
      await page.getByRole("searchbox",{name:"Search jobs"}).fill("NonexistentTestOpening123");
      await button("Clear filters").click();
      await first.waitFor();
      await button("Refresh").click();
      await first.waitFor();
      console.log(width, "save, compare, next, previous, reload, filter, reset, refresh");
    }
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server?.close();
}
