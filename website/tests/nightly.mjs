// The laptop's end of the nightly run: a line that loses requests and answers.
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { test } from "node:test";
import { stored } from "../server/archive.js";
import { runCollection } from "../server/collector.js";
import { patient } from "../server/patient.js";
import { sources } from "../server/sources.js";
import { memoryStore } from "./memory-store.mjs";

const day = 86400000, start = Date.parse("2026-12-12T00:02:00Z"), targets = sources.slice(0, 2);
const jobs = targets.map(({ slug, provider, company }, i) => ({ id:provider + ":" + i, source:slug, provider, company, title:"Developer", description:"Build things.", posted:"2026-12-10T12:00:00Z" }));
const read = source => jobs.filter(job => job.source === source.slug);

test("a line that loses requests and answers still stores each list once, and reads the last one from this disk", async t => {
  const folder = await mkdtemp("/var/tmp/jhm-nightly-");
  t.after(() => rm(folder, { recursive:true }));
  let clock = start, dice = 7;
  const base = memoryStore({ now:() => clock }), done = new Set();
  // Of ten requests about two never arrive, and the answers to two more are lost after their work is done.
  const line = { ready:true, async call(name, values = {}) {
    const part = values.revision + "/" + values.name, way = (dice = (dice * 1103515245 + 12345) % 2147483648) / 65536 % 10 | 0;
    if (way < 2) throw new Error("Store request failed with no code: Query read timeout");
    if (name === "add_file" && done.has(part)) throw new Error("Store request failed with 23505: duplicate value");
    const answer = await base.call(name, values);
    if (name === "add_file") done.add(part);
    if (way > 7) throw new Error("Store request failed with ECONNRESET: read ECONNRESET");
    return answer;
  } };
  const store = patient(line, folder, { pause:0 });
  const night = now => { clock = now; return runCollection({ store, now, read, targets, spare:async () => null }); };
  const first = await night(start);
  assert.equal(first.action, "published");
  assert.equal(base.runs.length, 1);
  assert.equal(base.runs[0].report.state, "complete");
  base.reads.length = 0;
  const second = await night(start + day);
  assert.equal(second.action, "published");
  assert.equal(base.reads.filter(row => row.name === "file").length, 0);
  assert.equal(second.catalog.changes.added, 0);
  assert.equal((await stored(await base.call("catalog"), { ...base, recall:async () => null }, null).jobs()).jobs.length, 2);
  await store.tidy(second.catalog.revision);
  assert.deepEqual(await readdir(folder), [second.catalog.revision]);
  assert.equal((await night(start + day + 60000)).action, "current");
});

test("a refusal is not asked again, and a line that stays down gives up", async () => {
  let asked = 0;
  const saying = text => patient({ async call() { asked++; throw new Error(text); } }, "/var/tmp/unused", { tries:4, pause:0 });
  await assert.rejects(saying("Store request failed with 28P01: password authentication failed").call("catalog"), /28P01/);
  assert.equal(asked, 1);
  await assert.rejects(saying("Store request failed with no code: timeout expired").call("catalog"), /timeout/);
  assert.equal(asked, 5);
});
