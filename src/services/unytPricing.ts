export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface PriceSheet {
  id: string;
  agreementVersion: string;
  currencySymbol: string;
  paymentUnitCode: string;
  baseFlagfall: number;
  ratePerKm: number;
  ratePerMin: number;
  minimumFare: number;
  coopFeePercent: number;
  waitingRatePerMin: number;
}

export type RideShareMode = 'private' | 'coop_pool';
export type SplitMode = 'equal' | 'by_stop' | 'custom_percent' | 'custom_amount';

export interface FareBreakdown {
  distanceKm: number;
  durationMin: number;
  baseFlagfall: number;
  distanceCharge: number;
  timeCharge: number;
  stopCount: number;
  freeWaitMinPerStop: number;
  waitingRatePerMin: number;
  billableWaitMin: number;
  waitAllowanceCharge: number;
  subtotal: number;
  minimumAdjustment: number;
  coopFeePercent: number;
  coopFeeAmount: number;
  rideShareMode: RideShareMode;
  poolSeats: 1 | 2;
  poolDiscountPercent: number;
  poolDiscountAmount: number;
  flexibleWindowDiscountPercent: number;
  flexibleWindowDiscount: number;
  driverNetPayout: number;
  voucherKmApplied: number;
  voucherMinApplied: number;
  voucherDiscount: number;
  totalPaymentUnits: number;
  paymentUnitCode: string;
  currencySymbol: string;
}

export interface SplitParticipantInput {
  id: string;
  name: string;
  agentPubKey: string;
  isSelf?: boolean;
  exitLegIndex: number;
  customPercent: number;
  customAmount: number;
  status: 'accepted' | 'pending';
}

export interface SplitShareResult {
  id: string;
  name: string;
  agentPubKey: string;
  isSelf: boolean;
  exitLegIndex: number;
  exitLabel: string;
  percent: number;
  amount: number;
  status: 'accepted' | 'pending';
}

export interface FareSplitCalculation {
  mode: SplitMode;
  totalAmount: number;
  shares: SplitShareResult[];
  selfShareAmount: number;
  isValid: boolean;
  validationError: string | null;
  sumPercent: number;
  sumAmount: number;
}

export interface LiveMeterSnapshot {
  elapsedSec: number;
  accumulatedKm: number;
  accumulatedMin: number;
  progressRatio: number;
  liveBreakdown: FareBreakdown;
}

export interface MultiLegRouteResult {
  totalDistanceKm: number;
  totalDurationMin: number;
  polyline: GeoPoint[];
  /** Cumulative progress ratios (0..1) marking the end of each leg (intermediate stops + final drop-off). */
  legEndProgress: number[];
  legs: Array<{ distanceKm: number; durationMin: number }>;
}

const EARTH_RADIUS_KM = 6371;
export const FREE_WAIT_MIN_PER_STOP = 3;
export const FLEXIBLE_WINDOW_DISCOUNT_PERCENT = 5;
export const COOP_POOL_DISCOUNT_1_SEAT_PERCENT = 25;
export const COOP_POOL_DISCOUNT_2_SEATS_PERCENT = 18;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function roundCurrency(value: number): number {
  return Math.round((value + 1e-9) * 100) / 100;
}

export function calculateDistanceKm(from: GeoPoint, to: GeoPoint): number {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  // Urban road network factor (1.28x straight line)
  const straightKm = EARTH_RADIUS_KM * c;
  return Math.max(0.4, Math.round(straightKm * 1.28 * 100) / 100);
}

export function estimateDurationMinutes(distanceKm: number, urbanSpeedKmh = 27): number {
  const rawMinutes = (distanceKm / urbanSpeedKmh) * 60 + 2.5;
  return Math.max(3, Math.round(rawMinutes));
}

export function calculateBearing(from: GeoPoint, to: GeoPoint): number {
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const dLng = toRadians(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const theta = Math.atan2(y, x);
  return ((theta * 180) / Math.PI + 360) % 360;
}

/**
 * Generates a realistic gently curved urban route polyline between two coordinates.
 */
export function buildRoutePolyline(from: GeoPoint, to: GeoPoint, segments = 24): GeoPoint[] {
  const points: GeoPoint[] = [];
  const dLat = to.lat - from.lat;
  const dLng = to.lng - from.lng;
  // Subtle perpendicular offset to mimic road curves rather than a ruler line
  const perpLat = -dLng * 0.14;
  const perpLng = dLat * 0.14;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const curve = Math.sin(t * Math.PI);
    const microBend = Math.sin(t * Math.PI * 2) * 0.04;
    points.push({
      lat: from.lat + dLat * t + perpLat * curve + perpLat * microBend,
      lng: from.lng + dLng * t + perpLng * curve - perpLng * microBend,
    });
  }
  return points;
}

