// The add-on service worker runs without a browser here. Tests never open a tab or contact an employer.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

function worker() {
  const opened = [];
  const events = () => ({ addListener(fn) { this.handle = fn; } });
  function store() {
    const values = new Map();
    return {
      get:async key => ({ [key]:structuredClone(values.get(key)) }),
      set:async obj => { for (const [key, data] of Object.entries(obj)) values.set(key, structuredClone(data)); },
      remove:async key => values.delete(key),
    };
  }
  const chrome = {
    storage:{ local:store(), session:store() },
    runtime:{ id:"fixture", onMessageExternal:events(), onMessage:events() },
    tabs:{ onRemoved:events(), create:async ({ url }) => ({ id:opened.push(url) }) },
  };
  runInNewContext(readFileSync(new URL("../background.js", import.meta.url), "utf8"), { chrome, URL });
  function call(event, message, sender) {
    return new Promise(resolve => {
      const later = event.handle(message, { frameId:0, ...sender }, value => resolve(structuredClone(value)));
      if (!later) resolve();
    });
  }
  const site = msg => call(chrome.runtime.onMessageExternal, msg, { tab:{ id:100 } });
  const open = (number, file) => site({ type:"apply", job:{ id:"greenhouse:company:" + number }, fields:[{ id:"first_name", value:"Name " + number }], file });
  const send = (id, type, url = opened[id - 1]) => call(chrome.runtime.onMessage, { type, fields:[] }, { id:"fixture", tab:{ id }, url });
  return { site, open, send, opened, remove:chrome.tabs.onRemoved.handle, session:chrome.storage.session };
}

test("concurrent openings deliver the right data at most once to each intended tab", async () => {
  const { open, send, opened, remove, session } = worker();
  const file = { name:"fictional.pdf", type:"application/pdf", data:"QUJD" };
  await Promise.all([open(10), open(20, file)]);
  assert.equal(await send(1, "job", opened[1]), undefined);
  assert.equal((await send(1, "job")).file, undefined, "another tab’s file never reaches the tab without permission");
  const [first, repeated] = await Promise.all([send(2, "job"), send(2, "job")]);
  assert.deepEqual(first.file, file);
  assert.equal(first.fields[0].value, "Name 20");
  assert.equal(repeated, undefined, "no second upload on reload");
  const stored = (await session.get("tab:2"))["tab:2"];
  assert.equal(stored.file, undefined);
  assert.equal(stored.fields, undefined);
  await remove(2);
  assert.equal((await session.get("tab:2"))["tab:2"], undefined);
});

test("a confirmation without a manual submit never records a job", async () => {
  const { open, send, opened, site } = worker();
  await open(10);
  const confirmed = opened[0].replace("job_app?", "job_app/confirmation?");
  assert.equal(await send(1, "confirmed", confirmed), undefined, "unsent application was accepted");
  await send(1, "job");
  await send(1, "shown");
  assert.equal(await send(1, "confirmed", confirmed), undefined, "unsent application was accepted");
  assert.deepEqual((await site({ type:"news" })).confirmed, []);
});

test("the job is tracked only after a matching form, manual send and confirmation", async () => {
  const { open, send, opened, site } = worker();
  await open(10);
  const confirmed = opened[0].replace("job_app?", "job_app/confirmation?");
  await send(1, "job");
  await send(1, "shown");
  await send(1, "sending");
  assert.equal(await send(1, "confirmed", confirmed.replace("token=10", "token=20")), undefined);
  assert.deepEqual((await site({ type:"news" })).confirmed, []);
  assert.equal((await send(1, "confirmed", confirmed))?.ok, true, "valid confirmation was rejected");
  assert.deepEqual((await site({ type:"news" })).confirmed.map(item => item.job.id), ["greenhouse:company:10"]);
  assert.equal(await send(1, "job"), undefined);
});
