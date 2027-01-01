// SEC-02 research probes. They show what today's witness does in recovery cases, using the
// unmodified program, synthetic keys and throwaway stores. Each passes while the GAP EXISTS, so a
// failure later means the behaviour changed and THREAT_ANALYSIS.md needs an update.
// One machine, private pipes: nothing here is evidence about containers, hosts or custody.
//
//   cargo build --locked -p int01 && node experiments/sec02-custody-recovery/probes.mjs
//   HUBER_ROOT=<built checkout of PR #45> node experiments/sec02-custody-recovery/probes.mjs
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const root = resolve(process.env.HUBER_ROOT ?? join(import.meta.dirname, '../..'));
const load = file => import(pathToFileURL(join(root, 'int02', file)));
const { charter, front, publicKey, sha256 } = await load('authority.mjs');
const { canonical } = await load('command.mjs');
const { found, open } = await load('witness.mjs');
// Only PR #45 has floors.
const floors = existsSync(join(root, 'int02/floor.mjs')) ? await load('floor.mjs') : null;

const stops = [];
const dir = await mkdtemp(join(tmpdir(), 'sec02-probe-'));
const [DRIVER, PASSENGER, OTHER] = [1, 2, 3];
const json = JSON.stringify;
const nonce = () => randomBytes(32).toString('hex');
const raw = k => k.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
const signed = (k, text) => sign(null, Buffer.from(text), k.privateKey).toString('hex');
const role = actor => (actor === DRIVER ? 'driver' : 'passenger');

