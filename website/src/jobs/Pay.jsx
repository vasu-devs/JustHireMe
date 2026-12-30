import React, { createContext, useContext, useMemo, useState } from "react";
import { localCurrency, payCurrencies, recentRates } from "./currency.js";
import { compactPay, displayPay } from "./pay.js";
import { Picker } from "./Picker.jsx";

export const PayContext = createContext(null);
const key = "jhm-pay-currency";
function storedChoice() {
  try {
    const code = localStorage.getItem(key);
    return payCurrencies.includes(code) ? code : "";
  } catch { return ""; }
}

export function useCurrency(table) {
  const [choice, setChoice] = useState(storedChoice);
  const [local] = useState(localCurrency);
  return useMemo(() => ({
    currency:choice || local, local, choice, exchange:recentRates(table),
    change(code) {
      setChoice(code);
      try { code ? localStorage.setItem(key, code) : localStorage.removeItem(key); }
      catch { /* Storage is optional. The choice still works in this tab. */ }
    },
  }), [table, choice, local]);
}

const dates = new Intl.DateTimeFormat("en-GB", { day:"numeric", month:"short", year:"numeric", timeZone:"UTC" });
const dateText = date => dates.format(new Date(date));

export function PaySetting() {
  const { currency, local, choice, change, exchange } = useContext(PayContext);
  const names = new Intl.DisplayNames(["en"], { type:"currency" });
  const options = [["", "Automatic (" + local + ")"], ["USD", "USD · US Dollar"],
    ...payCurrencies.filter(code => code !== "USD").map(code => [code, code + " · " + names.of(code)])];
  return <section className="settings-row pay-setting">
    <h2>Pay currency</h2>
    <div>
      <p>Automatic uses your device’s time zone and region. You can choose a different currency here.</p>
      <Picker label="Pay currency" options={options} value={choice} onChange={change} />
      <p>{!exchange ? "Recent rates are unavailable. We’ll show US dollars where possible."
        : currency !== "USD" && !exchange.rates[currency] ? "No recent " + currency + " rate. We’ll show US dollars where possible."
        : "≈ marks an estimate using rates from " + dateText(exchange.date) + "."} Open a job to see the employer’s figure.</p>
    </div>
  </section>;
}

export function usePay(job) {
  const context = useContext(PayContext);
  const { label, currency, date } = displayPay(job, context);
  const note = date ? "Listed as " + job.pay + " · " + currency + " estimate, " + dateText(date)
    : label && /[•·+]/.test(job.pay) ? "Listed as " + job.pay : "";
  return { label, short:compactPay(label), note };
}

// The detail view always keeps the employer's own words, including any caveats.
export function PayFact({ job }) {
  const { label, note } = usePay(job);
  return note ? <>{label}<small className="pay-note">{note}</small></> : job.pay || "Not listed";
}
