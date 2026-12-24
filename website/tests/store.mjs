// What the site needs from its database, checked on the in-memory stand-in and,
// when TEST_SUPABASE=1, on a real Supabase holding supabase/store.sql. LOCAL_FIRST.md
// says how to start one. Never point it at the live project: it writes.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { publish, stored } from "../server/archive.js";
import { decodeFeed } from "../server/feed.js";
import { store as supabase } from "../server/store.js";
import { jobPath } from "../src/jobs/publicLinks.js";
import { memoryStore } from "./memory-store.mjs";

const real = process.env.TEST_SUPABASE === "1";
if (real && !/^http:\/\/(?:127\.0\.0\.1|localhost):/.test(process.env.SUPABASE_URL || "")) throw new Error("TEST_SUPABASE is for a local Supabase only.");

const jobs = Array.from({ length:300 }, (_, i) => ({ id:"greenhouse:example:" + (i + 1), provider:"greenhouse", source:"example", company:"Example", title:"Role " + i,
  location:"Berlin, Germany", workplace:"Hybrid", commitment:"Full-time", pay:"", stale:false, description:("Plan the work, number " + i + ". ").repeat(200),
  url:"https://job-boards.greenhouse.io/example/jobs/" + (i + 1), posted:new Date(Date.now() - 3600000 - i * 60000).toISOString() }));
const snapshot = () => ({ checked:new Date().toISOString(), retentionDays:30, boards:[{ key:"greenhouse:example", count:300 }], partial:false, jobs });

for (const [name, store, skip] of [["the stand-in", memoryStore()], ["a real Supabase", supabase, !real && "TEST_SUPABASE=1 and a local Supabase"]]) {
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

    const prior = known ? { revision:known } : undefined;
    const first = await publish(snapshot(), token, { store, prior, report:{ state:"complete", mark } });
    const live = stored(await store.call("catalog"), store);
    assert.equal(live.meta.revision, first.revision);
    assert.equal(live.meta.total, 300);
    assert.equal(decodeFeed(await live.body()).jobs[7].description, jobs[7].description);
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
      return publish(snapshot(), run.token, { store, prior:before });
    };
    const second = await again("c", first);
    assert.equal(decodeFeed(await stored(first, store).body()).jobs.length, 300);
    const third = await again("d", second);
    await assert.rejects(stored(first, store).body());
    assert.equal(await stored(first, store).listing(jobPath(jobs[5]).slice(10)), undefined);
    assert.equal((await stored(second, store).listing(jobPath(jobs[5]).slice(10))).title, "Role 5");

    const failed = await claim("e", third.revision);
    assert.equal(await store.call("fail", { token:failed.token, report:{ state:"failed", mark } }), true);
    assert.equal(await store.call("fail", { token:failed.token, report:{} }), false);
    assert.equal((await store.call("status")).runs[0].state, "failed");
    const last = await claim("f", third.revision);
    assert.equal(last.result, "claimed");
    await store.call("fail", { token:last.token, report:{ state:"failed", mark } });
  });

  test(name + ": limits, forms, the waitlist and counters", { skip }, async () => {
    const admit = () => store.call("admit", { keys:[mark, mark + "all"], limits:[2, 20], seconds:3600 });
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
    if (!await carry()) return assert.ok(real, "a used local database has already been carried over");
    assert.equal(await carry(), false);
    assert.deepEqual(await store.call("totals", { names:[mark + "-old", mark + "-new"] }), { [mark + "-old"]:501, [mark + "-new"]:7 });
    const [row] = await store.call("inbox", { box:"job", id });
    assert.equal(Date.parse(row.received), Date.parse(received));
  });
}

test("the key every Supabase project publishes opens nothing here", { skip:!real && "TEST_SUPABASE=1 and a local Supabase" }, async () => {
  const at = process.env.SUPABASE_URL, headers = { apikey:process.env.PUBLIC_TEST, "content-type":"application/json" };
  assert.ok(headers.apikey);
  const { revision } = await supabase.call("catalog");
  for (const [path, options] of [["/rest/v1/rpc/jhm_catalog", { method:"POST", body:"{}" }], ["/rest/v1/rpc/jhm_inbox", { method:"POST", body:'{"p_box":"job"}' }],
    ["/rest/v1/rpc/jhm_waiting", { method:"POST", body:'{"p_list":"ios"}' }], ["/rest/v1/waitlist_signups?select=email", {}], ["/storage/v1/object/jobs/" + revision + ".feed.br", {}],
    ["/storage/v1/object/public/jobs/" + revision + ".feed.br", {}]]) {
    const response = await fetch(at + path, { ...options, headers });
    assert.ok(response.status >= 400, path + " answered " + response.status);
  }
  const other = await fetch(at + "/rest/v1/inbox?select=*", { headers:{ ...headers, "accept-profile":"jhm" } });
  assert.ok(other.status >= 400, "the private schema answered " + other.status);
});
