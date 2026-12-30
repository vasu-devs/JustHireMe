// What an employer's form asks, and every answer we can give without making one up.
// An answer comes from the profile, or is one the person gave before. The rest is asked, or drafted for them to read.
import { hasRole, headingParts, readEntries, readRange } from "./entries.js";
import { knownPlace, placeName, readPlaces } from "./places.js";
import { personOf } from "./person.js";

export const tidy = text => String(text ?? "").normalize("NFKC").replace(/[‘’]/g, "'").replace(/\s+/g, " ").replace(/\s*\*+\s*$/, "").trim();
export const plain = text => tidy(text).toLowerCase().replace(/[?:.!\s]+$/, "");
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Countries as people write them. "Georgia" and "Jersey" are more often American states, and "US" is only a country in capitals.
const names = new Intl.DisplayNames(["en"], { type:"region" }), codes = new Map(), letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
for (const a of letters) for (const b of letters) {
  const name = names.of(a + b);
  if (name !== a + b && !["GE", "JE", "EU", "EZ", "UN", "QO", "XA", "XB", "ZZ", "UK"].includes(a + b)) codes.set(name.toLowerCase(), a + b);
}
for (const [name, code] of Object.entries({ "united states of america":"US", "u.s.a.":"US", "u.s.":"US", "u.s":"US", "great britain":"GB", "northern ireland":"GB",
  "england":"GB", "scotland":"GB", "wales":"GB", "uae":"AE", "turkey":"TR", "czech republic":"CZ", "the netherlands":"NL", "south korea":"KR", "hong kong":"HK", "viet nam":"VN" })) codes.set(name, code);
const spoken = new RegExp("(?<![\\p{L}\\p{N}])(?:" + [...codes.keys()].sort((a, b) => b.length - a.length).map(escape).join("|") + ")(?![\\p{L}\\p{N}])", "giu");
export function countriesIn(text) {
  const words = tidy(text).replace(/\bnew mexico\b/gi, " "), found = [...words.matchAll(spoken)].map(match => codes.get(match[0].toLowerCase()));
  if (/\bUSA?\b/.test(words)) found.push("US");
  if (/\bUK\b/.test(words)) found.push("GB");
  return [...new Set(found)];
}
const states = new Map("AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,DE Delaware,DC District of Columbia,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming,AB Alberta,BC British Columbia,MB Manitoba,NB New Brunswick,NL Newfoundland and Labrador,NS Nova Scotia,ON Ontario,PE Prince Edward Island,QC Quebec,SK Saskatchewan"
  .split(",").map(entry => [entry.slice(0, 2), entry.slice(3)]));

const entities = { amp:"&", lt:"<", gt:">", quot:"\"", apos:"'", nbsp:" ", lsquo:"'", rsquo:"'", ldquo:"“", rdquo:"”", ndash:"–", mdash:"—", hellip:"…" };
const decode = text => text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, ten, hex, name) => ten || hex ? String.fromCodePoint(Math.min(ten ? +ten : parseInt(hex, 16), 0x10ffff)) : entities[name] ?? all);
// An employer's small print as plain text. It's shown as text, never as a page.
export const textOf = html => tidy(decode(String(html || "").replace(/<(?:br|\/p|\/li|\/div)[^>]*>/gi, " ").replace(/<[^>]*>/g, "")));
const linksIn = html => [...String(html || "").matchAll(/<a\b[^>]*\bhref="(https:\/\/[^"\s]+)"[^>]*>(.*?)<\/a>/gis)].map(([, href, text]) => ({ href:decode(href), text:textOf(text) || "Read it" }));

const months = "January February March April May June July August September October November December".split(" ");
// Greenhouse has one list of degrees for every employer.
const degreeNames = ["High School", "Associate's Degree", "Bachelor's Degree", "Master's Degree", "Master of Business Administration (M.B.A.)", "Juris Doctor (J.D.)", "Doctor of Medicine (M.D.)", "Doctor of Philosophy (Ph.D.)", "Engineer's Degree", "Other"];

