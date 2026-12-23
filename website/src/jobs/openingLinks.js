import { employerLink } from "./employerLinks.js";
const hosted = /^https:\/\/(jobs\.ashbyhq\.com|jobs\.lever\.co)\/([\w-]+)\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i;

// The API and browser share these exact employer URL shapes. Never render feed HTML.
export function postingKey(url) {
  if (typeof url !== "string") return;
  const match = hosted.exec(url);
  if (match) return { provider: match[1].toLowerCase() === "jobs.lever.co" ? "lever" : "ashby", slug: match[2].toLowerCase(), id: match[3] };
  const gh = /^https:\/\/(?:job-boards(?:\.eu)?|boards)\.greenhouse\.io\/([\w-]+)\/jobs\/(\d+)(?:\?gh_jid=\2)?$/i.exec(url);
  if (gh) return { provider: "greenhouse", slug: gh[1].toLowerCase(), id: gh[2] };
  return employerLink(url);
}

export function publicId({provider,slug,id}) {
  return provider + ":" + (["ashby","lever"].includes(provider) ? "" : slug + ":") + id;
}

export const isPublicId = id => /^(ashby|lever|greenhouse|recruitee|smartrecruiters|workday|reviewed):/.test(id);
