import "./wall.css";
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { arrange, hasTail, lineBox, paint, postersOf, tailRoom, typeset, widthOf } from "./wall.js";

const inset = 14, tilts = [-0.4, 0.3, -0.2, 0.3, 0, -0.3, 0.5, -0.4, 0.2, -0.2];
const wanted = count => count.toLocaleString() + (count === 1 ? " open job wants this" : " open jobs want this");
const names = list => list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " or " + list.at(-1);

// Long lines are cut at a word on the face. The whole line is underneath.
function short(text, limit) {
  return text.length <= limit ? text : text.slice(0, limit).replace(/[\s,;:]+\S*$/, "") + "…";
}

function Lines({ set, tight = set.length === 1 }) {
  return set.map(({ text, size }, i) => <span className="letters" key={i} style={{ fontSize:size, lineHeight:lineBox(text, tight),
    ...((tight || i === set.length - 1) && hasTail(text) ? { paddingBottom:tailRoom + "em" } : {}) }}>{text}</span>);
}

function Dots({ count, width, height }) {
  let step = 14;
  while (step > 3 && Math.ceil(count / Math.floor(width / step)) * step > height) step -= 0.25;
  const columns = Math.floor(width / step), rows = Math.ceil(count / columns);
  return <svg width={columns * step} height={rows * step} aria-hidden="true">
    {Array.from({ length:count }, (_, i) => <circle key={i} cx={(i % columns + 0.5) * step} cy={(Math.floor(i / columns) + 0.5) * step} r={step * 0.31} />)}
  </svg>;
}

