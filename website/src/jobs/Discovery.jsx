import { CompanyFilter } from "./Hiring.jsx";
import { PayFact } from "./Pay.jsx";
import { Picker } from "./Picker.jsx";
import React, { useEffect, useRef, useState } from "react";
import { rpc } from "./api.js";
import { experienceOf, parseQuestion, questionText } from "./questions.js";
import { commitments, Sheet, workplaces } from "./Forms.jsx";
import { categories, facetOptions, jobCategory, jobLevel, levels } from "./facets.js";
import wideStreet from "./street.webp";
import smallStreet from "./street-small.webp";

import { Icon } from "./Icon.jsx";
export { Icon };

// A phone shows the whole drawing across a much narrower page.
const small = matchMedia("(max-width:760px)").matches;
const street = small ? smallStreet : wideStreet;

export function StreetHeading({ children }) {
  return <div className="street">
    {children && <h1>{children}</h1>}
    <svg className="city" viewBox="0 0 3600 640" aria-hidden="true">
      <defs>
        <image id="shops" href={street} width="2172" height="724" />
      </defs>
      {/* On wide screens the two ends frame the sign. On phones use the
          complete drawing below it, including the greenhouse in the middle. */}
      <g className="shopfronts">
        <use href="#shops" x="-1084" />
        <use href="#shops" x="2512" />
      </g>
      <use className="whole-street" href="#shops" x="714" />
    </svg>
  </div>;
}

export const initialFilters = {
  search_text: "", region: "", work_filter: "", job_type: "", posted_days: 0, with_pay: false, oldest_first: false,
  category: "", level: "",
};
const recency = { 1: "Past 24 hours", 7: "Past week", 30: "Past month" };

const shortcuts = [
  ["posted_days", 1, "Past 24h", "time"],
  ["work_filter", "Remote", "Remote", "laptop"],
  ["job_type", "Full-time", "Full-time", "hiring"],
  ["with_pay", true, "Pay listed", "pay"],
];

function FieldArt({ name }) {
  return <svg className="field-art" aria-hidden="true" viewBox="0 0 36 36" fill="none"
    stroke="#1e2635" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
    {name === "search_text" && <>
      <path fill="#ed7038" d="m20 22 3-3 10 10q2 2 0 4t-4 0z" />
      <path d="m23 25 3-3m-1 5 3-3" />
      <circle cx="14.5" cy="14.5" r="11.5" fill="#daeefa" />
      <circle cx="14.5" cy="14.5" r="8.5" fill="#edf7ff" />
      <path d="M9 15q0-4 4-5" stroke="#59739a" strokeWidth="2" />
    </>}
    {name === "region" && <>
      <path fill="#daeefa" d="m3 19 9-3 11 3 9-3 2 14-10 3-12-3-10 3z" />
      <path fill="#c1d4ef" d="m12 16-9 3-1 14 10-3zm11 3 1 14 10-3-2-14z" />
      <path d="m4 26 8-3 11 4 9-4" stroke="#ffffff" strokeWidth="2" />
      <path fill="#fa7641" d="M18 2a8.5 8.5 0 0 0-8.5 8.5C9.5 16 18 24 18 24s8.5-8 8.5-13.5A8.5 8.5 0 0 0 18 2Z" />
      <circle cx="18" cy="10.5" r="3.3" fill="#ffffff" />
    </>}
    {name === "workplace" && <>
      <path fill="#daeefa" d="M5 12h26v20H5z" />
      <path fill="#c1d4ef" d="M9 19h9v8H9zm13 0h6v13h-6z" />
      <path d="M3 32h30M8 27h11" />
      <path fill="#ffffff" d="m3 12 4-8h22l4 8v1a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0Z" />
      <path fill="#ff844a" d="M3 12h6l2.5-8H7zm12 0h6l-1-8h-4zm12 0h6l-4-8h-4.5z" />
    </>}
  </svg>;
}

const searchKey = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K";

