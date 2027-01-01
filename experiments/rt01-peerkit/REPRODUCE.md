# Reproduce

Linux with root, `ip` and `iptables`. `tcpdump` is needed for one scenario. All traffic stays in temporary network namespaces or on loopback, and all data is synthetic.

## Pinned versions

| Item | Version |
|---|---|
| Huber base | `b0909f4aecef06cece8e92fb3e84a8ed27a31c73` |
| PeerKit | `42b21524a3c261a1cd50415e5dcdde4106bf8da6`, 13 commits after `v0.1.0-alpha.16` |
| libp2p packages, from PeerKit's lockfile | libp2p 3.5.4, webrtc 7.0.6, circuit-relay-v2 4.2.19, yamux 8.0.1, noise 17.0.0, node-datachannel 0.33.6 |
| This experiment's own packages | ws 8.23.4, @noble/ciphers 2.2.0 |
| PR #36 | `48b782fdae6ae5028d9739e249c2066491c0ebe8` |
| holochain-moq, as pinned by PR #36 | `15d9fd39838fb8bc427a2483577719189d71fac6` |
| Machine | One 4-core Linux VM with 16 GB, Node 22.24.0, Rust 1.100.1 |

## Commands

```sh
cd experiments/rt01-peerkit
./setup.sh              # fetches and builds PeerKit into ./upstream, which Git ignores
npm test                # contract, access control and hostile peer
node probes.mjs         # questions about PeerKit itself

# Failure matrix. Three runs take about 40 minutes.
sudo env "PATH=$PATH" node run.mjs --runs 3 --jobs 6 --out results/matrix.json
# One scenario
sudo env "PATH=$PATH" node run.mjs --only udp-blocked --transports ws,peerkit-relay
# What the relay host and PeerKit's log can see
sudo env "PATH=$PATH" node run.mjs --only privacy --out results/privacy.json
# One hour, six jobs at once
sudo env "PATH=$PATH" node run.mjs --only hour-3s,hour-frozen-reader --transports ws,peerkit-relay,peerkit-direct --jobs 6 --out results/hour.json
# A 17-minute freeze. Start it in the foreground, or the shell may end the frozen process
sudo env "PATH=$PATH" node run.mjs --only passenger-frozen-17min --transports ws,peerkit-relay,peerkit-direct --jobs 3 --out results/freeze-17min.json
```

Scenario timings are in [`scenarios.mjs`](scenarios.mjs). A crashed run can leave namespaces behind. `ip netns list` shows them as `pk…`.

PeerKit's own tests, and PR #36's harness:

```sh
(cd upstream && npm test)

git worktree add --detach ../huber-pr36 48b782fdae6ae5028d9739e249c2066491c0ebe8   # from the repository root
cd ../huber-pr36/experiments/rt01-transport
sudo env "PATH=$PATH" RUNS=3 ./run.sh > results.md
```

Remove everything with `rm -rf upstream node_modules` and `git worktree remove ../huber-pr36`.
