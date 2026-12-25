// What a tile says about a job, in a few plain words. All of it is read from the
// posting, or from the match with a résumé. What can't be read is left out.
import { asks } from "./fit.js";
import { hurdles } from "./requirements.js";
import { placeName, placeSummary, readPlaces } from "./places.js";
import { payLabel } from "./pay.js";

// A title as a person would write it: no underscores, shouting, gender tags or years of experience, and not the town
// it's in, which is said beside it. "Account Executive - Yakima, WA" is the same role as the one in Lima.
const small = /^(?:of|and|for|the|to|in|at|on|or|a|an|with)$/i, short = /^(?:new|key|day|top|pre|co)$/i;
const calmly = title => /\p{Ll}/u.test(title) || !/\p{L}{5}/u.test(title) ? title.replace(/^\p{Ll}(?!\p{Lu})/u, letter => letter.toUpperCase()) :
  title.replace(/[\p{L}'’]+/gu, (word, at) => small.test(word) && at ? word.toLowerCase() : word.length > 3 || small.test(word) || short.test(word) ? word[0] + word.slice(1).toLowerCase() : word);
const named = new Map();
function inIts(suffix, location) {
  const said = suffix.replace(/[- ]based$/i, "").trim();
  // "Singapore (Telco)", "AM - QR - Sitapur" and "Paris ou Nantes" say more than where.
  if (said.length > 40 || !/^\p{Lu}[\p{L}.'’-]+(?: [\p{L}.'’-]+){0,3}(?:, ?\p{Lu}[\p{L}.]+(?: \p{Lu}[\p{L}.]+)?)?$/u.test(said) || /\s(?:-|ou|or|and|et|und|to|y)\s/i.test(said)) return false;
  const own = readPlaces(location).places, [place, other] = readPlaces(said).places;
  if (!place || other) return false;
  return place.city ? own.some(item => item.city === place.city) : !!place.country && !place.area && own.some(item => item.country === place.country);
}
export function plainTitle(title, location = "") {
  const key = title + "\n" + location;
  if (named.has(key)) return named.get(key);
  let text = title.replace(/_+/g, " ").replace(/\s*[([](?:[mfwdxh]\s?[/|*]\s?){1,3}[mfwdxh][)\]]|\s*\b(?:[mfwdx]\/){2,3}[mfwdx]\b/gi, "")
    .replace(/[\s|(–—,-]*\bexp(?:erience)?\b[\s:-]*\d+\s*(?:-|–|to|\+)\s*\d*\s*(?:yrs?|years?)\s*\)?\s*$/i, "");
  // From the right: "Cambridge, MA" is one place, and "San Francisco, United States" is cut twice.
  for (let cut = true, times = 0; cut && times < 3; times++) {
    cut = false;
    for (const match of [...text.matchAll(/\s*(?:\s[-–—|]\s*|[-–—|]\s|,\s*|\s\()/g)].reverse().slice(0, 3)) {
      const left = text.slice(0, match.index), suffix = text.slice(match.index + match[0].length).replace(/[)\]\s]+$/, "");
      if (!/\p{L}{4}/u.test(left) || (left.match(/\(/g) || []).length > (left.match(/\)/g) || []).length || !inIts(suffix, location)) continue;
      text = left;
      cut = true;
      break;
    }
  }
  text = calmly(text.replace(/\s+/g, " ").replace(/\s+([,)])/g, "$1").replace(/\(\s+/g, "(").replace(/[\s|,–—:-]+$/, "").trim()) || title;
  if (named.size > 40000) named.clear();
  named.set(key, text);
  return text;
}
// No line starts with a dash.
export const headline = (title, location) => plainTitle(title, location).replace(/\s+([-–—|])\s+/g, "\u00a0$1 ");

// One role advertised in nine cities is one role with nine places to apply. The order stays.
export function merge(rows) {
  const found = new Map();
  for (const job of rows) {
    const key = job.company + "\n" + plainTitle(job.title, job.location).toLowerCase(), role = found.get(key);
    if (role) role.openings.push(job);
    else found.set(key, { id:key, job, openings:[job] });
  }
  return [...found.values()];
}

// "$156K–$205K" is "$156–205k" on a tile.
export const shortPay = pay => payLabel(pay).replace(/([^\d\s.]+)([\d.]+)([KML])–\1([\d.]+)\3/, "$1$2–$4$3").replace(/(\d)K/g, "$1k");

const the = { "United States":"the US", "United Kingdom":"the UK", "United Arab Emirates":"the UAE", Netherlands:"the Netherlands", Philippines:"the Philippines", Worldwide:"any country" };
export const inWords = place => the[place] || place;
const known = value => value && value !== "Not listed" && value !== "Other" ? value : "";

const kept = new Map();
export function read(job) {
  if (!job.description) return;
  if (!kept.has(job.id)) {
    if (kept.size > 600) kept.clear();
    kept.set(job.id, { ...asks(job), hurdles:hurdles(job.description) });
  }
  return kept.get(job.id);
}

// Three openings in New York are one place, however each one spells it.
const placesIn = location => readPlaces(location).places.map(place => place.city ? place.city + "|" + place.country : placeName(place)).filter(Boolean);
const distinct = openings => new Set(openings.flatMap(item => placesIn(item.location))).size;
export function howMany(openings) {
  return openings.length + (distinct(openings) === openings.length ? " places" : " openings");
}

// "Remote", "in the US", "5+ years"
export function terms({ job, openings }) {
  const how = known(job.workplace), two = placeSummary(job.location, 2), more = /^(.*) \+(\d+)$/.exec(two);
  // "San Francisco, New York, US" is two cities in one country.
  const first = more ? placeSummary(job.location, 1).replace(/ \+\d+$/, "") : two.replace(" · ", " or ").replace(/^([^,]+?), ((?!.* or )[^,]+, [^,]+)$/, "$1 or $2");
  const others = Math.max(0, distinct(openings) - (more ? 1 : distinct([job])));
  const place = first && first.split(" or ").map(name => the[name] || name).join(" or ") + (others ? " and " + others + (others > 1 ? " more places" : " more place") : "");
  const years = (job.fit && !job.fit.unread ? job.fit.requirement : read(job)?.requirement)?.minimum;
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

// `have` and `want` with a résumé, `want` alone without one.
export function gist(job, profile) {
  if (job.fit && !job.fit.unread) {
    const { proof, listed, missing, gaps, concerns } = job.fit, either = new Set(missing.flatMap(name => name.split(" or ")));
    return { have:once([...proof.map(item => item.skill), ...listed]), want:once([...missing, ...gaps.filter(name => !either.has(name))]),
      proof:new Map(proof.map(item => [item.skill, item.line])), watch:[...concerns.map(concern => said(concern, profile)).filter(Boolean), ...read(job)?.hurdles || []] };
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
const steps = [[0, 14, 0, .25], [16, 10, .05, .25], [28, 22, .08, .22], [56, 26, .15, .25], [84, 16, .2, .25]];
export function reach(fit) {
  if (!fit?.score) return 0;
  const step = Math.min(4, Math.floor(fit.score)), [from, span, low, width] = steps[step];
  return Math.round(from + span * Math.min(1, Math.max(0, (fit.score - step - low) / width)));
}
