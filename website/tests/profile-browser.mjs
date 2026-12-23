// Run with node tests/profile-browser.mjs [https://justhireme.ai/webtest].
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

import { profile } from "./graph-fixture.mjs";

let server, browser;
const remote = process.argv[2];
const fixture = process.env.PROFILE_FEED;
try {
  if (!remote) {
    server = await createServer({ root: resolve(import.meta.dirname, ".."), envFile: false,
      optimizeDeps: { entries: ["webtest/index.html"], include: ["d3-force", "onnxruntime-web/wasm", "@huggingface/tokenizers", "fflate", "pdfjs-dist/legacy/build/pdf.mjs"] },
      server: { host: "127.0.0.1", port: 5283, strictPort: true, hmr: false } });
    await server.listen();
    console.log(server.resolvedUrls.local[0], process.pid, new Date().toISOString());
  }
  const url = (remote || server.resolvedUrls.local[0] + "webtest/") + "#profile";
  browser = await chromium.launch();
  for (const width of [1440, 390, 320, 820, 2024]) {
    const page = await browser.newPage({ viewport: {width, height: width > 760 ? 960 : 844} });
    const errors = [];
    const workers = [];
    page.on("worker", worker => workers.push(worker.url()));
    let feedRequests = 0;
    page.setDefaultTimeout(12000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", r => {
      if (r.url().endsWith("/api/openings")) feedRequests++;
      if (r.method() !== "GET" || r.url().includes("ProfileTrial") || new URL(r.url()).origin !== new URL(url).origin)
        errors.push("unexpected request");
    });
    if (!remote && fixture) await page.route("**/api/openings", route => route.fulfill({ contentType: "application/json", path: fixture }));
    const button = name => page.getByRole("button", {name, exact:true});
    const click = name => button(name).click();
    const shot = async name => {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await document.querySelector(".brand-mark").decode();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (process.env.PROFILE_SHOTS) await page.screenshot({path: resolve(process.env.PROFILE_SHOTS, name + width + ".png")});
    };
    await page.goto(url);
    const profileOnly = async () => {
      assert.equal(new URL(page.url()).hash, "#profile");
      assert.equal(await page.locator("main .recommendations,main .listing,main .profile-opening,main .activity,main .match-map,main input[type=search]").count(), 0);
      assert.doesNotMatch(await page.locator("main").innerText(), /Your job matches|Explore jobs|Saved jobs|Browse all jobs/i);
    };
    await button("Upload résumé").waitFor();
    await profileOnly();
    await shot("guest");
    const body = [
      "Asha Mehta", "Product Analyst", "Summary",
      "I work with public transport teams to turn journey data into better routes and more reliable timetables.",
      "Skills", profile.skills.join(", "), "Experience",
      ...profile.exp.map(item => item.role + " at " + item.co + " — " + item.d),
      "Projects", ...profile.projects.map(item => item.title + " — " + item.impact),
      "Education", ...profile.education, "Certifications", ...profile.certifications, "Achievements", ...profile.achievements,
    ].join("\n");
    if (width === 1440) {
      const files = await page.evaluateHandle(text => {
        const transfer = new DataTransfer();
        transfer.items.add(new File([text], "example.txt", { type: "text/plain" }));
        return transfer;
      }, body);
      await button("Upload résumé").dispatchEvent("drop", {dataTransfer:files});
    } else {
      const chooser = page.waitForEvent("filechooser");
      await click("Upload résumé");
      await (await chooser).setFiles({name:"example.txt",mimeType:"text/plain",buffer:Buffer.from(body)});
    }
    await click("Save on this device");
    const identity = page.getByRole("heading", {name:"Asha Mehta",exact:true});
    await identity.waitFor();
    await profileOnly();
    await page.reload();
    await identity.waitFor();
    await profileOnly();
    for (const label of ["About me", "Experience", "Skills", "Projects", "Education", "Certifications", "Achievements", "Preferences"]) {
      await page.getByRole("heading", {name:label,exact:true}).waitFor();
    }
    assert.equal(feedRequests, 0, "Opening a profile should not fetch listings");
    await page.getByRole("region", {name:"Skill evidence"}).waitFor();
    assert.ok(await page.locator(".skill-switch button").count());
    await shot("member");
    if (process.env.PROFILE_SHOTS && width === 1440)
      await page.screenshot({path:resolve(process.env.PROFILE_SHOTS, "full.png"), fullPage:true});
    if (width === 1440 || width === 390) {
      async function jump(label, field) {
        if (width <= 960) {
          await page.getByRole("combobox", { name: "Jump to section" }).click();
          await page.getByRole("option", { name: label, exact: true }).click();
        } else await click(label);
        const section = page.locator("#profile-" + field + ":focus");
        await section.waitFor();
        const box = await section.boundingBox();
        const links = await page.locator(".section-links").boundingBox();
        assert.ok(box.y >= links.y + links.height - 1 && box.y < 740, label + " should be visible below shortcuts");
      }
      await jump("Achievements", "awards");
      await click("Back to top");
      assert.equal(await page.evaluate(() => scrollY), 0);
      await jump("Projects", "projects");
      await click("Edit Projects");
      const entries = page.locator("dialog .edit-entries textarea");
      await entries.first().waitFor();
      assert.equal(await entries.count(), profile.projects.length);
      assert.equal(await page.locator("dialog [name=skills],dialog [name=experience]").count(), 0);
      await shot("projects");
      const updated = "Weekend timetables — Designed\nin Figma";
      await entries.nth(1).fill(updated);
      await page.mouse.click(2, 2);
      await button("Keep editing").waitFor();
      await page.mouse.click(2, 2);
      await button("Keep editing").waitFor({ state:"hidden" });
      assert.equal(await entries.nth(1).inputValue(), updated);
      await click("Move entry 2 up");
      await click("Remove entry 1");
      assert.equal(await entries.count(), profile.projects.length - 1);
      await click("Undo removal");
      assert.equal(await entries.first().inputValue(), updated);
      await click("Save on this device");
      await page.locator("#profile-projects li").first().getByText("Weekend timetables").waitFor();
      await click("Edit Skills");
      const skill = page.locator("dialog [name=skills]");
      await skill.fill("Rust");
      await skill.press("Enter");
      await click("Remove Rust");
      await skill.fill("CSS, HTML");
      await click("Save on this device");
      await page.locator(".profile-skills li").getByText("CSS", {exact:true}).waitFor();
      await page.reload();
      await identity.waitFor();
      await page.locator(".profile-skills li").getByText("HTML", {exact:true}).waitFor();
      assert.equal(await page.locator("#profile-projects h3").first().innerText(), "Weekend timetables");
      assert.equal(await page.locator("#profile-experience li").count(), profile.exp.length);
      assert.equal(feedRequests, 0);
      for (const [label, field] of [["Certifications","certificates"],["Projects","projects"],["Skills","skills"],["Preferences","goal"]]) {
        await click("Edit " + label);
        await page.locator("dialog [name=" + field + "]:focus").waitFor();
        await click("Close");
      }
      await click("Edit Experience");
      await page.locator("dialog [name=experience]:focus").waitFor();
      await page.locator("dialog [name=experience]").fill("Built ProfileTrial maps with React and TypeScript.");
      await click("Save on this device");
      await page.getByText("Built ProfileTrial maps with React and TypeScript.", {exact:true}).waitFor();
      await profileOnly();
      await click("Profile graph");
      await click("List");
      if (width <= 760) await click("Choose a skill");
      await click("React");
      assert.match(await page.locator(".graph-reading").innerText(), /ProfileTrial/);
      await click("My matches");
      await page.locator(".listing").first().waitFor();
      assert.ok(feedRequests > 0);
      await page.locator(".quick-save").first().click();
      await page.locator(".quick-save[aria-pressed=true]").first().waitFor();
      await click("My profile");
      await identity.waitFor();
      await profileOnly();
      const beforeEdit = workers.length;
      await page.context().setOffline(true);
      await click("Edit About me");
      await page.locator("dialog [name=introduction]").fill("ProfileTrial local edit");
      await click("Save on this device");
      await page.getByText("ProfileTrial local edit", {exact:true}).waitFor();
      await page.context().setOffline(false);
      assert.deepEqual(workers.slice(beforeEdit), [], "saving should not start job matching");
      console.log("PASS", width, "section navigation, reorder, undo, skill editing, reload and offline save after browsing");
      await click("Saved");
      await page.locator(".listing").first().waitFor();
      assert.equal(await page.locator(".listing").count(), 1);
      await click("My profile");
      await click("Delete local data");
      await click("Delete from this browser");
      await button("Upload résumé").waitFor();
      await click("Create my profile");
      await page.getByLabel("Full name").fill("Priya Shah");
      await click("Save on this device");
      await page.getByRole("heading",{name:"Priya Shah"}).waitFor();
      await profileOnly();
      await click("Education");
      await page.locator("dialog [name=education]:focus").waitFor();
      await page.locator("dialog [name=education]").fill("University of Delhi");
      await click("Save on this device");
      await page.getByText("University of Delhi",{exact:true}).waitFor();
      await profileOnly();
      console.log("PASS", width, "direct edits, profile graph, separate matches and bookmarks, erase and manual entry");
    }
    assert.deepEqual(errors, []);
    console.log("PASS", width, "first visit, résumé import, local reload, all sections and no listings");
    await page.close();
  }
} finally {
  await browser?.close();
  await server?.close();
}
