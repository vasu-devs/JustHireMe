import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { catalogAge, expiresAt } from "../src/jobs/freshness.js";
import { slugId } from "../src/jobs/publicLinks.js";
import { landingPages } from "./discovery.js";
import { decodeFeed, encodeFeed } from "./feed.js";
import { listingFacts } from "./listingFacts.js";
import { store as database } from "./store.js";

// Each collection is one immutable revision, stored in the shapes it is read:
//   feed.0, feed.1 …     the compressed feed the board downloads, in slices
//   index                listings with a public page, without descriptions
//   pages.0 … pages.255  the same listings in full, shelved by ID
// The catalog row names the live revision. A request reads only what it renders,
// and looks in Vercel's cache first. If every crawler visit reached the database,
// it would never sleep, and Neon's free plan counts the hours it is awake.
const slice = 1200000, shelves = 256, hour = 3600;
// What visitors may read from the database itself. 140 MB a day stays inside
// the free 5 GB a month.
const dailyKilobytes = 140000;
const shelf = id => "pages." + createHash("sha256").update(id).digest()[0] % shelves;
const squeeze = value => brotliCompressSync(JSON.stringify(value), { params:{ [constants.BROTLI_PARAM_QUALITY]:9 } });
const expand = value => JSON.parse(brotliDecompressSync(value));

export async function publish(snapshot, token, { store = database, report = {} } = {}) {
  const jobs = snapshot.jobs.map(listingFacts);
  const revision = randomUUID();
  const meta = { ...snapshot, jobs:undefined, revision, total:jobs.length };
  const pages = landingPages(jobs), files = new Map();
  const feed = encodeFeed({ ...meta, jobs });
  for (let from = 0; from < feed.length; from += slice) files.set("feed." + files.size, feed.subarray(from, from + slice));
  meta.slices = files.size;
  files.set("index", squeeze(pages.map(({ description, ...row }) => row)));
  const shelved = Map.groupBy(pages, job => shelf(job.id));
  for (let i = 0; i < shelves; i++) files.set("pages." + i, squeeze(shelved.get("pages." + i) || []));

  for (const [name, bytes] of files) {
    const body = bytes.toString("base64");
    if (!await store.call("add_file", { token, revision, name, body })) throw new Error("Collection superseded");
    await store.keep(revision + "/" + name, body, 48 * hour);
  }
  // Swap only when every part is stored and this collector still owns the lease.
  // The previous revision stays for requests already reading it.
  const done = { ...report, revision, total:jobs.length, finished:new Date().toISOString() };
  if (!await store.call("publish", { token, meta, report:done })) throw new Error("Collection superseded");
  await store.keep("catalog", meta, 6 * hour);
  return meta;
}

// `most` caps what visitors read in a day. The nightly run passes null, for no cap.
export function stored(meta, store = database, most = dailyKilobytes) {
  const { revision } = meta;
  async function file(name) {
    let body = await store.recall(revision + "/" + name);
    if (!body) {
      body = await store.call("file", { revision, name, most });
      if (!body) throw new Error("Stored file missing");
      console.log("STORE_READ", { name, kilobytes:Math.round(body.length / 1000) });
      await store.keep(revision + "/" + name, body, 48 * hour);
    }
    return Buffer.from(body, "base64");
  }
  return {
    meta,
    body:async () => Buffer.concat(await Promise.all(Array.from({ length:meta.slices }, (_, i) => file("feed." + i)))),
    index:() => hold(revision, "index", async () => expand(await file("index"))),
    async listing(slug) {
      const id = slugId(slug);
      return id ? expand(await file(shelf(id))).find(job => job.id === id) : undefined;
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
    /\b28(?:P01|000)\b/.test(text) ? "STORE_AUTH" :
    /store missing|\b(?:3F000|42883|42P01)\b/i.test(text) ? "STORE_SETUP" :
    /missing|incomplete|invalid|no recent/i.test(text) ? "STORE_DATA" : "STORE_UNREACHABLE";
}

// Remember the manifest for a minute on a warm instance, and the feed and index
// for as long as their revision is the live one. A failed read of the manifest
// is remembered too, so an outage is not hammered.
export const pause = 60000;
let manifest, checkedAt = -Infinity, held;
export function forget() { manifest = held = undefined; checkedAt = -Infinity; }
function hold(revision, part, read) {
  if (held?.revision !== revision) held = { revision };
  const kept = held;
  if (!kept[part]) {
    kept[part] = read();
    kept[part].catch(() => { delete kept[part]; });
  }
  return kept[part];
}

async function current(store) {
  const kept = await store.recall("catalog");
  if (kept) return kept;
  const found = await store.call("catalog");
  if (found) await store.keep("catalog", found, 6 * hour);
  return found;
}

async function latest(store, now) {
  if (now - checkedAt >= pause || now < checkedAt) {
    checkedAt = now;
    manifest = (async () => {
      const meta = store.ready ? await current(store) : null;
      if (!meta || catalogAge(meta.checked, now) === "expired") throw new Error("No recent catalog");
      return meta;
    })();
    manifest.catch(error => console.error("JOBS_STORE_FAILED", { code:failure(error), message:error.message }));
  }
  return stored(await manifest, store);
}

export async function readArchive(view, { store = database, now = Date.now(), spare = bundled } = {}) {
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

export const feedBody = catalog => hold(catalog.meta.revision, "feed", () => catalog.body());

// The earliest moment a rendered page would show an expired listing.
export function until(rows, meta) {
  return rows.reduce((next, job) => Math.min(next, expiresAt(job, meta.retentionDays)), Infinity);
}
