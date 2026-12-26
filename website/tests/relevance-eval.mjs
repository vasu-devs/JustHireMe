// Rank a real board for eight people and list their first five jobs:
//   node tests/relevance-eval.mjs [catalog.json]     data/openings.br by default
import { readFileSync } from "node:fs";
import { snapshotFile } from "../server/archive.js";
import { decodeFeed } from "../server/feed.js";
import { buildIndex } from "../src/jobs/fit.js";
import { scenarios } from "./relevance-profiles.mjs";

const { jobs, revision } = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], "utf8")) : decodeFeed(readFileSync(snapshotFile));
const rank = buildIndex(jobs);
const results = scenarios.map(({profile, field}) => {
  const top = rank(profile).sort((a,b)=> b.fit.score-a.fit.score).slice(0,5);
  return { goal:profile.goal, titleHits:top.filter(job=>field.test(job.title)).length,
    top: top.map(({title,company,location,id,fit})=>({title,company,location,id,concerns:fit.concerns})) };
});
console.log(JSON.stringify({revision, total:jobs.length, titleHits:results.reduce((n,r)=>n+r.titleHits,0), results}, null,2));
