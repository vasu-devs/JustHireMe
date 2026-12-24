import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { catalogAge, expiresAt } from "../src/jobs/freshness.js";
import { slugId } from "../src/jobs/publicLinks.js";
import { landingPages } from "./discovery.js";
import { decodeFeed, encodeFeed } from "./feed.js";
import { listingFacts } from "./listingFacts.js";
import { store as database } from "./store.js";

// Each collection is one immutable revision, stored in the shapes it is read:
//   <revision>.feed.br   a file, the compressed feed the board downloads
//   <revision>.index.br  a file, listings with a public page, without descriptions
//   jhm.pages            one row per public job page
// The catalog row names the live revision. A request reads only what it renders.
// Never make a page load the feed: that cost 5 MB for every crawler visit.
const chunk = 600000;
const squeeze = value => brotliCompressSync(JSON.stringify(value), { params:{ [constants.BROTLI_PARAM_QUALITY]:9 } });
const expand = value => JSON.parse(brotliDecompressSync(value));

export async function publish(snapshot, token, { store = database, prior, report = {} } = {}) {
  const jobs = snapshot.jobs.map(listingFacts);
  const revision = randomUUID();
  const meta = { ...snapshot, jobs:undefined, revision, total:jobs.length };
  const pages = landingPages(jobs);
  await store.save(revision + ".feed.br", encodeFeed({ ...meta, jobs }));
  await store.save(revision + ".index.br", squeeze(pages.map(({ description, ...row }) => row)));

  let rows = [], size = 0;
  const flush = async () => {
    if (rows.length && !await store.call("add_pages", { token, revision, rows })) throw new Error("Collection superseded");
    rows = [];
    size = 0;
  };
  for (const job of pages) {
    const row = [job.id, squeeze(job).toString("base64")];
    if (size + row[1].length > chunk) await flush();
    rows.push(row);
    size += row[1].length + 100;
  }
  await flush();

  // Swap only when every part is stored and this collector still owns the lease.
  const done = { ...report, revision, total:jobs.length, finished:new Date().toISOString() };
  if (!await store.call("publish", { token, meta, report:done })) throw new Error("Collection superseded");
  // The previous revision stays for requests already reading it.
  await store.tidy([revision, prior?.revision].filter(Boolean))
    .catch(error => console.error("JOBS_TIDY_FAILED", { message:error.message }));
  return meta;
}

export function stored(meta, store = database) {
  return {
    meta,
    body:() => store.file(meta.revision + ".feed.br"),
    index:() => hold(meta.revision, "index", async () => expand(await store.file(meta.revision + ".index.br"))),
    async listing(slug) {
      const id = slugId(slug);
      // A made-up address can decode to anything. Postgres refuses control characters.
      if (!id || /[\u0000-\u001f]/.test(id)) return undefined;
      const value = await store.call("page", { revision:meta.revision, id });
      return value ? expand(Buffer.from(value, "base64")) : undefined;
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
    /\b40[13]\b|unauthori/i.test(text) ? "STORE_AUTH" :
    /store missing|could not find the function|bucket not found/i.test(text) ? "STORE_SETUP" :
    /missing|incomplete|invalid|no recent/i.test(text) ? "STORE_DATA" : "STORE_UNREACHABLE";
}

// Remember the manifest for a minute on a warm instance, and both files for as
// long as their revision is the live one. A failed read of the manifest is
// remembered too, so an outage is not hammered.
const pause = 60000;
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

async function latest(store, now) {
  if (now - checkedAt >= pause || now < checkedAt) {
    checkedAt = now;
    manifest = (async () => {
      const meta = store.ready ? await store.call("catalog") : null;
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
