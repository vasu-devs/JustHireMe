import React, { useCallback, useEffect, useRef, useState } from "react";
import { squares } from "./companies.js";
import { Icon } from "./Icon.jsx";
import { PageTop } from "./PageTop.jsx";
import { TileWall } from "./Tiles.jsx";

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

// The stages stand side by side on a wide screen, each as wide as the jobs in it.
export function arrange(groups, { width, tall, phone }) {
  const headings = [], boxes = [], top = phone ? 46 : 54, gap = 30;
  let height = 0;
  if (phone || groups.length * 230 > width) {
    for (const { text, rows } of groups) {
      const reach = Math.max(phone ? 150 : 200, rows.length * (phone ? 21000 : 46000) / width);
      headings.push({ text, count:rows.length, x:0, y:height });
      boxes.push(...squares(rows.map(() => 1), width, reach).map(box => ({ ...box, y:box.y + height + top })));
      height += top + reach + 22;
    }
    return { headings, boxes, height };
  }
  const usable = width - gap * (groups.length - 1), least = 230, wide = new Map();
  let left = usable, open = [...groups];
  // Share the width by count, but never leave a stage too narrow to read.
  for (let settled = false; !settled;) {
    const total = open.reduce((sum, group) => sum + group.rows.length ** .85, 0);
    const thin = open.filter(group => left * group.rows.length ** .85 / total < least);
    settled = !thin.length;
    for (const group of settled ? open : thin) wide.set(group, settled ? left * group.rows.length ** .85 / total : least);
    if (!settled) { left -= least * thin.length; open = open.filter(group => !thin.includes(group)); }
  }
  const need = area => Math.max(...groups.map(group => group.rows.length * area / wide.get(group)));
  const full = Math.max(270, Math.min(need(62000), Math.max(tall - 240, need(26000))));
  let x = 0;
  for (const group of groups) {
    const w = wide.get(group), reach = Math.min(full, Math.max(270, group.rows.length * 96000 / w));
    headings.push({ text:group.text, count:group.rows.length, x, y:0 });
    boxes.push(...squares(group.rows.map(() => 1), w, reach).map(box => ({ ...box, x:box.x + x, y:box.y + top })));
    height = Math.max(height, reach + top);
    x += w + gap;
  }
  return { headings, boxes, height };
}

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

export function MyJobs({ rows, job, choose, Mark, children, save, remove, add, leave, history, busy }) {
  const lay = useCallback(size => {
    const groups = stages.map(([key, text]) => ({ text, rows:rows.filter(row => (row.track.stage || "Interested") === key).sort(soonest) })).filter(group => group.rows.length);
    const tiles = groups.flatMap(group => group.rows).map(row => ({ id:row.id, name:row.company, job:row.title, due:due(row), late:late(row.track), row,
      label:row.title + " at " + row.company + (due(row) ? ". " + due(row) : "") }));
    return { looks:groups.map(group => group.text + group.rows.map(row => row.id + due(row)).join()).join("|"), tiles, ...arrange(groups, size) };
  }, [rows]);
  const behind = rows.filter(row => late(row.track)).length;
  return <>
    <PageTop title="My jobs" quiet={!!job} leave={leave} note={behind > 0 && (behind === 1 ? "One follow-up is" : behind + " follow-ups are") + " overdue."}>
      {rows.length > 0 && <button onClick={add}><Icon name="plus" /><span>Add a job from another site</span></button>}
    </PageTop>
    {!rows.length ? <div className="nothing">
      <h2>Nothing saved yet</h2>
      <p>Save a job and it waits here, with your notes, your drafts and the day to follow up.</p>
      <div><button className="primary" onClick={leave}>See who’s hiring</button><button onClick={add}>Add a job from another site</button></div>
    </div> : <TileWall {...{ lay, Mark, busy }} open={job && { id:job.id, name:job.company, job:job.title }} choose={tile => choose(tile.row)} current={job?.id}
      label={job && "Your notes on " + job.title}
      aside={job && <Progress key={job.id} item={job.track} save={save} remove={() => remove(job)} />}
      after={() => <div className="wall-after"><button className="plain" onClick={history}>What you did, and when</button></div>}>
      {job && children}
    </TileWall>}
  </>;
}