async function market(name, bound = {}) {
  const keys = Array.from({ length: 6 }, () => generateKeyPairSync('ed25519'));
  const key = actor => keys[actor - 1];
  const [receipts, heads, epoch] = [nonce(), nonce(), Date.now()];
  const path = join(dir, name);
  const config = { path, receipts, heads, key_version: 1 };
  const papers = charter(receipts, heads);
  const marketplace = sha256(papers.genesis);
  const agents = [1, 2, 3, 4, 5].map(n => raw(bound[n] ?? key(n)));
  found(config, { epoch, agents, ...papers });
  let witness = await open(config);
  const relay = front(r => witness.rpc(r));
  const status = actor => relay('status/' + actor);
  const trip = async (actor, request) => (await status(actor)).trips.find(t => t.terms.request === request);
  /// A command signed now. `deliver` may send it at any later time, as a relay can.
  async function command(actor, action, extra = {}, by = key(actor)) {
    const s = await status(actor);
    const t = s.trips.find(t => t.terms.request === extra.request);
    const text = canonical({
      id: `${actor}-${randomUUID()}`, actor, request: 0, revision: t?.revision ?? 0, action, epoch,
      market: 1, expiry: s.expiry, quote_digest: t?.quote_digest ?? s.quote_digest, ...extra,
    });
    const statement = json({
      domain: 'huber.command', version: 1, marketplace, participant: actor, agent_version: 1,
      role: role(actor), id: JSON.parse(text).id, command: sha256(text),
    });
    return { command: text, statement, signature: signed(by, json(['huber.proof', 1, 'agent', sha256(statement)])) };
  }
  const deliver = async c => (await relay('command', c)).error ?? null;
  const send = async (...args) => deliver(await command(...args));
  const ask = (actor, request) => send(actor, 'Request', { request, driver: DRIVER, route: ['lan-station', 'lan-uni'] });
  async function ride(request, steps) {
    assert.equal(await send(DRIVER, 'Available'), null);
    assert.equal(await ask(PASSENGER, request), null);
    assert.equal(await send(DRIVER, 'Accept', { request }), null);
    const digest = (await trip(PASSENGER, request)).agreement_digest;
    for (const actor of [PASSENGER, DRIVER])
      assert.equal(await send(actor, 'Sign', { request, signature: signed(key(actor), json(['huber.consent', 2, role(actor), digest])) }), null);
    for (let i = 0; (await trip(PASSENGER, request)).phase !== 'Recording'; i++) {
      assert.ok(i < 40, 'never confirmed');
      await sleep(250);
    }
    const receipt = json(['huber.commit', 2, digest, 5, 'Confirmed']);
    for (const actor of [PASSENGER, DRIVER])
      assert.equal(await send(actor, 'Retain', { request, id: `retain-${actor}-${digest}`, signature: signed(key(actor), json(['huber.retained', 2, role(actor), receipt])) }), null);
    const order = [[DRIVER, 'Approach'], [DRIVER, 'Arrive'], [PASSENGER, 'Verify'], [DRIVER, 'Start'], [DRIVER, 'Progress'], [DRIVER, 'Report']];
    for (const [actor, action] of order.slice(0, steps))
      assert.equal(await send(actor, action, { request }), null, action);
  }
  const stop = () => witness.stop();
  stops.push(stop);
  const start = async () => { witness = await open(config); };
  /// What only the witness's own host can do: change rows, then sign them as a new head.
  function rewrite(change) {
    const db = new DatabaseSync(path);
    change(db);
    const tables = ['authority', 'participant', 'ride', 'hold', 'key_version', 'marketplace', 'binding', 'standing']
      .map(t => [t, db.prepare(`SELECT * FROM ${t} ORDER BY 1,2`).all().map(row => Object.values(row))]);
    const last = db.prepare('SELECT head FROM history ORDER BY sequence DESC LIMIT 1').get().head;
    const h = JSON.parse(last);
    const head = json({ ...h, sequence: h.sequence + 1, previous: sha256(last), state: sha256(json(['huber.state', 2, tables])), outcome: null });
    const private_ = Buffer.from('302e020100300506032b657004220420' + heads, 'hex');
    const signature = sign(null, Buffer.from(json(['huber.head', 1, 'committed', sha256(head)])), { key: private_, format: 'der', type: 'pkcs8' }).toString('hex');
    db.prepare('INSERT INTO history VALUES(?,?,?,NULL)').run(h.sequence + 1, head, signature);
    db.close();
  }
  const believes = actor => {
    const folder = join(dir, `${name}-${actor}-${randomUUID()}`);
    mkdirSync(folder);
    const floor = new floors.Floor(join(folder, 'floor.json'), { marketplace, epoch, key_version: 1, witness: publicKey(heads) });
    return { file: join(folder, 'floor.json'), floor, status: () => floors.proven(floor, actor, relay)('status/' + actor) };
  };
  return {
    path, key, status, trip, command, deliver, send, ask, ride, stop, start, rewrite, believes,
    standing: suspended => witness.rpc({ op: 'standing', suspended }),
  };
}
const read = (path, sql) => {
  const db = new DatabaseSync(path, { readOnly: true });
  try { return db.prepare(sql).all(); } finally { db.close(); }
};

