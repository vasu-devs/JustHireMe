import { strToU8, zipSync } from "fflate";

// Minimal WordprocessingML with literal runs only. No macros, linked assets,
// tracking fields or external document relationships.
const escape = text => text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"")
  .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const xml = text => strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+text);

const run = (text, { bold, size = 21, color = "212B25" } = {}) => '<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>' +
  (bold ? '<w:b/>' : '') + '<w:color w:val="' + color + '"/><w:sz w:val="' + size + '"/></w:rPr>' +
  (text === "\t" ? '<w:tab/>' : '<w:t xml:space="preserve">' + escape(text) + '</w:t>') + '</w:r>';
const paragraph = (runs, { keep, format = "" } = {}) => '<w:p><w:pPr>' + (keep ? '<w:keepNext/>' : '') + format +
  '</w:pPr>' + runs + '</w:p>';
const spacing = (before, after) => '<w:spacing w:before="' + before + '" w:after="' + after + '" w:line="259" w:lineRule="auto"/>';

export function wordDocument(lines) {
  const paragraphs = lines.map(({ text, type, title, detail, dates }) => {
    if (type === "name") return paragraph(run(text, { bold:true, size:40 }), { keep:true, format:spacing(0, 20) });
    if (type === "heading") return paragraph(run(text, { bold:true, size:25, color:"244D36" }), { keep:true, format:spacing(120, 60) });
    if (type === "contact") return paragraph(run(text, { color:"4C5750" }), { format:spacing(0, 20) });
    if (type === "entry") return paragraph(run(title, { bold:true }) + (detail ? run(" · " + detail) : "") + (dates ? run("\t") + run(dates, { color:"4C5750" }) : ""),
      { keep:true, format:'<w:tabs><w:tab w:val="right" w:pos="9906"/></w:tabs>' + spacing(60, 20) });
    if (type === "point") return paragraph(run("•") + run("\t") + run(text),
      { format:'<w:tabs><w:tab w:val="left" w:pos="260"/></w:tabs>' + spacing(0, 40) + '<w:ind w:left="260" w:hanging="260"/>' });
    return paragraph(run(text || "", { size:text ? 21 : 8 }), { format:spacing(0, text ? 60 : 0) });
  }).join("");
  return zipSync({
    "[Content_Types].xml": xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    "_rels/.rels": xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    "word/document.xml": xml('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs+
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="1000" w:bottom="850" w:left="1000" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr></w:body></w:document>'),
  });
}
