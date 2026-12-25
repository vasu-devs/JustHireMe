import { detectedSkills } from "./fit.js";
import { spoken } from "./languages.js";
import { placeName, readPlaces } from "./places.js";
import { entryLimit, hasDates, hasRange, hasRole, headingParts, isMarked, readEntries, saysAction, tidyHeading, unmark, writeEntries, yearsOf } from "./entries.js";

export const skillLimit = 60, skillsLength = 1300;
const clean = value => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
const list = value => Array.isArray(value) ? value : [];
const unique = names => [...new Map(names.filter(Boolean).map(name => [name.toLowerCase(), name])).values()];

// A whole number of names, never half of one.
export function skillText(names) {
  let text = "";
  for (const name of unique(names).slice(0, skillLimit)) {
    if (text.length + name.length + 2 > skillsLength) break;
    text += (text && ", ") + name;
  }
  return text;
}

const monthNames = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const readable = date => clean(date).replace(/^(\d{4})-(\d{2})(?:-\d{2})?$/, (_, year, month) => (monthNames[month - 1] || "") + " " + year).trim();
const kinds = { work:"experience", exp:"experience", experience:"experience", projects:"projects", education:"education",
  certificates:"certificates", certifications:"certificates", certs:"certificates", awards:"awards", achievements:"awards" };
const titleKeys = { experience:[["role","position"],["co","company","name"]], projects:[["title","name"],["role"]],
  education:[["degree","studyType","title"],["area"],["institution","school"]], certificates:[["title","name"],["issuer"]], awards:[["title","name"],["awarder"]] };

// JSON Résumé, or a profile exported from here or the desktop app. Only
// reviewed fields go into the matching profile.
function readResume(data) {
  const basics = data.basics || { name:data.n, summary:data.s, url:data.identity?.website_url, location:{ city:data.identity?.city } };
  if (!basics || typeof basics.name !== "string" || !basics.name.trim())
    throw new Error("Choose a JSON Résumé file containing basics.name.");
  const terms = list(data.skills).flatMap(skill => typeof skill === "string" ? [skill] :
    list(skill?.keywords).length ? skill.keywords : [skill?.name ?? skill?.n]);
  function readItem(item, kind) {
    if (typeof item === "string") return readEntries(item, kind)[0];
    const pick = keys => keys.map(key => clean(item?.[key])).find(Boolean);
    const tech = ["s","keywords","skills","stack","tech","technologies","tools","tech_stack"]
      .flatMap(key => [item?.[key]].flat()).flatMap(value => clean(value).split(",")).map(clean).filter(Boolean);
    terms.push(...tech);
    const start = readable(item?.startDate), end = readable(item?.endDate);
    const dates = clean(item?.period) || [start, end || (start && kind === "experience" ? "Present" : "")].filter(Boolean).join(" – ") || readable(item?.date);
    const points = [item?.d, item?.summary, item?.description, item?.impact, ...list(item?.highlights), ...list(item?.points)]
      .flatMap(text => typeof text === "string" ? text.split(/\r?\n/) : []).map(unmark).map(clean).filter(Boolean);
    const heading = unique([...titleKeys[kind].map(pick), dates]).join(" · ");
    // A title that is a sentence is a point someone typed on its own line.
    const alone = !points.length && saysAction(heading);
    return { heading:alone ? "" : heading, points:[...alone ? [heading] : [], ...unique(points), ...tech.length ? ["Tools: " + unique(tech).join(", ")] : []] };
  }
  const found = {};
  for (const [key, kind] of Object.entries(kinds)) if (!found[kind]?.length) found[kind] = list(data[key]).map(item => readItem(item, kind)).filter(item => item?.heading || item?.points.length);
  const sections = Object.fromEntries(Object.entries(found).map(([kind, entries]) => [kind, writeEntries(entries)]));
  return {
    full_name:clean(basics.name).slice(0, 100),
    email:clean(basics.email).slice(0, 254), phone:clean(basics.phone).slice(0, 40),
    priorities:clean(basics.priorities).slice(0, 160),
    years:/^\d{1,2}(?:\.5)?$/.test(String(basics.years).trim()) && Number(basics.years) <= 80 ? String(Number(basics.years)) :
      String(yearsOf((found.experience || []).map(entry => entry.heading)) || ""),
    goal:clean(basics.label).slice(0, 120),
    region:clean(basics.location?.city).slice(0, 120),
    workplace:["Remote","Hybrid","On-site"].includes(basics.workplace) ? basics.workplace : "",
    skills:skillText(terms.map(clean)),
    introduction:clean(basics.summary).slice(0, 1800),
    portfolio:clean(basics.url).startsWith("https://") ? clean(basics.url).slice(0, 500) : "",
    ...Object.fromEntries(Object.entries(sections).map(([kind, { text }]) => [kind, text])),
    dropped:Object.values(sections).reduce((sum, { dropped }) => sum + dropped, 0),
  };
}

