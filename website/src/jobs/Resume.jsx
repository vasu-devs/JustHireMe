import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import "./resume.css";
import { Icon } from "./Icon.jsx";
import { entryLimit, headingParts, readEntries, takeDates, tidyDates, unmark, writeEntries } from "./entries.js";
import { skillLimit, skillText } from "./resume.js";

// A résumé that is its own editor: you fix a word by pressing it.
// Each part names its three fields: in full, as a hint, and in short on a button.
const parts = {
  experience:{ name:"Work", add:"Add a job", title:["Job title"], detail:["Employer and place", "Employer, place", "employer"], dates:["Dates", "Mar 2022 – Present"] },
  projects:{ name:"Projects", add:"Add a project", title:["Project"], detail:["Role or tools", "Role or tools", "role"], dates:["Dates", "2024"] },
  education:{ name:"Education", add:"Add a course", title:["Course"], detail:["School and place", "School, place", "school"], dates:["Dates", "2019 – 2022"] },
  certificates:{ name:"Certificates", add:"Add a certificate", title:["Certificate"], detail:["Issuer"], dates:["Date", "2024"] },
  awards:{ name:"Awards", add:"Add an award", title:["Award"], detail:["Who gave it", "Who gave it", "issuer"], dates:["Date", "2024"] },
};
// Finds the words to mark in a line. Without one, nothing is marked.
export const Marks = createContext(null);
export const Notes = createContext(null);
const kinds = Object.keys(parts), plain = text => text.replace(/\s+/g, " ").trim();
// A press lands where it was aimed: nothing above it folds away until it has.
const settled = act => setTimeout(act, 180);

// Words that become a box when pressed, in the same place and the same letters.
// The hidden copy in data-text gives the box its size in every browser.
function Line({ value = "", save, label, hint = label, className = "", required, paragraphs, max = 600, id, mode, fill = "off", enter, erase, left, marked }) {
  const [text, setText] = useState(value), box = useRef(null), kept = useRef(value), now = useRef(), find = useContext(Marks);
  const pieces = marked && find ? find(text) : [], seen = {};
  now.current = { text, save };
  useEffect(() => { if (value === kept.current) return; kept.current = value; setText(value); }, [value]);
  function keep() {
    const next = now.current.text.trim();
    if (next === kept.current) return;
    if (required && !next) return setText(kept.current);
    kept.current = next;
    now.current.save(next);
  }
  // Someone may leave halfway through a word. It is kept while the browser asks if they're sure.
  useEffect(() => {
    const leaving = event => { if (now.current.text.trim() !== kept.current) { event.preventDefault(); keep(); } };
    const hidden = () => document.hidden && keep();
    addEventListener("beforeunload", leaving);
    addEventListener("pagehide", keep);
    document.addEventListener("visibilitychange", hidden);
    return () => { removeEventListener("beforeunload", leaving); removeEventListener("pagehide", keep); document.removeEventListener("visibilitychange", hidden); keep(); };
  }, []);
  function press(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      now.current.text = kept.current;
      setText(kept.current);
      box.current.blur();
    } else if (event.key === "Enter" && !paragraphs) {
      event.preventDefault();
      if (enter) enter(text.trim()); else box.current.blur();
    } else if (event.key === "Backspace" && !text && erase) {
      event.preventDefault();
      erase();
    }
  }
  // The marks lie under the words. Their own copy of the text stays out of the page, so a search finds each word once.
  return <span className={"line " + className} data-text={text || hint} data-empty={!text || undefined}>
    {pieces.length > 0 && <span className="under" aria-hidden="true">{pieces.map(({ text, skill }, i) => skill === undefined ? <i key={"i" + i} data-t={text} /> :
      <i key={skill + "-" + (seen[skill] = (seen[skill] || 0) + 1)} className={"ink m" + skill} data-t={text} />)}</span>}
    <textarea ref={box} rows={1} value={text} aria-label={label} placeholder={hint} required={required} maxLength={max} data-id={id} inputMode={mode} autoComplete={fill} autoCapitalize={mode && "none"}
      enterKeyHint={enter || paragraphs ? "enter" : "done"} spellCheck={max > 1000}
      onChange={event => setText(event.target.value)} onKeyDown={press} onBlur={() => { keep(); left?.(now.current.text.trim()); }} />
  </span>;
}

