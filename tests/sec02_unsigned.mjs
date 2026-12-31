// SEC-02 blocker B1. Drives the built witness over its private pipe, as the Market host does,
// with synthetic keys and disposable stores. No conductor, container or TLS is involved, so
// this shows what whoever runs the Market can do, not an outsider.
//
// It once passed while 14 commands were accepted unsigned. It now fails if any ride command
// takes effect without its own participant's signature, or if a forged one leaves a trace.
//
//   cargo build --locked -p int01 && node tests/sec02_unsigned.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { charter, front, sha256 } from '../int02/authority.mjs';
import { canonical } from '../int02/command.mjs';
import { found, open } from '../int02/witness.mjs';

const dir = await mkdtemp(join(tmpdir(), 'sec02-'));
const [PASSENGER, OTHER, DRIVER] = [2, 3, 1];
const STRANGER = 6;
const keys = Array.from({ length: 6 }, () => generateKeyPairSync('ed25519'));
const raw = i => keys[i - 1].publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
const signature = (who, text) => sign(null, Buffer.from(text), keys[who - 1].privateKey).toString('hex');
const role = actor => (actor === DRIVER ? 'driver' : 'passenger');
const nonce = () => randomBytes(32).toString('hex');

async function market(name) {
  const [receipts, heads, epoch] = [nonce(), nonce(), Date.now()];
  const config = { path: join(dir, name), receipts, heads, key_version: 1 };
  const papers = charter(receipts, heads);
  const marketplace = sha256(papers.genesis);
  found(config, { epoch, agents: [1, 2, 3, 4, 5].map(raw), ...papers });
  assert.throws(() => found(config, { epoch, agents: [1, 2, 3, 4, 5].map(raw), ...papers }));
  let witness = await open(config);
  const call = front(r => witness.rpc(r));
  const status = actor => call('status/' + actor);
  const trip = async (actor, request) => (await status(actor)).trips.find(t => t.terms.request === request);
  const head = async () => (await witness.rpc({ op: 'head', nonce: nonce() })).ok.head;
  const author = (command, by, change = {}) => {
    const text = canonical(command);
    const statement = JSON.stringify({
      domain: 'huber.command', version: 1, marketplace, participant: command.actor, agent_version: 1,
      role: role(command.actor), id: command.id, command: sha256(text), ...change,
    });
    return { command: text, statement, signature: signature(by, JSON.stringify(['huber.proof', 1, 'agent', sha256(statement)])) };
  };
  const draft = async (actor, action, extra = {}) => {
    const s = await status(actor);
    const t = s.trips.find(t => t.terms.request === extra.request);
    return {
      id: `${actor}-${randomUUID()}`, actor, request: 0, revision: t?.revision ?? 0, action, epoch,
      market: 1, expiry: s.expiry, quote_digest: t?.quote_digest ?? s.quote_digest, ...extra,
    };
  };
  const refused = new Set();
  /// Everything a relay could try with one command it wants to happen.
  async function forge(c) {
    const good = author(c, c.actor);
    const [a, b] = c.actor === DRIVER ? [PASSENGER, OTHER] : [DRIVER, c.actor === OTHER ? PASSENGER : OTHER];
    const view = async () => JSON.stringify((await status(c.actor)).trips);
    const before = await view();
    for (const [why, forged] of [
      ['no signature', { ...good, signature: '' }],
      ['no statement', { ...good, statement: '', signature: '' }],
      ['only the old command', { command: good.command }],
      ['the other party', author(c, a)],
      ['another participant', author(c, b)],
      ['a stranger', author(c, STRANGER)],
      ['the signer as itself', author(c, a, { participant: a, role: role(a) })],
      ['another marketplace', author(c, c.actor, { marketplace: nonce() })],
      ['another key version', author(c, c.actor, { agent_version: 2 })],
    ]) {
      const reply = await call('command', forged);
      assert.ok(reply.error, `${c.action} accepted with ${why}`);
      assert.equal(reply.snapshot, undefined, 'a refusal is not an outcome');
      assert.deepEqual(await call('outcome/' + c.id), { version: 1, event: 'Unknown' });
    }
    assert.equal(await view(), before, `${c.action}: a forgery changed the ride`);
    refused.add(c.action);
    return good;
  }
  /// The forgeries first, then the genuine command. This stops a pass by refusing everything.
  async function send(actor, action, extra) {
    const reply = await call('command', await forge(await draft(actor, action, extra)));
    return reply.error;
  }
  return {
    status, trip, call, head, author, draft, forge, send, refused, epoch,
    rpc: r => witness.rpc(r),
    standing: suspended => witness.rpc({ op: 'standing', suspended }),
    restart: async () => { await witness.stop(); witness = await open(config); },
    stop: () => witness.stop(),
  };
}

const ask = (m, actor, request) => m.send(actor, 'Request', { request, driver: DRIVER, route: ['lan-station', 'lan-uni'] });
async function until(m, actor, request, phase) {
  for (let i = 0; i < 24; i++) {
    const t = await m.trip(actor, request);
    if (t.phase === phase) return t;
    await sleep(500);
  }
  assert.fail(`ride ${request} never reached ${phase}`);
}
async function establish(m, request) {
  assert.equal(await ask(m, PASSENGER, request), null);
  assert.equal(await m.send(DRIVER, 'Accept', { request }), null);
  const digest = (await m.trip(PASSENGER, request)).agreement_digest;
  for (const actor of [PASSENGER, DRIVER])
    assert.equal(await m.send(actor, 'Sign', {
      request, signature: signature(actor, JSON.stringify(['huber.consent', 2, role(actor), digest])),
    }), null);
  // Nobody asks during this wait except as a reader. The witness's own clock confirms.
  await until(m, PASSENGER, request, 'Recording');
  const receipt = JSON.stringify(['huber.commit', 2, digest, 5, 'Confirmed']);
  for (const actor of [PASSENGER, DRIVER])
    assert.equal(await m.send(actor, 'Retain', {
      request, id: `retain-${actor}-${digest}`,
      signature: signature(actor, JSON.stringify(['huber.retained', 2, role(actor), receipt])),
    }), null);
  assert.equal((await m.trip(PASSENGER, request)).agreement.established, true);
}
const travel = [
  [DRIVER, 'Approach'], [DRIVER, 'Arrive'], [PASSENGER, 'Verify'],
  [DRIVER, 'Start'], [DRIVER, 'Progress'], [DRIVER, 'Report'],
];

