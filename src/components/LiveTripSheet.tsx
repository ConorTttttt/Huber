import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  MessageSquare,
  Mic,
  Phone,
  Send,
  Share2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import { ActiveTrip } from '../services/holochainAdapter';
import { calculateFareSplit, formatCountdownMMSS, formatGBP } from '../services/unytPricing';
import { PeerAvatar } from './PeerAvatar';

interface LiveTripSheetProps {
  trip: ActiveTrip;
  onSendMessage: (text: string) => void;
  onContinueFromStop: () => void;
  onOpenSplitFare: () => void;
  onCancelTrip: () => void;
}

export function LiveTripSheet({
  trip,
  onSendMessage,
  onContinueFromStop,
  onOpenSplitFare,
  onCancelTrip,
}: LiveTripSheetProps) {
  const [chatOpen, setChatOpen] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [callBanner, setCallBanner] = useState(false);
  const [draftMsg, setDraftMsg] = useState('');

  // Safety toolkit states
  const [sosSent, setSosSent] = useState(false);
  const [linkShared, setLinkShared] = useState(false);
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [stewardAlerted, setStewardAlerted] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [chatOpen, trip.messages.length]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftMsg.trim()) return;
    onSendMessage(draftMsg);
    setDraftMsg('');
  };

  // Phase 1: Finding Peer Drivers
  if (trip.phase === 'searching') {
    return (
      <div className="rounded-t-3xl bg-white px-5 pt-3 pb-6 shadow-[0_-8px_30px_rgba(15,23,42,0.14)] select-none dark:bg-[#12161C] dark:shadow-[0_-8px_30px_rgba(0,0,0,0.5)]">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />

        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Finding peer-verified drivers
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Connecting directly with nearby {trip.allianceName} drivers…
            </p>
          </div>
          <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums tracking-tight">
            {formatGBP(trip.quotedBreakdown.totalPaymentUnits)}
          </span>
        </div>

        {/* Clean linear progress track */}
        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A2029]">
          <div className="h-full w-2/3 animate-pulse rounded-full bg-emerald-600" />
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs dark:bg-[#1A2029]">
          <span className="truncate font-medium text-slate-700 dark:text-slate-200">
            {trip.pickup.name}
            {trip.stops.length > 0 ? ` → ${trip.stops.length} stop${trip.stops.length > 1 ? 's' : ''}` : ''}{' '}
            → {trip.dropoff.name}
          </span>
          <span className="shrink-0 text-slate-500 dark:text-slate-400 tabular-nums">
            {trip.quotedBreakdown.distanceKm.toFixed(1)} km
          </span>
        </div>

        <div className="mt-4">
          <button
            type="button"
            onClick={onCancelTrip}
            className="flex h-11 w-full items-center justify-center rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-[#1A2029]"
          >
            Cancel request
          </button>
        </div>
      </div>
    );
  }

  const etaMin = Math.max(1, Math.ceil(trip.driverEtaSeconds / 60));
  const activeStop =
    trip.phase === 'in_progress' &&
    trip.stops.length > 0 &&
    trip.currentLegIndex < trip.stops.length
      ? trip.stops[trip.currentLegIndex]
      : null;
  const isWaitingAtStop = trip.phase === 'in_progress' && trip.stopState === 'waiting_at_stop' && Boolean(activeStop);

  const headerTitle = (() => {
    if (trip.phase === 'driver_en_route') return `Driver arriving in ${etaMin} min`;
    if (isWaitingAtStop && activeStop) return `Arrived at Stop ${trip.currentLegIndex + 1}`;
    if (activeStop) return `En route to Stop ${trip.currentLegIndex + 1}`;
    return 'Trip in progress';
  })();

  const headerSubtitle = (() => {
    if (trip.phase === 'driver_en_route') return `Heading to ${trip.pickup.name}`;
    if (isWaitingAtStop && activeStop) return `${activeStop.name} · Wait timer running`;
    if (activeStop) return activeStop.name;
    return `En route to ${trip.dropoff.name}`;
  })();

  const splitParticipants = trip.fareSplit?.participants ?? [];
  const isSplitActive = Boolean(trip.fareSplit?.enabled && splitParticipants.length > 1);
  const signedCount = splitParticipants.filter((p) => p.isSelf || p.status === 'accepted').length;
  const activeTotalForSplit =
    trip.phase === 'in_progress'
      ? trip.quotedBreakdown.totalPaymentUnits
      : trip.quotedBreakdown.totalPaymentUnits;
  const splitCalc = isSplitActive && trip.fareSplit
    ? calculateFareSplit(
        activeTotalForSplit,
        trip.fareSplit.participants,
        trip.fareSplit.mode,
        trip.legDistancesKm
      )
    : null;

  return (
    <div className="relative rounded-t-3xl bg-white px-5 pt-3 pb-5 shadow-[0_-8px_30px_rgba(15,23,42,0.14)] select-none dark:bg-[#12161C] dark:shadow-[0_-8px_30px_rgba(0,0,0,0.5)]">
      <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />

      {/* Header status row */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-bold text-slate-900 dark:text-white">
            {headerTitle}
          </h2>
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {headerSubtitle}
          </p>
        </div>

        {trip.phase === 'driver_en_route' ? (
          <div className="shrink-0 rounded-xl bg-slate-900 px-3 py-1.5 text-right text-white dark:bg-white dark:text-slate-950">
            <div className="text-[10px] font-medium opacity-75">Trip PIN</div>
            <div className="font-mono-tabular text-sm font-bold tracking-widest">
              {trip.pinCode}
            </div>
          </div>
        ) : (
          <div className="shrink-0 text-right tabular-nums tracking-tight">
            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              Live Meter
            </div>
            <div className="text-lg font-bold text-slate-900 dark:text-white">
              {formatGBP(trip.liveMeter.liveBreakdown.totalPaymentUnits)}
            </div>
          </div>
        )}
      </div>

      {/* Co-op Share (Pool) status indicator */}
      {trip.rideShareMode === 'coop_pool' && (
        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-emerald-50/80 px-3 py-1.5 text-[11px] font-medium text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200">
          <span>
            Co-op Share ({trip.poolSeats} {trip.poolSeats === 1 ? 'seat' : 'seats'}) · Paired with
            verified co-op peers
          </span>
          <span className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-400">
            -{trip.quotedBreakdown.poolDiscountPercent}%
          </span>
        </div>
      )}

      {/* Multi-Stop Wait Timer & Continue Action Card */}
      {isWaitingAtStop && activeStop && (
        <div className="mt-3 rounded-2xl border border-amber-500/40 bg-amber-50/80 p-3.5 dark:border-amber-500/35 dark:bg-amber-950/30">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950 dark:text-amber-200">
                <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="truncate">
                  Arrived at Stop {trip.currentLegIndex + 1} · {activeStop.name}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-amber-900/80 dark:text-amber-300/80">
                First 3 min free · Regional wait rate applies afterwards
              </p>
            </div>
            <div className="shrink-0 rounded-xl bg-slate-900 px-2.5 py-1.5 text-center font-mono-tabular text-sm font-bold text-white dark:bg-white dark:text-slate-950">
              {formatCountdownMMSS(trip.stopWaitRemainingSec)}
            </div>
          </div>

          <button
            type="button"
            onClick={onContinueFromStop}
            className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
          >
            <span>
              {trip.currentLegIndex + 1 < trip.stops.length
                ? `Continue to Stop ${trip.currentLegIndex + 2}`
                : 'Continue to Final Drop-off'}
            </span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Live Service Unit Meter during In Progress */}
      {trip.phase === 'in_progress' && (
        <div className="mt-3 rounded-2xl border border-emerald-600/25 bg-emerald-50/50 p-3 dark:border-emerald-500/25 dark:bg-emerald-950/25">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <span>Smart Agreement Service Units</span>
            <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
              {Math.round(trip.liveMeter.progressRatio * 100)}% of route
            </span>
          </div>

          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-emerald-200/70 dark:bg-emerald-950">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-700 dark:bg-emerald-400"
              style={{ width: `${Math.max(8, Math.round(trip.liveMeter.progressRatio * 100))}%` }}
            />
          </div>

          {/* Multi-stop leg progress chips */}
          {trip.stops.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {trip.stops.map((stop, idx) => {
                const done = trip.completedStopIds.includes(stop.id);
                const current = trip.currentLegIndex === idx;
                return (
                  <span
                    key={`${stop.id}-${idx}`}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10.5px] font-semibold ${
                      done
                        ? 'bg-emerald-600 text-white'
                        : current
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                        : 'bg-white/80 text-slate-600 dark:bg-[#141A22] dark:text-slate-300'
                    }`}
                  >
                    {done ? <Check className="h-2.5 w-2.5" /> : <span>{idx + 1}</span>}
                    <span className="max-w-[96px] truncate">{stop.name}</span>
                  </span>
                );
              })}
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10.5px] font-semibold ${
                  trip.currentLegIndex >= trip.stops.length
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                    : 'bg-white/80 text-slate-500 dark:bg-[#141A22] dark:text-slate-400'
                }`}
              >
                Final · {trip.dropoff.name.split(' ')[0]}
              </span>
            </div>
          )}

          <div className="mt-2.5 grid grid-cols-3 gap-2 text-center tabular-nums tracking-tight">
            <div className="rounded-xl bg-white/90 px-2 py-1.5 dark:bg-[#141A22]">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Distance</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {trip.liveMeter.accumulatedKm.toFixed(2)} km
              </div>
            </div>
            <div className="rounded-xl bg-white/90 px-2 py-1.5 dark:bg-[#141A22]">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Duration</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {trip.liveMeter.accumulatedMin.toFixed(1)} min
              </div>
            </div>
            <div className="rounded-xl bg-white/90 px-2 py-1.5 dark:bg-[#141A22]">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Co-op Fee</div>
              <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                {formatGBP(trip.liveMeter.liveBreakdown.coopFeeAmount)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Driver identity & vehicle card */}
      {trip.driver && (
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800/80">
          <div className="flex min-w-0 items-center gap-3">
            <PeerAvatar src={trip.driver.avatarUrl} name={trip.driver.name} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {trip.driver.name}
                </span>
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span className="inline-flex items-center gap-0.5 font-medium text-slate-700 dark:text-slate-200">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                  {trip.driver.rating.toFixed(2)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">
                  {trip.driver.vehicleColour} {trip.driver.vehicleModel}
                </span>
              </div>
            </div>
          </div>

          <div className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-center font-mono-tabular text-xs font-bold tracking-wider text-slate-900 dark:border-slate-700 dark:bg-[#1A2029] dark:text-white">
            {trip.driver.registrationPlate}
          </div>
        </div>
      )}

      {callBanner && (
        <div className="mt-2.5 flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <span>Encrypted peer voice call active with {trip.driver?.name}</span>
          <button
            type="button"
            onClick={() => setCallBanner(false)}
            className="font-semibold underline"
          >
            End
          </button>
        </div>
      )}

      {recordingAudio && (
        <div className="mt-2.5 flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
            Local audio recording active (stored only on device)
          </span>
          <button
            type="button"
            onClick={() => setRecordingAudio(false)}
            className="font-semibold underline"
          >
            Stop
          </button>
        </div>
      )}

      {/* Split Fare Multi-Party Smart Agreement Trigger on Active Trip */}
      <button
        type="button"
        onClick={onOpenSplitFare}
        className={`mt-3 flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
          isSplitActive
            ? 'border-emerald-600/35 bg-emerald-50/70 text-emerald-950 hover:bg-emerald-50 dark:border-emerald-500/35 dark:bg-emerald-950/30 dark:text-emerald-100'
            : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#171C24] dark:text-slate-200 dark:hover:bg-[#1E2530]'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Users className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="truncate font-semibold tabular-nums">
            {isSplitActive && splitCalc
              ? `${splitParticipants.length} riders · ${signedCount}/${splitParticipants.length} signed · Your share ${formatGBP(
                  splitCalc.selfShareAmount
                )}`
              : '1 rider · Split fare'}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
          {isSplitActive ? 'Manage' : 'Split'}
          <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </button>

      {/* Authentic 3-column Rider Action Bar: Call, Message, Safety */}
      <div className="mt-2.5 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setCallBanner((v) => !v)}
          className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-200 dark:bg-[#1A2029] dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Phone className="h-3.5 w-3.5" />
          Call
        </button>

        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="relative flex h-11 items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-200 dark:bg-[#1A2029] dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Message
        </button>

        <button
          type="button"
          onClick={() => setSafetyOpen(true)}
          className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-rose-50 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
        >
          <Shield className="h-3.5 w-3.5" />
          Safety
        </button>
      </div>

      {trip.phase === 'driver_en_route' && (
        <button
          type="button"
          onClick={onCancelTrip}
          className="mt-2.5 w-full py-1.5 text-center text-xs font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
        >
          Cancel ride (free before pickup)
        </button>
      )}

      {/* Direct Peer Message Drawer */}
      {chatOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Message driver"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-[2px] lg:absolute"
        >
          <div className="flex max-h-[80%] min-h-[380px] w-full flex-col rounded-t-3xl bg-white p-4 shadow-2xl dark:bg-[#12161C]">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                {trip.driver && (
                  <PeerAvatar src={trip.driver.avatarUrl} name={trip.driver.name} size="sm" />
                )}
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {trip.driver?.name ?? 'Peer Driver'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Direct peer message · Encrypted
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close message drawer"
                onClick={() => setChatOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="sheet-scroll my-3 flex-1 space-y-2.5 overflow-y-auto px-1">
              {trip.messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${
                    m.sender === 'rider'
                      ? 'items-end'
                      : m.sender === 'system'
                      ? 'items-center'
                      : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed select-text ${
                      m.sender === 'rider'
                        ? 'bg-emerald-600 text-white'
                        : m.sender === 'system'
                        ? 'bg-slate-100 text-center text-[11px] text-slate-500 dark:bg-[#1A2029] dark:text-slate-400'
                        : 'bg-slate-100 text-slate-800 dark:bg-[#1A2029] dark:text-slate-100'
                    }`}
                  >
                    {m.text}
                  </div>
                  <span className="mt-0.5 text-[10px] text-slate-400">{m.timestamp}</span>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick-reply chips */}
            <div className="mb-2.5 flex shrink-0 gap-1.5 overflow-x-auto pb-1">
              {["I'm outside by the entrance", 'Wearing a dark coat', 'Be right there'].map(
                (quick) => (
                  <button
                    key={quick}
                    type="button"
                    onClick={() => onSendMessage(quick)}
                    className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {quick}
                  </button>
                )
              )}
            </div>

            {/* Working message input bar + Send button */}
            <form onSubmit={handleSend} className="flex shrink-0 gap-2">
              <input
                type="text"
                value={draftMsg}
                onChange={(e) => setDraftMsg(e.target.value)}
                placeholder="Type a message to your driver…"
                aria-label="Write a message to driver"
                className="h-11 flex-1 rounded-xl bg-slate-100 px-3.5 text-xs text-slate-900 placeholder:text-slate-500 select-text focus:ring-2 focus:ring-emerald-600 focus:outline-none dark:bg-[#1A2029] dark:text-white"
              />
              <button
                type="submit"
                disabled={!draftMsg.trim()}
                aria-label="Send message"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition-colors hover:bg-emerald-700 disabled:opacity-45"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Expanded Safety & SOS Toolkit Drawer */}
      {safetyOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Safety toolkit"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-[2px] lg:absolute"
        >
          <div className="w-full rounded-t-3xl bg-white p-5 pb-6 shadow-2xl dark:bg-[#12161C]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-5 w-5" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Safety & SOS Toolkit
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close safety toolkit"
                onClick={() => setSafetyOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              All safety tools operate locally or direct to trusted peers—never through an external
              ad-tracking platform.
            </p>

            {/* Primary Emergency SOS Action */}
            <div className="mt-4 space-y-2.5">
              {sosSent ? (
                <div className="flex items-start gap-2.5 rounded-xl bg-rose-50 p-3.5 text-xs font-medium text-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Emergency SOS (999) dispatched with live GPS coordinates and vehicle plate (
                    {trip.driver?.registrationPlate}).
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setSosSent(true)}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-rose-600 text-sm font-semibold text-white transition-colors hover:bg-rose-700"
                >
                  <AlertTriangle className="h-4 w-4" />
                  Trigger Emergency SOS Alert (999)
                </button>
              )}

              {/* Secondary Safety Actions */}
              <button
                type="button"
                onClick={() => setLinkShared(true)}
                className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-[#1A2029]"
              >
                <span className="flex items-center gap-2.5">
                  <Share2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    <span className="block font-semibold text-slate-900 dark:text-white">
                      Share Live Trip Link
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Send encrypted route & ETA to a trusted contact
                    </span>
                  </span>
                </span>
                {linkShared && (
                  <span className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-400">
                    Shared
                  </span>
                )}
              </button>

              <button
                type="button"
                aria-pressed={recordingAudio}
                onClick={() => setRecordingAudio((v) => !v)}
                className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
                  recordingAudio
                    ? 'border-amber-500/60 bg-amber-50/70 dark:border-amber-500/50 dark:bg-amber-950/30'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-[#1A2029]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Mic
                    className={`h-4 w-4 ${
                      recordingAudio
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  />
                  <span>
                    <span className="block font-semibold text-slate-900 dark:text-white">
                      Record Audio Locally
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Encrypted in local device storage only
                    </span>
                  </span>
                </span>
                <span
                  className={`shrink-0 font-semibold ${
                    recordingAudio
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {recordingAudio ? 'Recording' : 'Start'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStewardAlerted(true)}
                className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-[#1A2029]"
              >
                <span className="flex items-center gap-2.5">
                  <ShieldAlert className="h-4 w-4 text-slate-700 dark:text-slate-200" />
                  <span>
                    <span className="block font-semibold text-slate-900 dark:text-white">
                      Alert Co-op Steward
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Notify {trip.allianceName} on-duty safety steward
                    </span>
                  </span>
                </span>
                {stewardAlerted && (
                  <span className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-400">
                    Alerted
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
