// How a Greenhouse form is built: finding its questions, reading what's in them, and filling one.
globalThis.JHM_FORM = (() => {
  const tidy = text => String(text ?? "").normalize("NFKC").replace(/[‘’]/g, "'").replace(/\s+/g, " ").replace(/\s*\*+\s*$/, "").trim();
  const plain = text => tidy(text).toLowerCase().replace(/[?:.!\s]+$/, "");
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const until = async (look, most = 1500) => { for (let spent = 0; ; spent += 40) { const seen = look(); if (seen || spent >= most) return seen; await wait(40); } };
  const words = node => { const copy = node?.cloneNode(true); copy?.querySelectorAll("[aria-hidden=true], .required").forEach(part => part.remove()); return tidy(copy?.textContent); };
  const starred = node => /\*\s*$/.test(node?.textContent || "");
  const select = input => input.closest(".select__container");

  function read(form) {
    const fields = [];
    // Once a file is attached, its input is gone and only the box is left.
    for (const box of form.querySelectorAll(".file-upload")) {
      const title = box.querySelector(".upload-label");
      fields.push({ id:title?.id.replace(/^upload-label-/, "") || "", type:"file", input:box.querySelector("input[type=file]"), box, label:words(title), required:box.getAttribute("aria-required") === "true" || starred(title) });
    }
    for (const input of form.querySelectorAll("input, textarea")) {
      if (input.closest(".iti__country-container, .file-upload") || ["hidden", "file"].includes(input.type) || input.getAttribute("aria-hidden") === "true") continue;
      const label = input.labels?.[0], needed = input.required || input.getAttribute("aria-required") === "true";
      if (["checkbox", "radio"].includes(input.type)) {
        const group = input.closest("fieldset"), box = group || input.closest(".field-wrapper, .checkbox__wrapper") || input.parentElement;
        if (fields.some(field => field.box === box)) continue;
        const title = group?.querySelector("legend") || label;
        fields.push({ id:group?.id || input.id, type:"tick", input, box, label:words(title), required:needed || group?.getAttribute("aria-required") === "true" || starred(title) });
      } else if (input.getAttribute("role") === "combobox") fields.push({ id:input.id, type:"select", input, box:select(input) || input.parentElement, label:words(label), required:needed || starred(label) });
      else fields.push({ id:input.id, type:input.localName === "textarea" ? "long" : "text", input, box:input.closest(".input-wrapper") || input.parentElement, label:words(label), required:needed || starred(label) });
    }
    // In the order someone reads them.
    // A finish date that's switched off by "Current role" isn't asked for.
    return fields.filter(field => (field.id || field.label) && !(field.input?.disabled && field.type !== "file")).sort((a, b) => a.box.compareDocumentPosition(b.box) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  }
  const same = (value, names) => { const found = names.filter(name => plain(name) === plain(value)); return found.length === 1 ? found[0] : undefined; };
  // The list of phone codes says "Portugal +351". The number itself settles it, and the country does when several share a code.
  function dialled(phone, country, names) {
    const digits = /^\s*\+/.test(phone || "") ? phone.replace(/\D/g, "") : "", home = name => plain(name).replace(/\s*\+\d+$/, "") === plain(country);
    const fits = names.map(name => ({ name, code:/\+(\d+)\s*$/.exec(tidy(name))?.[1] })).filter(({ name, code }) => code && (digits ? digits.startsWith(code) : home(name)));
    const longest = Math.max(0, ...fits.map(({ code }) => code.length)), best = fits.filter(({ code }) => code.length === longest);
    return (best.length > 1 ? best.filter(({ name }) => home(name)) : best).map(({ name }) => name)[0];
  }
  // "Chicago, Illinois, United States" among the places the page suggests. Every part we know has to be there, and only one place may have them all.
  function place(value, names) {
    const parts = value.split(",").map(plain).filter(Boolean), fits = names.filter(name => { const said = name.split(",").map(plain); return said[0] === parts[0] && parts.slice(1).every(part => said.includes(part) || said.length < 3 && part !== parts.at(-1)); });
    return fits.length === 1 ? fits[0] : undefined;
  }
  // Schools are listed under slightly different names: "University of Illinois at Chicago" and "University of Illinois Chicago".
  function school(value, names) {
    const letters = text => plain(text).replace(/\b(?:the|of|at|and|in)\b|[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim(), fits = names.filter(name => letters(name) === letters(value));
    return same(value, names) || (fits.length === 1 ? fits[0] : undefined);
  }

  // What the page itself shows as the answer.
  function chosen({ type, box }) {
    return type === "tick" ? [...box.querySelectorAll("input:checked")].map(one => words(one.labels?.[0])) : [...box.querySelectorAll(".select__multi-value__label")].map(one => tidy(one.innerText));
  }
  function valueOf({ type, input, box }) {
    if (type === "file") return tidy(box.querySelector(".file-upload__filename, [class*=filename]")?.textContent) || tidy(box.querySelector("textarea")?.value);
    if (type === "tick") return [...box.querySelectorAll("input:checked")].map(one => words(one.labels?.[0])).join(", ");
    if (type === "select") return [...box.querySelectorAll(".select__single-value, .select__multi-value__label")].map(one => tidy(one.innerText)).join(", ");
    return input.value.trim();
  }

  function write(input, value) {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles:true }));
    input.dispatchEvent(new Event("change", { bubbles:true }));
  }
  // Someone may be looking at another tab while this one fills, and then the browser sends no focus events of its own.
  const leave = input => { input.blur(); if (!document.hasFocus()) input.dispatchEvent(new FocusEvent("focusout", { bubbles:true })); };
  function press(input) {
    // The page opens a list on a whole click, not on the press alone.
    const control = select(input).querySelector(".select__control");
    for (const name of ["mousedown", "mouseup", "click"]) control.dispatchEvent(new MouseEvent(name, { bubbles:true, cancelable:true, button:0 }));
    if (!document.hasFocus()) input.dispatchEvent(new FocusEvent("focusin", { bubbles:true }));
  }
  const shut = input => { input.dispatchEvent(new KeyboardEvent("keydown", { key:"Escape", bubbles:true })); leave(input); };
  const listed = input => [...document.querySelectorAll(`[id^="react-select-${CSS.escape(input.id)}-option"]`)];

  // Opens the list, takes the option `choose` names, and leaves everything as it was if there isn't one.
  async function pick(field, choose, search) {
    const { input, box } = field, before = valueOf(field) || "\0";
    press(input);
    if (search) write(input, search);
    const none = () => !select(input).querySelector(".select__loading-indicator") && select(input).querySelector(".select__menu-notice--no-options");
    // A search starts a moment after the typing, so "no options" only counts once that has had time.
    if (search) await wait(420);
    const options = await until(() => { const found = listed(input); return found.length ? found : none() ? [] : null; }, search ? 4000 : 1000) || [];
    const names = options.map(one => tidy(one.innerText)), name = names.length ? choose(names) : undefined;
    if (name === undefined) { if (search) write(input, ""); shut(input); return false; }
    options[names.indexOf(name)].click();
    const done = await until(() => valueOf(field).includes(name) || valueOf(field) && !valueOf(field).includes(before), 600);
    leave(input);
    return !!done;
  }
  // Puts one answer in one field, or leaves the field as it was when the page has no such answer.
  async function put(field, value, { phone } = {}) {
    const { id, type, input, box } = field, many = [].concat(value);
    if (type === "tick") {
      const boxes = [...box.querySelectorAll("input")], wanted = boxes.length === 1 && many[0] === "yes" ? boxes : many.map(one => boxes.find(tick => plain(words(tick.labels?.[0])) === plain(one)));
      if (wanted.every(Boolean)) wanted.forEach(tick => tick.checked || tick.click());
    } else if (type === "select") {
      // "University of Illinois Chicago" is listed as "University of Illinois at Chicago", so it's looked for by its first words too.
      const name = many[0].split(",")[0].trim(), searches = id === "candidate-location" || /^discipline--/.test(id) ? [name] : /^school--/.test(id) ? [...new Set([name, name.replace(/\s+\S+$/, "")])] : [""];
      const choose = one => names => id === "country" ? dialled(phone, one, names) : id === "candidate-location" ? place(one, names) : /^school--/.test(id) ? school(one, names) : same(one, names);
      for (const one of many) for (const search of searches) if (await pick(field, choose(one), search)) break;
    } else if (type !== "file" && !Array.isArray(value)) write(input, value);
  }
  // The page uploads the file straight away, and shows its name once that has worked.
  async function attach(id, file) {
    const bytes = Uint8Array.from(atob(file.data), letter => letter.charCodeAt(0));
    const box = () => document.getElementById("upload-label-" + id)?.closest(".file-upload");
    const input = box()?.querySelector("input[type=file]");
    if (!input || input.files.length || box()?.querySelector(".file-upload__filename")) return false;
    const carry = new DataTransfer();
    carry.items.add(new File([bytes], file.name, { type:file.type }));
    input.files = carry.files;
    input.dispatchEvent(new Event("change", { bubbles:true }));
    await until(() => !box()?.querySelector("[role=progressbar]") && (box()?.querySelector(".file-upload__filename") || box()?.querySelector(".helper-text--error, [id$=-error]")?.textContent), 20000);
    return !!box()?.querySelector(".file-upload__filename");
  }
  // The page is drawn before it's working, and touching it too early can break it. Its phone field gets a list of countries
  // only once it's running. A form with no phone field gets a moment of quiet instead. Some pages throw the first drawing
  // away and make a new one, so the form is looked up afresh each time.
  async function awake(form) {
    if (document.readyState !== "complete") await new Promise(done => addEventListener("load", done, { once:true }));
    if (!await until(() => form()?.querySelector(".iti__country-list"), form()?.querySelector("#phone") ? 15000 : 0)) await wait(2000);
    await wait(60);
  }
  return { read, valueOf, chosen, put, attach, awake, plain };
})();
