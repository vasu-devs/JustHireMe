import { readPlaces } from "./places.js";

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
  // "Manager- Payroll" and "Manager -Payroll". "Full- and Part-Time" is right as it is.
  text = text.replace(/(?<=[\p{L}\d)])(?<!\b(?:pre|post|mid|co|full|part|front|back|non|multi|entry|long|short))([-–]) (?!(?:and|or|to|und|bis|et|ou)\b)(?=[\p{L}\d])/giu, " $1 ").replace(/(?<=\S) ([-–])(?=\p{L})/gu, " $1 ");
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

// The collector does this for every job on the board, and sends the result where it differs from what the employer
// wrote. Fifteen thousand titles take a phone half a second.
export const called = job => job.called || (job.part === undefined ? plainTitle(job.title || "", job.location) : job.title);
