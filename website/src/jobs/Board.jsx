import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { gist, headline, listing, reach, read, terms } from "./gist.js";
import { usePay } from "./Pay.jsx";
import { Icon } from "./Icon.jsx";
import { applyNote } from "./addon.js";
import { remoteWorkPlace } from "./intent.js";

const making = { duration:380, easing:"cubic-bezier(.16,.84,.24,1)" };
const tall = 84, gap = 10, least = 282, spare = 6;
export const colours = ["#43b0ff", "#ff9238", "#ff82c6", "#a48dff", "#46dd86"];
// Two steps along and one down: neighbours never share a colour, however many stand side by side.
const colourOf = (at, across) => colours[(at % across * 2 + Math.floor(at / across)) % 5];
const scraps = ["4% 6%,97% 0,100% 90%,0 100%", "0 0,95% 7%,100% 100%,3% 94%", "2% 0,100% 5%,96% 100%,0 92%", "0 8%,100% 0,97% 93%,4% 100%"];
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function posted(value) {
  const days = Math.round((new Date().setHours(12, 0, 0, 0) - new Date(value).setHours(12, 0, 0, 0)) / 86400000);
  return "Posted " + (days < 1 ? "today" : days < 2 ? "yesterday" : days < 14 ? days + " days ago" : Math.floor(days / 7) + " weeks ago");
}
export function Pay({ job, detail = false }) {
  return <PayLabel job={job} pay={usePay(job)} detail={detail} />;
}
function PayLabel({ job, pay, detail }) {
  const { short, note } = pay;
  if (!short) return detail && job.pay && <span className="pay-note">{job.pay}</span>;
  const amount = detail || short.length < 16 ? short : short.replace(" an hour", "/hr").replace(" a month", "/mo").replace(" a week", "/wk").replace(" a day", "/day");
  return <>
    <span className="pay-scrap" title={note || job.pay} style={{ "--p":scraps[job.title.length % 4] }}>{amount}</span>
    {detail && note && <span className="pay-note">{note}</span>}
  </>;
}
export function Where({ role }) {
  const check = role.job.guidance?.find(reason => reason.label === "Check remote location");
  if (check) return <b>{check.label}</b>;
  const location = role.job.searchLocation === "global" ? "Worldwide" : !role.job.remoteLocationLabel && role.job.searchLocation && remoteWorkPlace(role.job);
  const { how, place, extra } = terms(location ? { ...role, job:{ ...role.job, location } } : role);
  return <>{how && <b>{how}</b>}{how && place && " "}{place}{(how || place) && extra && ", "}{extra}</>;
}
export const Apply = ({ job, applied, children }) => <a className="pill black" href={job.url} target="_blank" rel="noopener noreferrer"
  title={applyNote(job)} onPointerEnter={event => { event.currentTarget.title = applyNote(job); }} onClick={event => applied(job, event)}>{children}</a>;

let pen;
const widths = new Map();
function measure(text) {
  if (!widths.has(text)) {
    pen ||= document.createElement("canvas").getContext("2d");
    pen.font = '17px "Young Serif"';
    widths.set(text, pen.measureText(text).width);
  }
  return widths.get(text);
}

// What a tile adds when someone points at it. Everything already on it stays where it was.
function More({ role, profile, waiting, live, save, applied }) {
  const { job } = role, { have, want, watch } = gist(job, profile), kept = lead(role);
  return <div className="job-more" inert={!live}>
    <div>
      <p><Where role={role} /></p>
      {have.length > 0 && <p><b>You have</b> {listing(have, 4)}</p>}
      {want.length > 0 && <p><b>{have.length ? "They also want" : "They want"}</b> {listing(want, 4)}</p>}
      {watch[0] && <p><b>Heads up</b> {watch[0]}</p>}
      {waiting && !job.description && !job.facts && <p>Reading the posting…</p>}
    </div>
    <div className="job-foot">
      <span>{posted(job.posted)}</span>
      <button className="pill soft round" aria-pressed={!!kept.saved} aria-label={(kept.saved ? "Unsave " : "Save ") + job.title + " at " + job.company} onClick={() => save(kept)}><Icon name="saved" filled={kept.saved} /></button>
      {kept.url && <Apply job={kept} applied={applied}>Apply</Apply>}
    </div>
  </div>;
}

