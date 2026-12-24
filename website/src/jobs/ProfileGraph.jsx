import React, { useRef, useState } from "react";
import { Icon } from "./Icon.jsx";
import { PageTop } from "./PageTop.jsx";
import { Network } from "./Network.jsx";
import { kinds } from "./network.js";
import { profileGraph, sections, usedIn } from "./fit.js";
import { headingParts } from "./entries.js";
import "./graph.css";

import { ModelStatus } from "./ModelStatus.jsx";

const icons = { projects: "searches", experience: "hiring", certificates: "documents", education: "skills", awards: "saved" };
const examplesLabel = n => n + (n === 1 ? " example" : " examples");

// Keep every statement readable, including plain-text imports with no title.
function Entry({ node, skills, selected, choose, edges }) {
  const { title, detail, dates } = headingParts(node.heading);
  const edge = selected && edges.find(item => item.from === node.id && item.to === selected.id);
  const lines = edge ? usedIn(node, edge) : node.units.filter(unit => !unit.heading).map(unit => unit.text);
  return <li className="graph-entry">
    <span className="entry-symbol" style={{ "--entry-color": kinds[node.kind][1] }}><Icon name={icons[node.kind]} /></span>
    <div>
      <span className="entry-kind">{kinds[node.kind][0]}</span>
      {title && <h3>{title}</h3>}
      {(detail || dates) && <p className="entry-place">{[detail, dates].filter(Boolean).join(" · ")}</p>}
      {lines.filter(line => line !== detail).map(line => <p key={line}>{line}</p>)}
      {skills.length > 0 && <div className="entry-skills">
        {skills.map(skill => skill === selected ?
          <span key={skill.id}><Icon name="graph" />{skill.label}</span> :
          <button type="button" key={skill.id} aria-label={"Show examples for " + skill.label}
            onClick={() => choose(skill, true)}>{skill.label}</button>)}
      </div>}
    </div>
  </li>;
}

// Read-only example for the graph page. Never enters the notebook or scorer.
const example = profileGraph({
  full_name: "Mira Shah", goal: "Product designer",
  skills: "Figma, Prototyping, SQL, User research, Design systems, TypeScript, React, Accessibility, Illustration, Typography, User interviews",
  projects: [
    "Bookshop checkout — Tested a Figma prototype with six independent booksellers.",
    "Station finder — Improved accessibility in a React map using TypeScript.",
    "Type specimen — Combined illustration and typography in a field guide to city signage.",
    "Studio library — Built design systems in Figma and React for two product teams.",
    "Ticket explorer — Used SQL and Tableau to map weekend travel patterns.",
  ].join("\n"),
  experience: [
    "Product designer — Led user research and prototyping for a mobile ticketing app.",
    "Design engineer — Improved keyboard accessibility across a React component library.",
    "Research assistant — Used SQL and user interviews to study bus rider satisfaction.",
  ].join("\n"),
  education: "BDes in Visual Communication",
  certificates: "Accessibility fundamentals",
  awards: "Young designers fellowship",
});

export default function ProfileGraph({ board, edit, upload, leave }) {
  const [list, setList] = useState(false);
  const graph = board.graph || example;
  return <>
    <PageTop title="Profile graph" note={!board.graph && "An example. Add your résumé to see your own."} from="My profile" leave={leave}>
      <div className="network-mode" role="group" aria-label="Profile view">
        <button aria-pressed={!list} onClick={() => setList(false)}><Icon name="graph" />Graph</button>
        <button aria-pressed={list} onClick={() => setList(true)}><Icon name="documents" />List</button>
      </div>
      {board.graph ? <button onClick={edit}><Icon name="edit" /><span>Edit profile</span></button> :
        <button onClick={upload}><Icon name="upload" /><span>Upload résumé</span></button>}
    </PageTop>
    {list ? <ProfileList graph={graph} embedding={board.embedding} /> : <>
      <Network graph={graph} key={board.revision || "example"} />
      <div className="network-guide"><span>Drag to move · Zoom to reveal labels · Select a node for details</span>
        {board.graph && <ModelStatus state={board.embedding} />}</div>
    </>}
  </>;
}

