// Run against a deployed site. Uses the public catalog, with no applications
// or downloads. HOME_SHOTS optionally captures the two entry points.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const home = new URL("/", process.argv[2] || "https://justhireme.ai/");
const desktop = new URL("/desktop/", home);
const coffee = "https://buymeacoffee.com/vasu.devs";
const shots = process.env.HOME_SHOTS;
if (shots) mkdirSync(shots,{recursive:true});
const browser = await chromium.launch();
try {
  for (const mobile of [false,true]) {
    const width = mobile ? 390 : 1440;
    const height = mobile ? 844 : 900;
    const page = await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,reducedMotion:"reduce"});
    page.setDefaultTimeout(45000);
    const errors = [], feeds = [];
    page.on("pageerror",error=>errors.push(error.message));
    page.on("request",request=>{
      if (new URL(request.url()).pathname === "/api/openings") feeds.push(request.url());
    });
    const size=mobile?"mobile":"desktop";
    const click=name=>page.getByRole("button",{name,exact:true}).click();
    const shot=async name=>{
      if (shots) await page.screenshot({path:join(shots,size+"-"+name+".png")});
    };
    await page.goto(home.href,{waitUntil:"domcontentloaded"});
    const count=page.getByRole("heading",{name:/^[1-9]\d* roles? found$/});
    await count.waitFor();
    assert.equal(await page.title(),"JustHireMe · Find jobs");
    assert.equal(await page.locator('meta[name="robots"][content*="noindex"]').count(),0);
    assert.deepEqual(feeds,[new URL("/api/openings",home).href]);
    // Desktop app and Buy me a coffee live in the Tools menu.
    await page.getByRole("button",{name:"Tools",exact:true}).click();
    const shortcuts=page.locator(".action-options");
    const download=shortcuts.getByRole("link",{name:"Desktop app"});
    const tip=shortcuts.getByRole("link",{name:"Buy me a coffee"});
    assert.equal(await tip.getAttribute("href"),coffee);
    assert.match(await tip.getAttribute("rel"),/noreferrer/);
    assert.equal(await download.getAttribute("href"),desktop.pathname);
    await page.evaluate(()=>document.fonts.ready);
    for(const w of (mobile ? [320,360,375,390] : [768,1024,1280,1440])) {
      await page.setViewportSize({width:w,height});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),w);
      for(const link of [download,tip]) {
        const box=await link.boundingBox();
        assert.ok(box && box.x>=0 && box.x+box.width<=w+1 && box.y>=0 && box.y+box.height<=height,"Offscreen at "+w);
      }
    }
    await shot("board");
    console.log("PASS",size,"home",await count.innerText(),"desktop and coffee links");
    await click("My profile");
    await page.waitForURL(new URL("#profile",home).href);
    await click("Tools");
    assert.equal(await page.locator(".action-options .desktop-link").getAttribute("href"),desktop.pathname);
    assert.equal(await page.locator(".action-options .support-link").getAttribute("href"),coffee);
    await page.keyboard.press("Escape");
    await click("Find jobs");
    await click("Tools");
    const release=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/releases");
    if (mobile) await download.tap();
    else await download.click();
    await page.waitForURL(desktop.href);
    assert.match(await page.title(),/Desktop/);
    assert.equal(await page.locator('a[href="'+coffee+'"]').count()>0,true);
    const header=page.locator(".site-header").getByRole("link",{name:"Find jobs",exact:true});
    const hero=page.locator(".hero").getByRole("link",{name:"Find jobs",exact:true});
    await hero.waitFor();
    await release;
    await page.evaluate(()=>document.fonts.ready);
    await page.locator("#release .platform-button").first().waitFor({state:"attached"});
    assert.equal(await page.locator(".hero button").filter({hasText:"Download pending"}).count(),0);
    for (const w of (mobile ? [320,360,375,430,390] : [768,1024,1080,1280,1366,1440])) {
      await page.setViewportSize({width:w,height});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const [docWidth,headerWidth]=await page.evaluate(()=>[document.documentElement.scrollWidth,document.querySelector(".site-header").scrollWidth]);
      assert.ok(docWidth<=w && headerWidth<=w,"Overflow at "+w+": "+[docWidth,headerWidth]);
      for (const link of [header,hero]) {
        assert.equal(await link.getAttribute("href"),home.pathname);
        const box=await link.boundingBox();
        assert.ok(box && box.x>=0 && box.x+box.width<=w+1 && box.y>=0 && box.y+box.height<=height,"Offscreen at "+w);
      }
    }
    await shot("download");
    const previous=feeds.length;
    if (mobile) {
      await page.locator("#release").scrollIntoViewIfNeeded();
      assert.ok(await page.evaluate(()=>scrollY>innerHeight));
      assert.ok((await header.boundingBox()).y<50);
      await header.tap();
    } else {
      await hero.focus();
      await page.keyboard.press("Enter");
    }
    await page.waitForURL(home.href);
    await count.waitFor();
    const total=await count.innerText();
    await page.getByLabel("Search jobs",{exact:true}).waitFor();
    await page.locator(".listing").first().click();
    await page.locator("a.employer-link").waitFor();
    const employer=new URL(await page.locator("a.employer-link").getAttribute("href"));
    assert.equal(employer.protocol,"https:");
    assert.notEqual(employer.origin,home.origin);
    assert.deepEqual(feeds.slice(previous),[new URL("/api/openings",home).href]);
    assert.deepEqual(errors,[]);
    console.log("PASS",size,mobile?"header tap after scroll":"hero keyboard activation",page.url(),total,employer.host);
    await page.goto(new URL("/webtest#profile",home).href);
    await page.waitForURL(new URL("#profile",home).href);
    await page.locator(".bar nav button[aria-current=page]").filter({hasText:"My profile"}).waitFor();
    console.log("PASS",size,"old profile bookmark",page.url());
    await page.close();
  }
} finally {
  await browser.close();
}