const Tile = memo(function Tile({ role, at, colour, hot, by, wait, tab, long, stage, short, Mark, shared }) {
  const { job } = role, { saved:kept, url } = lead(role), [seen, setSeen] = useState(false), mark = (stage || kept) && <small>{stage || <Icon name="saved" filled />}</small>;
  const pay = usePay(job);
  // Once read, the words stay in the tile, so closing it doesn't blank it.
  if (hot && !seen) setSeen(true);
  return <div className="job" data-at={at} data-lit={hot ? "" : undefined} data-on={hot?.on ? "" : undefined}
    style={{ "--k":colour, "--f":reach(job.fit) + "%", "--n":at, ...(by && { translate:`0 ${by}px`, "--w":wait + "ms" }), ...(hot && { "--x":hot.x + "px", "--y":hot.y + "px" }), ...(hot?.on && { "--tall":(hot.tap || tall + hot.room) + "px" }), ...(hot?.tap && { height:hot.tap }) }}>
    <div className="job-card">
      <button className="job-top" tabIndex={tab ? 0 : -1} aria-label={[job.title + " at " + job.company, pay.label, stage || kept && "Saved"].filter(Boolean).join(", ")}>
        <Mark company={job.company} />
        <span className="job-name"><b data-long={long || undefined}>{headline(job)}</b><span><span>{job.company}</span><PayLabel job={job} pay={pay} />{short && mark}</span>{short && <em><Where role={role} /></em>}</span>
        {!short && mark}
      </button>
      {short && url && <Apply job={lead(role)} applied={shared.applied}>Apply</Apply>}
      {!short && (hot || seen) && <More role={role} live={!!hot?.on} {...shared} />}
    </div>
  </div>;
});

