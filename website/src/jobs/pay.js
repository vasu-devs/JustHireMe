// Employers write pay in dozens of ways: "Base Pay Range · $95,000—$130,000 CAD",
// "$153K – $170K • Offers Equity", "€85.000—€105.000 EUR". A card has room for
// one short range. The opened job keeps the employer's own words.
const sign = "(?:CA|US|AU|A|C|S|SG|HK|NZ|R)?[$€£₹¥₱]|(?:SGD|SEK|NOK|DKK|CHF|PLN|CZK|HUF|RON|ILS|AED|SAR|HKD|NZD|AUD|CAD|USD|EUR|GBP|INR|BRL|MXN|ZAR|KRW|THB|MYR|PHP|IDR)(?=\\s?\\d)";
// "L" and "Cr" are lakh and crore: ₹30L is ₹3,000,000.
const unit = "((?:[kKmML]|[Ll]akh|Cr)(?![a-z]))?";
const amounts = new RegExp("(" + sign + ")\\s?(\\d[\\d.,]*)\\s?" + unit + "(?:\\s*(?:to|[-–—])\\s*(?:" + sign + ")?\\s?(\\d[\\d.,]*)\\s?" + unit + ")?");
const units = { k:1000, m:1000000, l:100000, lakh:100000, cr:10000000 };
const signs = { USD:"$", EUR:"€", GBP:"£", INR:"₹" };
const number = (text, unit = "") => {
  // Indian figures group in twos before the last three: 64,10,100.
  const plain = text.replace(/[.,]+$/, "").replace(/^\d{1,2}(?:,\d{2})+,\d{3}$/, all => all.replace(/,/g, "")).replace(/[.,](?=\d{3}(?:\D|$))/g, "").replace(",", ".");
  return Number(plain) * (units[unit.toLowerCase()] || 1);
};
const tenth = value => String(Math.round(value * 10) / 10);
const short = (value, sign) => sign === "₹" && value >= 100000 ? tenth(value / 100000) + "L" : value >= 1000000 ? tenth(value / 1000000) + "M" :
  value >= 10000 ? tenth(value / 1000) + "K" : value < 1000 && value % 1 ? value.toFixed(2) : value.toLocaleString("en");

const labels = new Map();
export function payLabel(pay) {
  if (!pay) return "";
  if (!labels.has(pay)) labels.set(pay, label(pay));
  return labels.get(pay);
}
function label(pay) {
  const found = amounts.exec(pay);
  if (!found) return "";
  const [, written, first, unit, last, lastUnit] = found, sign = signs[written] || written;
  const low = number(first, unit || (number(first) < 1000 ? lastUnit : "")), high = last ? number(last, lastUnit) : low;
  if (!(low > 0) || !(high >= low)) return "";
  const rest = pay.slice(found.index + found[0].length);
  const currency = sign === "$" ? /^\s*(CAD|AUD|SGD|NZD|HKD)\b/.exec(rest)?.[1] : "";
  const period = /^\s*(?:[A-Z]{3}\s*)?(?:per |an? |\/\s?)(hour|hr|day|week|month)\b/i.exec(rest)?.[1]?.toLowerCase().replace("hr", "hour");
  const code = /^[A-Z]{3}$/.test(sign);
  return [/\b(?:OTE|on[- ]target)\b/i.test(pay.slice(0, found.index)) && "OTE",
    sign + (code ? " " : "") + short(low, sign) + (high > low ? "–" + (code ? "" : sign) + short(high, sign) : ""), currency, period && "an hour|a day|a week|a month".split("|").find(text => text.endsWith(period))].filter(Boolean).join(" ");
}

// What a posting pays in a year, at the top of its first range. Without "an hour" or "a month" the size of the figure has to say it.
const yearly = { hour:2080, hr:2080, day:260, week:52, month:12, annum:1, year:1, yr:1 };
const per = /\b(hour|hr|day|week|month|annum|year|yr)(?:ly)?\b|\b(annual)/i;
const large = /^(?:(?:CA|US|AU|A|C|S|SG|HK|NZ)?\$|[£€]|USD|EUR|GBP|CHF|CAD|AUD|SGD|NZD)$/;
const inAYear = (value, period) => period ? value * yearly[period] : value >= 15000 ? value : value < 200 ? value * 2080 : 0;
const best = new Map();
function topPay(pay) {
  if (!best.has(pay)) {
    const found = amounts.exec(pay), [, sign, first, unit, last, lastUnit] = found || [];
    const said = per.exec(pay)?.[1]?.toLowerCase(), top = found && (last ? number(last, lastUnit) : number(first, unit));
    // "Annual Salary · $45/hour" is by the hour, and "$150,000 a month" is a slip.
    best.set(pay, found ? { sign, amount:inAYear(top, top >= 15000 && /^(?:hour|hr|day|week)$/.test(said) ? undefined : said) } : null);
  }
  return best.get(pay);
}

// "20 lpa", "150k", "$100,000", "$30 an hour": the least someone would take.
const money = [
  /(?:₹|\brs\.?|\binr)?\s?(\d+(?:\.\d+)?)(?:\s?(?:-|–|to)\s?\d+(?:\.\d+)?)?\s?\+?\s?(lpa|lakhs?|lacs?|crores?|cr)\b(?:\s?(?:per|an?|\/|p\.?a\.?)\s?(?:annum|year)?)?/,
  /([$£€₹]|\b(?:usd|eur|gbp|inr|rs\.?)\s?)\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m|l)?\b(?:\s?(?:-|–|to)\s?[$£€₹]?\s?\d[\d,.]*\s?[kml]?\b)?/,
  /(?<![\d.,-])(?!401)()(\d{2,3})\s?(k)\b/,
  /(?<![\d.,-])()(\d{2,3},\d{3}|\d{1,2},\d{2},\d{3}|[1-9]\d{4,6})(?![\d.,-])()/,
];
const around = String.raw`(?:\b(?:above|over|more than|at least|min(?:imum)?|paying|pays?|salary|package|ctc|earn(?:ing)?)(?: (?:of|above|over))?\s*)?`;
export function payAsked(typed) {
  for (const [i, pattern] of money.entries()) {
    const found = new RegExp(around + pattern.source + String.raw`\s*\+?(?:\s*(?:\/|per|an?)\s?(hour|hr|day|week|month|annum|year|yr)\b|\s*(?:salary|package|ctc|plus)\b)?`).exec(typed);
    if (!found) continue;
    let sign, amount, period;
    if (!i) { sign = "₹"; amount = Number(found[1]) * (/^cr/.test(found[2]) ? 1e7 : 1e5); }
    else {
      sign = found[1].trim().replace(/^rs\.?$|^inr$/, "₹").replace("usd", "$").replace("eur", "€").replace("gbp", "£");
      amount = number(found[2], found[3] || ""); period = found[4];
      // Only rupees are quoted in tens of thousands a month.
      if (!sign && period === "month" && amount >= 10000) sign = "₹";
      amount = inAYear(amount, period);
    }
    if (!amount) continue;
    return { sign, amount, said:found[0].trim(), rest:typed.slice(0, found.index) + " " + typed.slice(found.index + found[0].length) };
  }
}
export function paysAtLeast(pay, { sign, amount }) {
  const top = pay && topPay(pay);
  if (!top || top.amount < amount) return false;
  const own = top.sign.replace("INR", "₹").replace(/^(?:US)?\$$|^USD$/, "$").replace("EUR", "€").replace("GBP", "£");
  if (top.sign === "$" && /\bmexic|\b(?:MXN|COP|CLP|ARS)\b/i.test(pay)) return false;
  return sign ? own === sign : large.test(top.sign);
}