// The same shape back out, one item per entry.
export function exportEntries(text, kind) {
  const iso = part => part && part.replace(/^(\p{L}{3})\p{L}*\.? (\d{4})$/u, (all, name, year) => {
    const at = monthNames.findIndex(month => month.toLowerCase() === name.toLowerCase());
    return at < 0 ? all : year + "-" + String(at + 1).padStart(2, "0");
  });
  const [[title], other] = titleKeys[kind];
  const names = { role:"position", co:"company", title:kind === "projects" || kind === "certificates" ? "name" : "title", degree:"studyType", area:"institution", issuer:"issuer", awarder:"awarder" };
  return readEntries(text, kind).map(({ heading, points }) => {
    if (!heading) return { [names[title]]:points[0] };
    const parts = headingParts(heading), [start, end] = parts.dates.split(" – ");
    return { [names[title]]:parts.title, ...parts.detail && { [names[other?.[0]] || "company"]:parts.detail },
      ...end ? { startDate:iso(start), ...!/^present$/i.test(end) && { endDate:iso(end) } } : start && { date:iso(start) },
      ...points.length && { highlights:points } };
  });
}

// A line is a section heading when every word belongs to this vocabulary.
// Earlier rows win: "Project experience" is projects, "Skills summary" is skills.
const vocabulary = [
  ["other", "interests interest hobbies hobby references referees reference referral declaration"],
  ["experience", "experience experiences employment internships internship positions volunteering"],
  ["projects", "projects project"],
  ["skills", "skills skill skillset competencies competency technologies technology tools expertise proficiencies proficiency stack languages language software toolkit"],
  ["introduction", "summary objective about overview statement introduction bio profile"],
  ["education", "education educational qualifications qualification academics scholastic"],
  ["certificates", "certifications certification certificates certificate licenses licences license licensure courses coursework training trainings"],
  ["awards", "awards award achievements achievement honours honors accomplishments scholarships publications patents recognition"],
  ["contact", "contact"],
  ["other", "personal details detail information activities extracurricular curricular memberships affiliations strengths traits"],
  ["education", "academic"],
  ["experience", "work background history career"],
].map(([section, words]) => [section, new Set(words.split(" "))]);
const modifiers = new Set(("a an and of the my me in for other relevant professional personal career executive work working key core technical soft hard selected notable " +
  "industry industrial additional recent previous past current clinical teaching research corporate volunteer volunteering leadership related areas area top main special " +
  "programming tech known spoken it computer digital functional professional's major minor academic open source side freelance continuing vocational military public extra " +
  "co honors honours field business life brief short general online completed").split(" "));
const keyWords = new Set(vocabulary.flatMap(([, words]) => [...words]));
const inside = /^(?:(?:key|major|main|core|primary|notable|selected|roles?|job)\b[ &]*(?:and )?)*(?:responsibilit(?:y|ies)|duties|deliverables|contributions|highlights|achievements|accomplishments|description|tasks)(?: (?:include|included|and|&) ?(?:achievements|duties|responsibilities|accomplishments)?)?$/i;

