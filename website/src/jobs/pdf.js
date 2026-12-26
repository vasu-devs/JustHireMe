import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import worker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { layOut, readPages } from "./pageLines.js";

GlobalWorkerOptions.workerSrc = worker;

// PDF.js fetches its other half by itself, and calls a dropped line a broken file. Fetch it first, so the two can be told apart.
export async function pdfReady() {
  const half = await fetch(worker);
  if (!half.ok) throw new Error("PDF reader unavailable");
  await half.arrayBuffer();
}

export async function pdfLines(bytes) {
  // PDF.js transfers its input to the worker. Keep the original File separate.
  const task = getDocument({ data: bytes, useWorkerFetch: false, useWasm: false, disableFontFace: true, fontExtraProperties: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 30) throw new Error("Too many pages");
    const { pages, links } = await readPages(pdf);
    return { lines:layOut(pages), links };
  } finally {
    await task.destroy();
  }
}
