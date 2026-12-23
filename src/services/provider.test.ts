import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createProvider } from './provider';

function setup(t: TestContext) {
  const provider = createProvider('simulation');
  t.after(() => provider.adapter.destroy());
  provider.adapter.setLatencyProfile('instant');
  return provider;
}

test('unknown providers cannot silently fall back to simulated payments', () => {
  assert.throws(() => createProvider('production'), /simulation/);
});

test('concurrent batch clicks produce one demo credit and receipt', async t => {
  const { adapter, wallet } = setup(t);
  const before = await wallet.getWalletSnapshot();
  const pending = (await adapter.getDriverEarnings()).pendingAggregatedRavePayout;
  const results = await Promise.all([wallet.settlePendingRaveBatch(), wallet.settlePendingRaveBatch()]);
  assert.equal(results.filter(Boolean).length, 1);
  const after = await wallet.getWalletSnapshot();
  assert.ok(after.receipts.every(r => r.status === "simulated" && !r.signedByDriver && !r.signedByRider));
  assert.equal(after.receipts.length, before.receipts.length + 1);
  assert.equal(after.paymentUnitsBalance, Number((before.paymentUnitsBalance + pending).toFixed(2)));
});

test('offline cancels search and blocks new jobs and batch payments', async t => {
  const { adapter, routing, wallet } = setup(t);
  const { id } = await adapter.getActiveAlliance();
  const [pickup, dropoff] = await routing.searchLocations(id, '');
  const request = { pickup, dropoff, matchingMode: 'quick_match' as const };
  await adapter.setDriverOnline(true);
  adapter.triggerSimulatedIncomingRequest();
  const offer = adapter.getIncomingRideRequest()!;
  assert.equal((await adapter.requestRide(request)).phase, 'searching');
  await assert.rejects(adapter.requestRide(request), /already active/);
  adapter.setLatencyProfile('offline');
  assert.equal(await adapter.advanceTripPhaseForDemo(), null);
  await assert.rejects(adapter.requestRide(request), /Reconnect/);
  assert.equal(await adapter.acceptIncomingRequest(offer.id), null);
  assert.equal(await wallet.settlePendingRaveBatch(), null);
  adapter.setLatencyProfile('instant');
  assert.ok(await adapter.acceptIncomingRequest(offer.id));
  assert.equal(await adapter.acceptIncomingRequest(offer.id), null);
});

test('suspended countdown cannot extend the driver offer', async t => {
  const { adapter } = setup(t);
  await adapter.setDriverOnline(true);
  t.mock.method(performance, 'now', () => 100);
  adapter.triggerSimulatedIncomingRequest();
  const offer = adapter.getIncomingRideRequest()!;
  t.mock.method(performance, 'now', () => 20100);
  assert.equal(await adapter.acceptIncomingRequest(offer.id), null);
  assert.equal(adapter.getDriverActiveJob(), null);
});

test('legacy local wallet data cannot restore signature or verification claims', async t => {
  const original = setup(t);
  const wallet = await original.wallet.getWalletSnapshot();
  const legacy = JSON.stringify({
    activeAllianceId: 'lancaster-coop',
    driverEarnings: await original.adapter.getDriverEarnings(),
    wallet: { ...wallet, receipts: wallet.receipts.map(r => ({
      ...r, status: 'verified', signedByRider: true, signedByDriver: true,
    })) },
  });
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: { getItem: () => legacy } }, configurable: true,
  });
  t.after(() => Reflect.deleteProperty(globalThis, 'window'));
  const restored = await setup(t).wallet.getWalletSnapshot();
  assert.deepEqual(restored.receipts, wallet.receipts);
});

test('fast-forward keeps chosen driver and issues only one demo receipt', async t => {
  const { adapter, discovery, routing, wallet } = setup(t);
  const { id } = await adapter.getActiveAlliance();
  const [pickup, dropoff] = await routing.searchLocations(id, '');
  const preferredDriverId = (await discovery.getNearbyDrivers(id))[1].id;
  const before = await wallet.getWalletSnapshot();
  await adapter.requestRide({ pickup, dropoff, matchingMode: 'choose_driver', preferredDriverId });
  assert.equal((await adapter.advanceTripPhaseForDemo())?.driver?.id, preferredDriverId);
  assert.equal((await adapter.advanceTripPhaseForDemo())?.phase, 'in_progress');
  const completed = await adapter.advanceTripPhaseForDemo();
  assert.equal(completed?.receipt?.status, 'simulated');
  await adapter.advanceTripPhaseForDemo();
  assert.equal((await wallet.getWalletSnapshot()).receipts.length, before.receipts.length + 1);
});
