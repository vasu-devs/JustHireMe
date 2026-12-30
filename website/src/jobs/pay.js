import { payCurrencies } from "./currency.js";
import { readPlaces } from "./places.js";

// Parse the employer's first range once. Localisation only changes what we
// display. The posted amounts, pay period and search data remain intact.
const codes = payCurrencies.join("|");
const sign = "(?:(?:CA|US|AU|A|C|S|SG|HK|NZ|MX|R)?\\$|[€£₹¥₱]|(?:" + codes + ")(?=\\s?\\d))";
// "L" and "Cr" are lakh and crore: ₹30L is ₹3,000,000.
const unit = "((?:[km]|l(?:akh|pa)?|cr)(?![a-z]))?";
const amounts = new RegExp("(" + sign + ")\\s?(\\d[\\d.,]*)\\s?" + unit + "(?:\\s*(?:to|[-–—])\\s*(" + sign + ")?\\s?(\\d[\\d.,]*)\\s?" + unit + ")?", "i");
const trailing = new RegExp("\\b(\\d[\\d.,]*)\\s?" + unit + "(?:\\s*(?:to|[-–—])\\s*(\\d[\\d.,]*)\\s?" + unit + ")?\\s?(" + codes + ")\\b", "i");
const suffix = new RegExp("^\\s*\\(?(" + codes + ")\\b\\)?", "i");
const prefix = new RegExp("\\b(" + codes + ")\\s*$", "i");
const units = { k:1000, m:1000000, l:100000, lakh:100000, lpa:100000, cr:10000000 };
const signs = { USD:"$", EUR:"€", GBP:"£", INR:"₹" };
const symbols = { ...signs, CAD:"CA$", AUD:"A$", SGD:"S$", NZD:"NZ$", HKD:"HK$", MXN:"MX$", BRL:"R$", PHP:"₱", JPY:"¥" };
const currencies = Object.fromEntries(Object.entries(symbols).map(([code, symbol]) => [symbol, code]));
Object.assign(currencies, { "US$":"USD", "C$":"CAD", "AU$":"AUD", "SG$":"SGD" });
const number = (text, unit = "") => {
  // Indian figures group in twos before the last three: 64,10,100.
  const plain = text.replace(/[.,]+$/, "").replace(/^\d{1,2}(?:,\d{2})+,\d{3}$/, all => all.replace(/,/g, "")).replace(/[.,](?=\d{3}(?:\D|$))/g, "").replace(",", ".");
  return Number(plain) * (units[unit.toLowerCase()] || 1);
};
const tenth = value => String(Math.round(value * 10) / 10);
const short = (value, sign) => sign === "₹" && value >= 100000 ? tenth(value / 100000) + "L" : value >= 1000000 ? tenth(value / 1000000) + "M" :
  value >= 10000 ? tenth(value / 1000) + "K" : value < 1000 && value % 1 ? value.toFixed(2) : Math.round(value).toLocaleString("en");

const labels = new Map();
function range(pay) {
  if (!pay) return;
  if (!labels.has(pay)) labels.set(pay, parse(pay));
  return labels.get(pay);
}
function parse(pay) {
  const marked = amounts.exec(pay), found = marked || trailing.exec(pay);
  if (!found) return;
  const [written, first, unit, second, last, lastUnit] = marked
    ? found.slice(1) : [found[5], found[1], found[2], undefined, found[3], found[4]];
  const low = number(first, unit || (number(first) < 1000 ? lastUnit : "")), high = last ? number(last, lastUnit) : low;
  if (!(low > 0) || !(high >= low) || !Number.isFinite(high)) return;
  const lead = pay.slice(0, found.index), rest = pay.slice(found.index + found[0].length);
  const explicit = (suffix.exec(rest) || prefix.exec(lead))?.[1].toUpperCase();
  const codeOf = mark => {
    const symbol = mark.toUpperCase();
    if (symbol === "$" && explicit) return explicit;
    if (symbol === "¥") return explicit === "CNY" || explicit === "JPY" ? explicit : "¥";
    return currencies[symbol] || symbol;
  };
  const code = codeOf(written);
  const sameDollar = second === "$" && written.endsWith("$");
  if (second && !sameDollar && codeOf(second) !== code || explicit && explicit !== code) return;
  const mark = signs[written.toUpperCase()] || written.toUpperCase();
  const period = /^\s*(?:\(?[A-Z]{3}\)?\s*)?(?:(?:per |an? |\/\s?)(hour|hr|day|week|month)\b|(hourly|daily|weekly|monthly)\b)/i.exec(rest);
  const when = (period?.[1] || period?.[2] || /\b(hourly|daily|weekly|monthly)\b/i.exec(lead)?.[1] || "").toLowerCase();
  return { low, high, code, mark, bare:written === "$" && !explicit, from:/\bfrom\s*$/i.test(lead), ote:/\b(?:OTE|on[- ]target)\b/i.test(lead),
    period:when && (/^h/.test(when) ? "an hour" : /^d/.test(when) ? "a day" : /^w/.test(when) ? "a week" : "a month") };
}

