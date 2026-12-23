import {
  FareBreakdown,
  GeoPoint,
  LiveMeterSnapshot,
  PriceSheet,
  RideShareMode,
  SplitMode,
} from './unytPricing';

export type { RideShareMode, SplitMode };

export type LatencyProfile = 'instant' | 'normal' | 'slow' | 'offline';

export type AppMode = 'rider' | 'driver';

export type TripPhase =
  | 'idle'
  | 'searching'
  | 'driver_en_route'
  | 'in_progress'
  | 'arrived_settled';

export type VehicleCategory = 'Electric' | 'Hybrid' | 'Accessible';

export type SchedulePreset = 'now' | 'in_15m' | 'in_30m' | 'in_60m' | 'custom';
export type ScheduleMode = 'pickup_at' | 'arrive_by';
export type FlexibleWindow = 'exact' | 'flex_15m';
export type WeekdayCode = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
export type RiderProfileType = 'standard' | 'verified_woman';

export interface StewardAttestation {
  verified: boolean;
  badgeLabel: string;
  stewardName: string;
  allianceName: string;
  issuedAt: string;
  attestationHash: string;
  storedLocally: boolean;
}

export interface UserPreferences {
  riderProfile: RiderProfileType;
  alwaysPreferWomenDrivers: boolean;
  driverWomenRiderPreference: boolean;
  simulateNoWomenDriversNearby: boolean;
}

export interface CoPassengerPeer {
  id: string;
  name: string;
  agentPubKey: string;
  avatarUrl?: string;
  isSelf?: boolean;
  exitLegIndex: number;
  customPercent: number;
  customAmount: number;
  status: 'accepted' | 'pending';
}

export interface FareSplitState {
  enabled: boolean;
  mode: SplitMode;
  participants: CoPassengerPeer[];
  inviteToken: string;
}

export interface RaveSplitParty {
  id: string;
  name: string;
  agentPubKey: string;
  isSelf: boolean;
  percent: number;
  settledAmount: number;
  exitLabel?: string;
  status: 'settled' | 'pending_peer_sync';
}

export interface RideScheduleConfig {
  preset: SchedulePreset;
  mode: ScheduleMode;
  scheduledIso: string;
  flexibleWindow: FlexibleWindow;
  repeatDays: WeekdayCode[];
  transitSyncCode?: string;
}

export interface RegionalAlliance {
  id: string;
  name: string;
  shortLabel: string;
  city: string;
  feeSummary: string;
  description: string;
  centre: GeoPoint;
  defaultZoom: number;
  activePeersCount: number;
  treasuryAgentKey: string;
  priceSheet: PriceSheet;
}

export interface LocationOption {
  id: string;
  allianceId: string;
  name: string;
  address: string;
  coords: GeoPoint;
  category: 'station' | 'university' | 'hospital' | 'landmark' | 'shopping' | 'saved';
}

export interface SavedPlace {
  id: string;
  label: 'Home' | 'Work' | 'Favourite';
  name: string;
  address: string;
  allianceId: string;
  coords: GeoPoint;
}

export interface PeerDriver {
  id: string;
  agentPubKey: string;
  name: string;
  avatarUrl: string;
  rating: number;
  completedTrips: number;
  yearsInCoop: number;
  vehicleModel: string;
  vehicleColour: string;
  registrationPlate: string;
  category: VehicleCategory;
  seats: number;
  allianceId: string;
  position: GeoPoint;
  heading: number;
  etaMinutes: number;
  rateMultiplier: number; // Individual driver preference within regional agreement bounds (e.g. 0.96 - 1.08)
  verifiedEndorsements: string[];
  available: boolean;
  isVerifiedWomanDriver: boolean;
}

export interface TripMessage {
  id: string;
  sender: 'rider' | 'driver' | 'system';
  text: string;
  timestamp: string;
}

export interface RaveReceipt {
  id: string;
  type: 'trip_settlement' | 'bulk_coop_settlement' | 'voucher_topup';
  agreementHash: string;
  entryHash: string;
  allianceId: string;
  allianceName: string;
  createdAt: string;
  counterpartyName: string;
  counterpartyKey: string;
  pickupLabel: string;
  dropoffLabel: string;
  stopLabels?: string[];
  distanceKm: number;
  durationMin: number;
  breakdown: FareBreakdown;
  tipAmount: number;
  totalSettled: number;
  rideShareMode?: RideShareMode;
  poolSeats?: 1 | 2;
  splitParties?: RaveSplitParty[];
  personalShareSettled?: number;
  bundledTripsCount?: number;
  signedByRider: boolean;
  signedByDriver: boolean;
  ratingGiven?: number;
  endorsementsGiven?: string[];
  status: 'simulated' | 'pending_peer_sync';
}

