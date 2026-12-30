import assert from "node:assert/strict";
import test from "node:test";
import { publicPage } from "../server/discovery.js";
import { exchangeRates } from "../server/exchange.js";
import { restoreCurrency } from "../server/listingFacts.js";
import { statedPay, structuredPay } from "../server/payFacts.js";
import { localCurrency, recentRates } from "../src/jobs/currency.js";
import { compactPay, displayPay, paysAtLeast } from "../src/jobs/pay.js";
import { day } from "../src/jobs/freshness.js";
import { jobSlug } from "../src/jobs/publicLinks.js";

const date = "2026-12-10", now = Date.parse(date) + day;
const rates = { GBP:.8, INR:80, EUR:.9, CAD:1.5, JPY:150, MXN:20 };
const exchange = { date, rates };
const show = (pay, currency = "USD", location) => displayPay({ pay, location }, { currency, exchange });

test("automatic currency uses a known time zone, then an explicit locale region, then USD", () => {
  assert.equal(localCurrency("in", "en-US"), "INR");
  assert.equal(localCurrency("uk", "en-CA"), "GBP");
  assert.equal(localCurrency("", "fr-CA"), "CAD");
  assert.equal(localCurrency("", "de-DE"), "EUR");
  assert.equal(localCurrency("", "en"), "USD");
  assert.equal(localCurrency("", "?"), "USD");
});

test("one conversion covers both ends of a range and keeps the period and qualifiers", () => {
  assert.deepEqual(show("£40,000 – £48,000", "INR"), { label:"≈₹40L–₹48L", currency:"INR", date });
  assert.equal(compactPay(show("£40,000 – £48,000", "INR").label), "≈₹40–48L");
  assert.equal(show("₹16,00,000 – ₹24,00,000").label, "≈$20K–$30K");
  assert.equal(show("₹16–24 LPA").label, "≈$20K–$30K");
  assert.equal(show("OTE · €4.500 – €5.400 per month").label, "OTE ≈$5,000–$6,000 a month");
  assert.equal(show("From £16/hour").label, "From ≈$20 an hour");
  assert.equal(show("90,000–108,000 EUR").label, "≈$100K–$120K");
  assert.deepEqual(show("£20–£30 per hour", "GBP"), { label:"£20–£30 an hour", currency:"GBP" });
  assert.equal(show("$20–$30 per day", "GBP").label, "≈£16–£24 a day");
});

test("a dollar sign does not override an explicit currency", () => {
  for (const input of ["CA$150K – CA$180K", "C$150K – $180K", "$150K–$180K CAD", "CAD $150K–$180K"]) {
    assert.equal(show(input).label, "≈$100K–$120K", input);
    assert.equal(show(input, "CAD").label, "CA$150K–CA$180K");
    assert.equal(paysAtLeast(input, { sign:"$", amount:140000 }), false);
  }
  const description = "Mexico Monthly Pay Range\n$60,000—$75,000 MXN";
  const pay = statedPay(description);
  assert.equal(pay, "MXN 60,000 – MXN 75,000 per month");
  assert.equal(show(pay).label, "≈$3,000–$3,750 a month");
  assert.equal(show("MX$600K – MX$800K").label, "≈$30K–$40K");
  assert.equal(show("$90K", "USD", "Remote, Brazil; Remote, Mexico").label, "$90K");
  assert.equal(restoreCurrency({ pay:"$60,000 – $75,000 per month", description }).pay, pay);
  assert.equal(restoreCurrency({ pay:"$80,000", description }).pay, "$80,000");
  assert.equal(structuredPay([{ title:"Monthly", currency_type:"MXN", min_cents:6000000, max_cents:7500000 }]), pay);
  assert.equal(show("$90K", "USD", "New Mexico, USA").label, "$90K");
  assert.equal(show("$90K", "USD", "Mexico").label, "");
  assert.equal(show("¥15M", "USD", "Tokyo, Japan").label, "≈$100K");
});

test("unknown ranges never produce a made-up estimate, and a missing target falls back to USD", () => {
  for (const pay of ["See pay ranges in description", "$0–$100", "£100–€110", "¥15M", "$100–$50", null])
    assert.equal(show(pay, "INR").label, "", pay);
  assert.equal(show("£80K", "AUD").label, "≈$100K");
  assert.equal(show("A$100K").label, "");
  assert.equal(displayPay({ pay:"$100K" }, { currency:"INR", exchange:null }).label, "$100K");
  assert.equal(displayPay({ pay:"£80K" }, { currency:"GBP", exchange:null }).label, "£80K");
  assert.equal(displayPay({ pay:"£80K" }, { currency:"USD", exchange:null }).label, "");
  assert.equal(recentRates(exchange, now + 6 * day), null);
  assert.equal(recentRates(exchange, now - 2 * day), null);
});

test("one dated rate request for the collection ignores bad quotes and never keeps stale rates", async () => {
  const rows = Object.entries(rates).map(([quote, rate]) => ({ quote, rate, date, base:"USD" }));
  const read = async url => {
    assert.equal(url, "https://api.frankfurter.dev/v2/rates?base=USD&date=" + date);
    return Response.json([...rows, { ...rows[0], rate:0 }, { ...rows[0], rate:-1 },
      { ...rows[0], base:"EUR", rate:7 }, { ...rows[0], date:"2026-12-09", rate:8 },
      { ...rows[0], quote:"BTC" }, { ...rows[0], rate:"bad" }]);
  };
  assert.deepEqual(await exchangeRates(now, null, read), exchange);
  let failed = 0;
  const offline = async () => { failed++; throw new Error("offline"); };
  assert.equal(await exchangeRates(now, exchange, offline), exchange);
  assert.equal(failed, 0);
  assert.equal(await exchangeRates(now + day, exchange, offline), exchange);
  assert.equal(await exchangeRates(now + 6 * day, exchange, offline), null);
  assert.equal(failed, 2);
  assert.equal(await exchangeRates(now + day, exchange, async () => Response.json([])), exchange);
});

test("shared directory, feeds and public job pages agree on dollars and show the original in context", async () => {
  const posted = new Date(now).toISOString();
  const job = { id:"greenhouse:airbnb:123", company:"Acme", title:"Designer", pay:"£40,000 – £48,000", posted,
    location:"London, UK", url:"https://job-boards.greenhouse.io/airbnb/jobs/123", description:"Design and test prototypes." };
  const catalog = { meta:{ checked:posted, exchange }, index:async () => [job], listing:async () => job };
  for (const view of ["directory", "rss", "job"]) {
    const { body } = await publicPage({ view, slug:jobSlug(job) }, catalog, now);
    assert.ok(body.includes("≈$50K–$60K"), view);
    if (view === "job") assert.ok(body.includes("Listed as " + job.pay + " · USD estimate, 10 Dec 2026"));
  }
});
