import { offlineAsset, modelAsset, feedAsset } from "./model-assets.mjs";
// node tests/resume-browser.mjs [https://justhireme.ai/webtest]
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import { zipSync, strToU8 } from "fflate";

const remote = process.argv[2];
const dir = await mkdtemp(join(tmpdir(), "jhm-resume-test-"));
const lines = ["Isha Menon", "Frontend Engineer", "JhmLocal482@example.org", "Professional Summary",
  "I build accessible web applications for public libraries.", "Technical Skills", "React, TypeScript, JavaScript, CSS",
  "Work Experience", "Built a JhmLocal482 map for city buses with React and TypeScript.", "Education", "Bachelor of Science"];
const errors = [], requests = [];
let server, context, page, url;
const button = name => page.getByRole("button", { name, exact: true });
const click = name => button(name).click();
const upload = async (label, file) => {
  const chooser = page.waitForEvent("filechooser");
  await click(label);
  await (await chooser).setFiles(file);
};
async function open(width) {
  await context?.close();
  context = await chromium.launchPersistentContext(dir, { headless: true, viewport: { width, height: 860 } });
  context.setDefaultTimeout(15000);
  context.on("weberror", e => errors.push(e.error().message));
  context.on("request", r => {
    if (r.url().startsWith("blob:")) return;
    const u = new URL(r.url());
    if (!offlineAsset(r, url)) requests.push(u.pathname);
    if (u.origin !== new URL(url).origin || r.method() !== "GET" || /Isha|JhmLocal482/i.test(JSON.stringify([r.url(), r.headers(), r.postData()]))) {
      errors.push("Unexpected request " + u.pathname);
    }
    if (["fetch", "xhr"].includes(r.resourceType()) && !offlineAsset(r, url) && !modelAsset(r, url) && !feedAsset(r, url)) errors.push(u.pathname);
  });
  if (!remote) await context.route("**/api/openings", route => route.fulfill({ json: {
    checked: new Date().toISOString(), jobs: [{ title: "Frontend Engineer", id: "ashby:local", company: "Example",
      location: "India", workplace: "Remote", commitment: "Full-time", posted: new Date(Date.now()-86400000).toISOString(),
      description: "Join us to build React applications in TypeScript.",
      url: "https://jobs.ashbyhq.com/example/50fb2790-5cf3-4025-9d52-2f31b112fbc1" }],
  }}));
  page = context.pages()[0];
  page.on("console", m => { if (m.type() === "error") console.log(m.text().slice(0, 200)); });
  await page.goto(url);
  await page.locator(".listing").first().waitFor();
}

try {
  if (!remote) {
    server = await createServer({ root: resolve(import.meta.dirname, ".."), envFile: false,
      optimizeDeps: { entries: ["webtest/index.html"], include: ["onnxruntime-web/wasm", "@huggingface/tokenizers", "pdfjs-dist/legacy/build/pdf.mjs", "fflate"] }, server: { host: "127.0.0.1", port: 5283, strictPort: true, hmr: false } });
    await server.listen();
    console.log("Temporary server", process.pid, new Date().toISOString(), server.resolvedUrls.local[0]);
  }
  url = remote || server.resolvedUrls.local[0] + "webtest/";
  await open(1440);
  const blank = await context.newPage();
  const scan = await blank.pdf();
  await blank.setContent(lines.map(line => "<p>" + line + "</p>").join(""));
  const files = { pdf: await blank.pdf(), docx: Buffer.from(zipSync({
    "word/document.xml": strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      lines.map(line => "<w:p><w:r><w:t>" + line + "</w:t></w:r></w:p>").join("") + "</w:body></w:document>"),
  })), txt: Buffer.from(lines.join("\n")) };
  await blank.close();
  for (const [format, width] of [["pdf", 1440], ["docx", 390], ["txt", 320]]) {
    if (process.env.RESUME_FIXTURES && format !== "txt") files[format] = await readFile(join(process.env.RESUME_FIXTURES, "sample." + format));
    await page.setViewportSize({ width, height: 860 });
    const choose = format === "pdf" ? "Upload résumé" : "Replace résumé";
    if (format === "pdf") {
      assert.equal(requests.some(path => /pdf\.worker|pdfjs/.test(path)), false);
      await click("Save job");
      await button("Remove from saved").waitFor();
    }
    await upload(choose, { name: "JhmLocal482." + format, mimeType: "application/octet-stream", buffer: files[format] });
    await page.getByText("Check your résumé").waitFor();
    assert.equal(await page.getByLabel("Full name").inputValue(), "Isha Menon");
    assert.equal(await page.getByLabel("Target role").inputValue(), "Frontend Engineer");
    assert.match(await page.locator('[name="skills"]').inputValue(), /React, TypeScript/);
    assert.match(await page.locator('textarea[name="experience"]').inputValue(), /JhmLocal482/);
    assert.doesNotMatch(await page.locator('textarea[name="experience"]').inputValue(), /@|Bachelor/);
    assert.equal(await page.locator("dialog[open]").evaluate(d => d.scrollWidth <= d.clientWidth + 1), true);
    if (process.env.RESUME_SHOTS) await page.screenshot({ path: join(process.env.RESUME_SHOTS, format + ".png") });
    if (format === "pdf") await click("Save & see matches");
    else {
      await click("Save on this device");
      await page.getByText("Profile saved in this browser.", {exact:true}).waitFor();
      await click("My matches");
    }
    await page.locator(".match-count").first().waitFor();
    await open(width);
    await button("My matches").waitFor();
    await click("My profile");
    await page.getByRole("heading", { name: "Isha Menon" }).waitFor();
    await click("Saved");
    await page.locator(".listing").first().waitFor();
    assert.equal(await page.locator(".listing").count(), 1);
    await click("My profile");
    const down = page.waitForEvent("download");
    await click("Download original résumé");
    const result = await down;
    assert.equal(result.suggestedFilename(), "original-resume." + format);
    assert.deepEqual(await readFile(await result.path()), files[format]);
    console.log("PASS", format, width, "file picker, autofill, matching, restart and original bytes");
  }
  await upload("Replace résumé", {name:"scan.pdf", mimeType:"application/pdf", buffer:scan});
  await page.getByText(/No readable text/).waitFor();
  await upload("Choose another file", {name:"invalid.docx", mimeType:"application/octet-stream", buffer: Buffer.from("wrong")});
  await page.getByText(/couldn’t read/).waitFor();
  await click("Close");
  await page.getByRole("heading", { name: "Isha Menon" }).waitFor();
  await click("Delete local data");
  await click("Delete from this browser");
  await button("Upload résumé").waitFor();
  await click("Find jobs");
  await page.locator(".listing").first().waitFor();
  for (const width of [320, 375, 768, 940, 1440]) {
    await page.setViewportSize({width, height:860});
    assert.ok(await page.locator(".bar").evaluate(el => el.scrollWidth <= el.clientWidth + 1), "header overflow at " + width);
  }
  assert.deepEqual(errors, []);
  console.log("PASS empty PDF, broken DOCX, existing data protected, deletion, layout and network", requests.length, "requests");
} catch (err) {
  if (page && !page.isClosed()) console.log(errors, (await page.locator("body").innerText()).slice(-500));
  throw err;
} finally {
  await context?.close();
  await server?.close();
  await rm(dir, { recursive: true, force: true });
}
