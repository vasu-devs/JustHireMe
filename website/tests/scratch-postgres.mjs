// A real, empty Postgres holding server/store.sql, on a free local port. It needs
// the `postgresql` package and nothing else, and is thrown away afterwards.
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const schema = resolve(import.meta.dirname, "../server/store.sql");

export async function scratchPostgres() {
  try { await run("initdb", ["--version"]); } catch { return null; }
  // On disk, not in /tmp, which is memory on some machines.
  const home = await mkdtemp("/var/tmp/jhm-postgres-"), word = join(home, "word"), data = join(home, "data");
  await writeFile(word, "scratch");
  await run("initdb", ["-D", data, "-U", "scratch", "--auth=scram-sha-256", "--pwfile=" + word, "-E", "UTF8", "--no-sync"]);
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");
  const server = spawn("postgres", ["-D", data, "-p", String(port), "-h", "127.0.0.1", "-k", home, "-F"], { stdio:"ignore" });
  const url = `postgresql://scratch:scratch@127.0.0.1:${port}/postgres?sslmode=require`;
  const load = () => run("psql", ["-q", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-p", String(port), "-U", "scratch", "-d", "postgres", "-f", schema],
    { env:{ ...process.env, PGPASSWORD:"scratch", PGOPTIONS:"-c client_min_messages=warning" } });
  for (let tries = 0; ; tries++) {
    try { await load(); break; }
    catch (error) {
      if (tries > 40 || !/connect|starting up/.test(error.stderr)) throw error;
      await new Promise(done => setTimeout(done, 100));
    }
  }
  return {
    url, load,
    async stop() {
      server.kill("SIGINT");
      await once(server, "exit");
      await rm(home, { recursive:true });
    },
  };
}
