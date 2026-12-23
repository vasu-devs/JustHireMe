// Experience, projects and education are plain text with one convention: an
// entry is a heading line and the points under it, each marked "• ". A blank
// line separates entries. Import, the editor, matching and every document read
// them here, so a point can never drift away from the job it belongs to.
export const entryLimit = 8000;

const irregular = ("built led ran grew wrote drove won cut sold spoke taught oversaw made brought set held took kept met began " +
  "rebuilt rewrote sped spun found put gave got shot drew hit beat split overhauled onboarded").split(" ").join("|");
const notVerbs = ("embedded applied advanced certified registered licensed chartered united limited distributed allied " +
  "associated unlimited related dedicated detailed need speed seed feed breed integrated").split(" ").join("|");
const action = new RegExp("^(?!(?:" + notVerbs + ")\\b)(?:(?:successfully|also|then|single-handedly|personally|consistently|proactively|jointly|co|up)[ -])?" +
  "(?:\\p{L}{2,}ed|" + irregular + ")\\b(?! (?:engineer|developer|manager|accountant|nurse|systems|services|testing)s?\\b)", "iu");
const doing = ("analyse analyze answer apply approve assemble assess assist audit automate build care check coach collaborate collect conduct coordinate create deliver " +
  "design develop drive ensure evaluate forecast handle help implement improve inspect install investigate lead maintain manage mentor monitor negotiate operate organise " +
  "organize oversee own perform plan prepare present process produce provide reconcile repair report research resolve review run schedule sell serve support teach test track train triage " +
  "troubleshoot update work write").split(" ").join("|");
// A duty in the present tense: "Prepare monthly accounts", but not "Lead engineer".
const present = new RegExp("^(?:" + doing + ")(?:,? (?:and |& )?(?:" + doing + "))*\\s+(?!of\\b|and\\b|for\\b|&)(?:up to )?[\\p{Ll}\\p{N}]", "iu");

const mark = /^\s*(?:[•●▪■◦‣∙·*➢➤►✓✔→\uf000-\uf0ff]|[-–—](?=\s)|o(?=\s+\p{Lu}))\s*/u;
export const unmark = text => text.replace(mark, "").trim();
export const isMarked = text => mark.test(text);

const names = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const month = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|spring|summer|autumn|fall|winter)";
const moment = "(?:" + month + "\\.?,?\\s*['’]?(?:(?:19|20)\\d{2}|\\d{2}(?!\\d))|(?:0?[1-9]|1[0-2])\\s?[./]\\s?(?:19|20)\\d{2}|(?:19|20)\\d{2}-(?:0[1-9]|1[0-2])(?:-\\d{2})?|(?:19|20)\\d{2})";
const today = "(?:present|current(?:ly)?|now|ongoing|today|till date|to date|date)";
const range = new RegExp("(?<![\\d./-])(" + moment + ")\\s*(?:[-–—~]|\\bto\\b|\\buntil\\b|\\btill\\b|·)\\s*(" + moment + "|" + today + ")(?![\\p{L}\\d])", "iu");
const single = new RegExp("(?<![\\d./-])" + moment + "(?![\\d./-])", "iu");
export const hasRange = text => range.test(text);
export const hasDates = text => range.test(text) || single.test(text);
const role = /\b(?:engineers?|developers?|designers?|analysts?|accountants?|scientists?|consultants?|specialists?|managers?|associates?|executives?|interns?|internship|director|writer|lead|architect|recruiter|marketer|researcher|coordinator|nurse|teacher|tutor|officer|strategist|editor|technician|administrator|representative|assistant|founder|president|head of|vp|trainee|apprentice|programmer|advisor|supervisor|planner|producer|sde|cto|ceo|coo|cfo|partner|agent|cashier|driver|chef|lawyer|paralegal|pharmacist|doctor|physician|therapist|operator|clerk|buyer|mechanic|electrician|instructor|professor|lecturer|fellow|volunteer|freelancer?)\b/iu;
export const hasRole = text => role.test(text);
export const saysAction = text => action.test(text) || /^(?:I|We)\b/.test(text) ||
  present.test(text) && !(text.length < 60 && !/[.]$/.test(text) && !/^\S+ (?:an?|the|all|our|their|its|\d+)\b/.test(text) && role.test(text.replace(/^\S+\s/, "")));
