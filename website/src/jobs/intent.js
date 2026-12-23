import { experienceRequirement } from "./requirements.js";
import { discipline, occupation } from "./occupation.js";
export { experienceMinimum } from "./requirements.js";

// Preferences describe the work someone wants. They are never inferred from a
// person's name, age, school, citizenship or the address of a previous employer.
const canonicalPlace = text => String(text || "").normalize("NFKC").toLowerCase()
  .replace(/\bu\.?s\.?a?\b\.?|\bunited states(?: of america)?\b/g, "us")
  .replace(/\bu\.?k\b\.?|\bunited kingdom\b/g, "uk")
  .replace(/\b(?:bangalore|bengalru)\b/g, "bengaluru").replace(/\bgurgaon\b/g, "gurugram")
  .replace(/\bnyc\b/g, "new york").replace(/\bsf bay area\b/g, "san francisco")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const countryHints = new Map([
  ["india", /\b(?:india|bengaluru|karnataka|noida|gurugram|haryana|delhi|mumbai|maharashtra|pune|chennai|hyderabad|telangana|kolkata|ahmedabad|kochi|kerala|tamil nadu|uttar pradesh)\b/],
  ["us", /\b(?:us|san francisco|new york|california|san jose ca|seattle|boston|austin tx|chicago|denver|atlanta|los angeles|washington dc|portland or|texas|massachusetts)\b/],
  ["uk", /\b(?:uk|england|scotland|wales|london uk|manchester uk)\b/],
  ["canada", /\b(?:canada|toronto|montreal|vancouver|ontario)\b/],
  ["australia", /\b(?:australia|sydney|melbourne)\b/],
  ["germany", /\b(?:germany|berlin|munich)\b/],
  ["france", /\b(?:france|paris france)\b/],
  ["singapore", /\bsingapore\b/],
]);
function countries(place) {
  const result = new Set();
  for (const [country, pattern] of countryHints) if (pattern.test(place)) result.add(country);
  return result;
}

function preferences(region) {
  return String(region || "").split(/\s*(?:[;|·/]|\bor\b)\s*/i).map(raw => {
    // "Bengaluru, India" is a city preference, not any city in India.
    const city = canonicalPlace(raw.split(",")[0]);
    return { city, regions: countries(canonicalPlace(raw)) };
  }).filter(p => p.city);
}

const containsPlace = (place, needle) => (" " + place + " ").includes(" " + needle + " ");
function samePlace(place, regions, wanted) {
  if (countryHints.has(wanted.city)) return regions.has(wanted.city);
  return containsPlace(place,wanted.city) &&
    (!regions.size || !wanted.regions.size || [...wanted.regions].some(c => regions.has(c)));
}

export function locationMatcher(region) {
  if (!region?.trim()) return () => true;
  const wanted = preferences(region);
  const matches = new Map();
  return location => {
    if (!matches.has(location)) {
      const place = canonicalPlace(location);
      const regions = countries(place);
      matches.set(location, wanted.some(p => samePlace(place, regions, p)));
    }
    return matches.get(location);
  };
}

export function locationMatches(location, region) {
  return locationMatcher(region)(location);
}

export function remoteLocationMatcher(region) {
  const wanted = preferences(region);
  return job => compareLocation(job, wanted);
}

function compareLocation(job, wanted) {
  if (!wanted.length) return "unknown";
  // "Remote" on the board can still mean "US only" in the actual posting.
  // Only act on an explicit residence restriction, never on nationality.
  if (job.workplace === "Remote") {
    const restriction = job.description.match(/\b(?:must (?:currently )?(?:reside|live|be (?:based|located)) in|remote (?:within|only in)|only open to (?:candidates|applicants) (?:based |located )?in|open (?:only|exclusively) to (?:candidates|applicants) (?:based |located )?in|(?:candidates|applicants) (?:based |located )?only in) (?:the )?(united states|u\.?s\.?a?|united kingdom|uk|india|canada|australia|germany|france|singapore)\b/i);
    const residents = job.description.match(/\b(united states|u\.?s\.?a?|united kingdom|uk|india|canada|australia|germany|france|singapore)\s+residents? only\b/i);
    if (residents && !/(?:\bor|\band|,|\/)\s*$/i.test(job.description.slice(0,residents.index))) {
      const country = canonicalPlace(residents[1]);
      if (wanted.every(p => p.regions.size && !p.regions.has(country))) return country;
    }
    if (restriction && !/^\s*(?:,|\/|or\b|and\b)/i.test(job.description.slice(restriction.index + restriction[0].length))) {
      const country = canonicalPlace(restriction[1]);
      if (wanted.every(p => p.regions.size && !p.regions.has(country))) return country;
    }
  }
  if (!job.location || job.location === "Not listed") return "unknown";
  const place = canonicalPlace(job.location);
  const regions = countries(place);
  if (wanted.some(p => samePlace(place, regions, p))) return "local";
  if (/\b(global|anywhere|worldwide|world wide)\b/.test(place) && job.workplace === "Remote" && !regions.size) return "global";
  if (/^(?:remote|hybrid|on site|flexible)$/.test(place)) return "unknown";
  const sameCountry = wanted.some(p => [...p.regions].some(c => regions.has(c)));
  if (sameCountry && job.workplace === "Remote" && /^(?:remote )?(?:india|us|uk|canada|australia|germany|france)(?: remote)?$/.test(place)) return "remote";
  if (sameCountry && job.workplace !== "Remote") return "different";
  if (sameCountry || /\b(apac|emea|europe|asia|americas|latam)\b/.test(place) && !regions.size) return "check";
  if (regions.size && wanted.every(p => p.regions.size)) return "abroad";
  return "different";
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
  if (/\b(?:principal|staff (?:engineer|software|product|data scientist)|tech lead)\b/i.test(title)) return "staff";
  if (/\b(?:sr|senior(?! (?:care|living|school|services))|lead(?! generation))\b/i.test(title)) return "senior";
  return "";
}

