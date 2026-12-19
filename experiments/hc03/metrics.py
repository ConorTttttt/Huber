"""Reduce cumulative Influxive histograms. Never export agent, DNA, host or path labels."""

import json
import re
import sys
from collections import Counter
from pathlib import Path


def summarize(folder):
    log = (folder / "local.log").read_text()
    stats = {}
    for file in folder.glob("metrics-*"):
        last = {}
        for line in file.read_text().splitlines():
            fields = line.split()
            if len(fields) != 3:
                continue
            label, values, _ = fields
            name = label.split(",")[0]
            if name == "hc.db.write_txn.duration" and "kind=dht" in label:
                key = "dht_write_s"
            elif name == "hc.conductor.workflow.integration_delay":
                key = "integration_delay_s"
            elif name == "hc.conductor.workflow.validation_attempts":
                key = "validation_attempts"
            else:
                continue
            data = dict(pair.split("=") for pair in values.split(","))
            last[label] = (key, {k: float(v.rstrip("iu")) for k, v in data.items()})
        for key, m in last.values():
            out = stats.setdefault(key, {"samples": 0, "total": 0, "peak": 0})
            out["samples"] += int(m["count"])
            out["total"] += m["sum"]
            out["peak"] = max(out["peak"], m["max"])
    matches = re.findall(r"ops integrated changed=(\d+) ops_ps=([\d.eE+-]+)", log)
    elapsed = [
        round(int(n) * 1e6 / float(rate))
        for n, rate in matches
        if int(n) > 0 and float(rate) > 0
    ]
    return {
        "metrics": stats,
        "batches": dict(Counter(n for n, _ in matches)),
        "nonempty_workflow_us": elapsed,
        "busy": log.count('code: 5, message: "database is locked"'),
        "snapshot": log.count("code: 517"),
        "integration_errors": log.count("integrate_dht_ops_consumer"),
        "no_peer": log.count("NoPeersForLocation"),
    }


if __name__ == "__main__":
    print(json.dumps(summarize(Path(sys.argv[1])), indent=2))