function SearchField({ name, label, placeholder, value, change }) {
  const input = useRef(null);
  const keyword = name === "search_text";
  return <div className="search-field">
    <label>
      <FieldArt name={name} />
      <input ref={input} autoComplete="off" spellCheck={false} aria-label={label} type="search" enterKeyHint="search" placeholder={placeholder}
        aria-keyshortcuts={keyword ? "Control+k Meta+k" : undefined}
        value={value} maxLength={120} onChange={e => change({ [name]: e.target.value })} />
    </label>
    {value ? <button className="plain erase" aria-label={keyword ? "Clear keywords" : "Clear location"}
      onClick={() => { change({ [name]: "" }); input.current.focus(); }}>
      <Icon name="clear" />
    </button> : keyword && <kbd aria-hidden="true">{searchKey}</kbd>}
  </div>;
}

const label = (list, key) => list.find(([value]) => value === key)?.[1];

// Everything narrowing the list right now, apart from the words typed.
export function ActiveFilters({ filters, change }) {
  const named = {
    region: filters.region.trim(), work_filter: filters.work_filter, category: label(categories, filters.category), level: label(levels, filters.level),
    employer: filters.employer, job_type: filters.job_type, posted_days: recency[filters.posted_days], with_pay: filters.with_pay && "Pay listed",
    adjacent: filters.adjacent && "Beyond my title", ...guideNames(filters.guide),
  };
  const keys = Object.keys(named).filter(key => named[key]);
  const without = key => key === "from" ? { guide:filters.guide.years === null ? undefined : { place:"", years:filters.guide.years } } :
    key === "years" ? { guide:filters.guide.place ? { ...filters.guide, years:null } : undefined } : { [key]: initialFilters[key] ?? "" };
  return <>{keys.map(key => <button key={key} aria-label={"Remove filter: " + named[key]} onClick={() => change(without(key))}>
    {named[key]}<Icon name="clear" /></button>)}
    {keys.length > 1 && <button className="plain" onClick={() => change({ ...initialFilters, search_text: filters.search_text, adjacent: false, employer: "", guide: undefined })}>Clear all</button>}</>;
}

// A question about where you can work from, or how long you've worked, is a filter like the others.
function guideNames(guide) {
  if (!guide) return {};
  const { place, years, any } = guide;
  return { from:place && (any ? place : place === "Anywhere" ? "Remote" : "Remote from " + place),
    years:years !== null && years + (years === 1 ? " year" : " years") + " of experience" };
}

function readFilters({ region, work_filter, years }) {
  const place = region.trim(), worked = years.trim() === "" ? null : Math.max(0, Math.min(80, Number(years)));
  // Remote and a place means remote work you can do from there.
  const from = place && work_filter === "Remote" && place;
  return from ? { region:"", work_filter:"", guide:{ place:from, years:worked } } :
    { region:place, work_filter, guide:worked === null ? undefined : { place:"", years:worked } };
}

