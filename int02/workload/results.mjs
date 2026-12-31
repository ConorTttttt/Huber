// Pure functions: one run's verdict, statistics over many, and the written report.
import { summarize } from "../diagnostics.mjs";
import { judge } from "./evidence.mjs";
import { scenarios } from "./scenarios.mjs";

export const runSchema = "huber.rel01.run/3";
export const campaignSchema = "huber.rel01.campaign/1";
export const reportSchema = "huber.rel01.report/3";

// Published files hold counts, classes, times and names from this repository. Anything
// shaped like a key, digest, signature or coordinate is refused without knowing its value.
const shapes = {
  "hex-secret-or-digest": /[0-9a-f]{64}/i,
  "holochain-hash": /uhC[A-Za-z0-9][A-Za-z0-9_-]{20}/,
  coordinate: /-?\d{1,3}\.\d{4,}/,
  "test-marker": /PLACE-|GPS-|NOTE-|lan-(dalton-sq|station|uni|rli)/,
};
export function privacyFindings(text, secrets = []) {
  const found = Object.keys(shapes).filter((k) => shapes[k].test(text));
  if (secrets.some((s) => s && text.includes(s))) found.push("known-secret");
  return found;
}

// `planned` always becomes a record, whatever happened to the process.
export function conclude(planned, observed) {
  const { child, exit = {}, events, leftover = 0, stopped } = observed;
  const spec = scenarios[planned.scenario];
  const failures = [];
  if (stopped) failures.push(stopped);
  else if (!child) failures.push("crashed");
  else if (!child.completed || exit.code !== 0) failures.push("journey");
  const completed = !!child?.completed;
  // Five participants, whether or not they took part in the ride.
  const audited =
    !!child?.audit?.agreements &&
    child.audit.vaultsRead === 5 &&
    child.audit.chainsRead === 5 &&
    !!child.audit.commands;
  if (!audited) failures.push("unaudited");
  const receipts = audited
    ? judge(child.audit, completed)
    : {
        expected: 0,
        held: 0,
        lost: 0,
        duplicate: 0,
        conflicting: 0,
        unsettled: 0,
        problems: [],
      };
  const commands = child?.audit?.commands ?? null;
  const falseConfirmations = child?.falseConfirmations ?? 0;
  for (const [name, n] of Object.entries({
    "lost-receipt": receipts.lost,
    "duplicate-receipt": receipts.duplicate,
    "conflicting-evidence": receipts.conflicting,
    "false-confirmation": falseConfirmations,
    // Every scenario completes exactly one ride, so its steps must have been checked.
    "unproven-command":
      commands &&
      (Object.keys(commands.problems).length ||
        commands.verified !== commands.decided ||
        (completed && commands.completedRides !== 1)),
  }))
    if (n) failures.push(name);
  if (child && !child.cleanLogs) failures.push("private-data-in-log");
  const exits = child?.exits ?? [];
  const unexpectedExits = exits.filter((e) => !e.deliberate).length;
  if (unexpectedExits) failures.push("unexpected-exit");
  if (leftover) failures.push("leftover-process");
  const faults = child?.faults ?? {};
  if (
    completed &&
    Object.entries(spec.faults).some(([k, n]) => faults[k]?.length !== n)
  )
    failures.push("fault-not-exercised");
  const calls = {};
  for (const e of events ?? [])
    if (e.event === "call-end")
      ((calls[e.fn] ??= {})[e.result === "ok" ? "ok" : "failed"] ??= []).push(
        e.ms,
      );
  const summary = events && summarize(events);
  return {
    schema: runSchema,
    ...planned,
    outcome: failures.length ? "failed" : "passed",
    failures,
    failure: child?.failure ?? null,
    exit,
    lastStep: child?.step ?? null,
    plan: child?.plan ?? null,
    audited,
    vaultsRead: child?.audit?.vaultsRead ?? 0,
    receipts,
    commands,
    falseConfirmations,
    faults,
    commandRetries: child?.commandRetries ?? null,
    polls: child?.polls ?? null,
    processes: {
      unexpectedExits: child ? unexpectedExits : null,
      injectedExits: exits.filter((e) => e.injected).length,
      leftover,
    },
    // Raw text matches are counted with diagnostics off too.
    logMatches: child?.matches ?? null,
    diagnosticsSummary: summary
      ? { ...summary, dropped: child?.diagnostics?.dropped ?? null }
      : null,
    timings: child?.metrics ?? {},
    zomeCallMs: calls,
    publication: child?.publication ?? null,
    publicationAtEnd: child?.audit?.publication ?? null,
    resources: child?.resources ?? {},
  };
}

