import { caller, json, send } from "./_counter.js";
import { store as database } from "../server/store.js";

// JustHireMe waitlists (the iPhone beta and the older Cloud list).
// POST { email, list?, source?, website? } -> joins a list (idempotent per email + list)
// GET  ?list=ios                           -> { count } for the on-page social-proof line
//
// Stored in public.waitlist_signups, see supabase/store.sql.
const LISTS = new Set(["ios", "cloud"]);
const DEFAULT_LIST = "cloud"; // older clients post without `list`

// Deliberately simple validation: an email shape check plus length caps. Storage
// dedupes repeats, the hidden honeypot field absorbs dumb bots, the per-IP limit
// (eight an hour) slows scripted signups, and the count is read back from storage.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase().slice(0, 200);
}

function normalizeList(value) {
  const list = String(value || DEFAULT_LIST).toLowerCase();
  return LISTS.has(list) ? list : null;
}

function normalizeSource(value) {
  const source = String(value || "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 64);
  return source || null;
}

export default async function handler(request, response, { store = database } = {}) {
  const list = normalizeList(request.query?.list ?? request.body?.list);
  if (!list) return send(response, json({ error: "Unknown waitlist." }, 400));

  if (request.method === "GET") {
    try {
      const count = store.ready ? await store.call("waiting", { list }) : 0;
      return send(response, {
        body: { count, configured: store.ready },
        status: 200,
        cacheControl: "public, max-age=60, s-maxage=120, stale-while-revalidate=600",
      });
    } catch (error) {
      console.error("WAITLIST_COUNT_FAILED", { list, message: error.message });
      return send(response, json({ count: 0, configured: false }));
    }
  }

  if (request.method !== "POST") {
    return send(response, json({ error: "Method not allowed" }, 405));
  }

  try {
    const body = typeof request.body === "object" && request.body ? request.body : {};

    // Honeypot: real users never fill the visually-hidden "website" field.
    if (body.website) {
      return send(response, json({ joined: true, ignored: true }));
    }

    const email = normalizeEmail(body.email);
    if (!EMAIL_RE.test(email)) {
      return send(response, json({ error: "Enter a valid email address, like you@example.com." }, 400));
    }

    // Local dev / missing env: acknowledge without pretending to store.
    if (!store.ready) return send(response, json({ joined: false, configured: false }, 202));

    const { limited, already, count } = await store.call("join", {
      caller: caller(request), email, list, source: normalizeSource(body.source),
    });
    if (limited) return send(response, json({ error: "Too many sign-ups from this network. Try again in an hour." }, 429));
    return send(response, json({ joined: true, already, count }));
  } catch (error) {
    console.error("WAITLIST_JOIN_FAILED", { list, message: error.message });
    return send(response, json({ error: "Couldn't save your email. Try again in a minute." }, 500));
  }
}
