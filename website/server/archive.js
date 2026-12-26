import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { withFacts } from "../src/jobs/facts.js";
import { reader } from "../src/jobs/fit.js";
import { catalogAge, expiresAt } from "../src/jobs/freshness.js";
import { slugId } from "../src/jobs/publicLinks.js";
import { landingPages } from "./discovery.js";
import { decodeFeed, joinFeed, splitFeed } from "./feed.js";
import { listingFacts } from "./listingFacts.js";
import { minePhrases } from "./phrases.js";
import { store as database } from "./store.js";

// Each collection is one immutable revision, stored in the shapes it is read:
//   list.0 …             the compressed list the board downloads, in slices
//   text.0.0, text.1.0 … its descriptions, one country at a time (see feed.js)
//   skills.0 …           which jobs ask for the skills our own list doesn't know (see phrases.js)
//   index                listings with a public page, without descriptions
//   pages.0 … pages.255  the same listings in full, shelved by ID
// The catalog row names the live revision. A request reads only what it renders,
// and looks in Vercel's cache first. If every crawler visit reached the database,
// it would never sleep, and Neon's free plan counts the hours it is awake.
const slice = 1200000, shelves = 256, hour = 3600;
// Vercel's cache outlives a release. When one reads the jobs differently, give this a new name, and publish the list again
// before it goes live: the release then looks for the new list instead of being handed the one before it.
const live = "catalog.kinds";
// What visitors may read from the database itself. 140 MB a day stays inside
// the free 5 GB a month.
const dailyKilobytes = 140000;
const shelf = id => "pages." + createHash("sha256").update(id).digest()[0] % shelves;
const squeeze = value => brotliCompressSync(JSON.stringify(value), { params:{ [constants.BROTLI_PARAM_QUALITY]:9 } });
const expand = value => JSON.parse(brotliDecompressSync(value));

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
  await store.keep(live, meta, 6 * hour);
  return meta;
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
    meta,
    list:() => hold(revision, "list", () => joined("list", sizes.list)),
    // Nothing is read for a revision or a part that doesn't exist.
    async part(at, from) {
      const kept = from === revision ? sizes : from === previous?.revision ? previous : {}, name = at === "skills" ? at : "text." + at, count = at === "skills" ? kept.skills : kept.text?.[at];
      return count && (from === revision ? hold(revision, name, () => joined(name, count)) : joined(name, count, from));
    },
    jobs:async () => joinFeed(await joined("list", sizes.list), await Promise.all(sizes.text.map((count, i) => joined("text." + i, count)))),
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
    const { jobs, phrases, ...meta } = decodeFeed(body);
    const pages = landingPages(jobs);
    const links = new Map(pages.map(job => [job.id, job]));
    let cut;
    const split = () => cut ||= splitFeed({ ...meta, jobs });
    return { meta, shipped:true, list:async () => split().list, part:async (at, from) => from !== meta.revision ? undefined : at === "skills" ? phrases && squeeze({ revision:from, phrases }) : split().parts[at],
      jobs:async () => decodeFeed(body), index:async () => pages, listing:async slug => links.get(slugId(slug)) };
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

// The earliest moment a rendered page would show an expired listing.
export function until(rows, meta) {
  return rows.reduce((next, job) => Math.min(next, expiresAt(job, meta.retentionDays)), Infinity);
}
