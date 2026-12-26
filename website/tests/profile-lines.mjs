// What the page about a person writes back must be read again exactly as it was.
import assert from "node:assert/strict";
import test from "node:test";
import { headingParts, readEntries, writeEntries } from "../src/jobs/entries.js";
import { profileFromText, readFile as readResume } from "../src/jobs/resume.js";
import { readFile, readdir } from "node:fs/promises";

const kinds = ["experience", "projects", "education", "certificates", "awards"];

test("every entry of every sample résumé survives being written and read again", async () => {
  const folder = new URL("resumes/", import.meta.url);
  for (const name of (await readdir(folder)).filter(name => name.endsWith(".txt"))) {
    const profile = profileFromText(await readFile(new URL(name, folder), "utf8"));
    for (const kind of kinds) {
      const once = readEntries(profile[kind], kind);
      assert.deepEqual(readEntries(writeEntries(once).text, kind), once, name + " " + kind);
      for (const { heading } of once.filter(entry => entry.heading)) {
        const parts = headingParts(heading), again = [parts.title, parts.detail, parts.dates].filter(Boolean).join(" · ");
        assert.deepEqual(headingParts(again), parts, name + ": " + heading);
      }
    }
  }
});

test("a name that starts like something done stays the name of its points", () => {
  for (const kind of kinds.slice(0, 3)) {
    const entries = [{ heading:"Managed Services Desk", points:["Answered calls."] }, { heading:"Built Bookshop", points:["One.", "Two."] }];
    assert.deepEqual(readEntries(writeEntries(entries).text, kind), entries);
  }
});

test("dates and places in a heading are told apart from its name", () => {
  assert.deepEqual(headingParts("Emergency First Aid at Work, St John Ambulance, 2023"), { title:"Emergency First Aid at Work", detail:"St John Ambulance", dates:"2023" });
  assert.deepEqual(headingParts("Safeguarding (Level 3), 2024-01"), { title:"Safeguarding (Level 3)", detail:"", dates:"Jan 2024" });
  assert.deepEqual(headingParts("Engineer at Acme, 2020"), { title:"Engineer", detail:"Acme", dates:"2020" });
});

test("an exported profile brings back whether someone would move", async () => {
  const read = async move => (await readResume(new File([JSON.stringify({ basics:{ name:"Riya Sharma", move }, work:[{ position:"Engineer" }] })], "me.json", { type:"application/json" }))).move;
  assert.equal(await read("yes"), "yes");
  assert.equal(await read("no"), "no");
  assert.equal(await read("perhaps"), "");
});
