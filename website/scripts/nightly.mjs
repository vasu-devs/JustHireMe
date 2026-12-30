// The nightly collection, run by a timer on the maintainer's laptop. It reads every employer
// and stores the new list. /api/new-list then hands it to visitors.
//   vercel env run -e production -- npm run nightly
// The database address comes from the environment and is never printed.
import { homedir } from "node:os";
import { join } from "node:path";
import { due } from "../server/catalog.js";
import { runCollection } from "../server/collector.js";
import { patient } from "../server/patient.js";
import { store as database } from "../server/store.js";

if (!database.ready) throw new Error("No database address in this environment");
const store = patient(database, process.env.COLLECTED || join(homedir(), ".local/share/justhireme/collected"));
const say = ({ action, catalog }) => console.log(new Date().toISOString(), action, catalog?.total ?? 0, "jobs, checked", catalog?.checked);

// Only this offline process has the discovery key. The recovery run never spends it.
const exaKey = process.env.EXA_DISCOVERY === "1" ? process.env.EXA_API_KEY?.trim() || "" : undefined;
let result = await runCollection({ store, exaKey });
say(result);
// From 04:00 UTC on, a day that failed or missed some employers gets its one more try.
const late = () => new Date().getUTCHours() >= 4;
if (late() && due(result.catalog, Date.now(), true)) say(result = await runCollection({ store, recovery:true }));
if (result.catalog) await store.tidy(result.catalog.revision);
if (late() && due(result.catalog, Date.now())) throw new Error("There is no list from today");
