// Independently monitor official careers pages for new and migrated hiring
// platforms. A link is an onboarding lead only. It is never followed and can
// neither change an existing application destination nor enter the catalog.
import {sources} from "./boards.js";
import {workdaySites} from "../src/jobs/employerLinks.js";

const pages = {
  Razorpay:"https://razorpay.com/careers/",
  Postman:"https://www.postman.com/company/careers/",
  BrowserStack:"https://www.browserstack.com/careers",
  Freshworks:"https://www.freshworks.com/company/careers/",
  Groww:"https://groww.in/careers",
  CleverTap:"https://clevertap.com/careers/",
  MoEngage:"https://www.moengage.com/careers/",
  Haptik:"https://www.haptik.ai/careers",
  Jar:"https://www.myjar.app/careers",
  Linear:"https://linear.app/careers",
  Supabase:"https://supabase.com/careers",
  Meesho:"https://www.meesho.io/jobs",
  Atlan:"https://atlan.com/careers/",
  PhonePe:"https://www.phonepe.com/careers/",
  Juspay:"https://juspay.io/careers",
  CRED:"https://careers.cred.club/",
  Headout:"https://www.headout.com/careers/",
  Rupeek:"https://rupeek.com/careers",
  Deel:"https://www.deel.com/careers/",
};

const patterns = [
  ["greenhouse",/^(?:boards|job-boards(?:\.eu)?)\.greenhouse\.io\/([\w-]+)$/],
  ["ashby",/^jobs\.ashbyhq\.com\/([\w-]+)$/],
  ["lever",/^jobs\.lever\.co\/([\w-]+)$/],
  ["smartrecruiters",/^(?:careers|jobs)\.smartrecruiters\.com\/([\w-]+)$/],
  ["workday",/^([\w-]+)\.wd\d+\.myworkdayjobs\.com\/[\w-]+$/],
  ["recruitee",/^([\w-]+)\.recruitee\.com\/[\w-]+$/],
  ["workable",/^apply\.workable\.com\/([\w-]+)$/],
  ["freshteam",/^([\w-]+)\.freshteam\.com\/jobs$/],
  ["darwinbox",/^([\w-]+)\.darwinbox\.in\/ms$/],
  ["kula",/^careers\.kula\.ai\/([\w-]+)$/],
  ["jazzhr",/^([\w-]+)\.applytojob\.com\/apply$/],
  ["deel",/^jobs\.deel\.com\/([\w-]+)$/],
];

export function boardLinks(html, company) {
  const links = new Map();
  for (const [,path] of html.replaceAll("\\/","/").matchAll(/https:\/\/([\w.-]{1,120}\/[\w-]{1,70})(?=[/?"'&#\s<]|$)/g)) {
    for (const [provider,pattern] of patterns) {
      const slug = pattern.exec(path)?.[1];
      if (!slug) continue;
      const board = sources.find(s=>s.provider===provider && s.slug.toLowerCase()===slug.toLowerCase());
      const verified = board?.company===company && (provider!=="workday" || workdaySites[slug]===path);
      links.set(provider+":"+slug,{provider,slug,path,review:!verified});
      if (links.size===10) return [...links.values()];
    }
  }
  return [...links.values()];
}

async function inspect(company,url,signal) {
  const res = await fetch(url,{redirect:"error",signal:AbortSignal.any([signal,AbortSignal.timeout(5500)])});
  if (!res.ok || !res.headers.get("content-type")?.includes("text/html")) throw Error("Unavailable");
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size>3000000) throw Error("Oversized");
    chunks.push(chunk);
  }
  return boardLinks(Buffer.concat(chunks).toString(),company);
}

export async function discoverCareers() {
  const signal=AbortSignal.timeout(22000);
  const queue=Object.entries(pages).values(), review=[], unavailable=[], unresolved=[];
  async function worker() {
    for (const [company,url] of queue) {
      try {
        if (signal.aborted) throw Error("Deadline");
        const links = await inspect(company,url,signal);
        if (!links.length) unresolved.push(company);
        for (const candidate of links) if (candidate.review) review.push({company,url,...candidate});
      } catch { unavailable.push(company); }
    }
  }
  await Promise.all([worker(),worker()]);
  return {pages:Object.keys(pages).length,review,unavailable,unresolved};
}
