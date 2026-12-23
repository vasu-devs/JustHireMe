// Read-only by default. On the live domain, TEST_QUEUE=1 uses the isolated 10-minute QA queues.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const home = new URL("/",process.argv[2] || "https://justhireme.ai/");
const { FORM_SHOTS, TEST_QUEUE } = process.env;
if (FORM_SHOTS) mkdirSync(FORM_SHOTS,{recursive:true});
if (TEST_QUEUE === "1") assert.equal(home.origin,"https://justhireme.ai");
const browser = await chromium.launch();
try {
  for (const mobile of [false,true]) {
    const width = mobile ? 390 : 1440, height = mobile ? 844 : 960;
    const page = await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,reducedMotion:"reduce"});
    const size = mobile ? "mobile" : "desktop";
    const errors = [], feeds = [], posts = [];
    page.on("pageerror",error=>errors.push(error.message));
    page.on("request",r=>{
      if (r.method()==="POST") posts.push(r);
      if (new URL(r.url()).pathname==="/api/openings") feeds.push(r);
    });
    const button = name=>page.getByRole("button",{name,exact:true});
    const press = locator=>mobile ? locator.tap() : locator.press("Enter");
    const check = async name=>{
      await page.evaluate(()=>document.fonts.ready);
      for (const w of (mobile ? [320,390] : [768,1440])) {
        await page.setViewportSize({width:w,height});
        const overflow = await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
        assert.ok(overflow<=1,name+" overflow "+overflow+" at "+w);
        for (const item of await page.locator("main form input:visible, main form textarea, main .primary").all()) {
          const box = await item.boundingBox();
          assert.ok(box && box.x>=0 && box.x+box.width<=w+1,name+" item clipped at "+w);
        }
      }
      if (mobile && name!=="board") {
        const visible = await page.locator("main .primary").evaluate(el=>{
          const rect=el.getBoundingClientRect();
          return rect.bottom<=innerHeight && el.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
        });
        assert.ok(visible,name+" submit button must be visible at 390 × 844");
      }
      if (FORM_SHOTS) await page.screenshot({path:join(FORM_SHOTS,size+"-"+name+".png"),fullPage:name!=="board",animations:"disabled"});
    };
    await page.goto(home.href+"#sponsor",{waitUntil:"domcontentloaded"});
    await page.getByRole("heading",{name:"Sponsor JustHireMe"}).waitFor();
    await page.locator(".other-form").click();
    await page.getByRole("heading",{name:"Post a job"}).waitFor();
    assert.equal(new URL(page.url()).hash,"#post-job");
    await page.reload({waitUntil:"domcontentloaded"});
    await page.getByRole("heading",{name:"Post a job"}).waitFor();
    assert.equal(feeds.length,0);
    await press(button("Back to jobs"));
    const found = page.getByRole("heading",{name:/^[1-9]\d* roles? found$/});
    await found.waitFor();
    await check("board");
    for (const sponsor of [true,false]) {
      const key = sponsor ? "sponsor" : "post-job";
      // Post a job and Sponsor live in the Tools menu.
      await press(page.getByRole("button",{name:"Tools",exact:true}));
      await press(page.locator(".action-options").getByRole("button",{name:sponsor?"Sponsor JustHireMe":"Post a job",exact:true}));
      await page.getByRole("heading",{name:sponsor?"Sponsor JustHireMe":"Post a job"}).waitFor();
      assert.equal(new URL(page.url()).hash,"#"+key);
      await check(key);
      const send = button(sponsor?"Send inquiry":"Submit for review");
      const before = posts.length;
      await press(send);
      assert.equal(posts.length,before);
      const stamp = Date.now();
      const fields = {company:"Synthetic QA",email:"business-"+stamp+"@example.invalid",...(sponsor ?
        {name:"QA",message:"Synthetic sponsorship test\n"+stamp} :
        {title:"Transit analyst",location:"Delhi",url:"https://example.invalid/job/"+stamp})};
      for (const [key,value] of Object.entries(fields)) await page.locator('form [name="'+key+'"]').fill(value);
      await page.getByRole("checkbox").check();
      assert.equal(posts.length,before);
      if (TEST_QUEUE==="1" && !mobile) {
        const api = new URL(sponsor?"/api/sponsor":"/api/submit-job",home).href;
        const response = page.waitForResponse(r=>r.url()===api && r.request().method()==="POST");
        await press(send);
        const result = await response;
        assert.equal(result.status(),201,await result.text());
        assert.equal(posts.length,before+1);
        assert.deepEqual(result.request().postDataJSON(),{...fields,website:"",authorized:"yes"});
        const {id} = await result.json();
        await page.locator(".receipt code").waitFor();
        assert.equal(await page.locator(".receipt code").textContent(),id);
        console.log("PASS",size,key,"isolated submission",result.status(),"and matching receipt");
      }
      await press(button("Back to jobs"));
      await found.waitFor();
    }
    assert.deepEqual(errors,[]);
    console.log("PASS",size,"board, both form routes, required fields, widths and return to results");
    await page.close();
  }
} finally { await browser.close(); }
