import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { upgradeDuties, withFacts } from "../src/jobs/facts.js";
import { reader } from "../src/jobs/fit.js";
import { catalogAge, expiresAt } from "../src/jobs/freshness.js";
import { slugId } from "../src/jobs/publicLinks.js";
import { landingPages } from "./discovery.js";
import { decodeFeed, joinFeed, lendPart, splitFeed } from "./feed.js";
import { listingFacts, restoreCurrency } from "./listingFacts.js";
import { minePhrases } from "./phrases.js";
import { store as database } from "./store.js";

// Each collection is one immutable revision, stored in the shapes it is read:
//   list.0 …             the compressed list the board downloads, in slices
//   text.0.0, text.1.0 … its descriptions, one country at a time (see feed.js)
//   skills.0 …           which jobs ask for the skills our own list doesn't know (see phrases.js)
//   index                listings with a public page, without descriptions
//   shelf.0 …            the same listings in full, in the order of their IDs
// The catalog row names the live revision. A request reads only what it renders,
// and looks in Vercel's cache first. If every crawler visit reached the database,
// it would never sleep, and Neon's free plan counts the hours it is awake.
const slice = 1200000, shelves = 256, hour = 3600;
// Vercel's cache outlives a release. When one reads the jobs differently, give this a new name, and publish the list again
// before it goes live: the release then looks for the new list instead of being handed the one before it.
const live = "catalog.kinds";
// What visitors may read from the database itself. 120 MB a day, and the 33 MB
// that `handOut` reads each night, stay inside the free 5 GB a month.
const dailyKilobytes = 120000;
const squeeze = value => brotliCompressSync(JSON.stringify(value), { params:{ [constants.BROTLI_PARAM_QUALITY]:9 } });
const expand = value => JSON.parse(brotliDecompressSync(value));

// One employer's postings share most of their words, so neighbours pack into about
// half the room that jobs shelved at random need. `firsts` holds the first ID on each shelf.
function shelve(pages) {
  const rows = [...pages].sort((a, b) => a.id < b.id ? -1 : 1), length = job => (job.description?.length || 0) + 500;
  const room = rows.reduce((sum, job) => sum + length(job), 0) / shelves, cut = [];
  let used = Infinity;
  for (const job of rows) {
    if (used + length(job) > room) { cut.push([]); used = 0; }
    cut.at(-1).push(job);
    used += length(job);
  }
  return { shelved:cut, firsts:cut.map(([job]) => job.id) };
}
function shelfOf(id, firsts) {
  let low = 0, high = firsts.length;
  while (low < high) { const middle = low + high >> 1; if (firsts[middle] <= id) low = middle + 1; else high = middle; }
  return low - 1;
}

// Everything a page needs to rank these jobs. A job carried over from the last collection is read again, like the rest.
export function described(snapshot) {
  const jobs = snapshot.jobs.map(({ facts, ...job }) => listingFacts(job)), feed = withFacts({ ...snapshot, revision:randomUUID(), total:jobs.length, jobs }, reader()), cut = splitFeed(feed, 9);
  return { feed, cut, phrases:minePhrases(cut.rows) };
}

export async function publish(snapshot, token, { store = database, report = {}, prior } = {}) {
  const { feed:{ jobs, facts, ...meta }, cut:{ list, parts }, phrases } = described(snapshot), { revision } = meta;
  const pages = landingPages(jobs.map(({ facts, ...job }) => job)), files = new Map();
  const keep = (name, bytes) => {
    const count = Math.ceil(bytes.length / slice);
    for (let i = 0; i < count; i++) files.set(name + "." + i, bytes.subarray(i * slice, (i + 1) * slice));
    return count;
  };
  meta.sizes = { list:keep("list", list), text:parts.map((bytes, i) => keep("text." + i, bytes)), skills:keep("skills", squeeze({ revision, phrases })) };
  // Someone can hold the last list and still be on their way to its descriptions.
  if (prior?.sizes) meta.previous = { revision:prior.revision, text:prior.sizes.text, skills:prior.sizes.skills };
  // A release from before the split looks for one file, finds none and serves its own copy.
  meta.slices = 1;
  files.set("index", squeeze(pages.map(({ description, ...row }) => row)));
  const { shelved, firsts } = shelve(pages);
  meta.shelves = firsts;
  shelved.forEach((rows, i) => files.set("shelf." + i, squeeze(rows)));

  for (const [name, bytes] of files) {
    const body = bytes.toString("base64");
    if (!await store.call("add_file", { token, revision, name, body })) throw new Error("Collection superseded");
    await store.keep(revision + "/" + name, body, 48 * hour);
  }
  // Swap only when every part is stored and this collector still owns the lease.
  // The previous revision stays for requests already reading it.
  const done = { ...report, revision, total:jobs.length, finished:new Date().toISOString() };
  if (!await store.call("publish", { token, meta, report:done })) throw new Error("Collection superseded");
  return meta;
}