export function searchIntent(profile) {
  const years = String(profile.years ?? "").trim();
  return { family: occupation(profile.goal || ""), terms: roleTerms(profile.goal || ""), level: level(profile.goal || ""),
    years: years && Number.isFinite(+years) && +years >= 0 ? +years : null,
    places: preferences(profile.region), workplace: profile.workplace };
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

export function compareIntent(intent, job, posting) {
  const title = roleTerms(job.title);
  const { role: overlap, shared } = matchTitle(intent.terms, title);
  const family = discipline(intent.family,job.title,posting?.role || job.description);
  const role = family === "same" ? Math.max(overlap,0.78) : family === "other" ? overlap * 0.16 :
    family === "near" ? Math.max(0.42,overlap * 0.7) : overlap;
  const levelWanted = intent.level;
  const postedLevel = level(job.title, job.commitment);
  const requirement = experienceRequirement(job.title + "\n" + job.description);
  const minimum = intent.years !== null ? requirement?.minimum ?? null : null;
  const gap = minimum === null ? 0 : minimum - intent.years;
  const concerns = [];
  let factor = 1;
  const location = compareLocation(job, intent.places);
  const local = location === "local" || location === "remote";
  if (countryHints.has(location)) {
    concerns.push("Remote work restricted to " + (["uk","us"].includes(location) ? location.toUpperCase() : location[0].toUpperCase()+location.slice(1)));
    factor *= 0.15;
  } else if (["different","check","abroad"].includes(location)) {
    concerns.push("Location listed as " + job.location);
    factor *= location === "abroad" ? 0.12 : location === "different" ? 0.32 : 0.77;
  }
  const workplace = intent.workplace && intent.workplace === job.workplace;
  if (intent.workplace && !workplace && job.workplace && job.workplace !== "Not listed") {
    concerns.push("Workplace is " + job.workplace.toLowerCase());
    factor *= 0.52;
  }
  let experienceFactor = 1;
  if (gap > 0) {
    concerns.push("Posting mentions " + minimum + (minimum === 1 ? " year" : " years") + " of experience");
    experienceFactor = gap <= 1 ? 0.82 : gap <= 2 ? 0.58 : 0.28;
  }
  if (levelWanted === "intern" && postedLevel !== "intern") {
    concerns.push("Not listed as an internship");
    factor *= 0.23;
  } else if (postedLevel === "intern" && levelWanted !== "intern" &&
             (levelWanted && levelWanted !== "junior" || intent.years >= 2)) {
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
  } else if (postedLevel === "junior" && ["senior","director","staff"].includes(levelWanted)) {
    concerns.push("This is an early-career opening");
    factor *= 0.55;
  }
  // A domain word alone ("data engineer" vs "data analyst"), or a shared
  // tool in a different occupation, makes a weaker transfer.
  if (intent.terms.has("analyst") && title.has("engineer") && !title.has("analyst")) factor *= 0.6;
  if (intent.terms.has("engineer") && !intent.terms.has("devrel") && title.has("devrel")) factor *= 0.55;
  factor *= experienceFactor;
  if (job.stale) factor *= 0.65;
  const conflict = gap > 0 || countryHints.has(location) || ["abroad","different"].includes(location) ||
    levelWanted === "intern" && postedLevel !== "intern" ||
    Boolean(intent.workplace && !workplace && job.workplace && job.workplace !== "Not listed");
  const check = concerns.length > 0 || location === "check" || experienceFactor < 1 || Boolean(job.stale) ||
    Boolean(intent.places.length && location === "unknown") || Boolean(intent.workplace && !workplace) ||
    postedLevel === "intern" && levelWanted !== "intern" && intent.years >= 2;
  return { role, shared, local, workplace, factor, concerns, family, conflict, check, requirement,
    nearbyLevel: gap > 0 && gap <= 1 && (local || location === "global" || !intent.places.length) &&
      levelWanted !== "intern" && (!intent.workplace || workplace),
    yearsUnknown: !!requirement && intent.years === null, sameLevel: Boolean(levelWanted && levelWanted === postedLevel) };
}
