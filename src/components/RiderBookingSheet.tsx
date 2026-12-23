import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Crosshair,
  Home,
  Info,
  MapPin,
  Pencil,
  Repeat,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Ticket,
  Train,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  FareSplitState,
  LocationOption,
  PeerDriver,
  RegionalAlliance,
  RideScheduleConfig,
  RideShareMode,
  RiderProfileType,
  SavedPlace,
  WalletSnapshot,
} from '../services/holochainAdapter';
import { FareBreakdown, formatGBP, truncateKey } from '../services/unytPricing';
import { PeerAvatar } from './PeerAvatar';
import { PlanFieldTarget } from './PlanRideSheet';
import {
  formatSchedulePillLabel,
  formatWeekdaySummary,
} from './ScheduleRideSheet';

type DriverFilter = 'fastest' | 'lowest_fare' | 'women' | 'electric' | 'accessible';

function driverCoopBadge(driver: PeerDriver): string {
  if (driver.category === 'Electric') return 'Local Co-op · Verified EV';
  if (driver.category === 'Accessible') return 'Local Co-op · Accessible';
  return 'Local Co-op · Verified Hybrid';
}

interface RiderBookingSheetProps {
  journey?: React.ReactNode;
  alliance: RegionalAlliance;
  pickup: LocationOption;
  stops: LocationOption[];
  dropoff: LocationOption | null;
  savedPlaces: SavedPlace[];
  searchResults: LocationOption[];
  pinTarget: PlanFieldTarget | null;
  pinPreviewLocation: LocationOption | null;
  scheduleConfig: RideScheduleConfig;
  reservationsCount: number;
  editingReservationId: string | null;
  quoteLoading: boolean;
  quoteData: {
    distanceKm: number;
    durationMin: number;
    breakdown: FareBreakdown;
    driverQuotes: Array<{ driver: PeerDriver; breakdown: FareBreakdown }>;
    womenDriversAvailableNearby: boolean;
    extendedWomanDriverEtaMin: number;
  } | null;
  matchingMode: 'quick_match' | 'choose_driver';
  selectedDriverId: string | null;
  applyVouchers: boolean;
  wallet: WalletSnapshot | null;
  rideShareMode: RideShareMode;
  poolSeats: 1 | 2;
  fareSplit: FareSplitState;
  selfShareAmount: number | null;
  riderProfile: RiderProfileType;
  preferWomanDriver: boolean;
  extendedWomenWaitChosen: boolean;
  onRideShareModeChange: (mode: RideShareMode) => void;
  onPoolSeatsChange: (seats: 1 | 2) => void;
  onOpenSplitFare: () => void;
  onTogglePreferWomanDriver: (next: boolean) => void;
  onChooseExtendedWomenWait: () => void;
  onReserveWomanDriverLater: () => void;
  onMatchAnyDriver: () => void;
  onOpenPlanSheet: (initialField: PlanFieldTarget) => void;
  onOpenScheduleSheet: () => void;
  onOpenUpcomingRides: () => void;
  onSelectDropoff: (loc: LocationOption) => void;
  onClearDropoff: () => void;
  onStartPickupPinAdjust: () => void;
  onConfirmPinTarget: () => void;
  onMatchingModeChange: (mode: 'quick_match' | 'choose_driver') => void;
  onSelectDriver: (driverId: string) => void;
  onToggleVouchers: () => void;
  offline: boolean;
  onConfirmRide: () => void;
  onConfirmReserve: () => void;
}

