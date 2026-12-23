import {
  ActiveTrip,
  AdapterEvent,
  AdapterListener,
  CoPassengerPeer,
  DriverActiveJob,
  DriverEarnings,
  FareSplitState,
  FlexibleWindow,
  HolochainRideshareAdapter,
  IncomingRideRequest,
  LairIdentity,
  LocationOption,
  LatencyProfile,
  PeerDriver,
  PeerSyncHealth,
  RaveReceipt,
  RaveSplitParty,
  RegionalAlliance,
  ReservedRide,
  RideScheduleConfig,
  RideShareMode,
  SavedPlace,
  StewardAttestation,
  UserPreferences,
  WalletSnapshot,
} from './holochainAdapter';
import {
  buildMultiStopRoute,
  buildRoutePolyline,
  calculateBearing,
  calculateDistanceKm,
  calculateFareSplit,
  calculateLiveMeterSnapshot,
  calculateRecommendedPickupTime,
  calculateSmartAgreementFare,
  estimateDurationMinutes,
  generateDeterministicHash,
  GeoPoint,
  interpolatePointOnRoute,
  reverseGeocodeLocation,
  roundCurrency,
  sampleRoadCorridor,
  StreetAnchor,
} from './unytPricing';

const AVATARS = {
  maya: '/src/assets/images/driver_avatar_maya_1796796670158.jpg',
  callum: '/src/assets/images/driver_avatar_callum_1796796670387.jpg',
  tunde: '/src/assets/images/driver_avatar_tunde_1796796671615.jpg',
  claire: '/src/assets/images/driver_avatar_claire_1796796670823.jpg',
};

// Pre-Huber key, kept so existing demo state still loads.
const STORAGE_KEY = 'coride_unyt_local_state_v1';

const REGIONAL_ALLIANCES: RegionalAlliance[] = [
  {
    id: 'lancaster-coop',
    name: 'Lancaster Co-op',
    shortLabel: 'Lancaster Co-op · 2% local fee',
    city: 'Lancaster',
    feeSummary: '2% local fee',
    description:
      'Driver-owned Lancashire mobility co-operative funding local EV chargers and fair living tariffs.',
    centre: { lat: 54.0466, lng: -2.8007 },
    defaultZoom: 14,
    activePeersCount: 42,
    treasuryAgentKey: 'uhCAk7Lm9Qr2Vt5Wx8Yz1Ab4Cd7Ef0Gh3Jk6Mn9Pq2Rs5Tu8',
    priceSheet: {
      id: 'ps-lancaster-2026-q4',
      agreementVersion: 'unyt.uk.lancaster.v2.4',
      currencySymbol: '£',
      paymentUnitCode: 'GBP-Credit',
      baseFlagfall: 2.6,
      ratePerKm: 1.35,
      ratePerMin: 0.22,
      minimumFare: 4.5,
      coopFeePercent: 2,
      waitingRatePerMin: 0.3,
    },
  },
  {
    id: 'greater-manchester-guild',
    name: 'Greater Manchester Guild',
    shortLabel: 'Greater Manchester Guild · 0% fee',
    city: 'Manchester',
    feeSummary: '0% fee',
    description:
      'Zero-commission municipal driver guild supported by annual member dues and shared dispatch.',
    centre: { lat: 53.4808, lng: -2.2426 },
    defaultZoom: 14,
    activePeersCount: 168,
    treasuryAgentKey: 'uhCAk3Mn8Op1Qr4St7Uv0Wx3Yz6Ab9Cd2Ef5Gh8Jk1Lm4Np7',
    priceSheet: {
      id: 'ps-manchester-2026-q4',
      agreementVersion: 'unyt.uk.mcr.v3.1',
      currencySymbol: '£',
      paymentUnitCode: 'GBP-Credit',
      baseFlagfall: 2.8,
      ratePerKm: 1.42,
      ratePerMin: 0.24,
      minimumFare: 5.0,
      coopFeePercent: 0,
      waitingRatePerMin: 0.35,
    },
  },
  {
    id: 'bristol-mutual',
    name: 'Bristol Mutual',
    shortLabel: 'Bristol Mutual · 1.5% local fee',
    city: 'Bristol',
    feeSummary: '1.5% local fee',
    description:
      'Community-stewarded zero-emission rideshare circle operating across Bristol and Bath.',
    centre: { lat: 51.4545, lng: -2.5879 },
    defaultZoom: 14,
    activePeersCount: 94,
    treasuryAgentKey: 'uhCAk9Bp2Cq5Dr8Es1Ft4Gu7Hv0Iw3Jx6Ky9Lz2Ma5Nb8Pc1',
    priceSheet: {
      id: 'ps-bristol-2026-q4',
      agreementVersion: 'unyt.uk.brs.v2.2',
      currencySymbol: '£',
      paymentUnitCode: 'GBP-Credit',
      baseFlagfall: 2.7,
      ratePerKm: 1.38,
      ratePerMin: 0.23,
      minimumFare: 4.8,
      coopFeePercent: 1.5,
      waitingRatePerMin: 0.32,
    },
  },
];

const LOCATIONS_BY_ALLIANCE: Record<string, LocationOption[]> = {
  'lancaster-coop': [
    {
      id: 'lan-dalton-sq',
      allianceId: 'lancaster-coop',
      name: 'Dalton Square',
      address: 'Dalton Square, Lancaster LA1 1PP',
      coords: { lat: 54.0472, lng: -2.7988 },
      category: 'landmark',
    },
    {
      id: 'lan-station',
      allianceId: 'lancaster-coop',
      name: 'Lancaster Railway Station',
      address: 'Westbourne Rd, Lancaster LA1 5NW',
      coords: { lat: 54.0488, lng: -2.8077 },
      category: 'station',
    },
    {
      id: 'lan-uni',
      allianceId: 'lancaster-coop',
      name: 'Lancaster University',
      address: 'Bailrigg, Lancaster LA1 4YW',
      coords: { lat: 54.0104, lng: -2.7877 },
      category: 'university',
    },
    {
      id: 'lan-rli',
      allianceId: 'lancaster-coop',
      name: 'Royal Lancaster Infirmary',
      address: 'Ashton Rd, Lancaster LA1 4RP',
      coords: { lat: 54.0424, lng: -2.7981 },
      category: 'hospital',
    },
    {
      id: 'lan-penny-st',
      allianceId: 'lancaster-coop',
      name: 'Penny Street',
      address: 'Penny Street, Lancaster LA1 1XN',
      coords: { lat: 54.0462, lng: -2.7999 },
      category: 'shopping',
    },
    {
      id: 'lan-king-st',
      allianceId: 'lancaster-coop',
      name: 'King Street',
      address: 'King Street, Lancaster LA1 1JN',
      coords: { lat: 54.0466, lng: -2.8028 },
      category: 'shopping',
    },
    {
      id: 'lan-market-sq',
      allianceId: 'lancaster-coop',
      name: 'Market Square',
      address: 'Market Square, Lancaster LA1 1HT',
      coords: { lat: 54.0484, lng: -2.8015 },
      category: 'landmark',
    },
    {
      id: 'lan-castle-hill',
      allianceId: 'lancaster-coop',
      name: 'Castle Hill',
      address: 'Castle Hill, Lancaster LA1 1YS',
      coords: { lat: 54.0484, lng: -2.8054 },
      category: 'landmark',
    },
    {
      id: 'lan-williamson',
      allianceId: 'lancaster-coop',
      name: 'Williamson Park',
      address: 'Quernmore Rd, Lancaster LA1 1UX',
      coords: { lat: 54.0462, lng: -2.7826 },
      category: 'landmark',
    },
    {
      id: 'lan-morecambe',
      allianceId: 'lancaster-coop',
      name: 'Morecambe Promenade',
      address: 'Marine Rd Central, Morecambe LA4 5DW',
      coords: { lat: 54.0731, lng: -2.8669 },
      category: 'landmark',
    },
    {
      id: 'lan-sugarhouse',
      allianceId: 'lancaster-coop',
      name: 'The Sugarhouse',
      address: 'Sugar House Alley, Lancaster LA1 1RQ',
      coords: { lat: 54.0493, lng: -2.8008 },
      category: 'landmark',
    },
  ],
  'greater-manchester-guild': [
    {
      id: 'mcr-st-peters',
      allianceId: 'greater-manchester-guild',
      name: "St Peter's Square",
      address: "St Peter's Square, Manchester M2 5PD",
      coords: { lat: 53.4781, lng: -2.2435 },
      category: 'landmark',
    },
    {
      id: 'mcr-piccadilly',
      allianceId: 'greater-manchester-guild',
      name: 'Manchester Piccadilly Station',
      address: 'Piccadilly Station Approach, M60 7RA',
      coords: { lat: 53.4774, lng: -2.2309 },
      category: 'station',
    },
    {
      id: 'mcr-mediacity',
      allianceId: 'greater-manchester-guild',
      name: 'MediaCityUK, Salford Quays',
      address: 'Orange Tower, Salford M50 2HF',
      coords: { lat: 53.4722, lng: -2.2974 },
      category: 'landmark',
    },
    {
      id: 'mcr-nq',
      allianceId: 'greater-manchester-guild',
      name: 'Northern Quarter (Stevenson Sq)',
      address: 'Stevenson Square, Manchester M1 1DN',
      coords: { lat: 53.4828, lng: -2.2348 },
      category: 'shopping',
    },
    {
      id: 'mcr-deansgate',
      allianceId: 'greater-manchester-guild',
      name: 'Deansgate',
      address: 'Deansgate, Manchester M3 2BW',
      coords: { lat: 53.4796, lng: -2.2484 },
      category: 'shopping',
    },
    {
      id: 'mcr-oxford-rd',
      allianceId: 'greater-manchester-guild',
      name: 'Oxford Road Station',
      address: 'Station Approach, Manchester M1 6FU',
      coords: { lat: 53.4741, lng: -2.2416 },
      category: 'station',
    },
    {
      id: 'mcr-mri',
      allianceId: 'greater-manchester-guild',
      name: 'Manchester Royal Infirmary',
      address: 'Oxford Rd, Manchester M13 9WL',
      coords: { lat: 53.4626, lng: -2.2266 },
      category: 'hospital',
    },
    {
      id: 'mcr-didsbury',
      allianceId: 'greater-manchester-guild',
      name: 'Didsbury Village',
      address: 'Wilmslow Rd, Manchester M20 2RN',
      coords: { lat: 53.4171, lng: -2.2319 },
      category: 'shopping',
    },
  ],
  'bristol-mutual': [
    {
      id: 'brs-harbourside',
      allianceId: 'bristol-mutual',
      name: 'Bristol Harbourside',
      address: 'Canons Way, Bristol BS1 5LL',
      coords: { lat: 51.4499, lng: -2.6012 },
      category: 'landmark',
    },
    {
      id: 'brs-temple-meads',
      allianceId: 'bristol-mutual',
      name: 'Bristol Temple Meads',
      address: 'Station Approach, Bristol BS1 6QF',
      coords: { lat: 51.449, lng: -2.5811 },
      category: 'station',
    },
    {
      id: 'brs-park-st',
      allianceId: 'bristol-mutual',
      name: 'Park Street',
      address: 'Park Street, Bristol BS1 5JN',
      coords: { lat: 51.4545, lng: -2.6013 },
      category: 'shopping',
    },
    {
      id: 'brs-st-nicks',
      allianceId: 'bristol-mutual',
      name: 'St Nicholas Market',
      address: 'Corn Street, Bristol BS1 1JQ',
      coords: { lat: 51.4541, lng: -2.5941 },
      category: 'shopping',
    },
    {
      id: 'brs-clifton',
      allianceId: 'bristol-mutual',
      name: 'Clifton Suspension Bridge',
      address: 'Bridge Rd, Leigh Woods BS8 3PA',
      coords: { lat: 51.4549, lng: -2.6278 },
      category: 'landmark',
    },
    {
      id: 'brs-cabot',
      allianceId: 'bristol-mutual',
      name: 'Cabot Circus',
      address: 'Broadmead, Bristol BS1 3BX',
      coords: { lat: 51.4586, lng: -2.5847 },
      category: 'shopping',
    },
    {
      id: 'brs-uni',
      allianceId: 'bristol-mutual',
      name: 'University of Bristol',
      address: 'Beacon House, Queens Rd BS8 1QU',
      coords: { lat: 51.4564, lng: -2.6029 },
      category: 'university',
    },
  ],
};

