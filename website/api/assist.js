import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { store as database } from "../server/store.js";
import { maxSourceBytes, writingInstructions } from "../src/jobs/writingInstructions.js";

// Only the branch-host form of Neon AI Gateway. No ports, paths, userinfo,
// redirects, alternate providers, or browser-supplied connection settings.
const branch = /^https:\/\/br-[a-z0-9][a-z0-9-]*-api\.ai\.[a-z0-9-]+\.(?:us-east-[12]|eu-central-1|ap-southeast-1)\.aws\.neon\.tech\/?$/;
const output = {
  "Résumé":2048, "Résumé bullet":512, "Job requirement":600, "CV":2400, "Cover letter":1024,
  "Cold email":640, "X DM":512, "Application answers":2048,
};
const limit = (value, fallback, max) => value === undefined ? fallback :
  /^[1-9]\d{0,3}$/.test(value) && Number(value) <= max ? Number(value) : 0;

function settings(env) {
  const base = env.NEON_AI_GATEWAY_BASE_URL, token = env.NEON_AI_GATEWAY_TOKEN, salt = env.ASSIST_HASH_SALT;
  const individual = limit(env.ASSIST_DAILY_PER_CLIENT, 10, 50);
  const total = limit(env.ASSIST_DAILY_TOTAL, 250, 1000);
  if (env.ASSIST_ENABLED !== "true" || !branch.test(base) || !/^[\x21-\x7e]{12,1024}$/.test(token || "") ||
      !salt || salt.trim().length < 32 || !individual || !total) return;
  return { url:base.replace(/\/$/, "") + "/v1/chat/completions", token, salt, individual, total };
}

function sameSite({ host, origin, "sec-fetch-site":site }, env) {
  if (!host || !origin || (site && site !== "same-origin")) return false;
  return origin === "https://" + host || (env.NODE_ENV !== "production" && origin === "http://" + host &&
    /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host));
}

// Trust only the deployment's edge, or the actual peer on a local server.
// The database receives no address or stable identifier across days.
function caller(req, env, salt) {
  const ip = env.VERCEL === "1" ? req.headers["x-vercel-forwarded-for"] : req.socket?.remoteAddress;
  if (typeof ip !== "string" || !isIP(ip)) return;
  return createHmac("sha256", salt).update(new Date().toISOString().slice(0, 10) + ":" + ip).digest("base64url");
}

// A final check for common copy/paste mistakes. The person still reviews
// free text in the browser. Do not silently change the source after review.
const privateText = /@[\w.-]+\.[a-z]{2,}|\b(?:nt_live_|sk-|ghp_|github_pat_|AIza)[A-Za-z0-9_-]{12,}|\bBearer\s+\S{10,}|postgres(?:ql)?:\/\//i;

export default async function assist(req, res, { store = database, env = process.env, gateway = fetch } = {}) {
  res.setHeader("Cache-Control", "private, no-store");
  const error = (status, message) => res.status(status).json({ error:message });
  const unavailable = () => error(503, "Sponsored writing is unavailable. Your draft is unchanged.");
  const limited = () => error(429, "Sponsored writing has reached its limit. Try again later.");
  const config = store.ready && settings(env);
  if (req.method === "GET") return res.status(200).json({ enabled:!!config });
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return error(405, "Method not allowed.");
  }
  if (!config) return unavailable();
  if (!sameSite(req.headers, env) || req.headers.authorization ||
      req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json")
    return error(403, "Use the writing tools on JustHireMe.");

  const invalid = () => error(400, "Check the request and remove contact details or credentials.");
  const tooLong = () => error(413, "Shorten the text before sending it.");
  if (Number(req.headers["content-length"]) > 25000) return tooLong();
  let data;
  try {
    data = req.body;
    if (typeof data === "string") {
      if (Buffer.byteLength(data) > 25000) return tooLong();
      data = JSON.parse(data);
    }
  } catch { return invalid(); }
  if (!data || typeof data !== "object" || Array.isArray(data) || Object.keys(data).length !== 2 ||
      !Object.hasOwn(data, "source") || !Object.hasOwn(data, "kind")) return invalid();
  const { kind, source } = data;
  const system = writingInstructions(kind);
  if (!system || !Object.hasOwn(output, kind) || typeof source !== "string") return invalid();
  if (Buffer.byteLength(source) > maxSourceBytes(kind)) return tooLong();
  if (!source.trim() || source.includes("\0") || privateText.test(source)) return invalid();

  const id = caller(req, env, config.salt);
  if (!id) return unavailable();
  try {
    const allowed = await store.call("admit_assist", { caller:id, individual:config.individual, total:config.total });
    if (allowed !== true) return allowed === false ? limited() : unavailable();
  } catch { return unavailable(); }

  // Spend a slot even on a timeout. The provider may already have charged.
  const failed = () => error(502, "No complete suggestion was returned. Your draft is unchanged.");
  try {
    const response = await gateway(config.url, {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(25000),
      headers:{ "Content-Type":"application/json", Authorization:"Bearer " + config.token },
      body:JSON.stringify({ model:"gpt-oss-120b", reasoning_effort:"low", max_tokens:output[kind],
        messages:[{ role:"system", content:system }, { role:"user", content:source }] }),
    });
    if (response.status === 429) return limited();
    if (!response.ok || response.redirected) return failed();
    const choice = (await response.json())?.choices?.[0], text = choice?.message?.content;
    if (choice?.finish_reason !== "stop" || choice.message?.refusal || typeof text !== "string" ||
        !text.trim() || text.length > 16000 || text.includes(config.token)) return failed();
    return res.status(200).json({ text:text.trim() });
  } catch { return failed(); }
}