const kinds = { input_text:"text", textarea:"long", multi_value_single_select:"one", multi_value_multi_select:"many", input_file:"file" };
// Greenhouse publishes a job's questions with its posting. These are the fields its form will have, in the order it shows them.
export function readForm(posting) {
  const fields = [], add = (id, label, type, required, options = [], group = "", note = "") => { fields.push({ id, label:textOf(label), type, required:!!required, options:options.map(tidy), group, note:textOf(note), links:linksIn(label + note) }); };
  for (const { label, description, required, fields:[field] } of posting.questions || []) {
    if (!field || !kinds[field.type]) continue;
    add(field.name, label, kinds[field.type], required, (field.values || []).map(value => value.label), "", description);
    if (field.name === "phone") add("country", "Phone country", "page", required);
    if (field.name === "phone" && posting.location_questions?.length) add("candidate-location", "Location (City)", "text", posting.location_questions.some(question => question.required));
  }
  if (posting.employment) for (const [id, label] of [["company-name-0", "Company name"], ["title-0", "Title"], ["start-date-month-0", "Start month"], ["start-date-year-0", "Start year"], ["end-date-month-0", "End month"], ["end-date-year-0", "End year"], ["current-role-0_1", "Current role"]])
    add(id, label, /month/.test(id) ? "one" : /^current/.test(id) ? "page" : "text", posting.employment === "employment_required" && !/^current/.test(id), /month/.test(id) ? months : [], "employment");
  if (posting.education) for (const [id, label] of [["school--0", "School"], ["degree--0", "Degree"], ["discipline--0", "Field of study"], ["start-month--0", "Start month"], ["start-year--0", "Start year"], ["end-month--0", "End month"], ["end-year--0", "End year"]])
    add(id, label, /month/.test(id) || /^degree/.test(id) ? "one" : "text", posting.education === "education_required" && !/^(?:start|end)/.test(id), /month/.test(id) ? months : /^degree/.test(id) ? degreeNames : [], "education");
  for (const { questions = [] } of posting.compliance || []) for (const { label, required, fields:[field] } of questions) if (field) {
    // The page asks this one first. Greenhouse leaves it out of what it publishes.
    if (field.name === "race") add("hispanic_ethnicity", "Are you Hispanic/Latino?", "one", false, ["Yes", "No", "Decline To Self Identify"], "personal");
    add(field.name, label.replace(/(?<=[a-z])(?=[A-Z])/g, " "), "one", required, (field.values || []).map(value => value.label), "personal");
  }
  for (const { id, label, type, required, answer_options = [] } of posting.demographic_questions?.questions || []) add(String(id), label, type === "multi_value_multi_select" ? "many" : "one", required, answer_options.map(option => option.label), "personal");
  // Two boxes about data that come with the job instead of being listed as questions. Agreeing to be kept on file afterwards is optional, so it's left alone.
  const about = (posting.data_compliance || []).find(({ type }) => type === "gdpr") || {}, box = (id, label) => { add(id, label, "many", true, ["yes"], "notice"); };
  if (about.requires_processing_consent) box("gdpr_processing_consent_given_1", "Storing and processing your application");
  if (about.demographic_data_consent_applies && posting.demographic_questions?.questions?.length) box("gdpr_demographic_data_consent_given_1", "Storing your answers to the survey questions");
  return fields;
}

