import {hc, geo, isDriver, integrated, misconfigured, useBooking} from './services/useBooking';
import {closed, MarketJourney} from './components/MarketJourney';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Car,
  ChevronDown,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Moon,
  RefreshCw,
  Sun,
  Wallet,
  WifiOff,
} from 'lucide-react';
import {
  ActiveTrip,
  AppMode,
  CoPassengerPeer,
  DriverActiveJob,
  DriverEarnings,
  FareSplitState,
  IncomingRideRequest,
  LairIdentity,
  LatencyProfile,
  LocationOption,
  PeerDriver,
  PeerSyncHealth,
  RegionalAlliance,
  ReservedRide,
  RideScheduleConfig,
  RideShareMode,
  RiderProfileType,
  SavedPlace,
  UserPreferences,
  WalletSnapshot,
} from './services/holochainAdapter';
import { getProvider } from './services/provider';
import { parisAlliance, parisPlaces } from './services/parisDemo';
import { interpolatePointOnRoute, calculateFareSplit, FareBreakdown, GeoPoint } from './services/unytPricing';
import { RideshareMap } from './components/RideshareMap';
import { AllianceSwitcherModal } from './components/AllianceSwitcherModal';
import { RiderBookingSheet } from './components/RiderBookingSheet';
import { PlanFieldTarget, PlanRideSheet } from './components/PlanRideSheet';
import { ScheduleRideSheet } from './components/ScheduleRideSheet';
import { UpcomingRidesDrawer } from './components/UpcomingRidesDrawer';
import { SplitFareDrawer } from './components/SplitFareDrawer';
import { LiveTripSheet, TripPanel } from './components/LiveTripSheet';
import { VerifiedReceiptView } from './components/VerifiedReceiptView';
import { DriverDashboard } from './components/DriverDashboard';
import { WalletIdentityView } from './components/WalletIdentityView';
import { DesktopSimPanel } from './components/DesktopSimPanel';
import { FloatingSimPill, SimActionItem, SimToggleItem } from './components/FloatingSimPill';

type MobileTab = 'ride' | 'driver' | 'wallet';

function createDefaultSchedule(): RideScheduleConfig {
  return {
    preset: 'now',
    mode: 'pickup_at',
    scheduledIso: new Date().toISOString(),
    flexibleWindow: 'exact',
    repeatDays: [],
  };
}

export default function App() {
  if (misconfigured) return <main role="alert">Unknown {hc ? 'Holochain actor' : 'booking actor'}. Choose a configured session.</main>;
  return <Marketplace />;
}

