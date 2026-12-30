import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Discovery.jsx";
import { usedIn } from "./fit.js";
import { headingParts } from "./entries.js";
import { annotations, fit, kinds, layout, project, zoomAt } from "./network.js";
import "./network.css";

const paths = {
  fit: "M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5 M8 8h8v8H8z",
  expand: "M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6",
  shrink: "M10 4v6H4m16 0h-6V4M4 14h6v6m4 0v-6h6",
  minus: "M5 12h14",
};
function Tool({ icon, label, onClick }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick}>
    {paths[icon] ? <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[icon]} /></svg> :
      <Icon name={icon} />}
  </button>;
}

function Stage({ engine, nodes, selected, select, zoomControls }) {
  const svg = useRef(null);
  const pointers = useRef(new Map());
  const drag = useRef(null);
  const [hover, setHover] = useState(null);
  const [size, setSize] = useState({width:0, height:0});
  const [view, setView] = useState(null);
  const [, redraw] = useState(0);
  const {width, height} = size;
  const camera = view || fit(nodes, width || 400, height || 400);
  const focus = hover || selected;
  const near = new Set(focus?.links);
  const shown = new Set(nodes);
  const points = new Map(nodes.map(node => [node, project(node, camera, width, height)]));
  const labels = width && height ? annotations(points, width, height, selected, new Set(selected?.links)) : new Map();

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{contentRect}]) => {
      setSize({ width: contentRect.width, height: contentRect.height });
      setView(null);
    });
    observer.observe(svg.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => { setView(null); setHover(null); }, [nodes]);
  useLayoutEffect(() => {
    if (!selected || !view) return;
    const point = project(selected, view, width, height);
    if (point.x < 34 || point.x > width - 34 || point.y < 34 || point.y > height - 34) {
      setView({ ...view, centerX:selected.x, centerY:selected.y });
    }
  }, [selected]);
  useEffect(() => {
    const { simulation } = engine;
    simulation.on("tick", () => redraw(n => n + 1));
    document.fonts.ready.then(() => redraw(n => n + 1));
    return () => { simulation.stop().on("tick", null); };
  }, [engine]);
  useEffect(() => {
    const element = svg.current;
    function wheel(e) {
      e.preventDefault();
      const box = element.getBoundingClientRect();
      const change = Math.exp(-Math.sign(e.deltaY) * Math.min(0.3, Math.abs(e.deltaY) * 0.0025));
      setView(old => zoomAt(old || fit(nodes, width, height), change,
        e.clientX - box.left - width/2, e.clientY - box.top - height/2));
    }
    element.addEventListener("wheel", wheel, { passive:false });
    return () => element.removeEventListener("wheel", wheel);
  }, [nodes, width, height]);
  const zoom = factor => setView(zoomAt(camera, factor, 0, 0));
  const reset = () => setView(null);
  function down(event) {
    if (event.button !== 0) return;
    svg.current.setPointerCapture(event.pointerId);
    const {clientX:x, clientY:y} = event;
    pointers.current.set(event.pointerId, {x,y});
    const node = engine.lookup.get(event.target.closest("[data-node]")?.dataset.node);
    if (pointers.current.size === 1) drag.current = { x, y, node, moved:false };
    else if (drag.current) {
      releaseNode();
      drag.current = { moved:true };
    }
  }
  function releaseNode() {
    const node = drag.current?.node;
    if (!node) return;
    node.fx = node.fy = null;
    engine.simulation.alphaTarget(0);
  }
  function move(event) {
    const active = drag.current;
    const previous = pointers.current.get(event.pointerId);
    if (!active || !previous) return;
    const {clientX:x, clientY:y} = event;
    if (!active.moved && Math.hypot(x-active.x,y-active.y) < 4) return;
    active.moved = true;
    pointers.current.set(event.pointerId, {x,y});
    const dx = (x - previous.x) / (camera.x * camera.zoom);
    const dy = (y - previous.y) / (camera.y * camera.zoom);
    if (pointers.current.size > 1) {
      const other = [...pointers.current].find(([id]) => id !== event.pointerId)[1];
      const scale = Math.hypot(x-other.x,y-other.y) / Math.max(1, Math.hypot(previous.x-other.x,previous.y-other.y));
      const box = svg.current.getBoundingClientRect();
      setView(zoomAt({...camera, centerX:camera.centerX-dx/2, centerY:camera.centerY-dy/2}, scale,
        (x+other.x-width)/2-box.left, (y+other.y-height)/2-box.top));
    } else if (active.node) {
      const {node} = active;
      if (!view) setView(camera);
      node.fx = node.x = node.x + dx;
      node.fy = node.y = node.y + dy;
      engine.simulation.alpha(0.18).alphaTarget(0.08).restart();
    } else {
      setView({...camera, centerX:camera.centerX-dx, centerY:camera.centerY-dy});
    }
  }
  function up(event) {
    if (!pointers.current.delete(event.pointerId) || pointers.current.size) return;
    const active = drag.current;
    if (!active.moved && event.type === "pointerup") select(active.node || null);
    releaseNode();
    setHover(null);
    drag.current = null;
  }
  function keys(e) {
    if (e.key === "+" || e.key === "=") zoom(1.3);
    else if (e.key === "-") zoom(1/1.3);
    else if (e.key === "0") reset();
    else if (e.key === "Enter" || e.key === " ") select(engine.lookup.get(e.target.dataset.node) || null);
    else return;
    e.preventDefault();
  }
  return <>
    <svg ref={svg} className="network-stage" style={{ touchAction:view ? "none" : "pan-y" }} aria-label="Interactive profile network"
      role="group" onPointerDown={down} onPointerMove={move} onPointerUp={up}
      onPointerCancel={up} onLostPointerCapture={up} onKeyDown={keys} onPointerLeave={() => setHover(null)}>
      <g aria-hidden="true">
        {engine.links.map(({source,target,evidence}) => {
          if (!shown.has(source) || !shown.has(target)) return null;
          const a = points.get(source), b = points.get(target);
          const lit = focus === source || focus === target;
          return <line key={source.id + ":" + target.id} x1={a.x} x2={b.x} y1={a.y} y2={b.y}
            stroke={lit ? kinds[focus.kind][1] : "var(--thread)"}
            strokeWidth={lit ? 1.8 : evidence ? 1.35 : 1}
            opacity={lit ? .95 : focus ? .16 : evidence ? .76 : .41} />;
        })}
      </g>
      {nodes.map(node => {
        const {x,y,r} = points.get(node);
        const label = labels.get(node);
        const color = kinds[node.kind][1];
        const active = node === focus;
        return <g role="button" tabIndex={0} aria-pressed={selected === node} key={node.id} data-node={node.id}
          aria-label={node.label} aria-description={kinds[node.kind][0]}
          opacity={focus && !active && !near.has(node) ? .64 : 1}
          onPointerEnter={e => { if (!drag.current && e.pointerType === "mouse") setHover(node); }}
          onPointerLeave={() => { if (!drag.current) setHover(null); }}
          onFocus={e => {
            if (!e.currentTarget.matches(":focus-visible")) return;
            if (x < 24 || x > width-24 || y < 24 || y > height-24) setView({...camera, centerX:node.x, centerY:node.y});
            setHover(node);
          }} onBlur={() => setHover(null)} onClick={e => { if (!e.detail) select(node); }}>
          <title>{node.label}</title>
          <circle cx={x} cy={y} r={Math.max(17,r+5)} fill="transparent" />
          {(active || selected === node || node.kind === "person") &&
            <circle cx={x} cy={y} r={r+5} fill={color} fillOpacity=".13" stroke={color} strokeOpacity={active ? 1 : .5} />}
          <circle cx={x} cy={y} r={r} fill={color} stroke="var(--card)" strokeWidth="1.25" />
          {node.kind === "person" && <g className="network-person"
            transform={`translate(${x} ${y}) scale(${r/15}) translate(-9.5 -9.5)`}>
            <Icon name="profile" />
          </g>}
          {label && <text x={label.x} y={label.y} textAnchor="middle" dominantBaseline="central"
            fontSize={label.size} fontWeight={label.bold ? 700 : 400} fill={active ? "var(--accent)" : "var(--ink)"}>
            {label.lines.map((line,i) => <tspan x={label.x} dy={i ? label.size+3 : 0} key={i}>{line}</tspan>)}</text>}
        </g>;
      })}
    </svg>
    <div className="network-zoom">
      <Tool icon="minus" label="Zoom out" onClick={() => zoom(1/1.3)} />
      <Tool icon="plus" label="Zoom in" onClick={() => zoom(1.3)} />
      <Tool icon="fit" label="Fit graph" onClick={reset} />
      {zoomControls}
    </div>
  </>;
}

