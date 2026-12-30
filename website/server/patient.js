// The database as reached from a home line, where a request now and then hangs.
// One at a time, and asked again when an answer is lost. Files also go to a folder
// here, so last night's list is read from this disk instead of the database.
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const lost = /timeout|terminated|closed|ETIMEDOUT|ECONNRESET|EPIPE|EAI_AGAIN/i;

export function patient(store, folder, { tries = 8, pause = 2000 } = {}) {
  let line = Promise.resolve();
  async function ask(name, values) {
    for (let turn = 1; ; turn++) {
      try { return await store.call(name, values); }
      catch (error) {
        // The answer was lost before, not the work: this piece is already stored.
        if (turn > 1 && name === "add_file" && /23505/.test(error.message)) return true;
        if (turn === tries || !lost.test(error.message)) throw error;
        await wait(pause);
        // The other two that change something. Look whether it happened before asking again.
        if (name === "publish" && (await ask("catalog"))?.revision === values.meta.revision) return true;
        if (name === "claim" && (await ask("status")).runs[0]?.started === values.report.started) return "claimed";
      }
    }
  }
  return {
    get ready() { return store.ready; },
    call:(name, values) => line = line.catch(() => {}).then(() => ask(name, values)),
    async recall(name) { try { return await readFile(join(folder, name), "utf8"); } catch { return null; } },
    async keep(name, body) {
      const path = join(folder, name);
      await mkdir(dirname(path), { recursive:true });
      await writeFile(path, body);
    },
    // Only the live list is read again.
    async tidy(revision) {
      for (const name of await readdir(folder).catch(() => [])) if (name !== revision && /^[0-9a-f-]{36}$/.test(name)) await rm(join(folder, name), { recursive:true });
    },
  };
}
