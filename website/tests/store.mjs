// What the site needs from its database, checked on the in-memory stand-in and
// on a real Postgres that the test starts for itself. Without the `postgresql`
// package the real half is skipped. It never touches the live database.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { failure, publish, stored } from "../server/archive.js";
import { store as database } from "../server/store.js";
import { patient } from "../server/patient.js";
import { jobPath } from "../src/jobs/publicLinks.js";
import { memoryStore } from "./memory-store.mjs";
import { scratchPostgres } from "./scratch-postgres.mjs";

const real = await scratchPostgres();
if (real) process.env.DATABASE_URL = real.url;
after(() => real?.stop());
// Vercel's cache isn't here. Its own map lets a test empty it.
const kept = new Map();
const postgres = { ready:true, call:database.call, recall:async name => kept.get(name) ?? null, keep:async (name, value) => { kept.set(name, value); }, kept };

const jobs = Array.from({ length:300 }, (_, i) => ({ id:"greenhouse:example:" + (i + 1), provider:"greenhouse", source:"example", company:"Example", title:"Role " + i,
  location:"Berlin, Germany", workplace:"Hybrid", commitment:"Full-time", pay:"", stale:false, description:("Plan the work, number " + i + ". ").repeat(200),
  url:"https://job-boards.greenhouse.io/example/jobs/" + (i + 1), posted:new Date(Date.now() - 3600000 - i * 60000).toISOString() }));
const snapshot = () => ({ checked:new Date().toISOString(), retentionDays:30, boards:[{ key:"greenhouse:example", count:300 }], partial:false, jobs });

