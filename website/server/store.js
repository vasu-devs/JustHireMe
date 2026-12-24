// The one door to the database: Supabase, reached from the server only.
// supabase/store.sql holds the tables and every function named here.

function settings() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return url && secret ? { url, secret } : null;
}

// Say why the store refused, without ever repeating its address, key or the request.
async function refusal(response) {
  let detail = "";
  try { const body = await response.json(); detail = String(body.message || body.error || body.msg || ""); }
  catch { /* Not every refusal has a JSON body. */ }
  detail = detail.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim().slice(0, 160);
  return new Error(`Store request failed with ${response.status}${detail ? ": " + detail : ""}`);
}

async function ask(path, { seconds = 10, headers, ...options } = {}) {
  const at = settings();
  if (!at) throw new Error("Store missing");
  // New secret keys go in `apikey` alone. The older service-role keys are
  // tokens, and Supabase also expects those as a bearer.
  const sent = { apikey:at.secret, ...headers };
  if (at.secret.startsWith("eyJ")) sent.authorization = "Bearer " + at.secret;
  const response = await fetch(at.url + path, { ...options, headers:sent, signal:AbortSignal.timeout(seconds * 1000) });
  if (!response.ok) throw await refusal(response);
  return response;
}
const asJson = value => ({ headers:{ "content-type":"application/json" }, body:JSON.stringify(value) });

const bucket = "/storage/v1/object/";

export const store = {
  get ready() { return Boolean(settings()); },
  async call(name, values = {}) {
    const args = Object.fromEntries(Object.entries(values).map(([key, value]) => ["p_" + key, value]));
    return (await ask("/rest/v1/rpc/jhm_" + name, { method:"POST", ...asJson(args) })).json();
  },
  async file(name) {
    const bytes = Buffer.from(await (await ask(bucket + "jobs/" + name, { seconds:30 })).arrayBuffer());
    // The free plan has a monthly traffic allowance, and these are nearly all of it.
    console.log("STORE_READ", { file:name.split(".")[1], bytes:bytes.length });
    return bytes;
  },
  async save(name, bytes) {
    await ask(bucket + "jobs/" + name, { method:"POST", seconds:60, body:bytes, headers:{ "content-type":"application/octet-stream" } });
  },
  // Delete every file that belongs to none of these revisions.
  async tidy(revisions) {
    const files = await (await ask(bucket + "list/jobs", { method:"POST", ...asJson({ prefix:"", limit:100 }) })).json();
    const old = files.map(file => file.name).filter(name => !revisions.some(revision => name.startsWith(revision + ".")));
    if (old.length) await ask(bucket + "jobs", { method:"DELETE", ...asJson({ prefixes:old }) });
  },
};