// Lines that describe the entry above them, never a new one.
const detail = /^(?:tech(?:nical)?(?: stack)?|technologies(?: used)?|tools?(?: used)?|stack|environment|skills(?: used)?|platforms?|languages?|frameworks?|built with|role|team(?: size)?|client|link|url|demo|code|repo(?:sitory)?|github|website|live|cgpa|gpa|grade|percentage|minor|relevant coursework|coursework|thesis|dissertation|modules)\s*[:–-]\s*\S/i;
export const isNote = text => detail.test(text);
const degree = /\b(?:b\.?\s?tech|m\.?\s?tech|b\.?\s?sc|m\.?\s?sc|b\.?\s?a|m\.?\s?a|b\.?\s?com|m\.?\s?com|b\.?\s?e|m\.?\s?e|bba|mba|bca|mca|b\.?\s?des|m\.?\s?des|ph\.?\s?d|bachelors?|bachelor['’]s|masters?|master['’]s|diploma|associate degree|a[- ]levels?|gcses?|high school|class (?:x|xii|10|12)|hsc|ssc|10th|12th|intermediate)\b/iu;

// Months since year 0, so that two moments subtract.
function months(text, end) {
  const lower = text.toLowerCase();
  if (new RegExp("^" + today + "$", "i").test(lower)) return null;
  const word = names.findIndex(name => lower.startsWith(name));
  const year = lower.match(/(?:19|20)\d{2}/)?.[0] || "20" + lower.match(/(\d{2})\s*$/)?.[1];
  const number = lower.match(/^(\d{1,2})\s?[./]/)?.[1] || lower.match(/^\d{4}-(\d{2})/)?.[1];
  const at = word >= 0 ? word : number ? number - 1 : 0;
  return year * 12 + at + (end && (word >= 0 || number) ? 1 : 0);
}

export function readRange(text, now = new Date()) {
  const match = range.exec(text);
  if (!match) return null;
  const from = months(match[1]), to = months(match[2], true) ?? now.getFullYear() * 12 + now.getMonth() + 1;
  return { text:match[0], from, to:Math.max(from, to), current:months(match[2]) === null };
}

// Overlapping jobs count once. Internships count only when there is nothing else.
export function yearsOf(headings, now) {
  const jobs = headings.map(text => ({ text, span:readRange(text, now) })).filter(job => job.span);
  const real = jobs.filter(job => !/\b(?:intern(?:ship)?s?|trainee|apprentice|volunteer)\b/i.test(job.text));
  let total = 0, reached = -Infinity;
  for (const { span:{ from, to } } of (real.length ? real : jobs).sort((a,b) => a.span.from - b.span.from)) {
    total += Math.max(0, to - Math.max(from, reached));
    reached = Math.max(reached, to);
  }
  return Math.round(total / 6) / 2;
}

function startsProperly(text) {
  const words = text.replace(/[^\p{L}\p{N} ]+/gu, " ").split(/\s+/).filter(word => word.length > 3);
  return !words.length || words.filter(word => /^[\p{Lu}\p{N}]/u.test(word)).length / words.length >= 0.6;
}
export function looksLikeHeading(text, kind) {
  if (saysAction(text) || detail.test(text) || text.length > 150) return false;
  if (range.test(text)) return true;
  if (/[.!?;]$/.test(text) && !/\b(?:inc|ltd|pvt|co|corp|llc)\.$/i.test(text)) return false;
  if (text.length <= 60 && /^[\p{Lu}\p{N}]/u.test(text) && (kind === "projects" || role.test(text))) return true;
  return text.length <= 100 && (startsProperly(text) || single.test(text) && text.length <= 80);
}

const joinDates = text => text.replace(/(\d{4}(?:-\d{2})*) · (?=\d{4}|Present)/gi, "$1 – ");

