import {useEffect, useState} from 'react';
import {localMarket, type Action, type Command, type Snapshot, type Trip} from './booking';

export const actor = Number(new URLSearchParams(location.search).get('int01'));
export const integrated = [1, 2, 3].includes(actor);
const key = 'int01.v1.' + actor;
type Journal = {queue: Command[]; snapshot: Snapshot | null};
const read = (): Journal => JSON.parse(localStorage.getItem(key) ?? 'null') ?? {queue: [], snapshot: null};
function save(queue: Command[], snapshot: Snapshot) {
  localStorage.setItem(key, JSON.stringify({queue, snapshot}));
}

export function useBooking() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() =>
    integrated ? read().snapshot : null);
  const [queue, setQueue] = useState(() => integrated ? read().queue : []);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!integrated) return;
    let stopped = false;
    let timer: number;
    // Single flight. A historical outcome never replaces a current snapshot.
    async function poll() {
      try {
        const command = read().queue[0];
        let rejection = "";
        if (command) {
          const previous = await localMarket.lookup(command.id);
          if (stopped) return;
          const result = previous.event === 'Unknown' ? await localMarket.execute(command) : previous;
          if (stopped || result.id !== command.id) return;
          if (result.error) rejection = command.action + ' rejected · ' + result.error;
        }
        const latest = await localMarket.status(actor);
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
      } catch {
        if (!stopped) setConnected(false);
      } finally {
        if (!stopped) timer = window.setTimeout(poll, 500);
      }
    }
    poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, []);

  function send(action: Action, trip?: Trip, route?: Trip['route']) {
    if (!snapshot || (!connected && !trip?.offline)) return;
    const current = read().queue;
    if (current.length !== queue.length || (current.length && (connected ||
      !trip?.offline || current[0].request !== trip.terms.request))) return;
    const command: Command = {
      action, actor, id: crypto.randomUUID(), epoch: snapshot.epoch, market: snapshot.market,
      request: trip?.terms.request ?? (route ? crypto.getRandomValues(new Uint32Array(1))[0] || 1 : 0),
      revision: (trip?.revision ?? 0) + current.length, expiry: snapshot.expiry,
      quote_digest: trip?.quote_digest ?? snapshot.quote_digest, route,
    };
    const next = [...current, command];
    save(next, snapshot);
    setQueue(next);
    setError('');
  }
  return {snapshot, connected, queue, error, send};
}
