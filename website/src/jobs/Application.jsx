import React, { useEffect, useState } from "react";
import { withEvidence } from "./fit.js";
import { Icon } from "./Icon.jsx";
import { Picker } from "./Picker.jsx";
import { Channels } from "./Writer.jsx";
import { hiringContact } from "./recruiting.js";
import { placeLabel } from "./places.js";

export const kinds = [
  ["Résumé","Selected experience for this role","documents"],
  ["CV","Full experience and credentials","profile"],
  ["Cover letter","A letter to the hiring team","drafts"],
  ["Cold email","Subject and message","mail"],
  ["X DM","A short introduction","outward"],
];

export function JobDrafts({ role, board, write, overview }) {
  return <section className="job-drafts" aria-label="Generate for this job">
    <div className="kit-heading">
      <strong>Generate for this job</strong>
      <button className="plain" onClick={overview} aria-label="Match overview & documents">
        Match overview <Icon name="arrow" />
      </button>
    </div>
    <div className="draft-choices">
      {kinds.map(([kind, hint, icon]) => {
        const saved = board?.documents.has(role.id + ":" + kind);
        return <button key={kind} disabled={!board} onClick={() => write(role, kind)}
          aria-label={kind} title={saved ? "Open saved draft" : hint} data-saved={saved}>
          <Icon name={icon} />{kind}
          {saved && <span>Saved</span>}
        </button>;
      })}
    </div>
  </section>;
}

export function Overview({role, profile, edit, upload, live}) {
  const {fit} = role;
  if (!fit) return <section className="match-overview">
    <h2>Match overview</h2>
    <p>{live ? "Use your résumé to see which examples fit this job and what’s missing." :
      "Choose a document to start with your saved profile."}</p>
    {live && <button className="primary" onClick={upload}>Upload résumé</button>}
  </section>;
  const {proof, gaps, listed, concerns, missing, focus} = fit;
  const examples = [...new Set(proof.map(p=>p.line))];
  const other = gaps.filter(skill=>!missing.some(group=>group.split(" or ").includes(skill)));
  const checks = [...concerns,...fit.checks].filter(message=>!message.startsWith("Check requirements for "));
  const reasons = [fit.matchedGoal,fit.local && profile.region,fit.workplace && profile.workplace,
    fit.sameLevel && "Seniority"].filter(Boolean);
  return <section className="match-overview">
    <div className="kit-heading"><h2>Match overview</h2><button className="plain" onClick={()=>edit("goal")}>Adjust match</button></div>
    {!role.description && !role.facts && <p>Add the job description to compare skills and requirements.</p>}
    <div className="reading">
      <h3>{fit.band === "direct" ? "Why it fits" : "What lines up"}</h3>
      {reasons.length > 0 && <p>{reasons.join(" · ")}</p>}
      {profile.priorities && <p>{focus.length ? "Your priorities here · "+focus.join(", ") : "No direct mention of your priority phrases."}</p>}
      {proof.length > 0 && <p className="proven">{proof.map(p=>p.skill).join(" · ")}</p>}
      {listed.length > 0 && <p>On your skills list · {listed.join(", ")}</p>}
      {!examples.length && !listed.length && <p>No direct skill overlap found. Check the responsibilities before applying.</p>}
      {examples.length > 0 && <div className="evidence-pair">
        {fit.excerpt && <><small>From the posting</small><blockquote>{fit.excerpt}</blockquote></>}
        <small>From your profile</small><blockquote>{examples[0]}</blockquote>
      </div>}
      {examples.length > 1 && <details><summary>More examples from your profile ({examples.length-1})</summary>
        {examples.slice(1).map(line=><blockquote key={line}>{line}</blockquote>)}</details>}
    </div>
    <div className="reading checks">
      <h3>What’s missing</h3>
      {profile.goal && !fit.roleMatch && <p>Your target is {profile.goal}. Compare the day-to-day duties with this role.</p>}
      {missing.length > 0 && <p><strong>Check requirements</strong> · {missing.join(", ")} {missing.length === 1 ? "appears" : "appear"} in the requirements but not in your profile.</p>}
      {fit.requirement?.line && <><small>Experience requested</small><blockquote>{fit.requirement.line}</blockquote></>}
      {other.length > 0 && <p><strong>Other mentions</strong> · {other.join(", ")}. These may be optional.</p>}
      {listed.length > 0 && <p>Consider adding a work example for {listed[0]} if you’ve used it.</p>}
      {checks.map(message=><p key={message}>{message}
        {message.startsWith("Posting mentions") && !fit.scopedYears && profile.years && " · Your profile lists " + profile.years + (profile.years === "1" ? " year" : " years")}
        {message.startsWith("Location listed") && profile.region && " · You prefer " + profile.region}
        {message.startsWith("Workplace is") && profile.workplace && " · You prefer " + profile.workplace}</p>)}
      {!gaps.length && !checks.length && !listed.length && !!role.description && <p>Check the employer’s full requirements. Some qualifications can’t be assessed from your profile.</p>}
      <button className="plain" onClick={()=>edit()}>Update my evidence <Icon name="arrow" /></button>
    </div>
  </section>;
}

