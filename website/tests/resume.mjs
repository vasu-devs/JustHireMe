import test from "node:test";
import assert from "node:assert/strict";
import { readFile as read } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { pageLines } from "../src/jobs/pageLines.js";
import { exportEntries, profileFromText, readFile, readSkills } from "../src/jobs/resume.js";
import { headingParts, readEntries } from "../src/jobs/entries.js";
import { compose, employerOf, plainTitle } from "../src/jobs/compose.js";
import { buildIndex, profileGraph } from "../src/jobs/fit.js";

const file = name => new URL("resumes/" + name, import.meta.url);
const text = async name => profileFromText(await read(file(name + ".txt"), "utf8"));
const titles = profile => readEntries(profile.experience).map(entry => [headingParts(entry.heading).title, entry.points.length]);
async function pdf(name) {
  const doc = await getDocument({ data:new Uint8Array(await read(file(name + ".pdf"))), verbosity:0 }).promise;
  const page = await doc.getPage(1), links = (await page.getAnnotations()).map(item => item.url).filter(Boolean);
  const lines = pageLines((await page.getTextContent()).items, page.view[2], true);
  await doc.loadingTask.destroy();
  return profileFromText(lines.join("\n"), { links, joined:true });
}

test("a developer résumé keeps every job, date and point, and leaves private facts behind", async () => {
  const p = await text("developer");
  assert.equal(p.full_name, "Riya Sharma");
  assert.equal(p.region, "Bengaluru, India");
  assert.equal(p.portfolio, "https://riya.example.dev");
  assert.equal(p.years, "6");
  assert.deepEqual(titles(p), [["Senior Frontend Engineer", 4], ["Frontend Engineer", 2], ["Software Engineering Intern", 1]]);
  assert.match(p.experience, /removing three charting libraries\./);
  assert.match(p.projects, /github\.com\/riyasharma\/transit/);
  for (const skill of ["AWS", "S3", "Express", "Hindi"]) assert.ok(p.skills.split(", ").includes(skill), skill);
  assert.doesNotMatch(JSON.stringify(p), /Rakesh|1997|declare|Languages known/);
  assert.equal(p.dropped, 0);
});
test("résumés outside software read just as well", async () => {
  const nurse = await text("nurse"), accountant = await text("accountant"), sales = await text("sales");
  assert.deepEqual([nurse.full_name, nurse.goal, nurse.phone, nurse.region, nurse.years], ["Maria Lopez", "Staff Nurse", "(312) 555-0148", "Chicago, IL", "8"]);
  assert.deepEqual(titles(nurse).map(([, points]) => points), [2, 2]);
  assert.deepEqual([accountant.goal, accountant.region, accountant.years], ["Management Accountant", "Leeds, UK", "9"]);
  assert.equal(accountant.skills, "Xero, Sage 50, Excel, VAT returns, Forecasting");
  assert.equal(readEntries(accountant.education, "education").length, 2);
  // "Key achievements" names a job's points once and a section of its own later.
  assert.equal(sales.full_name, "James O'Brien");
  assert.match(sales.experience, /Jan 2021 – Present\n• Closed 42 deals/);
  assert.equal(sales.awards, "President's Club 2023");
  assert.match(sales.experience, /Shamrock Boxing Club, 2019 – Present · Volunteer/);
});
test("design-tool exports with spaced letters and lone bullets are readable", async () => {
  const p = await text("canva");
  assert.deepEqual([p.full_name, p.goal, p.region, p.phone], ["Aisha Khan", "Marketing Manager", "Dubai, UAE", "+971 50 123 4567"]);
  assert.deepEqual(titles(p), [["Marketing Manager", 2], ["Marketing Executive", 1]]);
});
test("students and small agencies: labelled projects, internships and present-tense duties", async () => {
  const student = await text("student"), lead = await text("lead");
  assert.match(student.projects, /^Rainfall forecast\n• Predicted monthly rainfall/);
  assert.deepEqual([student.goal, student.years, student.region], ["Data Intern", "0.5", "Pune, India"]);
  assert.deepEqual(titles(lead), [["Lead Engineer", 2], ["Support Engineer", 1], ["Design Manager", 1]]);
});
test("a PDF joins wrapped lines, keeps right-aligned dates and follows links", async () => {
  const p = await pdf("classic");
  assert.deepEqual(titles(p), [["Senior Frontend Engineer", 3], ["Frontend Engineer", 2]]);
  assert.match(p.experience, /^Senior Frontend Engineer · Northwind Payments, Bengaluru · Mar 2022 – Present\n/);
  assert.match(p.experience, /raising completed payments by 14% in the first quarter after release\./);
  assert.equal(p.portfolio, "https://riya.example.dev/");
});
test("a two-column PDF starts from the name, not the sidebar", async () => {
  const p = await pdf("design");
  assert.deepEqual([p.full_name, p.goal, p.email], ["Aisha Khan", "Marketing Manager", "aisha@example.org"]);
  assert.deepEqual(titles(p), [["Marketing Manager", 2], ["Marketing Executive", 1]]);
  assert.match(p.education, /American University of Sharjah · 2014 – 2018/);
  assert.match(p.skills, /^SEO, Google Ads, Copywriting, Campaign planning, English, Arabic/);
});
test("skill lists lose labels, levels and stars, never the skill", () => {
  // Two groups on one line, and labels set in a column of their own.
  assert.deepEqual(readSkills(["Voice: SIP, faster-whisper Languages: Python, SQL", "INFRA & TESTING \tAWS, Docker", "Python \tDjango, Flask", "Java \tScala", "Microsoft Office: Word, Excel"]),
    ["SIP", "faster-whisper", "Python", "SQL", "AWS", "Docker", "Django", "Flask", "Java", "Scala", "Microsoft Office", "Word", "Excel"]);
  assert.deepEqual(readSkills(["Languages: Python (advanced), Go", "German – B2; Excel: Expert", "AWS (EC2, S3) | CI/CD", "Photoshop ●●●●○", "Proficient in Figma and"]),
    ["Python", "Go", "German", "Excel", "AWS", "EC2", "S3", "CI/CD", "Photoshop", "Figma and"].map(s => s.replace(" and", "")));
});
test("an exported profile reads back unchanged", async () => {
  const before = await text("developer");
  const data = { basics:{ name:before.full_name, label:before.goal, years:before.years }, work:exportEntries(before.experience, "experience"),
    projects:exportEntries(before.projects, "projects"), education:exportEntries(before.education, "education"), skills:before.skills.split(", ").map(name => ({ name })) };
  assert.equal(data.work[0].startDate, "2022-03");
  assert.equal(data.work[0].endDate, undefined);
  const after = await readFile(new File([JSON.stringify(data)], "profile.json"));
  for (const key of ["full_name", "experience", "projects", "education", "skills"]) assert.equal(after[key], before[key], key);
});
test("a long career drops whole old entries and says so", () => {
  const jobs = Array.from({ length:40 }, (_, i) => `Engineer, Company ${i}\nJan ${1986 + i} - Dec ${1986 + i}\n- ${"Built a system that did useful work for people. ".repeat(6)}`);
  const p = profileFromText("Asha Rao\nEngineer\nExperience\n" + jobs.join("\n"));
  assert.ok(p.dropped > 0 && p.experience.length <= 8000);
  assert.ok(readEntries(p.experience).every(entry => entry.heading && entry.points[0].endsWith(".")));
});