/**
 * Builds a continuous multi-leg route across Pickup -> Stop 1..N -> Final Drop-off,
 * returning combined Service Units (km + min), merged polyline, and exact stop progress milestones.
 */
export function buildMultiStopRoute(
  waypoints: GeoPoint[],
  segmentsPerLeg = 18
): MultiLegRouteResult {
  if (waypoints.length < 2) {
    return {
      totalDistanceKm: 0,
      totalDurationMin: 0,
      polyline: waypoints.length === 1 ? [waypoints[0]] : [],
      legEndProgress: [],
      legs: [],
    };
  }

  const legs: Array<{ distanceKm: number; durationMin: number }> = [];
  const polyline: GeoPoint[] = [];
  const legPointCounts: number[] = [];

  for (let i = 0; i < waypoints.length - 1; i++) {
    const from = waypoints[i];
    const to = waypoints[i + 1];
    const dist = calculateDistanceKm(from, to);
    const dur = estimateDurationMinutes(dist);
    legs.push({ distanceKm: dist, durationMin: dur });

    const seg = buildRoutePolyline(from, to, segmentsPerLeg);
    if (i === 0) {
      polyline.push(...seg);
    } else {
      // Skip duplicated junction vertex
      polyline.push(...seg.slice(1));
    }
    legPointCounts.push(polyline.length - 1);
  }

  const totalDistanceKm =
    Math.round(legs.reduce((sum, leg) => sum + leg.distanceKm, 0) * 100) / 100;
  // Add 1 minute transition overhead per intermediate stop
  const intermediateStops = Math.max(0, waypoints.length - 2);
  const totalDurationMin =
    legs.reduce((sum, leg) => sum + leg.durationMin, 0) + intermediateStops;

  const totalSteps = Math.max(1, polyline.length - 1);
  const legEndProgress = legPointCounts.map((idx) =>
    Math.min(1, Math.max(0, idx / totalSteps))
  );

  return {
    totalDistanceKm,
    totalDurationMin,
    polyline,
    legEndProgress,
    legs,
  };
}

export function interpolatePointOnRoute(route: GeoPoint[], progress: number): GeoPoint {
  if (route.length === 0) return { lat: 54.0466, lng: -2.8007 };
  if (route.length === 1) return route[0];
  const clamped = Math.max(0, Math.min(1, progress));
  const scaled = clamped * (route.length - 1);
  const index = Math.min(route.length - 2, Math.floor(scaled));
  const localT = scaled - index;
  const a = route[index];
  const b = route[index + 1];
  return {
    lat: a.lat + (b.lat - a.lat) * localT,
    lng: a.lng + (b.lng - a.lng) * localT,
  };
}

/**
 * Samples a closed or looping road corridor by cumulative geographic distance
 * so vehicles travel at steady road speed and rotate accurately along real street bearings.
 */
export function sampleRoadCorridor(
  corridor: GeoPoint[],
  progress: number
): { position: GeoPoint; heading: number } {
  if (corridor.length < 2) {
    return { position: corridor[0] ?? { lat: 54.0466, lng: -2.8007 }, heading: 0 };
  }

  const segLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < corridor.length - 1; i++) {
    const a = corridor[i];
    const b = corridor[i + 1];
    const dLat = b.lat - a.lat;
    const dLng = (b.lng - a.lng) * Math.cos(toRadians((a.lat + b.lat) / 2));
    const len = Math.hypot(dLat, dLng);
    segLengths.push(len);
    totalLength += len;
  }

  if (totalLength === 0) {
    return { position: corridor[0], heading: 0 };
  }

  const wrapped = ((progress % 1) + 1) % 1;
  let targetDist = wrapped * totalLength;

  for (let i = 0; i < segLengths.length; i++) {
    const len = segLengths[i];
    if (targetDist <= len || i === segLengths.length - 1) {
      const t = len > 0 ? Math.max(0, Math.min(1, targetDist / len)) : 0;
      const from = corridor[i];
      const to = corridor[i + 1];
      const position: GeoPoint = {
        lat: from.lat + (to.lat - from.lat) * t,
        lng: from.lng + (to.lng - from.lng) * t,
      };
      const heading = calculateBearing(from, to);
      return { position, heading };
    }
    targetDist -= len;
  }

  return {
    position: corridor[0],
    heading: calculateBearing(corridor[0], corridor[1]),
  };
}

