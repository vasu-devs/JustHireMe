// What a posting pays, from the employer's own words or their structured ranges. Nothing here is worked out:
// a span over several places is the lowest and the highest figure they give, and it says so.
const codes = "USD|CAD|AUD|NZD|SGD|HKD|GBP|EUR|INR|CHF|SEK|NOK|DKK|PLN|AED|MXN|COP|CLP|ARS|BRL";
const symbols = { USD:"$", CAD:"$", AUD:"$", NZD:"$", SGD:"$", HKD:"$", GBP:"£", EUR:"€", INR:"₹" };
const dollars = { US:"USD", CA:"CAD", C:"CAD", AU:"AUD", A:"AUD", NZ:"NZD", S:"SGD", SG:"SGD", HK:"HKD", MX:"MXN", R:"BRL" };
const sign = String.raw`(?:(?:\b(US|CA|C|AU|A|NZ|SG|S|HK|MX|R))?([$£€₹])|\b(${codes})(?=\s?\d))`;
const figure = String.raw`(\d{1,3}(?:[,.'’ ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s?([kK]\b)?`;
const plainSign = sign.replace(/\((?!\?)/g, "(?:");
const after = String.raw`(?:\s?\(?(${codes})\b\)?)?(?:\s*(?:gross|base|OTE|before tax)\b)?(?:\s*(?:\/|per|an?|each)\s?(hour|hr|day|week|month|annum|year|yr)\b|\s*(hourly|monthly|annually|p\.?a\.?|per annum)(?![a-z]))?`;
const range = new RegExp(sign + String.raw`\s?` + figure + String.raw`(?:\s?(?:${codes})\b)?(?:\s*(?:\/|per )\s?(?:hour|hr|year|yr|month)\b)?\s*(?:to|and|[-–—]+)\s*(?:${plainSign})?\s?` + figure + after, "gi");
const single = new RegExp(sign + String.raw`\s?` + figure + String.raw`(\+)?` + after, "gi");
const label = /\b(?:base pay|pay (?:hiring )?ranges?|hiring ranges?|salary|salaries|wage(?: notice)?|pay rate|rate of pay|hourly (?:rate|pay|range)|compensation (?:range|band|for this)|on[- ]target earnings|total targeted cash|cash compensation|base compensation|annual (?:base|compensation)|remuneration|OTE|(?:pay|paid|rate|starts? at|starting at)[^.\n]{0,40}$)/i;
// Money that isn't a wage, in the same breath as the figure.
const other = /\b(?:budget|funding|funded|raised|revenue|valuation|equity grant|deal size|deals|accounts?|reimburse(?:ment|d)?|allowance|quota|bonus(?:es)?|stipend|contribut\w*|sign(?:ing|-on)|referral|insurance|pension|tuition|credit|grant|fund|401|donat\w*|savings?|spend(?:ing)?|portfolio|ARR|transactions?|customers?|worth|discount|commission(?:s)? (?:of|up)|assets|loans?|processed|voucher|wellness|coverage|deductible)\b/i;
const number = text => Number(/[,.'’ ]\d{3}(?:\D|$)/.test(text) ? text.replace(/[.,]\d{1,2}$/, "").replace(/[^\d]/g, "") : text.replace(",", "."));
const periods = { hr:"hour", hourly:"hour", yr:"year", annum:"year", annually:"year", "per annum":"year", pa:"year", "p.a.":"year", "p.a":"year", monthly:"month" };
const spoken = value => value >= 1000 ? Math.round(value).toLocaleString("en-US") : Number.isInteger(value) ? String(value) : value.toFixed(2);

// How often a figure is paid. "$39.15" can't be a year's pay, whatever the heading above it says. "₹65" could be anything.
function paidPer(low, high, said, currency) {
  if (said === "hour" || said === "day" || said === "week") return high < 5000 ? said : null;
  if (high < 150 && low >= 5 && said !== "month") return /^(?:USD|CAD|AUD|NZD|GBP|EUR)$/.test(currency) ? "hour" : null;
  if (said === "month") return high >= 300 ? "month" : null;
  return low >= 10000 ? "year" : null;
}
const written = ({ low, high, currency, per }) => {
  const mark = symbols[currency] || currency + " ";
  return mark + spoken(low) + (high > low ? " – " + mark + spoken(high) : "") + (currency && !["USD", "GBP", "EUR", "INR"].includes(currency) && symbols[currency] ? " " + currency : "") + (per === "year" ? "" : " per " + per);
};
// One line for all the ranges of a posting: where they differ by place, from the lowest to the highest.
function together(ranges) {
  const base = ranges.filter(item => !item.target), kept = base.length ? base : ranges, [first] = kept;
  if (!first) return "";
  const same = kept.filter(item => item.currency === first.currency && item.per === first.per);
  // Three jobs in one posting can be $20 and $200 an hour. That isn't a range.
  const low = Math.min(...same.map(item => item.low)), high = Math.max(...same.map(item => item.high));
  const differs = same.some(item => item.low !== first.low || item.high !== first.high);
  if (differs && high > low * 4) return "See pay ranges in description";
  return (first.target ? "OTE · " : "") + written({ ...first, low, high }) + (differs || kept.length > same.length ? " · depends on the place or level" : "");
}

export function structuredPay(ranges) {
  const found = [];
  for (const { title = "", blurb = "", min_cents, max_cents, currency_type } of ranges || []) {
    const low = min_cents / 100, high = max_cents / 100;
    if (!(low > 1) || !(high >= low) || !new RegExp("^(?:" + codes + ")$").test(currency_type)) continue;
    const per = paidPer(low, high, /\bhour/i.test(title) ? "hour" : /\bmonth/i.test(title) ? "month" : /\b(?:day|daily)\b/i.test(title) ? "day" : /\bweek/i.test(title) ? "week" : undefined, currency_type);
    if (per) found.push({ low, high, currency:currency_type, per, target:/\b(?:OTE|on[- ]target|target(?:ed)? (?:cash|earnings|compensation))\b/i.test(title) && !/\bbase\b/i.test(title) });
  }
  return together(found);
}

export function statedPay(text, inside = () => false) {
  const found = [];
  let local = false;
  const take = (match, low, high, open) => {
    const start = match.index, end = start + match[0].length;
    const before = text.slice(Math.max(0, start - 320), start).trim().split(/\n\s*\n/).at(-1), near = before.split(/[.!?](?=\s)|\n/).at(-1), next = text.slice(end, end + 60);
    if (!label.test(before.replace(/\bU\.S\./gi, "US").split(/[.!?] +(?=[A-Z])/).slice(-2).join(". ")) && !/^[^.\n]{0,30}\b(?:base salary|salary|base pay|annual base)\b/i.test(next)) return;
    if (other.test(near.slice(-90)) && !/\b(?:salary|base pay|pay range|hourly|wage)\b[^.\n]{0,60}$/i.test(near) || /^\s*(?:million|billion|bn|m\b|mm\b|\+? (?:in|of) )/i.test(next) || /^\s*(?:LPA|lakhs?|crores?)\b/i.test(next)) return;
    const [, prefix, mark, code] = match, tail = match.at(-3), said = (match.at(-2) || match.at(-1) || "").toLowerCase();
    const listed = mark === "$" ? tail?.toUpperCase() || dollars[prefix?.toUpperCase()] || /\b(CAD|AUD|SGD|NZD|HKD|MXN|COP|CLP|ARS|BRL)\b/.exec(near + next.slice(0, 12))?.[1] || "USD" : code?.toUpperCase() || { "£":"GBP", "€":"EUR", "₹":"INR" }[mark];
    const per = paidPer(low, high, periods[said] || said || (/\bhour(?:ly)?\b/i.test(near) ? "hour" : /\bmonth(?:ly)?\b/i.test(near) ? "month" : undefined), listed);
    if (!per || !(low > 0) || !(high >= low) || open && !said && !/\b(?:salary|starts? at|starting at|base pay|pay rate|rate of pay)\b[^.\n]{0,40}$/i.test(near)) return;
    // "For Spain based hires" says nothing to someone in Berlin.
    const only = /\b[Ff]or ([A-Z][\w ]{2,24}?)[- ]based (?:hires|employees|candidates)\b|\b(?:located|based) in ([A-Z][\w ]{2,24})\b/.exec(near);
    if (only && !inside(only[1] || only[2])) { local = true; return; }
    found.push({ low, high, currency:listed, per, target:/\b(?:OTE|on[- ]target earnings|total targeted cash|target cash)\b/i.test(near.slice(-80) + match[0]) && !/\bbase\b[^.\n]{0,40}$/i.test(near) });
  };
  const spans = [];
  for (const match of text.matchAll(range)) {
    const [low, high] = [[match[4], match[5]], [match[6], match[7]]].map(([value, k]) => number(value) * (k ? 1000 : 1));
    spans.push([match.index, match.index + match[0].length]);
    take(match, match[5] || !match[7] || low >= 1000 ? low : low * 1000, high);
  }
  if (!found.length && !local) for (const match of text.matchAll(single)) {
    if (spans.some(([from, to]) => match.index >= from && match.index < to)) continue;
    const value = number(match[4]) * (match[5] ? 1000 : 1), lead = text.slice(Math.max(0, match.index - 40), match.index);
    // "86,400 - $108,000": the sign is only on the second one.
    const first = /(\d{1,3}(?:,\d{3})+(?:\.\d\d)?)\s*(?:[-–—]|to)\s*$/.exec(lead), low = first && number(first[1]);
    take(match, low && low <= value ? low : value, value, true);
    if (found.length) { if (match[6] || /^\s*[-–—]\s*[$£€]/.test(text.slice(match.index + match[0].length)) || /\b(?:from|starts? at|starting at|starting (?:salary|pay|rate))\b[^.\n]{0,20}$/i.test(lead)) found[0].open = true; break; }
  }
  if (found.length) return (found[0].open ? "From " : "") + together(found);
  return local ? "See local pay in description" : "";
}
