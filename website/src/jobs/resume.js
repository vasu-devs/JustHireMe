import { detectedSkills } from "./fit.js";
import { spoken } from "./languages.js";
import { placeName, readPlaces } from "./places.js";
import { hasDates, hasRange, hasRole, headingParts, isMarked, onlyDates, readEntries, readRange, saysAction, tidyHeading, unmark, writeEntries, yearsOf } from "./entries.js";
import { closeUp, fold, headingOf } from "./headings.js";
import { degreeWord, entriesOf, orgWord, schoolWord } from "./history.js";
import { twice } from "./twice.js";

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
    move:["no","yes"].includes(basics.move) ? basics.move : "",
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

// "Key responsibilities" above a job's points is a label, not a section.
const inside = /^(?:(?:key|major|main|core|primary|notable|selected|roles?|job)\b[ &]*(?:and )?)*(?:responsibilit(?:y|ies)|duties|deliverables|contributions|highlights|achievements|accomplishments|description|tasks)(?: (?:include|included|and|&) ?(?:achievements|duties|responsibilities|accomplishments)?)?$|^(?:aufgaben|tätigkeiten|hauptaufgaben|missions?|tâches|réalisations|atividades|responsabilidades|principais atividades|funciones|tareas|logros|mansioni|attività|taken)$/iu;

const email = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/i;
const phone = /(?<![\w./-])(?:\+ ?\d{1,3}[ .\u00a0-]?)?(?:\(\d{1,5}\)[ .\u00a0-]?)?\d{1,5}(?:[ .\u00a0/-]{0,2}\d{2,5}){1,5}(?![\w/-]|\.\d)/g;
const link = /(?:https?:\/\/|www\.)[^\s|,;<>()]+|(?<![@\w.-])(?:[a-z0-9-]+\.)+(?:com|dev|io|me|net|org|in|co|ai|app|design|page|site|tech|xyz|uk|ca|de|eu)(?:\/[^\s|,;<>()]*)?(?![\w@])/gi;
function phoneIn(text) {
  for (const [found] of text.replace(link, " ").matchAll(phone)) {
    const digits = found.replace(/\D/g, "");
    if (digits.length >= 8 && digits.length <= 15 && !hasRange(found) && !/^\d{1,2}([./-])\d{1,2}\1(?:19|20)\d{2}$/.test(found.trim()) && !/^(?:19|20)\d{2}\D+(?:19|20)\d{2}$/.test(found.trim())) return found.trim();
  }
  return "";
}
// Facts about the person that don't belong on an application.
const personal = new RegExp("^(?:geburts(?:datum|ort|tag|name)|geb\\.(?: am| in)?|geboren(?: am| in)?|familienstand|staatsangehörigkeit|staatsbürgerschaft|nationalität|konfession|kinder|date (?:et lieu )?de naissance|né(?:e)? le|lieu de naissance|situation (?:familiale|de famille|matrimoniale)|nationalité|âge|fecha (?:y lugar )?de nacimiento|lugar de nacimiento|estado civil|nacionalidad|edad|dni|nie|nif|" +
  "data de nascimento|nascimento|nascid[oa] em|naturalidade|nacionalidade|idade|cpf|rg|filhos|data (?:e luogo )?di nascita|nat[oa] (?:il|a)|luogo di nascita|stato civile|nazionalità|cittadinanza|codice fiscale|geboorte(?:datum|plaats)|nationaliteit|burgerlijke staat|citizenship|national insurance(?: no| number)?|ni number|ssn|social security(?: no| number)?|driver'?s? licen[cs]e no|languages known|place of birth|birth ?(?:day|date|place)|born(?: on)?|height|weight|sexual orientation|disability|visa no|emirates id|nric|kids|children)(?!\\p{L})\\s*(?:[:–-]|\\t|(?=\\d)|$)", "iu"),
  common = /^(?:father|mother|spouse|husband|wife|guardian)(?:['’]?s)?(?: name)?\b(?:.*[:–-]|\s*(?:\t|$))|^(?:date of birth|d\.?o\.?b\.?|gender|sex|marital(?: status)?|nationality|religion|caste|passport(?: (?:no|number))?|age|blood group|pan(?: no| number)?|aadhaa?r(?: no| number)?)\s*(?:[:–-]|\t|$)|^(?:place|date|signature)\s*:|\b(?:I|we) (?:do )?hereby (?:declare|solemnly)|\bthe (?:above|information)[\w -]{0,40}\b(?:true|correct)\b|^references? (?:are |is )?(?:available|provided|furnished)/i;
const isPrivate = text => personal.test(text) && !/^languages known/i.test(text) || common.test(text);

const unfinished = /(?:[,&/–-]|\b(?:and|or|of|the|a|an|with|for|to|in|on|at|by|from|using|into|across|including|via|as|per|between|through|over|under|that|which|while|our|their|its))$/;
// Text files keep hard line breaks, and so does text pasted into Word. A PDF is already joined by its layout.
function joinWrapped(lines) {
  const result = [];
  for (const line of lines) {
    const before = result.at(-1), text = line.text.trim();
    const starts = /^\p{Ll}/u.test(text) && !/^\p{Ll}+\p{Lu}/u.test(text) && text.search(link) !== 0 && !email.test(text.split(/\s/)[0]);
    const differ = before && ((before.bold !== line.bold || before.italic !== line.italic) && !before.marked || (before.style || "") !== (line.style || "") || hasDates(before.text) && hasDates(text));
    if (before && !differ && !isMarked(text) && !hasRange(text) && !onlyDates(text) && line.gap < 1.6 && !line.marked && !text.includes("\t") && !headingOf(text.replace(/:$/, "")) && !headingOf(before.text) && !/[.!?:;]$/.test(before.text) &&
      !(before.marked && /^\p{L}[\w ]{0,30}:/u.test(text)) &&
      (unfinished.test(before.text) && !hasRange(text) || starts && before.text.trim().length > 25 && !hasRange(before.text))) {
      const more = (/\p{Ll}-$/u.test(before.text) ? "" : " ") + text;
      result[result.length - 1] = { ...before, text:before.text + more, cells:before.cells.map((cell, i, all) => i < all.length - 1 ? cell : { ...cell, text:cell.text + more, runs:[...cell.runs, ...line.cells[0].runs.map((run, i) => i ? run : { ...run, text:" " + run.text })] }) };
    } else result.push(line);
  }
  return result;
}
// Plain text as lines: a blank line is a wide gap, and a tab or a run of spaces sets cells apart.
function textLines(text) {
  const lines = [];
  let gap = 2;
  // A bullet on a line of its own belongs to the line after it.
  for (let raw of text.normalize("NFC").replace(/([•●▪■◦‣∙➢►\uf000-\uf0ff])[ \t]*\r?\n[ \t]*(?=\S)/gu, "$1 ").split(/\r?\n|\r/)) {
    if (!raw.trim()) { gap = 2; continue; }
    raw = closeUp(raw);
    const line = raw.trim().replace(/\s*\t\s*|(?<=\S)(?<!^\W) {3,}/g, "\t");
    lines.push({ text:line, cells:line.split("\t").map(text => ({ text, runs:[{ text }] })), x:0, size:10, gap, marked:isMarked(line), plain:true, caps:/\p{Lu}{3}/u.test(line) && line === line.toUpperCase() });
    gap = 1;
  }
  return joinWrapped(lines);
}

const levels = "(?:muttersprach\\p{L}*|fließend|verhandlungssicher|grundkenntnisse|(?:sehr )?gute?(?: kenntnisse)?|(?:langue )?maternelle|courant|couramment|bilingüe|bilingue|notions|intermédiaire|avancé|débutant|scolaire|nativ[ao]|fluente|fluido|avançado|intermediário|básico|avanzado|intermedio|alto|madrelingua|ottimo|buono|scolastico|moedertaal|vloeiend|goed|lengua materna|língua materna|native speaker|mother[- ]tongue|working|daily use|good|very good|excellent|strong|some|learning|advanced|intermediate|beginner|expert|fluent|native|proficient|basics?|basic knowledge|professional|conversational|working knowledge|mother tongue|elementary|full professional|limited working|bilingual|[abc][12]|\\d+\\+? ?(?:years?|yrs?)(?: (?:of )?experience)?|\\d{1,3} ?%)(?: (?:level|proficiency|user|speaker))?";
const levelOnly = new RegExp("^" + levels + "$", "iu"), levelEnd = new RegExp("\\s*(?:[-–—:]\\s*)?(?<!\\p{L})" + levels + "$", "iu");
const labelWord = /^(?:&|and|\/|ai|ml|llms?|voice|programming|scripting|languages?|frameworks?|librar(?:y|ies)|tools?|tooling|databases?|data|cloud|devops|infra(?:structure)?|testing|back-?end|front-?end|web|mobile|platforms?|technolog(?:y|ies)|technical|soft|other|design|analytics|methodolog(?:y|ies)|operating|systems?|software|hardware|core|office|marketing|skills?)$/i;
// These also end real names: "machine learning", "React Native", "Visual Basic", "Palo Alto". There, a level needs a dash, or a skill we know before it.
const unsure = /(?<! [-–—] *|: *)(?<!\p{L})(?:learning|native|basics?|alto|working|professional|elementary|notions)$/iu;
const withoutLevel = name => { const left = name.replace(levelEnd, "").trim(); return detectedSkills(name).some(skill => fold(skill) === fold(name)) || unsure.test(name) && !isSkill(left) && !tongues.has(fold(left)) ? name : left; };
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
    const parts = values.match(/(?:\([^)]*\)|[^,;|•·\t(])+/g) || [];
    for (const part of parts) {
      const [, outer, inner] = part.trim().match(/^([^(]*)(?:\(([^)]*)\))?/) || [];
      const nested = inner?.split(/[,;/]/).map(clean).filter(name => name && !levelOnly.test(name)) || [];
      for (const raw of [outer, ...nested]) {
        const name = clean(raw).replace(/^(?:and|&|or)\s+/i, "")
          .replace(/^(?:(?:highly |very )?(?:proficien(?:t|cy)|experienced?|skilled|expert(?:ise)?|strong|good|knowledge|familiar(?:ity)?|(?:basic |good |strong )?(?:working )?knowledge|hands-on experience|well[- ]versed)\s+(?:in|with|of|at)\s+)/i, "")
          .replace(/^[^\p{L}\p{N}.]+|(?:\s+(?:and|or|&))?[\s.:–-]*$/gu, "");
        // "English B1" is a level. "SAP B1" is a product.
        const level = /\s[ABC][12]$/i.test(name) && !tongues.has(fold(name.split(" ")[0])) ? name : withoutLevel(name);
        const skill = level && !levelOnly.test(name) ? level : levelOnly.test(name) ? "" : name;
        if (skill && skill.length <= 50 && skill.split(" ").length <= (parts.length > 2 ? 7 : 5) && /[\p{L}]/u.test(skill)) names.push(skill);
      }
    }
  }
  return unique(names);
}

