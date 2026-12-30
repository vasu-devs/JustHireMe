import { awaitingOldCounts, cacheableJson, cleanId, countersWritable, createMemoryCache, envInt, json, send, visitorKey } from "./_counter.js";
import { store as database } from "../server/store.js";

const NAME = "views";
const COUNT_CACHE = createMemoryCache(envInt("COUNTER_SERVER_CACHE_SECONDS", 30 * 60) * 1000);
const VISITOR_TTL_SECONDS = envInt("COUNTER_VISITOR_TTL_DAYS", 400) * 24 * 60 * 60;

async function getViewCount(store, baseline) {
  if (!store.ready) {
    return { configured: false, total: baseline };
  }

  const cached = COUNT_CACHE.get();
  if (cached) return cached;

  const totals = await store.call("totals", { names: [NAME] });
  return COUNT_CACHE.set({ configured: true, total: totals[NAME] ?? baseline });
}

export default async function handler(request, response, { store = database } = {}) {
  try {
    const baseline = Number.parseInt(process.env.VIEW_COUNT_BASELINE || "0", 10);

    if (request.method === "GET") {
      const unknown = store.ready && await awaitingOldCounts(store);
      return send(response, cacheableJson(unknown ? { configured: true, total: null } : await getViewCount(store, baseline)));
    }

    if (request.method !== "POST") {
      return send(response, json({ error: "Method not allowed" }, 405));
    }

    const body = typeof request.body === "object" && request.body ? request.body : {};
    const visitorId = cleanId(body.visitorId);

    if (!visitorId) {
      return send(response, json({ error: "Missing visitorId" }, 400));
    }

    if (!store.ready) {
      return send(response, json({ configured: false, counted: false, total: baseline }));
    }

    if (!countersWritable()) {
      return send(response, json({ configured: true, writable: false, counted: false, total: baseline }));
    }

    const { counted, total } = await store.call("count", {
      name: NAME, start: baseline, visitor: visitorKey(NAME + ":", visitorId), seconds: VISITOR_TTL_SECONDS,
    });
    if (await awaitingOldCounts(store)) return send(response, json({ configured: true, counted, total: null }));
    COUNT_CACHE.set({ configured: true, total });

    return send(response, json({
      configured: true,
      counted,
      total,
    }));
  } catch (error) {
    console.error("VIEWS_FAILED", { message: error.message });
    return send(response, json({
      error: "View counter unavailable",
      total: Number.parseInt(process.env.VIEW_COUNT_BASELINE || "0", 10),
    }, 500));
  }
}
