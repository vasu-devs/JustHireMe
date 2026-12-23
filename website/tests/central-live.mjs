// A read-only check of the hosted board. Does not invoke either collection job.
import assert from "node:assert/strict";
import { loadCatalog } from "../src/jobs/catalog.js";

const origin = "https://justhireme.ai";
const get = globalThis.fetch;
async function status() {
  const response = await get(origin + "/api/collection-status", {signal:AbortSignal.timeout(15000)});
  const result = await response.json();
  assert.ok(response.ok && !result.overdue, "Collector state " + result.state);
  return result;
}

const first = await status();
const pages = [];
globalThis.fetch = async (path, options) => {
  assert.equal(path, "/api/openings");
  assert.equal(options.credentials, "omit");
  assert.equal(options.referrerPolicy, "no-referrer");
  const response = await get(origin + path, options);
  const body = await response.json();
  assert.ok(response.ok);
  assert.equal(body.pages,1);
  assert.equal(body.jobs.length,body.total);
  assert.ok(Number.isInteger(body.retentionDays) && body.retentionDays >= 7 && body.retentionDays <= 30);
  const now=Date.now();
  for (const job of body.jobs) {
    assert.ok(Date.parse(job.posted)<=now && now-Date.parse(job.posted)<body.retentionDays*86400000,job.id);
    if(job.expires) assert.ok(Date.parse(job.expires)>now,job.id);
  }
  pages.push(body.revision);
  return {ok:true, json: async()=>body};
};
const catalog = await loadCatalog(AbortSignal.timeout(48000));
const last = await status();
assert.equal(first.revision,last.revision,"A new run published during the test. Check again after the CDN refresh.");
assert.deepEqual(pages, [last.revision],"Public CDN still has another revision");
assert.equal(last.total,catalog.jobs.length);
assert.equal(last.total,new Set(catalog.jobs.map(job=>job.url)).size);
assert.equal(catalog.checked,last.checked);
assert.equal(last.runs.find(run=>run.revision===last.revision)?.total,last.publishedTotal);
for(const board of last.boards) {
  const count = catalog.jobs.filter(job=>job.provider+":"+job.source===board.key).length;
  assert.equal(count,board.count,board.key);
  if (board.windowDays===7) {
    const rows=catalog.jobs.filter(job=>job.provider+":"+job.source===board.key);
    assert.ok(rows.every(job=>Date.parse(job.expires)<=Date.parse(job.posted)+7*86400000),board.key);
  }
}
const {supply}=last;
const verifiedBoards=new Set(last.boards.filter(b=>b.verified&&!b.failed).map(b=>b.key));
const verified=catalog.jobs.filter(j=>!j.stale&&verifiedBoards.has(j.provider+":"+j.source));
const count=rows=>({jobs:rows.length,employers:new Set(rows.map(j=>j.company)).size});
assert.deepEqual(supply.verified,count(verified));
for (const [days,key] of [[1,"posted24h"],[7,"posted7d"]]) {
  assert.deepEqual(supply[key],count(verified.filter(j=>Date.parse(j.posted)>Date.parse(supply.asOf)-days*86400000)));
}
assert.equal(supply.carried,catalog.jobs.filter(j=>j.stale).length);
assert.equal(supply.withPay,verified.filter(j=>j.pay).length);
assert.equal(supply.withWorkplace,verified.filter(j=>j.workplace!=="Not listed").length);
assert.equal(supply.withJobType,verified.filter(j=>j.commitment!=="Other").length);
console.log(JSON.stringify({state:last.state, revision:last.revision, checked:last.checked, boards:last.boards.length,
  failures:last.boards.filter(board=>board.failed).map(board=>board.key), jobs:last.total, retentionDays:last.retentionDays, oldest:catalog.jobs.map(job=>job.posted).sort()[0], requests:pages.length, changes:last.changes,supply}));
