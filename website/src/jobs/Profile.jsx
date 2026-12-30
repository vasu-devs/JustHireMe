import { profileGraph, sections, withEvidence } from "./fit.js";
import { gist } from "./gist.js";
import { countryHere } from "./places.js";
import { marker, markSentence, wanted, workExamples } from "./marks.js";
import { mentions } from "./terms.js";
import { exportEntries } from "./resume.js";
import { Marks, Notes, Resume } from "./Resume.jsx";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Icon, StreetHeading } from "./Discovery.jsx";
import { example as sample } from "./howItWorks.js";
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
        "Creating a profile clears the example pipeline. Your own entries are saved in this browser."}</p>
      {board.stored && <button className="plain" onClick={erase}>Delete local data</button>}
    </div>
  </main>;
}

const jobCount = n => n.toLocaleString() + (n === 1 ? " job" : " jobs");
// The ranked list has the duty number. Read just the selected posting for its words.
function WorkExample({ example, market, catalog, need, visit }) {
  const { job, reason, stretch } = example, { line, transfer, skill } = reason;
  const paired = reason.duty != null;
  const note = gist(job, market.profile).watch[0] || (stretch && "This role asks for more experience than your résumé shows");
  const source = useMemo(() => paired && !reason.posting && catalog.jobs.find(row => row.id === job.id), [paired, reason, catalog.jobs, job.id]);
  useEffect(() => { if (source && !source.description) need(source); }, [source, need]);
  const posting = useMemo(() => {
    if (!source?.description) return reason.posting;
    const match = withEvidence({ ...job, description:source.description }, market).fit.connection;
    if (match?.line === line && match.duty === reason.duty) return match.posting;
  }, [source, job, market, reason, line]);
  return <div className="work-example">
    <strong>{job.title} at {job.company}</strong>
    {posting ? <p>“{posting}”</p> : paired && <p>{source && !source.description && !catalog.stuck && catalog.missing?.includes(source.part) ?
      "Reading the posting…" : "The exact wording of this responsibility is unavailable."}</p>}
    {transfer && <p>The posting mentions <b>{transfer.to}</b>. Your {transfer.from} experience may help, but your résumé doesn’t list {transfer.to}.</p>}
    {skill && <p>The posting lists <b>{skill}</b>, which you used in this work.</p>}
    {note && <p className="work-check">{note}{!/[.!?]$/.test(note) && "."}</p>}
    <button type="button" className="work-open pill black" onClick={() => visit("find", job.id)}>View job <Icon name="arrow" /></button>
  </div>;
}

