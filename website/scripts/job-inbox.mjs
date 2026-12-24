// What people sent through Post a job and Sponsor. Run it on a private terminal,
// with the server's Supabase settings. Nothing is written to disk.
//   vercel env run -e production -- node website/scripts/job-inbox.mjs [--sponsors] [id]
import { store as database } from "../server/store.js";

export async function inbox(reference, { store = database, sponsor = false } = {}) {
  if (reference && !/^[\da-f-]{36}$/i.test(reference)) return [];
  const rows = await store.call("inbox", { box:sponsor ? "sponsor" : "job", id:reference || null });
  if (reference) return rows;
  return rows.map(({ id, received, company, title, location }) => sponsor ? { id, received, company } : { id, received, company, title, location });
}

if (import.meta.main) {
  if (!database.ready) throw new Error("Use a server environment with Supabase configured.");
  const sponsor = process.argv[2] === "--sponsors";
  console.log(JSON.stringify(await inbox(process.argv[sponsor ? 3 : 2], { sponsor }), null, 2));
}
