import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { lettering, paint, seams } from "./companies.js";

const face = "820 100px \"Sofia Sans Extra Condensed\"";
let pen;
const widths = new Map();
function measure(text) {
  if (!widths.has(text)) {
    pen ||= document.createElement("canvas").getContext("2d");
    pen.font = face;
    widths.set(text, pen.measureText(text).width);
  }
  return widths.get(text);
}

export function age(posted, long) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(posted)) / 60000));
  const [n, unit, word] = minutes < 60 ? [Math.max(1, minutes), "m", "minute"] : minutes < 1440 ? [Math.floor(minutes / 60), "h", "hour"] : [Math.floor(minutes / 1440), "d", "day"];
  return long ? n + " " + word + (n > 1 ? "s" : "") + " ago" : n + unit;
}

function useSize(ref) {
  const [size, setSize] = useState(null);
  useLayoutEffect(() => {
    const read = () => setSize(old => {
      const width = ref.current.clientWidth, tall = window.innerHeight;
      return old && Math.abs(old.width - width) < 2 && Math.abs(old.tall - tall) < 90 ? old : { width, tall, phone:width < 700 };
    });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return size;
}

function useLettering() {
  const [ready, setReady] = useState(() => document.fonts.check(face));
  useEffect(() => {
    if (ready) return;
    let active = true;
    document.fonts.load(face).catch(() => {}).then(() => { if (active) { widths.clear(); setReady(true); } });
    return () => { active = false; };
  }, []);
  return ready;
}

// One arrangement of tiles. A new search draws a new one over the old, so
// nothing flies about. Only the tile someone presses ever moves.
function Tiles({ wall, open, moved, column, choose, Mark, phone, past }) {
  const { tiles, headings = [], boxes, height, columnWidth, columnHeight } = wall, pad = phone ? 9 : 14;
  const lines = useMemo(() => seams(tiles.map(tile => tile.name), boxes), [wall]);
  return <div className={past ? "tiles past" : "tiles"} aria-hidden={past || undefined} inert={past || !!open}
    style={past ? undefined : { height:open ? columnHeight : height }}>
    {headings.map(({ text, count, x, y }) => <h2 className="wall-heading" key={text} style={{ left:x, top:y }}>{text}{count && <span>{count}</span>}</h2>)}
    {tiles.map((tile, i) => {
      // Whole pixels, so no light shows between neighbours.
      const box = boxes[i], x = Math.round(box.x), y = Math.round(box.y), w = Math.round(box.x + box.w) - x, h = Math.round(box.y + box.h) - y, mine = open?.id === tile.id, inner = w - pad * 2, job = tile.job;
      const { size, lines:words } = lettering(tile.name, measure, inner, job ? h * .62 : h);
      // The number and the logo sit on one line, however narrow the tile.
      const letter = Math.max(15, Math.min(size, Math.floor(inner / (.6 * ((tile.count ? String(tile.count).length * .43 : 0) + 1.7)))));
      const room = h - pad * 2 - letter * .94 * words.length - Math.max(17, letter * .6) * 1.24 - 22;
      const shown = !job && w > 190 ? Math.max(0, Math.min(5, Math.floor(room / 22))) : 0, { back, text } = paint(tile.name);
      const place = mine ? { left:0, top:0, width:columnWidth, height:column || columnHeight } : { left:x, top:y, width:w, height:h };
      return <button className="tile" key={tile.id} data-company={tile.name} data-seam={!mine && [lines[i].left && "left", lines[i].top && "top"].filter(Boolean).join(" ") || undefined} aria-expanded={mine} data-mine={mine || undefined} data-moves={mine || moved === tile.id || undefined}
        aria-label={tile.label} style={{ "--back":back, "--text":text, ...place, "--letter":letter + "px", padding:pad }} onClick={() => choose(tile)}>
        <span className="tile-name">{words.map(line => <span key={line}>{line}</span>)}</span>
        <span className="tile-count">{tile.count && <span>{tile.count}</span>}<Mark company={tile.name} /></span>
        {shown > 0 && <span className="tile-roles">{tile.roles.slice(0, shown).map(role => <span key={role}>{role}</span>)}</span>}
        {job && <span className="tile-job"><b>{job}</b>{tile.due && <em data-late={tile.late || undefined}>{tile.due}</em>}</span>}
      </button>;
    })}
  </div>;
}

// A wall of tiles, and what is behind the one that is open: a column in the
// company's colour, with the job beside it.
export function TileWall({ lay, open, choose, Mark, label, aside, children, after, busy, current }) {
  const box = useRef(null), side = useRef(null);
  const size = useSize(box), ready = useLettering(), phone = size?.phone;
  const wall = useMemo(() => size && ready ? { ...lay(size),
    columnWidth:phone ? size.width : Math.min(640, Math.max(310, size.width * .36)), columnHeight:phone ? 300 : Math.max(420, size.tall - 104) } : null, [lay, size, ready]);

  // Keep the last arrangement underneath while the next one appears.
  const [layers, setLayers] = useState({ now:null, past:null, turn:0 });
  if (wall && layers.now !== wall) {
    // Better matches often leave the wall as it was. Then there is nothing to redraw.
    const fresh = layers.now && layers.now.looks !== wall.looks;
    setLayers({ now:wall, past:fresh && !open ? layers.now : null, turn:layers.turn + (fresh ? 1 : 0) });
  }
  useEffect(() => {
    if (!layers.past) return;
    const timer = setTimeout(() => setLayers(current => current === layers ? { ...current, past:null } : current), 260);
    return () => clearTimeout(timer);
  }, [layers]);
  const [moved, setMoved] = useState(null);
  if (open && moved !== open.id) setMoved(open.id);

  // The tile grows into the column, and stops where its contents do.
  const [column, setColumn] = useState(0);
  useLayoutEffect(() => {
    if (side.current) setColumn(side.current.offsetHeight);
  }, [open?.id, wall]);
  useLayoutEffect(() => {
    const list = side.current, role = list?.querySelector("[aria-current]");
    if (!role) return;
    const { top, bottom } = role.getBoundingClientRect(), frame = list.getBoundingClientRect();
    if (top < frame.top) list.scrollTop += top - frame.top - 12;
    else if (bottom > frame.bottom) list.scrollTop += bottom - frame.bottom + 12;
  }, [current]);

  const colour = open && paint(open.name), shared = { open, moved, column, choose, Mark, phone };
  return <section className="companies" data-open={open ? "" : undefined} aria-busy={busy} ref={box}>
    {layers.past && <Tiles key={layers.turn - 1} wall={layers.past} {...shared} past />}
    {layers.now && <Tiles key={layers.turn} wall={layers.now} {...shared} />}
    {open && <div className="inside" style={{ "--back":colour.back, "--text":colour.text }}>
      <aside ref={side} aria-label={label} style={wall && { maxHeight:phone ? undefined : wall.columnHeight }}>
        <h2><Mark company={open.name} />{open.name}</h2>
        {open.job && <p className="inside-job">{open.job}</p>}
        {aside}
      </aside>
      {children}
    </div>}
    {!open && layers.now && after?.(layers.now, phone)}
  </section>;
}
