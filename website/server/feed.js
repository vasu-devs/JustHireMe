import { brotliCompressSync, brotliDecompressSync, constants, createBrotliDecompress, createGzip } from "node:zlib";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// The public feed is one JSON document with one record per line:
//
//   {...meta,"jobs":[every listing, without its description],"text":[
//   "first description",
//   "second description"
//   ]}
//
// The first line is about 4% of the bytes and is enough to draw, search and
// filter the whole board. Descriptions follow in the same order.
const firstPage = 40;

// Postings from one employer share long passages, so keep them together for
// compression. The newest ones lead, because they are opened first.
export function ordered(jobs) {
  const latest = new Set([...jobs].sort((a,b) => Date.parse(b.posted) - Date.parse(a.posted)).slice(0, firstPage));
  const rest = jobs.filter(job => !latest.has(job))
    .sort((a,b) => (a.company || "").localeCompare(b.company || "") || (a.title || "").localeCompare(b.title || ""));
  return [...latest, ...rest];
}

export function encodeFeed({ jobs, ...meta }) {
  const rows = ordered(jobs);
  const list = rows.map(({ description, ...row }) => row);
  const json = Buffer.from(JSON.stringify({ ...meta, jobs:list }).slice(0,-1) + ',"text":[\n' +
    rows.map(row => JSON.stringify(row.description || "")).join(",\n") + "\n]}");
  return brotliCompressSync(json, { params: {
    [constants.BROTLI_PARAM_QUALITY]: 6,
    [constants.BROTLI_PARAM_LGWIN]: 24,
    [constants.BROTLI_PARAM_SIZE_HINT]: json.length,
  }});
}

export function decodeFeed(body) {
  const { jobs, text, ...meta } = JSON.parse(brotliDecompressSync(body));
  if (jobs.length !== meta.total || text.length !== jobs.length ||
      new Set(jobs.map(job => job.id)).size !== jobs.length) throw new Error("Incomplete catalog");
  return { ...meta, jobs: jobs.map((job,i) => ({ ...job, description:text[i] })) };
}

function accepted(header) {
  const codecs = (header || "").toLowerCase().split(",").map(entry => entry.trim().split(";"))
    .filter(([,q]) => !q || Number(q.trim().replace(/^q=/,"")) > 0).map(([name]) => name.trim());
  return codecs.includes("br") ? "br" : codecs.includes("gzip") ? "gzip" : null;
}

function* pieces(body) {
  for (let at = 0; at < body.length; at += 65536) yield body.subarray(at, at + 65536);
}

// Every current browser accepts Brotli and receives the stored bytes as is.
export async function sendFeed(body, encoding, res) {
  const codec = accepted(encoding);
  res.setHeader("Vary", "Accept-Encoding");
  if (codec) res.setHeader("Content-Encoding", codec);
  const steps = [Readable.from(pieces(body))];
  if (codec !== "br") steps.push(createBrotliDecompress());
  if (codec === "gzip") steps.push(createGzip({ level:5 }));
  await pipeline(...steps, res);
}
