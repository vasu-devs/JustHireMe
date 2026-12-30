import React from "react";
import { current, linkTo, sponsors } from "./sponsors.js";
import neon from "./support/powered-by-neon.svg?inline";
import exa from "./support/exa.png?inline";
import "./sponsors.css";

// `VITE_SPONSOR_SKETCH=1 vite build` fills every place with a plain stand-in, to look at before anyone has paid. Never for a release.
const sketch = import.meta.env?.VITE_SPONSOR_SKETCH && ["main", "supporter", "supporter", "supporter", "card", "gift"].map((place, i) =>
  ({ place, name:i ? "Logo" : "Your logo", url:"https://example.com/", line:"One line about what they do", from:"2000-01-01", until:"2999-01-01" }));
export const now = () => current(sketch || sponsors);

export const Sponsor = ({ item, className = "", children }) => <a className={className} href={linkTo(item)} target="_blank" rel="sponsored noopener noreferrer" aria-label={item.name + (item.place === "gift" ? ", free for you" : ", sponsor")}>
  {children}{item.logo ? <img src={item.logo} alt="" loading="lazy" /> : <b>{item.name}</b>}
</a>;

// Project credits don't buy a placement or give visitors an offer to redeem.
export function ProjectSupport() {
  return <div className="project-support">
    <a href="https://neon.com/" target="_blank" rel="sponsored noopener noreferrer">
      <img src={neon} alt="Powered by Neon" width="175" height="40" />
    </a>
    <a href="https://exa.ai/" target="_blank" rel="sponsored noopener noreferrer">
      <span>API credits from <img src={exa} alt="" width="21" height="20" /><b>Exa</b></span>
    </a>
  </div>;
}

export function SponsorStrip({ ask, quiet }) {
  const { main, supporter } = now(), any = main.length + supporter.length > 0;
  if (quiet && !any) return null;
  return <section className="paid" aria-label="Project support">
    <p><b>Free for everyone looking for work.</b> These teams help keep it that way.</p>
    {main.map(item => <Sponsor key={item.name} item={item} className="slot main"><span>Main sponsor</span></Sponsor>)}
    {supporter.map((item, i) => <Sponsor key={i} item={item} className="slot" />)}
    {!quiet && <ProjectSupport />}
    <button className="pill black" onClick={ask}>Sponsor JustHireMe</button>
  </section>;
}

// Between two rows of jobs. Never in their colours, so nobody takes it for one, and it says what it is.
export function SponsorCard() {
  const { card, gift } = now(), item = card[0] || gift[0];
  return item ? <aside className="between"><Sponsor item={item}><span>{item.place === "gift" ? "Free for you" : "Sponsor"}</span></Sponsor><p>{item.line}</p></aside> : null;
}
