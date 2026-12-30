import React, { useEffect, useMemo, useState } from "react";
import { kinds } from "./Application.jsx";
import { Apply, Pay, Where, posted } from "./Board.jsx";
import { withEvidence } from "./fit.js";
import { gist, headline, howMany, reasonFor } from "./gist.js";
import { Icon } from "./Icon.jsx";
import { postingKey } from "./openingLinks.js";
import { Picker } from "./Picker.jsx";
import { placeLabel } from "./places.js";
import { Requirement } from "./Requirement.jsx";
import { Posting } from "./Posting.jsx";

const known = value => value && value !== "Not listed" && value !== "Other";
const Tick = () => <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 6.6L4.9 9.4 10 3" /></svg>;

// The same role is often open in several places. Each has its own page to apply on.
export function Places({ job, openings, choose }) {
  const seen = new Map();
  const options = openings.map(item => {
    const name = [placeLabel(item.location) || item.location, openings.some(other => other.workplace !== item.workplace) && known(item.workplace) && item.workplace].filter(Boolean).join(", ");
    seen.set(name, (seen.get(name) || 0) + 1);
    return [item.id, seen.get(name) > 1 ? name + " (" + seen.get(name) + ")" : name];
  });
  return <Picker label="Choose a location" value={job.id} options={options} onChange={id => choose(openings.find(item => item.id === id))} />;
}