// Languages under their English names, which is how postings ask for them.
const tongues = new Map(("English englisch anglais ingles inglese engels engelska angielski|German deutsch allemand aleman alemao tedesco duits tyska niemiecki|French franzosisch francais frances francese frans franska francuski|Spanish spanisch espagnol espanol castellano espanhol spagnolo spaans spanska hiszpanski|Italian italienisch italien italiano italiaans|" +
  "Portuguese portugiesisch portugais portugues portoghese portugees|Dutch niederlandisch hollandisch neerlandais neerlandes holandes olandese nederlands|Russian russisch russe ruso russo|Polish polnisch polonais polaco polacco polski pools|Turkish turkisch turc turco turks turkce|Arabic arabisch arabe arabo|Chinese chinesisch chinois chino chines cinese|Japanese japanisch japonais japones giapponese|" +
  "Romanian rumanisch roumain rumano romeno rumeno|Ukrainian ukrainisch ukrainien ucraniano|Swedish schwedisch svenska sueco|Danish danisch dansk|Norwegian norwegisch norsk|Catalan katalanisch catala catalan|Greek griechisch grec griego grego greco|Hindi hindi|Korean koreanisch coreen coreano|Czech tschechisch cesky|Croatian kroatisch hrvatski|Hungarian ungarisch magyar|Latin latein|Farsi persisch persan")
  .split("|").flatMap(row => { const [name, ...others] = row.split(" "); return [name.toLowerCase(), ...others].map(other => [other, name]); }));
