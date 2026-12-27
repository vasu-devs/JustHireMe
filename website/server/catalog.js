import { createHash } from "node:crypto";
import { sources, readBoard } from "./sources.js";
import { exchangeRates } from "./exchange.js";
import { reviewed } from "../src/jobs/reviewed.js";
import { countBoards, day as DAY, expiresAt, freshJobs, retentionDays } from "../src/jobs/freshness.js";

// Two months. A job leaves sooner, the day its employer takes it down.
const windowDays = () => retentionDays(process.env.JOB_RETENTION_DAYS || 60);

export async function collect(previous, now = Date.now(), read = readBoard, targets = sources, retryFailed = false, days = windowDays(), budget = 120000) {
  days = retentionDays(days);
  const checked = new Date(now).toISOString();
  const exchange = read === readBoard ? exchangeRates(now, previous?.exchange) : previous?.exchange;
  const old = new Map(previous?.jobs.map(job => [job.id, job]));
  const bySource = new Map();
  for (const job of old.values()) {
    const key = job.provider + ":" + job.source;
    if (!bySource.has(key)) bySource.set(key, []);
    bySource.get(key).push(job);
  }
  const previousBoards = new Map(previous?.boards.map(board => [board.key, board]));
  const signal = AbortSignal.timeout(budget);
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
      const boardDays = source.windowDays ? Math.min(days, source.windowDays) : days;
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
        try { rows = await read(source, now, signal, stats, boardDays, new Map(cached.map(job => [job.id, job]))); break; }
        catch (error) {
          reason = signal.aborted ? "deadline" : error.name === "TimeoutError" ? "timeout" :
            typeof error.retry === "boolean" ? error.code : "network";
          if (error.retry === false || source.provider === "workday") break;
          if (!attempt && read === readBoard && !signal.aborted)
            await new Promise(resolve=>setTimeout(resolve,250));
        }
      }
      const failed = !rows;
      const prior = last?.verified;
      const verified = failed ? prior || null : checked;
      // Half of what some employers list is older than we show. Let go of it now: the run has only so much memory.
      if (rows) rows = rows.filter(job => now < expiresAt(job, boardDays));
      if (failed) rows = verified && now - Date.parse(verified) < 2 * DAY
        ? cached : [];
      results[i] = { rows, board: { key, company, verified, failed, attempts, windowDays:boardDays, ...stats, ...(failed ? {reason} : {}), count: rows.length } };
    }
  }
  await Promise.all(Array.from({ length: Math.min(10, targets.length) }, worker));
  const boards = results.map(item => item.board);
  const jobs = new Map(), postings = new Map();
  for (const { rows, board } of results) {
    for (const job of rows) {
      const prior = old.get(job.id);
      // Some employers publish the same opening several times over. Show it
      // once, under the ID people may already have saved.
      if (job.description) {
        const same = createHash("sha256").update([job.company, job.title, job.location, job.workplace, job.description].join("\n")).digest("base64");
        const twin = postings.get(same);
        if (twin && (old.has(twin) || !prior)) continue;
        if (twin) jobs.delete(twin);
        postings.set(same, job.id);
      }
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
  return { checked, exchange:await exchange, retentionDays: days, previousCheck: previous?.checked, boards: countBoards(boards, rows), changes, partial: unavailable.size > 0, jobs: rows };
}

export function due(meta, now, recovery = false) {
  if (!meta || meta.checked.slice(0, 10) !== new Date(now).toISOString().slice(0, 10)) return true;
  // Try again for boards that didn't answer, not for ones that no longer exist.
  return recovery && (meta.boards || []).some(board => board.failed && board.reason !== "not-found");
}
