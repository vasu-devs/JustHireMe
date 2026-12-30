import { Contact, Coffee, DesktopLink, CatalogInfo, clearVisit, lastVisit } from "./Contact.jsx";
import { OpenSource, repository } from "./OpenSource.jsx";
import { setAside, unkept, watchNotebook } from "./storage.js";
import { forgetRanking, prepareRanking } from "./ranking.js";
import { absent, arriving, loadCatalog, loadText, nearby, nextExpiry, offlineCatalog, pruneCatalog, recentCatalog, frugal, withText } from "./catalog.js";
import { postingKey } from "./openingLinks.js";
import { DeskView, FeatureGuide, TrackEditor, deskPages } from "./Workspace.jsx";
import { Writer, HiringEditor } from "./Writer.jsx";
import { JobDrafts, Overview } from "./Application.jsx";
import { WritingSession } from "./Generation.jsx";
import { ApplySheet } from "./ApplySheet.jsx";
import { canFill, findAddon, recordConfirmed } from "./addon.js";
import { jobPath } from "./publicLinks.js";
import { Picker } from "./Picker.jsx";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { configured, readSession, rpc, signOut, storeSession } from "./api.js";
import { CandidateSheet, ProfileEditor, PostRole, Sheet, SignIn } from "./Forms.jsx";
import { ActiveFilters, Compare, Icon, initialFilters, SavedSearches, Search, StreetHeading } from "./Discovery.jsx";
import { Blank, Board } from "./Board.jsx";
import { BlankRows, Front, machine, Seek, Welcome } from "./Front.jsx";
import { bestFor, enoughFor, shownIn, topicRows } from "./rows.js";
import { DidYouSend, Opened, Places } from "./Opened.jsx";
import { Logo, hop } from "./Logo.jsx";
import { twice } from "./twice.js";
import { howMany, inWords, merge } from "./gist.js";
import { MyJobs, myJobs } from "./MyJobs.jsx";
import { PageTop } from "./PageTop.jsx";
import { age } from "./Tiles.jsx";
import { readFile, skillLimit } from "./resume.js";
import { profileGraph, withEvidence } from "./fit.js";
import { PayContext, PayFact, useCurrency, usePay } from "./Pay.jsx";
import { countryHere, placeLabel, placeSummary } from "./places.js";
import { experienceLimitText } from "./searchLimits.js";
import "./notebook.css";
import "./workspace.css";
import { Posting } from "./Posting.jsx";
import { completeSaved, prepareSearch, sampleJobs } from "./demo.js";
import "./board.css";
import "./application.css";
import "./masthead.css";
import { FollowUp } from "./Hiring.jsx";
import "./desk.css";
import "./companies.css";
import "./pages.css";
import "./find.css";
import "./front.css";
import "./my-jobs.css";
import { SponsorStrip } from "./Sponsors.jsx";

// An iPhone zooms the page whenever letters under 16px are typed into. This stops that, and two fingers still zoom.
if (/iP(hone|od)/.test(navigator.userAgent)) document.querySelector("meta[name=viewport]").content += ", maximum-scale=1";

const device = document.documentElement.hasAttribute("data-demo");
const demo = device || new URLSearchParams(location.search).get("demo") === "1";
const live = device && location.protocol !== "file:" && new URLSearchParams(location.search).get("demo") !== "1";
if (live) {
  const page = document.documentElement;
  page.dataset.live = "";
  page.toggleAttribute("data-touch", matchMedia("(pointer:coarse)").matches);
  addEventListener("pointerdown", event => page.toggleAttribute("data-touch", event.pointerType === "touch"), true);
  addEventListener("keydown", event => { if (/^(Tab|Arrow)/.test(event.key)) page.removeAttribute("data-touch"); }, true);
}
// Leave the connection to the board before installing the offline package.
async function prepareOffline() {
  if (!import.meta.env.PROD || !live || !("serviceWorker" in navigator) || navigator.onLine === false) return;
  try {
    const workers = navigator.serviceWorker;
    const registration = await workers.register("/webtest-sw.js", {scope:"/",updateViaCache:"none"});
    registration.active?.postMessage("webtest-repair");
    // Retire only our previous scope, after the new offline copy works.
    // Keep the same IndexedDB store and saved drafts.
    if ((await workers.ready).scope !== registration.scope) return;
    const legacy = await workers.getRegistration("/webtest");
    if (legacy?.scope === new URL("/webtest", location.origin).href &&
        legacy.active?.scriptURL === new URL("/webtest-sw.js",location.origin).href) await legacy.unregister();
  } catch { /* Storage restrictions must not prevent online use. */ }
}
if (import.meta.env.PROD && live) window.addEventListener("online", prepareOffline);
// The résumé tools are several megabytes. Keep them on the device only for someone
// who has a résumé here and isn't saving data.
async function keepTools() {
  if (!import.meta.env.PROD || !live || !("serviceWorker" in navigator) || navigator.connection?.saveData) return;
  (await navigator.serviceWorker.ready).active?.postMessage("webtest-keep");
}
// A release can replace a part of the page that hasn't been opened yet, and only starting again gets the new one.
// A line that dropped a file is no reason to take away what someone is filling in, so look which of the two it was.
window.addEventListener("vite:preloadError", async () => {
  const mine = document.querySelector('script[type="module"][src]')?.getAttribute("src");
  if (!mine || Date.now() - Number(sessionStorage.getItem("reloaded") || 0) < 60000) return;
  const page = await fetch(location.pathname, { cache:"no-store", credentials:"omit" }).then(answer => answer.ok ? answer.text() : mine).catch(() => mine);
  if (page.includes(mine)) return;
  sessionStorage.setItem("reloaded", String(Date.now()));
  location.reload();
});
const lookingWords = "Checking for new openings…";
const narrowed = filters => Boolean(filters.guide || filters.adjacent || filters.employer || filters.since) || Object.keys(initialFilters).some(key => key !== "oldest_first" && key !== "best_match" &&
  (typeof filters[key] === "string" ? filters[key].trim() : filters[key]));
// For someone with a résumé the front page is theirs alone. One step from it is the page to browse from, and a
// step from there a search, or the wall of every job.
const depth = filters => narrowed(filters) || filters.every ? 2 : filters.browse ? 1 : 0;
const leavesFront = filters => depth(filters) > 0;
const views = {
  find: ["Find jobs", "No open roles yet. Check back soon."],
  saved: ["Saved", "Save a job to keep it here."],
  applications: ["Applications", "Your applications and their status will appear here."],
  profile: ["My profile"],
  hiring: ["Hiring", "Post your first job to start receiving applications."],
};
const isContactView = key => ["contact", "post-job", "sponsor"].includes(key);
function sharedJob() {
  if (!live || !location.hash.startsWith("#job/")) return "";
  try { return decodeURIComponent(location.hash.slice(5)).slice(0,500); }
  catch { return ""; }
}
function locationView() {
  const key = location.hash.slice(1);
  if (live && isContactView(key)) return key;
  if (live && ["applications", "pipeline", "documents"].includes(key)) return "saved";
  if (live && key === "hiring") return "find";
  return Object.hasOwn(deskPages, key) || Object.hasOwn(views, key) ? key : "find";
}

const stages = ["Applied", "Reviewing", "Interview", "Offer", "Declined"];
const pageSize = 20;
const date = value => new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/* A menu near the foot of the window opens upwards, so its choices are never out of sight. */
function openInView(menu) {
  if (!menu) return;
  const dock = document.querySelector(".bar nav");
  const floor = dock && getComputedStyle(dock).position === "fixed" ? dock.getBoundingClientRect().top : innerHeight;
  if (menu.getBoundingClientRect().bottom > floor && menu.parentElement.getBoundingClientRect().top - menu.offsetHeight > 8) menu.dataset.above = "";
}

