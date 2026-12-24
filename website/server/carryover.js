// Copies what the old Upstash store held into the database, once. Upstash refused
// every request when the site moved, so the nightly run asks again each night
// until it answers. Delete this file, its call in collector.js, jhm.carry,
// awaitingOldCounts and the two UPSTASH variables once the log shows OLD_STORE_CARRIED.
import { downloadStart, platforms } from "../api/downloads.js";
import { store as database } from "./store.js";

const number = value => Number.parseInt(value || "0", 10);

async function old(commands) {
  const response = await fetch(process.env.UPSTASH_REDIS_REST_URL + "/pipeline", {
    method:"POST", signal:AbortSignal.timeout(10000), body:JSON.stringify(commands),
    headers:{ authorization:"Bearer " + process.env.UPSTASH_REDIS_REST_TOKEN, "content-type":"application/json" },
  });
  if (!response.ok) throw new Error("The old store answered " + response.status);
  return (await response.json()).map(({ result, error }) => { if (error) throw new Error("The old store refused a command"); return result; });
}

async function inbox(prefix, box) {
  const found = new Set();
  let cursor = "0";
  do {
    const [[next, names]] = await old([["SCAN", cursor, "MATCH", prefix + "*", "COUNT", 500]]);
    for (const name of names) found.add(name);
    cursor = String(next);
  } while (cursor !== "0");
  const names = [...found];
  const values = names.length ? await old(names.map(name => ["GET", name])) : [];
  return names.flatMap((name, i) => values[i] ? [{ box, digest:name.slice(prefix.length), fields:JSON.parse(values[i]) }] : []);
}

export async function carryOver(store = database) {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return;
  try {
    if ((await store.call("totals", { names:["carried-over"] }))["carried-over"]) return;
    const [views, ...downloads] = await old(["views:total", ...platforms.map(name => "downloads:" + name)].map(name => ["GET", "justhireme:" + name]));
    const counters = [
      { name:"views", total:views, start:number(process.env.VIEW_COUNT_BASELINE) },
      ...platforms.map((platform, i) => ({ name:"downloads:" + platform, total:downloads[i], start:downloadStart(platform) })),
    ].filter(row => row.total !== null).map(row => ({ ...row, total:number(row.total) }));
    const waitlist = [];
    for (const list of ["cloud", "ios"]) {
      const [rows] = await old([["ZRANGE", "justhireme:waitlist:" + list, 0, -1, "WITHSCORES"]]);
      for (let i = 0; i < rows.length; i += 2) waitlist.push({ email:rows[i], list, at:Number(rows[i + 1]) });
    }
    const sent = [...await inbox("jhm:job-inbox:", "job"), ...await inbox("jhm:sponsor-inbox:", "sponsor")];
    await store.call("carry", { counters, waitlist, inbox:sent });
    console.log("OLD_STORE_CARRIED", { counters:counters.length, waitlist:waitlist.length, inbox:sent.length });
  } catch (error) {
    // Expected until the old plan's allowance resets. Tomorrow's run asks again.
    console.error("OLD_STORE_WAITING", { message:error.message });
  }
}