const personal = /\b(?:gender|sex|race|racial|ethnic\w*|hispanic|latin[oax]|veteran|disabilit(?:y|ies)|disabled|transgender|lgbt\w*|sexual orientation|pronouns?|religio\w+|marital|pregnan\w+|date of birth|how old are you|your age|nationality|chronic condition|major life activit\w+)\b/i;
const permits = /\b(?:sponsor\w*|visas?|work authori[sz]ation|work permit|right to work|authori[sz]ed to work|eligib(?:le|ility) to (?:legally )?work|legally (?:authori[sz]ed|eligible|permitted)|legal eligibility|immigration|citizen(?:ship)?|green card|optional practical training|security clearance|export control\w*)\b/i;
// A box to agree to, by its own words or by its choices.
const agrees = /\b(?:i (?:hereby )?(?:agree|acknowledge|understand|consent|certify|confirm)|(?:agree|consent|acknowledge)\b.*\b(?:policy|notice|terms|agreement|processing|statement)|by agreeing|please (?:review|confirm|indicate)\b[^?]*\b(?:policy|notice|agreement|receipt|agree)|(?:privacy|candidate|applicant) (?:notice|policy)|processing of personal data|consent|notification|acknowledg\w+|(?:ai|recording) policy|interview recording)\b/i;
const agreeing = option => /^(?:i (?:hereby )?(?:agree|acknowledge|consent|understand|confirm|have read)\b|agreed?$|acknowledged?\b|confirmed?$|accept(?:ed)?$|consent$|understood$)/i.test(option);
// Rights given up, facts sworn to and promises made. Those are ticked on the form itself, by the person, every time.
const binding = /\b(?:arbitrat\w*|waiv\w*|class action|certif(?:y|ies)|perjury|accurate|truthful|inaccurate|incomplete|misrepresent\w*|disqualif\w*|terms (?:of|and)|(?:do|does|will|must) not use|not to use|have read and agree to the following)\b/i;
// A name typed as a signature is a promise too, and one signature is never used for another.
const agreed = "(?:agree\\w*|acknowledg\\w*|consent\\w*|certif(?:y|ies|ying)|attest\\w*|nda|non-?disclosure)", typed = "(?:typ(?:e|ing)|enter(?:ing)?|writ(?:e|ing)|print(?:ing)?)\\b[^?]{0,40}\\b(?:name|initials)";
const signature = new RegExp("\\b(?:(?:e-?|digital |electronic )?signature|electronically sign\\w*|sign(?:ing)? (?:below|here)|" + agreed + "\\b[^?]*\\b" + typed + "|" + typed + "\\b[^?]*\\b" + agreed + ")\\b", "i");
// Being texted, sold to or kept on a list isn't a privacy notice, so it's always their own answer.
const contact = /\b(?:sms|text messag\w+|texts|whatsapp|marketing|newsletters?|mailing list|talent (?:pool|community|network)|future (?:job |career |employment )?(?:opportunit\w+|openings?|roles?|positions?|vacanc\w+))\b/i;
const credential = /\b(?:passwords?|passcodes?|secrets?|access codes?|pins?|api keys?)\b/i;
const dataNotice = /\bprivacy\b|\bpersonal (?:data|information)\b|\bdata protection\b|\bgdpr\b/i, recording = /\b(?:record(?:ing|ings|ed)?|transcri\w+|notetaker|video)\b/i;

export function groupOf(field) {
  if (["personal", "employment", "education", "notice"].includes(field.group)) return field.group;
  if (field.type === "file") return "file";
  if (field.type === "page") return "page";
  const { label, note = "", options } = field, all = label + " " + options.join(" ") + " " + note;
  if (["text", "long"].includes(field.type) && signature.test(label + " " + note)) return "agreement";
  if (credential.test(label + " " + note)) return "credential";
  if (personal.test(label) && !/\b(?:accommodat|adjustment)/i.test(label)) return "personal";
  if (options.length && options.length < 4 && (options.some(agreeing) || agrees.test(label) && !/^(?:do|are|will|would|have) you\b(?!.*\bagree\b)/i.test(label)))
    return binding.test(all) ? "agreement" : dataNotice.test(all) && ![recording, contact].some(words => words.test(label + " " + options.join(" "))) ? "notice" : "acknowledge";
  if (permits.test(label)) return "permit";
  if (/\b(?:voice note|audio|video|record(?:ing)? yourself|transcript|upload)\b/i.test(label) && field.type !== "one") return "file";
  return "";
}

