import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Apply, Over, Pay, Where, calm, lead } from "./Board.jsx";
import { examples, waiting as unread } from "./examples.js";
import { gist, headline, inWords, listing, read, reasonFor } from "./gist.js";
import { homeCountry } from "./places.js";
import { asking, isStretch, linesOf, markUp, seat, shortList, skillsIn } from "./rows.js";
import { Icon } from "./Icon.jsx";
import { SponsorCard } from "./Sponsors.jsx";
import { stretch } from "./stretch.js";

const colours = ["var(--job-blue)", "var(--job-green)", "var(--job-orange)", "var(--job-violet)", "var(--job-pink)"];
const gap = 10, reasons = 320, leaning = 16, opening = 680, step = { wide:5, phone:1 };

// One card in a row stands open and the rest share what is left, so a row is always full and always as tall.
// Under a finger every card stands open: their own one under another, best first, and everyone's going sideways.
export function shares(width, jobs, mine) {
  if (width < 700) return { count:mine ? jobs : Math.min(jobs, 12), phone:true };
  const open = width < 1100 ? 500 : 540, count = Math.min(jobs, 6, Math.max(2, Math.floor((width - open) / (170 + gap)) + 1));
  if (width < 900 && count === 2) return { count, open:width - 190 - gap, closed:190 };
  const closed = (width - open - gap * (count - 1)) / (count - 1);
  // A short row has wider names, never less room for the reasons and the buttons beside them.
  if (count > 1 && open - closed >= reasons) return { count, open, closed };
  const name = Math.min(330, (width - reasons - gap * (count - 1)) / count);
  return { count, open:name + reasons, closed:name };
}

// The question and what the page answers stay together at the top. When the sheet above them goes, they move up rather than jump.
export function Seek({ title, second, children }) {
  const box = useRef(null), head = useRef(null), stood = useRef(null), Title = second ? "h2" : "h1";
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([{ borderBoxSize:[size] }]) => box.current.style.setProperty("--lift", size.blockSize + "px"));
    watch.observe(head.current);
    return () => watch.disconnect();
  }, []);
  useLayoutEffect(() => {
    const top = box.current.offsetTop, before = stood.current;
    stood.current = top;
    if (before === null || Math.abs(before - top) < 40 || scrollY > 40 || calm()) return;
    // While the sheet stays, only smaller, everything under it moves up as one. When it opens into jobs, those find their own way.
    const parts = document.querySelector(".welcome") ? [...box.current.parentElement.children].slice([...box.current.parentElement.children].indexOf(box.current)) : [box.current];
    for (const part of parts) part.animate({ transform:[`translateY(${before - top}px)`, "none"] }, { duration:380, easing:"cubic-bezier(.16,.84,.24,1)" });
  });
  return <div className="seek" ref={box}><div className="seek-title" ref={head}><Title>{title}</Title></div>{children}</div>;
}

// As many names as fit the line, and how many more there are.
function within(names, room) {
  if (listing(names, names.length).length <= room) return listing(names, names.length);
  let left = room - 9;
  const short = names.filter(name => name.length + 2 <= left && (left -= name.length + 2)), shown = short.length ? short : names.slice(0, 1);
  return listing([...shown, ...names.filter(name => !shown.includes(name))], shown.length);
}

// Keep the link to the work visible even on a phone.
function Reason({ reason }) {
  const { activity, transfer, line, skill } = reason;
  return <span className="work-reason">
    {skill ? <b>You have {skill}</b> : <b>{activity || (transfer ? "Related tools" : "Related work")}</b>}
    {transfer ? <span>Your {transfer.from} experience may help with {transfer.to}.</span> : <span>“{line}”</span>}
  </span>;
}
const Short = ({ role, applied, mine, wanted }) => {
  const kept = lead(role), reason = mine && reasonFor(role.job.fit, wanted);
  return <><p><Where role={role} />{reason && <Reason reason={reason} />}</p>{kept.url && <div className="card-foot"><Apply job={kept} applied={applied}>Apply</Apply></div>}</>;
};

