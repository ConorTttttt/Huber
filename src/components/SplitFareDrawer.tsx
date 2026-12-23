import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  QrCode,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  CoPassengerPeer,
  FareSplitState,
  LocationOption,
  SplitMode,
} from '../services/holochainAdapter';
import {
  calculateFareSplit,
  formatGBP,
  generateDeterministicHash,
  roundCurrency,
  truncateKey,
} from '../services/unytPricing';
import { PeerAvatar } from './PeerAvatar';

interface SplitFareDrawerProps {
  open: boolean;
  totalAmount: number;
  currencySymbol?: string;
  splitState: FareSplitState;
  recentPeers: CoPassengerPeer[];
  stops: LocationOption[];
  dropoff: LocationOption;
  legDistancesKm: number[];
  preferWomanDriver?: boolean;
  onApply: (next: FareSplitState) => void;
  onClose: () => void;
}

const MAX_PASSENGERS = 4;

export function SplitFareDrawer({
  open,
  totalAmount,
  currencySymbol = '£',
  splitState,
  recentPeers,
  stops,
  dropoff,
  legDistancesKm,
  preferWomanDriver = false,
  onApply,
  onClose,
}: SplitFareDrawerProps) {
  const [activeTab, setActiveTab] = useState<'split' | 'qr'>('split');
  const [draft, setDraft] = useState<FareSplitState>(splitState);
  const [manualInput, setManualInput] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedInvite, setCopiedInvite] = useState(false);

  const exitLabels = useMemo(
    () => [
      ...stops.map((s, idx) => `Stop ${idx + 1} · ${s.name}`),
      `Final · ${dropoff.name}`,
    ],
    [stops, dropoff]
  );

  const finalLegIndex = Math.max(0, exitLabels.length - 1);

  useEffect(() => {
    if (open) {
      setDraft({
        ...splitState,
        participants: splitState.participants.map((p) => ({
          ...p,
          exitLegIndex: Math.min(p.exitLegIndex, finalLegIndex),
        })),
      });
      setActiveTab('split');
      setManualInput('');
      setCopiedInvite(false);
    }
  }, [open, splitState, finalLegIndex]);

  useEffect(() => {
    if (!open) return;
    const inviteUri = `coride://split/${draft.inviteToken}?total=${totalAmount.toFixed(2)}`;
    QRCode.toDataURL(inviteUri, {
      width: 196,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [open, draft.inviteToken, totalAmount]);

  const calculation = useMemo(
    () =>
      calculateFareSplit(
        totalAmount,
        draft.participants,
        draft.mode,
        legDistancesKm,
        exitLabels
      ),
    [totalAmount, draft.participants, draft.mode, legDistancesKm, exitLabels]
  );

  if (!open) return null;

  const rebalanceCustomValues = (
    participants: CoPassengerPeer[],
    targetMode: SplitMode
  ): CoPassengerPeer[] => {
    const count = participants.length;
    if (count === 0) return participants;
    const basePct = Math.floor((1000 / count)) / 10;
    const remPct = Math.round((100 - basePct * count) * 10) / 10;
    const baseAmt = Math.floor((totalAmount * 100) / count) / 100;
    const remAmt = roundCurrency(totalAmount - baseAmt * count);

    return participants.map((p, idx) => ({
      ...p,
      customPercent:
        targetMode === 'custom_percent'
          ? Math.round((basePct + (idx === 0 ? remPct : 0)) * 10) / 10
          : p.customPercent || Math.round((basePct + (idx === 0 ? remPct : 0)) * 10) / 10,
      customAmount:
        targetMode === 'custom_amount'
          ? roundCurrency(baseAmt + (idx === 0 ? remAmt : 0))
          : p.customAmount || roundCurrency(baseAmt + (idx === 0 ? remAmt : 0)),
    }));
  };

  const handleModeChange = (nextMode: SplitMode) => {
    setDraft((prev) => {
      const nextParticipants =
        nextMode === 'custom_percent' || nextMode === 'custom_amount'
          ? rebalanceCustomValues(prev.participants, nextMode)
          : prev.participants;
      return {
        ...prev,
        mode: nextMode,
        participants: nextParticipants,
      };
    });
  };

  const addPeer = (peer: CoPassengerPeer) => {
    setDraft((prev) => {
      if (prev.participants.length >= MAX_PASSENGERS) return prev;
      if (prev.participants.some((p) => p.id === peer.id || p.agentPubKey === peer.agentPubKey)) {
        return prev;
      }
      // Assign earlier intermediate stop by default if stops exist for immediate "By Stop" clarity
      const defaultExitLeg =
        stops.length > 0 && prev.participants.length <= stops.length
          ? prev.participants.length - 1
          : finalLegIndex;
      const nextParticipants = rebalanceCustomValues(
        [
          ...prev.participants,
          {
            ...peer,
            exitLegIndex: Math.min(defaultExitLeg, finalLegIndex),
            status: 'pending',
          },
        ],
        prev.mode
      );
      return {
        ...prev,
        enabled: nextParticipants.length > 1,
        participants: nextParticipants,
      };
    });
  };

  const handleAddManualPeer = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualInput.trim();
    if (!trimmed || draft.participants.length >= MAX_PASSENGERS) return;
    const isLairAddress = trimmed.startsWith('uhCAk');
    const name = isLairAddress ? `Peer ${trimmed.slice(-5)}` : trimmed;
    const agentPubKey = isLairAddress
      ? trimmed
      : generateDeterministicHash(`peer-${trimmed.toLowerCase()}`, 'uhCAk');

    addPeer({
      id: `peer-custom-${Date.now().toString().slice(-5)}`,
      name,
      agentPubKey,
      exitLegIndex: finalLegIndex,
      customPercent: 0,
      customAmount: 0,
      status: 'pending',
    });
    setManualInput('');
  };

  const removePeer = (id: string) => {
    setDraft((prev) => {
      const remaining = prev.participants.filter((p) => p.id !== id || p.isSelf);
      const rebalanced = rebalanceCustomValues(remaining, prev.mode);
      return {
        ...prev,
        enabled: rebalanced.length > 1,
        participants: rebalanced,
      };
    });
  };

  const updateExitLeg = (id: string, legIdx: number) => {
    setDraft((prev) => ({
      ...prev,
      participants: prev.participants.map((p) =>
        p.id === id ? { ...p, exitLegIndex: legIdx } : p
      ),
    }));
  };

  const updateCustomNumber = (id: string, rawVal: string, field: 'customPercent' | 'customAmount') => {
    const parsed = Number.parseFloat(rawVal);
    const safe = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    setDraft((prev) => ({
      ...prev,
      participants: prev.participants.map((p) =>
        p.id === id ? { ...p, [field]: safe } : p
      ),
    }));
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(`coride://split/${draft.inviteToken}`);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 1800);
    }
  };

  const handleConfirm = () => {
    if (!calculation.isValid) return;
    onApply({
      ...draft,
      enabled: draft.participants.length > 1,
    });
    onClose();
  };

  const handleResetSolo = () => {
    const selfOnly = draft.participants.filter((p) => p.isSelf);
    onApply({
      ...draft,
      enabled: false,
      mode: 'equal',
      participants: selfOnly.length > 0 ? selfOnly : draft.participants.slice(0, 1),
    });
    onClose();
  };

  const availableRecentPeers = recentPeers.filter(
    (peer) =>
      !draft.participants.some((p) => p.id === peer.id || p.agentPubKey === peer.agentPubKey)
  );
  const isCustomMode = draft.mode === 'custom_percent' || draft.mode === 'custom_amount';
  const pendingCount = draft.participants.filter((p) => !p.isSelf && p.status === 'pending').length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Split Smart Agreement"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px] lg:absolute"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90%] w-full flex-col rounded-t-3xl bg-white shadow-2xl select-none dark:bg-[#12161C]"
      >
        {/* Header */}
        <div className="border-b border-slate-100 px-5 pt-3 pb-3 dark:border-slate-800">
          <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Split Smart Agreement
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Up to {MAX_PASSENGERS} co-passengers · Total {formatGBP(totalAmount, currencySymbol)}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close split fare drawer"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Primary Tabs: Passengers & Split vs Show Invite QR */}
          <div
            role="tablist"
            aria-label="Split fare views"
            className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#1A2029]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'split'}
              onClick={() => setActiveTab('split')}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'split'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#262E3B] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Passengers ({draft.participants.length}/{MAX_PASSENGERS})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'qr'}
              onClick={() => setActiveTab('qr')}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'qr'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#262E3B] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <QrCode className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Show Invite QR
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="sheet-scroll flex-1 overflow-y-auto px-5 py-3.5">
          {activeTab === 'qr' ? (
            <div className="flex flex-col items-center py-2 text-center">
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-700">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Invite co-passengers QR code"
                    className="h-44 w-44 rounded-lg"
                  />
                ) : (
                  <div className="flex h-44 w-44 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-500">
                    Generating QR…
                  </div>
                )}
              </div>
              <div className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                Peer Split Invite Code
              </div>
              <p className="mt-1 max-w-[280px] text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Ask friends to scan this code to join the shared trip and co-sign their personal
                fare share on their device.
              </p>
              <div className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#1A2029]">
                <span className="truncate font-mono-tabular text-xs font-semibold text-slate-800 select-text dark:text-slate-200">
                  {draft.inviteToken}
                </span>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-950"
                >
                  {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedInvite ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Split Mode Selector */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                    Split Mode
                  </span>
                  {isCustomMode && (
                    <div
                      role="group"
                      aria-label="Custom split unit"
                      className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold dark:bg-[#1A2029]"
                    >
                      <button
                        type="button"
                        aria-pressed={draft.mode === 'custom_percent'}
                        onClick={() => handleModeChange('custom_percent')}
                        className={`rounded-md px-2 py-0.5 transition-colors ${
                          draft.mode === 'custom_percent'
                            ? 'bg-white text-slate-900 shadow-2xs dark:bg-[#262E3B] dark:text-white'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        %
                      </button>
                      <button
                        type="button"
                        aria-pressed={draft.mode === 'custom_amount'}
                        onClick={() => handleModeChange('custom_amount')}
                        className={`rounded-md px-2 py-0.5 transition-colors ${
                          draft.mode === 'custom_amount'
                            ? 'bg-white text-slate-900 shadow-2xs dark:bg-[#262E3B] dark:text-white'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {currencySymbol}
                      </button>
                    </div>
                  )}
                </div>
                <div
                  role="group"
                  aria-label="Choose split method"
                  className="grid grid-cols-3 gap-1.5"
                >
                  {(
                    [
                      { id: 'equal', label: 'Equal split' },
                      { id: 'by_stop', label: 'By Stop' },
                      { id: 'custom_percent', label: 'Custom % / £' },
                    ] as const
                  ).map((opt) => {
                    const active =
                      opt.id === 'custom_percent'
                        ? isCustomMode
                        : draft.mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleModeChange(opt.id)}
                        className={`flex h-9 items-center justify-center rounded-xl border text-xs font-semibold transition-colors ${
                          active
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-200'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#171C24] dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {draft.mode === 'by_stop' && (
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {stops.length > 0
                      ? 'Automatically weights each rider’s share by the distance travelled to their exit stop.'
                      : 'Add intermediate stops in Plan Your Ride to weight shares by drop-off leg.'}
                  </p>
                )}
              </div>

              {/* Participant List & Live Shares */}
              <div className="space-y-2">
                {draft.participants.map((person, idx) => {
                  const share = calculation.shares[idx];
                  const isSigned = person.isSelf || person.status === 'accepted';
                  return (
                    <div
                      key={person.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#171C24]"
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          {person.avatarUrl ? (
                            <PeerAvatar src={person.avatarUrl} name={person.name} size="sm" />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              {person.name
                                .split(' ')
                                .map((s) => s[0])
                                .join('')
                                .slice(0, 2)
                                .toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                {person.isSelf ? `${person.name} (You)` : person.name}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              {isSigned ? (
                                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Accepted · Simulated
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-700 dark:text-amber-400">
                                  <Clock className="h-3 w-3" />
                                  Pending peer approval
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <div className="text-right tabular-nums tracking-tight">
                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                              {formatGBP(share?.amount ?? 0, currencySymbol)}
                            </div>
                            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              {share?.percent ?? 0}%
                            </div>
                          </div>

                          {!person.isSelf && (
                            <button
                              type="button"
                              aria-label={`Remove ${person.name}`}
                              onClick={() => removePeer(person.id)}
                              className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-rose-600 dark:hover:bg-slate-800"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* By Stop exit selector */}
                      {draft.mode === 'by_stop' && (
                        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                          <label
                            htmlFor={`exit-stop-${person.id}`}
                            className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
                          >
                            Exits at
                          </label>
                          <select
                            id={`exit-stop-${person.id}`}
                            value={person.exitLegIndex}
                            onChange={(e) => updateExitLeg(person.id, Number(e.target.value))}
                            className="h-8 max-w-[210px] rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-[#12161C] dark:text-slate-200"
                          >
                            {exitLabels.map((lbl, legIdx) => (
                              <option key={`${lbl}-${legIdx}`} value={legIdx}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {/* Custom % or £ input */}
                      {isCustomMode && (
                        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                          <label
                            htmlFor={`custom-share-${person.id}`}
                            className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
                          >
                            {draft.mode === 'custom_percent' ? 'Share (%)' : `Amount (${currencySymbol})`}
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              id={`custom-share-${person.id}`}
                              type="number"
                              step={draft.mode === 'custom_percent' ? '1' : '0.10'}
                              min="0"
                              max={draft.mode === 'custom_percent' ? '100' : totalAmount.toFixed(2)}
                              value={
                                draft.mode === 'custom_percent'
                                  ? person.customPercent
                                  : person.customAmount
                              }
                              onChange={(e) =>
                                updateCustomNumber(
                                  person.id,
                                  e.target.value,
                                  draft.mode === 'custom_percent' ? 'customPercent' : 'customAmount'
                                )
                              }
                              className="h-8 w-24 rounded-lg border border-slate-200 bg-white px-2.5 text-right text-xs font-bold text-slate-900 tabular-nums select-text focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-[#12161C] dark:text-white"
                            />
                            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                              {draft.mode === 'custom_percent' ? '%' : currencySymbol}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Validation Error Banner */}
              {!calculation.isValid && calculation.validationError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{calculation.validationError}</span>
                </div>
              )}

              {/* Add Co-Passengers (when under limit) */}
              {draft.participants.length < MAX_PASSENGERS && (
                <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#141921]">
                  <div className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                    Recent Co-op Peers
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {availableRecentPeers.map((peer) => (
                      <button
                        key={peer.id}
                        type="button"
                        onClick={() => addPeer(peer)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-emerald-500 hover:bg-emerald-50/70 dark:border-slate-700 dark:bg-[#1A2029] dark:text-slate-200 dark:hover:border-emerald-500"
                      >
                        <UserPlus className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                        <span>{peer.name}</span>
                      </button>
                    ))}
                  </div>

                  <form onSubmit={handleAddManualPeer} className="mt-2.5 flex gap-2">
                    <input
                      type="text"
                      value={manualInput}
                      onChange={(e) => setManualInput(e.target.value)}
                      placeholder="Name or Lair address (uhCAk…)"
                      aria-label="Co-passenger name or Lair address"
                      className="h-10 flex-1 rounded-xl bg-slate-100 px-3 text-xs text-slate-900 placeholder:text-slate-500 select-text focus:ring-2 focus:ring-emerald-600 focus:outline-none dark:bg-[#1A2029] dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={!manualInput.trim()}
                      className="h-10 shrink-0 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40 dark:bg-white dark:text-slate-950"
                    >
                      Add
                    </button>
                  </form>
                </div>
              )}

              {/* Pending note & Women preference guest guidance */}
              {pendingCount > 0 && (
                <div className="flex items-center gap-2 rounded-xl bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    {pendingCount} {pendingCount === 1 ? 'co-passenger' : 'co-passengers'} awaiting
                    peer approval. Use the Sim button to simulate acceptance.
                  </span>
                </div>
              )}

              {preferWomanDriver && draft.participants.length > 1 && (
                <div className="flex items-start gap-2 rounded-xl bg-emerald-50/80 px-3 py-2 text-[11px] font-medium text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>Verified woman rider must travel in the vehicle; guests welcome.</span>
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Multi-party agreement key</span>
                <span className="font-mono-tabular">
                  {truncateKey(draft.participants[0]?.agentPubKey ?? 'uhCAk8vN3rP9mQ', 8, 6)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            {draft.participants.length > 1 && (
              <button
                type="button"
                onClick={handleResetSolo}
                className="flex h-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Solo
              </button>
            )}
            <button
              type="button"
              disabled={!calculation.isValid}
              onClick={handleConfirm}
              className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-45"
            >
              <span>
                {draft.participants.length > 1
                  ? 'Apply Split Agreement'
                  : 'Keep Solo Ride'}
              </span>
              <span className="tabular-nums tracking-tight">
                · {formatGBP(calculation.selfShareAmount, currencySymbol)}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