// Two questions about work permits are the same only when they ask the same thing about the same country.
// Conditions, exceptions and unusual wordings are asked as they stand.
const odd = /\bif you\b|\bskip\b|\bprevious\b|\babove\b|\bselected\b|\bwithout\b|\bany employer\b|\bunrestricted\b|\bplease note\b|\bmandatory\b|\breside\b|\bcitizen(?:ship)?\b|\bimmediately\b|\btransfer\b|\bverify\b|\bcontractor\b|\bnot (?:require|need|authori[sz]ed)\b/i;
function permitKey({ label, options }, countries) {
  const text = label.replace(/\([^)]*\)/g, " ");
  if (options.map(plain).sort().join() !== "no,yes" || odd.test(label) || text.length > 260) return;
  const asks = /\b(?:do|will|would) you\b.*\b(?:require|need)\b.*\b(?:sponsor\w*|visa)\b/i.test(text) ? /\bfuture\b/i.test(text) ? "sponsor-ever" : "sponsor-now" :
    /^are you\b.*\b(?:authori[sz]ed|eligible)\b.*\bwork\b/i.test(text) && !/sponsor|visa/i.test(text) ? "authorized" : "";
  if (!asks) return;
  const named = countriesIn(text), here = countries.flatMap(countriesIn), country = named.length ? named : here;
  // "The country where this position is located … such as US Form I-9" asks about the job's country, not the one in the note.
  if (named.length && /\b(?:country|location)\b/i.test(text) && (!here.length || new Set([...named, ...here]).size > 1)) return;
  return new Set(country).size === 1 ? "permit:" + asks + ":" + country[0] : undefined;
}
const pay = /\b(?:salary|compensation|pay (?:range|rate|expectations?)|hourly rate|day rate|ote|ctc|remuneration|wage)\b/i;
// The name an answer is kept under, so the same question elsewhere finds it. Nothing kept for one country is used for another,
// and an answer about one job or one employer has no name: it's asked every time.
export function keyOf(field, job) {
  const group = groupOf(field), here = [...new Set((job.countries || []).flatMap(countriesIn))].sort().join("+"), asked = plain(field.label).slice(0, 400);
  if (group === "permit") return permitKey(field, job.countries || []) || (here || countriesIn(field.label).length ? "permit:" + here + ":" + asked : "");
  // Retain only the choice to decline a survey. Never copy a demographic answer or password between employers.
  if (["personal", "agreement", "credential"].includes(group)) return "";
  // A job or a degree typed in for one form is out of date sooner than anything else, so it isn't kept.
  if (["employment", "education"].includes(group)) return "";
  const known = { first_name:"first_name", last_name:"last_name", "candidate-location":"city" }[field.id] || ruleOf(field)?.[0];
  if (["email", "phone"].includes(field.id)) return "";
  // Where they heard of a job is true of that job only.
  if (known) return known === "heard" ? "" : known;
  if (group || field.type === "long" && !pay.test(field.label) || /\b(?:this|the|our|your) (?:role|position|opportunity|job|company|team|office|posting|contract)\b|\b(?:our|us|we|above|previous|posted|similar|if (?:so|yes|you))\b|^why\b/i.test(field.label) || job.company && asked.includes(plain(job.company))) return "";
  return pay.test(field.label) ? here && "pay:" + here + ":" + asked : "asked:" + asked;
}

