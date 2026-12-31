// SEC-02 known-gap control. Drives the built Rust worker over its private pipe, as the
// Market host does, with synthetic keys and a disposable database. No conductor, container
// or TLS is involved, so this shows what the operator can do, not an outsider.
//
// It passes while the documented gap exists and fails when the set of commands accepted
// without a participant signature changes. When signed ride commands land (SEC-02 package
// 2c), replace the expectations here instead of deleting the file.
//
//   cargo build --locked -p int01 && node tests/sec02_unsigned.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';

const dir = await mkdtemp(join(tmpdir(), 'sec02-'));
const people = Array.from({ length: 5 }, () => generateKeyPairSync('ed25519'));
const raw = people.map(p => p.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex'));
const signature = (actor, text) => sign(null, Buffer.from(text), people[actor - 1].privateKey).toString('hex');
const [PASSENGER, OTHER, DRIVER] = [2, 3, 1];
let next = 0;

async function market(name, mode) {
  const worker = spawn('target/debug/int01', [mode], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: worker.stdout })[Symbol.asyncIterator]();
  const line = async v => { worker.stdin.write(JSON.stringify(v) + '\n'); return JSON.parse((await lines.next()).value); };
  assert.equal(await line([join(dir, name), raw, randomBytes(32).toString('hex')]), true);
  let suspended = [];
  const call = (path, body) => line(mode === '--sec01'
    ? ['/v1/' + path, body ? JSON.stringify(body) : '', suspended]
    : ['/v1/' + path, body ? JSON.stringify(body) : '']);
  const status = actor => call('status/' + actor);
  const accepted = [];
  const send = async (actor, action, extra = {}) => {
    const s = await status(actor);
    const trip = s.trips.find(t => t.terms.request === extra.request);
    const r = await call('command', {
      id: 'host-' + ++next, actor, request: 0, revision: trip?.revision ?? 0, action,
      epoch: s.epoch, market: 1, expiry: s.expiry, route: null, quote_digest: null, ...extra,
    });
    if (!r.error && !extra.signature) accepted.push(action);
    return r.error;
  };
  return {
    status, send, accepted, suspend: v => { suspended = v; },
    trip: async (actor, request) => (await status(actor)).trips.find(t => t.terms.request === request),
    stop: async () => { const exit = once(worker, 'exit'); worker.stdin.end(); await exit; },
  };
}

const ask = async (m, actor, request) => m.send(actor, 'Request', {
  request, driver: DRIVER, route: ['lan-station', 'lan-uni'], quote_digest: (await m.status(actor)).quote_digest,
});
async function until(m, actor, request, phase) {
  for (let i = 0; i < 24; i++) {
    const t = await m.trip(actor, request);
    if (t.phase === phase) return t;
    await sleep(500);
  }
  assert.fail(`ride ${request} never reached ${phase}`);
}
// Genuine consent and retention from both parties. Everything after this is unsigned.
async function establish(m, request) {
  assert.equal(await ask(m, PASSENGER, request), null);
  assert.equal(await m.send(DRIVER, 'Accept', { request }), null);
  const pending = await m.trip(PASSENGER, request);
  const digest = pending.agreement_digest;
  const consent = role => JSON.stringify(['huber.consent', 2, role, digest]);
  const refused = [
    await m.send(PASSENGER, 'Sign', { request }),
    await m.send(PASSENGER, 'Sign', { request, signature: signature(OTHER, consent('passenger')) }),
  ];
  assert.deepEqual(refused, ['Invalid', 'Invalid'], 'consent needs the party\'s own signature');
  for (const [actor, role] of [[PASSENGER, 'passenger'], [DRIVER, 'driver']])
    assert.equal(await m.send(actor, 'Sign', { request, signature: signature(actor, consent(role)) }), null);
  await until(m, PASSENGER, request, 'Recording');
  assert.equal(await m.send(DRIVER, 'Approach', { request }), 'Invalid', 'travel waits for retention');
  assert.equal(await m.send(PASSENGER, 'Retain', { request }), 'Invalid', 'retention needs a signature');
  const receipt = JSON.stringify(['huber.commit', 2, digest, 5, 'Confirmed']);
  for (const [actor, role] of [[PASSENGER, 'passenger'], [DRIVER, 'driver']])
    assert.equal(await m.send(actor, 'Retain', {
      request, signature: signature(actor, JSON.stringify(['huber.retained', 2, role, receipt])),
    }), null);
  assert.equal((await m.trip(PASSENGER, request)).agreement.established, true);
}
const travel = [
  [DRIVER, 'Approach'], [DRIVER, 'Arrive'], [PASSENGER, 'Verify'],
  [DRIVER, 'Start'], [DRIVER, 'Progress'], [DRIVER, 'Report'],
];

async function completion() {
  const m = await market('complete.sqlite', '--int02');
  assert.equal(await m.send(DRIVER, 'Available'), null);
  // Before confirmation: an operator can also open, refuse and withdraw for a participant.
  assert.equal(await ask(m, PASSENGER, 11), null);
  assert.equal(await m.send(DRIVER, 'Decline', { request: 11 }), null);
  assert.equal(await ask(m, PASSENGER, 12), null);
  assert.equal(await m.send(PASSENGER, 'Cancel', { request: 12 }), null);
  await establish(m, 13);
  assert.equal(await ask(m, OTHER, 14), 'Busy', 'the established ride holds its driver');
  for (const [actor, action] of [...travel, [PASSENGER, 'Acknowledge']])
    assert.equal(await m.send(actor, action, { request: 13 }), null, action);
  assert.equal((await m.trip(PASSENGER, 13)).phase, 'Completed');
  assert.equal(await m.send(DRIVER, 'Available'), null);
  assert.equal(await ask(m, OTHER, 15), null, 'both holds were released by an unsigned Acknowledge');
  assert.equal(await m.send(DRIVER, 'Away'), null);
  await m.stop();
  return m.accepted;
}
async function dispute() {
  const m = await market('dispute.sqlite', '--sec01');
  assert.equal(await m.send(DRIVER, 'Available'), null);
  await establish(m, 21);
  // Suspension is an argument supplied by the host on every line, not retained state.
  m.suspend([PASSENGER]);
  assert.equal(await m.send(DRIVER, 'Approach', { request: 21 }), 'Invalid', 'a suspended ride is frozen');
  m.suspend([]);
  for (const [actor, action] of [...travel, [PASSENGER, 'Dispute']])
    assert.equal(await m.send(actor, action, { request: 21 }), null, action);
  assert.equal((await m.trip(PASSENGER, 21)).phase, 'Disputed');
  assert.equal(await m.send(DRIVER, 'Available'), null);
  assert.equal(await ask(m, OTHER, 22), 'Busy', 'a forged dispute keeps both holds');
  await m.stop();
  return m.accepted;
}

try {
  const unsigned = [...new Set((await Promise.all([completion(), dispute()])).flat())].sort();
  assert.deepEqual(unsigned, [
    'Accept', 'Acknowledge', 'Approach', 'Arrive', 'Available', 'Away', 'Cancel', 'Decline',
    'Dispute', 'Progress', 'Report', 'Request', 'Start', 'Verify',
  ]);
  console.log('KNOWN GAP (SEC-02): accepted from the Market host without a participant signature:');
  console.log(unsigned.join(', '));
  console.log('Refused without the party\'s own signature: Sign, Retain');
} finally {
  await rm(dir, { recursive: true, force: true });
}
