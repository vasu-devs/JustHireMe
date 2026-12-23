// Read-only release check. No collection, form submissions or model requests.
import assert from "node:assert/strict";
import {base, directory, structuredJob} from "../server/discovery.js";
import {jobPath} from "../src/jobs/publicLinks.js";

async function read(path, type, status=200) {
  const response=await fetch(base+path,{signal:AbortSignal.timeout(25000),redirect:"error"});
  assert.equal(response.status,status,path);
  assert.equal(response.headers.get("content-type")?.split(";")[0],type,path);
  return response;
}
async function html(path){
  const body=await (await read(path,"text/html")).text();
  assert.ok(body.includes('rel="canonical" href="'+base+path+'"'),path);
  assert.ok(body.includes("<h1") && body.includes("/board-share.png"),path);
  return {body,schema:JSON.parse(body.match(/type="application\/ld\+json">(.*?)<\/script>/s)[1])};
}
for (const path of ["/","/how-it-works/","/about/","/web-privacy/","/openings"]){
  const {body}=await html(path);
  if (path==="/" || path==="/about/") assert.ok(body.includes("https://www.siddhvasudev.com/"));
}
for(const n of [32,96,192,512,180,1200]){
  const path=n===180?"apple-touch-icon":n===1200?"board-share":"icon-"+n;
  const img=new DataView(await (await read("/"+path+".png","image/png")).arrayBuffer());
  assert.equal(img.getUint32(0),0x89504e47);
  assert.equal(img.getUint32(16),n);
  assert.equal(img.getUint32(20),n===1200?630:n);
}
assert.equal(new DataView(await (await read("/favicon.ico","image/vnd.microsoft.icon")).arrayBuffer()).getUint32(0),256);
assert.match(await (await read("/favicon.svg","image/svg+xml")).text(),/<svg/);
assert.equal((await (await read("/site.webmanifest","application/manifest+json")).json()).icons.length,2);
assert.match(await (await read("/robots.txt","text/plain")).text(),/Sitemap: https:\/\/justhireme.ai\/sitemap.xml/);
assert.match(await (await read("/llms.txt","text/plain")).text(),/Vasudev Siddh/);
console.log("PASS public HTML, creator, image dimensions, favicon, manifest and crawler files");

const active=directory(await (await read("/api/openings","application/json")).json());
const xml=await (await read("/sitemap.xml","application/xml")).text();
const urls=[...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
const all=new Set(urls);
assert.equal(all.size,urls.length);
assert.ok(urls.every(path=>path.startsWith(base+"/")));
assert.ok(active.jobs.length>0);
const rss=await (await read("/jobs.xml","application/rss+xml")).text();
const items=[...rss.matchAll(/<item>.*?<link>(.*?)<\/link>/gs)];
assert.equal(items.length,Math.min(active.jobs.length,40));
assert.ok(items.every(m=>all.has(m[1])));
if(active.pages>1) await html("/openings/page/2");
console.log("PASS sitemap",urls.length,"URLs,",items.length,"RSS items,",active.jobs.length,"verified jobs");
for(const structured of [true,false]){
  const job=active.jobs.find(row=>Boolean(structuredJob(row).title)===structured && all.has(base+jobPath(row)));
  assert.ok(job,"Expected an example in the current feed and sitemap");
  const {body,schema}=await html(jobPath(job));
  assert.ok(body.includes('/#job/'+encodeURIComponent(job.id)));
  assert.equal(schema["@type"],structured?"JobPosting":"WebPage");
  if(structured) {
    assert.equal(schema.hiringOrganization.name,job.company);
    assert.equal(schema.title,job.title);
    assert.ok(schema.jobLocation.address.addressCountry);
  }
  console.log("PASS",schema["@type"],schema.url);
}
for(const path of ["/openings/unknown-job--404","/openings/page/99999"])
  assert.match(await (await read(path,"text/html",404)).text(),/noindex/);
console.log("PASS unavailable jobs and invalid directory pages return 404 and noindex");
