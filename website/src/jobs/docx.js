import { Unzip, UnzipInflate } from "fflate";

// Only read Word's document text. Never resolve hyperlinks or embedded objects.
export function docxText(bytes) {
  const decoder = new TextDecoder();
  let xml = "", size = 0, complete = false;
  const zip = new Unzip(file => {
    if (file.name !== "word/document.xml") return;
    file.ondata = (error, chunk, final) => {
      if (error) throw error;
      size += chunk.length;
      if (size > 8 * 1024 * 1024) throw new Error("Oversized document");
      xml += decoder.decode(chunk, { stream: !final });
      complete = final;
    };
    file.start();
  });
  zip.register(UnzipInflate);
  for (let i = 0; i < bytes.length && !complete; i += 8192) {
    zip.push(bytes.subarray(i, i + 8192), i + 8192 >= bytes.length);
  }
  if (!complete || /<!DOCTYPE/i.test(xml)) throw new Error("Invalid document");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.documentElement.localName !== "document") throw new Error("Invalid Word XML");
  const lines = [];
  for (const node of doc.getElementsByTagNameNS("*", "*")) {
    if (node.localName === "t") lines.push(node.textContent);
    else if (node.localName === "tab") lines.push(" ");
    else if (["p", "br", "cr"].includes(node.localName)) lines.push("\n");
  }
  return lines.join("");
}
