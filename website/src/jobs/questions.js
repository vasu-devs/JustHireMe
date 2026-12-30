import { cities, indiaWorkAreas, isRemote, remoteWorkPlace, searchLocationMatcher } from "./intent.js";
import { knownPlace, placeLabel, placeName, readPlaces, sameName } from "./places.js";
import { advertisedExperience, advertisedMinimum, experienceAsked } from "./searchLimits.js";
export { cities } from "./intent.js";

// The same criteria drive typing, the shortcuts, and saved searches. Leave
// unsupported questions visible so the user can rephrase them.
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
  !after && !!before && !/^(?:with|for|about|contact|join|to|at|help|hire|call|r|or|and)$/i.test(before);
const direction = /^(?:in|from|near|within|around|across)$/i;
const followsDirection = (tokens, i) => direction.test(tokens[i - 1]) || /^the$/i.test(tokens[i - 1]) && direction.test(tokens[i - 2]);
const ordinaryCityWord = /^(?:reading|nice|cork|split|bath|mobile)$/i;
const destinationEnd = /^(?:or|with|for|remote|hybrid|onsite|on-site|full-time|part-time|only)$|^(?:\d|[-,?])/i;

function placeAt(tokens, i, inherited = false) {
  for (const size of [4, 3, 2, 1]) {
    const named = tokens.slice(i, i + size).join(" ").replace(/[,?]+$/, "");
    if (tokens.length < i + size || !/^[\p{L}.,'’ -]{2,}$/u.test(named)) continue;
    const after = followsDirection(tokens, i);
    const place = knownPlace(named);
    const next = tokens[i + size], atEnd = !next || destinationEnd.test(next);
    const sharedDirection = inherited && (place?.city && (!ordinaryCityWord.test(named) || /^\p{Lu}/u.test(named) && atEnd) ||
      place?.country === "us" && /^us$/i.test(named) && (named === "US" || atEnd));
    // "SWE" is a job before it is Sweden, and "per" was never Peru.
    const more = place?.city && belongs(tokens, i + size, place);
    const certain = after || more || sharedDirection || /^us$/i.test(named) && !/^or$/i.test(tokens[i - 1]) && meansCountry(tokens[i - 1], next);
    if (!place || !certain && (words.test(named) || named.length < 4 && !/^(?:uk|usa|uae|nyc|sf|ncr)$/i.test(named))) continue;
    const name = more && more.place.country !== place.country ? placeName(more.place) : place.city || place.area || placeName(place);
    return { name:name === "United Kingdom" ? "UK" : name, end:i + size + (more?.size || 0) };
  }
}

// Only join alternatives when every branch names a place. Keep "Portland, OR"
// as a city and state, and leave role or skill alternatives in the search text.
function placeIn(text) {
  const tokens = text.trim().split(/\s+/);
  for (let i = 0; i < tokens.length; i++) {
    const first = placeAt(tokens, i);
    if (!first) continue;
    const names = [first.name];
    let end = first.end, scoped = followsDirection(tokens, i);
    while (/^or$/i.test(tokens[end])) {
      let start = end + 1;
      if (direction.test(tokens[start])) start++;
      if (/^the$/i.test(tokens[start])) start++;
      const next = placeAt(tokens, start, scoped);
      if (!next) {
        names.length = 1;
        end = first.end;
        break;
      }
      names.push(next.name);
      scoped ||= followsDirection(tokens, start);
      end = next.end;
    }
    return { name:[...new Set(names)].join(" or "), rest:[...tokens.slice(0, i), ...tokens.slice(end)].join(" ") };
  }
}
// The place in a search, and the words around it.
export function placeAsked(typed) {
  const text = typed.trim().replace(/\s+/g, " "), named = placeIn(text);
  return named ? { place:named.name, others:named.rest } : { others:text };
}
const filler = /\b(?:what|which|where|show|find|can|could|i|me|my|do|does|a|an|the|are|is|there|have|has|fit|enough|for|from|in|with|of|at|jobs?|roles?|positions?|openings?|work|working|remotely|remote|wfh|experience|years?|yrs?|please|available|apply|to)\b/gi;

export function parseQuestion(value, defaultYears = 4) {
  const text = value.trim().replace(/\s+/g, " ").replace(/[?!.]+$/, "").replace(/\bwork(?:ing)?[- ]from[- ]home\b|\bwfh\b/gi, "remote")
    .replace(/\b(?:no|zero|without(?: any)?) (?:prior |work )?experience\b|\b0 experience\b|\bfreshers?\b/gi, "0 years");
  const pair = text.match(/^(?:compare\s+)?(.+?)\s+(?:vs\.?|versus|and|with)\s+(.+)$/i);
  if (/^compare\b|\b(?:versus|vs|compare|side by side)\b/i.test(text)) {
    if (pair && !/\bthese two\b/i.test(text)) return { compare: pair.slice(1) };
    return /^(?:compare(?: (?:two |these )?(?:jobs|roles))?|how do these two jobs compare|side by side)$/i.test(text)
      ? {compare:[]} : null;
  }
  const duration = experienceAsked(text);
  if (!duration && /\b\d+(?:\.\d+)?\s*\+?\s*(?:years?|yrs?|yoe)\b/i.test(text)) return null;
  const years = duration?.maximum ?? (/\b(?:experience|years|yrs)\b/i.test(text) ? defaultYears : null);
  const keywordsAndPlace = duration?.rest ?? text;
  const remote = /\b(?:remote(?:ly)?|work from)\b/i.test(keywordsAndPlace);
  const named = placeIn(keywordsAndPlace);
  if (/\bor\b/i.test(named?.rest ?? keywordsAndPlace)) return null;
  // Don't quietly turn an unknown location into a keyword in the
  // description. Support other cities by their literal location field.
  const literal = !named && remote && keywordsAndPlace.trim().match(/\b(?:in|from)\s+([\p{L}.' -]+?)(?=\s+(?:for|with)\b|$)/iu)?.[1]?.trim();
  if (!remote && years === null && !named) return null;
  const place = named?.name || literal;
  const keywords = (named ? named.rest : keywordsAndPlace.replace(literal || "", " ")).replace(filler," ")
    .replace(/[,?]/g," ").trim().replace(/\s+/g," ");
  if (/\b(?:not|except|without|exclude|hybrid|on-site|salary|pay)\b/i.test(text)) return null;
  // Naming a place is not asking for remote work.
  if (place && !remote) return years === null ? { region:place, search_text:keywords } : { guide:{ place, years, any:true }, search_text:keywords };
  return { guide: { place: place || (remote ? "Anywhere" : ""), years }, search_text: keywords };
}

export function questionText({place, years, any}, keywords = "") {
  return [place && !any ? "Remote" : "", keywords, "jobs", place && place !== "Anywhere" ? (any ? "in " : "from ") + place : "",
    years !== null ? "with " + years + " " + (years === 1 ? "year" : "years") + " of experience" : ""]
    .filter(Boolean).join(" ").replace(/^jobs/, "Jobs") + "?";
}

export const asksYears = advertisedMinimum;
export function experienceOf(job) {
  const requirement = advertisedExperience(job);
  if (!requirement) return null;
  const { minimum, maximum, soft, line } = requirement;
  const label = minimum === 0 && maximum === null ? "No experience required" :
    (soft ? "Typically " : "") + minimum + (maximum === null ? "+" : "–" + maximum) + " years";
  return { minimum, maximum, label, line };
}

const indiaOnly = /^(?:remote\W*)?india(?:\W*remote)?$/i;
export const checkRemoteLocation = job => ({ label:"Check remote location", proof:job.title + " · " + job.location });
function remoteAnswer(job, place, area) {
  if (!isRemote(job)) return {skip:"No remote option listed"};
  if (place === "Anywhere") return {label:"Remote", proof:job.location};
  const specific = indiaWorkAreas(job), state = cities[place];
  if (!area) return specific ? {skip:"Your location isn’t on the employer’s list", proof:specific} : {skip:"Location outside the search or unclear", proof:job.location};
  if (area === "check") return checkRemoteLocation(job);
  if (specific) {
    const included = specific.split("; ").find(name => sameName(name, place) || sameName(name, state));
    return {label:included ? included + " included" : "Selected regions in India", proof:specific};
  }
  const scope = remoteWorkPlace(job);
  if (scope) {
    const places = placeLabel(scope);
    return { label:"Remote in " + places.replaceAll(" · ", " or "), proof:"The employer limits locations to " + places + "." };
  }
  if (area === "global") return {label:"Worldwide", proof:job.location};
  const wide = area === "remote" && readPlaces(job.location).places.filter(item => item.region);
  if (wide?.length && !readPlaces(job.location).places.some(item => placeName(item) === place)) return {label:"Open across " + placeName(wide[0]), proof:job.location};
  if (place === "India" || state) {
    if (/\banywhere in India\b/i.test(job.description)) return {label:"Anywhere in India", proof:job.location};
    if (indiaOnly.test(job.location)) return {label:"Remote in India", proof:"India is listed. Confirm any local restrictions with the employer."};
  }
  return {label:place + " listed", proof:job.location};
}

export function guideFor(guide) {
  const { place, years, any } = guide;
  const match = place && place !== "Anywhere" && searchLocationMatcher(place, !any);
  return job => {
    const reasons = [];
    if (place) {
      const area = match && match(job);
      const location = any ? area === "check" ? checkRemoteLocation(job) : area ? {label:place, proof:job.location} : {skip:"In another place", proof:job.location} : remoteAnswer(job, place, area);
      if (location.skip) return location;
      reasons.push(location);
    }
    if (years !== null) {
      const minimum = advertisedMinimum(job);
      if (minimum !== null && years < minimum) return {skip:"Below the listed experience", proof:minimum + "+ years"};
      const exp = experienceOf(job);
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