export interface ActiveTrip {
  id: string;
  allianceId: string;
  allianceName: string;
  phase: TripPhase;
  pickup: LocationOption;
  stops: LocationOption[];
  dropoff: LocationOption;
  routePolyline: GeoPoint[];
  legEndProgress: number[];
  legDistancesKm: number[];
  currentLegIndex: number;
  stopState: 'en_route' | 'waiting_at_stop';
  stopWaitRemainingSec: number;
  completedStopIds: string[];
  driverApproachPolyline: GeoPoint[];
  driver: PeerDriver | null;
  driverPosition: GeoPoint | null;
  driverHeading: number;
  driverEtaSeconds: number;
  pinCode: string;
  quotedBreakdown: FareBreakdown;
  liveMeter: LiveMeterSnapshot;
  messages: TripMessage[];
  receipt: RaveReceipt | null;
  startedAt: string;
  matchingMode: 'quick_match' | 'choose_driver';
  appliedVouchers: boolean;
  rideShareMode: RideShareMode;
  poolSeats: 1 | 2;
  fareSplit: FareSplitState | null;
  preferWomanDriver: boolean;
}

export interface ReservedRide {
  id: string;
  allianceId: string;
  allianceName: string;
  pickup: LocationOption;
  stops: LocationOption[];
  dropoff: LocationOption;
  schedule: RideScheduleConfig;
  recommendedPickupIso: string;
  distanceKm: number;
  durationMin: number;
  lockedBreakdown: FareBreakdown;
  inclusiveWaitMin: number;
  freeCancelBeforeMin: number;
  preMatchedDriver: PeerDriver;
  driverMatchStatus: 'pre_matched' | 'matching_local_pool';
  agreementHash: string;
  createdAt: string;
}

export interface IncomingRideRequest {
  id: string;
  allianceId: string;
  riderName: string;
  riderRating: number;
  riderAgentKey: string;
  pickupName: string;
  pickupAddress: string;
  dropoffName: string;
  dropoffAddress: string;
  pickupDistanceKm: number;
  tripDistanceKm: number;
  estimatedDurationMin: number;
  estimatedBreakdown: FareBreakdown;
  secondsRemaining: number;
  totalCountdownSeconds: number;
  riderIsVerifiedWoman?: boolean;
  womenPreferenceMatch?: boolean;
}

export interface DriverActiveJob {
  request: IncomingRideRequest;
  stage: 'heading_to_pickup' | 'carrying_rider';
  progress: number;
  pinVerified: boolean;
}

export interface DriverEarnings {
  todayPaymentUnits: number;
  todayTrips: number;
  onlineHours: number;
  pendingAggregatedRavePayout: number;
  pendingTripsCount: number;
  coopContributionSaved: number;
  currencySymbol: string;
  paymentUnitCode: string;
}

export interface WalletSnapshot {
  paymentUnitsBalance: number;
  paymentUnitCode: string;
  currencySymbol: string;
  serviceUnitKmBalance: number;
  serviceUnitMinBalance: number;
  pendingCoopRebate: number;
  receipts: RaveReceipt[];
}

export interface PeerSyncHealth {
  nodeMode: 'Zero-Arc Mobile Client';
  status: 'synced' | 'syncing' | 'reconnecting';
  connectedPeers: number;
  gossipLatencyMs: number;
  lastCheckpointIso: string;
  queuedActionsCount: number;
  dnaHash: string;
}

export interface LairIdentity {
  displayName: string;
  avatarUrl: string;
  peerRating: number;
  totalPeerTrips: number;
  memberSince: string;
  agentPubKey: string;
  lairKeystoreVersion: string;
  deviceLabel: string;
  verifiedByAlliance: string;
  riderProfile: RiderProfileType;
  stewardAttestation: StewardAttestation | null;
}

export type AdapterEvent =
  | { type: 'drivers_updated'; drivers: PeerDriver[] }
  | { type: 'trip_updated'; trip: ActiveTrip | null }
  | { type: 'reservations_updated'; reservations: ReservedRide[] }
  | { type: 'wallet_updated'; wallet: WalletSnapshot }
  | { type: 'sync_updated'; health: PeerSyncHealth }
  | { type: 'preferences_updated'; preferences: UserPreferences }
  | { type: 'identity_updated'; identity: LairIdentity }
  | { type: 'driver_request_received'; request: IncomingRideRequest | null }
  | { type: 'driver_job_updated'; job: DriverActiveJob | null }
  | { type: 'driver_earnings_updated'; earnings: DriverEarnings };

export type AdapterListener = (event: AdapterEvent) => void;

/**
 * Strict client-side contract abstracting all Holochain conductor / Unyt Smart Agreement calls.
 * Designed to swap cleanly from `MockUnytAdapter` to `@holochain/client` (`AppWebsocket.callZome` + signals).
 */
export interface HolochainRideshareAdapter {
  // Identity, Local Attestation & User Preferences (maps to `lair_keystore` & `local_prefs_zome`)
  getIdentity(): Promise<LairIdentity>;
  getUserPreferences(): Promise<UserPreferences>;
  updateUserPreferences(patch: Partial<UserPreferences>): Promise<UserPreferences>;
  getRecentCoopPeers(): Promise<CoPassengerPeer[]>;
  getSyncHealth(): Promise<PeerSyncHealth>;
  setLatencyProfile(profile: LatencyProfile): void;
  getLatencyProfile(): LatencyProfile;
  triggerManualPeerSync(): Promise<PeerSyncHealth>;