/**
 * Unyt Multi-Unit Smart Agreement Fare Calculation.
 * Converts Service Units (kilometres + minutes + optional multi-stop wait minutes) via the active
 * Regional Alliance price sheet into Payment Units, applying co-operative fee, optional ±15 min
 * Co-op Saver flexible window discount (5%), and optional Service Unit vouchers.
 */
export function calculateSmartAgreementFare(
  distanceKm: number,
  durationMin: number,
  priceSheet: PriceSheet,
  options?: {
    availableVoucherKm?: number;
    availableVoucherMin?: number;
    applyVouchers?: boolean;
    driverRateMultiplier?: number;
    stopCount?: number;
    billableWaitMin?: number;
    flexibleWindow?: 'exact' | 'flex_15m';
    rideShareMode?: RideShareMode;
    poolSeats?: 1 | 2;
  }
): FareBreakdown {
  const multiplier = options?.driverRateMultiplier ?? 1;
  const effectiveKmRate = roundCurrency(priceSheet.ratePerKm * multiplier);
  const effectiveMinRate = roundCurrency(priceSheet.ratePerMin * multiplier);

  const safeKm = Math.max(0, Math.round(distanceKm * 100) / 100);
  const safeMin = Math.max(0, Math.round(durationMin * 10) / 10);
  const stopCount = Math.max(0, Math.floor(options?.stopCount ?? 0));
  const billableWaitMin = Math.max(0, Math.round((options?.billableWaitMin ?? 0) * 10) / 10);
  const rideShareMode: RideShareMode = options?.rideShareMode ?? 'private';
  const poolSeats: 1 | 2 = options?.poolSeats === 2 ? 2 : 1;

  const baseFlagfall = roundCurrency(priceSheet.baseFlagfall);
  const distanceCharge = roundCurrency(safeKm * effectiveKmRate);
  const timeCharge = roundCurrency(safeMin * effectiveMinRate);
  const waitAllowanceCharge = roundCurrency(billableWaitMin * priceSheet.waitingRatePerMin);

  const rawSubtotal = roundCurrency(
    baseFlagfall + distanceCharge + timeCharge + waitAllowanceCharge
  );
  const minimumAdjustment =
    rawSubtotal < priceSheet.minimumFare
      ? roundCurrency(priceSheet.minimumFare - rawSubtotal)
      : 0;
  const subtotal = roundCurrency(rawSubtotal + minimumAdjustment);

  const coopFeeAmount = roundCurrency((subtotal * priceSheet.coopFeePercent) / 100);
  const grossBeforeDiscounts = roundCurrency(subtotal + coopFeeAmount);

  const poolDiscountPercent =
    rideShareMode === 'coop_pool'
      ? poolSeats === 2
        ? COOP_POOL_DISCOUNT_2_SEATS_PERCENT
        : COOP_POOL_DISCOUNT_1_SEAT_PERCENT
      : 0;
  const poolDiscountAmount =
    poolDiscountPercent > 0
      ? roundCurrency((grossBeforeDiscounts * poolDiscountPercent) / 100)
      : 0;

  const afterPool = Math.max(0, roundCurrency(grossBeforeDiscounts - poolDiscountAmount));

  const flexibleWindowDiscountPercent =
    options?.flexibleWindow === 'flex_15m' ? FLEXIBLE_WINDOW_DISCOUNT_PERCENT : 0;
  const flexibleWindowDiscount =
    flexibleWindowDiscountPercent > 0
      ? roundCurrency((afterPool * flexibleWindowDiscountPercent) / 100)
      : 0;
  const grossTotal = Math.max(0, roundCurrency(afterPool - flexibleWindowDiscount));

  let voucherKmApplied = 0;
  let voucherMinApplied = 0;
  let voucherDiscount = 0;

  if (options?.applyVouchers) {
    voucherKmApplied = Math.min(safeKm, Math.max(0, options.availableVoucherKm ?? 0));
    voucherMinApplied = Math.min(safeMin, Math.max(0, options.availableVoucherMin ?? 0));
    voucherKmApplied = Math.round(voucherKmApplied * 100) / 100;
    voucherMinApplied = Math.round(voucherMinApplied * 10) / 10;
    const rawDiscount = roundCurrency(
      voucherKmApplied * effectiveKmRate + voucherMinApplied * effectiveMinRate
    );
    // Keep voucher discount capped at the service unit charges so flagfall/co-op fee remain transparent
    voucherDiscount = Math.min(rawDiscount, roundCurrency(distanceCharge + timeCharge), grossTotal);
  }

  const totalPaymentUnits = Math.max(0, roundCurrency(grossTotal - voucherDiscount));
  const combinedDiscountRatio =
    grossBeforeDiscounts > 0
      ? (poolDiscountAmount + flexibleWindowDiscount) / grossBeforeDiscounts
      : 0;
  const driverNetPayout = Math.max(
    0,
    roundCurrency(subtotal * (1 - combinedDiscountRatio))
  );

  return {
    distanceKm: safeKm,
    durationMin: safeMin,
    baseFlagfall,
    distanceCharge,
    timeCharge,
    stopCount,
    freeWaitMinPerStop: FREE_WAIT_MIN_PER_STOP,
    waitingRatePerMin: priceSheet.waitingRatePerMin,
    billableWaitMin,
    waitAllowanceCharge,
    subtotal,
    minimumAdjustment,
    coopFeePercent: priceSheet.coopFeePercent,
    coopFeeAmount,
    rideShareMode,
    poolSeats,
    poolDiscountPercent,
    poolDiscountAmount,
    flexibleWindowDiscountPercent,
    flexibleWindowDiscount,
    driverNetPayout,
    voucherKmApplied,
    voucherMinApplied,
    voucherDiscount,
    totalPaymentUnits,
    paymentUnitCode: priceSheet.paymentUnitCode,
    currencySymbol: priceSheet.currencySymbol,
  };
}