test("messages quote achievements with the right employer, never a heading", async () => {
  const profile = await text("developer"), graph = profileGraph(profile);
  const job = { title:"Senior Frontend Engineer (Remote - India)", company:"Example", location:"India", description:"Build and improve the checkout in React and TypeScript.\nExperience with Docker." };
  const [role] = buildIndex([job])(profile, graph);
  const letter = compose(profile, role, "Cover letter", graph), message = compose(profile, role, "X DM", graph);
  assert.match(letter, /for the Senior Frontend Engineer position at Example\. I’m a frontend engineer with 6\+ years/);
  assert.match(letter, /At Northwind Payments, I led the rebuild of the checkout/);
  assert.match(letter, /My skills also include Docker, which your posting mentions/);
  assert.doesNotMatch(letter, /Senior Frontend Engineer · |Mar 2022|Tech stack/);
  assert.ok(Array.from(message).length <= 280);
  const resume = compose(profile, role, "Résumé", graph);
  for (const place of ["Northwind Payments, Bengaluru · Mar 2022 – Present", "Contoso Logistics · Jul 2019 – Feb 2022", "Fabrikam · Jan 2019 – Jun 2019"]) assert.ok(resume.includes(place), place);
  assert.ok(resume.indexOf("Tech stack") > resume.indexOf("Mentored"));
});
test("an employer is named only when the heading makes it clear", () => {
  assert.equal(employerOf("Engineer · Acme, Pune · 2020 – 2022"), "Acme");
  assert.equal(employerOf("Northwind Traders · Dublin · Account Executive · Jan 2021 – Present"), "Northwind Traders");
  assert.equal(employerOf("Management Accountant, Brightside Homes Ltd · Leeds"), "Brightside Homes Ltd");
  assert.equal(employerOf("Senior Engineer"), "");
  assert.equal(employerOf("Engineer · Remote · 2020 – 2022"), "");
  assert.equal(plainTitle("Account Executive, Mid-Market (Remote, US)"), "Account Executive, Mid-Market");
  assert.equal(plainTitle("Data Engineer (m/f/d) - Hybrid Berlin"), "Data Engineer");
});