// The opened job grows out of its tile, and goes back into it. On a phone a finger can also pull it down and away.
export function Over({ open, from, colour, close, children }) {
  const [up, setUp] = useState(open), last = useRef(null), box = useRef(null), outside = useRef(false), midway = useRef(null), pulled = useRef(null), shut = useRef(close), around = event => event.target.matches(".over, .over-veil, .over-room");
  shut.current = close;
  if (open) { last.current = children; if (!up) setUp(true); }
  useLayoutEffect(() => {
    if (!up) return;
    const card = box.current.querySelector(".over-card"), veil = box.current.querySelector(".over-veil"), start = from(), was = midway.current, flung = !open && pulled.current;
    const place = card.getBoundingClientRect(), height = Math.min(place.height, Math.max(0, -place.top) + innerHeight * 1.2);
    // It answers in the first frame, and one that is stopped half way turns round from where it is.
    const timing = { duration:open ? 300 : 230, easing:"cubic-bezier(.2,.7,.2,1)", fill:"both" }, whole = { transform:"none", clipPath:`inset(0 0 ${place.height - height}px 0 round 34px)` }, small = start && {
      transform:`translate(${start.left - place.left}px,${start.top - place.top}px)`,
      clipPath:`inset(0 ${Math.max(0, place.width - start.width)}px ${Math.max(0, place.height - start.height)}px 0 round 22px)`,
    }, lit = was?.lit ?? (open ? 0 : 1);
    const moves = calm() ? [] : flung ? [veil.animate({ opacity:[getComputedStyle(veil).opacity, 0] }, timing), card.animate({ transform:["none", `translateY(${innerHeight - place.top}px)`] }, { ...timing, duration:Math.max(120, Math.min(260, (innerHeight - place.top) / Math.max(1.6, flung.speed))) })] :
      [veil.animate({ opacity:[lit, open ? 1 : 0] }, timing), ...small ? [card.animate([was?.shape || (open ? small : whole), open ? whole : small], timing)] : [card.animate({ opacity:[lit, open ? 1 : 0] }, timing)],
        // The card underneath says the same thing in fewer words, so one fades into the other.
        ...small && !open ? [card.animate({ opacity:[1, 0] }, { duration:110, delay:120, fill:"both" })] : []];
    midway.current = pulled.current = null;
    let active = true, running = true;
    Promise.all(moves.map(move => move.finished)).catch(() => {}).then(() => {
      running = false;
      if (!active) return;
      if (open) moves.forEach(move => move.cancel());
      else setUp(false);
    });
    return () => {
      active = false;
      if (running && moves.length && small) { const { transform, clipPath } = getComputedStyle(card); midway.current = { shape:{ transform, clipPath }, lit:getComputedStyle(veil).opacity }; }
      moves.forEach(move => move.cancel());
    };
  }, [open, up]);
  useEffect(() => {
    if (!open) return;
    const sheet = box.current, card = sheet.querySelector(".over-card"), veil = sheet.querySelector(".over-veil");
    let start = null, before = null, speed = 0;
    const lay = down => { card.style.translate = down ? `0 ${down}px` : ""; veil.style.opacity = down ? Math.max(.2, 1 - down / card.offsetHeight) : ""; };
    const down = event => { const { clientX:x, clientY:y } = event.touches[0]; start = event.touches.length === 1 && innerWidth <= 760 && (sheet.scrollTop <= 0 || event.target.closest(".over-head")) ? { x, y, t:event.timeStamp } : null; before = null; };
    const move = event => {
      if (!start) return;
      const { clientX:x, clientY:y } = event.touches[0], far = y - start.y;
      // Up or sideways is reading. Only the first movement decides.
      if (!before && (far <= 0 || Math.abs(x - start.x) > far)) return void (start = null);
      if (event.cancelable) event.preventDefault();
      const now = (y - (before || start).y) / Math.max(1, event.timeStamp - (before || start).t);
      speed = before ? .6 * speed + .4 * now : now;
      before = { y, t:event.timeStamp };
      lay(Math.max(0, far));
    };
    const leave = event => {
      if (!before) return void (start = null);
      const far = before.y - start.y, resting = event.timeStamp - before.t > 90;
      start = before = null;
      if (event.type === "touchend" && far > 8 && (far > 130 || !resting && speed > .45)) { pulled.current = { speed }; return shut.current(); }
      lay(0);
      if (far > 0 && !calm()) card.animate({ translate:[`0 ${far}px`, "0 0"] }, { duration:320, easing:"cubic-bezier(.2,1.2,.4,1)" });
    };
    sheet.addEventListener("touchstart", down, { passive:true });
    sheet.addEventListener("touchmove", move, { passive:false });
    sheet.addEventListener("touchend", leave);
    sheet.addEventListener("touchcancel", leave);
    return () => { sheet.removeEventListener("touchstart", down); sheet.removeEventListener("touchmove", move); sheet.removeEventListener("touchend", leave); sheet.removeEventListener("touchcancel", leave); };
  }, [open, up]);
  // The page underneath waits, exactly where it was.
  useLayoutEffect(() => {
    if (!open) return;
    const page = document.documentElement, rest = document.querySelectorAll(".head, .find, .page");
    page.style.overflow = "hidden";
    rest.forEach(part => { part.inert = true; });
    return () => { page.style.overflow = ""; rest.forEach(part => { part.inert = false; }); };
  }, [open]);
  return up && createPortal(<div className="over" ref={box} style={{ "--k":colour }} inert={!open || undefined}
    // Letting go outside after selecting some text is not a press outside.
    onPointerDown={event => { outside.current = around(event); }} onClick={event => { if (outside.current && around(event)) close(); }}>
    <div className="over-veil" />
    <div className="over-room"><div className="over-card">{open ? children : last.current}</div></div>
  </div>, document.body);
}

