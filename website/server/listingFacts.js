import { statedPay } from "./payFacts.js";

// Only fill missing filters from explicit statements about this position.
// A distributed team, a hybrid cloud or benefits for full-time staff say
// nothing about the particular opening.
const work = /(?:#LI-|\b(?:workplace(?: type)?|work (?:model|arrangement|mode)|working model|location)\s*:\s*|\b(?:this (?:role|position|job) (?:is|will be|can be) (?:a |an )?|this is an? (?=(?:fully )?[\w-]+ (?:role|position|job)\b))(?:fully |100% )?)(hybrid|on[- ]?site|remote)\b(?![- ](?:or|access|support|teams?|cloud|architecture|infrastructure|interviews?|training|first)\b)/gi;
const hours = /(?:\b(?:employment type|job type|hours|commitment)\s*:\s*|\bthis (?:is an? )?(?:permanent,? )?)(full[- ]time|part[- ]time)\b(?=\s+(?:position|role|job)\b|[ \t]*$)/gim;
const modes = { hybrid:"Hybrid", remote:"Remote", onsite:"On-site", fulltime:"Full-time", parttime:"Part-time" };

function unique(text, pattern) {
  let result;
  for (const match of text.matchAll(pattern)) {
    const value = modes[match[1].toLowerCase().replace(/[- ]/g,"")];
    if (result && result !== value) return;
    result = value;
  }
  return result;
}

export function listingFacts(job) {
  if (!job.description || job.provider === "reviewed") return job;
  const fields = {};
  if (!job.pay) {
    const pay = statedPay(job.description, name => (job.location || "").toLowerCase().includes(name.toLowerCase()));
    if (pay) fields.pay = pay;
  }
  if (job.workplace === "Not listed") {
    const mode = unique(job.description,work);
    if (mode && !/\b(?:remote|hybrid|on[- ]?site)\s*(?:(?:or|and)\b|\/)\s*(?:remote|hybrid|on[- ]?site)\b|\b(?:not (?:a |an )?|no |cannot be |ineligible for )(?:fully )?(?:remote|hybrid|on[- ]?site)\b|\b(?:remote|hybrid|on[- ]?site) (?:is )?not (?:available|permitted|allowed)/i.test(job.description))
      fields.workplace = mode;
  }
  if (job.commitment === "Other") {
    const type = unique(job.description,hours);
    if (type) fields.commitment = type;
  }
  return Object.keys(fields).length ? {...job,...fields} : job;
}