// "Role — Employer — Built X" is how earlier versions stored an entry.
function splitJoined(text) {
  const parts = text.split(" — ").map(part => part.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  let at = parts.findIndex(saysAction);
  if (at < 0) at = parts.findIndex((part, i) => i && part.split(" ").length >= 6 && !range.test(part));
  if (at === 0) return null;
  if (at < 0) return { heading:joinDates(parts.join(" · ")), points:[], open:true };
  return { heading:joinDates(parts.slice(0, at).join(" · ")), points:parts.slice(at) };
}

// "Rainfall forecast: Predicted monthly rainfall with Python."
function splitLabel(text) {
  const [, name, rest] = text.match(/^([^:]{2,60}):\s+(.+)$/) || [];
  return rest && (saysAction(rest) || rest.split(" ").length >= 6) ? { heading:name, points:[rest] } : null;
}

const onlyDates = text => text.replace(range, "").replace(single, "").replace(/[\s()|,·–-]/g, "") === "";
function joinHeading(entry, text) {
  // Dates read best at the end, wherever the résumé put them.
  const parts = entry.heading.split(" · "), dates = onlyDates(parts.at(-1)) ? parts.splice(-1) : [];
  // "American University of" broke across two lines.
  if (/(?:[,&]|\b(?:of|and|for|the|at|in|de|du))$/i.test(parts.at(-1) || "")) text = parts.pop() + " " + text;
  entry.heading = [...parts, text, ...dates].join(" · ");
  entry.lines++;
}

export function readEntries(text, kind = "experience") {
  const entries = [];
  let entry, gap = true;
  const start = (heading, points = []) => { entries.push(entry = { heading, points, lines:heading ? 1 : 0 }); };
  const open = fresh => entry?.heading && !fresh && !entry.closed;
  // Pasted text often has a blank line between a job and its bullets.
  const follows = (fresh, marked) => entry?.heading && !entry.closed && (!fresh || marked || !entry.points.length);
  const lines = String(text || "").split(/\r?\n/);
  for (const [at, raw] of lines.entries()) {
    if (!raw.trim()) { gap = true; continue; }
    const line = unmark(raw).replace(/\s+/g, " ");
    if (!line) continue;
    const marked = isMarked(raw), fresh = gap;
    gap = false;
    const joined = !marked && !detail.test(line) && (splitJoined(line) || kind === "projects" && splitLabel(line));
    if (kind === "certificates" || kind === "awards") {
      if (open(fresh) && onlyDates(line) && !hasDates(entry.heading)) joinHeading(entry, line);
      else start(joined ? joined.heading : line, joined?.points);
    } else if (joined) {
      start(joined.heading, joined.points);
      entry.closed = !joined.open;
    } else if (marked || saysAction(line)) {
      if (follows(fresh, marked)) entry.points.push(line);
      else start("", [line]);
    } else if (looksLikeHeading(line, kind) ||
      // A block's first line, right above its bullets, names them however it reads.
      fresh && line.length <= 150 && !/[.!?;:]$/.test(line) && !detail.test(line) && lines[at + 1]?.trim() && isMarked(lines[at + 1])) {
      const merge = open(fresh) && !entry.points.length && entry.lines < 4 &&
        !(hasDates(entry.heading) && hasDates(line)) &&
        !(kind === "experience" && role.test(entry.heading) && role.test(line)) &&
        !(degree.test(entry.heading) && degree.test(line)) &&
        !(kind === "projects" && !onlyDates(line));
      if (merge) joinHeading(entry, line);
      else start(line);
    } else if (open(fresh)) entry.points.push(line);
    else start("", [line]);
  }
  return entries.map(({ heading, points }) => ({ heading, points }));
}

export const writeEntry = ({ heading, points }) =>
  heading ? [heading, ...points.map(point => "• " + point)].join("\n") : points.join("\n");

// Drop whole entries past the limit, never half a sentence.
export function writeEntries(entries, limit = entryLimit) {
  let text = "";
  for (const [i, entry] of entries.entries()) {
    const next = (text && "\n\n") + writeEntry(entry);
    if (text.length + next.length > limit) return { text, dropped:entries.length - i };
    text += next;
  }
  return { text, dropped:0 };
}

// One way to write dates and separators, whatever the résumé used.
export const tidyHeading = heading => heading.replace(/\s*\|\s*/g, " · ")
  .replace(range, (_, from, to) => from.trim() + " – " + (/^(?:present|current(?:ly)?|now|ongoing|today|till date|to date|date)$/i.test(to) ? "Present" : to.trim()))
  .replace(/\s+·\s+$/, "");

// "Senior Engineer · Acme, Pune · Mar 2022 – Present" in the parts a page shows.
export function headingParts(heading) {
  const dates = range.exec(heading)?.[0] ?? single.exec(heading)?.[0] ?? "";
  const rest = heading.replace(dates, "").replace(/\(\s*\)/g, "").split(/\s*[·|\t]\s*|\s+[-–—]\s+/)
    .map(part => part.replace(/^[\s,–-]+|[\s,–-]+$/g, "")).filter(Boolean);
  const comma = rest.length === 1 ? rest[0].match(/^(.*?)(?:,\s*|\s+(?:at|@)\s+)(.+)$/) : null;
  const [title = "", ...detail] = comma ? [comma[1], comma[2]] : rest;
  return { title, detail:detail.join(" · "), dates:dates.replace(/\s*(?:[-–—~]|\bto\b)\s*/i, " – ").trim() };
}