const rules = [
  ["preferred_name", /^(?:what is your )?preferred (?:first )?name$/],
  ["preferred_last", /^(?:what is your )?preferred last name$/],
  ["linkedin", /^(?:(?:please|kindly) )?(?:share |provide )?(?:your )?linkedin(?: profile)?(?: url| link)?(?: with us)?!?(?: \(.*\))?$/],
  ["github", /^(?:your )?git ?hub(?: profile)?(?: url| link)?$/],
  ["website", /^(?:your |personal |other )?(?:website|portfolio|website ?\/ ?portfolio|portfolio ?\/ ?website|portfolio and\/or website|website and\/or portfolio|linkedin url or personal website)(?: url| link)?$/],
  ["country", /^(?:please (?:select|choose) )?(?:what is )?(?:your |the )?(?:current )?country(?: of residence|(?: where| in which) you (?:currently reside|are located|currently live))?$/],
  ["country", /^where (?:do you currently live|are you currently (?:located|based))\??(?: \(country\))?$/, "one"],
  ["state", /^(?:(?:which|what) )?(?:u\.?s\.? )?(?:state|province|state ?(?:\/|or) ?province|u\.?s\.? state or canadian province)(?: do you (?:currently )?(?:reside|live) in)?$/],
  ["country", /^(?:what is )?(?:the )?(?:country|location) you (?:intend|plan) to work (?:from|in)$|^what is the location you intend to work from$/, "one"],
  ["town", /^(?:what(?:'s| is) )?(?:your |the )?(?:current )?(?:city|location|place of residence(?:[ -]+city)?|city and state|city of residence|location you intend to work from|current city)(?: \(.*\))?$|^(?:from )?where do you (?:intend|plan) to work(?: from)?$|^where are you (?:currently )?(?:located|based)$/, "text"],
  ["employer", /^(?:who is |what is (?:the name of )?)?(?:your )?(?:current|most recent|current or (?:most recent|previous)) (?:employer|company)(?: name)?$/],
  ["job_title", /^(?:what is )?(?:your )?(?:current|most recent|current or (?:most recent|previous)) (?:job )?title$/],
  ["school", /^(?:enter )?(?:your )?(?:college|university|college ?\/ ?university|school)$/, "text"],
  ["study", /^(?:your )?(?:major|field of study|major ?\/ ?field of study)$/, "text"],
  ["heard", /\bhow did you (?:first |originally )?(?:hear|learn|find out)\b|^where (?:did you hear|have you (?:heard|learned)) about\b/],
];
// What only the person can say: what they want, when they're free, and what they declare.
const theirs = /\b(?:prior (?:employment|employer)|worked (?:for|at)|employed (?:by|at)|current (?:employee|employment)|former employee|notice period|(?:earliest|start) date|earliest|available|availability|relocat\w*|commut\w*|on-?site|in[- ]person|in[- ]office|hybrid|shifts?|nights|weekends|travel|willing|comfortable|open to|able to|prefer\w*|18|age|government|official|relatives?|friends?|family|spouse|relationships?|referred|referral|interviewed|restrictions?|non-?compete|legal(?:ly)?|convicted|criminal|username|account|password|gpa|student|graduat\w+|pronounce|opt[- ]in|whatsapp|sms|social media|influenced|favou?rite|timelines?|accommodations?|adjustments?|deadlines?|offers?)\b/i;
// What a résumé could back up. Only these are ever drafted, and every draft is read by the person first.
const provable = /\b(?:experience|experienced|years|skills?|tools?|proficien\w+|fluen\w+|bilingual|languages?|worked (?:with|in|within|on)|certif\w+|licen[cs]\w+|degree|led|managed|built|environments?)\b/i;
const ruleOf = field => rules.find(([, words, type]) => words.test(plain(field.label)) && (type ? type === field.type : ["text", "long", "one"].includes(field.type) || type === undefined && field.type === "many"));

const secure = value => /^https?:\/\/\S+$/.test(value || "") ? value : "", schools = /\b(?:university|college|institute|school|academy|polytechnic|univers\p{L}+|iit|nit|mit|eth|epfl)\b/iu;
const degrees = [["Doctor of Philosophy (Ph.D.)", /\bph\.?\s?d\b|\bdoctor(?:ate)? of philosophy\b|\bdphil\b/i], ["Master of Business Administration (M.B.A.)", /\bm\.?b\.?a\b/i], ["Juris Doctor (J.D.)", /\bj\.?d\b|\bjuris doctor\b/i], ["Doctor of Medicine (M.D.)", /\bm\.?d\b|\bdoctor of medicine\b/i],
  ["Master's Degree", /\bmaster(?:'?s)?\b|\bm\.?\s?(?:sc?|a|eng|tech|phil|ed|des|fa|res|com|arch)\b/i], ["Bachelor's Degree", /\bbachelor(?:'?s)?\b|\bb\.?\s?(?:sc?|a|eng?|tech|com|des|fa|ba|ed|arch|ca)\b/i], ["Associate's Degree", /\bassociate(?:'?s)?\b|\ba\.?\s?a\.?s?\b/i], ["High School", /\bhigh school\b|\bsecondary school\b|\ba-levels?\b|\bged\b/i]];
const stateCode = /^(?:MA|MD|MS|MN|MI|MO|MT|ME|PA|CA|CO|AL|AR)$/, degreeWords = /^(?:(?:bachelor|master|associate|doctor)(?:'?s)?(?: degree)?(?: of (?:science|arts|engineering|technology|fine arts|design|commerce|business administration|philosophy|education))?|ph\.?\s?d|m\.?b\.?a|[bm]\.?\s?(?:sc|s|a|eng|e|tech|com|des|fa|ba|phil|ed|res|ca|arch))\b\.?(?:\s*\((?:hons?|honours)\))?(?:\s+hons?)?\s*(?:degree)?\s*(?:in|of|,|-|–)?\s*/i;

// "Data Engineer, Stripe · Lisbon" and "Boston General Hospital, Staff Nurse": which part is the title, and which the employer.
// When that isn't clear there's no employer here, and the form's question is asked instead.
function jobLine(heading) {
  const { title, detail } = headingParts(heading), place = part => !!knownPlace(part) || part.split(/,\s*/).every(piece => knownPlace(piece) || /^[A-Z]{2}$/.test(piece)) || /^(?:remote|hybrid)\b/i.test(part);
  const named = [title, ...detail.split(" · ")].map(part => part.trim()).filter(Boolean).filter((part, i) => !i || !place(part));
  const parts = named.length > 1 ? named : (named[0] || "").split(/,\s+/).filter((part, i) => !i || !place(part)), doing = parts.filter(hasRole);
  if (parts.length === 1) return doing.length ? { title:parts[0], employer:"" } : { title:"", employer:"" };
  if (hasRole(parts[0]) && (doing.length === 1 || named.length > 1)) return { title:parts[0], employer:named.length > 1 || parts.length === 2 ? parts[1].split(/,\s+/).filter((part, i) => !i || !place(part)).join(", ") : "" };
  return doing.length === 1 && parts[1] === doing[0] ? { title:parts[1], employer:parts[0] } : { title:"", employer:"" };
}

// What the profile says, in the pieces a form asks for.
export function factsOf(profile) {
  const words = (profile.full_name || "").trim().split(/\s+/).filter(Boolean), swapped = /,/.test(profile.full_name || "");
  const [first, ...rest] = swapped ? (([last, given]) => [given?.trim(), last.trim()])(profile.full_name.split(",")) : words;
  const place = readPlaces(profile.region || "").places.find(found => found.city || found.area || found.country) || {}, country = place.country ? placeName({ country:place.country }) : "";
  const jobs = readEntries(profile.experience, "experience").filter(({ heading }) => heading).map(({ heading }) => ({ heading, ...jobLine(heading), span:readRange(heading) }));
  const now = jobs.find(job => job.span?.current) || jobs[0], month = at => ({ month:new Intl.DateTimeFormat("en", { month:"long", timeZone:"UTC" }).format(new Date(Date.UTC(2000, at % 12))), year:String(Math.floor(at / 12)) });
  const study = readEntries(profile.education, "education").find(({ heading }) => heading), taught = study && headingParts(study.heading), parts = taught ? [taught.title, ...taught.detail.split(" · ")].flatMap(part => part.split(/,\s+(?=\p{Lu})/u)).filter(Boolean) : [];
  const school = parts.find(part => schools.test(part)) || "", course = parts.find((part, i) => part !== school && !(i && stateCode.test(part)) && (degreeWords.test(part) || degrees.some(([, words]) => words.test(part)))) || "", years = (study?.heading.match(/\b(?:19|20)\d{2}\b/g) || []).sort();
  const worked = personOf(profile).years, link = secure(profile.portfolio);
  return { first:first || "", plainName:!swapped && words.length === 2, last:rest.join(" "), email:profile.email || "", phone:profile.phone || "", country, city:place.city || "", state:states.get(place.state) || "",
    town:place.city ? place.city + ", " + (place.state || country) : "", linkedin:/^https:\/\/(?:\w+\.)?linkedin\.com\//.test(link) ? link : "", github:/^https:\/\/(?:www\.)?github\.com\//.test(link) ? link : "", website:link,
    employer:now?.employer || "", title:now?.title || "", started:now?.span ? month(now.span.from) : null, ended:now?.span && !now.span.current ? month(now.span.to - 1) : null, current:!!now?.span?.current,
    school, degree:degrees.find(([, words]) => words.test(course))?.[0] || "", study:course.replace(degreeWords, "").replace(/\s*\(.*\)$/, "").trim(), finished:years.at(-1) || "", began:years.length > 1 ? years[0] : "", years:worked === null ? "" : String(Math.floor(worked)) };
}

const only = found => found.length === 1 ? found[0] : undefined;
// The choice that says the same thing. Countries go by country, so "USA" finds "United States".
export function optionFor(value, options, country = false) {
  const same = options.filter(option => plain(option) === plain(value));
  if (same.length || !country) return same[0];
  const [code, more] = countriesIn(value);
  return more || !code ? undefined : only(options.filter(option => countriesIn(option).join() === code));
}
const declines = option => /\b(?:prefer not|(?:do not|don't|not) (?:wish|want) to (?:answer|say|disclose|self|specify)|decline|choose not|rather not|not to (?:say|disclose|answer|specify|self)|undisclosed|no answer)\b/i.test(option);
const accepts = option => (/^yes\b/i.test(option) || agreeing(plain(option))) && !/\b(?:not|don't)\b/i.test(option);

// One field's answer, or nothing. `check` marks what we worked out, or what was true of an earlier form.
export function answerFor(field, job, facts, saved) {
  const { id, options, type } = field, group = groupOf(field), key = keyOf(field, job), own = saved[key]?.value;
  const give = (value, check = false) => value && (!options.length || options.includes(value)) ? { value, check } : undefined;
  const choose = (value, check, country) => options.length ? give(optionFor(value, options, country), check) : give(value, check);
  const page = { email:[facts.email], phone:[facts.phone], country:[facts.country], "candidate-location":[facts.city && [facts.city, facts.state, facts.country].filter(Boolean).join(", ")], first_name:[facts.first, !facts.plainName], last_name:[facts.last, !facts.plainName],
    "school--0":[facts.school, true], "degree--0":[facts.degree, true], "discipline--0":[facts.study, true], "start-year--0":[facts.began, true], "end-year--0":[facts.finished, true],
    "company-name-0":[facts.employer, true], "title-0":[facts.title, true], "start-date-month-0":[facts.started?.month, true], "start-date-year-0":[facts.started?.year, true], "current-role-0_1":[facts.current && "yes", true], "end-date-month-0":[facts.ended?.month, true], "end-date-year-0":[facts.ended?.year, true] };
  // Their own words come first, wherever a form has asked before.
  if (own !== undefined) {
    const fits = Array.isArray(own) ? own.every(value => options.includes(value)) && type === "many" && own : choose(own, false)?.value;
    if (fits) return { value:type === "many" && !Array.isArray(fits) ? [fits] : fits, check:!["first_name", "last_name", "city", "preferred_name", "linkedin", "github", "website"].includes(key) && group !== "personal" };
  }
  if (page[id]) return give(...page[id]);
  if (group === "personal") {
    const quiet = saved["allow:personal"]?.value === "decline" && options.find(declines);
    return quiet ? { value:type === "many" ? [quiet] : quiet, check:false } : undefined;
  }
  if (group === "notice") return saved["allow:notices"]?.value === "yes" && options.some(accepts) ? { value:type === "many" ? [options.find(accepts)] : options.find(accepts), check:true } : undefined;
  if (["permit", "agreement", "credential", "acknowledge", "file"].includes(group)) return;
  const rule = ruleOf(field)?.[0];
  if (rule === "heard") {
    // They found it here. A list rarely has our name, so it's a job board, or else "Other".
    if (!options.length) return give("JustHireMe");
    const from = [/^justhireme\b/i, /^(?:(?:other|online|external)[\s:–-]+)?job (?:board|site|website)s?(?: ?\(.*\)| website)?$/i, /^other(?:\W*$|\W+(?:please|specify|source|not listed|if)\b)/i].map(words => options.find(option => words.test(option))).find(Boolean);
    return from && { value:type === "many" ? [from] : from, check:true };
  }
  // Someone between jobs has no current employer. The last one is asked about in other words.
  if (["employer", "job_title"].includes(rule) && !facts.current && !/\b(?:recent|previous|last)\b/i.test(field.label)) return;
  if (rule) return choose({ preferred_name:facts.first, preferred_last:facts.last, linkedin:facts.linkedin, github:facts.github, website:facts.website, country:facts.country, state:facts.state, town:/^(?:your )?(?:current )?city$/.test(plain(field.label)) ? facts.city : facts.town, employer:facts.employer, job_title:facts.title, school:facts.school, study:facts.study }[rule], !["linkedin", "github"].includes(rule) && !(rule === "website" && !facts.linkedin && !facts.github), rule === "country");
  if (type === "one" && options.map(plain).sort().join() === "no,yes" && /^are you (?:currently |presently )?(?:located|based|living|residing) in (?:the )?[\w. ]+$/i.test(plain(field.label)) && facts.country) {
    const [named, more] = countriesIn(field.label), [home] = countriesIn(facts.country), where = plain(field.label).split(/ in (?:the )?/).at(-1);
    // "In the US" is a country. "In Austin, US" isn't one we can settle.
    return named && !more && home && (["us", "usa", "uk", "u.s", "u.s.a"].includes(where) || codes.get(where) === named) ? give(options.find(option => plain(option) === (named === home ? "yes" : "no")), true) : undefined;
  }
}

// Some employers ask people not to use AI in an application, or have a policy about it. Then nothing is drafted.
export const ownWords = (fields, posting) => [ ...fields, { label:textOf(posting?.content), note:"" } ].some(({ label, note }) => /\bAI polic(?:y|ies) (?:for|on) (?:candidates?|applicants?|applications?)\b/i.test(label) || /\b(?:do not|don't|not to|refrain from|without)\b[^.]{0,60}\b(?:AI|ChatGPT|artificial intelligence)\b/i.test(label + " " + note) && !/^AI policy for interview/i.test(label) ||
  /\b(?:AI|ChatGPT|artificial intelligence)(?:[- ](?:generated|written|assisted))?\b[^.]{0,55}\b(?:not (?:permitted|allowed)|prohibited|forbidden|will disqualify)\b/i.test(label + " " + note));

// The whole form: what's answered, and who settles the rest. "ask" is asked in the employer's words, and "form" is left for the person on the form itself.
export function planForm(posting, job, profile, saved = {}) {
  const facts = factsOf(profile), fields = readForm(posting), own = ownWords(fields, posting);
  return fields.map(field => {
    const group = groupOf(field), key = keyOf(field, job), answer = answerFor(field, job, facts, saved);
    const settle = field.group === "employment" && facts.current && /^end/.test(field.id) ? "skip" : answer ? "done" : group === "personal" ? !saved["allow:personal"] && field.options.some(declines) ? "personal" : field.required ? "form" : "skip" :
      !field.required ? "skip" : group === "notice" ? saved["allow:notices"] || !field.options.some(accepts) ? "form" : "notice" : ["agreement", "credential", "file", "page"].includes(group) ? "form" : "ask";
    const question = field.label + " " + field.note;
    const draft = settle === "ask" && !group && !own && !ruleOf(field) &&
      ![pay, theirs, permits, personal, signature, agrees].some(pattern => pattern.test(question)) &&
      (field.type === "long" || provable.test(field.label));
    return { ...field, group, key, answer, settle, draft };
  });
}
