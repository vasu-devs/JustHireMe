// Fills the form this person opened from JustHireMe, and shows what's left for them.
// It never presses submit, and does nothing on a form they opened any other way.
(async () => {
  const send = message => chrome.runtime.sendMessage(message).catch(() => undefined);
  const bag = await send({ type:"job" });
  if (!bag) return;
  const { job, fields:given = [], file } = bag, { read, valueOf, chosen, put, attach, awake, plain } = JHM_FORM;
  const wanted = new Map(given.map(field => [field.id, field])), phone = wanted.get("phone")?.value;

  const host = document.createElement("div"), root = host.attachShadow({ mode:"closed" }), sheet = new CSSStyleSheet();
  sheet.replaceSync(`:host { all:initial } * { box-sizing:border-box }
    .strip { position:fixed; right:18px; bottom:18px; z-index:2147483647; display:flex; align-items:center; gap:13px; width:max-content; max-width:min(520px, calc(100vw - 28px)); padding:9px 10px 9px 12px; border-radius:30px;
      background:#000; color:#fff; font:440 15px/1.3 "JustHireMe Sans", system-ui, sans-serif; box-shadow:0 14px 34px -10px #0009; animation:in .32s cubic-bezier(.16,.84,.24,1) }
    @keyframes in { from { transform:translateY(24px); opacity:0 } } svg { flex:none; width:36px; height:36px; padding:4px; border-radius:18px; background:#fff; overflow:visible }
    p { margin:0; flex:1; min-width:0; padding-right:6px } small { display:block; font-size:13px; color:#c9c9d1; margin-top:1px; overflow-wrap:anywhere } small:empty { display:none }
    button { flex:none; height:40px; padding:0 19px; border:0; border-radius:20px; background:#fff; color:#000; font:560 15px/1 inherit; font-family:inherit; cursor:pointer; transition:transform .15s } button:hover { transform:scale(1.04) } button:active { transform:scale(.95) }
    button:focus-visible { outline:2.5px solid #fff; outline-offset:2px } button[hidden] { display:none }
    @media (prefers-reduced-motion:reduce) { .strip { animation:none } button { transition:none } }`);
  root.adoptedStyleSheets = [sheet];
  const strip = document.createElement("div"), said = document.createElement("p"), main = document.createElement("span"), more = document.createElement("small"), button = document.createElement("button");
  strip.className = "strip"; strip.setAttribute("role", "status"); strip.setAttribute("aria-label", "JustHireMe");
  strip.innerHTML = JHM_BIRD; said.append(main, more); strip.append(said, button); root.append(strip);
  const say = (text, small = "", label = "") => {
    if (main.textContent !== text) main.textContent = text;
    if (more.textContent !== small) more.textContent = small;
    button.textContent = label; button.hidden = !label;
  };

  if (bag.done) {
    if (!(await send({ type:"confirmed" }))?.ok) return;
    document.documentElement.append(host);
    say(job.company + " confirmed it, so it’s marked as applied.", "Your answers are kept for the next form.", "Back to my jobs");
    button.onclick = () => send({ type:"back" });
    return;
  }
  if (bag.gone) {
    document.documentElement.append(host);
    say(job.company + " isn’t showing a form for this job.", "It may have closed. Nothing was filled in or sent.", job.url && "Open the job’s page");
    button.onclick = () => location.assign(job.url);
    return;
  }
  const form = () => document.querySelector("form:has(#first_name)");
  if (!form()) return;
  await send({ type:"shown" });
  await awake(form);
  host.setAttribute("aria-busy", "true");
  document.documentElement.append(host);
  say("Filling…");
  button.hidden = true;

  // The job's description comes first on this page, so it opens at the form. Every list we open makes the page scroll, so
  // it's held there until we're done, or until the person moves it themselves.
  let theirs = false;
  const hold = () => {
    const top = (document.querySelector(".application--header") || form())?.getBoundingClientRect().top - 24;
    if (!theirs && Math.abs(top) > 1) scrollBy({ top, behavior:"instant" });
  };
  hold();
  const hands = ["wheel", "touchstart", "pointerdown", "keydown"], moved = event => { if (event.isTrusted) theirs = true; };
  hands.forEach(name => addEventListener(name, moved, { capture:true, passive:true }));
  addEventListener("scroll", hold);

  let busy = true, at = null, attached = false, drawing = 0;
  // What we put in each field, as the page shows it, and the ones still to be read again.
  const ours = new Map(), checks = new Set(), changed = new Set();
  // Leave every field the applicant touched alone, even if they deliberately cleared it.
  const protect = event => {
    if (!event.isTrusted) return;
    const field = fields().find(({ box }) => box.contains(event.target));
    if (field) changed.add(keyOf(field));
  };
  const keyOf = field => field.id || field.label, tried = new Set();
  async function fill(field) {
    const answer = wanted.get(field.id);
    if (changed.has(keyOf(field)) || !answer?.value.length || valueOf(field) || field.type === "file") return;
    await put(field, answer.value, { phone });
    const value = valueOf(field);
    if (!value) return;
    ours.set(keyOf(field), value);
    if (answer.check) checks.add(keyOf(field));
  }
  const fields = () => read(form());

  function draw() {
    drawing = 0;
    const all = fields();
    let filled = 0, left = 0, skipped = 0, first, look;
    for (const field of all) {
      const key = keyOf(field), value = valueOf(field);
      if (ours.has(key) && ours.get(key) !== value) { ours.delete(key); checks.delete(key); }
      const need = !value && (field.required || field.id === "resume");
      const mark = need ? "yours" : checks.has(key) ? "check" : ours.has(key) ? "ours" : "";
      if (mark ? field.box.dataset.jhm !== mark : "jhm" in field.box.dataset) mark ? field.box.dataset.jhm = mark : delete field.box.dataset.jhm;
      if (need) { left++; first ||= field; } else if (ours.has(key)) filled++; else if (!value && field.label) skipped++;
      if (checks.has(key)) look ||= field;
    }
    if (!host.isConnected) document.documentElement.append(host);
    if (busy) return;
    const small = [aboutResume(all), skipped && skipped + " optional left blank."].filter(Boolean).join(" ");
    if (left) say(filled + " filled, " + left + " for you.", hint(all) || small, "Next one");
    else say(checks.size ? "Everything’s filled in." : "All answered. Read it through, then press submit.", hint(all) || (checks.size ? "Read the orange ones, then press submit. " : "") + small, look ? "Next one" : "");
    button.onclick = () => reach(first || look);
  }
  const soon = () => { drawing ||= requestAnimationFrame(draw); };
  function reach(field) {
    const target = field.type === "file" ? field.box.querySelector("button") : field.type === "tick" ? field.box.querySelector("input") : field.input;
    field.box.scrollIntoView({ block:"center", behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    target?.focus({ preventScroll:true });
  }
  const isResume = ({ id }) => id === "resume";
  function aboutResume(all) {
    const field = all.find(isResume);
    if (!field) return "This form doesn’t ask for a résumé.";
    if (valueOf(field)) return attached ? "Your résumé is uploaded to Greenhouse." : "Résumé attached.";
    return (file?.tooBig ? "Your résumé is over 7 MB, so it isn’t attached." : "Your résumé isn’t attached.") + " Please add it here.";
  }
  // One line of help for the field they're in.
  function hint(all) {
    const here = all.find(({ box }) => box.contains(at));
    return here && checks.has(keyOf(here)) ? "We worked this one out, or you answered it before. Is it right?" : "";
  }

  // One field that goes wrong is left to the person, and the rest are still filled.
  const attempt = work => work().catch(error => console.warn("JustHireMe left a field:", error?.name));
  const edits = ["pointerdown", "keydown", "input", "change"];
  edits.forEach(name => document.addEventListener(name, protect, true));
  // Some answers make the page ask another question, so it goes round once more.
  for (let round = 0; round < 2; round++) for (const field of fields()) if (!tried.has(keyOf(field))) { tried.add(keyOf(field)); await attempt(() => fill(field)); soon(); }
  if (file?.data && !changed.has("resume") && fields().some(field => isResume(field) && !valueOf(field))) await attempt(async () => {
    attached = await attach("resume", file);
    if (attached) ours.set("resume", valueOf(fields().find(isResume)));
  });
  // The page can start late and empty what was typed too early.
  for (const field of fields()) if (ours.has(keyOf(field)) && !valueOf(field)) { ours.delete(keyOf(field)); await attempt(() => fill(field)); }
  edits.forEach(name => document.removeEventListener(name, protect, true));
  if (!theirs) document.activeElement?.blur?.();
  setTimeout(() => { hold(); removeEventListener("scroll", hold); hands.forEach(name => removeEventListener(name, moved, { capture:true })); }, 450);
  busy = false;
  host.removeAttribute("aria-busy");
  draw();

  document.addEventListener("focusin", event => { at = event.target; soon(); });
  document.addEventListener("focusout", event => {
    const field = fields().find(({ box }) => box.contains(event.target));
    if (field) checks.delete(keyOf(field));
    at = null;
    soon();
  });
  document.addEventListener("input", soon);
  document.addEventListener("change", soon);
  new MutationObserver(soon).observe(document, { childList:true, subtree:true, characterData:true });
  // Their own answers to questions we know, as they stand when they press submit. Kept only once the employer has confirmed.
  // The page works from the button's click and cancels the form's own submit event. Enter in a field counts as that click.
  document.addEventListener("click", event => {
    if (!event.isTrusted || event.target.closest?.("button[type=submit]")?.form !== form()) return;
    // Only what's new to our site: something they wrote or changed here, or an answer of ours they've now stood by.
    const said = [];
    for (const field of fields()) {
      const { key, label, value, check } = wanted.get(field.id) || {}, own = Array.isArray(value) || field.type === "tick" || chosen(field).length ? chosen(field) : valueOf(field);
      const same = plain([].concat(own).join()) === plain([].concat(value || "").join());
      if (key && own.length && (check || !same || !value) && !/^(?:n\/?a|none|-+)$/i.test(plain([].concat(own).join()))) said.push({ id:field.id, key, label, value:own });
    }
    send({ type:"sending", fields:said });
  }, true);
})();
