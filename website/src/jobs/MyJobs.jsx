import React, { useEffect, useRef, useState } from "react";
import { Apply, Over, colours } from "./Board.jsx";
import { headline } from "./gist.js";
import { Icon } from "./Icon.jsx";

// Where each job stands, in the order it happens. The first name is the one kept in the browser.
export const stages = [["Interested", "To apply"], ["Applied", "Applied"], ["Interview", "Interview"], ["Offer", "Offer"], ["Closed", "Closed"]];

const day = value => new Date(value + "T12:00").toLocaleDateString("en-GB", { day:"numeric", month:"short", ...(value.slice(0, 4) === today().slice(0, 4) ? {} : { year:"numeric" }) });
export const today = (now = new Date()) => new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const late = item => item.stage !== "Closed" && !!item.deadline && item.deadline < today();
const due = ({ track, is_open }) => track.stage !== "Closed" && track.deadline ? late(track) ? "Overdue since " + day(track.deadline) : track.deadline === today() ? "Follow up today" : "Follow up " + day(track.deadline) :
  is_open || track.stage !== "Interested" ? "" : "No longer listed";

// Every job someone has kept: saved here, followed, written for, or added from another site.
export function myJobs(tracker, rows) {
  const listed = new Map(rows.map(row => [row.id, row]));
  return tracker.map(item => listed.has(item.id) ? { ...listed.get(item.id), track:item } :
    { ...item, location:item.location || "Not listed", workplace:item.workplace || "Not listed", description:item.description || "", is_open:!item.linked, saved:true, outside:!item.linked, track:item });
}

const soonest = (a, b) => (a.track.deadline || "z").localeCompare(b.track.deadline || "z") || (b.fit?.score || 0) - (a.fit?.score || 0) || a.company.localeCompare(b.company);

// Your side of an application. Every change is kept as you make it.
function Progress({ item, save, remove }) {
  const [now, setNow] = useState({ stage:item.stage, deadline:item.deadline || "", note:item.note || "" });
  const [kept, setKept] = useState(false);
  const waiting = useRef(null), timer = useRef(null), store = useRef(null);
  store.current = async () => {
    clearTimeout(timer.current);
    if (!waiting.current) return;
    const data = waiting.current;
    waiting.current = null;
    if (await save(item, data)) setKept(true);
  };
  useEffect(() => {
    const leave = () => store.current();
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); leave(); };
  }, []);
  useEffect(() => {
    if (!kept) return;
    const done = setTimeout(() => setKept(false), 1800);
    return () => clearTimeout(done);
  }, [kept]);
  function change(part, wait) {
    const next = { ...now, ...part };
    setNow(next);
    setKept(false);
    waiting.current = next;
    clearTimeout(timer.current);
    if (wait) timer.current = setTimeout(() => store.current(), 500);
    else store.current();
  }
  return <div className="progress">
    <div className="stages" role="group" aria-label="Where this stands">{stages.map(([key, name]) =>
      <button key={key} aria-pressed={now.stage === key} onClick={() => now.stage === key || change({ stage:key })}>{name}</button>)}</div>
    <label>Follow up on<input type="date" value={now.deadline} onChange={event => change({ deadline:event.target.value })} /></label>
    <label>Notes<textarea spellCheck value={now.note} rows={4} maxLength={2500} placeholder="Who you spoke to, what to ask, what’s next"
      onChange={event => change({ note:event.target.value }, true)} onBlur={() => store.current()} /></label>
    <div className="progress-foot">
      <button className="plain" onClick={remove}>Remove from My jobs</button>
      <span role="status">{kept ? "Saved" : ""}</span>
    </div>
  </div>;
}

// One job someone kept, on the same card as every other job. It says what comes next.
function Kept({ row, colour, choose, applied, Mark }) {
  const title = headline(row), next = due(row), stage = row.track.stage || "Interested", open = stage === "Interested" && row.is_open && row.url;
  return <li className="card" data-role={row.id} style={{ "--k":colour }} onClick={event => event.target.closest("a") || choose(row, colour)}>
    <button className="card-face" aria-label={row.title + " at " + row.company + (next ? ". " + next : "")}>
      <Mark company={row.company} />
      <b data-long={title.length > 34 || undefined}>{title.replace(/\//g, "/\u200b")}</b>
      <span>{row.company}</span>
    </button>
    {(next || open) && <div className="kept-foot">{next && <em data-late={late(row.track) || undefined}>{next}</em>}{open && <Apply job={row} applied={applied}>Apply</Apply>}</div>}
  </li>;
}

export function MyJobs({ rows, job, choose, close, Mark, children, save, remove, add, find, history, applied }) {
  const box = useRef(null), origin = useRef(null), opened = useRef(false);
  const groups = stages.map(([key, text]) => ({ key, text, rows:rows.filter(row => (row.track.stage || "Interested") === key).sort(soonest) })).filter(group => group.rows.length);
  // A job keeps its colour from one stage to the next, unless it lands beside its own. Nothing changes colour while one is open.
  const tones = useRef(new Map()).current;
  let last = -1;
  for (const row of groups.flatMap(group => group.rows)) {
    if (!tones.has(row.id) || !job && tones.get(row.id) === last) tones.set(row.id, (last + 2) % 5);
    last = tones.get(row.id);
  }
  // The opened job goes back to the card it came from.
  const card = () => origin.current && box.current?.querySelector(`[data-role="${CSS.escape(origin.current.id)}"]`);
  const from = () => { const place = card()?.getBoundingClientRect(); return place && place.bottom > 0 && place.top < innerHeight ? place : null; };
  if (job && origin.current?.id !== job.id) origin.current = { id:job.id, colour:colours[tones.get(job.id)] };
  useEffect(() => {
    if (opened.current && !job) card()?.querySelector(".card-face").focus({ preventScroll:true });
    opened.current = !!job;
  }, [job]);
  return <div className="kept" ref={box}>
    <div className="kept-top"><h1>My jobs</h1>{rows.length > 0 && <button className="pill soft" aria-label="Add a job from another site" onClick={add}><Icon name="plus" /><span>Add a job<i> from another site</i></span></button>}</div>
    {!rows.length ? <div className="kept-none">
      <h2>Nothing saved yet</h2>
      <p>Save a job and it waits here, with your notes, your drafts and the day to follow up.</p>
      <div><button className="pill black" onClick={find}>See who’s hiring</button><button className="pill soft" onClick={add}>Add a job from another site</button></div>
    </div> : <>
      {groups.map(group => <section className="lane" key={group.key} aria-label={group.text}>
        <div className="lane-head"><h2>{group.text}</h2><small>{group.rows.length}</small></div>
        <ul className="kept-cards">{group.rows.map(row => <Kept key={row.id} {...{ row, applied, Mark }} colour={colours[tones.get(row.id)]} choose={(row, colour) => { origin.current = { id:row.id, colour }; choose(row); }} />)}</ul>
      </section>)}
      <button className="pill soft kept-past" onClick={history}>What you did, and when</button>
    </>}
    <Over open={!!job} from={from} colour={origin.current?.colour || colours[0]} close={close}>
      {job && children(job, <Progress key={job.id} item={job.track} save={save} remove={() => remove(job)} />)}
    </Over>
  </div>;
}
