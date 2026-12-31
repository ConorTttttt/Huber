// Starts the Rust witness and speaks to it over private pipes. One request at a time.
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
const binary = resolve(import.meta.dirname, "../target/debug/int01");

/// A deliberate, one-time step. The process creates the store and exits.
export function found(config, founding) {
  const made = spawnSync(binary, ["--witness"], {
    input: JSON.stringify({ ...config, found: founding }) + "\n",
    encoding: "utf8",
    timeout: 10000,
  });
  if (made.status !== 0 || made.stdout !== "true\n")
    throw Error("Founding failed");
}

/// Opens an existing store. It never creates or replaces one.
export async function open(config) {
  const proc = spawn(binary, ["--witness"], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  proc.stdin.on("error", () => {});
  const lines = createInterface({ input: proc.stdout })[Symbol.asyncIterator]();
  proc.stdin.write(JSON.stringify(config) + "\n");
  if ((await lines.next()).value !== "true")
    throw Error("Witness store refused");
  let queue = Promise.resolve();
  return {
    rpc(request) {
      const job = queue.then(async () => {
        if (proc.exitCode !== null || proc.signalCode) throw Error("offline");
        proc.stdin.write(JSON.stringify(request) + "\n");
        return JSON.parse((await lines.next()).value);
      });
      queue = job.catch(() => {});
      return job;
    },
    async stop() {
      if (proc.exitCode !== null || proc.signalCode) return;
      const exit = once(proc, "exit");
      proc.kill("SIGKILL");
      await exit;
    },
  };
}
