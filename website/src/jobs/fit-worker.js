import { frugal, loadPhrases } from "./catalog.js";
import { openIndex, profileGraph } from "./fit.js";
import { vocabulary } from "./skills.js";

// The feed and its index stay here between requests. Only a request's result
// fields go back to the page, never the postings it already owns.
let feed, latest;

self.onmessage = ({ data }) => {
  if (data.jobs) {
    feed = { feed:data.feed, revision:data.revision };
    // Ask for the other file first, so it comes while the jobs are being put in order.
    // Without a profile yet, someone has just opened the résumé form.
    if (latest?.feed === feed.feed) phrasesFor(feed, latest);
    else if (!latest) ask(feed);
    feed.index = openIndex(data.jobs);
  } else latest = { ...data, graph:profileGraph(data.profile) };
  if (!latest) return;
  if (latest.feed === feed?.feed) rank(latest, feed).catch(error => setTimeout(() => { throw error; }));
  else if (!data.jobs) self.postMessage({ task:latest.task, need:true });
};

// The list knows our own skills. For anything else on a résumé there is one more file. It gets a few seconds, once:
// a list that is already being read doesn't change its order because something came late.
const patience = 4000, stock = new Set(vocabulary.flat().map(name => name.toLowerCase()));
function ask(current) {
  if (current.revision && !frugal()) return current.phrases ||= loadPhrases(current.revision, AbortSignal.timeout(20000)).catch(() => { current.phrases = undefined; });
}
function phrasesFor(current, { graph, profile }) {
  const named = [...graph.nodes.filter(node => node.kind === "skill").map(node => node.label), ...(profile.priorities || "").split(",").map(name => name.trim()).filter(Boolean)];
  if (!named.every(name => stock.has(name.toLowerCase()))) return Promise.race([ask(current), new Promise(done => setTimeout(done, patience))]);
}

async function rank(request, current) {
  const { task, profile, graph, manual } = request, phrases = await phrasesFor(current, request);
  if (request !== latest || current !== feed) return;
  self.postMessage({ task, rows:current.index.rank(profile, graph, { extra:manual, phrases }).map(({ id, matches, fit }) => ({ id, matches, fit })) });
}
