import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { redis, redisPipeline, redisScript } from "../api/_counter.js";
import { catalogAge, day, expiresAt } from "../src/jobs/freshness.js";
import { slugId } from "../src/jobs/publicLinks.js";
import { landingPages } from "./discovery.js";
import { decodeFeed, encodeFeed } from "./feed.js";
import { listingFacts } from "./listingFacts.js";

// Each collection is one immutable revision, stored in the shapes it is read:
//   <revision>:feed:<n>  the compressed feed the board downloads
//   <revision>:index     listings with a public page, without descriptions
//   <revision>:jobs      one record per public job page
// `current` names the live revision. A request reads only what it renders.
// Never make a page load the feed: that cost 5 MB for every crawler visit.
const ROOT = "jhm:openings:v3:";
export const keys = {
  current: ROOT + "current",
  lease: ROOT + "lease",
  runs: ROOT + "runs",
  slot: ROOT + "slot:",
};
const lifetime = 9 * day / 1000;
const chunk = 600000;
const name = (revision, part) => ROOT + revision + ":" + part;

const squeeze = value => brotliCompressSync(JSON.stringify(value),
  { params:{ [constants.BROTLI_PARAM_QUALITY]:9 } }).toString("base64");
const expand = value => JSON.parse(brotliDecompressSync(Buffer.from(value, "base64")));

export async function publish(snapshot, token, { store = redis, pipe = redisPipeline, script = redisScript,
  prior, report = {} } = {}) {
  const jobs = snapshot.jobs.map(listingFacts);
  const revision = randomUUID();
  const meta = { ...snapshot, jobs:undefined, revision, total:jobs.length };
  const body = encodeFeed({ ...meta, jobs });
  const parts = Math.ceil(body.length / chunk);
  if (parts > 32) throw new Error("Snapshot exceeds its size budget");
  const manifest = { ...meta, parts };

  for (let i = 0; i < parts; i++) {
    const data = body.subarray(i * chunk, (i + 1) * chunk).toString("base64");
    if (await store(["SET", name(revision,"feed:"+i), data, "EX", lifetime]) !== "OK") throw new Error("Feed write failed");
  }
  const pages = landingPages(jobs);
  const index = squeeze(pages.map(({ description, ...row }) => row));
  if (await store(["SET", name(revision,"index"), index, "EX", lifetime]) !== "OK") throw new Error("Index write failed");
  const hash = name(revision,"jobs");
  let command = ["HSET", hash], size = 0;
  const flush = async () => {
    if (command.length > 2) await store(command);
    command = ["HSET", hash];
    size = 0;
  };
  for (const job of pages) {
    const value = squeeze(job);
    if (size + value.length > chunk) await flush();
    command.push(job.id, value);
    size += value.length + 100;
  }
  await flush();
  if (pages.length) await store(["EXPIRE", hash, lifetime]);

  // Swap only when every part is durable and this collector still owns the lease.
  const swapped = await script(`
    if redis.call('get', KEYS[1]) ~= ARGV[1] then return 0 end
    redis.call('lset', KEYS[3], 0, ARGV[4])
    redis.call('set', KEYS[2], ARGV[2], 'EX', ARGV[3])
    redis.call('del', KEYS[1])
    return 1`, [keys.lease, keys.current, keys.runs], [token, JSON.stringify(manifest), lifetime,
    JSON.stringify({ ...report, revision, total:jobs.length, finished:new Date().toISOString() })]);
  if (!swapped) throw new Error("Collection superseded");
  // Requests already reading the previous revision can finish; it need not
  // occupy storage for another week.
  if (prior?.revision && prior.parts) await pipe([
    ...Array.from({ length:prior.parts }, (_,i) => "feed:"+i), "index", "jobs",
  ].map(part => ["EXPIRE", name(prior.revision,part), 3600])).catch(() => {});
  return manifest;
}

export function stored(meta, store = redis) {
  const get = async part => {
    const value = await store(["GET", name(meta.revision,part)]);
    if (!value) throw new Error("Missing " + part);
    return value;
  };
  return {
    meta,
    async body() {
      if (!Number.isInteger(meta.parts) || meta.parts < 1 || meta.parts > 32) throw new Error("Invalid part count");
      const parts = await Promise.all(Array.from({ length:meta.parts }, (_,i) => get("feed:"+i)));
      return Buffer.concat(parts.map(part => Buffer.from(part, "base64")));
    },
    index: async () => expand(await get("index")),
    async listing(slug) {
      const value = await store(["HGET", name(meta.revision,"jobs"), slugId(slug)]);
      return value ? expand(value) : undefined;
    },
  };
}

// `npm run collect` writes this file and every release carries a copy, so an
// unavailable store shows a slightly older board instead of an empty one.
export const snapshotFile = new URL("../data/openings.br", import.meta.url);
let shipped;
export function bundled(file = snapshotFile) {
  return shipped ||= (async () => {
    let body;
    try { body = await readFile(file); } catch { return null; }
    const { jobs, ...meta } = decodeFeed(body);
    const pages = landingPages(jobs);
    const links = new Map(pages.map(job => [job.id, job]));
    return { meta, body:async () => body, index:async () => pages, listing:async slug => links.get(slugId(slug)), shipped:true };
  })();
}

export function failure(error) {
  const text = String(error?.message || error);
  return /limit|quota|exceed/i.test(text) ? "STORE_QUOTA" :
    /\b40[13]\b|unauthori|WRONGPASS|NOAUTH/i.test(text) ? "STORE_AUTH" :
    /missing|incomplete|invalid|no recent/i.test(text) ? "STORE_DATA" : "STORE_UNREACHABLE";
}

// Remember the manifest for a minute on a warm instance, and one feed body per
// revision. A failed read is remembered too, so an outage is not hammered.
const pause = 60000;
let manifest, checkedAt = -Infinity, held;
export function forget() { manifest = held = undefined; checkedAt = -Infinity; }

async function latest(store, now) {
  if (now - checkedAt >= pause || now < checkedAt) {
    checkedAt = now;
    manifest = (async () => {
      const meta = JSON.parse(await store(["GET", keys.current]) ?? "null");
      if (!meta || catalogAge(meta.checked, now) === "expired") throw new Error("No recent catalog");
      return meta;
    })();
    manifest.catch(error => console.error("JOBS_STORE_FAILED", { code:failure(error), message:error.message }));
  }
  return stored(await manifest, store);
}

export async function readArchive(view, { store = redis, now = Date.now(), spare = bundled } = {}) {
  let reason;
  try { return await view(await latest(store, now)); }
  catch (error) {
    reason = failure(error);
    if (!/no recent catalog/i.test(error.message)) console.error("JOBS_READ_FAILED", { code:reason, message:error.message });
  }
  const copy = await spare();
  if (!copy || catalogAge(copy.meta.checked, now) === "expired")
    throw Object.assign(new Error("No recent catalog"), { code:reason });
  return view(copy);
}

export async function feedBody(catalog) {
  if (held?.revision !== catalog.meta.revision) {
    const pending = held = { revision:catalog.meta.revision, body:catalog.body() };
    pending.body.catch(() => { if (held === pending) held = undefined; });
  }
  return held.body;
}

// The earliest moment a rendered page would show an expired listing.
export function until(rows, meta) {
  return rows.reduce((next, job) => Math.min(next, expiresAt(job, meta.retentionDays)), Infinity);
}
