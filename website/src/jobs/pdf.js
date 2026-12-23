import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import worker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { pageLines } from "./pageLines.js";

GlobalWorkerOptions.workerSrc = worker;

export async function pdfText(bytes) {
  // PDF.js transfers its input to the worker. Keep the original File separate.
  const task = getDocument({ data: bytes, useWorkerFetch: false, useWasm: false, disableFontFace: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 30) throw new Error("Too many pages");
    const lines = [], links = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      lines.push(...pageLines((await page.getTextContent()).items, page.view[2] - page.view[0], n === 1));
      // "LinkedIn" and "Portfolio" are often links with no address in the text.
      if (n === 1) for (const { url } of await page.getAnnotations()) if (/^https:\/\//.test(url || "") && links.length < 12) links.push(url);
      page.cleanup();
    }
    return { text:lines.join("\n"), links, joined:true };
  } finally {
    await task.destroy();
  }
}