// Nearest rank, so every reported value is one that was observed.
export function distribution(values) {
  if (!values.length) return { n: 0 };
  const v = [...values].sort((a, b) => a - b);
  const rank = (q) => v[Math.max(0, Math.ceil(q * v.length) - 1)];
  // Below 20 samples the 95th percentile is only the maximum under another name.
  return {
    n: v.length,
    p50: rank(0.5),
    p95: v.length < 20 ? null : rank(0.95),
    max: v.at(-1),
  };
}

const safety = new Set([
  "lost-receipt",
  "duplicate-receipt",
  "conflicting-evidence",
  "false-confirmation",
  "unproven-command",
  "private-data-in-log",
  "private-data-in-results",
]);
const sum = (list, f) => list.reduce((a, x) => a + (f(x) ?? 0), 0);
const tally = (into, from) => {
  for (const [k, n] of Object.entries(from ?? {})) into[k] = (into[k] ?? 0) + n;
};

function configuration(scenario, diagnostics, planned, runs) {
  const executed = runs.filter((r) => r.outcome !== "not-run");
  const failed = executed.filter((r) => r.outcome !== "passed");
  const timings = {};
  const add = (name, values, run) => {
    if (!values?.length) return;
    const t = (timings[name] ??= { values: [], failedRuns: new Set() });
    t.values.push(...values);
    if (run.outcome !== "passed") t.failedRuns.add(run.id);
  };
  const logs = {};
  const untraced = {};
  const results = {};
  for (const r of executed) {
    if (r.durationMs !== null) add("whole run", [r.durationMs], r);
    for (const [k, v] of Object.entries(r.timings)) add(k, v, r);
    for (const [k, v] of Object.entries(r.faults)) add("recovery: " + k, v, r);
    for (const [fn, o] of Object.entries(r.zomeCallMs)) {
      add(`zome ${fn}`, o.ok, r);
      add(`zome ${fn}, refused or failed`, o.failed, r);
    }
    add("publication to another conductor", r.publication?.ms, r);
    const s = r.diagnosticsSummary;
    tally(results, s?.calls.results);
    tally(untraced, s?.untraced);
    for (const [k, l] of Object.entries(s?.logs ?? {})) {
      const t = (logs[k] ??= {
        count: 0,
        runs: 0,
        duringCall: 0,
        duringFailedCall: 0,
        nearStop: 0,
        whilePeerJoins: 0,
        after: {},
      });
      t.runs++;
      for (const f of [
        "count",
        "duringCall",
        "duringFailedCall",
        "nearStop",
        "whilePeerJoins",
      ])
        t[f] += l[f];
      tally(t.after, l.after);
    }
  }
  const conductors = executed.flatMap((r) => Object.values(r.resources));
  const withCalls = executed.filter((r) => r.diagnosticsSummary);
  const failedCalls = sum(Object.entries(results), ([k, n]) =>
    k === "ok" ? 0 : n,
  );
  const commandProblems = {};
  for (const r of executed) tally(commandProblems, r.commands?.problems);
  const reasons = {};
  for (const r of failed)
    for (const f of r.failures) reasons[f] = (reasons[f] ?? 0) + 1;
  const { faults, rejections } = scenarios[scenario];
  return {
    scenario,
    diagnostics,
    planned,
    executed: executed.length,
    notRun: planned - executed.length,
    passed: executed.length - failed.length,
    failed: failed.length,
    failureRate: executed.length ? failed.length / executed.length : null,
    reasons,
    receipts: Object.fromEntries(
      ["expected", "held", "lost", "duplicate", "conflicting", "unsettled"].map(
        (k) => [k, sum(executed, (r) => r.receipts[k])],
      ),
    ),
    vaultsRead: sum(executed, (r) => r.vaultsRead),
    commands: {
      ...Object.fromEntries(
        ["decided", "accepted", "verified", "completedRides"].map((k) => [
          k,
          sum(executed, (r) => r.commands?.[k]),
        ]),
      ),
      problems: commandProblems,
    },
    unauditedRuns: executed.filter((r) => !r.audited).length,
    falseConfirmations: sum(executed, (r) => r.falseConfirmations),
    faults: Object.fromEntries(
      Object.entries(faults).map(([k, n]) => [
        k,
        {
          planned: n * executed.length,
          recovered: sum(executed, (r) => r.faults[k]?.length),
        },
      ]),
    ),
    processes: {
      unexpectedExits: sum(executed, (r) => r.processes.unexpectedExits),
      injectedExits: sum(executed, (r) => r.processes.injectedExits),
      leftover: sum(executed, (r) => r.processes.leftover),
    },
    commandRetries: sum(executed, (r) => r.commandRetries),
    zomeCalls: withCalls.length
      ? {
          runs: withCalls.length,
          total: sum(withCalls, (r) => r.diagnosticsSummary.calls.total),
          results,
          failed: failedCalls,
          deliberate: rejections * withCalls.length,
          retries: sum(withCalls, (r) => r.diagnosticsSummary.calls.retries),
          unfinished: sum(
            withCalls,
            (r) => r.diagnosticsSummary.calls.unfinished,
          ),
          droppedEvents: sum(withCalls, (r) => r.diagnosticsSummary.dropped),
        }
      : null,
    logMatches: {
      sqliteLocks: distribution(
        executed.flatMap((r) => r.logMatches?.sqliteLocks ?? []),
      ),
      closedConnections: distribution(
        executed.flatMap((r) => r.logMatches?.closedConnections ?? []),
      ),
    },
    logs,
    untraced,
    named: {
      known: sum(withCalls, (r) => r.diagnosticsSummary.named.known),
      relevant: sum(withCalls, (r) => r.diagnosticsSummary.named.relevant),
    },
    publication: {
      expected: sum(executed, (r) => r.publication?.expected),
      withinLimit: sum(executed, (r) => r.publication?.ms.length),
      expectedAtEnd: sum(executed, (r) => r.publicationAtEnd?.expected),
      arrivedAtEnd: sum(executed, (r) => r.publicationAtEnd?.arrived),
    },
    timings: Object.fromEntries(
      Object.entries(timings).map(([k, t]) => [
        k,
        { ...distribution(t.values), failedRuns: t.failedRuns.size },
      ]),
    ),
    resources: {
      "peak memory, MiB": distribution(
        conductors.map((c) => Math.round(c.rssKiB.max / 1024)),
      ),
      "peak open files": distribution(conductors.map((c) => c.openFiles.max)),
      "database growth without the zome cache, KiB": distribution(
        conductors
          // One reading has no growth to report.
          .filter((c) => c.samples > 1)
          .map((c) =>
            Math.round((c.databaseBytes.last - c.databaseBytes.first) / 1024),
          ),
      ),
    },
  };
}