let made = 0;
// Several details read as a list, as someone would write them.
const spoken = parts => ({ ...parts, detail:parts.detail.replaceAll(" · ", ", ") });
const rowsOf = (text, kind) => readEntries(text, kind).map(({ heading, points }) => ({ id:++made, heading, ...spoken(headingParts(heading)), points:points.map(line => ({ id:++made, line })) }));
// A heading nobody touched goes back exactly as it was read.
const headingOf = row => row.changed ? [row.title, row.detail, row.dates].filter(Boolean).join(" · ") : row.heading;
const textOf = rows => writeEntries(rows.map(row => ({ heading:headingOf(row), points:row.points.map(point => point.line).filter(Boolean) })).filter(row => row.heading || row.points.length), entryLimit);
const blankRow = () => ({ id:++made, heading:"", title:"", detail:"", dates:"", points:[], asks:"title detail dates" });
const isBlank = row => !headingOf(row) && !row.points.some(point => point.line);

function Part({ kind, value = "", start, save, refuse, emptied }) {
  const note = useContext(Notes);
  const part = parts[kind], box = useRef(null), written = useRef(value);
  // A part someone just asked for starts with an empty row, ready to type in.
  const [rows, setRows] = useState(() => start && !value.trim() ? [blankRow()] : rowsOf(value, kind)), held = useRef(rows);
  const wanted = useRef(start && !value.trim() ? rows[0].id + "-title" : null);
  function show(list) { held.current = list; setRows(list); }
  useEffect(() => {
    if (value === written.current) return;
    written.current = value;
    show(rowsOf(value, kind));
  }, [value]);
  useLayoutEffect(() => {
    const field = wanted.current && box.current?.querySelector('[data-id="' + wanted.current + '"]');
    wanted.current = null;
    field?.focus();
    field?.setSelectionRange(field.value.length, field.value.length);
  });

  function update(list, focus) {
    wanted.current = focus;
    show(list);
    if (!list.length) emptied();
    const { text, dropped } = textOf(list);
    if (dropped) return refuse("This part is full. Shorten something and it will save.");
    if (text === written.current) return;
    written.current = text;
    save(text);
  }
  const edit = (id, change, focus) => update(held.current.map(row => row.id === id ? { ...row, ...change(row) } : row), focus);
  function insert() {
    const row = blankRow();
    update([row, ...held.current], row.id + "-title");
  }
  function setField(id, name, text) {
    edit(id, () => ({ [name]:name === "dates" && takeDates(text).range ? tidyDates(text) : plain(text), changed:true }));
  }
  // Several lines pasted into one are several points.
  function setPoint(id, at, text) {
    const lines = text.split("\n").map(line => plain(unmark(line))).filter(Boolean);
    if (lines.length) edit(id, row => ({ points:row.points.flatMap(point => point.id === at ? lines.map((line, i) => ({ id:i ? ++made : at, line })) : [point]) }));
  }
  function below(id, at) {
    const next = ++made;
    edit(id, row => {
      const i = at ? row.points.findIndex(point => point.id === at) + 1 : row.points.length;
      return { points:[...row.points.slice(0, i), { id:next, line:"" }, ...row.points.slice(i)] };
    }, next);
  }
  function erase(id, at, back) {
    const { points } = held.current.find(row => row.id === id) || {};
    if (!points?.some(point => point.id === at)) return;
    const before = points[points.findIndex(point => point.id === at) - 1];
    edit(id, () => ({ points:points.filter(point => point.id !== at) }), back && (before?.id || id + "-title"));
  }
  const remove = id => update(held.current.filter(row => row.id !== id));
  function up(id) {
    const list = held.current.slice(), i = list.findIndex(row => row.id === id);
    list.splice(i - 1, 2, list[i], list[i - 1]);
    update(list, id + "-title");
  }
  // What was being typed is kept before a button changes the rows around it.
  const button = (word, act, label) => <button type="button" key={word} aria-label={label} onClick={() => { document.activeElement.blur(); act(); }}>{word}</button>;
  function field(row, name) {
    const [label, hint] = part[name], id = row.id + "-" + name;
    if (!row[name] && !row.asks?.includes(name)) return null;
    return <Line key={id} {...{ id, label, hint }} marked={name !== "dates"} className={name} value={row[name]} max={name === "dates" ? 60 : 200} save={text => setField(row.id, name, text)}
      enter={name === "title" ? () => below(row.id) : undefined} />;
  }
  if (!rows.length) return null;
  return <section aria-label={part.name} ref={box}>
    <h2>{part.name}<button type="button" className="add" aria-label={part.add} title={part.add} onClick={insert}><Icon name="plus" /></button></h2>
    {rows.map((row, i) => <article key={row.id} onBlur={event => {
      const article = event.currentTarget;
      if (isBlank(row)) settled(() => { if (!article.contains(document.activeElement) && held.current.some(item => item.id === row.id && isBlank(item))) remove(row.id); });
    }}>
      <div className="who"><h3>{field(row, "title")}</h3>{field(row, "detail")}</div>
      {field(row, "dates")}
      {row.points.length > 0 && <ul>{row.points.map(({ id, line }, n) => <li key={id}>
        <Line id={id} value={line} marked label={"Line " + (n + 1) + (row.title && " of " + row.title)} hint="What you did, and what changed" max={1200} save={text => setPoint(row.id, id, text)}
          enter={text => text ? below(row.id, id) : erase(row.id, id, true)} erase={() => erase(row.id, id, true)} left={text => text || settled(() => erase(row.id, id))} />
        {note?.(kind + i, line)}
      </li>)}</ul>}
      <div className="tools" onMouseDown={event => event.preventDefault()}>
        {button("Add a line", () => below(row.id))}
        {["title", "detail", "dates"].map(name => !row[name] && !row.asks?.includes(name) &&
          button("Add " + (part[name][2] || part[name][0].toLowerCase()), () => edit(row.id, () => ({ asks:(row.asks || "") + name }), row.id + "-" + name)))}
        {i > 0 && button("Move up", () => up(row.id), "Move " + row.title + " up")}
        {button("Remove", () => remove(row.id), "Remove " + row.title)}
      </div>
    </article>)}
  </section>;
}

