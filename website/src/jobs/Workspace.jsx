import { Documents } from "./Application.jsx";
import { Generation } from "./Generation.jsx";
import { downloadText } from "./Writer.jsx";
import { implied, semanticLimit } from "./fit.js";

import { mentions } from "./terms.js";
import React, { useEffect, useState } from "react";
import { Icon } from "./Discovery.jsx";
import { Sheet } from "./Forms.jsx";
import { Picker } from "./Picker.jsx";
import { MatchGraph, Profile } from "./Profile.jsx";

// Download the force layout and graph controls only when the graph is opened.
const ProfileGraph = React.lazy(() => import("./ProfileGraph.jsx").catch(() => ({
  default: () => <p role="alert">Couldn’t load the graph. Reload the page to try again.</p>,
})));

export const deskPages = { pipeline: "Pipeline", profile: "My profile", graph: "Profile graph",
  documents: "Documents", skills: "Skill gaps", activity: "Activity", tools: "Settings" };
const steps = ["Interested", "Applied", "Interview", "Offer", "Closed"];
const todayText = (value, options = { day: "numeric", month: "short" }) => new Date(value).toLocaleDateString("en-GB", options);

function SearchField({label, query, change}) {
  return <input className="desk-search" type="search" aria-label={label} placeholder={label}
    value={query} onChange={event => change(event.target.value)} />;
}

function PipelineBar({ rows, filter, select }) {
  return <div className="totals" role="group" aria-label="Pipeline stages">
    {["", ...steps].map((stage,i) => <button key={stage} aria-pressed={filter === stage}
      onClick={() => select(filter === stage ? "" : stage)}>
      <span>{i > 0 && <i className={"tone-" + (i-1)} />}{stage || "All"}</span>
      <b>{stage ? rows.filter(item => item.stage === stage).length : rows.length}</b>
    </button>)}
  </div>;
}

export function TrackEditor({ item, close, save, remove }) {
  const [confirm, setConfirm] = useState(false);
  if (confirm) return <Sheet title="Remove from pipeline?" close={() => setConfirm(false)} action="Remove job" submit={remove}>
    <p>Remove {item.title} at {item.company} and its notes{item.linked ? ", and take it out of Saved" : ""}? Saved documents and activity will remain.</p>
  </Sheet>;
  return <Sheet title={item.kept || item.id && !item.linked ? "Update job" : "Track this job"} editor close={close} submit={save} action="Save to pipeline">
    {item.linked ? <strong>{item.title} · {item.company}</strong> : <>
      <label>Company<input name="company" defaultValue={item.company} required maxLength={100} /></label>
      <label>Job title<input name="title" defaultValue={item.title} required maxLength={120} /></label>
      <label>Job link (optional)<input type="url" name="url" pattern="https://.+" defaultValue={item.url} maxLength={1000} placeholder="https://" /></label>
      <label>Job description<textarea name="description" defaultValue={item.description} maxLength={18000} rows={5}
        placeholder="Paste the employer’s description to match the role and tailor your documents." /></label>
      <div className="pair">
        <label>Location<input name="location" defaultValue={item.location} maxLength={180} /></label>
        <label>Workplace<Picker name="workplace" label="Workplace" defaultValue={item.workplace}
          options={["Not listed","Remote","Hybrid","On-site"]} /></label>
      </div>
    </>}
    <div className="pair">
      <label>Stage<Picker name="stage" label="Stage" defaultValue={item.stage} options={steps} /></label>
      <label>Follow-up date<input type="date" name="deadline" defaultValue={item.deadline} /></label>
    </div>
    <label>Notes<textarea name="note" defaultValue={item.note} rows={3} maxLength={2500} placeholder="What’s the next step?" /></label>
    <p>{item.sample ? "This example disappears when you create a profile." : "For your own records. This won’t send an application or change an employer’s decision."}</p>
    {(item.kept || item.id && !item.linked) && <button type="button" className="plain danger" onClick={() => setConfirm(true)}>Remove from pipeline</button>}
  </Sheet>;
}

