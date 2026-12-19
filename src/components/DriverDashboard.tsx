import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  MapPin,
  Navigation,
  Power,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  DriverActiveJob,
  DriverEarnings,
  IncomingRideRequest,
  RegionalAlliance,
} from '../services/holochainAdapter';
import { formatGBP, pluralise, truncateKey } from '../services/unytPricing';

interface DriverDashboardProps {
  journey?: React.ReactNode;
  alliance: RegionalAlliance;
  online: boolean;
  togglingOnline: boolean;
  earnings: DriverEarnings;
  incomingRequest: IncomingRideRequest | null;
  activeJob: DriverActiveJob | null;
  womenRiderPreference: boolean;
  onToggleWomenRiderPreference: (next: boolean) => void;
  onToggleOnline: (next: boolean) => void;
  offline: boolean;
  onAcceptRequest: (requestId: string) => void;
  onDeclineRequest: (requestId: string) => void;
  onAdvanceJob: () => void;
  onSettleRaveBatch: () => Promise<boolean>;
  onOpenAllianceSwitcher: () => void;
}

export function DriverDashboard({
  journey,
  alliance,
  online,
  togglingOnline,
  earnings,
  incomingRequest,
  activeJob,
  womenRiderPreference,
  onToggleWomenRiderPreference,
  onToggleOnline,
  offline,
  onAcceptRequest,
  onDeclineRequest,
  onAdvanceJob,
  onSettleRaveBatch,
  onOpenAllianceSwitcher,
}: DriverDashboardProps) {
  const [priceSheetOpen, setPriceSheetOpen] = useState(false);
  const [settling, setSettling] = useState(false);
  const [settledToast, setSettledToast] = useState<string | null>(null);

  const handleSettleBatch = async () => {
    setSettling(true);
    try {
      if (!await onSettleRaveBatch()) return;
      setSettledToast('Simulated payout added to the demo balance.');
      setTimeout(() => setSettledToast(null), 3500);
    } finally {
      setSettling(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-slate-50 select-none dark:bg-[#0B0E11]">
      {/* Compact top header */}
      <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-[#12161C]">
        <div>
          <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
            Driver Console
          </h1>
          <button
            type="button"
            disabled={!!journey}
            onClick={onOpenAllianceSwitcher}
            className="mt-0.5 text-left text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          >
            {alliance.shortLabel}
          </button>
        </div>

        <span
          className={`text-xs font-semibold ${
            online
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {online ? 'Online' : 'Offline'}
        </span>
      </div>

      {/* Scrollable dashboard body */}
      <div className="sheet-scroll flex-1 space-y-4 overflow-y-auto px-4 py-4 pb-6">
        {/* Go Online / Offline tactile slider button */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#12161C]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {online ? 'Accepting peer requests' : 'You are currently offline'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {online
                  ? `Broadcasting availability in ${alliance.city}`
                  : 'Go online to receive direct local ride requests'}
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={online}
              aria-label={online ? 'Go Offline' : 'Go Online'}
              disabled={togglingOnline}
              onClick={() => onToggleOnline(!online)}
              className={`relative flex h-11 w-20 shrink-0 items-center rounded-full p-1 transition-colors ${
                online
                  ? 'bg-emerald-600'
                  : 'bg-slate-200 dark:bg-slate-700'
              }`}
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-900 shadow-sm transition-transform ${
                  online ? 'translate-x-9' : 'translate-x-0'
                }`}
              >
                <Power
                  className={`h-4 w-4 ${online ? 'text-emerald-600' : 'text-slate-500'}`}
                />
              </span>
            </button>
          </div>

          {!journey && online && !incomingRequest && !activeJob && (
            <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              <span>Listening on {alliance.name} local peer dispatch…</span>
            </div>
          )}
        </div>

        {journey ?? <>
        {/* Two-Way Women Rider Preference Setting */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 dark:border-slate-800 dark:bg-[#12161C]">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>Women Rider Preference</span>
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                {womenRiderPreference
                  ? 'Prioritising verified women riders via local co-op attestation'
                  : 'Receive direct requests from all verified co-op riders'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={womenRiderPreference}
              aria-label="Women Rider Preference"
              onClick={() => onToggleWomenRiderPreference(!womenRiderPreference)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                womenRiderPreference
                  ? 'bg-emerald-600'
                  : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                  womenRiderPreference ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Incoming Ride Request Card with live countdown */}
        {incomingRequest && (
          <div
            role="region"
            aria-label="Incoming ride request"
            className="overflow-hidden rounded-2xl border-2 border-emerald-600 bg-white shadow-lg dark:border-emerald-500 dark:bg-[#141A22]"
          >
            {/* Countdown progress bar */}
            <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full bg-emerald-600 transition-all duration-1000 ease-linear dark:bg-emerald-400"
                style={{
                  width: `${Math.round(
                    (incomingRequest.secondsRemaining /
                      incomingRequest.totalCountdownSeconds) *
                      100
                  )}%`,
                }}
              />
            </div>

            <div className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    Incoming peer request · {incomingRequest.secondsRemaining}s
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                    <span>{incomingRequest.riderName}</span>
                    <span className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                      <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                      {incomingRequest.riderRating.toFixed(2)}
                    </span>
                  </div>
                  {incomingRequest.womenPreferenceMatch && (
                    <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <ShieldCheck className="h-3 w-3" />
                      <span>Women Preference Match</span>
                    </div>
                  )}
                </div>

                <div className="text-right tabular-nums tracking-tight">
                  <div className="text-xl font-bold text-slate-900 dark:text-white">
                    {formatGBP(incomingRequest.estimatedBreakdown.driverNetPayout)}
                  </div>
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    Net driver payout
                  </div>
                </div>
              </div>

              <div className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3 text-xs dark:bg-[#1B222D]">
                <div className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {incomingRequest.pickupName}
                    </div>
                    <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {incomingRequest.pickupDistanceKm.toFixed(1)} km away ·{' '}
                      {incomingRequest.pickupAddress}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                  <Navigation className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-700 dark:text-slate-300" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {incomingRequest.dropoffName}
                    </div>
                    <div className="truncate text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {incomingRequest.tripDistanceKm.toFixed(1)} km trip ·{' '}
                      {incomingRequest.estimatedDurationMin} min est.
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onDeclineRequest(incomingRequest.id)}
                  className="flex h-11 items-center justify-center rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Decline
                </button>
                <button
                  type="button"
                  disabled={offline}
                  onClick={() => onAcceptRequest(incomingRequest.id)}
                  className="flex h-11 items-center justify-center rounded-xl bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Accept ride
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active Driver Job card */}
        {activeJob && (
          <div className="rounded-2xl border border-emerald-600/40 bg-white p-4 dark:border-emerald-500/40 dark:bg-[#141A22]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {activeJob.stage === 'heading_to_pickup'
                  ? 'Active trip · Heading to pickup'
                  : 'Active trip · Rider on board'}
              </span>
              <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums tracking-tight">
                {formatGBP(activeJob.request.estimatedBreakdown.driverNetPayout)}
              </span>
            </div>

            <div className="mt-2 text-sm font-bold text-slate-900 dark:text-white">
              {activeJob.stage === 'heading_to_pickup'
                ? `Pick up ${activeJob.request.riderName} at ${activeJob.request.pickupName}`
                : `Drop off at ${activeJob.request.dropoffName}`}
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {activeJob.request.tripDistanceKm.toFixed(1)} km ·{' '}
              {activeJob.request.estimatedDurationMin} min · Peer{' '}
              {truncateKey(activeJob.request.riderAgentKey, 6, 4)}
            </div>

            <button
              type="button"
              onClick={onAdvanceJob}
              className="mt-3.5 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950"
            >
              <CheckCircle2 className="h-4 w-4" />
              {activeJob.stage === 'heading_to_pickup'
                ? 'Simulate PIN check & start'
                : 'Complete trip & issue RAVE'}
            </button>
          </div>
        )}

        {/* Live Earnings Split: Payment Units + Pending Aggregated RAVE Payouts */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#12161C]">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Today’s earnings
            </div>
            <div className="mt-1 text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
              {formatGBP(earnings.todayPaymentUnits)}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>{pluralise(earnings.todayTrips, 'trip')}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-0.5">
                <Clock className="h-3 w-3" />
                {earnings.onlineHours.toFixed(1)}h
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#12161C]">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Pending RAVE batch
            </div>
            <div className="mt-1 text-2xl font-bold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-400">
              {formatGBP(earnings.pendingAggregatedRavePayout)}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {pluralise(earnings.pendingTripsCount, 'trip')} ready to settle
            </div>
          </div>
        </div>

        {/* Bulk RAVE Settlement & Co-op Savings Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#12161C]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                <Layers className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Aggregated RAVE Payouts
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Bundle demo trip receipts into a simulated payout to your{' '}
                  {earnings.paymentUnitCode} balance.
                </p>
              </div>
            </div>
          </div>

          {settledToast && (
            <div className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
              {settledToast}
            </div>
          )}

          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <Sparkles className="mr-1 inline h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Saved <span className="font-semibold">{formatGBP(earnings.coopContributionSaved)}</span>{' '}
              vs 25% platform cut
            </div>

            <button
              type="button"
              disabled={offline || settling || earnings.pendingAggregatedRavePayout <= 0}
              onClick={handleSettleBatch}
              className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-white dark:text-slate-950"
            >
              {settling ? 'Settling…' : 'Settle now'}
            </button>
          </div>
        </div>

        {/* Active Regional Price Sheet Viewer */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#12161C]">
          <button
            type="button"
            aria-expanded={priceSheetOpen}
            onClick={() => setPriceSheetOpen((v) => !v)}
            className="flex w-full items-center justify-between text-left"
          >
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Active Regional Price Sheet
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {alliance.name} · {alliance.priceSheet.agreementVersion}
              </div>
            </div>
            {priceSheetOpen ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {priceSheetOpen && (
            <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-xs tabular-nums dark:border-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Base Flagfall</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {formatGBP(alliance.priceSheet.baseFlagfall)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Distance Service Unit</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {formatGBP(alliance.priceSheet.ratePerKm)} / km
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Time Service Unit</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {formatGBP(alliance.priceSheet.ratePerMin)} / min
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Minimum Fare</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {formatGBP(alliance.priceSheet.minimumFare)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Regional Co-op Fee</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {alliance.priceSheet.coopFeePercent}%
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Payment Unit</span>
                <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                  {alliance.priceSheet.paymentUnitCode}
                </span>
              </div>
            </div>
          )}
        </div>
        </>}
      </div>
    </div>
  );
}
