// The database as the code sees it, kept in memory for the quick tests.
// tests/store.mjs runs one scenario against this and against a real Postgres,
// so the two cannot drift apart. `now` is only the clock for leases and limits.
// `reads` lists what reached the database. `kept` is Vercel's cache.
export function memoryStore({ now = Date.now } = {}) {
  const files = new Map(), kept = new Map(), limits = new Map(), counters = new Map(), visitors = new Map(), inbox = [], waitlist = [], runs = [], reads = [];
  let catalog = null;
  const copy = value => value === undefined ? null : JSON.parse(JSON.stringify(value));
  const holder = token => runs.find(run => run.token === token && run.leased > now());
  const calls = {
    catalog:() => catalog,
    file({ revision, name, most }) {
      const body = files.get(revision + "/" + name), today = limits.get("files");
      if (!body || most == null) return body;
      const size = Math.floor(Buffer.byteLength(body, "base64") / 750), used = today?.until >= now() ? today : { hits:0, until:now() + 86400000 };
      if (used.hits + size > most) throw new Error("Store request failed with P0001: Daily read limit reached");
      limits.set("files", { ...used, hits:used.hits + size });
      return body;
    },
    status:() => ({ catalog, runs:runs.slice(0, 30).map(run => run.report) }),
    claim({ token, slot, known, report, seconds }) {
      if (runs.some(run => run.leased > now())) return "running";
      if (runs.some(run => run.slot === slot)) return "attempted";
      if ((catalog?.revision ?? null) !== known) return "changed";
      runs.unshift({ token, slot, report, leased:now() + seconds * 1000 });
      return "claimed";
    },
    add_file({ token, revision, name, body }) {
      if (!holder(token)) return false;
      files.set(revision + "/" + name, body);
      return true;
    },
    publish({ token, meta, report }) {
      const run = holder(token), prior = catalog?.revision;
      if (!run) return false;
      Object.assign(run, { report, leased:null });
      catalog = meta;
      for (const name of files.keys()) if (![meta.revision, prior].includes(name.split("/")[0])) files.delete(name);
      return true;
    },
    fail({ token, report }) {
      const run = runs.find(run => run.token === token && run.leased);
      if (run) Object.assign(run, { report, leased:null });
      return Boolean(run);
    },
    admit({ names, limits:most, seconds }) {
      for (const name of names) if (limits.get(name)?.until < now()) limits.delete(name);
      if (names.some((name, i) => limits.get(name)?.hits >= most[i])) return false;
      for (const name of names) limits.set(name, { until:now() + seconds * 1000, ...limits.get(name), hits:(limits.get(name)?.hits || 0) + 1 });
      return true;
    },
    submit({ caller, box, digest, id, fields }) {
      if (!calls.admit({ names:["submit:" + caller], limits:[6], seconds:3600 })) return "limited";
      if (inbox.some(row => row.box === box && row.digest === digest)) return "known";
      inbox.unshift({ box, digest, id, fields, received:new Date(now()).toISOString() });
      return "saved";
    },
    inbox:({ box, id }) => inbox.filter(row => row.box === box && (!id || row.id === id)).map(({ id, fields, received }) => ({ ...fields, id, received })),
    waiting:({ list }) => waitlist.filter(row => row.list === list).length,
    join({ caller, email, list }) {
      if (!calls.admit({ names:["join:" + caller], limits:[8], seconds:3600 })) return { limited:true };
      const already = waitlist.some(row => row.email === email && row.list === list);
      if (!already) waitlist.push({ email, list });
      return { already, count:calls.waiting({ list }) };
    },
    totals:({ names }) => Object.fromEntries(names.filter(name => counters.has(name)).map(name => [name, counters.get(name)])),
    count({ name, start, visitor, seconds }) {
      if (!counters.has(name)) counters.set(name, start);
      const counted = !(visitors.get(visitor) >= now());
      if (counted) {
        visitors.set(visitor, seconds ? now() + seconds * 1000 : Infinity);
        counters.set(name, counters.get(name) + 1);
      }
      return { counted, total:counters.get(name) };
    },
    carry({ counters:held, waitlist:people, inbox:sent }) {
      if (counters.has("carried-over")) return false;
      counters.set("carried-over", 1);
      for (const { name, total, start } of held) counters.set(name, total + (counters.has(name) ? counters.get(name) - start : 0));
      for (const { email, list } of people) if (!waitlist.some(row => row.email === email && row.list === list)) waitlist.push({ email, list });
      for (const { box, digest, fields } of sent) if (!inbox.some(row => row.box === box && row.digest === digest)) inbox.push({ box, digest, id:fields.id, fields, received:fields.received });
      return true;
    },
  };
  return {
    ready:true, files, kept, runs, reads,
    async call(name, values = {}) {
      const result = copy(calls[name](copy(values)));
      reads.push({ name, bytes:JSON.stringify(result).length });
      return result;
    },
    async recall(name) { return copy(kept.get(name)); },
    async keep(name, value) { kept.set(name, copy(value)); },
  };
}
