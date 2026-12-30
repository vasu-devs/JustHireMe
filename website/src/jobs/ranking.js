import { arriving } from "./catalog.js";
import { openIndex, profileGraph } from "./fit.js";
import { phrasesFor } from "./phrases.js";
import { rankingOverrides } from "./searchLimits.js";

// Ranking runs in one worker that lives as long as it is being used. It takes
// the feed once, so a new or edited profile only pays for its own comparison.
const idle = 5 * 60000;
let engine, last, timer, count = 0;
const unnamed = new WeakMap();
const catalogOverrides = new WeakMap();

function correctionsFor(jobs) {
  if (catalogOverrides.has(jobs)) return catalogOverrides.get(jobs);
  const rows = new Map();
  for (const job of jobs) {
    const overrides = rankingOverrides(job);
    if (overrides) rows.set(job.id, overrides);
  }
  const corrections = { rows, key:rows.size ? JSON.stringify([...rows]) : "" };
  catalogOverrides.set(jobs, corrections);
  return corrections;
}

// A collection keeps its ranking as jobs age out or details arrive unless the matcher learns a new constraint.
function feedOf(catalog) {
  if (catalog.revision) return catalog.facts ? catalog.revision + correctionsFor(catalog.jobs).key : [catalog.revision, ...catalog.missing || []].join(":");
  if (!unnamed.has(catalog.jobs)) unnamed.set(catalog.jobs, "feed-" + ++count);
  return unnamed.get(catalog.jobs);
}

function stop() {
  clearTimeout(timer);
  engine?.worker.terminate();
  engine = null;
}

function rest() {
  clearTimeout(timer);
  timer = setTimeout(stop, idle);
}

function start() {
  if (engine) return engine;
  const worker = new Worker(new URL("./fit-worker.js", import.meta.url), { type:"module" });
  const current = engine = { worker };
  worker.onmessage = ({ data }) => { if (current === engine) receive(data); };
  worker.onerror = event => {
    event.preventDefault();
    if (current !== engine) return;
    stop();
    if (last && !last.rows) rankHere(last);
  };
  return engine;
}

// What the matcher needs. With the facts from the list it needs no descriptions.
function slim(catalog) {
  const { rows:corrected } = correctionsFor(catalog.jobs);
  return catalog.jobs.map(job => {
    const { id, n, title, company, location, workplace, commitment, description, posted, stale, years, only, onlyCountries, indiaAreas, facts } = job;
    return { id, n, title, company, location, workplace, commitment, posted, stale, years, only,
      ...(onlyCountries ? { onlyCountries } : {}), ...(indiaAreas ? { indiaAreas } : {}),
      ...(facts ? { facts } : { description }), ...corrected.get(id) };
  });
}
function sendFeed(catalog) {
  const feed = feedOf(catalog);
  if (engine.feed === feed) return;
  engine.feed = feed;
  engine.worker.postMessage({ feed, revision:catalog.facts && catalog.revision, jobs:slim(catalog) });
}

// Someone opened the résumé form. Have the jobs there by the time they save.
export function prepareRanking(catalog) {
  if (!catalog?.checked || arriving(catalog) || !catalog.jobs.length) return;
  try {
    start();
    sendFeed(catalog);
    rest();
  } catch { /* Ranking falls back to this page when workers are unavailable. */ }
}

function receive({ task, need, rows }) {
  if (task !== last?.task) return;
  if (need) return sendFeed(last.catalog);
  publish(last, rows);
}

function publish(task, rows) {
  if (task !== last) return;
  task.rows = new Map(rows.map(row => [row.id, row]));
  rest();
  task.resolve();
}

async function rankHere(task) {
  const { catalog, profile, manual } = task, graph = profileGraph(profile), phrases = await phrasesFor(catalog.facts && catalog.revision, { graph, profile });
  if (task === last) publish(task, openIndex(slim(catalog)).rank(profile, graph, { extra:manual, phrases }));
}

export async function rankedCatalog(catalog, profile, manual) {
  const key = JSON.stringify([feedOf(catalog), profile, manual]);
  let task = last;
  if (task?.key !== key) {
    forgetRanking();
    clearTimeout(timer);
    task = last = { key, task:++count, catalog, profile, manual };
    task.pending = new Promise(done => { task.resolve = done; });
    try {
      start().worker.postMessage({ task:task.task, feed:feedOf(catalog), profile, manual });
    } catch {
      rankHere(task);
    }
  }
  await task.pending;
  // Overview and list read the same result. Join it to the jobs once.
  if (task.view?.of !== catalog) {
    const join = job => {
      const row = task.rows?.get(job.id);
      return row ? { ...job, fit:row.fit, matches:row.matches } : job;
    };
    task.view = { of:catalog, jobs:catalog.jobs.map(join), manual:manual.map(join) };
  }
  return task.view;
}

// `everything` also drops the worker, which still holds the last profile.
export function forgetRanking(everything) {
  last?.resolve();
  last = null;
  if (everything) stop();
}
