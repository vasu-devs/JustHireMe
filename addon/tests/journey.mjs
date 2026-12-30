// The add-on by itself, on saved copies of real forms: what it does with the answers it's handed, and everything it must not do.
// FORMS and QUESTIONS are as in rig.mjs, and CONFIRMATION is a saved confirmation page. The site's half is in site.mjs.
import assert from "node:assert/strict";
import { file, forms, rig, settled, strip } from "./rig.mjs";
const { FORMS, QUESTIONS, PLAYWRIGHT, CONFIRMATION, SHOTS } = process.env, all = forms(FORMS, QUESTIONS), form = source => all.find(job => job.source === source);
const r = await rig({ playwright:PLAYWRIGHT, confirmation:CONFIRMATION, width:1300, height:1000 });
const ask = message => r.page.evaluate(([id, message]) => chrome.runtime.sendMessage(id, message), [r.id, message]);
const marks = (tab, mark) => tab.locator(mark ? `[data-jhm=${mark}]` : "[data-jhm]").count();
const shot = (tab, name) => SHOTS && tab.screenshot({ path:`${SHOTS}/${name}.png` });
const basics = [["first_name", "Mira"], ["last_name", "Solberg"], ["email", "mira@example.com"], ["phone", "+1 202 555 0143"], ["country", "United States"], ["candidate-location", "Chicago, Illinois, United States"]].map(([id, value]) => ({ id, value, label:id }));
// The page's own name for a question, found by its words.
const named = (source, words, value, more) => { const question = form(source).posting.questions.find(({ label }) => label.includes(words)); assert.ok(question, words); return { id:question.fields[0].name, label:question.label, key:"asked:" + words, value, ...more }; };
const affirm = () => [...basics, named("affirm", "LinkedIn Profile", "https://www.linkedin.com/in/mira-solberg-example"), named("affirm", "Preferred Name", "Mira", { check:true }), named("affirm", "Do you require immigration sponsorship", "No"), named("affirm", "at any point in the future", "No"),
  named("affirm", "Which U.S. State", "Illinois", { check:true }), named("affirm", "How did you first learn", "Other", { check:true }), named("affirm", "previously been employed at Affirm", "I have not previously been employed at Affirm"), named("affirm", "Pronouns", "")];
