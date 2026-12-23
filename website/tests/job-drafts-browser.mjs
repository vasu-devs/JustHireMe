// Browser-only smoke test against two different public jobs. No applications are sent.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const url = process.argv[2] || "https://justhireme.ai/";
const shots = process.env.DRAFT_SHOTS;
if (shots) mkdirSync(shots,{recursive:true});
const profile = {basics:{name:"Asha Mehta",label:"Developer Experience Engineer",years:"4"},
  work:[{summary:"I built a Python SDK and a Next.js onboarding flow that cut setup time by 28%."},
    {summary:"I prototyped a checkout flow in Figma and tested it with 18 customers."}],
  projects:["Transit atlas — I mapped commuter journeys in Python.","Field guide — I designed a Figma prototype for a plant index."],
  skills:["Python","Figma","React","Next.js"]};
const kinds = ["Résumé","CV","Cover letter","Cold email","X DM"];
const engineer = ["Composio","Developer Experience Engineer","28%"];
const designer = ["Chime","Principal Product Designer","18 customers"];
const browser = await chromium.launch();
const page = await browser.newPage({viewport:{width:1440,height:1020},hasTouch:true});
page.setDefaultTimeout(20000);
const errors = [];
page.on("pageerror",e=>{errors.push(e.message); console.error(e.message)});
page.on("request",r=>{
  if (r.url().startsWith("blob:") || r.url().startsWith("data:")) return;
  if (r.method()!=="GET" || new URL(r.url()).origin!==new URL(url).origin ||
      /Asha|Mehta|customers|savedProbe/i.test(JSON.stringify([r.url(),r.headers(),r.postData()]))) errors.push(r.url().split("?")[0]);
});
const button = (name,root=page)=>root.getByRole("button",{name,exact:true});
const paper = page.locator(".paper");
const writer = page.locator(".writer");
const input = page.locator('.writer [name="text"]');
const shot = async name=>{
  if (shots) await page.screenshot({path:join(shots,name+".png"),animations:"disabled"});
};
async function choose([company,title]){
  if (await paper.isVisible()) await button("← Back to list").click();
  await page.getByLabel("Search jobs",{exact:true}).fill(company+" "+title);
  await page.locator(".listing").filter({hasText:company}).filter({hasText:title}).first().click();
  await paper.getByRole("heading",{name:title,exact:true}).waitFor();
  assert.equal(await paper.locator(".company strong").innerText(),company);
  for (const kind of kinds) await button(kind,paper).waitFor();
}
async function inspect([company,title,proof],kind){
  await writer.waitFor();
  const text = await input.inputValue();
  assert.ok(text.includes(company) && text.includes(title),kind+" target mismatch: "+text);
  // Either the project or the work example can be the closest match for a skill.
  const skill = company===engineer[0] ? "Python" : "Figma";
  assert.ok(text.includes(skill),kind+" relevant example missing: "+text);
  if (kind==="Résumé" || kind==="CV") {
    const section = text.split("Experience\n").at(-1).split("\n")[0];
    assert.ok(section.includes(proof),kind+" wrong example order: "+text);
  } else if (kind!=="Cover letter") {
    assert.ok(!text.includes(company===engineer[0] ? "Figma" : "Python"),kind+" mixed evidence: "+text);
  }
  if (kind==="Cold email") assert.ok((await page.getByLabel("Subject",{exact:true}).inputValue()).includes(title));
  if (kind==="X DM") assert.ok(Array.from(text).length<=280);
  assert.ok(!text.includes("savedProbe"));
  return text;
}
try {
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.locator(".listing").first().waitFor();
  await choose(engineer);
  await shot("first-visit");
  await button("Résumé",paper).click();
  await button("Enter details by hand").click();
  await page.getByLabel("Full name",{exact:true}).waitFor();
  await button("Close").click();
  await button("Cold email",paper).click();
  const chooser = page.waitForEvent("filechooser");
  await button("Upload résumé",page.locator("dialog")).click();
  await (await chooser).setFiles({name:"example.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(profile))});
  await button("Save on this device").click();
  await inspect(engineer,"Cold email");
  await shot("onboarding");
  await button("Close").click();
  console.log("PASS first visit, manual option, import once and resume the chosen job and generator");
  for (const job of [engineer,designer]){
    await choose(job);
    await paper.locator(".fit-notes").waitFor();
    for (const kind of kinds){
      await button(kind,paper).click();
      const text=await inspect(job,kind);
      if (kind==="Cold email" && job===engineer){
        await page.getByRole("button",{name:"Edit draft",exact:true}).click();
        await input.fill(text+"\n\nsavedProbe");
        await button("Save document").click();
        await paper.locator('[data-saved=true]').waitFor();
      } else await button("Close").click();
      await writer.waitFor({state:"hidden"});
    }
    console.log("PASS",job[0],job[1],"all five generators, relevant evidence and separate drafts");
  }
  await page.reload({waitUntil:"domcontentloaded"});
  await page.locator(".listing").first().waitFor();
  await choose(engineer);
  await button("Cold email",paper).click();
  assert.match(await input.inputValue(),/savedProbe/);
  await button("Close").click();
  await button("Save job",paper).click();
  await button("Remove from saved",paper).waitFor();
  await button("Pipeline").click();
  await button("Drafts for "+engineer[1]+" at "+engineer[0]).click();
  await page.locator(".job-focus").getByText(engineer[1],{exact:true}).waitFor();
  await button("Cold email").click();
  assert.match(await input.inputValue(),/savedProbe/);
  await button("Close").click();
  await button("Saved").click();
  await page.locator(".listing").first().click();
  await paper.locator(".job-drafts").waitFor();
  await shot("desktop");
  for(const width of [768,390,320]){
    await page.setViewportSize({width,height:width===768?960:844});
    await page.evaluate(()=>window.scrollTo(0,0));
    await paper.locator(".job-drafts").waitFor();
    assert.ok(await paper.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"overflow "+width);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    for(const kind of kinds) assert.ok(await button(kind,paper).evaluate(el=>el.scrollWidth<=el.clientWidth+1),kind+" "+width);
    if(width===390) await shot("mobile");
    await button("X DM",paper).tap();
    await inspect(engineer,"X DM");
    if(width===390) await shot("mobile-dm");
    await button("Close").tap();
  }
  assert.deepEqual(errors,[]);
  console.log("PASS reload, saved edit, pipeline, saved job, touch at 768/390/320 and no candidate uploads");
} catch(e) {
  await shot("failure");
  console.log((await page.locator("body").innerText()).slice(-650));
  throw e;
} finally { await browser.close(); }
