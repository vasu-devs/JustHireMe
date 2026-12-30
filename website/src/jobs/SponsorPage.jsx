import React, { useEffect, useMemo, useRef, useState } from "react";
import { merge } from "./gist.js";
import { Icon } from "./Icon.jsx";
import { ProjectSupport, Sponsor, now } from "./Sponsors.jsx";
import { places } from "./sponsors.js";

const ways = [
  ["main", "Main sponsor", "One at a time. Your logo under the first thing everyone sees, and at the top of our GitHub page.", "#43b0ff"],
  ["supporter", "Supporter", "Four at a time. Your logo beside the main sponsor’s, on the site and on GitHub.", "#a48dff"],
  ["card", "A card between the jobs", "Never in a job’s colours, and always marked Sponsor.", "#46dd86"],
  ["gift", "Something useful, free", "No budget? Give people looking for work a course, credits or a tool, and we’ll show it.", "#ff82c6"],
];
const never = ["A better place for a job. Matches come from the résumé and nothing else.", "Anyone’s résumé. Sponsoring the board gives you no access to applicant information.",
  "An ad that hides what it is. Every paid place says Sponsor.", "A flattering number. You get the real visitor count, every month."];

// Each place drawn small, so there is no guessing where a name would go.
const Drawing = ({ place }) => <span className="drawing" data-place={place} aria-hidden="true"><i /><i /><i /><i /><i /></span>;

// An email reaches a person. It starts with what we need to know, and the place they pressed.
const address = "pls@justhireme.ai";
const write = place => "mailto:" + address + "?subject=" + encodeURIComponent("Sponsoring JustHireMe" + (place ? ": " + place : "")) +
  "&body=" + encodeURIComponent("What we make: \nWho we’d like to reach: \nThe place we’d like: " + (place || "") + "\nFrom when, and for how long: \n");

export function SponsorPage({ jobs, back }) {
  const heading = useRef(null), [copied, setCopied] = useState(false);
  const facts = useMemo(() => jobs?.length ? { jobs:merge(jobs).length, employers:new Set(jobs.map(job => job.company)).size } : null, [jobs]);
  useEffect(() => {
    const previous = document.title;
    document.title = "Sponsor JustHireMe";
    heading.current?.focus();
    return () => { document.title = previous; };
  }, []);
  useEffect(() => {
    if (!copied) return;
    const done = setTimeout(() => setCopied(false), 2400);
    return () => clearTimeout(done);
  }, [copied]);
  const taken = now(), all = [...taken.main, ...taken.supporter, ...taken.card], gifts = taken.gift;
  return <main className="page sponsor-page">
    <section className="sponsor-top">
      <div>
        <h1 tabIndex={-1} ref={heading}>Help keep the job hunt free.</h1>
        <p>JustHireMe reads employers’ own hiring pages every night and shows people the jobs that want what they’ve already done. They never pay for it. Sponsors can. Tell us who you’d like to reach, and we’ll agree the place, the dates and the price by email.</p>
        <div><a className="pill black" href={write()}>Write to us</a><span><b>{address}</b></span>
          <button className="pill soft" onClick={() => navigator.clipboard.writeText(address).then(() => setCopied(true), () => {})}><span className="either" aria-live="polite"><i style={{ visibility:copied ? "hidden" : "visible" }}>Copy</i><i style={{ visibility:copied ? "visible" : "hidden" }}>Copied</i></span></button></div>
      </div>
      <dl data-ready={!!facts || undefined}>
        <div><dt>open jobs today</dt><dd>{facts ? facts.jobs.toLocaleString() : "\u00a0"}</dd></div>
        <div><dt>employers hiring</dt><dd>{facts ? facts.employers.toLocaleString() : "\u00a0"}</dd></div>
        <div><dt>to look, match and apply</dt><dd>Free</dd></div>
        <div><dt>code anyone can read</dt><dd>Open</dd></div>
      </dl>
      <button className="leave" aria-label="Back to all jobs" title="Back to all jobs" onClick={back}><span>All jobs</span><Icon name="clear" /></button>
    </section>
    <h2>Where your name goes</h2>
    <div className="ways">{ways.map(([place, name, text, colour]) => { const left = places[place] - taken[place].length;
      return <a key={place} style={{ "--k":colour }} href={write(name)}>
        <Drawing place={place} /><b>{name}</b><span>{text}</span><em>{left < 1 ? "Taken for now" : places[place] > 1 && place !== "gift" ? left + " open" : "Open"}</em>
      </a>; })}</div>
    <div className="sponsor-two">
      <section><h2>What money can’t buy here</h2><ul>{never.map(text => <li key={text}>{text}</li>)}</ul></section>
      <section><h2>Who supports JustHireMe</h2>
        <ProjectSupport />
        <p>Neon hosts our job listings on its extended free plan. Exa gave us search API credits to test new ways to find openings.</p>
        {all.length > 0 && <><h2>Paid sponsors</h2><div className="paid">{all.map((item, i) => <Sponsor key={i} item={item} className="slot" />)}</div></>}
        {gifts.length > 0 && <><h2>Free for people looking for work</h2><ul>{gifts.map(item => <li key={item.name}><Sponsor item={item} /> {item.line}</li>)}</ul></>}
      </section>
    </div>
  </main>;
}