function ActionList({ label, children, compact }) {
  const [expanded, setExpanded] = useState(false);
  const trigger = useRef(null);
  const id = React.useId();
  useEffect(() => {
    if (!expanded) return;
    const outside = event => {
      if (!trigger.current?.parentElement.contains(event.target)) setExpanded(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    // Going back leaves the menu behind too.
    const left = () => setExpanded(false);
    window.addEventListener("popstate", left);
    return () => {
      window.removeEventListener("popstate", left);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [expanded]);
  return <div className="action-list" onKeyDown={event => {
    if (event.key === "Escape" && expanded) {
      event.preventDefault();
      setExpanded(false);
      trigger.current.focus();
    }
  }}>
    <button ref={trigger} className="plain" aria-label={label} title={label} aria-expanded={expanded}
      aria-controls={expanded ? id : undefined} onClick={() => setExpanded(!expanded)}>
      {compact ? <Icon name="dots" /> : <>{label}<Icon name="down" /></>}
    </button>
    {expanded && <div className="action-options" id={id} ref={openInView} onClick={() => setExpanded(false)}>
      {children}
    </div>}
  </div>;
}

function Navigation({ view, session, busy, action, open, board, home, browse, browsing, mine, refresh }) {
  function tab(key, className = "") {
    return <button className={"plain " + className} key={key} aria-current={view === key ? "page" : undefined}
      disabled={busy} onClick={() => action(key)}>
      <Icon name={key} />{!live && key === "graph" ? "Match graph" : views[key]?.[0] || deskPages[key]}
    </button>;
  }

  const services = live && <>
    <button className="plain" onClick={() => open("demo")}><Icon name="help" />How it works</button>
    <button className="plain" aria-current={view === "contact" || view === "post-job" ? "page" : undefined} onClick={() => action("post-job")}><Icon name="plus" />Post a job</button>
    <button className="plain sponsor-item" aria-current={view === "sponsor" ? "page" : undefined} onClick={() => action("sponsor")}><Icon name="sponsor" />Sponsor JustHireMe</button>
    <DesktopLink />
    <Coffee />
  </>;
  // One header everywhere: his name, the jobs, your jobs, you.
  if (live) return <header className="head" data-mine={mine || undefined}>
    <a className="brand" href="/" aria-label="JustHireMe home" onClick={event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      home();
    }}><Logo /></a>
    <button className="plain" aria-current={view === "find" && !(mine && browsing) ? "page" : undefined} disabled={busy} onClick={home}>{mine ? "For you" : "Jobs"}</button>
    {mine && <button className="plain" aria-current={view === "find" && browsing ? "page" : undefined} disabled={busy} onClick={browse}>All jobs</button>}
    <button className="plain" aria-current={view === "saved" ? "page" : undefined} disabled={busy} onClick={() => action("saved")}>My jobs{board?.saved > 0 && <>{" "}<b>{board.saved}</b></>}</button>
    <button className="plain profile-link" aria-current={["profile", "graph", "skills"].includes(view) ? "page" : undefined} aria-label="My profile" disabled={busy} onClick={() => action("profile")}>Profile</button>
    <button className="plain sponsor-link" aria-current={view === "sponsor" ? "page" : undefined} onClick={() => action("sponsor")}>Sponsor</button>
    <OpenSource />
    <ActionList label="More" compact>
      {refresh && <button className="plain" onClick={refresh}><Icon name="refresh" />Check for new jobs</button>}
      {tab("tools")}
      {services}
    </ActionList>
  </header>;

  return <header>
    <div className="wrap bar">
      <a className="brand" href="/" aria-label="JustHireMe home"><img className="brand-mark" src="/shortlist.svg" width="250" height="60" alt="JustHireMe" /></a>
      <nav aria-label="Job search">{["find", "saved", "applications", "profile"].map(tab)}</nav>
      <div className="account-actions">
        {device ? <ActionList label="Tools">
          {["pipeline", "documents", "graph", "skills", "activity", "hiring", "tools"].map(tab)}
        </ActionList> : tab("hiring")}
        {demo ? <button className="demo" aria-haspopup="dialog" onClick={() => open("demo")}>Demo</button> : session ?
          <button className="account" aria-label="Account" aria-haspopup="dialog"
            title={session.email} onClick={() => open("account")}>{session.email[0].toUpperCase()}</button> :
          <button className="primary sign-in" aria-haspopup="dialog" onClick={() => open("signin")}>Sign in</button>}
      </div>
    </div>
  </header>;
}

const EmployerLogo = React.lazy(() => twice(() => import("./EmployerLogo.jsx")).catch(() => ({
  default: ({ children }) => children,
})));
const sampleMarks = new Map([
  ["Papertrail", ["#e65428", "M5 10 22 4v5L5 15z M5 18l22-8v5L5 23z M10 24l17-6v5l-17 6z"]],
  ["Canopy Works", ["#185849", "M15 26C5 26 3 19 3 12c8 0 12 4 12 14Zm2 0C17 12 21 6 29 5c0 13-3 19-12 21ZM15 14 9 7l6-5 5 5Z"]],
  ["Relay Transit", ["#59469e", "M2 6h8l8 10-8 10H2l8-10z M14 6h8l8 10-8 10h-8l8-10z"]],
  ["Field Notes Studio", ["#b53f33", "M16 16C-4 6 26-6 16 16 26-4 38 26 16 16 36 26 6 38 16 16 6 36-6 6 16 16Z"]],
  ["Northline", ["#232321", "M4 27V5h5l14 14V5h5v22h-5L9 13v14z"]],
  ["Clay Desk", ["#936243", "M3 15a13 13 0 0 1 26 0zm0 3h26a13 11 0 0 1-26 0Z"]],
]);

// Employers without a public icon get a steady colour from the demo palette, never an invented logo.
const markTints = ["#e65428", "#185849", "#59469e", "#b53f33", "#936243", "#2f5f8a", "#7a4f9a"];
function markTint(company) {
  let hash = 0;
  for (const char of company.trim().toLowerCase()) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return markTints[hash % markTints.length];
}

function Mark({ company }) {
  const mark = demo && sampleMarks.get(company);
  const tint = mark ? mark[0] : live && markTint(company);
  const fallback = <span className="mark" data-employer={live ? company : undefined} aria-hidden="true"
    style={tint ? { backgroundColor: tint, color: "#fff" } : undefined}>
    {mark ? <svg viewBox="0 0 32 32"><path d={mark[1]} fill="white" /></svg> :
      company.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase()}
  </span>;
  return live ? <React.Suspense fallback={<span className="mark" aria-hidden="true" />}>
    <EmployerLogo company={company}>{fallback}</EmployerLogo>
  </React.Suspense> : fallback;
}

function Posted({ job }) {
  if (!job.is_open) return <span className="stamp">{job.url ? "Unavailable" : "Closed"}</span>;
  const posted = new Date(job.posted);
  const minutes = Math.floor((Date.now() - posted) / 60000);
  const text = minutes < 1 ? "Just now"
    : minutes < 60 ? minutes + "m ago"
    : minutes < 1440 ? Math.floor(minutes / 60) + "h ago"
    : minutes < 43200 ? Math.floor(minutes / 1440) + "d ago" : date(job.posted);
  return <time dateTime={job.posted} title={date(job.posted)} className="stamp">{text}</time>;
}

function listed(value) {
  return value && value !== "Not listed" && (!live || value !== "Other");
}

const fitLabels = {direct:"Role match", review:"Check details", related:"Other role", conflict:"Outside preferences"};

function Listing({ item, current, select, save, busy, view }) {
  const { label } = usePay(item);
  const pay = live ? label : item.pay;
  const place = live ? placeSummary(item.location) : item.location;
  const terms = [place, item.workplace, item.commitment].filter(listed).join(" · ");
  return <div className={"result" + (current ? " current" : "")}>
    <button className="listing" aria-expanded={current} aria-current={current || undefined} onClick={select}>
      <Mark company={item.company} />
      <span className="byline">{item.company}</span>
      <Posted job={item} />
      <strong>{item.title}</strong>
      {terms && <span className="terms">{terms}</span>}
      {listed(pay) && <span className="amount">{pay}</span>}
      {item.guidance && <span className="guide-label">{item.guidance.map(reason => reason.label).join(" · ")}</span>}
      {(item.stage || item.draft) && <span className="flags">{item.stage || "Draft"}</span>}
      {item.fit ? <span className="match-count" data-band={item.fit.band}>
        {[fitLabels[item.fit.band], ...(item.fit.band === "conflict" ? item.fit.concerns.slice(0,1) : item.matches.slice(0,2))].join(" · ")}
      </span> :
        item.matches?.length > 0 && <span className="match-count">{item.matches.length} matching {item.matches.length === 1 ? "term" : "terms"}</span>}
      {view === "hiring" && <span className="flags">{item.applicants} applied</span>}
    </button>
    {!item.mine && (item.is_open || item.saved) &&
      <button className="quick-save plain" disabled={busy} aria-pressed={item.saved}
        aria-label={(item.saved ? "Unsave " : "Save ") + item.title + " at " + item.company}
        onClick={save}><Icon name="saved" filled={item.saved} /></button>}
  </div>;
}

function Pages({ start, change, more }) {
  if (!start && !more) return null;
  return <div className="row pages">
    <button disabled={!start} onClick={() => change(start - pageSize)}>Previous</button>
    <span>Page {1 + start / pageSize}</span>
    <button disabled={!more} onClick={() => change(start + pageSize)}>Next</button>
  </div>;
}

function StageFilter({ value, change, candidate = false }) {
  return <Picker label={candidate ? "Application status" : "Filter applicants"} value={value} onChange={change}
    options={[["", candidate ? "All submitted" : "All statuses"], ...(candidate ? [["Draft", "Drafts"]] : []), ...stages]} />;
}

function Applicants({ session, job }) {
  const [stageFilter, setStageFilter] = useState("");
  const [revision, setRevision] = useState(0);
  const [rows, setRows] = useState(null);
  const [start, setStart] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setRows(null);
    setError("");
    rpc(session, "applicants", { job_id: job.id, page_start: start, stage_filter: stageFilter }, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        if (!result.length && start) setStart(start - pageSize);
        else setRows(result);
      }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [session, job, start, stageFilter, revision]);

  async function update(id, stage) {
    setBusy(true);
    setError("");
    try {
      await rpc(session, "stage", { application_id: id, new_stage: stage });
      if (stageFilter) setRevision(n => n + 1);
      else setRows(old => old?.map(row => row.id === id ? { ...row, stage } : row));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="applicants">
    <div className="row stage-heading">
      <h3>Applicants</h3>
      <StageFilter value={stageFilter} change={value => { setStageFilter(value); setStart(0); }} />
    </div>
    {error && <p role="alert">{error}</p>}
    {!rows && !error && <p>Loading applications…</p>}
    {rows?.length === 0 && <p>{stageFilter ? "No applicants at this stage." : "No applications yet."}</p>}
    {rows?.slice(0, pageSize).map(row => <div className="applicant" key={row.id}>
      <div className="row">
        <strong>{row.name}</strong>
        <Picker label={"Status for " + row.name} value={row.stage} disabled={busy}
          onChange={stage => update(row.id, stage)} options={stages} />
      </div>
      <p>{row.email} · {date(row.submitted)}</p>
      <p className="prose">{row.note}</p>
    </div>)}
    <Pages start={start} change={setStart} more={rows?.length > pageSize} />
  </section>;
}

// One line on how the job compares, with everything behind it.
function FitNotes({ role, profile, edit }) {
  const { proof, concerns, listed, shared, band } = role.fit;
  const review = band !== "direct", skills = proof.map(item => item.skill);
  return <details className="fit-notes">
    <summary data-review={review}><span>{review ? fitLabels[band] : "Why this match?"}</span> {concerns[0] || (skills.length ? "Your work mentions " + skills.slice(0, 4).join(", ") :
      listed.length ? "Shared skills · " + listed.slice(0, 4).join(", ") :
      shared.length ? "Shared title words · " + shared.join(", ") : "No clear skill overlap yet")}</summary>
    <Overview {...{ role, profile, edit }} live />
  </details>;
}

function Detail({ job, session, view, back, from = "All jobs", action, busy, compare, position, move, board, write, edit, openings = live ? [job] : undefined, choose }) {
  const [linkStatus,setLinkStatus] = useState("");
  const compared = useMemo(() => live && job.fit ? withEvidence(job, board || {}) : null, [job, board]);
  async function copyLink(){
    const link = "https://justhireme.ai" + jobPath(job);
    try { await navigator.clipboard.writeText(link); setLinkStatus("Job link copied"); }
    catch { setLinkStatus(link); }
  }
  const compareButton = compare && <button className="plain compare" onClick={compare} title="Compare"><Icon name="compare" /><span>Compare</span></button>;
  const copyButton = live && job.is_open && !job.stale && !job.outside && <button className="plain" onClick={copyLink}><Icon name="outward" />Copy job link</button>;
  return <article className="paper" tabIndex={-1} aria-label={job.title}>
    {openings ? <>
    <div className="paper-top">
      <h2>{job.title}</h2>
      <button className="leave" aria-label={"Back to " + from.toLowerCase()} title={"Back to " + from.toLowerCase()} onClick={back}><span>{from}</span><Icon name="clear" /></button>
    </div>
    <dl className="job-facts">
      {(openings.length > 1 || listed(job.location)) && <div><dt>{openings.length > 1 ? howMany(openings) : "Where"}</dt>
        <dd>{openings.length > 1 ? <Places {...{ job, openings, choose }} /> : placeLabel(job.location) || job.location}</dd></div>}
      {listed(job.workplace) && <div><dt>Workplace</dt><dd>{job.workplace}</dd></div>}
      {listed(job.commitment) && <div><dt>Type</dt><dd>{job.commitment}</dd></div>}
      {listed(job.pay) && <div><dt>Pay</dt><dd><PayFact job={job} /></dd></div>}
      {job.posted && <div><dt>Posted</dt><dd>{live || job.is_open ? <time dateTime={job.posted} title={date(job.posted)}>{age(job.posted, true)}</time> : "Closed"}</dd></div>}
    </dl>
    </> : <>
    <div className="letterhead">
      <button className="back plain" onClick={back}>← Back to list</button>
      <div className="company"><Mark company={job.company} />
        <div><strong>{job.company}</strong><Posted job={job} /></div>
      </div>
      {job.total > 1 && <div className="job-steps">
        <span>{position.toLocaleString()} of {job.total.toLocaleString()}</span>
        <button aria-label="Previous job" disabled={position === 1 || busy} onClick={() => move(-1)}><Icon name="previous" /></button>
        <button aria-label="Next job" disabled={position === job.total || busy} onClick={() => move(1)}><Icon name="next" /></button>
      </div>}
    </div>
    <h2><button className="plain collapse-job" aria-expanded="true" title="Back to list" onClick={back}>{job.title}<Icon name="down" /></button></h2>
    <dl className="facts">
      {listed(job.location) && <div><dt><Icon name="place" /><span>Location</span></dt><dd>{live && placeLabel(job.location) || job.location}</dd></div>}
      {listed(job.workplace) && <div><dt><Icon name="office" /><span>Workplace</span></dt><dd>{job.workplace}</dd></div>}
      {listed(job.commitment) && <div><dt><Icon name="hiring" /><span>Job type</span></dt><dd>{job.commitment}</dd></div>}
      {(!live || listed(job.pay)) && <div className="pay"><dt><Icon name="pay" /><span>Pay</span></dt><dd>{live ? <PayFact job={job} /> : job.pay || "Not listed"}</dd></div>}
    </dl>
    </>}
    {job.guidance && <div className="guide-proof" aria-label="Why this role is here">
      {job.guidance.map(({label, proof}) => <div key={label}>
        <strong>{label}</strong>{proof && proof !== job.location && <p>{proof.replace(/^[-•]\s*/, "")}</p>}
      </div>)}
    </div>}
    {live && job.stale && <p className="source-line">We couldn’t recheck this opening. Confirm it on the employer’s site.</p>}
    {compared?.fit && <FitNotes role={compared} profile={board.profile} edit={edit} />}
    {!live && job.matches && <p className="match-reasons">{job.matches.length ?
      <><strong>Matches your profile</strong> {job.matches.join(" · ")}</> :
      "No matching terms from your profile."}</p>}
    <div className="actions">
      {job.mine ? <>
        <button disabled={busy} onClick={() => action("open")}>{job.is_open ? "Close job" : "Reopen job"}</button>
        {view === "hiring" && !job.applicants &&
          <button disabled={busy} onClick={() => action("edit")}>Edit job</button>}
        {view !== "hiring" && <button className="primary" onClick={() => action("hiring")}>View hiring</button>}
      </> : <>
        {live ? (job.url && (job.is_open || postingKey(job.url)) && <a className="employer-link" href={job.url} target="_blank" rel="noopener noreferrer"
          title={"Opens " + job.company + "’s hiring page in a new tab. Nothing is sent automatically."}>
          {(job.is_open ? "Apply at " : "Check it at ") + job.company} <Icon name="outward" /></a>) :
          job.stage ? <span className="status">{job.stage === "Applied" ? "" : job.stage + " · "}Applied {date(job.submitted)}</span> :
          job.is_open && <button className="primary" disabled={busy} onClick={() => action("apply")}>{job.draft ? "Resume draft" : "Apply for free"}<Icon name="arrow" /></button>}
        {(job.is_open || job.saved) && <button className="save-job" disabled={busy} aria-pressed={job.saved}
          title={live ? job.saved ? "Remove from My jobs" : "Save to My jobs" : job.saved ? "Remove from saved" : "Save job"}
          onClick={() => action("save")}><Icon name="saved" filled={job.saved} /><span>{openings ? (job.saved ? "Saved" : "Save") : job.saved ? "Remove from saved" : "Save job"}</span></button>}
      </>}
      {session?.device && !job.mine ? <div className="job-extras">
        {!openings && compareButton}
        <ActionList label="More job actions" compact>
          {openings && compareButton}
          {live ? <>
            {view !== "saved" && <button className="plain" onClick={() => action("notes")}><Icon name="edit" />Notes and follow-up</button>}
            {job.outside && <button className="plain" onClick={() => action("track")}><Icon name="edit" />Edit details</button>}
            <button className="plain" onClick={() => action("contact-for")}><Icon name="mail" />Hiring contact</button>
          </> : <button className="plain" onClick={() => action("track")}><Icon name="pipeline" />Track job</button>}
          {copyButton}
          {job.is_open && !live && <button className="plain" onClick={() => action("write")}><Icon name="documents" />Prepare documents</button>}
        </ActionList>
      </div> : compareButton}
    </div>
    {linkStatus && <p role="status">{linkStatus}</p>}
    {live && (job.is_open || board && [...board.documents.values()].some(draft => draft.id === job.id)) && <JobDrafts role={job} board={board} write={write} />}
    {job.draft && <details>
      <summary>Private draft</summary>
      <p className="prose">{job.draft.message || "No note yet."}</p>
      <button onClick={() => action("discard")}>Discard draft</button>
    </details>}
    {job.stage && <details>
      <summary>Your application</summary>
      <p className="prose">{job.my_note}</p>
      <button onClick={() => action("withdraw")}>Withdraw application</button>
    </details>}
    {view === "hiring" && <Applicants job={job} session={session} />}
    <section className="description">
      {live && !job.is_open && <p className="source-line">{"This job has left our list, and " + job.company + " may still be hiring for it." + (job.description ? " Here is the copy you saved." : "")}</p>}
      {job.outside && !job.description && <p className="source-line">Add the description under Edit details, and your résumé is compared with it.</p>}
      {live && !job.description && job.is_open ? <p role="status">{session.catalog.stuck ? "The description didn’t load. It’s on " + job.company + "’s own page." : "Loading the description…"}</p> :
        live ? <Posting text={job.description} /> : <><h3>About the role</h3><p className="prose">{job.description}</p></>}
    </section>
  </article>;
}

function CopyLink({ job, tell }) {
  return <button className="plain" onClick={async () => {
    const link = "https://justhireme.ai" + jobPath(job);
    try { await navigator.clipboard.writeText(link); tell("Job link copied."); } catch { tell(link); }
  }}><Icon name="outward" />Copy job link</button>;
}

// The words stay until the box has faded, so it never shrinks to an empty pill.
function Toast({ notice }) {
  const [words, setWords] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setWords(notice), notice ? 0 : 250);
    return () => clearTimeout(timer);
  }, [notice]);
  return <p className="toast" role="status" data-shown={!!notice || undefined}>{notice || words}</p>;
}

function Notebook() {
  const [writingKey,setWritingKey] = useState(null);
  useEffect(() => {
    const forget = () => setWritingKey(null);
    window.addEventListener("pagehide",forget);
    return () => window.removeEventListener("pagehide",forget);
  }, []);
  const [session, setSession] = useState(() => demo ? { demo: true, device, live, catalog: { jobs: [] }, email: "mira@example.org" } : readSession());
  const pay = useCurrency(session?.catalog?.exchange);
  const [since, setSince] = useState(() => live ? lastVisit() : null);
  const [feedRevision, setFeedRevision] = useState(0);
  const [view, setView] = useState(() => device ? locationView() : "find");
  const contact = live && isContactView(view);
  // Neither a direct profile visit nor an employer submission needs the job feed.
  const [feedStarted, setFeedStarted] = useState(view !== "profile" && (!contact || view === "sponsor"));
  const [checking, setChecking] = useState(false);
  const [storedRevision, setStoredRevision] = useState(null);
  useEffect(() => {
    if (!live || feedStarted) return;
    prepareOffline();
  }, [feedStarted]);
  useEffect(() => {
    // The sponsor page says how many jobs are open, also to someone who came straight to it.
    if (view !== "profile" && (!contact || view === "sponsor")) setFeedStarted(true);
  }, [view]);
  useEffect(() => {
    if (!live || !feedStarted) return;
    const controller = new AbortController();
    let active = true, settled = false;
    const online = navigator.onLine !== false;
    setChecking(online);
    // Trying again after a failure starts from the list on the page. Reading the saved copy each time costs a phone half a second.
    const here = catalogNow.current, stored = here?.failed && here.tag && !here.erased ? Promise.resolve(here) : offlineCatalog().catch(() => null);
    if (online && !feedRevision) stored.then(cached => {
      if (!active || settled || !cached?.checked) return;
      setSession(current => ({ ...current, catalog: { ...cached, failed:false } }));
    });
    const attempt = online ? loadCatalog(controller.signal, {stored, kept:setStoredRevision, show:feedRevision ? undefined : preview => {
      if (!active || settled) return;
      setSession(current => current.catalog.checked ? current : { ...current, catalog:preview });
    }}) : Promise.reject();
    attempt.then(catalog => {
      if (!active) return;
      settled = true;
      setSession(current => {
        const prior = current.catalog;
        // The same collection is already on the page, perhaps with more descriptions than this one.
        if (prior.revision && prior.revision === catalog.revision && !prior.preview && prior.missing.length <= catalog.missing.length)
          return prior.cached && !prior.failed && !prior.stuck && !prior.erased ? current : { ...current, catalog:pruneCatalog({ ...prior, failed:false, stuck:false, erased:false }) };
        return { ...current, catalog };
      });
      completeSaved(new Map(catalog.jobs.map(job => [job.id, job]))).catch(() => {});
      if (feedRevision) setNotice("Showing the latest collection.");
    }).catch(async () => {
      if (!active) return;
      settled = true;
      const cached = await stored;
      if (!active) return;
      setSession(current => {
        const shown = current.catalog;
        if (!shown.preview && recentCatalog(shown.checked) && !(cached?.checked > shown.checked))
          return shown.failed ? current : { ...current, catalog:pruneCatalog({ ...shown, failed:true }) };
        return { ...current, catalog:cached ? pruneCatalog({ ...cached, failed:true }) : {jobs:[],failed:true} };
      });
      setNotice(words => words === lookingWords ? "" : words);
    }).finally(() => {
      if (!active) return;
      setChecking(false);
      if (online && !feedRevision) prepareOffline();
    });
    return () => { active = false; controller.abort(); };
  }, [feedRevision, feedStarted]);
  useEffect(() => {
    if (!live || !feedStarted) return;
    const reconnect = () => setFeedRevision(n=>n+1);
    window.addEventListener("online",reconnect);
    return () => window.removeEventListener("online",reconnect);
  }, [feedStarted]);
  // Expiry is local even if the tab stays open offline. Background tabs
  // can suspend timers, so also recheck immediately on return.
  useEffect(() => {
    const catalog = session?.catalog;
    if (!live || !catalog?.checked) return;
    const deadline = nextExpiry(catalog);
    const expire = () => {
      if (Date.now() < deadline) return;
      setSession(current => current.catalog === catalog ?
        { ...current, catalog: pruneCatalog(catalog) } : current);
    };
    const timer = setTimeout(expire, Math.max(0, deadline - Date.now()) + 10);
    document.addEventListener("visibilitychange", expire);
    window.addEventListener("pageshow", expire);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", expire);
      window.removeEventListener("pageshow", expire);
    };
  }, [session?.catalog]);
  // A list that didn't come is asked for again soon, then less and less often. One that did is checked every day.
  const misses = useRef(0), missed = !!session?.catalog.failed;
  useEffect(() => {
    if (!live || !feedStarted || checking) return;
    misses.current = missed ? misses.current + 1 : 0;
    const timer = setTimeout(() => {
      if (navigator.onLine !== false) setFeedRevision(n => n + 1);
    }, missed ? Math.min(300000, 2500 * 2 ** misses.current) : 86400000);
    return () => clearTimeout(timer);
  }, [feedStarted, checking, missed]);
  // Descriptions arrive one country at a time: someone's own with the list, and
  // the others when something needs them.
  const catalogNow = useRef(), coming = useRef(new Map()), [wanted, setWanted] = useState({});
  catalogNow.current = session?.catalog;
  function bring(parts) {
    const catalog = catalogNow.current, { revision } = catalog, fresh = parts.filter(at => !coming.current.has(revision + at));
    if (!fresh.length) return;
    const load = loadText(catalog, fresh).then(async filled => {
      if (entered) await prepareSearch([...filled.values()]);
      setSession(current => current?.catalog.revision === revision ? { ...current, catalog:withText(current.catalog, fresh, filled) } : current);
      completeSaved(filled).catch(() => {});
      return filled;
    });
    for (const at of fresh) coming.current.set(revision + at, load);
    load.catch(() => {
      for (const at of fresh) coming.current.delete(revision + at);
      setSession(current => current?.catalog.revision === revision ? { ...current, catalog:{ ...current.catalog, stuck:true } } : current);
    });
  }
  const want = useCallback((job, again) => {
    const { revision, stuck, missing } = catalogNow.current;
    if (!live || job.description || !missing?.includes(job.part)) return;
    if (stuck && again) setSession(current => ({ ...current, catalog:{ ...current.catalog, stuck:false } }));
    setWanted(({ of, parts = [] }) => of === revision && parts.includes(job.part) ? { of, parts } : { of:revision, parts:of === revision ? [...parts, job.part] : [job.part] });
  }, []);
  // A draft is written from the posting, so it waits for it.
  async function described(job) {
    const { missing, revision } = catalogNow.current;
    if (!live || job.description || !missing?.includes(job.part)) return job;
    bring([job.part]);
    const filled = await coming.current.get(revision + job.part)?.catch(() => null);
    return { ...job, description:filled?.get(job.id)?.description || "" };
  }
  const [pipelineFilter, setPipelineFilter] = useState("");
  const [documentJob, setDocumentJob] = useState(null);
  const onProfile = live && view === "profile";
  const [snapshot, setOverview] = useState(null);
  const overview = snapshot?.profileOnly && !onProfile ? null : snapshot;
  // The profile is drawn from its own snapshot. What the open jobs ask for
  // arrives beside it, from the same ranking the board uses.
  const [market, setMarket] = useState(null);
  const [arrival] = useState(() => device && history.state?.place?.view === view ? history.state.place : null);
  const [filters, setFilters] = useState(() => arrival?.filters || (sharedJob() ? {...initialFilters, sharedId:sharedJob()} : initialFilters));
  const tabs = useRef({});
  const restore = useRef(arrival && { ...arrival, jobId:arrival.selected, top:arrival.selected && !(live && arrival.view === "find") ? 0 : arrival.listTop || 0 });
  const listPosition = useRef(arrival?.listTop || 0);
  const stepping = useRef(0);
  const [filtering, setFiltering] = useState(false);
  const [start, setStart] = useState(arrival?.start || 0);
  const [jobs, setJobs] = useState(null), answeredFrom = useRef(null);
  const [excluded, setExcluded] = useState([]);
  const [mentioned, setMentioned] = useState(0);
  // How the words in the search were read: a corrected spelling, a job that is only open elsewhere.
  const [sense, setSense] = useState(null);
  // Which question the jobs on the page answer.
  const [asked, setAsked] = useState("");
  // The job whose own page someone went to, until they say whether they sent it.
  const [applying, setApplying] = useState(null);
  // A résumé was just added, and its first matches aren't here yet.
  const [joined, setJoined] = useState(false);
  // That résumé, while its lines are read and until they open into rows of jobs.
  const [fresh, setFresh] = useState(null), unfolding = useRef(null);
  // The work someone just named, while the board looks again.
  const [aiming, setAiming] = useState("");
  const [selected, setSelected] = useState(arrival?.selected || null);
  // The open job stays open when a refresh or a new ranking moves it off this page.
  const [opened, setOpened] = useState(null);
  const saving = useRef(new Set());
  const [sheet, setSheet] = useState(null);
  const fileInput = useRef(null);
  const reading = useRef(null), early = useRef(null);
  const jumpToRole = useRef(null);
  const selectResume = () => fileInput.current.click();
  const editorRevision = useRef();
  const pendingOverview = useRef(null);
  const editorField = useRef(null);
  const requestedDraft = useRef(null);
  useLayoutEffect(() => {
    if (sheet) editorRevision.current = overview?.revision;
  }, [sheet]);
  const [pending, setPending] = useState(null);
  const [target, setTarget] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  const tooled = Boolean(overview?.personal);
  useEffect(() => { if (tooled) keepTools().catch(() => {}); }, [tooled]);
  // Saving a first profile starts a new ranking pass. Keep the original role
  // and wait for the updated local profile before opening the editor.
  useEffect(() => {
    if (sheet === "preparing" && overview?.personal) setSheet("writer");
  }, [sheet, overview]);
  const onWall = live && view === "find", keeping = live && view === "saved";
  const mine = useMemo(() => keeping && jobs && overview ? myJobs(overview.tracker, jobs) : null, [keeping, jobs, overview]);
  const visible = (keeping ? mine : onWall ? jobs : jobs?.slice(0, pageSize)) ?? [];
  const searching = Boolean(filters.search_text.trim()), personal = Boolean(overview?.personal);
  const merged = useMemo(() => onWall && jobs ? merge(jobs) : null, [onWall, jobs]);
  // While an answer is on its way, the last jobs stay where they were.
  // Their heading and their count stay with them.
  const lastAnswer = useRef(null);
  if (merged && lastAnswer.current?.roles !== merged) lastAnswer.current = { roles:merged, asked, sense, question:asked ? JSON.parse(asked) : {} };
  const answer = onWall ? lastAnswer.current : null, roles = answer?.roles;
  // With nothing asked, the page is the person's own jobs, best first, then everyone's.
  const question = answer?.question || filters, front = onWall && !leavesFront(question);
  const browsing = onWall && depth(question) === 1;
  const compared = personal && !!jobs?.some(row => row.fit), goal = overview?.profile?.goal;
  const found = useMemo(() => front && compared && overview.graph ? bestFor(roles, overview.profile.region ? "" : countryHere()) : null, [roles, front, compared, overview?.graph, overview?.profile.region]), best = found?.best;
  // The words on their résumé that these jobs ask for.
  const shown = useMemo(() => best?.length ? [...new Set([goal, ...best.flatMap(shownIn)].filter(Boolean))] : null, [best, goal]);
  const job = visible.find(row => row.id === selected) || (opened?.id === selected ? opened : undefined) || visible[0];
  const choices = live && job ? visible.filter(row => row.id !== job.id && (row.saved || row.company === job.company)).slice(0, 40) : visible.filter(row => row.id !== job.id);
  const isOpen = !!selected && job?.id === selected;
  // Someone who adds a résumé or changes their profile beside a job stays with that job.
  const staying = live && (isOpen || keeping && Boolean(overview?.personal));
  const total = visible[0]?.total ?? 0;
  // A search and a question are compared with every posting, and so is a résumé when the list doesn't say what the jobs ask for.
  // An open job needs only its own.
  const [entered, setEntered] = useState(false), whole = !frugal() && (entered || searching || !!filters.guide || !session?.catalog?.facts && (personal || sheet === "profile" || sheet === "reading"));
  useEffect(() => {
    const catalog = session?.catalog, { missing, revision } = catalog || {};
    if (!live || !missing?.length || catalog.preview || catalog.stuck) return;
    if (wanted.of === revision) bring(missing.filter(at => wanted.parts.includes(at)));
    if (whole) bring(missing);
  }, [session?.catalog, wanted, whole]);
  // Once there is something to look at, the postings nearby come too, so one opens at once and can be read offline.
  const settled = live && session?.catalog?.facts && !frugal() && (compared || roles && !personal && overview !== null) && session.catalog.revision;
  useEffect(() => {
    if (!settled) return;
    const timer = setTimeout(() => bring(nearby(catalogNow.current)), 400);
    return () => clearTimeout(timer);
  }, [settled]);
  useEffect(() => { if (isOpen && !session.catalog.preview) want(job, true); }, [isOpen, job?.id, !job?.description, session?.catalog.preview]);
  useEffect(() => { if (sheet === "profile" && live && !arriving(session.catalog)) prepareRanking(session.catalog); }, [sheet, session?.catalog]);
  useEffect(() => { if (mine && selected && !mine.some(row => row.id === selected)) setSelected(null); }, [mine, selected]);
  const reload = () => setRefresh(n => n + 1);
  useEffect(() => {
    if (onProfile || contact) return;
    window.addEventListener("jhm-ranking", reload);
    return () => window.removeEventListener("jhm-ranking", reload);
  }, [onProfile, contact]);

  function reset(nextView = "find", nextFilters = initialFilters) {
    requestedDraft.current = null;
    reading.current = early.current = null;
    jumpToRole.current = null;
    restore.current = null;
    stepping.current = 0;
    setFiltering(false);
    setJobs(null);
    setOpened(null);
    if (device && (locationView() !== nextView || sharedJob() && !nextFilters.sharedId)) history.pushState(null, "", "#" + nextView);
    setView(nextView);
    setFilters(nextFilters);
    setStart(0);
    setSelected(null);
    setNotice("");
    setError("");
    setSheet(null);
    setTarget(null);
    setPending(null);
    reload();
  }

  function clearNotebook() {
    setAside(null);
    setWritingKey(null);
    setStoredRevision(null);
    forgetRanking(true);
    if (live) {
      clearVisit();
      pay.change("");
      setSince(null);
      // Forget the cache marker as well. Don't recreate the erased
      // snapshot until the next successful refresh.
      setSession(current => ({ ...current, catalog: {...current.catalog, cached:false, erased:true} }));
    }
    tabs.current = {};
    lastAnswer.current = null;
    setJoined(false);
    setOverview(null);
    setMarket(null);
    setDocumentJob(null);
    setPipelineFilter("");
    reset("profile");
    setNotice(live ? "Local data deleted." : "Local data deleted. You’re viewing the example.");
  }

  useEffect(() => {
    if (!device) return;
    return watchNotebook(change => {
      if (change === "erased") clearNotebook();
      else reload();
    });
  }, []);

  useEffect(() => {
    if (!device) return;
    history.scrollRestoration = "manual";
    // A new address, typed or followed. Entries we have shown carry their place.
    function changePage() {
      const place = history.state?.place;
      if (!place || !sharedJob() && place.view !== locationView()) reset(locationView(), sharedJob() ? {...initialFilters, sharedId:sharedJob()} : initialFilters);
    }
    function travel({ state }) {
      const dialog = document.querySelector("dialog[open]");
      if (dialog) {
        // Back closes the dialog first, and asks if there are unsaved edits.
        history.pushState({ place:here.current }, "", "#" + (here.current.filters.sharedId ? "job/" + encodeURIComponent(here.current.filters.sharedId) : here.current.view));
        dialog.dispatchEvent(new Event("cancel", { cancelable:true }));
      } else if (state?.place) returnTo.current(state.place);
      else changePage();
    }
    const leave = () => rememberNow.current();
    window.addEventListener("popstate", travel);
    window.addEventListener("hashchange", changePage);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("popstate", travel);
      window.removeEventListener("hashchange", changePage);
    };
  }, []);

  // Each screen, and each opened job, is one step in the browser's history. The
  // job itself stays out of the address.
  const here = useRef(null), returnTo = useRef(null), rememberNow = useRef(null);
  rememberNow.current = remember;
  here.current = { view, filters, start, selected, listTop:listPosition.current };
  useEffect(() => {
    if (!device) return;
    const { signal, ...kept } = filters;
    history.replaceState({ ...history.state, place:{ ...history.state?.place, view, filters:kept, start, selected, listTop:listPosition.current } }, "");
  }, [view, filters, start, selected]);
  returnTo.current = place => {
    const same = place.view === view && place.start === start && JSON.stringify(place.filters) === JSON.stringify(filters);
    if (same && jobs) {
      if (selected && !place.selected) return showList();
      listPosition.current = place.listTop || 0;
      setNotice("");
      return setSelected(place.selected);
    }
    reset(place.view, place.filters);
    setStart(place.start || 0);
    setSelected(place.selected || null);
    listPosition.current = place.listTop || 0;
    restore.current = { ...place, jobId:place.selected, top:place.selected ? 0 : place.listTop || 0 };
  };

  useEffect(() => {
    if (!device || contact) return;
    const controller = new AbortController();
    pendingOverview.current = controller;
    const query = onProfile ? { profileOnly: true } :
      { ...initialFilters, view_name: "find", best_match: true, page_start: 0 };
    rpc(session, "overview", query, controller.signal)
      .then(data => { if (!controller.signal.aborted) setOverview(data); })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [session, refresh, onProfile, contact]);

  const wall = onProfile && snapshot?.personal ? snapshot.revision : null;
  useEffect(() => {
    if (!wall) return;
    setFeedStarted(true);
    const { checked, failed } = session.catalog;
    if (!failed && (!checked || arriving(session.catalog))) return;
    let active = true;
    const read = () => rpc(session, "overview", { ...initialFilters, view_name: "find", best_match: true, page_start: 0 })
      .then(data => { if (active && !data.waiting) setMarket(data); }).catch(() => active && setMarket(old => old || false));
    // Several lines fixed in a row are ranked once, after the last.
    const timer = setTimeout(read, market ? 2500 : 0);
    window.addEventListener("jhm-ranking", read);
    return () => { active = false; clearTimeout(timer); window.removeEventListener("jhm-ranking", read); };
  }, [session, wall]);

  useEffect(() => {
    if (!session || demo) return;
    const timer = setTimeout(() => {
      storeSession(null);
      setSession(null);
      tabs.current = {};
      reset();
      setNotice("Your session expired. Sign in again.");
    }, Math.max(0, session.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [session]);

  useEffect(() => {
    const controller = new AbortController();
    if (contact || device && Object.hasOwn(deskPages, view)) return;
    const list = session?.catalog?.checked;
    const timer = setTimeout(async () => {
      try {
        const response = await rpc(session, "jobs", {
          view_name: view, ...filters, ...(live && view === "find" ? { best_match: filters.best_match ?? true } : {}), page_start: start,
          ...(onWall ? { near:countryHere(), wall:true, all:true, sharedId:undefined, page_start:0 } : keeping ? { all:true, page_start:0 } : {}),
        }, controller.signal);
        if (controller.signal.aborted) return;
        const result = response.rows ?? response;
        if (!result.length && start) setStart(start - pageSize);
        else {
          setExcluded(response.excluded || []);
          // The count of jobs that only mention the words can follow the jobs themselves.
          setMentioned(response.mentioned > 0 ? response.mentioned : 0);
          response.mentioned?.then?.(count => { if (!controller.signal.aborted) setMentioned(count); });
          setSense(response.read || null);
          setAsked(JSON.stringify({ ...filters, signal:undefined, sharedId:undefined }));
          setFiltering(false);
          answeredFrom.current = list;
          setJobs(result);
          const page = onWall ? result : result.slice(0, pageSize);
          const step = stepping.current;
          if (step) setSelected(page.at(step > 0 ? 0 : -1)?.id ?? null);
          else {
            // A link leads to one job, which can have closed since it was shared.
            const shared = page.length ? filters.sharedId : undefined, wanted = shared || selected;
            const found = page.some(row => row.id === wanted);
            if (shared && found) setSelected(shared);
            else if (!keeping && wanted && !found) {
              const [row] = device ? await rpc(session, "jobs", { ...initialFilters, view_name:"find", sharedId:wanted, reading:true, page_start:0 }, controller.signal).then(result => result.rows ?? result) : [];
              if (controller.signal.aborted) return;
              const complete = !live || session.catalog.checked && !session.catalog.preview && !checking || session.catalog.failed;
              setOpened(old => row ? { ...row, total:1 } : old?.id === wanted ? old : null);
              if (row || !complete) { if (shared) setSelected(shared); }
              else if (opened?.id !== wanted) {
                setSelected(id => id === wanted || id === selected ? null : id);
                if (shared && onWall) { leaveShared(); setNotice("That job has closed. Here is everything that’s open."); }
              }
            }
          }
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          stepping.current = 0;
          setError(e.message);
          setFiltering(false);
          setJobs([]);
          setExcluded([]);
        }
      }
    // The board waits for a pause in typing, so it changes once.
    }, onWall ? jobs && searching ? 130 : 0 : !live && (filters.search_text || filters.region) ? 180 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [view, filters, start, session, refresh, !!filters.sharedId && checking]);

  useLayoutEffect(() => {
    if (!selected || !job || sheet) return;
    const dismiss = event => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector('dialog[open], [aria-expanded=true]:not(.collapse-job,.listing,.tile,.over-link)')) backToList();
    };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [selected, sheet, job, filters.sharedId]);

  useLayoutEffect(() => {
    if (!selected || restore.current) return;
    if (!onWall && !keeping) window.scrollTo(0, 0);
    document.querySelector(".paper")?.focus({ preventScroll:true });
  }, [selected]);

  // The new detail mounts with its own scroll position. Keep the matching
  // row and keyboard focus in view, including when a step loads another page.
  useLayoutEffect(() => {
    if (job && jumpToRole.current === job.id) {
      jumpToRole.current = null;
      const paper = document.querySelector(".paper");
      paper?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    if (!job || !stepping.current) return;
    const step = stepping.current;
    stepping.current = 0;
    const buttons = document.querySelectorAll(".job-steps button");
    const button = buttons[step > 0 ? 1 : 0];
    (button?.disabled ? buttons[step > 0 ? 0 : 1] : button)?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [job]);

  // Only keep positions and search criteria between tabs. Always fetch fresh
  // results so closed jobs, bookmarks and application statuses stay current.
  useLayoutEffect(() => {
    if (!jobs || !restore.current) return;
    const position = restore.current;
    restore.current = null;
    const paper = document.querySelector(".paper");
    if (paper && job?.id === position.jobId) paper.scrollTop = position.paperTop;
    window.scrollTo(0, position.selected && (onWall || keeping || !selected) ? position.listTop : position.top);
  }, [jobs, selected, job]);

  function remember() {
    if (!selected) listPosition.current = window.scrollY;
    tabs.current[view] = restore.current ?? {
      filters, start, selected, jobId: job?.id, top: window.scrollY, listTop: listPosition.current,
      paperTop: document.querySelector(".paper")?.scrollTop ?? 0,
    };
    if (device && history.state?.place?.view === view) history.replaceState({ ...history.state, place:{ ...history.state.place, listTop:listPosition.current } }, "");
  }

  function visit(name) {
    if (name === "find" && view === "find" && filters.sharedId) return reset("find");
    if (name === view) {
      if (selected) return backToList();
      setNotice("");
      setError("");
      reload();
      return;
    }
    remember();
    const position = Object.hasOwn(deskPages, name) ? null : tabs.current[name];
    reset(name, position?.filters);
    if (!position) window.scrollTo(0, 0);
    if (position) {
      setStart(position.start);
      setSelected(position.selected);
      listPosition.current = position.listTop;
      restore.current = position;
    }
  }

  function changeList(offset) {
    setStart(offset);
    setSelected(null);
    setJobs(null);
    setError("");
    setNotice("");
    reload();
  }

  function filterBy(changes) {
    restore.current = null;
    stepping.current = 0;
    if (filters.sharedId) history.replaceState(null, "", "#find");
    // Back leads from a search to the page it was typed on, and from there to the front.
    else if (live && view === "find" && depth({ ...filters, ...changes }) > depth(filters)) {
      remember();
      history.pushState({ place:{ ...history.state?.place }, fromFront:true }, "");
    }
    // New words are looked for in the names of roles first.
    setFilters(current => ({ ...current, ...("search_text" in changes ? { wide:undefined } : {}), ...changes, sharedId:undefined }));
    setFiltering(true);
    setStart(0);
    setSelected(null);
    setError("");
    setNotice("");
  }

  // The logo and Jobs lead to every job, from the top.
  function goHome() {
    if (onWall && !selected && !leavesFront(filters)) {
      reload();
      return window.scrollTo({ top:0, behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
    remember();
    reset("find");
    window.scrollTo(0, 0);
  }

  // The page for looking around, with nothing on it chosen for anybody.
  function allJobs() {
    if (onWall && depth(filters) < 2) filterBy({ browse:true });
    else { remember(); reset("find", { ...initialFilters, browse:true }); }
    window.scrollTo(0, 0);
  }

  // A job's notes, stage and follow-up date live with it in My jobs.
  function openMine(id) {
    remember();
    reset("saved");
    listPosition.current = 0;
    setSelected(id);
    window.scrollTo(0, 0);
  }

  function selectJob(id, row = visible.find(item => item.id === id)) {
    if (!isOpen) {
      remember();
      if (device) history.pushState({ place:{ ...history.state?.place, selected:id }, step:true }, "");
    }
    setOpened(row ? { ...row, total:row.total ?? 1 } : null);
    setSelected(id);
    setNotice("");
    setError("");
    if (!onWall && !keeping) window.scrollTo(0, 0);
  }

  function compareResults(names = []) {
    if (!names.length) {
      if (!choices.length) return "Find at least two roles to compare.";
      setTarget(null);
    } else {
      // Prefer matching roles already on screen. A named comparison can
      // also reach the rest of the current board without a network search.
      const pool = [...visible, ...(overview?.roles || [])];
      const pair = [];
      for (const name of names) {
        const terms = name.trim().toLowerCase().split(/\s+/);
        const roles = new Map();
        for (const row of pool) {
          if (!row.is_open || roles.has(row.id)) continue;
          const label = (row.company + " " + row.title).toLowerCase();
          if (terms.every(term => label.includes(term))) roles.set(row.id, row);
        }
        if (!roles.size) return "No opening found for “" + name + "”. Try a company or role title.";
        pair.push([...roles.values()]);
      }
      if (pair[1].every(row => row.id === pair[0][0].id)) return "Choose two different openings.";
      setTarget({first:pair[0], second:pair[1]});
    }
    setSheet("compare");
  }

  function moveJob(step) {
    if (filtering) return;
    stepping.current = step;
    const adjacent = visible[visible.indexOf(job) + step];
    if (adjacent) selectJob(adjacent.id);
    else changeList(start + step * pageSize);
  }

  // Another opening replaces the one on screen, so Back still leads to the jobs.
  function openRole(row) {
    if (filters.sharedId) leaveShared();
    selectJob(row.id, row);
  }

  function leaveShared() {
    history.replaceState(history.state, "", "#find");
    setFilters(({ sharedId, ...rest }) => rest);
  }

  function backToList() {
    if (filters.sharedId && onWall) { leaveShared(); return showList(); }
    if (filters.sharedId) return reset("find");
    if (device && history.state?.step) history.back();
    else showList();
  }

  function showList() {
    const previous = document.querySelector(".current .listing");
    setSelected(null);
    // The board never moved, and gives its own tile the focus back.
    if (onWall || keeping) return;
    requestAnimationFrame(() => {
      window.scrollTo(0, listPosition.current);
      previous?.scrollIntoView({ block: "nearest" });
      previous?.focus({ preventScroll: true });
    });
  }

  function browse(event) {
    if (filtering || !event.target.matches(".listing") || event.altKey || event.ctrlKey || event.metaKey) return;
    const columns = getComputedStyle(event.currentTarget).gridTemplateColumns.split(" ").length;
    const step = {ArrowDown:columns, ArrowUp:-columns, ArrowRight:1, ArrowLeft:-1}[event.key];
    if (!step) return;
    event.preventDefault();
    const buttons = [...event.currentTarget.querySelectorAll(".listing")];
    const index = buttons.indexOf(event.target) + step;
    if (!buttons[index]) return;
    buttons[index].focus({ preventScroll: true });
    buttons[index].scrollIntoView({ block: "nearest" });

  }

  async function action(name, account = session, role = job) {
    if (!account && name !== "find") {
      setPending({ name, role });
      setSheet("signin");
      return;
    }
    if (live && (name === "match" || name === "evidence")) {
      if (name === "match") return overview?.personal ? openFromProfile("find") : selectResume();
      setTarget(null);
      return setSheet("profile");
    }
    if (name === "searches" || (name === "profile" && !device)) return setSheet(name);
    if (live && isContactView(name)) return visit(name);
    if (device && Object.hasOwn(deskPages, name)) {
      if (name === "pipeline") setPipelineFilter("");
      if (name === "documents") setDocumentJob(null);
      return visit(name);
    }
    if (name === "notes") {
      if (!role.saved) {
        try { await rpc(session, "save", { job_id: role.id, keep: true }); }
        catch (e) { return setError(e.message); }
      }
      return openMine(role.id);
    }
    if (name === "contact-for") {
      setTarget(role);
      return setSheet("hiringContact");
    }
    if (name === "track") {
      return startTracking(overview?.tracker.find(item => item.id === role.id) || { ...role, linked: true });
    }
    if (name === "write") {
      setDocumentJob(role.id);
      return visit("documents");
    }
    if (Object.hasOwn(views, name)) {
      return visit(name);
    }
    if (["apply", "withdraw", "post", "edit", "discard"].includes(name)) {
      // A new listing can arrive during sign-in. Keep consent bound to the
      // original role even if it leaves the visible page.
      setTarget(role);
      return setSheet(name);
    }
    if (name === "save" && device) return bookmark(role);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (name === "pin") {
        await rpc(account, "pin", { ...filters, keep: true });
        setNotice("Search saved.");
      } else if (name === "open") {
        await rpc(account, "open", { job_id: role.id, accepting: !role.is_open });
        setNotice(role.is_open ? "Job closed." : "Job reopened.");
      } else if (name === "save") {
        await rpc(account, "save", { job_id: role.id, keep: !role.saved });
        setNotice(role.saved ? "Removed from saved." : "Job saved.");
      }
      reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  // Answer the tap at once. The store and the ranking follow.
  async function bookmark(role, sure) {
    if (saving.current.has(role.id)) return;
    if (role.saved && !sure && (live ? leaves(role) : !role.is_open)) {
      setTarget(role);
      return setSheet("unsave");
    }
    const mark = saved => {
      const change = row => row.id === role.id ? { ...row, saved } : row;
      setJobs(rows => rows?.map(change));
      setOpened(row => row && change(row));
    };
    saving.current.add(role.id);
    setError("");
    if (keeping && selected) backToList();
    else mark(!role.saved);
    if (live && !role.saved) {
      hop();
      // What they keep includes the posting, for the day the employer takes it down.
      want(role);
    }
    try {
      if (live && role.saved) await rpc(session, "untrack", { id: role.id, title: role.title, company: role.company });
      else await rpc(session, "save", { job_id: role.id, keep: !role.saved });
      setNotice(live ? role.saved ? "Removed from My jobs." : "Saved to My jobs." : role.saved ? "Removed from saved." : "Job saved.");
      reload();
    } catch (e) {
      mark(role.saved);
      setError(e.message);
    } finally {
      saving.current.delete(role.id);
    }
  }

  // What would go with a job if it were removed. Nothing to lose means nothing to ask.
  function leaves(role) {
    const item = overview?.tracker.find(entry => entry.id === role.id);
    return [
      (item?.note || item?.deadline || item?.stage && item.stage !== "Interested") && "your notes and dates",
      [...overview?.documents.values() || []].some(draft => draft.id === role.id) && "the drafts you wrote for it",
      (!role.is_open || role.outside) && "the only copy of the job",
    ].filter(Boolean).join(", ").replace(/, ([^,]+)$/, " and $1");
  }

  // Stage, date and notes are kept as they are typed.
  async function keepProgress(item, changes) {
    if (live && item.linked) want(item);
    try {
      const { company, title, description, location, workplace, url } = item;
      await rpc(session, "track", { id: item.id, ...(item.linked && { job_id: item.id }), company, title, description, location, workplace, url, ...changes });
      reload();
      return true;
    } catch (e) { setError(e.message); }
  }

  // With our add-on, the form opens filled in, and the employer's own confirmation is what marks the job as applied.
  const confirmed = useRef();
  confirmed.current = async role => {
    const item = overview.tracker.find(entry => entry.id === role.id);
    if (item?.stage && item.stage !== "Interested") return true;
    return keepProgress({ ...role, linked:true }, { stage:"Applied", note:item?.note || "", deadline:item?.deadline || "" });
  };
  const known = live && !!overview;
  useEffect(() => {
    if (!known) return;
    let asking = false;
    const look = async () => {
      if (asking || document.visibilityState !== "visible") return;
      asking = true;
      await findAddon(overview.personal);
      const count = await recordConfirmed(role => confirmed.current(role)).catch(() => 0);
      asking = false;
      if (count) { hop(); setNotice("They confirmed it. It’s in My jobs, under Applied."); }
    };
    look();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => { document.removeEventListener("visibilitychange", look); window.removeEventListener("focus", look); };
  }, [known, overview?.personal]);

  // Asked once, when someone is back from the employer's page.
  function applied(role, event) {
    if (event && !event.metaKey && !event.ctrlKey && !event.shiftKey && live && canFill(role)) {
      event.preventDefault();
      setTarget(role);
      setSheet("fill");
      return;
    }
    const stage = overview?.tracker.find(item => item.id === role.id)?.stage;
    if (!stage || stage === "Interested") setApplying({ ...role });
  }
  async function answered(yes) {
    const role = applying, item = overview?.tracker.find(entry => entry.id === role.id);
    setApplying(null);
    if (!yes) return;
    hop();
    if (await keepProgress({ ...role, linked:true }, { stage:"Applied", note:item?.note || "", deadline:item?.deadline || "" })) setNotice("Good luck. It’s in My jobs, under Applied.");
  }

  function signedIn(account) {
    storeSession(account);
    setSession(account);
    setSheet(null);
    setPending(null);
    setNotice("");
    if (pending) action(pending.name, account, pending.role);
  }

  async function publish(fields) {
    const id = sheet === "edit" ? target.id : await rpc(session, "post", fields);
    if (sheet === "edit") {
      await rpc(session, "edit", { ...fields, job_id: id, expected_revision: target.revision });
      close();
      setNotice("Job updated.");
      reload();
      return;
    }
    reset("hiring");
    setSelected(id);
    setNotice(demo ? "Demo job published. Open Find jobs to apply." : "Job published.");
  }

  async function write(role, kind) {
    const waiting = live && role.is_open && !role.description && role.part !== undefined;
    if (waiting) setNotice("Getting the posting first…");
    role = await described(role);
    if (waiting) setNotice(role.description ? "" : "The posting didn’t load. This draft goes by what the list says they ask for.");
    if (live && !overview.personal && !overview.documents.has(role.id + ":" + kind)) {
      requestedDraft.current = { role, kind };
      setSheet("draftProfile");
      return;
    }
    setTarget({ role, kind });
    setSheet("writer");
  }

  async function importResume(file) {
    if (!file) return;
    // The browser's own storage can still be opening. The résumé waits for it, and the page says it is being read.
    if (!overview) { early.current = file; return setSheet("reading"); }
    reading.current = file;
    setTarget(null);
    setSheet("reading");
    if (live) prepareRanking(session.catalog);
    try {
      const result = await readFile(file);
      if (reading.current !== file) return;
      // Keep existing job preferences when a replacement file omits them.
      if (overview.personal) {
        for (const key of ["full_name", "goal", "region", "move", "workplace", "years", "portfolio", "priorities"]) {
          result[key] ||= overview.profile[key];
        }
      }
      setTarget({ ...result, revision: overview.revision });
      setSheet("profile");
    } catch (err) {
      if (reading.current !== file) return;
      setTarget(err.message);
      setSheet("readError");
    } finally {
      if (reading.current === file) reading.current = null;
    }
  }

  useEffect(() => {
    const file = early.current;
    if (!overview || !file) return;
    early.current = null;
    importResume(file);
  }, [overview]);

  async function saveProfile({ keepOriginal, ...fields }) {
    const data = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.trim()])), first = !overview?.personal;
    if (!data.full_name) throw new Error("Enter a name.");
    if (data.skills.split(",").length > skillLimit) throw new Error("Choose up to " + skillLimit + " skills.");
    if (data.priorities?.split(",").filter(s=>s.trim()).length > 5) throw new Error("Choose up to five priority phrases.");
    if (device) {
      const saved = await rpc(session, "setprofile", { fields: data, editing: overview.personal,
        original: target ? (keepOriginal ? target.original : null) : undefined,
        expectedRevision: target ? target.revision : editorRevision.current });
      // Browser permission is optional. A denial must not undo a committed save.
      navigator.storage?.persist?.().catch(() => {});
      const request = requestedDraft.current;
      close();
      if (request) {
        tabs.current = {};
        if (view === "documents") setDocumentJob(request.role.id);
        setTarget(request);
        setError("");
        setSheet("preparing");
        reload();
        return;
      }
      if (view === "documents" || staying) {
        tabs.current = {};
        reload();
        setNotice(live ? "Profile saved." : "Profile saved. New drafts will use your updated profile.");
        return;
      }
      if (onProfile) {
        tabs.current = {};
        if (locationView() !== "profile") {
          reload();
          return;
        }
        pendingOverview.current?.abort();
        setOverview(saved);
        setNotice("Profile saved in this browser.");
        return;
      }
      if (live) {
        tabs.current = {};
        setOverview(null);
        setJoined(true);
        if (first) setFresh({ profile:saved.profile, graph:profileGraph(saved.profile) });
        openFromProfile("find");
        if (!first) setNotice("Profile saved.");
        return;
      }
      setNotice("Profile saved in this browser.");
      reload();
      return;
    }
    await rpc(session, "setprofile", data);
    close();
    const match = Boolean(data.goal || data.region || data.workplace || data.skills);
    filterBy({ best_match: match, oldest_first: false });
    setNotice(match ? "Profile saved. Sorted by matching terms." : "Profile saved.");
  }

  function startTracking(item) {
    setTarget(item);
    setSheet("track");
  }

  async function saveTool(name, data) {
    const key = await rpc(session, name, { ...data, expectedRevision: editorRevision.current });
    if (name === "track" && view === "documents") setDocumentJob(key);
    close();
    if (live && name === "track" && !data.id) {
      openMine(key);
      return setNotice("Added to My jobs.");
    }
    reload();
    setNotice({ track: live ? "Details saved." : "Pipeline updated.", untrack: "Job removed.", document: "Document saved.", removeDocument: "Document deleted.",
      hiringContact: data.contact ? "Contact saved for this job." : "Contact removed." }[name]);
  }

  // Lines fixed on the profile itself. A quick second fix waits for the first, and starts from what it left.
  const newest = useRef(null), fixing = useRef(Promise.resolve());
  newest.current = overview;
  function fixProfile(fields) {
    // If the page goes away before they are kept, the words are here when it comes back.
    fields = { ...unkept(), ...fields };
    setAside(fields);
    const turn = fixing.current.then(async () => {
      const { profile, revision } = newest.current;
      const saved = await rpc(session, "setprofile", { fields:{ ...profile, ...fields }, editing:true, expectedRevision:revision });
      if (Object.entries(unkept() || {}).every(([key, value]) => fields[key] === value)) setAside(null);
      tabs.current = {};
      if (locationView() !== "profile") return reload();
      pendingOverview.current?.abort();
      newest.current = saved;
      setOverview(saved);
    });
    fixing.current = turn.catch(() => {});
    return turn;
  }

  function editProfile(field) {
    editorField.current = typeof field === "string" ? field : null;
    setTarget(null);
    setSheet("profile");
  }

  function openFromProfile(destination, id) {
    const drafts = destination === "drafts";
    reset(drafts ? "applications" : destination, { ...initialFilters,
      ...(drafts ? { stage_filter: "Draft" } : {}),
      ...(destination === "find" && !live ? { best_match: true } : {}),
    });
    if (id) {
      if (live) jumpToRole.current = id;
      const index = (overview.roles || market?.roles || []).findIndex(role => role.id === id);
      if (index >= pageSize) setStart(Math.floor(index / pageSize) * pageSize);
      setSelected(id);
    }
    window.scrollTo(0, 0);
  }

  async function eraseDevice() {
    await rpc(session, "erase", { expectedRevision: editorRevision.current });
    clearNotebook();
  }

  async function deleteProfile() {
    await rpc(session, "clearprofile", {});
    close();
    tabs.current = {};
    reset();
    setNotice("Profile deleted. Drafts and sent applications are unchanged.");
  }

  async function discardDraft() {
    await rpc(session, "discard", { job_id: target.id });
    close();
    setNotice("Draft discarded.");
    reload();
  }

  async function apply(fields, intent) {
    const draft = intent === "secondary";
    if (draft && !fields.full_name.trim() && !fields.message.trim()) throw new Error("Add a name or note before saving.");
    await rpc(session, draft ? "draft" : "apply", { ...fields, job_id: target.id, expected_revision: target.revision });
    close();
    if (!selected) listPosition.current = window.scrollY;
    setSelected(target.id);
    if (draft) setNotice("Draft saved. Find it in Applications under Drafts.");
    else if (view === "applications") {
      reset("applications");
      setSelected(target.id);
      setNotice(demo ? "Demo application saved." : "Application sent to " + target.company + ".");
      return;
    } else setNotice(demo ? "Demo application saved. Open Hiring to review it." : "Application sent to " + target.company + ".");
    reload();
  }

  async function withdraw() {
    await rpc(session, "withdraw", { job_id: target.id });
    close();
    setNotice("Application withdrawn.");
    reload();
  }

  function logout() {
    signOut(session).catch(() => setNotice("Signed out here. The server couldn’t confirm sign-out."));
    setSession(null);
    tabs.current = {};
    reset();
  }

  const filtered = narrowed(filters);
  function close() {
    requestedDraft.current = null;
    reading.current = early.current = null;
    editorField.current = null;
    setSheet(null);
    setPending(null);
    setTarget(null);
  }
  const checked = session?.catalog?.checked;
  const experience = overview?.personal ? String(overview.profile?.years ?? "").trim() : "";
  const years = experience && +experience >= 0 && +experience <= 80 ? +experience : undefined;
  function checkAgain() {
    setNotice(lookingWords);
    setFeedRevision(n => n + 1);
  }
  const credits = <footer className="board-links">
    <a href="/openings">All openings</a>
    <a href="/how-it-works/">How it works</a>
    <a href="/web-privacy/">Web privacy</a>
    <a href="/about/">About JustHireMe</a>
    <a href={repository} target="_blank" rel="noopener noreferrer">Open source on GitHub</a>
    <button className="plain" onClick={() => visit("contact")}><Icon name="mail" />Contact us</button>
    <Coffee />
    <span className="creator">Built by <a href="https://www.siddhvasudev.com/" rel="author noreferrer" target="_blank">Vasudev Siddh</a>
      <a href="https://x.com/vasu_devs" rel="noreferrer" target="_blank">@vasu_devs</a></span>
    </footer>;
  const omitted = excluded.reduce((sum, item) => sum + item.count, 0);
  const myScreen = () => <main className="page">
    {error && <p role="alert">{error}</p>}
    {!mine ? <div className="kept"><div className="kept-top"><h1>My jobs</h1></div><p role="status">Opening your jobs…</p></div> :
      <MyJobs rows={mine} job={isOpen ? job : null} choose={row => selectJob(row.id, row)} close={backToList} Mark={Mark} save={keepProgress} remove={bookmark} applied={applied}
        add={() => startTracking({})} find={() => visit("find")} history={() => visit("activity")}>{(role, progress) => openedJob({ id:role.id, job:role, openings:[role] }, progress)}</MyJobs>}
  </main>;
  // Until the jobs on the page have been compared with the profile, there is nothing to say about what fits.
  const near = compared && jobs.some(row => row.fit?.score >= 1);
  const counted = roles ? roles.length.toLocaleString() + (roles.length === 1 ? " job" : " jobs") : "";
  const narrow = roles && narrowed(answer.question), words = answer?.question.search_text?.trim();
  const { fixed, elsewhere, only, silent, near:country, years:yearLimit, remoteFrom, checkPosting } = answer?.sense || {}, named = fixed || words;
  const loaded = roles && (roles.length > 0 || checked), noRows = best && !enoughFor(best, goal);
  useEffect(() => { if (fresh && (leavesFront(filters) || noRows)) setFresh(null); }, [fresh, filters, noRows]);
  useEffect(() => { if (aiming && (leavesFront(filters) || best && enoughFor(best, goal) || noRows && goal === aiming)) setAiming(""); }, [aiming, filters, best, noRows, goal]);
  // Jobs can still turn up while someone is answering. They wait for the answer.
  const typing = !goal && !!best && document.activeElement?.name === "goal" && !!document.activeElement.closest(".welcome");
  // What stands over the jobs: the sheet that asks for a résumé, reads it, or asks what work they want.
  const welcome = !front || !loaded && session.catalog.failed ? "" : fresh ? "read" : overview ? !personal ? "ask" : aiming || noRows || typing ? "goal" : "" : since || joined ? "" : "ask";
  const yours = !fresh && welcome !== "goal" && best && enoughFor(best, goal) ? best : null;
  // The jobs under a résumé that is being read stay where they are.
  const steady = useRef(roles);
  if (!fresh || !steady.current) steady.current = roles;
  const everyone = steady.current, everyRow = useMemo(() => !yours && (front || browsing) && everyone ? topicRows(everyone, countryHere()) : [], [front, browsing, everyone, !yours]);
  // Their own jobs are on the way. If that takes long, everyone's jobs don't wait for them.
  const awaiting = !!(front && loaded && personal && !yours && !welcome), [late, setLate] = useState(false);
  useEffect(() => {
    if (!awaiting) return setLate(false);
    const timer = setTimeout(() => setLate(true), 6000);
    return () => clearTimeout(timer);
  }, [awaiting]);
  // Their own page has nothing on it to browse with.
  const own = front && (overview ? personal && !!(yours || awaiting && !late || welcome === "read") : joined);
  async function aim(work) {
    setAiming(work);
    try {
      await rpc(session, "setprofile", { fields:{ ...overview.profile, goal:work }, editing:true, expectedRevision:overview.revision });
      reload();
    } catch (e) { setAiming(""); setError(e.message); }
  }
  async function pass(role) {
    setOverview(current => ({ ...current, passed:role ? new Set([...current.passed || [], role.id]) : undefined }));
    try { await rpc(session, "pass", { role:role?.id }); reload(); }
    catch (e) { setError(e.message); reload(); }
  }
  const seeAll = row => { filterBy(row.filters); window.scrollTo(0, 0); };
  const back = () => history.state?.fromFront ? history.back() : goHome();
  const heading = browsing ? "All jobs" : front ? welcome === "read" ? "Reading " + counted + " for you." : welcome ? "Everyone’s jobs" : yours ? overview.profile.full_name.split(" ")[0] + ", here’s who wants what you’ve done." : personal || joined ? "Finding your closest matches." : "" :
    question.every && !personal ? "Everyone’s jobs" : narrow ? only === true ? "Nothing called “" + named + "” today." : elsewhere ? "No " + elsewhere.words + " jobs in " + elsewhere.place + " today." :
    (roles.length ? counted : "No jobs") + (named ? " for “" + named + "”" : "") : overview === null ? joined ? "Finding your closest matches." : since ? "" : "Job hunting is hard enough." :
    !personal ? "Job hunting is hard enough." : near ? "Closest to you first." : !compared ? "Finding your closest matches." : goal ? "Nothing close to " + goal + " today." : "Nothing close today.";
  const explained = narrow && [yearLimit !== undefined && experienceLimitText(yearLimit), remoteFrom && "Remote from " + remoteFrom + ".",
    checkPosting && "Check the posting to confirm the work conditions you asked about.",
    ...[fixed && "We read “" + words + "” as “" + fixed + "”.", only === "pay" ? "None of these say what they pay." : only === "years" ? "None of these say how much experience they want." : only && (roles.length === 1 ? "This job only mentions it." : "These " + counted + " only mention it."),
      silent === "pay" && "Most employers don’t say what they pay.", country && only !== true && "The ones you can take from " + inWords(country) + " come first."].filter(Boolean).slice(0, 2)].filter(Boolean).join(" ");
  const subheading = front || browsing ? "" : explained ? explained : narrow && !roles.length ? "" : overview === null && since && !joined ? "" : personal || overview === null && joined ? !compared ? "Reading every job on this " + machine + "." : near ? "The more colour, the better it fits. Matching runs on this " + machine + "." : "New jobs arrive every day. Here is everything that’s open." :
    (roles && !narrow ? counted + ", straight" : "Straight") + " from the companies’ own sites. " + (country && !narrow ? "The ones you can take from " + inWords(country) + " come first." : "It’s free for you.");
  // "No jobs" only counts once it is said about the list that is here, not about the moment before it came.
  const arrived = roles?.length || jobs && (checked && (answeredFrom.current === checked || error) || session.catalog.failed);
  const others = mentioned > 0 && <button className={"pill " + (roles?.length ? "soft" : "black")} onClick={() => filterBy({ wide:true })}>Show {mentioned.toLocaleString()} {roles?.length ? "more " : ""}{silent === "pay" ? "that don’t say what they pay" : silent === "years" ? "that don’t say how much experience they want" : roles?.length ? "that only mention it" : mentioned === 1 ? "that mentions it" : "that mention it"}</button>;
  const roleMenu = <ActionList label="More job actions" compact>
    {!keeping && <button className="plain" onClick={() => action("notes")}><Icon name="edit" />Notes and follow-up</button>}
    {job?.outside && <button className="plain" onClick={() => action("track")}><Icon name="edit" />Edit details</button>}
    {choices.length > 0 && <button className="plain" onClick={() => setSheet("compare")}><Icon name="compare" />Compare</button>}
    <button className="plain" onClick={() => action("contact-for")}><Icon name="mail" />Hiring contact</button>
    {personal && <button className="plain" onClick={() => editProfile("goal")}><Icon name="tools" />Adjust my match</button>}
    {job?.is_open && !job.stale && !job.outside && <CopyLink job={job} tell={setNotice} />}
  </ActionList>;
  const openedJob = (role, progress, pass) => <Opened key={role.id} role={role} job={job} progress={progress} pass={pass} board={overview} Mark={Mark} busy={busy} close={backToList} choose={openRole} save={bookmark} applied={applied} write={write} more={roleMenu}
    addResume={() => action("match")} allFrom={!keeping && filters.employer !== job.company && (company => filterBy({ ...initialFilters, employer:company }))} waiting={!session.catalog.stuck} absent={live && isOpen && !job.description && absent(session.catalog, job)} />;
  const findScreen = () => <main className="find" aria-busy={filtering || undefined}>
    {welcome && <Welcome key="welcome" state={welcome} graph={fresh?.graph} profile={welcome === "goal" ? overview.profile : fresh?.profile} words={shown} busy={!!aiming} roles={everyone} Mark={Mark} choose={openRole}
      upload={() => action("match")} take={importResume} type={() => { setTarget(null); setSheet("profile"); }} aim={aim} opened={from => { unfolding.current = from; setFresh(null); }} />}
    {welcome === "ask" && <SponsorStrip ask={() => action("sponsor")} />}
    <Seek title={heading || "\u00a0"} second={!!welcome && welcome !== "read"}>
      {!own && <Search filters={filters} change={filterBy} find questions tell={setNotice} compare={compareResults} filtered={filtered} action={action} busy={busy}
        loading={filtering || !jobs} pool={session.catalog.jobs} defaultYears={years} enter={() => { setEntered(true); if (checked && !session.catalog.preview) prepareSearch(session.catalog.jobs); }} count={counted}>
        {overview && !personal && !front && <button className="pill black add-resume" onClick={() => action("match")}><span>Add <i>your </i>résumé</span></button>}
      </Search>}
    </Seek>
    {subheading && <p className="sub">{subheading}</p>}
    <div className="narrowed">
      {question.every && <button className="plain back" onClick={back}><Icon name="previous" />Back</button>}
      <ActiveFilters filters={filters} change={filterBy} />
      {filters.guide && jobs && omitted > 0 && <details className="left-out">
        <summary>Why {omitted.toLocaleString()} {omitted === 1 ? "was" : "were"} left out</summary>
        <div>{excluded.map(item => <p key={item.reason}><b>{item.count.toLocaleString()}</b> {item.reason}{item.proof && <small>{item.example}: {item.proof}</small>}</p>)}</div>
      </details>}
      {checked && <CatalogInfo since={since} catalog={session.catalog} filters={filters} change={filterBy} />}
      {!filtered && <FollowUp tracker={overview?.tracker} track={item => openMine(item.id)} />}
      {session.catalog.failed && <span role="alert">Couldn’t reach the employers’ sites.{checked && " This is a saved copy, so some jobs may have closed."}</span>}
    </div>
    {error && <p role="alert">{error}</p>}
    {!arrived || awaiting && !late ? front || browsing ? <BlankRows /> : <Blank /> : !roles?.length ? <div className="empty">
        <p>{error || session.catalog.failed && !checked ? "Your saved jobs and your profile are still here." : elsewhere ? "Other places do have them." : filtered ? "Try fewer words, or take off a filter." : views.find[1]}</p>
        {error ? <button className="pill black" onClick={() => changeList(0)}>Try again</button> : session.catalog.failed && !checked ? <button className="pill black" onClick={checkAgain}>Try again</button> :
          elsewhere ? <button className="pill black" onClick={() => filterBy({ search_text:elsewhere.words })}>Show {elsewhere.count.toLocaleString()} in other places</button> :
          others || filtered && <button className="pill black" onClick={() => filterBy({ ...initialFilters, adjacent:undefined, employer:undefined, since:undefined, guide:undefined, every:true })}>Show every job</button>}
      </div> :
      front || browsing ? <Front key={browsing ? "all" : "own"} best={yours} home={found} everyone={everyRow} total={roles.length} passed={overview?.passed} profile={overview?.profile} tracker={overview?.tracker} waiting={!session.catalog.stuck} need={want} Mark={Mark}
        open={isOpen ? job : null} choose={openRole} close={backToList} save={bookmark} applied={applied} pass={pass} all={seeAll} every={() => { filterBy({ every:true }); window.scrollTo(0, 0); }} arrival={unfolding}>{openedJob}</Front> :
      <Board rows={roles} asked={answer.asked} fits={near} profile={overview?.profile} tracker={overview?.tracker} waiting={!session.catalog.stuck} need={want} Mark={Mark} open={isOpen ? job : null} choose={openRole} close={backToList} save={bookmark} applied={applied}>
        {openedJob}
      </Board>}
    <div className="after">
      {roles?.length > 0 && others}
      {session.catalog.partial && <span>Some employers’ sites didn’t answer today.</span>}
    </div>
    {welcome !== "ask" && <SponsorStrip quiet ask={() => action("sponsor")} />}
    {credits}
  </main>;
  return <PayContext.Provider value={pay}><WritingSession.Provider value={{config:writingKey,change:setWritingKey}}>
    <Navigation {...{ view, session, busy, action }} open={setSheet} board={overview} home={goHome} mine={personal || overview === null && joined} browsing={leavesFront(filters)} browse={allJobs} refresh={live && onWall && !checking && checkAgain} />
    {device && <input hidden type="file" ref={fileInput} accept=".pdf,.docx,.txt,.json" onChange={event => {
      importResume(event.target.files[0]);
      event.target.value = "";
    }} />}
    {sheet === "draftProfile" && <Sheet title={"Create your " + requestedDraft.current.kind} close={close}>
      <strong>{requestedDraft.current.role.title} · {requestedDraft.current.role.company}</strong>
      <p>Add your résumé once. We’ll use your experience to draft this application and keep your profile in this browser.</p>
      <button type="button" className="primary" onClick={selectResume}>Upload résumé</button>
      <button type="button" onClick={() => { setTarget(null); setSheet("profile"); }}>Enter details by hand</button>
    </Sheet>}
    {sheet === "preparing" && <Sheet title={"Preparing your " + target.kind} close={close}>
      {error ? <p role="alert">{error}</p> : <p role="status">Matching your experience to {target.role.title} at {target.role.company}…</p>}
    </Sheet>}
    {sheet === "reading" && <Sheet title="Reading your résumé…" close={close}>
      <p role="status">Your file stays in this browser.</p>
    </Sheet>}
    {sheet === "readError" && <Sheet title="Try another résumé" close={close}>
      <p role="alert">{target}</p>
      <button type="button" className="primary" onClick={selectResume}>Choose another file</button>
      <button type="button" onClick={() => { setTarget(null); setSheet("profile"); }}>Type it in instead</button>
    </Sheet>}
    {overview?.unavailable && <p className="wrap" role="alert">Browser storage is unavailable. You can browse jobs, but changes won’t be saved.</p>}
    {contact ? <Contact key={view} sponsor={view === "sponsor"} jobs={session.catalog.jobs} back={() => visit("find")} /> : keeping ? myScreen() : device && Object.hasOwn(deskPages, view) ? overview ?
        <DeskView view={view} board={overview} catalog={storedRevision && session.catalog.revision === storedRevision ?
          {...session.catalog, cached:true} : session.catalog} notice={error} upload={selectResume} market={market} edit={editProfile} fix={fixProfile} leave={visit}
        erase={() => setSheet("erase")} help={() => setSheet("demo")} go={openFromProfile} searches={() => setSheet("searches")}
        Mark={Mark} track={startTracking} dropResume={importResume} need={want}
        filter={pipelineFilter} setFilter={setPipelineFilter}
        write={write} initial={documentJob} prepare={role => action("write", session, role)}
        choose={setDocumentJob} hiring={role=>{ setTarget(role); setSheet("hiringContact"); }}
        remove={doc => { setTarget(doc); setSheet("removeDocument"); }} /> :
      <main className="empty">{error ? <><p role="alert">{error}</p><button onClick={() => reset(view)}>Try again</button></> :
        <p>Opening notebook…</p>}</main> :
    onWall ? findScreen() : <main className="wrap">
      <div className="heading">
        {view === "find" ? (
          <StreetHeading>{filters.work_filter ? filters.work_filter + " jobs" : "Who’s hiring?"}</StreetHeading>
        ) : <div className="row chapter">
          <h1>{views[view][0]}</h1>
          {view === "applications" && <StageFilter candidate value={filters.stage_filter || ""}
            change={stage_filter => filterBy({ stage_filter })} />}
          {view === "hiring" && <button className="primary" onClick={() => action("post")}>＋ Post a job</button>}
        </div>}
        <Search filters={filters} change={filterBy} find={view === "find"} compare={compareResults} defaultYears={years}
          filtered={filtered} action={action} busy={busy} loading={filtering || !jobs}
          pool={view === "find" && demo ? sampleJobs : undefined} />
      </div>
      {job && error && <p role="alert">{error}</p>}
      {!jobs ? <p className="empty">Loading jobs…</p> : !job ?
        <div className="empty">
          {error ? <><p role="alert">{error}</p><button onClick={() => changeList(start)}>Try again</button></> :
            view === "applications" && filters.stage_filter && !filtered ?
              <p>{filters.stage_filter === "Draft" ? "No drafts yet. Choose Save draft when applying to a job." : "No applications at this stage."}</p> :
            filtered ? <><p>No roles match your search.</p><button onClick={() => reset(view)}>Clear filters</button></> :
              <p>{views[view][1]}</p>}
        </div> :
        <div className={"spread" + (isOpen ? " reading" : "")} aria-busy={filtering}>
          <section className="list" aria-label={views[view][0]} onKeyDown={browse}>
            <div className="row list-top">
              <div className="result-count"><h2 aria-live="polite">{total.toLocaleString()} {total === 1 ? "role" : "roles"}{view === "find" && " found"}</h2>
              </div>
              <Picker label="Sort jobs" value={filters.best_match ? "match" : filters.oldest_first ? "old" : "new"}
                onChange={order => filterBy({ oldest_first: order === "old", best_match: order === "match" })}
                options={[["new", "Newest first"], ["old", "Oldest first"],
                  ...(view === "find" && session ? [["match", "Best match"]] : [])]} />
            </div>
            {filters.best_match && !job.matches && !filters.search_text.trim() && <p className="match-reasons">Add preferences in My profile to rank these jobs.</p>}
            {visible.map(item => <Listing key={item.id} item={item} current={selected === item.id}
              view={view} select={() => selectJob(item.id)} busy={busy} save={() => action("save", session, item)} />)}
            <Pages start={start} change={changeList} more={jobs.length > pageSize} />
          </section>
          {isOpen && <Detail key={job.id} {...{ job, session, view, action, busy, write }} board={overview} back={backToList}
            position={visible.includes(job) ? start + visible.indexOf(job) + 1 : 1} move={moveJob}
            compare={view !== "hiring" && choices.length > 0 ? () => setSheet("compare") : null} />}
        </div>}
    </main>}
    {sheet === "compare" && (target || job && choices.length > 0) &&
      <Compare live={live} job={target?.first?.[0] ?? job} alternatives={target?.first} choices={target?.second ?? choices} close={close}
        select={id => selectJob(id, visible.find(row => row.id === id) || overview?.roles.find(row => row.id === id))} />}
    {sheet === "searches" && session &&
      <SavedSearches session={session} refresh={refresh} changed={reload} close={close} run={criteria => reset("find", criteria)} />}
    {sheet === "signin" && <SignIn close={close} signedIn={signedIn} />}
    {sheet === "erase" && <Sheet title="Delete local data?" close={close} action="Delete from this browser" submit={eraseDevice}>
      <p>This permanently removes your profile, original résumé, tracker, documents, history, saved jobs, searches, drafts, applications and demo listings from this browser.</p>
    </Sheet>}
    {sheet === "demo" && device && <FeatureGuide live={live} close={close} />}
    {sheet === "track" && <TrackEditor live={live} item={target} close={close}
      save={fields => saveTool("track", { ...fields, id: target.id, job_id: target.linked ? target.id : undefined })}
      remove={() => saveTool("untrack", { id: target.id, title: target.title, company: target.company })} />}
    {sheet === "writer" && <Writer {...target} board={overview} close={close} remove={() => { setTarget({ ...target.role, kind:target.kind }); setSheet("removeDocument"); }}
      save={fields => saveTool("document", { ...fields, job_id: target.role.id, kind: target.kind })} />}
    {sheet === "fill" && <ApplySheet job={target} board={overview} close={close} myself={() => { close(); applied(target); }} />}
    {sheet === "hiringContact" && <HiringEditor role={target} saved={overview.contacts.get(target.id)} close={close}
      save={contact=>saveTool("hiringContact", {job_id:target.id, contact})} />}
    {sheet === "removeDocument" && <Sheet title="Delete document?" close={close} action="Confirm deletion"
      submit={() => saveTool("removeDocument", { job_id: target.id, kind: target.kind })}>
      <p>This removes your saved {target.kind.toLowerCase()} for {target.title} at {target.company}.</p>
    </Sheet>}
    {sheet === "demo" && !device && <Sheet title="Try both sides" close={close} submit={() => location.reload()} action="Reset demo">
      <p>Apply to a sample job, then open Hiring to review the application. Change its status and check Applications to see the update.</p>
      <p>Sample applications stay on this page. Reloading clears your demo activity.</p>
    </Sheet>}
    {sheet === "account" && session && <Sheet title="Account" close={close} submit={logout} action="Sign out">
      <p>Signed in as <strong>{session.email}</strong></p>
    </Sheet>}
    {sheet === "deleteProfile" && <Sheet title="Delete profile?" close={close} action="Confirm deletion" submit={deleteProfile}>
      <p>This removes your saved profile and matching preferences. Drafts and applications keep their own copies.</p>
    </Sheet>}
    {sheet === "unsave" && <Sheet title={live ? "Remove from My jobs?" : "Remove this saved job?"} close={close} action="Remove" submit={async () => { close(); await bookmark(target, true); }}>
      <p>{live ? "This also deletes " + leaves(target) + "." : target.title + " at " + target.company + " is no longer on the board, so you can’t find it again here."}</p>
    </Sheet>}
    {sheet === "discard" && <Sheet title="Discard draft?" close={close} action="Confirm discard" submit={discardDraft}>
      <p>Your unsent note for {target.title} at {target.company} will be deleted.</p>
    </Sheet>}
    {(sheet === "post" || sheet === "edit") && <PostRole job={sheet === "edit" ? target : null} demo={demo} device={device} close={close} submit={publish} />}
    {sheet === "withdraw" && <Sheet title="Withdraw application?" close={close} submit={withdraw} action="Confirm withdrawal">
      <p>This deletes your application for {target.title} at {target.company} from both notebooks. The poster may have already read or copied it.</p>
    </Sheet>}
    {sheet === "profile" && device && overview &&
      <ProfileEditor session={session} fromProfile={view === "profile" || view === "documents" || staying || !!requestedDraft.current} wantsOnly={editorField.current === "goal"}
        imported={Boolean(target)} replacing={overview.personal} profile={target || (overview.personal ? overview.profile : null)} close={close} submit={saveProfile} />}
    {((sheet === "profile" && !device) || sheet === "apply") && session &&
      <CandidateSheet session={session} job={sheet === "apply" ? target : null}
        remove={() => setSheet("deleteProfile")} close={close} submit={sheet === "apply" ? apply : saveProfile} />}
    <DidYouSend job={applying} answer={answered} />
    <Toast notice={notice} />
  </WritingSession.Provider></PayContext.Provider>;
}

createRoot(document.getElementById("root")).render(configured || demo ? <Notebook /> :
  <main className="wrap beta"><a className="brand" href="/"><img src="/justhireme.svg" alt="JustHireMe" /></a>
    <StreetHeading>Job board</StreetHeading><div className="empty"><p>The web beta isn’t open here yet.</p>
      <a href="?demo=1">Try the demo</a> · <a href="/#cloud">Join the waitlist</a></div></main>);
