import { feedBody, readArchive, until } from "../server/archive.js";
import { pageTag } from "../server/collector.js";
import { publicPage } from "../server/discovery.js";
import { sendFeed } from "../server/feed.js";

const pages = ["job","directory","sitemap","rss"];

// The edge holds one copy per page until the next collection clears it by
// tag. The time limit only matters if clearing fails. During an outage the
// edge keeps serving what it has. Browsers always revalidate.
function hold(res, seconds) {
  res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
  res.setHeader("Vercel-CDN-Cache-Control",
    "public, s-maxage=" + seconds + ", stale-while-revalidate=86400, stale-if-error=604800");
  res.setHeader("Vercel-Cache-Tag", pageTag);
}
const hour = 3600;

async function sendPage(req, res) {
  const { result, limit } = await readArchive(async catalog => {
    const result = await publicPage(req.query, catalog);
    return { result, limit:until(result.rows, catalog.meta) };
  });
  const missing = result.status === 404;
  hold(res, missing ? 600 : Math.max(0, Math.min(6 * hour, Math.floor((limit - Date.now()) / 1000))));
  res.statusCode = result.status || 200;
  res.setHeader("Content-Type", (result.type || "text/html") + "; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(req.method === "HEAD" ? undefined : result.body);
}

async function sendJobs(req, res) {
  const { tag, body, shipped } = await readArchive(async catalog => {
    // A revision never changes. The browser drops listings as they expire.
    const tag = `W/"feed3-${catalog.meta.revision}"`;
    const known = req.headers?.["if-none-match"] === tag;
    return { tag, shipped:catalog.shipped, body:known ? null : await feedBody(catalog) };
  });
  // The browser drops expired listings itself, so the edge can keep the feed
  // until the next collection. Look for the real store soon after an outage.
  hold(res, shipped ? 900 : 24 * hour);
  res.setHeader("ETag", tag);
  if (!body) {
    res.statusCode = 304;
    return res.end();
  }
  await sendFeed(body, req.headers?.["accept-encoding"], res);
}

export default async function openings(req, res) {
  const page = pages.includes(req.query?.view);
  if (req.method !== "GET" && !(page && req.method === "HEAD")) {
    res.setHeader("Allow", "GET");
    res.statusCode = 405;
    return res.end();
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    await (page ? sendPage(req, res) : sendJobs(req, res));
  } catch (error) {
    if (res.headersSent || res.destroyed) return res.destroy();
    console.error("JOBS_UNAVAILABLE", { code:error.code, message:error.message });
    for (const name of ["Content-Encoding","ETag","Vercel-CDN-Cache-Control","Vercel-Cache-Tag"]) res.removeHeader(name);
    res.setHeader("Cache-Control", "no-store");
    res.statusCode = 503;
    res.end(JSON.stringify({ error:"Employer listings unavailable. Try again shortly." }));
  }
}
