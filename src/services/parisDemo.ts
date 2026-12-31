import type {LocationOption, RegionalAlliance} from './holochainAdapter';

// Shown only when the local Market reports Paris. IDs and coordinates match crates/int01/src/city.rs.
// The co-operative is fictional and the fare is the Market's fixed demo amount, not a Paris tariff.
export const parisAlliance: RegionalAlliance = {
  id: 'paris-demo',
  name: 'Paris Co-op',
  shortLabel: 'Paris Co-op · 2% local fee',
  city: 'Paris',
  feeSummary: '2% local fee',
  description: 'Fictional co-operative for the Paris demo.',
  centre: {lat: 48.8606, lng: 2.3376},
  defaultZoom: 13,
  activePeersCount: 3,
  treasuryAgentKey: 'demo-only',
  priceSheet: {
    id: 'ps-paris-demo',
    agreementVersion: 'demo-only',
    currencySymbol: '€',
    paymentUnitCode: 'EUR-Demo',
    baseFlagfall: 2.6,
    ratePerKm: 1.35,
    ratePerMin: 0.22,
    minimumFare: 4.5,
    coopFeePercent: 2,
    waitingRatePerMin: 0.3,
  },
};

const place = (id: string, name: string, address: string, lat: number, lng: number,
  category: LocationOption['category']): LocationOption =>
  ({id, allianceId: parisAlliance.id, name, address, coords: {lat, lng}, category});

export const parisPlaces: LocationOption[] = [
  place('par-louvre', 'Louvre Museum', '75001 Paris', 48.8606, 2.3376, 'landmark'),
  place('par-gare-du-nord', 'Gare du Nord', '75010 Paris', 48.8809, 2.3553, 'station'),
  place('par-eiffel', 'Eiffel Tower', '75007 Paris', 48.8584, 2.2945, 'landmark'),
  place('par-notre-dame', 'Notre-Dame Cathedral', '75004 Paris', 48.8530, 2.3499, 'landmark'),
];