function LiveProfile({ board, market, catalog, need, edit, fix, upload, erase, visit, notice, dropResume, skills, graph }) {
  const { profile, personal, original } = board, desk = useRef(null), inked = useRef(false);
  // Words typed just before the page went away are on it from the start, and are kept now.
  const [late, setLate] = useState(() => personal ? unkept() : null);
  useEffect(() => { if (late) fix(late).then(() => setLate(null), () => {}); }, []);
  const shown = useMemo(() => late ? { ...profile, ...late } : profile, [profile, late]);
  const [mode, setMode] = useState(null), [selected, select] = useState(null);
  const current = market && !late && market.revision === board.revision;
  const examples = useMemo(() => current ? workExamples(market, market.profile.region ? "" : countryHere()) : [], [market, current]);
  const showWork = mode === "work" && examples.length > 0;
  const example = examples.find(({ job }) => job.id === selected), line = example?.reason.line;
  function toggle(view) {
    const next = mode === view ? null : view;
    // On wide screens the controls stay in reach further down the résumé.
    if (next !== "work" && desk.current.getBoundingClientRect().top < 0) window.scrollTo(0, 0);
    setMode(next);
    select(next === "work" ? examples[0].job.id : null);
    setNear(null);
    setHeld(null);
  }
  useLayoutEffect(() => {
    if (!showWork) return;
    const button = desk.current?.querySelector(".work-link[aria-expanded=true]");
    button?.focus({ preventScroll:true });
    button?.scrollIntoView({ block:"center" });
  }, [showWork]);
  // Only annotate the original entry, even when two jobs share a sentence.
  function note(entry, text) {
    const match = examples.find(({ reason }) => reason.unit.split(".")[0] === entry && text.includes(reason.line));
    if (!match) return null;
    const { job, reason } = match, open = match === example;
    const label = reason.activity || (reason.duty != null ? "Similar work" : reason.transfer ? "Related tools" : "Skill in use");
    return <div className="work-note">
      <button type="button" className="work-link" aria-expanded={open} onClick={() => select(open ? null : job.id)}>
        {job.company} · {label} <Icon name="down" />
      </button>
      {open && <WorkExample {...{ example, market, catalog, need, visit }} />}
    </div>;
  }
  const { asks, gaps } = useMemo(() => market && graph ? wanted(shown, market) : { asks:[], gaps:[] }, [market, graph, shown]);
  const hasSkills = asks.length > 0 || gaps.length > 0, counts = mode === "skills" && hasSkills;
  const names = counts && asks.map(ask => ask.skill).join("|");
  const waiting = !catalog.failed && (market === null || (market && !current));
  const find = useMemo(() => line ? markSentence(line) : names ? marker(names.split("|")) : null, [line, names]);
  // Kept by name: a fresh count may put it in another place, or take it off the list.
  const [near, setNear] = useState(null), [held, setHeld] = useState(null), on = asks.findIndex(ask => ask.skill === (near ?? held));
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
    if (!find || line || inked.current) return;
    inked.current = true;
    desk.current?.querySelectorAll(".ink").forEach((mark, i) => mark.style.setProperty("--d", Math.min(i * 45, 900) + "ms"));
  }, [find, line]);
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
    <Welcome state="ask" upload={upload} take={dropResume} type={() => edit()}>
      <div className="cv-sample">
        <figure>
          <figcaption>Example match</figcaption>
          <h2>Asha Menon</h2>
          <p>Data analyst in Bengaluru</p>
          <h3>From Asha’s résumé</h3>
          <p><mark className="m1">{sample.work}</mark></p>
        </figure>
        <div className="work-example">
          <h3>What the job asks for</h3>
          <p>“{sample.job}”</p>
          <p>{sample.why}</p>
        </div>
      </div>
    </Welcome>
    {board.stored && <p>Your saved work is in this browser only. <button type="button" className="plain" onClick={erase}>Delete local data</button></p>}
  </main>;
  return <main className="cv-page">
    {notice && <p role="alert">{notice}</p>}
    <div className="cv-desk" ref={desk} data-work={line ? true : undefined} data-on={line || on < 0 ? undefined : on}>
      <div className="cv-actions">
        <div className="cv-top">
          <div>
            <p className="cv-title">My profile</p>
            <p>Edit any line. Changes save in this browser.</p>
          </div>
          <button type="button" className="pill black" aria-label={original ? "Replace résumé" : "Upload résumé"} onClick={upload}><Icon name="upload" />{original ? "Replace" : "Upload"}<span> résumé</span></button>
        </div>
        <div className="cv-views" role="group" aria-label="Résumé views">
          <button type="button" aria-pressed={!showWork && !counts} onClick={() => toggle(null)}>
            <Icon name="documents" />Résumé
          </button>
          {waiting ? <span role="status">Finding matches…</span> : examples.length > 0 &&
            <button type="button" className="work-toggle" aria-expanded={showWork} onClick={() => toggle("work")}
              aria-label={showWork ? "Hide work matches" : "Show " + examples.length + (examples.length === 1 ? " work match" : " work matches")}>
              <Icon name="hiring" /><span><span>Work </span>matches</span><b>{examples.length}</b>
            </button>}
          {hasSkills && <button type="button" aria-expanded={counts}
            aria-label="Skill demand and gaps" onClick={() => toggle("skills")}>
            <Icon name="skills" /><span>Skill<span> demand and</span> gaps</span>
          </button>}
        </div>
      </div>
      {counts && <div className="cv-demand">
        <div className="cv-counts">
          {asks.length > 0 && <section className="asks"><h2>Skills in demand</h2>
            <p>Select a skill to find it on your résumé.</p>
            <ul>{asks.map(({ skill, jobs }, i) => <li key={skill}>
              <button type="button" className={"tag m" + i} aria-pressed={held === skill} title="Show where it’s written" onClick={() => hold(skill, i)}
                onPointerEnter={event => event.pointerType === "mouse" && setNear(skill)} onPointerLeave={() => setNear(null)}>
                <b>{skill}</b><span className="demand-bar" aria-hidden="true" style={{ "--share":jobs / asks[0].jobs }} />
                <span>{jobCount(jobs)}</span>
              </button>
            </li>)}</ul>
          </section>}
          {gaps.length > 0 && <section className="gaps"><h2>Missing from your résumé</h2>
            <ul>{gaps.map(({ skill, jobs }) => <li key={skill}>
              <button type="button" className="tag" title="See the jobs that ask for it" onClick={() => visit("skills")}><b>{skill}</b><span>{jobCount(jobs)}</span><Icon name="next" /></button>
            </li>)}</ul>
          </section>}
        </div>
      </div>}
      <div className="cv-sheet" onClick={() => setHeld(null)}>
        <Notes.Provider value={showWork ? note : null}><Marks.Provider value={find}>{resume}</Marks.Provider></Notes.Provider>
      </div>
    </div>
    <footer>
      <p><Icon name="lock" />Clearing site data removes your profile and saved work.</p>
      <div>
        <button type="button" onClick={() => visit("skills")}><Icon name="skills" />Skill gaps</button>
        <button type="button" onClick={() => visit("graph")}><Icon name="graph" />Profile graph</button>
        {original && <button type="button" onClick={() => downloadFile(original, original.name || "original-resume.json")}><Icon name="download" />Download original résumé</button>}
        <button type="button" onClick={() => downloadProfile(profile, skills)}><Icon name="outward" />Export profile</button>
        <button type="button" onClick={erase}><Icon name="trash" />Delete local data</button>
      </div>
    </footer>
  </main>;
}
