import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { current, linkTo, places, sponsors } from "../src/jobs/sponsors.js";
import { examples, waiting } from "../src/jobs/examples.js";
import { merge } from "../src/jobs/gist.js";

const one = (place, name, from = "2027-01-01", until = "2027-01-31") => ({ place, name, url:"https://example.com/try?plan=1", line:"What they do", from, until });

test("everyone in the list of sponsors can be shown", () => {
  for (const item of sponsors) {
    assert.ok(Object.hasOwn(places, item.place), item.name + " has no such place");
    assert.match(item.url, /^https:\/\//);
    assert.match(item.from + item.until, /^(?:\d{4}-\d\d-\d\d){2}$/);
    assert.ok(item.from <= item.until && item.line, item.name + " needs its dates and a line");
    if (item.logo) assert.ok(existsSync(new URL("../public" + item.logo, import.meta.url)), item.logo + " is missing");
  }
  for (const { from } of sponsors) for (const [place, most] of Object.entries(places))
    assert.ok(sponsors.filter(item => item.place === place && item.from <= from && from <= item.until).length <= most, "too many in " + place + " on " + from);
});

test("a sponsor is on the site from the first day to the last, and no place holds more than it can", () => {
  const list = [one("main", "North"), one("main", "South", "2027-02-01", "2027-02-28"), ...["A", "B", "C", "D", "E"].map(name => one("supporter", name))];
  assert.deepEqual(current(list, "2026-12-31").main, []);
  assert.deepEqual(["2027-01-01", "2027-01-31", "2027-02-01"].map(day => current(list, day).main.map(item => item.name).join()), ["North", "North", "South"]);
  assert.equal(current(list, "2027-01-10").supporter.length, 4);
  assert.deepEqual(current([], "2027-01-10"), { main:[], supporter:[], card:[], gift:[] });
});

test("a sponsor's link keeps its own address and says only where it was pressed", () => {
  assert.equal(linkTo(one("main", "North")), "https://example.com/try?plan=1&utm_source=justhireme&utm_medium=sponsor");
  assert.equal(new URL(linkTo(one("gift", "North"))).searchParams.get("utm_medium"), "gift");
});

let id = 0;
const job = (title, company, location, asks, more) => ({ id:"job-" + ++id, title, company, location, is_open:true, posted:"2026-12-20T10:00:00Z", description:"Requirements\n" + asks.map(ask => "- Experience with " + ask).join("\n"), ...more });
const india = ["One", "Two", "Three", "Four"].map((name, i) => job("Frontend Engineer", name, "Bengaluru, India", ["React", "TypeScript", "Cobol"].slice(0, 1 + i % 3)));

test("the first screen shows open jobs that ask for what is on the made-up résumé, each from another employer", () => {
  const [first] = examples(merge([...india, job("Frontend Engineer", "Two", "Pune, India", ["React", "TypeScript"])]), "in");
  assert.equal(first.id, "engineer");
  assert.equal(new Set(first.jobs.map(({ role }) => role.job.company)).size, 3);
  const marked = first.lines.flat(2).filter(part => part.on !== undefined).map(part => part.text);
  assert.deepEqual(marked, ["React", "TypeScript"]);
  for (const { have } of first.jobs) assert.ok(have.length && have.every(name => ["React", "TypeScript"].includes(name)), have.join());
});

test("nobody is shown a closed job, one above them, or a country that isn't theirs", () => {
  const wrong = [job("Frontend Engineer", "Shut", "Bengaluru, India", ["React"], { is_open:false }), job("Director, Software Engineering", "High", "Bengaluru, India", ["React"]), job("Frontend Engineer", "Far", "Austin, US", ["React"])];
  assert.deepEqual(examples(merge([...india.slice(0, 2), ...wrong]), "in"), []);
  assert.equal(waiting("in").name, "Asha Menon");
  assert.equal(waiting("in").jobs.length, 0);
});
