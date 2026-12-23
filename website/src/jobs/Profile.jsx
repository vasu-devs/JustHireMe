import "./profile.css";
import { profileGraph, sections, usedIn } from "./fit.js";
import { mentions } from "./terms.js";
import { headingParts, readEntries } from "./entries.js";
import { exportEntries } from "./resume.js";
import React, { useState } from "react";
import { Icon, StreetHeading } from "./Discovery.jsx";
import { Picker } from "./Picker.jsx";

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
  if (board.live) return <LiveProfile {...props} skills={skills} detected={detected} graph={graph} />;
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

function ResumeStart({ upload, edit, dropResume }) {
  const [dragging, setDragging] = useState(false);
  return <section className="profile-start">
    <div className="profile-welcome">
      <img src="/shortlist-icon.svg" width="82" height="82" alt="" />
      <h1>My profile</h1>
      <p>See which jobs fit your experience and which skills still need an example on your résumé.</p>
    </div>
    <div className="profile-import">
      <button className="resume-drop" data-dragging={dragging} onClick={upload} aria-label="Upload résumé"
        onDragOver={event => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => {
          event.preventDefault();
          setDragging(false);
          dropResume(event.dataTransfer.files[0]);
        }}>
        <svg viewBox="0 0 72 64" width="72" height="64" fill="none" aria-hidden="true">
          <g stroke="#473525" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
            <path d="M6 21Q6 17 10 17H27L32 22H60Q64 22 64 26V54H6Z" fill="#e9813f"/>
            <g transform="rotate(9 37 31)">
              <rect x="19" y="5" width="36" height="46" rx="3" fill="#ffffff"/>
              <circle cx="29" cy="16" r="4" fill="#daeefa"/><path d="M23 24q6-8 12 0M39 14h10m-10 5h7M25 30h24M25 35h20"/>
            </g>
            <path d="M6 53 10 32Q11 29 14 29H65Q68 29 67 33L62 55Q61 58 58 58H10Q5 58 6 53Z" fill="#a9c5ee"/>
            <path d="M36 51V37m-6 6 6-6 6 6" strokeWidth="2.5"/>
          </g>
        </svg>
        <strong>{dragging ? "Drop your résumé here" : "Upload résumé"}</strong>
        <span>Drop a PDF, DOCX or TXT file here</span>
        <span>Up to 10 MB</span>
      </button>
      <div className="manual-entry">Prefer to type? <button className="plain" onClick={() => edit()}>Create my profile</button></div>
    </div>
  </section>;
}

function SectionLinks({ profile }) {
  const items = [["introduction", "About me"], ...Object.entries(sections)]
    .filter(([key]) => profile[key]?.trim());
  items.unshift(["skills", "Skills"]);
  items.push(["goal", "Preferences"]);
  function jump(field) {
    const section = document.getElementById("profile-" + field);
    section.focus({ preventScroll: true });
    if (field === "top") window.scrollTo(0, 0);
    else section.scrollIntoView({ block: "start" });
  }
  return <div className="section-links" role="group" aria-label="Jump to profile section">
    <Picker label="Jump to section" value="" options={[["", "Jump to section"], ...items]} onChange={jump} />
    {items.map(([field, label]) => <button className="plain" key={field} onClick={() => jump(field)}>{label}</button>)}
    <button className="plain" aria-label="Back to top" onClick={() => jump("top")}><Icon name="arrow" />Top</button>
  </div>;
}

function SectionTitle({ label, field, edit }) {
  return <div className="section-title">
    <h2>{label}</h2>
    <button className="plain" aria-label={"Edit " + label} title={"Edit " + label}
      onClick={() => edit(field)}><Icon name="edit" /></button>
  </div>;
}

