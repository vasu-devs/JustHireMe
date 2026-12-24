import "./profile.css";
import { profileGraph, sections } from "./fit.js";
import { skillDemand } from "./demand.js";
import { isLanguage } from "./languages.js";
import { mentions } from "./terms.js";
import { exportEntries } from "./resume.js";
import { openSpace } from "./wall.js";
import { Wall } from "./Wall.jsx";
import React, { useMemo, useRef, useState } from "react";
import { Icon, StreetHeading } from "./Discovery.jsx";
import { PageTop } from "./PageTop.jsx";

function downloadProfile(profile, skills) {
  const data = {
    basics: { name: profile.full_name, label: profile.goal, location: { city: profile.region },
      email: profile.email, phone: profile.phone, priorities: profile.priorities,
      years: profile.years, workplace: profile.workplace, summary: profile.introduction, url: profile.portfolio },
    ...Object.fromEntries(Object.keys(sections).map(kind => [
      kind === "experience" ? "work" : kind, exportEntries(profile[kind], kind),
    ])),
    skills: skills.map(name => ({ name })),
  };
  downloadFile(JSON.stringify(data, null, 2), "justhireme-profile.json");
}

function downloadFile(contents, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(contents instanceof Blob ? contents : new Blob([contents], { type: "application/json" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function MatchGraph({ matches, visit, expanded, projects = "" }) {
  const [term, setTerm] = useState(null);
  const [hover, setHover] = useState(null);
  const terms = [...new Set(matches.flatMap(job => job.matches))];
  const focus = hover || term;
  const examples = term ? [...new Set([
    ...matches.flatMap(job => (job.fit?.proof || []).filter(item => item.skill === term).map(item => item.line)),
    ...projects.split("\n").filter(line => !matches.some(job => job.fit) && mentions(line, term)),
  ])] : [];
  return <section className="match-map">
    <div className="row">
      <h2>{expanded ? "Shared terms" : "Match graph"}</h2>
      <button className="plain" onClick={() => visit("find")}>View matches <Icon name="arrow" /></button>
    </div>
    {!matches.length ? <p>No shared terms yet. Try a broader job title or add skills you use at work.</p> : <>
      <p>Choose a term to trace its connections to {matches.length} {matches.length === 1 ? "role" : "roles"}.</p>
      <div className="connections" style={{ minHeight: Math.max(terms.length * 50, matches.length * 72, 180) }}>
        <div>
          {terms.map(item => <button key={item} title={item} aria-pressed={term === item}
            onClick={() => { setHover(null); setTerm(term === item ? null : item); }}
            onMouseEnter={() => setHover(item)} onMouseLeave={() => setHover(null)}>
            <span>{item}</span>
          </button>)}
        </div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {matches.map((job, j) => job.matches.map((item, i) => {
            const start = (terms.indexOf(item) + 0.5) * 100 / terms.length;
            const end = (j + 0.5) * 100 / matches.length;
            return <path key={job.id + "-" + i} className={"route-" + (j % 4)} opacity={!focus || item === focus ? 1 : 0.12}
              d={`M0 ${start} C48 ${start} 52 ${end} 100 ${end}`} vectorEffect="non-scaling-stroke" />;
          }))}
        </svg>
        <div>
          {matches.map((job, j) => <button key={job.id} className={"route-" + (j % 4)}
            data-muted={Boolean(focus && !job.matches.includes(focus))}
            aria-label={"Open " + job.title + " at " + job.company + ". Matches " + job.matches.join(", ")}
            onClick={() => visit("find", job.id)}>
            <span><strong>{job.title}</strong><small>{job.company}</small></span><Icon name="next" />
          </button>)}
        </div>
      </div>
      {examples.length > 0 && <div className="project-links">
        <h3>Projects mentioning {term}</h3>
        {examples.map((line, index) => <p key={index}>{line}</p>)}
      </div>}
    </>}
  </section>;
}

export function Profile(props) {
  const { board, edit, upload, erase, visit, searches, notice } = props;
  const { profile, personal } = board;
  const skills = [...new Set(profile.skills.split(",").map(s => s.trim()).filter(Boolean))];
  const graph = React.useMemo(() => board.graph || (board.profileOnly && personal ? profileGraph(profile) : null),
    [board.graph, board.profileOnly, personal, profile]);
  const detected = graph?.nodes.filter(node => node.kind === "skill").map(node => node.label) || [];
  if (board.live) return <LiveProfile {...props} skills={skills} graph={graph} />;
  const initials = profile.full_name.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("");
  const links = [["saved", "Saved jobs"], ["drafts", "Drafts"], ["applications", "Applications"], ["searches", "Saved searches"]];
  return <main className="wrap profile-page">
    <div className="identity">
      <StreetHeading />
      <div className="profile-text">
        <span className="monogram" aria-hidden="true">{initials || <Icon name="profile" />}</span>
        <div>
          <span className="storage-note"><Icon name={personal ? "lock" : "profile"} />
            {personal ? "Saved in this browser" : "Example profile"}</span>
          <h1>{profile.full_name || "Your profile"}</h1>
          <p>{[profile.goal, profile.region, profile.workplace].filter(Boolean).join("  ·  ")}</p>
        </div>
      </div>
      <div className="profile-actions">
        {!personal && <button className="primary" onClick={upload}>Upload résumé</button>}
        <button className={personal ? "primary" : "plain"} onClick={edit}>
          {personal && <Icon name="edit" />}{personal ? "Edit profile" : "Create my profile"}</button>
        {personal && <>
          <button className="plain" onClick={upload}>{board.original ? "Replace résumé" : "Upload résumé"}</button>
          <button className="plain" onClick={() => downloadProfile(profile, skills)}>Export profile</button>
        </>}
      </div>
      {!personal && <p className="resume-formats">PDF, Word (.docx) or text · Up to 10 MB · Read in this browser</p>}
    </div>
    {notice && <p role="status">{notice}</p>}
    <div className="profile-body">
      <div className="profile-info">
        <h2>About me</h2>
        <p className="prose">{profile.introduction || "Add a short introduction to use in applications."}</p>
        {board.original && <button className="plain" onClick={() => downloadFile(board.original, board.original.name || "original-resume.json")}>
          <Icon name="download" />Download original résumé</button>}
        {profile.portfolio && <a href={profile.portfolio} rel="noopener noreferrer" target="_blank">Résumé or portfolio ↗</a>}
        {(skills.length > 0 || !detected.length) && <h3>Skills</h3>}
        {skills.length ? <ul>{skills.map(skill => <li key={skill}>{skill}</li>)}</ul> : !detected.length && <p>Add your skills to connect them to jobs.</p>}
        {detected.length > 0 && <><h3>From your projects</h3><ul>{detected.map(skill => <li key={skill}>{skill}</li>)}</ul></>}
        {profile.projects && <><h3>Projects</h3><p className="prose">{profile.projects}</p></>}
      </div>
      <MatchGraph matches={board.matches} projects={profile.projects} visit={visit} />
      <div className="activity">
        <h2>My job search</h2>
        {links.map(([key, label]) => <button className="plain" key={key}
          onClick={() => key === "searches" ? searches() : visit(key)}>
          <Icon name={key} />{label}<span>{key === "pipeline" ? board.tracker.length : key === "documents" ? board.documents.size : board[key]}</span><Icon name="next" />
        </button>)}
      </div>
    </div>
    <div className="profile-note">
      <p>{personal ? "Only this browser keeps your data. Clearing site data will remove it. Applications here are simulations." :
        "Creating a profile clears the example pipeline. Your own entries stay in this browser."}</p>
      {board.stored && <button className="plain" onClick={erase}>Delete local data</button>}
    </div>
  </main>;
}

function ResumeStart({ upload, edit, dropResume, visit }) {
  const [dragging, setDragging] = useState(false);
  return <>
    <div className="wrap"><PageTop title="My profile" note="Put your résumé on the wall. Lift any line to see which open jobs want it." leave={() => visit("find")} /></div>
    <section className="wall bare" aria-label="Your work">
      <button className="resume-drop" data-dragging={dragging} onClick={upload} aria-label="Upload résumé"
        onDragOver={event => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => {
          event.preventDefault();
          setDragging(false);
          dropResume(event.dataTransfer.files[0]);
        }}>
        <strong>{dragging ? "Let go" : "Your résumé goes here"}</strong>
        <span className="choose"><Icon name="upload" />Upload résumé</span>
        <span>PDF, Word or text file, up to 10 MB</span>
      </button>
    </section>
    <div className="wrap wall-foot">
      <p className="storage-note"><Icon name="lock" />Your résumé stays in this browser.</p>
      <p>Prefer to type? <button className="plain" onClick={() => edit()}>Create my profile</button></p>
    </div>
  </>;
}

function SectionTitle({ label, field, edit }) {
  return <div className="section-title">
    <h2>{label}</h2>
    <button className="plain" aria-label={"Edit " + label} title={"Edit " + label}
      onClick={() => edit(field)}><Icon name="edit" /></button>
  </div>;
}

function ResumeFile({ original, upload }) {
  const format = original?.name?.split(".").pop().toUpperCase();
  const size = original && (original.size < 1024 * 1024
    ? Math.ceil(original.size / 1024) + " KB" : (original.size / (1024 * 1024)).toFixed(1) + " MB");
  return <section className="resume-file">
    <h2>Résumé</h2>
    {original && <p>{[format, size].filter(Boolean).join(", ")}, kept as you uploaded it.</p>}
    <div className="quiet-actions">
      {original && <button aria-label="Download original résumé" onClick={() => downloadFile(original, original.name || "original-resume.json")}>
        <Icon name="download" />Download</button>}
      <button className={original ? undefined : "primary"} onClick={upload} aria-label={original ? "Replace résumé" : undefined}>
        {original ? "Replace" : "Upload résumé"}</button>
    </div>
  </section>;
}

// Pressing a skill leaves up the posters that show it. A skill no line shows
// takes over the empty space on the wall instead.
function Skills({ listed, proven, demand, skill, pick, edit }) {
  const all = [...new Set([...listed, ...proven])];
  const asked = new Map(demand?.groups.map(group => [group.skill.toLowerCase(), group.jobs.length]));
  const work = all.filter(name => !isLanguage(name)), languages = all.filter(isLanguage);
  const jobs = name => asked.get(name.toLowerCase()) || 0;
  const rows = work.slice().sort((a, b) => proven.has(b) - proven.has(a));
  const shown = work.filter(name => proven.has(name)).length;
  return <section className="skills">
    <SectionTitle label="Skills" field="skills" edit={edit} />
    {work.length > 0 ? <>
      <p>{shown === work.length ? "Every skill you list is on your wall." : (shown || "None") + " of your " + work.length + " skills " + (shown > 1 ? "are" : "is") + " on your wall. Dashed ones need a line that shows them."}</p>
      <ul>{rows.map(name => <li key={name}><button aria-pressed={skill === name} data-shown={proven.has(name) || undefined}
        title={jobs(name) ? jobs(name).toLocaleString() + (jobs(name) === 1 ? " open job asks for " : " open jobs ask for ") + name : undefined}
        onClick={() => pick(skill === name ? null : name)}>{name}{jobs(name) > 0 && <b>{jobs(name).toLocaleString()}</b>}</button></li>)}</ul>
    </> : <button onClick={() => edit("skills")}><Icon name="plus" />Add skills</button>}
    {languages.length > 0 && <p>You speak {languages.length > 1 ? languages.slice(0, -1).join(", ") + " and " + languages.at(-1) : languages[0]}.</p>}
  </section>;
}

function LiveProfile({ board, market, edit, upload, erase, visit, notice, dropResume, skills, graph, Mark }) {
  const { profile, personal, original } = board, page = useRef(null);
  const [picked, setSkill] = useState(null);
  // The posters come from the résumé at once. The jobs follow when ranked.
  const demand = useMemo(() => market && graph ? skillDemand({ live:true, profile:market.profile, graph:market.graph, roles:market.roles }) : null, [market, graph]);
  const proven = useMemo(() => new Set(graph?.edges.filter(edge => edge.relation === "uses").map(edge => edge.to.slice("skill:".length))), [graph]);
  // A skill that was since taken off the profile is no longer picked.
  const skill = skills.includes(picked) || proven.has(picked) ? picked : null;
  const space = useMemo(() => {
    const field = profile.experience?.trim() || !profile.projects?.trim() ? "experience" : "projects";
    const chosen = skill && !proven.has(skill) && { skill, jobs:demand?.groups.find(group => group.skill.toLowerCase() === skill.toLowerCase())?.jobs || [] };
    const next = chosen || demand && openSpace(graph, demand);
    if (!next) return graph?.nodes.some(node => node.units) ? { field, jobs:[], big:"Room for one more", small:"Your next line goes here." } :
      { field, jobs:[], big:"Your first line", small:"Add a job, a project or a result you’re proud of." };
    const count = next.jobs.length, listed = graph.nodes.some(node => node.kind === "skill" && node.label.toLowerCase() === next.skill.toLowerCase());
    return { ...next, field, big:next.skill + "?", small:count ? count.toLocaleString() + (count === 1 ? " open job asks" : " open jobs ask") + " for this, and nothing on your wall shows it." : "Nothing on your wall shows this yet.",
      hint:listed ? "It’s on your skills list. Say what you did with it, and it goes up here." : "If you’ve used it, say what you did and it goes up here." };
  }, [skill, demand, graph, proven, profile]);
  if (!personal) return <main className="live-profile posted new-profile">
    {notice && <p className="wrap" role="alert">{notice}</p>}
    <ResumeStart {...{upload, edit, dropResume, visit}} />
    {board.stored && <div className="wrap profile-note"><p>Clearing site data removes your saved work from this browser.</p>
      <button className="plain" onClick={erase}>Delete local data</button></div>}
  </main>;
  function pick(name) {
    setSkill(name);
    if (name) requestAnimationFrame(() => {
      const bills = [...page.current.querySelectorAll(".bill:not([data-dim])")], boxes = bills.map(bill => bill.getBoundingClientRect());
      if (!bills.length || boxes.some(box => box.top > 70 && box.bottom < innerHeight)) return;
      bills[0].scrollIntoView({ block:"center", behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  }
  const state = !market ? "loading" : market.roles.length ? "ready" : "none";
  const preferences = [
    ["Target role", profile.goal], ["Location", profile.region], ["Workplace", profile.workplace],
    ["Prioritise", profile.priorities],
    ["Experience", profile.years && profile.years + (Number(profile.years) === 1 ? " year" : " years")],
  ].filter(([, value]) => value);
  const missing = Object.entries(sections).filter(([field]) => !profile[field]?.trim());
  return <main className="live-profile posted" ref={page}>
    {notice && <p className="wrap" role="alert">{notice}</p>}
    <div className="wrap wall-top">
      <div>
        <h1>{profile.full_name}</h1>
        <p>{[profile.goal, profile.region].filter(Boolean).join(/^(?:remote|anywhere|worldwide)\b/i.test(profile.region) ? ", " : " in ")}</p>
        <p role="status">{state === "loading" ? "Reading today’s open jobs…" : demand?.compared ? demand.compared.toLocaleString() + (demand.compared === 1 ? " open job" : " open jobs") + " like yours. Lift a poster to see which want it." :
          state === "none" ? "Open jobs couldn’t be loaded. Your wall is saved in this browser." : !profile.goal ? "Add a target role under Preferences, and we’ll count the jobs like yours." : "No open jobs like yours today. Your wall is ready for when there are."}</p>
      </div>
      <div className="quiet-actions">
        <button onClick={() => edit()}><Icon name="edit" /><span>Edit profile</span></button>
        <button className="leave" aria-label="Back to all companies" title="Back to all companies" onClick={() => visit("find")}><span>All companies</span><Icon name="clear" /></button>
      </div>
    </div>
    <Wall {...{graph, demand, state, space, skill, edit, visit, Mark}} />
    <div className="wrap wall-notes">
      <div>
        <Skills listed={skills} {...{proven, demand, skill, pick, edit}} />
        {profile.introduction && <section>
          <SectionTitle label="About me" field="introduction" edit={edit} />
          <p className="prose">{profile.introduction}</p>
        </section>}
        {(!profile.introduction || missing.length > 0) && <section>
          <h2>Not here yet</h2>
          <div className="quiet-actions">
            {!profile.introduction && <button onClick={() => edit("introduction")}><Icon name="plus" />About me</button>}
            {missing.map(([field, label]) => <button key={field} onClick={() => edit(field)}><Icon name="plus" />{label}</button>)}
          </div>
        </section>}
      </div>
      <aside aria-label="Profile details">
        <section>
          <SectionTitle label="Preferences" field="goal" edit={edit} />
          {preferences.length ? <dl>{preferences.map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> :
            <button onClick={() => edit("goal")}><Icon name="plus" />Add preferences</button>}
        </section>
        <ResumeFile original={original} upload={upload} />
        <section>
          <h2>Look closer</h2>
          <div className="quiet-actions">
            <button onClick={() => visit("skills")}><Icon name="skills" />Skill gaps</button>
            <button onClick={() => visit("graph")}><Icon name="graph" />Profile graph</button>
          </div>
        </section>
        {profile.portfolio && <a href={profile.portfolio} rel="noopener noreferrer" target="_blank">Résumé or portfolio <Icon name="outward" /></a>}
      </aside>
    </div>
    <div className="wrap profile-note">
      <p><Icon name="lock" />Saved in this browser only. Clearing site data removes it.</p>
      <button className="plain" onClick={() => downloadProfile(profile, skills)}><Icon name="download" />Export profile</button>
      <button className="plain" onClick={erase}>Delete local data</button>
    </div>
  </main>;
}
