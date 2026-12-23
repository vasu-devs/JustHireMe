import { discoverCareers } from "./careers.js";
import { sources } from "./boards.js";
import { randomUUID } from "node:crypto";
import { invalidateByTag } from "@vercel/functions";
import { redis, redisPipeline, redisScript } from "../api/_counter.js";
import { catalogAge, day } from "../src/jobs/freshness.js";
import { collect, due } from "./catalog.js";
import { bundled, failure, keys, publish, stored } from "./archive.js";
import { decodeFeed } from "./feed.js";

// Longer than the function may run, so a killed run cannot overlap the next.
const leaseSeconds = 330;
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

export async function runCollection({ recovery = false, now = Date.now(), store = redis, pipe = redisPipeline,
  script = redisScript, spare = bundled, refresh = refreshPages, read, targets } = {}) {
  const started = new Date(now).toISOString();
  const raw = await store(["GET", keys.current]);
  const prior = JSON.parse(raw ?? "null");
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
    return { action, catalog: JSON.parse(await store(["GET", keys.current]) ?? "null") };
  }

  let step = "restore";
  try {
    // Carry over first-seen dates. A damaged revision must not permanently
    // prevent a fresh scan, so fall back to the copy shipped with the release.
    let previous;
    if (prior) try { previous = decodeFeed(await stored(prior, store).body()); }
    catch { report.rebuilt = true; }
    const copy = previous ? null : await spare();
    if (copy) previous = decodeFeed(await copy.body());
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
    const catalog = await publish({ ...snapshot, supply: supplySummary(snapshot, now) }, token, { store, pipe, script, prior,
      report: { ...report, changes: snapshot.changes, state: snapshot.partial ? "partial" : "complete" } });
    // Visitors read from the edge. Tell it there is a newer collection.
    await refresh();
    return { action: "published", catalog };
  } catch (error) {
    await script(fail, [keys.lease, keys.runs], [token, JSON.stringify({
      ...report, state: "failed", step, finished: new Date().toISOString(),
    })]);
    throw error;
  }
}

export const pageTag = "jobs";
async function refreshPages() {
  try { await invalidateByTag(pageTag); }
  catch (error) { console.error("JOBS_PURGE_FAILED", { message:error.message }); }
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
  const meta = JSON.parse(current ?? "null");
  const runs = (history || []).map(value => {
    const run = JSON.parse(value);
    if (run.state === "running" && now - Date.parse(run.started) > leaseSeconds * 1000) run.state = "interrupted";
    return run;
  });
  const overdue = catalogAge(meta?.checked, now) !== "fresh";
  const latest = runs[0]?.state;
  const state = latest === "running" ? "running" : ["failed", "interrupted"].includes(latest) ? latest :
    overdue ? "overdue" : meta.partial ? "partial" : "complete";
  return {
    state, overdue, checked: meta?.checked || null, revision: meta?.revision || null,
    total: meta?.total ?? 0, retentionDays: meta?.retentionDays, supply: meta?.supply ?? null,
    changes: meta?.changes, boards: meta?.boards || [], runs,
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
    } catch (error) {
      const code = failure(error);
      console.error("JOBS_COLLECT_FAILED", { code, message:error.message });
      return res.status(503).json({ error: "Collection failed.", code });
    }
  };
}
