import { displayPay } from "../src/jobs/pay.js";
import { recentRates } from "../src/jobs/currency.js";
import { jobPath } from "../src/jobs/publicLinks.js";
import { freshJobs } from "../src/jobs/freshness.js";
import { postingKey, publicId } from "../src/jobs/openingLinks.js";
import { reviewed } from "../src/jobs/reviewed.js";
import { countryCode, readPlaces } from "../src/jobs/places.js";

export const base = "https://justhireme.ai";
const shareImage = base + "/board-share.png?v=2";
const shareAlt = "JustHireMe — Find jobs that fit your résumé.";
const entities = {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"};
export const escape = value => String(value ?? "").replace(/[&<>"']/g,ch=>entities[ch]);
const schema = data => JSON.stringify(data).replaceAll("<","\\u003c");
const pageSize = 60;
const pagePath = n => n===1 ? "/openings" : "/openings/page/"+n;
const routes = ["/","/about/","/how-it-works/","/web-privacy/","/desktop/","/ios/"];
const org = {"@type":"Organization","@id":base+"/#organization",name:"JustHireMe",url:base+"/",
  logo:base+"/icon-512.png",sameAs:["https://github.com/vasu-devs/JustHireMe"]};

export function page(path,title,summary,content,structured={},noindex=false) {
  const canonical=base+path;
  const data={"@context":"https://schema.org","@type":"WebPage",publisher:org,url:canonical,name:title,description:summary,...structured};
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta name="referrer" content="no-referrer"><meta name="theme-color" content="#ffffff">'+
    (routes.includes(path) ? '<script defer src="/pageviews.js"></script>' : '')+
    '<title>'+escape(title)+'</title><meta name="description" content="'+escape(summary)+'">'+
    (noindex ? '<meta name="robots" content="noindex,follow">' : '<link rel="canonical" href="'+escape(canonical)+'">')+
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/icon-96.png" sizes="96x96"><link rel="apple-touch-icon" href="/apple-touch-icon.png">'+
    '<link rel="alternate" type="application/rss+xml" title="New openings" href="/jobs.xml"><link rel="stylesheet" href="/info.css">'+
    '<meta property="og:type" content="website"><meta property="og:site_name" content="JustHireMe"><meta property="og:title" content="'+escape(title)+'">'+
    '<meta property="og:description" content="'+escape(summary)+'"><meta property="og:url" content="'+escape(canonical)+'">'+
    '<meta property="og:image" content="'+shareImage+'"><meta property="og:image:alt" content="'+shareAlt+'">'+
    '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'+
    '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:creator" content="@vasu_devs">'+
    '<meta name="twitter:image" content="'+shareImage+'"><meta name="twitter:image:alt" content="'+shareAlt+'">'+
    '<script type="application/ld+json">'+schema(data)+'</script></head><body>'+
    '<header><a href="/"><img src="/shortlist.svg" width="166" height="40" alt="JustHireMe"></a><nav aria-label="Main"><a href="/openings">Open jobs</a><a class="action" href="/#profile">My profile</a></nav></header>'+
    '<main>'+content+'</main><footer><a href="/">Job board</a><a href="/how-it-works/">How it works</a><a href="/about/">About</a><a href="/web-privacy/">Web privacy</a><a href="/#post-job">Post a job</a><a href="/#sponsor">Sponsor</a><a href="/jobs.xml">RSS</a></footer></body></html>';
}

// Only state an address the employer gave: one or more cities, each with its
// country or state written out. Remote eligibility cannot be inferred, so
// remote roles carry none.
export function structuredJob(job) {
  const {places,mode,stated}=readPlaces(job.location);
  if (job.workplace==="Remote" || mode==="Remote" || !stated || !places.length || places.length>10 || places.some(place=>!place.city || !place.country) ||
      !job.description || !job.posted) return {};
  const sites=places.map(({city,country})=>({"@type":"Place",address:{"@type":"PostalAddress",addressLocality:city,addressCountry:countryCode(country)}}));
  const type={"Full-time":"FULL_TIME","Part-time":"PART_TIME","Contract":"CONTRACTOR","Internship":"INTERN","Temporary":"TEMPORARY"}[job.commitment];
  return {"@type":"JobPosting",title:job.title,description:"<p>"+escape(job.description).replaceAll("\n","<br>")+"</p>",
    datePosted:job.posted, ...(job.expires ? {validThrough:job.expires} : {}), ...(type ? {employmentType:type} : {}),
    hiringOrganization:{"@type":"Organization",name:job.company},jobLocation:sites.length===1 ? sites[0] : sites};
}

function verified(job) {
  if (job.stale) return false;
  if (job.provider==="reviewed") return reviewed.some(row=>row.id===job.id && row.url===job.url);
  const key=postingKey(job.url);
  return key && key.slug===job.source && key.provider===job.provider && publicId(key)===job.id;
}
// Listings that were confirmed in the last collection and link to the employer.
export function landingPages(jobs) {
  return jobs.filter(verified).sort((a,b)=>Date.parse(b.posted)-Date.parse(a.posted)||a.id.localeCompare(b.id));
}

const date = value => new Date(value).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const xml = '<?xml version="1.0" encoding="UTF-8"?>';
// Public pages and feeds are shared, so they use US dollars for every visitor.
const summary = (job, exchange) => [...new Set([job.company,job.location,job.workplace,job.commitment,displayPay(job,{exchange}).label].filter(v=>v && v!=="Not listed" && v!=="Other"))].join(" · ");
const missing = () => ({status:404,body:page("/openings","Opening unavailable · JustHireMe","This link is no longer active.",
  '<h1>Opening unavailable</h1><p>The role may have closed or the address may have changed.</p><a class="action" href="/openings">Browse current jobs</a>',{},true)});

// Read only what the page shows: one record for a job, the index for the rest.
export async function publicPage({view,slug,number}, catalog, now=Date.now()) {
  const {meta}=catalog, exchange=recentRates(meta.exchange,now);
  if (view==="job") {
    const [job]=freshJobs([await catalog.listing(slug)].filter(Boolean),meta.retentionDays,now);
    return {rows:job ? [job] : [],...renderJob(job,meta.checked,exchange)};
  }
  const rows=freshJobs(await catalog.index(),meta.retentionDays,now);
  return {rows,...renderList({view,number},rows,meta.checked,exchange)};
}

function renderList({view,number}, jobs, checked, exchange) {
  const pages=Math.max(1,Math.ceil(jobs.length/pageSize));
  if (view==="sitemap") {
    const paths=[...routes,...Array.from({length:pages},(_,i)=>pagePath(i+1)),...jobs.map(jobPath)];
    return {type:"application/xml",body:xml+'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
      paths.map(path=>'<url><loc>'+escape(base+path)+'</loc></url>').join("\n")+'</urlset>'};
  }
  if (view==="rss") {
    return {type:"application/rss+xml",body:xml+'<rss version="2.0"><channel><title>JustHireMe · Latest jobs</title><link>'+base+
      '/openings</link><description>Recent openings from public employer boards.</description><lastBuildDate>'+new Date(checked).toUTCString()+'</lastBuildDate>'+
      jobs.slice(0,40).map(job=>'<item><title>'+escape(job.title+" at "+job.company)+'</title><link>'+base+jobPath(job)+'</link><guid>'+base+jobPath(job)+
        '</guid><pubDate>'+new Date(job.posted).toUTCString()+'</pubDate><description>'+escape(summary(job,exchange))+'</description></item>').join("")+'</channel></rss>'};
  }
  const n=Number(number||1);
  if (view!=="directory" || !Number.isInteger(n) || n<1 || n>pages || number && String(n)!==number) return missing();
  const rows=jobs.slice((n-1)*pageSize,n*pageSize);
  const pager='<nav class="pager" aria-label="Job pages">'+(n>1 ? '<a href="'+pagePath(n-1)+'">← Newer jobs</a>' : "")+
    '<span>Page '+n+' of '+pages+'</span>'+(n<pages ? '<a href="'+pagePath(n+1)+'">Older jobs →</a>' : "")+'</nav>';
  return {body:page(pagePath(n),"Current job openings"+(n>1 ? " · Page "+n : "")+" | JustHireMe",
    "Browse recent roles from employer career pages, see requirements and apply directly with the hiring company.",
    '<h1>Open jobs</h1><p>'+jobs.length.toLocaleString("en-US")+' openings · Checked '+date(checked)+
    '</p><div class="actions"><a class="action" href="/">Search and filter</a><a href="/#post-job">Post a job</a><a href="/jobs.xml">RSS feed</a></div>'+
    '<ol class="jobs">'+rows.map(job=>'<li><a href="'+jobPath(job)+'"><strong>'+escape(job.title)+'</strong><span>'+escape(summary(job,exchange))+
    '</span><time datetime="'+escape(job.posted)+'">'+date(job.posted)+'</time></a></li>').join("")+'</ol>'+pager,
    {"@type":"CollectionPage",mainEntity:{"@type":"ItemList",itemListElement:rows.map((job,i)=>({"@type":"ListItem",position:i+1,url:base+jobPath(job),name:job.title+" at "+job.company}))}})};
}

function renderJob(job, checked, exchange) {
  if (!job) return missing();
  const title=job.title+" at "+job.company;
  const byline=summary(job,exchange), {date:asOf,label}=displayPay(job,{exchange});
  const description=title+byline.slice(job.company.length)+". View requirements and apply on the employer’s site.";
  return {body:page(jobPath(job),title+" | JustHireMe",description,
    '<a href="/openings">← All openings</a><h1>'+escape(job.title)+'</h1><p class="byline">'+escape(byline)+'</p>'+
    (job.pay && (asOf || !label) ? '<p>Listed as '+escape(job.pay)+(asOf ? ' · USD estimate, '+date(asOf) : '')+'</p>' : '')+
    '<p>Posted '+date(job.posted)+(job.expires ? " · Listed until "+date(job.expires) : "")+'</p><div class="actions">'+
    '<a class="action" rel="noopener noreferrer" href="'+escape(job.url)+'">Apply at '+escape(job.company)+' ↗</a>'+
    '<a href="/#job/'+encodeURIComponent(job.id)+'">Match my profile and draft an application</a></div>'+
    '<h2>Job description</h2><div class="posting">'+escape(job.description)+'</div>'+
    '<p class="end">Checked '+date(checked)+'. The employer confirms availability. <a href="/#contact">Report a change</a></p>',structuredJob(job))};
}
