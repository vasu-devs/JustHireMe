// Opens the employer's form for our site, and remembers which tab is whose. It never reads a page.
const { local, session } = chrome.storage;
const get = async (area, name, otherwise) => (await area.get(name))[name] ?? otherwise;
const text = (value, most) => typeof value === "string" ? value.slice(0, most) : "";
const fileLimit = 7 * 1024 * 1024;
// One change at a time, so two tabs can't overwrite each other's, and clearing up after one can't take the résumé from the next.
let opening = Promise.resolve(), saving = Promise.resolve();
const change = work => saving = saving.catch(() => {}).then(work);
const tabs = work => opening = opening.catch(() => {}).then(work);

// The address is built here from the job's own ID. A page can't send us anywhere else.
function readJob(job) {
  const [, source, number] = /^greenhouse:([\w-]{1,80}):(\d{1,20})$/.exec(job?.id) || [];
  if (!source) return;
  const host = /^https:\/\/job-boards\.eu\.greenhouse\.io\//.test(job.url) ? "job-boards.eu.greenhouse.io" : "job-boards.greenhouse.io";
  return { id:job.id, source, number, host, form:`https://${host}/embed/job_app?for=${source}&token=${number}`,
    company:text(job.company, 200), title:text(job.title, 300), url:/^https:\/\//.test(job.url) ? text(job.url, 600) : "", location:text(job.location, 600), workplace:text(job.workplace, 40) };
}
// The answers our site worked out: which field, what to put there, whether to mark it for checking, and the name it's kept under.
const readFields = fields => (Array.isArray(fields) ? fields : []).slice(0, 300).map(field => ({ id:text(field?.id, 120), label:text(field?.label, 1000), key:text(field?.key, 600), check:!!field?.check,
  value:Array.isArray(field?.value) ? field.value.slice(0, 100).map(one => text(one, 1000)).filter(Boolean) : text(field?.value, 20000) })).filter(({ id }) => id);
function readFile(file) {
  if (file?.tooBig) return { tooBig:true };
  if (!file || typeof file.data !== "string" || !/^[\w+/=]*$/.test(file.data)) return;
  if (file.data.length > fileLimit * 4 / 3) return { tooBig:true };
  return { data:file.data, type:text(file.type, 120), name:text(file.name, 120) };
}

async function open({ job, fields, file }, from) {
  const wanted = readJob(job);
  if (!wanted) return { ok:false };
  // A second tab may have a different file or no permission to upload one.
  const entry = { job:wanted, fields:readFields(fields), from, file:readFile(file) };
  const tab = await chrome.tabs.create({ url:wanted.form, ...(from != null && { openerTabId:from }) });
  await session.set({ ["tab:" + tab.id]:entry });
  return { ok:true };
}

// Only the pages listed under externally_connectable can reach this.
chrome.runtime.onMessageExternal.addListener((message, sender, reply) => {
  if (sender.frameId !== 0) return;
  if (message?.type === "hello") reply({ ok:true, version:chrome.runtime.getManifest().version, systems:["greenhouse"] });
  else if (message?.type === "apply") {
    tabs(() => open(message, sender.tab?.id)).then(reply, () => reply({ ok:false }));
    return true;
  } else if (message?.type === "news") {
    get(local, "confirmed", []).then(confirmed => reply({ confirmed }));
    return true;
  } else if (message?.type === "noted") {
    const ids = Array.isArray(message.ids) ? message.ids : [];
    change(async () => local.set({ confirmed:(await get(local, "confirmed", [])).filter(({ job }) => !ids.includes(job.id)) })).then(() => reply({ ok:true }));
    return true;
  }
});

// Which of this job's own pages an address is: its form, its confirmation, or the list Greenhouse shows when there's no form.
function pageOf({ job }, address) {
  const { host, pathname, searchParams } = new URL(address), page = { "/embed/job_app":"form", "/embed/job_app/confirmation":"confirmation", "/embed/job_board":searchParams.has("error") && "gone" }[pathname.replace(/\/$/, "")];
  // The confirmation normally names the job. Should it ever stop, the tab still says whose it is.
  const names = (key, value) => searchParams.get(key) === value || page === "confirmation" && !searchParams.has(key);
  return host === job.host && names("for", job.source) && (page === "gone" || names("token", job.number)) ? page || undefined : undefined;
}
async function answer(message, sender) {
  const name = "tab:" + sender.tab?.id, entry = await get(session, name);
  const page = entry && pageOf(entry, sender.url), done = page === "confirmation";
  if (!page) return;
  // Once the form has been seen, the list of openings is just somewhere they've gone.
  if (page === "gone") return message.type === "job" && !entry.shown ? { job:entry.job, gone:true } : undefined;
  if (message.type === "shown" && page === "form" && entry.delivered) return session.set({ [name]:{ ...entry, shown:true } });
  if (message.type === "job") {
    if (done) return entry.sending ? { job:entry.job, done:true } : undefined;
    // The choice to fill and attach is for this opening only. Reloading must never upload a second time.
    if (entry.delivered || entry.finished) return;
    const { file, fields, ...rest } = entry;
    await session.set({ [name]:{ ...rest, delivered:true } });
    return { job:entry.job, fields, file };
  }
  if (message.type === "sending" && page === "form" && entry.shown && !entry.finished) {
    await session.set({ [name]:{ ...entry, sending:readFields(message.fields) } });
    return { ok:true };
  }
  if (message.type === "confirmed" && done && entry.sending) return change(async () => {
    const confirmed = await get(local, "confirmed", []), { id, company, title, url, location, workplace } = entry.job;
    // It waits here until our site has written it down, and then it's gone from the add-on.
    if (!confirmed.some(({ job }) => job.id === id)) confirmed.push({ job:{ id, company, title, url, location, workplace }, fields:entry.sending, at:new Date().toISOString() });
    await local.set({ confirmed });
    await session.set({ [name]:{ ...entry, fields:[], sending:undefined, finished:true } });
    return { ok:true };
  });
  if (message.type === "back" && entry.from != null) {
    const home = await chrome.tabs.update(entry.from, { active:true }).catch(() => null);
    if (home) await chrome.windows.update(home.windowId, { focused:true });
    return { ok:!!home };
  }
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0) return;
  tabs(() => answer(message, sender)).then(reply, () => reply());
  return true;
});
chrome.tabs.onRemoved.addListener(id => tabs(() => session.remove("tab:" + id)));