/**
 * Multi-Party Unyt Smart Agreement Fare Splitter.
 * Supports Equal split, By Stop / Distance weighted split across multi-stop legs,
 * Custom % (must sum to 100%), and Custom £ amounts (must sum to totalAmount).
 */
export function calculateFareSplit(
  totalAmount: number,
  participants: SplitParticipantInput[],
  mode: SplitMode,
  legDistancesKm: number[] = [],
  exitLabels: string[] = []
): FareSplitCalculation {
  const safeTotal = Math.max(0, roundCurrency(totalAmount));
  if (participants.length === 0) {
    return {
      mode,
      totalAmount: safeTotal,
      shares: [],
      selfShareAmount: safeTotal,
      isValid: false,
      validationError: 'Add at least one rider to calculate shares.',
      sumPercent: 0,
      sumAmount: 0,
    };
  }

  const totalLegs = Math.max(1, legDistancesKm.length || exitLabels.length || 1);
  const labelFor = (idx: number): string => {
    const clamped = Math.max(0, Math.min(totalLegs - 1, idx));
    return exitLabels[clamped] ?? (clamped === totalLegs - 1 ? 'Final drop-off' : `Stop ${clamped + 1}`);
  };

  if (mode === 'equal') {
    const count = participants.length;
    const baseShare = Math.floor((safeTotal * 100) / count) / 100;
    const remainder = roundCurrency(safeTotal - baseShare * count);
    const selfIdx = Math.max(
      0,
      participants.findIndex((p) => p.isSelf)
    );

    const shares: SplitShareResult[] = participants.map((p, idx) => {
      const amt = roundCurrency(baseShare + (idx === selfIdx ? remainder : 0));
      const pct = safeTotal > 0 ? Math.round((amt / safeTotal) * 1000) / 10 : Math.round((100 / count) * 10) / 10;
      return {
        id: p.id,
        name: p.name,
        agentPubKey: p.agentPubKey,
        isSelf: Boolean(p.isSelf),
        exitLegIndex: p.exitLegIndex,
        exitLabel: labelFor(p.exitLegIndex),
        percent: pct,
        amount: amt,
        status: p.status,
      };
    });

    const selfShare = shares.find((s) => s.isSelf)?.amount ?? shares[0].amount;
    return {
      mode,
      totalAmount: safeTotal,
      shares,
      selfShareAmount: selfShare,
      isValid: true,
      validationError: null,
      sumPercent: 100,
      sumAmount: safeTotal,
    };
  }

  if (mode === 'by_stop') {
    // Build cumulative distance at the end of each leg
    const cumulativeKm: number[] = [];
    let running = 0;
    for (let i = 0; i < totalLegs; i += 1) {
      running += legDistancesKm[i] ?? 1;
      cumulativeKm.push(running);
    }

    const weights = participants.map((p) => {
      const legIdx = Math.max(0, Math.min(totalLegs - 1, p.exitLegIndex));
      return Math.max(0.25, cumulativeKm[legIdx] ?? 1);
    });
    const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;

    const rawAmounts = weights.map((w) => roundCurrency((safeTotal * w) / totalWeight));
    const allocated = roundCurrency(rawAmounts.reduce((s, a) => s + a, 0));
    const diff = roundCurrency(safeTotal - allocated);
    const selfIdx = Math.max(
      0,
      participants.findIndex((p) => p.isSelf)
    );
    rawAmounts[selfIdx] = Math.max(0, roundCurrency(rawAmounts[selfIdx] + diff));

    const shares: SplitShareResult[] = participants.map((p, idx) => {
      const amt = rawAmounts[idx];
      const pct = safeTotal > 0 ? Math.round((amt / safeTotal) * 1000) / 10 : 0;
      return {
        id: p.id,
        name: p.name,
        agentPubKey: p.agentPubKey,
        isSelf: Boolean(p.isSelf),
        exitLegIndex: p.exitLegIndex,
        exitLabel: labelFor(p.exitLegIndex),
        percent: pct,
        amount: amt,
        status: p.status,
      };
    });

    const selfShare = shares.find((s) => s.isSelf)?.amount ?? shares[0].amount;
    return {
      mode,
      totalAmount: safeTotal,
      shares,
      selfShareAmount: selfShare,
      isValid: true,
      validationError: null,
      sumPercent: 100,
      sumAmount: safeTotal,
    };
  }

  if (mode === 'custom_percent') {
    const sumPercent = Math.round(
      participants.reduce((s, p) => s + Math.max(0, p.customPercent), 0) * 10
    ) / 10;
    const isValid = Math.abs(sumPercent - 100) <= 0.1;

    const rawAmounts = participants.map((p) =>
      roundCurrency((safeTotal * Math.max(0, p.customPercent)) / 100)
    );
    if (isValid && rawAmounts.length > 0) {
      const allocated = roundCurrency(rawAmounts.reduce((s, a) => s + a, 0));
      const diff = roundCurrency(safeTotal - allocated);
      const selfIdx = Math.max(
        0,
        participants.findIndex((p) => p.isSelf)
      );
      rawAmounts[selfIdx] = Math.max(0, roundCurrency(rawAmounts[selfIdx] + diff));
    }

    const shares: SplitShareResult[] = participants.map((p, idx) => ({
      id: p.id,
      name: p.name,
      agentPubKey: p.agentPubKey,
      isSelf: Boolean(p.isSelf),
      exitLegIndex: p.exitLegIndex,
      exitLabel: labelFor(p.exitLegIndex),
      percent: Math.max(0, Math.round(p.customPercent * 10) / 10),
      amount: rawAmounts[idx],
      status: p.status,
    }));

    const sumAmount = roundCurrency(shares.reduce((s, sh) => s + sh.amount, 0));
    const selfShare = shares.find((s) => s.isSelf)?.amount ?? shares[0].amount;
    const delta = Math.round((100 - sumPercent) * 10) / 10;
    const validationError = isValid
      ? null
      : delta > 0
      ? `Shares total ${sumPercent}% — add ${delta}% to reach 100%.`
      : `Shares total ${sumPercent}% — reduce by ${Math.abs(delta)}% to equal 100%.`;

    return {
      mode,
      totalAmount: safeTotal,
      shares,
      selfShareAmount: selfShare,
      isValid,
      validationError,
      sumPercent,
      sumAmount,
    };
  }

  // mode === 'custom_amount'
  const sumAmount = roundCurrency(
    participants.reduce((s, p) => s + Math.max(0, roundCurrency(p.customAmount)), 0)
  );
  const isValid = Math.abs(sumAmount - safeTotal) <= 0.01;
  const shares: SplitShareResult[] = participants.map((p) => {
    const amt = Math.max(0, roundCurrency(p.customAmount));
    const pct = safeTotal > 0 ? Math.round((amt / safeTotal) * 1000) / 10 : 0;
    return {
      id: p.id,
      name: p.name,
      agentPubKey: p.agentPubKey,
      isSelf: Boolean(p.isSelf),
      exitLegIndex: p.exitLegIndex,
      exitLabel: labelFor(p.exitLegIndex),
      percent: pct,
      amount: amt,
      status: p.status,
    };
  });
  const sumPercent = Math.round(shares.reduce((s, sh) => s + sh.percent, 0) * 10) / 10;
  const selfShare = shares.find((s) => s.isSelf)?.amount ?? shares[0].amount;
  const diffAmt = roundCurrency(safeTotal - sumAmount);
  const validationError = isValid
    ? null
    : diffAmt > 0
    ? `Amounts total ${formatGBP(sumAmount)} — allocate ${formatGBP(diffAmt)} more to match ${formatGBP(safeTotal)}.`
    : `Amounts total ${formatGBP(sumAmount)} — reduce by ${formatGBP(Math.abs(diffAmt))} to match ${formatGBP(safeTotal)}.`;

  return {
    mode,
    totalAmount: safeTotal,
    shares,
    selfShareAmount: selfShare,
    isValid,
    validationError,
    sumPercent,
    sumAmount,
  };
}

