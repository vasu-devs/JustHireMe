// Pressing Apply with the add-on: what this one form is missing, asked in the employer's own words. Then it opens finished.
import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { attachable, countriesOf, forgetAnswer, keepAnswers, kept, openFilled, readKept, readPosting } from "./addon.js";
import { ownWords, planForm } from "./form.js";
import { doubts, draftAnswers, draftRequest } from "./formWriter.js";
import { Sheet } from "./Forms.jsx";
import { Generation, WritingSession } from "./Generation.jsx";
import { providers } from "./generation.js";
import { sponsoredWrite, tooLong as tooLongForSponsor, useSponsoredAI } from "./sponsored.js";
import { Picker } from "./Picker.jsx";
import "./apply-sheet.css";

const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"], count = n => words[n] || String(n);
const filled = value => Array.isArray(value) ? value.length > 0 : !!value?.trim();
// "The country for which you applied" says little on its own a month later.
const where = key => { const [, code] = /^permit:[\w-]+:([A-Z]{2})$/.exec(key) || []; return code ? " (" + new Intl.DisplayNames(["en"], { type:"region" }).of(code) + ")" : ""; };
const list = items => new Intl.ListFormat("en", { type:"conjunction" }).format(items);

const Pills = ({ label, options, value, several, choose }) => <div className="pills" role="group" aria-label={label}>
  {options.map(option => {
    const [key, title] = Array.isArray(option) ? option : [option, option], on = several ? value?.includes(key) : value === key;
    return <button type="button" key={key} aria-pressed={!!on} onClick={() => choose(several ? on ? value.filter(one => one !== key) : [...value || [], key] : on ? "" : key)}>{title}</button>;
  })}
</div>;

// The employer's small print. It's their text, so it stays text.
function Note({ field:{ note, links } }) {
  if (!note && !links.length) return null;
  const read = links.map(({ href, text }) => <a key={href} href={href} target="_blank" rel="noreferrer">{text}</a>);
  return note.length < 180 ? <p className="small">{note} {read}</p> : <details><summary>Their note</summary><p className="small">{note} {read}</p></details>;
}

function Question({ field, value, draft, waiting, change, job, profile }) {
  const { label, type, options } = field, id = React.useId(), wrong = type === "long" && value ? doubts(field, value, job, profile) : [];
  const few = options.length && options.length < 9 && options.every(option => option.length < 90);
  return <div className="ask" data-draft={draft && filled(value) ? "" : undefined}>
    <label htmlFor={options.length ? undefined : id}>{label}</label>
    <Note field={field} />
    {type === "many" || few ? <Pills label={label} options={options} value={value} several={type === "many"} choose={change} /> :
      type === "one" ? <Picker label={label} value={value || ""} options={[["", "Choose one"], ...options]} onChange={change} /> :
      type === "long" ? <textarea id={id} rows={4} maxLength={8000} value={value || ""} placeholder={waiting ? "Drafting from your résumé…" : ""} data-waiting={waiting ? "" : undefined} onChange={event => change(event.target.value)} /> :
      <input id={id} maxLength={1000} value={value || ""} onChange={event => change(event.target.value)} />}
    {draft && filled(value) && !wrong.length && <p className="small">{draft.quote ? <>Your résumé says “{draft.quote}”.</> : "Drafted from your résumé. Change anything."}</p>}
    {wrong.length > 0 && <p className="small" role="status">Check this: your résumé doesn’t mention {wrong.join(", ")}.</p>}
  </div>;
}

