import { openIndex, profileGraph } from "./fit.js";
import { phrasesFor, prepare } from "./phrases.js";

// The feed and its index stay here between requests. Only a request's result
// fields go back to the page, never the postings it already owns.
let feed, latest;

self.onmessage = ({ data }) => {
  if (data.jobs) {
    feed = { feed:data.feed, revision:data.revision };
    // Ask for the file of skills first, so it comes while the jobs are being put in order.
    if (latest?.feed === feed.feed) phrasesFor(feed.revision, latest);
    else if (!latest) prepare(feed.revision);
    feed.index = openIndex(data.jobs);
  } else latest = { ...data, graph:profileGraph(data.profile) };
  if (!latest) return;
  if (latest.feed === feed?.feed) rank(latest, feed).catch(error => setTimeout(() => { throw error; }));
  else if (!data.jobs) self.postMessage({ task:latest.task, need:true });
};

async function rank(request, current) {
  const { task, profile, graph, manual } = request, phrases = await phrasesFor(current.revision, request);
  if (request !== latest || current !== feed) return;
  self.postMessage({ task, rows:current.index.rank(profile, graph, { extra:manual, phrases }).map(({ id, matches, fit }) => ({ id, matches, fit })) });
}