const STREET_ANCHORS_BY_ALLIANCE: Record<string, StreetAnchor[]> = {
  'lancaster-coop': [
    { name: 'Dalton Square', postcode: 'LA1 1PP', city: 'Lancaster', coords: { lat: 54.0472, lng: -2.7988 } },
    { name: 'Penny Street', postcode: 'LA1 1XN', city: 'Lancaster', coords: { lat: 54.0462, lng: -2.7999 } },
    { name: 'King Street', postcode: 'LA1 1JN', city: 'Lancaster', coords: { lat: 54.0466, lng: -2.8028 } },
    { name: 'Market Square', postcode: 'LA1 1HT', city: 'Lancaster', coords: { lat: 54.0484, lng: -2.8015 } },
    { name: 'Castle Hill', postcode: 'LA1 1YS', city: 'Lancaster', coords: { lat: 54.0484, lng: -2.8054 } },
    { name: 'China Street', postcode: 'LA1 1EX', city: 'Lancaster', coords: { lat: 54.0493, lng: -2.8038 } },
    { name: 'Parliament Street', postcode: 'LA1 1DB', city: 'Lancaster', coords: { lat: 54.0507, lng: -2.7963 } },
    { name: 'Caton Road', postcode: 'LA1 3PE', city: 'Lancaster', coords: { lat: 54.0522, lng: -2.7912 } },
    { name: 'East Road', postcode: 'LA1 3EE', city: 'Lancaster', coords: { lat: 54.0484, lng: -2.7945 } },
    { name: 'Greaves Road', postcode: 'LA1 4UW', city: 'Lancaster', coords: { lat: 54.0414, lng: -2.7985 } },
    { name: 'Scotforth Road', postcode: 'LA1 4TS', city: 'Lancaster', coords: { lat: 54.0352, lng: -2.7973 } },
    { name: 'Meeting House Lane', postcode: 'LA1 1TX', city: 'Lancaster', coords: { lat: 54.0486, lng: -2.8068 } },
    { name: 'Quernmore Road', postcode: 'LA1 1UX', city: 'Lancaster', coords: { lat: 54.0462, lng: -2.7852 } },
    { name: 'Aldcliffe Road', postcode: 'LA1 1SU', city: 'Lancaster', coords: { lat: 54.0445, lng: -2.8045 } },
  ],
  'greater-manchester-guild': [
    { name: "St Peter's Square", postcode: 'M2 5PD', city: 'Manchester', coords: { lat: 53.4781, lng: -2.2435 } },
    { name: 'Deansgate', postcode: 'M3 2BW', city: 'Manchester', coords: { lat: 53.4796, lng: -2.2484 } },
    { name: 'Portland Street', postcode: 'M1 4GX', city: 'Manchester', coords: { lat: 53.4798, lng: -2.2389 } },
    { name: 'Oxford Street', postcode: 'M1 5QA', city: 'Manchester', coords: { lat: 53.4754, lng: -2.2414 } },
    { name: 'Piccadilly Gardens', postcode: 'M1 1RG', city: 'Manchester', coords: { lat: 53.4810, lng: -2.2367 } },
    { name: 'Stevenson Square', postcode: 'M1 1DN', city: 'Manchester', coords: { lat: 53.4828, lng: -2.2348 } },
    { name: 'Great Ancoats Street', postcode: 'M4 5AD', city: 'Manchester', coords: { lat: 53.4847, lng: -2.2312 } },
    { name: 'Quay Street', postcode: 'M3 3JE', city: 'Manchester', coords: { lat: 53.4782, lng: -2.2508 } },
  ],
  'bristol-mutual': [
    { name: 'Canons Way', postcode: 'BS1 5LL', city: 'Bristol', coords: { lat: 51.4499, lng: -2.6012 } },
    { name: 'Park Street', postcode: 'BS1 5JN', city: 'Bristol', coords: { lat: 51.4545, lng: -2.6013 } },
    { name: 'Corn Street', postcode: 'BS1 1JQ', city: 'Bristol', coords: { lat: 51.4541, lng: -2.5941 } },
    { name: 'Temple Way', postcode: 'BS1 6EA', city: 'Bristol', coords: { lat: 51.4525, lng: -2.5837 } },
    { name: 'Broadmead', postcode: 'BS1 3BX', city: 'Bristol', coords: { lat: 51.4582, lng: -2.5877 } },
    { name: 'Hotwell Road', postcode: 'BS8 4RU', city: 'Bristol', coords: { lat: 51.4516, lng: -2.6078 } },
    { name: 'Redcliffe Way', postcode: 'BS1 6NL', city: 'Bristol', coords: { lat: 51.4488, lng: -2.5937 } },
  ],
};

const SAVED_PLACES_BY_ALLIANCE: Record<string, SavedPlace[]> = {
  'lancaster-coop': [
    {
      id: 'sp-lan-home',
      label: 'Home',
      name: '24 Greaves Road',
      address: 'Greaves, Lancaster LA1 4UW',
      allianceId: 'lancaster-coop',
      coords: { lat: 54.0398, lng: -2.8012 },
    },
    {
      id: 'sp-lan-work',
      label: 'Work',
      name: 'Lancaster University',
      address: 'InfoLab21, Bailrigg LA1 4WA',
      allianceId: 'lancaster-coop',
      coords: { lat: 54.0104, lng: -2.7877 },
    },
  ],
  'greater-manchester-guild': [
    {
      id: 'sp-mcr-home',
      label: 'Home',
      name: 'Ancoats Marina',
      address: 'Redhill St, Manchester M4 5BA',
      allianceId: 'greater-manchester-guild',
      coords: { lat: 53.4847, lng: -2.2267 },
    },
    {
      id: 'sp-mcr-work',
      label: 'Work',
      name: 'MediaCityUK',
      address: 'Orange Tower, Salford Quays M50 2HF',
      allianceId: 'greater-manchester-guild',
      coords: { lat: 53.4722, lng: -2.2974 },
    },
  ],
  'bristol-mutual': [
    {
      id: 'sp-brs-home',
      label: 'Home',
      name: 'Southville',
      address: 'North St, Bristol BS3 1EN',
      allianceId: 'bristol-mutual',
      coords: { lat: 51.4418, lng: -2.6064 },
    },
    {
      id: 'sp-brs-work',
      label: 'Work',
      name: 'Bristol Temple Meads',
      address: 'Engine Shed, Station Approach BS1 6QH',
      allianceId: 'bristol-mutual',
      coords: { lat: 51.449, lng: -2.5811 },
    },
  ],
};

// Real street corridors so nearby vehicles follow actual UK roads and never cross rivers (e.g. River Lune)
const DRIVER_ROAD_CORRIDORS: Record<string, GeoPoint[][]> = {
  'lancaster-coop': [
    // Corridor 1: Penny Street -> Marketgate -> King Street -> Thurnham St -> Dalton Square -> Bulk St
    [
      { lat: 54.0442, lng: -2.7995 },
      { lat: 54.0462, lng: -2.7999 },
      { lat: 54.0480, lng: -2.8000 },
      { lat: 54.0486, lng: -2.8017 },
      { lat: 54.0480, lng: -2.8029 },
      { lat: 54.0461, lng: -2.8028 },
      { lat: 54.0447, lng: -2.8019 },
      { lat: 54.0454, lng: -2.7996 },
      { lat: 54.0470, lng: -2.7982 },
      { lat: 54.0484, lng: -2.7981 },
      { lat: 54.0480, lng: -2.8000 },
      { lat: 54.0442, lng: -2.7995 },
    ],
    // Corridor 2: Scotforth Road (A6) <-> Greaves Road <-> South Road
    [
      { lat: 54.0440, lng: -2.7994 },
      { lat: 54.0414, lng: -2.7985 },
      { lat: 54.0384, lng: -2.7977 },
      { lat: 54.0352, lng: -2.7973 },
      { lat: 54.0384, lng: -2.7977 },
      { lat: 54.0414, lng: -2.7985 },
      { lat: 54.0440, lng: -2.7994 },
    ],
    // Corridor 3: China Street -> Castle Hill -> Meeting House Lane -> Dallas Rd -> King Street
    [
      { lat: 54.0496, lng: -2.8035 },
      { lat: 54.0487, lng: -2.8043 },
      { lat: 54.0482, lng: -2.8054 },
      { lat: 54.0486, lng: -2.8069 },
      { lat: 54.0471, lng: -2.8068 },
      { lat: 54.0457, lng: -2.8053 },
      { lat: 54.0448, lng: -2.8031 },
      { lat: 54.0466, lng: -2.8029 },
      { lat: 54.0483, lng: -2.8034 },
      { lat: 54.0496, lng: -2.8035 },
    ],
    // Corridor 4: Caton Road (south bank of River Lune) -> Bulk Road -> East Road -> Nelson Street
    [
      { lat: 54.0507, lng: -2.7963 },
      { lat: 54.0517, lng: -2.7929 },
      { lat: 54.0528, lng: -2.7890 },
      { lat: 54.0517, lng: -2.7929 },
      { lat: 54.0504, lng: -2.7956 },
      { lat: 54.0485, lng: -2.7952 },
      { lat: 54.0475, lng: -2.7972 },
      { lat: 54.0491, lng: -2.7974 },
      { lat: 54.0507, lng: -2.7963 },
    ],
  ],
  'greater-manchester-guild': [
    // Oxford Street -> Portland Street -> Piccadilly -> Mosley Street
    [
      { lat: 53.4744, lng: -2.2414 },
      { lat: 53.4779, lng: -2.2426 },
      { lat: 53.4806, lng: -2.2389 },
      { lat: 53.4814, lng: -2.2367 },
      { lat: 53.4787, lng: -2.2345 },
      { lat: 53.4762, lng: -2.2377 },
      { lat: 53.4744, lng: -2.2414 },
    ],
    // Deansgate <-> Peter Street <-> Quay Street
    [
      { lat: 53.4749, lng: -2.2504 },
      { lat: 53.4784, lng: -2.2484 },
      { lat: 53.4824, lng: -2.2454 },
      { lat: 53.4834, lng: -2.2419 },
      { lat: 53.4788, lng: -2.2452 },
      { lat: 53.4777, lng: -2.2498 },
      { lat: 53.4749, lng: -2.2504 },
    ],
    // Great Ancoats Street -> Lever Street -> Newton Street
    [
      { lat: 53.4847, lng: -2.2312 },
      { lat: 53.4820, lng: -2.2286 },
      { lat: 53.4795, lng: -2.2312 },
      { lat: 53.4818, lng: -2.2348 },
      { lat: 53.4847, lng: -2.2312 },
    ],
    // Oxford Road corridor south
    [
      { lat: 53.4738, lng: -2.2403 },
      { lat: 53.4706, lng: -2.2369 },
      { lat: 53.4673, lng: -2.2342 },
      { lat: 53.4706, lng: -2.2369 },
      { lat: 53.4738, lng: -2.2403 },
    ],
  ],
  'bristol-mutual': [
    // Park Street -> College Green -> Baldwin Street -> Bristol Bridge
    [
      { lat: 51.4562, lng: -2.6025 },
      { lat: 51.4526, lng: -2.5998 },
      { lat: 51.4530, lng: -2.5964 },
      { lat: 51.4541, lng: -2.5929 },
      { lat: 51.4530, lng: -2.5964 },
      { lat: 51.4526, lng: -2.5998 },
      { lat: 51.4562, lng: -2.6025 },
    ],
    // Temple Way -> Old Market -> Bond Street -> Lewins Mead
    [
      { lat: 51.4501, lng: -2.5835 },
      { lat: 51.4547, lng: -2.5838 },
      { lat: 51.4582, lng: -2.5877 },
      { lat: 51.4573, lng: -2.5931 },
      { lat: 51.4545, lng: -2.5914 },
      { lat: 51.4501, lng: -2.5835 },
    ],
    // Anchor Road -> Hotwell Road (north of Harbourside water)
    [
      { lat: 51.4517, lng: -2.5994 },
      { lat: 51.4514, lng: -2.6038 },
      { lat: 51.4518, lng: -2.6092 },
      { lat: 51.4514, lng: -2.6038 },
      { lat: 51.4517, lng: -2.5994 },
    ],
    // Redcliffe Way -> Victoria Street -> Temple Meads
    [
      { lat: 51.4488, lng: -2.5937 },
      { lat: 51.4508, lng: -2.5898 },
      { lat: 51.4527, lng: -2.5906 },
      { lat: 51.4504, lng: -2.5872 },
      { lat: 51.4488, lng: -2.5937 },
    ],
  ],
};