function Dot({kind}) {
  return <span aria-hidden="true" className="network-dot" style={{backgroundColor:kinds[kind][1]}} />;
}

// "Product analyst · Willow Rail" and the line that shows the skill.
function Example({ entry, edge }) {
  const { detail } = headingParts(entry.heading), used = usedIn(entry, edge)[0];
  return <span><strong>{entry.label}{detail && detail !== used && " · " + detail}</strong>{used}</span>;
}

function Details({ node, select, local, toggle, edges }) {
  const links = node.links.filter(n => n.kind !== "person");
  const heading = node.kind === "skill" ? "Examples" : node.kind === "person" ? "Connections" : "Skills used";
  const { detail, dates } = headingParts(node.heading || "");
  const points = node.units?.filter(unit => !unit.heading && unit.text !== node.label) || [];
  return <aside className="network-details" aria-label="Selected node" key={node.id}>
    <div className="network-category"><Dot kind={node.kind} />{kinds[node.kind][0]}
      <Tool icon="clear" label="Close details" onClick={() => select(null)} />
    </div>
    <h2>{node.label}</h2>
    {node.kind === "person" ? node.text && <p>{node.text}</p> : (detail || dates) && <p className="entry-place">{[detail, dates].filter(Boolean).join(" · ")}</p>}
    {points.map(unit => <p key={unit.id}>{unit.text}</p>)}
    {node.kind !== "person" && <button className="network-focus" type="button" aria-pressed={local} onClick={toggle}>
      <Icon name="graph" />{local ? "Show full graph" : "Focus on connections"}
    </button>}
    <h3>{heading} · {links.length}</h3>
    {links.length ? links.map(other =>
      <button className="network-link" type="button" key={other.id} onClick={() => select(other)}>
        <Dot kind={other.kind} />{node.kind === "skill" && other.heading ?
          <Example entry={other} edge={edges.find(edge => edge.from === other.id && edge.to === node.id)} /> :
          <span>{other.label}</span>}<Icon name="next" />
      </button>) : <p>{node.kind === "skill" ? "Add a project or role using this skill in Edit profile." :
        "Mention a skill in this entry to connect it to your work."}</p>}
  </aside>;
}