async function open(source, fields, more = {}) {
  const job = form(source), coming = r.context.waitForEvent("page");
  r.learn(job.har);
  await ask({ type:"apply", job, fields, file, ...more });
  return coming;
}
const choose = async (tab, label, name) => { await tab.locator(".select__container", { hasText:label }).first().locator(".select__control").click(); await tab.locator("[role=option]:not(.iti__country)", name && { hasText:name }).first().click(); };
const steps = {
  async "a form someone opens themselves is left alone"() {
    const tab = await r.context.newPage();
    r.learn(form("affirm").har);
    await tab.goto(form("affirm").form);
    await tab.waitForTimeout(1500);
    assert.deepEqual([await marks(tab), await tab.inputValue("#first_name"), await strip(tab), r.log.uploads], [0, "", "", 0]);
    await tab.close();
  },
  async "it fills what it's given, says what's left, and sends nothing by itself"() {
    const tab = await open("affirm", affirm());
    await settled(tab);
    await tab.waitForTimeout(500);
    assert.ok(Math.abs(await tab.evaluate(() => document.querySelector(".application--header").getBoundingClientRect().top) - 24) < 3, "opens at the form");
    assert.match(await strip(tab), /^\d+ filled, 1 for you\. \| Your résumé is uploaded to Greenhouse\..* \| Next one$/);
    assert.equal(await marks(tab, "yours"), 1);
    await tab.waitForTimeout(1200);
    await tab.click("button[type=submit]");
    await tab.waitForTimeout(500);
    assert.equal(r.log.sent.length, 0, "pressed too early");
    assert.deepEqual((await ask({ type:"news" })).confirmed, []);
    await choose(tab, "Pronouns", "They/them");
    await tab.getByLabel("Preferred Name").fill("Mi");
    await tab.waitForTimeout(300);
    assert.match(await strip(tab), /^Everything’s filled in\. \| /);
    await shot(tab, "all-answered");
    await tab.locator("#last_name").press("Enter");
    await tab.waitForURL(/confirmation/);
    await tab.waitForTimeout(700);
    assert.equal(r.log.sent.length, 1);
    const { job_application:sent } = JSON.parse(r.log.sent[0].body), text = JSON.stringify(sent);
    assert.equal([sent.first_name, sent.last_name, sent.email].join(" "), "Mira Solberg mira@example.com");
    assert.match(sent.phone, /202.?555.?0143/);
    assert.match(sent.resume_url, /amazonaws/);
    assert.equal(sent.resume_url_filename, "Mira-Solberg-Resume.pdf");
    assert.ok(text.includes("https://www.linkedin.com/in/mira-solberg-example"));
    // Affirm's own numbers for its two sponsorship questions, both answered "No", and for Illinois.
    assert.deepEqual(["35409488003", "35409489003"].map(id => sent.answers_attributes[id].boolean_value), [0, 0]);
    assert.equal(sent.answers_attributes["35409490003"].answer_selected_options_attributes[0].question_option_id, "173441202003");
    assert.match(await strip(tab), /^Affirm confirmed it, so it’s marked as applied\. \| Your answers are kept for the next form\. \| Back to my jobs$/);
    await shot(tab, "confirmed");
    // What goes back is only what they wrote, changed, or stood by.
    const { confirmed } = await ask({ type:"news" }), said = Object.fromEntries(confirmed[0].fields.map(({ key, value }) => [key.slice(6), value]));
    assert.equal(confirmed[0].job.id, form("affirm").id);
    assert.deepEqual([said["Preferred Name"], said["Which U.S. State"]], ["Mi", "Illinois"]);
    assert.match(said.Pronouns, /They/);
    assert.ok(!("LinkedIn Profile" in said));
    await ask({ type:"noted", ids:[form("affirm").id] });
    assert.deepEqual((await ask({ type:"news" })).confirmed, []);
    // On to the employer's other openings: nothing there is about this job.
    for (const end of ["", "&error=true"]) {
      await tab.goto("https://job-boards.greenhouse.io/embed/job_board?for=affirm" + end);
      await tab.waitForTimeout(500);
      assert.equal(await strip(tab), "");
    }
    await tab.close();
  },
  async "an answer the page doesn't offer is left for them"() {
    const tab = await open("affirm", [...basics.filter(({ id }) => id !== "candidate-location"), named("affirm", "Which U.S. State", "Atlantis"), named("affirm", "How did you first learn", "O"), { id:"nowhere", value:"x" }]);
    await settled(tab);
    assert.equal(await tab.locator(".select__single-value", { hasText:/Atlantis|Other|Ohio/ }).count(), 0);
    assert.equal(await tab.locator(".select__menu").count(), 0, "a list was left open");
    await tab.close();
  },
  async "a city with a namesake goes to the right one, or to nobody"() {
    const city = async value => { const tab = await open("figma", [{ id:"candidate-location", value }]); await settled(tab); const shown = await tab.locator(".select__container", { hasText:"Location (City)" }).first().locator(".select__single-value").allInnerTexts(); await tab.close(); return shown.join(); };
    assert.match(await city("Boston, Massachusetts, United States"), /Massachusetts/);
    assert.match(await city("Lisbon, Portugal"), /Portugal/);
    assert.equal(await city("Boston"), "");
    assert.equal(await city("Atlantis, Greece"), "");
  },
  async "another job's confirmation in the same tab doesn't mark this one"() {
    const tab = await open("affirm", affirm());
    await settled(tab);
    await tab.click("button[type=submit]");
    await tab.waitForTimeout(300);
    await tab.goto("https://job-boards.greenhouse.io/embed/job_app/confirmation?for=affirm&token=1");
    await tab.waitForTimeout(800);
    assert.equal(await strip(tab), "");
    assert.deepEqual((await ask({ type:"news" })).confirmed, []);
    await tab.close();
  },
  async "a job that has closed is said to be closed"() {
    r.log.closed = true;
    const tab = await open("figma", basics);
    await tab.waitForTimeout(400);
    await tab.waitForURL(/job_board/);
    await tab.waitForTimeout(500);
    r.log.closed = false;
    assert.match(await strip(tab), /^Figma isn’t showing a form for this job\. \| It may have closed\. Nothing was filled in or sent\. \| Open the job’s page$/);
    await tab.close();
  },
  async "a résumé that's too big, missing, or refused is said out loud"() {
    const big = await open("figma", basics, { file:{ ...file, data:"A".repeat(10 * 1024 * 1024) } });
    await settled(big);
    assert.match(await strip(big), /Your résumé is over 7 MB, so it isn’t attached\. Please add it here/);
    await big.close();
    const none = await open("figma", basics, { file:undefined });
    await settled(none);
    assert.match(await strip(none), /Your résumé isn’t attached\. Please add it here/);
    await none.close();
  },
  async "it fills while they look at another tab"() {
    const tab = await open("figma", [...basics, named("figma", "Are you authorized to work", "Yes")]);
    await r.worker.evaluate(async () => { const tabs = await chrome.tabs.query({}); await chrome.tabs.update(tabs.sort((a, b) => a.index - b.index)[0].id, { active:true }); });
    await settled(tab);
    assert.equal(await tab.evaluate(() => document.hasFocus()), false);
    assert.equal(await tab.locator(".select__container", { hasText:"Are you authorized to work" }).first().locator(".select__single-value").innerText(), "Yes");
    await tab.close();
  },
  async "the add-on refuses anything that isn't a Greenhouse job, and answers that make no sense"() {
    for (const id of ["lever:x:1", "greenhouse:../evil:1", "greenhouse:a:1?x", 5, null]) assert.deepEqual(await ask({ type:"apply", job:{ id, url:"https://evil.example" }, fields:[] }), { ok:false });
    assert.equal(r.context.pages().length, 1);
    const tab = await open("figma", [null, 5, { id:{}, value:"x" }, { id:"email", value:{ a:1 } }, { id:"first_name", value:["Mira"] }]);
    await settled(tab);
    assert.deepEqual([await tab.inputValue("#email"), await tab.inputValue("#first_name")], ["", ""]);
    await tab.close();
  },
};
let failed = 0;
for (const [name, step] of Object.entries(steps)) {
  try { await step(); console.log("ok  ", name); }
  catch (error) { failed++; console.log("FAIL", name, "\n    ", error.message.split("\n").slice(0, 12).join("\n     ")); for (const tab of r.context.pages().slice(1)) { console.log("     strip:", await strip(tab).catch(() => "?")); await shot(tab, "failed-" + failed); await tab.close(); } }
}
console.log("sent", r.log.sent.length, "uploads", r.log.uploads);
await r.close();
process.exit(failed ? 1 : 0);