// The connection is optional. Each batch starts with a fresh, editable preview.
function DraftOffer({ fields, job, posting, profile, reviewing, setReviewing, receive, waiting, setWaiting }) {
  const { config } = useContext(WritingSession), provider = config && providers[config.provider].name;
  const hosted = useSponsoredAI();
  const pending = useRef(null);
  const [error, setError] = useState("");
  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setWaiting(false);
    setReviewing(null);
    setError("");
  }
  useEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, []);
  useEffect(() => {
    if (reviewing && !reviewing.hosted && reviewing.config !== config) cancel();
  }, [config]);
  function review(sponsored) {
    setError("");
    setReviewing({ ...draftRequest(fields, posting, job, profile), fields, hosted:sponsored, config:sponsored ? null : config });
  }
  const destination = reviewing?.hosted ? "JustHireMe" : provider;
  const tooLong = reviewing && (reviewing.hosted ? tooLongForSponsor("Application answers", reviewing.source) : reviewing.source.length > 48000);
  async function send() {
    if (pending.current || tooLong || !reviewing?.source.trim() || (!reviewing.hosted && reviewing.config !== config)) return;
    const stop = pending.current = new AbortController(), timer = setTimeout(() => stop.abort(), 60000);
    setWaiting(true);
    setError("");
    try {
      const found = await draftAnswers(reviewing, profile, config, stop.signal, sponsoredWrite);
      if (pending.current !== stop || stop.signal.aborted) return;
      receive(found);
      setReviewing(null);
    } catch (err) {
      if (pending.current === stop) setError(stop.signal.aborted ? "The request timed out. You can still answer by hand." :
        err?.constructor === Error ? err.message : "The drafts didn’t arrive. You can still answer by hand.");
    } finally {
      clearTimeout(timer);
      if (pending.current === stop) { pending.current = null; setWaiting(false); }
    }
  }
  if (reviewing) return <div className="offer review">
    <p>{reviewing.hosted ? <>JustHireMe sends this text through Neon AI Gateway. Databricks may keep it for safety for up to 30 days. <a href="/web-privacy/" target="_blank" rel="noreferrer">Privacy details</a></> : "Your browser sends this text directly to " + provider + " using your account."} Remove anything you don’t want to share.</p>
    <label>Text to send<textarea rows={7} spellCheck={false} value={reviewing.source} readOnly={waiting} onChange={event => setReviewing({ ...reviewing, source:event.target.value })} /></label>
    {tooLong && <p role="alert">Shorten your résumé or the job description. Keep the numbered questions.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="pills">
      <button type="button" disabled={waiting || tooLong || !reviewing.source.trim()} onClick={send}>{waiting ? "Drafting…" : "Send to " + destination}</button>
      <button type="button" className="cancel" onClick={cancel}>Cancel</button>
    </div>
  </div>;
  if (!fields.length) return null;
  return <>
    {(hosted || provider) && <div className="offer">
      <p>{hosted ? "JustHireMe offers free AI drafts" : "Your AI provider can draft answers"} for {fields.length === 1 ? "one question" : fields.length + " questions"}. Check the text before sending. You can edit each draft.</p>
      {hosted && <button type="button" onClick={() => review(true)}>Review with JustHireMe</button>}
      {provider && <button type="button" onClick={() => review(false)}>Review with {provider}</button>}
    </div>}
    <details className="connect"><summary>{provider ? "Manage my AI connection" : "Use my own AI provider (optional)"}</summary>
      <Generation idle="Write answers with your account" />
    </details>
  </>;
}

export function ApplySheet({ job, board, close, myself }) {
  // Switching jobs must discard any previous file choice, prompt and answers.
  return <Application key={job.id} job={job} board={board} close={close} myself={myself} />;
}

