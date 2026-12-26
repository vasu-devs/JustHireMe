import { Picker } from "./Picker.jsx";
import { Icon } from "./Icon.jsx";
import { sections } from "./fit.js";
import { entryLimit, readEntries, writeEntries, writeEntry } from "./entries.js";
import { skillLimit, skillText, skillsLength } from "./resume.js";
import React, { useEffect, useRef, useState } from "react";
import { rpc, sendCode, verifyCode } from "./api.js";

export const workplaces = ["Remote", "Hybrid", "On-site"];
export const commitments = ["Full-time", "Part-time", "Contract", "Internship", "Temporary", "Other"];

const byFinger = () => matchMedia("(pointer:coarse)").matches, typed = "input:not([type=checkbox], [type=file], [type=hidden])";

export function Sheet({ title, close, submit, action, secondary, children, className = "", editor = false, changed, focusField, focusText }) {
  const dialog = useRef(null);
  const original = useRef("");
  const startedOutside = useRef(false);
  function outside(event) {
    if (event.target !== event.currentTarget) return false;
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
  }
  const titleId = React.useId();
  const [confirmClose, setConfirmClose] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const element = dialog.current;
    if (editor) original.current = JSON.stringify([...new FormData(element.querySelector("form"))]);
    if (editor && byFinger()) element.querySelectorAll(typed).forEach(input => { input.enterKeyHint = "done"; });
    element.showModal();
    const field = focusField && element.querySelector("form").elements.namedItem(focusField);
    if (field) {
      const details = field.closest("details");
      if (details) details.open = true;
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: "center" });
      // Someone chose one line to edit. Put the cursor on it, or after the last.
      const at = focusText === undefined || !field.setSelectionRange ? -1 : focusText ? field.value.indexOf(focusText) : field.value.length;
      if (at >= 0) field.setSelectionRange(at, at + focusText.length);
    }
    return () => element.close();
  }, [editor]);

  // `changed`, where given, says whether someone edited anything. A draft that rewrites itself hasn't been edited.
  function requestClose() {
    if (busy) return;
    if (editor && (changed ?? original.current !== JSON.stringify([...new FormData(dialog.current.querySelector("form"))]))) {
      setConfirmClose(true);
    } else close();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy || !submit) return;
    setError("");
    setBusy(true);
    try {
      await submit(Object.fromEntries(new FormData(event.currentTarget)), event.nativeEvent.submitter?.value);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // On a phone's keyboard, Return means this line is done, not the whole form.
  function finished(event) {
    if (!editor || event.key !== "Enter" || event.defaultPrevented || !byFinger() || !event.target.matches(typed)) return;
    event.preventDefault();
    event.target.blur();
  }

  return <>
    <dialog className={editor ? "editor " + className : className} ref={dialog} aria-labelledby={titleId}
      onPointerDown={event => { startedOutside.current = event.button === 0 && outside(event); }}
      onPointerCancel={() => { startedOutside.current = false; }}
      onClick={event => {
        // Clicking the padded dialog or dragging a selection outside is not a dismissal.
        if (startedOutside.current && outside(event)) requestClose();
        startedOutside.current = false;
      }}
      onCancel={event => { event.preventDefault(); requestClose(); }}>
      <form onSubmit={handleSubmit} autoComplete="off" onKeyDown={finished}>
        <div className="row">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="plain close" aria-label="Close" disabled={busy} onClick={requestClose}>×</button>
        </div>
        {children}
        {action && <div className="sheet-actions">
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? "Please wait…" : action}</button>
          {secondary && <button type="submit" value="secondary" formNoValidate disabled={busy}>{secondary}</button>}
        </div>}
      </form>
    </dialog>
    {confirmClose && <Sheet title="Discard changes?" close={() => setConfirmClose(false)}>
      <p>Your latest edits haven’t been saved.</p>
      <div className="sheet-actions">
        <button type="button" className="primary" onClick={() => setConfirmClose(false)}>Keep editing</button>
        <button type="button" onClick={close}>Discard changes</button>
      </div>
    </Sheet>}
  </>;
}

