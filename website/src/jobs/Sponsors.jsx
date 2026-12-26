import React from "react";
import { current, linkTo, sponsors } from "./sponsors.js";
import "./sponsors.css";

// `VITE_SPONSOR_SKETCH=1 vite build` fills every place with a plain stand-in, to look at before anyone has paid. Never for a release.
const sketch = import.meta.env?.VITE_SPONSOR_SKETCH && ["main", "supporter", "supporter", "supporter", "card", "gift"].map((place, i) =>
  ({ place, name:i ? "Logo" : "Your logo", url:"https://example.com/", line:"One line about what they do", from:"2000-01-01", until:"2999-01-01" }));
export const now = () => current(sketch || sponsors);

export const Sponsor = ({ item, className = "", children }) => <a className={className} href={linkTo(item)} target="_blank" rel="sponsored noopener noreferrer" aria-label={item.name + (item.place === "gift" ? ", free for you" : ", sponsor")}>
  {children}{item.logo ? <img src={item.logo} alt="" loading="lazy" /> : <b>{item.name}</b>}
</a>;

// Under the first thing everyone sees. With nobody in it there is one open place, never a row of empty ones.
export function SponsorStrip({ ask, quiet }) {
  const { main, supporter } = now(), any = main.length + supporter.length > 0;
  if (quiet && !any) return null;
  return <section className="paid" aria-label="Sponsors">
    <p><b>Free for everyone looking for work.</b> Sponsors help it stay that way.</p>
    {any ? <>
      {main.map(item => <Sponsor key={item.name} item={item} className="slot main"><span>Main sponsor</span></Sponsor>)}
      {supporter.map((item, i) => <Sponsor key={i} item={item} className="slot" />)}
    </> : <button className="slot open" onClick={ask}><b>This place is open.</b><span>The first sponsor’s name goes here, on the first screen everyone sees.</span></button>}
    <button className="pill black" onClick={ask}>Sponsor JustHireMe</button>
  </section>;
}

// Between two rows of jobs. Never in their colours, so nobody takes it for one, and it says what it is.
export function SponsorCard() {
  const { card, gift } = now(), item = card[0] || gift[0];
  return item ? <aside className="between"><Sponsor item={item}><span>{item.place === "gift" ? "Free for you" : "Sponsor"}</span></Sponsor><p>{item.line}</p></aside> : null;
}
