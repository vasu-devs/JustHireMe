import React, { useMemo, useState } from "react";
import { Sheet } from "./Forms.jsx";
import { Icon } from "./Icon.jsx";
import { Picker } from "./Picker.jsx";
import { Generation } from "./Generation.jsx";
import { DraftPreview, Lines, documentLines } from "./DraftPreview.jsx";
import { withEvidence } from "./fit.js";
import { compose, emailSubject, orderedExamples } from "./compose.js";
import { twice } from "./twice.js";
import { hiringContact, personalContact } from "./recruiting.js";

function download(filename, blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename.replace(/[\\/:*?"<>|]/g, "-");
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function downloadText(filename, text) {
  download(filename, new Blob([text], { type: "text/plain;charset=utf-8" }));
}

export function Copy({ value, label }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copied");
    } catch {
      setStatus("Select and copy manually");
    }
    setTimeout(() => setStatus(""), 2400);
  }
  return <button type="button" className="copy" aria-label={label} disabled={!value.trim()} onClick={copy}>
    <span aria-live="polite">{status || label}</span>
  </button>;
}

export function HiringEditor({ role, saved, close, save }) {
  return <Sheet editor title="Hiring contact" action="Save contact" close={close}
    secondary={saved ? "Remove contact" : undefined}
    submit={(data, action) => save(action === "secondary" ? null : personalContact(data))}>
    <p>Use a contact for {role.title} at {role.company}. Your entry replaces the suggested channels for this job in this browser.</p>
    <label>Contact name<input name="name" maxLength={100} defaultValue={saved?.name} /></label>
    <label>Contact email<input type="email" name="email" maxLength={254} defaultValue={saved?.email} /></label>
    <label>X handle or profile URL<input name="handle" maxLength={100} placeholder="@handle" defaultValue={saved?.handle} /></label>
    <p>Existing drafts keep their wording. Rebuild them to use the new greeting.</p>
  </Sheet>;
}

export function Channels({ contact, channel }) {
  return <div className="channels">{["email","handle"].map(key => {
    if (channel && key !== channel) return null;
    const value = contact[key], source = contact[key+"Source"];
    const label = key === "email" ? "Email" : contact.companyChannel ? "Company X" : "X handle";
    return <div className="channel" key={key}>
      <span><small>{label}{source?.startsWith("https://") &&
        <> · <a href={source} target="_blank" rel="noreferrer">Source ↗</a></>}</small>
        {value || "Not listed"}</span>
      {value && <Copy value={value} label={key === "email" ? "Copy address" : "Copy handle"} />}
    </div>;
  })}</div>;
}


export function Writer({ board, role, kind, close, save, remove }) {
  const draft = board.documents.get(role.id + ":" + kind);
  // The posting can have come with `role`, a moment before the board has it.
  const known = board.roles.find(job => job.id === role.id) || board.tracker.find(job => job.id === role.id) || role;
  const current = useMemo(() => withEvidence(known.description || !role.description ? known : { ...known, description:role.description }, board), [known, role, board]);
  const contact = board.contacts.get(role.id) || hiringContact(current);
  const mail = kind === "Cold email", dm = kind === "X DM";
  const [editing,setEditing] = useState(false);
  const [creating,setCreating] = useState(false);
  const [edited, setText] = useState(draft?.text);
  const [lead, setLead] = useState(draft?.lead || "");
  const [firstSubject] = useState(draft?.subject ?? emailSubject(board.profile,current));
  const [subject, setSubject] = useState(firstSubject);
  const [error, setError] = useState("");
  const examples = orderedExamples(board.profile,current,board.graph);
  const recipient = dm && !contact.manual ? {} : contact;
  const text = edited ?? compose(board.profile, current, kind, board.graph, { contact: recipient, lead });
  const exported = mail ? subject + "\n\n" + text : text;
  const lines = documentLines(kind,exported);
  async function pdf() {
    setCreating(true); setError("");
    try {
      const {exportPdf, printable}=await twice(() => import("./exportPdf.js"));
      if (!printable(exported)) return setError("The PDF font can’t show some of these letters. Use Word file, or Print and choose Save as PDF.");
      download(kind+" - "+role.company+".pdf",await exportPdf(lines));
    } catch { setError("Couldn’t export the PDF. Try Print and choose Save as PDF."); }
    finally { setCreating(false); }
  }
  async function word() {
    try {
      const {wordDocument} = await twice(() => import("./word.js"));
      download(kind + " - " + role.company + ".docx", new Blob([wordDocument(lines)],
        {type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}));
    } catch { setError("Couldn’t create the Word file. Try printing or saving the text."); }
  }
  function rebuild() {
    setText(undefined);
    setSubject(emailSubject(board.profile,current));
  }
  return <><Sheet className="writer" title={kind} editor close={close}
    changed={edited !== draft?.text || lead !== (draft?.lead || "") || subject !== firstSubject} submit={fields => {
    if (!fields.text.trim() || mail && !fields.subject.trim()) throw new Error("Enter the missing text before saving.");
    return save(fields);
  }} action="Save document">
    <strong>{role.title} · {role.company}</strong>
    {board.live && <Generation draft={{kind,role:current,profile:board.profile,contact,text}} apply={value=>{setText(value);setEditing(false)}}/>}
    {(mail || dm) && <Channels contact={contact} channel={mail ? "email" : "handle"} />}
    {!board.profile.full_name && <p>Add your name and a work example before sharing this draft.</p>}
    {edited !== undefined ? <button type="button" className="plain rebuild" onClick={rebuild}>Rebuild from profile</button> :
      examples.length > 1 && <label>Lead with
        <Picker label="Lead with" options={[["","Best match for this job"], ...examples.map(n=>[n.text,n.text])]}
          value={lead} onChange={setLead} /></label>}
    <input type="hidden" name="lead" value={lead} />
    {mail && <div className="subject-line"><label>Subject<input name="subject" value={subject} required maxLength={500}
      onChange={e=>setSubject(e.target.value)} /></label><Copy value={subject} label="Copy subject" /></div>}
    <div className="doc-export">
      {!mail && !dm && <button className="primary" type="button" disabled={creating || !text.trim()} onClick={pdf}>
        <Icon name="download" />{creating ? "Creating PDF…" : "Download PDF"}</button>}
      <Copy value={text} label={mail || dm ? "Copy message" : "Copy text"} />
      <button type="button" onClick={()=>setEditing(!editing)}>{editing ? "Preview" : "Edit draft"}</button>
      {!mail && !dm && <button type="button" onClick={word}>Word file</button>}
      <button type="button" onClick={() => downloadText(kind + " - " + role.company + ".txt", exported)}>Text file</button>
      {!dm && <button type="button" onClick={() => window.print()}>Print</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {editing ? <label>{mail || dm ? "Message" : "Document text"}<textarea spellCheck aria-label="Document text" rows={dm ? 5 : mail ? 9 : 14}
      name="text" value={text} required maxLength={40000} onChange={e => setText(e.target.value)} /></label> :
      <><input type="hidden" name="text" value={text}/><DraftPreview kind={kind} text={text}/></>}
    {dm && <small>{Array.from(text).length} characters</small>}
    {board.live && draft && <button type="button" className="plain danger" onClick={remove}>Delete this draft</button>}
  </Sheet>
    <div className="print-copy"><Lines lines={lines} /></div>
  </>;
}
