import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Apply, Over, Pay, Where, calm, lead } from "./Board.jsx";
import { gist, headline, inWords, listing, read } from "./gist.js";
import { linesOf, picked } from "./rows.js";

// A row of one colour is a line of the résumé. In everyone's rows the colours are mixed.
const colours = ["#43b0ff", "#46dd86", "#ff9238", "#a48dff", "#ff82c6"];
const gap = 10, opening = 680;

// One card in a row stands open and the rest share what is left, so a row is always full and always as tall.
export function shares(width, jobs) {
  if (width < 700) return { count:Math.min(jobs, 12), phone:true };
  const open = width < 1100 ? 440 : 540, count = Math.min(jobs, 6, Math.max(3, Math.floor((width - open) / (170 + gap)) + 1));
  const closed = count > 1 ? Math.min(420, (width - open - gap * (count - 1)) / (count - 1)) : open;
  return { count, open, closed };
}

// The question and what the page answers stay together at the top. When the sheet above them goes, they move up rather than jump.
export function Seek({ title, second, colour, children }) {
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
    box.current.animate({ transform:[`translateY(${before - top}px)`, "none"] }, { duration:380, easing:"cubic-bezier(.16,.84,.24,1)" });
  });
  return <div className="seek" ref={box}><div className="seek-title" ref={head}><Title style={colour >= 0 ? { "--k":colours[colour % 5] } : undefined}>{title}</Title></div>{children}</div>;
}

// As many names as fit the line, and how many more there are.
function within(names, room) {
  if (listing(names, names.length).length <= room) return listing(names, names.length);
  let left = room - 9;
  const short = names.filter(name => name.length + 2 <= left && (left -= name.length + 2)), shown = short.length ? short : names.slice(0, 1);
  return listing([...shown, ...names.filter(name => !shown.includes(name))], shown.length);
}

export const Marked = ({ text, words, at = 0 }) => picked(text, words).map((part, i) => part.on ? <mark key={i} style={{ "--d":(at + i) * 90 + "ms" }}>{part.text}</mark> : part.text);

function Why({ role, profile, mine, waiting, live, save, applied, pass }) {
  const { job } = role, { have, want, watch } = gist(job, profile), kept = lead(role), named = job.title + " at " + job.company;
  return <>
    <div className="card-place"><p><Where role={role} /></p><Pay job={job} /></div>
    {have.length > 0 && <p><b>You have</b> {within(have, 34)}</p>}
    {want.length > 0 ? <p><b>{have.length ? "They also want" : "They want"}</b> {within(want, 60)}</p> : have.length > 0 && <p>That’s everything they name</p>}
    {!want.length && watch[0] && <p><b>Heads up</b> {watch[0]}</p>}
    {waiting && !job.description && <p>Reading the posting…</p>}
    <div className="card-foot">
      {kept.url && <Apply job={kept} applied={applied}>Apply</Apply>}
      <button className="pill soft" aria-pressed={!!kept.saved} aria-label={(kept.saved ? "Unsave " : "Save ") + named} onClick={() => save(kept)}>{kept.saved ? "Saved" : "Save"}</button>
      {mine && <button className="pill soft" aria-label={named + " isn’t for me"} onClick={pass}>Not for me</button>}
    </div>
  </>;
}

