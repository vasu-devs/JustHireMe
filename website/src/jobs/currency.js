import { homeCountry } from "./places.js";
import { day } from "./freshness.js";

// Use the same clock as the nearby jobs, then the browser's explicit region.
// Neither the job's address nor a place the person wants to move to is home.
const currencies = {
  us:"USD", uk:"GBP", gb:"GBP", in:"INR", ca:"CAD", au:"AUD", nz:"NZD", ch:"CHF", li:"CHF",
  se:"SEK", no:"NOK", dk:"DKK", pl:"PLN", cz:"CZK", hu:"HUF", ro:"RON", rs:"RSD", ba:"BAM",
  al:"ALL", mk:"MKD", md:"MDL", ua:"UAH", tr:"TRY", is:"ISK", il:"ILS", ae:"AED", sa:"SAR",
  qa:"QAR", eg:"EGP", ma:"MAD", za:"ZAR", ng:"NGN", ke:"KES", gh:"GHS", rw:"RWF", ug:"UGX",
  tz:"TZS", kw:"KWD", bh:"BHD", om:"OMR", kz:"KZT", jp:"JPY", kr:"KRW", cn:"CNY", hk:"HKD",
  tw:"TWD", sg:"SGD", my:"MYR", th:"THB", vn:"VND", ph:"PHP", id:"IDR", pk:"PKR", bd:"BDT",
  lk:"LKR", np:"NPR", mx:"MXN", br:"BRL", ar:"ARS", cl:"CLP", co:"COP", pe:"PEN", uy:"UYU",
};
for (const country of "at be bg cy de ee es fi fr gr hr ie it lt lu lv me mt nl pt si sk xk".split(" ")) currencies[country] = "EUR";
export const payCurrencies = [...new Set(Object.values(currencies))].sort();

export function localCurrency(country = homeCountry(), locale = globalThis.navigator?.language) {
  if (currencies[country]) return currencies[country];
  try { return currencies[new Intl.Locale(locale).region?.toLowerCase()] || "USD"; }
  catch { return "USD"; }
}

// Older saved boards have no rates. This dated copy follows the same expiry as a daily collection.
// https://api.frankfurter.dev/v2/rates?base=USD&date=2026-12-24
const initial = { date:"2026-12-24", rates:{
  AED:3.6725, ALL:83.76, ARS:1628.77, AUD:1.5378, BAM:1.8299, BDT:125.04, BHD:0.376, BRL:5.6546,
  CAD:1.436, CHF:0.86521, CLP:1015.55, CNY:6.6906, COP:3429.09, CZK:22.9, DKK:6.9966, EGP:53.894,
  EUR:0.93562, GBP:0.78252, GHS:11.9245, HKD:7.8427, HUF:342.97, IDR:18428, ILS:3.3108, INR:92.75,
  ISK:127.13, JPY:161.91, KES:129.99, KRW:1337.64, KWD:0.31122, KZT:460.88, LKR:333.15, MAD:10.3206,
  MDL:18.7732, MKD:57.663, MXN:19.9561, MYR:4.1636, NGN:1402.63, NOK:9.9514, NPR:148.59, NZD:1.858,
  OMR:0.3845, PEN:3.4889, PHP:64.17, PKR:277.16, PLN:4.1473, QAR:3.64, RON:5.0065, RSD:110.25,
  RWF:1478.96, SAR:3.75, SEK:10.511, SGD:1.3001, THB:34.018, TRY:51.542, TWD:33.069, TZS:2799.24,
  UAH:45.007, UGX:4331.96, UYU:41.364, VND:26052, ZAR:17.7546,
} };

export function recentRates(table = initial, now = Date.now()) {
  const age = now - Date.parse(table?.date);
  return age >= 0 && age < 7 * day && table.rates ? table : null;
}
