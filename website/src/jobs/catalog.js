import { adopt } from "./facts.js";
import { postingKey, publicId } from "./openingLinks.js";
import { reviewed } from "./reviewed.js";
import { catalogAge, catalogDays, countBoards, day, expiresAt, freshJobs, retentionDays } from "./freshness.js";
import { homeCountry } from "./places.js";
import { deviceStore } from "./storage.js";
import { rankingOverrides } from "./searchLimits.js";

// The offline copy holds only what was downloaded, compressed, and lives apart
// from the notebook. Writing it can never hold up a save or a search.
const shelf = "jhm-public-jobs", listUrl = "/api/openings";
const partUrl = (revision, at) => listUrl + "?part=" + at + "&revision=" + revision;
export const recentCatalog = checked => catalogAge(checked) !== "expired";
const open = async () => typeof caches === "undefined" || typeof CompressionStream === "undefined" ? null : caches.open(shelf);

// Compressing happens on the thread that answers taps, so it goes in small sips.
const sips = () => new TransformStream({ async transform(chunk, out) {
  for (let at = 0; at < chunk.length; at += 65536) { out.enqueue(chunk.subarray(at, at + 65536)); await breathe(); }
} });
async function keep(address, body, tag) {
  const cache = await open();
  if (!cache) return false;
  await cache.put(address, new Response(new Blob([body]).stream().pipeThrough(sips()).pipeThrough(new CompressionStream("gzip")), { headers:tag ? { ETag:tag } : {} }));
  return true;
}
// Descriptions are shown first and kept after, one part at a time.
let keeping = Promise.resolve();
async function kept(address) {
  const saved = await (await open())?.match(address);
  return saved && { tag:saved.headers.get("ETag"), body:saved.body.pipeThrough(new DecompressionStream("gzip")) };
}

// The list goes in last, once the descriptions that were asked for are beside
// it. Until then the one from last time stays whole.
async function keepList(body, tag, revision) {
  await keeping;
  if (!await keep(listUrl, body, tag)) return false;
  const cache = await open();
  for (const { url } of await cache.keys()) if (url.includes("?part=") && !url.endsWith("&revision=" + revision)) await cache.delete(url);
  // Boards saved before 2027 kept 22 MB of listings beside the notebook.
  const db = await deviceStore();
  db?.transaction("notebook", "readwrite").objectStore("notebook").delete("public-catalog:v1");
  db?.transaction("notebook", "readwrite").objectStore("notebook").delete("ranking");
  return true;
}

export async function offlineCatalog() {
  const saved = await kept(listUrl).catch(() => null);
  if (!saved) return;
  let catalog = accept(await new Response(saved.body).json());
  // The rest is read when it is wanted, from here if it was ever downloaded.
  for (const at of nearby(catalog)) {
    const part = await kept(partUrl(catalog.revision, at));
    if (part) catalog = withText(catalog, [at], await fill(catalog, await readPart(part.body, catalog.revision)));
  }
  return { ...catalog, tag:saved.tag, failed:true, cached:true };
}

export async function forgetCatalog() {
  if (typeof caches !== "undefined") await caches.delete(shelf);
}

export function pruneCatalog(catalog, now = Date.now()) {
  if (catalogAge(catalog.checked, now) === "expired") return { jobs: [], failed: true };
  const jobs = freshJobs(catalog.jobs, catalog.retentionDays, now);
  if (jobs.length === catalog.jobs.length) return catalog;
  return { ...catalog, jobs, boards: countBoards(catalog.boards || [], jobs) };
}

export function nextExpiry(catalog) {
  return catalog.jobs.reduce((next, job) => Math.min(next, expiresAt(job, catalog.retentionDays)),
    Date.parse(catalog.checked) + catalogDays * day);
}

function validLink(job) {
  if (job.provider === "reviewed") return reviewed.some(row => row.id === job.id && row.url === job.url && Date.parse(row.expires) > Date.now());
  const key = postingKey(job.url);
  return !!key && key.provider === job.provider && key.slug === job.source && job.id === publicId(key);
}

