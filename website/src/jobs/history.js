import { hasDates, hasRange, hasRole, isMarked, namesJob, onlyDates, readEntries, saysAction, takeDates, unmark } from "./entries.js";
import { fold } from "./headings.js";
import { readPlaces } from "./places.js";

// Jobs, schools and projects from laid-out lines. Dates find the entries, the
// way each line looks says how far a heading reaches, and the whole section
// votes on which part is the title and which the employer. Nothing is ever
// written that the résumé didn't say.
const clean = text => text.replace(/\s+/g, " ").trim();
const trim = text => clean(text).replace(/\(\s*\)|\[\s*\]/g, " ").replace(/^[\s,;|·•:–—)-]+|[\s,;|·•:–—(-]+$/g, "").replace(/^\(([^()]*)\)$/, "$1").trim();
const orgWord = /(?<!\p{L})(?:inc|incorporated|ltd|limited|llc|llp|plc|corp|corporation|co|pvt|g?gmbh|ag|kg|se|e\.? ?v|sa|sas|sarl|s\.a|s\.l|sl|srl|spa|s\.p\.a|ltda|eireli|bv|nv|ab|oy|a\/s|aps|company|companies|group|gruppe|groupe|grupo|gruppo|holdings?|technologies|technology|solutions|systems|services|industries|enterprises|partners|associates|consulting|consultancy|labs?|laborator(?:y|ies)|studios?|bank|hospital|clinic|clinics|surgery|pharmacy|hotels?|restaurant|bistro|cafe|café|kitchen|bakery|university|universit\p{L}+|universidade?|college|school|schule|gymnasium|academy|institute?|institut|instituto|council|trust|nhs|foundation|stiftung|association|society|club|church|ministry|department|agency|authority|logistics|logística|transportes|freight|constructions?|builders|contracting|contractors|motors|foods?|media|digital|software|networks?|energy|insurance|capital|ventures|stores?|supermarkets?|markets?|warehouse|library|museum|theatre|office|bureau|federation|centers?|embassy|army|navy|air force|werke?|klinikum|krankenhaus|hôpital|école|lycée|colégio|colegio|escola|escuela|centro|centre|center|home|homes|farms?|garage|salon|gym|charity|\p{L}*zentrum|\p{L}*heim|\p{L}*station|\p{L}*dienst|\p{L}*verein|verband|grocers|bros|brothers)(?!\p{L})\.?/iu;
const legal = /(?<!\p{L})(?:inc|ltd|limited|llc|llp|plc|corp|g?gmbh|ag|kg|sa|sas|sarl|ltda|pvt|bv|srl|s\.a|s\.l)\.?$/iu;
const schoolWord = /(?<!\p{L})(?:universit\p{L}*|universidade?|univ|college|colleges|school|schule|\p{L}*hochschule|gymnasium|\p{L}+-gymnasium|berufsschule|berufskolleg|realschule|academy|akademie|institute?|instituto|istituto|institut|polytechnic|polytechnique|politecnico|politécnic[ao]|école|ecole|lycée|lycee|colégio|colegio|collège|escola|escuela|faculdade|facultad|faculté|fatec|senai|senac|etec|iut|iit|nit|bits|vidyalaya|vidyapeeth|vidya|mandir|convent|seminary|conservatoire|tafe|polytech|liceo|uniwersytet|tu|fh|eth|mit|kth|high|sixth form|board|campus|bootcamp|centro)(?!\p{L})/iu;
const degreeWord = /(?<!\p{L})(?:b\.? ?(?:a|s|sc|e|tech|com|ed|eng|arch|des|pharm|ba|ca|cs|n|f\.?a|voc)|m\.? ?(?:a|s|sc|e|tech|com|ed|eng|arch|des|pharm|ba|ca|phil|res|d|usic)|ll\.? ?[bm]|mbbs|bds|bsn|msn|adn|rn|ph\.? ?d|dphil|d\.? ?phil|bachelor\p{L}*|master\p{L}*|associate(?:'s|’s)?(?= (?:degree|of|in))|doctora\p{L}*|doktor\p{L}*|diplom\p{L}*|degree|certificate|certificat\p{L}*|zertifikat|ged|a[- ]levels?|as[- ]levels?|o[- ]levels?|gcses?|btec|hnd|hnc|nvq|city & guilds|pgce|pgdm|pgd|pg|ssc|hsc|cbse|icse|isc|ssce|waec|matric\p{L}*|intermediate|class (?:x|xi|xii|10|11|12)(?:th)?|(?:10|12)th|senior secondary|higher secondary|secondary(?= (?:certificate|school certificate))|high school diploma|abitur|fachabitur|mittlere reife|ausbildung|fachhochschulreife|hochschulreife|realschulabschluss|licence|maîtrise|baccalauréat|baccalaureat|bac(?: ?[+] ?\d)?|bts|dut|but|cap|bep|bpjeps|diplôme|grado|licenciatura|licenciad[oa]|bacharel\p{L}*|máster|maestría|mestrado|doutorado|doctorado|bachillerato|técnico|tecnólogo|tecnico|graduação|graduado|pós-graduação|especialização|ensino (?:médio|fundamental|superior)|enem|eso|fp|ciclo formativo|laurea\p{L}*|diploma|maturità|mbo|hbo|havo|vwo|honou?rs|minor|major|level \d|foundation|apprenticeship|trade certificate|engineer|journeyman)(?!\p{L})/iu;
const gradeWord = /(?<!\p{L})(?:s?c?gpa|cpi|grade|grades|marks|score|percentage|percentile|note|nota|media|moyenne|mention|distinction|merit|first[- ]class|second[- ]class|third[- ]class|upper second|lower second|2[:.][12]|1st|honou?rs|cum laude|magna|summa|dean'?s list|abschlussnote|voto|cijfer|cr)(?!\p{L})|\d(?:[.,]\d+)? ?\/ ?\d|\d{2}(?:[.,]\d+)? ?%/iu;
const extra = /^(?:relevant|key|selected)? ?(?:coursework|courses|modules|subjects|focus|thesis|dissertation|minor|activities|specialization|specialisation|schwerpunkte?|abschlussarbeit|thema|matières|asignaturas|disciplinas)\b/iu;
const labels = [["title", /^(?:designation|position|positie|role|title|name|job title|job role|position held|post held|occupation|bezeichnung|tätigkeit|abschluss|beruf|título|titulo|titulación|titulacion|intitulé|diplôme|intitule|diplome|curso|poste|puesto|cargo|função|funktion|stelle|titel|ruolo|degree|course|qualification|project(?: name| title)?)$/], ["org", /^(?:company|company name|employer|organi[sz]ation|firm|client|firma|unternehmen|arbeitgeber|entreprise|société|empresa|azienda|bedrijf|institution|institute|school|college|university|university\/board|board|issuer|issued by|awarded by|awarding body|einrichtung|aussteller|schule|entidad|centro|établissement|etablissement|organisme|instituição|instituicao|escola|escuela)$/],
  ["place", /^(?:location|place|city|ort|standort|lieu|ville|lugar|local|localidad|localidade|ciudad|cidade|sede|plaats)$/], ["dates", /^(?:duration|period|dates?|tenure|from|years?|year of passing|passing year|datum|fecha|fechas|data|zeitraum|dauer|période|periodo|período|duración|duração|durata)$/]];
const labelled = text => { const [, label, value] = /^([\p{L} \/]{2,24}?)\s*[:：]\s*(.+)$/u.exec(text) || []; const found = label && labels.find(([, test]) => test.test(fold(label)) || test.test(label.toLowerCase())); return found && { is:found[0], value }; };
const spell = "(?:\\d+(?:[.,]\\d)?\\+?|less than an?|one|two)\\s*(?:years?|yrs?|y|months?|mos?|m|jahre?n?|monate?n?|ans?|années?|mois|años?|anos?|mes(?:es)?|mês|anni|anno|mesi|jaar|maanden)\\b\\.?";
const lasting = new RegExp("[·,|]?\\s*\\(?\\s*(?:" + spell + ")(?:[ ,]*(?:and |und |et |y |e )?" + spell + ")?\\s*\\)?", "iu"), lastingOnly = new RegExp("^\\(?\\s*" + spell + "(?:[ ,]*(?:and |und |et |y |e )?" + spell + ")?\\s*\\)?$", "iu");
const kindOfWork = /^\(?(?:full[- ]?time|part[- ]?time|contract(?:or)?|permanent|temporary|temp|casual|freelance|self[- ]employed|internship|seasonal|hybrid|remote|on[- ]?site|vollzeit|teilzeit|cdi|cdd|stage|alternance|tiempo completo|tempo integral|estágio|clt|pj)\)?$/i;
const link = /(?:https?:\/\/|www\.)\S+|(?<![@\w.-])(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s|,;<>()]*|(?<![@\w.-])(?:[a-z0-9-]+\.)+(?:com|dev|io|me|net|org|in|co|ai|app|design|page|site|tech|xyz|uk|ca|de|eu|fr|br|es)(?![\w@.])/i;
const townOf = text => readPlaces(text).places.some(place => place.city && place.country);
const isPlace = text => { const { places, mode } = readPlaces(text), [first, ...others] = text.split(/,\s*/);
  // "Tallyfern, London" is an employer and its town.
  if (others.length && !townOf(first) && townOf(others[0]) && !/^\p{Lu}{2}$/u.test(others[0])) return false;
  return text.length < 48 && !hasRole(text) && !orgWord.test(text) && (places.some(place => place.country) || !!mode && text.split(" ").length < 3); };
const looks = line => { const run = line.cells?.[0]?.runs?.[0] || {}; return [line.plain ? "" : Math.round((run.size || line.size) * 2), !!run.bold, !!run.italic, !!line.caps && !run.bold].join(); };
const sentence = line => !line.bold && /[.;!]$/.test(line.text) && !/(?<!\p{L})\p{Lu}\.$/u.test(line.text) && !/\b(?:inc|ltd|pvt|co|corp|llc|ltda|e\.v|s\.a|bros)\.$/i.test(line.text) && line.text.split(" ").length > 4 || line.text.length > 130;
const headed = line => !line.marked && !sentence(line) && !(saysAction(line.text) && !line.bold && line.cells.length < 2 && !hasRange(line.text) && !hasRole(line.text.split(/[,|–—-]/)[0]) && line.text.split(" ").length > 2);

function dated(line, kind) {
  if (line.marked) return false;
  const { found, rest, range } = takeDates(line.text), left = trim(rest);
  // "No accidents since 2023" is something they did.
  if (range && left && line.cells.length < 2 && /^(?:since|depuis|seit|desde|dal|sinds)\b/i.test(found) && !hasRole(left) && !orgWord.test(left)) return false;
  if (!found || sentence(line) && left.length > 90) return false;
  if (range) return left.length <= 130 && !(saysAction(line.text) && line.cells.length < 2);
  if (onlyDates(line.text) || line.cells.some(cell => onlyDates(cell.text))) return true;
  if (kind === "education") return left.length <= 130 && !extra.test(line.text) && !(gradeWord.test(line.text) && !degreeWord.test(line.text) && !schoolWord.test(line.text));
  return left.length <= 90 && !saysAction(line.text) && (line.text.trim().endsWith(found) || /\)$/.test(line.text)) && /[,(|·–—-]\s*$/.test(line.text.slice(0, line.text.lastIndexOf(found)));
}

// "Period: … Position held: … Employer: …", as application forms print it. A label that comes round again starts the next entry.
function formOf(lines, kind) {
  const told = lines.map(line => line.marked ? undefined : labelled(line.text.replace("\t", " ")));
  if (told.filter(Boolean).length < 2 || new Set(told.filter(Boolean).map(item => item.is)).size < 2 || !told.some(item => item?.is === "title" || item?.is === "org") || lines.some(line => !line.marked && !/^[^:]{2,40}:(?:\s|$)/.test(line.text))) return;
  const entries = [];
  let entry;
  lines.forEach((line, i) => {
    const label = told[i], text = clean(unmark(line.text).replace(/\t/g, " "));
    if (label) {
      if (!entry || entry[label.is]) entries.push(entry = { points:[] });
      entry[label.is] = clean(label.value);
    } else if (entry && !/^[^:]{2,30}:$/.test(text)) entry.points.push(line.marked || !line.text.includes("\t") ? text : text.replace(/^[^:]{2,30}:\s+(?=(?:https?:|www\.)?\S+\.\S+$)/, ""));
  });
  return entries.filter(entry => entry.title || entry.org || entry.points.length).map(({ title, org, place, dates, points }) => ({ heading:[title, [org, place].filter(Boolean).join(", "), dates && (takeDates(dates).dates || dates)].filter(Boolean).join(" · "), points }));
}

// Split a section into entries: the lines of each heading, then what stands under it.
function blocksOf(lines, kind) {
  const anchors = lines.map((line, i) => dated(line, kind) ? i : -1).filter(i => i >= 0);
  const marks = lines.filter(line => line.marked), usual = list => { const seen = new Map(); for (const item of list) seen.set(item, (seen.get(item) || 0) + 1); return [...seen].sort((a, b) => b[1] - a[1])[0]?.[0]; };
  const body = marks.length ? usual(marks.map(looks)) : usual(lines.filter(line => sentence(line) || saysAction(line.text)).map(looks));
  const firstAt = anchors[0] ?? 0, edge = Math.min(...lines.filter(line => !line.marked).map(line => line.x));
  const indented = line => !line.plain && !line.marked && line.x > (headX.get(line.zone ?? 0) ?? line.x) + 5;
  // Where headings begin, column by column.
  const headX = new Map();
  for (const at of anchors.length ? anchors : [0]) { const line = lines[at], zone = line?.zone ?? 0; if (line) headX.set(zone, Math.min(headX.get(zone) ?? Infinity, line.x, ...line.cells.length > 1 && onlyDates(line.cells[0].text) ? [] : [line.x])); }
  // Lines standing under a value column: "2019 – 2021 ⇥ Engineer" with "Acme" below the title.
  const valued = anchors.map(at => lines[at]).filter(line => line.cells.length > 1 && onlyDates(line.cells[0].text)).map(line => line.cells[1].x);
  const under = line => valued.some(x => Math.abs(x - line.x) < 4);
  const isPoint = line => line.marked || !under(line) && indented(line) && !headed({ ...line, x:0 }) || !under(line) && indented(line) && body !== undefined && looks(line) === body || !headed(line);
  // What stood above the first dates shows what stands above the others.
  let first = 0;
  while (first < firstAt && (lines[first].marked || sentence(lines[first]))) first++;
  if (firstAt - first > 4) first = firstAt - 1;
  const shape = lines.slice(first, firstAt), entries = [];
  const starts = [];
  for (const [n, at] of anchors.entries()) {
    let from = at;
    const floor = n ? anchors[n - 1] + 1 : first;
    for (let up = 1; at - up >= floor && up <= Math.max(shape.length, 0); up++) {
      const line = lines[at - up], like = shape.at(-up);
      if (!like || isPoint(line)) break;
      if (n && (looks(line) !== looks(like) || Math.abs(line.x - like.x) > 3 && line.zone === like.zone && line.page === like.page && !centred(line, like))) break;
      // A blank line ends the search, unless the first entry had one there too.
      if (n && lines[at - up + 1].gap > 1.6 && like && (shape.at(-up + 1) || lines[firstAt]).gap <= 1.6 && up > 0 && lines[at - up + 1].plain) break;
      from = at - up;
    }
    // Dates alone need the line above them, whatever it looks like.
    // The first job had its dates beside its title. This one has them on a line of their own.
    if (!shape.length && onlyDates(lines[at].text) && !onlyDates(lines[firstAt].text)) while (from > floor && at - from < 2 && !isPoint(lines[from - 1])) from--;
    if (shape.length && from === at && at > floor && onlyDates(lines[at].text) && !isPoint(lines[at - 1])) from = at - 1;
    starts.push(from);
  }
  function centred(a, b) { return Math.abs((a.x + a.end) / 2 - (b.x + b.end) / 2) < 6; }
  const leading = lines[starts[0] ?? 0], distinct = leading && body !== undefined && (looks(leading) !== body || !leading.plain && marks.length > 0);
  let entry;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], n = starts.indexOf(i);
    if (n >= 0) {
      entries.push(entry = { head:lines.slice(i, anchors[n] + 1), points:[], anchor:anchors[n] - i, open:true });
      i = anchors[n];
      continue;
    }
    // An entry without dates looks like the others: the same type, after someone's points.
    const again = !line.marked && headed(line) && !indented(line) && entry?.points.length && (distinct && looks(line) === looks(leading) && Math.abs(line.x - leading.x) < 3 || line.plain && line.gap > 1.6 && (hasRole(line.text) || lines[i + 1]?.marked));
    if (!entry || again) { entries.push(entry = { head:[line], points:[], anchor:-1, open:true }); continue; }
    if (entry.open && !isPoint(line) && entry.head.length < 6 && belongs(entry, line, kind, body, marks.length > 0)) { entry.head.push(line); continue; }
    entry.open = false;
    entry.points.push(line);
  }
  return entries;
}

// Does this line still name the entry, or does it already describe it?
function belongs(entry, line, kind, body, marked) {
  const text = line.text;
  if (labelled(text)) return true;
  if (lastingOnly.test(text) || onlyDates(text)) return true;
  if (/^[^:]{2,40}:\s/.test(text) && !(kind === "experience" && hasRole(text.split(":")[0]) && entry.head.every(line => onlyDates(line.text)))) return false;
  if (kind === "projects") return link.test(text) && text.replace(link, "").trim().length < 12;
  if (kind === "education") {
    if (extra.test(text)) return false;
    const have = entry.head.map(({ text }) => text).join(" · "), grade = gradeWord.test(text) && !degreeWord.test(text) && !schoolWord.test(text);
    if (grade) return false;
    return !schoolWord.test(have) || !degreeWord.test(have) && degreeWord.test(text) || isPlace(text) || entry.head.length < 2;
  }
  if (isPlace(text)) return true;
  const named = partsOf(entry.head, kind, 0, null).filter(part => !part.place && !part.other);
  if (named.length >= 2) return false;
  return text.length < 90 && (body === undefined || looks(line) !== body || marked && !line.plain && text.split(" ").length < 10 || line.cells.length > 1 || orgWord.test(text) || hasRole(text) || named.length < 1 || text.split(" ").length < 6);
}

const slash = /\s+\/(?:\s+|$)(?![^()]*\))/g;
// "UX / UI Designer / Tallyfern": the first slash is the title's own.
function unslash(text, kind) {
  const pieces = text.split(slash).filter(piece => /[\p{L}\d]/u.test(piece)), at = kind === "education" ? 0 : pieces.findLastIndex(piece => hasRole(piece) && !orgWord.test(piece));
  return at > 0 && at < pieces.length - 1 ? [pieces.slice(0, at + 1).join(" / "), ...pieces.slice(at + 1)] : pieces;
}
// "Engineer / Tallyfern" is a job and who it was for. "Barista / Bookseller" is one job, so a slash only sets
// things apart when nearly every heading has one, with the job or the degree on one side of it alone.
function slashed(texts, kind) {
  const apart = texts.filter(text => {
    const pieces = unslash(text.replaceAll("¦", " "), kind).map(trim);
    if (pieces.length < 2) return false;
    if (kind === "education") return pieces.some(piece => schoolWord.test(piece) && !degreeWord.test(piece)) && pieces.some(piece => degreeWord.test(piece) && !schoolWord.test(piece));
    const others = pieces.filter(piece => !hasRole(piece) || orgWord.test(piece)), [job] = pieces.filter(piece => !others.includes(piece)), [first, ...more] = splitCommas(others[0] || "");
    // With the employer after a comma or an "at", the slash is the title's own: "UX / UI Designer, Tallyfern".
    if (others.length !== pieces.length - 1 || !more.every(isPlace) || !splitCommas(job).slice(1).every(isPlace) || / (?:at|@) /i.test(job)) return false;
    // One heading proves little by itself, and so does what stands before the job: there it must read as an employer.
    return texts.length > 1 && pieces[0] === job || orgWord.test(first) || more.length > 0 || /^[\w-]+\.[a-z]{2,}$/i.test(first);
  });
  return apart.length > texts.length * .7;
}

