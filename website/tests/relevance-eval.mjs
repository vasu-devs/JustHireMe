// Rank a real board for eight people and list their first five jobs:
//   node tests/relevance-eval.mjs [catalog.json] [--additional]     data/openings.br by default
import { readFileSync } from "node:fs";
import { snapshotFile } from "../server/archive.js";
import { decodeFeed } from "../server/feed.js";
import { buildIndex } from "../src/jobs/fit.js";
import { additional, scenarios } from "./relevance-profiles.mjs";

const args = process.argv.slice(2), file = args.find(arg => !arg.startsWith("--"));
const { jobs, revision } = file ? JSON.parse(readFileSync(file, "utf8")) : decodeFeed(readFileSync(snapshotFile));
const rank = buildIndex(jobs, process.env.RANK_AT ? Date.parse(process.env.RANK_AT) : Date.now());
const results = (args.includes("--additional") ? additional : scenarios).map(({profile, field}) => {
  const ordered = rank(profile).sort((a,b)=> b.fit.score-a.fit.score), top = ordered.slice(0,5);
  const hits = n => ordered.slice(0,n).filter(job=>field.test(job.title)).length;
  return { goal:profile.goal, titleHits:hits(5), hitsAt10:hits(10), hitsAt20:hits(20),
    top: top.map(({title,company,location,id,fit})=>({title,company,location,id,concerns:fit.concerns})) };
});
console.log(JSON.stringify({revision, total:jobs.length, titleHits:results.reduce((n,r)=>n+r.titleHits,0), results}, null,2));