function Application({ job, board, close, myself }) {
  const { profile, original } = board;
  const [saved, setSaved] = useState(null), [posting, setPosting] = useState(), [broken, setBroken] = useState("");
  const [answers, setAnswers] = useState({}), [allow, setAllow] = useState({}), [drafts, setDrafts] = useState(null);
  const [reviewing, setReviewing] = useState(null), [waiting, setWaiting] = useState(false), [attachment, setAttachment] = useState(null);
  const [opening, setOpening] = useState(false), [error, setError] = useState("");
  const work = useMemo(() => ({ ...job, countries:countriesOf(job) }), [job]), typed = useRef(new Set());
  useEffect(() => {
    const stop = new AbortController();
    readKept().then(setSaved);
    readPosting(job, AbortSignal.any([stop.signal, AbortSignal.timeout(15000)]))
      .then(found => { if (!stop.signal.aborted) setPosting(found); })
      .catch(() => { if (!stop.signal.aborted) setBroken("Couldn’t read " + job.company + "’s form."); });
    return () => stop.abort();
  }, [job.id]);

  const plan = useMemo(() => posting && saved && planForm(posting, work, profile, saved), [posting, work, profile, saved]);
  const pick = settle => plan ? plan.filter(field => field.settle === settle) : [];
  const asks = pick("ask"), notices = pick("notice"), personal = pick("personal").length > 0, yours = pick("form");
  const toDraft = asks.filter(field => field.draft && !filled(answers[field.id]));
  const acceptsFile = plan?.some(field => field.id === "resume" && field.type === "file");
  const canAttach = acceptsFile && attachable(original), attach = canAttach && attachment === original;
  function receive(found) {
    // While a request was away, the applicant could have written or cleared an answer.
    const fresh = new Map([...found].filter(([id]) => !typed.current.has(id)));
    setDrafts(fresh);
    setAnswers(now => ({ ...Object.fromEntries([...fresh].map(([id, { value }]) => [id, value])), ...now }));
  }
  async function open() {
    if (opening || reviewing || waiting) return;
    setOpening(true);
    setError("");
    try {
      const now = new Date().toISOString(), chosen = Object.fromEntries(Object.entries(allow).filter(([, value]) => value).map(([key, value]) => ["allow:" + key, { value, label:{ personal:"Gender, race and similar", notices:"Privacy notices" }[key], at:now }]));
      const fields = planForm(posting, work, profile, { ...saved, ...chosen }).map(field =>
        field.settle === "ask" && filled(answers[field.id]) ? { ...field, answer:{ value:answers[field.id], check:drafts?.get(field.id)?.value === answers[field.id] } } : field);
      await openFilled(job, fields, board, attach);
      await keepAnswers({ ...chosen, ...kept(asks.filter(field => !drafts?.has(field.id)).map(({ id, key, label }) => ({ key, label, value:answers[id] })), now) }).catch(() => {});
      close();
    } catch (err) {
      setOpening(false);
      setError(err?.constructor === Error ? err.message : "Couldn’t open the form. You can still open it yourself.");
    }
  }

  const leave = <a className="pill soft" href={job.url} target="_blank" rel="noopener noreferrer" onClick={myself}>Open the form myself</a>;
  const plainSheet = (title, ...children) => <Sheet title={title} close={close} className="apply-sheet">{children}</Sheet>;
  if (broken) return plainSheet(broken, <p key="a">Nothing was filled in or sent.</p>, <div key="b" className="sheet-actions">{leave}</div>);
  if (posting === null) return plainSheet(job.company + " isn’t showing a form for this job", <p key="a">It may have closed. Nothing was filled in or sent.</p>, <div key="b" className="sheet-actions"><a className="pill black" href={job.url} target="_blank" rel="noopener noreferrer" onClick={close}>Open the job’s page</a></div>);
  if (!plan) return plainSheet("Reading " + job.company + "’s form", <p key="a" className="reading" role="status">Seeing which answers it needs…</p>);

  const things = asks.length + !!notices.length + personal;
  const ready = pick("done").filter(field => field.id !== "country");
  const left = asks.filter(field => !filled(answers[field.id])).length + (personal && !allow.personal) + (notices.length > 0 && !allow.notices);
  const theirs = yours.filter(field => field.id !== "resume" || !attach).map(field => field.label.length > 60 ? field.label.slice(0, 56).replace(/\s+\S*$/, "") + "…" : field.label);
  const remembered = Object.entries(saved).filter(([key]) => key !== "allow:ai");
  const title = things ? count(things) + (things === 1 ? " thing" : " things") + " before " + job.company + "’s form" : "Review " + job.company + "’s form";
  return <Sheet title={title} close={opening ? () => {} : close} className="apply-sheet" editor changed={typed.current.size > 0}>
    <p>Review your answers here. You’ll press submit yourself on Greenhouse.</p>
    {ready.length > 0 && <details className="kept"><summary>Check {ready.length} {ready.length === 1 ? "answer" : "answers"} from your profile and saved choices</summary>
      <ul>{ready.map(({ id, label, answer }) => <li key={id}><span>{label}<b>{[].concat(answer.value).join(", ")}</b></span></li>)}</ul>
      <p className="small">You can change these on the employer’s form.</p>
    </details>}
    {!drafts && (reviewing || toDraft.length > 0) && <DraftOffer fields={toDraft} job={job} posting={posting} profile={profile}
      reviewing={reviewing} setReviewing={setReviewing} receive={receive} waiting={waiting} setWaiting={setWaiting} />}
    {drafts && <p className="small" role="status">{drafts.size ? "Check the orange answers against your résumé and edit anything that isn’t accurate." : "No usable drafts came back. Write your own answers below."}</p>}
    {ownWords(plan, posting) && asks.some(field => field.type === "long") && <p className="small">{job.company} has a rule about AI in applications, so the writing here is all yours.</p>}
    {asks.map(field => <Question key={field.id} field={field} value={answers[field.id]} draft={drafts?.get(field.id)?.value === answers[field.id] ? drafts?.get(field.id) : null} waiting={waiting && field.draft} job={job} profile={profile}
      change={value => { typed.current.add(field.id); setAnswers(now => ({ ...now, [field.id]:value })); }} />)}
    {personal && <div className="ask"><label>Gender, race and similar questions</label><p className="small">We’ll do the same on every form from now on.</p>
      <Pills label="Gender, race and similar questions" value={allow.personal} choose={personal => setAllow(now => ({ ...now, personal }))} options={[["decline", "Prefer not to say, on all of them"], ["form", "I’ll answer on the form"]]} /></div>}
    {notices.length > 0 && <div className="ask"><label>Privacy notices</label><p className="small">Boxes about how an employer uses your data. We mark them orange, so you can read each one.</p>
      <Pills label="Privacy notices" value={allow.notices} choose={notices => setAllow(now => ({ ...now, notices }))} options={[["yes", "Tick them for me"], ["form", "I’ll tick them myself"]]} /></div>}
    {canAttach && <div className="ask attachment">
      <label><input type="checkbox" checked={attach} onChange={e => setAttachment(e.target.checked ? original : null)} />Attach my original résumé</label>
      <p className="small">Greenhouse uploads {original.name} as soon as the form opens, before you submit. Leave this unchecked to choose a different file there.</p>
    </div>}
    {theirs.length > 0 && <p className="small">Only you can do {theirs.length === 1 ? "this one" : "these"}, on the form itself: {(list(theirs) + ".").replace(/…\.$/, "…")}</p>}
    {remembered.length > 0 && <details className="kept"><summary>{remembered.length} {remembered.length === 1 ? "answer" : "answers"} kept from before</summary>
      <ul>{remembered.map(([key, { label, value }]) => <li key={key}><span>{label}{where(key)}<b>{key.startsWith("allow:") ? { decline:"Prefer not to say", form:"I’ll do it on the form", yes:"Tick them for me" }[value] || "Allowed" : [].concat(value).join(", ")}</b></span>
        <button type="button" onClick={() => forgetAnswer(key).then(readKept).then(setSaved)} aria-label={"Forget: " + label}>Forget</button></li>)}</ul></details>}
    {left > 0 && <p className="small">{left === 1 ? "One answer is" : left + " answers are"} still blank. You can finish on Greenhouse.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="sheet-actions">
      <button type="button" className="primary" disabled={opening || waiting || !!reviewing} onClick={open}>{opening ? "Opening…" : "Open and fill form"}</button>
      {!opening && leave}
    </div>
  </Sheet>;
}