export function Search({ filters, change, find, filtered, action, busy, loading, questions, tell, compare, defaultYears, pool = [], count, enter, children }) {
  // The live board asks one question. Place and workplace are among the filters.
  const line = count !== undefined;
  const [editing, setEditing] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const bar = useRef(null);
  useEffect(() => {
    function focusSearch(event) {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "k" ||
        document.querySelector("dialog[open]") || !bar.current.getClientRects().length) return;
      event.preventDefault();
      const input = bar.current.querySelector("input");
      input.focus();
      input.select();
    }
    document.addEventListener("keydown", focusSearch);
    return () => document.removeEventListener("keydown", focusSearch);
  }, []);

  // Wait for the latest query before moving focus. Typing again or leaving
  // the field cancels the jump, even if an earlier request is still in flight.
  useEffect(() => {
    if (!submitted || loading) return;
    setSubmitted(false);
    if (!bar.current.contains(document.activeElement)) return;
    const target = document.querySelector("main :is(.listing, .job-top, .empty button)");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }, [submitted, loading]);
  const extra = {
    ...(line ? { region: filters.region.trim(), work_filter: filters.work_filter } : {}),
    category: label(categories, filters.category),
    level: label(levels, filters.level),
    employer: filters.employer,
    job_type: filters.job_type,
    posted_days: recency[filters.posted_days],
    with_pay: filters.with_pay && "Pay listed",
    ...(line ? guideNames(filters.guide) : {}),
  };
  const active = Object.keys(extra).filter(key => extra[key]);
  // Chips for sheet-only filters; the quick filters already show the rest.
  const chips = ["category", "level", "employer"].filter(key => extra[key]);
  const options = React.useMemo(() => {
    if (!editing) return null;
    const companies = new Map();
    for (const { company } of pool) companies.set(company, (companies.get(company) || 0) + 1);
    return {
      categories: facetOptions(pool, jobCategory, categories),
      levels: facetOptions(pool, jobLevel, levels),
      companies,
    };
  }, [editing, pool]);
  function ask(next) {
    // A new question replaces the prior filters so hidden criteria cannot
    // silently narrow the answer. Retain the board's sort preference.
    change({...initialFilters, oldest_first:filters.oldest_first, adjacent:false, employer:"", since:"", guide:undefined, ...next});
  }

  return <>
    <div className={line ? "asking" : "searchbar"} role="search" ref={bar} onInput={() => setSubmitted(false)}
      onBlur={() => setSubmitted(false)} onKeyDown={event => {
        if (event.key === "Enter" && event.target.type === "search" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          // Ordinary search already answers the words as typed. Keep them and any active filters on Enter.
          if (questions && event.target.getAttribute("aria-label") === "Search jobs" &&
              (/^(?:compare|which|what|where|how|can|could|do|does|are|is)\b/i.test(filters.search_text.trim()) || /\b(?:vs\.?|versus|side by side)\b/i.test(filters.search_text))) {
            const parsed = parseQuestion(filters.search_text, defaultYears);
            if (parsed && !parsed.compare) return ask(parsed);
            if (parsed?.compare) {
              const problem = compare(parsed.compare);
              return problem && tell(problem);
            }
          }
          setSubmitted(true);
        }
      }}>
      {line ? <>
        <Icon name="find" />
        <input type="search" aria-label="Search jobs" aria-keyshortcuts="Control+k Meta+k" autoComplete="off" spellCheck={false} enterKeyHint="search" maxLength={120}
          placeholder={small ? "Job or city" : "Try remote, London or marketing"} value={filters.search_text} onFocus={enter} onChange={e => change({ search_text: e.target.value })} />
        {filters.search_text && <button className="plain erase" aria-label="Clear keywords" onClick={() => { change({ search_text: "" }); bar.current.querySelector("input").focus(); }}><Icon name="clear" /></button>}
        <output aria-live="polite">{count}</output>
      </> : <>
      <SearchField name="search_text" label="Search jobs" placeholder="Role, skill or company"
        value={filters.search_text} change={change} />
      <SearchField name="region" label="Location" placeholder="City or region" value={filters.region} change={change} />
      <label className="search-field workplace">
        <FieldArt name="workplace" />
        <Picker label="Workplace" value={filters.work_filter} onChange={work_filter => change({ work_filter })}
          options={[["", "All workplaces"], ...workplaces]} />
      </label>
      </>}
      <button className={line ? "pill white refine" : "primary filter-button"} aria-haspopup="dialog" aria-label={active.length ? "Filters (" + active.length + ")" : "Filters"}
        onClick={() => setEditing(true)}>
        <Icon name="filters" /><span>Filters</span>{active.length > 0 && <b>{active.length}</b>}
      </button>
      {children}
    </div>
    {line ? null : find ? <div className="search-tools">
      <div className="quick-filters" role="group" aria-label="Quick filters">
        {shortcuts.map(([key, value, label, icon]) => {
          const selected = Boolean(filters[key]);
          const text = selected && filters[key] !== value ? extra[key] || filters[key] : label;
          return <button key={key} aria-pressed={selected}
            onClick={() => change({ [key]: selected ? initialFilters[key] : value })}>
            <Icon name={selected ? "clear" : icon} />{text}
          </button>;
        })}
        {chips.map(key => <button key={key} aria-pressed="true" aria-label={"Remove filter: " + extra[key]}
          onClick={() => change({ [key]: "" })}><Icon name="clear" />{extra[key]}</button>)}
      </div>
      {filtered && <button className="plain clear" onClick={() => change(filters.adjacent || filters.since || filters.employer ? { ...initialFilters, adjacent: false, employer: "", since: "" } : initialFilters)}>Clear all</button>}
      <div className="search-actions">
        {filtered && !filters.since && <button className="plain" disabled={busy} onClick={() => action("pin")}>
          <Icon name="saved" />Save search
        </button>}
        <button className="plain" disabled={busy} onClick={() => action("searches")}>
          <Icon name="searches" />Saved searches
        </button>
      </div>
    </div> : active.length > 0 && <div className="applied-filters">
      {active.map(key => <button key={key} aria-label={"Remove filter: " + extra[key]} onClick={() => change({ [key]: initialFilters[key] ?? "" })}>
        {extra[key]} <span aria-hidden="true">×</span>
      </button>)}
    </div>}
    {editing && <Sheet title="Filter jobs" className={line ? "filter-sheet" : ""} close={() => setEditing(false)} action="Show results"
      submit={data => {
        change({ ...(line ? readFilters(data) : {}), category: data.category, level: data.level, ...(options.companies.size ? { employer: data.employer } : {}),
          job_type: data.job_type, posted_days: Number(data.posted_days), with_pay: !!data.with_pay });
        setEditing(false);
      }}>
      {line && <>
        <label>Location<input type="text" name="region" maxLength={120} autoComplete="off" placeholder="City, country or region" defaultValue={filters.region || (filters.guide?.place === "Anywhere" ? "" : filters.guide?.place)} /></label>
        <label>Workplace<Picker label="Workplace" name="work_filter" defaultValue={filters.work_filter || (filters.guide?.place && !filters.guide.any ? "Remote" : "")} options={[["", "All workplaces"], ...workplaces]} /></label>
      </>}
      <label>Category<Picker label="Category" name="category" defaultValue={filters.category}
        options={[["", "All categories"], ...options.categories]} /></label>
      <label>Experience level<Picker label="Experience level" name="level" defaultValue={filters.level}
        options={[["", "Any level"], ...options.levels]} /></label>
      {line && <label>Your years of experience<input type="number" name="years" min={0} max={80} step="any" inputMode="decimal" placeholder={defaultYears === undefined ? "Any" : "Any. Your profile says " + defaultYears} defaultValue={filters.guide?.years ?? ""} /></label>}
      {options.companies.size > 0 && (line ? <label>Company<Picker label="Company" name="employer" defaultValue={filters.employer || ""}
        options={[["", "All companies"], ...[...options.companies.keys()].sort((a, b) => a.localeCompare(b)).map(name => [name, name + " (" + options.companies.get(name) + ")"])]} /></label> :
        <CompanyFilter counts={options.companies} initial={filters.employer} />)}
      <label>Employment type<Picker label="Employment type" name="job_type" defaultValue={filters.job_type}
        options={[["", "All types"], ...commitments]} /></label>
      <label>Date posted<Picker label="Date posted" name="posted_days" defaultValue={String(filters.posted_days)}
        options={[["0", "Any time"], ...Object.entries(recency)]} /></label>
      <label className="check"><input type="checkbox" name="with_pay" defaultChecked={filters.with_pay} />
        Only show jobs with pay listed</label>
      {line && <div className="more-ways">
        {filtered && !filters.since && <button type="button" className="plain" disabled={busy} onClick={() => { setEditing(false); action("pin"); }}><Icon name="saved" />Save search</button>}
        <button type="button" className="plain" onClick={() => { setEditing(false); action("searches"); }}><Icon name="searches" />Saved searches</button>
      </div>}
    </Sheet>}
  </>;
}

