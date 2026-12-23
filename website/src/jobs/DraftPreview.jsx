import { action } from "./compose.js";
import React from "react";
import { sections } from "./fit.js";

const headings=new Set(["Profile","Skills","Summary","Professional summary","Work experience",
  "Professional experience","Technical skills","Awards","Certifications",...Object.values(sections)]
  .map(s=>s.toLowerCase()));

export function documentLines(kind,text) {
  const cv=kind==="Résumé" || kind==="CV";
  let work = false;
  return text.split(/\r?\n/).flatMap((text,i) => {
    if (!cv) return [{text,type:"body"}];
    const label = text.trim().replace(/:$/,"").toLowerCase();
    if (headings.has(label)) {
      work = /experience|projects/.test(label);
      return [{text,type:"heading"}];
    }
    if (work && text.includes(" — ")) {
      const parts = text.split(" — ");
      const start = parts.findIndex(part => action.test(part) || /^(I|We)\b/i.test(part));
      if (start < 1) return [{text,type:"body"}];
      const title = parts.slice(0,start).join(" · ").replace(/(\d{4}) · (?=\d{4}|Present)/i,"$1–");
      const details = parts.slice(start);
      return [{text:title,type:"entry"}, ...details.map(part => ({text:"• " + part,type:"body"}))];
    }
    return [{text,type:i===0 ? "name" : "body"}];
  });
}

export function DraftPreview({kind,text}) {
  const message=kind==="Cold email" || kind==="X DM";
  return <article className={"draft-preview"+(message ? " message-preview" : "")} aria-label={kind+" preview"}>
    {documentLines(kind,text).map(({text,type},i)=>
      <div key={i} className={"line-"+type}>{text || "\u00a0"}</div>)}
  </article>;
}