async function suspension() {
  const m = await market('suspension');
  await m.ride(1, 6);
  // A thief holds the unlocked phone. The Market keeps the signed bytes back.
  const held = await m.command(PASSENGER, 'Acknowledge', { request: 1 });
  const danger = await m.command(PASSENGER, 'Dispute', { request: 1 });
  const before = read(m.path, 'SELECT max(sequence) AS n FROM history')[0].n;
  assert.ok((await m.standing([PASSENGER])).ok);
  await assert.rejects(m.deliver(held), { status: 403 });
  await assert.rejects(m.deliver(danger), { status: 403 });
  assert.equal((await m.trip(DRIVER, 1)).phase, 'Reported');
  console.log('P1 a suspended passenger cannot record a dispute. Nothing is stored');
  assert.ok((await m.standing([])).ok);
  const rows = read(m.path, `SELECT head,command FROM history WHERE sequence>${before} ORDER BY sequence`);
  assert.ok(rows.length >= 2 && rows.every(r => r.command === null && JSON.parse(r.head).outcome === null));
  assert.equal(read(m.path, 'SELECT * FROM standing').length, 0);
  console.log('P2 a lifted suspension leaves no record of who, when or why');
  assert.equal(await m.deliver(held), null);
  assert.equal((await m.trip(DRIVER, 1)).phase, 'Completed');
  assert.equal(await m.send(DRIVER, 'Available'), null);
  assert.equal(await m.ask(OTHER, 2), null);
  console.log('P3 lifting a suspension revives a command signed before it: ride closed, both released');
  await m.stop();
}
async function founding() {
  const substitute = generateKeyPairSync('ed25519');
  const m = await market('founding', { [PASSENGER]: substitute });
  assert.equal(await m.send(DRIVER, 'Available'), null);
  const request = { request: 1, driver: DRIVER, route: ['lan-station', 'lan-uni'] };
  assert.equal(await m.send(PASSENGER, 'Request', request), 'Signature');
  assert.equal(await m.send(PASSENGER, 'Request', request, substitute), null);
  assert.doesNotMatch(json(await m.trip(DRIVER, 1)), /admi[ts]/);
  console.log('P4 founding binds any key its host supplies, and the other party is shown no admission');
  await m.stop();
}
async function release() {
  const m = await market('release');
  await m.ride(1, 4);
  const view = floors && m.believes(PASSENGER);
  if (view) { view.floor.create(); assert.equal((await view.status()).trips[0].phase, 'InProgress'); }
  assert.equal(await m.ask(OTHER, 2), 'Busy');
  await m.stop();
  m.rewrite(db => db.exec("DELETE FROM hold WHERE request=1; UPDATE ride SET phase='Cancelled',revision=revision+1 WHERE request=1"));
  await m.start();
  if (view) assert.equal((await view.status()).trips[0].phase, 'Cancelled');
  assert.equal(await m.send(DRIVER, 'Available'), null);
  assert.equal(await m.ask(OTHER, 3), null);
  console.log(`P5 the witness's own host can free a driver mid-ride with no outcome${view ? ', and a history floor accepts it' : ' (floor part SKIPPED: needs PR #45)'}`);
  await m.stop();
  m.rewrite(db => db.prepare('INSERT INTO binding VALUES(?,2,?,?)').run(PASSENGER, 'passenger', raw(m.key(6))));
  await assert.rejects(m.start(), /store refused/);
  console.log('P6 a second key version for one participant makes the store refuse to open');
}
async function replacement() {
  if (!floors) return console.log('P7 SKIPPED: needs PR #45');
  const m = await market('replacement');
  assert.equal(await m.send(DRIVER, 'Available'), null);
  await m.stop();
  copyFileSync(m.path, m.path + '.old');
  await m.start();
  assert.equal(await m.send(DRIVER, 'Available'), null);
  const driver = m.believes(DRIVER);
  driver.floor.create();
  assert.equal(await m.ask(PASSENGER, 1), null);
  await driver.status();
  await m.stop();
  copyFileSync(m.path + '.old', m.path);
  await m.start();
  const blank = m.believes(PASSENGER);
  blank.floor.create();
  assert.equal((await blank.status()).trips.length, 0);
  const seeded = m.believes(PASSENGER);
  copyFileSync(driver.file, seeded.file);
  await assert.rejects(seeded.status(), { verdict: 'Rollback' });
  console.log("P7 a new device with an empty floor believes a restored witness. Seeded with the other party's floor, it refuses");
  await m.stop();
}

try {
  const results = await Promise.allSettled([suspension(), founding(), release(), replacement()]);
  const failed = results.filter(r => r.status === 'rejected');
  for (const f of failed) console.error(f.reason);
  process.exitCode = failed.length ? 1 : 0;
  console.log(failed.length ? 'CHANGED: some gap no longer reproduces' : `Reproduced in ${root}`);
} finally {
  await Promise.allSettled(stops.map(stop => stop()));
  await rm(dir, { recursive: true, force: true });
}
