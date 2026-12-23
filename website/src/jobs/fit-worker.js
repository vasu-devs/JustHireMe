import { openIndex, profileGraph, promising, shortlist } from "./fit.js";
import { embed, load } from "./embeddings.js";
import { knownPlace, placeName } from "./places.js";
import { deviceStore } from "./storage.js";

// The feed and its index stay here between requests. Only a request's result
// fields go back to the page, never the descriptions it already owns.
let feed, latest;
const fields = ({ id, matches, fit }) => ({ id, matches, fit });
const saving = () => !!navigator.connection?.saveData;
const pause = () => new Promise(done => setTimeout(done));

self.onmessage = ({ data }) => {
  if (data.jobs) {
    feed = { ...data, index:openIndex(data.jobs) };
    if (latest?.feed === data.feed) rank(latest);
    else prepare(feed);
  } else {
    latest = data;
    recall(data);
  }
};

// Read jobs in short slices, so a profile saved meanwhile is heard at once.
async function read({ index }, list, wanted) {
  let until = performance.now() + 40;
  for (const i of list) {
    if (index.has(i)) continue;
    index.read(i);
    if (performance.now() < until) continue;
    await pause();
    if (!wanted()) return false;
    until = performance.now() + 40;
  }
  return true;
}

// The form is still open. Start with the jobs near this clock's own city.
async function prepare(current) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  const region = zone.split("/").at(-1).replaceAll("_", " ");
  const done = await read(current, promising(current.jobs, { goal:"", region:knownPlace(region)?.country ? placeName({ country:knownPlace(region).country }) : "" }), () => current === feed && !latest);
  if (done && !saving()) load().catch(() => {});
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
  const { task, profile, manual, saved } = request, current = feed, { jobs, index } = current;
  const send = (rows, state, provisional) => self.postMessage({ task, state, provisional, rows:rows?.map(fields) });
  const wanted = () => request === latest && current === feed;
  const graph = profileGraph(profile), all = [...jobs, ...manual], scope = promising(jobs, profile);
  const score = (vectors, initial, some = scope) => index.rank(profile, graph, vectors, initial, extra, some);
  const extra = index.rank.read(manual);
  // Answer from the likeliest titles while the rest are read.
  if (scope.filter(i => !index.has(i)).length > 600) {
    const first = scope.slice(0, 96);
    if (!await read(current, first, wanted)) return;
    const chosen = new Set(first);
    send(score(undefined, undefined, first).filter((_, i) => i >= jobs.length || chosen.has(i)), "loading", true);
  }
  if (!await read(current, scope, wanted)) return;
  const initial = score();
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
    const final = score({ ...vectors, jobs:duties, requirements }, initial);
    // Only the shortlist changed. The page already has the rest.
    send(final.filter((row, i) => row !== initial[i]), "ready");
    if (saved) keep(request, final.map(fields)).catch(() => {});
  } catch (error) {
    if (!wanted()) return;
    console.warn("Local embedding unavailable", error.name);
    send(undefined, "unavailable");
  }
}