// The pieces of a heading, each with the slot it stood in.
function partsOf(head, kind, anchor, cut) {
  const parts = [];
  for (const [i, line] of head.entries()) {
    const label = labelled(line.text);
    if (label?.is === "dates") continue;
    if (label && line.cells.length < 2) { const text = trim(label.value.replace(takeDates(label.value).found || /$^/, "")); if (text) parts.push({ text, slot:(i - anchor) + ":0", is:label.is, line:i, cell:0, place:label.is === "place", other:false }); continue; }
    let slot = 0;
    for (const [at, cell] of line.cells.entries()) {
      const dates = takeDates(cell.text).found, text = cell.text;
      // A change of type inside a line sets two things apart.
      const runs = [];
      for (const run of cell.runs?.length ? cell.runs : [{ text }]) {
        const last = runs.at(-1);
        if (last && (last.bold === run.bold && last.italic === run.italic || !/[\p{L}\d]/u.test(run.text) || !/[\p{L}\d]/u.test(last.text))) last.text += run.text;
        else runs.push({ ...run });
      }
      for (const run of joined(runs, text) ? runs : [{ text }]) {
        let left = dates ? run.text.replace(dates, " ¦ ") : run.text;
        // "Hill College, Leeds / 2019 – 2023 / 2:1": beside a date, a slash can only set things apart.
        if (/\s\/\s*¦|¦\s*\/\s/.test(left)) left = left.replace(slash, " ¦ ");
        left = left.replace(new RegExp(lasting.source, "giu"), found => /^\d+\s*m$/i.test(found.trim()) ? found : " ¦ ");
        for (const piece of left.split(/\s*[|·•¦]\s*|\s+\/\/\s+/).flatMap(piece => cut ? cut(piece) : [piece])) {
          const found = trim(piece);
          if (!/[\p{L}\d]/u.test(found)) continue;
          const own = labelled(found), value = own?.value || found, held = own?.is || label?.is;
          parts.push({ text:value, slot:(i - anchor) + ":" + slot++, is:held, bold:run.bold, line:i, cell:at, place:held === "place" || !held && isPlace(value), other:kindOfWork.test(value) });
        }
      }
    }
  }
  return parts;
}
const joined = (runs, text) => runs.length > 1 && runs.length < 6 && clean(runs.map(run => run.text).join("")).replaceAll(" ", "") === clean(text).replaceAll(" ", "") && runs.every(run => clean(run.text).length > 1);

