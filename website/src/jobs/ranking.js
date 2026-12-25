// Ranking runs in one worker that lives as long as it is being used. It reads
// the feed once, so a new or edited profile only pays for its own comparison.
// The finished ranking is kept beside the notebook and is reused on return.
const idle = 5 * 60000;
let engine, last, timer, count = 0;
const unnamed = new WeakMap();

// Jobs age out of the list all day. The same collection keeps its ranking.
function feedOf(catalog) {
  if (catalog.revision) return [catalog.revision, ...catalog.missing || []].join(":");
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
    if (last && last.state !== "ready") rankHere(last);
  };
  return engine;
}

function sendFeed(catalog) {
  const feed = feedOf(catalog);
  if (engine.feed === feed) return;
  engine.feed = feed;
  engine.worker.postMessage({ feed, jobs:catalog.jobs.map(({ id, title, company, location, workplace, commitment, description, posted, stale }) =>
    ({ id, title, company, location, workplace, commitment, description, posted, stale })) });
}

// Someone opened the résumé form. Have the jobs read by the time they save.
export function prepareRanking(catalog) {
  if (!catalog?.checked || catalog.preview || !catalog.jobs.length) return;
  try {
    start();
    sendFeed(catalog);
    rest();
  } catch { /* Ranking falls back to this page when workers are unavailable. */ }
}

function receive({ task, need, rows, state, provisional = false }) {
  if (task !== last?.task) return;
  if (need) return sendFeed(last.catalog);
  publish(last, { rows, state, provisional });
}

function publish(task, { rows, state, provisional }) {
  if (task !== last) return;
  const first = !task.rows;
  task.rows = new Map([...(provisional || first ? [] : task.rows), ...(rows || []).map(row => [row.id, row])]);
  task.state = state;
  task.provisional = provisional;
  task.view = null;
  if (state !== "loading") rest();
  if (first) task.resolve();
  else window.dispatchEvent(new Event("jhm-ranking"));
}

async function rankHere(task) {
  if (task.rows && !task.provisional) return publish(task, { state:"unavailable", provisional:false });
  const { openIndex, profileGraph, promising } = await import("./fit.js");
  const { jobs } = task.catalog, index = openIndex(jobs), scope = promising(jobs, task.profile);
  let until = performance.now() + 30;
  for (const i of scope) {
    index.read(i);
    if (performance.now() < until) continue;
    await new Promise(done => setTimeout(done));
    if (task !== last) return;
    until = performance.now() + 30;
  }
  const rows = index.rank(task.profile, profileGraph(task.profile), undefined, undefined, index.rank.read(task.manual), scope);
  publish(task, { rows, state:"unavailable", provisional:false });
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
      start().worker.postMessage({ task:task.task, feed:feedOf(catalog), saved:!!catalog.revision && !catalog.missing?.length && !catalog.erased, profile, manual });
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
    task.view = { of:catalog, jobs:catalog.jobs.map(join), manual:manual.map(join), state:task.state, provisional:task.provisional };
  }
  return task.view;
}

// `everything` also drops the worker, which still holds the last profile.
export function forgetRanking(everything) {
  last?.resolve();
  last = null;
  if (everything) stop();
}