export function calculateLiveMeterSnapshot(
  plannedDistanceKm: number,
  plannedDurationMin: number,
  progressRatio: number,
  elapsedSec: number,
  priceSheet: PriceSheet,
  driverRateMultiplier = 1,
  stopCount = 0
): LiveMeterSnapshot {
  const clampedProgress = Math.max(0, Math.min(1, progressRatio));
  const accumulatedKm = Math.round(plannedDistanceKm * clampedProgress * 100) / 100;
  const accumulatedMin = Math.round(plannedDurationMin * clampedProgress * 10) / 10;

  const liveBreakdown = calculateSmartAgreementFare(
    accumulatedKm,
    accumulatedMin,
    priceSheet,
    { driverRateMultiplier, stopCount }
  );

  return {
    elapsedSec,
    accumulatedKm,
    accumulatedMin,
    progressRatio: clampedProgress,
    liveBreakdown,
  };
}

/**
 * Computes the recommended pickup Date for "Arrive by" scheduling using
 * the multi-stop route duration plus an inclusive buffer (default 10 minutes).
 */
export function calculateRecommendedPickupTime(
  arriveByIso: string,
  routeDurationMin: number,
  bufferMin = 10
): Date {
  const targetMs = new Date(arriveByIso).getTime();
  const totalLeadMin = Math.max(5, Math.round(routeDurationMin) + bufferMin);
  return new Date(targetMs - totalLeadMin * 60 * 1000);
}

