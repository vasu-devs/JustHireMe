import { Unzip, UnzipInflate } from "fflate";

// Only read Word's text. Never resolve hyperlinks or embedded objects.
export function docxText(bytes, parse = xml => new DOMParser().parseFromString(xml, "application/xml")) {
  const parts = new Map();
  let size = 0;
  const zip = new Unzip(file => {
    // Names and contact details often sit in the page header.
    if (!/^word\/(?:document|header\d*)\.xml$/.test(file.name)) return;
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
  const read = ({ xml }, root) => {
    if (/<!DOCTYPE/i.test(xml)) throw new Error("Invalid document");
    const doc = parse(xml);
    if (doc.documentElement.localName !== root) throw new Error("Invalid Word XML");
    return partText(doc);
  };
  const headers = [...parts].filter(([name, part]) => name !== "word/document.xml" && part.complete).map(([, part]) => read(part, "hdr"));
  return [...new Set(headers.map(text => text.trim()).filter(Boolean)), read(main, "document")].join("\n");
}

function partText(doc) {
  const lines = [];
  function walk(node) {
    for (const child of node.childNodes) {
      const name = child.localName;
      // A text box is stored twice, once for older versions of Word.
      if (!name || name === "Fallback" || name === "del") continue;
      if (name === "t") lines.push(child.textContent);
      else if (name === "tab" && node.localName === "r") lines.push("\t");
      else if (name === "br" || name === "cr") lines.push("\n");
      else if (name === "p") {
        lines.push("\n");
        if (listed(child)) lines.push("• ");
        walk(child);
        lines.push("\n");
      } else walk(child);
    }
  }
  walk(doc.documentElement);
  return lines.join("").replace(/\n{2,}/g, "\n").trim();
}

function listed(paragraph) {
  const format = [...paragraph.childNodes].find(node => node.localName === "pPr");
  if (!format) return false;
  const inside = [...format.childNodes];
  const number = inside.find(node => node.localName === "numPr");
  if (number) return ![...number.childNodes].some(node => node.localName === "numId" && /^0$/.test(node.getAttribute("w:val")));
  return /^List ?(?:Bullet|Number)/i.test(inside.find(node => node.localName === "pStyle")?.getAttribute("w:val") || "");
}
