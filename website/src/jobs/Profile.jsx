import { profileGraph, sections } from "./fit.js";
import { marker, wanted } from "./marks.js";
import { mentions } from "./terms.js";
import { exportEntries } from "./resume.js";
import { Marks, Resume } from "./Resume.jsx";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Icon, StreetHeading } from "./Discovery.jsx";
import { Welcome } from "./Front.jsx";
import { unkept } from "./storage.js";

function downloadProfile(profile, skills) {
  const data = {
    basics: { name: profile.full_name, label: profile.goal, location: { city: profile.region },
      email: profile.email, phone: profile.phone, priorities: profile.priorities,
      years: profile.years, workplace: profile.workplace, move: profile.move, summary: profile.introduction, url: profile.portfolio },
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

const jobCount = n => n.toLocaleString() + (n === 1 ? " job" : " jobs");
// The room the counts will take, held until they are known.
const blanks = count => <ul aria-hidden="true">{Array.from({ length:count }, (_, i) => <li key={i}><span className="tag" /></li>)}</ul>;

// Their résumé, marked where jobs ask for what is written on it.
function LiveProfile({ board, market, catalog, edit, fix, upload, erase, visit, notice, dropResume, skills, graph }) {
  const { profile, personal, original } = board, desk = useRef(null), inked = useRef(false);
  // Words typed just before the page went away are on it from the start, and are kept now.
  const [late, setLate] = useState(() => personal ? unkept() : null);
  useEffect(() => { if (late) fix(late).then(() => setLate(null), () => {}); }, []);
  const shown = useMemo(() => late ? { ...profile, ...late } : profile, [profile, late]);
  // The résumé is here at once. What the open jobs ask for follows when they are ranked.
  const { asks, gaps } = useMemo(() => market && graph ? wanted(shown, { profile:market.profile, graph:market.graph, roles:market.roles }) : { asks:[], gaps:[] }, [market, graph, shown]);
  const names = asks.map(ask => ask.skill).join("|"), find = useMemo(() => names ? marker(names.split("|")) : null, [names]);
  // Kept by name: a fresh count may put it in another place, or take it off the list.
  const [near, setNear] = useState(null), [held, setHeld] = useState(null), on = asks.findIndex(ask => ask.skill === (near ?? held));
  const waiting = personal && market === null && !catalog.failed;
  useEffect(() => {
    if (!held) return;
    const free = event => { if (event.key === "Escape") setHeld(null); };
    addEventListener("keydown", free);
    return () => removeEventListener("keydown", free);
  }, [held]);
  // Pointing at a skill doesn't read the whole résumé again.
  const resume = useMemo(() => personal && <Resume profile={shown} change={fix} aim={() => edit("goal")} />, [personal, shown, fix, edit]);
  // The first time, the marks are drawn one after another, down the page.
  useLayoutEffect(() => {
    if (!find || inked.current) return;
    inked.current = true;
    desk.current?.querySelectorAll(".ink").forEach((mark, i) => mark.style.setProperty("--d", Math.min(i * 45, 900) + "ms"));
  }, [find]);
  // Holding a skill fades everything else, and goes to where it is written if that is out of sight.
  function hold(skill, i) {
    setHeld(held === skill ? null : skill);
    if (held === skill) return;
    const found = [...desk.current.querySelectorAll(".ink.m" + i)];
    if (found.some(mark => { const { top, bottom } = mark.getBoundingClientRect(); return top > 0 && bottom < innerHeight; })) return;
    found[0]?.scrollIntoView({ block:"center", behavior:matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
  }
  if (!personal) return <main className="find cv-start">
    {notice && <p role="alert">{notice}</p>}
    <Welcome state="ask" upload={upload} take={dropResume} type={() => edit()} />
    {board.stored && <p>Your saved work is in this browser only. <button type="button" className="plain" onClick={erase}>Delete local data</button></p>}
  </main>;
  return <main className="cv-page">
    {notice && <p role="alert">{notice}</p>}
    <div className="cv-desk" ref={desk} data-on={on < 0 ? undefined : on}>
      <aside aria-label="What jobs ask for">
        {(waiting || asks.length > 0) && <section className="asks"><h2>Skills in demand</h2>
          <p>Select a skill to find it on your résumé.</p>
          {waiting ? blanks(5) : <ul>{asks.map(({ skill, jobs }, i) => <li key={skill}>
            <button type="button" className={"tag m" + i} aria-pressed={held === skill} title="Show where it’s written" onClick={() => hold(skill, i)}
              onPointerEnter={event => event.pointerType === "mouse" && setNear(skill)} onPointerLeave={() => setNear(null)}>
              <b>{skill}</b><span className="demand-bar" aria-hidden="true" style={{ "--share":jobs / asks[0].jobs }} />
              <span>{jobCount(jobs)}</span>
            </button>
          </li>)}</ul>}
        </section>}
        {(waiting || gaps.length > 0) && <section className="gaps"><h2>Missing from your résumé</h2>
          {waiting ? blanks(3) : <ul>{gaps.map(({ skill, jobs }) => <li key={skill}>
            <button type="button" className="tag" title="See the jobs that ask for it" onClick={() => visit("skills")}><b>{skill}</b><span>{jobCount(jobs)}</span><Icon name="next" /></button>
          </li>)}</ul>}
        </section>}
        <button type="button" className="pill black" aria-label={original ? "Replace résumé" : "Upload résumé"} onClick={upload}><Icon name="upload" />{original ? "Replace" : "Upload"}<span> résumé</span></button>
      </aside>
      <div className="cv-sheet" onClick={() => setHeld(null)}><Marks.Provider value={find}>{resume}</Marks.Provider></div>
    </div>
    <footer>
      <p><Icon name="lock" />Saved in this browser only. Clearing site data removes it.</p>
      <div>
        <button type="button" onClick={() => visit("skills")}>Skill gaps</button>
        <button type="button" onClick={() => visit("graph")}>Profile graph</button>
        {original && <button type="button" onClick={() => downloadFile(original, original.name || "original-resume.json")}>Download original résumé</button>}
        <button type="button" onClick={() => downloadProfile(profile, skills)}>Export profile</button>
        <button type="button" onClick={erase}>Delete local data</button>
      </div>
    </footer>
  </main>;
}