function accept(list) {
  const { jobs: rows, checked, revision, total, parts, boards = [], retentionDays: days } = list;
  if (!Array.isArray(rows) || !Array.isArray(parts) || !recentCatalog(checked) || !/^[a-f0-9-]{36}$/.test(revision)) throw new Error("Invalid feed");
  if (rows.length !== total || parts.reduce((sum, part) => sum + part.jobs, 0) !== total || new Set(rows.map(row => row.id)).size !== total) throw new Error("Incomplete catalog");
  // Jobs are listed part by part, so its place in the list says where a job's description is.
  let at = 0, end = parts[0]?.jobs;
  const facts = adopt(list), jobs = rows.map((job, i) => {
    while (i >= end) end += parts[++at].jobs;
    return { ...job, n:i, facts:facts ? job.facts : undefined, part:at, description:"", matches:[], is_open:true };
  }).filter(validLink), whole = jobs.length === total;
  // One employer in a hundred being unreachable is an ordinary day. Say so
  // only when enough are missing to change what someone would find.
  const failed = boards.filter(board => board.failed).length;
  return pruneCatalog({ checked, boards, jobs, retentionDays:retentionDays(days), revision, whole, facts, exchange:list.exchange,
    places:parts.map(part => part.place), missing:parts.map((_, i) => i),
    partial: failed * 10 > boards.length || !whole });
}

// Someone who asked their browser to save data gets what they open and nothing else.
export const frugal = () => !!globalThis.navigator?.connection?.saveData;
// The list says what each job asks for, so a résumé is compared with all of them at once. A list from before it did waits for every posting.
export const arriving = catalog => !catalog.facts && (!!catalog.preview || !!catalog.missing?.length && !catalog.stuck && !frugal());

// The parts someone needs first: their own country, and jobs open to more than one.
export function nearby({ places, missing }, home = homeCountry()) {
  const own = places.includes(home) ? home : "other";
  return home ? missing.filter(at => places[at] === own || places[at] === "any") : missing;
}

// Give the jobs their descriptions. A job keeps its object unless it gained one,
// so nothing already worked out about the others is thrown away.
async function fill(catalog, text) {
  const filled = new Map();
  let since = performance.now();
  for (const job of catalog.jobs) {
    if (job.description || !text.has(job.id)) continue;
    const row = { ...job, description:text.get(job.id) };
    // Older compact facts can disagree with their descriptions. Read them in short batches while the part loads.
    rankingOverrides(row);
    filled.set(job.id, row);
    if (performance.now() - since >= 8) { await breathe(); since = performance.now(); }
  }
  return filled;
}
export function withText(catalog, parts, filled) {
  if (!parts.some(at => catalog.missing?.includes(at))) return catalog;
  return { ...catalog, jobs:catalog.jobs.map(job => filled.get(job.id) || job), missing:catalog.missing.filter(at => !parts.includes(at)) };
}

// Its part has come without it. A copy lent during an outage doesn't know the newest jobs (see server/archive.js).
export const absent = (catalog, job) => job.part !== undefined && !!catalog.missing && !catalog.missing.includes(job.part) && !catalog.jobs.find(row => row.id === job.id)?.description;

// Let the page show the list, paint and answer clicks between batches of
// descriptions. A plain timer waits its turn behind them. scheduler.yield()
// comes back ahead of the browser's own store, which the list waits for.
const breathe = () => new Promise(done => setTimeout(done));

// One description a line, each with its job's ID (see server/feed.js). Nothing
// counts until the last line arrives.
async function readPart(stream, revision, chunks, heard) {
  const reader = stream.getReader(), decoder = new TextDecoder(), text = new Map();
  let rest = "", head, ended = false, parsed = 0;
  function line(words) {
    if (!head) {
      head = JSON.parse(words + "]}");
      if (head.revision !== revision) throw new Error("Another day’s descriptions");
    } else if (words === "]}") ended = true;
    else if (words) text.set(...JSON.parse(words.endsWith(",") ? words.slice(0,-1) : words));
  }
  try {
    for (let more = true; more;) {
      const { done, value } = await reader.read();
      heard?.();
      more = !done;
      if (value) chunks?.push(value);
      rest += done ? decoder.decode() : decoder.decode(value, { stream:true });
      const lines = rest.split("\n");
      rest = done ? "" : lines.pop();
      for (const words of lines) {
        line(words);
        if ((parsed += words.length) > 250000) { parsed = 0; await breathe(); }
      }
    }
  } catch (error) {
    reader.cancel().catch(() => {});
    throw error;
  }
  if (!ended) throw new Error("Incomplete descriptions");
  return text;
}

