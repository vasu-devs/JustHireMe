import { discoverCareers } from "./careers.js";
import { sources } from "./boards.js";
import { randomUUID } from "node:crypto";
import { redis, redisScript } from "../api/_counter.js";
import { day } from "../src/jobs/freshness.js";
import { activeCatalog, collect, due, keys, publish, readSnapshot } from "./catalog.js";

const leaseSeconds = 90;
const recoveryHour = 4;

// Reserve at most one attempt per UTC slot, even on duplicate function delivery.
// Keep the running record if the process is killed. Status can then report a timeout.
const claim = `
  if redis.call('exists', KEYS[1]) == 1 then return 'running' end
  if redis.call('exists', KEYS[2]) == 1 then return 'attempted' end
  if (redis.call('get', KEYS[4]) or '') ~= ARGV[4] then return 'changed' end
  redis.call('set', KEYS[1], ARGV[1], 'EX', ARGV[2])
  redis.call('set', KEYS[2], '1', 'EX', 172800)
  redis.call('lpush', KEYS[3], ARGV[3])
  redis.call('ltrim', KEYS[3], 0, 29)
  return 'claimed'`;
const fail = `
  if redis.call('get', KEYS[1]) ~= ARGV[1] then return 0 end
  redis.call('lset', KEYS[2], 0, ARGV[2])
  redis.call('del', KEYS[1])
  return 1`;

export async function runCollection({ recovery = false, now = Date.now(), store = redis, script = redisScript,
  read, targets } = {}) {
  const started = new Date(now).toISOString();
  const raw = await store(["GET", keys.current]);
  const prior = JSON.parse(raw);
  if (recovery && new Date(now).getUTCHours() < recoveryHour) return { action: "early", catalog: prior };
  // A new registry can be activated between scheduled runs. Never let a
  // request specify a URL, board, phase or force flag. One expansion per day
  // across deployments, with the same lease and compare-and-swap as cron.
  const existing = new Set(prior?.boards?.map(board=>board.key));
  const expansion = !recovery && !due(prior,now) &&
    (targets || sources).some(s=>!existing.has(s.provider + ":" + s.slug));
  if (!expansion && !due(prior, now, recovery)) return { action: "current", catalog: prior };

  const token = randomUUID();
  const phase = expansion ? "expansion" : recovery ? "recovery" : "daily";
  const slot = keys.slot + started.slice(0, 10) + ":" + phase;
  const report = { phase, started, state: "running" };
  const action = await script(claim, [keys.lease, slot, keys.runs, keys.current],
    [token, leaseSeconds, JSON.stringify(report), raw || ""]);
  if (action !== "claimed") {
    if (!["attempted", "running", "changed"].includes(action)) throw new Error("Cannot reserve a run");
    return { action, catalog: JSON.parse(await store(["GET", keys.current])) };
  }

  let step = "restore";
  try {
    // Carry over first-seen dates on migration. An expired or damaged page must
    // not permanently prevent a fresh scan from rebuilding the catalog.
    const baseline = prior || JSON.parse(await store(["GET", keys.legacy]));
    let previous;
    try { previous = baseline && await readSnapshot(baseline, store); }
    catch { report.rebuilt = true; }
    step = "collect";
    const [snapshot, discovery] = await Promise.all([
      collect(previous, now, read, targets, recovery && Boolean(prior)),
      !read && !targets && !recovery ? discoverCareers().catch(()=>({failed:true})) : null,
    ]);
    if (discovery) report.discovery = discovery;
    report.checked = snapshot.boards.filter(board => board.attempts > 0).length;
    report.failed = snapshot.boards.filter(board => board.failed).map(board => board.key);
    report.sources = snapshot.boards.length;
    if (report.failed.length === report.sources) throw new Error("All boards failed");
    if (expansion && (!previous || snapshot.boards.every(board=>existing.has(board.key) || board.failed)))
      throw new Error("Expansion unavailable");
    step = "publish";
    const catalog = await publish(snapshot, token, store, script, {
      ...report, changes: snapshot.changes, state: snapshot.partial ? "partial" : "complete",
    });
    return { action: "published", catalog };
  } catch (error) {
    await script(fail, [keys.lease, keys.runs], [token, JSON.stringify({
      ...report, state: "failed", step, finished: new Date().toISOString(),
    })]);
    throw error;
  }
}

// Report publication windows separately from first-time imports. A newly
// connected board can add many old roles in a single day. Fallback rows
// are still visible but aren't evidence that an employer is hiring today.
export function supplySummary(active, now) {
  const confirmed = new Set(active.boards.filter(board => !board.failed && board.verified).map(board => board.key));
  const rows = active.jobs.filter(job => !job.stale && confirmed.has(job.provider + ":" + job.source));
  const count = jobs => ({ jobs:jobs.length, employers:new Set(jobs.map(job=>job.company)).size });
  const since = days => count(rows.filter(job => Date.parse(job.posted) > now - days * day));
  return {
    asOf:new Date(now).toISOString(),
    verified:count(rows), posted24h:since(1), posted7d:since(7),
    carried:active.jobs.filter(job=>job.stale).length,
    withPay:rows.filter(job=>job.pay).length,
    withWorkplace:rows.filter(job=>job.workplace && job.workplace !== "Not listed").length,
    withJobType:rows.filter(job=>job.commitment && job.commitment !== "Other").length,
  };
}

export async function collectionStatus(store = redis, now = Date.now()) {
  const [current, history] = await Promise.all([
    store(["GET", keys.current]), store(["LRANGE", keys.runs, 0, 29]),
  ]);
  const meta = JSON.parse(current);
  const runs = history.map(value => {
    const run = JSON.parse(value);
    if (run.state === "running" && now - Date.parse(run.started) > leaseSeconds * 1000) run.state = "interrupted";
    return run;
  });
  const age = meta ? now - Date.parse(meta.checked) : Infinity;
  const overdue = !meta || age >= 26 * 3600000;
  const active = age < 2 * 86400000 ? await activeCatalog(store, now, meta) : null;
  const latest = runs[0]?.state;
  const state = latest === "running" ? "running" : ["failed", "interrupted"].includes(latest) ? latest :
    overdue ? "overdue" : meta.partial ? "partial" : "complete";
  return {
    state, overdue, checked: meta?.checked || null, revision: meta?.revision || null,
    total: active?.total ?? 0, publishedTotal: meta?.total ?? null, retentionDays: active?.retentionDays,
    supply: active ? supplySummary(active,now) : null,
    changes: meta?.changes, boards: active?.boards || [], runs,
  };
}

export function scheduled(recovery) {
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "GET") return res.status(405).end();
    if (process.env.CRON_SECRET && req.headers.authorization !== "Bearer " + process.env.CRON_SECRET)
      return res.status(401).end();
    try {
      const { action, catalog } = await runCollection({ recovery });
      const available = catalog && !due(catalog, Date.now());
      return res.status(available ? 200 : action === "running" ? 202 : 503).json({ ...catalog, action });
    } catch {
      return res.status(503).json({ error: "Collection failed." });
    }
  };
}
