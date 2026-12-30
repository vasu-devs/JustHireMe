import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { caller, fromThisSite } from "./_counter.js";
import { store as database } from "../server/store.js";

const digest = value => createHash("sha256").update(value).digest("hex");
const contact = { company: 100, email: 200 };
const jobFields = { ...contact, title: 140, location: 160, url: 1200 };
const sponsorFields = { ...contact, name: 100, message: 1200 };

function validate(body, limits) {
  if (!body || Array.isArray(body) || body.website || body.authorized !== "yes") return;
  const fields = {};
  for (const [key, limit] of Object.entries(limits)) {
    const value = body[key];
    const blocked = key === "message" ? /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/ : /[\u0000-\u001F\u007F]/;
    if (typeof value !== "string" || !value.trim() || value.length > limit || blocked.test(value)) return;
    fields[key] = value.trim();
  }
  if (!/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(fields.email)) return;
  return fields;
}

export function submission(body) {
  const fields = validate(body, jobFields);
  if (!fields) return;
  let url;
  try { url = new URL(fields.url); } catch { return; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || !url.hostname.includes(".") ||
    isIP(url.hostname) || /\.(local|localhost|internal)$/.test(url.hostname)) return;
  // Treat as untrusted text. This function never opens employer-supplied URLs.
  fields.url = url.href;
  return fields;
}

export function handler({ store = database, sponsor = false } = {}) {
  const form = sponsor ? "Use the sponsorship form." : "Use the job submission form.";
  return async function submit(req, res) {
    res.setHeader("Cache-Control", "no-store");
    const fail = (status, error) => res.status(status).json({ error });
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return fail(405, form);
    }
    const headers = req.headers;
    if (!fromThisSite(req)) return fail(403, "Use the form on JustHireMe.");
    if (headers["content-type"]?.split(";")[0] !== "application/json") return fail(415, form);
    if (Number(headers["content-length"]) > 8192) return fail(413, "Please shorten your submission.");
    const fields = sponsor ? validate(req.body, sponsorFields) : submission(req.body);
    if (!fields) return fail(400, sponsor ? "Check your name, company, work email and sponsorship idea." :
      "Check the details and use a public HTTPS link to the job.");
    if (!store.ready) return fail(503, "The form is unavailable. Please email us instead.");
    const id = randomUUID();
    // Only non-deliverable test fixtures go to the short-lived test queue.
    const email = fields.email.toLowerCase();
    const host = sponsor ? "" : new URL(fields.url).hostname;
    const sandbox = email.endsWith("@example.invalid") && (sponsor || host === "example.invalid");
    if (!sandbox && (email.endsWith(".invalid") || host.endsWith(".invalid")))
      return fail(400, sponsor ? "Use your work email." : "Use your work email and the public opening URL.");
    const box = (sandbox ? "test-" : "") + (sponsor ? "sponsor" : "job");
    const key = digest(sponsor ? JSON.stringify([email, fields.company, fields.message]) : fields.url + "\n" + email);
    try {
      // Six an hour from one address, and the same thing only once. There is no
      // public way to read an inbox, and nothing here is published on its own.
      const result = await store.call("submit", { caller:caller(req), box, digest:key, id, fields });
      if (result === "limited") return fail(429, "Too many submissions. Try again in an hour or email us.");
      if (result === "known") return fail(409, sponsor ? "We already received this inquiry. Email us to change the details." :
        "We already received this opening. Email us to change the details.");
      if (result !== "saved") throw new Error("Unexpected answer");
      return res.status(201).json({ id });
    } catch (error) {
      console.error("SUBMISSION_FAILED", { box, message:error.message });
      return fail(503, "We couldn’t confirm receipt. Please retry or email us.");
    }
  };
}

export default handler();