export function SavedSearches({ session, close, run, refresh, changed }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    rpc(session, "searches", {}, controller.signal).then(setRows).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [session, refresh]);

  async function remove(row) {
    setRemoving(true);
    setError("");
    try {
      await rpc(session, "pin", { ...row, keep: false });
      setRows(current => current.filter(item => item !== row));
      changed();
    } catch (e) {
      setError(e.message);
    } finally {
      setRemoving(false);
    }
  }

  return <Sheet title="Saved searches" close={close}>
    {error && <p role="alert">{error}</p>}
    {!rows && !error && <p>Loading searches…</p>}
    {rows?.length === 0 && <p>Enter a keyword or choose a filter, then select Save search.</p>}
    {rows?.map(row => {
      const title = row.guide ? questionText(row.guide, row.search_text) :
        [row.employer, row.search_text, row.region].filter(Boolean).join(" · ");
      const details = [categories.find(([key]) => key === row.category)?.[1], levels.find(([key]) => key === row.level)?.[1],
        row.work_filter, row.job_type, recency[row.posted_days],
        row.adjacent && "Beyond my title", row.with_pay && "Pay listed", row.oldest_first && "Oldest first", row.best_match && "Best match"].filter(Boolean).join(" · ");
      return <div className="row saved-search" key={JSON.stringify(row)}>
        <button type="button" className="plain" disabled={removing} onClick={() => run(row)}>
          {title || details}{title && details && <small>{details}</small>}
        </button>
        <button type="button" className="plain" disabled={removing}
          aria-label={"Remove search " + [title, details].filter(Boolean).join(" ")}
          onClick={() => remove(row)}>Remove</button>
      </div>;
    })}
  </Sheet>;
}