// "Office Junior" ends on the job. The office is only where it is done.
const endsOnJob = text => { const last = text.split(/,|\(/)[0].trim().split(/[\s/]+/).at(-1); return hasRole(last) && namesJob(text) && !orgWord.test(last); };
const score = (text, kind) => kind === "education" ? (degreeWord.test(text) ? 1 : 0) - (schoolWord.test(text) ? 1 : 0) : endsOnJob(text) ? 1 : (namesJob(text) ? 1 : 0) - (orgWord.test(text) ? .8 : 0);
export function entriesOf(lines, kind = "experience") {
  lines = lines.filter(line => !lastingOnly.test(line.text) || kind === "projects").map(line => line.cells ? line : { ...line, cells:line.text.split("\t").map(text => ({ text, runs:[] })) });
  if (!lines.length) return [];
  const form = formOf(lines, kind);
  if (form) return form;
  if (kind === "certificates" || kind === "awards") return listed(lines);
  if (kind === "projects") return projectsOf(lines);
  if (kind === "education") { const rows = tableOf(lines); if (rows) return rows; }
  if (!lines.some(line => dated(line, kind)) && lines.every(line => line.plain)) return readEntries(lines.map(line => (line.gap > 1.6 ? "\n" : "") + (line.marked ? "• " : "") + unmark(line.text).replace(/\t/g, " · ")).join("\n"), kind);
  const found = blocksOf(lines, kind), bare = found.map(({ head }) => head.map(line => line.cells.map(cell => cell.text.replace(takeDates(cell.text).found || /$^/, "¦")).join("\t")).join("\n"));
  // A dash sets things apart when every heading has it. In one of them alone it belongs to the title.
  const dashes = ["—", "–", "-"].filter(mark => !(found.length < 3 && mark === "-" && bare.some(text => /,\s/.test(text)))).filter(mark => bare.filter(text => text.includes(" " + mark + " ")).length > Math.max(found.length * .7, found.length > 2 ? 1 : 0));
  // With the employer on a line of its own, a dash inside the title is only a dash.
  const alone = found.map(({ head, anchor }) => partsOf(head, kind, Math.max(0, anchor), null).filter(part => !part.place && !part.other).length).sort((a, b) => a - b);
  const dash = dashes.length && new RegExp("\\s+[" + dashes.join("") + "]\\s+"), slashes = slashed(bare.map(text => text.split("\n")[0].replace(/[\t|]/g, " ")), kind);
  const cut = (dash || slashes) && !(alone[alone.length >> 1] > 1) ? text => (dash ? text.split(dash) : [text]).flatMap(piece => slashes ? unslash(piece, kind) : [piece]) : null;
  const blocks = found.map(block => ({ ...block, parts:block.head.length === 1 && block.head[0].marked ? [] : partsOf(block.head, kind, Math.max(0, block.anchor), cut) }));
  // The vote: what each slot holds across the section.
  const slots = new Map(), names = new Map();
  for (const { parts } of blocks) for (const part of parts) {
    if (part.place || part.other) { slots.set(part.slot, { sum:0, n:0, places:0, ...slots.get(part.slot) }); slots.get(part.slot).places++; continue; }
    const slot = slots.get(part.slot) || { sum:0, n:0, places:0 };
    slot.sum += score(part.text, kind); slot.n++; part.voted = true;
    slots.set(part.slot, slot);
    names.set(fold(part.text), (names.get(fold(part.text)) || 0) + 1);
  }
  // A town we don't know, where the other entries have theirs.
  for (const { parts } of blocks) for (const part of parts) { const slot = slots.get(part.slot); if (!part.place && !part.other && !part.is && slot.places >= slot.n && slot.places + slot.n > 1 && slot.sum < .5 && !score(part.text, kind) && part.text.split(" ").length < 4) part.place = true; }
  // The others in the same place say what this one is, whatever its own words look like: "The Drovers Arms" is no drover.
  const vote = part => { const own = score(part.text, kind), slot = slots.get(part.slot), others = part.voted && slot.n > 1 ? (slot.sum - own) / (slot.n - 1) : slot.n > 1 || !part.voted ? slot.sum / Math.max(1, slot.n) : own, again = names.get(fold(part.text)) > 1 && !hasRole(part.text) && !(part.cell && part.text.split(" ").length < 3) ? -.5 : 0; return own + 1.5 * others + again; };
  const counts = blocks.map(({ parts }) => parts.filter(part => !part.place && !part.other)).filter(named => named.length === 1).map(([part]) => splitCommas(part.text).length).sort((a, b) => a - b), usual = counts.length > 2 ? counts[counts.length >> 1] : 0;
  const entries = [];
  let group;
  for (const [n, block] of blocks.entries()) {
    const { head, parts } = block, [below] = block.points;
    // A town we don't know, alone under the heading and above the first point.
    if (kind !== "education" && below && !below.marked && !below.plain && block.points[1] && (block.points[1].marked || looks(block.points[1]) !== looks(below)) && /^\p{Lu}[\p{L} .'’-]{2,28}$/u.test(below.text) && below.text.split(" ").length < 4 && !hasRole(below.text) && !orgWord.test(below.text) && !parts.some(part => part.place)) { parts.push({ text:clean(below.text), slot:"below", line:head.length, place:true }); block.points.shift(); }
    const points = pointsOf(block.points);
    const dates = head.map(line => takeDates(line.text)).sort((a, b) => b.range - a.range).find(({ found }) => found)?.dates || "";
    let named = parts.filter(part => !part.place && !part.other || part.is === "org" || part.is === "title");
    const places = parts.filter(part => part.place && !named.includes(part));
    const notes = [];
    if (kind === "education") {
      const grades = named.filter(part => gradeWord.test(part.text) && !degreeWord.test(part.text.replace(gradeWord, "")) && !schoolWord.test(part.text));
      if (grades.length < named.length) { named = named.filter(part => !grades.includes(part)); notes.push(...grades.map(part => part.text)); }
    }
    // One piece may still hold everything: "Engineer, Acme, Pune".
    if (named.length === 1 && !named[0].is && !(group && hasRole(named[0].text) && !orgWord.test(named[0].text))) named = apart(named[0], kind, usual);
    let title = named.find(part => part.is === "title"), org = named.find(part => part.is === "org");
    const free = named.filter(part => !part.is);
    if (!title && !org && free.length > 1) {
      let best = -Infinity;
      for (const a of free) for (const b of free) if (a !== b) { const worth = vote(a) - vote(b) + (free.indexOf(a) < free.indexOf(b) ? .2 : 0) - .05 * (free.indexOf(a) + free.indexOf(b)); if (worth > best) { best = worth; title = a; org = b; } }
    } else if (!title && free.length) title = org || vote(free[0]) > -.4 || kind === "education" ? free[0] : (org = free[0], undefined);
    else if (!org) org = free.find(part => part !== title);
    if (kind === "experience" && title && !org) org = parts.find(part => part.other && /^\W*(?:self[- ]employed|freelance|selbstst[äa]ndig|autónom[oa]|autônom[oa]|indépendante?)\W*$/iu.test(part.text));
    // "B.Tech" in one column and "Computer Science" in the next.
    if (kind === "education" && title && degreeWord.test(title.text)) for (const part of named.filter(part => part !== title && part !== org && part.line === title.line && !part.is && named.indexOf(part) === named.indexOf(title) + 1 && !schoolWord.test(part.text) && (!org || org.line !== part.line || named.indexOf(org) > named.indexOf(part)))) { title = { ...title, text:title.text + ", " + part.text }; named = named.filter(other => other !== part).map(other => other.slot === title.slot && other.line === title.line ? title : other); }
    // A town we don't know, right after the employer.
    const rest = named.filter(part => part !== title && part !== org).filter(part => {
      const town = org && part.line === org.line && !part.is && score(part.text, kind) === 0 && /^\p{Lu}[\p{L}.' ’-]{2,30}(?:, ?\p{L}[\p{L} .]+)?$/u.test(part.text) && !gradeWord.test(part.text);
      if (town) places.push(part);
      return !town;
    });
    // One employer over several jobs, with or without dates of its own.
    const next = blocks[n + 1];
    if (kind !== "education" && !block.points.length && head.length < 3 && next && !(title && hasRole(title.text)) && (org || title) && named.length === 1 && !next.parts.some(part => vote(part) < -.3 && !part.place)) { group = { org:org || title, places, sure:true }; continue; }
    const above = title && org && org.line < title.line;
    // The employer stands above the title elsewhere, but is only printed once for several jobs.
    if (kind !== "education" && !above && title && org && !org.is && group?.looks && org.line > title.line && score(org.text) === 0 && !head.some(line => looks(line) === group.looks)) { places.push(org); org = group.org; }
    else if (above) group = { org, places:places.filter(part => part.line <= org.line), looks:looks(head[org.line]) };
    else if (!org && title && group && kind !== "education" && (group.sure || !head.some(line => looks(line) === group.looks) || head.length === 1)) { org = group.org; places.push(...group.places.filter(() => !places.length)); }
    else if (org) group = undefined;
    const where = [...new Set(places.map(part => part.text))].filter(text => !org?.text.includes(text) && !title?.text.includes(text)).slice(0, 2).join(", ");
    const heading = [title?.text, [org?.text, where].filter(Boolean).join(", "), ...kind === "education" ? [] : rest.map(part => part.text), dates].filter(Boolean).join(" · ");
    if (!heading && !points.length) continue;
    entries.push({ heading, points:[...kind === "education" ? rest.map(part => part.text) : [], ...notes, ...points] });
  }
  return entries;
}

// Not at ", Inc.", nor inside brackets, nor before a small letter, which carries on the same thought.
const splitCommas = text => pairs(text.split(/,\s+(?!(?:[Ii]nc|LLC|L\.L\.C|[Ll]td|PLC|plc|GmbH|S\.A|P\.C)\b|\p{Ll}|[^()]*\))/u));
// "Harmon, Vale & Co." is one firm.
const pairs = pieces => pieces.reduce((all, piece) => (/^\p{Lu}\p{L}+ (?:&|and) Co\b/u.test(piece) && all.length && /^\p{Lu}\p{L}+$/u.test(all.at(-1)) && !hasRole(all.at(-1)) ? all.push(all.pop() + ", " + piece) : all.push(piece), all), []);
function apart(part, kind, usual = 0) {
  const text = part.text, make = (text, is) => ({ ...part, text, is });
  const [, left, right] = (kind === "education" ? /^(.*?\S) (?:at|from|@) (.+)$/i : /^([^,]*?\S)(?:,| -| –)? (?:at|@|chez|bei|en|na|no|bij|presso) (.+)$/i).exec(text) || [];
  if (left && (kind === "education" ? schoolWord.test(right) : hasRole(left) && !hasRole(right) && /^[\p{Lu}\d]/u.test(right))) return [make(left, "title"), make(right, "org")];
  const pieces = splitCommas(text);
  if (pieces.length < 2) return [part];
  if (kind === "education") {
    const at = pieces.findIndex((piece, i) => schoolWord.test(piece) && (i > 0 || !degreeWord.test(piece)));
    if (at < 0) return [part];
    const places = pieces.slice(at + 1).findIndex(piece => degreeWord.test(piece) || gradeWord.test(piece));
    if (at > 0) return [make(pieces.slice(0, at).join(", "), "title"), make(pieces.slice(at, places < 0 ? undefined : at + 1 + places).join(", "), "org"), ...places < 0 ? [] : pieces.slice(at + 1 + places).map(piece => make(piece))];
    return places < 0 ? [part] : [make(pieces.slice(1 + places).join(", "), "title"), make(pieces.slice(0, 1 + places).join(", "), "org")];
  }
  const first = score(pieces[0]), second = score(pieces[1]);
  if (first >= second || hasRole(pieces[0])) {
    // "Engineer, Platform, Acme, Leeds": where the others have three pieces, the fourth is part of the title.
    let at = pieces.findIndex((piece, i) => i > 0 && (legal.test(piece) || orgWord.test(piece) && !hasRole(piece)));
    if (at < 0 && usual > 1 && pieces.length > usual) at = pieces.length - usual + 1;
    if (at < 0) { at = 1; while (at < pieces.length - 1 && namesJob(pieces[at])) at++; }
    return hasRole(pieces[0]) || first > second || at > 1 || usual > 1 ? [make(pieces.slice(0, at).join(", "), "title"), make(pieces.slice(at).join(", "), "org")] : [part];
  }
  const at = pieces.findIndex(hasRole);
  return [make(pieces.slice(at).join(", "), "title"), make(pieces.slice(0, at).join(", "), "org")];
}

// Points as written. A line that carries on the one above it was joined by its layout.
const pointsOf = lines => lines.map(line => clean(unmark(line.text).replace(/\s*\t\s*/g, " · "))).filter(text => /[\p{L}\d]/u.test(text));

// In a narrow column one certificate can need two lines: "Basic Life Support" above "Refresher, 2026".
function narrow(lines, many) {
  const ends = line => hasDates(line.text.slice(-12));
  if (many || !lines.every(line => line.stream) || lines.filter(ends).length < 2) return lines;
  return lines.reduce((all, line) => {
    const last = all.at(-1);
    if (last && !ends(last) && ends(line) && line.gap < 1.3 && looks(last) === looks(line) && last.cells.length + line.cells.length < 3) all[all.length - 1] = { ...line, gap:last.gap, text:last.text + " " + line.text, cells:[{ ...line.cells[0], text:last.text + " " + line.text }] };
    else all.push(line);
    return all;
  }, []);
}

// One qualification or prize to a line.
function listed(lines) {
  const entries = [], many = lines.filter(line => line.marked).length;
  for (const line of narrow(lines, many)) {
    const text = unmark(line.text).replace(/(\d{4})\.$/, "$1"), last = entries.at(-1);
    if (last && (onlyDates(text) || /^(?:issued|issuer|expires|credential|valid|awarded|ausgestellt|id\b)/i.test(text) || many && !line.marked && !line.plain && line.gap < 1.3 && line.x > lines.find(item => item.marked).x + 3 || !many && !line.plain && looks(line) !== looks(lines[0]) && looks(line) !== last.looks && line.gap < 1.4)) {
      if (last.done && !onlyDates(text)) last.points.push(clean(text.replace(/\t/g, " · "))); else last.parts.push(text);
      continue;
    }
    const [name, ...more] = text.split(/:\s+/);
    if (more.length && more.join(": ").split(" ").length >= 6 && name.length < 60) { entries.push({ parts:[name], points:[more.join(": ")], done:true, looks:looks(line) }); continue; }
    entries.push({ parts:[text], points:[], looks:looks(line) });
  }
  return entries.map(({ parts, points }) => {
    const cells = parts.flatMap(part => part.split("\t")).map(trim).filter(Boolean), dates = cells.filter(onlyDates), names = cells.filter(cell => !onlyDates(cell));
    if (names.length) { const { found, dates:tidy, rest } = takeDates(names[0]); if (!dates.length && found && names[0].startsWith(found) && trim(rest)) { names[0] = trim(rest); dates.push(tidy); } }
    return { heading:[...names, ...dates].join(" · "), points };
  }).filter(({ heading, points }) => heading || points.length);
}

function projectsOf(lines) {
  if (lines.every(line => line.plain) && !lines.some(line => line.marked && line.gap <= 1.6)) return readEntries(lines.map(line => (line.gap > 1.6 ? "\n" : "") + (line.marked ? "• " : "") + unmark(line.text).replace(/\t/g, " · ")).join("\n"), "projects");
  const lead = lines.find(line => !line.marked && !onlyDates(line.text)) || lines.find(line => !line.marked), all = lines.filter(line => line.marked), entries = [];
  if (!lead) return lines.map(line => {
    const text = unmark(line.text), [, name, rest] = /^([^:]{2,60}):\s+(.+)$/.exec(text) || [];
    return name ? { heading:name, points:[clean(rest)] } : { heading:"", points:[clean(text)] };
  });
  const said = line => line.cells.length > 1 && onlyDates(line.cells[0].text) ? { ...line, cells:line.cells.slice(1) } : line, style = looks(said(lead)), first = lead.cells.length > 1 && onlyDates(lead.cells[0].text) ? lead.cells[1].x : lead.x;
  const inner = line => !line.plain && (line.cells.length > 1 && onlyDates(line.cells[0].text) ? line.cells[1].x : line.x) > first + 5;
  let entry;
  for (const line of lines) {
    const under = entry && !line.marked && !entry.points.length && (onlyDates(line.text) || line.text.replace(link, "").replace(/^[\p{L} ]{2,12}:/u, "").trim().length < 4 && link.test(line.text));
    if (under || entry && !entry.points.length && entry.head.every(line => onlyDates(line.text)) && !line.marked) { entry.head.push(line); continue; }
    const start = !line.marked && !inner(line) && looks(said(line)) === style && !sentence(line) && (!entry || entry.points.length > 0 || line.gap > 1.3 || hasDates(line.text) && hasDates(entry.head[0].text) || !line.plain && looks(line) !== looks(entry.head[0]) ? true : !all.length && !saysAction(line.text) && line.cells.length > 1);
    if (!entry || start && !(entry.points.length && saysAction(line.text) && line.text.split(" ").length > 6)) entries.push(entry = { head:[line], points:[] });
    else entry.points.push(line);
  }
  // "Pondwatch / Solo build": a name and what it was, when nearly every project is written so.
  const parted = entries.length > 1 && entries.filter(({ head }) => head[0].text.search(slash) >= 0).length > entries.length * .7;
  return entries.map(({ head, points }) => {
    const found = [], dates = [];
    let title = "";
    for (const line of head) for (const cell of line.cells) {
      let text = cell.text;
      const day = takeDates(text);
      if (day.found && (day.range || onlyDates(text) || /[(,|·–—-]\s*$/.test(text.slice(0, text.indexOf(day.found))) || text.trim().startsWith(day.found))) { dates.push(day.dates); text = day.rest; }
      for (let url; url = text.match(link)?.[0];) { found.push(url.replace(/[).,]+$/, "")); text = text.replace(url, " | "); }
      if (parted) text = text.replace(slash, " | ");
      const parts = text.split(/\s*[|·•]\s*/).map(trim).filter(part => /[\p{L}\d]/u.test(part) && !/^(?:link|github|demo|live|code|source|url|website|repo)$/i.test(part));
      if (!title) title = parts.shift() || "";
      found.push(...parts);
    }
    const [, name, about] = head.length === 1 && /^([^:]{2,60}):\s+(.+)$/.exec(title) || [];
    const told = about && !points.length && (saysAction(about) || about.split(" ").length >= 6);
    return { heading:[told ? name : title, ...found, dates[0]].filter(Boolean).join(" · "), points:[...told ? [about] : [], ...pointsOf(points)] };
  }).filter(({ heading, points }) => heading || points.length);
}

// "Degree | Institution | Year | Marks", then one row for each school.
const column = [["title", /^(?:degree|course|qualification|qualifications|examination|exam|class|programme|program|standard|abschluss|diplome|titulo|curso)/], ["org", /^(?:institut|school|college|university|board|schule|hochschule|etablissement|ecole|centro|instituic)/], ["dates", /^(?:year|passing|date|period|duration|jahr|zeitraum|annee|ano)/], ["note", /^(?:marks|%|percent|cgpa|gpa|grade|score|result|division|class obtained|note|nota|mention)/]];
function tableOf(lines) {
  const at = lines.findIndex(line => line.cells.length > 2 && line.cells.every(cell => column.some(([, test]) => test.test(fold(cell.text)))));
  if (at < 0) return;
  const heads = lines[at].cells.map(cell => ({ x:cell.x, is:column.find(([, test]) => test.test(fold(cell.text)))[0] })), entries = [];
  for (const line of lines.slice(at + 1)) {
    if (line.cells.length < 2) { if (entries.length) entries.at(-1).points.push(clean(unmark(line.text))); continue; }
    const found = { title:[], org:[], dates:[], note:[] };
    line.cells.forEach((cell, i) => found[(heads[0].x === undefined || line.cells.length === heads.length ? heads[i] : [...heads].sort((a, b) => Math.abs(a.x - cell.x) - Math.abs(b.x - cell.x))[0])?.is || "note"].push(clean(cell.text)));
    entries.push({ heading:[found.title.join(", "), found.org.join(", "), found.dates.map(text => takeDates(text).dates || text).join(" ")].filter(Boolean).join(" · "), points:found.note.filter(Boolean) });
  }
  return entries.length ? entries : undefined;
}
export { degreeWord, orgWord, schoolWord };
