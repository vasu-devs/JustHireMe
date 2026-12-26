import { languagesNeeded, languagesOf } from "./languages.js";
import { experienceRequirement, languageRequirement } from "./requirements.js";
import { placed, reachable } from "./chance.js";
import { commutable } from "./commutes.js";
import { personOf } from "./person.js";
import { placeLabel, placeName, readPlaces, regionCovers, sameName } from "./places.js";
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

const nation = "(united states(?: of america)?|u\\.?s\\.?a?|united kingdom|uk|india|canada|australia|germany|france|singapore|ireland|spain|netherlands|poland|brazil|mexico|japan|israel)\\b";
const residence = new RegExp("\\b(?:must (?:currently )?(?:reside|live|be (?:based|located)) in|remote (?:within|only in|in)|anywhere in|only open to (?:candidates|applicants) (?:based |located )?in|open (?:only|exclusively) to (?:candidates|applicants) (?:based |located )?in|(?:candidates|applicants) (?:based |located )?only in) (?:the )?" + nation, "i");
const residents = new RegExp("\\b" + nation + "\\s+residents? only\\b", "i");

// "Remote" on the board can still mean "US only" in the actual posting. Only
// act on an explicit residence restriction, never on nationality.
function restriction(description) {
  const only = description.match(residents);
  if (only && !/(?:\bor|\band|,|\/)\s*$/i.test(description.slice(0, only.index))) return readPlaces(only[1]).places[0]?.country;
  const lives = description.match(residence);
  if (lives && !/^\s*(?:,|\/|or\b|and\b)/i.test(description.slice(lives.index + lives[0].length))) return readPlaces(lives[1]).places[0]?.country;
}

const isRemote = (job, mode = readPlaces(job.location).mode) => job.workplace === "Remote" || !job.workplace && mode === "Remote";
// The one country a remote job takes people from, null when it doesn't say, and nothing for other jobs. The collector
// has read it already, so the page knows before the posting arrives.
export const remoteOnly = job => !isRemote(job) ? undefined : job.only !== undefined ? job.only : restriction(job.title + "\n" + (job.description || "")) || null;

// "Remote, APAC" titled "Engineer (Japan, Singapore)" is open in those two countries, not in all of Asia.
function listedAt(job) {
  const listed = job.location === "Not listed" ? "" : job.location || "", named = /\(([^()]+)\)\s*$/.exec(job.title || "")?.[1].split(/\s*(?:[,/&]|\band\b|\bor\b)\s*/);
  const only = named?.map(name => readPlaces(name).places).every(at => at.length === 1 && at[0].country && !at[0].city && !at[0].area);
  return only && readPlaces(listed).places.every(place => place.region) ? named.join("; ") : listed;
}

// local: where they asked. remote: open to their country. global: open to all.
// check: may be open to them. different: another city. unclear: a place we can't read. abroad: another country.
function compareLocation(job, wanted, limit) {
  if (!wanted.length) return { kind:"unknown" };
  const listed = listedAt(job), { places } = readPlaces(listed), remote = isRemote(job);
  const placed = wanted.every(want => want.country || want.region);
  const home = place => wanted.some(want => want.region ? covers(want.region, place) : want.country && want.country === place.country);
  if (remote) {
    const country = limit === undefined ? remoteOnly(job) : limit;
    if (country && placed && !home({ country })) return { kind:"restricted", country };
  }
  if (!places.length) return { kind:"unknown" };
  if (places.some(place => wanted.some(want => samePlace(place, want, listed)))) return { kind:"local" };
  if (places.some(place => wanted.some(want => commutable(place, want)))) return { kind:"local" };
  const open = place => place.region && wanted.some(want => want.region ? want.region === place.region : want.country && regionCovers(place.region, want.country));
  if (places.some(place => place.region === "global")) return { kind:remote ? "global" : "check" };
  // Another town in the same state may be a short drive away.
  if (places.some(place => place.state && wanted.some(want => want.city && want.state === place.state))) return { kind:"check" };
  if (remote && places.some(place => home(place) && !place.city && !place.area || open(place))) return { kind:"remote" };
  if (places.some(place => home(place) || open(place))) return { kind:remote || places.some(open) ? "check" : "different" };
  if (!placed) return { kind:remote || places.some(place => place.region) ? "check" : "different" };
  // "NYC-Privy" names no place anyone can look up, so nothing rules it out.
  if (places.some(place => !place.country && !place.region)) return { kind:"unclear" };
  return { kind:"abroad" };
}

const levelWords = /\b(?:internships?|interns?|jr|sr|junior|senior|staff|principal|lead|director|head|graduate|entry level|new grad|trainee|apprentice|fresher|remote|hybrid|on site|full time|part time|contract|level|the|of|and|for|with|in|to|ii|iii|iv)\b/g;
function roleTerms(title) {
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
  const requirement = read ? experienceRequirement(job.title + "\n" + (job.description || "")) : null;
  if (requirement) requirement.either = /\bor\b.+\d+\+?\s*(?:years?|yrs?)\b/i.test(requirement.line);
  return { requirement, limit:read ? remoteOnly(job) || null : null, languages:read ? languageRequirement(job) : languagesNeeded(job.title),
    standing:placed(read ? job : { ...job, description:"" }, requirement?.minimum ?? null) };
}

export function searchIntent(profile, now) {
  const places = preferences(profile.region);
  return { person:{ ...personOf(profile, now), moves:profile.move === "yes" }, terms:roleTerms(profile.goal || ""), places, languages:languagesOf(profile, places), workplace:profile.workplace, move:profile.move };
}

// A remote job can still be one city's: "Account Executive - Dallas, TX".
const territory = /[-–—(,]\s*([A-Z][\w.' ]+, (?:A[LKZR]|C[AOT]|D[CE]|FL|GA|HI|I[DLNA]|K[SY]|LA|M[EDAINSOT]|N[EVHJMYCD]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[TA]|W[AVIY]))\b/;

// Where the job is, which rung it stands on, and what about it someone should know before they apply.
// `blocked` means they can't take it as things are, whatever they have done.
export function compareIntent(intent, job, facts = postingFacts(job)) {
  const { person } = intent, { requirement, standing } = facts, concerns = [];
  let { kind:where, country } = compareLocation(job, intent.places, facts.limit);
  const town = (where === "remote" || where === "global") && territory.exec(job.title)?.[1];
  if (town && compareLocation({ location:town }, intent.places, null).kind !== "local") where = "check";
  if (where === "restricted") concerns.push("Remote work restricted to " + placeName({ country }).replace("United States", "US").replace("United Kingdom", "UK"));
  else if (["different","check","unclear","abroad"].includes(where)) concerns.push("Location listed as " + (placeLabel(listedAt(job)) || job.location));
  const workplace = intent.workplace && intent.workplace === job.workplace, elsewhere = Boolean(intent.workplace && !workplace && job.workplace && job.workplace !== "Not listed");
  if (elsewhere) concerns.push("Workplace is " + job.workplace.toLowerCase());
  const foreign = facts.languages.find(any => !any.some(language => intent.languages.has(language)));
  if (foreign) concerns.push("Posting asks for " + foreign.slice(0, 3).join(" or "));
  // Years are counted from dates, so a month or two either way says nothing.
  const { minimum, rung } = standing, short = minimum !== null && person.years !== null && minimum - person.years >= 0.5, fits = reachable(person, standing);
  if (short) concerns.push("Posting mentions " + minimum + (minimum === 1 ? " year" : " years") + " of experience");
  if (person.wantsIntern && rung > 0) concerns.push(rung > 1.2 ? "Not listed as an internship" : "An entry-level job, not an internship");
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