// `campaigns` is [{ campaign, runs }]. `expect` is the runs wanted per scenario.
export function aggregate(campaigns, expect) {
  if (!campaigns.length) throw Error("No campaigns");
  const [first] = campaigns;
  if (campaigns.some(({ campaign: c }) => c.control))
    throw Error("A control run is damaged on purpose and is not evidence");
  for (const { campaign: c } of campaigns)
    for (const k of ["seed", "commit", "dirty", "holochain", "preload"])
      if (c[k] !== first.campaign[k])
        throw Error("Campaigns differ in " + k + " and cannot be pooled");
  const all = [];
  const ids = new Set();
  for (const { campaign, runs } of campaigns) {
    // Older runs were judged by a weaker audit.
    if (runs.some((r) => r.schema !== runSchema))
      throw Error("A run was recorded in another format and cannot be pooled");
    const byId = new Map(runs.map((r) => [r.id, r]));
    for (const p of campaign.planned) {
      const key = p.id + "/" + campaign.diagnostics;
      if (ids.has(key)) throw Error("Two records for run " + p.id);
      ids.add(key);
      const run = byId.get(p.id);
      byId.delete(p.id);
      all.push({
        ...(run ?? { ...p, outcome: "not-run", failures: ["not-run"] }),
        campaign: campaign.id,
        diagnostics: campaign.diagnostics,
      });
    }
    if (byId.size) throw Error("A result was never planned");
  }
  const configurations = [];
  for (const diagnostics of [true, false])
    for (const scenario of Object.keys(scenarios)) {
      const runs = all.filter(
        (r) => r.scenario === scenario && r.diagnostics === diagnostics,
      );
      if (runs.length || (expect && diagnostics === first.campaign.diagnostics))
        configurations.push(
          configuration(
            scenario,
            diagnostics,
            Math.max(runs.length, expect ?? 0),
            runs,
          ),
        );
    }
  const violations = all.filter((r) => r.failures.some((f) => safety.has(f)));
  const incomplete = configurations.some((c) => c.notRun);
  return {
    schema: reportSchema,
    seed: first.campaign.seed,
    commit: first.campaign.commit,
    dirty: first.campaign.dirty,
    holochain: first.campaign.holochain,
    preload: first.campaign.preload,
    environments: campaigns.map(({ campaign: c }) => ({
      campaign: c.id,
      ...c.environment,
    })),
    verdict: violations.length
      ? "safety-violation"
      : configurations.some((c) => c.failed)
        ? "failed"
        : incomplete
          ? "incomplete"
          : "passed",
    safetyViolations: violations.map((r) => r.id),
    configurations,
    runs: all
      .sort(
        (a, b) =>
          a.campaign.localeCompare(b.campaign) || a.sequence - b.sequence,
      )
      .map((r) => ({
        id: r.id,
        campaign: r.campaign,
        sequence: r.sequence,
        diagnostics: r.diagnostics,
        outcome: r.outcome,
        failures: r.failures,
        failure: r.failure ?? null,
        durationMs: r.durationMs ?? null,
      })),
  };
}
export const exitCode = (report) =>
  ({ passed: 0, "safety-violation": 2 })[report.verdict] ?? 1;

