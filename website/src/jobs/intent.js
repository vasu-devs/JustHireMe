import { languagesNeeded, languagesOf } from "./languages.js";
import { experienceRequirement, languageRequirement } from "./requirements.js";
import { discipline, occupation } from "./occupation.js";
import { placeLabel, placeName, readPlaces, regionCovers, sameName } from "./places.js";
export { experienceMinimum } from "./requirements.js";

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

// local: where they asked. remote: open to their country. global: open to all.
// check: may be open to them. different: another city. abroad: another country.
function compareLocation(job, wanted, limit) {
  if (!wanted.length) return { kind:"unknown" };
  const { places, mode } = readPlaces(job.location === "Not listed" ? "" : job.location);
  const remote = isRemote(job, mode);
  const placed = wanted.every(want => want.country || want.region);
  const home = place => wanted.some(want => want.region ? covers(want.region, place) : want.country && want.country === place.country);
  if (remote) {
    const country = limit === undefined ? remoteOnly(job) : limit;
    if (country && placed && !home({ country })) return { kind:"restricted", country };
  }
  if (!places.length) return { kind:"unknown" };
  if (places.some(place => wanted.some(want => samePlace(place, want, job.location)))) return { kind:"local" };
  const open = place => place.region && wanted.some(want => want.region ? want.region === place.region : want.country && regionCovers(place.region, want.country));
  if (places.some(place => place.region === "global")) return { kind:remote ? "global" : "check" };
  // Another town in the same state may be a short drive away.
  if (places.some(place => place.state && wanted.some(want => want.city && want.state === place.state))) return { kind:"check" };
  if (remote && places.some(place => home(place) && !place.city && !place.area || open(place))) return { kind:"remote" };
  if (places.some(place => home(place) || open(place))) return { kind:remote || places.some(open) ? "check" : "different" };
  if (!placed || places.some(place => !place.country && !place.region)) return { kind:remote || !placed && places.some(place => place.region) ? "check" : "different" };
  return { kind:"abroad" };
}

const levelWords = /\b(?:internships?|interns?|jr|sr|junior|senior|staff|principal|lead|director|head|graduate|entry level|new grad|trainee|apprentice|fresher|remote|hybrid|on site|full time|part time|contract|level|the|of|and|for|with|in|to|ii|iii|iv)\b/g;
const broad = new Set(["engineer","manager","specialist","associate","coordinator","executive","analyst","software","officer","assistant","consultant","product","data"]);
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

export function level(title, commitment) {
  if (commitment === "Internship" || /\b(interns?|internships?|apprentice)\b/i.test(title)) return "intern";
  if (/\b(?:junior(?! school)|jr|new grad(?:uate)?|entry[- ]level|fresher|trainee|graduate)\b/i.test(title)) return "junior";
  if (/\b(?:director|vp|head of|vice president|chief .+ officer)\b/i.test(title)) return "director";
  if (/\b(?:principal|tech lead)\b/i.test(title) || /(?<!chief of |technical )\bstaff\b(?! accountant| nurse)/i.test(title) &&
    /\b(?:engineer|scientist|designer|researcher|manager|analyst|architect|developer|product|software)\b/i.test(title)) return "staff";
  if (/\b(?:sr|senior(?! (?:care|living|school|services))|lead(?! generation))\b/i.test(title)) return "senior";
  return "";
}

// Could someone in these places take the job, going by its listed location?
export const reachable = (job, places) => !["different","abroad"].includes(compareLocation(job, places, null).kind);

// What a posting says regardless of who reads it. Ranking works it out once.
export const postingFacts = job => ({ requirement:experienceRequirement(job.title + "\n" + job.description), limit:remoteOnly(job) || null, languages:languageRequirement(job) });

export function searchIntent(profile) {
  const years = String(profile.years ?? "").trim(), places = preferences(profile.region);
  return { family: occupation(profile.goal || ""), terms: roleTerms(profile.goal || ""), level: level(profile.goal || ""),
    years: years && Number.isFinite(+years) && +years >= 0 ? +years : null,
    places, languages: languagesOf(profile, places), workplace: profile.workplace };
}

function matchTitle(wanted, title) {
  const shared = [...wanted].filter(t => title.has(t));
  if (!wanted.size) return { role:0, shared };
  const weight = term => broad.has(term) ? 0.55 : 1;
  let total = 0, matched = 0;
  for (const term of wanted) {
    total += weight(term);
    if (title.has(term)) matched += weight(term);
    else if (title.has("fullstack") && ["frontend","backend"].includes(term)) matched += 0.55;
    else if (term === "software" && title.has("engineer") &&
      ["frontend","backend","fullstack","mobile"].some(t=>title.has(t))) matched += weight(term);
  }
  // Sharing a modifier alone ("product" or "data") is weak evidence.
  let role = matched / total;
  if (role < 1 && shared.every(t=>broad.has(t)) && !title.has("fullstack")) role *= 0.5;
  if (wanted.has("analyst") && !title.has("analyst") && !title.has("analytics")) role *= 0.2;
  if (wanted.has("engineer") && !title.has("engineer") && !title.has("software")) role *= 0.35;
  if (wanted.has("design") && title.has("manager") && !wanted.has("manager")) role *= 0.45;
  return { role, shared };
}