export function SignIn({ close, signedIn }) {
  const [email, setEmail] = useState("");
  async function submit(fields) {
    if (email) return signedIn(await verifyCode(email, fields.code.trim()));
    await sendCode(fields.email.trim());
    setEmail(fields.email.trim());
  }
  return (
    <Sheet key={email} title={email ? "Check your email" : "Sign in"} close={close}
      submit={submit} action={email ? "Verify code" : "Email me a code"}>
      {email ? <>
        <p>Enter the code sent to <strong>{email}</strong>.</p>
        <label>Sign-in code<input name="code" inputMode="numeric" autoComplete="one-time-code" required /></label>
        <button className="plain" type="button" onClick={() => setEmail("")}>Use another email or resend</button>
      </> : <>
        <p>New here? We’ll create your account when you verify your email. It’s free to apply.</p>
        <label>Email address<input type="email" name="email" autoComplete="email" required /></label>
      </>}
    </Sheet>
  );
}

export function PostRole({ close, submit, demo, device, job }) {
  return (
    <Sheet editor title={job ? "Edit job" : demo ? "Post a demo job" : "Post a job"} close={close} submit={submit} action={job ? "Save changes" : demo ? "Publish demo job" : "Publish job"}>
      <label>Company<input name="company" defaultValue={job?.company} required autoComplete={demo ? "off" : "organization"} maxLength={100} /></label>
      <label>Job title<input name="title" defaultValue={job?.title} required maxLength={120} /></label>
      <label>Location or eligible region<input name="location" defaultValue={job?.location} required maxLength={120} /></label>
      <div className="pair">
        <label>Workplace<Picker label="Workplace" name="workplace" defaultValue={job?.workplace} options={workplaces} /></label>
        <label>Employment type<Picker label="Employment type" name="commitment" defaultValue={job?.commitment} options={commitments} /></label>
      </div>
      <label>Pay range and currency (optional)<input name="pay" defaultValue={job?.pay} maxLength={100} placeholder="Include the time period" /></label>
      <label>Job description<textarea name="description" defaultValue={job?.description} required rows={6} minLength={20} maxLength={8000}
        placeholder="Describe the work, requirements and hiring process." /></label>
      <p>{device ? "Only this browser can see this sample listing." : demo ? "This sample listing stays here until you reload." : "Anyone can read this listing. Only you can review its applications."}</p>
    </Sheet>
  );
}

