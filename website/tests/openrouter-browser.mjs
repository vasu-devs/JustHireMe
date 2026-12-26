// Connecting OpenRouter. Opens its real sign-in page in an isolated browser, but
// never signs in, spends credits or sends a draft. Needs `npm run build` first;
// BOARD_URL checks another copy.
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdirSync} from "node:fs";
import {resolve} from "node:path";
import {preview} from "vite";
import {localApi} from "../scripts/local-api.mjs";

const shots=process.env.GEN_SHOTS;
const server=process.env.BOARD_URL ? null : await preview({root:resolve(import.meta.dirname,".."),configFile:false,appType:"mpa",logLevel:"error",
  preview:{host:"127.0.0.1",port:0,open:false},plugins:[localApi()]});
const url=process.env.BOARD_URL || "http://127.0.0.1:"+server.httpServer.address().port+"/";
if(shots) mkdirSync(shots,{recursive:true});
const browser=await chromium.launch();
try {
  const context=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844},
    storageState:{cookies:[],origins:[{origin:new URL(url).origin,localStorage:[{ name:"justhireme.lastBoardCheck", value:new Date().toISOString() }]}]}});
  const page=await context.newPage();
  page.setDefaultTimeout(14000);
  const button=name=>page.getByRole("button",{name,exact:true});
  const shot=async name=>{if(shots)await page.screenshot({path:shots+"/"+name+".png"})};
  let params,exchanges=0,live=true;
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await context.route("https://openrouter.ai/auth?*",async route=>{
    params=new URL(route.request().url()).searchParams;
    if(live) return route.continue();
    return route.fulfill({contentType:"text/html",body:"<p>Simulated authorization</p>"});
  });
  await context.route("https://openrouter.ai/api/v1/auth/keys",async route=>{
    const request=route.request();
    const body=request.postDataJSON();
    assert.equal(body.code,"one-use-fixture");
    assert.equal(body.code_challenge_method,"S256");
    assert.equal(createHash("sha256").update(body.code_verifier).digest("base64url"),params.get("code_challenge"));
    exchanges++;
    await route.fulfill({headers:{"Access-Control-Allow-Origin":"*"},json:{key:"test-only-session-key"}});
  });
  await context.route("**/chat/completions",route=>{errors.push("Unapproved generation");return route.abort()});
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await button("More").click();await button("Settings").click();
  await button("Connect OpenRouter").waitFor();
  await shot("connect");
  async function start(){
    const opened=context.waitForEvent("page");
    await button("Connect OpenRouter").click();
    const popup=await opened;
    await popup.waitForURL("https://openrouter.ai/**",{waitUntil:"domcontentloaded",timeout:25000});
    assert.equal(params.get("callback_url"),new URL("/openrouter-return.html",url).href);
    assert.equal(params.get("code_challenge_method"),"S256");
    assert.ok(params.get("state"));
    assert.equal(params.has("code_verifier"),false);
    return popup;
  }
  const first=await start();
  await first.waitForTimeout(1600);
  console.log("Hosted page",new URL(first.url()).pathname,await first.title(),(await first.locator("body").innerText()).slice(0,140));
  if(shots) await first.screenshot({path:shots+"/hosted.png"});
  const oldState=params.get("state");
  await button("Cancel sign-in").click();
  await button("Connect OpenRouter").waitFor();
  live=false;
  const popup=await start();
  assert.notEqual(params.get("state"),oldState);
  const callback=state=>params.get("callback_url")+"?code=one-use-fixture&state="+state;
  await popup.goto(callback(oldState));
  assert.equal(exchanges,0);
  assert.equal(new URL(popup.url()).search,"");
  await popup.goto(callback(params.get("state")),{waitUntil:"commit"});
  await button("Change model").waitFor();
  assert.equal(exchanges,1);
  await page.getByText("OpenRouter · Free model",{exact:true}).waitFor();
  await shot("connected");
  await button("Change model").click();
  await page.getByLabel("Search models").fill("claude-sonnet");
  await page.locator(".model-results button").first().click();
  await shot("models");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await button("Use in this tab").click();
  await page.getByText(/OpenRouter · anthropic\/claude-sonnet/).waitFor();
  await button("Disconnect").click();
  await button("Connect OpenRouter").waitFor();
  assert.ok(!await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes("test-only-session-key")));
  assert.deepEqual(errors,[]);
  console.log("PASS cancel, stale callback rejected, simulated exchange, free default, public model search, switch and disconnect");
}finally{await browser.close();await server?.close()}
