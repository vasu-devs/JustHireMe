import { createHash, createHmac } from "node:crypto";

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

export function redisConfigured() {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

export async function redis(command) {
  const results = await redisPipeline([command]);
  return results ? results[0] : null;
}

// Say why the store refused a request, without ever repeating its address,
// token or the command.
async function refusal(response) {
  let detail = "";
  try { detail = String((await response.json())?.error || ""); } catch { /* Not every refusal has a JSON body. */ }
  detail = detail.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim().slice(0, 160);
  return new Error(`Redis request failed with ${response.status}${detail ? ": " + detail : ""}`);
}

export async function redisPipeline(commands) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token) {
    return null;
  }

  const response = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) throw await refusal(response);

  const payload = await response.json();
  const error = payload.find((item) => item?.error);
  if (error) {
    throw new Error(error.error);
  }
  return payload.map((item) => item?.result);
}

export async function redisScript(script, keys = [], args = []) {
  return redis(["EVAL", script, keys.length, ...keys, ...args]);
}

// Only a page on this site may use its forms.
export function fromThisSite({ headers }) {
  const local = process.env.NODE_ENV !== "production" && headers.origin === "http://" + headers.host;
  return headers["sec-fetch-site"] !== "cross-site" && (!headers.origin || local || headers.origin === "https://" + headers.host);
}

export function callerAddress(request) {
  return (request.headers["x-vercel-forwarded-for"] || request.headers["x-forwarded-for"] || request.socket?.remoteAddress || "unknown").split(",")[0].trim();
}

export function cleanId(value) {
  return String(value || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
}

export function hashVisitorId(value) {
  const id = cleanId(value);
  if (!id) return "";
  const salt = process.env.COUNTER_HASH_SALT || process.env.UPSTASH_REDIS_REST_TOKEN || "justhireme-public-counter";
  if (salt) {
    return createHmac("sha256", salt).update(id).digest("base64url").slice(0, 48);
  }
  return createHash("sha256").update(id).digest("base64url").slice(0, 48);
}

export function visitorKey(prefix, visitorId, scope = "") {
  const hashed = hashVisitorId(visitorId);
  if (!hashed) return "";
  return `${prefix}${scope ? `${scope}:` : ""}${hashed}`;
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
