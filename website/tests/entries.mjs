import test from "node:test";
import assert from "node:assert/strict";
import { hasDates, hasRange, headingParts, readEntries, readRange, saysAction, takeDates, tidyHeading, writeEntries, yearsOf } from "../src/jobs/entries.js";

const shape = (text, kind) => readEntries(text, kind).map(({ heading, points }) => [heading, ...points]);

test("points stay with the job above them, with or without bullets and blank lines", () => {
  const jobs = [["Account Executive · Northwind · Jan 2021 - Present", "Closed 42 deals", "Managed 60 accounts"], ["Sales Representative, Contoso | 2018 – 2020", "Exceeded quota by 20%"]];
  assert.deepEqual(shape("Account Executive\nNorthwind\nJan 2021 - Present\n- Closed 42 deals\n- Managed 60 accounts\nSales Representative, Contoso | 2018 – 2020\n• Exceeded quota by 20%"), jobs);
  assert.deepEqual(shape("Account Executive · Northwind · Jan 2021 - Present\n\n• Closed 42 deals\n\n• Managed 60 accounts\n\nSales Representative, Contoso | 2018 – 2020\nExceeded quota by 20%"), jobs);
});
test("dates that come before the employer still end the heading", () => {
  assert.deepEqual(shape("Engineer\n2020 – 2022\nAcme, Pune\n• Built X"), [["Engineer · Acme, Pune · 2020 – 2022", "Built X"]]);
});
test("entries saved by earlier versions keep their meaning", () => {
  assert.deepEqual(shape("Intern — Managed events.\nEngineer — Acme — 2020 — 2022 — Built the billing service"),
    [["Intern", "Managed events."], ["Engineer · Acme · 2020 – 2022", "Built the billing service"]]);
  assert.deepEqual(shape("Designed prototypes in Figma.\nReported budgets in Excel.", "projects"), [["", "Designed prototypes in Figma."], ["", "Reported budgets in Excel."]]);
});
test("a job title is not an achievement, and a tool list is not a job", () => {
  for (const text of ["Lead Engineer, Pixel Agency", "Support engineer", "Embedded Systems Engineer", "Applied Scientist", "Need for Speed", "Design of experiments"]) assert.equal(saysAction(text), false, text);
  for (const text of ["Lead a team of five", "Prepare monthly accounts", "Rebuilt the checkout", "Successfully migrated 30 sites", "I teach maths"]) assert.equal(saysAction(text), true, text);
  assert.deepEqual(shape("Engineer · Acme · 2020 – 2022\n• Built X\nTech stack: React, Go\nAnalyst · Beta · 2018 – 2020"),
    [["Engineer · Acme · 2020 – 2022", "Built X", "Tech stack: React, Go"], ["Analyst · Beta · 2018 – 2020"]]);
});
test("education joins its own lines and keeps two degrees apart", () => {
  assert.deepEqual(shape("B.Tech Computer Science\nIndian Institute of\nTechnology\n2016 – 2020\nClass XII\nDPS Pune\n2016", "education"),
    [["B.Tech Computer Science · Indian Institute of Technology · 2016 – 2020"], ["Class XII · DPS Pune · 2016"]]);
});
test("writing and reading entries agree, and a full section drops whole entries", () => {
  const entries = [{ heading:"Engineer · Acme · 2020 – 2022", points:["Built X", "Ran Y"] }, { heading:"", points:["Organised a meetup"] }, { heading:"Analyst", points:[] }];
  const { text, dropped } = writeEntries(entries);
  assert.equal(dropped, 0);
  assert.deepEqual(readEntries(text), entries);
  const short = writeEntries(entries, 60);
  assert.equal(short.dropped, 2);
  assert.deepEqual(readEntries(short.text), entries.slice(0, 1));
});
test("overlapping jobs count once and internships only when there is nothing else", () => {
  const now = new Date("2026-12-24");
  assert.equal(yearsOf(["Engineer · Mar 2022 – Present", "Engineer · 2019 – 2022", "Intern · 2018 – 2019"], now), 8);
  assert.equal(yearsOf(["Intern · May 2025 – July 2025"], now), 0.5);
  assert.equal(yearsOf(["Engineer · 01/2020 – 12/2021", "Consultant · Jun 2020 – Jan 2021"], now), 2);
  assert.ok(readRange("Sept '21 to date", now).current);
});
test("short years and multilingual dates survive the year digit check", () => {
  for (const [text, dates] of [["'18 - '20", "2018 – 2020"], ["07/23 – 08/24", "Jul 2023 – Aug 2024"],
    ["Depuis février 2020", "Feb 2020 – Present"], ["März 2020 – heute", "Mar 2020 – Present"]]) {
    assert.ok(hasRange(text));
    assert.equal(takeDates(text).dates, dates);
  }
  assert.ok(hasDates("Expected Sep ’28"));
  assert.equal(takeDates("Expected Sep ’28").dates, "Sep 2028");
  for (const text of ["January – Present", "1–2 years", "Built a team"]) {
    assert.equal(hasDates(text), false);
    assert.equal(takeDates(text).rest, text);
  }
});
test("a year written once counts for both months, and 'expected' belongs to the date", () => {
  assert.equal(takeDates("Jun – Aug 2024").dates, "Jun 2024 – Aug 2024");
  assert.equal(takeDates("Nov - Feb 2024").dates, "Nov 2023 – Feb 2024");
  assert.equal(yearsOf(["Engineer · Tallyfern · Jan – Dec 2024"]), 1);
  for (const [text, dates] of [["2023 - 2027 (expected)", "2023 – 2027"], ["Expected May 2027", "May 2027"], ["Expected graduation: May 2027", "May 2027"]]) assert.deepEqual([takeDates(text).dates, takeDates(text).rest.trim()], [dates, ""], text);
  assert.equal(tidyHeading("Star of the Quarter (Jul-Sep 2025), Tallyfern"), "Star of the Quarter (Jul-Sep 2025), Tallyfern");
});
test("a heading splits into what, where and when", () => {
  assert.deepEqual(headingParts("Engineer (Contract, UK), Tallyfern"), { title:"Engineer (Contract, UK)", detail:"Tallyfern", dates:"" });
  assert.deepEqual(headingParts("Senior Engineer · Acme, Pune · Mar 2022 – Present"), { title:"Senior Engineer", detail:"Acme, Pune", dates:"Mar 2022 – Present" });
  assert.deepEqual(headingParts("Engineer at Stripe (2019 to 2021)"), { title:"Engineer", detail:"Stripe", dates:"2019 – 2021" });
  assert.deepEqual(headingParts("Bookshop checkout"), { title:"Bookshop checkout", detail:"", dates:"" });
});

test("a long project name above its bullets stays with them", () => {
  const text = "A library map for readers who use keyboards and screen readers\n• Tested accessibility with ten readers\n\nCommunity garden\n• Organised planting sessions";
  assert.deepEqual(readEntries(text, "projects"), [
    { heading:"A library map for readers who use keyboards and screen readers", points:["Tested accessibility with ten readers"] },
    { heading:"Community garden", points:["Organised planting sessions"] }]);
});
