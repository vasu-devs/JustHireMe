import React, { useMemo, useState } from "react";

// Only offer shortcuts for sections explicitly labelled by the employer.
// Keep the whole posting available, in order, even with unfamiliar formatting.
const sections = [
  ["Responsibilities", /^(?:(?:key |your )?responsibilities|what you(?:'ll| will) do|what you'll work on)$/i],
  ["Qualifications", /^(?:(?:(?:required|minimum|basic|key) )?(?:qualifications|requirements)|what we're looking for|what you bring|who you are|must haves)$/i],
];

function parsePosting(text) {
  const blocks = [];
  for (const line of text.split(/\r?\n/).map(value => value.trim()).filter(Boolean)) {
    const name = line.replaceAll("’", "'").replace(/[?:]$/, "").replace(/^"(.+)"$/, "$1");
    const section = sections.find(([, pattern]) => pattern.test(name))?.[0];
    if (/^[-•*]\s+/.test(line)) {
      if (!blocks.at(-1)?.bullets) blocks.push({ bullets: [] });
      blocks.at(-1).bullets.push(line.slice(1).trim());
    } else if (section || /^(?:about (?:the role|us|ema|sarvam|almabase|composio)|the role|nice to have|preferred qualifications|benefits|bonus points)$/i.test(name)
      || (name.length <= 60 && /^[A-Z][A-Z \-&,/'()]+$/.test(name))) {
      blocks.push({ heading: line, section });
    } else blocks.push({ line });
  }
  return blocks;
}

export function Posting({ text = "" }) {
  const blocks = useMemo(() => parsePosting(text), [text]);
  const [selected, setSelected] = useState(null);
  const choices = sections.map(([label]) => label).filter(label =>
    blocks.some((block, i) => block.section === label && blocks[i + 1] && !blocks[i + 1].heading));
  let active;
  let showing = false;
  return <>
    {choices.length ? <div className="posting-switch" role="group" aria-label="Job description">
      {[null, ...choices].map(choice => <button className="plain" key={choice || "all"}
        aria-pressed={selected === choice} onClick={() => setSelected(choice)}>
        <span>{choice || "Full description"}</span>
        <span className="compact-label" aria-hidden="true">
          {choice === "Responsibilities" ? "Duties" : choice || "Full post"}
        </span>
      </button>)}
    </div> : !blocks[0]?.heading && <h3>About the role</h3>}
    <div className="prose posting">
      {blocks.map(({ heading, section, bullets, line }, index) => {
        if (heading) active = section;
        if (selected && active !== selected) return null;
        if (heading) {
          // The selected control already names a section with the same title.
          if (selected && !showing && heading.toLowerCase() === selected.toLowerCase()) return null;
          return <h3 key={index}>{heading}</h3>;
        }
        showing = true;
        if (bullets) return <ul key={index}>{bullets.map((point,i) => <li key={i}>{point}</li>)}</ul>;
        return <p key={index}>{line}</p>;
      })}
    </div>
  </>;
}
