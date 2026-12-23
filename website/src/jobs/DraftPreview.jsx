import React from "react";
import { sections } from "./fit.js";
import { headingParts, isMarked, looksLikeHeading, unmark } from "./entries.js";

const work = "experience|work experience|professional experience|employment history|projects|selected projects|education";
const entries = new RegExp("^(?:" + work + ")$", "i");
const headings = new Set(["Profile", "Skills", "Summary", "Professional summary", "Technical skills", "Awards", "Certifications",
  ...work.split("|"), ...Object.values(sections)].map(s => s.toLowerCase()));

// The text of a document, line by line, with what each line is. The preview,
// the PDF, Word and print all draw from this, so they always agree.
export function documentLines(kind, text) {
  const cv = kind === "Résumé" || kind === "CV";
  let section = "", top = true;
  return text.split(/\r?\n/).map((text, i, all) => {
    if (!cv) return { text, type:"body" };
    const label = text.trim().replace(/:$/, "").toLowerCase();
    if (headings.has(label)) { section = label; top = false; return { text:text.trim().replace(/:$/, ""), type:"heading" }; }
    if (!text.trim()) { if (i) top = false; return { text:"", type:"space" }; }
    if (i === 0) return { text, type:"name" };
    if (top) return { text, type:"contact" };
    if (isMarked(text)) return { text:unmark(text), type:"point" };
    if (entries.test(section) && (isMarked(all[i + 1] || "") || looksLikeHeading(text, /project/.test(section) ? "projects" : "experience"))) {
      const { title, detail, dates } = headingParts(text);
      if (title) return { text, type:"entry", title, detail, dates };
    }
    return { text, type:"body" };
  });
}

export function Lines({ lines }) {
  return lines.map(({ text, type, title, detail, dates }, i) => type === "entry" ?
    <div key={i} className="line-entry"><span><strong>{title}</strong>{detail && " · " + detail}</span>{dates && <span className="line-dates">{dates}</span>}</div> :
    <div key={i} className={"line-" + type}>{type === "point" && <span className="line-mark">• </span>}{type === "point" ? <span>{text}</span> : text || "\u00a0"}</div>);
}

export function DraftPreview({ kind, text }) {
  const message = kind === "Cold email" || kind === "X DM";
  return <article className={"draft-preview" + (message ? " message-preview" : "")} aria-label={kind + " preview"}>
    <Lines lines={documentLines(kind, text)} />
  </article>;
}