function Why({ role, profile, mine, wanted, waiting, save, applied, pass }) {
  const { job } = role, { have:all, want, watch } = gist(job, profile), kept = lead(role), named = job.title + " at " + job.company;
  const reason = mine && reasonFor(job.fit, wanted);
  // What they narrowed by is said first.
  const have = wanted?.length ? [...all].sort((a, b) => wanted.includes(b) - wanted.includes(a)) : all;
  return <>
    <div className="card-place"><p><Where role={role} /></p><Pay job={job} /></div>
    {reason ? <Reason reason={reason} /> : <>
      {have.length > 0 && <p><b>You have</b> {within(have, 34)}</p>}
      {want.length > 0 ? <p><b>{have.length ? "They also want" : "They want"}</b> {within(want, 60)}</p> : have.length > 0 && <p>That’s everything they name</p>}
      {!want.length && watch[0] && <p><b>Heads up</b> {watch[0]}</p>}
    </>}
    {waiting && !job.description && !job.facts && <p>Reading the posting…</p>}
    <div className="card-foot">
      {kept.url && <Apply job={kept} applied={applied}>Apply</Apply>}
      <button className="pill soft" aria-pressed={!!kept.saved} aria-label={(kept.saved ? "Unsave " : "Save ") + named} onClick={() => save(kept)}><span className="either"><i>Save</i><i>Saved</i></span></button>
      {mine && <button className="pill soft" aria-label={named + " isn’t for me"} onClick={pass}>Not for me</button>}
    </div>
  </>;
}