export function Compare({ job:original, alternatives, choices, close, select, live }) {
  const [first, setFirst] = useState(original.id);
  const job = alternatives?.find(item => item.id === first) ?? original;
  const others = choices.filter(item => item.id !== job.id);
  const [id, setId] = useState(choices[0].id);
  const second = others.find(item => item.id === id) ?? others[0];
  const options = items => items.map(item => [item.id, item.title + " at " + item.company +
    (items.some(other => other.id !== item.id && other.company === item.company && other.title === item.title)
      ? " · " + item.location : "")]);
  const rows = [
    ["Pay", "pay"], ["Location", "location"], ["Workplace", "workplace"], ["Type", "commitment"],
  ];
  return <Sheet className="comparison" title="Compare jobs" close={close} action="View second job"
    submit={() => { select(second.id); close(); }}>
    {alternatives?.length > 1 && <label>First job<Picker label="First job" value={job.id} onChange={setFirst}
      options={options(alternatives.filter(item => choices.length > 1 || choices[0].id !== item.id))} /></label>}
    {(!alternatives || others.length > 1) && <label>Compare with<Picker label="Compare with" value={second.id} onChange={setId}
      options={options(others)} /></label>}
    <table>
      <thead><tr>{[job, second].map(item =>
        <th key={item.id} scope="col">{item.title}<span>{item.company}</span>{!item.is_open && <span>Closed</span>}</th>
      )}</tr></thead>
      {rows.map(([label, key]) => <tbody key={key}>
        <tr><th scope="rowgroup" colSpan="2">{label}</th></tr>
        <tr>{[job,second].map(role => <td key={role.id}>{live && key === "pay" ? <PayFact job={role} /> : role[key] && (!live || role[key] !== "Other") ? role[key] : "Not listed"}</td>)}</tr>
      </tbody>)}
      {live && <tbody>
        <tr><th scope="rowgroup" colSpan="2">Experience in the posting</th></tr>
        <tr>{[job,second].map(role => <td key={role.id}>{experienceOf(role)?.label || "No clear minimum"}</td>)}</tr>
        <tr><th scope="rowgroup" colSpan="2">Employer listing</th></tr>
        <tr>{[job,second].map(role => <td key={role.id}>{role.is_open ?
          <a href={role.url} target="_blank" rel="noopener noreferrer">View opening <Icon name="outward" /></a> : "Closed"}</td>)}</tr>
      </tbody>}
      {job.fit && second.fit && <tbody>
        <tr><th scope="rowgroup" colSpan="2">From your projects</th></tr>
        <tr>{[job, second].map(role => <td key={role.id}>{role.fit.proof.map(item => item.skill).join(", ") || "No direct overlap"}</td>)}</tr>
        <tr><th scope="rowgroup" colSpan="2">Check the posting</th></tr>
        <tr>{[job, second].map(role => <td key={role.id}>{role.fit.gaps.slice(0, 4).join(", ") || "Review other requirements"}</td>)}</tr>
      </tbody>}
    </table>
  </Sheet>;
}
