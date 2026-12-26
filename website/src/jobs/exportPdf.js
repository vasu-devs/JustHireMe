import pdfMake from "pdfmake/build/pdfmake";
import fonts from "pdfmake/build/vfs_fonts";

pdfMake.addVirtualFileSystem(fonts);

// The bundled font covers Latin, Greek and Cyrillic. Anything else would print
// as empty boxes, so the caller offers Word or the browser's own print instead.
export const printable = text => !/[^\u0000-\u04ff\u1e00-\u1fff\u2000-\u206f\u20a0-\u20bf\u2100-\u214f\u2190-\u21ff\u2212\u25a0-\u25ff\u2022]/u.test(text);

export function exportPdf(lines) {
  const content = lines.map(({ text, type, title, detail, dates }) =>
    type === "entry" ? { headlineLevel:1, margin:[0, 3, 0, 1], columnGap:14, columns:[
      { width:"*", text:[{ text:title, bold:true }, detail ? " · " + detail : ""] },
      ...dates ? [{ width:"auto", text:dates, color:"#4c5750", alignment:"right" }] : [],
    ] } :
    type === "point" ? { margin:[0, 0, 0, 2], columns:[{ width:11, text:"•" }, { width:"*", text }] } :
    { text:text || " ", style:type, headlineLevel:["name", "heading"].includes(type) ? 1 : undefined });
  const doc = pdfMake.createPdf({
    pageSize:"A4", pageMargins:[48, 44, 48, 44], info:{ title:lines[0]?.text },
    defaultStyle:{ fontSize:10.5, lineHeight:1.2, color:"#212b25" },
    styles:{
      name:{ fontSize:22, bold:true, margin:[0, 0, 0, 1] },
      contact:{ color:"#4c5750", margin:[0, 0, 0, 1] },
      heading:{ fontSize:12, bold:true, color:"#244d36", margin:[0, 2, 0, 3] },
      space:{ fontSize:5 },
    },
    content,
    // Never leave a heading alone at the foot of a page.
    pageBreakBefore:(node, following) => node.headlineLevel === 1 && !following.length,
  });
  return new Promise(resolve => doc.getBlob(resolve));
}
