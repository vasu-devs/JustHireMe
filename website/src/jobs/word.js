import { strToU8, zipSync } from "fflate";

// Minimal WordprocessingML with literal runs only. No macros, linked assets,
// tracking fields or external document relationships.
const escape = text => text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"")
  .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const xml = text => strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+text);

export function wordDocument(lines) {
  const paragraphs = lines.map(({text,type}) => {
    const heading = type === "heading", title = type === "name";
    return '<w:p><w:pPr>' + (heading || title || type === "entry" ? '<w:keepNext/>' : '') +
      '<w:spacing w:before="'+(heading ? 200 : 0)+'" w:after="'+(text ? 70 : 0)+'" w:line="272" w:lineRule="auto"/></w:pPr>' +
      '<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>' +
      (heading || title || type === "entry" ? '<w:b/>' : '') + '<w:sz w:val="'+(title ? 38 : heading ? 25 : text ? 22 : 8)+'"/></w:rPr>' +
      '<w:t xml:space="preserve">'+escape(text)+'</w:t></w:r></w:p>';
  }).join("");
  return zipSync({
    "[Content_Types].xml": xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    "_rels/.rels": xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    "word/document.xml": xml('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs+
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="1000" w:bottom="850" w:left="1000" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr></w:body></w:document>'),
  });
}