for (const [name, store, skip] of [["the stand-in", memoryStore()], ["a real Postgres", postgres, !real && "needs the postgresql package"]]) {
  const mark = randomUUID();
  test(name + ": one run at a time, and a new list replaces the old one only when it is complete", { skip }, async () => {
    const known = (await store.call("catalog"))?.revision ?? null;
    const claim = (slot, at = known, token = randomUUID()) => store.call("claim", { token, slot:mark + slot, known:at, report:{ state:"running", slot }, seconds:60 }).then(result => ({ result, token }));
    assert.equal((await claim("a", randomUUID())).result, "changed");
    const tries = await Promise.all([claim("a"), claim("a"), claim("b")]);
    assert.deepEqual(tries.map(run => run.result).sort(), ["claimed", "running", "running"]);
    const { token } = tries.find(run => run.result === "claimed");
    await assert.rejects(publish(snapshot(), randomUUID(), { store }), /superseded/);
    assert.equal((await store.call("catalog"))?.revision ?? null, known, "a run without the lease changes nothing");

    const first = await publish(snapshot(), token, { store, report:{ state:"complete", mark } });
    store.kept.clear();
    const live = stored(await store.call("catalog"), store);
    assert.equal(live.meta.revision, first.revision);
    assert.equal(live.meta.total, 300);
    assert.equal((await live.jobs()).jobs.find(job => job.id === jobs[7].id).description, jobs[7].description);
    assert.equal((await live.index()).length, 300);
    assert.equal((await live.index())[0].description, undefined);
    assert.equal((await live.listing(jobPath(jobs[5]).slice(10))).title, "Role 5");
    assert.equal(await live.listing("nothing--AAAA"), undefined);
    const { runs } = await store.call("status");
    assert.equal(runs[0].mark, mark);
    assert.equal(runs[0].total, 300);
    assert.equal((await claim(tries[0].token === token || tries[1].token === token ? "a" : "b", first.revision)).result, "attempted");

    // Two more collections: the previous list stays readable, the one before it goes.
    const again = async (slot, before) => {
      const run = await claim(slot, before.revision);
      assert.equal(run.result, "claimed");
      return publish(snapshot(), run.token, { store });
    };
    const second = await again("c", first);
    assert.equal((await stored(first, store).jobs()).jobs.length, 300);
    const third = await again("d", second);
    store.kept.clear();
    await assert.rejects(stored(first, store).jobs(), /missing/);
    await assert.rejects(stored(first, store).listing(jobPath(jobs[5]).slice(10)), /missing/);
    assert.equal((await stored(second, store).listing(jobPath(jobs[5]).slice(10))).title, "Role 5");

    const failed = await claim("e", third.revision);
    assert.equal(await store.call("fail", { token:failed.token, report:{ state:"failed", mark } }), true);
    assert.equal(await store.call("fail", { token:failed.token, report:{} }), false);
    assert.equal((await store.call("status")).runs[0].state, "failed");
    const last = await claim("f", third.revision);
    assert.equal(last.result, "claimed");
    await store.call("fail", { token:last.token, report:{ state:"failed", mark } });
  });

  test(name + ": a run whose claim and whose publishing both lose their answers is still one good run", { skip }, async () => {
    const known = (await store.call("catalog"))?.revision ?? null, token = randomUUID(), lost = [], started = new Date().toISOString();
    const line = patient({ async call(part, values) {
      const answer = await store.call(part, values);
      if (["claim", "publish", "add_file"].includes(part) && !lost.includes(part)) { lost.push(part); throw new Error("Store request failed with ECONNRESET: read ECONNRESET"); }
      return answer;
    } }, "/var/tmp/jhm-unused", { pause:0 }), quiet = { call:line.call, recall:async () => null, keep:async () => {} };
    const claim = who => line.call("claim", { token:who, slot:mark + "lost", known, report:{ state:"running", started }, seconds:60 });
    assert.equal(await claim(token), "claimed");
    const meta = await publish(snapshot(), token, { store:quiet, report:{ state:"complete", started } });
    assert.deepEqual(lost, ["claim", "add_file", "publish"]);
    assert.equal((await store.call("catalog")).revision, meta.revision);
    assert.equal((await stored(meta, quiet, null).jobs()).jobs.length, 300);
    assert.equal((await store.call("status")).runs[0].state, "complete");
    assert.equal(await claim(randomUUID()), "attempted");
    // Somebody else's run is not taken for this one.
    const other = randomUUID();
    assert.equal(await store.call("claim", { token:other, slot:mark + "other", known:meta.revision, report:{ started:"2026-12-01T00:00:00.000Z" }, seconds:60 }), "claimed");
    lost.length = 0;
    const late = line.call("claim", { token, slot:mark + "third", known:meta.revision, report:{ started }, seconds:60 });
    assert.equal(await late, "running");
    await store.call("fail", { token:other, report:{ state:"failed", mark } });
  });

  test(name + ": visitors can only cost so much in a day, and the nightly run is never refused", { skip }, async () => {
    const meta = await store.call("catalog");
    store.kept.clear();
    const read = most => store.call("file", { revision:meta.revision, name:"index", most });
    const size = Math.floor(Buffer.from(await read(null), "base64").length / 750);
    assert.ok(size > 0);
    // The tests above have read files too, and a refused read costs nothing: the
    // lowest limit that lets one more through is what has been spent so far.
    let spent = size;
    while (!await read(spent).catch(error => { assert.equal(failure(error), "STORE_QUOTA"); return null; })) spent++;
    for (let i = 0; i < 4; i++) assert.ok(await read(spent + size * 4));
    await assert.rejects(read(spent + size * 4), error => failure(error) === "STORE_QUOTA");
    assert.ok(await read(null));
    assert.equal(await store.call("file", { revision:meta.revision, name:"nothing", most:1 }), null);
  });

  test(name + ": limits, forms, the waitlist and counters", { skip }, async () => {
    const admit = () => store.call("admit", { names:[mark, mark + "all"], limits:[2, 20], seconds:3600 });
    const asked = await Promise.all([admit(), admit(), admit(), admit()]);
    assert.equal(asked.filter(Boolean).length, 2);

    const send = (digest, caller = mark) => store.call("submit", { caller, box:"test-job", digest:mark + digest, id:randomUUID(), fields:{ company:"Example", title:"Cook" } });
    assert.deepEqual(await Promise.all([send("a"), send("b")]), ["saved", "saved"]);
    assert.equal(await send("a"), "known");
    for (let i = 0; i < 3; i++) await send("a");
    assert.equal(await send("c"), "limited");
    assert.equal(await send("c", mark + "other"), "saved");
    const inbox = await store.call("inbox", { box:"test-job", id:null });
    assert.ok(inbox.length >= 3 && inbox.every(row => row.company && row.id && Date.parse(row.received)));
    assert.equal((await store.call("inbox", { box:"test-job", id:inbox[0].id })).length, 1);
    assert.equal((await store.call("inbox", { box:"job", id:inbox[0].id })).length, 0);

    const email = mark + "@example.invalid", before = await store.call("waiting", { list:"ios" });
    const join = () => store.call("join", { caller:mark, email, list:"ios", source:null });
    assert.deepEqual(await join(), { already:false, count:before + 1 });
    assert.deepEqual(await join(), { already:true, count:before + 1 });
    for (let i = 0; i < 6; i++) await join();
    assert.deepEqual(await join(), { limited:true });

    const count = visitor => store.call("count", { name:mark, start:100, visitor:mark + visitor, seconds:3600 });
    const seen = await Promise.all([count("x"), count("x"), count("y")]);
    assert.equal(seen.filter(result => result.counted).length, 2);
    assert.deepEqual(await store.call("totals", { names:[mark, "nobody"] }), { [mark]:102 });
    assert.deepEqual(await store.call("count", { name:mark, start:100, visitor:mark + "z", seconds:0 }), { counted:true, total:103 });
    assert.deepEqual(await store.call("count", { name:mark, start:100, visitor:mark + "z", seconds:0 }), { counted:false, total:103 });
  });

  test(name + ": the old store's records arrive once, on top of what is already here", { skip }, async () => {
    const id = randomUUID(), received = "2026-12-01T09:00:00.000Z";
    await store.call("count", { name:mark + "-old", start:100, visitor:mark + "old", seconds:0 });
    const carry = () => store.call("carry", { counters:[{ name:mark + "-old", total:500, start:100 }, { name:mark + "-new", total:7, start:0 }],
      waitlist:[{ email:mark + "-old@example.invalid", list:"cloud", at:Date.parse(received) }], inbox:[{ box:"job", digest:mark, fields:{ id, received, company:"Example" } }] });
    assert.equal(await carry(), true);
    assert.equal(await carry(), false);
    assert.deepEqual(await store.call("totals", { names:[mark + "-old", mark + "-new"] }), { [mark + "-old"]:501, [mark + "-new"]:7 });
    const [row] = await store.call("inbox", { box:"job", id });
    assert.equal(Date.parse(row.received), Date.parse(received));
  });
}

test("a real Postgres: the file can be run again over data, and a refusal never names the address or user", { skip:!real && "needs the postgresql package" }, async () => {
  const before = [await database.call("catalog"), await database.call("waiting", { list:"ios" })];
  await real.load();
  assert.deepEqual([await database.call("catalog"), await database.call("waiting", { list:"ios" })], before);
  await assert.rejects(database.call("nothing"), error => failure(error) === "STORE_SETUP");
  process.env.DATABASE_URL = real.url.replace("scratch:scratch", "scratch:wrong");
  await assert.rejects(database.call("catalog"), error => failure(error) === "STORE_AUTH" && !/scratch|wrong|127\.0/.test(error.message));
  process.env.DATABASE_URL = "postgresql://someone:secret@db.invalid/main";
  await assert.rejects(database.call("catalog"), error => failure(error) === "STORE_UNREACHABLE" && !/someone|secret|db\.invalid/.test(error.message));
  delete process.env.DATABASE_URL;
  assert.equal(database.ready, false);
  await assert.rejects(database.call("catalog"), error => failure(error) === "STORE_SETUP");
});