export function RiderBookingSheet({
  journey,
  alliance,
  pickup,
  stops,
  dropoff,
  savedPlaces,
  searchResults,
  pinTarget,
  pinPreviewLocation,
  scheduleConfig,
  reservationsCount,
  editingReservationId,
  quoteLoading,
  quoteData,
  matchingMode,
  selectedDriverId,
  applyVouchers,
  wallet,
  rideShareMode,
  poolSeats,
  fareSplit,
  selfShareAmount,
  riderProfile,
  preferWomanDriver,
  extendedWomenWaitChosen,
  onRideShareModeChange,
  onPoolSeatsChange,
  onOpenSplitFare,
  onTogglePreferWomanDriver,
  onChooseExtendedWomenWait,
  onReserveWomanDriverLater,
  onMatchAnyDriver,
  onOpenPlanSheet,
  onOpenScheduleSheet,
  onOpenUpcomingRides,
  onSelectDropoff,
  onClearDropoff,
  onStartPickupPinAdjust,
  onConfirmPinTarget,
  onMatchingModeChange,
  onSelectDriver,
  onToggleVouchers,
  offline,
  onConfirmRide,
  onConfirmReserve,
}: RiderBookingSheetProps) {
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [driverFilter, setDriverFilter] = useState<DriverFilter>('fastest');
  const [detailDriver, setDetailDriver] = useState<PeerDriver | null>(null);

  const scheduleLabel = formatSchedulePillLabel(scheduleConfig);
  const isReservedSchedule = scheduleConfig.preset !== 'now';
  const isVerifiedWomanRider = riderProfile === 'verified_woman';
  const womenDriversAvailableNearby = quoteData?.womenDriversAvailableNearby ?? true;
  const extendedEtaMin = quoteData?.extendedWomanDriverEtaMin ?? 14;
  const effectiveFilter: DriverFilter =
    driverFilter === 'women' && !isVerifiedWomanRider ? 'fastest' : driverFilter;

  const filteredDriverQuotes = useMemo(() => {
    const base = quoteData?.driverQuotes ?? [];
    if (effectiveFilter === 'women' || (matchingMode === 'quick_match' && preferWomanDriver)) {
      const women = base.filter((q) => q.driver.isVerifiedWomanDriver);
      return [...women].sort((a, b) => a.driver.etaMinutes - b.driver.etaMinutes);
    }
    if (effectiveFilter === 'electric') {
      const evs = base.filter((q) => q.driver.category === 'Electric');
      return evs.length > 0 ? evs : base;
    }
    if (effectiveFilter === 'accessible') {
      const acc = base.filter((q) => q.driver.category === 'Accessible');
      return acc.length > 0 ? acc : base;
    }
    if (effectiveFilter === 'lowest_fare') {
      return [...base].sort(
        (a, b) => a.breakdown.totalPaymentUnits - b.breakdown.totalPaymentUnits
      );
    }
    return [...base].sort((a, b) => a.driver.etaMinutes - b.driver.etaMinutes);
  }, [quoteData?.driverQuotes, effectiveFilter, matchingMode, preferWomanDriver]);

  if (journey) return (
    <div className="sheet-scroll max-h-[57dvh] overflow-y-auto rounded-t-3xl bg-white px-5 pb-5 pt-3 shadow-xl dark:bg-[#12161C]">
      <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
      {journey}
    </div>
  );

  // Mode 1: Centre-locked "Set on map" sheet (supports Pickup, Stop 1-3, or Drop-off)
  if (pinTarget) {
    const targetTitle =
      pinTarget.type === 'pickup'
        ? 'Set pickup on map'
        : pinTarget.type === 'stop'
        ? `Set Stop ${pinTarget.index + 1} on map`
        : 'Set drop-off on map';
    const targetCta =
      pinTarget.type === 'pickup'
        ? 'Confirm pickup point'
        : pinTarget.type === 'stop'
        ? `Confirm Stop ${pinTarget.index + 1}`
        : 'Confirm drop-off point';
    const shownLocation = pinPreviewLocation ?? pickup;

    return (
      <div className="rounded-t-3xl bg-white px-5 pt-3 pb-5 shadow-[0_-8px_30px_rgba(15,23,42,0.12)] select-none dark:bg-[#12161C] dark:shadow-[0_-8px_30px_rgba(0,0,0,0.45)]">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {targetTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Drag the map underneath the emerald pin to fine-tune your kerbside spot.
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
            <Crosshair className="h-4 w-4" />
          </span>
        </div>

        <div className="mt-3 flex items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 dark:bg-[#1A2029] dark:text-slate-200">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-600 ring-4 ring-emerald-500/20" />
          <div className="min-w-0">
            <div className="truncate font-semibold text-slate-900 dark:text-white">
              {shownLocation.name}
            </div>
            <div className="mt-0.5 truncate text-slate-500 dark:text-slate-400">
              {shownLocation.address}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onConfirmPinTarget}
          className="mt-4 flex h-12 w-full items-center justify-center rounded-xl bg-slate-900 text-sm font-semibold text-white transition-transform active:scale-[0.98] dark:bg-white dark:text-slate-950"
        >
          {targetCta}
        </button>
      </div>
    );
  }

  // Mode 2: Vehicle & Driver Selection Sheet (when dropoff is selected)
  if (dropoff) {
    const activeQuote =
      filteredDriverQuotes.find((q) => q.driver.id === selectedDriverId) ??
      filteredDriverQuotes[0] ??
      quoteData?.driverQuotes[0] ??
      null;
    const displayBreakdown = activeQuote?.breakdown ?? quoteData?.breakdown ?? null;
    const hasVouchers = Boolean(
      wallet && (wallet.serviceUnitKmBalance > 0 || wallet.serviceUnitMinBalance > 0)
    );
    const splitRiderCount = fareSplit.participants.length;
    const isSplitActive = fareSplit.enabled && splitRiderCount > 1;
    const showWomenLowSupplyFallback =
      isVerifiedWomanRider &&
      !isReservedSchedule &&
      !womenDriversAvailableNearby &&
      !extendedWomenWaitChosen &&
      ((matchingMode === 'quick_match' && preferWomanDriver) ||
        (matchingMode === 'choose_driver' && (effectiveFilter === 'women' || preferWomanDriver)));
    const showWomenGuestNote =
      isVerifiedWomanRider &&
      (preferWomanDriver || effectiveFilter === 'women') &&
      (splitRiderCount > 1 || (rideShareMode === 'coop_pool' && poolSeats === 2));

    const filterChips: Array<{ id: DriverFilter; label: string }> = isVerifiedWomanRider
      ? [
          { id: 'women', label: 'Women Drivers' },
          { id: 'fastest', label: 'Fastest' },
          { id: 'lowest_fare', label: 'Lowest Fare' },
          { id: 'electric', label: 'Electric' },
          { id: 'accessible', label: 'Accessible' },
        ]
      : [
          { id: 'fastest', label: 'Fastest' },
          { id: 'lowest_fare', label: 'Lowest Fare' },
          { id: 'electric', label: 'Electric' },
          { id: 'accessible', label: 'Accessible' },
        ];

    return (
      <div className="relative flex max-h-[540px] flex-col rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(15,23,42,0.14)] select-none dark:bg-[#12161C] dark:shadow-[0_-8px_30px_rgba(0,0,0,0.5)]">
        <div className="px-5 pt-3 pb-2">
          <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />

          {/* Editable multi-stop route summary header + Schedule pill */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClearDropoff}
              aria-label="Back to home map"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-[#1A2029] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onOpenPlanSheet({ type: 'dropoff' })}
              aria-label="Edit pickup, stops, or destination"
              className="group flex min-w-0 flex-1 items-center gap-1.5 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-slate-100/80 dark:hover:bg-[#1A2029]"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {dropoff.name}
                  </span>
                  {stops.length > 0 && (
                    <span className="shrink-0 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      +{stops.length}
                    </span>
                  )}
                  <Pencil className="h-3 w-3 shrink-0 text-slate-400 transition-colors group-hover:text-slate-700 dark:group-hover:text-slate-200" />
                </div>
                <div className="flex items-center gap-1 text-[11.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span className="truncate">From {pickup.name}</span>
                  {quoteData && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{quoteData.distanceKm.toFixed(1)} km</span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{quoteData.durationMin} min</span>
                    </>
                  )}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenScheduleSheet}
              aria-label="Edit ride schedule"
              className={`flex h-9 max-w-[116px] shrink-0 items-center gap-1 rounded-xl border px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                isReservedSchedule
                  ? 'border-emerald-600/40 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2029] dark:text-slate-200'
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate">{scheduleLabel}</span>
            </button>
          </div>

          {/* Segmented control: Quick Match vs Choose Your Driver */}
          <div
            role="tablist"
            aria-label="Driver matching preference"
            className="mt-2.5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#1A2029]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={matchingMode === 'quick_match'}
              onClick={() => onMatchingModeChange('quick_match')}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                matchingMode === 'quick_match'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#262E3B] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Zap className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Quick Match
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={matchingMode === 'choose_driver'}
              onClick={() => onMatchingModeChange('choose_driver')}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                matchingMode === 'choose_driver'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#262E3B] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Choose Your Driver
            </button>
          </div>

          {/* Horizontal filter bar for Choose Your Driver */}
          {matchingMode === 'choose_driver' && (
            <div
              role="group"
              aria-label="Filter available drivers"
              className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5"
            >
              {filterChips.map((chip) => {
                const isWomenChip = chip.id === 'women';
                const active = isWomenChip
                  ? preferWomanDriver || effectiveFilter === 'women'
                  : effectiveFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (isWomenChip) {
                        const next = !preferWomanDriver;
                        onTogglePreferWomanDriver(next);
                        setDriverFilter(next ? 'women' : 'fastest');
                      } else {
                        setDriverFilter(chip.id);
                      }
                    }}
                    className={`h-8 shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? isWomenChip
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-950'
                        : isWomenChip
                        ? 'border-emerald-600/40 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-950/35 dark:text-emerald-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#161B22] dark:text-slate-300 dark:hover:bg-[#1E2530]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Scrollable body */}
        <div className="sheet-scroll flex-1 overflow-y-auto px-5 py-2">
          {/* Ride Mode Toggle: Private Ride vs Co-op Share (Pool) */}
          <div className="mb-2.5 rounded-2xl border border-slate-200/90 bg-slate-50/80 p-1.5 dark:border-slate-800 dark:bg-[#171C24]">
            <div
              role="group"
              aria-label="Ride share mode"
              className="grid grid-cols-2 gap-1"
            >
              <button
                type="button"
                aria-pressed={rideShareMode === 'private'}
                onClick={() => onRideShareModeChange('private')}
                className={`flex h-8 items-center justify-center rounded-xl text-[11.5px] font-semibold transition-colors ${
                  rideShareMode === 'private'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-[#262E3B] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Private Ride
              </button>
              <button
                type="button"
                aria-pressed={rideShareMode === 'coop_pool'}
                onClick={() => onRideShareModeChange('coop_pool')}
                className={`flex h-8 items-center justify-center gap-1 rounded-xl text-[11.5px] font-semibold transition-colors ${
                  rideShareMode === 'coop_pool'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-700 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-[#212834]'
                }`}
              >
                <span>Co-op Share (Pool)</span>
                <span
                  className={`rounded-md px-1 py-0.5 text-[9.5px] font-bold ${
                    rideShareMode === 'coop_pool'
                      ? 'bg-white/20 text-white'
                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  }`}
                >
                  -25%
                </span>
              </button>
            </div>

            {rideShareMode === 'coop_pool' && (
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/70 px-1.5 pt-2 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                    Estimated +4–7 min shared detour
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                    Paired with 1–2 nearby verified co-op members
                  </div>
                </div>
                <div
                  role="group"
                  aria-label="Co-op Share seats"
                  className="inline-flex shrink-0 rounded-lg bg-white p-0.5 shadow-2xs dark:bg-[#12161C]"
                >
                  {([1, 2] as const).map((seats) => (
                    <button
                      key={seats}
                      type="button"
                      aria-pressed={poolSeats === seats}
                      onClick={() => onPoolSeatsChange(seats)}
                      className={`h-7 rounded-md px-2 text-[11px] font-semibold transition-colors ${
                        poolSeats === seats
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {seats} {seats === 1 ? 'seat' : 'seats'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Women Driver Preference Toggle (for Verified Woman Riders in Quick Match & Reserve) */}
          {isVerifiedWomanRider && matchingMode === 'quick_match' && (
            <div className="mb-2.5 flex items-center justify-between gap-3 rounded-2xl border border-emerald-600/30 bg-emerald-50/50 px-3.5 py-2.5 dark:border-emerald-500/30 dark:bg-emerald-950/25">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>Prefer woman driver</span>
                </div>
                <div className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-300">
                  {womenDriversAvailableNearby
                    ? activeQuote?.driver.isVerifiedWomanDriver
                      ? `Verified women drivers nearby · ${activeQuote.driver.etaMinutes} min ETA`
                      : 'Matches verified co-op women drivers first'
                    : extendedWomenWaitChosen
                    ? `Extended match active · ${extendedEtaMin} min ETA`
                    : 'No women drivers within 10 min right now'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferWomanDriver}
                aria-label="Prefer woman driver"
                onClick={() => onTogglePreferWomanDriver(!preferWomanDriver)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  preferWomanDriver
                    ? 'bg-emerald-600'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    preferWomanDriver ? 'translate-x-5.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          )}

          {/* Reserve Guarantees Banner when scheduling for later */}
          {isReservedSchedule && (
            <div className="mb-2.5 rounded-2xl border border-emerald-600/30 bg-emerald-50/70 p-3 text-xs dark:border-emerald-500/30 dark:bg-emerald-950/30">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Locked Smart Agreement Rate
                </span>
                <span className="rounded-md bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-[#12161C] dark:text-emerald-300">
                  Peak-protected
                </span>
              </div>
              <div className="mt-1.5 text-[11px] text-emerald-900/80 dark:text-emerald-200/80">
                15 min inclusive wait time · Free cancellation up to 60 min before pickup
              </div>
              {(scheduleConfig.flexibleWindow === 'flex_15m' ||
                scheduleConfig.repeatDays.length > 0 ||
                scheduleConfig.transitSyncCode) && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {scheduleConfig.flexibleWindow === 'flex_15m' && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      <Sparkles className="h-3 w-3" />
                      ±15 min Co-op Saver (-5%)
                    </span>
                  )}
                  {scheduleConfig.repeatDays.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-[#12161C] dark:text-slate-200">
                      <Repeat className="h-3 w-3 text-emerald-600" />
                      {formatWeekdaySummary(scheduleConfig.repeatDays)}
                    </span>
                  )}
                  {scheduleConfig.transitSyncCode && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-[#12161C] dark:text-emerald-300">
                      <Train className="h-3 w-3" />
                      {scheduleConfig.transitSyncCode} · Auto-adjusts
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {quoteLoading || !quoteData ? (
            <div className="space-y-2.5 py-2" aria-label="Fetching peer quotes">
              <div className="h-16 animate-pulse rounded-2xl bg-slate-100 dark:bg-[#1A2029]" />
              <div className="h-16 animate-pulse rounded-2xl bg-slate-100 dark:bg-[#1A2029]" />
              <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                Checking nearby peer-verified drivers in {alliance.city}…
              </p>
            </div>
          ) : showWomenLowSupplyFallback ? (
            /* Calm, respectful low-supply fallback card with 3 clear choices */
            <div className="rounded-2xl border border-amber-500/35 bg-amber-50/70 p-3 dark:border-amber-500/30 dark:bg-amber-950/25">
              <div className="text-[13px] font-bold text-slate-900 dark:text-white">
                No women drivers within 10 min right now
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                Verified women drivers in {alliance.name} are finishing nearby trips. Choose how you
                would like to proceed:
              </p>
              <div className="mt-2 space-y-1.5">
                <button
                  type="button"
                  onClick={onChooseExtendedWomenWait}
                  className="flex min-h-[38px] w-full items-center justify-between rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                >
                  <span>Wait longer ({extendedEtaMin} min)</span>
                  <span className="tabular-nums opacity-90">Woman driver</span>
                </button>
                <button
                  type="button"
                  onClick={onReserveWomanDriverLater}
                  className="flex min-h-[38px] w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#161B22] dark:text-slate-100 dark:hover:bg-[#1E2530]"
                >
                  <span>Reserve with a woman driver later</span>
                  <CalendarClock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDriverFilter('fastest');
                    onMatchAnyDriver();
                  }}
                  className="flex min-h-[38px] w-full items-center justify-between rounded-xl border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-white dark:border-slate-700 dark:bg-[#12161C] dark:text-slate-300"
                >
                  <span>Match any verified co-op driver</span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">3 min ETA</span>
                </button>
              </div>
            </div>
          ) : matchingMode === 'quick_match' && activeQuote ? (
            <div className="space-y-2.5">
              <div className="rounded-2xl border border-emerald-600/30 bg-emerald-50/50 p-3.5 dark:border-emerald-500/30 dark:bg-emerald-950/25">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <PeerAvatar src={activeQuote.driver.avatarUrl} name={activeQuote.driver.name} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {isReservedSchedule
                            ? 'Pre-Matched Co-op Driver'
                            : rideShareMode === 'coop_pool'
                            ? 'Co-op Share (Pool) Ride'
                            : preferWomanDriver
                            ? 'Verified Woman Co-op Driver'
                            : 'Fastest Local Co-op Ride'}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        <span>
                          {isReservedSchedule
                            ? 'Reserved slot'
                            : extendedWomenWaitChosen
                            ? `${extendedEtaMin} min away`
                            : `${activeQuote.driver.etaMinutes} min away`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{activeQuote.driver.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{activeQuote.driver.name}</span>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right tabular-nums tracking-tight">
                    <div className="text-lg font-bold whitespace-nowrap text-slate-900 dark:text-white">
                      {formatGBP(activeQuote.breakdown.totalPaymentUnits)}
                    </div>
                    <div className="text-[11px] font-medium whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                      {rideShareMode === 'coop_pool'
                        ? `-${activeQuote.breakdown.poolDiscountPercent}% pool rate`
                        : alliance.feeSummary}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2" role="radiogroup" aria-label="Available peer drivers">
              {filteredDriverQuotes.map(({ driver, breakdown }) => {
                const isSelected = activeQuote?.driver.id === driver.id;
                return (
                  <div
                    key={driver.id}
                    className={`flex w-full items-center gap-2 rounded-2xl border p-3 transition-colors ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/25'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161B22] dark:hover:bg-[#1C222B]'
                    }`}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => onSelectDriver(driver.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <PeerAvatar src={driver.avatarUrl} name={driver.name} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {driver.name}
                          </span>
                          <span className="text-base font-bold text-slate-900 dark:text-white tabular-nums tracking-tight">
                            {formatGBP(breakdown.totalPaymentUnits)}
                          </span>
                        </div>

                        <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <span className="truncate">{driver.vehicleModel}</span>
                          <span className="shrink-0 font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {isReservedSchedule ? 'Available' : `${driver.etaMinutes} min`}
                          </span>
                        </div>

                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          <span className="inline-flex shrink-0 items-center gap-0.5 font-medium text-slate-700 dark:text-slate-200">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                            {driver.rating.toFixed(2)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate font-medium text-emerald-700 dark:text-emerald-400">
                            {driverCoopBadge(driver)}
                          </span>
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      aria-label={`Inspect ${driver.name} peer profile`}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setDetailDriver(driver);
                      }}
                      className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Info className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Respectful guest note when booking with guests under Women Preference */}
          {showWomenGuestNote && (
            <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-emerald-600/25 bg-emerald-50/60 px-3 py-2 text-[11px] font-medium text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-950/30 dark:text-emerald-200">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Verified woman rider must travel in the vehicle; guests welcome.</span>
            </div>
          )}

          {/* Split Fare Multi-Party Smart Agreement Trigger */}
          <button
            type="button"
            onClick={onOpenSplitFare}
            className={`mt-2.5 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
              isSplitActive
                ? 'border-emerald-600/40 bg-emerald-50/70 text-emerald-950 hover:bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-950/35 dark:text-emerald-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161B22] dark:text-slate-200 dark:hover:bg-[#1A2029]'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <Users className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate font-semibold">
                {isSplitActive
                  ? `${splitRiderCount} riders · Your share ${formatGBP(
                      selfShareAmount ?? displayBreakdown?.totalPaymentUnits ?? 0
                    )}`
                  : '1 rider · Split fare'}
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              {isSplitActive ? 'Edit split' : 'Split fare'}
              <ChevronRight className="h-3.5 w-3.5" />
            </span>
          </button>

          {/* Optional Service Unit Voucher Toggle */}
          {hasVouchers && (
            <button
              type="button"
              onClick={onToggleVouchers}
              aria-pressed={applyVouchers}
              className="mt-2.5 flex w-full items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-[#1A2029]"
            >
              <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <Ticket className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Use travel vouchers ({wallet?.serviceUnitKmBalance.toFixed(1)} km ·{' '}
                  {wallet?.serviceUnitMinBalance} min)
                </span>
              </span>
              <span
                className={`text-xs font-semibold ${
                  applyVouchers
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {applyVouchers ? 'Applied' : 'Apply'}
              </span>
            </button>
          )}

          {/* Expandable Smart Agreement Fare Breakdown */}
          {displayBreakdown && (
            <div className="mt-2.5 border-t border-slate-200 pt-2.5 dark:border-slate-800">
              <button
                type="button"
                aria-expanded={breakdownOpen}
                onClick={() => setBreakdownOpen((v) => !v)}
                className="flex min-h-[40px] w-full items-center justify-between text-left text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <span>Smart Agreement Fare Breakdown</span>
                <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  <span>Local Co-op Rate</span>
                  {breakdownOpen ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </span>
              </button>

              {breakdownOpen && (
                <div className="mt-2 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs tabular-nums dark:bg-[#1A2029]">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Base Flagfall</span>
                    <span>{formatGBP(displayBreakdown.baseFlagfall)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>
                      Distance{displayBreakdown.stopCount > 0 ? ' (all legs)' : ''} (
                      {displayBreakdown.distanceKm.toFixed(1)} km @{' '}
                      {formatGBP(alliance.priceSheet.ratePerKm)}/km)
                    </span>
                    <span>{formatGBP(displayBreakdown.distanceCharge)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>
                      Time{displayBreakdown.stopCount > 0 ? ' (all legs)' : ''} (
                      {displayBreakdown.durationMin} min @{' '}
                      {formatGBP(alliance.priceSheet.ratePerMin)}/min)
                    </span>
                    <span>{formatGBP(displayBreakdown.timeCharge)}</span>
                  </div>
                  {displayBreakdown.stopCount > 0 && (
                    <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                      <span>
                        Multi-stop wait allowance ({displayBreakdown.stopCount}{' '}
                        {displayBreakdown.stopCount === 1 ? 'stop' : 'stops'})
                      </span>
                      <span className="text-right font-medium text-emerald-700 dark:text-emerald-400">
                        {displayBreakdown.waitAllowanceCharge > 0
                          ? formatGBP(displayBreakdown.waitAllowanceCharge)
                          : `${displayBreakdown.freeWaitMinPerStop} min free/stop, then ${formatGBP(
                              displayBreakdown.waitingRatePerMin
                            )}/min`}
                      </span>
                    </div>
                  )}
                  {displayBreakdown.minimumAdjustment > 0 && (
                    <div className="flex justify-between text-slate-600 dark:text-slate-300">
                      <span>Minimum fare adjustment</span>
                      <span>{formatGBP(displayBreakdown.minimumAdjustment)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Regional Co-op Fee ({displayBreakdown.coopFeePercent}%)</span>
                    <span>{formatGBP(displayBreakdown.coopFeeAmount)}</span>
                  </div>
                  {displayBreakdown.poolDiscountAmount > 0 && (
                    <div className="flex justify-between font-medium text-emerald-700 dark:text-emerald-400">
                      <span>
                        Co-op Share (Pool · {displayBreakdown.poolSeats}{' '}
                        {displayBreakdown.poolSeats === 1 ? 'seat' : 'seats'}, -
                        {displayBreakdown.poolDiscountPercent}%)
                      </span>
                      <span>-{formatGBP(displayBreakdown.poolDiscountAmount)}</span>
                    </div>
                  )}
                  {displayBreakdown.flexibleWindowDiscount > 0 && (
                    <div className="flex justify-between font-medium text-emerald-700 dark:text-emerald-400">
                      <span>
                        ±15 min Co-op Saver Window (-{displayBreakdown.flexibleWindowDiscountPercent}%)
                      </span>
                      <span>-{formatGBP(displayBreakdown.flexibleWindowDiscount)}</span>
                    </div>
                  )}
                  {displayBreakdown.voucherDiscount > 0 && (
                    <div className="flex justify-between font-medium text-emerald-700 dark:text-emerald-400">
                      <span>
                        Voucher credit ({displayBreakdown.voucherKmApplied} km ·{' '}
                        {displayBreakdown.voucherMinApplied} min)
                      </span>
                      <span>-{formatGBP(displayBreakdown.voucherDiscount)}</span>
                    </div>
                  )}
                  <div className="mt-1.5 flex justify-between border-t border-slate-200 pt-1.5 font-bold text-slate-900 dark:border-slate-700 dark:text-white">
                    <span>Total ({displayBreakdown.paymentUnitCode})</span>
                    <span>{formatGBP(displayBreakdown.totalPaymentUnits)}</span>
                  </div>
                  {isSplitActive && selfShareAmount != null && (
                    <div className="flex justify-between font-bold text-emerald-700 dark:text-emerald-400">
                      <span>Your split share ({splitRiderCount} riders)</span>
                      <span>{formatGBP(selfShareAmount)}</span>
                    </div>
                  )}
                  <p className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {formatGBP(displayBreakdown.driverNetPayout)} goes directly to your peer-verified
                    driver.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Confirm CTA */}
        <div className="border-t border-slate-100 px-5 pt-3 pb-4 dark:border-slate-800/80">
          <button
            type="button"
            disabled={offline || quoteLoading || !displayBreakdown || showWomenLowSupplyFallback}
            onClick={isReservedSchedule ? onConfirmReserve : onConfirmRide}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50"
          >
            <span>
              {showWomenLowSupplyFallback
                ? 'Choose a preference option above'
                : isReservedSchedule
                ? editingReservationId
                  ? 'Update Reservation'
                  : 'Reserve Ride'
                : matchingMode === 'quick_match'
                ? rideShareMode === 'coop_pool'
                  ? 'Confirm Co-op Share'
                  : 'Confirm Quick Match'
                : `Book ${activeQuote?.driver.name.split(' ')[0] ?? 'Driver'}`}
            </span>
            {displayBreakdown && !showWomenLowSupplyFallback && (
              <span className="tabular-nums tracking-tight">
                ·{' '}
                {isSplitActive && selfShareAmount != null
                  ? `Your share ${formatGBP(selfShareAmount)}`
                  : formatGBP(displayBreakdown.totalPaymentUnits)}
              </span>
            )}
          </button>
        </div>

        {/* Subtle Driver Detail Popover */}
        {detailDriver && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${detailDriver.name} profile details`}
            onClick={() => setDetailDriver(null)}
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-4 backdrop-blur-[2px] lg:absolute"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-800 dark:bg-[#141A22]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <PeerAvatar src={detailDriver.avatarUrl} name={detailDriver.name} />
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                      <span>{detailDriver.name}</span>
                      <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {detailDriver.completedTrips} trips · {detailDriver.yearsInCoop} yrs in{' '}
                      {alliance.name}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close driver profile"
                  onClick={() => setDetailDriver(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs dark:bg-[#1B222D]">
                <div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Vehicle</div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {detailDriver.vehicleColour} {detailDriver.vehicleModel}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Registration</div>
                  <div className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                    {detailDriver.registrationPlate}
                  </div>
                </div>
              </div>

              {detailDriver.verifiedEndorsements.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {detailDriver.verifiedEndorsements.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <span>Peer verification key</span>
                <span className="font-mono-tabular select-text text-slate-700 dark:text-slate-200">
                  {truncateKey(detailDriver.agentPubKey, 8, 6)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Mode 3: Default Rider Home Bottom Sheet
  return (
    <div className="relative flex max-h-[364px] flex-col rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(15,23,42,0.12)] select-none dark:bg-[#12161C] dark:shadow-[0_-8px_30px_rgba(0,0,0,0.45)]">
      <div className="px-5 pt-3 pb-2">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />

        {/* Tappable Pickup row (opens Plan Your Ride on Pickup field) + Adjust pin */}
        <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => onOpenPlanSheet({ type: 'pickup' })}
            aria-label={`Change pickup location, currently ${pickup.name}`}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1 text-left text-slate-700 transition-colors hover:text-slate-950 dark:text-slate-200 dark:hover:text-white"
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-600 ring-4 ring-emerald-500/20" />
            <span className="truncate font-semibold">Pickup: {pickup.name}</span>
          </button>
          <button
            type="button"
            onClick={onStartPickupPinAdjust}
            className="shrink-0 py-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            Adjust pin
          </button>
        </div>

        {/* Sleek "Where to?" trigger bar with integrated Schedule Ride pill */}
        <div className="relative flex h-12 items-center rounded-xl bg-slate-100 pr-1.5 pl-3.5 transition-colors dark:bg-[#1A2029]">
          <button
            type="button"
            onClick={() => onOpenPlanSheet({ type: 'dropoff' })}
            aria-label="Where to?"
            className="flex h-full min-w-0 flex-1 items-center gap-2.5 text-left text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <span className="truncate">Where to?</span>
          </button>

          <button
            type="button"
            onClick={onOpenScheduleSheet}
            aria-label="Schedule pickup time"
            className={`flex h-9 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold shadow-2xs transition-colors ${
              isReservedSchedule
                ? 'border-emerald-600/40 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-200/90 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#12161C] dark:text-slate-100 dark:hover:bg-[#1E2530]'
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{scheduleLabel}</span>
            <ChevronDown className="h-3 w-3 opacity-60" />
          </button>
        </div>

        {/* Upcoming Rides Pill/Row when reservations exist */}
        {reservationsCount > 0 && (
          <button
            type="button"
            onClick={onOpenUpcomingRides}
            className="mt-2.5 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-emerald-600/30 bg-emerald-50/70 px-3 py-2 text-left transition-colors hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-950/35 dark:hover:bg-emerald-950/55"
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              <CalendarClock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Upcoming Rides</span>
              <span className="rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                {reservationsCount}
              </span>
            </span>
            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              View
              <ChevronRight className="h-3.5 w-3.5" />
            </span>
          </button>
        )}
      </div>

      {/* Scrollable saved places & destinations */}
      <div className="sheet-scroll flex-1 overflow-y-auto px-5 pb-4">
        {/* Saved Places (Home / Work) */}
        <div className="mt-2 grid grid-cols-2 gap-2.5">
          {savedPlaces.map((place) => (
            <button
              key={place.id}
              type="button"
              onClick={() =>
                onSelectDropoff({
                  id: place.id,
                  allianceId: place.allianceId,
                  name: place.name,
                  address: place.address,
                  coords: place.coords,
                  category: 'saved',
                })
              }
              className="flex min-h-[56px] items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 text-left transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-[#171C24] dark:hover:bg-[#1E2530]"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-slate-700 shadow-xs dark:bg-[#232B38] dark:text-slate-200">
                {place.label === 'Home' ? (
                  <Home className="h-4 w-4" />
                ) : (
                  <Briefcase className="h-4 w-4" />
                )}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-slate-900 dark:text-white">
                  {place.label}
                </span>
                <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {place.name}
                </span>
              </span>
            </button>
          ))}
        </div>

        {/* Quick destinations in active city */}
        <div className="mt-3">
          <div className="mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            Popular in {alliance.city}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {searchResults
              .filter((loc) => loc.id !== pickup.id)
              .slice(0, 6)
              .map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => onSelectDropoff(loc)}
                  className="flex min-h-[54px] w-full items-center gap-3 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#181E27]"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-[#1C222D] dark:text-slate-300">
                    {loc.category === 'station' ? (
                      <Clock className="h-4 w-4" />
                    ) : (
                      <MapPin className="h-4 w-4" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {loc.name}
                    </span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                      {loc.address}
                    </span>
                  </span>
                </button>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