function createDriversForAlliance(alliance: RegionalAlliance): PeerDriver[] {
  const corridors =
    DRIVER_ROAD_CORRIDORS[alliance.id] ?? DRIVER_ROAD_CORRIDORS['lancaster-coop'];
  const platePrefix =
    alliance.id === 'lancaster-coop'
      ? 'PN'
      : alliance.id === 'greater-manchester-guild'
      ? 'MN'
      : 'WP';

  // Well-spaced initial positions on separate roads so idle vehicles never cluster
  const start0 = sampleRoadCorridor(corridors[0], 0.08);
  const start1 = sampleRoadCorridor(corridors[1], 0.36);
  const start2 = sampleRoadCorridor(corridors[2], 0.42);
  const start3 = sampleRoadCorridor(corridors[3], 0.28);
  const start4 = sampleRoadCorridor(corridors[0], 0.56);
  const start5 = sampleRoadCorridor(corridors[2], 0.84);

  return [
    {
      id: `${alliance.id}-drv-1`,
      agentPubKey: `uhCAk9xP2${alliance.id.slice(0, 3)}7vR4tYz8wB1cD3fG6hJ8kL0mN4qS`,
      name: 'Maya Patel',
      avatarUrl: AVATARS.maya,
      rating: 4.97,
      completedTrips: 842,
      yearsInCoop: 3,
      vehicleModel: 'Hyundai Ioniq 5',
      vehicleColour: 'Cyber Grey',
      registrationPlate: `${platePrefix}74 EVC`,
      category: 'Electric',
      seats: 4,
      allianceId: alliance.id,
      position: start0.position,
      heading: start0.heading,
      etaMinutes: 3,
      rateMultiplier: 1.0,
      verifiedEndorsements: ['Quiet cabin', 'Smooth driving', 'Co-op steward'],
      available: true,
      isVerifiedWomanDriver: true,
    },
    {
      id: `${alliance.id}-drv-2`,
      agentPubKey: `uhCAk4mN8${alliance.id.slice(0, 3)}2kL5pQ9rS1tU3vW6xY8zA2bC7dE`,
      name: 'Callum Reid',
      avatarUrl: AVATARS.callum,
      rating: 4.93,
      completedTrips: 1210,
      yearsInCoop: 4,
      vehicleModel: 'Toyota Corolla Touring',
      vehicleColour: 'Silver Metallic',
      registrationPlate: `${platePrefix}72 HVB`,
      category: 'Hybrid',
      seats: 4,
      allianceId: alliance.id,
      position: start1.position,
      heading: start1.heading,
      etaMinutes: 4,
      rateMultiplier: 0.96,
      verifiedEndorsements: ['Large boot', 'Local route expert'],
      available: true,
      isVerifiedWomanDriver: false,
    },
    {
      id: `${alliance.id}-drv-5`,
      agentPubKey: `uhCAk5aH3${alliance.id.slice(0, 3)}8pQ2rS6tU9vW1xY4zA7bC0dE3fG`,
      name: 'Amina Hassan',
      avatarUrl: AVATARS.maya,
      rating: 4.98,
      completedTrips: 718,
      yearsInCoop: 3,
      vehicleModel: 'Nissan Ariya',
      vehicleColour: 'Pearl White',
      registrationPlate: `${platePrefix}74 AMN`,
      category: 'Electric',
      seats: 4,
      allianceId: alliance.id,
      position: start4.position,
      heading: start4.heading,
      etaMinutes: 4,
      rateMultiplier: 0.99,
      verifiedEndorsements: ['Calm evening rides', 'Child seat anchor'],
      available: true,
      isVerifiedWomanDriver: true,
    },
    {
      id: `${alliance.id}-drv-4`,
      agentPubKey: `uhCAk2bC5${alliance.id.slice(0, 3)}4eF8gH1iJ3kL6mN9oP2qR5sT8uV`,
      name: 'Claire Davies',
      avatarUrl: AVATARS.claire,
      rating: 4.95,
      completedTrips: 498,
      yearsInCoop: 2,
      vehicleModel: 'LEVC TX Electric',
      vehicleColour: 'Slate Blue',
      registrationPlate: `${platePrefix}73 ACC`,
      category: 'Accessible',
      seats: 5,
      allianceId: alliance.id,
      position: start3.position,
      heading: start3.heading,
      etaMinutes: 5,
      rateMultiplier: 1.05,
      verifiedEndorsements: ['Wheelchair ramp', 'Assistance trained'],
      available: true,
      isVerifiedWomanDriver: true,
    },
    {
      id: `${alliance.id}-drv-3`,
      agentPubKey: `uhCAk6tU1${alliance.id.slice(0, 3)}9wX3yZ5aB7cD9eF2gH4iJ6kL8mN`,
      name: 'Tunde Adeyemi',
      avatarUrl: AVATARS.tunde,
      rating: 4.99,
      completedTrips: 615,
      yearsInCoop: 2,
      vehicleModel: 'Kia Niro EV',
      vehicleColour: 'Midnight Black',
      registrationPlate: `${platePrefix}24 ZER`,
      category: 'Electric',
      seats: 4,
      allianceId: alliance.id,
      position: start2.position,
      heading: start2.heading,
      etaMinutes: 6,
      rateMultiplier: 1.03,
      verifiedEndorsements: ['Top peer rating', 'USB-C charging'],
      available: true,
      isVerifiedWomanDriver: false,
    },
    {
      id: `${alliance.id}-drv-6`,
      agentPubKey: `uhCAk7cB9${alliance.id.slice(0, 3)}1dE4fG7hJ0kL3mN6pQ9rS2tU5vW`,
      name: 'Chloe Brooks',
      avatarUrl: AVATARS.claire,
      rating: 4.94,
      completedTrips: 389,
      yearsInCoop: 2,
      vehicleModel: 'Volkswagen ID.3',
      vehicleColour: 'Glacier White',
      registrationPlate: `${platePrefix}73 CHL`,
      category: 'Electric',
      seats: 4,
      allianceId: alliance.id,
      position: start5.position,
      heading: start5.heading,
      etaMinutes: 7,
      rateMultiplier: 0.98,
      verifiedEndorsements: ['Punctual pickups', 'Warm welcome'],
      available: true,
      isVerifiedWomanDriver: true,
    },
  ];
}

const RECENT_COOP_PEERS: CoPassengerPeer[] = [
  {
    id: 'peer-samira',
    name: 'Samira Khan',
    agentPubKey: 'uhCAk3Sm8Kh2Np5Qr8St1Uv4Wx7Yz0Ab3Cd6Ef9Gh2Jk5Lm',
    avatarUrl: AVATARS.maya,
    exitLegIndex: 0,
    customPercent: 0,
    customAmount: 0,
    status: 'pending',
  },
  {
    id: 'peer-tom',
    name: 'Tom Ellis',
    agentPubKey: 'uhCAk6Tm4El9Pq2Rs5Tu8Vw1Xy4Za7Bc0De3Fg6Hi9Jk2Lm',
    avatarUrl: AVATARS.callum,
    exitLegIndex: 0,
    customPercent: 0,
    customAmount: 0,
    status: 'pending',
  },
  {
    id: 'peer-maya',
    name: 'Maya Patel',
    agentPubKey: 'uhCAk9xP2lan7vR4tYz8wB1cD3fG6hJ8kL0mN4qS',
    avatarUrl: AVATARS.maya,
    exitLegIndex: 0,
    customPercent: 0,
    customAmount: 0,
    status: 'pending',
  },
  {
    id: 'peer-priya',
    name: 'Priya Nair',
    agentPubKey: 'uhCAk2Pr7Nr4St8Uv1Wx4Yz7Ab0Cd3Ef6Gh9Jk2Lm5Np8Qr',
    avatarUrl: AVATARS.claire,
    exitLegIndex: 0,
    customPercent: 0,
    customAmount: 0,
    status: 'pending',
  },
];

