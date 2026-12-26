import { Picker } from "./Picker.jsx";
import { Icon } from "./Icon.jsx";
import { sections } from "./fit.js";
import { entryLimit } from "./entries.js";
import { skillsLength } from "./resume.js";
import { Resume } from "./Resume.jsx";
import React, { useEffect, useRef, useState } from "react";
import { rpc, sendCode, verifyCode } from "./api.js";

export const workplaces = ["Remote", "Hybrid", "On-site"];
export const commitments = ["Full-time", "Part-time", "Contract", "Internship", "Temporary", "Other"];

const byFinger = () => matchMedia("(pointer:coarse)").matches, typed = "input:not([type=checkbox], [type=file], [type=hidden])";

export function Sheet({ title, close, submit, action, secondary, children, className = "", editor = false, changed }) {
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

// What they want next. The work they have done is fixed on the résumé itself.
function WantsEditor({ profile, close, submit }) {
  return <Sheet editor title="What you’re looking for" className="profile-sheet" close={close} action="Save on this device" submit={values => submit({ ...profile, ...values })}>
    <Wants profile={profile} />
  </Sheet>;
}

function Wants({ profile }) {
  return <>
    <div className="pair">
      <label>Target role<input name="goal" maxLength={120} defaultValue={profile.goal} placeholder="Designer" /></label>
      <label>Years of experience<input name="years" type="number" inputMode="decimal" min="0" max="80" step="0.5" defaultValue={profile.years} /></label>
    </div>
    <Preferences profile={profile} session={{ live:true }} />
  </>;
}

const kept = ["full_name", "goal", "region", "move", "workplace", "priorities", "years", "email", "phone", "portfolio", "introduction", "skills", ...Object.keys(sections)];

// The same page as My profile, before it is kept: what we read, or an empty one to fill in.
function ResumeEditor({ profile, close, submit, imported, replacing, fromProfile }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(kept.map(key => [key, String(profile?.[key] ?? "")])));
  const [edited, setEdited] = useState(false), [wants, setWants] = useState(!draft.goal || !draft.region);
  useEffect(() => { if (!profile) document.querySelector(".resume-sheet .cv textarea")?.focus(); }, []);
  const change = async fields => { setDraft(old => ({ ...old, ...fields })); setEdited(true); };
  // A half typed line already counts as an edit.
  const typed = ({ target }) => { setEdited(true); if (target.name) setDraft(old => ({ ...old, [target.name]:target.value })); };
  // Return finishes a line. Only the button at the foot saves the whole résumé.
  function finish(event) {
    if (event.key !== "Enter" || event.defaultPrevented || !event.target.matches("input")) return;
    event.preventDefault();
    event.target.blur();
  }
  return <Sheet editor title={imported ? "Check your résumé" : profile ? "Edit profile" : "Create my profile"} className="resume-sheet" close={close} changed={edited || undefined}
    action={imported && !fromProfile ? "Save & see matches" : "Save on this device"} submit={values => submit({ ...draft, ...values })}>
    <p>{imported ? "This is what we read. Press anything to fix it." : "Press a line and type."}{replacing && " Saving replaces your profile and the résumé you had. Your saved jobs and notes stay."}
      {profile?.dropped > 0 && " It’s a long one, so the last " + (profile.dropped === 1 ? "entry" : profile.dropped + " entries") + " didn’t fit. Check your older work."}</p>
    <div onInput={typed} onKeyDown={finish}>
      <Resume draft profile={draft} change={change} aim={() => setWants(!wants)} aiming={wants} wants={<div className="wants-form" hidden={!wants}><Wants profile={draft} /></div>} />
    </div>
    {imported && <label className="check"><input type="checkbox" name="keepOriginal" defaultChecked />Keep the original file in this browser too</label>}
  </Sheet>;
}

export function ProfileEditor({ session, profile, close, submit, remove, imported, replacing, wantsOnly, fromProfile }) {
  if (session.live) return wantsOnly && profile && !imported ? <WantsEditor {...{ profile, close, submit }} /> :
    <ResumeEditor {...{ profile, close, submit, imported, replacing, fromProfile }} />;
  const quick = imported && profile.format !== "json";
  const title = quick ? "Check your résumé" : imported ? "Review imported profile" :
    session.device ? (profile ? "Edit profile" : "Create my profile") : "My profile";
  const action = session.device ? "Save on this device" : "Save profile";
  const more = <>
    {session.device && ["experience", "education", "certificates", "awards"].map(key =>
      <input key={key} type="hidden" name={key} value={profile?.[key] || ""} />)}
    {session.device && profile?.years && <input type="hidden" name="years" value={profile.years} />}
    <label>Introduction<textarea spellCheck name="introduction" maxLength={1800} rows={4} defaultValue={profile?.introduction}
      placeholder="Describe a project or achievement you’d like to share." /></label>
    {session.device && <label>Projects<textarea spellCheck name="projects" maxLength={entryLimit} rows={4}
      defaultValue={profile?.projects} placeholder="One project per line. Include the skills you used and what changed." /></label>}
    <label>Résumé or portfolio link<input type="url" name="portfolio" spellCheck={false} maxLength={500} pattern="https://.+" placeholder="https://"
      defaultValue={profile?.portfolio} /></label>
  </>;
  return <Sheet editor title={title} className="profile-sheet" close={close} action={action} submit={submit}>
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
    <Preferences profile={profile} session={session} custom={false} />
    {!quick && more}
    <label>Skills{quick ?
      <textarea name="skills" spellCheck={false} rows={3} maxLength={skillsLength} defaultValue={profile.skills} placeholder="Separated by commas" /> :
      <input name="skills" spellCheck={false} maxLength={skillsLength} defaultValue={profile?.skills} placeholder="Separated by commas" />}</label>
    {quick ? <details className="resume-review">
      <summary>Experience and preferences</summary>
      {more}
    </details> : <p>Separate skills with commas. Best match shows which terms each job mentions.</p>}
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