function sectionOf(label) {
  const words = label.toLowerCase().replace(/[’']/g, "'").replace(/[&+/,–—-]/g, " ").replace(/[^\p{L}' ]/gu, "").split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 6 || !words.every(word => keyWords.has(word) || modifiers.has(word))) return;
  if (/^projects? experience$/.test(words.join(" "))) return "projects";
  if (words.includes("summary") && words.includes("qualifications")) return "introduction";
  return vocabulary.find(([, names]) => words.some(word => names.has(word)))?.[0];
}
// "E X P E R I E N C E" and "W O R K  E X P E R I E N C E", as design tools export them.
function closeUp(text) {
  if (!/^(?:\p{L} +){3,}\p{L}$/u.test(text.trim())) return text;
  const joined = text.trim().split(/\s{2,}|\t/).map(word => word.replaceAll(" ", "")).join(" ");
  if (sectionOf(joined) || joined.includes(" ")) return joined;
  const all = [...keyWords, ...modifiers].filter(word => word.length > 1).sort((a, b) => b.length - a.length);
  const split = rest => {
    if (!rest) return [];
    for (const word of all) if (rest.startsWith(word)) { const tail = split(rest.slice(word.length)); if (tail) return [word, ...tail]; }
  };
  return split(joined.toLowerCase())?.join(" ").toUpperCase() || joined;
}

const email = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/i;
const phone = /(?<![\w./-])(?:\+\s?\d{1,3}[\s.-]?)?(?:\(\d{2,5}\)[\s.-]?)?\d{2,5}(?:[\s.-]?\d{2,5}){1,4}(?![\w/-]|\.\d)/g;
const link = /(?:https?:\/\/|www\.)[^\s|,;<>()]+|(?<![@\w.-])(?:[a-z0-9-]+\.)+(?:com|dev|io|me|net|org|in|co|ai|app|design|page|site|tech|xyz|uk|ca|de|eu)(?:\/[^\s|,;<>()]*)?(?![\w@])/gi;
function phoneIn(text) {
  for (const [found] of text.replace(link, " ").matchAll(phone)) {
    const digits = found.replace(/\D/g, "");
    if (digits.length >= 8 && digits.length <= 15 && !hasRange(found) && !/^(?:19|20)\d{2}\D+(?:19|20)\d{2}$/.test(found.trim())) return found.trim();
  }
  return "";
}
// Facts about the person that don't belong on an application.
const personal = /^(?:father|mother|spouse|husband|guardian)(?:['’]?s)?(?: name)?\b.*[:–-]|^(?:date of birth|d\.?o\.?b\.?|gender|sex|marital status|nationality|religion|caste|passport(?: (?:no|number))?|age|blood group|pan(?: no| number)?|aadhaa?r(?: no| number)?)\s*[:–-]|^(?:place|date|signature)\s*:|\b(?:I|we) (?:do )?hereby (?:declare|solemnly)|\bthe (?:above|information)[\w -]{0,40}\b(?:true|correct)\b|^references? (?:are |is )?(?:available|provided|furnished)/i;

const unfinished = /(?:[,&/–-]|\b(?:and|or|of|the|a|an|with|for|to|in|on|at|by|from|using|into|across|including|via|as|per|between|through|over|under|that|which|while|our|their|its))$/i;
// Text files and Word keep hard line breaks. A PDF is already joined by layout.
function joinWrapped(lines) {
  const result = [];
  for (const line of lines) {
    const before = result.at(-1);
    const text = line.trim();
    const starts = /^\p{Ll}/u.test(text) && !/^\p{Ll}+\p{Lu}/u.test(text) && text.search(link) !== 0 && !email.test(text.split(/\s/)[0]);
    if (before && text && !isMarked(line) && !sectionOf(text.replace(/:$/, "")) && !/[.!?:;]$/.test(before) &&
      !(isMarked(before) && /^\p{L}[\w ]{0,30}:/u.test(text)) &&
      (unfinished.test(before) && !hasRange(text) || starts && before.trim().length > 25 && !hasRange(before)))
      result[result.length - 1] = before.replace(/(\p{Ll})-$/u, "$1-").replace(/\s+$/, "") + (/\p{Ll}-$/u.test(before) ? "" : " ") + text;
    else result.push(line);
  }
  return result;
}

const levels = "(?:advanced|intermediate|beginner|expert|fluent|native|proficient|basics?|basic knowledge|professional|conversational|working knowledge|mother tongue|elementary|full professional|limited working|bilingual|[abc][12]|\\d+\\+? ?(?:years?|yrs?)(?: (?:of )?experience)?|\\d{1,3} ?%)(?: (?:level|proficiency|user|speaker))?";
const levelOnly = new RegExp("^" + levels + "$", "i"), levelEnd = new RegExp("\\s*(?:[-–—:]\\s*)?\\b" + levels + "$", "i");
const labelWord = /^(?:&|and|\/|ai|ml|llms?|voice|programming|scripting|languages?|frameworks?|librar(?:y|ies)|tools?|tooling|databases?|data|cloud|devops|infra(?:structure)?|testing|back-?end|front-?end|web|mobile|platforms?|technolog(?:y|ies)|technical|soft|other|design|analytics|methodolog(?:y|ies)|operating|systems?|software|hardware|core|office|marketing|skills?)$/i;
// "Rust Languages: Python" is the end of one group and the start of the next, set on one line.
function groups(line) {
  const found = [], parts = line.split(/(?<=:)\s+/);
  let left = "";
  for (const part of parts) {
    const words = part.split(" ");
    let at = words.length;
    if (part.endsWith(":")) while (at && labelWord.test(words[at - 1].replace(/:$/, ""))) at--;
    while (at < words.length && !/^\p{Lu}/u.test(words[at])) at++;
    if (!at || at === words.length || !/[,;]/.test(left + words.slice(0, at).join(" "))) { left += (left && " ") + part; continue; }
    found.push((left + (left && " ") + words.slice(0, at).join(" ")).trim());
    left = words.slice(at).join(" ");
  }
  return [...found, left].filter(Boolean);
}
const isSkill = label => { const [name, ...more] = detectedSkills(label); return !more.length && name?.toLowerCase() === label.trim().toLowerCase(); };

export function readSkills(lines) {
  const names = [];
  for (const line of lines.flatMap(groups)) {
    // "Languages: Python, SQL" is a label and its values. So is "Languages", a gap, then a list.
    const [, label, list] = /^([\p{L}&/ -]{2,42})(?::|\t(?=[^\t]*[,;|•·][^\t]*$))\s*(.+)$/u.exec(line) || [];
    const values = (list ? (isSkill(label) ? label + ", " : "") + list : line.replace(/^[\p{L}&/ -]{2,42}:\s*/u, "")).replace(/[●○■□★☆▪◆◇]{2,}/g, "");
    for (const part of values.match(/(?:\([^)]*\)|[^,;|•·\t(])+/g) || []) {
      const [, outer, inner] = part.trim().match(/^([^(]*)(?:\(([^)]*)\))?/) || [];
      const nested = inner?.split(/[,;/]/).map(clean).filter(name => name && !levelOnly.test(name)) || [];
      for (const raw of [outer, ...nested]) {
        const name = clean(raw).replace(/^(?:and|&|or)\s+/i, "")
          .replace(/^(?:(?:highly |very )?(?:proficien(?:t|cy)|experienced?|skilled|expert(?:ise)?|strong|good|knowledge|familiar(?:ity)?|(?:basic |good |strong )?(?:working )?knowledge|hands-on experience|well[- ]versed)\s+(?:in|with|of|at)\s+)/i, "")
          .replace(/^[^\p{L}\p{N}.]+|(?:\s+(?:and|or|&))?[\s.:–-]*$/gu, "");
        const level = name.replace(levelEnd, "").trim();
        const skill = level && !levelOnly.test(name) ? level : levelOnly.test(name) ? "" : name;
        if (skill && skill.length <= 40 && skill.split(" ").length <= 5 && /[\p{L}]/u.test(skill)) names.push(skill);
      }
    }
  }
  return unique(names);
}

const suffix = /,?\s*\b(?:RN|BSN|MSN|LPN|CPA|CFA|ACCA|MBA|Ph\.?D\.?|MD|MBBS|PMP|Esq\.?|CA|PE|B\.?Tech|M\.?Tech|CISSP)\b\.?/g;
function readName(text) {
  const name = text.replace(/^(?:name|full name)\s*:\s*/i, "").replace(suffix, "").replace(/^(?:mr|mrs|ms|miss|dr)\.?\s+/i, "").replace(/[\s,]+$/, "").trim();
  if (!/^[\p{L}\p{M} .’'-]{2,70}$/u.test(name) || name.split(" ").length > 6 || hasRole(name) || sectionOf(name)) return "";
  return sentenceCase(name);
}
// Text set entirely in capitals gets its case back. Short words stay: "HR", "VP".
function sentenceCase(text) {
  if (text !== text.toUpperCase() || !/\p{Lu}{4}/u.test(text)) return text;
  return text.replace(/\p{L}{4,}|\b(?:OF|AND|THE|FOR|IN|AT|TO)\b/gu, word => word.length < 4 ? word.toLowerCase() : word[0] + word.slice(1).toLowerCase());
}

// "A I S H A K H A N" loses the gap between its words. The email address often
// says where it was.
function splitName(name, address = "") {
  if (!name || /[\s.-]/.test(name) || name.length < 7) return name;
  for (const part of address.split("@")[0].toLowerCase().split(/[^\p{L}]+/u)) {
    if (part.length < 3 || part.length >= name.length) continue;
    const at = name.toLowerCase().startsWith(part) ? part.length : name.toLowerCase().endsWith(part) ? name.length - part.length : 0;
    if (at) return name.slice(0, at) + " " + name[at].toUpperCase() + name.slice(at + 1);
  }
  return name;
}

function regionOf(lines) {
  for (const line of lines) {
    const text = line.replace(/^(?:address|location|city|based in|lives in|current location|permanent address)\s*[:–-]?\s*/i, "")
      .replace(email, " ").replace(link, " ").replace(/\b\d{5,6}(?:-\d{4})?\b|\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/g, " ");
    if (hasRole(text) || saysAction(text) || text.length > 140) continue;
    const place = readPlaces(text).places.find(item => item.country && (item.city || item.area)) || readPlaces(text).places.find(item => item.country);
    if (place) return placeName(place);
  }
  return "";
}

function linksIn(text) {
  return [...text.replace(new RegExp(email.source, "gi"), " ").matchAll(link)].map(([url]) => url.replace(/[.,)]+$/, ""))
    .map(url => "https://" + url.replace(/^https?:\/\//i, "")).filter(url => { try { return new URL(url).hostname.includes("."); } catch { return false; } });
}

const words = { one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, fifteen:15, twenty:20 };
function statedYears(text) {
  const match = text.match(/\b(\d{1,2}(?:\.\d)?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty)\s*\+?\s*(?:years?|yrs?)\b(?!\s*old)/i);
  const count = match && (words[match[1].toLowerCase()] || Number(match[1]));
  return count > 0 && count <= 50 ? Math.round(count * 2) / 2 : 0;
}

export function profileFromText(text, { links = [], joined = false } = {}) {
  const sections = { header:[], introduction:[], projects:[], experience:[], education:[], awards:[], certificates:[], skills:[], contact:[], other:[], volunteer:[] };
  // A bullet on a line of its own belongs to the line after it.
  const raw = text.normalize("NFC").replace(/([•●▪■◦‣∙➢►\uf000-\uf0ff])[ \t]*\r?\n[ \t]*(?=\S)/gu, "$1 ").split(/[\r\n]+/)
    .map(line => closeUp(line).replace(/ {3,}/g, "\t")).filter(line => line.trim());
  let section = "header";
  const lines = joined ? raw : joinWrapped(raw);
  const heads = line => { const [label, ...rest] = unmark(line).split(":"); return !isMarked(line) && !rest.join("").trim() && !inside.test(label.trim()) && sectionOf(label); };
  // "Key achievements" above a job's points is a label. As a section of its own
  // it comes after the last job.
  function isLabel(at, label) {
    if (!/achievements|accomplishments/i.test(label)) return true;
    for (const line of lines.slice(at + 1)) {
      if (heads(line)) break;
      if (hasRange(line)) return true;
    }
    return /key|main|major/i.test(label) && isMarked(lines[at + 1] || "");
  }
  for (const [at, original] of lines.entries()) {
    const mark = isMarked(original);
    let line = unmark(original).replace(/ *\t+ */g, "\t").replace(/[^\S\t]+/g, " ").trim();
    if (!line || /^(?:r[eé]sum[eé]|cv|curriculum vitae|page \d+(?: (?:of|\/) \d+)?|\d+ \/ \d+)$/i.test(line) || personal.test(line)) continue;
    const [label, ...rest] = line.split(":"), value = rest.join(":").trim();
    const found = mark ? undefined : sectionOf(label);
    const work = section === "experience" || section === "projects";
    if (found && !value) {
      if (work && inside.test(label.trim()) && isLabel(at, label)) continue;
      section = found === "experience" && /volunteer/i.test(label) ? "volunteer" : found;
      continue;
    }
    if (found && value) {
      const strong = /\b(?:skills?|competencies|expertise|education|summary|objective|profile|certifications?|certificates|interests|hobbies|references|awards)\b/i.test(label);
      if (found === "skills" && (!work || strong || spoken.test(value))) { sections.skills.push(line); continue; }
      if (strong && !(work && inside.test(label.trim()))) { section = found; line = value; }
      else if (section === "header" && statedYears(value)) { sections.introduction.push(line + "."); continue; }
    }
    if (work && inside.test(label.trim())) { if (!value) continue; line = value; }
    if (["header","contact","other"].includes(section)) {
      sections[section].push(line);
      continue;
    }
    // Contact details never travel inside a job, but its project links do.
    line = line.replace(new RegExp("\\S*" + email.source, "gi"), "").trim();
    if (phoneIn(line)) line = line.replace(phoneIn(line), "").trim();
    if (/^(?:e-?mail|phone|mobile|tel|contact|hr|linkedin|github)?\s*[:|,–-]*$/i.test(line)) continue;
    // A gap in a list of skills sets a label apart, so it is kept.
    sections[section].push((mark ? "• " : "") + (section === "skills" ? line : line.replace(/\t/g, " · ")));
  }

  const identity = [...sections.header, ...sections.contact], all = identity.join("\n");
  const parts = sections.header.flatMap(line => line.split(/[|·•\t]| [–—-] /)).map(clean).filter(Boolean);
  const name = splitName(parts.slice(0, 5).map(readName).find(Boolean) || "", all.match(email)?.[0]);
  const own = part => !!name && readName(part).replaceAll(" ", "") === name.replaceAll(" ", "");
  const contact = part => email.test(part) || phoneIn(part) || part.replace(link, "").trim().length < 3 || /^(?:e-?mail|phone|mobile|tel|linkedin|github|portfolio|address|location)\b/i.test(part);
  const plain = parts.filter(part => !own(part) && !contact(part));
  const title = plain.find(part => part.length <= 75 && hasRole(part) && !/[.]$/.test(part) && !hasRange(part)) || "";
  const headless = !["introduction","projects","experience","education","skills"].some(key => sections[key].length);
  const leftover = sections.header.filter(line => !own(line) && !contact(line) && clean(line) !== title && !(title && line.includes(title) && line.length < 100));
  if (headless) sections.experience = leftover;
  else if (!sections.introduction.length) sections.introduction = leftover.filter(line => line.length > 60 || /[.]$/.test(line));

  const repeated = line => own(unmark(line));
  const entries = Object.fromEntries(["experience","volunteer","projects","education","certificates","awards"].map(kind =>
    [kind, readEntries(sections[kind].filter(line => !repeated(line)).join("\n"), kind === "volunteer" ? "experience" : kind)
      .map(entry => ({ ...entry, heading:tidyHeading(entry.heading) + (kind === "volunteer" && entry.heading && !/volunteer/i.test(entry.heading) ? " · Volunteer" : "") }))]));
  const headings = entries.experience.map(entry => entry.heading).filter(Boolean);
  const texts = Object.fromEntries(["experience","projects","education","certificates","awards"].map(kind =>
    [kind, writeEntries(kind === "experience" ? [...entries.experience, ...entries.volunteer] : entries[kind])]));
  const introduction = clean(sections.introduction.map(unmark).join(" "));
  const listed = readSkills(sections.skills.map(unmark));
  const covered = new Set(listed.flatMap(detectedSkills));
  // "Products for logistics companies" in a summary is no skill. A named tool is.
  const work = [...entries.experience, ...entries.projects];
  const mentioned = [...detectedSkills(work.flatMap(entry => entry.points).join("\n")),
    ...detectedSkills([introduction, ...work.map(entry => entry.heading)].join("\n")).filter(skill => /\p{Lu}/u.test(skill))].filter(skill => !covered.has(skill));
  const first = headings.flatMap(heading => { const { title, detail } = headingParts(heading); return [title, ...detail.split(" · ")]; })
    .find(part => hasRole(part) && !hasDates(part) && part.length <= 80);
  const urls = [...linksIn(all), ...links];
  const host = url => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const mailHost = all.match(email)?.[0].split("@")[1]?.toLowerCase();
  const personalSite = urls.find(url => !/(?:^|\.)(?:linkedin|github|twitter|x|medium|facebook|instagram|gmail|google|youtube|leetcode|hackerrank)\.com$/.test(host(url)) && host(url) !== mailHost);
  return {
    full_name:name, goal:sentenceCase(clean(title || first?.replace(/,.*$/, "")).replace(/\s+(?:at|@)\s.*$/i, "")).slice(0, 120), skills:skillText([...listed, ...mentioned]),
    email:all.match(email)?.[0] || "", phone:phoneIn(all),
    introduction:introduction.length > 1800 ? introduction.slice(0, 1800).replace(/[^.!?]*$/, "").trim() || introduction.slice(0, 1800) : introduction,
    ...Object.fromEntries(Object.entries(texts).map(([kind, result]) => [kind, result.text])),
    region:regionOf([...parts, ...sections.contact, ...sections.other]).slice(0, 120), workplace:"",
    portfolio:(personalSite || urls.find(url => /github\.com\/./.test(url)) || urls.find(url => /linkedin\.com\/./.test(url)) || "").slice(0, 500),
    years:String(statedYears(introduction) || yearsOf(headings) || ""),
    dropped:Object.values(texts).reduce((sum, result) => sum + result.dropped, 0),
  };
}

export async function readFile(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  const json = ext === "json";
  if (!["pdf", "docx", "txt", "json"].includes(ext)) throw new Error("Choose a PDF, DOCX or plain text résumé.");
  if (file.size > (json ? 1 : 10) * 1024 * 1024) {
    throw new Error(json ? "Choose a JSON résumé smaller than 1 MB." : "Choose a résumé under 10 MB.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    txt: "text/plain", json: "application/json" };
  const original = new File([bytes], "original-resume." + ext, { type: mime[ext] });
  let fields;
  if (json) {
    try {
      fields = readResume(JSON.parse(new TextDecoder().decode(bytes)));
    } catch {
      throw new Error("Choose a JSON Résumé or JustHireMe profile with a name.");
    }
  } else {
    let text, options;
    try {
      if (ext === "pdf") ({ text, ...options } = await (await import("./pdf.js")).pdfText(bytes));
      else if (ext === "docx") text = (await import("./docx.js")).docxText(bytes);
      else text = decodeText(bytes);
    } catch (error) {
      if (error.name === "PasswordException") throw new Error("This PDF is locked. Choose an unlocked copy.");
      throw new Error("We couldn’t read that file. Try a Word document or a text-based PDF of up to 30 pages.");
    }
    if (!/\p{L}{2}/u.test(text)) throw new Error("No readable text found. For a scan, use a copy with selectable text.");
    fields = profileFromText(text.slice(0, 120000), options);
  }
  return { ...fields, original, format: ext };
}

// Notepad still saves UTF-16 and Windows-1252 files.
function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal:true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}
