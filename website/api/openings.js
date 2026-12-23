import { deliver } from "../server/delivery.js";
import { activeCatalog } from "../server/catalog.js";
import { expiresAt } from "../src/jobs/freshness.js";
import { directory, renderPublic } from "../server/discovery.js";

// Reuse one public snapshot for a burst of crawler requests on a warm
// instance. Neither a visitor nor a crawler ever triggers an employer scrape.
let pendingDirectory, refreshAt=0;
// Coalesce concurrent misses on a warm instance. Keep just one public
// snapshot and never reuse it beyond the earliest listing or feed expiry.
let pendingFeed, reuseUntil = 0;
async function publicFeed() {
  const now = Date.now();
  if (!pendingFeed || now >= reuseUntil) {
    reuseUntil = now + 60000;
    const pending = pendingFeed = activeCatalog().then(catalog => {
      const until = catalog.jobs.reduce((next, job) => Math.min(next, expiresAt(job, catalog.retentionDays)),
        Date.parse(catalog.checked) + 48 * 3600000);
      if (pending === pendingFeed) reuseUntil = Math.min(reuseUntil, until);
      return { catalog, until: Math.min(until, now + 600000) };
    }).catch(error => {
      if (pending === pendingFeed) pendingFeed = null;
      throw error;
    });
  }
  return pendingFeed;
}
async function publicPage(req,res) {
  const now=Date.now();
  if (!pendingDirectory || now>=refreshAt) {
    refreshAt=now+120000;
    pendingDirectory=activeCatalog().then(directory).then(data=>{
      refreshAt=Math.min(refreshAt,data.until);
      return data;
    }).catch(error=>{ pendingDirectory=null; throw error; });
  }
  const data=await pendingDirectory;
  const result=renderPublic(req.query,data);
  const seconds=Math.max(0,Math.min(300,Math.floor((data.until-Date.now())/1000)));
  res.statusCode=result.status||200;
  res.setHeader("Cache-Control",result.status ? "no-store" : "public, max-age=0, s-maxage="+seconds+", must-revalidate");
  res.setHeader("Content-Type",(result.type||"text/html")+"; charset=utf-8");
  res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.end(req.method==="HEAD" ? undefined : result.body);
}

export default async function openings(req, res) {
  const document = ["job","directory","sitemap","rss"].includes(req.query?.view);
  if (req.method !== "GET" && !(document && req.method==="HEAD")) {
    res.setHeader("Allow", "GET");
    res.statusCode = 405;
    return res.end();
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  try {
    if (document) return await publicPage(req,res);
    const { catalog, until } = await publicFeed();
    const seconds = Math.max(0, Math.floor((until - Date.now()) / 1000));
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=" + seconds + ", must-revalidate");
    // A revision is immutable, but its visible set shrinks as jobs expire.
    const tag = `W/"board2-${catalog.revision}-${catalog.total}-${catalog.retentionDays}-${Number(!!catalog.partial)}"`;
    res.setHeader("ETag", tag);
    res.setHeader("Vary", "Accept-Encoding");
    if (req.headers?.["if-none-match"] === tag) {
      res.statusCode = 304;
      return res.end();
    }
    await deliver(catalog,req.headers?.["accept-encoding"],res);
  } catch {
    if (res.headersSent || res.destroyed) return res.destroy();
    res.removeHeader?.("Content-Encoding");
    res.removeHeader?.("ETag");
    res.setHeader("Cache-Control","no-store");
    res.statusCode = 503;
    res.end(JSON.stringify({ error: "Employer listings unavailable. Try again shortly." }));
  }
}
