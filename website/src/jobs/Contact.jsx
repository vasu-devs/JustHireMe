import React, { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon.jsx";
import { PageTop } from "./PageTop.jsx";
import { Sheet } from "./Forms.jsx";
import { merge } from "./gist.js";
import { SponsorPage } from "./SponsorPage.jsx";
import "./contact.css";

export function DesktopLink() {
  return <a className="desktop-link" href="/desktop/"><Icon name="laptop" />Desktop app</a>;
}

export function Coffee() {
  return <a className="support-link" href="https://buymeacoffee.com/vasu.devs" target="_blank" rel="noopener noreferrer">
    <Icon name="coffee" />Buy me a coffee<Icon name="outward" />
  </a>;
}

export function Contact({ back, sponsor, jobs }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const heading = useRef(null), form = useRef(null), [idea, setIdea] = useState("");
  const facts = useMemo(() => sponsor && jobs?.length ? { jobs:merge(jobs).length, employers:new Set(jobs.map(job => job.company)).size } : null, [sponsor, jobs]);
  // The place they pressed is the start of their message.
  function ask(place) {
    if (place) setIdea(text => !text.trim() || text === place + ". " || /^[^.]{3,40}\. $/.test(text) ? place + ". " : text);
    form.current?.scrollIntoView({ behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block:"start" });
    form.current?.querySelector("input").focus({ preventScroll:true });
  }
  const title = sponsor ? "Sponsor JustHireMe" : "Post a job";
  useEffect(() => {
    const previous = document.title;
    document.title = sponsor ? title : "JustHireMe · " + title;
    return () => { document.title = previous; };
  }, [title, sponsor]);
  // Once a sponsor's message is in, the thank-you is what they should see. Everywhere else a page starts at its name.
  useEffect(() => {
    const thanks = sponsor && receipt && document.querySelector(".receipt");
    heading.current?.focus({ preventScroll:!!thanks });
    if (thanks) thanks.scrollIntoView({ block:"center" });
  }, [receipt]);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    setBusy(true);
    try {
      const response = await fetch(sponsor ? "/api/sponsor" : "/api/submit-job", { method: "POST", headers: { "Content-Type": "application/json" },
        credentials: "omit", referrerPolicy: "strict-origin", body: JSON.stringify(values), signal: AbortSignal.timeout(15000) });
      const result = await response.json();
      if (response.status === 201 && result.id) setReceipt(result.id);
      else setError(result.error || "We couldn’t confirm receipt. Please email us.");
    } catch {
      setError("We couldn’t confirm receipt. Check your connection or email us.");
    } finally { setBusy(false); }
  }

  const receiptOr = receipt ? <div className="receipt" role="status">
    {sponsor && <h3>Thank you. We have it.</h3>}
    <p>{sponsor ? "We’ll read it and answer at your work email." : "We’ll review the opening before it appears on the board."} Keep this reference for any questions.</p>
    <code>{receipt}</code>
    <button onClick={() => { setReceipt(""); setIdea(""); }}>{sponsor ? "Send another inquiry" : "Submit another job"}</button>
  </div> : <form onSubmit={submit} ref={form}>
    <div className="pair">
      <label>Company<input name="company" required maxLength={100} autoComplete="organization" /></label>
      <label>Work email<input name="email" required type="email" maxLength={200} autoComplete="email" /></label>
    </div>
    {sponsor ? <>
      <label>Your name<input name="name" required maxLength={100} autoComplete="name" /></label>
      <label>What do you have in mind?<textarea spellCheck name="message" rows={4} maxLength={1200} required value={idea} onChange={event => setIdea(event.target.value)}
        placeholder="What you make, which place you’d like, and from when." /></label>
    </> : <>
      <label>Job title<input name="title" maxLength={140} required placeholder="e.g. Product analyst" /></label>
      <label>Location<input name="location" maxLength={160} required placeholder="e.g. Bengaluru, hybrid or remote in India" /></label>
      <label>Link to the opening<input type="url" required pattern="https://.+" title="Use the full HTTPS link to this specific job"
        name="url" maxLength={1200} placeholder="https://…" /></label>
    </>}
    <input type="hidden" name="website" value="" />
    <label className="permission"><input type="checkbox" name="authorized" value="yes" required />
      {sponsor ? "You can contact me about this sponsorship." : "I’m authorised to submit this opening for the company."}</label>
    <p className="form-note">{sponsor ? "Asking costs nothing." : "We review each job before publishing."} We keep submissions for up to 30 days. Your email stays private.</p>
    {error && <p role="alert">{error}</p>}
    <button className="primary" disabled={busy}>{busy ? "Submitting…" : sponsor ? "Send" : "Submit for review"}<Icon name="arrow" /></button>
  </form>;
  if (sponsor) return <SponsorPage {...{ facts, ask, heading, back }}>{receiptOr}</SponsorPage>;
  return <main className="page contact-page">
    <PageTop title={receipt ? "Submission received" : title} heading={heading} leave={back} />
    <div className="contact-layout">
      <section>
        {!receipt && <p>List a job for free. Share the opening from your careers page so candidates can apply directly with you.</p>}
        {receiptOr}
      </section>
      <aside>
        <h2>Contact us</h2>
        <p>Questions, corrections or a role that’s already filled? Send us the job link and we’ll take a look.</p>
        <a id="contact-email" href="mailto:pls@justhireme.ai"><Icon name="mail" />pls@justhireme.ai</a>
        <h2>Support JustHireMe</h2>
        <p>Help fund the board as a company or leave a personal tip.</p>
        <a className="other-form" href="#sponsor"><Icon name="sponsor" />Sponsor JustHireMe<Icon name="arrow" /></a>
        <Coffee />
      </aside>
    </div>
  </main>;
}

const visitKey = "justhireme.lastBoardCheck";
export function clearVisit() {
  try { localStorage.removeItem(visitKey); } catch { /* Storage may be disabled. */ }
}

// Whether anyone has used the board here before. Without storage there is no telling.
export function lastVisit() {
  try { return localStorage.getItem(visitKey); } catch { return null; }
}

export function CatalogInfo({ catalog, filters, change, since }) {
  const { jobs, checked } = catalog;
  useEffect(() => {
    try {
      if (checked > (localStorage.getItem(visitKey) || "")) localStorage.setItem(visitKey, checked);
    } catch { /* Browsing without persistent storage still works. */ }
  }, [checked]);
  const fresh = React.useMemo(() => since ? jobs.filter(job => job.firstSeen > since).length : 0, [jobs, since]);
  return <>
    {(fresh > 0 || filters.since) && <button className="adjacent" aria-pressed={Boolean(filters.since)}
      onClick={() => change({ since: filters.since ? "" : since })}>
      {fresh.toLocaleString()} new since your last visit{filters.since && <Icon name="clear" />}</button>}
  </>;
}
