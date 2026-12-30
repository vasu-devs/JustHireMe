import { experienceRequirement } from "./requirements.js";
import { indiaWorkAreas, newRemoteCountryScope } from "./intent.js";

const numbers = { zero:0, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12, thirteen:13, fourteen:14, fifteen:15, twenty:20 };
const count = "(?:\\d+(?:\\.\\d+)?|" + Object.keys(numbers).join("|") + ")";
const unit = "(?:years?|yrs?|yoe)";
const value = part => numbers[part.toLowerCase()] ?? Number(part);
const duration = new RegExp("(?<![\\p{L}\\p{N}$.£€₹-])(?:(?:up to|at most|with)\\s+)?(" + count + ")" +
  "(?:\\s*(?:[-–—]|\\bto\\b)\\s*(" + count + "))?\\s*\\+?\\s*" + unit +
  "\\b(?:\\s+(?:of\\s+)?(?:work\\s+)?experience\\b)?(?:\\s+or\\s+(?:less|fewer)\\b(?!\\s+than\\b))?(?!\\s+(?:ago|old|contract)\\b)", "giu");

// A search with a number asks for jobs someone can take with that many years.
// The high end of a person's range is enough to meet a posting's minimum.
export function experienceAsked(text) {
  const spans = [...text.matchAll(duration)];
  if (spans.length !== 1) return;
  const [span] = spans;
  const minimum = value(span[1]), maximum = span[2] ? value(span[2]) : minimum;
  if (maximum > 80 || minimum > maximum) return;
  return { maximum, rest:text.slice(0, span.index) + " " + text.slice(span.index + span[0].length) };
}

const written = new WeakMap();
const firstJob = /\b(?:(?:no|zero) (?:prior |previous |work )?experience (?:is )?(?:required|needed|necessary)|(?:needs?|requires?) (?:no|zero) (?:prior |previous |work )?experience)\b(?!\s+(?:with|in|of|using|on)\b)/i;

// Keep proof from the advert separately from the compact values.
export function writtenExperience(job) {
  const saved = written.get(job);
  if (saved && saved.title === job.title && saved.description === job.description) return saved.result;
  const text = (job.title || "") + "\n" + (job.description || "");
  const requirement = experienceRequirement(text);
  let result = null;
  if (requirement) {
    const { minimum, line } = requirement;
    const range = [...line.matchAll(/\b(\d+(?:\.\d+)?)\s*(?:to|[-–—])\s*(\d+(?:\.\d+)?)(?!\s*\+)\s*(?:years?|yrs?|yoe)\b/gi)]
      .find(match => Number(match[1]) === minimum && Number(match[2]) >= minimum);
    const maximum = range && !/\bor\b.*\d+\+?\s*(?:years?|yrs?|yoe)/i.test(line) ? Number(range[2]) : null;
    result = { minimum, maximum, line, soft:/\b(?:typically|rough guide|usually|ideally)\b/i.test(line) };
  } else {
    const explicit = firstJob.exec(text);
    if (explicit) result = { minimum:0, maximum:null, line:explicit[0] };
  }
  written.set(job, { title:job.title, description:job.description, result });
  return result;
}

const compactMinimum = job => Math.max(job.years ?? -1, job.facts?.[1] ?? -1);
const yearsRead = new WeakMap();
const experienceWords = /\b(?:years?|yrs?|yoe)\b/i;
const yearClaim = new RegExp("\\b(" + count + ")\\)?(?:\\s*\\+|\\s*(?:to|[-–—])\\s*\\d+\\+?|\\s+(?:plus|or more))?\\s*" + unit + "\\b", "gi");

export function advertisedMinimum(job) {
  const minimum = compactMinimum(job);
  const description = job.description;
  if (!description && (job.years !== undefined || job.facts)) return minimum < 0 ? null : minimum;
  const cached = yearsRead.get(job);
  if (cached && cached.description === description && cached.minimum === minimum) return cached.value;
  // A legacy list can disagree with the posting. Skip parsing its requirements unless a higher figure is possible.
  const possible = minimum < 0 ? experienceWords.test(description) || firstJob.test(description) || experienceWords.test(job.title) || firstJob.test(job.title) :
    [...description.matchAll(yearClaim)].some(([, count]) => value(count) > minimum);
  const highest = possible ? Math.max(minimum, writtenExperience(job)?.minimum ?? -1) : minimum;
  const answer = highest < 0 ? null : highest;
  yearsRead.set(job, { description, minimum, value:answer });
  return answer;
}

export function advertisedExperience(job) {
  const written = writtenExperience(job);
  const minimum = Math.max(compactMinimum(job), written?.minimum ?? -1);
  if (minimum < 0) return null;
  if (written?.minimum === minimum) return written;
  return { minimum, maximum:job.years === minimum && job.yearsMax >= minimum ? job.yearsMax : null };
}

const rankedFacts = new WeakMap();
export function rankingOverrides(job) {
  if (!job.facts) return;
  const packed = job.facts[1] ?? -1;
  if (!job.description && (job.years ?? -1) <= packed) return;
  if (rankedFacts.has(job)) return rankedFacts.get(job);
  const minimum = advertisedMinimum(job), years = minimum !== null && minimum > packed ? minimum : undefined;
  const onlyCountries = job.description && newRemoteCountryScope(job);
  const indiaAreas = job.description && !job.indiaAreas && indiaWorkAreas(job);
  const overrides = years === undefined && !onlyCountries && !indiaAreas ? undefined : {
    ...(years === undefined ? {} : { years }), ...(onlyCountries ? { onlyCountries } : {}), ...(indiaAreas ? { indiaAreas } : {}),
  };
  rankedFacts.set(job, overrides);
  return overrides;
}

export function experienceLimitText(maximum) {
  return maximum === 0 ? "Showing jobs that ask for no experience." :
    "Showing jobs with a listed minimum of " + maximum + (maximum === 1 ? " year" : " years") + " of experience or less.";
}
