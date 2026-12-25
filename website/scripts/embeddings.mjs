// The small language model that learn-closeness.mjs reads postings with. It never reaches the page.
import { readFile } from "node:fs/promises";
import { Tokenizer } from "@huggingface/tokenizers";
import * as ort from "onnxruntime-web/wasm";
import { modelFiles } from "./prepare-model.mjs";

const size = 384;
export async function load() {
  const [config, vocab, model, runtime] = await Promise.all(["tokenizer_config.json", "tokenizer.json", "model.onnx", "ort-wasm-simd-threaded.wasm"]
    .map(async file => { const bytes = await readFile(new URL(file, modelFiles)); return file.endsWith(".json") ? JSON.parse(bytes) : new Uint8Array(bytes); }));
  const tokenizer = new Tokenizer(vocab, config);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { mjs: new URL("ort-wasm-simd-threaded.mjs", modelFiles).href };
  ort.env.wasm.wasmBinary = runtime;
  const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
  return async texts => {
    const ids = texts.map(text => {
      const tokens = tokenizer.encode(text).ids;
      return tokens.length > 64 ? [...tokens.slice(0, 63), tokens.at(-1)] : tokens;
    });
    const width = Math.max(...ids.map(row => row.length));
    const inputs = {};
    for (const name of session.inputNames) {
      const data = new BigInt64Array(width * ids.length);
      ids.forEach((row, i) => {
        if (name === "input_ids") data.set(row.map(BigInt), width * i);
        if (name === "attention_mask") data.fill(1n, width * i, width * i + row.length);
      });
      inputs[name] = new ort.Tensor("int64", data, [ids.length, width]);
    }
    const outputs = await session.run(inputs);
    const hidden = outputs.last_hidden_state;
    if (hidden.dims[2] !== size) throw new Error("Unexpected MiniLM output");
    // Mean-pool only real tokens. The subsequent L2 normalization cancels
    // the division by token count, giving a unit vector for cosine scoring.
    return ids.map((row, i) => {
      const vector = new Float32Array(size);
      for (let j = 0; j < row.length; j++) {
        const offset = (i * width + j) * size;
        for (let k = 0; k < size; k++) vector[k] += hidden.data[offset + k];
      }
      const norm = Math.hypot(...vector);
      if (!norm) throw new Error("Empty embedding");
      return vector.map(value => value / norm);
    });
  };
}

// Use separate role and qualification views. Share identical public passages
// across jobs.
export function passage(title, body) {
  const parts = body.split(/\n+/).map(line=>line.replace(/^[•* -]+/,"").trim()).filter(Boolean);
  const text = parts.length < 3 ? parts.join(" ") :
    [parts[0],parts[Math.floor(parts.length/2)],parts.at(-1)].map(s=>s.slice(0,110)).join(". ");
  return (title + ". " + text).replace(/\s+/g," ").slice(0,420);
}
