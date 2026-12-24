import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { lettering, paint, squares } from "./companies.js";
import { placeSummary } from "./places.js";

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
const where = role => {
  const first = role.openings[0], place = placeSummary(first.location, 1) || first.location;
  const known = place && place !== "Not listed" ? place : first.workplace !== "Not listed" && first.workplace || "";
  return known + (role.openings.length > 1 ? (known ? " and " : "") + (role.openings.length - 1) + " more" : "");
};

function useSize(ref) {
  const [size, setSize] = useState(null);
  useLayoutEffect(() => {
    const read = () => setSize(old => {
      const width = ref.current.clientWidth, tall = window.innerHeight;
      return old && Math.abs(old.width - width) < 2 && Math.abs(old.tall - tall) < 90 ? old : { width, tall };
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
function Tiles({ wall, chosen, moved, column, choose, Mark, phone, past }) {
  const { tiles, close, sheet } = wall, pad = phone ? 9 : 14;
  return <div className={past ? "tiles past" : "tiles"} aria-hidden={past || undefined} inert={past || !!chosen}
    style={past ? undefined : { height:chosen ? sheet.columnHeight : sheet.height }}>
    {sheet.heading !== null && <h2 className="wall-heading" style={{ top:sheet.heading }}>Close to what you do</h2>}
    {[...tiles, ...close].map((company, i) => {
      const { x, y, w, h } = sheet.boxes[i], mine = chosen?.name === company.name, inner = w - 5 - pad * 2;
      const { size, lines } = lettering(company.name, measure, inner, h - 5);
      // The number and the logo sit on one line, however narrow the tile.
      const letter = Math.max(15, Math.min(size, Math.floor(inner / (.6 * (String(company.count).length * .43 + 1.7)))));
      const room = h - 5 - pad * 2 - letter * .94 * lines.length - Math.max(17, letter * .6) * 1.24 - 22;
      const shown = w > 190 ? Math.max(0, Math.min(5, Math.floor(room / 22))) : 0, { back, text } = paint(company.name);
      const place = mine ? { left:0, top:0, width:sheet.columnWidth, height:column || sheet.columnHeight } : { left:x, top:y, width:w - 5, height:h - 5 };
      return <button className="tile" key={company.name} aria-expanded={mine} data-mine={mine || undefined} data-moves={mine || moved === company.name || undefined}
        aria-label={company.name + ", " + company.count + (company.count === 1 ? " job" : " jobs")}
        style={{ "--back":back, "--text":text, ...place, "--letter":letter + "px", padding:pad }}
        onClick={() => choose(company.shown[0].openings[0])}>
        <span className="tile-name">{lines.map(line => <span key={line}>{line}</span>)}</span>
        <span className="tile-count"><span>{company.count}</span><Mark company={company.name} /></span>
        {shown > 0 && <span className="tile-roles">{company.shown.slice(0, shown).map(role => <span key={role.title}>{role.title}</span>)}</span>}
      </button>;
    })}
  </div>;
}

export function Companies({ board, job, choose, Mark, children, mentioned, more, busy }) {
  const box = useRef(null), side = useRef(null);
  const size = useSize(box), ready = useLettering();
  const [all, setAll] = useState(false);
  const phone = size && size.width < 700;
  const limit = !size ? 0 : phone ? 18 : size.width < 1100 ? 34 : 64;
  const wall = useMemo(() => {
    if (!size || !ready) return null;
    const tiles = board.companies.slice(0, limit), named = new Set(tiles.map(company => company.name));
    // A company with a role that fits is already on the wall, with its other roles inside.
    const close = board.close.filter(company => !named.has(company.name)).slice(0, Math.max(12, limit - tiles.length));
    const { width } = size, base = phone ? 780 : Math.min(980, Math.max(560, width * .46, size.tall - 190));
    // A handful of answers shouldn't be stretched over a whole wall.
    const tall = (count, most) => count ? Math.min(most, Math.max(phone ? 170 : 280, count * (phone ? 17000 : 66000) / width)) : 0;
    // A company's area follows its jobs. A few answers are kept closer in size, so none is a sliver.
    // With a profile, the better the match the larger the tile.
    // Each tile gives up five pixels for the gap beside it, so the last one reaches the edge.
    const lay = (list, height) => squares(list.map(({ count, best }, i) => best ? 1.6 / (1 + i * .1) + .5 : list.length < 45 ? count ** .72 + .8 : count + (phone ? 30 : 4)), width + 5, height);
    const first = tall(tiles.length, base), heading = close.length ? (first ? first + 14 : 0) : null;
    const second = tall(close.length, Math.max(phone ? 420 : 480, base - first - 60)), from = (heading ?? 0) + 52;
    const boxes = [...lay(tiles, first), ...lay(close, second).map(place => ({ ...place, y:place.y + from }))];
    return { looks:[...tiles, "", ...close].map(company => company && company.name + company.count).join("|"), tiles, close, sheet:{ height:close.length ? from + second : first, heading, boxes,
      columnWidth:phone ? width : Math.min(640, Math.max(310, width * .36)), columnHeight:phone ? 300 : Math.max(420, size.tall - 104) } };
  }, [board, limit, size, ready]);
  const rest = board.companies.slice(limit), few = phone ? 36 : 110;
  const chosen = job && (board.everyone.find(company => company.name === job.company) ||
    { name:job.company, roles:[{ title:job.title, posted:job.posted, openings:[job] }] });

  // Keep the last arrangement underneath while the next one appears.
  const [layers, setLayers] = useState({ now:null, past:null, turn:0 });
  if (wall && layers.now !== wall) {
    // Better matches often leave the wall as it was. Then there is nothing to redraw.
    const fresh = layers.now && layers.now.looks !== wall.looks;
    setLayers({ now:wall, past:fresh && !chosen ? layers.now : null, turn:layers.turn + (fresh ? 1 : 0) });
  }
  useEffect(() => {
    if (!layers.past) return;
    const timer = setTimeout(() => setLayers(current => current === layers ? { ...current, past:null } : current), 260);
    return () => clearTimeout(timer);
  }, [layers]);
  const [moved, setMoved] = useState(null);
  if (chosen && moved !== chosen.name) setMoved(chosen.name);

  // The tile grows into the column of roles, and stops where they do.
  const [column, setColumn] = useState(0);
  useLayoutEffect(() => {
    if (side.current) setColumn(side.current.offsetHeight);
  }, [chosen, wall]);
  useLayoutEffect(() => {
    const list = side.current, role = list?.querySelector("[aria-current]");
    if (!role) return;
    const { top, bottom } = role.getBoundingClientRect(), frame = list.getBoundingClientRect();
    if (top < frame.top) list.scrollTop += top - frame.top - 12;
    else if (bottom > frame.bottom) list.scrollTop += bottom - frame.bottom + 12;
  }, [job?.id]);

  const colour = chosen && paint(chosen.name), shared = { chosen, moved, column, choose, Mark, phone };
  return <section className="companies" data-open={chosen ? "" : undefined} aria-busy={busy} ref={box}>
    {layers.past && <Tiles key={layers.turn - 1} wall={layers.past} {...shared} past />}
    {layers.now && <Tiles key={layers.turn} wall={layers.now} {...shared} />}
    {chosen && <div className="inside" style={{ "--back":colour.back, "--text":colour.text }}>
      <aside ref={side} aria-label={"Jobs at " + chosen.name} style={wall && { maxHeight:phone ? undefined : wall.sheet.columnHeight }}>
        <h2><Mark company={chosen.name} />{chosen.name}</h2>
        <div className="roles">{chosen.roles.map(role => {
          const current = role.openings.some(opening => opening.id === job.id);
          return <button key={role.title} className="role" aria-current={current || undefined} onClick={() => current || choose(role.openings[0])}>
            <strong>{role.title}</strong><time dateTime={role.posted}>{age(role.posted)}</time><span>{where(role)}</span>
          </button>;
        })}</div>
      </aside>
      {children(chosen.roles.find(role => role.openings.some(opening => opening.id === job.id))?.openings || [job])}
    </div>}
    {!chosen && (rest.length > 0 || mentioned > 0) && <div className="other-companies">
      {(all ? rest : rest.slice(0, few)).map(company => <button className="plain" key={company.name} onClick={() => choose(company.shown[0].openings[0])}>
        {company.name}<span>{company.count}</span></button>)}
      {!all && rest.length > few && <button className="plain widen" onClick={() => setAll(true)}>All {board.companies.length} companies</button>}
      {mentioned > 0 && <button className="plain widen" onClick={more}>Show {mentioned.toLocaleString()} more that only mention it</button>}
    </div>}
  </section>;
}
