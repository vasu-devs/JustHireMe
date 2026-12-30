import React, { useMemo, useState } from "react";

// Only offer shortcuts for sections explicitly labelled by the employer.
// Keep the whole posting available, in order, even with unfamiliar formatting.
// These end a section. Benefits under "Qualifications" are not qualifications.
const closing = /^(?:.{0,30}\bbenefits(?: include)?|locations?|(?:our |employee |company |additional )?(?:benefits|perks)(?: (?:and|&) (?:perks|benefits|compensation|wellbeing))?|(?:benefits|perks) (?:offered|include|at .{1,40})|what we offer(?: you)?|what's in it for you|what you(?:'ll| will) (?:get|love|receive)|we offer|why (?:join|work|you'll love).{0,60}|(?:our )?(?:compensation|pay|salary)(?: (?:and|&) benefits| range| transparency)?|equal (?:employment )?opportunit(?:y|ies)(?: (?:employer|statement))?|eeo(?: statement)?|(?:diversity|inclusion|accommodations?|privacy)\b.{0,60}|(?:additional|important|other|for more) information|what to expect|for candidates .{0,60}|employment type|where (?:you'll work|we work)|how (?:and where )?we work.{0,30}|about (?!(?:the role|this role|the position|you|the job)$).{2,50}|our (?:company|culture|values|story|mission|commitment.{0,40})|(?:how to apply|next steps|the interview process|interview process|hiring process|our hiring process)|life at .{2,40})$/i;
const sections = [
  ["Responsibilities", /responsibilit|\bduties\b|\bwhat (?:you(?:'ll| will| would|'re going to)|you) (?:be )?(?:do|doing|own|work|working|get to do|build|achieve|deliver)\b|^(?:in this role|as an? .{3,50}),? you(?:'ll| will)$|^you(?:'ll| will)$|\b(?:typical day|day in the life|day[- ]to[- ]day)\b|^(?:your|the) (?:impact|role|mission)\b/i],
  ["Qualifications", /qualification|\brequirements?\b|\brequired\b|\bwhat (?:you(?:'ll| will)?|you) (?:bring|need|have)\b|\byou (?:should |may |might )?(?:have|bring)\b|^(?:who you are|about you|your (?:expertise|profile|experience|background|skills))\b|\blook(?:ing)? for\b|\byou (?:might|may|'ll|will)? ?thrive\b|\byou should apply\b|\bskills\b|\b(?:background|attributes)$|^(?:education|experience|essentials?|preferred|desired|must[- ]haves?)\b|\bnice[- ]to[- ]haves?\b|^bonus (?:points|skills)\b|\bstand out\b/i],
];
// "What you'll do", "Your Impact at Grow:" or a short line right above a list.
const titled = (line, next) => line.length <= 80 && /^["“]?[\p{Lu}\d]/u.test(line) && !/[.,;!]$/.test(line) && next &&
  (/^[-•*]\s+/.test(next) || line.endsWith(":") && line.length <= 60);

function parsePosting(text) {
  const blocks = [];
  const lines = text.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
  for (const [at, line] of lines.entries()) {
    const name = line.replaceAll("’", "'").replace(/[?:]$/, "").replace(/^"(.+)"$/, "$1");
    const bullet = /^[-•*]\s+/.test(line);
    const heading = !bullet && (titled(line, lines[at + 1]) || name.length <= 60 && sections.some(([, pattern]) => name.match(pattern)?.[0].length === name.length));
    const section = heading && !closing.test(name) ? sections.find(([, pattern]) => pattern.test(name))?.[0] : undefined;
    if (bullet) {
      if (!blocks.at(-1)?.bullets) blocks.push({ bullets: [] });
      blocks.at(-1).bullets.push(line.slice(1).trim());
    } else if (heading || closing.test(name) && line.length <= 80 || /^(?:about (?:the role|us|ema|sarvam|almabase|composio)|the role|nice to have|preferred qualifications|benefits|bonus points)$/i.test(name)
      || (name.length <= 60 && /^[A-Z][A-Z \-&,/'()]+$/.test(name))) {
      // "Team leadership" inside the duties is still a duty.
      blocks.push({ heading: line, section, within: !section && !closing.test(name) && !/^(?:about|the role)\b/i.test(name) && /[a-z]/.test(name) });
    } else blocks.push({ line });
  }
  return blocks;
}

// Show where a link goes without printing its whole address.
function linked(text) {
  if (!text.includes("http")) return text;
  return text.split(/(https?:\/\/[^\s<>"]+)/).map((part, i) => {
    if (i % 2 === 0) return part;
    const [, address, rest] = part.match(/^(.*?)([).,;:!?\]]*)$/);
    try {
      const { hostname } = new URL(address);
      if (!hostname.includes(".")) return part;
      return <React.Fragment key={i}><a href={address} target="_blank" rel="noopener noreferrer nofollow">{hostname.replace(/^www\./, "")}</a>{rest}</React.Fragment>;
    } catch { return part; }
  });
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
      {blocks.map(({ heading, section, within, bullets, line }, index) => {
        if (heading && !within) active = section;
        if (selected && active !== selected) return null;
        if (heading) {
          // The selected control already names a section with the same title.
          if (selected && !showing && heading.replace(/:$/, "").toLowerCase() === selected.toLowerCase()) return null;
          return <h3 key={index}>{heading.replace(/:$/, "")}</h3>;
        }
        showing = true;
        if (bullets) return <ul key={index}>{bullets.map((point,i) => <li key={i}>{linked(point)}</li>)}</ul>;
        return <p key={index}>{linked(line)}</p>;
      })}
    </div>
  </>;
}