function Pipeline({ board, track, filter, setFilter, Mark, prepare, go }) {
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState("due");
  const term = query.trim().toLowerCase();
  const found = board.tracker.filter(item => !term || [item.title,item.company,item.note].join(" ").toLowerCase().includes(term));
  const rows = found.filter(item => !filter || item.stage === filter);
  const openings = new Set(board.roles.map(role => role.id));
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const due = item => item.stage !== "Closed" && item.deadline;
  if (order === "due") rows.sort((a,b) => (due(a) || "z").localeCompare(due(b) || "z"));
  if (order === "company") rows.sort((a,b) => a.company.localeCompare(b.company));
  const late = rows.filter(item => due(item) && item.deadline < today).length;
  return <>
    <div className="work-title"><div><h1>Pipeline</h1>
      <p>{late ? late + (late === 1 ? " overdue follow-up" : " overdue follow-ups") : "Select a job to update its stage, notes or follow-up date."}</p></div>
      <button className="primary" onClick={() => track({})}><Icon name="plus" />Add job</button></div>
    {!board.tracker.length ? <section className="desk-empty"><h2>No jobs in your pipeline yet</h2>
      <p>Bookmark a role on the board or add one from another site.</p>
      <button onClick={()=>go("find")}>Browse jobs <Icon name="arrow" /></button></section> : <>
    <div className="desk-controls">
      <SearchField label="Search roles, companies or notes" query={query} change={setQuery} />
      <Picker label="Sort pipeline" value={order} onChange={setOrder}
        options={[["due","Follow-up date"],["company","Company"],["default","Original order"]]} />
    </div>
    <PipelineBar rows={found} filter={filter} select={setFilter} />
    <section className="pipeline-list">
      {rows.map(item => <div className="pipeline-row" key={item.id}>
        <button className="record" onClick={() => track(item)}>
          <Mark company={item.company} />
          <span><b>{item.title}</b><small>{item.company}</small></span>
          <span className="stage"><i className={"tone-" + steps.indexOf(item.stage)} />{item.stage}</span>
          <span className="note">{due(item) && <small className="due" data-late={item.deadline < today}>
            {item.deadline === today ? "Due today" : (item.deadline < today ? "Overdue · " : "Follow up · ") + todayText(item.deadline + "T12:00", item.deadline.slice(0,4) === today.slice(0,4) ? undefined : {day:"numeric",month:"short",year:"numeric"})}
          </small>}<span>{item.note || (!due(item) && "Add notes")}</span></span>
          <Icon name="edit" />
        </button>
        {board.live && (!item.linked || openings.has(item.id)) && <button className="plain pipeline-drafts"
          onClick={() => prepare(item)} aria-label={"Drafts for " + item.title + " at " + item.company}>
          <Icon name="documents" />Drafts</button>}
        {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={"Visit " + item.company}><Icon name="outward" /></a>}
      </div>)}
      {!rows.length && <div className="desk-empty"><p>{term ? "No jobs match this search." : "No jobs at this stage."}</p>
        <button onClick={()=>{setQuery("");setFilter("");}}>Show all jobs</button></div>}
    </section></>}
  </>;
}

function SkillRow({skill, jobs, go}) {
  const [visible,setVisible] = useState(0);
  return <details onToggle={event => setVisible(event.currentTarget.open ? 8 : 0)}>
    <summary>{skill}<span>{jobs.length} {jobs.length === 1 ? "job" : "jobs"}</span></summary>
    {jobs.slice(0,visible).map(job => <button className="plain" key={job.id} onClick={() => go("find",job.id)}>
      <span>{job.title}<small>{[job.company,job.location].filter(Boolean).join(" · ")}</small></span><Icon name="next" /></button>)}
    {visible > 0 && jobs.length > visible && <button onClick={()=>setVisible(visible+8)}>Show more jobs</button>}
  </details>;
}

function groupSkills(board) {
  const known = board.profile.skills.split(",").map(term => term.trim()).filter(Boolean);
  const skills = ["React", "TypeScript", "Figma", "SQL", "Python", "PostgreSQL", "Node.js", "Go", "interviews", "research", "mentoring",
    "customer support", "accessibility", "order tracking", "debugging", "editorial", "communication", "product design", "analytics", "booking", "operations"];
  for (const node of board.graph?.nodes || []) if (node.kind === "skill") known.push(node.label);
  const onProfile = new Set([...known, ...implied(known)].map(s => s.toLowerCase()));
  // Count only jobs in this person's line of work, and only what they ask for.
  // Interviewing colleagues or planning is part of a job, not a skill to learn.
  const chores = new Set(["recruiting", "training", "roadmaps", "partnerships"]);
  const alike = board.live ? board.roles.filter(job => job.fit?.aligned && !job.fit.unread) : board.roles;
  const groups = new Map();
  for (const job of alike) {
    const terms = board.live ? [...job.fit.proof.map(item => item.skill), ...job.fit.listed, ...job.fit.gaps] : [...skills,...known].filter(s=>mentions(job.title+" "+job.description,s));
    for (const skill of terms) {
      const key = skill.toLowerCase();
      if (board.live && chores.has(key) && !onProfile.has(key)) continue;
      if (!groups.has(key)) groups.set(key,{skill,jobs:[]});
      const jobs = groups.get(key).jobs;
      if (jobs.at(-1) !== job) jobs.push(job);
    }
  }
  return {onProfile, compared:alike.length, groups:[...groups.values()].sort((a,b) => b.jobs.length - a.jobs.length)};
}

