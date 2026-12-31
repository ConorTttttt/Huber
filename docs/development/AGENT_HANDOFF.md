# Agent handoff guide

How coding agents share this repository. [AGENTS.md](../../AGENTS.md) holds the engineering rules and wins if the two differ. The [active work register](ACTIVE_WORK.md) says what is in progress, and [work ownership](WORK_OWNERSHIP.md) says who may change which files.

## Find your way

| You need | Read |
|---|---|
| What runs today | [System architecture](../architecture/SYSTEM_ARCHITECTURE.md#implemented-today) |
| Where code lives | [Repository map](../../README.md#repository-map) |
| Rules that must not break | [AGENTS.md](../../AGENTS.md#current-baseline), [specification rules](specs/README.md#rules-for-every-milestone) |
| What to build, and its tests | [Roadmap](ROADMAP.md), then one [specification](specs/README.md) |
| Known defects | [Independent review](INDEPENDENT_CODE_REVIEW.md) |
| How to run each mode | [README](../../README.md#choose-a-mode) and the runbooks it links |

Read one milestone's documents, not all of them.

## Where a decision belongs

| Concern | Decided by | Never by |
|---|---|---|
| Booking, exclusivity, release, quote | `crates/int01` over `huber-core`: the witness in INT-02 and SEC-01, the local Market in INT-01 and GEO-01 | Browser, bridge, zome, DHT, routing provider |
| Consent and retained evidence | Each participant's Holochain cell and vault | Market alone |
| Location | Market memory, short-lived | DHT, logs, Git |
| Settlement | Nothing yet. Rides end unpaid | Trip completion |

## Claim a package

1. Pick one work package from one specification. Check that no open pull request covers it.
2. Branch from the latest `main` in your own checkout. Stack on another pull request only if you need its code, and name that dependency in your description.
3. Open a **draft pull request early**. The draft is the claim. State the package, the files you expect to change and what you depend on.
4. Stay inside those files. If you need one that belongs to another package, describe the change in your pull request and ask.
5. Take the next free ADR number, after checking the numbers reserved in the [register](ACTIVE_WORK.md#ownership). Add the ADR file, but leave the ADR index to a later documentation change, because several branches adding a row always conflict.

## Release or hand over a package

To release it, close the draft with the reason, or say in it that the package is free. Do not delete the branch.

To hand over unfinished work, push it, keep the pull request in draft and add this to its description:

```markdown
## Handoff
- Done, with commit:
- Not done:
- Checks run, with results:
- Checks not run, and why:
- Known failures or suspicions:
- Decisions waiting for the maintainer:
- Next step:
```

Unpushed work is lost when a cloud session ends.

## Evidence and review

- Run the [README checks](../../README.md#checks) before and after your change. Add the browser, Holochain or container suite when your change can affect it.
- Name the kind of evidence: simulated, Rust integration, real conductors or physical device. The [evidence guide](evidence/README.md) has a template.
- "Passed" means you ran it. Say "reported by" for someone else's result and "not run" for the rest.
- An author's own checks do not replace review. The reviewer should reproduce the key failure case, not only read the diff.
- Stop for review after each package. Merge only with the maintainer's approval for that pull request or stage.

### Limits of a test machine

- Browser and conductor suites share fixed ports (3000, 4317, 4318 and 4321 to 4325), and SEC-01 uses fixed container names. Run one suite at a time on each machine.
- Holochain 0.7.2 exits if IPv6 is disabled. If `cat /proc/net/if_inet6` fails or prints nothing, use the manual **Holochain integration** workflow. [Details](MAIN01_INTEGRATION.md#ipv6-disabled-hosts).

## Conflicts and merge order

- **Same lines:** the pull request that merges second resolves the conflict. Merge `main` into your branch. Do not rebase or force-push a branch someone else may be using.
- **Stacked pull requests:** merge the lower one first, then retarget the upper one to `main` and run its checks again.
- **Different assumptions:** two branches can merge cleanly and still disagree about an interface. Compare names, units, error codes and versions, and record any mismatch in both pull requests.
- **Shared documents:** in the roadmap, threat model and research matrix, change only the lines about your work. Put detail in your own implementation record.
- **Someone else's branch:** report the problem. Do not push to it unless asked.

## Report blockers and doubt

Stop and ask the maintainer when the work needs a decision, a new dependency, a change to signed bytes or a file you do not own. State the question, the options, your recommendation and what can continue meanwhile.

Separate what you **confirmed** (and how), what you **inferred**, and what is **unknown**. Never fill a gap with an estimate that reads like a measurement.
