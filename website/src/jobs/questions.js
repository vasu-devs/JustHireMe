import { remoteLocationMatcher } from "./intent.js";
import { experienceRequirement } from "./requirements.js";

// The same criteria drive typing, the shortcuts, and saved searches. Leave
// unsupported questions visible so the user can rephrase them.
export const cities = {
  Bengaluru: "Karnataka", Kochi: "Kerala", Chennai: "Tamil Nadu", Hyderabad: "Telangana",
  Mumbai: "Maharashtra", Pune: "Maharashtra", Delhi: "Delhi", Gurugram: "Haryana",
  Noida: "Uttar Pradesh", Kolkata: "West Bengal", Ahmedabad: "Gujarat",
};
const places = ["India", ...Object.keys(cities), "United States", "UK", "Canada", "Australia", "Germany", "France", "Singapore"];
const placePattern = new RegExp("\\b(" + places.join("|") + ")\\b", "i");
const yearsPattern = /\b(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?|yoe)\b/i;
const filler = /\b(?:what|which|where|show|find|can|could|i|me|my|do|does|a|an|the|are|is|there|have|has|fit|enough|for|from|in|with|of|at|jobs?|roles?|positions?|openings?|work|working|remotely|remote|wfh|experience|years?|yrs?|please|available|apply|to)\b/gi;

export function parseQuestion(value, defaultYears = 4) {
  const text = value.trim().replace(/[?!.]+$/, "").replace(/\bBangalore\b/i,"Bengaluru")
    .replace(/\bCochin\b/i,"Kochi").replace(/\bUSA?\b/i,"United States");
  const pair = text.match(/^(?:compare\s+)?(.+?)\s+(?:vs\.?|versus|and|with)\s+(.+)$/i);
  if (/^compare\b|\b(?:versus|vs|compare|side by side)\b/i.test(text)) {
    if (pair && !/\bthese two\b/i.test(text)) return { compare: pair.slice(1) };
    return /^(?:compare(?: (?:two |these )?(?:jobs|roles))?|how do these two jobs compare|side by side)$/i.test(text)
      ? {compare:[]} : null;
  }
  const duration = text.match(yearsPattern);
  const years = duration ? Number(duration[1]) : /\b(?:experience|years|yrs)\b/i.test(text) ? defaultYears : null;
  if (years !== null && (years > 80 || /-\s*\d+\s*(?:years?|yrs?)\b/i.test(text))) return null;
  const remote = /\b(?:remote(?:ly)?|wfh|work from)\b/i.test(text);
  const named = text.match(placePattern)?.[1];
  // Don't quietly turn an unknown location into a keyword in the
  // description. Support other cities by their literal location field.
  const literal = !named && remote && text.match(/\b(?:in|from)\s+([\p{L}.' -]+?)(?=\s+(?:for|with)\b|$)/iu)?.[1]?.trim();
  if (!remote && years === null && !named) return null;
  const place = places.find(p => p.toLowerCase() === named?.toLowerCase()) || literal;
  const keywords = (literal ? text.replace(literal," ") : text).replace(yearsPattern," ").replace(placePattern," ").replace(filler," ")
    .replace(/[,?]/g," ").trim().replace(/\s+/g," ");
  if (/\b(?:not|except|without|exclude|hybrid|on-site|salary|pay|or)\b/i.test(text)) return null;
  return { guide: { place: place || (remote ? "Anywhere" : ""), years }, search_text: keywords };
}

export function questionText({place, years}, keywords = "") {
  return [place ? "Remote" : "", keywords, "jobs", place && place !== "Anywhere" ? "from " + place : "",
    years !== null ? "with " + years + " " + (years === 1 ? "year" : "years") + " of experience" : ""]
    .filter(Boolean).join(" ").replace(/^jobs/, "Jobs") + "?";
}

const experience = new WeakMap();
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
  if (area !== "local" && area !== "remote") return {skip:"Location outside the search or unclear", proof:job.location};
  if (place === "India" || state) {
    if (/\banywhere in India\b/i.test(job.description)) return {label:"Anywhere in India", proof:job.location};
    if (specific) return {label:"Selected regions in India", proof:specific};
    if (indiaOnly.test(job.location)) return {label:"Remote in India", proof:"India is listed. Confirm any local restrictions with the employer."};
  }
  return {label:place + " listed", proof:job.location};
}

export function guideFor(guide) {
  const { place, years } = guide;
  const match = place && remoteLocationMatcher(place);
  return job => {
    const reasons = [];
    if (place) {
      const location = remoteAnswer(job, place, match);
      if (location.skip) return location;
      reasons.push(location);
    }
    if (years !== null) {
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
