import { brotliCompressSync, brotliDecompressSync, constants, createBrotliDecompress, createGzip } from "node:zlib";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { readPlaces } from "../src/jobs/places.js";

// A collection on disk, and what the tests read: one JSON document with one record per line.
//
//   {...meta,"jobs":[every listing, without its description],"text":[
//   "first description",
//   "second description"
//   ]}
const squeeze = (json, quality) => brotliCompressSync(json, { params: {
  [constants.BROTLI_PARAM_QUALITY]: quality,
  [constants.BROTLI_PARAM_LGWIN]: 24,
  [constants.BROTLI_PARAM_SIZE_HINT]: json.length,
}});
const listed = jobs => jobs.map(({ description, ...row }) => row);
const written = row => row.description || "";

// Postings from one employer share long passages, so keep them together for compression.
export const ordered = jobs => [...jobs].sort((a,b) =>
  (a.company || "").localeCompare(b.company || "") || (a.title || "").localeCompare(b.title || ""));

export function encodeFeed({ jobs, ...meta }) {
  const rows = ordered(jobs);
  return squeeze(Buffer.from(JSON.stringify({ ...meta, jobs:listed(rows) }).slice(0,-1) + ',"text":[\n' +
    rows.map(row => JSON.stringify(written(row))).join(",\n") + "\n]}"), 6);
}

const whole = ({ jobs, total }) => jobs.length === total && new Set(jobs.map(job => job.id)).size === total;
export function decodeFeed(body) {
  const { jobs, text, ...meta } = JSON.parse(brotliDecompressSync(body));
  if (!whole({ ...meta, jobs }) || text.length !== jobs.length) throw new Error("Incomplete catalog");
  return { ...meta, jobs: jobs.map((job,i) => ({ ...job, description:text[i] })) };
}

// What a visitor downloads. The list is about 5% of the bytes and is enough to
// draw, filter and search every job by its title, employer and place:
//
//   {...meta,"parts":[{"place":"in","jobs":1829},…],"jobs":[every listing, without its description]}
//
// Descriptions come in parts, one country at a time, so nobody waits for the
// other side of the world. Each carries the ID of its job. A list and a part
// from two different days can then never put the wrong words on a job:
//
//   {"revision":"…","text":[
//   ["greenhouse:example:1","first description"],
//   ["greenhouse:example:2","second description"]
//   ]}
// A country has parts of its own once it has this many jobs, and a part is closed at this many letters.
const own = 500, most = 16000000;
function placed(jobs, own) {
  const at = new Map(jobs.map(job => {
    const countries = new Set(readPlaces(job.location || "").places.map(place => place.country));
    return [job, countries.size === 1 && [...countries][0] || "any"];
  }));
  const sizes = new Map();
  for (const place of at.values()) sizes.set(place, (sizes.get(place) || 0) + 1);
  return Map.groupBy(jobs, job => at.get(job) === "any" || sizes.get(at.get(job)) >= own ? at.get(job) : "other");
}
const packed = (revision, rows, quality) => squeeze(Buffer.from(JSON.stringify({ revision }).slice(0,-1) + ',"text":[\n' +
  rows.map(row => JSON.stringify([row.id, written(row)])).join(",\n") + "\n]}"), quality);
export function splitFeed({ jobs, ...meta }, quality = 6, enough = own) {
  const parts = [];
  for (const [place, rows] of placed(ordered(jobs), enough)) {
    let part, size = 0, last;
    for (const row of rows) {
      // Large countries take several parts. One employer's postings stay in one.
      if (!part || size > most && row.company !== last) { parts.push(part = { place, rows:[] }); size = 0; }
      part.rows.push(row);
      size += written(row).length;
      last = row.company;
    }
  }
  const { revision } = meta;
  return {
    list:squeeze(Buffer.from(JSON.stringify({ ...meta, parts:parts.map(({ place, rows }) => ({ place, jobs:rows.length })), jobs:listed(parts.flatMap(part => part.rows)) })), quality),
    parts:parts.map(({ rows }) => packed(revision, rows, quality)),
    rows:parts.flatMap(part => part.rows),
  };
}

// One part of a list, with the descriptions another collection has for the same jobs.
export function lendPart(list, at, jobs) {
  const { revision, parts, jobs:rows } = JSON.parse(brotliDecompressSync(list)), start = parts.slice(0, at).reduce((sum, part) => sum + part.jobs, 0);
  const wanted = new Set(rows.slice(start, start + (parts[at]?.jobs || 0)).map(row => row.id)), found = jobs.filter(job => wanted.has(job.id));
  return found.length ? packed(revision, found, 6) : undefined;
}

export function joinFeed(list, parts) {
  const { parts:_, ...meta } = JSON.parse(brotliDecompressSync(list)), text = new Map();
  for (const part of parts) {
    const { revision, text:rows } = JSON.parse(brotliDecompressSync(part));
    if (revision !== meta.revision) throw new Error("Incomplete catalog");
    for (const [id, description] of rows) text.set(id, description);
  }
  if (!whole(meta) || text.size !== meta.total || !meta.jobs.every(job => text.has(job.id))) throw new Error("Incomplete catalog");
  return { ...meta, jobs:meta.jobs.map(job => ({ ...job, description:text.get(job.id) })) };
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
