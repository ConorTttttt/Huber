// AUTH-01 package 5, blocker B2. The built witness and the built floor program as separate
// processes, joined by the code that the bridge and SEC-01 use. Keys and stores are synthetic.
// One host runs everything, so this shows what a relay or a restored witness can get past a
// participant's floor. It is not evidence of independent custody.
//
//   cargo build --locked -p int01 && node tests/auth01_floors.mjs
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { charter, front, publicKey, sha256 } from '../int02/authority.mjs';
import { canonical } from '../int02/command.mjs';
import { Floor, proven } from '../int02/floor.mjs';
import { found, open } from '../int02/witness.mjs';

const dir = mkdtempSync(join(tmpdir(), 'auth01-'));
const [DRIVER, PASSENGER, OTHER] = [1, 2, 3];
const keys = Array.from({ length: 5 }, () => generateKeyPairSync('ed25519'));
const raw = i => keys[i - 1].publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
const signature = (who, text) => sign(null, Buffer.from(text), keys[who - 1].privateKey).toString('hex');
const seed = () => randomBytes(32).toString('hex');
const role = actor => (actor === DRIVER ? 'driver' : 'passenger');

const [receipts, heads, epoch] = [seed(), seed(), Date.now()];
const papers = charter(receipts, heads);
const trust = { epoch, marketplace: sha256(papers.genesis), witness: publicKey(heads), key_version: 1 };
const store = join(dir, 'witness.sqlite');
const config = { path: store, receipts, heads, key_version: 1 };
found(config, { epoch, agents: keys.map((_, i) => raw(i + 1)), ...papers });
let witness = await open(config);
/// The Market keeps nothing, so a new one is a restarted one.
let market = front(r => witness.rpc(r));
const reopen = async () => { await witness.stop(); witness = await open(config); };

/// `tamper` is the Market operator: it sees each honest reply and returns what it likes.
let tamper = null;
const relay = async (path, signed, ask) => {
  const honest = () => market(path, signed, ask);
  return tamper ? tamper(honest, path, signed, ask) : honest();
};
/// Tamper with one kind of request. A command is preceded by a status check.
const only = (kind, change) => (honest, path, ...rest) =>
  path.startsWith(kind) ? change(honest, path, ...rest) : honest();
const files = id => join(dir, String(id), 'floor.json');
function participant(id, create = true) {
  if (create) mkdirSync(join(dir, String(id)));
  const floor = new Floor(files(id), trust);
  if (create) floor.create();
  const ask = proven(floor, id, relay);
  return { id, floor, ask, status: () => ask('status/' + id), at: () => floor.show()?.sequence ?? null };
}
let [driver, passenger, other] = [DRIVER, PASSENGER, OTHER].map(id => participant(id));
const trip = (view, request = 1) => view.trips.find(t => t.terms.request === request);

async function author(who, action, extra = {}) {
  const s = await who.status();
  const t = extra.request && trip(s, extra.request);
  const command = canonical({
    id: `${who.id}-${randomUUID()}`, actor: who.id, request: 0, revision: t?.revision ?? 0, action, epoch,
    market: 1, expiry: s.expiry, quote_digest: t?.quote_digest ?? s.quote_digest, ...extra,
  });
  const statement = JSON.stringify({
    domain: 'huber.command', version: 1, marketplace: trust.marketplace, participant: who.id, agent_version: 1,
    role: role(who.id), id: JSON.parse(command).id, command: sha256(command),
  });
  return { command, statement, signature: signature(who.id, JSON.stringify(['huber.proof', 1, 'agent', sha256(statement)])) };
}
const send = async (who, action, extra) => (await who.ask('command', await author(who, action, extra))).error;
/// What a participant did before floors: take the Market's word.
const trusting = id => market('status/' + id);
const refused = (job, verdict) => assert.rejects(job, e => (assert.equal(e.verdict, verdict, e.message), true));
/// Nobody believes the answer, the floor stays, and the next honest answer still works.
async function lied(who, verdict, change, path = 'status/' + who.id, signed) {
  const before = readFileSync(files(who.id));
  tamper = only(path, change);
  await refused(who.ask(path, signed), verdict);
  tamper = null;
  assert.deepEqual(readFileSync(files(who.id)), before);
}
const passed = [];
const pass = text => passed.push(text);

