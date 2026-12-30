// Fills every saved form in FORMS once, completely, and writes down what went where. Submits nothing.
// The rules give what they can for the invented person in RESUME. Every other question gets the first answer the form allows, so that each
// field on the page is tried. ONLY_RULES=1 leaves those blank instead. SITE is the website folder.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { file, forms, rig, settled } from "./rig.mjs";
const { FORMS, QUESTIONS, SITE, RESUME, OUT, PLAYWRIGHT, ONLY_RULES, ONLY, PART = "0/1" } = process.env, [part, parts] = PART.split("/").map(Number);
const [{ planForm }, { profileFromText }, { countriesOf }] = await Promise.all(["form", "resume", "addon"].map(name => import(SITE + "/src/jobs/" + name + ".js")));
mkdirSync(OUT, { recursive:true });
const all = forms(FORMS, QUESTIONS).filter((job, i) => ONLY ? ONLY.split(",").includes(job.source) : i % parts === part), r = await rig({ playwright:PLAYWRIGHT });
const profile = profileFromText(readFileSync(RESUME, "utf8")), errors = [], total = { given:0, landed:0, required:0, blank:0 };
const saved = { "allow:personal":{ value:"decline" }, "allow:notices":{ value:"yes" } }, plain = text => String(text).normalize("NFKC").replace(/[‘’]/g, "'").replace(/\s+/g, " ").replace(/[?:.!\s]+$/, "").trim().toLowerCase();
for (const job of all) {
  r.learn(job.har);
  const work = { ...job, countries:countriesOf(job) }, plan = planForm(job.posting, work, profile, saved).map(field => field.answer || field.settle !== "ask" || ONLY_RULES ? field :
    { ...field, tried:true, answer:{ value:field.type === "many" ? field.options.slice(0, 2) : field.options[0] || (/number|years|how many|salary/i.test(field.label) ? "5" : "A stand-in answer"), check:field.draft } });
  const began = Date.now(), coming = r.context.waitForEvent("page");
  await r.apply({ job, file, fields:plan.map(({ id, label, key, answer }) => ({ id, label, key, value:answer?.value, check:!!answer?.check })) });
  const tab = await coming;
  tab.on("pageerror", error => errors.push(job.source + ": " + error.message.slice(0, 160)));
  await settled(tab).catch(error => errors.push(job.source + " did not settle: " + error.message.split("\n")[0]));
  const spent = (Date.now() - began) / 1000;
  await tab.waitForTimeout(300);
  const seen = await tab.evaluate(() => {
    const tidy = text => (text || "").replace(/\s+/g, " ").trim(), out = [];
    for (const box of document.querySelectorAll("form .select__container, form .input-wrapper, form .file-upload, form fieldset:not(.phone-input), form .checkbox:not(fieldset *)")) {
      if (box.parentElement.closest(".file-upload, .iti__country-container")) continue;
      const input = box.querySelector("input:not([type=search]), textarea"), title = tidy(box.querySelector("label, legend, .upload-label")?.textContent) + (input?.disabled ? " (off)" : ""), ticks = box.matches("fieldset, .checkbox");
      out.push({ id:box.matches("fieldset") && box.id || input?.id || box.querySelector(".upload-label")?.id.replace("upload-label-", ""), label:title, required:/\*$/.test(title),
        value:ticks ? [...box.querySelectorAll(":checked")].map(one => tidy(one.labels[0]?.innerText)) : [...box.querySelectorAll(".select__single-value, .file-upload__filename, .select__multi-value__label")].map(node => tidy(node.innerText)).join(", ") || input?.value || "", mark:box.dataset.jhm || "" });
    }
    return out;
  });
  const missed = [];
  for (const { id, label, answer, tried } of plan) {
    if (!answer) continue;
    const field = seen.find(one => one.id === id), want = [].concat(answer.value), got = field && [].concat(field.value).join(", ");
    total.given++;
    const landed = field && (id === "country" || id === "phone" && got.replace(/\D/g, "") === want[0].replace(/\D/g, "") || /^school--/.test(id) && /Illinois at Chicago/.test(got) || want.every(one => one === "yes" && field.value.length ? true : plain(got).includes(plain(one).split(",")[0].slice(0, 80))));
    if (landed) total.landed++; else missed.push(`${id} ${label.slice(0, 50)}: wanted "${String(want).slice(0, 50)}", ${field ? `shows "${got.slice(0, 50)}"` : "isn't on the page"}${tried ? " (stand-in)" : ""}`);
  }
  const blank = seen.filter(({ required, value }) => required && !value.length);
  total.required += seen.filter(({ required }) => required).length; total.blank += blank.length;
  writeFileSync(`${OUT}/${job.source}.json`, JSON.stringify({ job:{ source:job.source, company:job.company, title:job.title, location:job.location, countries:work.countries }, plan, seen }, null, 1));
  await tab.screenshot({ path:`${OUT}/${job.source}.png`, fullPage:true });
  console.log(job.source.padEnd(17), spent + "s", "fields", seen.length, "errors", await tab.locator(".helper-text--error").count(), "| blank:", blank.map(({ label }) => label.slice(0, 40)).join("; ") || "none", ...missed.map(line => "\n    MISSED " + line));
  await tab.close();
}
console.log(PART, JSON.stringify(total), "uploads", r.log.uploads, "sent", r.log.sent.length, "refused", [...r.log.refused].join(", "), "page errors", errors);
await r.close();
