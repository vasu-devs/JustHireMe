import { carryOver } from "./carryover.js";
import { discoverCareers } from "./careers.js";
import { discoverExa, mergeDiscovery } from "./exa.js";
import { sources } from "./boards.js";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { invalidateByTag } from "@vercel/functions";
import { catalogAge, day } from "../src/jobs/freshness.js";
import { collect, due } from "./catalog.js";
import { bundled, failure, handOut, pause, publish, stored } from "./archive.js";
import { store as database } from "./store.js";

// Longer than a run takes, so a killed one cannot overlap the next. It writes about 50 MB over a home line.
const leaseSeconds = 1800;
const recoveryHour = 4;

// Reads every employer and stores a new list. The maintainer's laptop runs this at night (scripts/nightly.mjs).
export async function runCollection({ recovery = false, now = Date.now(), store = database, spare = bundled, read, targets, exaKey } = {}) {
  const started = new Date(now).toISOString();
  const prior = await store.call("catalog");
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
  const slot = started.slice(0, 10) + ":" + phase;
  const report = { phase, started, state: "running" };
  // One attempt per slot, even if the schedule is delivered twice. The running
  // record stays if the process is killed, so status can report a timeout.
  const action = await store.call("claim", { token, slot, known:prior?.revision ?? null, report, seconds:leaseSeconds });
  if (action !== "claimed") {
    if (!["attempted", "running", "changed"].includes(action)) throw new Error("Cannot reserve a run");
    return { action, catalog: await store.call("catalog") };
  }

  let step = "restore";
  try {
    // Carry over first-seen dates. A damaged revision must not permanently
    // prevent a fresh scan, so fall back to the copy shipped with the release.
    let previous;
    if (prior) try { previous = await stored(prior, store, null).jobs(); }
    catch { report.rebuilt = true; }
    const copy = previous ? null : await spare();
    if (copy) previous = await copy.jobs();
    step = "collect";
    const [snapshot, discovery, exa] = await Promise.all([
      collect(previous, now, read, targets, recovery && Boolean(prior)),
      !read && !targets && !recovery ? discoverCareers().catch(()=>({failed:true})) : null,
      phase === "daily" && exaKey !== undefined ? discoverExa(now, exaKey).catch(()=>({state:"unavailable"})) : null,
    ]);
    if (discovery || exa) report.discovery = mergeDiscovery(discovery, exa);
    report.checked = snapshot.boards.filter(board => board.attempts > 0).length;
    report.failed = snapshot.boards.filter(board => board.failed).map(board => board.key);
    report.sources = snapshot.boards.length;
    if (report.failed.length === report.sources) throw new Error("All boards failed");
    const alone = !previous;
    // Packing the new list needs the room.
    previous = null;
    if (expansion && (alone || snapshot.boards.every(board=>existing.has(board.key) || board.failed)))
      throw new Error("Expansion unavailable");
    step = "publish";
    const catalog = await publish({ ...snapshot, supply: supplySummary(snapshot, now) }, token, { store, prior,
      report: { ...report, changes: snapshot.changes, state: snapshot.partial ? "partial" : "complete" } });
    return { action: "published", catalog };
  } catch (error) {
    await store.call("fail", { token, report: { ...report, state: "failed", step, finished: new Date().toISOString() } });
    throw error;
  }
}

// Vercel's part: hand visitors the list the laptop stored. It never visits an employer.
export async function passOn({ store = database, refresh = refreshPages } = {}) {
  const catalog = await store.call("catalog");
  if (!catalog?.sizes) throw new Error("No recent catalog");
  if (await store.recall(passed) === catalog.revision) return { action:"current", catalog };
  await handOut(catalog, store);
  await refresh();
  await store.keep(passed, catalog.revision, 48 * 3600);
  return { action:"passed on", catalog };
}
const passed = "passed-on";

export const pageTag = "jobs";
async function refreshPages() {
  // Other instances may still remember the last list. Wait them out, or the
  // edge would fetch that one again and hold it for a day.
  await wait(pause);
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

export async function collectionStatus(store = database, now = Date.now()) {
  const { catalog: meta, runs } = await store.call("status");
  for (const run of runs) {
    if (run.state === "running" && now - Date.parse(run.started) > leaseSeconds * 1000) run.state = "interrupted";
  }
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

export async function newList(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).end();
  if (process.env.CRON_SECRET && req.headers.authorization !== "Bearer " + process.env.CRON_SECRET)
    return res.status(401).end();
  try {
    const { action, catalog:{ revision, total, checked } } = await passOn();
    await carryOver();
    return res.status(200).json({ action, revision, total, checked });
  } catch (error) {
    const code = failure(error);
    console.error("JOBS_PASS_ON_FAILED", { code, message:error.message });
    return res.status(503).json({ error: "The new list could not be passed on.", code });
  }
}
