import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRoutePolyline,
  calculateDistanceKm,
  calculateLiveMeterSnapshot,
  calculateSmartAgreementFare,
  estimateDurationMinutes,
  formatGBP,
  interpolatePointOnRoute,
  PriceSheet,
  truncateKey,
} from './unytPricing';

const lancasterSheet: PriceSheet = {
  id: 'ps-lancaster-2026',
  agreementVersion: 'unyt.rideshare.v2.4',
  currencySymbol: '£',
  paymentUnitCode: 'GBP-Credit',
  baseFlagfall: 2.6,
  ratePerKm: 1.35,
  ratePerMin: 0.22,
  minimumFare: 4.5,
  coopFeePercent: 2,
  waitingRatePerMin: 0.3,
};

const manchesterZeroFeeSheet: PriceSheet = {
  id: 'ps-manchester-2026',
  agreementVersion: 'unyt.rideshare.v2.4',
  currencySymbol: '£',
  paymentUnitCode: 'GBP-Credit',
  baseFlagfall: 2.8,
  ratePerKm: 1.45,
  ratePerMin: 0.25,
  minimumFare: 5.0,
  coopFeePercent: 0,
  waitingRatePerMin: 0.35,
};

test('Lancaster Co-op 2% fee Smart Agreement fare calculates exact units and split', () => {
  const breakdown = calculateSmartAgreementFare(5.2, 14, lancasterSheet);
  // Base: 2.60, Distance: 5.2 * 1.35 = 7.02, Time: 14 * 0.22 = 3.08 => Subtotal = 12.70
  assert.equal(breakdown.baseFlagfall, 2.6);
  assert.equal(breakdown.distanceCharge, 7.02);
  assert.equal(breakdown.timeCharge, 3.08);
  assert.equal(breakdown.subtotal, 12.7);
  // 2% of 12.70 = 0.254 => 0.25
  assert.equal(breakdown.coopFeeAmount, 0.25);
  assert.equal(breakdown.totalPaymentUnits, 12.95);
  assert.equal(breakdown.driverNetPayout, 12.7);
});

test('Greater Manchester Guild 0% fee leaves zero co-op surcharge', () => {
  const breakdown = calculateSmartAgreementFare(6.0, 16, manchesterZeroFeeSheet);
  // Base: 2.80, Distance: 6 * 1.45 = 8.70, Time: 16 * 0.25 = 4.00 => 15.50
  assert.equal(breakdown.coopFeeAmount, 0);
  assert.equal(breakdown.subtotal, 15.5);
  assert.equal(breakdown.totalPaymentUnits, 15.5);
  assert.equal(breakdown.driverNetPayout, 15.5);
});

test('Minimum fare safeguard applies on very short trips', () => {
  const breakdown = calculateSmartAgreementFare(0.5, 2, lancasterSheet);
  // Raw: 2.60 + 0.68 + 0.44 = 3.72 < 4.50 minimum
  assert.equal(breakdown.subtotal, 4.5);
  assert.equal(breakdown.minimumAdjustment, 0.78);
  assert.equal(breakdown.totalPaymentUnits, 4.59);
});

test('Service Unit vouchers discount km and min charges without exceeding service subtotal', () => {
  const breakdown = calculateSmartAgreementFare(4.0, 10, lancasterSheet, {
    applyVouchers: true,
    availableVoucherKm: 2.5,
    availableVoucherMin: 5,
  });
  // km discount: 2.5 * 1.35 = 3.38; min discount: 5 * 0.22 = 1.10 => 4.48
  assert.equal(breakdown.voucherKmApplied, 2.5);
  assert.equal(breakdown.voucherMinApplied, 5);
  assert.equal(breakdown.voucherDiscount, 4.48);
  // Gross: 2.60 + 5.40 + 2.20 = 10.20 + 0.20 = 10.40 => minus 4.48 = 5.92
  assert.equal(breakdown.totalPaymentUnits, 5.92);
});