// One line of names with commas between them: typing is how a skill is added, renamed or taken off.
function SkillList({ value = "", save, refuse }) {
  const names = value.split(",").map(plain).filter(Boolean), [turn, setTurn] = useState(0);
  function put(list) {
    const all = [...new Map(list.map(plain).filter(Boolean).map(name => [name.toLowerCase(), name])).values()], text = skillText(all);
    if (text.split(", ").length < all.length) return refuse("That’s all the skills we can keep, " + skillLimit + " at most.");
    if (text !== value) save(text); else if (!document.hidden) setTurn(turn + 1);
  }
  return <section aria-label="Skills">
    <h2>Skills</h2>
    <Line key={turn} className="known" value={names.join(", ")} label="Your skills" hint="Add your skills, with commas between them" marked max={2000} save={text => put(text.split(/[,;\n]/))} />
  </section>;
}

// `change` keeps a few fields, and settles once they are kept. A `draft` is kept later, all at once.
// `aim` opens what they want next, and `wants` is where it opens.
export function Resume({ profile, change, draft, aim, aiming, wants:form }) {
  const [mine, setMine] = useState(profile), held = useRef(profile), waiting = useRef(0), failed = useRef({});
  const [said, setSaid] = useState(null), [opened, setOpened] = useState([]);
  const kept = useRef(null), byKey = useRef(false);
  // An answer to an older edit never replaces a newer one still on its way.
  useEffect(() => {
    if (waiting.current || Object.keys(failed.current).length) return;
    held.current = profile;
    setMine(profile);
  }, [profile]);
  useEffect(() => {
    if (!said || said.wrong) return;
    // Removing something by keyboard leaves nothing in hand, so hand over Undo. It stays for as long as it is held.
    if (said.before && byKey.current && document.activeElement === document.body) kept.current.querySelector("button").focus();
    const timer = setInterval(() => kept.current.contains(document.activeElement) || setSaid(null), 6000);
    return () => clearInterval(timer);
  }, [said]);
  async function keep(patch, words) {
    const before = Object.fromEntries(Object.keys(patch).map(key => [key, held.current[key] || ""])), all = { ...failed.current, ...patch };
    held.current = { ...held.current, ...patch };
    setMine(held.current);
    waiting.current++;
    try {
      await change(all);
      failed.current = {};
      setSaid({ words:words || (draft ? "Changed" : "Saved"), before:!words && before });
    } catch (error) {
      failed.current = all;
      setSaid({ words:error.message, wrong:true, again:true });
    }
    waiting.current--;
  }
  const save = field => text => keep({ [field]:text }), refuse = words => setSaid({ words, wrong:true });
  function saveLink(text) {
    const link = !text || /^https?:\/\//i.test(text) ? text.replace(/^http:/i, "https:") : "https://" + text;
    if (link && !/^https:\/\/[^\s/]+\.[^\s/]+\S*$/.test(link)) return refuse("That link doesn’t look right, so it isn’t saved.");
    keep({ portfolio:link });
  }
  const years = String(mine.years ?? "").trim(), has = kind => mine[kind]?.trim() || opened.includes(kind);
  const details = [years && years + (Number(years) === 1 ? " year" : " years"), mine.region, mine.workplace].filter(Boolean);
  const wants = [mine.goal, ...details].filter(Boolean).join(", ") || "Say what work you want";
  return <div className="cv" onClickCapture={event => { byKey.current = !event.detail; }}>
    <h1><Line value={mine.full_name} label="Your name" fill="name" required max={100} save={save("full_name")} /></h1>
    <button type="button" className="wants" title="Change the work you want" aria-label={mine.goal ? wants : undefined} aria-expanded={form && !!aiming} onClick={aim}>
      {draft ? wants : <>
        <strong>{mine.goal || "Say what work you want"}</strong>
        {details.map((part, i) => <span key={i}>{part}</span>)}
        <Icon name="edit" />
      </>}
    </button>
    {form}
    <div className="reach">
      <div><Icon name="mail" /><Line value={mine.email} label="Email" hint="Add your email" mode="email" fill="email" max={254} save={save("email")} /></div>
      <div><Icon name="phone" /><Line value={mine.phone} label="Phone" hint="Add your phone" mode="tel" fill="tel" max={40} save={save("phone")} /></div>
      <div><Icon name="link" /><Line value={mine.portfolio?.replace(/^https:\/\//, "")} label="Link" hint="Add a link" mode="url" max={500} save={saveLink} /></div>
    </div>
    <Line className="intro" value={mine.introduction} label="About you" hint="A sentence or two about you" marked paragraphs max={1800} save={save("introduction")} />
    {kinds.filter(has).map(kind => <Part key={kind} {...{ kind, refuse }} value={mine[kind]} start={opened.includes(kind)} save={save(kind)}
      emptied={() => setOpened(list => list.filter(item => item !== kind))} />)}
    <SkillList value={mine.skills} refuse={refuse} save={save("skills")} />
    {!kinds.every(has) && <div className="more-parts">
      {kinds.filter(kind => !has(kind)).map(kind => <button type="button" className="pill" key={kind} onClick={() => setOpened(list => [...list, kind])}><Icon name="plus" />{parts[kind].add}</button>)}
    </div>}
    <div className="kept" ref={kept} role={said?.wrong ? "alert" : "status"}>
      {said && <p><span>{said.words}</span>
        {said.before && <button type="button" onClick={() => keep(said.before, "Put back")}>Undo</button>}
        {said.again && <button type="button" onClick={() => keep({})}>Try again</button>}
        {said.wrong && <button type="button" aria-label="Close message" onClick={() => setSaid(null)}><Icon name="clear" /></button>}</p>}
    </div>
  </div>;
}
