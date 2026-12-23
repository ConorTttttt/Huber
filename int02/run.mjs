import { boot, shutdown } from "./bridge.mjs";
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await shutdown();
    process.exit();
  });
try {
  await boot();
} catch {
  await shutdown();
  console.error("INT-02 unavailable. Check binaries, state and binding.");
  process.exit(1);
}
