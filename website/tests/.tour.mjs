import { chromium } from "playwright"; import { writeFileSync, existsSync, readFileSync } from "node:fs";
const [,,url,out,which]=process.argv; const S=out;
const html=`<style>body{font:11pt Arial;margin:40px}h1{margin:0}h2{border-bottom:1px solid #000;font-size:13pt;margin:16px 0 6px}ul{margin:4px 0}p{margin:3px 0}</style>
<h1>Riya Nair</h1><p>Backend Engineer</p><p>Bengaluru, India | riya.nair@example.org | +91 98450 00000 | github.com/example-riya</p>
<h2>Summary</h2><p>Backend engineer with 4 years of experience building payment and data services in Python and Go. Comfortable owning a service from design to on-call.</p>
<h2>Experience</h2><p><b>Backend Engineer, Lantern Pay</b> — Bengaluru</p><p>Jun 2023 – Present</p><ul><li>Built a reconciliation service in Go and PostgreSQL that matches 1.2 million payments a day and cut manual reviews by 60%.</li><li>Moved nightly jobs to Kafka streams, so merchants see settlements within 5 minutes instead of the next morning.</li><li>Led the on-call rotation for six services and brought page volume down by 45% with better alerts.</li></ul>
<p><b>Software Engineer, Orchard Labs</b> — Pune</p><p>Jul 2021 – May 2023</p><ul><li>Wrote Python and FastAPI services used by 40 internal teams to schedule data exports.</li><li>Reduced PostgreSQL query time for reports from 14 seconds to under 1 second by redesigning indexes.</li></ul>
<h2>Projects</h2><p><b>Ledgerlite</b></p><ul><li>Open-source double-entry ledger in Go with 900 GitHub stars.</li></ul>
<h2>Education</h2><p>B.Tech in Computer Science, PES University, 2017 – 2021</p>
<h2>Skills</h2><p>Python, Go, PostgreSQL, Kafka, Docker, Kubernetes, AWS, FastAPI, Redis, Terraform</p>`;
const b=await chromium.launch();
if(!existsSync(S+"/riya.pdf")){const p=await b.newPage();await p.setContent(html);writeFileSync(S+"/riya.pdf",await p.pdf({format:"A4"}));await p.close();}
for(const [name,w,h,m] of [["wide",2024,1128,false],["phone",390,844,true]]){ if(which&&which!==name) continue;
  const c=await b.newContext({viewport:{width:w,height:h},hasTouch:m,isMobile:m,deviceScaleFactor:m?2:1}); const p=await c.newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror",e=>console.log(name,"PAGEERROR",e.message)); p.on("console",x=>{if(x.type()==="error")console.log(name,"console",x.text().slice(0,200))});
  const shot=async n=>{await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(350);await p.screenshot({path:`${S}/${name}-${n}.png`});const o=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);if(o>0)console.log(name,n,"OVERFLOW",o)};
  const t0=Date.now(); await p.goto(url); await p.locator(".listing").first().waitFor(); console.log(name,"first list",Date.now()-t0); await p.waitForTimeout(2500); await shot("01-home");
  await p.locator(".listing").nth(1).click(); await shot("02-detail"); await p.keyboard.press("Escape");
  await p.getByRole("button",{name:"Filters",exact:true}).click(); await shot("03-filters"); await p.keyboard.press("Escape");
  await p.goto(url+"#profile"); await p.waitForTimeout(600); await shot("04-profile-empty");
  await p.locator("input[type=file]").first().setInputFiles(S+"/riya.pdf"); await p.getByRole("dialog").waitFor(); await p.waitForTimeout(1200); await shot("05-review");
  await p.getByRole("button",{name:/Save (on this device|& see matches)/}).click(); await p.waitForTimeout(1500); await shot("06-after-save");
  await p.goto(url+"#profile"); await p.waitForTimeout(800); await shot("07-profile");
  await p.goto(url+"#find"); await p.waitForTimeout(9000); await shot("08-matches");
  await p.locator(".listing").first().click(); await p.waitForTimeout(400); await shot("09-match-detail");
  const save=p.getByRole("button",{name:/^Save job$/}); if(await save.count()) await save.click(); await p.waitForTimeout(400);
  for(const v of ["saved","pipeline","documents","graph","skills","activity","tools","post-job","sponsor"]){await p.goto(url+"#"+v);await p.waitForTimeout(v==="graph"?2500:900);await shot("10-"+v);}
  for(const v of ["desktop/","ios/","openings","about/","how-it-works/","web-privacy/"]){await p.goto(url+v);await p.waitForTimeout(600);await shot("20-"+v.replace("/",""));}
  await c.close(); }
await b.close();
