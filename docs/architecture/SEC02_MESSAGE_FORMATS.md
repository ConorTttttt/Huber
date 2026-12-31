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
| `huber.genesis` | market, authority, witness, members, salt | Not signed. Compared out of band, then pinned |
| `huber.roster` | marketplace, sequence, previous, members, policy | First: pinned by genesis. Later: the current `roster` threshold |
| `huber.enrol` | marketplace, dna, purpose, participant, role, agent, device, recovery, challenge, expiry | agent, device, and recovery if not null |
| `huber.admit` | marketplace, roster, enrol, participant, expiry | `enrol` approvers |
| `huber.device` | marketplace, participant, agent_version, action, old, new, overlap_until, challenge, expiry | `renew`: agent, old and new device. `replace`: agent and new device, plus an `enrol` approver |
| `huber.endpoint` | marketplace, old, new, overlap_until, sequence | Old and new Market TLS keys as `device`, and `witness` |
| `huber.standing` | marketplace, participant, agent_version, sequence, state, reason, expiry | `suspended`: agent, recovery, operator or any approver. `active`: an `enrol` approver, or the `succeed` threshold after suspected theft |
| `huber.succeed` | marketplace, roster, participant, from_version, old_agent, new_agent, enrol, reason, obligations, observed, case, expiry | `succeed` approvers, plus recovery if the policy uses it |
| `huber.resolve` | marketplace, roster, epoch, request, agreement, revision, phase, decision, observed, case, expiry | `resolve` approvers |
| `huber.command` | marketplace, participant, agent_version, command | agent |
| `huber.statement` | marketplace, epoch, request, agreement, participant, agent_version, claim, detail | agent. Evidence only, never a command |
| `huber.archive` | marketplace, participant, agent_version, generation, archive, head | agent |

Notes:

- **`members`** lists objects with `key`, `person`, `organisation`, `duties`. Person and organisation are labels, not legal names. In genesis it is the digest of that list. `policy` is the digest of the approved threshold document.
- **`purpose`** is `join` with a null participant, or `succeed` with the existing number.
- **`device`** is SHA-256 of the DER certificate, lowercase, without colons.
- **`phase`** is the phase shown in the Market snapshot, including `Recording`, `Halfway` and `Reported`. **`revision`** is the revision clients see, which includes the halfway and report flags.
- **`agreement`** is the v2 terms digest. It binds both parties' keys, the reservation and the quote. Resolution is for signed modes only.
- **`obligations`** is `D` of `[[request, revision, phase], …]`, sorted by request, for every ride of that participant that still holds anyone. With none, it is `D([])`.
- **`claim`** is `no-travel`, `ended`, `not-ended` or `unsafe`.

### Ride command

`command` is the digest of the existing typed command bytes, which already bind actor, request, revision, action, epoch, market, expiry and ID. The signature travels beside the command, so v2 `Sign` and `Retain` signatures do not change. It must cover **every** command that can create, move, close or dispute a ride. Presence and status reads can keep using the session alone.

## Replay rules

| Message | Can take effect | A late, repeated or altered copy |
|---|---|---|
| Enrol, device | Once per challenge | Refused. An exact retry returns the original outcome |
| Admit | Once per enrolment digest | Refused if the roster changed |
| Standing | Once per sequence | An old `active` cannot lift a newer suspension |
| Succeed | Once per `from_version` | `Stale` |
| Resolve | Once per ride | Original outcome if identical, otherwise `Stale` |
| Roster | Once per sequence, naming `previous` | `Stale` |
| Command | Existing command ID, digest and revision rules | Existing behaviour |

The command ID of a statement is its type plus its digest, for example `resolve-<D>`. Identical statements therefore share an ID and conflicting ones never do. **Refusals are not stored** under that ID, which is stricter than ordinary commands. Accepted outcomes are stored permanently.

Order inside the transaction: look for the original outcome, parse, check marketplace and roster, check signatures and threshold, check challenge or sequence, check current state, then commit the change, the outcome and the new head together.

## Example bytes

Synthetic values for reviewers. Private test seeds are `SHA-256("huber-test/<name>")`. **Never use them outside tests.** Package 2 must reproduce these in Rust before freezing them, or record why they changed.

