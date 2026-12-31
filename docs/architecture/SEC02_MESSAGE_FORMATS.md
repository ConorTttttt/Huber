# SEC-02 proposed signed messages

Status: **Proposed**, not a wire format yet. Package 2 freezes these bytes after review. The frozen [agreement v2](RIDE_AGREEMENT_PROTOCOL.md) and the DNA are unchanged, and none of these messages goes into a ride agreement.

## Encoding

Same rules as v2: compact UTF-8 JSON, fields in the order shown, no whitespace, no unknown or missing fields, unsigned integers below 2^53, keys and digests as 64 lowercase hex characters. The receiver parses, encodes again and accepts only identical bytes. Text fields use a fixed list of values, never free text.

`D(x)` is lowercase hex SHA-256 of the canonical bytes. **Nobody signs a statement directly.** They sign one of two short lines that contain its digest:

```text
possession or authorship  ["huber.proof",1,signer,D]      signer: agent, device, recovery, witness
independent approval      ["huber.approve",1,domain,D]    domain: the statement's own domain
```

Signatures are Ed25519 with strict verification, in hex. An approval names its statement type, so a signature for an admission cannot count as a release. These lines cannot collide with v2 or AUTH-01 head lines, which begin with other names, or with `huber.session.v2/`, which is not JSON. TLS signatures begin with 64 spaces, so a device key can safely do both.

## Fields shared by most statements

| Field | Meaning |
|---|---|
| `marketplace` | `D(huber.genesis)`. The unique name of one marketplace, unlike market number 1 |
| `roster` | `D` of the approver roster that must be current at commit |
| `participant`, `agent_version` | Permanent number, and which of its agent keys is current. The first is 1. This is not the head's `key_version`, which counts authority signing keys |
| `challenge` | 32 random bytes issued and stored by the authority, used once |
| `sequence` | Next value of a counter held by the authority |
| `observed` | Digest of the signed head the approvers read. It must be an ancestor of the current head |
| `expiry` | Unix seconds, checked at commit with the authority's clock |
| `case` | Digest of the private case file |

## Statements