export function Documents({board, write, remove, initial, choose, edit, upload, track, hiring, need}) {
  const targets = [...board.roles, ...board.tracker.filter(item => !item.linked && !item.sample)];
  const [query,setQuery] = useState("");
  const docs = [...board.documents.values()].sort((a,b) => b.time - a.time);
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const tracked = new Set(board.tracker.map(item=>item.id));
  const matches = words.length ? targets.filter(job=>{
    const label = [job.title,job.company,job.location,placeLabel(job.location)].join(" ").toLowerCase();
    return words.every(word=>label.includes(word));
  }) : targets;
  const shortList = matches.filter(job=>tracked.has(job.id));
  const options = [...shortList, ...matches.filter(job=>!tracked.has(job.id))];
  const selected = options.find(job=>job.id===initial);
  const role = withEvidence(selected || (initial == null && !words.length && shortList.length===1 ? shortList[0] : null),board);
  // What to check, and who to write to, are in the posting itself.
  useEffect(() => { if (role) need?.(role); }, [role?.id, !role?.description]);
  const [limit,setLimit] = useState(50);
  const choices = options.slice(0,limit);
  if (selected && !choices.includes(selected)) choices.unshift(selected);
  const contact = role && (board.contacts.get(role.id) || hiringContact(role));
  const select = id => { choose(id); setQuery(""); };
  return <>
    <div className="work-title"><h1>Documents</h1>
      {!!docs.length && <button className="plain jump-docs" onClick={()=>document.querySelector(".saved-documents").focus()}>Saved drafts ({docs.length}) <Icon name="down" /></button>}
      <button onClick={()=>{setQuery(""); track({});}}><Icon name="plus" />Add a job</button></div>
    {targets.length > 0 && <div className="choose-role">
      <input type="search" aria-label="Find a target job" placeholder="Role, company or location" value={query} onChange={e=>{setLimit(50);setQuery(e.target.value);}} />
      {options.length ? <Picker label="Target job" value={role?.id ?? ""} onChange={select}
        options={[["","Choose a job"], ...choices.map(job=>[job.id,[job.title,job.company,placeLabel(job.location) || job.location].filter(t=>t && t!=="Not listed").join(" · ")])]} /> :
        <p>No matching jobs. Try another title or company.</p>}
    </div>}
    {initial && !selected && !words.length && <p role="status">This job is unavailable. Choose a different opening.</p>}
    {!role && options.length>0 && <section className="target-list">
      <h2>{words.length ? "Search results" : shortList.length ? "In your pipeline" : "Choose a job to start writing"}</h2>
      {(words.length || !shortList.length ? options : shortList).slice(0,5).map(job=>
        <button key={job.id} className="plain" onClick={()=>select(job.id)}>
          <span><b>{job.title}</b><small>{[job.company,placeLabel(job.location) || job.location].filter(Boolean).join(" · ")}</small></span><Icon name="next" />
        </button>)}
    </section>}
    {!role && options.length>limit && <p className="muted target-hint">First {limit} of {options.length.toLocaleString()} in the menu. <button className="plain" onClick={()=>setLimit(limit+50)}>Load more</button></p>}
    {role ? <div className="application-kit block" key={role.id}>
      <div className="job-focus">
        <div><strong>{role.company}</strong><h2>{role.title}</h2>
          <p>{[placeLabel(role.location) || role.location,role.workplace,role.commitment].filter(t=>t && t!=="Not listed").join(" · ")}</p></div>
        {role.url && <a href={role.url} target="_blank" rel="noreferrer">View opening <Icon name="outward" /></a>}
        {!role.is_open && <button className="plain" onClick={()=>track(role)}>Edit job</button>}
      </div>
      <Overview {...{role, profile:board.profile,edit,upload,live:board.live}} />
      <div className="prepare">
        <h2>Prepare your application</h2>
        {kinds.map(([kind,hint,icon])=><button key={kind} aria-label={kind} onClick={()=>write(role,kind)}>
          <Icon name={icon}/><span>{kind}<small>{board.documents.has(role.id+":"+kind) ? "Open saved draft" : hint}</small></span><Icon name="next"/>
        </button>)}
        <div className="kit-heading"><h2>Hiring contact</h2>
          <button className="plain" onClick={()=>hiring(role)}>{contact.manual ? "Edit contact" : "Add contact"}</button>
        </div>
        {contact.name && <strong>{contact.name}</strong>}
        <Channels contact={contact} />
        <small>{contact.manual ? "Saved by you for this job." : contact.email || contact.handle ?
          "Employer-published channels. Check the source before reaching out." : "No hiring contact published here. You can still copy a message."}</small>
      </div>
    </div> : !targets.length && <p className="muted">Add a job description to match it against your profile.</p>}
    <section className="block padded saved-documents" tabIndex={-1}>
      <h2>Saved documents</h2>
      {docs.map(doc => <div className="doc-line" key={doc.id+doc.kind}>
        <button className="plain" onClick={() => write(targets.find(job => job.id === doc.id) || doc, doc.kind)}>
          <Icon name="documents" /><span>{doc.kind}<small>{doc.title} · {doc.company}</small></span></button>
        <button onClick={() => remove(doc)}>Delete</button>
      </div>)}
      {!docs.length && <p>Drafts you save will appear here on this device.</p>}
    </section>
  </>;
}