// Opening a dialog or editing another section leaves these lists untouched.
const WorkEntries = React.memo(function WorkEntries({ value, field }) {
  return <ul>
    {readEntries(value, field).map(({ heading, points }, i) => {
      const { title, detail, dates } = headingParts(heading);
      return <li key={i}>
        {title && <h3>{title}</h3>}
        {(detail || dates) && <p className="work-place">{[detail, dates].filter(Boolean).join(" · ")}</p>}
        {!heading ? <p>{points[0]}</p> : points.length > 0 && <ul className="work-points">{points.map((point, n) => <li key={n}>{point}</li>)}</ul>}
      </li>;
    })}
  </ul>;
});

function WorkSection({ field, label, value, edit }) {
  if (!value?.trim()) return null;
  return <section className="work-section" id={"profile-" + field} tabIndex={-1}>
    <SectionTitle {...{field, label, edit}} />
    <WorkEntries {...{value, field}} />
  </section>;
}

function ResumeFile({ original, upload }) {
  const format = original?.name?.split(".").pop().toUpperCase();
  const size = original && (original.size < 1024 * 1024
    ? Math.ceil(original.size / 1024) + " KB" : (original.size / (1024 * 1024)).toFixed(1) + " MB");
  return <section className="resume-file">
    <h2>Résumé</h2>
    {original && <div className="file-info">
      <Icon name="documents" />
      <div><strong>Original résumé</strong><small>{[format, size].filter(Boolean).join(" · ")}</small></div>
      <button className="plain" aria-label="Download original résumé" title="Download original résumé"
        onClick={() => downloadFile(original, original.name || "original-resume.json")}><Icon name="download" /></button>
    </div>}
    <button className={original ? "plain" : "primary"} onClick={upload} aria-label={original ? "Replace résumé" : undefined}>
      {original ? <>Replace<span className="long-label"> résumé</span></> : "Upload résumé"}
    </button>
  </section>;
}

// Keep this check local even on a direct visit with no job catalog.
function SkillEvidence({ graph, skills, inferred, edit }) {
  const [selection, select] = useState("");
  const entries = new Map(graph.nodes.filter(node => ["experience", "projects"].includes(node.kind))
    .map(node => [node.id, node]));
  const rows = skills.map(skill => ({
    skill,
    examples: graph.edges.filter(edge => edge.relation === "uses" && edge.to === "skill:" + skill && entries.has(edge.from))
      .map(edge => ({ ...entries.get(edge.from), lines: usedIn(entries.get(edge.from), edge) })),
  }));
  const gaps = rows.filter(row => !row.examples.length);
  const active = rows.find(row => row.skill === selection) || gaps[0] || rows[0];
  return <section className="profile-skills evidence" id="profile-skills" tabIndex={-1} aria-label="Skill evidence">
    <SectionTitle label="Skills" field="skills" edit={edit} />
    {active ? <>
      <p>{rows.length - gaps.length} of {rows.length} skills appear in your experience or projects.</p>
      <ul className="skill-switch">
        {rows.map(({skill, examples}) => <li key={skill}>
          <button aria-pressed={active.skill === skill} onClick={() => select(skill)}>
            <span aria-hidden="true">{examples.length ? "✓" : "+"}</span><span>{skill}</span>
            <span className="skill-hint">{examples.length ? "Has examples" : "Needs an example"}</span>
          </button>
        </li>)}
      </ul>
      <div className="skill-detail" aria-live="polite">
        {active.examples.length ? <>
          <strong>{active.skill} in your work</strong>
          {active.examples.map(example => <div key={example.id}>
            {example.heading && <strong className="work-place">{example.label}</strong>}
            {example.lines.map(line => <p key={line}>{line}</p>)}
            <button className="plain" onClick={() => edit(example.kind)}>Edit {sections[example.kind].toLowerCase()} ↗</button>
          </div>)}
        </> : <>
          <strong>Where have you used {active.skill}?</strong>
          <p>Add a specific example and describe the result.</p>
          <button className="plain" onClick={() => edit("experience")}>Add to experience ↗</button>
          <button className="plain" onClick={() => edit("projects")}>Add to projects ↗</button>
        </>}
      </div>
    </> : <button onClick={() => edit("skills")}><Icon name="plus" />Add skills</button>}
    {inferred.length > 0 && <details><summary>Other skills mentioned in your profile ({inferred.length})</summary>
      <ul>{inferred.map(skill => <li key={skill}>{skill}</li>)}</ul>
    </details>}
  </section>;
}

