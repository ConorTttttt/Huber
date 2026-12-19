# ADR HC-04 · Move the booking decision into the retained trust domain

Proposed experimental decision. [Protocol](README.md) · [Evidence](RESULTS.md)

Keep one validating writer interface per region. A monotonic number alone cannot judge a proposed history. Move the existing Rust transition and HC-03 verification inside the witness and commit the outcome, fences and recovery data together. The authority becomes replaceable. Use single-node SQLite to isolate rollback semantics and the same transaction on maintained etcd to isolate quorum behaviour. This is the smallest comparison here that exercises both rollback and failover without a second booking engine. A distributed lock on a separately restored database cannot revoke a delayed local write.

## Alternatives

Costs below are qualitative. Licences refer to candidate cores, subject to release and dependency review. Each region must own its namespace, membership policy and recovery ceremony. Cross-region identity exclusion needs separate coordination.

| Option | Atomicity, fencing and rollback | Availability and recovery | Custody, cost and regional control |
|---|---|---|---|
| A HC-03 | Local serialized transactions and guard detect ledger rewind. Copied pairs can fork. | Single writer, recover candidate against ledger. No partition arbitration. | Local seed, cheap local sync, SQLite public domain, one operator. |
| B Retained witness | Linearizable per-store CAS prevents stale commits if sole validating endpoint survives. | Disconnect stops booking. Rebuild disposable files from witness. Loss of witness needs external checkpoint. | One regional custodian, network round trip plus disk, modest operation, single failure point. SQLite public domain. |
| C etcd | Majority replicates the entire conditional write. Terms fence leaders. Full cluster rewind still unsafe. | Three voters tolerate one crash. Minority stops. Replace members from live majority, quarantine restored snapshots. | Apache-2.0, three disks and peer RTTs, monitor quorum and compaction. Each region can operate a cluster. All readers of the lab value see secrets. |
| D OpenRaft | Application supplies deterministic command/state machine, durable log and linearizable read discipline. Same majority limits. | Majority only. Integrator owns snapshots, membership and restart correctness. | MIT OR Apache-2.0, regional Rust nodes, comparable replication cost, more implementation and testing. Keep signing outside deterministic apply. |
| E Hardware counter | Can attest monotonic epoch where supported. No joint Market transaction or distributed leader by itself. | Device loss or counter gaps need witnessed recovery. Isolated devices can disagree. | Hardware-bound keys, vendor licences, provisioning, write endurance and device latency. Region dependent on hardware supply. |
| F Holochain audit | Independent signed checkpoints can reveal divergence after exchange. Gossip alone cannot serialize allocations. | Partitions delay detection. Reconcile evidence and suspend disputed histories. | Distributed agent keys, asynchronous storage and bandwidth, regional DNA policy, CAL-1.0 review. |
| G BFT replicated state machine | A maintained protocol such as CometBFT with deterministic Market validation could prevent forks below one-third malicious voting power under its assumptions. | Four equal validators for one Byzantine fault. Progress needs sufficient connected votes and eventual synchrony. Recover against trusted checkpoints. | Apache-2.0 candidate, multiple rounds, separate organizational keys, higher network and governance cost per region. Consider only with credible independent validators. |

## Failure contract

| Failure | Required behaviour and boundary |
|---|---|
| Accidental process death | Ambiguous result prompts exact replay. Never release a candidate on timeout. |
| Storage failure | Stop on missing or detected corrupt data. Recover from retained verified copies. Assume honest fsync and noncorrupt witness storage. Silent corruption needs stronger checks. |
| Stale backup | Discard partial local files. Reload witness state before processing. |
| Complete authority rollback | Ignore even an old guard, credential and client pin for admission. The retained service owns the current epoch. |
| Concurrent authorities | Only one publish per revision. Revalidate the loser against the winner. |
| Partition | Only the connected witness or majority can accept. Offline continuation cannot allocate or release holds. |
| Stale leader | Reject old revisions and fresh old-epoch commands. A lease grants no booking rights. |
| Compromised signing credentials | An old key can deceive a stale client. Even a current signature alone cannot prove inclusion. Require independent current trust and revoke affected keys. No protection against forged offline evidence here. |
| Malicious marketplace operator | A relay without witness privileges can censor or delay. Signed commands and trusted validation constrain its writes. A shared administrator can bypass the entire lab boundary. |
| Compromised witness | Can rewrite, sign or equivocate. Require outside checkpoints for detection or independent validating votes for prevention. |
| Compromised quorum | Raft covers crash faults only. No Byzantine guarantee even for a single malicious node. Restoring every trust root makes the old world indistinguishable from a legitimate past. Halt and reconcile with surviving external evidence where available. |

## Journey end policy

Driver report alone keeps both holds. Passenger acknowledgement of the physical end permits release. A fare or quality complaint can accompany end acknowledgement and blocks automatic settlement eligibility. A denial that travel ended retains the hold. The HC-03 dispute transition assumes a physical end. Do not map an unresolved safety dispute to that transition.

After five synthetic minutes without agreement, open independent review. Until minute fifteen, a separately pinned adjudicator can attest verified end evidence bound to region, epoch, ride, revision, report time and digest. Reject stale, unrelated, premature and driver-signed decisions. Escalate unresolved cases to staffed safety review with a renewed case after the window. Time never establishes safety. Under timely independent verification a missing passenger has no veto. Without a reliable reviewer and evidence no hard release deadline can also guarantee safety. Driver eligibility can resume after an authoritative release while settlement remains blocked. No money moves. review.py tests the recommendation only. Evidence collection and an atomic Rust adjudication transition remain gates.

## HC-05 priorities

1. Separate witness administration, credentials and backups across hosts. Require an independently authenticated current head and rotation chain. Move signing behind verified inclusion and test compromised relays, revoked keys, snapshot quarantine and stale clients.
2. Replace image copying with a bounded transactional schema, immutable request lookup and protected key references. Test disk exhaustion, power loss, live minority leaders, sustained contention and controlled disaster recovery.
3. Add review authorization and replay protection to the Rust transition boundary after safety review. Exercise unresponsive reviewers and contradictory evidence. Integrate encrypted queues, sender restart and physical-device credential recovery.
4. Run the isolated Holochain follow-up in [results](RESULTS.md) with actual partial storage arcs and unsuppressed diagnostics.

Rollback removes this lab and its documentation links. No product migration or dependency change. Never reuse lab credentials.