function Skills({ board, go }) {
  const [query,setQuery] = useState("");
  const {groups,onProfile,compared} = React.useMemo(()=>groupSkills(board),[board]);
  const rows = groups.filter(row => row.skill.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <div className="work-title"><div><h1>Skill gaps</h1><p>{compared ? "What employers ask for in " + compared.toLocaleString() + (compared === 1 ? " job" : " jobs") + " like yours. Some are optional." : "Add a target role to see what employers ask for."}</p></div></div>
    <SearchField label="Search skills" query={query} change={setQuery} />
    <div className="skill-columns">{[false, true].map(mine => {
      const items = rows.filter(row => onProfile.has(row.skill.toLowerCase()) === mine);
      if (!items.length) return null;
      return <section className="block padded" key={String(mine)}><h2>{mine ? "On your profile" : "Worth exploring"}</h2>
        {items.map(row => <SkillRow key={row.skill} {...row} go={go} />)}

      </section>;
    })}</div>
    {!rows.length && <p className="muted">{query.trim() ? "No matching skills. Try a different term." : "No skills to compare yet."}</p>}
  </>;
}

export function FeatureGuide({ close, live }) {
  if (live) return <Sheet title="How matching works" close={close}>
    <strong>The same openings for everyone</strong>
    <p>We collect public listings daily from employer boards including Greenhouse, Ashby, SmartRecruiters and Lever. Some listings may close between checks.</p>
    <strong>Your device ranks the jobs</strong>
    <p>We compare every opening with your target role, work examples and preferences. A skill you’ve used in a project counts more than a skill on a list. We flag differences in seniority, experience, location and workplace.</p>
    <p>MiniLM runs in this browser. It compares your work with duties and qualifications for your top {semanticLimit} openings and jobs you add yourself. The first ranking still works if the model can’t load.</p>
    <p>These are clues. Check the posting for eligibility, location and required qualifications.</p>
    <strong>You decide what to share</strong>
    <p>Local drafts and matching run in this browser. Optional AI rewrites send the text you approve directly to your provider. Opening a job takes you to the employer’s site. You submit the application yourself.</p>
    <a href="?demo=1">Open the simulated hiring board ↗</a>
  </Sheet>;
  return <Sheet title="Feature guide" close={close}>
    <strong>Available in this browser</strong>
    <a href="?">Return to employer listings</a>
    <p>Search, filter and compare example jobs. Upload a PDF or DOCX résumé, inspect keyword matches, track outside roles and follow-ups, and prepare editable documents.</p>
    <p>This simulation shares your browser storage with the live board.</p>
    <strong>Simulated here</strong>
    <p>Applications and hiring share one local workspace. Nothing is sent to a recruiter. Example pipeline entries disappear when you create your profile.</p>
    <strong>In the desktop app</strong>
    <p>AI writing and assisted applications require the desktop runtime.</p>
    <a href="/desktop/" target="_blank" rel="noopener noreferrer">Visit the desktop site ↗</a>
  </Sheet>;
}

function OfflineStatus({ catalog, personal }) {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    const service = navigator.serviceWorker;
    if (!service) { setStatus({}); return; }
    let port;
    const check = () => {
      port?.close();
      if (!service.controller) return;
      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = event => setStatus(event.data);
      service.controller.postMessage("webtest-offline-status", [channel.port2]);
    };
    check();
    const timeout = setTimeout(() => setStatus(current => current || {}), 60000);
    service.addEventListener("controllerchange", check);
    return () => {
      clearTimeout(timeout);
      port?.close();
      service.removeEventListener("controllerchange", check);
    };
  }, [catalog]);
  return <p role="status">{!status ? "Preparing offline access. Stay connected while the files download." :
    !status.pageReady ? "Offline files unavailable. Reopen this page online with site storage enabled." :
    !personal ? "The job board opens offline. Add your résumé to keep the matching tools here too." :
    !status.appReady || !status.modelReady ? (navigator.connection?.saveData ? "The job board opens offline. Data Saver is on, so each résumé tool is kept once you've used it." :
      "The job board opens offline. Stay connected while the résumé tools finish downloading.") :
    !catalog.cached ? "Résumé tools and matching are available offline. Refresh jobs online to save a copy of the board." :
    <><strong>Available offline</strong> · Résumé tools, matching and {catalog.jobs.length.toLocaleString()} jobs. The saved list lasts seven days.</>}</p>;
}

