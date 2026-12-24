import { awaitingOldCounts, cacheableJson, cleanId, countersWritable, createMemoryCache, envInt, json, send, visitorKey } from "./_counter.js";
import { store as database } from "../server/store.js";

export const platforms = ["windows", "mac", "linux"];
const counterName = (platform) => `downloads:${platform}`;
// Real historical split of installer downloads across all GitHub releases
// (computed from the public release-asset download counts) — used only to
// distribute the one-time DOWNLOAD_COUNT_BASELINE across platforms so the
// per-platform breakdown reconciles with the headline total instead of
// showing e.g. "total: 1907, windows: 959, mac: 0, linux: 0".
const PLATFORM_BASELINE_RATIO = { windows: 0.543, mac: 0.304, linux: 0.153 };
const COUNT_CACHE = createMemoryCache(envInt("COUNTER_SERVER_CACHE_SECONDS", 30 * 60) * 1000);
const VISITOR_TTL_SECONDS = envInt("COUNTER_VISITOR_TTL_DAYS", 400) * 24 * 60 * 60;

function cleanPlatform(value) {
  const platform = String(value || "").toLowerCase();
  return platforms.includes(platform) ? platform : null;
}

const baselineTotal = () => Number.parseInt(process.env.DOWNLOAD_COUNT_BASELINE || "0", 10);
export function downloadStart(platform) {
  return Math.round(baselineTotal() * PLATFORM_BASELINE_RATIO[platform]);
}

function withTotal(counts) {
  return { ...counts, total: counts.windows + counts.mac + counts.linux };
}

// A platform nobody has downloaded for since the counters began still has its
// share of the baseline. The total is always the sum of the three, so the
// breakdown can never drift from the headline number.
async function getDownloadCounts(store, baseline) {
  if (!store.ready) {
    return { configured: false, total: baseline, windows: 0, mac: 0, linux: 0 };
  }

  const cached = COUNT_CACHE.get();
  if (cached) return cached;

  const totals = await store.call("totals", { names: platforms.map(counterName) });
  const counts = Object.fromEntries(
    platforms.map((platform) => [platform, totals[counterName(platform)] ?? downloadStart(platform)]),
  );
  return COUNT_CACHE.set({ configured: true, ...withTotal(counts) });
}

export default async function handler(request, response, { store = database } = {}) {
  try {
    const baseline = baselineTotal();

    if (request.method === "GET") {
      const unknown = store.ready && await awaitingOldCounts(store);
      return send(response, cacheableJson(unknown ? { configured: true, total: null } : await getDownloadCounts(store, baseline)));
    }

    if (request.method !== "POST") {
      return send(response, json({ error: "Method not allowed" }, 405));
    }

    const body = typeof request.body === "object" && request.body ? request.body : {};
    const visitorId = cleanId(body.visitorId);
    const platform = cleanPlatform(body.platform);

    if (!visitorId) {
      return send(response, json({ error: "Missing visitorId" }, 400));
    }

    if (!platform) {
      return send(response, json({ error: "Missing platform" }, 400));
    }

    if (!store.ready) {
      return send(response, json({ configured: false, counted: false, total: baseline, windows: 0, mac: 0, linux: 0 }));
    }

    if (!countersWritable()) {
      return send(response, json({ configured: true, writable: false, counted: false, total: baseline, windows: 0, mac: 0, linux: 0 }));
    }

    const { counted, total: platformTotal } = await store.call("count", {
      name: counterName(platform), start: downloadStart(platform),
      visitor: visitorKey("downloads:", visitorId, platform), seconds: VISITOR_TTL_SECONDS,
    });
    if (await awaitingOldCounts(store)) return send(response, json({ configured: true, counted, platform, total: null }));
    // A fresh instance knows only this platform. Read the others before
    // anything is shown or cached.
    const known = await getDownloadCounts(store, baseline);
    const counts = COUNT_CACHE.set({
      ...withTotal({ windows: known.windows, mac: known.mac, linux: known.linux, [platform]: platformTotal }),
      configured: true,
    });

    return send(response, json({
      configured: true,
      counted,
      platform,
      ...counts,
    }));
  } catch (error) {
    console.error("DOWNLOADS_FAILED", { message: error.message });
    return send(response, json({
      error: "Download counter unavailable",
      total: baselineTotal(),
      windows: 0,
      mac: 0,
      linux: 0,
    }, 500));
  }
}
