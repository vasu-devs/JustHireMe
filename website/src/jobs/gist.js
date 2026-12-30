// What a tile says about a job, in a few plain words. All of it is read from the
// posting, or from the match with a résumé. What can't be read is left out.
import { saysAction } from "./entries.js";
import { asks } from "./fit.js";
import { homeCountry, knownPlace, placeName, placeSummary, readPlaces, sameName } from "./places.js";
import { compactPay, payLabel } from "./pay.js";
import { called } from "./titles.js";

// No line starts with a dash.
export const headline = job => called(job).replace(/\s+([-–—|])\s+/g, "\u00a0$1 ");

// One role advertised in nine cities is one role with nine places to apply. The order stays.
export function merge(rows) {
  const found = new Map();
  for (const job of rows) {
    const key = job.company + "\n" + called(job).toLowerCase(), role = found.get(key);
    if (role) role.openings.push(job);
    else found.set(key, { id:key, job, openings:[job] });
  }
  return [...found.values()];
}

// "$156K–$205K" is "$156–205k" on a tile.
export const shortPay = pay => compactPay(payLabel(pay));

const the = { "United States":"the US", "United Kingdom":"the UK", "United Arab Emirates":"the UAE", Netherlands:"the Netherlands", Philippines:"the Philippines", Worldwide:"any country" };
export const inWords = place => the[place] || place;
const known = value => value && value !== "Not listed" && value !== "Other" ? value : "";

const kept = new Map();
export function read(job) {
  if (!job.description && !job.facts) return;
  if (!kept.has(job.id)) {
    if (kept.size > 600) kept.clear();
    kept.set(job.id, asks(job));
  }
  return kept.get(job.id);
}

// Three openings in New York are one place, however each one spells it.
const placesIn = location => readPlaces(location).places.map(place => place.city ? place.city + "|" + place.country : placeName(place)).filter(Boolean);
const distinct = openings => new Set(openings.flatMap(item => placesIn(item.location))).size;
export function howMany(openings) {
  return openings.length + (distinct(openings) === openings.length ? " places" : " openings");
}

// A residence list belongs to one opening. Count its cities independently of other openings on the tile.
export function restrictedIndiaLabel(areas, requested) {
  const names = areas.split("; ");
  if (names.length < 2) return;
  const eligible = names.filter(name => requested.some(place => place.country === "in" && sameName(name, place.city || place.area)));
  const places = names.map(knownPlace), [one, many] = places.every(place => place?.city) ? ["city", "cities"] :
    places.every(place => place?.area) ? ["state", "states"] : ["location", "locations"];
  return eligible.length === 1 ? eligible[0] + " +" + (names.length - 1) + " " + (names.length === 2 ? one : many) : names.length + " Indian " + many;
}

// "Remote", "in the US", "5+ years"
function openingPlace({ job, openings }) {
  const home = homeCountry(), two = placeSummary(job.location, 2, home), more = /^(.*) \+(\d+)$/.exec(two);
  // "San Francisco, New York, US" is two cities in one country.
  const first = more ? placeSummary(job.location, 1, home).replace(/ \+\d+$/, "") : two.replace(" · ", " or ").replace(/^([^,]+?), ((?!.* or )[^,]+, [^,]+)$/, "$1 or $2");
  const others = Math.max(0, distinct(openings) - (more ? 1 : distinct([job])));
  return first && first.split(" or ").map(name => the[name] || name).join(" or ") + (others ? " and " + others + (others > 1 ? " more places" : " more place") : "");
}

export function terms(role) {
  const { job } = role, how = known(job.workplace), place = job.remoteLocationLabel || openingPlace(role);
  const years = (job.fit || read(job))?.requirement?.minimum;
  return { how, place:how && place ? "in " + place : place, extra:[known(job.commitment) !== "Full-time" && known(job.commitment), years > 0 && years + "+ years"].filter(Boolean).join(", ") };
}

const said = (concern, { years, region, workplace } = {}) => {
  const [, asked] = /^Posting mentions (\d+(?:\.\d+)?)/.exec(concern) || [];
  if (asked) return "They ask for " + asked + (asked === "1" ? " year" : " years") + (years ? ". You have " + years : "");
  return concern.startsWith("Check requirements for ") ? "" : concern
    .replace(/^Location listed as (.*)$/, (_, place) => "It’s in " + (the[place] || place) + (region ? ". You said " + region : ""))
    .replace(/^Remote work restricted to (.*)$/, (_, place) => "You have to live in " + (place === "US" || place === "UK" ? "the " : "") + place)
    .replace(/^Workplace is (.*)$/, (_, how) => "It’s " + how.toLowerCase() + (workplace ? ". You said " + workplace.toLowerCase() : ""))
    .replace(/^Posting asks for /, "They ask for ")
    .replace(/^Check the seniority.*$/, "It’s a step up from what you do now")
    .replace(/^Posted over 180.*$/, "It was posted over six months ago");
};
// Two employers in a row write "Python" and "python". Say it once.
const once = names => names.filter((name, i) => names.findIndex(other => other.toLowerCase() === name.toLowerCase()) === i);

// Prefer an actual responsibility, then a work example that shows a
// directly requested skill. A headline or a bare list isn't a work example.
export function reasonFor(fit, wanted = []) {
  if (!fit || fit.score < 2) return;
  if (fit.connection) return fit.connection.otherTransfers?.find(({ transfer }) => wanted.includes(transfer.from)) || fit.connection;
  const examples = fit.proof.filter(({ unit, line }) => /^(?:experience|projects)/.test(unit) && saysAction(line));
  return examples.find(({ skill }) => wanted.includes(skill)) || examples[0];
}

// `have` and `want` with a résumé, `want` alone without one.
export function gist(job, profile) {
  if (job.fit) {
    const { proof, listed, missing, gaps, concerns, hurdles, scopedYears } = job.fit, either = new Set(missing.flatMap(name => name.split(" or ")));
    const preferences = scopedYears ? { ...profile, years:undefined } : profile;
    return { have:once([...proof.map(item => item.skill), ...listed]), want:once([...missing, ...gaps.filter(name => !either.has(name))]),
      proof:new Map(proof.map(item => [item.skill, item.line])), watch:[...concerns.map(concern => said(concern, preferences)).filter(Boolean), ...hurdles] };
  }
  const posting = read(job);
  if (!posting) return { have:[], want:[], watch:[] };
  return { have:[], want:once(posting.needs), watch:[
    ...posting.languages.filter(any => !any.includes("English")).slice(0, 1).map(any => "They ask for " + any.slice(0, 3).join(" or ")),
    ...posting.hurdles] };
}

// "React, SQL and Excel", "React, SQL, +4 more"
export const listing = (names, most) => names.length > most ? names.slice(0, most).join(", ") + ", +" + (names.length - most) + " more" :
  names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0] || "";

// How far the colour reaches. The matcher sorts jobs into five steps, so a direct match always shows more than a related one.
const steps = [[0, 14, 0, .2], [16, 10, .02, .4], [28, 22, .03, .3], [56, 26, .15, .3], [84, 16, .35, .4]];
export function reach(fit) {
  if (!fit?.score) return 0;
  const step = Math.min(4, Math.floor(fit.score)), [from, span, low, width] = steps[step];
  return Math.round(from + span * Math.min(1, Math.max(0, (fit.score - step - low) / width)));
}
