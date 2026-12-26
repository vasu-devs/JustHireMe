import React from "react";
import { Icon } from "./Icon.jsx";
import { Sponsor, now } from "./Sponsors.jsx";
import { places } from "./sponsors.js";

const ways = [
  ["main", "Main sponsor", "One at a time. Your logo under the first thing everyone sees, and at the top of our GitHub page.", "#43b0ff"],
  ["supporter", "Supporter", "Four at a time. Your logo beside the main sponsor’s, on the site and on GitHub.", "#a48dff"],
  ["card", "A card between the jobs", "Never in a job’s colours, and always marked Sponsor.", "#46dd86"],
  ["gift", "Something useful, free", "No budget? Give people looking for work a course, credits or a tool, and we’ll show it.", "#ff82c6"],
];
const never = ["A better place for a job. Matches come from the résumé and nothing else.", "Anyone’s résumé. It stays on their own device, so we don’t have it either.",
  "An ad that hides what it is. Every paid place says Sponsor.", "A flattering number. You get the real visitor count, every month."];

// Each place drawn small, so there is no guessing where a name would go.
const Drawing = ({ place }) => <span className="drawing" data-place={place} aria-hidden="true"><i /><i /><i /><i /><i /></span>;

export function SponsorPage({ facts, ask, heading, back, children }) {
  const taken = now(), all = [...taken.main, ...taken.supporter, ...taken.card], gifts = taken.gift;
  return <main className="page sponsor-page">
    <section className="sponsor-top">
      <div>
        <h1 tabIndex={-1} ref={heading}>Help keep the job hunt free.</h1>
        <p>JustHireMe reads employers’ own hiring pages every night and shows people the jobs that want what they’ve already done. They never pay for it. Sponsors can.</p>
        <div><button className="pill black" onClick={() => ask()}>Ask about sponsoring</button><span>or write to <a href="mailto:pls@justhireme.ai?subject=Sponsoring%20JustHireMe">pls@justhireme.ai</a></span></div>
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
      return <button key={place} style={{ "--k":colour }} onClick={() => ask(name)}>
        <Drawing place={place} /><b>{name}</b><span>{text}</span><em>{left < 1 ? "Taken for now" : places[place] > 1 && place !== "gift" ? left + " open" : "Open"}</em>
      </button>; })}</div>
    <div className="sponsor-two">
      <section><h2>What money can’t buy here</h2><ul>{never.map(text => <li key={text}>{text}</li>)}</ul></section>
      <section><h2>Our sponsors</h2>
        {all.length ? <div className="paid">{all.map((item, i) => <Sponsor key={i} item={item} className="slot" />)}</div> : <p>Nobody yet. You’d be the first, and we’d remember it.</p>}
        {gifts.length > 0 && <><h2>Free for people looking for work</h2><ul>{gifts.map(item => <li key={item.name}><Sponsor item={item} /> {item.line}</li>)}</ul></>}
      </section>
    </div>
    <section className="sponsor-ask"><h2>Write to us</h2><p>Tell us who you’d like to reach. We’ll agree the place, the dates and the price by email.</p>{children}</section>
  </main>;
}