function createInitialReceipts(): RaveReceipt[] {
  const lancaster = REGIONAL_ALLIANCES[0];
  const manchester = REGIONAL_ALLIANCES[1];

  const b1 = calculateSmartAgreementFare(4.6, 13, lancaster.priceSheet);
  const b2 = calculateSmartAgreementFare(6.8, 18, manchester.priceSheet);
  const b3 = calculateSmartAgreementFare(18.4, 46, lancaster.priceSheet);

  return [
    {
      id: 'rave-2026-091',
      type: 'trip_settlement',
      agreementHash: generateDeterministicHash('rave-2026-091-lancaster', 'uhCkk'),
      entryHash: generateDeterministicHash('entry-2026-091', 'uhCEk'),
      allianceId: lancaster.id,
      allianceName: lancaster.name,
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
      counterpartyName: 'Maya Patel',
      counterpartyKey: 'uhCAk9xP2lan7vR4tYz8wB1cD3fG6hJ8kL0mN4qS',
      pickupLabel: 'Dalton Square',
      dropoffLabel: 'Lancaster University',
      distanceKm: 4.6,
      durationMin: 13,
      breakdown: b1,
      tipAmount: 1.0,
      totalSettled: roundCurrency(b1.totalPaymentUnits + 1.0),
      signedByRider: false,
      signedByDriver: false,
      ratingGiven: 5,
      status: 'simulated',
    },
    {
      id: 'rave-2026-088',
      type: 'bulk_coop_settlement',
      agreementHash: generateDeterministicHash('rave-2026-088-bulk', 'uhCkk'),
      entryHash: generateDeterministicHash('entry-2026-088', 'uhCEk'),
      allianceId: lancaster.id,
      allianceName: lancaster.name,
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 28).toISOString(),
      counterpartyName: 'Lancaster Co-op Treasury (Batch)',
      counterpartyKey: lancaster.treasuryAgentKey,
      pickupLabel: '4 aggregated regional trips',
      dropoffLabel: 'Co-op EV charger & dispatch pool',
      distanceKm: 18.4,
      durationMin: 46,
      breakdown: b3,
      tipAmount: 0,
      totalSettled: b3.coopFeeAmount,
      bundledTripsCount: 4,
      signedByRider: false,
      signedByDriver: false,
      status: 'simulated',
    },
    {
      id: 'rave-2026-084',
      type: 'trip_settlement',
      agreementHash: generateDeterministicHash('rave-2026-084-mcr', 'uhCkk'),
      entryHash: generateDeterministicHash('entry-2026-084', 'uhCEk'),
      allianceId: manchester.id,
      allianceName: manchester.name,
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 52).toISOString(),
      counterpartyName: 'Callum Reid',
      counterpartyKey: 'uhCAk4mN8mcr2kL5pQ9rS1tU3vW6xY8zA2bC7dE',
      pickupLabel: 'Manchester Piccadilly',
      dropoffLabel: 'MediaCityUK, Salford Quays',
      distanceKm: 6.8,
      durationMin: 18,
      breakdown: b2,
      tipAmount: 1.5,
      totalSettled: roundCurrency(b2.totalPaymentUnits + 1.5),
      signedByRider: false,
      signedByDriver: false,
      ratingGiven: 5,
      status: 'simulated',
    },
  ];
}

interface PersistedState {
  activeAllianceId: string;
  wallet: WalletSnapshot;
  driverEarnings: DriverEarnings;
  reservations?: ReservedRide[];
  userPreferences?: UserPreferences;
}

export class MockUnytAdapter implements HolochainRideshareAdapter {
  private activeAllianceId = 'lancaster-coop';
  private latencyProfile: LatencyProfile = 'normal';
  private driversByAlliance: Record<string, PeerDriver[]> = {};
  private listeners = new Set<AdapterListener>();

  private activeTrip: ActiveTrip | null = null;
  private tripTimer: ReturnType<typeof setInterval> | null = null;
  private stopWaitTimer: ReturnType<typeof setInterval> | null = null;
  private roamTimer: ReturnType<typeof setInterval> | null = null;
  private currentProgressTick = 0;

  private reservations: ReservedRide[] = [];
  private userPreferences: UserPreferences;

  private driverOnline = false;
  private incomingRequest: IncomingRideRequest | null = null;
  private incomingCountdownTimer: ReturnType<typeof setInterval> | null = null;
  private incomingSpawnTimer: ReturnType<typeof setTimeout> | null = null;
  private driverActiveJob: DriverActiveJob | null = null;

  private wallet: WalletSnapshot;
  private driverEarnings: DriverEarnings;
  private syncHealth: PeerSyncHealth;
  private identity: LairIdentity;

  constructor() {
    for (const alliance of REGIONAL_ALLIANCES) {
      this.driversByAlliance[alliance.id] = createDriversForAlliance(alliance);
    }

    const defaultWallet: WalletSnapshot = {
      paymentUnitsBalance: 64.85,
      paymentUnitCode: 'GBP-Credit',
      currencySymbol: '£',
      serviceUnitKmBalance: 8.5,
      serviceUnitMinBalance: 20,
      pendingCoopRebate: 1.42,
      receipts: createInitialReceipts(),
    };

    const defaultDriverEarnings: DriverEarnings = {
      todayPaymentUnits: 86.4,
      todayTrips: 7,
      onlineHours: 4.2,
      pendingAggregatedRavePayout: 31.8,
      pendingTripsCount: 3,
      coopContributionSaved: 21.6,
      currencySymbol: '£',
      paymentUnitCode: 'GBP-Credit',
    };

    const defaultPreferences: UserPreferences = {
      riderProfile: 'standard',
      alwaysPreferWomenDrivers: false,
      driverWomenRiderPreference: false,
      simulateNoWomenDriversNearby: false,
    };

    const restored = this.loadPersistedState();
    this.activeAllianceId = restored?.activeAllianceId ?? 'lancaster-coop';
    this.wallet = restored?.wallet ?? defaultWallet;
    // Older local demo records claimed verified signatures. Never surface them as evidence.
    this.wallet.receipts = this.wallet.receipts.map(receipt => ({
      ...receipt, signedByRider: false, signedByDriver: false,
      status: receipt.status === "pending_peer_sync" ? "pending_peer_sync" : "simulated",
    }));
    this.driverEarnings = restored?.driverEarnings ?? defaultDriverEarnings;
    this.reservations = restored?.reservations ?? [];
    this.userPreferences = {
      ...defaultPreferences,
      ...(restored?.userPreferences ?? {}),
    };

    this.identity = this.buildIdentitySnapshot();

    this.syncHealth = {
      nodeMode: 'Zero-Arc Mobile Client',
      status: 'synced',
      connectedPeers: 14,
      gossipLatencyMs: 240,
      lastCheckpointIso: new Date().toISOString(),
      queuedActionsCount: 0,
      dnaHash: 'uhC0k6Qm9Zp4Lx2Nv8Bt5Wr1Yk3Hs7Df0Gc4Ej2Am8Pn5Qr',
    };

    this.startAmbientDriverMotion();
  }

  private buildIdentitySnapshot(): LairIdentity {
    const alliance = this.getAllianceSync(this.activeAllianceId);
    const isVerifiedWoman = this.userPreferences.riderProfile === 'verified_woman';
    const stewardAttestation: StewardAttestation | null = isVerifiedWoman
      ? {
          verified: false,
          badgeLabel: 'Demo attestation',
          stewardName: 'Maya Patel (Co-op Steward)',
          allianceName: alliance.name,
          issuedAt: '12 Jan 2026',
          attestationHash: generateDeterministicHash(
            `steward-attest-woman-${alliance.id}-uhCAk8vN3`,
            'uhCkk'
          ),
          storedLocally: false,
        }
      : null;

    return {
      displayName: isVerifiedWoman ? 'Hannah Bennett' : 'Oliver Bennett',
      avatarUrl: isVerifiedWoman ? AVATARS.claire : AVATARS.callum,
      peerRating: 4.96,
      totalPeerTrips: 48,
      memberSince: 'May 2024',
      agentPubKey: 'uhCAk8vN3rP9mQ2wX5yZ7bC1dE4fG6hJ8kL0mN3pQ5rS7tU9',
      lairKeystoreVersion: 'Simulation only',
      deviceLabel: 'Simulated device',
      verifiedByAlliance: alliance.name,
      riderProfile: this.userPreferences.riderProfile,
      stewardAttestation,
    };
  }