try {
  assert.equal(passenger.at(), null);
  assert.equal(await send(driver, 'Available'), null);
  assert.equal(await send(passenger, 'Request', { request: 1, driver: DRIVER, route: ['lan-station', 'lan-uni'] }), null);
  assert.equal(await send(driver, 'Accept', { request: 1 }), null);
  const digest = trip(await passenger.status()).agreement_digest;
  for (const who of [passenger, driver])
    assert.equal(await send(who, 'Sign', {
      request: 1, signature: signature(who.id, JSON.stringify(['huber.consent', 2, role(who.id), digest])),
    }), null);
  assert.ok(passenger.at() > 0);
  await witness.stop();
  const older = join(dir, 'older.sqlite');
  copyFileSync(store, older);
  witness = await open(config);
  for (let i = 0; trip(await driver.status()).phase !== 'Recording'; i++) {
    assert.ok(i < 40);
    await new Promise(r => setTimeout(r, 250));
  }
  const receipt = JSON.stringify(['huber.commit', 2, digest, 5, 'Confirmed']);
  for (const who of [passenger, driver])
    assert.equal(await send(who, 'Retain', {
      request: 1, id: `retain-${who.id}-${digest}`,
      signature: signature(who.id, JSON.stringify(['huber.retained', 2, role(who.id), receipt])),
    }), null);
  assert.equal(trip(await passenger.status()).phase, 'Confirmed');
  pass('floors advance with each signed answer');

  // Restarts of every part.
  const approach = await author(driver, 'Approach', { request: 1 });
  const first = await driver.ask('command', approach);
  assert.equal(first.error, null);
  await reopen();
  market = front(r => witness.rpc(r));
  const height = driver.at();
  driver = participant(DRIVER, false);
  assert.equal(driver.at(), height);
  await other.status();
  assert.deepEqual(await driver.ask('command', approach), first, 'an exact retry is proved after every restart');
  assert.deepEqual(await driver.ask('outcome/' + JSON.parse(approach.command).id), first);
  pass('witness, Market and participant restarts, and exact retry');

  // A lost reply. The command committed, and the participant learns that from proof.
  const arrive = await author(driver, 'Arrive', { request: 1 });
  tamper = only('command', async honest => { await honest(); throw Error('lost'); });
  await assert.rejects(driver.ask('command', arrive), /lost/);
  tamper = null;
  assert.equal((await driver.ask('command', arrive)).error, null);
  assert.equal(trip(await passenger.status()).phase, 'DriverArrived');
  pass('a lost reply is recovered by the same command');

  // The Market misreports. Before floors, it was simply believed.
  const edit = (from, to) => async honest => {
    const reply = await honest();
    const text = reply.proof.view.replace(from, to);
    assert.notEqual(text, reply.proof.view);
    return { ...reply, proof: { ...reply.proof, view: text } };
  };
  await lied(passenger, 'Invalid', edit('"phase":"DriverArrived"', '"phase":"Completed"'));
  await lied(passenger, 'Invalid', edit('lan-uni', 'lan-castle'));
  await lied(passenger, 'Invalid', edit('"driver":1', '"driver":4'));
  await lied(passenger, 'Invalid', () => market('status/2'));
  await lied(passenger, 'Invalid', (_, __, ___, ask) => market('status/3', undefined, ask));
  // Genuine and signed, but about a place the participant did not ask for.
  tamper = (_, __, ___, ask) => market('status/2/lan-uni', undefined, ask);
  await refused(passenger.ask('status/2/lan-station'), 'Invalid');
  tamper = null;
  await lied(passenger, 'Invalid', () => null);
  await lied(passenger, 'Invalid', () => ({}));
  const say = result => async honest => {
    const reply = await honest();
    reply.evidence.receipt.outcome.result = JSON.stringify(result);
    return reply;
  };
  await lied(driver, 'Invalid', say({ version: 1, event: 'Outcome', error: 'Busy' }), 'command', arrive);
  await lied(driver, 'Invalid', (_, __, ___, ask) => market('command', approach, ask), 'command', arrive);
  // A refusal cannot be proved, so it is labelled and never taken as the witness's word.
  tamper = only('command', () => ({ refusal: 'Conflict' }));
  assert.equal((await driver.ask('command', arrive)).unproven, true);
  tamper = null;
  pass('false status, route, party, outcome and refusal from the Market');

  // Delay and disorder. An answer to an old question, and two answers in the wrong order.
  let recorded;
  tamper = async honest => (recorded = await honest());
  await passenger.status();
  await lied(passenger, 'Invalid', () => recorded);
  let release;
  const gate = new Promise(r => (release = r));
  let slow = true;
  tamper = async honest => {
    const reply = await honest();
    if (slow) { slow = false; await gate; }
    return reply;
  };
  const late = passenger.status();
  await new Promise(r => setTimeout(r, 100));
  assert.equal(await send(passenger, 'Verify', { request: 1 }), null);
  const risen = passenger.at();
  release();
  await refused(late, 'Superseded');
  tamper = null;
  assert.equal(passenger.at(), risen);
  assert.ok(!existsSync(files(PASSENGER) + '.conflict'), 'the witness was not accused');
  // A missing link, after changes that this participant has not seen.
  assert.equal(await send(driver, 'Start', { request: 1 }), null);
  assert.equal(await send(driver, 'Progress', { request: 1 }), null);
  await lied(passenger, 'Incomplete', async honest => ({ ...(await honest()), links: [] }));
  await lied(passenger, 'Incomplete', async honest => {
    const reply = await honest();
    return { ...reply, links: reply.links.slice(1) };
  });
  pass('delayed, reordered and incomplete answers');

  // Unavailable is its own case: no verdict, nothing believed, nothing released.
  await witness.stop();
  await assert.rejects(passenger.status(), e => e.verdict === undefined);
  witness = await open(config);
  assert.equal(trip(await passenger.status()).phase, 'Halfway');
  pass('an unavailable witness');

  // B2. Someone restores the copy from before the ride was confirmed.
  await driver.status();
  const newest = join(dir, 'newest.sqlite');
  await witness.stop();
  copyFileSync(store, newest);
  copyFileSync(older, store);
  witness = await open(config);
  const before = [DRIVER, PASSENGER].map(id => readFileSync(files(id)));
  const top = async () => JSON.parse((await witness.rpc({ op: 'head', nonce: seed() })).ok.head).sequence;
  const shown = trip(await trusting(PASSENGER)).phase;
  assert.ok(['ReservationPending', 'Recording'].includes(shown), shown);
  await refused(passenger.status(), 'Rollback');
  await refused(driver.status(), 'Rollback');
  // Not even a command already signed is handed to it.
  let handed = 0;
  tamper = only('command', honest => { handed++; return honest(); });
  await refused(driver.ask('command', arrive), 'Rollback');
  tamper = null;
  assert.equal(handed, 0);
  // The old store never heard of this command. That is unsigned, so it is labelled.
  assert.equal((await driver.ask('outcome/' + JSON.parse(approach.command).id)).unproven, true);
  // Let the restored history outgrow the floors. Height no longer shows anything.
  const stranger = participant(4);
  assert.ok((await stranger.status()).trips, 'no floor, so the older history is believed');
  const climb = Math.max(driver.at(), passenger.at()) + 2;
  const grow = { id: DRIVER, status: () => trusting(DRIVER) };
  for (let i = 0; ; i++) {
    if ((await top()) >= climb) break;
    assert.ok(i < 60);
    await market('command', await author(grow, i % 2 ? 'Available' : 'Away'));
  }
  await refused(passenger.status(), 'Fork');
  await refused(driver.status(), 'Fork');
  assert.deepEqual([DRIVER, PASSENGER].map(id => readFileSync(files(id))), before);
  const kept = JSON.parse(readFileSync(files(PASSENGER) + '.conflict', 'utf8'));
  assert.equal(kept.verdict, 'Rollback');
  assert.ok(kept.floor.signature && kept.answer.proof.signature, 'both signed sides are kept');
  pass('B2: a restored witness is believed without a floor and refused with one');

  // The newest store comes back. Nothing was released, and everyone who kept a floor carries on.
  await witness.stop();
  copyFileSync(newest, store);
  witness = await open(config);
  for (const who of [passenger, driver]) assert.equal(trip(await who.status()).phase, 'Halfway');
  assert.equal(await send(other, 'Request', { request: 2, driver: DRIVER, route: ['lan-station', 'lan-uni'] }), 'Busy');
  await refused(stranger.status(), 'Fork');
  pass('the newest store is accepted again, with its holds');

  // A lost or damaged floor stops the participant.
  const whole = readFileSync(files(OTHER));
  rmSync(files(OTHER));
  await refused(participant(OTHER, false).status(), 'Missing');
  assert.ok(!existsSync(files(OTHER)));
  writeFileSync(files(OTHER), whole.subarray(0, 50));
  await refused(participant(OTHER, false).status(), 'Corrupt');
  pass('lost and damaged floors');

  console.log('PASS (AUTH-01 WP5):\n- ' + passed.join('\n- '));
} finally {
  await witness.stop();
  rmSync(dir, { recursive: true, force: true });
}