function ProfileList({ graph, embedding }) {
  const { nodes, edges } = graph;
  const entries = nodes.filter(node => sections[node.kind]);
  const skills = nodes.filter(node => node.kind === "skill");
  const byId = new Map(nodes.map(node => [node.id, node]));
  const neighbours = new Map(nodes.map(node => [node.id, []]));
  for (const { from, to, relation } of edges) {
    if (relation !== "uses") continue;
    neighbours.get(from).push(byId.get(to));
    neighbours.get(to).push(byId.get(from));
  }
  const count = skill => neighbours.get(skill.id).length;
  skills.sort((a, b) => count(b) - count(a) || a.label.localeCompare(b.label));
  const [id, setId] = useState(() => skills.length && count(skills[0]) ? skills[0].id : null);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);
  const heading = useRef(null);
  const trigger = useRef(null);
  const search = useRef(null);
  React.useEffect(() => {
    if (!expanded) return;
    const dismiss = event => {
      if (!trigger.current?.closest(".graph-index")?.contains(event.target)) setExpanded(false);
    };
    document.addEventListener("pointerdown",dismiss);
    document.addEventListener("focusin",dismiss);
    return () => {
      document.removeEventListener("pointerdown",dismiss);
      document.removeEventListener("focusin",dismiss);
    };
  }, [expanded]);
  const selected = byId.get(id);
  const matching = skills.filter(skill => skill.label.toLowerCase().includes(query.trim().toLowerCase()));
  const examples = selected ? neighbours.get(id) : entries;
  const title = selected?.label || "All entries";
  function choose(skill, fromEntry = false) {
    setId(skill?.id || null);
    setQuery("");
    setExpanded(false);
    if (fromEntry || expanded) {
      requestAnimationFrame(() => {
        heading.current?.focus({ preventScroll: true });
        heading.current?.scrollIntoView({ block: "start" });
      });
    } else if (heading.current.getBoundingClientRect().top < 75) {
      heading.current.scrollIntoView({ block: "start" });
    }
  }
  function toggle() {
    setExpanded(!expanded);
    if (expanded) trigger.current.focus();
    else if (window.matchMedia("(pointer: fine)").matches) requestAnimationFrame(() => search.current?.focus({preventScroll:true}));
  }
  return <section className="relationship" aria-label="Profile connections">
    <aside className="graph-index" onKeyDown={e=>{if(expanded && e.key==="Escape") toggle();}} aria-label="Explore by skill">
      <button type="button" className="graph-toggle" onClick={toggle} ref={trigger}
        aria-expanded={expanded} aria-controls="skill-index">
        <Icon name="filters" />{expanded ? "Close skills" : "Choose a skill"}<Icon name="down" />
      </button>
      <div id="skill-index" data-open={expanded}>
        <div className="graph-search">
          <Icon name="find" />
          <input type="search" ref={search} placeholder="Find a skill" value={query} aria-label="Find a skill"
            autoComplete="off" spellCheck={false} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key !== "Enter") return;
              const exact = matching.find(item => item.label.toLowerCase() === query.trim().toLowerCase());
              if (exact || matching.length === 1) choose(exact || matching[0]);
            }} />
        </div>
        <div className="graph-options">
          <button type="button" aria-pressed={!selected} onClick={() => choose(null)}>
            <Icon name="graph" />All entries<span aria-hidden="true">{entries.length}</span>
          </button>
          <div className="skill-count"><strong>Skills</strong><span>Examples</span></div>
          {matching.map(skill => <button key={skill.id} type="button" aria-pressed={selected === skill}
            onClick={() => choose(skill)} aria-label={skill.label} aria-description={examplesLabel(count(skill))}>
            {skill.label}<span>{count(skill)}</span>
          </button>)}
          {!matching.length && <p>{skills.length ? "No skills found." : "Add skills in your profile."}</p>}
        </div>
      </div>
    </aside>
    <div className="graph-reading">
      <div className="graph-focus" ref={heading} tabIndex={-1} aria-live="polite" aria-atomic="true">
        <span className="branch-symbol"><Icon name="graph" /></span>
        <h2>{title}</h2>
        <span>{selected ? examplesLabel(examples.length) : entries.length + (entries.length === 1 ? " entry" : " entries")}</span>
      </div>
      {examples.length ? <ol className="graph-branch">
        {examples.map(node => <Entry key={node.id} node={node} skills={neighbours.get(node.id)} selected={selected} choose={choose} edges={edges} />)}
      </ol> : <div className="graph-empty">
        <h3>{selected ? "Where did you use " + selected.label + "?" : "Add an example of your work"}</h3>
        <p>{selected ? "Choose Edit profile and mention this skill in the project or role where you used it." :
          "Include the skills you used in each project or role to see how they connect."}</p>
      </div>}
      {embedding && <ModelStatus state={embedding} />}
    </div>
  </section>;
}