function Marketplace() {
  const { adapter, mode, routing, discovery, pricing, wallet: walletPort } = getProvider();

  // Theme & desktop panel state
  const [darkMode, setDarkMode] = useState(false);
  const [panelCollapsed, setPanelCollapsed] = useState(false);

  // Navigation & mode state
  const [activeTab, setActiveTab] = useState<MobileTab>(isDriver ? 'driver' : 'ride');
  const [allianceModalOpen, setAllianceModalOpen] = useState(false);
  const [recenterTrigger, setRecenterTrigger] = useState(0);

  // Plan Your Ride, Schedule Ride & Upcoming Rides drawer state
  const [planSheetOpen, setPlanSheetOpen] = useState(false);
  const [planSheetInitialField, setPlanSheetInitialField] = useState<PlanFieldTarget>({
    type: 'dropoff',
  });
  const [scheduleConfig, setScheduleConfig] = useState<RideScheduleConfig>(createDefaultSchedule);
  const [scheduleSheetOpen, setScheduleSheetOpen] = useState(false);
  const [upcomingDrawerOpen, setUpcomingDrawerOpen] = useState(false);
  const [reservations, setReservations] = useState<ReservedRide[]>([]);
  const [editingReservationId, setEditingReservationId] = useState<string | null>(null);

  // Core adapter state
  const [alliances, setAlliances] = useState<RegionalAlliance[]>([]);
  const [activeAlliance, setActiveAlliance] = useState<RegionalAlliance | null>(null);
  const [drivers, setDrivers] = useState<PeerDriver[]>([]);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>([]);
  const [pickup, setPickup] = useState<LocationOption | null>(null);
  const [stops, setStops] = useState<LocationOption[]>([]);
  const booking = useBooking(pickup?.id);
  const [dropoff, setDropoff] = useState<LocationOption | null>(null);
  const [searchResults, setSearchResults] = useState<LocationOption[]>([]);
  const [pinTarget, setPinTarget] = useState<PlanFieldTarget | null>(null);
  const [pinPreviewLocation, setPinPreviewLocation] = useState<LocationOption | null>(null);

  // Quoting & selection state
  const [matchingMode, setMatchingMode] = useState<'quick_match' | 'choose_driver'>('quick_match');
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [applyVouchers, setApplyVouchers] = useState(false);
  const [rideShareMode, setRideShareMode] = useState<RideShareMode>('private');
  const [poolSeats, setPoolSeats] = useState<1 | 2>(1);
  const [preferWomanDriver, setPreferWomanDriver] = useState(false);
  const [extendedWomenWaitChosen, setExtendedWomenWaitChosen] = useState(false);
  const [splitDrawerOpen, setSplitDrawerOpen] = useState(false);
  const [recentPeers, setRecentPeers] = useState<CoPassengerPeer[]>([]);
  const [fareSplitDraft, setFareSplitDraft] = useState<FareSplitState>(() => ({
    enabled: false,
    mode: 'equal',
    inviteToken: `SPLIT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    participants: [
      {
        id: 'self',
        name: 'Oliver Bennett',
        agentPubKey: 'uhCAk8vN3rP9mQ2wX5yZ7bC1dE4fG6hJ8kL0mN3pQ5rS7tU9',
        isSelf: true,
        exitLegIndex: 0,
        customPercent: 100,
        customAmount: 0,
        status: 'accepted',
      },
    ],
  }));
  const [userPreferences, setUserPreferences] = useState<UserPreferences>({
    riderProfile: 'standard',
    alwaysPreferWomenDrivers: false,
    driverWomenRiderPreference: false,
    simulateNoWomenDriversNearby: false,
  });
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteData, setQuoteData] = useState<{
    distanceKm: number;
    durationMin: number;
    routePolyline: GeoPoint[];
    legEndProgress: number[];
    legDistancesKm: number[];
    breakdown: FareBreakdown;
    driverQuotes: Array<{ driver: PeerDriver; breakdown: FareBreakdown }>;
    womenDriversAvailableNearby: boolean;
    extendedWomanDriverEtaMin: number;
  } | null>(null);

  // Active rider trip
  const [activeTrip, setActiveTrip] = useState<ActiveTrip | null>(null);

  // Driver mode state
  const [driverOnline, setDriverOnline] = useState(false);
  const [togglingOnline, setTogglingOnline] = useState(false);
  const [driverEarnings, setDriverEarnings] = useState<DriverEarnings | null>(null);
  const [incomingRequest, setIncomingRequest] = useState<IncomingRideRequest | null>(null);
  const [driverActiveJob, setDriverActiveJob] = useState<DriverActiveJob | null>(null);

  // Wallet, Lair Identity & Zero-Arc Sync Health
  const [wallet, setWallet] = useState<WalletSnapshot | null>(null);
  const [walletLoading, setWalletLoading] = useState(false);
  const [identity, setIdentity] = useState<LairIdentity | null>(null);
  const [latencyProfile, setLatencyProfile] = useState<LatencyProfile>('normal');
  const [syncHealth, setSyncHealth] = useState<PeerSyncHealth>({
    nodeMode: 'Zero-Arc Mobile Client',
    status: 'synced',
    connectedPeers: 14,
    gossipLatencyMs: 220,
    lastCheckpointIso: new Date().toISOString(),
    queuedActionsCount: 0,
    dnaHash: '',
  });
  const [switchingAlliance, setSwitchingAlliance] = useState(false);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  // Initial hydration from Holochain adapter
  const loadAllianceData = useCallback(
    async (alliance: RegionalAlliance) => {
      const [places, defPickup, locations, nearby, idInfo] = await Promise.all([
        adapter.getSavedPlaces(alliance.id),
        routing.getDefaultPickup(alliance.id),
        routing.searchLocations(alliance.id, ''),
        discovery.getNearbyDrivers(alliance.id),
        adapter.getIdentity(),
      ]);
      setSavedPlaces(places);
      setPickup(defPickup);
      setSearchResults(locations);
      setDrivers(nearby);
      setIdentity(idInfo);
    },
    [adapter]
  );

  useEffect(() => {
    let mounted = true;

    (async () => {
      setWalletLoading(true);
      const [all, current, health, earnings, walletSnap, currentTrip, upcoming, prefs, peers] =
        await Promise.all([
          adapter.getRegionalAlliances(),
          adapter.getActiveAlliance(),
          adapter.getSyncHealth(),
          adapter.getDriverEarnings(),
          walletPort.getWalletSnapshot(),
          adapter.getActiveTrip(),
          adapter.getUpcomingReservations(),
          adapter.getUserPreferences(),
          adapter.getRecentCoopPeers(),
        ]);

      if (!mounted) return;
      setAlliances(all);
      const region = integrated ? all.find(a => a.id === 'lancaster-coop')! : current;
      setActiveAlliance(region);
      setSyncHealth(health);
      setDriverEarnings(earnings);
      setWallet(walletSnap);
      if (!integrated) setActiveTrip(currentTrip);
      setReservations(upcoming);
      setUserPreferences(prefs);
      setRecentPeers(peers);
      if (prefs.riderProfile === 'verified_woman' && prefs.alwaysPreferWomenDrivers) {
        setPreferWomanDriver(true);
      }
      setDriverOnline(adapter.getDriverOnlineStatus());
      setIncomingRequest(adapter.getIncomingRideRequest());
      setDriverActiveJob(adapter.getDriverActiveJob());
      setWalletLoading(false);

      await loadAllianceData(region);
    })();

    const unsubscribe = adapter.subscribe((event) => {
      switch (event.type) {
        case 'drivers_updated':
          setDrivers(event.drivers);
          break;
        case 'trip_updated':
          if (!integrated) setActiveTrip(event.trip);
          break;
        case 'reservations_updated':
          setReservations(event.reservations);
          break;
        case 'wallet_updated':
          setWallet(event.wallet);
          break;
        case 'sync_updated':
          setSyncHealth(event.health);
          break;
        case 'preferences_updated':
          setUserPreferences(event.preferences);
          if (event.preferences.riderProfile === 'standard') {
            setPreferWomanDriver(false);
            setExtendedWomenWaitChosen(false);
          } else if (event.preferences.alwaysPreferWomenDrivers) {
            setPreferWomanDriver(true);
          }
          break;
        case 'identity_updated':
          setIdentity(event.identity);
          break;
        case 'driver_request_received':
          setIncomingRequest(event.request);
          break;
        case 'driver_job_updated':
          setDriverActiveJob(event.job);
          break;
        case 'driver_earnings_updated':
          setDriverEarnings(event.earnings);
          break;
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [adapter, loadAllianceData]);

  // Keep "You" participant synced with active Lair identity
  useEffect(() => {
    if (!identity) return;
    setFareSplitDraft((prev) => ({
      ...prev,
      participants: prev.participants.map((p) =>
        p.isSelf
          ? {
              ...p,
              name: identity.displayName,
              avatarUrl: identity.avatarUrl,
              agentPubKey: identity.agentPubKey,
            }
          : p
      ),
    }));
  }, [identity]);

  const effectiveFlexibleWindow =
    scheduleConfig.preset === 'now' ? 'exact' : scheduleConfig.flexibleWindow;

  // Recalculate Smart Agreement quote when route, vouchers, Co-op Pool, women pref, or low-supply sim change
  useEffect(() => {
    if (!pickup || !dropoff || !activeAlliance) {
      setQuoteData(null);
      return;
    }
    let cancelled = false;
    setQuoteLoading(true);
    pricing
      .quoteTrip(pickup, dropoff, {
        stops,
        applyVouchers,
        driverId: selectedDriverId ?? undefined,
        flexibleWindow: effectiveFlexibleWindow,
        rideShareMode,
        poolSeats,
        preferWomanDriver,
      })
      .then((res) => {
        if (cancelled) return;
        setQuoteData(res);
        if (!selectedDriverId && res.driverQuotes.length > 0) {
          setSelectedDriverId(res.driverQuotes[0].driver.id);
        }
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    adapter,
    pickup,
    stops,
    dropoff,
    applyVouchers,
    effectiveFlexibleWindow,
    activeAlliance,
    rideShareMode,
    poolSeats,
    preferWomanDriver,
    userPreferences.simulateNoWomenDriversNearby,
  ]);

  const handleSwitchAlliance = async (allianceId: string) => {
    if (activeAlliance?.id === allianceId) return;
    setSwitchingAlliance(true);
    try {
      const next = await adapter.switchRegionalAlliance(allianceId);
      setActiveAlliance(next);
      setStops([]);
      setDropoff(null);
      setQuoteData(null);
      setSelectedDriverId(null);
      setPlanSheetOpen(false);
      setPinTarget(null);
      setPinPreviewLocation(null);
      setEditingReservationId(null);
      await loadAllianceData(next);
    } finally {
      setSwitchingAlliance(false);
    }
  };

  const handleModeChange = (mode: AppMode) => {
    setActiveTab(mode === 'driver' ? 'driver' : 'ride');
  };

  const handleLatencyChange = (profile: LatencyProfile) => {
    setLatencyProfile(profile);
    adapter.setLatencyProfile(profile);
  };

  // Start centre-locked map pin selection for Pickup, Stop N, or Drop-off
  const handleStartPinTarget = useCallback(
    (target: PlanFieldTarget) => {
      setPinTarget(target);
      if (target.type === 'pickup') {
        setPinPreviewLocation(pickup);
      } else if (target.type === 'stop') {
        setPinPreviewLocation(stops[target.index] ?? pickup);
      } else {
        setPinPreviewLocation(dropoff ?? pickup);
      }
    },
    [pickup, stops, dropoff]
  );

  // Reverse-geocode centre-locked map pin to realistic UK street + postcode
  const handlePinAdjusted = useCallback(
    (coords: GeoPoint) => {
      if (!activeAlliance || !pinTarget) return;
      const resolved = routing.reverseGeocode(activeAlliance.id, coords);
      setPinPreviewLocation(resolved);

      if (pinTarget.type === 'pickup') {
        setPickup(resolved);
      } else if (pinTarget.type === 'dropoff') {
        setDropoff(resolved);
      } else {
        setStops((prev) => {
          const next = [...prev];
          if (pinTarget.index < next.length) {
            next[pinTarget.index] = resolved;
          } else {
            next.push(resolved);
          }
          return next.slice(0, 3);
        });
      }
    },
    [adapter, activeAlliance, pinTarget]
  );

  const handleConfirmPinTarget = useCallback(() => {
    if (pinTarget && pinPreviewLocation) {
      if (pinTarget.type === 'pickup') {
        setPickup(pinPreviewLocation);
      } else if (pinTarget.type === 'dropoff') {
        setDropoff(pinPreviewLocation);
      } else {
        setStops((prev) => {
          const next = [...prev];
          if (pinTarget.index < next.length) {
            next[pinTarget.index] = pinPreviewLocation;
          } else {
            next.push(pinPreviewLocation);
          }
          return next.slice(0, 3);
        });
      }
    }
    const wasStopWithoutDropoff = pinTarget?.type === 'stop' && !dropoff;
    setPinTarget(null);
    setPinPreviewLocation(null);
    if (wasStopWithoutDropoff) {
      setPlanSheetInitialField({ type: 'dropoff' });
      setPlanSheetOpen(true);
    }
  }, [pinTarget, pinPreviewLocation, dropoff]);

  const handleSearchAllianceLocations = useCallback(
    (query: string) => {
      if (!activeAlliance) return Promise.resolve([]);
      return routing.searchLocations(activeAlliance.id, query);
    },
    [adapter, activeAlliance]
  );

  const handleUseCurrentLocation = useCallback(async () => {
    if (!activeAlliance) {
      return pickup!;
    }
    const def = await routing.getDefaultPickup(activeAlliance.id);
    setPickup(def);
    return def;
  }, [adapter, activeAlliance, pickup]);

  const handleSwapLocations = useCallback(() => {
    if (!pickup || !dropoff) return;
    const prevPickup = pickup;
    const prevDropoff = dropoff;
    setPickup(prevDropoff);
    setDropoff(prevPickup);
    if (stops.length > 1) {
      setStops((prev) => [...prev].reverse());
    }
  }, [pickup, dropoff, stops.length]);

  const handleOpenPlanSheet = (field: PlanFieldTarget) => {
    setPlanSheetInitialField(field);
    setPlanSheetOpen(true);
  };

  const handleUpdatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const updated = await adapter.updateUserPreferences(patch);
      setUserPreferences(updated);
      if (patch.riderProfile === 'standard') {
        setPreferWomanDriver(false);
        setExtendedWomenWaitChosen(false);
      } else if (patch.alwaysPreferWomenDrivers === true) {
        setPreferWomanDriver(true);
      }
      if (patch.simulateNoWomenDriversNearby === false) {
        setExtendedWomenWaitChosen(false);
      }
    },
    [adapter]
  );

  const handleConfirmRide = async () => {
    if (!pickup || !dropoff) return;
    if (adapter.getLatencyProfile() === 'offline' || activeTrip) return;
    await adapter.requestRide({
      pickup,
      stops,
      dropoff,
      matchingMode,
      preferredDriverId: matchingMode === 'choose_driver' ? selectedDriverId ?? undefined : undefined,
      applyVouchers,
      rideShareMode,
      poolSeats,
      fareSplit: fareSplitDraft.enabled ? fareSplitDraft : null,
      preferWomanDriver,
      allowExtendedWomenWait: extendedWomenWaitChosen,
    });
  };

  const handleConfirmReserve = async () => {
    if (!pickup || !dropoff) return;
    await adapter.reserveRide({
      pickup,
      stops,
      dropoff,
      schedule: scheduleConfig,
      matchingMode,
      preferredDriverId: matchingMode === 'choose_driver' ? selectedDriverId ?? undefined : undefined,
      applyVouchers,
      rideShareMode,
      poolSeats,
      preferWomanDriver,
      existingReservationId: editingReservationId ?? undefined,
    });
    setEditingReservationId(null);
    setDropoff(null);
    setStops([]);
    setQuoteData(null);
    setScheduleConfig(createDefaultSchedule());
    setUpcomingDrawerOpen(true);
  };

  const handleModifyReservation = async (res: ReservedRide) => {
    if (activeAlliance && res.allianceId !== activeAlliance.id) {
      const next = await adapter.switchRegionalAlliance(res.allianceId);
      setActiveAlliance(next);
      await loadAllianceData(next);
    }
    setPickup(res.pickup);
    setStops(res.stops);
    setDropoff(res.dropoff);
    setScheduleConfig(res.schedule);
    setSelectedDriverId(res.preMatchedDriver.id);
    setEditingReservationId(res.id);
    setUpcomingDrawerOpen(false);
  };

  const handleCancelReservation = async (reservationId: string) => {
    await adapter.cancelReservation(reservationId);
    if (editingReservationId === reservationId) {
      setEditingReservationId(null);
    }
  };

  const handleToggleDriverOnline = async (next: boolean) => {
    setTogglingOnline(true);
    try {
      const state = await adapter.setDriverOnline(next);
      setDriverOnline(state);
    } finally {
      setTogglingOnline(false);
    }
  };

  const handleSubmitReceiptFeedback = async (
    receiptId: string,
    rating: number,
    tipAmount: number,
    endorsements: string[]
  ) => {
    await adapter.submitRatingAndTip(receiptId, rating, tipAmount, endorsements);
  };

  const handleFinishReceipt = () => {
    adapter.clearCompletedTrip();
    setStops([]);
    setDropoff(null);
    setQuoteData(null);
    setPlanSheetOpen(false);
    setExtendedWomenWaitChosen(false);
    setFareSplitDraft((prev) => ({
      ...prev,
      enabled: false,
      mode: 'equal',
      participants: prev.participants.filter((p) => p.isSelf),
    }));
  };

  // Compute current user's split share for booking sheet display
  const bookingSelfShareAmount = useMemo(() => {
    if (!fareSplitDraft.enabled || fareSplitDraft.participants.length <= 1 || !quoteData) {
      return null;
    }
    const calc = calculateFareSplit(
      quoteData.breakdown.totalPaymentUnits,
      fareSplitDraft.participants,
      fareSplitDraft.mode,
      quoteData.legDistancesKm
    );
    return calc.isValid ? calc.selfShareAmount : null;
  }, [fareSplitDraft, quoteData]);

  const activeSplitState = activeTrip?.fareSplit ?? fareSplitDraft;
  const activeSplitTotal =
    activeTrip?.quotedBreakdown.totalPaymentUnits ?? quoteData?.breakdown.totalPaymentUnits ?? 0;
  const activeSplitStops = activeTrip?.stops ?? stops;
  const activeSplitDropoff = activeTrip?.dropoff ?? dropoff;
  const activeSplitLegDistances = activeTrip?.legDistancesKm ?? quoteData?.legDistancesKm ?? [];

  const handleApplySplitFare = async (nextSplit: FareSplitState) => {
    if (activeTrip) {
      await adapter.updateActiveTripFareSplit(nextSplit);
    }
    setFareSplitDraft(nextSplit);
  };

  const handleSimulateAcceptPendingSplits = async () => {
    if (activeTrip?.fareSplit) {
      await adapter.simulateAcceptAllPendingSplits();
    }
    setFareSplitDraft((prev) => ({
      ...prev,
      participants: prev.participants.map((p) => ({ ...p, status: 'accepted' })),
    }));
  };

  // The local Market chooses the demo city. Follow it, even if the default city loads later.
  const paris = integrated && booking.snapshot?.city === 'paris';
  useEffect(() => {
    if (!searchResults.length || paris === (searchResults === parisPlaces)) return;
    setDropoff(null);
    if (paris) {
      setActiveAlliance(parisAlliance);
      setPickup(parisPlaces[0]);
      setSearchResults(parisPlaces);
    } else {
      const region = alliances.find(a => a.id === 'lancaster-coop')!;
      setActiveAlliance(region);
      loadAllianceData(region);
    }
  }, [paris, searchResults, alliances, loadAllianceData]);

  const live = booking.snapshot?.trips.find(t => !closed(t));
  useEffect(() => {
    if (!live || isDriver || !searchResults.length) return;
    setPickup(searchResults.find(p => p.id === live.route[0])!);
    setDropoff(searchResults.find(p => p.id === live.route[1])!);
  }, [live, searchResults]);
  const journey = integrated ? <MarketJourney booking={booking} places={searchResults.slice(0, 4)}
    pickup={pickup} dropoff={dropoff} select={(i, place) => i ? setDropoff(place) : setPickup(place)} /> : undefined;

  const onRoute = live && ['InProgress', 'Halfway', 'Reported'].includes(live.phase);
  const marker = onRoute && quoteData?.routePolyline.length
    ? interpolatePointOnRoute(quoteData.routePolyline, live.phase === 'Reported' ? 1 : live.phase === 'Halfway' ? 0.5 : 0)
    : live && ['DriverArrived', 'PickupVerified'].includes(live.phase) ? pickup?.coords : null;
  const appMode: AppMode = activeTab === 'driver' ? 'driver' : 'rider';
  const showReceiptScreen =
    activeTab === 'ride' && activeTrip?.phase === 'arrived_settled' && Boolean(activeTrip.receipt);

  const mapBottomPadding = useMemo(() => {
    if (activeTrip) {
      if (activeTrip.phase === 'searching') return 235;
      if (activeTrip.phase === 'in_progress' && activeTrip.stopState === 'waiting_at_stop') {
        return 410;
      }
      return 335;
    }
    if (pinTarget) return 215;
    if (dropoff) return 485;
    return reservations.length > 0 ? 372 : 345;
  }, [activeTrip, pinTarget, dropoff, reservations.length]);

  const activeRouteDistanceKm =
    activeTrip?.quotedBreakdown.distanceKm ?? quoteData?.distanceKm ?? null;
  const activeRouteDurationMin =
    activeTrip?.quotedBreakdown.durationMin ?? quoteData?.durationMin ?? null;

  const pinModeLabel = pinTarget
    ? pinTarget.type === 'pickup'
      ? 'Pickup'
      : pinTarget.type === 'stop'
      ? `Stop ${pinTarget.index + 1}`
      : 'Drop-off'
    : 'Pickup';

  const hasPendingSplitPeers = useMemo(() => {
    const list = activeTrip?.fareSplit?.participants ?? fareSplitDraft.participants;
    return list.some((p) => !p.isSelf && p.status === 'pending');
  }, [activeTrip?.fareSplit?.participants, fareSplitDraft.participants]);

  // Contextual simulation actions separated cleanly into the collapsible FloatingSimPill
  const simActions = useMemo<SimActionItem[]>(() => {
    const items: SimActionItem[] = [];
    if (hasPendingSplitPeers && activeTab === 'ride') {
      items.push({
        id: 'accept-splits',
        label: 'Accept all peer splits',
        description: 'Co-passengers approve & sign split shares',
        onTrigger: () => {
          handleSimulateAcceptPendingSplits();
        },
      });
    }
    if (activeTab === 'ride' && activeTrip && activeTrip.phase !== 'arrived_settled') {
      if (activeTrip.phase === 'searching') {
        items.push({
          id: 'match-now',
          label: 'Match now',
          description: 'Assign nearest verified peer driver',
          onTrigger: () => {
            adapter.advanceTripPhaseForDemo();
          },
        });
      } else if (activeTrip.phase === 'driver_en_route') {
        items.push({
          id: 'start-trip',
          label: 'Start trip',
          description: 'Verify PIN and begin live meter',
          onTrigger: () => {
            adapter.advanceTripPhaseForDemo();
          },
        });
      } else if (activeTrip.phase === 'in_progress') {
        const hasPendingStop =
          activeTrip.stops.length > 0 && activeTrip.currentLegIndex < activeTrip.stops.length;
        if (hasPendingStop && activeTrip.stopState === 'en_route') {
          items.push({
            id: 'arrive-stop',
            label: `Arrive at Stop ${activeTrip.currentLegIndex + 1}`,
            description: `Start 03:00 wait timer at ${activeTrip.stops[activeTrip.currentLegIndex].name}`,
            onTrigger: () => {
              adapter.advanceTripPhaseForDemo();
            },
          });
        } else if (hasPendingStop && activeTrip.stopState === 'waiting_at_stop') {
          items.push({
            id: 'continue-stop',
            label: `Continue from Stop ${activeTrip.currentLegIndex + 1}`,
            description: 'Resume next leg of multi-stop journey',
            onTrigger: () => {
              adapter.continueFromStop();
            },
          });
        } else {
          items.push({
            id: 'arrive-settle',
            label: 'Arrive & settle',
            description: 'Complete route and issue RAVE',
            onTrigger: () => {
              adapter.advanceTripPhaseForDemo();
            },
          });
        }
      }
    } else if (activeTab === 'driver' && driverOnline && !incomingRequest && !driverActiveJob) {
      items.push({
        id: 'simulate-request',
        label: 'Simulate request',
        description: `Send incoming rider ping in ${activeAlliance?.city ?? 'city'}`,
        onTrigger: () => {
          adapter.triggerSimulatedIncomingRequest();
        },
      });
    }
    return items;
  }, [
    hasPendingSplitPeers,
    activeTab,
    activeTrip,
    driverOnline,
    incomingRequest,
    driverActiveJob,
    activeAlliance?.city,
    adapter,
  ]);

  const simToggles = useMemo<SimToggleItem[]>(() => {
    if (activeTab !== 'ride' || userPreferences.riderProfile !== 'verified_woman') {
      return [];
    }
    return [
      {
        id: 'no-women-nearby',
        label: 'Simulate no women drivers nearby',
        checked: userPreferences.simulateNoWomenDriversNearby,
        onToggle: (next) => {
          handleUpdatePreferences({ simulateNoWomenDriversNearby: next });
        },
      },
    ];
  }, [
    activeTab,
    userPreferences.riderProfile,
    userPreferences.simulateNoWomenDriversNearby,
    handleUpdatePreferences,
  ]);

  return (
    <div className="min-h-dvh w-full bg-slate-100 text-slate-900 transition-colors dark:bg-[#07090C] dark:text-slate-100 lg:flex lg:items-center lg:justify-center lg:gap-8 lg:px-8 lg:py-6">
      {/* Main Responsive Mobile Viewport (edge-to-edge on mobile, centred 390x844 phone frame on desktop) */}
      <main
        aria-label="Huber mobile application"
        className="relative flex h-dvh w-full flex-col overflow-hidden bg-white dark:bg-[#0B0E11] lg:h-[844px] lg:w-[390px] lg:shrink-0 lg:rounded-[40px] lg:border-[7px] lg:border-slate-900 lg:shadow-[0_24px_70px_rgba(15,23,42,0.22)] dark:lg:border-[#1E242E] dark:lg:shadow-[0_28px_80px_rgba(0,0,0,0.65)]"
      >
        <div className="shrink-0 bg-slate-900 py-1 text-center text-[11px] font-semibold text-white">
          {hc ? 'Holochain development · Synthetic trips · No payment' : integrated ? 'Local Rust booking · Wallet & maps simulated' : mode === 'simulation' && 'Simulation · Demo identities and trips · No real payments'}
        </div>
        {/* Resilient Zero-Arc Offline / Reconnecting Banner (never blocks UI) */}
        {!integrated && syncHealth.status === 'reconnecting' && (
          <div
            role="status"
            className="z-40 flex items-center justify-between gap-2 bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 select-none"
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              Offline · New bookings unavailable
            </span>
            <button
              type="button"
              onClick={() => {
                handleLatencyChange('normal');
                adapter.triggerManualPeerSync();
              }}
              className="shrink-0 rounded-md bg-slate-950/15 px-2 py-0.5 text-[11px] font-bold hover:bg-slate-950/25"
            >
              Reconnect
            </button>
          </div>
        )}

        {/* Primary Screen Area */}
        <div className="relative flex-1 overflow-hidden">
          {/* Persistent MapLibre GL Vector Map layer (stays mounted across tab switches to avoid WebGL/worker teardown races) */}
          <div
            aria-hidden={!(activeTab === 'ride' && !(showReceiptScreen && activeTrip && activeTrip.receipt))}
            className={
              activeTab === 'ride' && !(showReceiptScreen && activeTrip && activeTrip.receipt)
                ? 'absolute inset-0 z-0'
                : 'pointer-events-none invisible absolute inset-0 z-0'
            }
          >
            {activeAlliance && pickup && (
              <RideshareMap
                alliance={activeAlliance}
                darkMode={darkMode}
                drivers={integrated ? (live ? [] : booking.candidates.map(c => ({
                  id: String(c.driver), heading: 0, position: {lat: c.lat, lng: c.lng},
                }))) : drivers}
                pickupCoords={activeTrip?.pickup.coords ?? pickup.coords}
                pickupLabel={activeTrip?.pickup.name ?? pickup.name}
                stops={activeTrip?.stops ?? stops}
                dropoffCoords={activeTrip?.dropoff.coords ?? dropoff?.coords ?? null}
                dropoffLabel={activeTrip?.dropoff.name ?? dropoff?.name ?? null}
                routePolyline={
                  activeTrip?.routePolyline ?? quoteData?.routePolyline ?? []
                }
                routeDistanceKm={activeRouteDistanceKm}
                routeDurationMin={activeRouteDurationMin}
                approachPolyline={
                  activeTrip?.phase === 'driver_en_route'
                    ? activeTrip.driverApproachPolyline
                    : []
                }
                activeDriverPosition={
                  activeTrip && activeTrip.phase !== 'searching'
                    ? activeTrip.driverPosition
                    : marker
                }
                activeDriverHeading={activeTrip?.driverHeading ?? 0}
                selectedDriverId={
                  geo && booking.choice ? String(booking.choice.driver) : matchingMode === 'choose_driver' ? selectedDriverId : null
                }
                tripPhase={onRoute ? 'in_progress' : activeTrip?.phase ?? 'idle'}
                adjustingPickup={Boolean(pinTarget)}
                pinModeLabel={pinModeLabel}
                pinPreviewLabel={pinPreviewLocation?.name ?? pickup.name}
                pinTargetCoords={pinPreviewLocation?.coords ?? pickup.coords}
                bottomPadding={live ? 305 : mapBottomPadding}
                recenterTrigger={recenterTrigger}
                isVisible={
                  activeTab === 'ride' && !(showReceiptScreen && activeTrip && activeTrip.receipt)
                }
                onPickupAdjusted={handlePinAdjusted}
                onSelectDriver={(id) => {
                  if (geo) return booking.choose(Number(id));
                  setSelectedDriverId(id);
                  if (dropoff) setMatchingMode('choose_driver');
                }}
              />
            )}
          </div>

          {/* TAB 1: RIDER EXPERIENCE */}
          {activeTab === 'ride' && (
            <>
              {showReceiptScreen && activeTrip && activeTrip.receipt ? (
                <div className="relative z-10 h-full bg-white dark:bg-[#0B0E11]">
                  <VerifiedReceiptView
                    trip={activeTrip}
                    receipt={activeTrip.receipt}
                    onSubmitFeedback={handleSubmitReceiptFeedback}
                    onDone={handleFinishReceipt}
                  />
                </div>
              ) : (
                <div className="pointer-events-none relative z-10 flex h-full flex-col">

                  {/* Subtle top gradient scrim for effortless legibility behind floating controls */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 z-10 h-24 bg-gradient-to-b from-white/85 via-white/40 to-transparent dark:from-[#0B0E11]/90 dark:via-[#0B0E11]/45 dark:to-transparent"
                  />

                  {/* Floating Top Bar: Regional Alliance Switcher + Mobile Theme Toggle */}
                  <div className="pointer-events-none relative z-20 flex items-center justify-between gap-2 px-4 pt-3.5 select-none">
                    {activeAlliance && (
                      <button
                        type="button"
                        disabled={integrated}
                        onClick={() => setAllianceModalOpen(true)}
                        aria-label="Switch Regional Rideshare Alliance"
                        className="pointer-events-auto flex h-11 max-w-[82%] items-center gap-2 rounded-full border border-slate-200/80 bg-white/95 px-3.5 text-left shadow-md backdrop-blur-md transition-colors hover:bg-white dark:border-slate-700/80 dark:bg-[#12161C]/95 dark:hover:bg-[#181E27]"
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {switchingAlliance ? 'Switching alliance…' : activeAlliance.shortLabel}
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setDarkMode((d) => !d)}
                      aria-label="Toggle dark mode"
                      className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200/80 bg-white/95 text-slate-700 shadow-md backdrop-blur-md hover:bg-white dark:border-slate-700/80 dark:bg-[#12161C]/95 dark:text-slate-200"
                    >
                      {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                    </button>
                  </div>

                  {/* Collapsible Floating Demo Simulation Pill (Rider Profile, Low-Supply, Splits & Trip shortcuts) */}
                  <div className="pointer-events-auto">
                    {!integrated && <FloatingSimPill
                      actions={simActions}
                      toggles={simToggles}
                      riderProfile={userPreferences.riderProfile}
                      onRiderProfileChange={(profile: RiderProfileType) => {
                        handleUpdatePreferences({ riderProfile: profile });
                      }}
                      topOffsetClass="top-16"
                    />}
                  </div>

                  {/* Subtle peer syncing indicator (only during high-latency fetches) */}
                  {syncHealth.status === 'syncing' && (
                    <div className="pointer-events-none relative z-20 mt-2 flex justify-center select-none">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/85 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm dark:bg-white/90 dark:text-slate-950">
                        <RefreshCw className="h-3 w-3 animate-spin" />
                        Fetching peer updates…
                      </span>
                    </div>
                  )}

                  {/* Bottom Sheet anchored flush above bottom navigation + Floating GPS Re-centre button */}
                  <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-20">
                    <button
                      type="button"
                      onClick={() => setRecenterTrigger((n) => n + 1)}
                      aria-label="Re-centre map on pickup location"
                      className="absolute -top-14 right-4 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-slate-200/90 bg-white text-slate-800 shadow-[0_6px_18px_rgba(15,23,42,0.16)] transition-transform select-none hover:bg-slate-50 active:scale-95 dark:border-slate-700/80 dark:bg-[#161B22] dark:text-slate-100 dark:shadow-[0_6px_20px_rgba(0,0,0,0.5)] dark:hover:bg-[#1E2530]"
                    >
                      <LocateFixed className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    </button>
                    {live ? (
                      <TripPanel>
                        <div className="sheet-scroll max-h-[52dvh] overflow-y-auto">{journey}</div>
                      </TripPanel>
                    ) : activeTrip ? (
                      <LiveTripSheet
                        trip={activeTrip}
                        onSendMessage={(text) => adapter.sendTripMessage(text)}
                        onContinueFromStop={() => {
                          adapter.continueFromStop();
                        }}
                        onOpenSplitFare={() => setSplitDrawerOpen(true)}
                        onCancelTrip={() => adapter.cancelActiveTrip()}
                      />
                    ) : (
                      activeAlliance &&
                      pickup && (
                        <RiderBookingSheet
                          journey={journey}
                          offline={latencyProfile === 'offline'}
                          alliance={activeAlliance}
                          pickup={pickup}
                          stops={stops}
                          dropoff={dropoff}
                          savedPlaces={savedPlaces}
                          searchResults={searchResults}
                          pinTarget={pinTarget}
                          pinPreviewLocation={pinPreviewLocation}
                          scheduleConfig={scheduleConfig}
                          reservationsCount={reservations.length}
                          editingReservationId={editingReservationId}
                          quoteLoading={quoteLoading}
                          quoteData={quoteData}
                          matchingMode={matchingMode}
                          selectedDriverId={selectedDriverId}
                          applyVouchers={applyVouchers}
                          wallet={wallet}
                          rideShareMode={rideShareMode}
                          poolSeats={poolSeats}
                          fareSplit={fareSplitDraft}
                          selfShareAmount={bookingSelfShareAmount}
                          riderProfile={userPreferences.riderProfile}
                          preferWomanDriver={preferWomanDriver}
                          extendedWomenWaitChosen={extendedWomenWaitChosen}
                          onRideShareModeChange={setRideShareMode}
                          onPoolSeatsChange={setPoolSeats}
                          onOpenSplitFare={() => setSplitDrawerOpen(true)}
                          onTogglePreferWomanDriver={(next) => {
                            setPreferWomanDriver(next);
                            if (!next) setExtendedWomenWaitChosen(false);
                          }}
                          onChooseExtendedWomenWait={() => setExtendedWomenWaitChosen(true)}
                          onReserveWomanDriverLater={() => setScheduleSheetOpen(true)}
                          onMatchAnyDriver={() => {
                            setPreferWomanDriver(false);
                            setExtendedWomenWaitChosen(false);
                          }}
                          onOpenPlanSheet={handleOpenPlanSheet}
                          onOpenScheduleSheet={() => setScheduleSheetOpen(true)}
                          onOpenUpcomingRides={() => setUpcomingDrawerOpen(true)}
                          onSelectDropoff={(loc) => setDropoff(loc)}
                          onClearDropoff={() => {
                            setDropoff(null);
                            setStops([]);
                            setQuoteData(null);
                            setEditingReservationId(null);
                            setExtendedWomenWaitChosen(false);
                          }}
                          onStartPickupPinAdjust={() => handleStartPinTarget({ type: 'pickup' })}
                          onConfirmPinTarget={handleConfirmPinTarget}
                          onMatchingModeChange={setMatchingMode}
                          onSelectDriver={setSelectedDriverId}
                          onToggleVouchers={() => setApplyVouchers((v) => !v)}
                          onConfirmRide={handleConfirmRide}
                          onConfirmReserve={handleConfirmReserve}
                        />
                      )
                    )}
                  </div>

                  {/* Full-height Multi-Stop "Plan Your Ride" Search Sheet */}
                  <div className="pointer-events-auto">
                    {activeAlliance && pickup && (
                      <PlanRideSheet
                        open={planSheetOpen}
                        initialField={planSheetInitialField}
                        alliance={activeAlliance}
                        pickup={pickup}
                        stops={stops}
                        dropoff={dropoff}
                        savedPlaces={savedPlaces}
                        searchLocations={handleSearchAllianceLocations}
                        onSelectPickup={(loc) => {
                          setPickup(loc);
                          setPinTarget(null);
                        }}
                        onChangeStops={(nextStops) => setStops(nextStops)}
                        onSelectDropoff={(loc) => {
                          setDropoff(loc);
                          setPinTarget(null);
                        }}
                        onSwapLocations={handleSwapLocations}
                        onUseCurrentLocation={handleUseCurrentLocation}
                        onSetFieldOnMap={handleStartPinTarget}
                        onClose={() => setPlanSheetOpen(false)}
                      />
                    )}

                    {/* Advanced "Schedule Ride" Reserve Bottom Sheet */}
                    {activeAlliance && (
                      <ScheduleRideSheet
                        open={scheduleSheetOpen}
                        value={scheduleConfig}
                        estimatedDurationMin={quoteData?.durationMin ?? 15}
                        cityName={activeAlliance.city}
                        onApply={(next) => setScheduleConfig(next)}
                        onClose={() => setScheduleSheetOpen(false)}
                      />
                    )}

                    {/* Multi-Party "Split Smart Agreement" Drawer */}
                    {activeSplitDropoff && (
                      <SplitFareDrawer
                        open={splitDrawerOpen}
                        totalAmount={activeSplitTotal}
                        currencySymbol={activeAlliance?.priceSheet.currencySymbol ?? '£'}
                        splitState={activeSplitState}
                        recentPeers={recentPeers}
                        stops={activeSplitStops}
                        dropoff={activeSplitDropoff}
                        legDistancesKm={activeSplitLegDistances}
                        preferWomanDriver={preferWomanDriver}
                        onApply={handleApplySplitFare}
                        onClose={() => setSplitDrawerOpen(false)}
                      />
                    )}

                    {/* "Upcoming Rides" Drawer for Saved Reservations */}
                    <UpcomingRidesDrawer
                      open={upcomingDrawerOpen}
                      reservations={reservations}
                      onModify={handleModifyReservation}
                      onCancel={handleCancelReservation}
                      onClose={() => setUpcomingDrawerOpen(false)}
                    />
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB 2: DRIVER MODE DASHBOARD */}
          {activeTab === 'driver' && activeAlliance && driverEarnings && (
            <div className="relative z-10 h-full bg-white dark:bg-[#0B0E11]">
              <DriverDashboard
                journey={journey}
                offline={latencyProfile === 'offline'}
                alliance={activeAlliance}
                online={integrated ? !!booking.snapshot?.available : driverOnline}
                togglingOnline={integrated ? !booking.connected || !!booking.queue.length : togglingOnline}
                earnings={driverEarnings}
                incomingRequest={incomingRequest}
                activeJob={driverActiveJob}
                womenRiderPreference={userPreferences.driverWomenRiderPreference}
                onToggleWomenRiderPreference={(next) => {
                  handleUpdatePreferences({ driverWomenRiderPreference: next });
                }}
                onToggleOnline={integrated ? next => booking.send(next ? 'Available' : 'Away') : handleToggleDriverOnline}
                onAcceptRequest={(id) => adapter.acceptIncomingRequest(id)}
                onDeclineRequest={(id) => adapter.declineIncomingRequest(id)}
                onAdvanceJob={() => adapter.advanceDriverJobStage()}
                onSettleRaveBatch={async () => {
                  return Boolean(await walletPort.settlePendingRaveBatch());
                }}
                onOpenAllianceSwitcher={() => setAllianceModalOpen(true)}
              />
              {/* Collapsible Floating Demo Simulation Pill (Driver incoming request trigger) */}
              {!integrated && <FloatingSimPill actions={simActions} placement="bottom-right" />}
            </div>
          )}

          {/* TAB 3: UNYT MULTI-UNIT WALLET & LOCAL LAIR IDENTITY */}
          {activeTab === 'wallet' && (
            <div className="relative z-10 h-full bg-white dark:bg-[#0B0E11]">
              <WalletIdentityView
                wallet={wallet}
                identity={identity}
                userPreferences={userPreferences}
                syncHealth={syncHealth}
                loading={walletLoading}
                onUpdatePreferences={handleUpdatePreferences}
                onManualSync={async () => {
                  handleLatencyChange('normal');
                  await adapter.triggerManualPeerSync();
                }}
              />
            </div>
          )}

          {/* Regional Alliance Switcher Bottom Modal */}
          {activeAlliance && (
            <AllianceSwitcherModal
              open={allianceModalOpen}
              alliances={alliances}
              activeAllianceId={activeAlliance.id}
              onSelect={handleSwitchAlliance}
              onClose={() => setAllianceModalOpen(false)}
            />
          )}
        </div>

        {/* Fixed Thumb-Zone Bottom Navigation Bar (compact 60px <= 15% cap) */}
        <nav
          aria-label="Primary navigation"
          className="z-30 grid h-[60px] shrink-0 grid-cols-3 border-t border-slate-200/80 bg-white/95 backdrop-blur-md select-none dark:border-slate-800 dark:bg-[#12161C]/95"
        >
          <button
            type="button"
            disabled={hc && isDriver}
            onClick={() => isDriver ? location.assign(geo ? '?geo01=2' : '?int01=2') : setActiveTab('ride')}
            aria-current={activeTab === 'ride' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
              activeTab === 'ride'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <MapIcon className="h-5 w-5" />
            <span>Ride</span>
          </button>

          <button
            type="button"
            disabled={hc && !isDriver}
            onClick={() => integrated && !isDriver ? location.assign(geo ? '?geo01=1' : '?int01=1') : setActiveTab('driver')}
            aria-current={activeTab === 'driver' ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
              activeTab === 'driver'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Car className="h-5 w-5" />
            <span>Driver</span>
            {!integrated && incomingRequest && activeTab !== 'driver' && (
              <span className="absolute top-2 right-[32%] h-2 w-2 rounded-full bg-emerald-600" />
            )}
          </button>

          <button
            type="button"
            disabled={hc}
            onClick={() => setActiveTab('wallet')}
            aria-current={activeTab === 'wallet' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
              activeTab === 'wallet'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Wallet className="h-5 w-5" />
            <span>Wallet</span>
          </button>
        </nav>
      </main>

      {/* Collapsible Desktop Side Simulation Panel */}
      {!integrated && activeAlliance && (
        <DesktopSimPanel
          collapsed={panelCollapsed}
          onToggleCollapse={() => setPanelCollapsed((c) => !c)}
          appMode={appMode}
          onModeChange={handleModeChange}
          alliances={alliances}
          activeAllianceId={activeAlliance.id}
          onAllianceChange={handleSwitchAlliance}
          latencyProfile={latencyProfile}
          onLatencyChange={handleLatencyChange}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          syncHealth={syncHealth}
        />
      )}
    </div>
  );
}
