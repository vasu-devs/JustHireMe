// Put every rendered file through the site's own upload code in a real browser and keep exactly what came out.
//   node run.mjs FOLDER RAW.json [--base http://127.0.0.1:5217] [--engine chromium|firefox|webkit] [--only TEXT]
// FOLDER holds the files and manifest.json from render.py. The date is fixed, so "Present" always means the same month.
import { readFile, writeFile } from "node:fs/promises";
import * as playwright from "playwright";

const [folder, target] = process.argv.slice(2), option = (name, value) => process.argv.includes("--" + name) ? process.argv[process.argv.indexOf("--" + name) + 1] : value;
const base = option("base", "http://127.0.0.1:5217"), engine = option("engine", "chromium"), only = option("only", "");
export const today = new Date("2026-12-26T10:00:00Z");

const cases = JSON.parse(await readFile(folder + "/manifest.json", "utf8")).filter(item => (item.person + "__" + item.template).includes(only));
const browser = await playwright[engine].launch(engine === "webkit" && process.env.WEBKIT_PATH ? { executablePath:process.env.WEBKIT_PATH } : {});
async function open() {
  const page = await browser.newPage();
  await page.clock.setFixedTime(today);
  await page.route("**/__file/*", async route => route.fulfill({ body:await readFile(folder + "/" + decodeURIComponent(route.request().url().split("/__file/")[1])), contentType:"application/octet-stream" }));
  await page.goto(base + "/vercel.json");
  return page;
}
const read = async (page, item) => page.evaluate(async ({ file }) => {
  const [resume, entries, compose, fit] = await Promise.all(["resume", "entries", "compose", "fit"].map(name => import("/src/jobs/" + name + ".js")));
  const bytes = await (await fetch("/__file/" + encodeURIComponent(file))).arrayBuffer(), started = performance.now();
  try {
    const { original, ...profile } = await resume.readFile(new File([bytes], file)), took = performance.now() - started;
    // What the rest of the site understands from the saved text, through its own readers.
    const understood = Object.fromEntries(["experience", "projects", "education", "certificates", "awards"].map(kind => [kind, entries.readEntries(profile[kind], kind).map(({ heading, points }) => {
      const range = entries.readRange(heading), parts = entries.headingParts(heading);
      return { heading, points, title:parts.title, dates:parts.dates, employer:kind === "experience" ? compose.employerOf(heading) : "", range:range && { from:range.from, to:range.to, current:range.current } };
    })]));
    const skills = (profile.skills || "").split(/,\s*/).filter(Boolean).map(name => ({ name, known:fit.detectedSkills(name).length === 1 }));
    return { profile, understood, skills, took };
  } catch (error) { return { error:error.message, took:performance.now() - started }; }
}, item);
// The first import can make the dev server reload the page once.
{ const page = await open(); await page.evaluate(() => Promise.all(["resume", "pdf", "docx", "compose", "fit"].map(name => import("/src/jobs/" + name + ".js")))).catch(() => {}); await page.waitForTimeout(1500); await page.close(); }
const results = [], queue = [...cases];
await Promise.all(Array.from({ length:3 }, async () => {
  const page = await open();
  for (let item; item = queue.shift();) results.push({ ...item, ...await read(page, item) });
}));
await browser.close();
results.sort((a, b) => (a.file < b.file ? -1 : 1));
await writeFile(target, JSON.stringify(results));
const times = results.map(item => item.took).sort((a, b) => a - b);
console.log(results.length + " files read in " + engine + ", " + results.filter(item => item.error).length + " refused, middle " + Math.round(times[times.length >> 1]) + " ms, slowest " + Math.round(times.at(-1)) + " ms");