async function completion() {
  const m = await market('complete.sqlite');
  assert.equal(await m.send(DRIVER, 'Available'), null);
  assert.equal(await ask(m, PASSENGER, 11), null);
  assert.equal(await m.send(DRIVER, 'Decline', { request: 11 }), null);
  assert.equal(await ask(m, PASSENGER, 12), null);
  assert.equal(await m.send(PASSENGER, 'Cancel', { request: 12 }), null);
  await establish(m, 13);
  assert.equal(await ask(m, OTHER, 14), 'Busy', 'the established ride holds its driver');
  const signed = [];
  for (const [actor, action] of travel) {
    const c = await m.draft(actor, action, { request: 13 });
    signed.push(await m.forge(c));
    assert.equal((await m.call('command', signed.at(-1))).error, null, action);
  }
  // A genuine signature moved to any other ride, revision, role, ID or Market.
  const ack = await m.draft(PASSENGER, 'Acknowledge', { request: 13 });
  const good = m.author(ack, PASSENGER);
  for (const change of [
    { request: 14 }, { revision: ack.revision - 1 }, { action: 'Dispute' }, { epoch: m.epoch + 1 },
    { market: 2 }, { expiry: ack.expiry + 1 }, { id: `${PASSENGER}-${randomUUID()}` }, { actor: OTHER },
  ]) {
    const reply = await m.call('command', { ...good, command: canonical({ ...ack, ...change }) });
    assert.ok(reply.error, JSON.stringify(change));
  }
  // Recorded traffic replayed in full changes nothing more.
  for (const old of signed) assert.equal((await m.call('command', old)).error, null);
  assert.equal((await m.trip(PASSENGER, 13)).phase, 'Reported');
  // Time and restarts are the Market's to cause. Neither completes a ride nor frees anyone.
  await m.restart();
  await sleep(1500);
  assert.equal((await m.trip(PASSENGER, 13)).phase, 'Reported');
  const first = await m.call('command', good);
  assert.equal(first.error, null);
  assert.equal((await m.trip(PASSENGER, 13)).phase, 'Completed');
  const head = await m.head();
  assert.deepEqual(await m.call('command', good), first, 'an exact retry returns the first outcome');
  const conflict = m.author({ ...ack, action: 'Dispute' }, PASSENGER);
  assert.equal((await m.call('command', conflict)).error, 'Conflict');
  assert.equal(await m.head(), head);
  assert.equal(await m.send(DRIVER, 'Away'), null);
  await m.stop();
  return m.refused;
}
async function dispute() {
  const m = await market('dispute.sqlite');
  assert.equal(await m.send(DRIVER, 'Available'), null);
  await establish(m, 21);
  // Signed before a suspension and delivered after it. No request can leave a suspension out.
  const early = m.author(await m.draft(DRIVER, 'Approach', { request: 21 }), DRIVER);
  assert.ok((await m.standing([DRIVER])).ok);
  await m.restart();
  await assert.rejects(m.call('command', early), { status: 403 });
  await assert.rejects(m.status(DRIVER), { status: 403 });
  assert.equal((await m.trip(PASSENGER, 21)).recovery_required, true);
  assert.equal((await m.rpc({ op: 'status', actor: 1, suspended: [] })).refused, 'Malformed');
  assert.ok((await m.standing([])).ok);
  assert.equal((await m.call('command', early)).error, null, 'the same signed bytes work once resumed');
  for (const [actor, action] of travel.slice(1))
    assert.equal(await m.send(actor, action, { request: 21 }), null, action);
  await m.forge(await m.draft(PASSENGER, 'Acknowledge', { request: 21 }));
  assert.equal((await m.trip(PASSENGER, 21)).phase, 'Reported');
  assert.equal(await m.send(PASSENGER, 'Dispute', { request: 21 }), null);
  assert.equal(await m.send(DRIVER, 'Available'), null);
  assert.equal(await ask(m, OTHER, 22), 'Busy', 'a dispute keeps both holds');
  await m.stop();
  return m.refused;
}

try {
  // The modes that trusted their host no longer exist, and must not fall back to anything.
  for (const mode of ['--int02', '--sec01'])
    assert.notEqual(spawnSync('target/debug/int01', [mode], { input: '\n', timeout: 5000 }).status, 0);
  const refused = [...new Set((await Promise.all([completion(), dispute()])).flatMap(s => [...s]))].sort();
  assert.deepEqual(refused, [
    'Accept', 'Acknowledge', 'Approach', 'Arrive', 'Available', 'Away', 'Cancel', 'Decline',
    'Dispute', 'Progress', 'Report', 'Request', 'Retain', 'Sign', 'Start', 'Verify',
  ]);
  console.log('PASS (SEC-02 B1): refused without the participant\'s own signature:');
  console.log(refused.join(', '));
} finally {
  await rm(dir, { recursive: true, force: true });
}
