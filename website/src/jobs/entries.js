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

// Months as people write them in English, German, French, Spanish, Portuguese, Italian and Dutch, each reduced to its number.
const monthList = ("jan january januar jaenner janner janv janvier enero ene janeiro gennaio gen januari|feb february februar feber fev fevr fevrier febrero fevereiro febbraio februari|" +
  "mar march marz maerz mrz mars marzo marco maart mrt|apr april avr avril abr abril aprile|may mai mayo maio maggio mag mei maj|jun june juni juin junio junho giugno giu|jul july juli juil juillet julio julho luglio lug|" +
  "aug august aout ago agosto augustus augusti|sep sept september septembre septiembre setembro set settembre|oct october okt oktober octobre octubre out outubro ottobre ott|nov november novembre noviembre novembro|dec december dez dezember decembre dic diciembre dezembro dicembre")
  .split("|").map(row => row.split(" "));
const monthNumber = new Map(monthList.flatMap((row, i) => row.map(name => [name, i])));
const names = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" "), seasons = { spring:2, summer:5, autumn:8, fall:8, winter:11 };
const plainWord = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
// Every spelling again with its accents, so that a pattern can find it in the text as written.
const month = "(?:" + [...monthNumber.keys(), "märz", "mär", "jänner", "jän", "fév", "févr", "février", "août", "déc", "décembre", "março", ...Object.keys(seasons)].sort((a, b) => b.length - a.length).join("|") + ")(?!\\p{L})";
const moment = "(?:(?:\\d{1,2}\\.?\\s)?" + month + "\\.?,?\\s*(?:de[l]?\\s+)?(?:/\\s?)?['’‘]?(?:(?:19|20)\\d{2}|\\d{2}(?!\\d))|(?:(?:0?[1-9]|[12]\\d|3[01])\\s?[./-]\\s?)?(?:0?[1-9]|1[0-2])\\s?[./-]\\s?(?:19|20)\\d{2}|(?:19|20)\\d{2}[-/.](?:0[1-9]|1[0-2])(?:[-/.]\\d{2})?(?!\\d)|(?:19|20)\\d{2})";
const short = "(?:(?:0[1-9]|1[0-2])\\s?[./]\\s?\\d{2}|['’‘]\\d{2})(?!\\d)";
const today = "(?:(?:the |bis |até |até o |au |à |a |al |tot )?(?:present[eo]?|présent|current(?:ly)?|now|ongoing|today|till date|to date|date|heute|jetzt|aktuell|laufend|dato|aujourd['’]hui|ce jour|en cours|actuel(?:lement)?|actualidad|actual(?:idad|mente)?|(?:la )?fecha|hoy|atual(?:mente|idade)?|momento|(?:o |el )?(?:momento|presente)|hoje|oggi|attuale|in corso|heden|nu|nuvarande))(?!\\p{L})";
const between = "\\s*(?:[-–—~→]+|\\b(?:to|until|till|through|thru|bis(?: zum)?|al|hasta|tot|t/m)\\b|(?<=\\s)(?:à|a|até|au|e|y|et)(?=\\s)|·)\\s*(?:(?:bis|até|hasta|to)\\s+)?";
// "Jun – Aug 2024" writes the year once.
const bare = month + "\\.?(?=" + between + month + "\\.?,?\\s*(?:de[l]?\\s+)?(?:19|20)\\d{2})";
const range = new RegExp("(?<![\\d./-]|\\p{L})(" + moment + "|" + bare + "|" + short + "(?=" + between + "(?:" + short + "|" + today + ")))" + between + "(" + moment + "|" + today + "|" + short + "|(?<=(?:19|20)\\d{2}\\s?[-–/]\\s?)(?:1[3-9]|[2-9]\\d|(?<=–\\s?)\\d{2})(?![\\d./-]))(?![\\p{L}\\d])", "iu");
// "Since 2020" has no end yet.
const open = new RegExp("(?<!\\p{L})(?:since|seit|ab|depuis|desde(?: el)?|dal|sinds|from)\\s+(" + moment + ")(?![\\p{L}\\d])", "iu");
const single = new RegExp("(?<![\\d./-]|\\p{L})" + moment + "(?![\\d./-]*\\d)", "iu");
export const isToday = text => new RegExp("^" + today + "$", "iu").test(text.trim());
// Even “Jun – Aug 2024” and “Sep ’21 – Present” need two consecutive year digits.
// Most lines are ordinary prose. Skip the multilingual date patterns on those.
const hasYearDigits = text => /\d\d/.test(text);
const singleMatch = text => hasYearDigits(text) ? single.exec(text) : null;
function find(text) {
  if (!hasYearDigits(text)) return null;
  const match = range.exec(text);
  if (match) return { text:match[0], index:match.index, from:withYear(match[1], match[2]), to:match[2] };
  const since = open.exec(text);
  return since && { text:since[0], index:since.index, from:since[1], to:"present" };
}
export const hasRange = text => !!find(text);
export const hasDates = text => !!find(text) || !!singleMatch(text);
// "Nov – Feb 2024" began the year before.
function withYear(from, to) {
  if (/\d/.test(from)) return from;
  const start = readMoment(from + " 2000").month, end = readMoment(to);
  return from + " " + (end.year - (start > end.month ? 1 : 0));
}
// What people call their jobs, in the languages the résumés come in. German joins words, so its endings count wherever they stand.
const roles = ("(?:audit|tax)\\s+(?:senior|junior) (?:team|crew|staff|cast)\\s+members? office\\s+junior paper\\s+round postdocs? porters? runners? mentors? babysitters? nann(?:y|ies) housekeeping actuar(?:y|ies) statisticians? economists? biologists? chemists? physicists? geologists? psychologists? sociologists? realtors? tellers? beauticians? tailors? florists? plasterers? turners? fabricators? riggers? scaffolders? couriers? dispatchers? stockers? promoters? hosts? hostess(?:es)? engineers? developers? devs? designers? analysts? accountants? scientists? consultants? specialists? managers? associates? executives? interns? internship directors? writers? leads? architects? recruiters? marketers? researchers? " +
  "coordinators? nurses? teachers? tutors? officers? strategists? editors? technicians? administrators? representatives? assistants? founders? president head(?=\\sof) vp trainees? apprentices? programmers? advisors? advisers? supervisors? planners? producers? " +
  "sde sdet cto ceo coo cfo cmo partners? agents? cashiers? drivers? chefs? lawyers? solicitors? barristers? attorneys? paralegals? rn lpn pharmacists? doctors? physicians? therapists? operators? clerks? buyers? mechanics? electricians? instructors? professors? lecturers? fellows? volunteers? freelancers? freelance faculty caller storeman storeperson pgt tgt " +
  "workers? labou?rers? cooks? waiters? waitress(?:es)? waitstaff baristas? bartenders? carpenters? plumbers? welders? foreman forewoman superintendents? estimators? inspectors? handlers? pickers? packers? loaders? cleaners? housekeepers? guards? carers? caregivers? midwife midwives surgeons? physiotherapists? dentists? paramedics? firefighters? sergeant " +
  "corporal lieutenant captain pilots? stewards? attendants? receptionists? secretary bookkeepers? auditors? controllers? comptroller treasurer underwriters? brokers? traders? bankers? counsell?ors? librarians? curators? journalists? reporters? photographers? videographers? animators? illustrators? artists? musicians? actors? translators? interpreters? copywriters? " +
  "merchandisers? stylists? hairdressers? barbers? trainers? coach(?:es)? principal headteacher dean postdoc(?:toral)? surveyors? draughtsman draftsman machinists? fitters? installers? roofers? painters? masons? bricklayers? joiners? gardeners? landscapers? farmers? butchers? bakers? sommeliers? servers? salesperson salesman saleswoman testers? sre dba owners? proprietor commis sous supervisory ta qa " +
  "ingeniero ingeniera ingénieure? engenheir[oa] ingegnere développeu(?:r|se) desarrollador[ae]? desenvolvedor[ae]? sviluppat(?:ore|rice) chef(?:fe)? responsables? responsabile chargée? conseill(?:er|ère) technicien(?:ne)? vendeu(?:r|se) stagiaires? alternante? direct(?:eur|rice) infirmi(?:er|ère) professeure? enseignante? cuisini(?:er|ère) serveu(?:r|se) comptables? gestionnaires? " +
  "coordinat(?:eur|rice) formateur formatrice analistas? gerentes? coordenador[ae]? assistentes? assistente auxiliar(?:es)? estagiári[oa] técnic[oa] tecnico vendedor[ae]? enfermeir[oa] diretor[ae]? motorista operador[ae]? encarregad[oa] consultor[ae]? conferente aprendiz jefe jefa camarer[oa] cociner[oa] enfermer[oa] profesor[ae]? maestr[oa] becari[oa] administrativ[oa] dependient[ea] contable abogad[oa] " +
  "coordinador[ae]? encargad[oa] operari[oa] ayudante monitor[ae]? voluntári[oa] voluntari[oa] bénévole impiegat[oa] addett[oa] infermier[ea] commess[oa] camerier[ea] cuoc[oa] insegnante tirocinante stagista medewerker ontwikkelaar adviseur verpleegkundige docent stagiair[e]? leidinggevende koch köchin arzt ärztin referentin? kierownik inżynier programista specjalista").split(" ").join("|");