function Tally({ count, width, height }) {
  const groups = Math.ceil(count / 5);
  let columns = 1, scale = 0;
  for (let n = 1; n <= groups; n++) {
    const next = Math.min(1.5, width / (n * 27 - 5), height / (Math.ceil(groups / n) * 27 - 5));
    if (next > scale) { scale = next; columns = n; }
  }
  const rows = Math.ceil(groups / columns), path = [];
  for (let i = 0; i < count; i++) {
    const group = Math.floor(i / 5), x = group % columns * 27 + 3, y = Math.floor(group / columns) * 27 + 1;
    path.push(i % 5 < 4 ? `M${x + i % 5 * 5} ${y}l-.6 20` : `M${x - 3} ${y + 16}l21-12`);
  }
  return <svg width={(columns * 27 - 5) * scale} height={(rows * 27 - 5) * scale} viewBox={`0 0 ${columns * 27 - 5} ${rows * 27 - 5}`} aria-hidden="true">
    <path d={path.join("")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>;
}

const Drawing = ({ art, ...box }) => art.kind === "dots" ? <Dots count={art.count} {...box} /> : <Tally count={art.count} {...box} />;

function Face({ item, width, height, type, space }) {
  const w = width - inset * 2, h = height - inset * 2 + 4;
  const rows = (text, wide = w) => text ? Math.ceil(text.length * type * 0.475 / wide + 0.15) * type * 1.28 : 0;
  if (item.look === "blank") {
    const { small, big } = space;
    return <><small>{small}</small><span className="foot"><Lines set={typeset(big, w, h - rows(small) - 8, { most:height * 0.62, rows:3 })} /></span></>;
  }
  if (item.look === "words") {
    const text = short(item.big, item.tall ? 170 : 105);
    const set = typeset(text, w, h, { most:item.tall ? 92 : 62, rows:8 });
    // One very long word, or a script without spaces, is set as plain text.
    return <span className="foot fill">{Math.min(...set.map(line => line.size)) < 17 ? <small>{text}</small> : <Lines set={set} />}</span>;
  }
  if (item.look === "name") {
    const text = short(item.small, item.tall ? 140 : 90), room = h - rows(text) - (text ? 7 : 0);
    return <><span><Lines set={typeset(short(item.big, 90), w, room, { most:item.tall ? 190 : 54, rows:item.tall ? 4 : 3 })} /></span>{text && <small className="last">{text}</small>}</>;
  }
  const text = short(item.small, item.tall ? 170 : 100), caption = <small>{item.title && <b>{item.title}. </b>}{text}</small>;
  if (!item.tall) {
    const [set] = typeset(item.texts.at(-1), w * 0.44, h, { rows:1 }), left = Math.ceil(widthOf(set.text) * set.size), side = w - left - 14;
    const room = h - rows((item.title || "") + text, side) - 6;
    return <span className="beside"><span><Lines set={[set]} /></span><span>{item.art && room > 16 && <Drawing art={item.art} width={side} height={Math.min(room, 52)} />}{caption}</span></span>;
  }
  const room = h - rows((item.title || "") + text) - 16;
  if (item.look === "change") {
    // The two sizes are in true proportion, until the smaller can't be read.
    const [first, second] = item.values, ratio = Math.min(first, second) / Math.max(first, second), big = first > second ? 0 : 1;
    const size = Math.min(w / widthOf(item.texts[big]), (room - 8) / (0.78 + 0.78 * ratio), w / widthOf(item.texts[1 - big]) / ratio);
    const set = item.texts.map((text, i) => ({ text, size:i === big ? size : Math.max(24, size * ratio) }));
    return <><span className="change"><Lines set={set} tight /></span><span className="last">{caption}</span></>;
  }
  if (!item.art) return <>{caption}<span className="foot"><Lines set={typeset(item.texts[0], w, room, { most:room * 1.4, rows:2 })} /></span></>;
  const art = Math.min(room * 0.42, item.art.kind === "tally" ? 62 : 96), note = item.art.each > 1 && "One dot is " + item.art.each.toLocaleString() + (item.art.noun ? " " + item.art.noun : "");
  const [set] = typeset(item.texts[0], note ? w - Math.min(118, w * 0.36) : w, room - art - 8, { rows:1 });
  return <>{caption}<span className="art"><Drawing art={item.art} width={w} height={art} /></span>
    <span className="foot row"><span><Lines set={[set]} /></span>{note && <small className="each">{note}</small>}</span></>;
}

function Under({ item, jobs, state, space, edit, visit, Mark, room }) {
  const blank = item.look === "blank";
  let title, text;
  if (blank) [title, text] = [jobs.length ? wanted(jobs.length) : space.skill, space.hint];
  else if (jobs.length) [title, text] = [wanted(jobs.length), (jobs.length === 1 ? "It asks for " : "They ask for ") + names(item.asked) + "."];
  else if (!item.skills.length) [title, text] = item.heading ? [item.big, item.small] : ["No skill named here", "Say what you did it with, and jobs can find this line."];
  else [title, text] = [names(item.skills), state === "loading" ? "Checking the open jobs…" : state === "none" ? "Open jobs couldn’t be loaded. Try again when you’re online." :
    "No open job like yours asks for this right now."];
  // The best match at each employer, so a logo is always one real opening.
  const seen = new Set(), best = jobs.filter(job => !seen.has(job.company) && seen.add(job.company)).slice(0, room), roomy = room === 3;
  return <>
    <span><b>{title}</b>{text}{!blank && !item.heading && item.line.length > (item.tall ? 170 : 100) && <q>{item.line}</q>}</span>
    {best.length > 0 && <span className="wanted">{best.map(job => <button type="button" key={job.id} title={job.title + ", " + job.company}
      aria-label={"Open " + job.title + " at " + job.company} onClick={() => visit("find", job.id)}>
      <Mark company={job.company} />{roomy && <span><strong>{job.title}</strong>{job.company}</span>}</button>)}</span>}
    <button type="button" className="mend" onClick={() => blank ? edit(space.field, "") : edit(item.field, item.line)}>
      {blank ? "Write the poster" : item.heading ? "Edit this entry" : "Edit this line"}</button>
  </>;
}

function Poster({ item, x, y, width, height, type, lifted, lift, dim, space, last, ...rest }) {
  const id = React.useId(), blank = item.look === "blank", roomy = item.tall && width > 300;
  // With no skill to suggest there is nothing to show underneath, only a line to write.
  const empty = blank && !space.skill;
  return <div className="bill" data-lifted={lifted || undefined} data-dim={dim || undefined} data-last={last || undefined}
    style={{ left:x, top:y, width, height, perspective:Math.max(900, width * 2), "--tilt":(blank ? 0 : tilts[(item.row * 3 + item.column) % 10]) + "deg" }}>
    <button type="button" className={"face " + item.paper} data-poster={item.id} aria-expanded={empty ? undefined : lifted} aria-controls={empty ? undefined : id}
      style={{ "--type":type + "px" }} onClick={() => empty ? rest.edit(space.field, "") : lift(lifted ? null : item.id)}>
      <Face {...{ item, width, height, type, space }} />
    </button>
    {!empty && <div className={"under" + (roomy ? " roomy" : "")} id={id} inert={!lifted} onClick={event => { if (!event.target.closest("button")) lift(null); }}>
      <Under {...{ item, space, ...rest }} room={roomy ? 3 : width < 200 ? 4 : 6} />
    </div>}
  </div>;
}

export function Wall({ graph, demand, state, space, skill, ...actions }) {
  const box = useRef(null), [width, setWidth] = useState(0), [open, lift] = useState(null);
  useLayoutEffect(() => {
    const measure = () => setWidth(box.current.clientWidth);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);
  // A lifted poster comes down when a skill is picked out instead.
  const [picked, setPicked] = useState(skill);
  if (picked !== skill) { setPicked(skill); lift(null); }
  const list = useMemo(() => postersOf(graph), [graph]);
  const columns = width < 640 ? 6 : 12, placed = useMemo(() => paint(arrange(list, columns)), [list, columns]);
  const gap = columns === 6 ? 8 : 10, column = (width - gap * (columns - 1)) / columns, row = columns === 6 ? 104 : Math.min(124, Math.max(108, width * 0.095));
  const type = columns === 6 ? 13.5 : width > 1100 ? 16.5 : 15, rows = Math.max(...placed.map(item => item.row + item.down)) - 1;
  // Every job that asks for something the line shows, best match first.
  const jobsFor = useMemo(() => {
    const bySkill = new Map(demand?.groups.map(({ skill, jobs }) => [skill.toLowerCase(), jobs]));
    return new Map(list.map(item => {
      const asked = item.skills.filter(name => bySkill.has(name.toLowerCase()));
      const jobs = [...new Set(asked.flatMap(name => bySkill.get(name.toLowerCase())))].sort((a, b) => b.fit.score - a.fit.score);
      return [item.id, { asked, jobs }];
    }));
  }, [list, demand]);
  function lower(event) {
    if (event.key !== "Escape" || !open) return;
    event.preventDefault();
    box.current.querySelector('[data-poster][aria-expanded="true"]')?.focus();
    lift(null);
  }
  return <section className="wall" aria-label="Your work" onKeyDown={lower}>
    <div className="bills" ref={box} style={{ height:rows * (row + gap) - gap }}>
      {width > 0 && placed.map(item => {
        const blank = item.look === "blank", { asked, jobs } = jobsFor.get(item.id);
        return <Poster key={item.id} {...{ type, state, lift, space, ...actions }} item={blank ? item : { ...item, asked }}
          x={(item.column - 1) * (column + gap)} y={(item.row - 1) * (row + gap)} last={item.column + item.across > columns}
          width={item.across * column + (item.across - 1) * gap} height={item.down * row + (item.down - 1) * gap}
          jobs={blank ? space.jobs : jobs} lifted={open === item.id && !(blank && !space.skill)} dim={Boolean(skill) && (blank ? space.skill !== skill : !item.skills.includes(skill))} />;
      })}
    </div>
  </section>;
}