```json
{"domain":"huber.genesis","version":1,"market":1,"authority":"94eb0e0134552e43142c086e04f666e2b67d354311a29d9905e4b5c90ace5626","witness":"8cda41e13df098a1d18b588e627ea9a016fe2a5b58a22965b7dd10b7e58799a1","members":"fcc35fb48884db60a527c65f0fa84bb515159b7cb85b0b4f153b00e3686b829a","salt":"878b2635bc6c1ebae641bd670f1583f01a33c8fd4f478cfdb3554395eb582fa7"}
{"domain":"huber.roster","version":1,"marketplace":"988dcf291a49666f55f756f75532b5c6b2c0ee9e5f416c7d7aa1a4a2a6e59cae","sequence":1,"previous":"0000000000000000000000000000000000000000000000000000000000000000","members":[{"key":"9adcff0bb9fdbc7684f5cbd1f521502821603ff4f9c3b05daf7b5b62f64b5747","person":"p1","organisation":"o1","duties":["enrol","resolve"]},{"key":"02a15c30d320efed9c4eadc9aa014feaf83efc83d10bbe96cfc90f8847c160f3","person":"p2","organisation":"o2","duties":["resolve","roster"]},{"key":"50c20959dd3ca517928308accc9434dc80e5a90bf0bfcfa851a4d4efabc62370","person":"p3","organisation":"o1","duties":["succeed","roster"]}],"policy":"30dbf04480177719890d7dfaadf9ff21d24436931336ccbd77e0f7c0508d8d4e"}
{"domain":"huber.enrol","version":1,"marketplace":"988dcf291a49666f55f756f75532b5c6b2c0ee9e5f416c7d7aa1a4a2a6e59cae","dna":"6a125e94876d088b0debe8ff4e8e2d49d294bb1abce34028787189f0d685f45f","purpose":"join","participant":null,"role":"passenger","agent":"2dfe6e14087ce1e36cde3119f26e74cac55ffd2e0325de6bb3822e33b6dd2ae7","device":"ea62e1b30a12dc845bb5b04b13b74627e7ba6af4a2a4b42b613b048014ddd2e4","recovery":"d59e8592f13dfb6f1910c6f4213bb9babeb3effef2b14a9c73a3e0419100df35","challenge":"7adfef80fef9270e2d8e5262b1585670eca8db5ce13d4de36dbeabddd62337ef","expiry":1800000000}
{"domain":"huber.admit","version":1,"marketplace":"988dcf291a49666f55f756f75532b5c6b2c0ee9e5f416c7d7aa1a4a2a6e59cae","roster":"e5c9d67e38d923f9bf0cf3be4112f4514965a40fbad6296755b20ce0b43c47b9","enrol":"3f4ffd8db2c91d0f38bd46c7046e226a199fbd04a8f1f7a53218bf41c37d2c63","participant":2,"expiry":1800000000}
{"domain":"huber.device","version":1,"marketplace":"988dcf291a49666f55f756f75532b5c6b2c0ee9e5f416c7d7aa1a4a2a6e59cae","participant":2,"agent_version":1,"action":"renew","old":"ea62e1b30a12dc845bb5b04b13b74627e7ba6af4a2a4b42b613b048014ddd2e4","new":"c41de95f4238a5646e70ad709ad48e0b32982bbe74cc964134f7a93e18e44e28","overlap_until":1800086400,"challenge":"34db768cc56fd595461d685295e1726533907c18ccaafa8386bbef6de08bb2ff","expiry":1800000000}
{"domain":"huber.endpoint","version":1,"marketplace":"988dcf291a49666f55f756f75532b5c6b2c0ee9e5f416c7d7aa1a4a2a6e59cae","old":"abd29825db68a86bcc4aeebfa2b4a77071fb33419920c08efd906268059a4959","new":"018b3ea1b31a4cb0e1d967299c4d1df44432cd8f6d515b2b00628078c4a0d6bf","overlap_until":1800086400,"sequence":1}
{"domain":"huber.standing","version":1,"marketplace":"988dcf291a49666f55f756f75532b5c6b2c0ee9e5f416c7d7aa1a4a2a6e59cae","participant":2,"agent_version":1,"sequence":1,"state":"suspended","reason":"reported-lost","expiry":1800000000}
{"domain":"huber.succeed","version":1,"marketplace":"988dcf291a49666f55f756f75532b5c6b2c0ee9e5f416c7d7aa1a4a2a6e59cae","roster":"e5c9d67e38d923f9bf0cf3be4112f4514965a40fbad6296755b20ce0b43c47b9","participant":2,"from_version":1,"old_agent":"2dfe6e14087ce1e36cde3119f26e74cac55ffd2e0325de6bb3822e33b6dd2ae7","new_agent":"a0869381934904fe144494c3f24547e383794de59ecaf1655ac169ded9729778","enrol":"b9ebb8ede971c7e6bfbeb64efce52212358231fdf36dc157ff2222f28e970a59","reason":"lost","obligations":"3ef8858173d95966991567f1c0b4bca83f14e7d1284043883938a3ff980453dd","observed":"6273cd1e5e8f29d4c697ccee41ce0378515643b657b4b06e67acc6c357f3a99e","case":"d03ff9b7400d994a793f7103f86f7fbf972231c612119174b2a04a1b1f658afd","expiry":1800000000}
{"domain":"huber.resolve","version":1,"marketplace":"988dcf291a49666f55f756f75532b5c6b2c0ee9e5f416c7d7aa1a4a2a6e59cae","roster":"e5c9d67e38d923f9bf0cf3be4112f4514965a40fbad6296755b20ce0b43c47b9","epoch":7,"request":42,"agreement":"d3216d59519dc7678c4faad4f4bb538e573202040d6ebf4240e79cace85bc234","revision":5,"phase":"Confirmed","decision":"NoStart","observed":"6273cd1e5e8f29d4c697ccee41ce0378515643b657b4b06e67acc6c357f3a99e","case":"10076160cd76cc3dc1de8c87a5273f8f6ea812a1c1aa9cc9728ee8ca2c854652","expiry":1800000000}
{"domain":"huber.command","version":1,"marketplace":"988dcf291a49666f55f756f75532b5c6b2c0ee9e5f416c7d7aa1a4a2a6e59cae","participant":2,"agent_version":1,"command":"b447b2179f95acf43d6d7cf67bde409d7872251cf94c7938eb3564d6c82bb09a"}
{"domain":"huber.statement","version":1,"marketplace":"988dcf291a49666f55f756f75532b5c6b2c0ee9e5f416c7d7aa1a4a2a6e59cae","epoch":7,"request":42,"agreement":"d3216d59519dc7678c4faad4f4bb538e573202040d6ebf4240e79cace85bc234","participant":2,"agent_version":1,"claim":"no-travel","detail":"b265d9aed6c2151e507d208cd29f8b0550d4ddbf2d9c47a06e0536fbc0d8b0fa"}
{"domain":"huber.archive","version":1,"marketplace":"988dcf291a49666f55f756f75532b5c6b2c0ee9e5f416c7d7aa1a4a2a6e59cae","participant":2,"agent_version":1,"generation":1,"archive":"fe1ae5b520d5fc491e1e6027e2be6f34950e62106859ace0b62ad69190523bc7","head":"6273cd1e5e8f29d4c697ccee41ce0378515643b657b4b06e67acc6c357f3a99e"}
```