// New jobs and matches can arrive while someone is reading. The tiles keep their
// places until the person has moved on: what they say is brought up to date,
// jobs that closed are taken out, and new ones wait at the end.
function useOrder(roles, turn, held, moved) {
  const kept = useRef(null);
  return useMemo(() => {
    const before = kept.current;
    if (before?.turn === turn && held.current()) {
      const fresh = new Map(roles.map(role => [role.id, role])), order = [];
      for (const { id } of before.roles) if (fresh.has(id)) { order.push(fresh.get(id)); fresh.delete(id); }
      kept.current = { turn, roles:order.concat([...fresh.values()]), late:true };
    } else kept.current = { turn, roles };
    return kept.current;
  }, [roles, turn, moved]);
}

// Someone can have kept the Berlin opening of a role that also stands in London. The tile speaks for the one they kept.
export const lead = role => role.openings.find(item => item.saved) || role.job;

const room = () => Math.min(innerWidth < 1700 ? 1320 : 1652, document.documentElement.clientWidth - (innerWidth > 760 ? 40 : 32));
const fitting = width => Math.max(1, Math.floor((width + gap) / (least + gap)));

// Every open job, one small tile each. Only the tiles near the window are on the page.
export function Board({ rows, asked, fits, profile, tracker, waiting, need, Mark, open, choose, close, save, applied, children }) {
  const turn = asked + !!fits, grid = useRef(null), touch = useRef(false), last = useRef({ t:0, x:0, y:0 }), timer = useRef(0), now = useRef(null), origin = useRef(null);
  const [hot, setHot] = useState(null), [tab, setTab] = useState(0), [row, setRow] = useState(0), [width, setWidth] = useState(room), [lettered, setLettered] = useState(false);
  const held = useRef(null);
  held.current = () => !!now.current || !!open || scrollY > 260;
  // The job someone was looking at can close.
  useLayoutEffect(() => {
    if (!now.current || all.current.some(role => role.id === now.current.id)) return;
    now.current = null;
    setHot(null);
  });
  const [moved, setMoved] = useState(0), { roles, late } = useOrder(rows, turn, held, moved), all = useRef(roles);
  all.current = roles;
  const roleOf = node => all.current[+node.dataset.at]?.id;
  // On a phone a tile already says all it has to, and a press opens the job.
  const phone = width < 700, across = fitting(width), step = tall + gap, wide = (width - gap * (across - 1)) / across - 88;
  const stages = useMemo(() => new Map((tracker || []).filter(item => item.stage && item.stage !== "Interested").map(item => [item.id, item.stage === "Applied" ? "Sent" : item.stage])), [tracker]);

  useLayoutEffect(() => {
    const look = () => {
      const { top, width } = grid.current.getBoundingClientRect();
      setWidth(width);
      setRow(Math.max(0, Math.floor(-top / step / 3) * 3));
    };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(grid.current);
    const scroll = () => {
      look();
      // A card opened by the mouse belongs to the place it was opened in.
      if (now.current && !touch.current && !now.current.byKey) { clearTimeout(timer.current); change(null); }
    };
    addEventListener("scroll", scroll, { passive:true });
    return () => { watch.disconnect(); removeEventListener("scroll", scroll); clearTimeout(timer.current); };
  }, []);
  useEffect(() => { document.fonts.load('17px "Young Serif"').catch(() => {}).then(() => { widths.clear(); setLettered(true); }); }, []);
  // A new question starts from its first answer, however far down the last one was read.
  const answered = useRef(turn);
  useLayoutEffect(() => {
    if (answered.current === turn) return;
    answered.current = turn;
    clearTimeout(timer.current);
    now.current = null;
    setHot(null);
    setTab(0);
    const above = grid.current.getBoundingClientRect().top - grid.current.closest(".find").querySelector(".seek").offsetHeight;
    if (above < 0) scrollBy(0, above);
  }, [turn]);

  // When a closer job moves up, everyone can see it move.
  const stood = useRef({}), glides = useRef(0);
  useLayoutEffect(() => {
    const before = stood.current, places = new Map(visible.map((role, i) => [role.id, first * across + i]));
    stood.current = { roles, asked, across, places };
    if (!before.roles || before.roles === roles || before.asked !== asked || before.across !== across || calm()) return;
    const side = (width + gap) / across, timing = { duration:420, easing:"cubic-bezier(.3,0,.1,1)" };
    // A few new tiles fade in among the ones that stay. When nearly all are new, fading them would blank the page.
    const few = [...places.keys()].filter(id => !before.places.has(id)).length < places.size / 3;
    for (const [id, at] of places) {
      const from = before.places.get(id);
      if (from !== undefined && from !== at) glides.current = performance.now() + timing.duration;
      if (from === undefined) { if (few) tileAt(at).animate({ opacity:[0, 1] }, timing); }
      else if (from !== at) tileAt(at).animate({ transform:[`translate(${(from % across - at % across) * side}px,${(Math.floor(from / across) - Math.floor(at / across)) * step}px)`, "none"] }, timing);
    }
  });

  // The colour runs in once, when the matches first arrive.
  const [fresh, setFresh] = useState(false), had = useRef(false);
  useEffect(() => {
    if (!fits || had.current) return;
    had.current = true;
    setFresh(true);
    const done = setTimeout(() => setFresh(false), 1600);
    return () => clearTimeout(done);
  }, [fits]);

  const shown = Math.ceil(innerHeight / step), lines = Math.ceil(roles.length / across), up = hot?.on ? hot : hot?.held, spot = up ? roles.findIndex(role => role.id === up.id) : -1;
  const first = Math.max(0, row - spare), end = Math.min(lines, row + shown + spare);
  // A tapped card is taller than its row. Far out of view it's only its height that stays.
  const extra = spot < 0 || !up.tap ? [0, 0] : [Math.floor(spot / across) < first ? up.tap - tall : 0, Math.floor(spot / across) >= end ? up.tap - tall : 0];
  // What stands under the wall makes room too, when the open card is near its end.
  const under = spot >= 0 && !up.tap && end === lines ? up.lift + up.room : 0;
  useLayoutEffect(() => { grid.current.parentElement.style.setProperty("--under", under + "px"); }, [under]);
  const visible = roles.slice(first * across, end * across), tabbed = tab >= first * across && tab < end * across ? tab : Math.min(roles.length - 1, row * across);

  // How far each tile stands from its own place while a card near it is open.
  const aside = at => {
    if (spot < 0 || up.tap || at % across !== spot % across) return 0;
    return up.lift + (at > spot ? up.room : 0);
  };

  // Without facts in the list, read what is on screen in spare moments, so pointing at a tile never waits for it.
  useEffect(() => {
    if (!window.requestIdleCallback) return;
    const waiting = visible.filter(role => !role.job.fit && !role.job.facts);
    let id = requestIdleCallback(function next(time) {
      while (waiting.length && time.timeRemaining() > 6) { const { job } = waiting.shift(); if (!read(job)) need?.(job); }
      if (waiting.length) id = requestIdleCallback(next);
    });
    return () => cancelIdleCallback(id);
  }, [roles, first, end]);

  // Pointing answers in the same frame, so the state is written straight through.
  function change(next) { now.current = next; flushSync(() => setHot(next)); }
  const tileAt = at => grid.current.querySelector(`[data-at="${at}"]`);
  function light(node, event) {
    const { left, top, width } = node.getBoundingClientRect(), id = roleOf(node), here = now.current, held = here?.on ? here : here?.held;
    // The open card stays open until the next one does, so the tiles don't slide about under a passing pointer.
    change(held?.id === id ? held : { id, held, x:event ? event.clientX - left : width / 2, y:event ? event.clientY - top : tall / 2 });
  }
  function show(node, { event, tap, byKey } = {}) {
    clearTimeout(timer.current);
    const before = node.getBoundingClientRect().top;
    if (now.current?.id !== roleOf(node)) light(node, event);
    const more = node.querySelector(".job-more");
    // Focus can come back while the page is still being drawn. Its words are there a moment later.
    if (!more) return void (timer.current = setTimeout(() => { if (node.isConnected && now.current?.id === roleOf(node)) show(node, { event, tap, byKey }); }));
    const height = Math.max(178, tall + more.offsetHeight), opens = { ...now.current, held:null, on:true, byKey };
    if (!tap) {
      // The tiles below move down to make room. Where the window ends too soon its whole column moves up a little, but never away from the pointer.
      const top = grid.current.getBoundingClientRect().top + Math.floor(node.dataset.at / across) * step, roof = grid.current.closest(".find").querySelector(".seek").getBoundingClientRect().bottom;
      // A column that has already moved up comes back a little at each tile, so the one being reached for doesn't slide out from under the pointer.
      const stands = parseFloat(node.style.translate.split(" ")[1]) || 0;
      let lift = Math.max(Math.min(0, stands < 0 ? stands + 30 : 0, innerHeight - 10 - top - height), roof - top);
      if (!byKey) lift = Math.min(Math.max(lift, last.current.y - top - height + 6), last.current.y - top - 6);
      return change({ ...opens, lift:Math.round(lift), room:height - tall });
    }
    // Under a finger the tile really grows, so the page can be read on past it. The others go to their new places at its pace.
    const topOf = item => item.getBoundingClientRect().top, tiles = [...grid.current.children], were = tiles.map(topOf);
    change({ ...opens, tap:height });
    // The tile that was open above has closed. Keep this one under the finger, and all of it in view.
    scrollBy(0, topOf(node) - before);
    const over = node.getBoundingClientRect().bottom - innerHeight + 12;
    if (!calm()) tiles.forEach((item, i) => {
      const by = were[i] - topOf(item);
      if (by) item.animate({ translate:[`0 ${by}px`, "0 0"] }, making);
    });
    if (over > 0) scrollBy({ top:over, behavior:calm() ? "auto" : "smooth" });
  }
  // The card opens the moment the pointer slows on a tile. A quick pass over the wall only leaves colour behind.
  function move(event) {
    if (event.pointerType === "touch" || open || phone) return;
    touch.current = false;
    // While tiles are on their way to a new place, no card opens. The one the pointer ends on does.
    const wait = glides.current - performance.now(), { clientX, clientY } = event;
    if (wait > 0) {
      last.current = { t:event.timeStamp, x:clientX, y:clientY };
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        const node = document.elementFromPoint(clientX, clientY)?.closest(".job");
        if (grid.current?.contains(node)) show(node, { event });
      }, wait);
      return;
    }
    const node = event.target.closest(".job"), { t, x, y } = last.current, far = Math.hypot(event.clientX - x, event.clientY - y);
    const slow = far < 40 && far / Math.max(1, event.timeStamp - t) < .9;
    last.current = { t:event.timeStamp, x:event.clientX, y:event.clientY };
    const here = now.current;
    if (node && here?.on && here.id === roleOf(node)) return;
    clearTimeout(timer.current);
    // Between two tiles the open one stays, so the one being reached for doesn't slide away.
    if (!node) return here && !here.on && !here.held && change(null);
    if (here?.id !== roleOf(node)) light(node, event);
    if (slow) show(node, { event });
    else timer.current = setTimeout(() => { if (node.isConnected && now.current?.id === roleOf(node)) show(node); }, 60);
  }
  function leave(event) {
    if (event.pointerType === "touch") return;
    clearTimeout(timer.current);
    if (now.current) change(null);
    if (late) setMoved(n => n + 1);
  }
  function press(event) {
    const node = event.target.closest(".job");
    if (!node || event.target.closest("button:not(.job-top), a") || getSelection().toString()) return;
    const at = +node.dataset.at;
    if (touch.current && !phone && !(now.current?.on && now.current.id === roles[at].id)) return show(node, { event, tap:true });
    setTab(at);
    origin.current = null;
    choose(lead(roles[at]));
  }
  function arrows(event) {
    const by = { ArrowRight:1, ArrowLeft:-1, ArrowDown:across, ArrowUp:-across }[event.code], node = event.target.closest(".job");
    if (!by || !event.target.matches(".job-top") || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const next = +node.dataset.at + by;
    if (!roles[next]) return;
    flushSync(() => setTab(next));
    const top = tileAt(next)?.querySelector(".job-top");
    top?.focus({ preventScroll:true });
    top?.scrollIntoView({ block:"nearest" });
  }
  // The opened job's own tile, wherever it stands by now.
  const placeOf = id => all.current.findIndex(role => role.openings.some(item => item.id === id));
  if (open && origin.current?.id !== open.id) origin.current = { id:open.id, colour:colourOf(Math.max(0, placeOf(open.id)), across) };
  const from = () => {
    const card = origin.current && tileAt(placeOf(origin.current.id))?.querySelector(".job-card");
    if (!card) return null;
    const { left, top, width, height } = card.getBoundingClientRect(), on = card.parentElement.hasAttribute("data-on");
    return top > -tall && top < innerHeight ? { left, top, width, height:on ? height : tall } : null;
  };
  const opened = useRef(false);
  useEffect(() => {
    // Its place may be far off by now, if a résumé has moved it. Then the jobs as a whole take the focus.
    if (opened.current && !open) (from() ? tileAt(placeOf(origin.current.id)).querySelector(".job-top") : grid.current).focus({ preventScroll:true });
    opened.current = !!open;
    if (open || !late) return;
    // What changed behind the opened job falls into place once it has gone back.
    const settle = setTimeout(() => setMoved(n => n + 1), 260);
    return () => clearTimeout(settle);
  }, [open]);
  const calls = useRef(null);
  calls.current = { save, applied };
  const shared = useMemo(() => ({ profile, waiting, save:job => calls.current.save(job), applied:(...at) => calls.current.applied(...at) }), [profile, waiting]);
  return <>
    <section className="jobs" aria-label="Open jobs" ref={grid} tabIndex={-1} data-phone={phone || undefined} data-fits={fits || undefined} data-fresh={fresh || undefined}
      style={{ gridTemplateColumns:`repeat(${across},minmax(0,1fr))`, paddingTop:first * step + extra[0], paddingBottom:Math.max(0, lines - end) * step + extra[1] }}
      onPointerDown={event => { touch.current = event.pointerType === "touch"; }} onPointerMove={move} onPointerLeave={leave} onClick={press} onKeyDown={arrows}
      onFocus={event => {
        if (!event.target.matches(".job-top:focus-visible")) return;
        const node = event.target.closest(".job");
        setTab(+node.dataset.at);
        if (!phone) show(node, { byKey:true });
      }}
      onBlur={event => {
        if (!now.current?.byKey || event.currentTarget.contains(event.relatedTarget)) return;
        change(null);
        if (late) setMoved(n => n + 1);
      }}>
      {visible.map((role, i) => {
        const at = first * across + i, by = aside(at);
        return <Tile key={role.id} role={role} at={at} colour={colourOf(at, across)} hot={hot?.id === role.id ? hot : up?.id === role.id ? up : null} by={by} wait={by && Math.min(6, Math.max(0, Math.abs(at - spot) / across - 1)) * 8} tab={tabbed === at} short={phone} stage={role.openings.map(item => stages.get(item.id)).find(Boolean)}
          long={!phone && lettered && measure(headline(role.job)) > wide * 1.84} Mark={Mark} shared={shared} />;
      })}
    </section>
    <Over open={!!open} from={from} colour={origin.current?.colour || colours[0]} close={close}>
      {open && children(roles.find(role => role.openings.some(item => item.id === open.id)) || { id:open.id, job:open, openings:[open] })}
    </Over>
  </>;
}

// Somewhere for the eye to rest while the jobs arrive. The real ones take the same places, in the same colours.
export const Blank = () => <div className="jobs blank" aria-hidden="true" style={{ gridTemplateColumns:"repeat(auto-fill,minmax(min(282px,100%),1fr))" }}>
  {Array.from({ length:24 }, (_, i) => <div className="job" key={i} style={{ "--k":colourOf(i, fitting(room())) }}><div className="job-card" /></div>)}</div>;
