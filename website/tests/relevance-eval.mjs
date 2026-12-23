// node tests/relevance-eval.mjs <local JSON catalog>
import { readFileSync } from "node:fs";
import { buildIndex } from "../src/jobs/fit.js";
import { scenarios } from "./relevance-profiles.mjs";

const { jobs, revision } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const rank = buildIndex(jobs);
const results = scenarios.map(({profile, field}) => {
  const top = rank(profile).sort((a,b)=> b.fit.score-a.fit.score).slice(0,5);
  return { goal:profile.goal, titleHits:top.filter(job=>field.test(job.title)).length,
    top: top.map(({title,company,location,id,fit})=>({title,company,location,id,concerns:fit.concerns})) };
});
console.log(JSON.stringify({revision, total:jobs.length, titleHits:results.reduce((n,r)=>n+r.titleHits,0), results}, null,2));
