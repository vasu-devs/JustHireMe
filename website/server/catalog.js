import { grouped } from "./delivery.js";
import { randomUUID } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { redis, redisScript } from "../api/_counter.js";
import { sources, readBoard } from "./sources.js";
import { listingFacts } from "./listingFacts.js";
import { reviewed } from "../src/jobs/reviewed.js";

import { countBoards, day as DAY, expiresAt, freshJobs, retentionDays } from "../src/jobs/freshness.js";

const windowDays = () => retentionDays(process.env.JOB_RETENTION_DAYS);
const ROOT = "jhm:openings:v2:";
export const keys = {
  legacy: ROOT + "current",
  current: ROOT + "central:current",
  lease: ROOT + "central:lease",
  runs: ROOT + "central:runs",
  slot: ROOT + "central:slot:",
};
const parts = (id, i) => ROOT + id + ":" + i;
const lifetime = 4 * DAY / 1000;
const factsVersion = 1;

export async function collect(previous, now = Date.now(), read = readBoard, targets = sources, retryFailed = false, days = windowDays()) {
  days = retentionDays(days);
  const checked = new Date(now).toISOString();
  const old = new Map(previous?.jobs.map(job => [job.id, job]));
  const bySource = new Map();
  for (const job of old.values()) {
    const key = job.provider + ":" + job.source;
    if (!bySource.has(key)) bySource.set(key, []);
    bySource.get(key).push(job);
  }
  const previousBoards = new Map(previous?.boards.map(board => [board.key, board]));
  const signal = AbortSignal.timeout(39000);
  // Start detail-heavy boards early and interleave platforms so a slow
  // platform cannot monopolise the initial batch or starve smaller feeds.
  const groups = new Map();
  for (const [i,source] of targets.entries()) {
    if (!groups.has(source.provider)) groups.set(source.provider,[]);
    groups.get(source.provider).push([i,source]);
  }
  const queues = [...groups.values()], schedule = [];
  while (schedule.length < targets.length) {
    for (const queue of queues) if (queue.length) schedule.push(queue.shift());
  }
  const pending = schedule.values(), results = [];
  async function worker() {
    for (const [i, source] of pending) {
      const { provider, slug, company } = source;
      const key = provider + ":" + slug;
      const boardDays = Math.min(days, retentionDays(source.windowDays));
      const last = previousBoards.get(key);
      const cached = bySource.get(key) || [];
      if (retryFailed && last && !last.failed && last.verified?.slice(0, 10) === checked.slice(0, 10)) {
        results[i] = { rows: cached, board: { ...last, attempts: 0 } };
        continue;
      }
      let rows, attempts = 0, reason = "deadline";
      const stats = {};
      for (let attempt = 0; attempt < 2 && !signal.aborted; attempt++) {
        attempts++;
        try { rows = await read(source, now, signal, stats, boardDays); break; }
        catch (error) {
          reason = signal.aborted ? "deadline" : error.name === "TimeoutError" ? "timeout" :
            typeof error.retry === "boolean" ? error.code : "network";
          if (error.retry === false || ["smartrecruiters","workday"].includes(source.provider)) break;
          if (!attempt && read === readBoard && !signal.aborted)
            await new Promise(resolve=>setTimeout(resolve,250));
        }
      }
      const failed = !rows;
      const prior = last?.verified;
      const verified = failed ? prior || null : checked;
      if (failed) rows = verified && now - Date.parse(verified) < 2 * DAY
        ? cached : [];
      results[i] = { rows, board: { key, company, verified, failed, attempts, windowDays:boardDays, ...stats, ...(failed ? {reason} : {}), count: rows.length } };
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, targets.length) }, worker));
  const boards = results.map(item => item.board);
  const jobs = new Map();
  for (const { rows, board } of results) {
    for (const job of rows) {
      const prior = old.get(job.id);
      const firstSeen = prior?.firstSeen || checked;
      // A re-scrape or a publisher editing the same opening cannot reset its age.
      const posted = Date.parse(prior?.posted) < Date.parse(job.posted) ? prior.posted : job.posted;
      const listing = { ...job, posted, firstSeen, stale: board.failed };
      // Carry the shorter deadline through stale fallback, HTTP cache and
      // offline devices, even when the publisher edits the posting date.
      if (board.windowDays < days) {
        listing.expires = new Date(expiresAt(listing,board.windowDays)).toISOString();
      }
      if (board.failed) listing.staleUntil = new Date(Date.parse(board.verified) + 2 * DAY).toISOString();
      jobs.set(job.id, listing);
    }
  }
  // Only explicitly reviewed public fields enter a snapshot. Never import inbox records here.
  const urls = new Set([...jobs.values()].map(job => job.url));
  for (const job of reviewed) {
    if (!job.id.startsWith("reviewed:") || !/^https:\/\//.test(job.url) || urls.has(job.url) ||
      !(Date.parse(job.posted) <= now && Date.parse(job.expires) > now)) continue;
    jobs.set(job.id, { ...job, provider: "reviewed", firstSeen: old.get(job.id)?.firstSeen || checked });
    urls.add(job.url);
  }

  const rows = freshJobs([...jobs.values()], days, now).sort((a, b) => b.posted.localeCompare(a.posted));
  const changes = { added: 0, removed: 0, expired: 0, carried: 0 };
  for (const job of rows) {
    if (!old.has(job.id)) changes.added++;
    if (job.stale) changes.carried++;
  }
  const active = new Set(rows.map(job => job.id));
  const unavailable = new Set(boards.filter(board => board.failed).map(board => board.key));
  for (const job of old.values()) {
    if (active.has(job.id)) continue;
    if (expiresAt(jobs.get(job.id) || job, days) <= now ||
      unavailable.has(job.provider + ":" + job.source)) changes.expired++;
    else changes.removed++;
  }
  return { checked, retentionDays: days, previousCheck: previous?.checked, boards: countBoards(boards, rows), changes, partial: unavailable.size > 0, jobs: rows };
}

