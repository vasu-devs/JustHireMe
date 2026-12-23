// Server-side operator utility. Run only on a private terminal with the existing
// Upstash server environment. No credentials or inbox entries are written to disk.
import { redis, redisConfigured } from "../api/_counter.js";

export async function inbox(reference, run = redis, sponsor = false) {
  const prefix = sponsor ? "jhm:sponsor-inbox:" : "jhm:job-inbox:";
  const results = [];
  const visited = new Set();
  let cursor = "0";
  do {
    const [next, keys] = await run(["SCAN", cursor, "MATCH", prefix + "*", "COUNT", 100]);
    cursor = String(next);
    for (const key of keys) {
      if (visited.has(key) || !key.startsWith(prefix) || !/^[a-f0-9]{64}$/.test(key.slice(prefix.length))) continue;
      visited.add(key);
      const row = JSON.parse(await run(["GET", key]));
      if (!row) continue;
      if (reference && reference === row.id) return [row];
      const { id, received, company, title, location } = row;
      if (!reference) results.push(sponsor ? { id, received, company } : { id, received, company, title, location });
    }
  } while (cursor !== "0");
  return results.sort((a,b) => b.received.localeCompare(a.received));
}

if (import.meta.main) {
  if (!redisConfigured()) throw new Error("Use a server environment with Upstash configured.");
  const sponsor = process.argv[2] === "--sponsors";
  const rows = await inbox(process.argv[sponsor ? 3 : 2], redis, sponsor);
  console.log(JSON.stringify(rows, null, 2));
}