  private loadPersistedState(): PersistedState | null {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && Array.isArray(parsed.wallet?.receipts) && parsed.driverEarnings && parsed.activeAllianceId) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  private persistState(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const payload: PersistedState = {
        activeAllianceId: this.activeAllianceId,
        wallet: this.wallet,
        driverEarnings: this.driverEarnings,
        reservations: this.reservations,
        userPreferences: this.userPreferences,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }

  private emit(event: AdapterEvent): void {
    this.listeners.forEach((listener) => {
      try {
        listener(event);
      } catch {
        // Keep other listeners resilient
      }
    });
  }

  private getLatencyMs(): number {
    switch (this.latencyProfile) {
      case 'instant':
        return 45;
      case 'normal':
        return 220;
      case 'slow':
        return 1250;
      case 'offline':
        return 350;
    }
  }

  private async simulatePeerFetch(): Promise<void> {
    const ms = this.getLatencyMs();
    if (this.latencyProfile === 'slow') {
      this.syncHealth = {
        ...this.syncHealth,
        status: 'syncing',
        gossipLatencyMs: ms,
      };
      this.emit({ type: 'sync_updated', health: { ...this.syncHealth } });
    }
    await new Promise((resolve) => setTimeout(resolve, ms));
    if (this.latencyProfile !== 'offline') {
      this.syncHealth = {
        ...this.syncHealth,
        status: 'synced',
        gossipLatencyMs: ms,
        lastCheckpointIso: new Date().toISOString(),
      };
      this.emit({ type: 'sync_updated', health: { ...this.syncHealth } });
    }
  }

  private driverProgress: Record<string, number> = {};

  private startAmbientDriverMotion(): void {
    if (this.roamTimer) clearInterval(this.roamTimer);
    const baseOffsets = [0.08, 0.36, 0.56, 0.28, 0.42, 0.84];
    const speeds = [0.0055, 0.0048, 0.005, 0.0044, 0.0052, 0.0046];

    this.roamTimer = setInterval(() => {
      const drivers = this.driversByAlliance[this.activeAllianceId];
      if (!drivers) return;
      const corridors =
        DRIVER_ROAD_CORRIDORS[this.activeAllianceId] ?? DRIVER_ROAD_CORRIDORS['lancaster-coop'];

      const updated = drivers.map((drv, idx) => {
        if (this.activeTrip?.driver?.id === drv.id && this.activeTrip.phase !== 'arrived_settled') {
          return drv;
        }
        const corridor = corridors[idx % corridors.length];
        const prevProg = this.driverProgress[drv.id] ?? baseOffsets[idx % baseOffsets.length];
        const nextProg = (prevProg + speeds[idx % speeds.length]) % 1;
        this.driverProgress[drv.id] = nextProg;

        const sampled = sampleRoadCorridor(corridor, nextProg);
        return {
          ...drv,
          position: sampled.position,
          heading: sampled.heading,
        };
      });

      this.driversByAlliance[this.activeAllianceId] = updated;
      this.emit({ type: 'drivers_updated', drivers: updated });
    }, 650);
  }

  private getAllianceSync(allianceId: string): RegionalAlliance {
    return (
      REGIONAL_ALLIANCES.find((a) => a.id === allianceId) ?? REGIONAL_ALLIANCES[0]
    );
  }

  async getIdentity(): Promise<LairIdentity> {
    this.identity = this.buildIdentitySnapshot();
    return { ...this.identity };
  }

  async getUserPreferences(): Promise<UserPreferences> {
    return { ...this.userPreferences };
  }

  async updateUserPreferences(patch: Partial<UserPreferences>): Promise<UserPreferences> {
    const prevProfile = this.userPreferences.riderProfile;
    this.userPreferences = {
      ...this.userPreferences,
      ...patch,
    };
    if (this.userPreferences.riderProfile === 'standard') {
      this.userPreferences.alwaysPreferWomenDrivers = false;
      this.userPreferences.simulateNoWomenDriversNearby = false;
    }
    this.persistState();
    this.emit({ type: 'preferences_updated', preferences: { ...this.userPreferences } });
    if (prevProfile !== this.userPreferences.riderProfile) {
      this.identity = this.buildIdentitySnapshot();
      this.emit({ type: 'identity_updated', identity: { ...this.identity } });
    }
    return { ...this.userPreferences };
  }

  async getRecentCoopPeers(): Promise<CoPassengerPeer[]> {
    return RECENT_COOP_PEERS.map((p) => ({ ...p }));
  }

  async getSyncHealth(): Promise<PeerSyncHealth> {
    return { ...this.syncHealth };
  }

  getLatencyProfile(): LatencyProfile {
    return this.latencyProfile;
  }

  setLatencyProfile(profile: LatencyProfile): void {
    this.latencyProfile = profile;
    if (profile === 'offline' && this.activeTrip?.phase === 'searching') {
      void this.cancelActiveTrip();
    }
    const alliance = this.getAllianceSync(this.activeAllianceId);

    if (profile === 'offline') {
      this.syncHealth = {
        ...this.syncHealth,
        status: 'reconnecting',
        connectedPeers: 0,
        gossipLatencyMs: 0,
        queuedActionsCount: Math.max(1, this.syncHealth.queuedActionsCount),
      };
    } else {
      const ms = profile === 'instant' ? 45 : profile === 'normal' ? 240 : 1280;
      this.syncHealth = {
        ...this.syncHealth,
        status: profile === 'slow' ? 'syncing' : 'synced',
        connectedPeers: Math.min(24, Math.max(8, Math.round(alliance.activePeersCount / 4))),
        gossipLatencyMs: ms,
        queuedActionsCount: 0,
        lastCheckpointIso: new Date().toISOString(),
      };
    }

    this.emit({ type: 'sync_updated', health: { ...this.syncHealth } });
  }

  async triggerManualPeerSync(): Promise<PeerSyncHealth> {
    if (this.latencyProfile === 'offline') {
      this.latencyProfile = 'normal';
    }
    this.syncHealth = { ...this.syncHealth, status: 'syncing' };
    this.emit({ type: 'sync_updated', health: { ...this.syncHealth } });
    await new Promise((r) => setTimeout(r, 420));
    this.syncHealth = {
      ...this.syncHealth,
      status: 'synced',
      connectedPeers: 16,
      gossipLatencyMs: 195,
      queuedActionsCount: 0,
      lastCheckpointIso: new Date().toISOString(),
    };
    this.emit({ type: 'sync_updated', health: { ...this.syncHealth } });
    return { ...this.syncHealth };
  }

  async getRegionalAlliances(): Promise<RegionalAlliance[]> {
    return REGIONAL_ALLIANCES;
  }

  async getActiveAlliance(): Promise<RegionalAlliance> {
    return this.getAllianceSync(this.activeAllianceId);
  }

  async switchRegionalAlliance(allianceId: string): Promise<RegionalAlliance> {
    await this.simulatePeerFetch();
    const alliance = this.getAllianceSync(allianceId);
    this.activeAllianceId = alliance.id;
    this.persistState();
    this.emit({
      type: 'drivers_updated',
      drivers: this.driversByAlliance[alliance.id],
    });
    return alliance;
  }

  async getSavedPlaces(allianceId: string): Promise<SavedPlace[]> {
    return SAVED_PLACES_BY_ALLIANCE[allianceId] ?? SAVED_PLACES_BY_ALLIANCE['lancaster-coop'];
  }

  async searchLocations(allianceId: string, query: string): Promise<LocationOption[]> {
    const list = LOCATIONS_BY_ALLIANCE[allianceId] ?? LOCATIONS_BY_ALLIANCE['lancaster-coop'];
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return list;
    return list.filter(
      (loc) =>
        loc.name.toLowerCase().includes(trimmed) ||
        loc.address.toLowerCase().includes(trimmed)
    );
  }

  async getDefaultPickup(allianceId: string): Promise<LocationOption> {
    const list = LOCATIONS_BY_ALLIANCE[allianceId] ?? LOCATIONS_BY_ALLIANCE['lancaster-coop'];
    return list[0];
  }

  reverseGeocode(allianceId: string, coords: GeoPoint): LocationOption {
    const anchors =
      STREET_ANCHORS_BY_ALLIANCE[allianceId] ?? STREET_ANCHORS_BY_ALLIANCE['lancaster-coop'];
    const resolved = reverseGeocodeLocation(coords, anchors);
    return {
      id: `pin-${Math.round(coords.lat * 10000)}-${Math.round(coords.lng * 10000)}`,
      allianceId,
      name: resolved.name,
      address: resolved.address,
      coords,
      category: 'landmark',
    };
  }

  async getNearbyDrivers(allianceId: string): Promise<PeerDriver[]> {
    await this.simulatePeerFetch();
    return [...(this.driversByAlliance[allianceId] ?? [])];
  }

  async quoteTrip(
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
  ) {
    await this.simulatePeerFetch();
    const alliance = this.getAllianceSync(this.activeAllianceId);
    const stops = (options?.stops ?? []).slice(0, 3);
    const waypoints = [pickup.coords, ...stops.map((s) => s.coords), dropoff.coords];
    const multiRoute = buildMultiStopRoute(waypoints, 18);
    const distanceKm = multiRoute.totalDistanceKm;
    const durationMin = multiRoute.totalDurationMin;
    const legDistancesKm = multiRoute.legs.map((l) => l.distanceKm);
    const drivers = this.driversByAlliance[alliance.id] ?? [];

    const rideShareMode: RideShareMode = options?.rideShareMode ?? 'private';
    const poolSeats: 1 | 2 = options?.poolSeats ?? 1;

    const driverQuotes = drivers
      .map((driver) => ({
        driver,
        breakdown: calculateSmartAgreementFare(distanceKm, durationMin, alliance.priceSheet, {
          applyVouchers: options?.applyVouchers,
          availableVoucherKm: this.wallet.serviceUnitKmBalance,
          availableVoucherMin: this.wallet.serviceUnitMinBalance,
          driverRateMultiplier: driver.rateMultiplier,
          stopCount: stops.length,
          flexibleWindow: options?.flexibleWindow,
          rideShareMode,
          poolSeats,
        }),
      }))
      .sort((a, b) => a.driver.etaMinutes - b.driver.etaMinutes);

    const womenDriversAvailableNearby =
      !this.userPreferences.simulateNoWomenDriversNearby &&
      driverQuotes.some((q) => q.driver.isVerifiedWomanDriver && q.driver.etaMinutes <= 10);

    const preferredPool =
      options?.preferWomanDriver && womenDriversAvailableNearby
        ? driverQuotes.filter((q) => q.driver.isVerifiedWomanDriver)
        : driverQuotes;

    const selectedQuote =
      driverQuotes.find((q) => q.driver.id === options?.driverId) ??
      preferredPool[0] ??
      driverQuotes[0];

    return {
      distanceKm,
      durationMin,
      routePolyline: multiRoute.polyline,
      legEndProgress: multiRoute.legEndProgress,
      legDistancesKm,
      breakdown: selectedQuote.breakdown,
      driverQuotes,
      womenDriversAvailableNearby,
      extendedWomanDriverEtaMin: 14,
    };
  }

  async requestRide(params: {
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
  }): Promise<ActiveTrip> {
    if (this.latencyProfile === 'offline') throw new Error('Reconnect to request a ride');
    if (this.activeTrip) throw new Error('Ride already active');
    this.clearActiveTimers();

    const alliance = this.getAllianceSync(this.activeAllianceId);
    const stops = (params.stops ?? []).slice(0, 3);
    const waypoints = [params.pickup.coords, ...stops.map((s) => s.coords), params.dropoff.coords];
    const multiRoute = buildMultiStopRoute(waypoints, 18);
    const distanceKm = multiRoute.totalDistanceKm;
    const durationMin = multiRoute.totalDurationMin;
    const legDistancesKm = multiRoute.legs.map((l) => l.distanceKm);
    const drivers = this.driversByAlliance[alliance.id] ?? [];

    const preferWomanDriver = Boolean(params.preferWomanDriver);
    const candidateDrivers = preferWomanDriver
      ? drivers.filter((d) => d.isVerifiedWomanDriver)
      : drivers;

    const chosenDriver =
      drivers.find((d) => d.id === params.preferredDriverId) ??
      [...(candidateDrivers.length > 0 ? candidateDrivers : drivers)].sort(
        (a, b) => a.etaMinutes - b.etaMinutes
      )[0];

    const rideShareMode: RideShareMode = params.rideShareMode ?? 'private';
    const poolSeats: 1 | 2 = params.poolSeats ?? 1;

    const quotedBreakdown = calculateSmartAgreementFare(
      distanceKm,
      durationMin,
      alliance.priceSheet,
      {
        applyVouchers: params.applyVouchers,
        availableVoucherKm: this.wallet.serviceUnitKmBalance,
        availableVoucherMin: this.wallet.serviceUnitMinBalance,
        driverRateMultiplier: chosenDriver.rateMultiplier,
        stopCount: stops.length,
        rideShareMode,
        poolSeats,
      }
    );

    const approachPolyline = buildRoutePolyline(chosenDriver.position, params.pickup.coords, 18);
    const pinCode = String(1000 + ((Date.now() % 8999) | 0));
    const etaMinutes = params.allowExtendedWomenWait ? 14 : chosenDriver.etaMinutes;

    const modeNote =
      rideShareMode === 'coop_pool'
        ? `Co-op Share (${poolSeats} ${poolSeats === 1 ? 'seat' : 'seats'}) matched with nearby verified co-op peers.`
        : preferWomanDriver
        ? `Matching with a verified woman co-op driver in ${alliance.name}.`
        : stops.length > 0
        ? `Broadcasting ${stops.length}-stop peer request to ${alliance.name} drivers nearby.`
        : `Broadcasting direct peer request to ${alliance.name} drivers nearby.`;

    const trip: ActiveTrip = {
      id: `trip-${Date.now()}`,
      allianceId: alliance.id,
      allianceName: alliance.name,
      phase: 'searching',
      pickup: params.pickup,
      stops,
      dropoff: params.dropoff,
      routePolyline: multiRoute.polyline,
      legEndProgress: multiRoute.legEndProgress,
      legDistancesKm,
      currentLegIndex: 0,
      stopState: 'en_route',
      stopWaitRemainingSec: 180,
      completedStopIds: [],
      driverApproachPolyline: approachPolyline,
      driver: null,
      driverPosition: chosenDriver.position,
      driverHeading: chosenDriver.heading,
      driverEtaSeconds: etaMinutes * 60,
      pinCode,
      quotedBreakdown,
      liveMeter: calculateLiveMeterSnapshot(
        distanceKm,
        durationMin,
        0,
        0,
        alliance.priceSheet,
        chosenDriver.rateMultiplier,
        stops.length
      ),
      messages: [
        {
          id: `msg-sys-${Date.now()}`,
          sender: 'system',
          text: modeNote,
          timestamp: new Date().toLocaleTimeString('en-GB', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ],
      receipt: null,
      startedAt: new Date().toISOString(),
      matchingMode: params.matchingMode,
      appliedVouchers: Boolean(params.applyVouchers),
      rideShareMode,
      poolSeats,
      fareSplit: params.fareSplit ? { ...params.fareSplit, participants: params.fareSplit.participants.map((p) => ({ ...p })) } : null,
      preferWomanDriver,
    };

    this.activeTrip = trip;
    this.pendingDriver = chosenDriver;
    this.emit({ type: 'trip_updated', trip: { ...trip } });

    const discoverDelay = this.latencyProfile === 'slow' ? 2400 : 1500;
    this.discoveryTimer = setTimeout(() => {
      if (!this.activeTrip || this.activeTrip.id !== trip.id || this.activeTrip.phase !== 'searching') {
        return;
      }
      this.enterDriverEnRoute(chosenDriver);
    }, discoverDelay);

    return { ...trip };
  }

  async updateActiveTripFareSplit(split: FareSplitState): Promise<ActiveTrip | null> {
    if (!this.activeTrip) return null;
    this.activeTrip = {
      ...this.activeTrip,
      fareSplit: {
        ...split,
        participants: split.participants.map((p) => ({ ...p })),
      },
    };
    this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });
    return { ...this.activeTrip };
  }

  async simulateAcceptAllPendingSplits(): Promise<ActiveTrip | null> {
    if (!this.activeTrip || !this.activeTrip.fareSplit) return this.activeTrip;
    const updatedParticipants = this.activeTrip.fareSplit.participants.map((p) => ({
      ...p,
      status: 'accepted' as const,
    }));
    this.activeTrip = {
      ...this.activeTrip,
      fareSplit: {
        ...this.activeTrip.fareSplit,
        participants: updatedParticipants,
      },
      messages: [
        ...this.activeTrip.messages,
        {
          id: `msg-split-ok-${Date.now()}`,
          sender: 'system',
          text: 'All co-passengers accepted and co-signed the Split Smart Agreement.',
          timestamp: new Date().toLocaleTimeString('en-GB', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ],
    };
    this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });
    return { ...this.activeTrip };
  }

  async getUpcomingReservations(): Promise<ReservedRide[]> {
    return [...this.reservations].sort(
      (a, b) => new Date(a.recommendedPickupIso).getTime() - new Date(b.recommendedPickupIso).getTime()
    );
  }

  async reserveRide(params: {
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
  }): Promise<ReservedRide> {
    await this.simulatePeerFetch();
    const alliance = this.getAllianceSync(this.activeAllianceId);
    const stops = (params.stops ?? []).slice(0, 3);
    const waypoints = [params.pickup.coords, ...stops.map((s) => s.coords), params.dropoff.coords];
    const multiRoute = buildMultiStopRoute(waypoints, 18);
    const drivers = this.driversByAlliance[alliance.id] ?? [];

    const candidateDrivers = params.preferWomanDriver
      ? drivers.filter((d) => d.isVerifiedWomanDriver)
      : drivers;

    const chosenDriver =
      drivers.find((d) => d.id === params.preferredDriverId) ??
      [...(candidateDrivers.length > 0 ? candidateDrivers : drivers)].sort(
        (a, b) => a.etaMinutes - b.etaMinutes
      )[0];

    const lockedBreakdown = calculateSmartAgreementFare(
      multiRoute.totalDistanceKm,
      multiRoute.totalDurationMin,
      alliance.priceSheet,
      {
        applyVouchers: params.applyVouchers,
        availableVoucherKm: this.wallet.serviceUnitKmBalance,
        availableVoucherMin: this.wallet.serviceUnitMinBalance,
        driverRateMultiplier: chosenDriver.rateMultiplier,
        stopCount: stops.length,
        flexibleWindow: params.schedule.flexibleWindow,
        rideShareMode: params.rideShareMode ?? 'private',
        poolSeats: params.poolSeats ?? 1,
      }
    );

    const recommendedPickupIso =
      params.schedule.mode === 'arrive_by'
        ? calculateRecommendedPickupTime(
            params.schedule.scheduledIso,
            multiRoute.totalDurationMin,
            10
          ).toISOString()
        : params.schedule.scheduledIso;

    const id = params.existingReservationId ?? `res-${Date.now().toString().slice(-6)}`;
    const reservation: ReservedRide = {
      id,
      allianceId: alliance.id,
      allianceName: alliance.name,
      pickup: params.pickup,
      stops,
      dropoff: params.dropoff,
      schedule: { ...params.schedule },
      recommendedPickupIso,
      distanceKm: multiRoute.totalDistanceKm,
      durationMin: multiRoute.totalDurationMin,
      lockedBreakdown,
      inclusiveWaitMin: 15,
      freeCancelBeforeMin: 60,
      preMatchedDriver: chosenDriver,
      driverMatchStatus: 'pre_matched',
      agreementHash: generateDeterministicHash(`${id}-${chosenDriver.agentPubKey}`, 'uhCkk'),
      createdAt: new Date().toISOString(),
    };

    const withoutPrev = this.reservations.filter((r) => r.id !== id);
    this.reservations = [reservation, ...withoutPrev].sort(
      (a, b) => new Date(a.recommendedPickupIso).getTime() - new Date(b.recommendedPickupIso).getTime()
    );
    this.persistState();
    this.emit({ type: 'reservations_updated', reservations: [...this.reservations] });
    return { ...reservation };
  }

  async cancelReservation(reservationId: string): Promise<void> {
    await this.simulatePeerFetch();
    this.reservations = this.reservations.filter((r) => r.id !== reservationId);
    this.persistState();
    this.emit({ type: 'reservations_updated', reservations: [...this.reservations] });
  }

  private pendingDriver?: PeerDriver;
  private discoveryTimer?: ReturnType<typeof setTimeout>;
  private clearActiveTimers(): void {
    clearTimeout(this.discoveryTimer);
    this.pendingDriver = undefined;
    if (this.tripTimer) {
      clearInterval(this.tripTimer);
      this.tripTimer = null;
    }
    if (this.stopWaitTimer) {
      clearInterval(this.stopWaitTimer);
      this.stopWaitTimer = null;
    }
  }

  private enterDriverEnRoute(driver: PeerDriver): void {
    this.pendingDriver = undefined;
    if (!this.activeTrip) return;
    const approach = this.activeTrip.driverApproachPolyline;
    const riderFirstName = this.buildIdentitySnapshot().displayName.split(' ')[0];
    const isExtendedEta = this.activeTrip.driverEtaSeconds >= 14 * 60;
    this.activeTrip = {
      ...this.activeTrip,
      phase: 'driver_en_route',
      driver,
      driverPosition: approach[0],
      driverHeading: calculateBearing(approach[0], approach[1] ?? this.activeTrip.pickup.coords),
      driverEtaSeconds: isExtendedEta ? 14 * 60 : Math.max(45, driver.etaMinutes * 45),
      messages: [
        ...this.activeTrip.messages,
        {
          id: `msg-drv-${Date.now()}`,
          sender: 'driver',
          text: `Hi ${riderFirstName}, ${driver.name.split(' ')[0]} here — on my way in the ${driver.vehicleColour.toLowerCase()} ${driver.vehicleModel}.`,
          timestamp: new Date().toLocaleTimeString('en-GB', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ],
    };
    this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });

    let step = 0;
    const totalSteps = 18;
    this.clearActiveTimers();
    this.tripTimer = setInterval(() => {
      if (!this.activeTrip || this.activeTrip.phase !== 'driver_en_route') {
        this.clearActiveTimers();
        return;
      }
      step += 1;
      const progress = Math.min(1, step / totalSteps);
      const prevPos = this.activeTrip.driverPosition ?? approach[0];
      const nextPos = interpolatePointOnRoute(approach, progress);
      const heading = calculateBearing(prevPos, nextPos);
      const remainingSec = Math.max(0, Math.round((1 - progress) * driver.etaMinutes * 45));

      this.activeTrip = {
        ...this.activeTrip,
        driverPosition: nextPos,
        driverHeading: heading,
        driverEtaSeconds: remainingSec,
      };
      this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });

      if (step >= totalSteps) {
        this.clearActiveTimers();
        this.enterInProgress();
      }
    }, 900);
  }

  private enterInProgress(): void {
    if (!this.activeTrip || !this.activeTrip.driver) return;
    const route = this.activeTrip.routePolyline;

    this.currentProgressTick = 0;
    this.activeTrip = {
      ...this.activeTrip,
      phase: 'in_progress',
      currentLegIndex: 0,
      stopState: 'en_route',
      stopWaitRemainingSec: 180,
      driverPosition: route[0],
      driverHeading: calculateBearing(route[0], route[1] ?? this.activeTrip.dropoff.coords),
      messages: [
        ...this.activeTrip.messages,
        {
          id: `msg-pin-${Date.now()}`,
          sender: 'system',
          text: `PIN ${this.activeTrip.pinCode} verified. Smart Agreement meter is now live.`,
          timestamp: new Date().toLocaleTimeString('en-GB', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ],
    };
    this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });
    this.startInProgressLoop();
  }

  private startInProgressLoop(): void {
    this.clearActiveTimers();
    const totalTicks = 24;

    this.tripTimer = setInterval(() => {
      if (
        !this.activeTrip ||
        this.activeTrip.phase !== 'in_progress' ||
        this.activeTrip.stopState !== 'en_route' ||
        !this.activeTrip.driver
      ) {
        if (this.tripTimer) clearInterval(this.tripTimer);
        return;
      }

      const alliance = this.getAllianceSync(this.activeTrip.allianceId);
      const route = this.activeTrip.routePolyline;
      this.currentProgressTick += 1;
      const progress = Math.min(1, this.currentProgressTick / totalTicks);

      // Check if we reached the current intermediate stop milestone
      const hasIntermediateStopAhead = this.activeTrip.currentLegIndex < this.activeTrip.stops.length;
      const legMilestone = this.activeTrip.legEndProgress[this.activeTrip.currentLegIndex] ?? 1;

      if (hasIntermediateStopAhead && progress >= legMilestone) {
        this.enterWaitingAtCurrentStop(legMilestone);
        return;
      }

      const prevPos = this.activeTrip.driverPosition ?? route[0];
      const nextPos = interpolatePointOnRoute(route, progress);
      const heading = calculateBearing(prevPos, nextPos);
      const plannedKm = this.activeTrip.quotedBreakdown.distanceKm;
      const plannedMin = this.activeTrip.quotedBreakdown.durationMin;

      const liveMeter = calculateLiveMeterSnapshot(
        plannedKm,
        plannedMin,
        progress,
        this.currentProgressTick * 15,
        alliance.priceSheet,
        this.activeTrip.driver.rateMultiplier,
        this.activeTrip.stops.length
      );

      this.activeTrip = {
        ...this.activeTrip,
        driverPosition: nextPos,
        driverHeading: heading,
        liveMeter,
      };
      this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });

      if (this.currentProgressTick >= totalTicks) {
        this.clearActiveTimers();
        this.completeAndSettleTrip();
      }
    }, 850);
  }

  private enterWaitingAtCurrentStop(stopProgress: number): void {
    if (!this.activeTrip || !this.activeTrip.driver) return;
    this.clearActiveTimers();

    const alliance = this.getAllianceSync(this.activeTrip.allianceId);
    const stopIdx = this.activeTrip.currentLegIndex;
    const stopLoc = this.activeTrip.stops[stopIdx];
    const totalTicks = 24;
    this.currentProgressTick = Math.max(1, Math.round(stopProgress * totalTicks));

    const liveMeter = calculateLiveMeterSnapshot(
      this.activeTrip.quotedBreakdown.distanceKm,
      this.activeTrip.quotedBreakdown.durationMin,
      stopProgress,
      this.currentProgressTick * 15,
      alliance.priceSheet,
      this.activeTrip.driver.rateMultiplier,
      this.activeTrip.stops.length
    );

    this.activeTrip = {
      ...this.activeTrip,
      stopState: 'waiting_at_stop',
      stopWaitRemainingSec: 180,
      driverPosition: stopLoc?.coords ?? interpolatePointOnRoute(this.activeTrip.routePolyline, stopProgress),
      liveMeter,
      messages: [
        ...this.activeTrip.messages,
        {
          id: `msg-stop-${Date.now()}`,
          sender: 'system',
          text: `Arrived at Stop ${stopIdx + 1} (${stopLoc?.name ?? 'Stop'}). 03:00 free wait timer started.`,
          timestamp: new Date().toLocaleTimeString('en-GB', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ],
    };
    this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });

    this.stopWaitTimer = setInterval(() => {
      if (!this.activeTrip || this.activeTrip.stopState !== 'waiting_at_stop') {
        if (this.stopWaitTimer) clearInterval(this.stopWaitTimer);
        return;
      }
      const nextWait = Math.max(0, this.activeTrip.stopWaitRemainingSec - 1);
      this.activeTrip = {
        ...this.activeTrip,
        stopWaitRemainingSec: nextWait,
      };
      this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });
    }, 1000);
  }

  async continueFromStop(): Promise<ActiveTrip | null> {
    if (!this.activeTrip || this.activeTrip.phase !== 'in_progress') return this.activeTrip;
    if (this.activeTrip.stopState !== 'waiting_at_stop') return this.activeTrip;

    this.clearActiveTimers();
    const finishedStop = this.activeTrip.stops[this.activeTrip.currentLegIndex];
    const nextLegIndex = this.activeTrip.currentLegIndex + 1;
    const nextTargetLabel =
      nextLegIndex < this.activeTrip.stops.length
        ? `Stop ${nextLegIndex + 1} · ${this.activeTrip.stops[nextLegIndex].name}`
        : `Final Drop-off · ${this.activeTrip.dropoff.name}`;

    this.activeTrip = {
      ...this.activeTrip,
      currentLegIndex: nextLegIndex,
      stopState: 'en_route',
      stopWaitRemainingSec: 180,
      completedStopIds: finishedStop
        ? [...this.activeTrip.completedStopIds, finishedStop.id]
        : this.activeTrip.completedStopIds,
      messages: [
        ...this.activeTrip.messages,
        {
          id: `msg-cont-${Date.now()}`,
          sender: 'system',
          text: `Departed Stop ${nextLegIndex}. Continuing to ${nextTargetLabel}.`,
          timestamp: new Date().toLocaleTimeString('en-GB', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ],
    };
    this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });
    this.startInProgressLoop();
    return { ...this.activeTrip };
  }

  private completeAndSettleTrip(): void {
    if (!this.activeTrip || !this.activeTrip.driver) return;
    const alliance = this.getAllianceSync(this.activeTrip.allianceId);
    const finalBreakdown = calculateSmartAgreementFare(
      this.activeTrip.quotedBreakdown.distanceKm,
      this.activeTrip.quotedBreakdown.durationMin,
      alliance.priceSheet,
      {
        applyVouchers: this.activeTrip.appliedVouchers,
        availableVoucherKm: this.wallet.serviceUnitKmBalance,
        availableVoucherMin: this.wallet.serviceUnitMinBalance,
        driverRateMultiplier: this.activeTrip.driver.rateMultiplier,
        stopCount: this.activeTrip.stops.length,
        rideShareMode: this.activeTrip.rideShareMode,
        poolSeats: this.activeTrip.poolSeats,
      }
    );

    let splitParties: RaveSplitParty[] | undefined;
    let personalShareSettled = finalBreakdown.totalPaymentUnits;

    if (
      this.activeTrip.fareSplit?.enabled &&
      this.activeTrip.fareSplit.participants.length > 1
    ) {
      const exitLabels = [
        ...this.activeTrip.stops.map((s, idx) => `Stop ${idx + 1} · ${s.name}`),
        `Final · ${this.activeTrip.dropoff.name}`,
      ];
      const splitCalc = calculateFareSplit(
        finalBreakdown.totalPaymentUnits,
        this.activeTrip.fareSplit.participants,
        this.activeTrip.fareSplit.mode,
        this.activeTrip.legDistancesKm,
        exitLabels
      );
      if (splitCalc.isValid) {
        splitParties = splitCalc.shares.map((sh) => ({
          id: sh.id,
          name: sh.name,
          agentPubKey: sh.agentPubKey,
          isSelf: sh.isSelf,
          percent: sh.percent,
          settledAmount: sh.amount,
          exitLabel: this.activeTrip?.fareSplit?.mode === 'by_stop' ? sh.exitLabel : undefined,
          status: sh.status === 'accepted' || sh.isSelf ? 'settled' : 'pending_peer_sync',
        }));
        personalShareSettled = splitCalc.selfShareAmount;
      }
    }

    const receiptId = `rave-${Date.now().toString().slice(-6)}`;
    const receipt: RaveReceipt = {
      id: receiptId,
      type: 'trip_settlement',
      agreementHash: generateDeterministicHash(
        `${receiptId}-${this.activeTrip.driver.agentPubKey}`,
        'uhCkk'
      ),
      entryHash: generateDeterministicHash(`entry-${receiptId}-${finalBreakdown.totalPaymentUnits}`, 'uhCEk'),
      allianceId: alliance.id,
      allianceName: alliance.name,
      createdAt: new Date().toISOString(),
      counterpartyName: this.activeTrip.driver.name,
      counterpartyKey: this.activeTrip.driver.agentPubKey,
      pickupLabel: this.activeTrip.pickup.name,
      dropoffLabel: this.activeTrip.dropoff.name,
      stopLabels: this.activeTrip.stops.map((s) => s.name),
      distanceKm: finalBreakdown.distanceKm,
      durationMin: finalBreakdown.durationMin,
      breakdown: finalBreakdown,
      tipAmount: 0,
      totalSettled: finalBreakdown.totalPaymentUnits,
      rideShareMode: this.activeTrip.rideShareMode,
      poolSeats: this.activeTrip.poolSeats,
      splitParties,
      personalShareSettled: splitParties ? personalShareSettled : undefined,
      signedByRider: false,
      signedByDriver: false,
      status: this.latencyProfile === 'offline' ? 'pending_peer_sync' : 'simulated',
    };

    // Deduct user's personal share (or full fare if solo) from Unyt Multi-Unit Wallet
    this.wallet = {
      ...this.wallet,
      paymentUnitsBalance: Math.max(
        0,
        roundCurrency(this.wallet.paymentUnitsBalance - personalShareSettled)
      ),
      serviceUnitKmBalance: Math.max(
        0,
        Math.round((this.wallet.serviceUnitKmBalance - finalBreakdown.voucherKmApplied) * 100) / 100
      ),
      serviceUnitMinBalance: Math.max(
        0,
        Math.round((this.wallet.serviceUnitMinBalance - finalBreakdown.voucherMinApplied) * 10) / 10
      ),
      receipts: [receipt, ...this.wallet.receipts],
    };

    this.activeTrip = {
      ...this.activeTrip,
      phase: 'arrived_settled',
      stopState: 'en_route',
      driverPosition: this.activeTrip.dropoff.coords,
      liveMeter: {
        elapsedSec: Math.round(finalBreakdown.durationMin * 60),
        accumulatedKm: finalBreakdown.distanceKm,
        accumulatedMin: finalBreakdown.durationMin,
        progressRatio: 1,
        liveBreakdown: finalBreakdown,
      },
      receipt,
    };

    this.persistState();
    this.emit({ type: 'wallet_updated', wallet: { ...this.wallet } });
    this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });
  }

  async getActiveTrip(): Promise<ActiveTrip | null> {
    return this.activeTrip ? { ...this.activeTrip } : null;
  }

  async sendTripMessage(text: string): Promise<ActiveTrip | null> {
    if (!this.activeTrip || !text.trim()) return this.activeTrip;
    const riderMsg = {
      id: `msg-rdr-${Date.now()}`,
      sender: 'rider' as const,
      text: text.trim(),
      timestamp: new Date().toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
    this.activeTrip = {
      ...this.activeTrip,
      messages: [...this.activeTrip.messages, riderMsg],
    };
    this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });

    const driverFirstName = this.activeTrip.driver?.name.split(' ')[0] ?? 'Driver';
    setTimeout(() => {
      if (!this.activeTrip || this.activeTrip.phase === 'arrived_settled') return;
      this.activeTrip = {
        ...this.activeTrip,
        messages: [
          ...this.activeTrip.messages,
          {
            id: `msg-drv-reply-${Date.now()}`,
            sender: 'driver',
            text: `Got it, thanks! See you shortly — ${driverFirstName}.`,
            timestamp: new Date().toLocaleTimeString('en-GB', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ],
      };
      this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });
    }, 900);

    return { ...this.activeTrip };
  }

  async cancelActiveTrip(): Promise<void> {
    this.clearActiveTimers();
    this.activeTrip = null;
    this.emit({ type: 'trip_updated', trip: null });
  }

  async advanceTripPhaseForDemo(): Promise<ActiveTrip | null> {
    if (!this.activeTrip) return null;

    if (this.activeTrip.phase === 'searching') {
      const driver = this.pendingDriver;
      if (!driver) return null;
      this.clearActiveTimers();
      this.enterDriverEnRoute(driver);
    } else if (this.activeTrip.phase === 'driver_en_route') {
      this.clearActiveTimers();
      this.enterInProgress();
    } else if (this.activeTrip.phase === 'in_progress') {
      if (this.activeTrip.stopState === 'waiting_at_stop') {
        await this.continueFromStop();
      } else if (this.activeTrip.currentLegIndex < this.activeTrip.stops.length) {
        const milestone = this.activeTrip.legEndProgress[this.activeTrip.currentLegIndex] ?? 0.5;
        this.enterWaitingAtCurrentStop(milestone);
      } else {
        this.clearActiveTimers();
        this.completeAndSettleTrip();
      }
    }
    return this.activeTrip ? { ...this.activeTrip } : null;
  }

  async submitRatingAndTip(
    receiptId: string,
    rating: number,
    tipAmount: number,
    endorsements?: string[]
  ): Promise<RaveReceipt> {
    await this.simulatePeerFetch();
    const cleanTip = Math.max(0, roundCurrency(tipAmount));
    let updatedReceipt: RaveReceipt | null = null;

    const receipts = this.wallet.receipts.map((item) => {
      if (item.id !== receiptId) return item;
      const tipDiff = roundCurrency(cleanTip - item.tipAmount);
      if (tipDiff > 0) {
        this.wallet.paymentUnitsBalance = Math.max(
          0,
          roundCurrency(this.wallet.paymentUnitsBalance - tipDiff)
        );
      }
      updatedReceipt = {
        ...item,
        ratingGiven: rating,
        endorsementsGiven: endorsements ?? item.endorsementsGiven ?? [],
        tipAmount: cleanTip,
        totalSettled: roundCurrency(item.breakdown.totalPaymentUnits + cleanTip),
        personalShareSettled:
          item.personalShareSettled != null
            ? roundCurrency(item.personalShareSettled + tipDiff)
            : undefined,
      };
      return updatedReceipt;
    });

    this.wallet = { ...this.wallet, receipts };
    if (this.activeTrip?.receipt?.id === receiptId && updatedReceipt) {
      this.activeTrip = { ...this.activeTrip, receipt: updatedReceipt };
      this.emit({ type: 'trip_updated', trip: { ...this.activeTrip } });
    }

    this.persistState();
    this.emit({ type: 'wallet_updated', wallet: { ...this.wallet } });
    if (!updatedReceipt) {
      throw new Error('Receipt not found');
    }
    return updatedReceipt;
  }

  clearCompletedTrip(): void {
    this.clearActiveTimers();
    this.activeTrip = null;
    this.emit({ type: 'trip_updated', trip: null });
  }

  // --- Driver Mode Implementation ---

  getDriverOnlineStatus(): boolean {
    return this.driverOnline;
  }

  async setDriverOnline(online: boolean): Promise<boolean> {
    await this.simulatePeerFetch();
    this.driverOnline = online;

    if (!online) {
      if (this.incomingSpawnTimer) clearTimeout(this.incomingSpawnTimer);
      if (this.incomingCountdownTimer) clearInterval(this.incomingCountdownTimer);
      this.incomingRequest = null;
      this.emit({ type: 'driver_request_received', request: null });
    } else if (!this.driverActiveJob) {
      this.scheduleIncomingRequest(1600);
    }
    return this.driverOnline;
  }

  private scheduleIncomingRequest(delayMs: number): void {
    if (this.incomingSpawnTimer) clearTimeout(this.incomingSpawnTimer);
    this.incomingSpawnTimer = setTimeout(() => {
      if (!this.driverOnline || this.driverActiveJob || this.incomingRequest) return;
      this.triggerSimulatedIncomingRequest();
    }, delayMs);
  }

  private offerDeadline = 0;
  private offerSequence = 0;

  triggerSimulatedIncomingRequest(): void {
    if (!this.driverOnline || this.driverActiveJob || this.incomingRequest) return;
    const alliance = this.getAllianceSync(this.activeAllianceId);
    const locations = LOCATIONS_BY_ALLIANCE[alliance.id] ?? LOCATIONS_BY_ALLIANCE['lancaster-coop'];
    const pickup = locations[1] ?? locations[0];
    const dropoff = locations[2] ?? locations[locations.length - 1];
    const tripDistanceKm = calculateDistanceKm(pickup.coords, dropoff.coords);
    const estimatedDurationMin = estimateDurationMinutes(tripDistanceKm);
    const estimatedBreakdown = calculateSmartAgreementFare(
      tripDistanceKm,
      estimatedDurationMin,
      alliance.priceSheet
    );

    const riders = [
      {
        name: 'Hannah Mercer',
        rating: 4.94,
        key: 'uhCAk5Hm2Lp8Qr4St6Uv9Wx1Yz3Ab5Cd7Ef',
        isWoman: true,
      },
      {
        name: 'Samir Qureshi',
        rating: 4.98,
        key: 'uhCAk8Sq4Nr9Pt2Vx5Wz8Ab1Cd4Ef7Gh0Jk',
        isWoman: false,
      },
      {
        name: 'Freya Lindholm',
        rating: 4.91,
        key: 'uhCAk2Fl7Km3Np6Qr9St2Uv5Wx8Yz1Ab4Cd',
        isWoman: true,
      },
      {
        name: 'Samira Khan',
        rating: 4.97,
        key: 'uhCAk3Sm8Kh2Np5Qr8St1Uv4Wx7Yz0Ab3Cd',
        isWoman: true,
      },
    ];
    const womenPrefEnabled = this.userPreferences.driverWomenRiderPreference;
    const pool = womenPrefEnabled ? riders.filter((r) => r.isWoman) : riders;
    const rider = pool[Math.floor(Date.now() / 1000) % pool.length];

    const request: IncomingRideRequest = {
      id: `req-${++this.offerSequence}`,
      allianceId: alliance.id,
      riderName: rider.name,
      riderRating: rider.rating,
      riderAgentKey: rider.key,
      pickupName: pickup.name,
      pickupAddress: pickup.address,
      dropoffName: dropoff.name,
      dropoffAddress: dropoff.address,
      pickupDistanceKm: 1.4,
      tripDistanceKm,
      estimatedDurationMin,
      estimatedBreakdown,
      secondsRemaining: 20,
      totalCountdownSeconds: 20,
      riderIsVerifiedWoman: rider.isWoman,
      womenPreferenceMatch: womenPrefEnabled && rider.isWoman,
    };

    this.offerDeadline = performance.now() + request.secondsRemaining * 1000;
    this.incomingRequest = request;
    this.emit({ type: 'driver_request_received', request: { ...request } });

    if (this.incomingCountdownTimer) clearInterval(this.incomingCountdownTimer);
    this.incomingCountdownTimer = setInterval(() => {
      if (!this.incomingRequest) {
        if (this.incomingCountdownTimer) clearInterval(this.incomingCountdownTimer);
        return;
      }
      const nextSec = Math.ceil((this.offerDeadline - performance.now()) / 1000);
      if (nextSec <= 0) {
        if (this.incomingCountdownTimer) clearInterval(this.incomingCountdownTimer);
        this.incomingRequest = null;
        this.emit({ type: 'driver_request_received', request: null });
        if (this.driverOnline) this.scheduleIncomingRequest(4500);
        return;
      }
      this.incomingRequest = { ...this.incomingRequest, secondsRemaining: nextSec };
      this.emit({ type: 'driver_request_received', request: { ...this.incomingRequest } });
    }, 1000);
  }

  getIncomingRideRequest(): IncomingRideRequest | null {
    return this.incomingRequest ? { ...this.incomingRequest } : null;
  }

  getDriverActiveJob(): DriverActiveJob | null {
    return this.driverActiveJob ? { ...this.driverActiveJob } : null;
  }

  async acceptIncomingRequest(requestId: string): Promise<DriverActiveJob | null> {
    if (!this.driverOnline || this.driverActiveJob || this.latencyProfile === 'offline') return null;
    if (performance.now() >= this.offerDeadline) return null;
    if (!this.incomingRequest || this.incomingRequest.id !== requestId) return null;
    if (this.incomingCountdownTimer) clearInterval(this.incomingCountdownTimer);

    const job: DriverActiveJob = {
      request: { ...this.incomingRequest },
      stage: 'heading_to_pickup',
      progress: 0.25,
      pinVerified: false,
    };
    this.incomingRequest = null;
    this.driverActiveJob = job;

    this.emit({ type: 'driver_request_received', request: null });
    this.emit({ type: 'driver_job_updated', job: { ...job } });
    return { ...job };
  }

  async declineIncomingRequest(requestId: string): Promise<void> {
    if (this.incomingRequest?.id !== requestId) return;
    if (this.incomingCountdownTimer) clearInterval(this.incomingCountdownTimer);
    this.incomingRequest = null;
    this.emit({ type: 'driver_request_received', request: null });
    if (this.driverOnline) {
      this.scheduleIncomingRequest(5000);
    }
  }

  async advanceDriverJobStage(): Promise<DriverActiveJob | null> {
    if (!this.driverActiveJob) return null;
    if (this.driverActiveJob.stage === 'heading_to_pickup') {
      this.driverActiveJob = {
        ...this.driverActiveJob,
        stage: 'carrying_rider',
        progress: 0.65,
        pinVerified: true,
      };
      this.emit({ type: 'driver_job_updated', job: { ...this.driverActiveJob } });
      return { ...this.driverActiveJob };
    }

    // Complete job and credit driver Payment Units + pending aggregated RAVE payout
    const { request } = this.driverActiveJob;
    const netEarned = request.estimatedBreakdown.driverNetPayout;

    this.driverEarnings = {
      ...this.driverEarnings,
      todayPaymentUnits: roundCurrency(this.driverEarnings.todayPaymentUnits + netEarned),
      todayTrips: this.driverEarnings.todayTrips + 1,
      pendingAggregatedRavePayout: roundCurrency(
        this.driverEarnings.pendingAggregatedRavePayout + netEarned
      ),
      pendingTripsCount: this.driverEarnings.pendingTripsCount + 1,
      coopContributionSaved: roundCurrency(
        this.driverEarnings.coopContributionSaved + netEarned * 0.23
      ),
    };

    this.driverActiveJob = null;
    this.persistState();
    this.emit({ type: 'driver_job_updated', job: null });
    this.emit({ type: 'driver_earnings_updated', earnings: { ...this.driverEarnings } });

    if (this.driverOnline) {
      this.scheduleIncomingRequest(4500);
    }
    return null;
  }

  async settlePendingRaveBatch(): Promise<RaveReceipt | null> {
    const market = this.activeAllianceId;
    if (this.getLatencyProfile() === 'offline') return null;
    await this.simulatePeerFetch();
    // Another caller may already have consumed the batch during simulated latency.
    if (market !== this.activeAllianceId || this.getLatencyProfile() === 'offline' ||
        this.driverEarnings.pendingAggregatedRavePayout <= 0) return null;

    const alliance = this.getAllianceSync(this.activeAllianceId);
    const amount = this.driverEarnings.pendingAggregatedRavePayout;
    const count = this.driverEarnings.pendingTripsCount;
    const synthBreakdown = calculateSmartAgreementFare(
      count * 4.8,
      count * 12,
      alliance.priceSheet
    );

    const receipt: RaveReceipt = {
      id: `rave-batch-${Date.now().toString().slice(-5)}`,
      type: 'bulk_coop_settlement',
      agreementHash: generateDeterministicHash(`batch-${Date.now()}-${alliance.id}`, 'uhCkk'),
      entryHash: generateDeterministicHash(`batch-entry-${Date.now()}`, 'uhCEk'),
      allianceId: alliance.id,
      allianceName: alliance.name,
      createdAt: new Date().toISOString(),
      counterpartyName: `${alliance.name} Driver Settlement`,
      counterpartyKey: alliance.treasuryAgentKey,
      pickupLabel: `${count} completed peer trips`,
      dropoffLabel: 'Aggregated Driver Payment Units',
      distanceKm: synthBreakdown.distanceKm,
      durationMin: synthBreakdown.durationMin,
      breakdown: {
        ...synthBreakdown,
        driverNetPayout: amount,
        totalPaymentUnits: amount,
      },
      tipAmount: 0,
      totalSettled: amount,
      bundledTripsCount: count,
      signedByRider: false,
      signedByDriver: false,
      status: 'simulated',
    };

    this.wallet = {
      ...this.wallet,
      paymentUnitsBalance: roundCurrency(this.wallet.paymentUnitsBalance + amount),
      receipts: [receipt, ...this.wallet.receipts],
    };

    this.driverEarnings = {
      ...this.driverEarnings,
      pendingAggregatedRavePayout: 0,
      pendingTripsCount: 0,
    };

    this.persistState();
    this.emit({ type: 'wallet_updated', wallet: { ...this.wallet } });
    this.emit({ type: 'driver_earnings_updated', earnings: { ...this.driverEarnings } });
    return receipt;
  }

  async getDriverEarnings(): Promise<DriverEarnings> {
    return { ...this.driverEarnings };
  }

  async getWalletSnapshot(): Promise<WalletSnapshot> {
    await this.simulatePeerFetch();
    return {
      ...this.wallet,
      receipts: [...this.wallet.receipts],
    };
  }

  subscribe(listener: AdapterListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  destroy(): void {
    if (this.roamTimer) clearInterval(this.roamTimer);
    this.clearActiveTimers();
    if (this.incomingCountdownTimer) clearInterval(this.incomingCountdownTimer);
    if (this.incomingSpawnTimer) clearTimeout(this.incomingSpawnTimer);
    this.listeners.clear();
  }
}
