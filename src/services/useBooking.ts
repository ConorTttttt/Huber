import {useEffect, useState} from 'react';
import {pair, logout, holochainPort, localMarket, type Action, type Command, type Snapshot, type Trip} from './booking';

const params = new URLSearchParams(location.search);
export const secure = params.has('sec01');
export const hc = secure || params.has('int02');
export const geo = hc || params.has('geo01');
export const actor = Number(params.get(secure ? 'sec01' : hc ? 'int02' : geo ? 'geo01' : 'int01'));
export const integrated = (geo ? [1,2,3,4,5] : [1,2,3]).includes(actor);
export const isDriver = integrated && [1,4,5].includes(actor);
// A named mode with an unknown actor must stop, never fall through to the simulation.
export const misconfigured = !integrated && ['sec01', 'int02', 'geo01', 'int01'].some(mode => params.has(mode));
const key = (secure ? 'sec01.v1.' : hc ? 'int02.v2.' : 'int01.v1.') + actor;
const storage = hc ? sessionStorage : localStorage;
const sessionKey = key + '.session';
type Journal = {queue: Command[]; snapshot: Snapshot | null};
const read = (): Journal => JSON.parse(storage.getItem(key) ?? 'null') ?? {queue: [], snapshot: null};
function save(queue: Command[], snapshot: Snapshot) {
  storage.setItem(key, JSON.stringify({queue, snapshot: hc ? null : {...snapshot, candidates: undefined, pickup: undefined}}));
}

export function useBooking(pickup?: string) {
  const [session, setSession] = useState(() => hc && !secure ? storage.getItem(sessionKey) ?? '' : '');
  async function signOut() {
    setSession('');
    setSnapshot(null);
    setConnected(false);
    setQueue([]);
    storage.removeItem(key);
    try { await logout(actor, session); }
    catch { setError('Logout unconfirmed. Revoke at the participant service.'); }
  }
  async function bind(code: string) {
    if (secure) {
      try {
        const token = await pair(actor, code.trim());
        // Never replay a prior session's pending consent on a new credential.
        storage.removeItem(key);
        setQueue([]);
        setSession(token);
        setError('');
      } catch { setError('Pairing failed. Request a fresh code from your participant service.'); }
      return;
    }
    storage.setItem(sessionKey, code.trim());
    setSession(code.trim());
    setError('');
  }
  const search = geo && !isDriver ? pickup : undefined;
  const [selected, choose] = useState<number>();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() =>
    integrated ? read().snapshot : null);
  const [queue, setQueue] = useState(() => integrated ? read().queue : []);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!integrated || (hc && !session)) return;
    const gateway = hc ? holochainPort(session, secure ? actor : undefined) : null;
    const port = gateway ?? localMarket;
    let stopped = false;
    let timer: number;
    // Single flight. A historical outcome never replaces a current snapshot.
    async function poll() {
      try {
        const command = read().queue[0];
        let rejection = "";
        if (command) {
          const previous = await port.lookup(command.id);
          if (stopped) return;
          const result = previous.event !== 'Unknown' ? previous :
            gateway && command.action === 'Sign' ? await gateway.consent(command) : await port.execute(command);
          if (stopped || result.id !== command.id) return;
          if (result.error) rejection = command.action + ' rejected · ' + result.error;
        }
        const latest = await port.status(actor, search);
        if (stopped) return;
        let current = read().queue;
        if (command && current[0]?.id === command.id) {
          if (rejection) setError(rejection);
          current = rejection ? [] : current.slice(1);
        }
        // Commit the fresh projection and its outbox cursor in one storage write.
        save(current, latest);
        setSnapshot(latest);
        setConnected(true);
        setQueue(current);
      } catch (reason) {
        if (!stopped && hc && reason instanceof Error && reason.message === 'Session rejected') {
          storage.removeItem(sessionKey);
          setSession('');
          setSnapshot(null);
          setError(secure ? 'Session expired or revoked' : 'Session rejected');
        }
        if (!stopped) setConnected(false);
      } finally {
        if (!stopped) timer = window.setTimeout(poll, 500);
      }
    }
    poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [search, session]);

  const searching = !!search && connected && snapshot?.pickup !== search;
  const candidates = connected && !searching ? snapshot?.candidates ?? [] : [];
  const choice = selected === undefined ? candidates[0] : candidates.find(c => c.driver === selected);

  function send(action: Action, trip?: Trip, route?: Trip['route']) {
    if (!snapshot || (!connected && !trip?.offline)) return;
    if (geo && action === 'Request' && !choice) return;
    const current = read().queue;
    if (current.length !== queue.length || (current.length && (connected ||
      !trip?.offline || current[0].request !== trip.terms.request))) return;
    const command: Command = {
      digest: action === 'Sign' ? trip?.agreement_digest : undefined,
      action, actor, driver: route ? choice?.driver : undefined, id: crypto.randomUUID(), epoch: snapshot.epoch, market: snapshot.market,
      request: trip?.terms.request ?? (route ? crypto.getRandomValues(new Uint32Array(1))[0] || 1 : 0),
      revision: (trip?.revision ?? 0) + current.length, expiry: snapshot.expiry,
      quote_digest: trip?.quote_digest ?? snapshot.quote_digest, route,
    };
    const next = [...current, command];
    save(next, snapshot);
    setQueue(next);
    setError('');
  }
  return {snapshot, connected, queue, error, send, bind, signOut, bound: !!session, searching, candidates, choice, choose};
}