function Activity({board,go}) {
  const [query,setQuery] = useState("");
  const events = board.events.filter(e => [e.title,e.company,e.action].join(" ").toLowerCase().includes(query.toLowerCase().trim()));
  const date = e => new Date(e.time).toLocaleDateString(undefined,{weekday:"long", month:"short",day:"numeric",year:"numeric"});
  return <>
    <div className="work-title"><h1>Activity</h1>
      {board.events.length > 0 && <SearchField label="Search activity" query={query} change={setQuery} />}</div>
    {events.map((event,i) => <React.Fragment key={i}>
      {(!i || date(events[i-1]) !== date(event)) && <h2 className="event-day">{date(event)}</h2>}
      <div className="event-line"><Icon name="activity" /><span>{event.action}
        <small>{[event.title,event.company].filter(Boolean).join(" · ")}</small></span>
        <time>{new Date(event.time).toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"})}</time></div>
    </React.Fragment>)}
    {!events.length && (query ? <button onClick={()=>setQuery("")}>No results · Clear search</button> :
      <section className="desk-empty"><h2>No activity yet</h2><p>Save a job or add a follow-up to start your history.</p>
        <button onClick={()=>go("find")}>Browse jobs</button></section>)}
  </>;
}

export function DeskView({ view, board, catalog, go, track, filter, setFilter, edit, upload, erase, help, searches,
  notice, Mark, write, remove, initial, choose, hiring, dropResume, prepare }) {
  if (board.live && !board.personal && view === "skills") return <main className="wrap desk-page">
    <div className="work-title"><div><h1>{deskPages[view]}</h1><p>Upload your résumé to connect your projects, experience and skills.</p></div></div>
    <button className="primary" onClick={upload}>Upload résumé</button> <button onClick={()=>go("profile")}>Go to profile</button>
  </main>;
  if (view === "profile") return <Profile {...{board, edit, upload, erase, searches, notice, dropResume}} visit={go} />;
  return <main className="wrap desk-page">
    {notice && <p role="status">{notice}</p>}
    {view === "pipeline" && <Pipeline {...{board, track, filter, setFilter, Mark, prepare, go}} />}
    {view === "documents" && <Documents {...{board, write, remove, initial, choose, edit, upload, track, hiring}} />}
    {view === "skills" && <Skills {...{board, go}} />}
    {view === "graph" && board.live && <React.Suspense fallback={<p role="status">Opening graph…</p>}>
      <ProfileGraph board={board} edit={edit} />
    </React.Suspense>}
    {view === "graph" && !board.live && <>
      <div className="work-title"><div><h1>Match graph</h1><p>Connections between your preferences, skills and open roles.</p></div></div>
      <MatchGraph matches={board.roles.filter(job => job.matches.length).slice(0, 12)} projects={board.profile.projects} visit={go} expanded />
    </>}
    {view === "activity" && <Activity board={board} go={go} />}
    {view === "tools" && <>
      <div className="work-title"><h1>Settings</h1></div>
      {board.live && <section className="settings-row"><h2>Writing preferences</h2><Generation /></section>}
      <section className="settings-row"><h2>Browser storage</h2><div>
        {import.meta.env.PROD && board.live && <OfflineStatus catalog={catalog} personal={board.personal} />}
        <p>Anyone using this browser profile can see your saved work. Clearing site data removes it. Private windows may discard it when closed.</p>
        <div className="doc-export"><button onClick={() => go("profile")}>Go to profile</button>
          <button onClick={() => downloadText("job-tracker.json", JSON.stringify(board.tracker, null, 2))}>Export pipeline</button></div>
      </div></section>
      <section className="settings-row"><h2>Help</h2><div><button onClick={help}>Browser and desktop features</button></div></section>
      {board.stored && <section className="settings-row"><h2>Delete local data</h2><div>
        <p>Removes your profile, saved jobs, searches, documents and notes from this browser.</p>
        <button className="danger" onClick={erase}>Delete local data</button></div></section>}
    </>}
  </main>;
}
