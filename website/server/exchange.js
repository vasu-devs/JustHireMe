import { payCurrencies, recentRates } from "../src/jobs/currency.js";
import { day } from "../src/jobs/freshness.js";

// One public table for the whole collection. Yesterday is the last complete UTC day.
// Never tell the rate provider which salary, location or currency someone is looking at.
export async function exchangeRates(now, previous, request = fetch) {
  const date = new Date(now - day).toISOString().slice(0, 10);
  const prior = recentRates(previous, now);
  if (prior?.date === date) return prior;
  try {
    const response = await request("https://api.frankfurter.dev/v2/rates?base=USD&date=" + date,
      { signal:AbortSignal.timeout(5000), redirect:"error" });
    if (!response.ok) return prior;
    const rates = {};
    for (const { base, quote, rate, date:observed } of await response.json()) {
      if (base === "USD" && quote !== "USD" && payCurrencies.includes(quote) && observed === date && Number.isFinite(rate) && rate > 0)
        rates[quote] = rate;
    }
    return rates.EUR && rates.GBP && rates.INR ? { date, rates } : prior;
  } catch { return prior; }
}