const table = (head, rows) =>
  [head, head.map((_, i) => (i ? "---:" : "---")), ...rows]
    .map((r) => "| " + r.join(" | ") + " |")
    .join("\n");
const num = (v) =>
  v === null || v === undefined
    ? "–"
    : v >= 100
      ? String(Math.round(v))
      : String(Math.round(v * 100) / 100);
const spread = (name, d) => [name, d.n, num(d.p50), num(d.p95), num(d.max)];

export function render(report) {
  const label = (c) => c.scenario + (c.diagnostics ? "" : " (diagnostics off)");
  const by = (head, row) => table(head, report.configurations.map(row));
  const out = [
    "# Holochain workload report",
    `Verdict: **${report.verdict}**. Seed \`${report.seed}\`, commit \`${report.commit}\`${report.dirty ? " with uncommitted changes" : ""}, Holochain ${report.holochain}, ${report.preload ? "**with a preload library**" : "no preload library"}, ${report.environments.length} campaign(s).`,
    "Percentiles are nearest rank over observed values. `–` means not measured, or fewer than 20 samples for p95.",
    "## Journeys and receipts",
    by(
      [
        "Configuration",
        "Planned",
        "Run",
        "Passed",
        "Failed",
        "Failure rate",
        "Receipts held",
        "Lost",
        "Duplicate",
        "Conflicting",
        "Unsettled",
        "Vaults read",
        "Unaudited runs",
      ],
      (c) => [
        label(c),
        c.planned,
        c.executed,
        c.passed,
        c.failed,
        c.failureRate === null ? "–" : num(c.failureRate * 100) + "%",
        `${c.receipts.held} of ${c.receipts.expected}`,
        c.receipts.lost,
        c.receipts.duplicate,
        c.receipts.conflicting,
        c.receipts.unsettled,
        `${c.vaultsRead} of ${c.executed * 5}`,
        c.unauditedRuns,
      ],
    ),
    "## Signed commands",
    by(
      [
        "Configuration",
        "Decided",
        "Accepted",
        "Signature verified",
        "Completed rides with every step checked",
        "Problems",
      ],
      (c) => [
        label(c),
        c.commands.decided,
        c.commands.accepted,
        `${c.commands.verified} of ${c.commands.decided}`,
        c.commands.completedRides,
        Object.entries(c.commands.problems)
          .map(([k, n]) => `${k} ${n}`)
          .join(", ") || 0,
      ],
    ),
    "## Faults, calls and processes",
    by(
      [
        "Configuration",
        "Faults recovered",
        "Commands resent",
        "Zome calls",
        "Refused on purpose",
        "Other failed calls",
        "Zome retries",
        "Injected exits",
        "Unexpected exits",
        "Leftover processes",
      ],
      (c) => [
        label(c),
        Object.entries(c.faults)
          .map(([k, f]) => `${k} ${f.recovered}/${f.planned}`)
          .join(", "),
        c.scenario in { normal: 1, delayed: 1 } ? "–" : c.commandRetries,
        c.zomeCalls?.total ?? "–",
        c.zomeCalls?.deliberate ?? "–",
        c.zomeCalls ? c.zomeCalls.failed - c.zomeCalls.deliberate : "–",
        c.zomeCalls?.retries ?? "–",
        c.processes.injectedExits,
        c.processes.unexpectedExits,
        c.processes.leftover,
      ],
    ),
    "## Runtime messages per run",
    by(
      [
        "Configuration",
        "Lock p50",
        "Lock p95",
        "Lock max",
        "Closed p50",
        "Closed p95",
        "Closed max",
        "Named",
      ],
      (c) => [
        label(c),
        ...[c.logMatches.sqliteLocks, c.logMatches.closedConnections].flatMap(
          (d) => [num(d.p50), num(d.p95), num(d.max)],
        ),
        c.zomeCalls ? `${c.named.known} of ${c.named.relevant}` : "–",
      ],
    ),
  ];
  for (const c of report.configurations) {
    out.push("## " + label(c));
    if (!c.executed) {
      out.push("Not run.");
      continue;
    }
    if (Object.keys(c.logs).length)
      out.push(
        table(
          [
            "Message class",
            "Count",
            "Runs",
            "During a call",
            "During a failed call",
            "Within 5 s of a stop",
            "While another conductor joins",
          ],
          Object.entries(c.logs).map(([k, l]) => [
            k,
            l.count,
            l.runs,
            l.duringCall,
            l.duringFailedCall,
            l.nearStop,
            l.whilePeerJoins,
          ]),
        ),
      );
    if (Object.keys(c.untraced).length)
      out.push(
        "Untraced: " +
          Object.entries(c.untraced)
            .map(([k, n]) => `${k} (${n})`)
            .join(", "),
      );
    out.push(
      table(
        ["Milliseconds", "n", "p50", "p95", "Max", "Failed runs included"],
        Object.entries(c.timings).map(([k, d]) => [
          ...spread(k, d),
          d.failedRuns,
        ]),
      ),
      table(
        ["Per conductor", "n", "p50", "p95", "Max"],
        Object.entries(c.resources).map(([k, d]) => spread(k, d)),
      ),
      `Markers integrated elsewhere: ${c.publication.withinLimit} of ${c.publication.expected} while measuring, ${c.publication.arrivedAtEnd} of ${c.publication.expectedAtEnd} at the end, counting the author.`,
    );
  }
  const bad = report.runs.filter((r) => r.outcome !== "passed");
  out.push(
    "## Runs that did not pass",
    bad.length
      ? table(
          ["Run", "Outcome", "Reasons", "Where"],
          bad.map((r) => [
            r.id,
            r.outcome,
            r.failures.join(", "),
            r.failure
              ? `${r.failure.kind}, ${r.failure.step}, ${r.failure.at}`
              : "–",
          ]),
        )
      : "None.",
  );
  return out.join("\n\n") + "\n";
}