// Public GETs, without credentials. The only thing an address ever says is which country's descriptions
// are wanted, or the file about skills that is the same for everyone. Never which job, search or skill.
//
// Home and phone lines drop things. A connection that breaks is tried twice more, and one that says nothing
// for this long is dropped and tried once more. What the server itself answers is final.
const silence = 12000, pauses = [400, 1500];
async function ask(address, signal, cache, read) {
  for (let turn = 0;; turn++) {
    const call = new AbortController(), stop = () => call.abort();
    let timer;
    const heard = () => { clearTimeout(timer); timer = setTimeout(stop, silence); };
    signal?.throwIfAborted();
    signal?.addEventListener("abort", stop);
    heard();
    try {
      const response = await fetch(address, { credentials: "omit", referrerPolicy: "no-referrer", signal:call.signal, cache, redirect: "error" });
      heard();
      if (!response.ok) throw Object.assign(new Error("Could not refresh employer listings."), { status:response.status });
      return await read(response, heard);
    } catch (error) {
      // Browsers call a broken connection a TypeError, whether it breaks before the answer or halfway through it.
      const hung = call.signal.aborted, broken = error instanceof TypeError;
      if (signal?.aborted || turn >= (hung ? 1 : broken ? pauses.length : 0)) throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
    }
    await new Promise(done => setTimeout(done, pauses[turn]));
  }
}

async function words(response, heard) {
  const reader = response.body.getReader(), decoder = new TextDecoder();
  for (let text = "";;) {
    const { done, value } = await reader.read();
    heard();
    if (done) return text + decoder.decode();
    text += decoder.decode(value, { stream:true });
  }
}

// Read some parts, from this device if they are here. What comes back goes to
// `withText`, along with the list as it is by then.
export async function loadText(catalog, parts, signal) {
  const found = new Map();
  await Promise.all(parts.map(async at => {
    const address = partUrl(catalog.revision, at), saved = await kept(address).catch(() => null);
    let text = saved && await readPart(saved.body, catalog.revision).catch(() => null);
    if (!text) {
      let chunks;
      text = await ask(address, signal, "no-store", (response, heard) => readPart(response.body, catalog.revision, chunks = [], heard));
      keeping = keeping.then(() => keep(address, new Blob(chunks))).catch(() => {});
    }
    for (const [id, words] of text) found.set(id, words);
  }));
  return fill(catalog, found);
}

// Which jobs ask for the skills our own list doesn't know (see server/phrases.js), read by the ranking worker.
export async function loadPhrases(revision, signal) {
  const address = partUrl(revision, "skills"), saved = await kept(address).catch(() => null);
  if (saved) return (await new Response(saved.body).json()).phrases;
  const body = await ask(address, signal, "no-store", words), found = JSON.parse(body);
  if (found.revision !== revision) throw new Error("Another day’s skills");
  keep(address, body).catch(() => {});
  return found.phrases;
}

export async function loadCatalog(signal, { show, stored, kept:done } = {}) {
  for (let again = false;; again = true) {
    let tag, prior, catalog;
    const body = await ask(listUrl, signal, again ? "reload" : "no-cache", async (response, heard) => {
      // Browsers present a revalidated 304 as a 200 with the full cached body.
      // Reuse the copy that is already read instead of parsing it twice.
      tag = response.headers.get("ETag");
      prior = tag && await stored;
      if (!prior?.revision || prior.tag !== tag || !recentCatalog(prior.checked)) return words(response, heard);
      response.body.cancel().catch(() => {});
    });
    if (body === undefined) catalog = pruneCatalog({ ...prior, failed:false, stuck:undefined });
    else {
      catalog = accept(JSON.parse(body));
      if (!catalog.facts) show?.({ ...catalog, preview:true });
    }
    // A list that says what the jobs ask for is enough to draw and rank them all. The postings nearby come after it.
    const near = catalog.facts ? [] : nearby(catalog);
    try { catalog = withText(catalog, near, near.length ? await loadText(catalog, near, signal) : new Map()); }
    catch (error) {
      if (signal?.aborted) throw error;
      // A new collection went out between the two. Take its list, once.
      if (error.status === 404 && !again) continue;
      // Every job is still there to read by title, employer and place.
      return { ...catalog, stuck:true };
    }
    if (!body) done?.(catalog.revision);
    else if (catalog.whole) keepList(body, tag, catalog.revision).then(saved => { if (saved) done?.(catalog.revision); }).catch(() => {});
    return catalog;
  }
}
