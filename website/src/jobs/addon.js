// Our browser add-on opens an employer's own form already filled in. The site works out the answers, and hands it those,
// the résumé and nothing else. It hears back which applications employers have confirmed. Without the add-on, nothing here does anything.
import { placeName, readPlaces } from "./places.js";
import { deviceStore } from "./storage.js";

const id = "cfhomgpeolopohghfnnghblnimnffnad", limit = 7 * 1024 * 1024;
const ask = message => new Promise(done => {
  const { runtime } = globalThis.chrome || {};
  if (!runtime?.sendMessage) return done();
  runtime.sendMessage(id, message, reply => done(runtime.lastError ? undefined : reply));
});
let systems = [];
// Someone who hasn't added a résumé has nothing to fill a form with.
export const findAddon = async personal => { const found = await ask({ type:"hello" }); systems = personal && found?.systems || []; };
export const canFill = job => systems.includes(job.id.split(":")[0]);
export const applyNote = job => canFill(job) ? `Finishes ${job.company}’s form with you, then opens it. You press submit.`
  : `Opens ${job.company}’s hiring page in a new tab. Nothing is sent automatically.`;

// The questions an employer publishes with the job. Null means the job isn't taking applications there any more.
export async function readPosting(job, signal) {
  const [, source, number] = /^greenhouse:([\w-]{1,80}):(\d{1,20})$/.exec(job.id);
  const reply = await fetch(`https://boards-api.greenhouse.io/v1/boards/${source}/jobs/${number}?questions=true`, { signal, credentials:"omit", referrerPolicy:"no-referrer" });
  if (reply.status === 404) return null;
  if (!reply.ok) throw new Error("The form didn’t load.");
  const posting = await reply.json();
  if (String(posting?.id) !== number || !Array.isArray(posting.questions)) throw new Error("The employer’s form has changed.");
  return posting;
}
export const countriesOf = job => [...new Set(readPlaces(job.location || "").places.map(({ country }) => country && placeName({ country })).filter(Boolean))];

const base64 = file => new Promise((done, failed) => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result.slice(reader.result.indexOf(",") + 1));
  reader.onerror = () => failed(reader.error);
  reader.readAsDataURL(file);
});
// The employer sees this name, so it says whose résumé it is.
const fileName = (name, file) => (name.normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "My") + "-Resume." + file.name.split(".").pop().toLowerCase();
export const attachable = original => !!original && !/\.json$/i.test(original.name) && original.size <= limit;
async function resumeOf({ original, profile }) {
  if (!attachable(original)) return;
  return { name:fileName(profile.full_name || "", original), type:original.type, data:await base64(original) };
}
export async function openFilled(job, fields, board, attach = false) {
  const { title, company, url, location, workplace } = job;
  const file = attach && fields.some(field => field.id === "resume" && field.type === "file") ? await resumeOf(board) : undefined;
  if (attach && !file) throw new Error("We couldn’t attach your résumé. Uncheck the box and attach it on the form.");
  const reply = await ask({ type:"apply", job:{ id:job.id, title, company, url, location, workplace }, file,
    fields:fields.map(({ id, type, label, key, answer }) => ({ id, type, label, key, value:answer?.value, check:!!answer?.check })) });
  if (!reply?.ok) throw new Error("The add-on didn’t answer. Reload this page and try again.");
}

// Answers kept for the next form, in this browser with everything else, and gone with it.
const at = async (mode, work) => {
  const db = await deviceStore();
  if (!db) return;
  return new Promise((done, failed) => {
    const change = db.transaction("notebook", mode), request = work(change.objectStore("notebook"));
    change.oncomplete = () => done(request?.result);
    change.onerror = change.onabort = () => failed(change.error);
  });
};
export const readKept = async () => await at("readonly", store => store.get("answers")).catch(() => undefined) || {};
export const keepAnswers = more => at("readwrite", store => {
  store.get("answers").onsuccess = ({ target }) => store.put({ ...target.result, ...more }, "answers");
});
export const forgetAnswer = key => at("readwrite", store => {
  store.get("answers").onsuccess = ({ target }) => { const { [key]:gone, ...rest } = target.result || {}; store.put(rest, "answers"); };
});
export const kept = (fields, now = new Date().toISOString()) => Object.fromEntries(fields.filter(({ key, value }) => key && value?.length).map(({ key, label, value }) => [key, { value, label, at:now }]));

// Confirmed applications wait in the add-on until each one is written down here, with the answers as they were sent.
export async function recordConfirmed(record) {
  const { confirmed = [] } = await ask({ type:"news" }) || {}, ids = [];
  for (const { job, fields = [] } of confirmed) if (await record(job)) { await keepAnswers(kept(fields)); ids.push(job.id); }
  if (ids.length) await ask({ type:"noted", ids });
  return ids.length;
}
