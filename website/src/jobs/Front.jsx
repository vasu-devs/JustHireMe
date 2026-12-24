import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { paint } from "./companies.js";
import { partners } from "./partners.js";
import "./front.css";

const face = size => `820 ${size}px "Sofia Sans Extra Condensed"`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const swift = "cubic-bezier(.76,0,.24,1)";

// Names most people know, in colours that differ from one to the next. Only the ones hiring today are used.
const known = ["Airbnb", "MongoDB", "Lyft", "Figma", "Cloudflare", "Stripe", "Anthropic", "Nasdaq", "Databricks", "Coinbase", "OpenAI", "Datadog", "Duolingo", "Notion", "Reddit", "Discord", "Pinterest", "Monzo"];
// A company's own tile, if it can be seen behind this page.
const tileOf = name => [...document.querySelectorAll(".tiles:not(.past) .tile")].find(tile => tile.dataset.company === name && tile.getBoundingClientRect().bottom < innerHeight + 60);
const nobody = { name:"Somebody", back:"#e8501c", text:"#10131a", waiting:true };

// Everyone the page addresses, in turn. Until the list arrives it can only say "Somebody".
function guests(board) {
  if (!board?.everyone.length) return [nobody];
  const hiring = new Map(board.everyone.map(company => [company.name, company]));
  const listed = known.filter(name => hiring.has(name)), placed = listed.filter(tileOf);
  // Best are the ones that can fold into their own tile, whatever the window shows of the wall.
  const names = placed.length > 3 ? placed : listed, few = names.length < 4;
  const people = (few ? board.everyone.slice(0, 12).map(company => company.name) : names).map(name => ({ name, ...paint(name), role:hiring.get(name).roles[0].openings[0] }));
  // A company that helps gets a turn of its own, after every third employer.
  return people.flatMap((guest, i) => i % 3 === 2 && partners.length ? [guest, { ...partners[(i - 2) / 3 % partners.length], partner:true }] : [guest]);
}

