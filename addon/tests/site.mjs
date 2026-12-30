// The whole way round in the built site: a résumé, a match, Apply, what the form is missing, the finished form, and back to My jobs.
// SITE is a built copy of the website, RESUME a résumé for an invented person, and the rest as in journey.mjs.
// The AI is a stand-in with fixed replies, so nothing leaves this computer. WRITER may name a command that answers for real:
// it gets the request on its input and prints the reply.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { forms, rig, settled, strip } from "./rig.mjs";
const { SITE, RESUME, FORMS, QUESTIONS, CONFIRMATION, PLAYWRIGHT, SHOTS, WRITER, PORT = "5391", WIDTH = 1300, HEIGHT = 900 } = process.env, home = `http://127.0.0.1:${PORT}/`;
const web = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", PORT, "--strictPort"], { cwd:SITE, stdio:"ignore" });
const shot = (tab, name) => SHOTS && tab.screenshot({ path:`${SHOTS}/${name}.png` });
const quote = "Cut booking time by 35%";
// One good draft, one with a number that isn't on the résumé, and a "No" that nothing proves.
function canned(source) {
  const answers = [...source.matchAll(/^(\d+)\. \((write|choose|choose several|short)\) (.*)$/gm)].map(([, n, how, label]) => how === "write" ?
    { n:+n, answer:/Figma/.test(label) ? "At Northlight Health I redesigned booking for 1,200 clinics in Figma and cut booking time by 35%. At Papertrail I prototyped whiteboard tools, so FigJam is close to work I already know." : "I led 40 designers at Northlight Health." } : { n:+n, answer:"No", quote });
  return JSON.stringify({ answers });
}
async function start(page) {
  page.context().setDefaultTimeout(20000);
  await page.goto(home);
  await page.getByRole("button", { name:"Add your résumé" }).waitFor();
  await page.waitForTimeout(1200);
  await page.locator("input[type=file]").first().setInputFiles({ name:"Mira CV final (2).pdf", mimeType:"application/pdf", buffer:readFileSync(RESUME) });
  await page.getByRole("button", { name:"Save & see matches" }).click();
  await page.getByRole("button", { name:/ at / }).nth(4).waitFor();
  await page.waitForTimeout(3500);
}
// The Apply button on a job's card, whichever job it is.
async function apply(page, name, company, search) {
  await page.keyboard.press("Escape");
  if (search) {
    await page.getByRole("button", { name:"All jobs" }).first().click();
    await page.getByRole("searchbox", { name:"Search jobs" }).fill(search);
    await page.waitForTimeout(1500);
  }
  const card = page.getByRole("button", { name }).first();
  await card.scrollIntoViewIfNeeded();
  await card.click();
  await page.waitForTimeout(900);
  const link = page.getByRole("link", { name:new RegExp("^Apply(?: at " + company + ")?$") }).last();
  await link.hover();
  return link;
}
const look = at => r.worker.evaluate(async at => { const tabs = await chrome.tabs.query({}); await chrome.tabs.update(tabs.sort((a, b) => a.index - b.index)[at].id, { active:true }); }, at);
const kept = page => page.evaluate(() => new Promise(done => { indexedDB.open("justhireme.webtest").onsuccess = ({ target }) => { target.result.transaction("notebook").objectStore("notebook").get("answers").onsuccess = event => done(event.target.result || {}); }; }));
let r, plain, failed = 0;
const step = async (name, work) => { if (failed) return; try { await work(); console.log("ok  ", name); } catch (error) { failed++; await shot((plain || r).page, "site-failed-" + failed); console.log("FAIL", name, "\n    ", error.message.split("\n").slice(0, 10).join("\n     ")); } };
try {
  for (let go = 0; go < 120 && !await fetch(home).then(() => true, () => false); go++) await new Promise(done => setTimeout(done, 150));
  assert.ok(await fetch(home).then(({ ok }) => ok, () => false), "the site didn't start. Two runs at once can stop each other");
  r = await rig({ playwright:PLAYWRIGHT, site:home, confirmation:CONFIRMATION, width:+WIDTH, height:+HEIGHT });
  const all = forms(FORMS, QUESTIONS), requests = [];
  for (const job of all) { r.learn(job.har); r.publish(job); }
  r.log.writer = async (route, headers) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status:204, headers });
    const { messages } = route.request().postDataJSON();
    requests.push(messages[1].content);
    const content = WRITER ? execFileSync(WRITER, { input:messages.map(one => one.content).join("\n\n"), encoding:"utf8", timeout:55000, shell:true }) : (await new Promise(done => setTimeout(done, 900)), canned(messages[1].content));
    return route.fulfill({ json:{ choices:[{ message:{ content }, finish_reason:"stop" }] }, headers });
  };
  const sponsored = [];
  await r.context.route("**/api/assist", async route => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json:{ enabled:true } });
    const body = request.postDataJSON();
    sponsored.push(body);
    await new Promise(done => setTimeout(done, 400));
    return route.fulfill({ json:{ text:canned(body.source) } });
  });
  const { page } = r, sheet = page.locator("dialog.apply-sheet"), ask = label => sheet.locator(".ask", { hasText:label });
  let form;
  await step("with no key, answers can be typed and passed to Greenhouse without sharing a résumé or calling AI", async () => {
    await start(page);
    const link = await apply(page, /Product Designer, FigJam at Figma/, "Figma", "FigJam");
    assert.match(await link.getAttribute("title"), /^Finishes Figma’s form with you, then opens it\. You press submit\.$/);
    await link.click();
    await sheet.getByRole("heading", { name:/before Figma’s form/ }).waitFor();
    await sheet.getByRole("link", { name:"Open the form myself" }).waitFor();
    await sheet.getByRole("button", { name:"Review with JustHireMe" }).waitFor();
    const attach = sheet.getByRole("checkbox", { name:"Attach my original résumé" });
    assert.equal(await attach.isChecked(), false);
    const own = "I want to work on collaborative design tools.";
    await ask("Why do you want").locator("textarea").fill(own);
    await shot(page, "sheet-1-no-key");
    assert.equal(page.context().pages().length, 1);
    const [manual] = await Promise.all([page.context().waitForEvent("page"), sheet.getByRole("button", { name:"Open and fill form" }).click()]);
    await settled(manual);
    assert.equal(await manual.inputValue("#email"), "mira@example.com");
    assert.equal(await manual.inputValue("#question_20936612004"), own);
    assert.deepEqual([requests.length, sponsored.length, r.log.uploads, r.log.sent.length], [0, 0, 0, 0]);
    await manual.close();
  });
  await step("the hosted request is editable, needs its own click and never overwrites a correction", async () => {
    await (await apply(page, /Product Designer, FigJam at Figma/, "Figma", "FigJam")).click();
    await sheet.getByRole("button", { name:"Review with JustHireMe" }).click();
    const preview = sheet.getByLabel("Text to send");
    assert.doesNotMatch(await preview.inputValue(), /Mira|Solberg|mira@example.com|202 555 0143|authorized to work/);
    const text = (await preview.inputValue()).replaceAll("Northlight Health", "a healthcare company");
    await preview.fill(text);
    assert.equal(await sheet.getByRole("button", { name:"Open and fill form" }).isDisabled(), true);
    await shot(page, "sheet-sponsored-review");
    assert.equal(sponsored.length, 0);
    await sheet.getByRole("button", { name:"Send to JustHireMe" }).click();
    const field = ask("Why do you want").locator("textarea");
    await field.fill("My own answer while waiting.");
    await sheet.getByText(/No usable drafts came back/).waitFor();
    assert.deepEqual(sponsored, [{ kind:"Application answers", source:text }]);
    assert.equal(await field.inputValue(), "My own answer while waiting.");
    assert.equal(page.context().pages().length, 1);
    assert.equal(r.log.uploads, 0);
    await sheet.getByRole("button", { name:"Close" }).click();
    await page.getByRole("button", { name:"Discard changes" }).click();
  });
  await step("optional personal providers work alongside sponsored drafts", async () => {
    await (await apply(page, /Product Designer, FigJam at Figma/, "Figma", "FigJam")).click();
    await sheet.getByText("Use my own AI provider (optional)", { exact:true }).click();
    await sheet.getByRole("button", { name:"Use my API key" }).click();
    await sheet.getByRole("combobox", { name:"Provider" }).click();
    await page.getByRole("option", { name:"OpenRouter" }).click();
    await sheet.getByLabel("API key").fill("not-a-real-key-for-tests");
    await sheet.getByRole("button", { name:"Use in this tab" }).click();
    await sheet.getByRole("heading", { name:/before Figma’s form/ }).waitFor();
    await ask("Are you authorized to work in the country for which you applied?").waitFor();
    await page.waitForTimeout(400);
    await shot(page, "sheet-2-asks");
    console.log("      ", (await sheet.getByRole("heading").innerText()), "|", await sheet.locator("form > p").first().innerText(), "|", (await sheet.locator(".ask > label").allInnerTexts()).join(" / "));
    assert.equal(requests.length, 0, "asked the AI before they agreed");
  });
  await step("the AI is asked only after they agree, and never sees who they are", async () => {
    await sheet.getByRole("button", { name:"Review with OpenRouter" }).click();
    assert.equal(requests.length, 0);
    await sheet.getByRole("button", { name:"Send to OpenRouter" }).click();
    await page.waitForTimeout(350);
    await shot(page, "sheet-3-drafting");
    await sheet.locator("[data-draft] textarea").waitFor({ timeout:60000 });
    assert.equal(requests.length, 1);
    for (const secret of ["Mira", "Solberg", "mira@example.com", "202 555 0143", "authorized to work"]) assert.ok(!requests[0].includes(secret), "sent: " + secret);
    await ask("authorized to work").getByRole("button", { name:"Yes" }).click();
    await ask("Have you ever worked for Figma").getByRole("button", { name:"No" }).click();
    await sheet.getByRole("button", { name:/^Prefer not to say/ }).click();
    await page.waitForTimeout(300);
    await shot(page, "sheet-4-ready");
    assert.equal(sponsored.length, 1);
    assert.equal(r.log.uploads, 0);
    await sheet.getByRole("checkbox", { name:"Attach my original résumé" }).check();
    assert.equal(r.log.uploads, 0);
  });
  await step("the form opens finished, with the résumé under their own name", async () => {
    [form] = await Promise.all([page.context().waitForEvent("page"), sheet.getByRole("button", { name:"Open and fill form" }).click()]);
    await settled(form);
    await form.waitForTimeout(500);
    const blank = await form.evaluate(() => [...document.querySelectorAll("form [data-jhm=yours]")].map(box => box.innerText));
    assert.deepEqual(blank, []);
    assert.equal(await form.inputValue("#email"), "mira@example.com");
    assert.equal(await form.locator(".file-upload__filename").first().innerText(), "Mira-Solberg-Resume.pdf");
    assert.match(await strip(form), /Everything’s filled in\. \| Read the orange ones, then press submit\./);
    await shot(form, "form-1");
    if (SHOTS) await form.screenshot({ path:SHOTS + "/form-1-whole.png", fullPage:true });
    assert.equal(await form.locator(".helper-text--error").count(), 0);
  });
  await step("coming back early records nothing and asks nothing", async () => {
    await look(0);
    await page.waitForTimeout(1000);
    assert.equal(await page.getByText("Did you send it").count(), 0);
    assert.equal(await page.getByRole("button", { name:"My jobs" }).first().innerText(), "My jobs");
    await look(1);
    await form.waitForTimeout(300);
  });
  await step("their own press sends it, and only then is it in My jobs under Applied", async () => {
    assert.equal(r.log.sent.length, 0);
    await form.getByLabel("From where do you intend to work?").fill("Evanston, IL");
    await form.click("button[type=submit]");
    await form.waitForURL(/confirmation/);
    await form.waitForTimeout(700);
    assert.equal(r.log.sent.length, 1);
    const [wide, high] = await form.evaluate(() => [innerWidth, innerHeight]);
    await shot(form, "form-2-confirmed");
    await form.mouse.click(wide - 80, high - 55);
    await page.getByText("They confirmed it. It’s in My jobs, under Applied.").waitFor();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(900);
    await shot(page, "site-back");
    const answers = await kept(page);
    assert.equal(answers.town?.value, "Evanston, IL", "what they changed on the form is what's kept");
    assert.equal(answers.employer, undefined);
    assert.equal(answers["permit:authorized:US"]?.value, "Yes");
    assert.ok(!Object.values(answers).some(({ value }) => /FigJam/.test(value)), "an answer written for one employer was kept");
    assert.deepEqual((await r.worker.evaluate(() => chrome.storage.local.get("confirmed"))).confirmed, []);
  });
  await step("the next form asks for less, but always needs fresh permission to draft and upload", async () => {
    await (await apply(page, /^Art Director - Stories at Mercury/, "Mercury", "Art Director Mercury")).click();
    await sheet.getByRole("heading", { name:/before Mercury’s form/ }).waitFor();
    await sheet.getByRole("button", { name:"Review with OpenRouter" }).click();
    assert.equal(await sheet.getByRole("checkbox", { name:"Attach my original résumé" }).isChecked(), false);
    assert.deepEqual([requests.length, sponsored.length], [1, 1]);
    await sheet.getByRole("button", { name:"Send to OpenRouter" }).click();
    await sheet.locator("[data-draft] textarea").first().waitFor({ timeout:60000 });
    assert.equal(requests.length, 2);
    await page.waitForTimeout(300);
    const labels = await sheet.locator(".ask > label").allInnerTexts();
    console.log("      ", labels.join(" / "));
    assert.ok(!labels.some(label => /intend to work|Gender/.test(label)), "asked again");
    if (!WRITER) assert.match(await sheet.innerText(), /your résumé doesn’t mention 40\./);
    assert.equal(await sheet.getByRole("button", { name:"Open and fill form" }).count(), 1);
    await shot(page, "sheet-5-second");
    await sheet.getByText(/answers kept from before/).click();
    await page.waitForTimeout(300);
    await sheet.getByRole("button", { name:"Forget: From where do you intend to work?" }).scrollIntoViewIfNeeded();
    await shot(page, "sheet-6-kept");
    await sheet.getByRole("button", { name:"Forget: From where do you intend to work?" }).click();
    await page.waitForTimeout(300);
    assert.equal((await kept(page)).town, undefined);
    await sheet.getByRole("button", { name:"Close" }).first().click();
    if (await page.getByText("Discard changes?").count()) await page.getByRole("button", { name:/discard/i }).last().click();
  });
  await step("a job that has closed says so", async () => {
    r.log.closed = true;
    await (await apply(page, /^Art Director - Stories at Mercury/, "Mercury")).click();
    await sheet.getByText("Mercury isn’t showing a form for this job").waitFor();
    await page.waitForTimeout(400);
    await shot(page, "sheet-7-closed");
    r.log.closed = false;
    await sheet.getByRole("button", { name:"Close" }).click();
  });
  await step("without the add-on, Apply opens the job's page and asks afterwards, as before", async () => {
    plain = await rig({ playwright:PLAYWRIGHT, site:home, bare:true, width:1300, height:900 });
    const alone = plain.page, asked = [];
    await start(alone);
    alone.context().on("request", request => asked.push(request.url()));
    const link = await apply(alone, /Product Designer, FigJam at Figma/, "Figma", "FigJam");
    assert.match(await link.getAttribute("title"), /Nothing is sent automatically\.$/);
    const [posting] = await Promise.all([alone.context().waitForEvent("page"), link.click()]);
    await alone.waitForTimeout(1200);
    await posting.close();
    await alone.getByText("Did you send it to Figma?").waitFor();
    assert.ok(asked.some(url => /greenhouse\.io\/figma\/jobs\/6282422004/.test(url)), asked.slice(-5).join());
  });
} finally { await r?.close(); await plain?.close(); web.kill(); }
process.exit(failed ? 1 : 0);