// Only load the private profile when the user opens an application or profile.
// Discard the response when the dialog closes or the account changes.
export function CandidateSheet({ session, job, close, submit, remove }) {
  const [profile, setProfile] = useState(undefined);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    rpc(session, "profile", {}, controller.signal).then(data => {
      if (!controller.signal.aborted) setProfile(data);
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [session, retry]);

  if (profile === undefined) return <Sheet title="My profile" close={close}>
    {error ? <><p role="alert">{error}</p>
      <button type="button" onClick={() => { setError(""); setRetry(n => n + 1); }}>Try again</button>
    </> : <p role="status">Loading profile…</p>}
  </Sheet>;
  if (job) return <Apply {...{ job, session, profile, close, submit }} />;
  return <ProfileEditor {...{ session, profile, close, submit, remove }} />;
}

function EntryFields({ field, value }) {
  const label = { experience: "Experience", projects: "Project", certificates: "Certification", awards: "Achievement", education: "Education" }[field];
  const [rows, setRows] = useState(() => {
    const entries = readEntries(value, field);
    return (entries.length ? entries.map(writeEntry) : [""]).map((text, id) => ({ text, id }));
  });
  const next = useRef(rows.length);
  const [removed, setRemoved] = useState(null);
  const list = useRef(null);
  function focus(id) {
    requestAnimationFrame(() => list.current?.querySelector('[data-entry="' + id + '"] textarea')?.focus());
  }
  function move(index, direction) {
    const order = rows.slice();
    const [row] = order.splice(index, 1);
    order.splice(index + direction, 0, row);
    setRows(order);
    focus(row.id);
  }
  function remove(index) {
    const text = list.current.querySelectorAll("textarea")[index].value;
    setRemoved({ row: { ...rows[index], text }, index });
    setRows(rows.filter((_, i) => i !== index));
    requestAnimationFrame(() => list.current?.querySelector(".undo-entry")?.focus());
  }
  function insert(row, index) {
    setRows([...rows.slice(0, index), row, ...rows.slice(index)]);
    focus(row.id);
  }
  const undo = removed && <button type="button" className="plain undo-entry" onClick={() => {
    insert(removed.row, removed.index);
    setRemoved(null);
  }}>Undo removal</button>;
  return <div className="edit-entries" ref={list}>
    {rows.map(({ id, text }, index) => <React.Fragment key={id}>
      {removed?.index === index && undo}
      <div data-entry={id}>
        <div className="row">
          <label htmlFor={"entry-" + id}>{label} {index + 1}</label>
          <div>
            {[-1, 1].map(step => <button type="button" className="plain" key={step}
              disabled={!rows[index + step]} aria-label={"Move entry " + (index + 1) + (step < 0 ? " up" : " down")}
              onClick={() => move(index, step)}><Icon name={step < 0 ? "previous" : "next"} /></button>)}
            <button type="button" className="plain" aria-label={"Remove entry " + (index + 1)}
              title="Remove entry" onClick={() => remove(index)}><Icon name="trash" /></button>
          </div>
        </div>
        <textarea spellCheck id={"entry-" + id} name={index ? field + "-" + index : field} rows={Math.min(12, Math.max(3, text.split("\n").length + 1))} defaultValue={text}
          placeholder={{ projects:"Bookshop checkout\n• Built the payment flow with Stripe", experience:"Designer · Acme · Mar 2022 – Present\n• What you did and what changed",
            education:"BSc Statistics · Fergusson College · 2020 – 2023" }[field] || "Name · Issuer · Year"} />
      </div>
    </React.Fragment>)}
    {removed?.index === rows.length && undo}
    <div className="row">
      <button type="button" onClick={() => insert({ id: next.current++, text: "" }, rows.length)}>
        <Icon name="plus" />Add entry</button>
    </div>
  </div>;
}

function splitSkills(text) {
  const names = text.split(/[,;\n]/).map(skill => skill.trim()).filter(Boolean);
  return [...new Map(names.map(skill => [skill.toLowerCase(), skill])).values()];
}

function SkillFields({ value }) {
  const [names, setNames] = useState(() => splitSkills(value));
  const input = useRef(null);
  return <div className="edit-skills">
    <input name="selected" type="hidden" value={names.join(", ")} />
    <label>Add skills
      <input name="skills" ref={input} autoComplete="off" placeholder="Type a skill, then press Enter"
        onKeyDown={e => {
          if (e.nativeEvent.isComposing || !["Enter", ","].includes(e.key)) return;
          e.preventDefault();
          setNames(splitSkills([...names, e.target.value].join(",")));
          e.target.value = "";
        }} />
    </label>
    <div className="skill-choices">
      {names.map(name => <button key={name} type="button" aria-label={"Remove " + name}
        onClick={() => { setNames(names.filter(item => item !== name)); input.current.focus(); }}>
        {name}<Icon name="clear" /></button>)}
    </div>
    <p>{names.length} of {skillLimit} skills · You can paste a comma-separated list.</p>
  </div>;
}

function Preferences({ profile, session, custom = true }) {
  const place = <label>Where you’d work<input name="region" maxLength={120} defaultValue={profile?.region} placeholder="Pune, Bengaluru" /></label>;
  const workplace = <label>Preferred workplace<Picker label="Preferred workplace" name="workplace" defaultValue={profile?.workplace}
    options={[["", "Any workplace"], ...workplaces]} /></label>;
  const words = custom && <label>Prioritise jobs that mention
    <input name="priorities" maxLength={160} defaultValue={profile?.priorities} placeholder="Up to 5, with commas" /></label>;
  if (!session?.live) return <><div className="pair">{place}{workplace}</div>{words}</>;
  return <><div className="pair">{place}
    <label>Would you move for a job?<Picker label="Would you move for a job?" name="move" defaultValue={profile?.move} options={[["", "Maybe"], ["no", "No"], ["yes", "Yes"]]} /></label>
  </div><div className="pair">{workplace}{words}</div></>;
}

function SectionEditor({ focusField, focusText, profile, close, submit }) {
  const [field] = focusField.split("-");
  const title = sections[field] || { introduction: "About me", skills: "Skills", goal: "Preferences" }[field];
  function save(values) {
    if (sections[field]) {
      // One box is one entry, so a blank line inside it does not split it.
      const { text, dropped } = writeEntries(Object.values(values).flatMap(entry => readEntries(entry.replace(/\n\s*\n/g, "\n"), field)));
      if (dropped) throw new Error("Shorten this section to " + entryLimit.toLocaleString("en") + " characters before saving.");
      values = { [field]: text };
    } else if (field === "skills") {
      const names = splitSkills(values.selected + "," + values.skills), skills = skillText(names);
      if (splitSkills(skills).length < names.length) throw new Error("Keep up to " + skillLimit + " skills. Remove " + (names.length - splitSkills(skills).length) + " before saving.");
      values = { skills };
    }
    return submit({ ...profile, ...values });
  }
  return <Sheet editor title={title} className="profile-sheet section-editor" {...{focusField, focusText}}
    close={close} action="Save on this device" submit={save}>
    {sections[field] && <EntryFields field={field} value={profile[field]} />}
    {field === "introduction" && <label>Introduction
      <textarea spellCheck name="introduction" maxLength={1800} rows={6} defaultValue={profile.introduction} />
    </label>}
    {field === "skills" && <SkillFields value={profile.skills} />}
    {field === "goal" && <>
      <label>Target role<input name="goal" maxLength={120} defaultValue={profile.goal} /></label>
      <Preferences profile={profile} session={{ live:true }} />
      <label>Years of relevant experience (optional)<input name="years" type="number" inputMode="decimal" min="0" max="80" step="0.5" defaultValue={profile.years} /></label>
    </>}
  </Sheet>;
}

export function ProfileEditor({ session, profile, close, submit, remove, imported, replacing, focusField, focusText, fromProfile }) {
  if (session.live && fromProfile && focusField && profile && !imported)
    return <SectionEditor {...{focusField, focusText, profile, close, submit}} />;
  const quick = imported && profile.format !== "json";
  const title = quick ? "Check your résumé" : imported ? "Review imported profile" :
    session.device ? (profile ? "Edit profile" : "Create my profile") : "My profile";
  const action = quick && session.live && !fromProfile ? "Save & see matches" : session.device ? "Save on this device" : "Save profile";
  const more = <>
    {session.live && <>
      <label>Work experience<textarea spellCheck name="experience" maxLength={entryLimit} rows={6}
        defaultValue={profile?.experience} placeholder={"Designer · Acme · Mar 2022 – Present\n• What you did and what changed\n\nLeave a blank line between jobs"} /></label>
      <label>Projects<textarea spellCheck name="projects" maxLength={entryLimit} rows={4}
        defaultValue={profile?.projects} placeholder={"Bookshop checkout\n• Built the payment flow with Stripe"} /></label>
      <details className="resume-review"><summary>Education, certifications and achievements</summary>
        {["education", "certificates", "awards"].map((key, i) => <label key={key}>
          {["Education", "Certifications", "Achievements"][i]}
          <textarea spellCheck name={key} maxLength={entryLimit} rows={3} defaultValue={profile?.[key]} /></label>)}
      </details>
    </>}
    {session.device && !session.live && ["experience", "education", "certificates", "awards"].map(key =>
      <input key={key} type="hidden" name={key} value={profile?.[key] || ""} />)}
    {session.device && !session.live && profile?.years && <input type="hidden" name="years" value={profile.years} />}
    <label>Introduction<textarea spellCheck name="introduction" maxLength={1800} rows={4} defaultValue={profile?.introduction}
      placeholder="Describe a project or achievement you’d like to share." /></label>
    {session.device && !session.live && <label>Projects<textarea spellCheck name="projects" maxLength={entryLimit} rows={4}
      defaultValue={profile?.projects} placeholder="One project per line. Include the skills you used and what changed." /></label>}
    {session.live && <div className="pair">
      <label>Your email for documents<input type="email" name="email" autoComplete="email" spellCheck={false} maxLength={254} defaultValue={profile?.email} /></label>
      <label>Your phone (optional)<input type="tel" name="phone" autoComplete="tel" maxLength={40} defaultValue={profile?.phone} /></label>
    </div>}
    <label>Résumé or portfolio link<input type="url" name="portfolio" spellCheck={false} maxLength={500} pattern="https://.+" placeholder="https://"
      defaultValue={profile?.portfolio} /></label>
  </>;
  return <Sheet editor title={title} className="profile-sheet" focusField={focusField} close={close} action={action} submit={submit}>
    {imported ? <p>{replacing ? "Saving replaces your profile and previous résumé. Your saved jobs and notes stay as they are." :
      "Check what we found. Your résumé stays in this browser."}{profile.dropped > 0 && " It’s a long one: the last " +
      (profile.dropped === 1 ? "entry" : profile.dropped + " entries") + " didn’t fit, so check your older work."}</p> :
      <p>{session.device ? "Your profile and board activity stay in this browser, including drafts. Anyone using this browser profile can see them." : session.demo ? "Try the sample profile. Changes last until you reload." :
        "Your profile is private. You decide what to include in each application."}</p>}
    <div className="pair">
      <label>Full name<input name="full_name" required maxLength={100} autoComplete={session.demo && !session.device ? "off" : "name"} spellCheck={false}
        defaultValue={profile?.full_name} /></label>
      <label>Target role<input name="goal" maxLength={120} defaultValue={profile?.goal} placeholder="e.g. Designer" /></label>
    </div>
    <Preferences profile={profile} session={session} custom={session.live} />
    {session.live && <label>Years of relevant experience (optional)<input name="years" type="number" inputMode="decimal" min="0" max="80" step="0.5" defaultValue={profile?.years} /></label>}
    {!quick && more}
    <label>Skills{quick ?
      <textarea name="skills" spellCheck={false} rows={3} maxLength={skillsLength} defaultValue={profile.skills} placeholder="Separated by commas" /> :
      <input name="skills" spellCheck={false} maxLength={skillsLength} defaultValue={profile?.skills} placeholder="Separated by commas" />}</label>
    {quick ? <details className="resume-review">
      <summary>Experience and preferences</summary>
      {more}
    </details> : <p>Separate skills with commas. {session.live ? "Specific work examples carry more weight than a list of skills." : "Best match shows which terms each job mentions."}</p>}
    {imported && <label className="check"><input type="checkbox" name="keepOriginal" defaultChecked />
      Keep the complete original résumé in this browser</label>}
    {profile && remove && <button type="button" className="plain remove-profile" onClick={remove}>Delete profile</button>}
  </Sheet>;
}

function Apply({ job, session, profile, close, submit }) {
  const draft = job.draft;
  const letter = [`Hi ${job.company},`, `I’m applying for the ${job.title} role. ${profile?.introduction || ""}`.trim(),
    profile?.portfolio, profile?.full_name].filter(Boolean).join("\n\n");
  const [message, setMessage] = useState(draft?.message ?? (session.demo && profile ? letter : ""));
  return (
    <Sheet editor title={"Apply to " + job.company} close={close} submit={submit}
      action={session.demo ? "Submit demo application" : "Send application"} secondary="Save draft">
      <strong>{job.title}</strong>
      {draft && draft.revision !== job.revision && <p role="alert">This job changed since you saved this draft. Check the current details before sending.</p>}
      <label>Your name<input name="full_name" required autoComplete={session.demo && !session.device ? "off" : "name"} spellCheck={false} maxLength={100}
        defaultValue={draft?.full_name ?? profile?.full_name ?? ""} /></label>
      <label>Application note<textarea spellCheck name="message" rows={7} required minLength={10} maxLength={4000}
        value={message} onChange={e => setMessage(e.target.value)}
        placeholder="Introduce yourself and include any relevant work or résumé links." /></label>
      {profile && !message && <button type="button" onClick={() => setMessage(letter)}>Write from my profile</button>}
      {session.demo ? <p>Use sample details. Nothing will be sent.</p> :
        <p>Sending shares your name, note and <strong>{session.email}</strong> with the job poster. Drafts are private. Company names are self-reported.</p>}
    </Sheet>
  );
}
