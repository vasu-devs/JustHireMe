import { createHmac } from "node:crypto";

export function json(body, status = 200) {
  return { body, status };
}

export function send(response, payload) {
  response.setHeader("cache-control", payload.cacheControl || "no-store");
  response.status(payload.status).json(payload.body);
}

export function envInt(name, fallback) {
  const parsed = Number.parseInt(process.env[name] || "", 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function cacheableJson(body, seconds = envInt("COUNTER_CDN_CACHE_SECONDS", 21600), status = 200) {
  return {
    body,
    status,
    cacheControl: `public, max-age=600, s-maxage=${seconds}, stale-while-revalidate=${seconds * 24}`,
  };
}

export function countersWritable() {
  return process.env.COUNTER_WRITES_ENABLED !== "false";
}

// Only a page on this site may use its forms.
export function fromThisSite({ headers }) {
  const local = process.env.NODE_ENV !== "production" && headers.origin === "http://" + headers.host;
  return headers["sec-fetch-site"] !== "cross-site" && (!headers.origin || local || headers.origin === "https://" + headers.host);
}

const hashed = value => createHmac("sha256", process.env.COUNTER_HASH_SALT || process.env.DATABASE_URL || "justhireme-public-counter")
  .update(value).digest("base64url");

// Who is asking, for hourly limits. The address itself is never stored.
export function caller({ headers, socket }) {
  return hashed((headers["x-vercel-forwarded-for"] || headers["x-forwarded-for"] || socket?.remoteAddress || "unknown").split(",")[0].trim());
}

// True until server/carryover.js has brought over the old store's counts. A total
// would look as if it had started from nothing, so none is given. Goes with it.
export async function awaitingOldCounts(store) {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL) && !(await store.call("totals", { names: ["carried-over"] }))["carried-over"];
}

export function cleanId(value) {
  return String(value || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
}

export function visitorKey(prefix, visitorId, scope = "") {
  const id = cleanId(visitorId);
  return id && `${prefix}${scope ? `${scope}:` : ""}${hashed(id)}`;
}

export function createMemoryCache(ttlMs) {
  let value = null;
  let expiresAt = 0;

  return {
    get() {
      return Date.now() < expiresAt ? value : null;
    },
    set(nextValue) {
      value = nextValue;
      expiresAt = Date.now() + ttlMs;
      return value;
    },
    update(updater) {
      const current = this.get();
      if (!current) return null;
      return this.set(updater(current));
    },
  };
}
