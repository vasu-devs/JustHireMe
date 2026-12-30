import { languagesNeeded, languagesOf } from "./languages.js";
import { experienceRequirement, languageRequirement } from "./requirements.js";
import { placed, reachable } from "./chance.js";
import { commutable } from "./commutes.js";
import { personOf } from "./person.js";
import { knownPlace, placeLabel, placeName, readPlaces, regionCovers, sameName } from "./places.js";
import { level } from "./kinds.js";
export { experienceMinimum } from "./requirements.js";
export { level } from "./kinds.js";

// Preferences describe the work someone wants. They are never inferred from a
// person's name, age, school, citizenship or the address of a previous employer.
const flat = text => String(text || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const preferences = region => region?.trim() ? readPlaces(region).places : [];
const covers = (region, place) => region === place.region || place.country && regionCovers(region, place.country);

// Is this place what the person asked for? A state is only known by its name.
function samePlace(place, wanted, text) {
  if (wanted.region) return covers(wanted.region, place);
  if (wanted.country && place.country && wanted.country !== place.country) return false;
  if (wanted.city) return sameName(place.city, wanted.city) || !place.country && !!place.city && flat(place.city).includes(flat(wanted.city));
  if (wanted.area) return !!wanted.state && wanted.state === place.state || sameName(place.area, wanted.area) || (" " + flat(text) + " ").includes(" " + flat(wanted.area) + " ");
  return !!wanted.country && place.country === wanted.country;
}

export function locationMatcher(region) {
  if (!region?.trim()) return () => true;
  const wanted = preferences(region), typed = flat(region), seen = new Map();
  const known = wanted.some(place => place.country || place.region);
  return location => {
    if (!seen.has(location)) {
      const { places } = readPlaces(location);
      seen.set(location, places.some(place => wanted.some(want => samePlace(place, want, location) ||
        // Someone searching a whole country can also take "Remote, APAC".
        want.country && !want.city && !want.area && place.region && regionCovers(place.region, want.country))) ||
        !known && flat(location).includes(typed));
    }
    return seen.get(location);
  };
}

export function locationMatches(location, region) {
  return locationMatcher(region)(location);
}

export function remoteLocationMatcher(region) {
  const wanted = preferences(region);
  return job => compareLocation(job, wanted).kind;
}

// The board can keep a visible eligibility check for a plausible location.
// A location named only in a description or an unrelated city cannot qualify.
export function searchLocationMatcher(region, remote = false) {
  const wanted = preferences(region), listed = locationMatcher(region);
  const known = wanted.some(place => place.country || place.region);
  return job => {
    if (!remote && !listed(job.location) || remote && !isRemote(job)) return "";
    if (!isRemote(job)) return "local";
    const { kind } = compareLocation(job, wanted);
    if (["local", "remote", "global"].includes(kind) || kind === "check" && known) return kind;
    return "";
  };
}

const residence = /\b(?:must (?:currently )?(?:reside|live|be (?:based|located)) in|remote (?:within|only in|in)|anywhere in|only open to (?:candidates|applicants) (?:based |located )?in|open (?:only|exclusively) to (?:candidates|applicants) (?:based |located )?in|(?:candidates|applicants) (?:based |located )?only in)[ \t]+(?:the[ \t]+)?/gi;
const residents = /(?:^|[.;:\n][ \t]*|\b(?:open to|for)[ \t]+)([^.;:\n]+?)\s+residents?\s+only\b/gim;
const titleAreas = /[(\[]([^()[\]]+)[)\]](?:\s*[-–—|]\s*(?:fully )?remote)?\s*$/i;
const countryWords = [4, 3, 2, 1].map(count => new RegExp("^[\\p{L}.]+(?:[ \\t]+[\\p{L}.]+){" + (count - 1) + "}", "u"));
const countryJoin = /^[ \t]*(?:,[ \t]*(?:\b(?:and|or)\b)?|[&/]|and\b|or\b)[ \t]*(?:the[ \t]+)?/i;

function startsCountry(text, another) {
  for (const words of countryWords) {
    const name = words.exec(text)?.[0];
    if (!name || another && name.length < 4 && name !== name.toUpperCase()) continue;
    const place = knownPlace(name) || knownPlace(name.replace(/\.$/, ""));
    if (place?.country && !place.city && !place.area) return { country:place.country, length:name.length };
  }
}

function countriesIn(text, complete = false) {
  text = text.trim().replace(/^(?:either[ \t]+)?(?:the[ \t]+)?/i, "");
  const lead = startsCountry(text);
  if (!lead) return;
  const countries = [lead.country];
  let tail = text.slice(lead.length);
  for (let join; (join = countryJoin.exec(tail));) {
    tail = tail.slice(join[0].length);
    const next = startsCountry(tail, !complete);
    if (!next) {
      if (complete || /\bor\b|[&/]/i.test(join[0]) || /^(?:elsewhere|(?:any )?other (?:places?|countr(?:y|ies)))\b/i.test(tail) || knownPlace(tail.split(/[.,; \t]/)[0])?.region) return;
      break;
    }
    countries.push(next.country);
    tail = tail.slice(next.length);
  }
  if (complete && tail.trim()) return;
  return [...new Set(countries)].join("; ");
}

function restrictedTitle(title) {
  const aside = titleAreas.exec(title)?.[1];
  const suffix = aside ?? title.split(/\s+[-–—|:]\s*/).at(-1);
  const named = /^(.*?)[ \t]+only[ \t]*$/i.exec(suffix)?.[1];
  return named && countriesIn(named.replace(/^(?:fully )?remote(?:[ ,:-]+(?:in|from|within)\b)?[ ,:-]+/i, ""), true);
}

// "Remote" on the board can still mean "US only" in the actual posting. Only
// act on an explicit residence restriction, never on nationality.
function restriction(text, title = false) {
  const inTitle = title && restrictedTitle(text);
  if (inTitle) return inTitle;
  for (const [, names] of text.matchAll(residents)) {
    const allowed = countriesIn(names, true);
    if (allowed) return allowed;
  }
  for (const phrase of text.matchAll(residence)) {
    const allowed = countriesIn(text.slice(phrase.index + phrase[0].length));
    if (allowed) return allowed;
  }
}

const partialRemote = /\b(?:(?:not(?: fully)?|non|no(?: longer)?|partially|sometimes|occasional(?:ly)?|some)[ -]+remote|remote (?:sensing|support|access|control|interviews?|training|only after|is not available)|(?:\d+|one|two|three|four|five)[ -]+days?\s+(?:of (?:working )?)?remote|remote\s+(?:\d+|one|two|three|four|five)[ -]+days?|(?:[1-9]?\d)\s*%\s*remote|on[- ]?site|in[- ]office|hybrid(?![ -](?:cloud|infrastructure|architecture|electric|vehicles?)\b))\b/i;
const remoteTitle = /^(?:fully |100% )?remote\b|(?:[[(,:|–—-]\s*|\b(?:in|is)\s+)(?:fully |100% )?remote(?=\s*(?:$|[\])[,:(|–—-]|(?:from|in|within)\b))|\s(?:fully |100% )?remote\s*$/i;
export function isRemote(job) {
  if (job.workplace === "Remote") return true;
  if (job.workplace && job.workplace !== "Not listed" || partialRemote.test(job.title) || partialRemote.test(job.location)) return false;
  return readPlaces(job.location).mode === "Remote" || remoteTitle.test(job.title);
}

const managesInterns = /\bintern(?:ship)?s?\s+(?:(?:program(?:me)?|recruitment)\s+)?(?:manager|coordinator|supervisor|mentor|lead|recruiter|director)\b|\b(?:manager|director|lead|coordinator|head|recruiter|supervisor)\b[^.,(/–—-]{0,30}\b(?:of|for) (?:the )?intern(?:ship)?s?\b/i;
export function isInternship(job) {
  if (job.commitment === "Internship") return true;
  const title = (job.title || "").replaceAll("_", " ");
  return level(title) === "intern" && !managesInterns.test(title);
}
const scopeRead = new WeakMap();
export function remoteCountryScope(job, read = true) {
  if (!isRemote(job)) return;
  if (job.onlyCountries) return job.onlyCountries;
  const title = job.title || "", detail = job.description;
  const saved = scopeRead.get(job);
  if (saved?.title === title && saved.detail === detail && saved.only === job.only) return read ? saved.scope : saved.compact;
  const compact = restriction(title, true) || job.only || null;
  const scope = compact || (detail && restriction(detail)) || null;
  scopeRead.set(job, { title, detail, only:job.only, scope, compact });
  return read ? scope : compact;
}

// Keep the single-country field readable by older lists and matchers.
export function remoteOnly(job) {
  const scope = remoteCountryScope(job);
  return scope?.includes("; ") ? null : scope;
}

const indiaRestriction = /\b(?:based in|remote (?:within|in)|reside in|located in)\s+India\s*\(([^)\n]{2,180})\)/gi;
const mandatoryResidence = /\bmust (?:currently )?(?:reside|live|be (?:based|located))[ \t]+(?:only[ \t]+)?in[ \t]*/gi;
const areaListHeading = /^(?:one of (?:the )?)?(?:(?:the )?following|these) (?:cities|states|regions|areas|locations)[ \t]*:/i;
const areaBullet = /^(?:[-*•▪●]|\d+[.)])[ \t]+(.+)$/;
export const cities = {
  Bengaluru:"Karnataka", Kochi:"Kerala", Chennai:"Tamil Nadu", Hyderabad:"Telangana",
  Mumbai:"Maharashtra", Pune:"Maharashtra", Delhi:"Delhi", Gurugram:"Haryana",
  Noida:"Uttar Pradesh", Kolkata:"West Bengal", Ahmedabad:"Gujarat", Nagpur:"Maharashtra",
  Nashik:"Maharashtra", Mysuru:"Karnataka", Mangaluru:"Karnataka", Coimbatore:"Tamil Nadu",
  Thiruvananthapuram:"Kerala", Vadodara:"Gujarat", Surat:"Gujarat",
};

function indiaAreaNames(list) {
  const places = list.trim().replace(/^(?:only (?:in )?|either )|[.!]+$/gi, "").replace(/\s+only$/i, "").replace(/,\s*India$/i, "")
    .split(/\s*(?:[,;&/]|\b(?:and|or)\b)\s*/i).filter(Boolean).map(name => knownPlace(name));
  if (places.length && places.every(place => place?.country === "in" && (place.city || place.area))) return places.map(place => place.city || place.area);
}

function residenceAreas(text) {
  for (const match of text.matchAll(mandatoryResidence)) {
    const before = text.slice(Math.max(0, match.index - 100), match.index).split(/[.;:\n]/).at(-1).trim();
    if (before && !/\b(?:job|role|position|opportunity|you|candidates?|applicants?)\b/i.test(before)) continue;
    let rest = text.slice(match.index + match[0].length).trimStart();
    const heading = areaListHeading.exec(rest);
    if (heading) rest = rest.slice(heading[0].length).trimStart();
    if (heading && areaBullet.test(rest.split(/\r?\n/, 1)[0])) {
      const areas = [];
      for (const line of rest.split(/\r?\n/)) {
        if (!line.trim()) continue;
        const item = areaBullet.exec(line.trim())?.[1];
        if (!item) break;
        // A state before a colon is a heading. Its cities are the places on the list.
        const names = indiaAreaNames(item.split(":").at(-1));
        if (!names) { areas.length = 0; break; }
        areas.push(...names);
      }
      if (areas.length) return areas;
      continue;
    }
    const line = rest.split(/[.!?;\n]|\s+only(?=$|[,\s])|,\s+with\b|\s+and\s+(?:must|be able to)\b/i, 1)[0];
    const areas = indiaAreaNames(line);
    if (areas) return areas;
  }
}

// Only a residence requirement made entirely of recognised Indian places establishes this restriction.
const indiaAreasRead = new WeakMap();
export function indiaWorkAreas(job) {
  if (job.indiaAreas) return job.indiaAreas;
  if (!job.description || !isRemote(job)) return;
  const saved = indiaAreasRead.get(job);
  if (saved?.description === job.description) return saved.areas;
  let names = residenceAreas(job.description);
  for (const match of /\bIndia\s*\(/i.test(job.description) ? job.description.matchAll(indiaRestriction) : []) {
    if (names) break;
    const [words, list] = match;
    const before = job.description.slice(Math.max(0, match.index - 100), match.index).split(/[.;\n]/).at(-1).trim();
    if (before && !/\b(?:job|role|position|opportunity|location|must|you|candidates?|applicants?)\b/i.test(before) &&
      !/^remote\b|^reside\b/i.test(words) && !/^only\b/i.test(list.trim())) continue;
    names = indiaAreaNames(list);
  }
  const areas = names && [...new Set(names)].join("; ");
  indiaAreasRead.set(job, { description:job.description, areas });
  return areas;
}

function indiaLocation(areas, wanted) {
  const allowed = areas.split("; ");
  const within = wanted.some(place => place.region ? regionCovers(place.region, "in") : place.country === "in" &&
    (allowed.some(name => sameName(name, place.city || place.area) || sameName(name, cities[place.city]) ||
      place.area && sameName(cities[name], place.area)) || !place.city && !place.area));
  if (within) return { kind:"remote" };
  const restrictsStates = allowed.some(name => knownPlace(name)?.area);
  if (wanted.some(place => !place.country && !place.region || restrictsStates && place.country === "in" && place.city && !cities[place.city]))
    return { kind:"check", areas };
  return { kind:"restricted", country:"in", areas };
}

// "Remote, APAC" titled "Engineer (Japan, Singapore)" is open in those two countries, not in all of Asia.
function listedAt(job) {
  const listed = job.location === "Not listed" ? "" : job.location || "";
  const named = titleAreas.exec(job.title || "")?.[1]?.trim()
    .replace(/^(?:fully )?remote\s*[,/]\s*|(?:[,/]\s*|\s+)(?:fully )?remote$|\s+only$/gi, "");
  const only = named && countriesIn(named, true);
  return only && readPlaces(listed).places.every(place => place.region) ? countryLabels(only) : listed;
}

const countryLabels = countries => countries.split("; ").map(country => placeName({ country })).join("; ");

// The worker can already derive a scope from the title and compact list.
export function newRemoteCountryScope(job) {
  const scope = remoteCountryScope(job);
  if (!scope) return;
  const compact = remoteCountryScope(job, false) || job.facts?.[6];
  if (scope === compact) return;
  const allowed = scope.split("; ");
  if (compact) {
    const existing = compact.split("; ");
    return existing.length === allowed.length && existing.every(country => allowed.includes(country)) ? undefined : scope;
  }
  const { places } = readPlaces(listedAt(job));
  if (!places.length || places.some(place => !allowed.includes(place.country))) return scope;
}
export function remoteWorkPlace(job) {
  if (!isRemote(job)) return;
  const areas = indiaWorkAreas(job), location = listedAt(job), countries = remoteCountryScope(job);
  if (areas) return areas;
  if (countries && readPlaces(location).places.every(place => place.region)) return countryLabels(countries);
  if (location && location !== job.location) return location;
}

// A remote job can still name a territory in its title without saying where the person has to live.
const territory = /[-–—(,]\s*([A-Z][\w.' ]+, (?:A[LKZR]|C[AOT]|D[CE]|FL|GA|HI|I[DLNA]|K[SY]|LA|M[EDAINSOT]|N[EVHJMYCD]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[TA]|W[AVIY]))\b/;

// local: where they asked. remote: open to their country. global: open to all.
// check: may be open to them. different: another city. unclear: a place we can't read. abroad: another country.
function compareLocation(job, wanted, limit) {
  if (!wanted.length) return { kind:"unknown" };
  const remote = isRemote(job), listed = remote ? listedAt(job) : job.location, { places } = readPlaces(listed);
  const placed = wanted.every(want => want.country || want.region);
  const home = place => wanted.some(want => want.region ? covers(want.region, place) : want.country && want.country === place.country);
  const countries = remote && (remoteCountryScope(job) || limit);
  const allowed = countries && countries.split("; ");
  const eligible = allowed && allowed.some(country => home({ country }));
  const openHere = kind => {
    const town = remote && (allowed || places.some(place => place.region || place.country && !place.city && !place.area)) && territory.exec(job.title)?.[1];
    return town && compareLocation({ location:town }, wanted).kind !== "local" ? { kind:"check", town } : { kind };
  };
  if (remote) {
    if (allowed && placed && !eligible) return { kind:"restricted", countries:allowed };
    const areas = indiaWorkAreas(job);
    if (areas) return indiaLocation(areas, wanted);
  }
  if (!places.length) return eligible ? openHere("remote") : { kind:"unknown" };
  if (places.some(place => wanted.some(want => samePlace(place, want, listed)))) return openHere("local");
  if (places.some(place => wanted.some(want => commutable(place, want)))) return openHere("local");
  const open = place => place.region && wanted.some(want => want.region ? want.region === place.region : want.country && regionCovers(place.region, want.country));
  if (places.some(place => place.region === "global")) return remote ? openHere(allowed ? "remote" : "global") : { kind:"check" };
  // Another town in the same state may be a short drive away.
  if (places.some(place => place.state && wanted.some(want => want.city && want.state === place.state))) return { kind:"check" };
  if (remote && places.some(place => home(place) && !place.city && !place.area || open(place))) return openHere("remote");
  if (places.some(place => home(place) || open(place))) return { kind:remote || places.some(open) ? "check" : "different" };
  if (!placed) return { kind:remote || places.some(place => place.region) ? "check" : "different" };
  // "NYC-Privy" names no place anyone can look up, so nothing rules it out.
  if (places.some(place => !place.country && !place.region)) return { kind:"unclear" };
  return { kind:"abroad" };
}

const levelWords = /\b(?:internships?|interns?|jr|sr|junior|senior|staff|principal|lead|director|head|graduate|entry level|new grad|trainee|apprentice|fresher|remote|hybrid|on site|full time|part time|contract|level|the|of|and|for|with|in|to|ii|iii|iv)\b/g;
export function roleTerms(title) {
  const text = title.toLowerCase().replace(/[-_/–—]+/g," ")
    .replace(/\b(front|back)\s*end\b/g, "$1end")
    .replace(/\bfull\s*stack\b/g, "fullstack")
    .replace(/\b(sde|swe|software development engineer)\b/g,"software engineer")
    .replace(/\bdeveloper relations\b|\bdeveloper advocat(?:e|es|y)\b|\bdevrel\b/g,"devrel")
    .replace(/\b(?:developers?|engineers?|engineering)\b/g,"engineer")
    .replace(/\b(?:talent acquisition|recruit(?:ers?|ing|ment)?)\b/g,"recruiting")
    .replace(/\b(?:user experience|ux)\b/g,"ux")
    .replace(/\buser interface\b/g,"ui")
    .replace(/\bdesigners?\b/g,"design")
    .replace(/\baccountants?\b/g,"accounting")
    .replace(/\bwriters?\b/g,"writing")
    .replace(/\b(?:management|managers?)\b/g,"manager")
    .replace(/\bmachine learning\b/g,"ml")
    .replace(/\b(?:site reliability engineer|sre)\b/g,"reliability engineer")
    .replace(/\b(?:search engine optimi[sz]ation)\b/g,"seo")
    .replace(/\b(?:human resources|hr)\b/g,"hr")
    .replace(levelWords, " ");
  return new Set(text.match(/[\p{L}][\p{L}\p{N}+#]*/gu)?.filter(w => w.length > 1) || []);
}

// What a posting says regardless of who reads it. Ranking works it out once. Without its text, the title still says a lot.
export function postingFacts(job, read = true) {
  const named = read ? experienceRequirement(job.title + "\n" + (job.description || "")) : null;
  const requirement = Number.isFinite(job.years) && (!named || job.years > named.minimum) ? { minimum:job.years } : named;
  if (requirement?.line) requirement.either = /\bor\b.+\d+\+?\s*(?:years?|yrs?)\b/i.test(requirement.line);
  return { requirement, limit:read ? remoteOnly(job) || null : null, languages:read ? languageRequirement(job) : languagesNeeded(job.title),
    standing:placed(read ? job : { ...job, description:"" }, requirement?.minimum ?? null) };
}

export function searchIntent(profile, now) {
  const places = preferences(profile.region);
  return { person:{ ...personOf(profile, now), moves:profile.move === "yes" }, terms:roleTerms(profile.goal || ""), places, languages:languagesOf(profile, places), workplace:profile.workplace, move:profile.move };
}

// Where the job is, which rung it stands on, and what about it someone should know before they apply.
// `blocked` means they can't take it as things are, whatever they have done.
export function compareIntent(intent, job, facts = postingFacts(job)) {
  const { person } = intent, { requirement, standing } = facts, concerns = [];
  let { kind:where, countries, town, areas } = compareLocation(job, intent.places, facts.limit);
  if (where === "restricted") concerns.push("Remote work restricted to " + (areas || countries.map(country => placeName({ country }).replace("United States", "US").replace("United Kingdom", "UK")).join(" or ")));
  else if (where === "check" && (town || areas)) concerns.push("Check remote eligibility for " + (town || areas));
  else if (["different","check","unclear","abroad"].includes(where)) concerns.push("Location listed as " + (placeLabel(listedAt(job)) || job.location));
  const workplace = intent.workplace && intent.workplace === job.workplace, elsewhere = Boolean(intent.workplace && !workplace && job.workplace && job.workplace !== "Not listed");
  if (elsewhere) concerns.push("Workplace is " + job.workplace.toLowerCase());
  const foreign = facts.languages.find(any => !any.some(language => intent.languages.has(language)));
  if (foreign) concerns.push("Posting asks for " + foreign.slice(0, 3).join(" or "));
  // Years are counted from dates, so a month or two either way says nothing.
  const { minimum, rung } = standing, short = minimum !== null && person.years !== null && minimum - person.years >= 0.5, fits = reachable(person, standing);
  if (short) concerns.push("Posting mentions " + minimum + (minimum === 1 ? " year" : " years") + " of experience");
  if (person.wantsIntern && !isInternship(job)) concerns.push(rung > 1.2 ? "Not listed as an internship" : "An entry-level job, not an internship");
  else if (person.stage !== null && fits < 0.5) {
    if (rung === 0) concerns.push("This is an internship");
    else if (rung < person.stage) concerns.push("This is an early-career opening");
    else if (!short) concerns.push("Check the seniority of this position");
  }
  const title = roleTerms(job.title), blocked = ["restricted","abroad"].includes(where) || Boolean(foreign) || elsewhere;
  // Another city is a move. Only someone who says they'd make one is shown it as a job like any other.
  if (where === "different" && intent.move) where = intent.move === "yes" ? "moving" : "settled";
  return { where:intent.places.length ? where : "anywhere", local:where === "local" || where === "remote", workplace:!!workplace, blocked, concerns, requirement,
    shared:[...intent.terms].filter(term => title.has(term)), check:concerns.length > 0 || Boolean(job.stale) || Boolean(intent.places.length && where === "unknown") || Boolean(intent.workplace && !workplace),
    yearsUnknown:!!requirement && person.years === null };
}
