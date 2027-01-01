// Compares the demo's TypeScript fare calculator with the integer fares from Rust's formula.
// Reads only. Run from the repository root: node --import tsx experiments/geo02-fare-policy/ts-compare.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { calculateSmartAgreementFare } from '../../src/services/unytPricing.ts';

const here = new URL('./', import.meta.url);
const sheet = {
  id: 'compare', agreementVersion: 'compare', currencySymbol: '', paymentUnitCode: '',
  baseFlagfall: 2.6, ratePerKm: 1.35, ratePerMin: 0.22, minimumFare: 4.5, coopFeePercent: 2, waitingRatePerMin: 0.3,
};
const exact = (m, s) => {
  const driver = Math.max(260 + Math.floor((m * 135 + 500) / 1000) + Math.floor((s * 22 + 30) / 60), 450);
  return driver + Math.floor((driver * 200 + 5000) / 10000);
};
const demo = (m, s) => Math.round(calculateSmartAgreementFare(m / 1000, s / 60, sheet).totalPaymentUnits * 100);

const trips = new Map();
const gaps = new Map();
let routes = 0;
for (const line of readFileSync(new URL('data/valencia-candidates.txt', here), 'utf8').trim().split('\n')) {
  const [, trip, request, , metres, seconds] = line.split(' ');
  const [m, s] = [Number(metres), Number(seconds)];
  const gap = demo(m, s) - exact(m, s);
  gaps.set(gap, (gaps.get(gap) ?? 0) + 1);
  routes += 1;
  if (request === 'alternates' || request === 'shortest') trips.set(trip, [...(trips.get(trip) ?? []), { m, s }]);
}
const choose = (list, price) => {
  const quick = Math.min(...list.map((r) => r.s));
  return list.filter((r) => r.s * 100 <= quick * 115)
    .sort((a, b) => price(a.m, a.s) - price(b.m, b.s) || a.s - b.s || a.m - b.m)[0];
};
let otherRoute = 0;
for (const list of trips.values()) {
  const [a, b] = [choose(list, exact), choose(list, demo)];
  otherRoute += a.m !== b.m || a.s !== b.s;
}
const result = {
  routes, demo_minus_rust_minor_units: Object.fromEntries([...gaps].sort((a, b) => a[0] - b[0])),
  trips: trips.size, trips_where_policy_d_picks_another_route: otherRoute,
};
writeFileSync(new URL('results/typescript-comparison.json', here), `${JSON.stringify(result, null, 1)}\n`);
console.log(result);
