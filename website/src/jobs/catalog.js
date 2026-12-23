import { postingKey, publicId } from "./openingLinks.js";
import { reviewed } from "./reviewed.js";
import { countBoards, expiresAt, freshJobs, retentionDays } from "./freshness.js";
import { deviceStore } from "./storage.js";

// This key only receives the public, unranked catalog. Never write a board,
// saved or manually entered jobs, or the ranking worker's result here.
const snapshotKey = "public-catalog:v1";
const maxAge = 48 * 60 * 60 * 1000;
export function recentCatalog(checked) {
  const age = Date.now() - Date.parse(checked);
  return age >= -5 * 60 * 1000 && age < maxAge;
}
export async function rememberCatalog(catalog) {
  if (!catalog.revision || catalog.preview || catalog.failed || !recentCatalog(catalog.checked)) return false;
  const db = await deviceStore();
  if (!db) return false;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("notebook", "readwrite");
    const store = tx.objectStore("notebook");
    const prior = store.get(snapshotKey);
    prior.onsuccess = () => {
      if (!recentCatalog(prior.result?.checked) || Date.parse(prior.result.checked) <= Date.parse(catalog.checked)) store.put(catalog, snapshotKey);
    };
    tx.oncomplete = () => resolve(true);
    tx.onabort = () => reject(tx.error);
  });
}

export async function offlineCatalog() {
  const db = await deviceStore();
  if (!db) return;
  const catalog = await new Promise((resolve,reject) => {
    const read = db.transaction("notebook").objectStore("notebook").get(snapshotKey);
    read.onsuccess = () => resolve(read.result);
    read.onerror = () => reject(read.error);
  });
  if (!catalog || !recentCatalog(catalog.checked)) return;
  // Recheck the approved destinations and expiry of any reviewed listings.
  const jobs = catalog.jobs.filter(validLink);
  return pruneCatalog({ ...catalog, jobs, revision: jobs.length === catalog.jobs.length ? catalog.revision : undefined,
    partial: catalog.partial || jobs.length !== catalog.jobs.length,
    failed: true, cached: true });
}

export function pruneCatalog(catalog, now = Date.now()) {
  if (now >= Date.parse(catalog.checked) + maxAge) return { jobs: [], failed: true };
  const jobs = freshJobs(catalog.jobs, catalog.retentionDays, now);
  if (jobs.length === catalog.jobs.length) return catalog;
  return { ...catalog, jobs, boards: countBoards(catalog.boards || [], jobs) };
}

export function nextExpiry(catalog) {
  return catalog.jobs.reduce((next, job) => Math.min(next, expiresAt(job, catalog.retentionDays)),
    Date.parse(catalog.checked) + maxAge);
}

function validLink(job) {
  if (job.provider === "reviewed") return reviewed.some(row => row.id === job.id && row.url === job.url && Date.parse(row.expires) > Date.now());
  const key = postingKey(job.url);
  if (!job.provider) return key?.provider === "ashby"; // Pre-migration cache.
  return key?.provider === job.provider && key.slug === job.source &&
    job.id === publicId(key);
}

// The first line ends between array elements. Read only a bounded prefix on
// a second stream branch. The original response still passes all checks.
async function firstScreen(reader, show, signal) {
  const decoder = new TextDecoder();
  let text = "";
  try {
    while (text.length < 512 * 1024 && !signal?.aborted) {
      const {done, value} = await reader.read();
      if (done || signal?.aborted) return;
      text += decoder.decode(value, {stream:true});
      const end = text.indexOf("\n");
      if (end < 0) continue;
      const data = JSON.parse(text.slice(0,end) + "]}");
      if (data.jobs.length !== 20 || !Number.isInteger(data.total) || data.total <= 20 || !data.revision) return;
      const preview = validateCatalog({...data, total:20});
      if (preview.revision && preview.jobs.length) show({...preview, preview:true});
      return;
    }
  } finally {
    // Awaiting cancellation would wait for the other branch to finish.
    reader.cancel().catch(() => {});
  }
}

export async function loadCatalog(signal, {show, stored} = {}) {
  // A single public GET, with no user-selected parameters or credentials.
  const response = await fetch("/api/openings", {
    credentials: "omit", referrerPolicy: "no-referrer", signal, cache: "no-cache", redirect: "error",
  });
  if (!response.ok) throw new Error("Could not refresh employer listings.");
  // Browsers present a revalidated 304 as a 200 with the full cached
  // body. Reuse the already validated snapshot instead of decoding twice.
  const tag = response.headers?.get("ETag");
  if (tag && stored) {
    const prior = await stored;
    if (prior?.revision && prior.tag === tag && recentCatalog(prior.checked)) {
      response.body?.cancel().catch(() => {});
      return pruneCatalog({...prior, failed:false});
    }
  }
  if (show && response.headers?.get("X-JHM-Preview") === "20" && response.body?.getReader) {
    // A bad prefix must never prevent loading a valid full response.
    firstScreen(response.clone().body.getReader(), show, signal).catch(() => {});
  }
  const catalog = validateCatalog(await response.json());
  if (tag && catalog.revision) catalog.tag = tag;
  return catalog;
}

function validateCatalog(data) {
  const { jobs: rows, checked, partial, pages = 1, revision, total, boards = [],
    retentionDays: days } = data;
  if (pages !== 1 || !Array.isArray(rows) || !recentCatalog(checked) ||
      (revision && (!/^[a-f0-9-]{36}$/.test(revision) || !Number.isInteger(total)))) throw new Error("Invalid feed");
  if (total !== undefined && (rows.length !== total || new Set(rows.map(row => row.id)).size !== total))
    throw new Error("Incomplete catalog");
  const trusted = rows.filter(validLink).map(job => ({ ...job, matches: [], is_open: true }));
  return pruneCatalog({ checked, partial: partial || trusted.length !== rows.length,
    revision: total === trusted.length ? revision : undefined,
    boards, jobs: trusted, retentionDays: retentionDays(days) });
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