function LiveProfile({ board, edit, upload, erase, visit, notice, dropResume, skills, detected, graph }) {
  const { profile, personal, original } = board;
  const initials = profile.full_name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("");
  const declared = new Map(skills.map(skill => [skill.toLowerCase(), skill]));
  const inferred = detected.filter(skill => !declared.has(skill.toLowerCase()));
  const preferences = [
    ["Target role", profile.goal], ["Location", profile.region], ["Workplace", profile.workplace],
    ["Prioritise", profile.priorities],
    ["Experience", profile.years && profile.years + (Number(profile.years) === 1 ? " year" : " years")],
  ].filter(([, value]) => value);
  const missing = Object.entries(sections).filter(([field]) => !profile[field]?.trim());
  return <main className={"wrap live-profile" + (personal ? "" : " new-profile")}>
    {notice && !personal && <p role="status">{notice}</p>}
    {!personal ? <>
      <ResumeStart {...{upload, edit, dropResume}} />
      <p className="storage-note"><Icon name="lock" />Your résumé stays in this browser.</p>
    </> : <>
      <section className="identity" id="profile-top" tabIndex={-1}>
        <div className="profile-text">
          <span className="monogram" aria-hidden="true">{initials}</span>
          <div><h1>{profile.full_name}</h1>
            {profile.goal && <p>{profile.goal}</p>}
            <span className="storage-note" role="status"><Icon name="lock" />{notice || "Saved in this browser"}</span>
          </div>
        </div>
        <div className="profile-actions">
          <button className="primary" onClick={() => edit()}><Icon name="edit" />Edit profile</button>
          <button onClick={() => visit("graph")}><Icon name="graph" />Profile graph</button>
        </div>
      </section>
      <SectionLinks profile={profile} />
      <div className="profile-columns">
        <div className="career">
          <SkillEvidence graph={graph} skills={[...declared.values()]} inferred={inferred} edit={edit} />
          {profile.introduction && <section id="profile-introduction" tabIndex={-1}>
            <SectionTitle label="About me" field="introduction" edit={edit} />
            <p className="prose">{profile.introduction}</p>
          </section>}
          {Object.entries(sections).map(([field, label]) =>
            <WorkSection key={field} {...{field, label, edit}} value={profile[field]} />)}
          {(!profile.introduction || missing.length > 0) && <section className="add-sections">
            <h2>Add to your profile</h2>
            {!profile.introduction && <button onClick={() => edit("introduction")}><Icon name="plus" />About me</button>}
            {missing.map(([field, label]) => <button key={field} onClick={() => edit(field)}><Icon name="plus" />{label}</button>)}
          </section>}
        </div>
        <aside aria-label="Profile details">
          <ResumeFile original={original} upload={upload} />
          <section id="profile-goal" tabIndex={-1}>
            <SectionTitle label="Preferences" field="goal" edit={edit} />
            {preferences.length ? <dl>{preferences.map(([label, value]) =>
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> :
              <button onClick={() => edit("goal")}><Icon name="plus" />Add preferences</button>}
          </section>
          {profile.portfolio && <a href={profile.portfolio} rel="noopener noreferrer" target="_blank">Résumé or portfolio <Icon name="outward" /></a>}
        </aside>
      </div>
    </>}
    {board.stored && <div className="profile-note">
      <p>Clearing site data removes your saved work from this browser.</p>
      {personal && <button className="plain" onClick={() => downloadProfile(profile, skills)}><Icon name="download" />Export profile</button>}
      <button className="plain" onClick={erase}>Delete local data</button>
    </div>}
  </main>;
}
