import { firstMatches, indexing, profileGraph, shortlist } from "./fit.js";
import { embed, load } from "./embeddings.js";
import { deviceStore } from "./storage.js";

// The feed and its index stay here between requests. Only a request's result
// fields go back to the page, never the descriptions it already owns.
let feed, index, latest;
const fields = ({ id, matches, fit }) => ({ id, matches, fit });
const saving = () => !!navigator.connection?.saveData;
const pause = () => new Promise(done => setTimeout(done));

self.onmessage = ({ data }) => {
  if (data.jobs) {
    feed = data;
    index = read(data.jobs);
    if (latest?.feed === data.feed) rank(latest);
  } else {
    latest = data;
    recall(data);
  }
};

// Read the jobs in short slices, so a profile saved meanwhile is heard at once.
async function read(jobs) {
  const work = indexing(jobs), current = feed;
  for (;;) {
    const until = performance.now() + 40;
    do {
      const { done, value } = work.next();
      if (done) {
        current.read = true;
        if (!saving()) load().catch(() => {});
        return value;
      }
    } while (performance.now() < until);
    await pause();
    if (current !== feed) return;
  }
}

// The same person with the same jobs, matched by this exact build.
const markOf = ({ feed, profile, manual }) => JSON.stringify([self.location.pathname, feed, profile, manual]);

async function recall(request) {
  const kept = request.saved && await stored().catch(() => null);
  if (request !== latest) return;
  if (kept?.mark === markOf(request)) return self.postMessage({ task:request.task, rows:kept.rows, state:"ready" });
  if (feed?.feed === request.feed) rank(request);
  else self.postMessage({ task:request.task, need:true });
}

async function stored() {
  const db = await deviceStore();
  return db && new Promise((resolve, reject) => {
    const get = db.transaction("notebook").objectStore("notebook").get("ranking");
    get.onsuccess = () => resolve(get.result);
    get.onerror = reject;
  });
}

// A tab must not bring back a profile that another tab has just deleted.
async function keep(request, rows) {
  const db = await deviceStore();
  if (!db) return;
  const store = db.transaction("notebook", "readwrite").objectStore("notebook");
  const get = store.get("local");
  get.onsuccess = () => {
    if (JSON.stringify(get.result?.profile) === JSON.stringify(request.profile)) store.put({ mark:markOf(request), rows }, "ranking");
  };
}

async function rank(request) {
  const { task, profile, manual, saved } = request, { jobs } = feed;
  const send = (rows, state, provisional) => self.postMessage({ task, state, provisional, rows:rows?.map(fields) });
  const wanted = () => request === latest;
  const graph = profileGraph(profile), all = [...jobs, ...manual];
  if (!feed.read && jobs.length > 800) send(firstMatches(all, jobs.length, profile, graph).filter(row => row.fit), "loading", true);
  const score = await index;
  if (!score || !wanted()) return;
  const extra = score.read(manual);
  const initial = score(profile, graph, undefined, undefined, extra);
  send(initial, "loading");
  try {
    if (saving()) throw new DOMException("Data saver is on.", "NotAllowedError");
    const indices = shortlist(initial, jobs.length);
    const vectors = await embed(graph, indices.map(i => all[i]), wanted);
    if (!wanted()) return;
    const duties = [], requirements = [];
    indices.forEach((at, i) => {
      duties[at] = vectors.jobs[i];
      requirements[at] = vectors.requirements[i];
    });
    const final = score(profile, graph, { ...vectors, jobs:duties, requirements }, initial, extra);
    // Only the shortlist changed. The page already has the rest.
    send(final.filter((row, i) => row !== initial[i]), "ready");
    if (saved) keep(request, final.map(fields)).catch(() => {});
  } catch (error) {
    if (!wanted()) return;
    console.warn("Local embedding unavailable", error.name);
    send(undefined, "unavailable");
  }
}