test('Route geometry and live meter progress behave deterministically', () => {
  const from = { lat: 54.0466, lng: -2.8007 };
  const to = { lat: 54.0104, lng: -2.7877 };
  const distanceKm = calculateDistanceKm(from, to);
  assert.ok(distanceKm > 4 && distanceKm < 7, `Unexpected distance ${distanceKm}`);

  const eta = estimateDurationMinutes(distanceKm);
  assert.ok(eta >= 8 && eta <= 22, `Unexpected ETA ${eta}`);

  const polyline = buildRoutePolyline(from, to, 20);
  assert.equal(polyline.length, 21);
  const start = interpolatePointOnRoute(polyline, 0);
  const end = interpolatePointOnRoute(polyline, 1);
  assert.equal(start.lat, from.lat);
  assert.equal(end.lat, to.lat);

  const halfMeter = calculateLiveMeterSnapshot(distanceKm, eta, 0.5, 300, lancasterSheet);
  assert.equal(halfMeter.progressRatio, 0.5);
  assert.ok(halfMeter.accumulatedKm > 2);
  assert.equal(formatGBP(12.5), '£12.50');
  assert.equal(truncateKey('uhCAk8x9P2mNq4vR7tYz5wB1cD3fG6hJ8kL0mN'), 'uhCAk8x9…8kL0mN');
});

test('Road corridor sampling follows real street segments with accurate bearings', async () => {
  const { sampleRoadCorridor } = await import('./unytPricing');
  // Real Lancaster Penny Street -> Dalton Square segment (strictly south of River Lune)
  const pennyStreet = [
    { lat: 54.0442, lng: -2.7995 },
    { lat: 54.0477, lng: -2.7999 },
    { lat: 54.0472, lng: -2.7982 },
  ];
  const start = sampleRoadCorridor(pennyStreet, 0.1);
  // Travelling northbound along Penny Street => bearing near 350–360 or 0–10 deg
  assert.ok(start.heading > 340 || start.heading < 20, `Expected northbound heading, got ${start.heading}`);
  assert.ok(start.position.lat >= 54.0442 && start.position.lat <= 54.0478);

  const turn = sampleRoadCorridor(pennyStreet, 0.85);
  // Turning east-southeast toward Dalton Square => bearing between 90 and 150 deg
  assert.ok(turn.heading > 80 && turn.heading < 160, `Expected eastbound heading, got ${turn.heading}`);
});

test('Reverse geocoding resolves nearest UK street & postcode without raw coordinates', async () => {
  const { reverseGeocodeLocation, pluralise } = await import('./unytPricing');
  const anchors = [
    { name: 'Dalton Square', postcode: 'LA1 1PP', city: 'Lancaster', coords: { lat: 54.0472, lng: -2.7988 } },
    { name: 'Penny Street', postcode: 'LA1 1XN', city: 'Lancaster', coords: { lat: 54.0462, lng: -2.7999 } },
    { name: 'Castle Hill', postcode: 'LA1 1YS', city: 'Lancaster', coords: { lat: 54.0484, lng: -2.8054 } },
  ];

  const nearPenny = reverseGeocodeLocation({ lat: 54.0461, lng: -2.8001 }, anchors);
  assert.equal(nearPenny.name, 'Penny Street');
  assert.equal(nearPenny.postcode, 'LA1 1XN');
  assert.ok(nearPenny.address.includes('LA1 1XN'));

  assert.equal(pluralise(1, 'trip'), '1 trip');
  assert.equal(pluralise(3, 'trip'), '3 trips');
  assert.equal(pluralise(0, 'trip'), '0 trips');
});

test('Multi-stop route combines leg distances, milestones, and wait allowance', async () => {
  const { buildMultiStopRoute, formatCountdownMMSS } = await import('./unytPricing');
  const dalton = { lat: 54.0472, lng: -2.7988 };
  const station = { lat: 54.0488, lng: -2.8077 };
  const uni = { lat: 54.0104, lng: -2.7877 };

  const direct = buildMultiStopRoute([dalton, uni], 16);
  const multi = buildMultiStopRoute([dalton, station, uni], 16);

  assert.equal(multi.legs.length, 2);
  assert.equal(multi.legEndProgress.length, 2);
  assert.ok(multi.legEndProgress[0] > 0 && multi.legEndProgress[0] < 1);
  assert.equal(multi.legEndProgress[1], 1);
  assert.ok(multi.totalDistanceKm > direct.totalDistanceKm);
  assert.equal(multi.polyline.length, 33);

  const breakdown = calculateSmartAgreementFare(multi.totalDistanceKm, multi.totalDurationMin, lancasterSheet, {
    stopCount: 1,
    billableWaitMin: 2,
  });
  assert.equal(breakdown.stopCount, 1);
  assert.equal(breakdown.freeWaitMinPerStop, 3);
  assert.equal(breakdown.waitAllowanceCharge, 0.6); // 2 min * £0.30
  assert.equal(formatCountdownMMSS(180), '03:00');
  assert.equal(formatCountdownMMSS(65), '01:05');
});

