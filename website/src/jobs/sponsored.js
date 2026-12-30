import { useEffect, useState } from "react";
import { maxSourceBytes, writingInstructions } from "./writingInstructions.js";

const local = { credentials:"omit", redirect:"error", referrerPolicy:"no-referrer", cache:"no-store" };

// Only feature availability is shared. No job, account, search or draft identifies the check.
let available;
export function useSponsoredAI(check = true) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (!check) return;
    let active = true;
    available ??= fetch("/api/assist", { ...local, signal:AbortSignal.timeout(5000) })
      .then(async res => res.ok && (await res.json())?.enabled === true)
      .catch(() => false);
    available.then(value => { if (active) setEnabled(value); });
    return () => { active = false; };
  }, [check]);
  return check && enabled;
}

export const tooLong = (kind, text) => new TextEncoder().encode(text).length > maxSourceBytes(kind);
const errors = {
  400:"Check for contact details or credentials and remove them before sending.",
  413:"Shorten the text before sending it.",
  429:"The free writing limit has been reached. Try again later or keep working on this device.",
  503:"Free writing is unavailable right now. You can still work on this device.",
};

export async function sponsoredWrite(kind, source, signal, send = fetch) {
  if (!writingInstructions(kind) || typeof source !== "string" || !source.trim()) throw new Error("Review the text first.");
  if (tooLong(kind,source)) throw new Error(errors[413]);
  const res = await send("/api/assist", {
    ...local, method:"POST", signal, headers:{ "Content-Type":"application/json" },
    body:JSON.stringify({ kind, source }),
  });
  if (!res.ok) throw new Error(errors[res.status] || "No complete suggestion was returned. Try again later.");
  const result = await res.json();
  if (typeof result?.text !== "string" || !result.text.trim() || result.text.length > 16000)
    throw new Error("No complete suggestion was returned. Your original is unchanged.");
  return result.text.trim();
}
