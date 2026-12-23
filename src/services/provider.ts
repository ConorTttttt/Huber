import type { HolochainRideshareAdapter as RideAdapter } from './holochainAdapter';
import { MockUnytAdapter } from './mockUnytAdapter';

export type RoutingPort = Pick<RideAdapter, 'searchLocations' | 'reverseGeocode' | 'getDefaultPickup'>;
export type DiscoveryPort = Pick<RideAdapter, 'getNearbyDrivers'>;
export type PricingPort = Pick<RideAdapter, 'quoteTrip'>;
export type WalletPort = Pick<RideAdapter, 'getWalletSnapshot' | 'settlePendingRaveBatch'>;

// The broad legacy interface still includes explicit demo controls.
export function createProvider(mode: string) {
  if (mode !== 'simulation') throw new Error('Only simulation is available');
  const adapter: RideAdapter = new MockUnytAdapter();
  const routing: RoutingPort = adapter;
  const discovery: DiscoveryPort = adapter;
  const pricing: PricingPort = adapter;
  const wallet: WalletPort = adapter;
  return { mode, adapter, routing, discovery, pricing, wallet } as const;
}

let current: ReturnType<typeof createProvider> | undefined;
export function getProvider() {
  return current ??= createProvider(import.meta.env?.VITE_RIDE_PROVIDER ?? 'simulation');
}