export function Network({graph}) {
  const [source] = useState(graph);
  const [engine] = useState(() => layout(source));
  const [selected, setSelected] = useState(null);
  const [local, setLocal] = useState(false);
  const [hidden, hide] = useState([]);
  const [query, search] = useState("");
  const [wide, expand] = useState(false);
  const panel = useRef(null);
  const term = query.trim().toLowerCase();
  const results = term ? engine.nodes.filter(n => (n.label + " " + n.text).toLowerCase().includes(term))
    .sort((a,b) => Number(b.label.toLowerCase() === term)-Number(a.label.toLowerCase() === term)) : [];
  const root = local ? selected : null;
  const scene = useMemo(() => {
    if (!root) return engine;
    // Arrange just the selected neighbourhood around its own centre.
    return layout({ nodes: [root, ...root.links],
      edges: source.edges.filter(edge => edge.from === root.id || edge.to === root.id) }, root);
  }, [root, engine, source]);
  const visible = useMemo(() => root ? scene.nodes :
    scene.nodes.filter(node => !hidden.includes(node.kind)), [root, scene, hidden]);
  function select(node) {
    node = node && engine.lookup.get(node.id);
    search("");
    setSelected(node);
    if (!node || node.kind === "person") setLocal(false);
    if (node && hidden.includes(node.kind)) hide(hidden.filter(k => k !== node.kind));
    if (node && !wide && window.matchMedia("(max-width: 760px)").matches) {
      requestAnimationFrame(() => panel.current?.scrollIntoView({block:"start"}));
    }
  }
  useEffect(() => {
    if (!wide) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [wide]);
  useEffect(() => {
    function escape(e) {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (query) search("");
      else if (wide) expand(false);
      else if (selected) { setSelected(null); setLocal(false); }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [query, selected, wide]);
  return <section className="network" ref={panel} data-wide={wide} aria-label="Profile connections">
    <div className="network-field">
      <div className="network-bar">
        <div className="network-search" onBlur={e => {
          if (!e.currentTarget.contains(e.relatedTarget)) search("");
        }}>
          <label><Icon name="find" />
            <input type="search" aria-label="Find a node" placeholder="Find a node" value={query}
              autoComplete="off" spellCheck={false} onChange={e => search(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter" && results.length) {
                  select(results[0]);
                  e.target.blur();
                }
              }}/>
          </label>
          {term && <div className="network-results">
            {results.length ? results.map(node => <button type="button" key={node.id} onClick={() => select(node)}>
              <Dot kind={node.kind} />{node.label}</button>) : <p>No matching entries</p>}
          </div>}
        </div>
        <span className="network-count">{visible.length} {visible.length === 1 ? "node" : "nodes"}</span>
      </div>
      <Stage engine={scene} nodes={visible} selected={scene.lookup.get(selected?.id)} select={select} zoomControls={
        <Tool icon={wide ? "shrink" : "expand"} label={wide ? "Exit expanded view" : "Expand graph"} onClick={() => expand(!wide)} />
      }/>
      <div className="network-key" aria-label="Filter node types">
        {local ? <button type="button" onClick={() => setLocal(false)}><Icon name="previous" />Full graph</button> :
          Object.entries(kinds).map(([kind,[name]]) => kind !== "person" && engine.nodes.some(n => n.kind === kind) &&
            <button type="button" key={kind} aria-pressed={!hidden.includes(kind)}
              onClick={() => {
                if (selected?.kind === kind) select(null);
                hide(hidden.includes(kind) ? hidden.filter(k => k !== kind) : [...hidden, kind]);
              }}>
              <Dot kind={kind}/>{name}
            </button>)}
      </div>
    </div>
    {selected && <Details node={selected} select={select} local={local} toggle={() => setLocal(!local)} edges={source.edges} />}
  </section>;
}
