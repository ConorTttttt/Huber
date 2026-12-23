# Experiments

Experimental code is **not** part of the application and is deliberately not copied here. Each lab stays on its own branch and pull request, pinned to an immutable commit. Do not delete those branches.

| Lab | Question | Source at the pinned commit | PR |
|---|---|---|---|
| HC-01 | Signed private agreements on three real conductors | [c7aa363](https://github.com/ConorTttttt/Huber/tree/c7aa3632bcbad6b170f69f5ef78aba18703ccf8d/experiments/hc01) | [#2](https://github.com/ConorTttttt/Huber/pull/2) |
| HC-02 | Market-backed receipts, SQLCipher retention, convergence | [ad1797c](https://github.com/ConorTttttt/Huber/tree/ad1797c2016e74640589b7dff3041d40d16f4836/experiments/hc02) | [#3](https://github.com/ConorTttttt/Huber/pull/3) |
| HC-03 | Durable outcomes, crash and actor recovery | [9a5b863](https://github.com/ConorTttttt/Huber/tree/9a5b8637cfa7e0cbeaf8e625f666792294964e40/experiments/hc03) | [#4](https://github.com/ConorTttttt/Huber/pull/4) |
| HC-04 | Fencing restored writers, retained witness, etcd failover | [da83db1](https://github.com/ConorTttttt/Huber/tree/da83db1329d4464a9108e32259ea0be9259330aa/experiments/hc04) | [#5](https://github.com/ConorTttttt/Huber/pull/5) |

The HC-04 commit descends from the other three, so one checkout has every lab. Use a worktree outside this checkout:

```sh
git fetch origin codex/experiment-hc04-fencing
git worktree add --detach ../huber-labs da83db1329d4464a9108e32259ea0be9259330aa
cd ../huber-labs/experiments   # then follow each lab's README.md
git worktree remove ../huber-labs   # from the main checkout, when finished
```

## What the application took from them

| Finding | In the application | Not in the application |
|---|---|---|
| Bilateral consent, sealed receipt, private marker (HC-01/02) | `int02/protocol`, coordinator zome, `int02/vault.py` | Three-conductor lab harness |
| Durable outcome per command ID (HC-03) | SQLite outcome journal in `crates/int01` | Separate guard process, signed commands, encrypted actor journals |
| Epoch fencing and retained witness (HC-04) | **Nothing.** Interface notes only | Compare-and-set witness, etcd, adjudication review. See AUTH-01 in the [roadmap](../docs/development/ROADMAP.md) |

MAIN-01 re-ran part of HC-02, HC-03 and HC-04. [Results and labs not re-run](../docs/development/MAIN01_INTEGRATION.md#experiments-re-run).