const german = "\\p{L}*(?:ingenieur|entwickler|konstrukteur|leiter|berater|kaufmann|kauffrau|referent|assistent|techniker|mechaniker|pfleger|lehrer|verkäufer|fahrer|praktikant|werkstudent|auszubildender?|sachbearbeiter|mitarbeiter|geschäftsführer|spezialist|betreuer|helfer|elektroniker|planer|manager|vertreter|disponent|recruiter)(?:in|innen|en|e|s)?";
const role = new RegExp("(?<![\\p{L}\\p{N}])(?:" + roles + "|" + german + ")(?![\\p{L}\\p{N}])", "iu");
export const hasRole = text => role.test(text);
// "Northwind Traders" and "The Drovers Arms" are places to work, not jobs.
export const namesJob = text => role.test(text.replace(/\p{L}{3,}ers(?!\p{L})/gu, " "));
export const saysAction = text => action.test(text) || /^(?:I|We)\b/.test(text) ||
  present.test(text) && !(text.length < 60 && !/[.]$/.test(text) && !/^\S+ (?:an?|the|all|our|their|its|\d+)\b/.test(text) && role.test(text.replace(/^\S+\s/, "")));
// Lines that describe the entry above them, never a new one.
const detail = /^(?:tech(?:nical)?(?: stack)?|technologies(?: used)?|tools?(?: used)?|stack|environment|skills(?: used)?|platforms?|languages?|frameworks?|built with|role|team(?: size)?|client|link|url|demo|code|repo(?:sitory)?|github|website|live|cgpa|gpa|grade|percentage|minor|relevant coursework|coursework|thesis|dissertation|modules)\s*[:–-]\s*\S/i;
export const isNote = text => detail.test(text);
const degree = /\b(?:b\.?\s?tech|m\.?\s?tech|b\.?\s?sc|m\.?\s?sc|b\.?\s?a|m\.?\s?a|b\.?\s?com|m\.?\s?com|b\.?\s?e|m\.?\s?e|bba|mba|bca|mca|b\.?\s?des|m\.?\s?des|ph\.?\s?d|bachelors?|bachelor['’]s|masters?|master['’]s|diploma|associate degree|a[- ]levels?|gcses?|high school|class (?:x|xii|10|12)|hsc|ssc|10th|12th|intermediate)\b/iu;

