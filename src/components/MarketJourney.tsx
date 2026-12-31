import type {Action, Trip} from '../services/booking';
import type {LocationOption} from '../services/holochainAdapter';
import {actor, secure, hc, geo, isDriver, type useBooking} from '../services/useBooking';

const titles: Record<Trip['phase'], string> = {
  Recording: 'Recovery pending', Offered: isDriver ? 'Incoming offer' : 'Waiting for driver',
  ReservationPending: 'Reservation pending', Confirmed: 'Booking confirmed',
  DriverEnRoute: 'Driver approaching', DriverArrived: 'Driver arrived',
  PickupVerified: 'Synthetic pickup verified', InProgress: 'On the way', Halfway: 'Halfway there',
  Reported: 'Awaiting passenger acknowledgement', Completed: 'Completed · Unpaid',
  Cancelled: 'Cancelled', Declined: 'Declined', Expired: 'Offer expired', Disputed: 'Disputed · Holds retained',
};
const labels: Partial<Record<Action, string>> = {
  Sign: 'Sign agreement', Approach: 'Drive to pickup', Arrive: 'Mark arrived', Verify: 'Verify synthetic pickup',
  Start: 'Start journey', Progress: 'Reach halfway point', Report: 'Report completion',
  Acknowledge: 'Acknowledge completion', Dispute: 'Dispute completion',
};
const button = 'rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-45';
const quiet = 'rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-800 disabled:opacity-45 dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const secondary: Action[] = ['Decline', 'Cancel', 'Dispute'];
export const closed = (t: Trip) => ['Completed','Cancelled','Expired','Declined'].includes(t.phase);
const distance = (metres: number) => metres < 50 ? 'At pickup' :
  metres < 1000 ? Math.round(metres) + ' m' : (metres / 1000).toFixed(1) + ' km';

