// Print a list of [html, pdf] with Chrome, the way "Save as PDF" and most online builders do.
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
const jobs = JSON.parse(await readFile(process.argv[2], "utf8")), browser = await chromium.launch(), page = await browser.newPage();
for (const [html, pdf] of jobs) {
  await page.goto("file://" + html);
  await page.pdf({ path:pdf, printBackground:true, preferCSSPageSize:true });
}
await browser.close();