// Lettering as large as the window allows, set by what each line really reaches:
// tall letters above it and tails below, so lines sit close and never touch.
const rise = text => /[A-Zbdfhijklt]/.test(text) ? .75 : .56, drop = text => /[gjpqy]/.test(text) ? .2 : /,/.test(text) ? .15 : .01;
let pen;
function compose(name, plea, share, { width, height }) {
  pen ||= document.createElement("canvas").getContext("2d");
  pen.font = face(100);
  const measure = text => {
    const m = pen.measureText(text);
    return { text, left:m.actualBoundingBoxLeft / 100, wide:(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 100, base:(1 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 100) / 2 };
  };
  const tall = height > width * 1.05, pad = Math.max(16, width * .024), room = width - pad * 2;
  const roof = tall ? 80 : Math.max(66, width * .058), floor = height - (tall && width <= 700 ? 162 : Math.max(92, width * .06));
  const title = measure(name + ","), lines = (tall ? plea.split(" ") : [plea]).map(measure);
  const steps = lines.map((line, i) => i ? drop(lines[i - 1].text) + rise(line.text) + .05 : 0), depth = steps.reduce((sum, step) => sum + step, 0);
  const tail = drop(lines.at(-1).text), size = Math.min(room / Math.max(...lines.map(line => line.wide)), (floor - roof) / (rise(lines[0].text) + depth + tail + share));
  const place = (line, s, baseline) => ({ text:line.text, size:s, left:pad + line.left * s, top:baseline - line.base * s });
  const first = floor - (tail + depth) * size, top = first - (rise(lines[0].text) + .04) * size;
  const big = Math.min(room / title.wide, (top - roof) / (.75 + drop(title.text)));
  let baseline = first;
  return { name:place(title, big, top - drop(title.text) * big), plea:lines.map((line, i) => place(line, size, baseline += steps[i] * size)) };
}

function Sheet({ guest, size, line, leave, first, past }) {
  const box = useRef(null), plea = guest.partner ? "thank you." : "just hire me.";
  const set = useMemo(() => size && compose(guest.name, plea, guest.partner ? 1.25 : .68, size), [guest, size]);
  useLayoutEffect(() => {
    if (first || past || calm()) return;
    const sheet = box.current, timing = { duration:780, easing:swift };
    sheet.animate({ clipPath:["inset(100% 0 0)", "inset(0 0 0)"] }, timing);
    sheet.querySelector(".front-name")?.animate({ translate:["0 16vh", "0 0"] }, timing);
  }, []);
  const style = ({ size, left, top }) => ({ fontSize:size, left, top }), name = set && <>{guest.name}<i>,</i></>;
  return <div className="front-sheet" data-past={past || undefined} aria-hidden={past || undefined} inert={past || undefined} ref={box} style={{ "--back":guest.back, "--text":guest.text }}>
    <header><b>Just hire me</b><a href="/desktop/">Desktop app</a></header>
    {set && <>
      {guest.role ? <button className="front-name" style={style(set.name)} onClick={() => leave(guest)} aria-label={"See jobs at " + guest.name}>{name}</button> :
        <span className="front-name" style={style(set.name)}>{name}</span>}
      {set.plea.map(row => <span className="front-plea" key={row.text} style={style(row)}>{row.text}</span>)}
    </>}
    <footer>
      <p>{guest.partner ? <>{guest.line} <a href={guest.link} target="_blank" rel="noopener noreferrer">{guest.go}</a></> : line}</p>
      <button className="front-go" onClick={() => leave()}>See who’s hiring</button>
    </footer>
  </div>;
}

// The first thing a new visitor sees. It asks one company at a time, then folds
// into that company's place on the wall, which has been loading underneath.
export function Front({ board, down, done }) {
  const dialog = useRef(null), leaving = useRef(false), cast = useRef(null);
  const [turn, setTurn] = useState({ now:nobody, past:null, at:-1, n:0 }), [held, setHeld] = useState(false);
  // Pointing at a link, or the way in, stops the page. A mouse left lying on a name only slows it.
  const [size, setSize] = useState(null), [away, setAway] = useState(document.hidden);
  const waiting = turn.now.waiting, ready = !!board?.everyone.length;

  useLayoutEffect(() => {
    const page = dialog.current;
    if (!page.open) page.showModal();
    page.focus();
    let active = true;
    const read = () => { if (active) setSize({ width:page.clientWidth, height:page.clientHeight }); };
    document.fonts.load(face(100)).catch(() => {}).then(read);
    const watch = new ResizeObserver(() => { if (document.fonts.check(face(100))) read(); });
    watch.observe(page);
    const seen = () => setAway(document.hidden);
    document.addEventListener("visibilitychange", seen);
    return () => { active = false; watch.disconnect(); document.removeEventListener("visibilitychange", seen); };
  }, []);

  useEffect(() => {
    if (!size || held === "still" || away || !ready || !waiting && calm()) return;
    const timer = setTimeout(() => {
      const people = cast.current ||= guests(board);
      setTurn(({ now, at, n }) => ({ now:people[(at + 1) % people.length], past:now, at:(at + 1) % people.length, n:n + 1 }));
    }, waiting ? 700 : held ? 6500 : 2500);
    return () => clearTimeout(timer);
  }, [turn, size, held, away, ready]);

  useEffect(() => {
    const tint = document.querySelector("meta[name=theme-color]"), before = tint?.content;
    if (tint) tint.content = turn.now.back;
    return () => { if (tint) tint.content = before; };
  }, [turn.now]);

  async function leave(guest) {
    if (leaving.current) return;
    leaving.current = true;
    setHeld("still");
    const page = dialog.current, sheet = page.querySelector(".front-sheet:not([data-past])"), name = sheet.querySelector(".front-name");
    const tile = tileOf(turn.now.name), place = tile?.getBoundingClientRect();
    if (!calm() && sheet.animate) {
      const { clientWidth:width, clientHeight:height } = page, timing = { duration:820, easing:swift, fill:"forwards" };
      // A sheet still on its way up gets there first, quickly.
      await Promise.all(sheet.getAnimations({ subtree:true }).filter(move => move instanceof Animation && !(move instanceof CSSTransition)).map(move => { move.playbackRate = 3; return move.finished; })).catch(() => {});
      page.dataset.leaving = "";
      const moves = [];
      if (place) {
        // Fold into the company's own tile, name on name.
        moves.push(sheet.animate({ clipPath:["inset(0 0 0 0)", `inset(${place.top}px ${width - place.right}px ${height - place.bottom}px ${place.left}px)`] }, timing));
        const to = tile.querySelector(".tile-name").getBoundingClientRect(), from = name.getBoundingClientRect();
        const scale = parseFloat(getComputedStyle(tile.querySelector(".tile-name")).fontSize) / parseFloat(getComputedStyle(name).fontSize);
        moves.push(name.animate({ transform:["none", `translate(${to.left - from.left}px, ${to.top + to.height / 2 - from.top - from.height * scale / 2}px) scale(${scale})`] }, timing));
      } else moves.push(sheet.animate({ clipPath:["inset(0 0 0 0)", "inset(0 0 100% 0)"] }, timing));
      await Promise.all(moves.map(move => move.finished)).catch(() => {});
    }
    page.close();
    done(guest?.role);
  }

  // Scrolling on, swiping up and Escape all mean "show me the jobs".
  const start = useRef(0);
  const line = useMemo(() => {
    if (!board?.everyone.length) return down ? "Today’s jobs couldn’t load. Try again in a minute." : "Getting today’s open jobs…";
    const total = board.everyone.reduce((sum, company) => sum + company.roles.length, 0);
    return total.toLocaleString() + " open jobs at " + board.everyone.length.toLocaleString() + " companies. You apply on their site, not ours.";
  }, [board, down]);
  return <dialog className="front" ref={dialog} tabIndex={-1} aria-label="Welcome to JustHireMe" onCancel={event => { event.preventDefault(); leave(); }}
    onKeyDown={event => { if (event.target === dialog.current && ["Enter", " ", "ArrowDown", "PageDown"].includes(event.key)) { event.preventDefault(); leave(); } }}
    onFocus={event => { if (event.target.matches("a:focus-visible,button:focus-visible")) setHeld("still"); }} onBlur={() => setHeld(leaving.current && "still")}
    onWheel={event => { if (event.deltaY > 12) leave(); }} onTouchStart={event => { start.current = event.touches[0].clientY; }}
    onTouchMove={event => { if (start.current - event.touches[0].clientY > 60) leave(); }}
    onPointerOver={event => { if (event.pointerType === "mouse") setHeld(leaving.current || event.target.closest("header a, footer :is(a,button)") ? "still" : !!event.target.closest("button")); }}>
    <h1 className="unseen">JustHireMe. Open jobs, straight from the companies hiring.</h1>
    {turn.past && <Sheet key={turn.n - 1} guest={turn.past} {...{ size, line, leave }} past />}
    <Sheet key={turn.n} guest={turn.now} {...{ size, line, leave }} first={turn.n === 0} />
  </dialog>;
}
