// Draft answers only to eligible questions after the applicant reviews the request.
// Nothing here reaches a form by itself: each draft is shown first, and one that can't be backed up is dropped.
import { quoted, unsupported } from "./backed.js";
import { ownWords, plain, textOf } from "./form.js";
import { complete, prepareRequest } from "./generation.js";
import { writingInstructions } from "./writingInstructions.js";

const system = writingInstructions("Application answers");
const sections = ["introduction", "experience", "projects", "education", "certificates", "awards", "skills"];
export const resumeText = profile => sections.filter(name => profile[name]?.trim?.()).map(name => name[0].toUpperCase() + name.slice(1) + "\n" + profile[name].trim()).join("\n\n");
const how = field => field.type === "one" ? "choose" : field.type === "many" ? "choose several" : field.type === "long" ? "write" : "short";

// What will be sent, with the person's name and contact details taken out.
export function draftRequest(fields, posting, job, profile) {
  if (!fields.length || fields.some(field => !field.draft) || ownWords(fields, posting)) throw new Error("These questions need your own answers.");
  const questions = fields.map((field, i) => `${i + 1}. (${how(field)}) ${field.label}${field.note ? "\n   " + field.note.slice(0, 500) : ""}${field.options.length ? "\n   Choices: " + JSON.stringify(field.options.slice(0, 60)) : ""}`).join("\n");
  return prepareRequest({ role:{ title:job.title, company:job.company, location:job.location, description:textOf(posting.content) }, profile, contact:{},
    text:resumeText(profile) + "\n\nQuestions:\n" + questions });
}

const negative = answer => /^(?:\W*\d+\W+)?(?:no\b|none\b|never\b|not\b|n\/?a\b|i (?:do not|don't|have not|haven't|have no|am not)\b)/i.test(answer);
// Only what holds up: a choice that's on the list, proved by words that are in the résumé.
export function readDrafts(reply, fields, resume) {
  const found = new Map();
  let answers;
  try { answers = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1)).answers; } catch { throw new Error("The drafts came back unreadable."); }
  for (const item of Array.isArray(answers) ? answers : []) {
    if (!Number.isInteger(item?.n)) continue;
    const { n, answer, quote } = item, field = fields[n - 1];
    if (!field?.draft || found.has(field.id)) continue;
    if (field.type === "long") {
      const value = typeof answer === "string" ? answer.replace(/\s*—\s*/g, ", ").trim().slice(0, 4000) : "";
      if (value && !/\[\[PRIVATE_/.test(value)) found.set(field.id, { value });
      continue;
    }
    if (typeof quote !== "string" || quote.trim().length < 6 || !quoted(resume, quote)) continue;
    if (field.type === "many") {
      const value = (Array.isArray(answer) ? answer : [answer]).map(one => field.options.find(option => plain(option) === plain(one))).filter(one => one && !negative(one) && quoted(resume, one));
      if (value.length) found.set(field.id, { value:[...new Set(value)], quote:quote.trim() });
    } else if (field.type === "one") {
      const value = field.options.find(option => plain(option) === plain(answer));
      if (value && !negative(value)) found.set(field.id, { value, quote:quote.trim() });
    } else if (["string", "number"].includes(typeof answer)) {
      const value = String(answer).trim().slice(0, 300);
      if (value && !negative(value) && !unsupported(value, resume).length) found.set(field.id, { value, quote:quote.trim() });
    }
  }
  return found;
}

// Send only what remained in the editor. Never rebuild a request after the applicant redacts it.
export async function draftAnswers({ source, restore, fields, hosted }, profile, config, signal, sponsoredWrite, send) {
  if (!source.trim() || !fields.length || fields.some(field => !field.draft)) throw new Error("Review the questions first.");
  const reply = hosted ? await sponsoredWrite("Application answers", source, signal) : await complete(config, system, source, signal, send);
  return readDrafts(restore(reply, source), fields, resumeText(profile));
}
// What to point at while someone reads or edits a longer answer.
export const doubts = (field, value, job, profile) => [...new Set(unsupported(value, resumeText(profile), [field.label, field.note, job.title, job.company].join(" ")))].slice(0, 3);
