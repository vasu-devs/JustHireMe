import { locationMatcher, remoteLocationMatcher } from "./intent.js";
import { knownPlace, placeName, readPlaces, sameName } from "./places.js";
import { experienceRequirement } from "./requirements.js";

// The same criteria drive typing, the shortcuts, and saved searches. Leave
// unsupported questions visible so the user can rephrase them.
export const cities = {
  Bengaluru: "Karnataka", Kochi: "Kerala", Chennai: "Tamil Nadu", Hyderabad: "Telangana",
  Mumbai: "Maharashtra", Pune: "Maharashtra", Delhi: "Delhi", Gurugram: "Haryana",
  Noida: "Uttar Pradesh", Kolkata: "West Bengal", Ahmedabad: "Gujarat",
};
// Everyday words that are also places only count after "in" or "from".
const words = /^(?:reading|nice|cork|salem|york|victoria|split|bath|mobile|global|world|home|us|in|no|at|is|me|can|la|sea|ind|are|goa|bali|porto|durham|lombard|orlando|austin|phoenix|columbus|jackson|newark|burlington)$/i;

// "Austin, TX" and "London, UK": what follows a town belongs to it, says which
// town it is, and leaves no doubt that it's a place.
// Short codes are also words and jobs. "Pune HR" is not in Haryana, and "Boston VA" may be a virtual assistant.
const little = /^(?:in|on|or|me|hi|ok|oh|it|is|no|at|be|us|de|la|co|id|al|pa|ma|as|so|to|my|by|am|ar|ms|md|va)$/i;
const sure = /^(?:uk|usa|uae|ind|ka|mh|tn|tg|up|wb|gj)$/i, indian = /^(?:in|dl|kl)$/i;
function belongs(tokens, at, town) {
  for (const size of [2, 1]) {
    const word = tokens.slice(at, at + size).join(" ").replace(/[,?]+$/, ""), short = size === 1 && word.length < 4, comma = tokens[at - 1].endsWith(",");
    if (tokens.length < at + size || !short && !knownPlace(word) || little.test(word) && !comma) continue;
    const { places, stated } = readPlaces(town.city + ", " + (short ? word.toUpperCase() : word)), [place] = places;
    if (!stated || places.length !== 1 || !sameName(place.city, town.city)) continue;
    if (short && !sure.test(word) && (place.country === "in" ? !comma || !indian.test(word) : place.country !== town.country && (!comma || town.country === "in"))) continue;
    return { size, place };
  }
}
// "us" is a country in "remote us" and "jobs in the us", and a word in "join us".
const meansCountry = (before, after) => /^(?:remote|jobs|roles|the)$/i.test(before) || /^(?:remote|jobs|roles|only|based)$/i.test(after) ||
  !after && !!before && !/^(?:with|for|about|contact|join|to|at|help|hire|call|r)$/i.test(before);

