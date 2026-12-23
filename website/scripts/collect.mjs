// Read every registered employer board once and write data/openings.br: the
// feed used by local development, the tests and, as a fallback, each release.
//   npm run collect
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { snapshotFile } from "../server/archive.js";
import { collect } from "../server/catalog.js";
import { supplySummary } from "../server/collector.js";
import { decodeFeed, encodeFeed } from "../server/feed.js";
import { listingFacts } from "../server/listingFacts.js";

const started = Date.now();
let previous;
try { previous = decodeFeed(await readFile(snapshotFile)); } catch { /* First run on this machine. */ }
// No function limit here, so give the slow boards time to finish.
const snapshot = await collect(previous, started, undefined, undefined, false, undefined, 15 * 60000);
const failed = snapshot.boards.filter(board => board.failed);
if (failed.length === snapshot.boards.length) throw new Error("Every board failed. The previous file is unchanged.");
const jobs = snapshot.jobs.map(listingFacts);
const body = encodeFeed({ ...snapshot, supply:supplySummary(snapshot, started), revision:randomUUID(), total:jobs.length, jobs });
decodeFeed(body);
await mkdir(new URL("./", snapshotFile), { recursive:true });
const next = new URL("openings.br.next", snapshotFile);
await writeFile(next, body);
await rename(next, snapshotFile);

const { added, removed, expired, carried } = snapshot.changes;
console.log(`${jobs.length} jobs from ${snapshot.boards.length - failed.length} of ${snapshot.boards.length} employers in ${((Date.now() - started) / 1000).toFixed(1)}s, ${(body.length / 1e6).toFixed(2)} MB`);
console.log(`${added} new, ${removed} removed, ${expired} expired, ${carried} carried over`);
const limited = snapshot.boards.filter(board => board.limited).map(board => board.key + " " + board.count);
if (limited.length) console.log("newest only: " + limited.join(", "));
for (const board of failed) console.log(`failed: ${board.key} (${board.reason})`);