function format({ low, high, ote, from, period }, mark, { factor = 1, suffix, estimate } = {}) {
  const code = /^[A-Z]{3}$/.test(mark), first = short(low * factor, mark), last = short(high * factor, mark);
  const value = mark + (code ? " " : "") + first + (last !== first ? "–" + (code ? "" : mark) + last : "");
  return [from && "From", ote && "OTE", estimate ? "≈" + value : value, suffix, period].filter(Boolean).join(" ");
}

export function payLabel(pay) {
  const item = range(pay);
  if (!item) return "";
  return format(item, item.mark, { suffix:item.mark === "$" && item.code !== "USD" && item.code });
}

// Keep the currency and pay period even on narrow cards.
export const compactPay = label => label.replace(/([^\d\s.≈]*)([\d.]+)([KML])–\1([\d.]+)\3/, "$1$2–$4$3").replace(/(\d)K/g, "$1k");

// A bare ¥ could be yen or yuan. Never estimate it from the reader's country.
export function displayPay(job, { currency = "USD", exchange } = {}) {
  const item = range(job.pay);
  if (!item) return { label:"" };
  // Older Mexico-only listings may have lost a trailing MXN. A cross-border
  // dollar range is still read as USD unless the employer gives another code.
  if (item.bare && /\bm[eé]xico\b/i.test(job.location) && readPlaces(job.location).places.every(place => place.country === "mx")) return { label:"" };
  const source = item.code !== "¥" ? item.code : /\b(?:japan|tokyo)\b/i.test(job.location) ? "JPY" : /\b(?:china|beijing|shanghai)\b/i.test(job.location) ? "CNY" : "";
  const rate = code => code === "USD" ? 1 : exchange?.rates?.[code];
  const valid = code => Number.isFinite(rate(code)) && rate(code) > 0;
  const target = source === currency || valid(currency) ? currency : "USD";
  if (source === target) return { label:format(item, symbols[target] || target), currency:target };
  if (!valid(source)) return { label:"" };
  const factor = rate(target) / rate(source);
  if (!Number.isFinite(item.high * factor) || item.low * factor < .005) return { label:"" };
  return { label:format(item, symbols[target] || target, { factor, estimate:true }), currency:target, date:exchange.date };
}

// What a posting pays in a year, at the top of its first range. Without "an hour" or "a month" the size of the figure has to say it.
const yearly = { hour:2080, hr:2080, day:260, week:52, month:12, annum:1, year:1, yr:1 };
const per = /\b(hour|hr|day|week|month|annum|year|yr)(?:ly)?\b|\b(annual)/i;
const large = /^(?:(?:CA|US|AU|A|C|S|SG|HK|NZ)?\$|[£€]|USD|EUR|GBP|CHF|CAD|AUD|SGD|NZD)$/;
const inAYear = (value, period) => period ? value * yearly[period] : value >= 15000 ? value : value < 200 ? value * 2080 : 0;
const best = new Map();
function topPay(pay) {
  if (!best.has(pay)) {
    const found = range(pay);
    const said = per.exec(pay)?.[1]?.toLowerCase(), top = found?.high;
    // "Annual Salary · $45/hour" is by the hour, and "$150,000 a month" is a slip.
    best.set(pay, found ? { sign:symbols[found.code] || found.code, amount:inAYear(top, top >= 15000 && /^(?:hour|hr|day|week)$/.test(said) ? undefined : said) } : null);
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