function Card({ role, on, gone, late, colour, tab, stage, Mark, shared, pass }) {
  const { job } = role, title = headline(job), [seen, setSeen] = useState(on), box = useRef(null);
  // A posting from another country is fetched once its card is open and in view.
  const missing = on && !job.description;
  useEffect(() => {
    if (!missing) return;
    const watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) shared.need(job); });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [missing, job]);
  // Once read, the words stay in the card, so closing it doesn't blank it.
  if (on && !seen) setSeen(true);
  return <li className="card" ref={box} data-role={role.id} data-on={on || undefined} data-gone={gone || undefined} data-late={late || undefined} style={{ "--k":colour }}>
    <button className="card-face" tabIndex={tab ? 0 : -1} aria-label={[job.title + " at " + job.company, stage].filter(Boolean).join(", ")}>
      <Mark company={job.company} />
      <b data-long={title.length > 34 || undefined}>{title.replace(/\//g, "/\u200b")}</b>
      <span>{job.company}</span>
      {stage && <small>{stage}</small>}
    </button>
    <div className="card-why" inert={!on || gone}>{seen && <Why {...shared} role={role} pass={pass} />}</div>
  </li>;
}

function Row({ row, at, width, mine, stages, Mark, shared, pass, all }) {
  // Someone's place in a row is the job, not where it stands: rows can be read again while they look.
  const [chosen, setChosen] = useState(null), [gone, setGone] = useState(null), there = useRef(null), last = useRef({ x:-1, y:-1 }), timer = useRef(0), touch = useRef(false);
  const roles = gone ? row.roles.includes(gone.role) ? row.roles : [...row.roles.slice(0, gone.at), gone.role, ...row.roles.slice(gone.at)] : row.roles, left = gone ? roles.length - 1 : roles.length;
  const { count, open, closed, phone } = shares(width, left), shown = roles.slice(0, count + !!gone);
  there.current ||= new Set(shown.map(role => role.id));
  useEffect(() => () => clearTimeout(timer.current), []);
  const standing = shown.filter(role => role !== gone?.role), on = standing.find(role => role.id === chosen) || standing[0];
  function choose(id) { clearTimeout(timer.current); setChosen(id); }
  function move(event) {
    if (event.pointerType === "touch" || phone) return;
    const { x, y } = last.current, card = event.target.closest(".card");
    // The page moving under a still pointer isn't someone pointing.
    if (event.clientX === x && event.clientY === y) return;
    last.current = { x:event.clientX, y:event.clientY };
    clearTimeout(timer.current);
    // A quick pass over a row opens nothing.
    if (card && !card.dataset.gone && card.dataset.role !== on?.id) timer.current = setTimeout(() => setChosen(card.dataset.role), 50);
  }
  function drop(role) {
    if (gone) return;
    const at = roles.indexOf(role), next = roles[at + 1] || roles[at - 1];
    setGone({ role, at });
    setChosen(next?.id);
    pass(role);
    setTimeout(() => setGone(null), calm() ? 0 : 420);
  }
  function press(event) {
    const card = event.target.closest(".card");
    if (!card || card.dataset.gone || event.target.closest("a, button:not(.card-face)") || getSelection().toString()) return;
    if (touch.current && !phone && card.dataset.role !== on.id) return choose(card.dataset.role);
    shared.choose(roles.find(role => role.id === card.dataset.role), card);
  }
  if (!shown.length) return null;
  const note = { line:row.employers + (row.employers === 1 ? " employer wants this" : " employers want this"), skills:"on your skills list", goal:"the job you’re after", topic:!row.place ? "in any country" : (row.id === "home" ? "from " : "in ") + inWords(row.place) }[row.kind];
  return <section className="lane" data-row={row.id} style={{ "--k":colours[at % 5], "--open":open + "px", "--closed":closed + "px" }} data-phone={phone || undefined}>
    <div className="lane-head"><h2>{mine ? <Marked text={row.text} words={row.words} /> : row.text}</h2><small>{note}</small>
      {(!mine || row.count > count) && <button className="plain" aria-label={"See all: " + row.text} onClick={() => all(row)}>{mine ? "See all " + row.count.toLocaleString() : "See all"}</button>}</div>
    <ul className="cards" onPointerDown={event => { touch.current = event.pointerType === "touch"; }} onPointerMove={move} onPointerLeave={() => clearTimeout(timer.current)} onClick={press}
      onFocus={event => { if (event.target.matches(".card-face:focus-visible")) choose(event.target.closest(".card").dataset.role); }}>
      {shown.map((role, i) => <Card key={role.id} role={role} on={phone || role === on} gone={role === gone?.role} late={!there.current.has(role.id)} colour={colours[mine ? at % 5 : (at * 2 + i) % 5]}
        tab={role === on} stage={role.openings.map(item => stages.get(item.id)).find(Boolean)} Mark={Mark} shared={shared} pass={() => drop(role)} />)}
    </ul>
  </section>;
}

// Rows can be read again while someone is looking at them. Until they move on, the jobs keep their places
// and only what the cards say is brought up to date.
function useSteady(rows, held) {
  const kept = useRef(rows), [, again] = useState(0), late = useRef(false);
  if (kept.current !== rows && kept.current?.of !== rows) {
    if (held.current && kept.current?.length && rows?.length) {
      const fresh = new Map(rows.flatMap(row => row.roles).map(role => [role.id, role])), next = new Map(rows.map(row => [row.id, row]));
      late.current = true;
      kept.current = Object.assign(kept.current.map(row => ({ ...row, ...(next.has(row.id) && { count:next.get(row.id).count }), roles:row.roles.map(role => fresh.get(role.id)).filter(Boolean) })), { of:rows });
    } else kept.current = rows;
  }
  return [kept.current, () => { if (late.current) { late.current = false; kept.current = rows; again(n => n + 1); } }];
}

export function Front({ mine, everyone, total, passed, profile, tracker, waiting, need, Mark, open, choose, close, save, applied, pass, all, every, arrival, children }) {
  const box = useRef(null), held = useRef(false), origin = useRef(null), [width, setWidth] = useState(() => Math.min(innerWidth < 1700 ? 1320 : 1652, document.documentElement.clientWidth - (innerWidth > 760 ? 40 : 32)));
  const [yours, letGo] = useSteady(mine, held);
  useLayoutEffect(() => {
    const look = () => setWidth(box.current.clientWidth), watch = new ResizeObserver(look);
    look();
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const stages = useMemo(() => new Map((tracker || []).filter(item => item.stage && item.stage !== "Interested").map(item => [item.id, item.stage === "Applied" ? "Sent" : item.stage])), [tracker]);
  // Read what stands in the rows in spare moments, so opening a card never waits for it.
  useEffect(() => {
    if (!window.requestIdleCallback) return;
    const waiting = [...yours || [], ...everyone].flatMap(row => row.roles.slice(0, 6)).filter(role => role.job.description && (!role.job.fit || role.job.fit.unread));
    let id = requestIdleCallback(function next(time) {
      while (waiting.length && time.timeRemaining() > 6) { const { job } = waiting.shift(); read(job); }
      if (waiting.length) id = requestIdleCallback(next);
    });
    return () => cancelIdleCallback(id);
  }, [yours, everyone]);

  // Every marked word on the résumé opens into the jobs that ask for it.
  useLayoutEffect(() => {
    const from = arrival.current;
    if (!from || !yours?.length) return;
    arrival.current = null;
    const layer = document.createElement("div"), room = box.current, timing = { duration:opening, easing:"cubic-bezier(.5,0,.1,1)", fill:"both" }, moves = [];
    layer.className = "opening";
    layer.inert = true;
    layer.append(from.page);
    document.body.append(layer);
    from.page.animate({ opacity:[1, 0] }, { duration:300, fill:"both" });
    const rows = [...room.querySelectorAll(".rows.mine .lane")];
    rows.forEach((row, i) => {
      const marks = from.marks.get(row.dataset.row);
      row.querySelector(".lane-head").animate({ opacity:[0, 1], transform:["translateY(6px)", "none"] }, { duration:280, delay:430 + i * 60, fill:"backwards" });
      if (!marks?.length || row.getBoundingClientRect().top > innerHeight * 1.4) return void row.querySelector(".cards").animate({ opacity:[0, 1] }, { duration:300, delay:500, fill:"backwards" });
      [...row.querySelectorAll(".card")].forEach((card, j, list) => {
        const to = card.getBoundingClientRect(), start = marks[Math.floor(j * marks.length / list.length)], scrap = document.createElement("i");
        const place = (box, round) => ({ left:box.left + scrollX + "px", top:(box.y ?? box.top) + (box.fixed ? 0 : scrollY) + "px", width:box.width + "px", height:box.height + "px", borderRadius:round });
        scrap.style.background = colours[i % 5];
        layer.append(scrap);
        moves.push(scrap.animate([place({ ...start, fixed:true }, "3px"), place(to, "24px")], { ...timing, delay:i * 70 + j * 24 }).finished);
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
  }, [yours]);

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
  const shared = { profile, waiting, need, save, applied, choose:(role, node) => {
    origin.current = { id:role.id, colour:getComputedStyle(node).getPropertyValue("--k") };
    choose(lead(role));
  } };
  const group = (rows, mine) => rows.map((row, i) => <Row key={row.id} {...{ row, width, mine, stages, Mark, pass, all }} at={i} shared={{ ...shared, mine }} />);
  return <div className="front" ref={box} tabIndex={-1} onKeyDown={arrows} onPointerEnter={event => { held.current = event.pointerType !== "touch"; }}
    onPointerLeave={() => { held.current = false; letGo(); }}>
    {yours?.length > 0 && <div className="rows mine">{group(yours, true)}
      {passed > 0 && <button className="pill soft back" onClick={() => { held.current = false; pass(); }}>Bring back {passed === 1 ? "the one" : "the " + passed} you passed on</button>}
    </div>}
    {yours?.length > 0 && <h2 className="everyone">Everyone’s jobs</h2>}
    <div className="rows">{group(everyone, false)}</div>
    <button className="pill soft every" onClick={every}>See all {total.toLocaleString()} jobs</button>
    <Over open={!!open} from={from} colour={origin.current?.colour || colours[0]} close={close}>
      {open && children([...yours || [], ...everyone].flatMap(row => row.roles).find(role => role.openings.some(item => item.id === open.id)) || { id:open.id, job:open, openings:[open] })}
    </Over>
  </div>;
}

// The lines on the sheet: the first few, or the ones that found jobs with the place each belongs to.
function chosen(units, rows, most) {
  const first = units.slice(0, most), needed = new Set(rows?.map(row => row.id).filter(id => units.some(unit => unit.id === id)));
  if ([...needed].every(id => first.some(unit => unit.id === id))) return first;
  for (const id of [...needed]) needed.add(id.replace(/\.\d+$/, ""));
  for (const { id } of units) if (needed.size < most) needed.add(id);
  return units.filter(unit => needed.has(unit.id)).slice(0, most);
}

// A sheet of paper. It asks for a résumé, then becomes it.
export function Welcome({ state, graph, profile, rows, busy, upload, take, type, aim, opened }) {
  const box = useRef(null), sheet = useRef(null), [over, setOver] = useState(false), since = useRef(0);
  const reading = state === "read", units = useMemo(() => graph ? linesOf(graph) : [], [graph]), marking = reading && rows?.length > 0;
  const lines = chosen(units, marking ? rows : null, 5), row = id => marking ? rows.findIndex(row => row.id === id) : -1;
  let marks = 0;
  const line = (id, text, key = id) => {
    const at = row(id), from = marks;
    if (at < 0) return <p key={key}>{text}</p>;
    marks += rows[at].words.length;
    return <p key={key} data-row={id} style={{ "--k":colours[at % 5] }}><Marked text={text} words={rows[at].words} at={from} /></p>;
  };
  useEffect(() => { if (reading) since.current = performance.now(); }, [reading]);
  useEffect(() => {
    if (!marking) return;
    if (calm()) return opened(null);
    const timer = setTimeout(() => {
      const found = new Map([...sheet.current.querySelectorAll("[data-row]")].map(line => [line.dataset.row, [...line.querySelectorAll("mark")].map(mark => { const { left, top, width, height } = mark.getBoundingClientRect(); return { left, top:top + scrollY + 2, width, height:height - 3 }; })]));
      const { left, top, width, height } = box.current.getBoundingClientRect(), page = box.current.cloneNode(true);
      page.style.cssText = `position:absolute;margin:0;left:${left + scrollX}px;top:${top + scrollY}px;width:${width}px;height:${height}px`;
      page.dataset.still = "";
      opened({ marks:found, page });
    }, Math.max(0, 900 - (performance.now() - since.current)) + marks * 90 + 620);
    return () => clearTimeout(timer);
  }, [marking]);
  const bring = event => { event.preventDefault(); setOver(false); if (event.dataTransfer.files[0]) take(event.dataTransfer.files[0]); };
  return <section className="welcome" ref={box} data-state={state} data-over={over || undefined} data-marking={marking || undefined}
    {...(state === "ask" && { onDragOver:event => { event.preventDefault(); setOver(true); }, onDragLeave:event => { if (!event.currentTarget.contains(event.relatedTarget)) setOver(false); }, onDrop:bring })}>
    <div className="sheet" ref={sheet}>
      {reading ? <div className="page-lines" role="status" aria-label="Reading your résumé">
        <p><b>{profile?.full_name}</b></p>
        {profile?.goal && line("goal", profile.goal)}
        {lines.map(unit => line(unit.id, unit.text.replace(/\s*·\s*/g, ", ")))}
        {profile?.skills && line("skills", profile.skills)}
      </div> : state === "goal" ? <form onSubmit={event => { event.preventDefault(); const goal = new FormData(event.target).get("goal").trim(); if (goal && goal !== profile.goal) aim(goal); }}>
        <h1>{profile?.goal ? "Nothing close to " + profile.goal + " today." : "What work are you after?"}</h1>
        <p>{profile?.goal ? "New jobs arrive every day. You can also try something near it." : "We read your résumé, but no line in it matches a job here yet. Name the work and we’ll look again."}</p>
        <div><input name="goal" aria-label="The work you want" autoComplete="off" maxLength={80} defaultValue={profile?.goal} placeholder="Barista, shop assistant, driver" /><button className="pill black" disabled={busy}>{busy ? "Looking…" : "Look again"}</button></div>
      </form> : <>
        <h1>Start with your résumé.</h1>
        <p>We’ll show you who’s hiring for what you’ve already done. It’s free, and your résumé never leaves this {matchMedia("(pointer:coarse)").matches ? "device" : "computer"}.</p>
        <div><button className="pill black add-resume" onClick={upload}>Add your résumé</button><span><i>or drop it here, </i>or <button className="plain" onClick={type}>type it in</button></span></div>
      </>}
    </div>
  </section>;
}

// Somewhere for the eye to rest while the jobs arrive.
export const BlankRows = () => <div className="front" aria-hidden="true"><div className="rows">{[0, 1, 2].map(at => <div className="lane blank" key={at}><div className="lane-head" /><ul className="cards">{[0, 1, 2, 3, 4].map(i =>
  <li className="card" key={i} data-on={!i || undefined} style={{ "--k":colours[(at * 2 + i) % 5] }} />)}</ul></div>)}</div></div>;
