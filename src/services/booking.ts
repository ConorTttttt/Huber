export type Action = 'Sign' | 'Available' | 'Away' | 'Request' | 'Cancel' | 'Accept' | 'Decline'
  | 'Approach' | 'Arrive' | 'Verify' | 'Start' | 'Progress' | 'Report' | 'Acknowledge' | 'Dispute';
type Quote = { fare: { total: number } };
export interface Trip {
  terms: { request: number; passenger: number; driver: number; deadline: number; quote: Quote };
  route: [string, string];
  revision: number;
  agreement?: { signed: [boolean, boolean]; verified: boolean; established: boolean;
    retained: boolean; revision: number; failure?: string };
  recovery_required?: boolean;
  phase: 'Recording' | 'Offered' | 'ReservationPending' | 'Confirmed' | 'DriverEnRoute' | 'DriverArrived'
    | 'PickupVerified' | 'InProgress' | 'Halfway' | 'Reported' | 'Completed'
    | 'Cancelled' | 'Expired' | 'Declined' | 'Disputed';
  steps: Action[][];
  offline: boolean;
  agreement_digest: string;
  quote_digest: string;
}
export interface Candidate {
  driver: number; metres: number; sampled: number; expires: number; lat: number; lng: number;
}
export interface Snapshot {
  city?: 'paris'; agent?: string; pickup?: string; candidates?: Candidate[];
  version: 1; event: 'Snapshot'; market: number; epoch: number; available: boolean;
  now: number; expiry: number; quote: Quote; quote_digest: string; trips: Trip[];
}
export interface Command {
  digest?: string; id: string; actor: number; market: number; epoch: number; request: number; revision: number;
  expiry: number; action: Action; driver?: number; route?: Trip['route']; quote_digest: string;
}
type Outcome = {
  version: 1; event: 'Outcome'; id: string; snapshot?: Snapshot;
  error: null | 'Busy' | 'Invalid' | 'Unknown' | 'Unavailable' | 'Conflict' | 'Stale' | 'Offline';
};
export interface BookingPortV1 {
  status(actor: number, pickup?: string): Promise<Snapshot>;
  execute(command: Command): Promise<Outcome>;
  lookup(id: string): Promise<Outcome | {version: 1; event: 'Unknown'}>;
}

async function post(path: string, command?: unknown, session?: string, slot?: number) {
  const response = await fetch('http://127.0.0.1:' + (slot ? 4320 + slot : session === undefined ? 4317 : 4318) + '/v1/' + path, {
    headers: session === undefined ? {} : {Authorization: 'Bearer ' + session},
    method: 'POST', body: JSON.stringify(command), signal: AbortSignal.timeout(3000),
  });
  if (response.status === 403) throw Error('Session rejected');
  if (!response.ok) throw Error('Market unavailable');
  const message = await response.json();
  if (message.version !== 1) throw Error('Unsupported Market version');
  return message;
}
export const localMarket: BookingPortV1 = {
  status: (actor, pickup) => post('status/' + actor + (pickup ? '/' + encodeURIComponent(pickup) : '')),
  execute: command => post('command', command),
  lookup: id => post('outcome/' + encodeURIComponent(id)),
};

// Signing and post-commit reconciliation run behind the authenticated bridge.
export interface AgreementPort extends BookingPortV1 {
  consent(command: Command): Promise<Outcome>;
}
export async function pair(slot: number, code: string): Promise<string> {
  return (await post('login', {actor: slot, market: 1, code}, undefined, slot)).token;
}
export const logout = (slot: number, session: string) => post('logout', undefined, session, slot);
export function holochainPort(session: string, slot?: number): AgreementPort {
  const execute = (command: Command) => post('command', command, session, slot);
  return {
    status: (actor, pickup) => post('status/' + actor + (pickup ? '/' + encodeURIComponent(pickup) : ''), undefined, session, slot),
    lookup: id => post('outcome/' + encodeURIComponent(id), undefined, session, slot),
    execute,
    consent: command => execute(command),
  };
}
export interface GeoPorts<Point, Candidate> {
  discover(near: Point): Promise<Candidate[]>;
  fresh(candidate: Candidate, now: number): boolean;
  rank(candidates: Candidate[], pickup: Point): Candidate[];
  route(from: Point, to: Point): Promise<Point[]>;
  eta(route: Point[]): Promise<number>;
  trackPrivate(request: number, receive: (position: Point) => void): () => void;
}
