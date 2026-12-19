"""Extract the embedded R03 module without changing its actions. Run safety only."""

import re
import subprocess
import sys
from pathlib import Path

source = next(
    (Path(__file__).resolve().parents[2] / "docs/research/reports").glob(
        "*Coordination*.md"
    )
).read_text()
lines = source.splitlines()
a = next(i for i, x in enumerate(lines) if " MODULE HuberFencedBookingV2 " in x)
b = next(i for i, x in enumerate(lines[a:], a) if x.startswith(r"\====="))
s = re.sub(r"\\([^a-zA-Z0-9\s])", r"\1", "\n".join(lines[a : b + 1]))
Path("HuberFencedBookingV2.tla").write_text(s + "\n")
for n, (ds, rs, ep, t, concurrency) in enumerate(
    [
        (1, 2, 2, 4, "TRUE"),
        (2, 1, 2, 4, "TRUE"),
        (2, 2, 1, 3, "FALSE"),
        (2, 2, 1, 2, "TRUE"),
    ],
    1,
):

    def domain(c, k):
        return "{" + ",".join(f'"{c}{i}"' for i in range(k)) + "}"

    cfg = f"""INIT Init
NEXT Next
CONSTANTS
Drivers = {domain("d", ds)}
Requests = {domain("r", rs)}
MaxEpoch = {ep}
MaxTime = {t}
LeaseTTL = 2
AllowConcurrentReqLeases = {concurrency}
INVARIANTS
""" + "\n".join(re.findall(r"^(INV\w+) ==", s, re.MULTILINE))
    Path("run.cfg").write_text(cfg + "\n")
    with open(f"tlc{n}.log", "w") as log:
        subprocess.run(
            [
                "java",
                "-Xmx1100m",
                "-XX:+UseParallelGC",
                "-cp",
                sys.argv[1],
                "tlc2.TLC",
                "-workers",
                "1",
                "-deadlock",
                "-config",
                "run.cfg",
                "HuberFencedBookingV2",
            ],
            stdout=log,
            stderr=subprocess.STDOUT,
            check=True,
        )
