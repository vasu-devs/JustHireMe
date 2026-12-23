import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { redisConfigured, redisScript } from "./_counter.js";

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

// One atomic admission, with no public read or automatic publishing endpoint.
const enqueue = `
  local count = redis.call('incr', KEYS[1])
  if count == 1 then redis.call('expire', KEYS[1], 3600) end
  if count > 6 then return -1 end
  if redis.call('exists', KEYS[2]) == 1 then return 0 end
  redis.call('set', KEYS[2], ARGV[1], 'EX', ARGV[2])
  return 1`;

export function handler({ configured = redisConfigured, run = redisScript, sponsor = false } = {}) {
  const form = sponsor ? "Use the sponsorship form." : "Use the job submission form.";
  return async function submit(req, res) {
    res.setHeader("Cache-Control", "no-store");
    const fail = (status, error) => res.status(status).json({ error });
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return fail(405, form);
    }
    const headers = req.headers;
    if (headers["sec-fetch-site"] === "cross-site" || (headers.origin && headers.origin !== "https://" + headers.host &&
      !(process.env.NODE_ENV !== "production" && headers.origin === "http://" + headers.host))) return fail(403, "Use the form on JustHireMe.");
    if (headers["content-type"]?.split(";")[0] !== "application/json") return fail(415, form);
    if (Number(headers["content-length"]) > 8192) return fail(413, "Please shorten your submission.");
    const fields = sponsor ? validate(req.body, sponsorFields) : submission(req.body);
    if (!fields) return fail(400, sponsor ? "Check your name, company, work email and sponsorship idea." :
      "Check the details and use a public HTTPS link to the job.");
    if (!configured()) return fail(503, "The form is unavailable. Please email us instead.");
    const ip = (headers["x-vercel-forwarded-for"] || headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
    const id = randomUUID();
    // Only non-deliverable test fixtures go to the short-lived test queue.
    const email = fields.email.toLowerCase();
    const host = sponsor ? "" : new URL(fields.url).hostname;
    const sandbox = email.endsWith("@example.invalid") && (sponsor || host === "example.invalid");
    if (!sandbox && (email.endsWith(".invalid") || host.endsWith(".invalid")))
      return fail(400, sponsor ? "Use your work email." : "Use your work email and the public opening URL.");
    const prefix = sponsor ? (sandbox ? "jhm:test-sponsor-inbox:" : "jhm:sponsor-inbox:") :
      (sandbox ? "jhm:test-inbox:" : "jhm:job-inbox:");
    const key = digest(sponsor ? JSON.stringify([email, fields.company, fields.message]) : fields.url + "\n" + email);
    try {
      const result = await run(enqueue, ["jhm:submission-rate:" + digest(ip), prefix + key],
        [JSON.stringify({ ...fields, id, received: new Date().toISOString() }), sandbox ? 600 : 30 * 86400]);
      if (result === -1) return fail(429, "Too many submissions. Try again in an hour or email us.");
      if (result === 0) return fail(409, sponsor ? "We already received this inquiry. Email us to change the details." :
        "We already received this opening. Email us to change the details.");
      if (result !== 1) throw new Error();
      return res.status(201).json({ id });
    } catch {
      return fail(503, "We couldn’t confirm receipt. Please retry or email us.");
    }
  };
}

export default handler();