// The first place someone names: "python jobs in Berlin", "Delhi NCR remote".
function placeIn(text) {
  const tokens = text.split(/\s+/);
  for (let i = 0; i < tokens.length; i++) for (const size of [4, 3, 2, 1]) {
    const named = tokens.slice(i, i + size).join(" ").replace(/[,?]+$/, "");
    if (tokens.length < i + size || !/^[\p{L}.,'’ -]{2,}$/u.test(named)) continue;
    const after = /^(?:in|from|near|within|around|across)$/i.test(tokens[i - 1] || "");
    const place = knownPlace(named);
    // "SWE" is a job before it is Sweden, and "per" was never Peru.
    const more = place?.city && belongs(tokens, i + size, place), certain = after || more || /^us$/i.test(named) && meansCountry(tokens[i - 1], tokens[i + 1]);
    if (!place || !certain && (words.test(named) || named.length < 4 && !/^(?:uk|usa|uae|nyc|sf|ncr)$/i.test(named))) continue;
    const name = more && more.place.country !== place.country ? placeName(more.place) : place.city || place.area || placeName(place);
    return { name:name === "United Kingdom" ? "UK" : name, rest:tokens.filter((_, at) => at < i || at >= i + size + (more?.size || 0)).join(" ") };
  }
}
// The place in a search, and the words around it.
export function placeAsked(typed) {
  const text = typed.trim().replace(/\s+/g, " "), named = placeIn(text);
  return named ? { place:named.name, others:named.rest } : { others:text };
}
const yearsPattern = /\b(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?|yoe)\b/i;
const filler = /\b(?:what|which|where|show|find|can|could|i|me|my|do|does|a|an|the|are|is|there|have|has|fit|enough|for|from|in|with|of|at|jobs?|roles?|positions?|openings?|work|working|remotely|remote|wfh|experience|years?|yrs?|please|available|apply|to)\b/gi;

export function parseQuestion(value, defaultYears = 4) {
  const text = value.trim().replace(/\s+/g, " ").replace(/[?!.]+$/, "").replace(/\bwork(?:ing)?[- ]from[- ]home\b|\bwfh\b/gi, "remote")
    .replace(/\b(?:no|zero|without(?: any)?) (?:prior |work )?experience\b|\b0 experience\b|\bfreshers?\b/gi, "0 years")
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)(?=\s*\+?\s*(?:years?|yrs?)\b)/gi, word =>
      ({ one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, twelve:12, fifteen:15, twenty:20 })[word.toLowerCase()]);
  const pair = text.match(/^(?:compare\s+)?(.+?)\s+(?:vs\.?|versus|and|with)\s+(.+)$/i);
  if (/^compare\b|\b(?:versus|vs|compare|side by side)\b/i.test(text)) {
    if (pair && !/\bthese two\b/i.test(text)) return { compare: pair.slice(1) };
    return /^(?:compare(?: (?:two |these )?(?:jobs|roles))?|how do these two jobs compare|side by side)$/i.test(text)
      ? {compare:[]} : null;
  }
  const duration = text.match(yearsPattern);
  const years = duration ? Number(duration[1]) : /\b(?:experience|years|yrs)\b/i.test(text) ? defaultYears : null;
  if (years !== null && (years > 80 || /-\s*\d+\s*(?:years?|yrs?)\b/i.test(text))) return null;
  const remote = /\b(?:remote(?:ly)?|work from)\b/i.test(text);
  const named = placeIn(text);
  // Don't quietly turn an unknown location into a keyword in the
  // description. Support other cities by their literal location field.
  const literal = !named && remote && text.match(/\b(?:in|from)\s+([\p{L}.' -]+?)(?=\s+(?:for|with)\b|$)/iu)?.[1]?.trim();
  if (!remote && years === null && !named) return null;
  const place = named?.name || literal;
  const keywords = (named ? named.rest : text.replace(literal || "", " ")).replace(yearsPattern," ").replace(filler," ")
    .replace(/[,?]/g," ").trim().replace(/\s+/g," ");
  if (/\b(?:not|except|without|exclude|hybrid|on-site|salary|pay|or)\b/i.test(text)) return null;
  // Naming a place is not asking for remote work.
  if (place && !remote) return years === null ? { region:place, search_text:keywords } : { guide:{ place, years, any:true }, search_text:keywords };
  return { guide: { place: place || (remote ? "Anywhere" : ""), years }, search_text: keywords };
}

export function questionText({place, years, any}, keywords = "") {
  return [place && !any ? "Remote" : "", keywords, "jobs", place && place !== "Anywhere" ? (any ? "in " : "from ") + place : "",
    years !== null ? "with " + years + " " + (years === 1 ? "year" : "years") + " of experience" : ""]
    .filter(Boolean).join(" ").replace(/^jobs/, "Jobs") + "?";
}

const experience = new WeakMap();
// The collector has read which postings don't ask for any.
export const asksYears = job => job.years !== undefined ? job.years : experienceOf(job)?.minimum ?? null;
export function experienceOf(job) {
  if (experience.has(job)) return experience.get(job);
  const requirement = experienceRequirement(job.description || "");
  let result = null;
  if (requirement) {
    const {minimum, line} = requirement;
    const range = [...line.matchAll(/\b(\d+(?:\.\d+)?)\s*(?:to|[-–—])\s*(\d+)\s*(?:years?|yrs?|yoe)\b/gi)]
      .find(m => Number(m[1]) === minimum && Number(m[2]) >= minimum);
    const maximum = range && !/\bor\b.*\d+\+?\s*(?:years?|yrs?)/i.test(line) ? Number(range[2]) : null;
    const soft = /\b(?:typically|rough guide|usually|ideally)\b/i.test(line);
    const label = (soft ? "Typically " : "") + minimum + (maximum ? "–" + maximum : "+") + " years";
    result = { minimum, maximum, label, line };
  }
  experience.set(job, result);
  return result;
}

const restrictions = /\b(?:based in|remote (?:within|in)|reside in|located in)\s+India\s*\(([^)\n]{2,180})\)/i;
const indiaOnly = /^(?:remote\W*)?india(?:\W*remote)?$/i;
function remoteAnswer(job, place, match) {
  if (job.workplace !== "Remote") return {skip:"No remote option listed"};
  if (place === "Anywhere") return {label:"Remote", proof:job.location};
  const area = match(job);
  const state = Object.hasOwn(cities, place) ? cities[place] : undefined;
  const specific = job.description?.match(restrictions)?.[1];
  if (specific && state) {
    const allowed = specific.replace(/^only in\s+/i,"").split(/\s*(?:,|&|\band\b|\/)\s*/i);
    if (!allowed.some(part => [state,place].some(name => name.toLowerCase() === part.trim().toLowerCase())))
      return {skip:"Your city or state isn’t on the employer’s list", proof:specific};
    if (["local","remote","check"].includes(area)) {
      const region = allowed.some(name => name.trim().toLowerCase() === state.toLowerCase()) ? state : place;
      return {label:region + " included", proof:specific};
    }
  }
  if (area === "global") return {label:"Worldwide", proof:job.location};
  const wide = area === "remote" && readPlaces(job.location).places.filter(item => item.region);
  if (wide?.length && !readPlaces(job.location).places.some(item => placeName(item) === place)) return {label:"Open across " + placeName(wide[0]), proof:job.location};
  if (area !== "local" && area !== "remote") return {skip:"Location outside the search or unclear", proof:job.location};
  if (place === "India" || state) {
    if (/\banywhere in India\b/i.test(job.description)) return {label:"Anywhere in India", proof:job.location};
    if (specific) return {label:"Selected regions in India", proof:specific};
    if (indiaOnly.test(job.location)) return {label:"Remote in India", proof:"India is listed. Confirm any local restrictions with the employer."};
  }
  return {label:place + " listed", proof:job.location};
}

export function guideFor(guide) {
  const { place, years, any } = guide;
  const match = place && (any ? locationMatcher(place) : remoteLocationMatcher(place));
  return job => {
    const reasons = [];
    if (place) {
      const location = any ? match(job.location) ? {label:place, proof:job.location} : {skip:"In another place", proof:job.location} : remoteAnswer(job, place, match);
      if (location.skip) return location;
      reasons.push(location);
    }
    if (years !== null) {
      const exp = asksYears(job) === null ? null : experienceOf(job);
      if (!exp) return {skip:"No clear experience range"};
      if (years < exp.minimum) return {skip:"Below the listed experience", proof:exp.label};
      if (exp.maximum !== null && years > exp.maximum) return {skip:"Above the listed range", proof:exp.label};
      reasons.push({label:exp.label, proof:exp.line});
    }
    return { reasons };
  };
}

// Long descriptions are inspected once per row, only on demand. Yield
// between batches so typing, scrolling and a newer question can interrupt.
export async function guidedRows(rows, guide, signal) {
  const check = guideFor(guide);
  const groups = new Map(), matches = [];
  let start = performance.now();
  for (const row of rows) {
    if (performance.now() - start > 8) {
      if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
      else await new Promise(resolve => setTimeout(resolve, 0));
      signal?.throwIfAborted();
      start = performance.now();
    }
    const result = check(row);
    if (!result.skip) {
      matches.push({...row, guidance:result.reasons});
      continue;
    }
    const group = groups.get(result.skip) || {reason:result.skip, count:0, example:row.company, proof:result.proof};
    group.count++;
    groups.set(result.skip, group);
  }
  return {matches, excluded:[...groups.values()]};
}
