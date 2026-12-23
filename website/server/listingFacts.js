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

// Keep the employer's currency, period and distinctions between base and
// variable pay. Don't turn a location-specific band into a universal salary.
const range = /([$£€₹])\s?\d+(?:,\d+)*(?:\.\d+)?[kK]?\s*(?:to|[-–—])\s*\1?\s?\d+(?:,\d+)*(?:\.\d+)?[kK]?\b(?:[ \t]+(?:USD|CAD|AUD|NZD|SGD|GBP|EUR|INR)\b)?(?:[ \t]*(?:per |\/)(?:year|month|week|day|hour|yr|hr)\b)?/gi;
const label = /\b(?:base pay|pay (?:hiring )?range|salary|wage notice|compensation range|on[- ]target earnings|total targeted cash|cash compensation|OTE)\b/i;
function payRange(text) {
  const ranges = [...text.matchAll(range)];
  for (const match of ranges) {
    const prefix = text.slice(Math.max(0,match.index-320),match.index).trim().replace(/\bU\.S\./gi,"US").split(/\n\n|[.!?] +/).at(-1);
    if (!label.test(prefix) || /\b(?:budget|funding|revenue|equity grant|deal size|accounts?|reimbursement|allowance|quota)\b/i.test(prefix)) continue;
    const amount = match[0].replace(/\s+/g," ");
    // Placeholder bands ($1–$1) and small figures under annual headings
    // are common. Never guess a missing hourly period or lakh multiplier.
    if (/^.\s?\d{1,3}(?:\.\d{1,2})?\s*(?:to|[-–—])/i.test(amount) &&
        !/(?:per |\/)(?:hour|hr|day|week)\b/i.test(amount)) continue;
    const suffix = text.slice(match.index+match[0].length,match.index+match[0].length+24);
    if (/^\s*(?:LPA|lakhs?|crores?|million|billion)\b/i.test(suffix)) continue;
    if (ranges.length > 1) return "See pay ranges in description";
    const heading = prefix.split("\n").at(-1).replace(/:$/,"").replace(/^• /,"");
    if (/\b(?:based hires|located in|based in|for (?:the )?[A-Z][a-z]+ (?:office|only)|zone \d+)\b/i.test(prefix) ||
        /^\s*(?:OTE )?(?:in|for) [A-Z]/.test(suffix))
      return "See local pay in description";
    if (/^\s*OTE\b/i.test(suffix) && /\bbase\b/i.test(prefix)) return "See pay in description";
    const kind = /\b(?:on[- ]target earnings|OTE)\b/i.test(prefix) ? "OTE" :
      /total targeted cash/i.test(prefix) ? "Target cash" :
      /\bbase (?:pay|salary)\b/i.test(prefix) ? "Base" : "";
    const shortLabel = heading.length <= 28 && label.test(heading) && !/\b(?:from|of|is|to|the)\b/i.test(heading);
    return [shortLabel ? heading : kind,amount].filter(Boolean).join(" · ");
  }
  // "Zone A $95,000–$152,000, Zone B …": real pay, but not one number.
  if (ranges.length > 1 && /\b(?:pay zones?|pay ranges?|salary ranges?|zone [A-D1-4])\b/i.test(text) &&
      ranges.every(match => /\d{2,3},\d{3}/.test(match[0]))) return "See pay ranges in description";
}

export function listingFacts(job) {
  if (!job.description || job.provider === "reviewed") return job;
  const fields = {};
  if (!job.pay) {
    const pay = payRange(job.description);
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
