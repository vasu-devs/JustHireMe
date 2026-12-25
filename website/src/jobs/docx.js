import { Unzip, UnzipInflate } from "fflate";
import { headingOf } from "./headings.js";

// Read Word's text with the type it is set in, as the same lines a PDF gives.
// Embedded objects are never opened and links are never followed.
export function docxLines(bytes, parse = xml => new DOMParser().parseFromString(xml, "application/xml")) {
  const parts = new Map();
  let size = 0;
  const zip = new Unzip(file => {
    // Names and contact details often sit in the page header.
    if (!/^word\/(?:document|styles|(?:header|footer)\d*|_rels\/document\.xml)\.(?:xml|rels)$/.test(file.name)) return;
    const decoder = new TextDecoder(), part = { xml:"", complete:false };
    parts.set(file.name, part);
    file.ondata = (error, chunk, final) => {
      if (error) throw error;
      size += chunk.length;
      if (size > 8 * 1024 * 1024) throw new Error("Oversized document");
      part.xml += decoder.decode(chunk, { stream:!final });
      part.complete = final;
    };
    file.start();
  });
  zip.register(UnzipInflate);
  for (let i = 0; i < bytes.length; i += 8192) zip.push(bytes.subarray(i, i + 8192), i + 8192 >= bytes.length);
  const main = parts.get("word/document.xml");
  if (!main?.complete) throw new Error("Invalid document");
  const open = (part, root) => {
    if (/<!DOCTYPE/i.test(part.xml)) throw new Error("Invalid document");
    const { documentElement } = parse(part.xml);
    if (documentElement.localName !== root) throw new Error("Invalid Word XML");
    return documentElement;
  };
  const optional = (name, root) => { try { return parts.get(name)?.complete ? open(parts.get(name), root) : undefined; } catch { return undefined; } };
  const styles = stylesOf(optional("word/styles.xml", "styles")), relations = optional("word/_rels/document.xml.rels", "Relationships");
  const seen = new Set(), edges = kind => [...parts].filter(([name, part]) => name.startsWith("word/" + kind) && part.complete)
    .flatMap(([, part]) => read(open(part, kind === "header" ? "hdr" : "ftr"), styles)).filter(line => !seen.has(line.text) && seen.add(line.text));
  const links = relations ? [...relations.childNodes].filter(node => /hyperlink$/.test(node.getAttribute?.("Type") || "")).map(node => node.getAttribute("Target")).filter(url => /^https?:\/\//.test(url || "")).slice(0, 40) : [];
  return { lines:[...edges("header"), ...read(open(main, "document"), styles), ...edges("footer")], links };
}

const child = (node, name) => node && [...node.childNodes].find(item => item.localName === name);
const value = (node, name) => { const found = child(node, name); return found ? found.getAttribute("w:val") ?? "" : undefined; };
const on = (node, name) => { const found = value(node, name); return found === undefined ? undefined : !/^(?:0|false|off|none)$/.test(found); };
const face = format => format ? { bold:on(format, "b"), italic:on(format, "i"), caps:on(format, "caps") ?? on(format, "smallCaps"), size:value(format, "sz") ? value(format, "sz") / 2 : undefined, hidden:on(format, "vanish") } : {};
const over = (one, two) => ({ ...one, ...Object.fromEntries(Object.entries(two).filter(([, item]) => item !== undefined)) });

function stylesOf(root) {
  const raw = new Map(), done = new Map();
  let usual = { bold:false, italic:false, caps:false, size:11 };
  if (root) {
    usual = over(usual, face(child(child(child(root, "docDefaults"), "rPrDefault"), "rPr")));
    for (const node of root.childNodes) if (node.localName === "style") {
      raw.set(node.getAttribute("w:styleId"), { name:value(node, "name") || "", from:value(node, "basedOn"), list:!!child(child(node, "pPr"), "numPr"), ...{ face:face(child(node, "rPr")) } });
      if (node.getAttribute("w:type") === "paragraph" && /^(?:1|true)$/.test(node.getAttribute("w:default") || "")) raw.set("", raw.get(node.getAttribute("w:styleId")));
    }
  }
  const get = (id = "", depth = 0) => {
    if (done.has(id)) return done.get(id);
    const style = raw.get(id), base = style?.from !== undefined && depth < 12 ? get(style.from, depth + 1) : { ...usual, name:"", list:false };
    const full = style ? { ...over(base, style.face), name:style.name, list:style.list || base.list } : base;
    done.set(id, full);
    return full;
  };
  return { of:get, face:id => raw.get(id)?.face || {} };
}

function read(root, styles) {
  const boxes = [], lines = [];
  let gap = 2;
  const blocks = (node, x, out) => {
    for (const item of node.childNodes) {
      const name = item.localName;
      // A text box is stored twice, once for older versions of Word.
      if (!name || name === "Fallback" || name === "del" || name === "moveFrom") continue;
      if (name === "p") paragraph(item, x, out);
      else if (name === "tbl") table(item, x, out);
      else blocks(item, x, out);
    }
    return out;
  };
  function paragraph(node, x, out) {
    const format = child(node, "pPr"), style = styles.of(value(format, "pStyle")), number = child(format, "numPr"), left = +(child(format, "ind")?.getAttribute("w:left") || 0) / 20;
    const marked = number ? !/^0$/.test(value(number, "numId") || "") : style.list && !/heading|title/i.test(style.name) || /^list ?(?:bullet|number)/i.test(style.name);
    const rows = [[[]]];
    const words = (item, look) => {
      for (const part of item.childNodes) {
        const name = part.localName;
        if (!name || name === "Fallback" || name === "del" || name === "moveFrom" || name === "instrText") continue;
        if (name === "txbxContent") boxes.push(blocks(part, 0, []));
        else if (name === "r") { const own = child(part, "rPr"), run = over(over(look, styles.face(value(own, "rStyle"))), face(own)); if (!run.hidden) words(part, run); }
        else if (name === "t") rows.at(-1).at(-1).push({ text:part.textContent, ...look });
        else if (name === "sym") rows.at(-1).at(-1).push({ text:" ", ...look });
        else if (name === "noBreakHyphen") rows.at(-1).at(-1).push({ text:"-", ...look });
        else if (name === "tab" && item.localName === "r") rows.at(-1).push([]);
        else if (name === "br" || name === "cr") rows.push([[]]);
        else if (name !== "pPr" && name !== "rPr") words(part, look);
      }
    };
    words(node, style);
    for (const [i, row] of rows.entries()) {
      const cells = row.map(cell).filter(item => item.text);
      if (!cells.length) { gap = 2; continue; }
      const line = make(cells, x + left);
      if (marked && !i) { line.marked = true; line.text = "• " + line.text; line.cells[0].text = "• " + line.cells[0].text; }
      line.style = /^heading|title/i.test(style.name) ? style.name : "";
      out.push(line);
    }
  }
  function cell(pieces) {
    const runs = [];
    for (const { text, bold, italic, caps, size } of pieces) {
      const last = runs.at(-1);
      if (last && last.bold === bold && last.italic === italic && last.caps === caps && last.size === size) last.text += text; else runs.push({ text, bold:!!bold, italic:!!italic, caps:!!caps, size });
    }
    return { text:runs.map(run => run.text).join("").replace(/\s+/g, " ").trim(), runs:runs.filter(run => run.text.trim()) };
  }
  function make(cells, x) {
    const runs = cells.flatMap(item => item.runs), text = cells.map(item => item.text).join("\t"), all = test => runs.length > 0 && runs.every(test), line = { text, cells:cells.map((item, i) => ({ x:x + i, ...item })), x, end:x + text.length * 5, inner:x, size:Math.max(...runs.map(run => run.size)), marked:false, gap, page:0, word:true,
      bold:all(run => run.bold), italic:all(run => run.italic), caps:all(run => run.caps) || /\p{Lu}{3}/u.test(text) && text === text.toUpperCase() };
    gap = 1;
    return line;
  }
  function table(node, x, out) {
    const rows = [...node.childNodes].filter(item => item.localName === "tr").map(row => [...row.childNodes].flatMap(item => item.localName === "sdt" ? [...child(item, "sdtContent")?.childNodes || []] : [item]).filter(item => item.localName === "tc").map((item, i) => { gap = 2; return blocks(item, x + i * 200, []); }));
    const wide = Math.max(0, ...rows.map(row => row.length));
    // A table that only holds the page's columns: each column is read from top to bottom.
    const pages = wide > 1 && rows.some(row => row.filter(lines => lines.some(line => !line.marked && line.cells.length < 2 && headingOf(line.text.replace(/:$/, ""))) && lines.length > 3).length > 1);
    if (pages) {
      const columns = Array.from({ length:wide }, (_, i) => rows.flatMap(row => row[i] || [])).filter(column => column.length);
      const main = columns.find(column => column.some(line => headingOf(line.text) === "experience")) || columns.reduce((a, b) => b.length > a.length ? b : a);
      out.push(...main);
      for (const column of columns) if (column !== main) out.push(...column.map((line, i) => ({ ...line, stream:1, starts:!i, side:!i })));
      return;
    }
    for (const row of rows) {
      const filled = row.filter(lines => lines.length);
      if (!filled.length) { gap = 2; continue; }
      if (filled.length === 1) { out.push(...filled[0]); continue; }
      // Level with each other: the first line of every cell. The rest stands under it.
      const first = filled.map(lines => lines[0]), short = lines => lines.length > 1 && lines.every(line => !line.marked && line.text.length < 40) && lines.length < 4;
      const whole = filled.map((lines, i) => i < filled.length - 1 && short(lines) ? [{ ...first[i], cells:[{ ...first[i].cells[0], text:lines.map(line => line.text).join(" "), runs:lines.flatMap(line => line.cells.flatMap(item => item.runs)).map((run, at) => at ? { ...run, text:" " + run.text } : run) }] }] : lines);
      const cells = whole.flatMap(lines => lines[0].cells);
      out.push({ ...whole.at(-1)[0], ...whole[0][0], text:cells.map(item => item.text).join("\t"), cells, marked:false, bold:first.every(line => line.bold), gap:2 }, ...whole.flatMap(lines => lines.slice(1)));
    }
  }
  blocks(root, 0, lines);
  // Text boxes float beside the page. One that names the person comes first.
  const [before, after] = [boxes.filter(box => box.some(line => line.size > 16)), boxes.filter(box => !box.some(line => line.size > 16))];
  return [...before.flat(), ...lines, ...after.flatMap(box => box.map((line, i) => ({ ...line, stream:1, starts:!i, side:!i })))];
}
