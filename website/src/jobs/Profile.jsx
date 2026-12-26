import "./profile.css";
import { profileGraph, sections } from "./fit.js";
import { skillDemand } from "./demand.js";
import { mentions } from "./terms.js";
import { exportEntries } from "./resume.js";
import { Resume } from "./Resume.jsx";
import "./wall.css";
import React, { useMemo, useState } from "react";
import { Icon, StreetHeading } from "./Discovery.jsx";
import { PageTop } from "./PageTop.jsx";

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

function LiveProfile({ board, market, edit, fix, upload, erase, visit, notice, dropResume, skills, graph }) {
  const { profile, personal, original } = board;
  // The résumé is here at once. What the open jobs ask for follows when they are ranked.
  const asked = useMemo(() => new Map(market && graph ? skillDemand({ live:true, profile:market.profile, graph:market.graph, roles:market.roles }).groups
    .map(group => [group.skill.toLowerCase(), group.jobs.length]) : []), [market, graph]);
  if (!personal) return <main className="live-profile posted new-profile">
    {notice && <p className="wrap" role="alert">{notice}</p>}
    <ResumeStart {...{upload, edit, dropResume, visit}} />
    {board.stored && <div className="wrap profile-note"><p>Clearing site data removes your saved work from this browser.</p>
      <button className="plain" onClick={erase}>Delete local data</button></div>}
  </main>;
  return <main className="cv-page">
    {notice && <p role="alert">{notice}</p>}
    <Resume {...{ profile, asked }} change={fix} aim={() => edit("goal")}
      actions={<button type="button" className="pill" aria-label={original ? "Replace résumé" : "Upload résumé"} onClick={upload}>{original ? "Replace" : "Upload"}<span> résumé</span></button>}
      underSkills={<div className="quiet"><button type="button" onClick={() => visit("skills")}>Skill gaps</button><button type="button" onClick={() => visit("graph")}>Profile graph</button></div>}>
      <footer>
        <p><Icon name="lock" />Saved in this browser only. Clearing site data removes it.</p>
        <div className="quiet">
          {original && <button type="button" onClick={() => downloadFile(original, original.name || "original-resume.json")}>Download original résumé</button>}
          <button type="button" onClick={() => downloadProfile(profile, skills)}>Export profile</button>
          <button type="button" onClick={erase}>Delete local data</button>
        </div>
      </footer>
    </Resume>
  </main>;
}
