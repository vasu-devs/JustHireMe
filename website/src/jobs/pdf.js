import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import worker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = worker;

export async function pdfText(bytes) {
  // PDF.js transfers its input to the worker. Keep the original File separate.
  const task = getDocument({ data: bytes, useWorkerFetch: false, useWasm: false, disableFontFace: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 30) throw new Error("Too many pages");
    const lines = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      let line = "", last;
      for (const item of items) {
        if (!("str" in item)) continue;
        const [x, y] = item.transform.slice(4);
        if (last && Math.abs(last.y - y) > Math.max(3, item.height * 0.55)) {
          lines.push(line);
          line = "";
        }
        if (line && last && x - last.end > 1.5) line += " ";
        line += item.str;
        last = { y, end: x + item.width };
        if (item.hasEOL) {
          lines.push(line);
          line = "";
        }
      }
      lines.push(line);
      page.cleanup();
    }
    return lines.join("\n");
  } finally {
    await task.destroy();
  }
}