function Card({ role, on, gone, late, side, colour, tab, stage, short, Mark, shared, pass }) {
  const { job } = role, title = headline(job), [seen, setSeen] = useState(on), box = useRef(null);
  // A list without facts has a posting from another country fetched once its card is open and in view.
  const missing = on && !job.description && !job.facts;
  useEffect(() => {
    if (!missing) return;
    const watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) shared.need(job); });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [missing, job]);
  // Once read, the words stay in the card, so closing it doesn't blank it.
  if (on && !seen) setSeen(true);
  return <li className="card" ref={box} data-role={role.id} data-on={on || undefined} data-gone={gone || undefined} data-side={side || undefined} data-late={late || undefined} style={{ "--k":colour }}>
    <button className="card-face" tabIndex={tab ? 0 : -1} aria-label={[job.title + " at " + job.company, stage].filter(Boolean).join(", ")}>
      <Mark company={job.company} />
      <b data-long={title.length > 34 || undefined}>{title.replace(/\//g, "/\u200b")}</b>
      {short ? <span><span>{job.company}</span><Pay job={job} />{stage && <small>{stage}</small>}</span> : <><span>{job.company}</span>{stage && <small>{stage}</small>}</>}
    </button>
    <div className="card-why" inert={!on || gone}>{short ? <Short role={role} mine={shared.mine} wanted={shared.wanted} applied={shared.applied} /> : seen && <Why {...shared} role={role} pass={pass} />}</div>
  </li>;
}

export const machine = matchMedia("(pointer:coarse)").matches ? "device" : "computer";
const hue = (at, i) => colours[(at * 2 + i) % 5];

function Row({ row, at, width, mine, stages, Mark, shared, pass, all }) {
  // Someone's place in a row is the job, not where it stands: the jobs can be read again while they look.
  const [chosen, setChosen] = useState(null), [gone, setGone] = useState(null), there = useRef(null), last = useRef({ x:-1, y:-1, t:0 }), timer = useRef(0), touch = useRef(false);
  const list = useRef(null), spring = useRef(null), lean = useRef(null), sides = useRef(new Set()), size = useRef("");
  spring.current ||= stretch(gap);
  const roles = gone ? row.roles.includes(gone.role) ? row.roles : [...row.roles.slice(0, gone.at), gone.role, ...row.roles.slice(gone.at)] : row.roles, left = gone ? roles.length - 1 : roles.length;
  const { count, open, closed, phone } = shares(width, left, mine), shown = roles.slice(0, count + !!gone);
  there.current ||= new Set(shown.map(role => role.id));
  useEffect(() => () => { clearTimeout(timer.current); spring.current.stop(); }, []);
  const standing = shown.filter(role => role !== gone?.role), on = standing.find(role => role.id === chosen) || standing[0];
  // Every card comes to its width by spring. One that is pointed at leans before it opens, so the row answers at once.
  function settle(still) {
    const nodes = [...list.current?.children || []], now = [open, closed].join();
    still ||= calm() || size.current !== now;
    size.current = now;
    spring.current.to(phone ? [] : nodes.map(node => {
      const { role, on, gone } = node.dataset, more = !lean.current || gone ? 0 : role === lean.current ? leaning : on ? -leaning : 0;
      return { node, width:gone ? -gap : (on ? open : closed) + more, lean:!!more };
    }), still);
  }
  useLayoutEffect(() => settle(sliding));
  function tilt(id) { if (lean.current !== id) { lean.current = id; settle(); } }
  // A card opens away from the one that was open, so the name someone is pointing at stays where it is.
  function choose(id) {
    clearTimeout(timer.current);
    lean.current = null;
    if (id === on.id) return settle();
    const at = id => roles.findIndex(role => role.id === id);
    if (at(id) > at(on.id)) sides.current.add(id); else sides.current.delete(id);
    setChosen(id);
  }
  function move(event) {
    if (event.pointerType === "touch" || phone) return;
    const { x, y, t } = last.current, card = event.target.closest(".card"), id = card?.dataset.role, far = Math.hypot(event.clientX - x, event.clientY - y);
    // The page moving under a still pointer isn't someone pointing.
    if (!far) return;
    last.current = { x:event.clientX, y:event.clientY, t:event.timeStamp };
    clearTimeout(timer.current);
    if (!card || card.dataset.gone) return;
    if (id === on.id) return tilt(null);
    tilt(id);
    // A quick pass over a row opens nothing. A hand that slows down is choosing.
    if (far / (event.timeStamp - t) < .3) choose(id); else timer.current = setTimeout(() => choose(id), 35);
  }
  // The card sinks under the press and comes back when it's let go, or when the press turns out to be a scroll.
  function sink(event) {
    touch.current = event.pointerType === "touch";
    const card = event.target.closest(".card"), end = () => { delete card.dataset.press; removeEventListener("pointerup", end); removeEventListener("pointercancel", end); };
    if (!card || event.button || event.target.closest("a, button:not(.card-face)")) return;
    card.dataset.press = "";
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  }
  function away() { clearTimeout(timer.current); tilt(null); }
  function drop(role) {
    if (gone) return;
    const at = roles.indexOf(role), next = roles[at + 1] || roles[at - 1];
    // The next one opens the same way round, with its buttons where these were.
    if (next && sides.current.has(role.id)) sides.current.add(next.id); else sides.current.delete(next?.id);
    lean.current = null;
    setGone({ role, at });
    setChosen(next?.id);
    pass(role);
    setTimeout(() => setGone(null), calm() ? 0 : 420);
  }
  function press(event) {
    const card = event.target.closest(".card");
    if (!card || card.dataset.gone || event.target.closest("a, button:not(.card-face)") || getSelection().toString()) return;
    clearTimeout(timer.current);
    if (touch.current && !phone && card.dataset.role !== on.id) return choose(card.dataset.role);
    shared.choose(roles.find(role => role.id === card.dataset.role), card);
  }
  if (!shown.length) return null;
  return <section className="lane" aria-label={mine ? row.text : undefined} data-row={row.id} style={{ "--open":open + "px", "--closed":closed + "px" }} data-phone={phone || undefined}>
    {!mine && <div className="lane-head"><h2>{row.text}</h2><small>{!row.place ? "in any country" : (row.id === "home" ? "from " : "in ") + inWords(row.place)}</small>
      <button className="plain" aria-label={"See all: " + row.text} onClick={() => all(row)}>See all</button></div>}
    <ul className="cards" ref={list} data-closing={!!gone || undefined} onPointerDown={sink} onPointerMove={move} onPointerLeave={away} onClick={press}
      onFocus={event => { if (event.target.matches(".card-face:focus-visible")) choose(event.target.closest(".card").dataset.role); }}>
      {shown.map((role, i) => <Card key={role.id} role={role} on={phone || role === on} gone={role === gone?.role} late={!there.current.has(role.id)} side={!phone && sides.current.has(role.id)} colour={hue(at, i)}
        tab={role === on} short={phone} stage={role.openings.map(item => stages.get(item.id)).find(Boolean) || mine && isStretch(role) && "Stretch"} Mark={Mark} shared={shared} pass={() => drop(role)} />)}
    </ul>
  </section>;
}

let moving, sliding = false;
// Every card slides from where it was to where it's going, and the ones that leave or arrive fade.
function glide(change) {
  if (!document.startViewTransition || calm() || document.hidden) return change();
  const names = new Map(), named = [], name = () => {
    for (const node of document.querySelectorAll(".seek, .rows.mine .card, .rows.mine ~ *")) {
      const { top, bottom } = node.getBoundingClientRect(), key = node.dataset.role || node.className;
      if (!names.has(key) && (bottom < 0 || top > innerHeight)) continue;
      if (!names.has(key)) names.set(key, "part-" + names.size);
      node.style.viewTransitionName = names.get(key);
      if (node.dataset.role) node.style.viewTransitionClass = "card";
      named.push(node);
    }
  };
  name();
  const move = moving = document.startViewTransition(() => {
    // The slide is the only motion. A card's own fade or stretch on top of it would show through.
    sliding = true;
    flushSync(change);
    sliding = false;
    document.querySelectorAll(".rows.mine .card").forEach(card => card.getAnimations({ subtree:true }).forEach(item => item.finish()));
    name();
  });
  // A resize or a newer transition can cancel the animation before it starts.
  // The new list still renders and finished still owns cleanup.
  move.ready.catch(error => {
    if (error.name !== "InvalidStateError" && error.name !== "AbortError") throw error;
  });
  // Pressed again before it was done, the names belong to the next move.
  move.finished.finally(() => moving === move && named.forEach(node => { node.style.viewTransitionName = node.style.viewTransitionClass = ""; }));
}

// Where each of their jobs sits. The jobs can be read again while someone is looking at them. Until they move on,
// every job keeps its place and only what the cards say is brought up to date.
function useSeats(best, passed, wanted, related, size, deep, held) {
  const kept = useRef(null), [, again] = useState(0), order = useMemo(() => best?.map(role => role.id).join("\n"), [best]);
  const left = useMemo(() => shortList((best || []).filter(role => !passed?.has(role.id))), [best, passed]), roles = useMemo(() => asking(left, wanted, related), [left, wanted, related]);
  const ask = [size, related, ...wanted].join("\n"), gone = passed?.size || 0, last = kept.current;
  const stay = last?.ask === ask && last.gone <= gone && (last.order === order || held.current);
  const lanes = seat(roles, stay ? last.lanes : [], size, deep), here = new Map(roles.map(role => [role.id, role]));
  kept.current = { ask, gone, order:stay ? last.order : order, lanes };
  return { left, roles, lanes:lanes.map(lane => lane.map(id => here.get(id))), letGo:() => { if (kept.current.order !== order) glide(() => again(n => n + 1)); } };
}

export function Front({ best, home, everyone, total, passed, profile, tracker, waiting, need, Mark, open, choose, close, save, applied, pass, all, every, arrival, children }) {
  const box = useRef(null), held = useRef(false), origin = useRef(null), [width, setWidth] = useState(() => Math.min(innerWidth < 1700 ? 1320 : 1652, document.documentElement.clientWidth - (innerWidth > 760 ? 40 : 32)));
  const [filtering, setFiltering] = useState(false), [related, setRelated] = useState(true);
  const [chosen, setChosen] = useState([]), phone = width < 700, pace = phone ? step.phone : step.wide, [deep, setDeep] = useState(pace);
  const skills = useMemo(() => best ? skillsIn(shortList(best)) : [], [best]), wanted = useMemo(() => chosen.filter(skill => skills.includes(skill)), [chosen, skills]);
  const { left, roles, lanes, letGo } = useSeats(best, passed, wanted, related, phone ? 8 : shares(width, 6).count, deep, held);
  const near = home?.here ? roles.filter(role => home.here.has(role.id)).length : 0, counted = roles.length.toLocaleString() + (roles.length === 1 ? " job" : " jobs");
  const narrow = next => glide(() => { setChosen(next); setDeep(pace); });
  useLayoutEffect(() => {
    const look = () => setWidth(box.current.clientWidth), watch = new ResizeObserver(look);
    look();
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  // A finger is gone between touches, but the person is still reading. They have moved on once they are back at the top.
  const release = useRef(null);
  release.current = () => { if (scrollY < 40 && held.current === "touch") { held.current = false; letGo(); } };
  useEffect(() => { const look = () => release.current(); addEventListener("scroll", look, { passive:true }); return () => removeEventListener("scroll", look); }, []);
  const stages = useMemo(() => new Map((tracker || []).filter(item => item.stage && item.stage !== "Interested").map(item => [item.id, item.stage === "Applied" ? "Sent" : item.stage])), [tracker]);
  // The marked words on the résumé open into the jobs that ask for them.
  useLayoutEffect(() => {
    const from = arrival.current;
    if (!from || !best?.length) return;
    arrival.current = null;
    const layer = document.createElement("div"), room = box.current, timing = { duration:opening, easing:"cubic-bezier(.5,0,.1,1)", fill:"both" }, moves = [];
    layer.className = "opening";
    layer.inert = true;
    layer.append(from.page);
    document.body.append(layer);
    from.page.animate({ opacity:[1, 0] }, { duration:300, fill:"both" });
    room.querySelector(".narrowing").animate({ opacity:[0, 1], transform:["translateY(6px)", "none"] }, { duration:280, delay:430, fill:"backwards" });
    const rows = [...room.querySelectorAll(".rows.mine .lane")], place = (box, round) => ({ left:box.left + scrollX + "px", top:box.top + "px", width:box.width + "px", height:box.height + "px", borderRadius:round });
    let used = 0;
    rows.forEach((row, i) => {
      if (!from.marks.length || row.getBoundingClientRect().top > innerHeight) return void row.querySelector(".cards").animate({ opacity:[0, 1] }, { duration:300, delay:500, fill:"backwards" });
      [...row.querySelectorAll(".card")].filter(card => card.getBoundingClientRect().top < innerHeight).forEach((card, j) => {
        const to = card.getBoundingClientRect(), colour = hue(i, j), same = from.marks.filter(mark => mark.colour === colour), pool = same.length ? same : from.marks, scrap = document.createElement("i");
        scrap.style.background = colour;
        layer.append(scrap);
        moves.push(scrap.animate([place(pool[used++ % pool.length], "3px"), place({ left:to.left, top:to.top + scrollY, width:to.width, height:to.height }, getComputedStyle(card).borderRadius)], { ...timing, delay:i * 70 + j * 24 }).finished);
      });
      row.dataset.waiting = "";
    });
    let active = true;
    const done = () => {
      if (!active) return;
      active = false;
      layer.remove();
      for (const row of rows) if ("waiting" in row.dataset) {
        delete row.dataset.waiting;
        row.querySelectorAll(".card-face, .card[data-on] .card-why").forEach(part => part.animate({ opacity:[0, 1] }, { duration:240 }));
      }
    };
    Promise.all(moves).then(done, done);
    return done;
  }, [best]);

  // The opened job goes back to the card it came from.
  const card = () => origin.current && box.current?.querySelector(`[data-role="${CSS.escape(origin.current.id)}"]`);
  const from = () => { const place = card()?.getBoundingClientRect(); return place && place.bottom > 0 && place.top < innerHeight ? place : null; };
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current && !open) (card()?.querySelector(".card-face") || box.current).focus({ preventScroll:true });
    opened.current = !!open;
  }, [open]);
  function arrows(event) {
    if (!event.target.matches(".card-face") || event.altKey || event.ctrlKey || event.metaKey) return;
    const side = { ArrowRight:1, ArrowLeft:-1 }[event.code], down = { ArrowDown:1, ArrowUp:-1 }[event.code], here = event.target.closest(".card");
    if (!side && !down) return;
    const rows = [...box.current.querySelectorAll(".lane")], next = side ? here.parentElement.children[[...here.parentElement.children].indexOf(here) + side] : rows[rows.indexOf(here.closest(".lane")) + down]?.querySelector(".card[data-on]");
    event.preventDefault();
    next?.querySelector(".card-face").focus({ preventScroll:true });
    next?.closest(".lane").scrollIntoView({ block:"nearest", behavior:calm() ? "auto" : "smooth" });
    if (side) next?.scrollIntoView({ block:"nearest", inline:"nearest" });
  }
  const shared = { profile, wanted, waiting, need, save, applied, choose:(role, node) => {
    origin.current = { id:role.id, colour:getComputedStyle(node).getPropertyValue("--k") };
    choose(lead(role));
  } };
  // From inside an open job. The job behind the button can't be pressed by the second half of a double tap.
  function setAside(role) {
    const jobs = box.current.querySelector(".rows.mine");
    jobs.inert = true;
    setTimeout(() => { jobs.inert = false; }, 500);
    close();
    pass(role);
  }
  const more = roles.length - lanes.flat().length, group = (rows, mine, from = 0) => rows.map((row, i) => <Row key={row.id} {...{ row, width, mine, stages, Mark, pass, all }} at={from + i} shared={{ ...shared, mine }} />);
  return <div className="front" ref={box} tabIndex={-1} onKeyDown={arrows} onPointerEnter={event => { held.current = event.pointerType === "touch" ? "touch" : true; }}
    onPointerLeave={event => { if (event.pointerType !== "touch") { held.current = false; letGo(); } }}>
    {best?.length > 0 && <div className="rows mine">
      <div className="narrowing">
        <p role="status">{!left.length ? "You’ve passed on every one." : near && near < roles.length ? near.toLocaleString() + (near === 1 ? " job" : " jobs") + " from " + inWords(home.place) + ", best fit first, then " + (roles.length - near).toLocaleString() + " elsewhere" : counted + ", best fit first"}</p>
        {skills.length > 0 && <button className="filter-work" aria-expanded={filtering} onClick={() => setFiltering(!filtering)}>
          <Icon name="filters" />{wanted.length ? "Skills · " + wanted.join(", ") : "Filter by skill"}
        </button>}
        {skills.length > 0 && filtering && <div className="skills" role="group" aria-label="Filter by skill">
          <button className="pill soft" aria-pressed={!wanted.length} onClick={() => narrow([])}>All</button>
          {skills.map(skill => { const on = wanted.includes(skill), next = on ? wanted.filter(item => item !== skill) : [...wanted, skill];
            return <button className="pill soft" key={skill} aria-pressed={on} disabled={!on && !asking(left, next, related).length} onClick={() => narrow(next)}>{skill.length > 3 && skill === skill.toLowerCase() ? skill[0].toUpperCase() + skill.slice(1) : skill}</button>; })}
          <label><input type="checkbox" checked={related} onChange={event => { setRelated(event.target.checked); setDeep(pace); }} /> Include related tools</label>
        </div>}
      </div>
      {!roles.length && !!left.length && <p>No jobs match all those skills. <button className="plain" onClick={() => narrow([])}>Show all matches</button></p>}
      {group(lanes.map((roles, i) => ({ id:"best-" + i, text:"Your jobs, part " + (i + 1), roles })), true)}
      {(more > 0 || passed?.size > 0) && <div className="on">
        {more > 0 && <button className="pill soft" onClick={() => glide(() => setDeep(deep + pace))}>Show more</button>}
        {passed?.size > 0 && <button className="pill soft back" onClick={() => glide(() => pass())}>Bring back {passed.size === 1 ? "the one" : "the " + passed.size} you passed on</button>}
      </div>}
    </div>}
    {!best && <><div className="rows all">{group(everyone.slice(0, 2), false)}<SponsorCard />{group(everyone.slice(2), false, 2)}</div>
      <button className="pill soft every" onClick={every}>See all {total.toLocaleString()} jobs</button></>}
    <Over open={!!open} from={from} colour={origin.current?.colour || colours[0]} close={close}>
      {open && children([...best || [], ...everyone.flatMap(row => row.roles)].find(role => role.openings.some(item => item.id === open.id)) || { id:open.id, job:open, openings:[open] }, null, phone && best && setAside)}
    </Over>
  </div>;
}