// What one written date means: its year and, when it says so, its month.
function readMoment(text) {
  const low = plainWord(text).trim(), word = low.match(/\p{L}+(?=\.?,?\s*(?:del?\s+)?\/?\s*['’‘]?\d)/u)?.[0];
  const full = low.match(/(?:19|20)\d{2}/)?.[0], year = +(full || "20" + low.match(/(\d{2})\D*$/)?.[1]);
  if (word) return { year:year > new Date().getFullYear() + 12 ? year - 100 : year, month:monthNumber.get(word) ?? seasons[word], named:monthNumber.has(word) };
  const digits = low.match(/\d+/g) || [];
  if (digits[0]?.length === 4) return { year, month:digits.length > 1 && low.match(/^\d{4}[-/.]\d{2}/) ? digits[1] - 1 : undefined, named:true };
  // Day first, as most of the world writes it, unless that can't be a month.
  const at = digits.length === 3 ? digits[1] > 12 ? digits[0] : digits[1] : digits.length === 2 ? digits[0] : undefined;
  return { year:year > new Date().getFullYear() + 12 ? year - 100 : year, month:at ? at - 1 : undefined, named:true };
}
// One date on its own, for telling which of two comes first.
export function pointInTime(text) {
  if (isToday(text)) return { today:true };
  const { year, month } = readMoment(text);
  return { month, at:year * 12 + (month ?? 0) };
}
// Months since year 0, so that two moments subtract.
function months(text, end) {
  if (isToday(text)) return null;
  const { year, month } = readMoment(text);
  return year * 12 + (month ?? 0) + (end && month !== undefined ? 1 : 0);
}

export function readRange(text, now = new Date()) {
  const match = find(text);
  if (!match) return null;
  const from = months(match.from), to = months(endOf(match), true) ?? now.getFullYear() * 12 + now.getMonth() + 1;
  return { text:match.text, from, to:Math.max(from, to), current:months(match.to) === null };
}
// "2019-22" ends in 2022.
const endOf = ({ from, to }) => /^\d{2}$/.test(to) ? from.match(/(?:19|20)/)[0] + to : to;
function oneWay(text) {
  if (isToday(text)) return "Present";
  const { year, month, named } = readMoment(text);
  return month === undefined ? String(year) : named ? names[month] + " " + year : text.trim();
}
// Dates written one way, in English, whatever the résumé used.
export function tidyDates(text) {
  const match = find(text);
  if (match) return oneWay(match.from) + " – " + oneWay(endOf(match));
  const one = singleMatch(text);
  return one ? oneWay(one[0]) : "";
}
// "Expected May 2027" and "2023 – 2027 (expected)": the word belongs to the date, not to the school beside it.
const ahead = "(?:expected|anticipated|voraussichtlich|prévue?|previst[oa])", before = new RegExp("(?<!\\p{L})(?:" + ahead + "(?: (?:graduation|completion|date|in|by|to graduate))*|graduating(?: in)?)[:,]?\\s*$", "iu"), after = new RegExp("^\\s*(?:\\(" + ahead + "\\)|,?\\s*" + ahead + "(?!\\s*\\p{L}))", "iu");
// The dates in a line, and the line without them.
export function takeDates(text) {
  const match = find(text), one = match || singleMatch(text), end = one && one.index + (one.text ?? one[0]).length;
  const found = one && text.slice(one.index - (before.exec(text.slice(0, one.index))?.[0].length || 0), end + (after.exec(text.slice(end))?.[0].length || 0));
  return found ? { found, dates:tidyDates(found), rest:text.replace(found, " "), range:!!match } : { found:"", dates:"", rest:text, range:false };
}

// Overlapping jobs count once. Internships count only when there is nothing else.
export function yearsOf(headings, now) {
  const jobs = headings.map(text => ({ text, span:readRange(text, now) })).filter(job => job.span);
  const real = jobs.filter(job => !/\b(?:career break|parental leave|maternity leave|sabbatical|elternzeit|cong[ée] parental|intern(?:ship)?s?|trainee|apprentice|volunteer|articled)\b|praktik|werkstudent|auszubild|ausbildung zu|estagi|estági|\bstage\b|stagiaire|stagiair|alternan|apprenti|becari|aprendi|tirocin/i.test(job.text));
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
  if (hasRange(text)) return true;
  if (/[.!?;]$/.test(text) && !/\b(?:inc|ltd|pvt|co|corp|llc)\.$/i.test(text)) return false;
  if (text.length <= 60 && /^[\p{Lu}\p{N}]/u.test(text) && (kind === "projects" || role.test(text))) return true;
  return text.length <= 100 && (startsProperly(text) || !!singleMatch(text) && text.length <= 80);
}

const joinDates = text => text.replace(/(\d{4}(?:-\d{2})*) · (?=\d{4}|Present)/gi, "$1 – ");

// "Role — Employer — Built X" is how earlier versions stored an entry.
function splitJoined(text) {
  const parts = text.split(" — ").map(part => part.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  let at = parts.findIndex(saysAction);
  if (at < 0) at = parts.findIndex((part, i) => i && part.split(" ").length >= 6 && !hasRange(part));
  if (at === 0) return null;
  if (at < 0) return { heading:joinDates(parts.join(" · ")), points:[], open:true };
  return { heading:joinDates(parts.slice(0, at).join(" · ")), points:parts.slice(at) };
}

// "Rainfall forecast: Predicted monthly rainfall with Python."
function splitLabel(text, pointed) {
  const [, name, rest] = text.match(/^([^:]{2,60}):\s+(.+)$/) || [];
  return rest && (saysAction(rest) || !pointed && rest.split(" ").length >= 6) ? { heading:name, points:[rest] } : null;
}

export function onlyDates(text) {
  const { found, rest } = takeDates(text);
  return !!found && rest.replace(/\((?:[^()]*\d[^()]*)\)/, "").replace(/[\s()[\]|,·–-]/g, "") === "";
}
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
    const joined = !marked && !detail.test(line) && (splitJoined(line) || kind === "projects" && splitLabel(line, isMarked(lines[at + 1] || "")));
    if (kind === "certificates" || kind === "awards") {
      if (open(fresh) && onlyDates(line) && !hasDates(entry.heading)) joinHeading(entry, line);
      else start(joined ? joined.heading : line, joined?.points);
    } else if (joined) {
      start(joined.heading, joined.points);
      entry.closed = !joined.open;
    } else if (fresh && !marked && line.includes(" · ") && lines[at + 1] !== undefined ? isMarked(lines[at + 1]) || !lines[at + 1].trim() : false) {
      start(line);
    } else if (fresh && !marked && line.length <= 100 && !/[.!?;:]$/.test(line) && isMarked(lines[at + 1] || "") && !detail.test(line)) {
      // "Managed Services Desk" with points under it is a name, not something they did.
      start(line);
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
export const tidyHeading = heading => {
  const { found, dates, range } = takeDates(heading);
  // "Star of the Quarter (Jul-Sep 2025), Tallyfern" is a name with dates in it. It stays as written.
  const named = /^\s*\)\s*\S/.test(heading.slice(heading.indexOf(found) + found.length));
  return (range && !named ? heading.replace(found, dates) : heading).replace(/\s*\|\s*/g, " · ").replace(/\s+·\s+$/, "");
};

// "Senior Engineer · Acme, Pune · Mar 2022 – Present" in the parts a page shows.
export function headingParts(heading) {
  // A title may hold a dash or a comma of its own. Where the parts are already set apart, only that counts.
  const written = heading.split(" · "), last = written.length > 1 && onlyDates(written.at(-1)) ? written.pop() : "";
  const { found, dates } = takeDates(last || heading), text = last ? written.join(" · ") : heading.replace(found, "");
  const rest = text.replace(/\(\s*\)/g, "").split(last || written.length > 2 ? /\s*[·|\t]\s*/ : /\s*[·|\t]\s*|\s+[-–—]\s+/)
    .map(part => part.replace(/^[\s,–-]+|[\s,–-]+$/g, "")).filter(Boolean);
  const comma = rest.length === 1 && !last ? rest[0].match(/^(.*?)(?:,\s*(?![^()]*\))|\s+(?:at(?! (?:work|home|sea|height|heart|risk)\b)|@)\s+)(.+)$/i) : null;
  const [title = "", ...detail] = comma ? [comma[1], comma[2]] : rest;
  return { title, detail:detail.join(" · "), dates };
}
