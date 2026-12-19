"""Linux measurement wrapper. Persist only counts, resource use and redacted failures."""

import json
import os
import pathlib
import resource
import subprocess
import sys
import time

hc01 = pathlib.Path(__file__).resolve().parents[1] / "hc01"


def run(name, cmd, extra):
    start = time.monotonic()
    before = resource.getrusage(resource.RUSAGE_CHILDREN)
    cwd = hc01.parent / "hc02" if name == "live" else hc01
    proc = subprocess.Popen(
        ["timeout", "-k", "8", "250", *cmd],
        cwd=cwd,
        env=dict(os.environ, HC01_VERBOSE="1", **extra),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
    )
    output = proc.communicate()[0].decode(errors="replace")
    after = resource.getrusage(resource.RUSAGE_CHILDREN)
    row = {
        "name": name,
        "cpu_s": round(
            after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime, 3
        ),
        "series_peak_kib": after.ru_maxrss,
        "rc": proc.returncode,
        "seconds": round(time.monotonic() - start, 2),
        "busy": output.count('code: 5, message: "database is locked"'),
        "snapshot": output.count("code: 517"),
        "locks": output.count("database is locked"),
        "integration": output.count("integrate_dht_ops_consumer"),
        "passed": "PASS:" in output
        if name.startswith("base") or name == "live"
        else proc.returncode == 0,
        "canary": any(
            marker in output
            for marker in [
                "RIDER-984",
                "DRIVER-295",
                "PICKUP-14-Test-St",
                "DEST-23-Lab-Rd",
                "GPS-12.33211,45.56788",
                "PAY-TEST-552",
                "CHAT-canary-36",
                "SYNTH-HC02-984",
            ]
        ),
    }
    print(json.dumps(row), flush=True)
    for line in output.splitlines():
        if line.startswith(
            ("concurrent writes", "{", "Local runtime diagnostic", "Error:")
        ):
            print(line[:320], file=sys.stderr)
    return int(not row["passed"] or row["rc"] != 0 or row["canary"])


if __name__ == "__main__":
    failed = 0
    if sys.argv[1] == "live":
        failed = run("live", ["node", "test.mjs"], {"RESULTS": str(pathlib.Path.cwd())})
    elif sys.argv[1] == "relay":
        failed = run(
            "relay",
            [
                "node",
                "../hc02/workload.mjs",
                "2",
                "1",
                str(pathlib.Path("relay.json").resolve()),
            ],
            {"RELAY": "1"},
        )
    elif sys.argv[1] == "baseline":
        for i in range(1, 11):
            failed |= run(f"base{i}", ["./run.sh"], {})
    elif sys.argv[1] == "profiles":
        for count, writes in [(1, 1), (2, 1), (2, 4), (3, 4)]:
            label = f"c{count}w{writes}"
            failed |= run(
                label,
                [
                    "node",
                    "../hc02/workload.mjs",
                    str(count),
                    str(writes),
                    str(pathlib.Path(label + ".json").resolve()),
                ],
                {"FAULTS": "1"} if label == "c2w4" else {},
            )
    else:
        sys.exit("choose baseline, live, relay or profiles")
    sys.exit(failed)