export function MarketJourney({booking, places, pickup, dropoff, select}: {
  booking: ReturnType<typeof useBooking>; places: LocationOption[];
  pickup: LocationOption | null; dropoff: LocationOption | null;
  select: (index: number, place: LocationOption) => void;
}) {
  const {snapshot, connected, queue, error, send} = booking;
  const {searching, candidates, choice, choose} = booking;
  if (hc && !booking.bound) return <form className="space-y-3 text-sm dark:text-white" onSubmit={event => {
    event.preventDefault();
    booking.bind(String(new FormData(event.currentTarget).get('session')));
  }}>
    <h2 className="font-bold">Connect Holochain agent {actor}</h2>
    <input className="w-full rounded-xl bg-slate-100 p-3 dark:bg-slate-800" type="password" required
      aria-label="Session code" name="session" autoComplete="off" placeholder={secure ? 'One-time pairing code' : 'Local session code'} />
    <button className={button}>Connect agent</button>
    <p role="alert">{error}</p>
  </form>;
  const fare = (minor: number) => (snapshot?.city === 'paris' ? '€' : '£') + (minor / 100).toFixed(2);
  const available = geo ? !!choice : snapshot?.available;
  const trips = snapshot?.trips ?? [];
  const active = trips.filter(t => !closed(t));
  const name = (id: string) => places.find(p => p.id === id)?.name ?? id;
  // The Market lists rides by random request ID. The offer deadline gives their real order.
  const past = trips.filter(closed).sort((a, b) => b.terms.deadline - a.terms.deadline);
  // The booking form returns when a ride closes. Keep its outcome above the form, not below the fold.
  const latest = !isDriver && !active.length ? past[0] : undefined;
  const card = (t: Trip) => {
    const queued = queue[0]?.request === t.terms.request ? queue.length : 0;
    return <section key={t.terms.request} className="space-y-2 rounded-2xl bg-slate-100 p-4 dark:bg-slate-800">
      <p className="text-xs">Ride #{t.terms.request} · Passenger {t.terms.passenger} · Driver {t.terms.driver}</p>
      <h2 className="text-lg font-bold">{titles[t.phase]}</h2>
      <p>{t.route.map(name).join(' → ')}</p>
      <p className="font-semibold">{fare(t.terms.quote.fare.total)}</p>
      {t.recovery_required && <p role="alert">Recovery required · Holds retained</p>}
      {!t.recovery_required && !t.offline && t.phase !== 'Recording' && <p>Offer expires in {t.terms.deadline - snapshot!.now}s</p>}
      {t.agreement && !closed(t) && <p role="status">
        {t.agreement.failure ?? (t.agreement.established && t.agreement.verified ? 'Agreement established' :
          !t.agreement.signed[0] ? 'Awaiting passenger signature' :
          !t.agreement.signed[1] ? 'Awaiting driver signature' :
          t.phase === 'Recording' ? 'Recording verified agreement' : 'Awaiting booking confirmation')}
      </p>}
      {t.phase === 'ReservationPending' && !hc && <p>Driver accepted. Waiting for the Market to confirm.</p>}
      {hc && t.phase === 'Offered' && <p>Preparing agreement after acceptance</p>}
      {t.phase === 'Halfway' && <div role="progressbar" aria-label="Journey progress"
        aria-valuenow={50} className="h-2 rounded-full bg-slate-300 dark:bg-slate-700"><div className="h-2 w-1/2 rounded-full bg-emerald-600"/></div>}
      <div className="flex flex-wrap gap-2">
        {t.steps[queued]?.map(action =>
          <button className={secondary.includes(action) ? quiet : button} key={action}
            disabled={connected ? !!queue.length : !t.offline || queue.length !== queued}
            onClick={() => send(action, t)}>{labels[action] ?? action}</button>)}
      </div>
    </section>;
  };
  return <div className="space-y-3 text-sm text-slate-900 dark:text-white">
    <div role="status" className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
      {hc ? (connected ? 'Holochain agent connected' : 'Agent or Market unavailable · Recovery pending') :
        connected ? 'Local Market connected' : 'Market offline · Last known state'}
      {queue.length > 0 && <p>Queued · {queue.map(c => c.action).join(' → ')}</p>}
      {error && <p className="text-amber-600">{error}</p>}
    </div>
    {secure && <button className={button} onClick={booking.signOut}>Log out</button>}
    {hc && snapshot?.agent && <details className="break-all text-xs">
      <summary>Development diagnostics</summary>
      <p>Agent key · {snapshot.agent}</p>
      {trips.map(t => <div key={t.terms.request}>
        <p>Market revision {t.revision} · Ride {t.terms.request}</p>
        {t.agreement && <>
          <p>Agreement digest · {t.agreement_digest}</p>
          <p>Signatures · {t.agreement.verified ? 'Verified locally' : 'Pending verification'}</p>
          <p>Commit revision · {t.agreement.revision}</p>
        </>}
      </div>)}
    </details>}
    {geo && isDriver && <p>Driver {actor} · Synthetic location</p>}
    {latest && card(latest)}
    {!isDriver && !active.length && <>
      <h2 className="text-lg font-bold">Plan your ride</h2>
      {['Pickup', 'Destination'].map((label, i) =>
        <label key={label} className="block text-xs font-medium">{label}
          <select aria-label={label} className="mt-1 w-full rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800"
            value={(i ? dropoff : pickup)?.id ?? ''}
            onChange={e => select(i, places.find(p => p.id === e.target.value)!)}>
            <option disabled value="">Choose a place</option>
            {places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>)}
      {geo && connected && <fieldset>
        <legend className="mb-1 text-xs font-semibold">Nearby drivers · Straight-line distance</legend>
        {searching ? <p>Searching nearby…</p> : !candidates.length ? <p>No drivers available</p> :
          candidates.map(c => <label key={c.driver} className="flex items-center gap-2 py-1.5">
            <input type="radio" name="candidate" className="accent-emerald-600"
              checked={choice?.driver === c.driver} onChange={() => choose(c.driver)} />
            Driver {c.driver} · {distance(c.metres)}
          </label>)}
      </fieldset>}
      {snapshot && pickup && dropoff && pickup.id !== dropoff.id &&
        <p>Fixed demo fare · <strong>{fare(snapshot.quote.fare.total)}</strong></p>}
      <button className={button + ' w-full'} disabled={!connected || !!queue.length ||
        !available || !pickup || !dropoff || pickup.id === dropoff.id}
        onClick={() => send('Request', undefined, [pickup!.id, dropoff!.id])}>
        {available ? 'Request ride' : candidates.length ? 'Choose another driver' : 'Waiting for driver availability'}
      </button>
    </>}
    {(latest ? past.slice(1) : [...active, ...past]).map(card)}
    <p className="text-xs">Synthetic route · Settlement simulated · No payment taken</p>
  </div>;
}