// Puts a stored collection where visitors read it. Vercel's free cache counts what is
// written to it, so descriptions wait until somebody asks for them. The rest goes in now:
// crawlers open pages at all hours, and each would wake the database.
export async function handOut(meta, store = database) {
  const { file } = stored(meta, store, null), { sizes, shelves = [] } = meta;
  const names = [...["list", "skills"].flatMap(part => Array.from({ length:sizes[part] || 0 }, (_, i) => part + "." + i)), "index", ...shelves.map((_, i) => "shelf." + i)];
  for (const name of names) await file(name);
  await store.keep(live, meta, 6 * hour);
}

// `most` caps what visitors read in a day. The nightly run passes null, for no cap.
export function stored(meta, store = database, most = dailyKilobytes) {
  const { revision, sizes, previous } = meta;
  async function file(name, from = revision) {
    let body = await store.recall(from + "/" + name);
    if (!body) {
      body = await store.call("file", { revision:from, name, most });
      if (!body) throw new Error("Stored file missing");
      console.log("STORE_READ", { name, kilobytes:Math.round(body.length / 1000) });
      await store.keep(from + "/" + name, body, 48 * hour);
    }
    return Buffer.from(body, "base64");
  }
  const joined = async (name, count, from) => Buffer.concat(await Promise.all(Array.from({ length:count }, (_, i) => file(name + "." + i, from))));
  return {
    meta, file,
    list:() => hold(revision, "list", () => joined("list", sizes.list)),
    // Nothing is read for a revision or a part that doesn't exist.
    async part(at, from) {
      if (!from) return;
      const kept = from === revision ? sizes : from === previous?.revision ? previous : {}, name = at === "skills" ? at : "text." + at, count = at === "skills" ? kept.skills : kept.text?.[at];
      return count && (from === revision ? hold(revision, name, () => joined(name, count)) : joined(name, count, from));
    },
    jobs:async () => joinFeed(await joined("list", sizes.list), await Promise.all(sizes.text.map((count, i) => joined("text." + i, count)))),
    index:() => hold(revision, "index", async () => expand(await file("index"))),
    async listing(slug) {
      const id = slugId(slug), at = id && meta.shelves ? shelfOf(id, meta.shelves) : -1;
      if (at >= 0) return expand(await file("shelf." + at)).find(job => job.id === id);
      // A collection from before the shelves were in order. Delete this once one from after 27 December 2026 is live.
      if (id && !meta.shelves) return expand(await file("pages." + createHash("sha256").update(id).digest()[0] % shelves)).find(job => job.id === id);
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
    const { jobs:rows, phrases, ...meta } = decodeFeed(body);
    const jobs = rows.map(restoreCurrency);
    const pages = landingPages(jobs);
    const links = new Map(pages.map(job => [job.id, job]));
    let cut;
    const split = () => {
      if (!cut) {
        upgradeDuties({ ...meta, jobs });
        cut = splitFeed({ ...meta, jobs });
      }
      return cut;
    };
    return { meta, shipped:true, list:async () => split().list, part:async (at, from) => from !== meta.revision ? undefined : at === "skills" ? phrases && squeeze({ revision:from, phrases }) : split().parts[at],
      lend:async (list, at) => lendPart(list, at, jobs), jobs:async () => decodeFeed(body), index:async () => pages, listing:async slug => links.get(slugId(slug)) };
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
  const kept = await store.recall(live);
  if (kept) return kept;
  const found = await store.call("catalog");
  if (found) await store.keep(live, found, 6 * hour);
  return found;
}

async function latest(store, now) {
  if (now - checkedAt >= pause || now < checkedAt) {
    checkedAt = now;
    manifest = (async () => {
      const meta = store.ready ? await current(store) : null;
      // A collection from before the list was split is not read. The release's own copy is newer.
      if (!meta?.sizes || catalogAge(meta.checked, now) === "expired") throw new Error("No recent catalog");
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

// Descriptions for one part of a list. When the store refuses them, the release's own copy
// lends those of the jobs it knows, so a new list doesn't leave every posting blank.
export async function readPart(at, revision, { spare = bundled, ...options } = {}) {
  let lent = false;
  const body = await readArchive(async catalog => {
    try { return await catalog.part(at, revision); }
    catch (error) {
      const words = at !== "skills" && catalog.meta.revision === revision && await (await spare())?.lend?.(await catalog.list(), at);
      if (!words) throw error;
      console.error("JOBS_PART_LENT", { code:failure(error), part:at });
      lent = true;
      return words;
    }
  }, { ...options, spare });
  // The list may have come from a release's own copy while the store was away.
  return { lent, body:body || await (await spare())?.part(at, revision) };
}

// The earliest moment a rendered page would show an expired listing.
export function until(rows, meta) {
  return rows.reduce((next, job) => Math.min(next, expiresAt(job, meta.retentionDays)), Infinity);
}