function readLanguages(lines) {
  const names = [];
  for (const line of lines) for (const part of unmark(line.text).replace(/\(([^)]*)\)/g, " : ").split(/[,;|•·\t]|\s[–—-]\s|:|\b(?:and|und|et|y|e|en)\b(?=\s)/)) {
    const words = clean(part.replace(/[●○■□★☆▪◆◇]+/g, "")).split(" "), known = words.map(word => tongues.get(fold(word))).filter(Boolean);
    if (known.length) names.push(...known);
    else if (!headingOf(words.join(" "))) { const name = words.join(" ").replace(levelEnd, "").replace(/[\s.]+$/, "").trim(); if (/^\p{Lu}\p{L}{2,}(?: \p{Lu}?\p{L}+)?$/u.test(name) && !levelOnly.test(name) && !/^(?:read|write|speak|understand)(?:ing)?$/i.test(name) && !levelOnly.test(words.join(" "))) names.push(name); }
  }
  return unique(names);
}

const suffix = /,?\s*\b(?:RN|BSN|MSN|LPN|CPA|CFA|ACCA|MBA|Ph\.?D\.?|MD|MBBS|PMP|Esq\.?|CA|PE|B\.?Tech|M\.?Tech|CISSP)\b\.?/g;
function readName(text) {
  // "MT" in a circle beside "Minh-Anh Tran" is a monogram.
  const [, mark, rest] = /^(\p{Lu}{2,3}) (.+)$/u.exec(text) || [], initials = rest && rest.split(/\s+/).map(word => word[0]).join("");
  if (rest && / /.test(rest) && rest !== rest.toUpperCase() && initials[0] === mark[0] && initials.at(-1) === mark.at(-1)) text = rest;
  const name = text.replace(/^(?:name|full name)\s*:\s*/i, "").replace(/\s*,?\s*(?:ph\.?d\.?|doctoral|mba|ma|msc) (?:candidate|student)$/i, "").replace(suffix, "").replace(/^(?:mr|mrs|ms|miss|dr)\.?\s+/i, "").replace(/[\s,]+$/, "").trim();
  if (!/^[\p{L}\p{M} .’'()"“”-]{2,70}$/u.test(name) || name.split(" ").length > 6 || hasRole(name) || headingOf(name) || /^(?:curriculum vitae|curriculum|r[eé]sum[eé]|lebenslauf|bewerbung|currículo|cv)$/i.test(name)) return "";
  return name === name.toUpperCase() && / /.test(name) ? name.replace(/\p{L}[\p{L}\p{M}]{2,}/gu, word => word[0] + word.slice(1).toLowerCase()) : sentenceCase(name);
}
// Text set entirely in capitals gets its case back. Short words stay: "HR", "VP".
function sentenceCase(text) {
  if (text !== text.toUpperCase() || !/\p{Lu}{4}/u.test(text)) return text;
  return text.replace(/\p{L}{4,}|\b(?:KEY|NEW|OF|AND|THE|FOR|IN|AT|TO|DE|DU|DES|LA|LE|DA|DO|DI|DEL|UND|ET)\b/gu, word => /^(?:KEY|NEW)$/.test(word) || word.length > 3 && /[AEIOUYÀ-Ý]/.test(word) ? word[0] + word.slice(1).toLowerCase() : word.length > 3 ? word : word.toLowerCase());
}

// "A I S H A K H A N" loses the gap between its words. The email address often
// says where it was.
function splitName(name, address = "", spaced = false) {
  if (!name || !spaced && /[\s.-]/.test(name) || name.length < 7) return name;
  const known = [...new Set(fold(address).split(/[^\p{L}]+/u))].filter(part => part.length > 2).sort((a, b) => b.length - a.length);
  const capital = text => text && text[0].toUpperCase() + text.slice(1);
  const cut = word => {
    const low = fold(word);
    if (low.length !== word.length || word.length < 6) return [word];
    const whole = rest => { if (!rest) return []; for (const part of known) if (rest.startsWith(part)) { const more = whole(rest.slice(part.length)); if (more) return [part.length, ...more]; } };
    const all = whole(low);
    if (all) { let at = 0; return all.map(size => capital(word.slice(at, at += size))); }
    for (const part of known) {
      const at = low.startsWith(part) ? part.length : low.endsWith(part) ? low.length - part.length : 0;
      if (at > 1 && low.length - at > 1) return [word.slice(0, at), capital(word.slice(at))];
    }
    return [word];
  };
  return name.split(" ").flatMap(cut).join(" ");
}

function regionOf(lines) {
  for (const line of lines) {
    const text = line.replace(/^(?:address|location|city|based in|lives in|current location|permanent address)\s*[:–-]?\s*/i, "")
      .replace(email, " ").replace(link, " ").replace(/\b\d{5,6}(?:-\d{4})?\b|\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/g, " ");
    if (hasRole(text) || saysAction(text) || text.length > 140) continue;
    const place = readPlaces(text).places.find(item => item.country && (item.city || item.area)) || readPlaces(text).places.find(item => item.country);
    // "Stockport, Greater Manchester" in their words says more than the city we know in it.
    if (place) { const named = placeName(place), said = clean(text).replace(/^[\s|·•,-]+|[\s|·•,-]+$/g, ""), lost = !readPlaces(said.split(",")[0]).places.some(item => item.city) && said.split(/,\s*/).some(part => !fold(named).includes(fold(part))); return /^\p{Lu}[\p{L} .'’-]+(?:, ?\p{L}[\p{L} .'’-]+){1,3}$/u.test(said) && said.length < 60 && lost ? said : named; }
  }
  return "";
}

function linksIn(text) {
  return [...text.replace(new RegExp(email.source, "gi"), " ").matchAll(link)].map(([url]) => url.replace(/[.,)]+$/, ""))
    // "B.Tech" is a degree and "M.P." a state.
    .filter(url => /^(?:https?:|www\.)/i.test(url) || !/\.\p{Lu}\p{Ll}|^\p{Lu}\./u.test(url.split("/")[0]))
    .map(url => "https://" + url.replace(/^https?:\/\//i, "")).filter(url => { try { return new URL(url).hostname.includes("."); } catch { return false; } });
}

const words = { one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, fifteen:15, twenty:20 };
function statedYears(text) {
  const match = text.match(/\b(\d{1,2}(?:\.\d)?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty)\s*\+?\s*(?:years?|yrs?|jahren?|ans|années|años|anos|anni|jaar)(?!\p{L})(?!\s*old)/iu);
  const count = match && (words[match[1].toLowerCase()] || Number(match[1]));
  return count > 0 && count <= 50 ? Math.round(count * 2) / 2 : 0;
}

// "I build websites. Since 2022."
function yearsSince(text) {
  const from = Number(/\bsince (?:\p{L}+ )?((?:19|20)\d{2})\b/iu.exec(text)?.[1]), count = new Date().getFullYear() - from;
  return count > 0 && count < 50 ? count : 0;
}

// Which section each line belongs to.
const looks = line => [line.stream || 0, line.plain ? "" : Math.round((line.cells[0].runs[0]?.size || line.size) * 2), !!line.bold, !!line.caps, line.spaced, line.style || ""].join();
function sectionsOf(lines) {
  const sections = { header:[], introduction:[], projects:[], experience:[], education:[], awards:[], certificates:[], skills:[], languages:[], contact:[], other:[], volunteer:[] };
  const label = line => unmark(line.text).split(/:|\t/)[0].trim(), alone = line => !line.marked && line.cells.length < 2 && !/:\s*\S/.test(line.text) && line.text.length < 60;
  // The type the headings are set in. "Tools" in smaller type is a group of skills, not a section.
  const kinds = new Map();
  for (const line of lines) if (alone(line)) { const kind = kinds.get(looks(line)) || { known:0, others:0, sure:0, line }; const found = headingOf(label(line)); if (found) kind.known++; else kind.others++; if (found === "experience" || found === "education") kind.sure++; kinds.set(looks(line), kind); }
  const most = [0, 1].map(stream => Math.max(0, ...[...kinds.values()].filter(({ line }) => (line.stream || 0) === stream).map(kind => kind.known)));
  const types = new Set([...kinds].filter(([, kind]) => kind.sure || kind.known === most[kind.line.stream || 0] && kind.known > 1).map(([look]) => look));
  const certain = lines.filter(line => alone(line) && types.has(looks(line)) && headingOf(label(line))), body = usualSize(lines);
  // Type that only headings use settles it, whatever they say: "Kitchens", "CDL & Endorsements".
  const styled = line => /^(?:heading|überschrift|titre|título|titulo|titolo|kop|rubrik|overskrift|nagłówek)\s*\d/i.test(line.style || ""), content = Math.max(body, ...lines.filter(line => line.marked || hasDates(line.text) || line.text.length > 60).map(line => line.size));
  // Word's own headings are headings even when every one of them has a name of its own: "hi", "places", "toolbox".
  const depth = line => +/\d/.exec(line.style)[0], ranks = [...kinds.values()].filter(({ known, others, line }) => styled(line) && known + others > 1).map(({ line }) => depth(line)), top = Math.min(...ranks);
  const working = look => lines.filter(line => looks(line) === look && (hasRole(line.text) || hasDates(line.text))).length;
  const plainly = new Set([...kinds].filter(([look, { known, others, line }]) => !line.plain && known + others > 1 && (styled(line) && depth(line) === top && working(look) < (known + others) / 3 || others <= known * 2 + 2 && known && (styled(line) || line.size > content + .4))).map(([look]) => look));
  // Bold capitals that nothing but headings use, at any size: "JOB", "GOOD AT", "HELPING OUT".
  const loud = ({ known, others, line }) => !line.plain && line.caps && line.bold && known > 1 && others <= known && lines.every(other => looks(other) !== looks(line) || alone(other) && !hasRole(other.text) && !hasDates(other.text) && !orgWord.test(other.text));
  for (const [look, kind] of kinds) if (loud(kind)) plainly.add(look);
  const heading = line => plainly.has(looks(line)) && alone(line) && !hasDates(line.text);
  // An employer can be set like a heading. There are more of them, and less room above each.
  const room = new Map([...kinds.keys()].map(look => [look, certain.filter(line => looks(line) === look && line.starts !== true).map(line => line.gap).sort((a, b) => a - b)]).map(([look, gaps]) => [look, gaps[gaps.length >> 1] || 0]));
  const telling = line => { const kind = kinds.get(looks(line)); return heading(line) || types.has(looks(line)) && kind.known > 1 && kind.others <= Math.max(1, kind.known / 2) && (!orgWord.test(line.text) || halfKnown(line.text)) && (line.starts || line.gap >= room.get(looks(line)) * .85) && (line.caps || line.bold || line.size > body + .4) && (line.word || line.gap > 1.05 || line.caps && line.bold || line.size > body + 2) && !hasRole(line.text) && !hasDates(line.text) && (!line.plain || line.caps && line.gap > 1.6); };
  let section = "header";
  const heads = line => !line.marked && alone(line) && !inside.test(label(line)) && headingOf(label(line));
  // "Key achievements" above a job's points is a label. As a section of its own
  // it comes after the last job.
  function isLabel(at, text) {
    if (!/achievements|accomplishments/i.test(text)) return true;
    for (const line of lines.slice(at + 1)) {
      if (heads(line)) break;
      if (hasRange(line.text)) return true;
    }
    return /key|main|major/i.test(text) && !!lines[at + 1]?.marked;
  }
  for (let at = 0; at < lines.length; at++) {
    let line = lines[at];
    if (line.starts && line.side) section = "contact";
    if (line.foot) { if (!isPrivate(line.text)) sections.contact.push(line); continue; }
    const text = unmark(line.text);
    if (!text || /^(?:r[eé]sum[eé]|cv|curriculum(?: vitae)?|lebenslauf|currículo|(?:page|seite|página|pagina) \d+(?: (?:of|von|de|sur|di|\/) \d+)?|\d+ ?\/ ?\d+)$/i.test(text) || isPrivate(text)) continue;
    const name = label(line), value = text.slice(name.length).replace(/^[\s:]+/, ""), work = section === "experience" || section === "projects" || section === "volunteer";
    let found = line.marked ? undefined : headingOf(name);
    // A heading on two lines, as in a narrow column.
    const next = lines[at + 1];
    if (!line.marked && next && !line.plain && !value && alone(next) && looks(next) === looks(line) && next.gap < 1.35 && types.has(looks(line)) && text.length < 25 && next.text.length < 25 && headingOf(text + " " + next.text)) { found = headingOf(text + " " + next.text); at++; }
    if (found && !value) {
      if (work && inside.test(name) && isLabel(at, name)) continue;
      // A lighter line than this column's headings is a label inside a section.
      const peers = certain.filter(other => (other.stream || 0) === (line.stream || 0)), light = !line.plain && peers.length && !types.has(looks(line)) && (line.size < Math.max(...peers.map(other => other.size)) - .4 || !line.bold && peers.every(other => other.bold) || !line.caps && peers.every(other => other.caps));
      if (light && section !== "header") { if (section !== "skills") sections[section].push(line); continue; }
      // "Activities" can be unpaid jobs, and "Training" can be where they went to school.
      const until = lines.findIndex((other, i) => i > at && heads(other)), held = ["other", "certificates", "introduction"].includes(found) && guess(lines.slice(at + 1, until < 0 ? undefined : until), sections);
      // "Professional background" and "Career summary" can be the jobs themselves.
      if (found === "introduction" && held === "experience" && /background|career|professional/i.test(name) && !/objective/i.test(name) && lines[at + 1].text.length < 100 && !/[.]$/.test(lines[at + 1].text)) found = held;
      // "Key client engagements" after the jobs are projects: nobody holds a post in them.
      if (found === "experience" && sections.experience.some(line => hasRole(line.text)) && at + 1 < lines.length) { const under = lines.slice(at + 1, until < 0 ? undefined : until); if (under.some(line => line.marked) && !under.some(line => !line.marked && (hasRole(line.text) || hasRange(line.text)))) found = "projects"; }
      if (found === "other" && held === "volunteer" || found === "certificates" && held === "education" && !sections.education.length) found = held;
      // "Personal details" is how to reach them. Referees have phones too, but not this person's.
      if (found === "other" && /details|\b(?:info|data|bio)|angaben|daten|dat[oa]s|dados|informa|gegevens|coordonn/i.test(fold(name)) && !/refer/i.test(name)) found = "contact";
      section = found;
      continue;
    }
    // "Eligibility & Training" after a blank line, in plain text.
    if (!line.marked && line.plain && !value && alone(line) && line.gap > 1.6 && section !== "header" && nearly(name) && name.split(/\s+/).length < 5 && !hasRole(name) && !orgWord.test(name) && !hasDates(name) && halfKnown(name)) { section = nearly(name); continue; }
    if (!line.marked && !value && alone(line) && telling(line) && (section !== "header" || at > 2)) {
      const until = lines.findIndex((other, i) => i > at && (heads(other) || alone(other) && telling(other))), under = lines.slice(at + 1, until < 0 ? undefined : until);
      const told = section === "header" && under.length > 0 && under.length < 6 && under.every(other => !other.marked && other.text.length > 60 && /[.!?]$/.test(other.text));
      const held = nearly(name) || (told ? "introduction" : guess(under, sections));
      if (held || heading(line) || !work || !under.slice(0, 2).some(other => hasRole(other.text) || hasRange(other.text))) { section = held || "other"; continue; }
    }
    if (found && value) {
      const strong = found === "skills" && line.plain && line.gap > 1.6 && value.split(",").length > 2 || /\b(?:skills?|competencies|expertise|education|summary|objective|profile|certifications?|certificates|interests|hobbies|references|awards)\b/i.test(name) || !line.plain && types.has(looks(line));
      if (line.text.includes("\t") && found === "contact") line = cut(line, value);
      else if (["skills", "languages"].includes(found) && !(!line.plain && types.has(looks(line))) && (!work || strong || spoken.test(value))) { sections[found === "languages" && section === "skills" && !readLanguages([{ text:value }]).some(name => spoken.test(name)) ? "skills" : spoken.test(value) || found === "languages" && readLanguages([{ text:value }]).some(name => spoken.test(name)) ? "languages" : "skills"].push(line); continue; }
      else if (strong && !(work && inside.test(name))) { section = found; line = cut(line, value); }
      else if (section === "header" && statedYears(value)) { sections.introduction.push({ ...line, text:text + "." }); continue; }
    }
    if (work && inside.test(name)) { if (!value) continue; line = cut(line, value); }
    if (["header","contact","other"].includes(section)) { sections[section].push(line); continue; }
    // Contact details never travel inside a job, but its project links do.
    const own = line.text.match(email)?.[0], call = phoneIn(line.text);
    if (own || call) {
      sections.contact.push({ ...line, loose:true, text:[own, call].filter(Boolean).join(" | ") });
      const without = text => { for (const part of [own, call]) if (part) text = text.replace(part, ""); return text; };
      line = { ...line, text:without(line.text).trim(), cells:line.cells.map(cell => ({ ...cell, text:without(cell.text), runs:cell.runs.map(run => ({ ...run, text:without(run.text) })) })).filter(cell => cell.text.trim()) };
      if (!line.cells.length || line.text.replace(link, "").replace(/\b(?:e-?mail|phone|mobile|tel|contact|hr|linkedin|github)\b/gi, "").replace(/[\s:|,•·–-]/g, "").length < 3) continue;
    }
    sections[section].push(line);
  }
  return sections;
}
function usualSize(lines) {
  const sizes = new Map();
  for (const line of lines) sizes.set(line.size, (sizes.get(line.size) || 0) + line.text.length);
  return [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
}
// A section with a name we don't know says what it is by what it holds.
function guess(lines, sections) {
  const texts = lines.map(line => unmark(line.text)), dated = lines.filter(line => !line.marked && hasRange(line.text)).length;
  if (!texts.length) return;
  // A column that is mostly ways to reach someone.
  if (texts.filter(text => email.test(text) || phoneIn(text) || text.match(link)?.[0] === text.trim()).length >= Math.max(2, texts.length / 2) && texts.length < 9) return "contact";
  if (texts.join(", ").split(/[,;|\t]/).filter(part => spokenOf(part).length).length >= texts.join(", ").split(/[,;|\t]/).length / 2) return "languages";
  const praised = texts.filter(text => /award|prize|shortlist|winner|finalist|medal|scholar|honou?r|\b(?:1st|2nd|3rd|first|second|third) (?:place|prize)|employee of the/i.test(text)).length >= texts.length / 2;
  // Dates and points, but nobody's job: "Kirkstall Wharf, Plot C · 2023 – 2025".
  if (dated && !praised && sections.experience.length && lines.some(line => line.marked) && !lines.some(line => !line.marked && (hasRole(line.text) || degreeWord.test(line.text)))) return "projects";
  if (dated && !praised) return texts.some(text => degreeWord.test(text) && schoolWord.test(text)) || sections.experience.length && !sections.education.length && texts.some(text => degreeWord.test(text)) && texts.some(text => schoolWord.test(text)) || texts.some(text => degreeWord.test(text)) && !texts.some(hasRole) ? "education" : sections.experience.length ? "volunteer" : "experience";
  if (sections.experience.length && lines.some(line => line.marked || line.text.length > 60) && texts.some(text => text.match(link) && text.replace(link, "").trim().length < 12)) return "projects";
  if (texts.filter(text => /licen[cs]e|certif|\bcard\b|ticket|course|registered|chartered|accredit|\blevel \d/i.test(text)).length >= texts.length / 3) return "certificates";
  if (praised) return "awards";
  if (texts.filter(text => hasDates(text) && text.length < 120).length > texts.length / 2) return "certificates";
  // A name, then points about it, again and again.
  const named = lines.filter((line, i) => !line.marked && lines[i + 1]?.marked && line.text.length < 90).length;
  if (named && sections.experience.length && lines.length > named * 2 - 1 && lines.filter(line => line.marked).length >= lines.length / 2) return "projects";
  // "Technique: Curing, Pastry" and "Figma, Glyphs, Procreate" are lists of what someone knows.
  const lists = texts.filter(text => { const items = text.replace(/^[^:]{2,30}:\s+/, "").split(/,\s+/); return items.length > 2 && !/[.!?]$/.test(text) && items.every(item => item.split(" ").length < 6); }).length;
  if (lists && lists >= texts.length * .6) return "skills";
  const parts = texts.flatMap(text => text.split(/[,;|•\t]/)).filter(part => part.trim());
  if (parts.length > 2 && parts.filter(part => detectedSkills(part).length).length >= parts.length * .4) return "skills";
}
const cut = (line, value) => ({ ...line, text:value, cells:line.cells.length > 1 ? line.cells.slice(1) : [{ ...line.cells[0], text:value, runs:[{ ...line.cells[0].runs[0], text:value }] }] });
const halfKnown = text => { const words = text.split(/[^\p{L}]+/u).filter(word => word.length > 2); return words.filter(word => headingOf(word)).length >= words.length / 2; };
// A heading in the résumé's own words: one word of it is enough when the type says it is a heading.
function nearly(text) {
  for (const word of [text, ...text.split(/[\s&/,-]+/).filter(word => word.length > 4)]) { const found = headingOf(word); if (found && found !== "other") return found; }
}

const spokenOf = text => readLanguages([{ text }]).filter(name => spoken.test(name));
export const profileFromText = (text, { links = [] } = {}) => profileFromLines(textLines(text), links);
export function profileFromLines(given, links = []) {
  const lines = given.map(line => {
    const text = line.cells.map(cell => closeUp(cell.text)).join("\t");
    return text === line.text ? line : { ...line, text, spaced:true, caps:text === text.toUpperCase(), cells:line.cells.map(cell => ({ ...cell, text:closeUp(cell.text), runs:[{ ...cell.runs[0], text:closeUp(cell.text) }] })) };
  }).map(line => ({ ...line, marked:isMarked(line.text) || line.marked }));
  const sections = sectionsOf(lines);
  const identity = [...sections.header, ...sections.contact.filter(line => !line.loose)].map(line => line.text), all = identity.join("\n");
  const top = sections.header.flatMap((line, at) => line.text.split(/[|·•\t]| [–—-] /).map(clean).filter(part => part && !isPrivate(part)).map((text, i, row) => ({ text, at, size:line.size, row:row.join(" ") })));
  const parts = top.map(part => part.text);
  const name = nameIn(sections.header, lines, [all.match(email)?.[0], ...linksIn(all), ...links].join(" "));
  // An address inside a job is a colleague's, unless it carries this person's name.
  const theirs = fold(name).split(/[^\p{L}]+/u).filter(part => part.length > 2);
  const address = (all.match(email) || lines.map(line => line.text.match(email)).find(found => found && theirs.some(part => fold(found[0].split("@")[0]).includes(part))))?.[0] || "";
  const own = part => !!name && fold(readName(part)).replace(/[^\p{L}]/gu, "") === fold(name).replace(/[^\p{L}]/gu, "") || name.length > 5 && part.length > 2 && name.toLowerCase().split(" ").join(" ").includes(part.toLowerCase());
  const reach = part => email.test(part) || phoneIn(part) || part.replace(link, "").trim().length < 3 || /^(?:e-?mail|phone|mobile|tel|cell|linkedin|github|portfolio|address|location|adresse|telefon|mobil|téléphone|telefone|teléfono|celular|endereço|dirección|website|web|xing)\b\s*(?:[:.]|$)/i.test(part);
  const plain = top.filter(part => !own(part.text) && !reach(part.text)).map(part => ({ ...part, text:part.text.replace(/^(?:designation|position|title|job title|role|profession|occupation|current role)\s*:\s*/i, "") }));
  const placed = part => !!regionOf([part]) || /^\d{4,6}\s+\p{Lu}/u.test(part);
  const region = placeIn([...top.filter(part => !own(part.text)), ...sections.contact.filter(line => !line.loose && !own(line.text)).map(line => ({ text:clean(line.text), row:"" }))], [...parts, ...[...sections.contact.filter(line => !line.loose), ...sections.other].map(line => line.text)], sections.header.map(line => line.text)), town = part => part === region;
  const short = part => part.length <= 80 && !/[.]$/.test(part) && !hasRange(part) && !saysAction(part);
  const named = sections.header.findIndex(line => own(line.text.split("\t")[0]));
  const title = (plain.find(part => short(part.text) && hasRole(part.text) && !placed(part.text)) ||
    // The line under the name says what they do, even in words we don't know.
    plain.find(part => part.at > named && part.at <= named + 2 && short(part.text) && part.text === part.row && !placed(part.text) && !town(part.text) && !/\d{3}|,.*,/.test(part.text) && part.text.split(" ").length < 9 && !lines.some(line => line.plain && line === sections.header[part.at] && !hasRole(line.text))))?.text || "";
  const headless = !["introduction","projects","experience","education","skills"].some(key => sections[key].length);
  const leftover = sections.header.filter(line => !own(line.text) && !reach(line.text) && clean(line.text) !== title && !(title && line.text.includes(title) && line.text.length < 100));
  if (headless) {
    const at = leftover.findIndex(line => hasDates(line.text) || line.marked), told = line => line.text.length > 60 && /[.]$/.test(line.text);
    sections.introduction = leftover.slice(0, Math.max(0, at)).filter(told);
    // A letter or a note has no jobs in it.
    if (!leftover.some(line => hasDates(line.text) || line.marked || hasRole(line.text))) sections.introduction = leftover;
    else sections.experience = leftover.filter((line, i) => clean(line.text) !== region && !placed(line.text) && !(i < at && told(line)));
  }
  else if (!sections.introduction.length) sections.introduction = leftover.filter(line => (line.text.length > 60 || /[.]$/.test(line.text)) && !reach(line.text) && !(line.text.match(link) && line.text.split(" ").length < 12));

  const repeated = line => own(unmark(line.text)) && !hasRole(line.text);
  const entries = Object.fromEntries(["experience","volunteer","projects","education","certificates","awards"].map(kind =>
    [kind, entriesOf(sections[kind].filter(line => !repeated(line)), kind === "volunteer" ? "experience" : kind)
      .map(entry => ({ ...entry, heading:kind === "volunteer" ? volunteered(tidyHeading(entry.heading)) : tidyHeading(entry.heading) }))]));
  // With no headings on the page, a degree lands among the jobs.
  if (!entries.education.length) { const taught = entry => entry.heading && degreeWord.test(entry.heading) && !hasRole(entry.heading) && !hasRange(entry.heading); entries.education = entries.experience.filter(taught); entries.experience = entries.experience.filter(entry => !taught(entry)); }
  const headings = entries.experience.map(entry => entry.heading).filter(Boolean);
  const texts = Object.fromEntries(["experience","projects","education","certificates","awards"].map(kind =>
    [kind, writeEntries(kind === "experience" ? [...entries.experience, ...entries.volunteer] : entries[kind])]));
  const introduction = clean(sections.introduction.map(line => unmark(line.text).replace(/\t/g, " ")).join(" "));
  const listed = unique([...readSkills(skillLines(sections.skills)).map(skill => spokenOf(skill).length === 1 && skill.split(" ").length < 2 ? spokenOf(skill)[0] : skill), ...readLanguages(sections.languages)]);
  const covered = new Set(listed.flatMap(detectedSkills));
  // "Products for logistics companies" in a summary is no skill. A named tool is.
  const work = [...entries.experience, ...entries.projects];
  const mentioned = [...detectedSkills(work.flatMap(entry => entry.points).join("\n")),
    ...detectedSkills([introduction, ...work.map(entry => entry.heading)].join("\n")).filter(skill => /\p{Lu}/u.test(skill))].filter(skill => !covered.has(skill));
  // What they do now, or did last, when the page has no title of its own.
  const jobs = entries.experience.filter(entry => entry.heading), latest = [...jobs.filter(({ heading }) => readRange(heading)?.current), ...jobs]
    .map(({ heading }) => headingParts(heading).title).find(part => part && !hasDates(part) && part.length <= 80);
  const said = parts.map(part => part.split(/[.;] /)[0]).find(part => part.length <= 80 && hasRole(part) && !own(part) && !saysAction(part)) || "";
  const urls = [...linksIn(all), ...links.map(url => url.replace(/^http:/, "https:"))];
  const host = url => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const mailHost = address.split("@")[1]?.toLowerCase();
  const personalSite = urls.find(url => !/(?:^|\.)(?:linkedin|github|twitter|x|medium|facebook|instagram|gmail|google|youtube|leetcode|hackerrank)\.com$/.test(host(url)) && host(url) !== mailHost);
  return {
    full_name:name, goal:sentenceCase(clean(title || latest || said).replace(/(?<=\S)\s+(?:at|@)\s.*$/i, "").replace(/,\s[^,]*\b(?:department|team|division|unit|ward)$/i, "")).slice(0, 120), skills:skillText([...listed, ...mentioned]),
    email:address, phone:phoneIn(all),
    introduction:introduction.length > 1800 ? introduction.slice(0, 1800).replace(/[^.!?]*$/, "").trim() || introduction.slice(0, 1800) : introduction,
    ...Object.fromEntries(Object.entries(texts).map(([kind, result]) => [kind, result.text])),
    region:region.slice(0, 120), workplace:"",
    portfolio:(personalSite || urls.find(url => /github\.com\/./.test(url)) || urls.find(url => /linkedin\.com\/./.test(url)) || urls.find(url => /(?:instagram|facebook|youtube|medium|twitter|x)\.com\/./.test(url)) || "").slice(0, 500),
    years:String(statedYears(introduction) || yearsOf(headings) || yearsSince(introduction) || ""),
    dropped:Object.values(texts).reduce((sum, result) => sum + result.dropped, 0),
  };
}

function volunteered(heading) {
  if (!heading || /volunt/i.test(heading)) return heading;
  const parts = heading.split(" · "), dates = parts.length > 1 && onlyDates(parts.at(-1)) ? parts.splice(-1) : [];
  return [...parts, "Volunteer", ...dates].join(" · ");
}

// Where they live. A city we don't know still counts when the page says it is one.
function placeIn(top, texts, whole) {
  const known = regionOf(texts);
  if (known) return known;
  for (const text of [...whole, ...texts]) { const [, brazil] = /(?:^|[\t|·•]\s*)(\p{Lu}[\p{L} .'’,-]{2,40}?\s?[/–,-]\s?(?:AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO))(?=$|\s*[\t|·•])/u.exec(text) || []; if (brazil) return clean(brazil); }
  for (const line of texts) {
    // The end of a phone number is no postcode.
    const call = phoneIn(line), text = call ? line.replace(call, "") : line;
    const [, found] = /^(?:address|location|city|based in|lives in|adresse|anschrift|wohnort|ort|ville|domicile|endereço|cidade|dirección|domicilio|ciudad|indirizzo|residenza|adres|woonplaats|morada|residência)\s*[:–\t-]\s*(.+)$/iu.exec(text) || [], [, town] = /(?:^|[\s,])\d{4,6}[ -]+(\p{Lu}[\p{L} .'’-]{2,40})(?:,|$|\s{2}|\s[|·•])/u.exec(text) || [], [, state] = /(?:^|,\s*)(\p{Lu}[\p{L} .'-]{2,30}, [A-Z]{2})(?: \d{5})?$/u.exec(text) || [];
    if (town || state) return clean(town || state);
    if (found && !email.test(found) && !phoneIn(found)) return clean(found.split(/[|·•\t]/)[0]);
  }
  // Beside their phone or email, a few names with commas are an address: "GRA Phase 2, Port Harcourt, Rivers State".
  for (const { text, row } of top) if ((email.test(row) || phoneIn(row)) && /^\p{Lu}[\p{L}\d .'’/-]+(?:, ?\p{Lu}[\p{L}\d .'’/-]+){1,3}$/u.test(text) && text.length < 70 && !hasRole(text) && !hasDates(text) && !saysAction(text)) return text;
  // "Lyon 7e" and "Köln-Ehrenfeld" are parts of a town we know.
  for (const { text } of top) if (text.length < 45 && !hasRole(text) && !email.test(text) && !text.match(link)) for (const word of text.split(/[\s,/()-]+/)) if (word.length > 3 && readPlaces(word).places.some(place => place.city && place.country)) return /^\p{Lu}[\p{L} .'’-]+(?:, ?\p{Lu}[\p{L} .'’-]+){1,2}$/u.test(text) ? text : word;
  for (const { text } of top) { const [found] = /^\p{Lu}[\p{L} .'’-]{2,30},? (?:NSW|VIC|QLD|SA|WA|TAS|ACT|NT)(?:,? \d{4})?$|^\p{Lu}[\p{L} .'’-]{2,30},? [A-Z]{1,2}\d[\dA-Z]?(?: \d[A-Z]{2})?$/u.exec(text) || []; if (found) return found; }
  const spare = top.find(({ text }) => /^\p{Lu}[\p{L}.'’-]+(?: \p{L}[\p{L}.'’-]*){0,3}(?:, ?\p{Lu}[\p{L} .'’-]+){0,2}$/u.test(text) && text.length < 50 && !hasRole(text) && !saysAction(text) && !headingOf(text) && !/birth|gender|marital|nationalit|passport/i.test(text) && !/^\p{Lu}{8,}$/u.test(text));
  return spare?.text || "";
}

// The biggest words at the top are the name. Two lines of it are still one name.
function nameIn(header, lines, address) {
  const cells = line => line.text.split(/[|·•\t]| [–—-] /).map(clean).filter(Boolean), first = lines.filter(line => !line.page && !line.marked), size = Math.max(0, ...first.slice(0, 60).map(line => line.size));
  const big = first.filter(line => !line.plain && line.size >= size - .6 && !headingOf(line.text));
  if (big.length && big.length < 4 && size > 12.5) {
    const together = readName(big.map(line => line.text).join(" ").replace(/(\p{L})- (?=\p{Lu})/gu, "$1-")), one = big.flatMap(cells).map(readName).find(Boolean);
    const spaced = big.some(line => line.spaced);
    if (big.length > 1 && together && together.split(" ").length < 5 && big.every((line, i) => !i || line.gap < 2)) return splitName(together, address, spaced);
    if (one) return splitName(one, address, spaced);
  }
  const [, last, given] = /candidate|student/i.test(header[0]?.text) ? [] : /^(\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+){0,3}), (\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’.-]*)?)$/u.exec(header[0]?.text || "") || [];
  if (given && !hasRole(header[0].text) && !readPlaces(header[0].text).places.some(place => place.country)) return / /.test(last) ? last.replace(/^\p{Lu}{3,}(?= )/u, word => word[0] + word.slice(1).toLowerCase()) + ", " + given : readName(given + " " + last);
  const found = header.slice(0, 8).flatMap(cells).slice(0, 7).map(readName).filter(Boolean), low = fold(address);
  return splitName(found.find(name => fold(name).split(/[\s.-]+/).some(word => word.length > 2 && low.includes(word))) || found[0] || "", address);
}

// A label in heavier type above a list of skills names the group. It isn't one of them.
function skillLines(lines) {
  const heavy = lines.filter(line => line.bold && !line.plain && !/[,;:]/.test(line.text) && line.cells.length < 2);
  const mixed = heavy.length && heavy.length <= lines.length / 2;
  return lines.filter(line => !(mixed && heavy.includes(line))).map(line => unmark(line.text));
}

export async function readFile(file) {
  let ext = file.name.split(".").pop().toLowerCase();
  const json = ext === "json";
  if (["doc", "rtf", "odt", "pages", "wps"].includes(ext)) throw new Error("Open that file and save it as a PDF or Word (.docx) document, then choose the new copy.");
  if (["jpg", "jpeg", "png", "heic", "webp", "tif", "tiff"].includes(ext)) throw new Error("That’s a picture, so there’s no text to read. Choose the PDF or Word document it came from.");
  if (!["pdf", "docx", "txt", "json"].includes(ext)) throw new Error("Choose a PDF, DOCX or plain text résumé.");
  if (!file.size) throw new Error("That file is empty. Choose another copy.");
  if (file.size > (json ? 1 : 10) * 1024 * 1024) {
    throw new Error(json ? "Choose a JSON résumé smaller than 1 MB." : "Choose a résumé under 10 MB.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  // What the file is, whatever it was named.
  const start = String.fromCharCode(...bytes.subarray(0, 1024));
  if (ext !== "json") ext = start.includes("%PDF-") ? "pdf" : start.startsWith("PK") ? "docx" : ext;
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
    let lines, links, reader;
    try {
      if (ext === "pdf") reader = await twice(async () => { const part = await import("./pdf.js"); await part.pdfReady(); return part; });
      else if (ext === "docx") reader = await twice(() => import("./docx.js"));
    } catch {
      throw new Error("The connection dropped before we could read your résumé. The file is fine. Choose it again.");
    }
    try {
      if (ext === "pdf") ({ lines, links } = await reader.pdfLines(bytes));
      else if (ext === "docx") ({ lines, links } = reader.docxLines(bytes));
      else lines = textLines(decodeText(bytes).slice(0, 120000));
    } catch (error) {
      if (error.name === "PasswordException") throw new Error("This PDF is locked. Choose an unlocked copy.");
      if (error.message === "Too many pages") throw new Error("That PDF has more than 30 pages. Choose a shorter résumé.");
      throw new Error("We couldn’t open that file. It may be damaged. Save it again as a PDF or Word document and try that copy.");
    }
    const letters = lines.map(line => line.text).join("").match(/\p{L}/gu)?.length || 0;
    if (ext === "txt" && (decodeText(bytes).match(/[\x00-\x08\x0e-\x1f\ufffd]/g)?.length || 0) > bytes.length / 100) throw new Error("That isn’t a text file we can read. Choose a PDF or Word document.");
    if (letters < 40) throw new Error(ext === "txt" ? "There’s almost no text in that file. Choose another copy." : "That looks like a scan: a picture of your résumé, with no text to read. Choose the document it was made from, or type your details in.");
    try {
      fields = profileFromLines(ext === "docx" ? joinWrapped(lines) : lines, links);
    } catch (error) {
      console.error("RESUME_READ_FAILED", ext, error?.name);
      throw new Error("We opened your résumé but couldn’t make sense of it. Try a Word version, or type your details in.");
    }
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
