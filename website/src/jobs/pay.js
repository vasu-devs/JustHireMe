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
  value >= 10000 ? tenth(value / 1000) + "K" : value.toLocaleString("en");

export function payLabel(pay) {
  const found = amounts.exec(pay || "");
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
