import { createBrotliCompress, createGzip, constants } from "node:zlib";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// Adjacent postings from one employer often share long descriptions. Keep
// those together on the wire. The board orders results by match or date.
export function grouped(jobs) {
  return jobs.slice().sort((a,b)=>(a.company || "").localeCompare(b.company || "") || (a.title || "").localeCompare(b.title || ""));
}

// A single newline after the first screen is valid JSON whitespace. Older
// clients can still use response.json(). Never send a description twice.
const firstPage = 20;
function* parts({jobs,...meta}, preview) {
  let prefix = JSON.stringify(meta).slice(0,-1) + ',"jobs":[';
  let rows = grouped(jobs);
  if (preview) {
    // Stable sort keeps the same tie order as the full results list.
    const latest = rows.map(job => ({job, time: Date.parse(job.posted)}))
      .sort((a,b) => b.time - a.time).slice(0, firstPage).map(item => item.job);
    yield prefix + latest.map(job => JSON.stringify(job)).join(",") + "\n";
    const sent = new Set(latest);
    rows = rows.filter(job => !sent.has(job));
    prefix = ",";
  }
  yield prefix;
  for (let i=0; i<rows.length; i+=16) {
    yield (i ? "," : "") + rows.slice(i,i+16).map(row=>JSON.stringify(row)).join(",");
  }
  yield "]}";
}

export async function deliver(catalog, encoding, res) {
  const supported = (encoding || "").toLowerCase().split(",").map(entry=>entry.trim().split(";"))
    .filter(([,q])=>!q || Number(q.trim().replace(/^q=/,""))>0).map(([token])=>token.trim());
  const codec = supported.includes("br") ? "br" : supported.includes("gzip") ? "gzip" : null;
  res.setHeader("Vary","Accept-Encoding");
  if (codec) res.setHeader("Content-Encoding",codec);
  // Small responses can finish immediately, including an empty collection.
  if (!codec && catalog.jobs.length < 64) return res.end(JSON.stringify(catalog));
  const preview = catalog.jobs.length >= 64 && catalog.revision && catalog.total === catalog.jobs.length;
  if (preview) res.setHeader("X-JHM-Preview", String(firstPage));
  const streams = [Readable.from(parts(catalog,preview),{objectMode:false})];
  if (codec==="br") streams.push(createBrotliCompress({params:{[constants.BROTLI_PARAM_QUALITY]:4}}));
  if (codec==="gzip") streams.push(createGzip({level:5}));
  await pipeline(...streams,res);
}