| Domain | Fields after `domain`, `version` | Signed by |
|---|---|---|
| `huber.policy` | rules | Not signed. Pinned by genesis, later by the roster |
| `huber.genesis` | market, authority, witness, members, policy, salt | Not signed. Compared out of band, then pinned |
| `huber.roster` | marketplace, sequence, previous, members, policy | First: members **and** policy pinned by genesis. Later: the current `roster` threshold |
| `huber.enrol` | marketplace, dna, purpose, participant, role, agent, device, recovery, challenge, expiry | agent, device, and recovery if not null |
| `huber.admit` | marketplace, roster, enrol, participant, expiry | `enrol` approvers |
| `huber.device` | marketplace, participant, agent_version, action, old, new, overlap_until, challenge, expiry | `renew`: agent, old and new device. `replace`: agent and new device, plus an `enrol` approver |
| `huber.endpoint` | marketplace, old, new, overlap_until, sequence | Old and new Market TLS keys as `device`, and `witness` |
| `huber.standing` | marketplace, participant, agent_version, sequence, state, reason, expiry | `suspended`: agent, recovery, or any roster member, including the [operator](#operator-suspension). `active`: an `enrol` approver, or the `succeed` threshold after suspected theft |
| `huber.succeed` | marketplace, roster, participant, from_version, old_agent, new_agent, enrol, reason, obligations, observed, case, expiry | `succeed` approvers, plus recovery if the policy uses it |
| `huber.resolve` | marketplace, roster, epoch, request, agreement, revision, phase, decision, observed, case, expiry | `resolve` approvers |
| `huber.command` | marketplace, participant, agent_version, role, id, command | agent |
| `huber.statement` | marketplace, epoch, request, agreement, participant, agent_version, claim, detail | agent. Evidence only, never a command |
| `huber.archive` | marketplace, participant, agent_version, generation, archive, head | agent |

Notes:

- **`members`** lists objects with `key`, `person`, `organisation`, `duties`. Person and organisation are labels, not legal names. Duties are listed once each, in the order enrol, resolve, succeed, roster, suspend. In genesis, `members` is the digest of that list and `policy` is `D(huber.policy)`.
- **`purpose`** is `join` with a null participant, or `succeed` with the existing number.
- **`device`** is SHA-256 of the DER certificate, lowercase, without colons.
- **`phase`** is the phase shown in the Market snapshot, including `Recording`, `Halfway` and `Reported`. **`revision`** is the revision clients see, which includes the halfway and report flags.
- **`agreement`** is the v2 terms digest. It binds both parties' keys, the reservation and the quote. Resolution is for signed modes only.
- **`obligations`** is `D` of `[[request, revision, phase], …]`, sorted by request, for every ride of that participant that still holds anyone. With none, it is `D([])`.
- **`claim`** is `no-travel`, `ended`, `not-ended` or `unsafe`.

### Approval policy

`huber.policy` holds the numbers that turn signatures into permission. Without it in the genesis, whoever supplies the first roster could pick its own thresholds. Changing any rule changes the marketplace digest, so the participant's comparison with the approver fails.

- There are 1 to 16 rules, in ascending order of action, then `with`. Each rule has `action`, `with`, `approvals` and `organisations`: how many distinct people must approve, from at least how many organisations. Both are 1 to 16, and organisations never exceeds approvals.
- **`action`**, in this order: `admit`, `replace-device`, `reinstate`, `reinstate-theft`, `succeed-planned`, `succeed-lost`, `succeed-theft`, `resolve-no-start`, `roster`. **All except `admit` and `replace-device` are provisional names**, and an ordinary build should refuse a policy that uses them.
- **`with`** is null, `recovery` or `no-travel`, in that order: extra signed evidence that lets a different rule apply. Each pair of action and `with` appears at most once.
- **An action with no rule is refused.** An undecided policy is therefore a missing rule, never a default. There is no action for `EndedSafely`.
- The first roster must match the genesis in both members and policy. A later roster may change either, if the current policy's `roster` rule is met. **A marketplace founded without a `roster` rule can never change its approvers**, so [D12](SEC02_OPEN_DECISIONS.md) must be settled before a real one is founded.

The example holds only `admit` with one approver, the one threshold [accepted so far](decisions/ADR-015-enrolment-rules.md). Under it, replacing a device is refused until [D20](SEC02_OPEN_DECISIONS.md) is settled.

### Operator suspension

Proposed, [D19](SEC02_OPEN_DECISIONS.md). The Market operator is a roster member whose **only** duty is `suspend`. It signs `["huber.approve",1,"huber.standing",D]` with its own key, separate from its TLS key, the receipt key and the witness key. It can set `suspended` and nothing else. It never counts towards any threshold. Suspension keeps every committed hold, and its record names the key that signed it. Replacing that key is a roster change. The example roster has no such member while this is open.

### Ride command

`command` is the digest of the existing typed command bytes, which already bind actor, request, revision, action, epoch, market, expiry and ID. `role` and `id` are repeated so that both can be compared. An ID must start with its actor's number, or `retain-` and that number, so nobody can use up another person's command ID. The signature travels beside the command, so v2 `Sign` and `Retain` signatures do not change. It must cover **every** command that can create, move, close or dispute a ride. Presence and status reads can keep using the session alone.

## Replay rules

| Message | Can take effect | A late, repeated or altered copy |
|---|---|---|
| Enrol, device | Once per challenge | Refused. An exact retry returns the original outcome |
| Admit | Once per enrolment digest | Refused if the roster changed, or if the admission **or the enrolment** has expired at commit |
| Standing | Once per sequence | An old `active` cannot lift a newer suspension |
| Succeed | Once per `from_version` | `Stale` |
| Resolve | Once per ride | Original outcome if identical, otherwise `Stale` |
| Roster | Once per sequence, naming `previous` | `Stale` |
| Command | Existing command ID, digest and revision rules | Existing behaviour |

The command ID of a statement is its type plus its digest, for example `resolve-<D>`. Identical statements therefore share an ID and conflicting ones never do. **Refusals are not stored** under that ID, which is stricter than ordinary commands. Accepted outcomes are stored permanently.

Order inside the transaction: look for the original outcome, parse, check marketplace and roster, check signatures and threshold, check challenge or sequence, check current state, then commit the change, the outcome and the new head together.

## Example bytes

Synthetic values for reviewers. The operator, policy and marketplace values are examples only. Private test seeds are `SHA-256("huber-test/<name>")`. **Never use them outside tests.** Package 2 must reproduce these in Rust before freezing them, or record why they changed.

```json
{"domain":"huber.policy","version":1,"rules":[{"action":"admit","with":null,"approvals":1,"organisations":1}]}
{"domain":"huber.genesis","version":1,"market":1,"authority":"94eb0e0134552e43142c086e04f666e2b67d354311a29d9905e4b5c90ace5626","witness":"8cda41e13df098a1d18b588e627ea9a016fe2a5b58a22965b7dd10b7e58799a1","members":"fcc35fb48884db60a527c65f0fa84bb515159b7cb85b0b4f153b00e3686b829a","policy":"43f7bc8bb60348987fdd86bf3baa66305439e3d43f8a06188de9775fa92fefb1","salt":"878b2635bc6c1ebae641bd670f1583f01a33c8fd4f478cfdb3554395eb582fa7"}
{"domain":"huber.roster","version":1,"marketplace":"675dd3e866b63561519bf2e732423da177d56dfdca80a5628e529bf03e2058a7","sequence":1,"previous":"0000000000000000000000000000000000000000000000000000000000000000","members":[{"key":"9adcff0bb9fdbc7684f5cbd1f521502821603ff4f9c3b05daf7b5b62f64b5747","person":"p1","organisation":"o1","duties":["enrol","resolve"]},{"key":"02a15c30d320efed9c4eadc9aa014feaf83efc83d10bbe96cfc90f8847c160f3","person":"p2","organisation":"o2","duties":["resolve","roster"]},{"key":"50c20959dd3ca517928308accc9434dc80e5a90bf0bfcfa851a4d4efabc62370","person":"p3","organisation":"o1","duties":["succeed","roster"]}],"policy":"43f7bc8bb60348987fdd86bf3baa66305439e3d43f8a06188de9775fa92fefb1"}
{"domain":"huber.enrol","version":1,"marketplace":"675dd3e866b63561519bf2e732423da177d56dfdca80a5628e529bf03e2058a7","dna":"6a125e94876d088b0debe8ff4e8e2d49d294bb1abce34028787189f0d685f45f","purpose":"join","participant":null,"role":"passenger","agent":"2dfe6e14087ce1e36cde3119f26e74cac55ffd2e0325de6bb3822e33b6dd2ae7","device":"ea62e1b30a12dc845bb5b04b13b74627e7ba6af4a2a4b42b613b048014ddd2e4","recovery":"d59e8592f13dfb6f1910c6f4213bb9babeb3effef2b14a9c73a3e0419100df35","challenge":"7adfef80fef9270e2d8e5262b1585670eca8db5ce13d4de36dbeabddd62337ef","expiry":1800000000}
{"domain":"huber.admit","version":1,"marketplace":"675dd3e866b63561519bf2e732423da177d56dfdca80a5628e529bf03e2058a7","roster":"8a939c19989317b74cefeb1d8efc36123605d4db899daebfc9387c0f8ceb6149","enrol":"4a61af7af214fd1b17c789be52cf0cda073eb2b6229bf59770fb857cea558242","participant":2,"expiry":1800000000}
{"domain":"huber.device","version":1,"marketplace":"675dd3e866b63561519bf2e732423da177d56dfdca80a5628e529bf03e2058a7","participant":2,"agent_version":1,"action":"renew","old":"ea62e1b30a12dc845bb5b04b13b74627e7ba6af4a2a4b42b613b048014ddd2e4","new":"c41de95f4238a5646e70ad709ad48e0b32982bbe74cc964134f7a93e18e44e28","overlap_until":1800086400,"challenge":"34db768cc56fd595461d685295e1726533907c18ccaafa8386bbef6de08bb2ff","expiry":1800000000}
{"domain":"huber.endpoint","version":1,"marketplace":"675dd3e866b63561519bf2e732423da177d56dfdca80a5628e529bf03e2058a7","old":"abd29825db68a86bcc4aeebfa2b4a77071fb33419920c08efd906268059a4959","new":"018b3ea1b31a4cb0e1d967299c4d1df44432cd8f6d515b2b00628078c4a0d6bf","overlap_until":1800086400,"sequence":1}
{"domain":"huber.standing","version":1,"marketplace":"675dd3e866b63561519bf2e732423da177d56dfdca80a5628e529bf03e2058a7","participant":2,"agent_version":1,"sequence":1,"state":"suspended","reason":"reported-lost","expiry":1800000000}
{"domain":"huber.succeed","version":1,"marketplace":"675dd3e866b63561519bf2e732423da177d56dfdca80a5628e529bf03e2058a7","roster":"8a939c19989317b74cefeb1d8efc36123605d4db899daebfc9387c0f8ceb6149","participant":2,"from_version":1,"old_agent":"2dfe6e14087ce1e36cde3119f26e74cac55ffd2e0325de6bb3822e33b6dd2ae7","new_agent":"a0869381934904fe144494c3f24547e383794de59ecaf1655ac169ded9729778","enrol":"63ede8dcb64331648b2660355974c202149b5b16b5f21d1332b2d6d01eb4f1e2","reason":"lost","obligations":"3ef8858173d95966991567f1c0b4bca83f14e7d1284043883938a3ff980453dd","observed":"6273cd1e5e8f29d4c697ccee41ce0378515643b657b4b06e67acc6c357f3a99e","case":"d03ff9b7400d994a793f7103f86f7fbf972231c612119174b2a04a1b1f658afd","expiry":1800000000}
{"domain":"huber.resolve","version":1,"marketplace":"675dd3e866b63561519bf2e732423da177d56dfdca80a5628e529bf03e2058a7","roster":"8a939c19989317b74cefeb1d8efc36123605d4db899daebfc9387c0f8ceb6149","epoch":7,"request":42,"agreement":"d3216d59519dc7678c4faad4f4bb538e573202040d6ebf4240e79cace85bc234","revision":5,"phase":"Confirmed","decision":"NoStart","observed":"6273cd1e5e8f29d4c697ccee41ce0378515643b657b4b06e67acc6c357f3a99e","case":"10076160cd76cc3dc1de8c87a5273f8f6ea812a1c1aa9cc9728ee8ca2c854652","expiry":1800000000}
{"domain":"huber.command","version":1,"marketplace":"675dd3e866b63561519bf2e732423da177d56dfdca80a5628e529bf03e2058a7","participant":2,"agent_version":1,"role":"passenger","id":"2-00000000-0000-4000-8000-000000000001","command":"b447b2179f95acf43d6d7cf67bde409d7872251cf94c7938eb3564d6c82bb09a"}
{"domain":"huber.statement","version":1,"marketplace":"675dd3e866b63561519bf2e732423da177d56dfdca80a5628e529bf03e2058a7","epoch":7,"request":42,"agreement":"d3216d59519dc7678c4faad4f4bb538e573202040d6ebf4240e79cace85bc234","participant":2,"agent_version":1,"claim":"no-travel","detail":"b265d9aed6c2151e507d208cd29f8b0550d4ddbf2d9c47a06e0536fbc0d8b0fa"}
{"domain":"huber.archive","version":1,"marketplace":"675dd3e866b63561519bf2e732423da177d56dfdca80a5628e529bf03e2058a7","participant":2,"agent_version":1,"generation":1,"archive":"fe1ae5b520d5fc491e1e6027e2be6f34950e62106859ace0b62ad69190523bc7","head":"6273cd1e5e8f29d4c697ccee41ce0378515643b657b4b06e67acc6c357f3a99e"}
```

| Statement | SHA-256 |
|---|---|
| `huber.policy` | `43f7bc8bb60348987fdd86bf3baa66305439e3d43f8a06188de9775fa92fefb1` |
| `huber.genesis` | `675dd3e866b63561519bf2e732423da177d56dfdca80a5628e529bf03e2058a7` |
| `huber.roster` | `8a939c19989317b74cefeb1d8efc36123605d4db899daebfc9387c0f8ceb6149` |
| `huber.enrol` | `4a61af7af214fd1b17c789be52cf0cda073eb2b6229bf59770fb857cea558242` |
| `huber.admit` | `c30b67fab8f56894dc6864bd2d63bccb0d2cbf05efb832aea8f8ee1b6a751c57` |
| `huber.device` | `6bb46b678cd987d6ca7a33c741714e459a91dcb329d65608409f4858db5bcc87` |
| `huber.endpoint` | `8aabdec294c59becf9c63d8b0ceb9e6f3886cd6e0e0fa67a70f177c9228c0a1c` |
| `huber.standing` | `9aabb76f97c020ff081e3761bf611b1fb8afc52cc4a40790a199450d9f4f893e` |
| `huber.succeed` | `4268a0c05eedfec9d1ae387f99fc599f70c0780cb070d9ed296e8daaa35f3287` |
| `huber.resolve` | `4f060a58e973b12d1b4422521ef3e21facf4d39e0951469ea57bb30f11efdd15` |
| `huber.command` | `d1dae54f16c0a296535a10e46ad77728aaf1ff56526144d745563a7a43fd81e5` |
| `huber.statement` | `e4a822a1655617b5c991aece7d70b1ec7de452151a0f3b5dd73ad64fa656635a` |
| `huber.archive` | `0e2932f8258d164b2668e492241ed196aef58715a5be1a5ff3e42ea6799e6d36` |

| Signature | Signer | Line signed | Ed25519 |
|---|---|---|---|
| Enrolment possession | `passenger` | `["huber.proof",1,"agent",D(huber.enrol)]` | `cdd534c6d2a14d15064a332b1e090c51aaa4c2ae694d89c8f69bce6cbbf8a17e3e2707517c08fc128e8f5ce8ceac255a604959affbde57318ecd1a89af09e30a` |
| Resolution approval | `approver-1` | `["huber.approve",1,"huber.resolve",D(huber.resolve)]` | `1f90510874147c190dc54306363dbef59458dbce98f279d38226816d61d8df6dd3a3c16c5cc5555a484623a75ac6b627338502c62b2f4550478a871a5deec80e` |

Comparison code for the enrolment example, the first 100 bits of its digest in base32: `JJQ26-6XSCT-6RWF6-HRG7F`.

## Membership proof

Package 6 only. A line such as `["huber.member",1,marketplace,agent]`, signed by a key pinned in the DNA, would let peers refuse an uninvited agent. It changes the DNA hash, and it cannot be revoked once issued. It limits who sees network metadata. It is never evidence that someone may book.