test('Flexible ±15 min Co-op Saver window applies 5% discount and Arrive-by calculates pickup time', async () => {
  const { calculateRecommendedPickupTime } = await import('./unytPricing');
  const exactFare = calculateSmartAgreementFare(6.0, 16, lancasterSheet, {
    flexibleWindow: 'exact',
  });
  const flexFare = calculateSmartAgreementFare(6.0, 16, lancasterSheet, {
    flexibleWindow: 'flex_15m',
  });

  assert.equal(flexFare.flexibleWindowDiscountPercent, 5);
  assert.ok(flexFare.flexibleWindowDiscount > 0);
  assert.equal(
    flexFare.totalPaymentUnits,
    Math.round((exactFare.totalPaymentUnits - flexFare.flexibleWindowDiscount) * 100) / 100
  );

  // Arrive by 09:00 with 18 min route + 10 min buffer => 08:32
  const pickup = calculateRecommendedPickupTime('2026-12-10T09:00:00.000Z', 18, 10);
  assert.equal(pickup.toISOString(), '2026-12-10T08:32:00.000Z');
});

test('Co-op Share (Pool) applies 25% discount for 1 seat and 18% for 2 seats', () => {
  const privateFare = calculateSmartAgreementFare(5.2, 14, lancasterSheet, {
    rideShareMode: 'private',
  });
  const pool1 = calculateSmartAgreementFare(5.2, 14, lancasterSheet, {
    rideShareMode: 'coop_pool',
    poolSeats: 1,
  });
  const pool2 = calculateSmartAgreementFare(5.2, 14, lancasterSheet, {
    rideShareMode: 'coop_pool',
    poolSeats: 2,
  });

  assert.equal(pool1.poolDiscountPercent, 25);
  assert.ok(pool1.poolDiscountAmount > 0);
  assert.equal(
    pool1.totalPaymentUnits,
    Math.round((privateFare.totalPaymentUnits - pool1.poolDiscountAmount) * 100) / 100
  );

  assert.equal(pool2.poolDiscountPercent, 18);
  assert.ok(pool2.totalPaymentUnits > pool1.totalPaymentUnits);
  assert.ok(pool2.totalPaymentUnits < privateFare.totalPaymentUnits);
});

test('Multi-party Equal fare split divides £13.20 evenly into £4.40 × 3 and handles penny remainders', async () => {
  const { calculateFareSplit } = await import('./unytPricing');
  const peers = [
    { id: 'self', name: 'You', agentPubKey: 'uhCAk1', isSelf: true, exitLegIndex: 0, customPercent: 33.3, customAmount: 4.4, status: 'accepted' as const },
    { id: 'p2', name: 'Samira Khan', agentPubKey: 'uhCAk2', exitLegIndex: 0, customPercent: 33.3, customAmount: 4.4, status: 'pending' as const },
    { id: 'p3', name: 'Tom Ellis', agentPubKey: 'uhCAk3', exitLegIndex: 0, customPercent: 33.4, customAmount: 4.4, status: 'accepted' as const },
  ];

  const exact = calculateFareSplit(13.2, peers, 'equal');
  assert.equal(exact.isValid, true);
  assert.equal(exact.selfShareAmount, 4.4);
  assert.deepEqual(
    exact.shares.map((s) => s.amount),
    [4.4, 4.4, 4.4]
  );

  // Penny remainder (£10.00 / 3 => £3.34 self, £3.33, £3.33)
  const remainder = calculateFareSplit(10.0, peers, 'equal');
  assert.equal(remainder.isValid, true);
  assert.equal(remainder.sumAmount, 10.0);
  assert.equal(remainder.selfShareAmount, 3.34);
});

