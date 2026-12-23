import { buildIndex, firstMatches, shortlist } from "./fit.js";
import { embed } from "./embeddings.js";

// The browser already owns all descriptions. Return only the result fields,
// preserving input order for both public jobs and private manual entries.
const send = (rows,state,provisional=false) => self.postMessage({
  state, provisional, jobs:rows.map(({id, matches, fit})=>({id,matches,fit})),
});

self.onmessage = async ({ data: { jobs, profile, graph, publicCount } }) => {
  if (publicCount > 800) send(firstMatches(jobs, publicCount, profile, graph),"loading",true);
  const rank = buildIndex(jobs);
  const initial = rank(profile, graph);
  send(initial,"loading");
  try {
    const indices = shortlist(initial, publicCount);
    const vectors = await embed(graph, indices.map(i => jobs[i]), indices.length === jobs.length ? publicCount : 0);
    const aligned = [], requirements = [];
    indices.forEach((index, i) => {
      aligned[index] = vectors.jobs[i];
      requirements[index] = vectors.requirements[i];
    });
    send(rank(profile, graph, { ...vectors, jobs: aligned, requirements }, initial),"ready");
  } catch (error) {
    console.warn("Local embedding unavailable", error.name);
    self.postMessage({ state: "unavailable" });
  }
};