| Statement | SHA-256 |
|---|---|
| `huber.genesis` | `988dcf291a49666f55f756f75532b5c6b2c0ee9e5f416c7d7aa1a4a2a6e59cae` |
| `huber.roster` | `e5c9d67e38d923f9bf0cf3be4112f4514965a40fbad6296755b20ce0b43c47b9` |
| `huber.enrol` | `3f4ffd8db2c91d0f38bd46c7046e226a199fbd04a8f1f7a53218bf41c37d2c63` |
| `huber.admit` | `40cc38b8d16ff591ecd485d8007ed3025e2125ad5bbdac178a2ca39e83985d39` |
| `huber.device` | `f0adfd02cd54e9522e188569afa8e52dc569f30ece1e254d670605432ff2e53b` |
| `huber.endpoint` | `8f1b9f93ff107f9ad4aebfba5e2dc54cb8842414cac521dda6fcfe122002b34f` |
| `huber.standing` | `bcb2f329bbb0474698f6b76ebf2e8962b4d25e0f505e537ed91d592fd7f8ea1a` |
| `huber.succeed` | `34b659232c66ab7333b69a52d4e1154473bd66963bc203d237fbce85cf7c6f23` |
| `huber.resolve` | `1cb81ba9ea36339459fec2c968a688ab15624755e39d9a6fd5e86d92f72c0212` |
| `huber.command` | `6d8f872cd42f28169b8dc1f06460cbf5735aaad41c089ff44adcdbbc7ac97ac0` |
| `huber.statement` | `ed7bc6a0b6a93fdbee5446087edc0518bcaa2c3950a2edb70b8ac4c6ec99af34` |
| `huber.archive` | `d40894cd0e8cec4cff4ee2e7cc010bd64d0bf0a5a7026f06feda88df9fd23036` |

| Signature | Signer | Line signed | Ed25519 |
|---|---|---|---|
| Enrolment possession | `passenger` | `["huber.proof",1,"agent",D(huber.enrol)]` | `ea1606b456f7419cceb56d2fb98493d9e990e6af1b29424e2e3a223f0e737e0000ce03d088226d044ad1ad9e6fad700af3628d238562a14d0e73d9441643020c` |
| Resolution approval | `approver-1` | `["huber.approve",1,"huber.resolve",D(huber.resolve)]` | `f22080404d1651eca0244e653560593f227975726b9e259807ba80847a91acb7eab64cf3ebd66adebcf952defce65daa9f3b0a900a55fbba4a89e7c16f56ae01` |

Comparison code for the enrolment example, the first 100 bits of its digest in base32: `H5H73-DNSZE-OQ6OF-5I3DQ`.

## Membership proof

Package 6 only. A line such as `["huber.member",1,marketplace,agent]`, signed by a key pinned in the DNA, would let peers refuse an uninvited agent. It changes the DNA hash, and it cannot be revoked once issued. It limits who sees network metadata. It is never evidence that someone may book.
