// Pools campaigns that ran the same code and seed, for example one per CI machine.
// Usage: node workload/report.mjs --out <directory> [--expect 20] <campaign directory>...
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { aggregate, exitCode, privacyFindings, render } from "./results.mjs";

const json = (path) => JSON.parse(readFileSync(path, "utf8"));
export function writeReport(dirs, out, expect) {
  const campaigns = dirs.map((dir) => ({
    campaign: json(join(dir, "campaign.json")),
    runs: readdirSync(join(dir, "runs"))
      .filter((id) => existsSync(join(dir, "runs", id, "run.json")))
      .map((id) => json(join(dir, "runs", id, "run.json"))),
  }));
  const report = aggregate(campaigns, expect);
  const files = {
    "report.json": JSON.stringify(report, null, 2) + "\n",
    "report.md": render(report),
  };
  if (privacyFindings(Object.values(files).join("")).length)
    throw Error("The report holds something private and was not written");
  mkdirSync(out, { recursive: true });
  for (const [name, text] of Object.entries(files))
    writeFileSync(join(out, name), text, { flag: "wx", mode: 0o600 });
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { out: { type: "string" }, expect: { type: "string" } },
  });
  const expect =
    values.expect === undefined ? undefined : Number(values.expect);
  if (
    !values.out ||
    !positionals.length ||
    !(expect === undefined || expect > 0)
  )
    throw Error(
      "Usage: node workload/report.mjs --out <directory> [--expect 20] <campaign directory>...",
    );
  const report = writeReport(positionals, values.out, expect);
  console.log(render(report));
  process.exitCode = exitCode(report);
}