  // Regional Alliances & Price Sheets (maps to `unyt_agreements::get_regional_alliances`)
  getRegionalAlliances(): Promise<RegionalAlliance[]>;
  getActiveAlliance(): Promise<RegionalAlliance>;
  switchRegionalAlliance(allianceId: string): Promise<RegionalAlliance>;

  // Locations & Nearby Peer Drivers (maps to `rideshare_dispatch::query_nearby_drivers`)
  getSavedPlaces(allianceId: string): Promise<SavedPlace[]>;
  searchLocations(allianceId: string, query: string): Promise<LocationOption[]>;
  getDefaultPickup(allianceId: string): Promise<LocationOption>;
  reverseGeocode(allianceId: string, coords: GeoPoint): LocationOption;
  getNearbyDrivers(allianceId: string): Promise<PeerDriver[]>;

  // Fare Quotes, Multi-Stop, Co-op Pool & Rider Trip Lifecycle (maps to `rideshare_dispatch` + `unyt_rave`)
  quoteTrip(
    pickup: LocationOption,
    dropoff: LocationOption,
    options?: {
      stops?: LocationOption[];
      applyVouchers?: boolean;
      driverId?: string;
      flexibleWindow?: FlexibleWindow;
      rideShareMode?: RideShareMode;
      poolSeats?: 1 | 2;
      preferWomanDriver?: boolean;
    }
  ): Promise<{
    distanceKm: number;
    durationMin: number;
    routePolyline: GeoPoint[];
    legEndProgress: number[];
    legDistancesKm: number[];
    breakdown: FareBreakdown;
    driverQuotes: Array<{ driver: PeerDriver; breakdown: FareBreakdown }>;
    womenDriversAvailableNearby: boolean;
    extendedWomanDriverEtaMin: number;
  }>;

  requestRide(params: {
    pickup: LocationOption;
    stops?: LocationOption[];
    dropoff: LocationOption;
    matchingMode: 'quick_match' | 'choose_driver';
    preferredDriverId?: string;
    applyVouchers?: boolean;
    rideShareMode?: RideShareMode;
    poolSeats?: 1 | 2;
    fareSplit?: FareSplitState | null;
    preferWomanDriver?: boolean;
    allowExtendedWomenWait?: boolean;
  }): Promise<ActiveTrip>;

  // Multi-party Split Smart Agreement actions
  updateActiveTripFareSplit(split: FareSplitState): Promise<ActiveTrip | null>;
  simulateAcceptAllPendingSplits(): Promise<ActiveTrip | null>;

  // Advanced Ride Reserve & Upcoming Rides (maps to `rideshare_reserve_zome`)
  getUpcomingReservations(): Promise<ReservedRide[]>;
  reserveRide(params: {
    pickup: LocationOption;
    stops?: LocationOption[];
    dropoff: LocationOption;
    schedule: RideScheduleConfig;
    matchingMode: 'quick_match' | 'choose_driver';
    preferredDriverId?: string;
    applyVouchers?: boolean;
    rideShareMode?: RideShareMode;
    poolSeats?: 1 | 2;
    preferWomanDriver?: boolean;
    existingReservationId?: string;
  }): Promise<ReservedRide>;
  cancelReservation(reservationId: string): Promise<void>;

  getActiveTrip(): Promise<ActiveTrip | null>;
  sendTripMessage(text: string): Promise<ActiveTrip | null>;
  continueFromStop(): Promise<ActiveTrip | null>;
  cancelActiveTrip(): Promise<void>;
  advanceTripPhaseForDemo(): Promise<ActiveTrip | null>;
  submitRatingAndTip(
    receiptId: string,
    rating: number,
    tipAmount: number,
    endorsements?: string[]
  ): Promise<RaveReceipt>;
  clearCompletedTrip(): void;

  // Driver Mode Operations (maps to `rideshare_driver_zome`)
  getDriverOnlineStatus(): boolean;
  setDriverOnline(online: boolean): Promise<boolean>;
  getDriverEarnings(): Promise<DriverEarnings>;
  getIncomingRideRequest(): IncomingRideRequest | null;
  getDriverActiveJob(): DriverActiveJob | null;
  acceptIncomingRequest(requestId: string): Promise<DriverActiveJob | null>;
  declineIncomingRequest(requestId: string): Promise<void>;
  advanceDriverJobStage(): Promise<DriverActiveJob | null>;
  settlePendingRaveBatch(): Promise<RaveReceipt | null>;
  triggerSimulatedIncomingRequest(): void;

  // Unyt Multi-Unit Wallet (maps to `unyt_accounting::get_ledger_snapshot`)
  getWalletSnapshot(): Promise<WalletSnapshot>;

  // Live Signals Subscription (maps to `AppWebsocket.on('signal', ...)`)
  subscribe(listener: AdapterListener): () => void;
  destroy(): void;
}
