// Exa finds leads for the maintainer. It cannot supply a destination to fetch,
// an employer identity, a job description, or a row in the public job list.
import { sourceFor, sources } from "./boards.js";
import { normalize } from "./sources.js";
import { postingKey } from "../src/jobs/openingLinks.js";
import { day } from "../src/jobs/freshness.js";

const domains = ["job-boards.greenhouse.io", "boards.greenhouse.io", "jobs.ashbyhq.com", "jobs.lever.co"];
const searches = [
  "Graduate software engineering and analyst openings in Bengaluru and Hyderabad",
  "Remote product design and user research jobs in Europe",
  "Customer success and sales openings in Mumbai and Delhi NCR",
  "Operations and project management openings in the United Kingdom",
  "Content marketing and copywriting jobs in India",
  "Accounting and finance jobs in the United States",
  "Healthcare and nursing jobs in the United States",
];
const boardId = ({provider,slug}) => provider + ":" + slug.toLowerCase();
const known = new Set(sources.map(boardId));

// Limit the decoded body as well as elapsed time. Never surface raw errors,
// provider content, credentials or tracking parameters in the public run log.
async function json(url, options, limit) {
  const response = await fetch(url, { ...options, redirect:"error" });
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
    await response.body?.cancel();
    throw Error("Unavailable");
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > limit) throw Error("Oversized response");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}

function groupResults(results) {
  const leads = new Map();
  for (const result of results.slice(0, 10)) {
    if (typeof result?.url !== "string" || result.url.length > 2048) continue;
    const url = result.url.split(/[?#]/, 1)[0];
    if (!domains.some(host => url.startsWith("https://" + host + "/"))) continue;
    const key = postingKey(url);
    if (!key || !/^[a-z0-9][a-z0-9_-]{0,70}$/i.test(key.slug) || key.id.length > 36) continue;
    const id = boardId(key);
    if (known.has(id)) continue;
    const lead = leads.get(id) || {provider:key.provider, slug:key.slug, apiSlug:key.slug, ids:new Set()};
    // A lowercase search alias can precede the spelling required by Lever's API.
    // Use the first observed mixed-case path and keep one request per board.
    if (key.provider === "lever" && lead.apiSlug === key.slug) {
      lead.apiSlug = new URL(url).pathname.split("/")[1];
    }
    lead.ids.add(key.id);
    leads.set(id, lead);
  }
  return [...leads.values()];
}

async function confirm({provider,slug,apiSlug,ids}, now, signal) {
  // Build the endpoint from an allowlisted platform and slug. Even a valid
  // search hit could be stale, so require that exact opening on the board.
  const source = sourceFor(provider, apiSlug, slug);
  const data = await json(source.url, {signal:AbortSignal.any([signal, AbortSignal.timeout(4000)])}, 4_000_000);
  const rows = provider === "lever" ? data : data.jobs;
  for (const row of rows) {
    if (!ids.has(String(row?.id))) continue;
    const job = normalize(source, row, now);
    if (!job || Date.parse(job.posted) > now || now - Date.parse(job.posted) >= 60 * day) continue;
    return {provider, slug, review:true, source:"exa", url:job.url, path:new URL(job.url).host + "/" + slug};
  }
}

export async function discoverExa(now, key) {
  if (!key) return { state:"missing-key" };
  const signal = AbortSignal.timeout(18000);
  const query = searches[Math.floor(now / day) % searches.length];
  const { results } = await json("https://api.exa.ai/search", {
    method:"POST", headers:{"Content-Type":"application/json","x-api-key":key},
    body:JSON.stringify({query, type:"lite", numResults:10, includeDomains:domains}),
    signal:AbortSignal.any([signal, AbortSignal.timeout(5500)]),
  }, 512_000);
  if (!Array.isArray(results)) throw Error("Missing search results");
  const leads = groupResults(results).slice(0, 3), review = [];
  let unavailable = 0;
  for (const lead of leads) {
    try {
      const current = await confirm(lead, now, signal);
      if (current) review.push(current);
    } catch { unavailable++; }
  }
  return { state:unavailable ? "partial" : "complete", checked:leads.length, unavailable, review };
}

export function mergeDiscovery(discovery, exa) {
  if (!exa) return discovery;
  const { review:leads = [], ...stats } = exa;
  const review = discovery?.review || [];
  for (const lead of leads) {
    // Prefer the independently monitored employer page when we found both.
    const page = review.find(item => boardId(item) === boardId(lead));
    if (page) page.exa = lead.url;
    else review.push(lead);
  }
  return { ...discovery, review, exa:{...stats, confirmed:leads.length} };
}
