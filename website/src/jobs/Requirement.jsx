import React, { useEffect, useRef, useState } from "react";
import { analyzePosting } from "./requirements.js";
import { sponsoredWrite, tooLong, useSponsoredAI } from "./sponsored.js";
import { SponsoredNotice } from "./Generation.jsx";

// Only the public posting is considered. This component never receives the applicant's profile.
export function Requirement({ description }) {
  const available = useSponsoredAI();
  const [source,setSource] = useState(null);
  const [reply,setReply] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const active = useRef(null);
  useEffect(() => () => active.current?.abort(),[]);
  if (!available) return null;
  function open() {
    const { qualifications, role } = analyzePosting({ title:"", description });
    const passage = (qualifications || role || description).trim().split("\n").filter(Boolean).slice(0,3).join("\n");
    setSource(passage.slice(0,1000).replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,"[removed]"));
  }
  function close() {
    active.current?.abort();
    active.current = null;
    setSource(null); setBusy(false); setReply(""); setError("");
  }
  async function explain() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true); setError("");
    try {
      const answer = await sponsoredWrite("Job requirement",source,AbortSignal.any([controller.signal,AbortSignal.timeout(35000)]));
      if (!controller.signal.aborted) setReply(answer);
    } catch (e) {
      if (!controller.signal.aborted) setError(e?.constructor === Error ? e.message : "Couldn’t get an explanation. Try again later.");
    } finally {
      if (active.current === controller) { active.current = null; setBusy(false); }
    }
  }
  if (source === null) return <button type="button" className="over-link" onClick={open}>Explain a requirement</button>;
  const long = tooLong("Job requirement",source);
  return <section className="writing-mode explain" aria-label="Explain a requirement">
    {reply ? <>
      <strong>From the posting</strong><p>{source}</p>
      <strong>AI explanation</strong><p role="status">{reply}</p>
      <p>Check the original wording with the employer.</p>
    </> : <>
      <label>Keep just the requirement you want explained
        <textarea spellCheck={false} rows={4} value={source} readOnly={busy} onChange={e=>{setSource(e.target.value);setError("");}}/>
      </label>
      <SponsoredNotice />
      {long && <p role="alert">Select a shorter excerpt.</p>}
      {error && <p role="alert">{error}</p>}
    </>}
    <div className="writing-actions">
      {!reply && <button type="button" disabled={busy || long || !source.trim()} onClick={explain}>{busy ? "Explaining…" : "Send to JustHireMe"}</button>}
      <button type="button" onClick={close}>{reply ? "Done" : "Cancel"}</button>
    </div>
  </section>;
}