export function compareIntent(intent, job, posting, facts = {}) {
  const title = roleTerms(job.title);
  const { role: overlap, shared } = matchTitle(intent.terms, title);
  const family = discipline(intent.family,job.title,posting?.role || job.description);
  const role = family === "same" ? Math.max(overlap,0.78) : family === "other" ? overlap * 0.16 :
    family === "near" ? Math.max(0.42,overlap * 0.7) : overlap;
  const levelWanted = intent.level;
  const postedLevel = level(job.title, job.commitment);
  const requirement = facts.requirement === undefined ? experienceRequirement(job.title + "\n" + job.description) : facts.requirement;
  const minimum = intent.years !== null ? requirement?.minimum ?? null : null;
  const gap = minimum === null ? 0 : minimum - intent.years;
  const concerns = [];
  let factor = 1;
  const { kind:location, country } = compareLocation(job, intent.places, facts.limit);
  const local = location === "local" || location === "remote";
  if (location === "restricted") {
    concerns.push("Remote work restricted to " + placeName({ country }).replace("United States", "US").replace("United Kingdom", "UK"));
    factor *= 0.15;
  } else if (["different","check","abroad"].includes(location)) {
    concerns.push("Location listed as " + (placeLabel(job.location) || job.location));
    factor *= location === "abroad" ? 0.12 : location === "different" ? 0.32 : 0.77;
  }
  const workplace = intent.workplace && intent.workplace === job.workplace;
  if (intent.workplace && !workplace && job.workplace && job.workplace !== "Not listed") {
    concerns.push("Workplace is " + job.workplace.toLowerCase());
    factor *= 0.52;
  }
  // Before a posting is read, its title still says "Swedish Speaking".
  const languages = facts.languages || (facts.requirement === undefined ? languageRequirement(job) : languagesNeeded(job.title));
  const foreign = languages.find(any => !any.some(language => intent.languages.has(language)));
  if (foreign) {
    concerns.push("Posting asks for " + foreign.slice(0, 3).join(" or "));
    factor *= 0.25;
  }
  // An internship is no match for someone with a career behind them.
  const tooEarly = postedLevel === "intern" && levelWanted !== "intern" && (levelWanted && levelWanted !== "junior" || intent.years >= 2);
  let experienceFactor = 1;
  if (gap > 0) {
    concerns.push("Posting mentions " + minimum + (minimum === 1 ? " year" : " years") + " of experience");
    experienceFactor = gap <= 1 ? 0.82 : gap <= 2 ? 0.58 : 0.28;
  }
  // Someone after an internship can still apply for a first job.
  const pastEntry = levelWanted === "intern" && !["intern", "junior"].includes(postedLevel);
  if (levelWanted === "intern" && postedLevel !== "intern") {
    concerns.push(pastEntry ? "Not listed as an internship" : "An entry-level job, not an internship");
    factor *= pastEntry ? 0.23 : 0.6;
  } else if (tooEarly) {
    concerns.push("This is an internship");
    factor *= 0.4;
  } else if (["director","staff","senior"].includes(postedLevel) && postedLevel !== levelWanted &&
             !["director","staff"].includes(levelWanted)) {
    const early = levelWanted === "junior" || levelWanted === "intern" || intent.years !== null && intent.years < 3;
    if (early || postedLevel === "director" || postedLevel === "staff" && intent.years !== null && intent.years < 6) {
      if (gap <= 0) concerns.push("Check the seniority of this position");
      // A senior role must not move *up* when it also names a minimum.
      experienceFactor = Math.min(experienceFactor, early ? 0.32 : 0.56);
    }
  } else if (postedLevel === "junior" && (["senior","director","staff"].includes(levelWanted) || !levelWanted && intent.years >= 4)) {
    concerns.push("This is an early-career opening");
    factor *= 0.55;
  }
  // A domain word alone ("data engineer" vs "data analyst"), or a shared
  // tool in a different occupation, makes a weaker transfer.
  if (intent.terms.has("analyst") && title.has("engineer") && !title.has("analyst")) factor *= 0.6;
  if (intent.terms.has("engineer") && !intent.terms.has("devrel") && title.has("devrel")) factor *= 0.55;
  factor *= experienceFactor;
  if (job.stale) factor *= 0.65;
  // Six years against "7+ years" is worth saying, not a reason to hide the job.
  const oneShort = gap > 0 && gap <= 1 && intent.years >= 2;
  const conflict = gap > 0 && !oneShort || Boolean(foreign) || tooEarly || ["restricted","abroad","different"].includes(location) ||
    pastEntry || Boolean(intent.workplace && !workplace && job.workplace && job.workplace !== "Not listed");
  const check = concerns.length > 0 || location === "check" || experienceFactor < 1 || Boolean(job.stale) ||
    Boolean(intent.places.length && location === "unknown") || Boolean(intent.workplace && !workplace);
  return { role, shared, local, workplace, factor, concerns, family, conflict, check, requirement,
    nearbyLevel: gap > 0 && gap <= 1 && (local || ["global","check","unknown"].includes(location)) &&
      levelWanted !== "intern" && (!intent.workplace || workplace),
    yearsUnknown: !!requirement && intent.years === null, sameLevel: Boolean(levelWanted && levelWanted === postedLevel) };
}
