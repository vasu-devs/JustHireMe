import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import pg from "pg";
import { scratchPostgres } from "./scratch-postgres.mjs";
import { store } from "../server/store.js";

test("the last sponsored request is reserved once across instances, without charging rejected callers", async t => {
  const db = await scratchPostgres();
  if (!db) return t.skip("needs the postgresql package");
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = db.url;
  const client = new pg.Client({ connectionString:db.url.split("?")[0] });
  try {
    await client.connect();
    const schema = await readFile(new URL("../server/assist.sql", import.meta.url), "utf8");
    await client.query(schema);
    const a = "a".repeat(43), b = "b".repeat(43), c = "c".repeat(43);
    const reserve = (caller, individual = 2, total = 3) => store.call("admit_assist", { caller, individual, total });
    const counts = async () => Object.fromEntries((await client.query(
      "select caller, hits from jhm.assist_usage"
    )).rows.map(row=>[row.caller, row.hits]));
    assert.equal(await reserve("not-a-hash"), false);
    assert.equal(await reserve(a, 0), false);
    assert.equal(await reserve(b, 2, 1001), false);
    assert.deepEqual(await counts(), {});
    assert.equal(await reserve(a), true);
    await client.query(schema); // Reapplying the migration preserves the budget.
    const sameClient = await Promise.all([reserve(a), reserve(a), reserve(a)]);
    assert.equal(sameClient.filter(Boolean).length, 1);
    assert.deepEqual(await counts(), { total:2, [a]:2 });
    const last = await Promise.all([reserve(b), reserve(c)]);
    assert.equal(last.filter(Boolean).length, 1);
    const winner = last[0] ? b : c;
    assert.deepEqual(await counts(), { total:3, [a]:2, [winner]:1 });
    assert.equal(await reserve(winner), false);
    assert.deepEqual(await counts(), { total:3, [a]:2, [winner]:1 });
    await client.query("update jhm.assist_usage set day = day - 1");
    assert.equal(await reserve(c), true);
    assert.deepEqual(await counts(), { total:1, [c]:1 });
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
    try { await client.end(); } finally { await db.stop(); }
  }
});