// What a résumé does here, shown before anyone is asked for theirs: words get marked, and the jobs that want them come out.
const turn = 5600, leaving = 260;
function Magic({ roles, Mark, choose }) {
  const box = useRef(null), people = useMemo(() => roles?.length ? examples(roles, homeCountry()) : [], [roles]);
  const [at, setAt] = useState(0), [going, setGoing] = useState(false), person = people[at % people.length] || unread(homeCountry());
  // It waits while someone points at it or tabs through it, or has it out of sight, and rests after everyone has been round twice.
  useEffect(() => {
    if (people.length < 2 || calm() || at >= people.length * 2) return;
    let left;
    const timer = setInterval(() => {
      const { bottom } = box.current.getBoundingClientRect();
      if (left || document.hidden || bottom < 60 || box.current.matches(":hover, :focus-within")) return;
      setGoing(true);
      left = setTimeout(() => { setGoing(false); setAt(at + 1); }, leaving);
    }, turn);
    return () => { clearInterval(timer); clearTimeout(left); setGoing(false); };
  }, [people, at]);
  let order = 0;
  return <div className="magic" ref={box} data-going={going || undefined}>
    <div className="example" key={person.id + !!people.length} aria-hidden="true">
      <h2>{person.name}</h2><p>{person.place}</p>
      {person.lines.map(([where, ...lines], i) => <div key={i}><h3>{where.map(part => part.text).join("")}</h3>{lines.map((parts, j) => <p key={j}>{parts.map((part, k) =>
        part.on === undefined ? part.text : <mark key={k} style={{ "--k":colours[part.on], "--d":300 + order++ * 170 + "ms" }}>{part.text}</mark>)}</p>)}</div>)}
    </div>
    <div className="finds" key={person.id}>{person.jobs.map(({ role, have }, i) => <button className="find-card" key={role.id} style={{ "--k":colours[i], "--d":620 + i * 300 + "ms" }} onClick={() => choose(lead(role))}>
      <Mark company={role.job.company} /><span><b>{headline(role.job)}</b><span>{role.job.company}, <Where role={role} /></span><span><strong>You have</strong> {listing(have, 3)}</span></span><Pay job={role.job} />
    </button>)}</div>
    <small>A made-up résumé{person.jobs.length > 0 && <span>, with jobs that are open today</span>}</small>
  </div>;
}

