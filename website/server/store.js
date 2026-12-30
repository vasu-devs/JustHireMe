// The one door to the database: any Postgres, live on Neon, reached from the
// server only. server/store.sql holds the tables and every function named here.
import { attachDatabasePool, getCache } from "@vercel/functions";
import pg from "pg";

let pool, opened;
function connect() {
  const address = process.env.DATABASE_URL;
  if (!address) throw new Error("Store missing");
  if (address === opened) return pool;
  const url = new URL(address);
  // Check the certificate everywhere but on this machine, whatever the address asks for.
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  url.search = "";
  pool = new pg.Pool({ connectionString:url.href, ssl:!local, max:3, idleTimeoutMillis:5000,
    connectionTimeoutMillis:8000, query_timeout:30000, allowExitOnIdle:true });
  // A connection dropped while idle is replaced on the next request.
  pool.on("error", () => {});
  attachDatabasePool(pool);
  opened = address;
  return pool;
}

// Say why the store refused, without repeating its address, user or the request.
function refusal(error) {
  const { hostname, username } = new URL(process.env.DATABASE_URL);
  let text = String(error.message);
  for (const word of [hostname, username]) if (word) text = text.replaceAll(word, "…");
  return new Error(`Store request failed with ${error.code || "no code"}: ${text.replace(/\s+/g, " ").slice(0, 200)}`);
}

export const store = {
  get ready() { return Boolean(process.env.DATABASE_URL); },
  // `name` and the names in `values` come from this code, never from a request.
  async call(name, values = {}) {
    const given = Object.entries(values).filter(([, value]) => value !== undefined);
    const text = `select jhm.${name}(${given.map(([part], i) => `p_${part} => $${i + 1}`).join(", ")}) as value`;
    const sent = given.map(([, value]) => value && typeof value === "object" ? JSON.stringify(value) : value);
    const open = connect();
    try { return (await open.query(text, sent)).rows[0].value; }
    catch (error) { throw refusal(error); }
  },
  // Vercel's cache, shared by every function and allowed to forget. It answers
  // visitors, so the database can sleep and its monthly traffic lasts.
  async recall(name) {
    try { return await getCache({ namespace:"jhm" }).get(name) ?? null; }
    catch { return null; }
  },
  async keep(name, value, seconds) {
    try { await getCache({ namespace:"jhm" }).set(name, value, { ttl:seconds }); }
    catch (error) { console.error("STORE_KEEP_FAILED", { message:error.message }); }
  },
};
