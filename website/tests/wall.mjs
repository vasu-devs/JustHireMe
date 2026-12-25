import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { profileGraph } from "../src/jobs/fit.js";
import { profileFromText } from "../src/jobs/resume.js";
import { skillDemand } from "../src/jobs/demand.js";
import { arrange, figureIn, lineBox, nameOf, openSpace, paint, postersOf, typeset, widthOf } from "../src/jobs/wall.js";

const folder = new URL("./resumes/", import.meta.url);
const people = readdirSync(folder).filter(name => name.endsWith(".txt")).map(name => [name, readFileSync(new URL(name, folder), "utf8")]);
const flat = text => text.replace(/[\s·,;()|–—-]+/g, " ").toLowerCase();
// "06/2019" reads as "Jun 2019". The résumé still said it.
const named = text => text.replace(/(?<!\d)(0?[1-9]|1[0-2])\/((?:19|20)\d{2})/g, (all, month, year) => all + " " + "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[month - 1] + " " + year);

test("every poster says what the résumé says, and every line gets one", () => {
  for (const [name, text] of people) {
    const graph = profileGraph(profileFromText(text)), list = postersOf(graph), written = flat(text + " " + named(text));
    assert.ok(list.length > 4, name);
    assert.equal(new Set(list.map(item => item.id)).size, list.length, name + " has no poster twice");
    assert.equal(list.filter(item => item.look === "blank").length, 1, name + " leaves one space");
    for (const item of list.filter(item => item.look !== "blank")) {
      for (const part of [...item.texts || [], item.look === "words" ? item.big : "", item.title || ""].filter(Boolean)) {
        assert.ok(written.includes(flat(part)), name + ": " + part);
      }
      for (const word of flat(item.small + " " + (item.big || "")).split(" ")) assert.ok(written.includes(word), name + ": " + word);
      assert.ok(item.field, name + " knows where to edit " + item.id);
    }
  }
});

test("the wall has no holes or overlaps at either width, and neighbours differ", () => {
  const line = i => ["Cut costs by " + (i + 11) + "%", "Mentored four engineers", "Wrote the incident playbook and trained every new starter on it during their first month", "Answered 40 tickets a day"][i % 4];
  const made = Array.from({ length:32 }, (_, n) => profileGraph({ skills:"Go", goal:"Engineer", introduction:"", projects:"", years:"3",
    experience:Array.from({ length:n + 1 }, (_, i) => i % 5 ? "• " + line(i) : "Engineer · Employer " + i + " · 20" + (10 + i % 10) + " – 20" + (11 + i % 10) + "\n• " + line(i)).join("\n") }));
  for (const graph of [...people.map(([, text]) => profileGraph(profileFromText(text))), ...made]) for (const columns of [12, 6]) {
    const list = postersOf(graph), placed = paint(arrange(list, columns)), cells = new Map();
    assert.deepEqual(placed.map(item => item.id).sort(), list.map(item => item.id).sort());
    for (const item of placed) for (let row = item.row; row < item.row + item.down; row++) for (let at = item.column; at < item.column + item.across; at++) {
      assert.ok(at >= 1 && at <= columns && !cells.has(row + "," + at), "overlap at " + row + "," + at);
      cells.set(row + "," + at, item);
    }
    assert.equal(cells.size, Math.max(...placed.map(item => item.row + item.down - 1)) * columns, list.length + " posters on " + columns + " columns leave a hole");
    for (const [place, item] of cells) {
      const [row, at] = place.split(",").map(Number);
      for (const next of [cells.get(row + 1 + "," + at), cells.get(row + "," + (at + 1))]) if (next && next !== item) assert.notEqual(item.paper, next.paper);
    }
  }
});

test("a figure is a result, never a year, a version or a name", () => {
  const texts = line => figureIn(line)?.texts;
  assert.deepEqual(texts("Raised completed payments by 14%."), ["14%"]);
  assert.deepEqual(texts("Cut the bundle from 1.8 MB to 620 KB."), ["1.8 MB", "620 KB"]);
  assert.deepEqual(texts("Closed 42 deals worth EUR 1.2M in 2024"), ["EUR 1.2M"]);
  assert.deepEqual(texts("Managed a budget of ₹12,00,000"), ["₹12,00,000"]);
  assert.deepEqual(texts("Ran 3x more tests"), ["3x"]);
  for (const line of ["Certified to ISO 27001", "Kept the books in Sage 50", "Joined in 2021", "Moved to Python 3", "Shared a 2:1 honours project", "Worked from 2019 to 2021", "Wrote Level 2 guides",
    "Supported 5–10 people", "Mentored four engineers"]) assert.equal(figureIn(line), null, line);
});

test("a drawing shows the exact number or isn't drawn", () => {
  const art = line => figureIn(line).art;
  assert.deepEqual(art("Caught 60 regressions"), { kind:"tally", count:60 });
  const dots = art("Used by 40,000 drivers a day.");
  assert.equal(dots.count * dots.each, 40000);
  assert.equal(dots.noun, "drivers");
  assert.ok(dots.count <= 400);
  assert.equal(art("Served 48,317 people"), null);
  assert.equal(art("Served 40,000+ people"), null);
  assert.equal(art("Earned $40,000"), null);
  assert.deepEqual(figureIn("Cut reports from two days to 4 hours").values, [172800, 14400]);
  assert.notEqual(figureIn("Went from 40 people to $3 million")?.texts.length, 2);
});

test("jobs lead with the role, certificates with their initials", () => {
  assert.deepEqual(nameOf("Northwind Payments, Bengaluru · Senior Engineer · 2022 – Present", "experience"), { name:"Senior Engineer", rest:"Northwind Payments, Bengaluru, 2022 – Present" });
  assert.equal(nameOf("AWS Certified Developer – Associate, 2023", "certificates").name, "AWS");
  assert.equal(nameOf("Bookshop checkout github.com/riya/shop", "projects").name, "Bookshop checkout");
});

test("type fits its poster", () => {
  for (const text of ["Python?", "हिंदी में दस्तावेज़ लिखे और टीम को प्रशिक्षण दिया", "Mentored four engineers", "Wrote the incident playbook and trained every new starter on it"]) for (const [width, height] of [[180, 96], [400, 230], [640, 230]]) {
    const lines = typeset(text, width, height);
    assert.equal(lines.map(line => line.text).join(" "), text);
    for (const line of lines) assert.ok(widthOf(line.text) * line.size <= width + 0.5, text + " in " + width);
    assert.ok(lines.reduce((sum, line) => sum + line.size * lineBox(line.text, lines.length === 1), 0) <= height + 1, text + " in " + height);
  }
});

test("the space asks for a listed skill no line shows, then for what jobs ask most", () => {
  const profile = { skills:"React, Python", goal:"Frontend Engineer", introduction:"", projects:"", years:"3", experience:"Engineer · Acme · 2020 – 2022\n• Built a shop in React" };
  const graph = profileGraph(profile), job = (id, listed, gaps) => ({ id, title:"Engineer", fit:{ aligned:true, proof:[{ skill:"React" }], listed, gaps, score:1 } });
  const roles = [job(1, ["Python"], ["Go"]), job(2, ["Python"], ["Go"]), job(3, [], ["Go"]), { ...job(4, ["Python"], []), fit:{ ...job(4, ["Python"], []).fit, aligned:false } }];
  const demand = skillDemand({ live:true, profile, graph, roles });
  assert.equal(demand.compared, 3);
  assert.deepEqual(demand.groups.map(({ skill, jobs }) => [skill, jobs.length]), [["React", 3], ["Go", 3], ["Python", 2]]);
  assert.equal(openSpace(graph, demand).skill, "Python");
  const bare = { ...profile, skills:"React" }, other = profileGraph(bare);
  assert.equal(openSpace(other, skillDemand({ live:true, profile:bare, graph:other, roles })).skill, "Go");
});