// A sheet of paper. It asks for a résumé, then becomes it.
export function Welcome({ state, graph, profile, words, busy, roles, Mark, choose, upload, take, type, aim, opened, children }) {
  const box = useRef(null), sheet = useRef(null), [over, setOver] = useState(false), since = useRef(0);
  const reading = state === "read", marking = reading && !!words;
  const lines = useMemo(() => !reading ? [] : [profile?.goal, ...graph ? linesOf(graph).slice(0, 5).map(unit => unit.text.replace(/\s*·\s*/g, ", ")) : [], profile?.skills].filter(Boolean), [reading, graph, profile]);
  const page = useMemo(() => markUp(lines, words || []), [lines, words]), marks = page.flat().filter(part => part.on), pace = Math.min(45, 360 / marks.length);
  useEffect(() => { if (reading) since.current = performance.now(); }, [reading]);
  useEffect(() => {
    if (!marking) return;
    if (calm()) return opened(null);
    const timer = setTimeout(() => {
      const found = [...sheet.current.querySelectorAll("mark")].map((mark, i) => { const { left, top, width, height } = mark.getBoundingClientRect(); return { colour:colours[i % 5], left, top:top + scrollY + 2, width, height:height - 3 }; });
      const { left, top, width, height } = box.current.getBoundingClientRect(), page = box.current.cloneNode(true);
      page.style.cssText = `position:absolute;margin:0;left:${left + scrollX}px;top:${top + scrollY}px;width:${width}px;height:${height}px`;
      page.dataset.still = "";
      opened({ marks:found, page });
    }, Math.max(0, 500 - (performance.now() - since.current)) + marks.length * pace + 360);
    return () => clearTimeout(timer);
  }, [marking]);
  const bring = event => { event.preventDefault(); setOver(false); if (event.dataTransfer.files[0]) take(event.dataTransfer.files[0]); };
  return <section className="welcome" ref={box} data-state={state} data-over={over || undefined} data-marking={marking || undefined}
    {...(state === "ask" && { onDragOver:event => { event.preventDefault(); setOver(true); }, onDragLeave:event => { if (!event.currentTarget.contains(event.relatedTarget)) setOver(false); }, onDrop:bring })}>
    {state === "ask" && <>
      <div className="say">
        {children ? <>
          <h1>Start your profile</h1>
          <p>See which lines of your résumé match open jobs and which skills you might be missing. You can edit every line before you save.</p>
        </> : <>
          <h1>Job hunting is hard enough.</h1>
          <p>Add your résumé. We’ll read {roles?.length ? <span className="count">{roles.length.toLocaleString()} open jobs</span> : "every open job"} and show you the ones that want what you’ve already done.</p>
        </>}
        <div><button className="pill black add-resume" onClick={upload}>Add your résumé</button><span>or <button className="plain" onClick={type}>type it in</button></span></div>
        {children ? <p className="safe">PDF, Word, text or JSON Résumé<br />Saved in this browser. No account needed.</p> :
          <p className="safe">Free, with no sign-up. Your résumé is matched on this {machine}.</p>}
      </div>
      {children || <Magic {...{ roles, Mark, choose }} />}
    </>}
    <div className="sheet" ref={sheet} aria-hidden={state === "ask" && !over || undefined}>
      {reading ? <div className="page-lines" role="status" aria-label="Reading your résumé">
        <p><b>{profile?.full_name}</b></p>
        {page.map((parts, i) => <p key={i}>{parts.map((part, j) => { const at = marks.indexOf(part); return at < 0 ? part.text : <mark key={j} style={{ "--k":colours[at % 5], "--d":at * pace + "ms" }}>{part.text}</mark>; })}</p>)}
      </div> : state === "goal" ? <form onSubmit={event => { event.preventDefault(); const goal = new FormData(event.target).get("goal").trim(); if (goal && goal !== profile.goal) aim(goal); }}>
        <h1>{profile?.goal ? "Nothing close to " + profile.goal + " today." : "What work are you after?"}</h1>
        <p>{profile?.goal ? "New jobs arrive every day. You can also try something near it." : "We read your résumé, but no line in it matches a job here yet. Name the work and we’ll look again."}</p>
        <div><input name="goal" aria-label="The work you want" autoComplete="off" maxLength={80} defaultValue={profile?.goal} placeholder="Barista, shop assistant, driver" /><button className="pill black" disabled={busy}>{busy ? "Looking…" : "Look again"}</button></div>
      </form> : <h1>Let go to add it.</h1>}
    </div>
  </section>;
}

// Somewhere for the eye to rest while the jobs arrive.
export const BlankRows = () => <div className="front" aria-hidden="true"><div className="rows">{[0, 1, 2].map(at => <div className="lane blank" key={at}><div className="lane-head" /><ul className="cards">{[0, 1, 2, 3, 4].map(i =>
  <li className="card" key={i} data-on={!i || undefined} style={{ "--k":colours[(at * 2 + i) % 5] }} />)}</ul></div>)}</div></div>;