test('By Stop / Distance fare split weights shares proportionally to cumulative leg distance', async () => {
  const { calculateFareSplit } = await import('./unytPricing');
  // Leg 0 = 2.0 km (exit Stop 1), Leg 1 = 4.0 km (cumulative 6.0 km at Final Drop-off)
  // Weights: Samira = 2.0, You = 6.0 => 25% / 75% of £16.00 => £4.00 & £12.00
  const peers = [
    { id: 'self', name: 'You', agentPubKey: 'uhCAk1', isSelf: true, exitLegIndex: 1, customPercent: 50, customAmount: 8, status: 'accepted' as const },
    { id: 'p2', name: 'Samira Khan', agentPubKey: 'uhCAk2', exitLegIndex: 0, customPercent: 50, customAmount: 8, status: 'pending' as const },
  ];

  const byStop = calculateFareSplit(
    16.0,
    peers,
    'by_stop',
    [2.0, 4.0],
    ['Stop 1 · Lancaster Railway Station', 'Final · Lancaster University']
  );
  assert.equal(byStop.isValid, true);
  assert.equal(byStop.shares[0].amount, 12.0);
  assert.equal(byStop.shares[1].amount, 4.0);
  assert.equal(byStop.shares[1].exitLabel, 'Stop 1 · Lancaster Railway Station');
});

test('Custom % and Custom £ split modes validate totals and return clear errors when unbalanced', async () => {
  const { calculateFareSplit } = await import('./unytPricing');
  const unbalancedPct = calculateFareSplit(
    12.0,
    [
      { id: 'self', name: 'You', agentPubKey: 'uhCAk1', isSelf: true, exitLegIndex: 0, customPercent: 50, customAmount: 6, status: 'accepted' },
      { id: 'p2', name: 'Tom Ellis', agentPubKey: 'uhCAk2', exitLegIndex: 0, customPercent: 30, customAmount: 4, status: 'pending' },
    ],
    'custom_percent'
  );
  assert.equal(unbalancedPct.isValid, false);
  assert.ok(unbalancedPct.validationError?.includes('80%'));

  const validPct = calculateFareSplit(
    12.0,
    [
      { id: 'self', name: 'You', agentPubKey: 'uhCAk1', isSelf: true, exitLegIndex: 0, customPercent: 60, customAmount: 0, status: 'accepted' },
      { id: 'p2', name: 'Tom Ellis', agentPubKey: 'uhCAk2', exitLegIndex: 0, customPercent: 40, customAmount: 0, status: 'pending' },
    ],
    'custom_percent'
  );
  assert.equal(validPct.isValid, true);
  assert.equal(validPct.selfShareAmount, 7.2);
  assert.equal(validPct.shares[1].amount, 4.8);

  const unbalancedAmt = calculateFareSplit(
    12.0,
    [
      { id: 'self', name: 'You', agentPubKey: 'uhCAk1', isSelf: true, exitLegIndex: 0, customPercent: 50, customAmount: 5, status: 'accepted' },
      { id: 'p2', name: 'Tom Ellis', agentPubKey: 'uhCAk2', exitLegIndex: 0, customPercent: 50, customAmount: 5, status: 'pending' },
    ],
    'custom_amount'
  );
  assert.equal(unbalancedAmt.isValid, false);
  assert.ok(unbalancedAmt.validationError?.includes('£2.00'));
});



test('Lancaster quote matches the shared Rust minor-unit fixture', async () => {
  const { readFile } = await import('node:fs/promises');
  const file = new URL('../../fixtures/lancaster.json', import.meta.url);
  const { estimate, fare } = JSON.parse(await readFile(file, 'utf8'));
  const result = calculateSmartAgreementFare(
    estimate.metres / 1000, estimate.travel_seconds / 60, lancasterSheet
  );
  assert.deepEqual({
    driver: Math.round(result.driverNetPayout * 100),
    cooperative: Math.round(result.coopFeeAmount * 100),
    total: Math.round(result.totalPaymentUnits * 100),
  }, fare);
});