// A job someone pressed: what overlaps, what doesn't, what to know, then apply. The posting itself waits until it's wanted.
export function Opened({ role, job, board, Mark, busy, close, choose, save, applied, write, more, addResume, allFrom, waiting, absent, progress, pass }) {
  const [proof, setProof] = useState(null), [reading, setReading] = useState(!!progress && !job.is_open), personal = !!board?.personal;
  // Once it has been sent, applying is no longer the thing to do.
  const sent = !!progress && !!job.track?.stage && job.track.stage !== "Interested";
  const compared = useMemo(() => personal ? withEvidence(job, board) : job, [job, board, personal]);
  const { have, want, watch, proof:lines } = useMemo(() => gist(compared, personal ? board.profile : undefined), [compared]);
  const reason = personal && reasonFor(compared.fit), transfer = reason?.transfer;
  useEffect(() => setProof(null), [job.id]);
  const notes = [job.stale && "We couldn’t recheck this opening. Confirm it on their site", ...watch].filter(Boolean);
  return <article className="paper" tabIndex={-1} aria-label={job.title}>
    <div className="over-head">
      <Mark company={job.company} />
      <p><b>{job.company}</b><Where role={{ job, openings:[job] }} /></p>
      <button className="pill soft round" aria-label="Close this job" title="Close" onClick={close}><Icon name="clear" /></button>
    </div>
    <h2>{headline(job)}</h2>
    <div className="over-facts">
      <Pay job={job} detail />
      {job.posted && <span>{posted(job.posted)}</span>}
      {role.openings.length > 1 && <span className="over-places">{howMany(role.openings)} <Places {...{ job, choose }} openings={role.openings} /></span>}
    </div>
    {progress}
    {progress && !job.is_open && <p>{"This job has left our list, and " + job.company + " may still be hiring for it." + (job.description ? " Here is the copy you saved." : "")}</p>}
    {progress && job.outside && !job.description && <p>Add the description under Edit details, and your résumé is compared with it.</p>}
    {job.guidance?.map(({ label, proof }) => <p key={label}><b>{label}</b>{proof && proof !== job.location && " " + proof.replace(/^[-•]\s*/, "")}</p>)}
    {reason && <section className="match-story">
      <h3>Why this fits</h3>
      <p><b>Your résumé</b> “{reason.line}”</p>
      {reason.posting && <p><b>The role</b> “{reason.posting}”</p>}
      {reason.activity && !reason.posting && !compared.description && <p><b>The role</b> {reason.activity}</p>}
      {transfer && <p className="transfer">Your {transfer.from} experience may help here. The posting mentions <b>{transfer.to}</b>, which we couldn’t find on your résumé.</p>}
      {reason.otherTransfers?.map(({ transfer, line }) => <p className="transfer" key={transfer.from}>
        Your {transfer.from} experience may help with <b>{transfer.to}</b>.{line !== reason.line && <> “{line}”</>}
      </p>)}
      {reason.skill && <p>The posting mentions {reason.skill}.</p>}
    </section>}
    {have.length > 0 && <section>
      <h3>You have{lines.size > 0 && !proof && <span>Press one to see where your résumé says so.</span>}</h3>
      <div className="skills-row">{have.map(name => lines.has(name) ? <button key={name} className="skill" aria-pressed={proof === name} onClick={() => setProof(proof === name ? null : name)}><Tick />{name}</button> :
        <span key={name} className="skill"><Tick />{name}</span>)}</div>
      {proof && <p className="over-proof" role="status">{lines.get(proof)}</p>}
    </section>}
    {!job.description && !job.facts && job.is_open && !job.outside && <p role="status">{waiting ? "Reading the posting…" : "The posting didn’t load. It’s on " + job.company + "’s own page."}</p>}
    {want.length > 0 && <section>
      <h3>{have.length ? "They also want" : "They want"}</h3>
      <div className="skills-row">{want.map(name => <span key={name} className="skill want">{name}</span>)}</div>
    </section>}
    {notes.length > 0 && <section><h3>Heads up</h3>{notes.map(note => <p key={note}>{note}.</p>)}</section>}
    {!personal && board && <button className="over-link" onClick={addResume}>{want.length ? "Add your résumé to see which of this you have" : "Add your résumé to see how it fits you"}</button>}
    <div className="over-do">
      {(sent && job.is_open || !job.is_open && postingKey(job.url)) && job.url && <a className="pill soft" href={job.url} target="_blank" rel="noopener noreferrer">{(job.is_open ? "See it at " : "Check it at ") + job.company}</a>}
      {!sent && job.is_open && job.url && <Apply job={job} applied={applied}>Apply<span className="at">{" at " + job.company}</span></Apply>}
      {!progress && <button className="pill soft save-job" disabled={busy} aria-pressed={!!job.saved} onClick={() => save(job)}><Icon name="saved" filled={job.saved} /><span>{job.saved ? "Saved" : "Save"}</span></button>}
      {pass && <button className="pill soft" onClick={() => pass(role)}>Not for me</button>}
      {more}
    </div>
    <section aria-label="Write for this job">
      <h3>Write it for me<span>Free, and made in this browser.</span></h3>
      <div className="skills-row">{kinds.map(([kind, hint]) => {
        const kept = board?.documents.has(job.id + ":" + kind);
        return <button key={kind} className="skill want" disabled={!board} aria-label={kind} title={kept ? "Open your draft" : hint} data-saved={kept || undefined} onClick={() => write(job, kind)}>{kept && <Tick />}{kind}</button>;
      })}</div>
    </section>
    {(job.description || !job.outside) && <div className="over-posting" data-open={reading || undefined}>
      <button className="over-link" aria-expanded={reading} onClick={() => setReading(!reading)}>The whole posting<Icon name="down" /></button>
      {reading && <div>{job.description ? <>{!job.outside && job.is_open && <Requirement key={job.id} description={job.description}/>}<Posting text={job.description} /></> : <p role="status">{absent ? "It didn’t load. It’s on " + job.company + "’s own page." : waiting ? "Loading the description…" : "It didn’t load. Close this job and open it again to retry."}</p>}</div>}
    </div>}
    {allFrom && <button className="over-link" onClick={() => allFrom(job.company)}>{"More at " + job.company}</button>}
  </article>;
}

// Someone back from an employer's page is asked once. The answer is the only record they need to keep.
export function DidYouSend({ job, answer }) {
  const [back, setBack] = useState(false);
  useEffect(() => {
    setBack(false);
    if (!job) return;
    // The new tab takes a moment to open, and this one can report itself in view until it does.
    const from = performance.now(), look = () => { if (document.visibilityState === "visible" && performance.now() - from > 800) setBack(true); };
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => { document.removeEventListener("visibilitychange", look); window.removeEventListener("focus", look); };
  }, [job]);
  return job && back && <div className="did-you" role="status">
    <span>Did you send it to {job.company}?</span>
    <button className="pill black" onClick={() => answer(true)}>Yes</button>
    <button className="pill soft" onClick={() => answer(false)}>No</button>
  </div>;
}
