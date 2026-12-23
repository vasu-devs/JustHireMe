import { postingKey, publicId } from "./openingLinks.js";
import { reviewed } from "./reviewed.js";
import { catalogAge, catalogDays, countBoards, day, expiresAt, freshJobs, retentionDays } from "./freshness.js";
import { deviceStore } from "./storage.js";

// The offline copy holds only the public feed, compressed, and lives apart
// from the notebook. Writing it can never hold up a save or a search.
const shelf = "jhm-public-jobs", feedUrl = "/api/openings";
export const recentCatalog = checked => catalogAge(checked) !== "expired";

async function keep(chunks, tag) {
  if (typeof caches === "undefined" || typeof CompressionStream === "undefined") return false;
  const body = new Blob(chunks).stream().pipeThrough(new CompressionStream("gzip"));
  await (await caches.open(shelf)).put(feedUrl, new Response(body, { headers:tag ? { ETag:tag } : {} }));
  // Boards saved before 2027 kept 22 MB of listings beside the notebook.
  const db = await deviceStore();
  db?.transaction("notebook", "readwrite").objectStore("notebook").delete("public-catalog:v1");
  return true;
}

export async function offlineCatalog() {
  if (typeof caches === "undefined") return;
  const saved = await (await caches.open(shelf)).match(feedUrl);
  if (!saved) return;
  const catalog = await readFeed(saved.body.pipeThrough(new DecompressionStream("gzip")));
  return { ...catalog, tag:saved.headers.get("ETag"), failed:true, cached:true };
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

function accept(list, texts) {
  const { jobs: rows, checked, revision, total, boards = [], retentionDays: days } = list;
  if (!Array.isArray(rows) || !recentCatalog(checked) || !/^[a-f0-9-]{36}$/.test(revision)) throw new Error("Invalid feed");
  if (rows.length !== total || new Set(rows.map(row => row.id)).size !== total) throw new Error("Incomplete catalog");
  const jobs = rows.map((job, i) => ({ ...job, description:texts?.[i] ?? "", matches:[], is_open:true })).filter(validLink);
  // One employer in a hundred being unreachable is an ordinary day. Say so
  // only when enough are missing to change what someone would find.
  const missing = boards.filter(board => board.failed).length;
  return pruneCatalog({ checked, boards, jobs, retentionDays:retentionDays(days),
    partial: missing * 10 > boards.length || jobs.length !== total,
    revision: jobs.length === total ? revision : undefined });
}

// Let the page paint and answer clicks between batches of descriptions.
const breathe = () => globalThis.scheduler?.yield ? scheduler.yield() : new Promise(done => setTimeout(done));

// The first line lists every job. The remaining lines hold the descriptions in
// the same order (see server/feed.js). `show` gets the whole list as soon as
// its line arrives. Nothing counts as loaded until the last line does.
async function readFeed(stream, { show, chunks } = {}) {
  const reader = stream.getReader(), decoder = new TextDecoder(), texts = [];
  let rest = "", list, ended = false, parsed = 0;
  function line(text) {
    if (!list) {
      list = JSON.parse(text + "]}");
      const preview = accept(list);
      show?.({ ...preview, preview:true });
    } else if (text === "]}") ended = true;
    else if (text) texts.push(JSON.parse(text.endsWith(",") ? text.slice(0,-1) : text));
  }
  try {
    for (let more = true; more;) {
      const { done, value } = await reader.read();
      more = !done;
      if (value) chunks?.push(value);
      rest += done ? decoder.decode() : decoder.decode(value, { stream:true });
      const lines = rest.split("\n");
      rest = done ? "" : lines.pop();
      for (const text of lines) {
        line(text);
        if ((parsed += text.length) > 1000000) { parsed = 0; await breathe(); }
      }
    }
  } catch (error) {
    reader.cancel().catch(() => {});
    throw error;
  }
  if (!ended || texts.length !== list.jobs.length) throw new Error("Incomplete catalog");
  return accept(list, texts);
}

export async function loadCatalog(signal, { show, stored, kept } = {}) {
  // A single public GET, with no user-selected parameters or credentials.
  const response = await fetch(feedUrl, {
    credentials: "omit", referrerPolicy: "no-referrer", signal, cache: "no-cache", redirect: "error",
  });
  if (!response.ok) throw new Error("Could not refresh employer listings.");
  // Browsers present a revalidated 304 as a 200 with the full cached body.
  // Reuse the copy that is already read instead of parsing it twice.
  const tag = response.headers.get("ETag");
  const prior = tag && await stored;
  if (prior?.revision && prior.tag === tag && recentCatalog(prior.checked)) {
    response.body.cancel().catch(() => {});
    kept?.(prior.revision);
    return pruneCatalog({ ...prior, failed:false });
  }
  const chunks = [];
  const catalog = await readFeed(response.body, { show, chunks });
  if (catalog.revision) keep(chunks, tag).then(saved => { if (saved) kept?.(catalog.revision); }).catch(() => {});
  return catalog;
}

// Show graph matches immediately. Never block the notebook on a model download.
let last;
export function rankedCatalog(catalog, profile, graph, manual) {
  const key = JSON.stringify([profile, manual]);
  if (last?.catalog === catalog && last.key === key) return last.pending;
  forgetRanking();
  const jobs = [...catalog.jobs, ...manual];
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  const task = last = { catalog, key, pending, cancel: () => resolve({ jobs: catalog.jobs }) };
  function publish({ jobs = task.jobs, state, provisional=false }) {
    if (task !== last) return;
    const result = { jobs: jobs.slice(0, catalog.jobs.length), manual: jobs.slice(catalog.jobs.length), state, provisional };
    if (state !== "loading") task.worker?.terminate();
    task.pending = Promise.resolve(result);
    task.provisional = provisional;
    if (task.jobs) window.dispatchEvent(new Event("jhm-ranking"));
    else resolve(result);
    task.jobs = jobs;
  }
  async function fallback() {
    const { buildIndex } = await import("./fit.js");
    publish({ jobs: task.jobs && !task.provisional ? task.jobs : buildIndex(jobs)(profile, graph), state: "unavailable" });
  }
  try {
    const worker = task.worker = new Worker(new URL("./fit-worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({data}) => {
      if (!data.jobs) return publish(data);
      if (data.jobs.length !== jobs.length || data.jobs.some((row,i)=>row.id !== jobs[i].id)) {
        worker.terminate();
        return fallback();
      }
      publish({state:data.state,provisional:data.provisional,
        jobs:data.jobs.map((row,i)=>row.fit ? {...jobs[i],fit:row.fit,matches:row.matches} : jobs[i])});
    };
    worker.onerror = event => {
      event.preventDefault();
      fallback();
    };
    worker.postMessage({ jobs, publicCount: catalog.jobs.length, profile, graph });
  } catch {
    fallback();
  }
  return pending;
}

export function forgetRanking() {
  last?.worker?.terminate();
  last?.cancel();
  last = null;
}