// Pages are internal to the database. Bound decompression and keep Redis writes below 1 MB.
export function pack(jobs) {
  const pages = [];
  function add(rows) {
    const json = JSON.stringify(rows);
    const data = Buffer.byteLength(json) < 3000000 ? gzipSync(json).toString("base64") : null;
    if (data && data.length < 850000) pages.push(data);
    else {
      if (rows.length <= 1) throw new Error("Oversized listing");
      const mid = Math.ceil(rows.length / 2);
      add(rows.slice(0, mid));
      add(rows.slice(mid));
    }
  }
  add(jobs);
  if (pages.length > 32) throw new Error("Snapshot exceeds page budget");
  return pages;
}

export async function readPart(revision, part, store = redis) {
  if (!/^[a-f0-9-]{36}$/.test(revision) || !Number.isInteger(part) || part < 0 || part >= 32) throw new Error("Invalid page");
  const data = await store(["GET", parts(revision, part)]);
  if (!data) throw new Error("Missing page");
  return JSON.parse(gunzipSync(Buffer.from(data, "base64")).toString());
}

export async function publish(snapshot, token, store = redis, script = redisScript, report = {}) {
  const { jobs, ...meta } = snapshot;
  const packed = pack(grouped(jobs.map(listingFacts)));
  const revision = randomUUID();
  const manifest = { ...meta, factsVersion, revision, pages: packed.length, total: jobs.length };
  await Promise.all(packed.map(async (data, i) => {
    if (await store(["SET", parts(revision, i), data, "EX", lifetime]) !== "OK") throw new Error("Page write failed");
  }));
  // Swap only when all pages are durable and this collector still owns the lease.
  const ok = await script(`
    if redis.call('get', KEYS[1]) ~= ARGV[1] then return 0 end
    redis.call('lset', KEYS[3], 0, ARGV[4])
    redis.call('set', KEYS[2], ARGV[2], 'EX', ARGV[3])
    redis.call('del', KEYS[1])
    return 1`, [keys.lease, keys.current, keys.runs], [token, JSON.stringify(manifest), lifetime - 86400,
    JSON.stringify({ ...report, revision, total: jobs.length, finished: new Date().toISOString() })]);
  if (!ok) throw new Error("Collection superseded");
  return manifest;
}

export function due(meta, now, recovery = false) {
  if (!meta || meta.checked.slice(0, 10) !== new Date(now).toISOString().slice(0, 10)) return true;
  return recovery && Boolean(meta.partial);
}

// One committed revision per response. The browser never deals with storage
// chunks, chooses a revision or triggers a scrape.
export async function readSnapshot(meta, store = redis) {
  if (!Number.isInteger(meta.pages) || meta.pages < 1 || meta.pages > 32) throw new Error("Invalid page count");
  const pages = await Promise.all(Array.from({ length: meta.pages }, (_, i) => readPart(meta.revision, i, store)));
  const jobs = pages.flat();
  if (jobs.length !== meta.total || new Set(jobs.map(job => job.id)).size !== meta.total)
    throw new Error("Incomplete catalog");
  return { ...meta, jobs };
}

export async function activeCatalog(store = redis, now = Date.now(), meta, days = windowDays()) {
  if (meta === undefined) meta = JSON.parse(await store(["GET", keys.current]));
  const age = now - Date.parse(meta?.checked);
  if (!(age >= -300000 && age < 2 * DAY)) throw new Error("No recent catalog");
  const snapshot = await readSnapshot(meta, store);
  const active = freshJobs(snapshot.jobs, days, now);
  // Read existing snapshots without a migration or an extra scrape.
  const jobs = meta.factsVersion === factsVersion ? active : active.map(listingFacts);
  return { ...meta, partial: meta.partial || age >= 26 * 3600000, retentionDays: days,
    boards: countBoards(meta.boards, jobs), jobs, total: jobs.length, pages: 1 };
}