/**
 * Rounds a date upwards to the next clean 5-minute interval.
 */
export function roundUpToNext5Min(date: Date): Date {
  const ms = 5 * 60 * 1000;
  return new Date(Math.ceil(date.getTime() / ms) * ms);
}

export function formatCountdownMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function generateDeterministicHash(seed: string, prefix = 'uhCkk'): string {
  let h1 = 0xdeadbeef ^ seed.length;
  let h2 = 0x41c6ce57 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = prefix;
  let state = Math.abs(h1) + Math.abs(h2);
  for (let i = 0; i < 36; i++) {
    state = Math.imul(state ^ (i + 17), 1664525) + 1013904223;
    out += alphabet[Math.abs(state) % alphabet.length];
  }
  return out;
}

export function formatGBP(amount: number, symbol = '£'): string {
  return `${symbol}${amount.toFixed(2)}`;
}

export function truncateKey(key: string, start = 8, end = 6): string {
  if (key.length <= start + end + 2) return key;
  return `${key.slice(0, start)}…${key.slice(-end)}`;
}

export function pluralise(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}

export interface StreetAnchor {
  name: string;
  postcode: string;
  city: string;
  coords: GeoPoint;
}

/**
 * Finds the nearest realistic street and postcode for a panned map coordinate
 * so users always see human-readable UK addresses rather than raw latitude/longitude.
 */
export function reverseGeocodeLocation(
  coords: GeoPoint,
  anchors: StreetAnchor[]
): { name: string; address: string; postcode: string } {
  if (anchors.length === 0) {
    return {
      name: 'City Centre',
      address: 'City Centre, United Kingdom',
      postcode: 'LA1 1PP',
    };
  }

  let best = anchors[0];
  let bestDistSq = Infinity;

  for (const anchor of anchors) {
    const dLat = coords.lat - anchor.coords.lat;
    const dLng = (coords.lng - anchor.coords.lng) * Math.cos(toRadians(coords.lat));
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      best = anchor;
    }
  }

  return {
    name: best.name,
    address: `${best.name}, ${best.city} ${best.postcode}`,
    postcode: best.postcode,
  };
}
