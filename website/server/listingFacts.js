import { indiaWorkAreas, remoteCountryScope } from "../src/jobs/intent.js";
import { writtenExperience } from "../src/jobs/searchLimits.js";
import { plainTitle } from "../src/jobs/titles.js";
import { statedPay } from "./payFacts.js";

// Only fill missing filters from explicit statements about this position.
// A distributed team, a hybrid cloud or benefits for full-time staff say
// nothing about the particular opening.
const work = /(?:#\s?(?:LI\s?-\s?)?|\b(?:workplace(?: type)?|work (?:model|arrangement|mode|type|setting)|working model|job type|location)\s*:\s*(?:[\p{L} ,]{0,30}[ ,(–-])?|\b(?:(?:this|the) (?:role|position|job|opportunity) (?:is|will be|can be) (?:an? )?(?:\p{Lu}{2,3} - )?|this is an? (?=(?:[\w-]+,? ){0,3}(?:role|position|job|opportunity|internship)\b)|(?:in|for) this (?=(?:fully )?[\w-]+ (?:role|position|job)\b)))(?:(?:full[- ]time|permanent|fully|100%|primarily),? (?:and )?){0,2}(hybrid|on[- ]?site|in[- ]office|remote)\b(?![- ](?:or|and|access|support|teams?|cloud|architecture|infrastructure|interviews?|training|first|until|for the first)\b)/giu;
const follows = /\b(?:this (?:role|position|job|team)|you(?:['’]ll| will)?|position will be|role)\b[^.;\n]{0,90}\b(?:follows?|works?|working|offers?|on|in|with)\s+(?:a|our|the opportunity for a)\s+(hybrid)\s+(?:work(?:ing)?\s+)?(?:schedule|model|arrangement|environment|setup|basis|pattern)\b/gi;
const alone = /^[•*\-–\s]*(hybrid|remote|on[- ]?site)(?: (?:work|working|role|position))?[\s.]*$/gim;
const count = "(\\d|one|two|three|four|five)(?:\\s?(?:[-–]|to|or)\\s?(?:\\d|two|three|four|five))?\\+?";
const officeDays = new RegExp("\\b(?:in|from|at|into)[- ](?:the |our |an? |your )?(?:[\\p{L}.,-]+ ){0,4}offices?\\b(?! hours)[^.;\\n]{0,40}?\\b" + count + "\\s+(?:\\p{L}+ )?days?\\s?(?:\\/|per|an?|each|every)\\s?week|" +
  "\\b" + count + "\\s+(?:\\p{L}+ )?days?(?:\\s?(?:\\/|per|an?|each|every)\\s?week)?\\s+(?:(?:working|work|onsite|on-site|in[- ]person)\\s+)?(?:in|from|at)[- ](?:the |our |an? |your )?(?:[\\p{L}.,-]+ ){0,4}(?:offices?|studio|hub)\\b(?:\\s?(?:\\/|per|an?|each|every)\\s?week)?", "giu");
const hours = /(?:\b(?:employment type|job type|hours|commitment)\s*:\s*|\bthis (?:is an? )?(?:permanent,? )?)(full[- ]time|part[- ]time)\b(?=\s+(?:position|role|job)\b|[ \t]*$)/gim;
const modes = { hybrid:"Hybrid", remote:"Remote", fullyremote:"Remote", onsite:"On-site", inoffice:"On-site", fulltime:"Full-time", parttime:"Part-time" };
const mode = word => modes[word.toLowerCase().replace(/[- ]/g, "")];

function unique(text, pattern) {
  let result;
  for (const match of text.matchAll(pattern)) {
    const value = mode(match[1]);
    if (result && result !== value) return;
    result = value;
  }
  return result;
}

// "Three days a week in our Dublin office" is hybrid, and five is on-site. "Lunch at the office 3 days a week" is lunch.
function workMode(title, text) {
  const found = new Set();
  for (const pattern of [work, follows, alone]) for (const match of text.matchAll(pattern)) if (!/\bor\b/i.test(match[0])) found.add(mode(match[1]));
  for (const match of text.matchAll(officeDays)) {
    const line = text.slice(text.lastIndexOf("\n", match.index) + 1, match.index + match[0].length + 30);
    if (/\b(?:lunch|lunches|meals?|snacks?|food|breakfast|gym|clinic|customers?|clients?|if you|for roles|roles based|hybrid (?:roles|employees)|typically|some)\b/i.test(line)) continue;
    const days = match[1] || match[2];
    found.add(/^(?:5|five)$/i.test(days) ? "On-site" : "Hybrid");
  }
  const named = /(?:^|[(\[|,–—-]\s*)((?:fully )?remote|hybrid|on[- ]?site)(?:\s*[)\]|,–—-]|\s*$)/i.exec(title || "")?.[1];
  if (named) return mode(named);
  // A hybrid role names its days in the office, and may have weeks away from it.
  if (found.size === 2 && found.has("Hybrid") && !found.has("Remote")) return "Hybrid";
  return found.size === 1 ? [...found][0] : undefined;
}

// Previously collected ranges could lose the peso code and look like US dollars.
// Only restore it when the posting gives the same numbers with an explicit code.
export function restoreCurrency(job) {
  if (!job.pay?.startsWith("$") || !/\d\s*(?:MXN|COP|CLP|ARS|BRL)\b/.test(job.description)) return job;
  const pay = statedPay(job.description, name => (job.location || "").toLowerCase().includes(name.toLowerCase()));
  return /^(?:MXN|COP|CLP|ARS|BRL) /.test(pay) && pay.replace(/[A-Z]{3} /g, "$") === job.pay ? { ...job, pay } : job;
}

export function listingFacts(listing) {
  const { called, years, yearsMax, only, onlyCountries, indiaAreas, ...job } = restoreCurrency(listing);
  const name = job.title && plainTitle(job.title, job.location), fields = name === job.title ? {} : { called:name };
  if (!job.description || job.provider === "reviewed") return { ...job, ...fields };
  // The years of experience it asks for. Null says the posting was read and doesn't name any.
  const experience = writtenExperience(listing);
  fields.years = experience?.minimum ?? null;
  if (experience?.maximum != null) fields.yearsMax = experience.maximum;
  if (!job.pay) {
    const pay = statedPay(job.description, name => (job.location || "").toLowerCase().includes(name.toLowerCase()));
    if (pay) fields.pay = pay;
  }
  if (job.workplace === "Not listed") {
    const where = workMode(job.title, job.description);
    if (where && !/\b(?:remote|hybrid|on[- ]?site)\s*(?:(?:or|and)\b|\/)\s*(?:remote|hybrid|on[- ]?site)\b|\b(?:not (?:a |an )?|no |cannot be |ineligible for )(?:fully )?(?:remote|hybrid|on[- ]?site)\b|\b(?:remote|hybrid|on[- ]?site) (?:is )?not (?:available|permitted|allowed)/i.test(job.description))
      fields.workplace = where;
  }
  if (job.commitment === "Other") {
    const type = unique(job.description,hours);
    if (type) fields.commitment = type;
  }
  const result = { ...job, ...fields }, scope = remoteCountryScope(result);
  if (scope !== undefined) {
    const multiple = scope?.includes("; ");
    result.only = multiple ? null : scope;
    if (multiple) result.onlyCountries = scope;
  }
  const areas = indiaWorkAreas(result);
  if (areas) result.indiaAreas = areas;
  const names = Object.keys(result);
  return names.length === Object.keys(listing).length && names.every(name => result[name] === listing[name]) ? listing : result;
}
