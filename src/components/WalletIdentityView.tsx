import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCheck2,
  KeyRound,
  Layers,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Star,
  Ticket,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  LairIdentity,
  PeerSyncHealth,
  RaveReceipt,
  UserPreferences,
  WalletSnapshot,
} from '../services/holochainAdapter';
import { formatGBP, pluralise, truncateKey } from '../services/unytPricing';
import { PeerAvatar } from './PeerAvatar';

interface WalletIdentityViewProps {
  wallet: WalletSnapshot | null;
  identity: LairIdentity | null;
  userPreferences: UserPreferences;
  syncHealth: PeerSyncHealth;
  loading: boolean;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onManualSync: () => Promise<void>;
}

export function WalletIdentityView({
  wallet,
  identity,
  userPreferences,
  syncHealth,
  loading,
  onUpdatePreferences,
  onManualSync,
}: WalletIdentityViewProps) {
  const [expandedReceiptId, setExpandedReceiptId] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);

  useEffect(() => {
    if (!identity?.agentPubKey) return;
    let active = true;
    QRCode.toDataURL(`holochain://agent/${identity.agentPubKey}`, {
      width: 220,
      margin: 1,
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [identity?.agentPubKey]);

  const handleCopyAddress = async () => {
    if (!identity?.agentPubKey) return;
    try {
      await navigator.clipboard.writeText(identity.agentPubKey);
    } catch {
      // Fallback for restricted clipboard environments
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSync = async () => {
    setSyncingNow(true);
    try {
      await onManualSync();
    } finally {
      setSyncingNow(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-slate-50 select-none dark:bg-[#0B0E11]">
      <div className="border-b border-slate-200/80 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-[#12161C]">
        <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
          Wallet & Device Identity
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Unyt multi-unit balances, verified receipts, and local Lair keystore
        </p>
      </div>

      <div className="sheet-scroll flex-1 space-y-4 overflow-y-auto px-4 py-4 pb-6">
        {/* Multi-Unit Balances Card */}
        <div className="rounded-2xl bg-slate-900 p-4 text-white shadow-sm dark:border dark:border-slate-800 dark:bg-[#141A22]">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-medium text-slate-300">
                Payment Units ({wallet?.paymentUnitCode ?? 'GBP-Credit'})
              </div>
              {loading && !wallet ? (
                <div className="mt-2 h-8 w-28 animate-pulse rounded-lg bg-white/15" />
              ) : (
                <div className="mt-1 text-3xl font-bold tracking-tight tabular-nums">
                  {formatGBP(wallet?.paymentUnitsBalance ?? 0)}
                </div>
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
              <ShieldCheck className="h-4 w-4" />
              Local Ledger
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-3.5">
            <div className="rounded-xl bg-white/8 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                <Ticket className="h-3.5 w-3.5 text-emerald-400" />
                Service Units (km)
              </div>
              <div className="mt-1 text-base font-bold tracking-tight tabular-nums">
                {(wallet?.serviceUnitKmBalance ?? 0).toFixed(1)} km
              </div>
            </div>

            <div className="rounded-xl bg-white/8 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                <Ticket className="h-3.5 w-3.5 text-emerald-400" />
                Service Units (min)
              </div>
              <div className="mt-1 text-base font-bold tracking-tight tabular-nums">
                {wallet?.serviceUnitMinBalance ?? 0} min
              </div>
            </div>
          </div>
        </div>

        {/* My Device Identity (Lair Keystore) + Zero-Arc Sync Health */}
        {identity && (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#12161C]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <PeerAvatar src={identity.avatarUrl} name={identity.displayName} />
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {identity.displayName}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap font-medium text-slate-700 dark:text-slate-200">
                      <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                      {identity.peerRating.toFixed(2)}
                    </span>
                    <span aria-hidden="true" className="shrink-0">·</span>
                    <span className="shrink-0 whitespace-nowrap">
                      {pluralise(identity.totalPeerTrips, 'trip')}
                    </span>
                    <span aria-hidden="true" className="shrink-0">·</span>
                    <span className="min-w-0 truncate">{identity.verifiedByAlliance}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setQrOpen((v) => !v)}
                aria-expanded={qrOpen}
                aria-label="Toggle QR code for device identity"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <QrCode className="h-4 w-4" />
              </button>
            </div>

            {/* Copyable Device Address row */}
            <div className="mt-3.5 rounded-xl bg-slate-50 p-3 dark:bg-[#1A2029]">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1 font-medium">
                  <KeyRound className="h-3 w-3" />
                  My Device Identity (Lair Keystore)
                </span>
                <button
                  type="button"
                  onClick={handleCopyAddress}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="mt-1 truncate font-mono-tabular text-xs font-medium text-slate-800 select-text dark:text-slate-200">
                {identity.agentPubKey}
              </div>
            </div>

            {qrOpen && (
              <div className="mt-3 flex flex-col items-center rounded-xl border border-slate-200 bg-white p-4 text-center dark:border-slate-700 dark:bg-[#161B22]">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="QR code of local Lair keystore AgentPubKey"
                    className="h-40 w-40 rounded-lg bg-white p-1.5"
                  />
                ) : (
                  <div className="flex h-40 w-40 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-500">
                    Generating QR…
                  </div>
                )}
                <div className="mt-2 text-xs font-semibold text-slate-900 dark:text-white">
                  Scan to verify peer identity
                </div>
                <div className="mt-0.5 font-mono-tabular text-[10px] text-slate-500 select-text dark:text-slate-400">
                  {truncateKey(identity.agentPubKey, 12, 10)}
                </div>
              </div>
            )}

            {/* Local Co-op Steward Attestation & Standing Women Driver Preference */}
            {identity.stewardAttestation?.verified && (
              <div className="mt-3.5 rounded-xl border border-emerald-600/30 bg-emerald-50/70 p-3 dark:border-emerald-500/30 dark:bg-emerald-950/30">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                        {identity.stewardAttestation.badgeLabel} · Verified Woman Rider
                      </div>
                      <div className="mt-0.5 text-[11px] text-emerald-900/80 dark:text-emerald-300/85">
                        Signed locally by {identity.stewardAttestation.stewardName} ·{' '}
                        {identity.stewardAttestation.issuedAt}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-slate-600 dark:text-slate-400">
                        <span>Stored only on this device (no central ID server)</span>
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                        Attestation: {truncateKey(identity.stewardAttestation.attestationHash, 10, 6)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-3 border-t border-emerald-600/20 pt-2.5 dark:border-emerald-500/20">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      Always prefer women drivers
                    </div>
                    <div className="text-[10.5px] text-slate-600 dark:text-slate-400">
                      Auto-apply on Quick Match and Reserve bookings
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={userPreferences.alwaysPreferWomenDrivers}
                    aria-label="Always prefer women drivers"
                    onClick={() =>
                      onUpdatePreferences({
                        alwaysPreferWomenDrivers: !userPreferences.alwaysPreferWomenDrivers,
                      })
                    }
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                      userPreferences.alwaysPreferWomenDrivers
                        ? 'bg-emerald-600'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                        userPreferences.alwaysPreferWomenDrivers
                          ? 'translate-x-5.5'
                          : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            {/* Zero-Arc Sync Health Diagnostics */}
            <div className="mt-3.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  {syncHealth.status === 'reconnecting' ? (
                    <WifiOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <Wifi className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {syncHealth.nodeMode}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {syncHealth.status === 'reconnecting'
                        ? `Reconnecting · ${syncHealth.queuedActionsCount} queued`
                        : `${syncHealth.connectedPeers} peers · ${syncHealth.gossipLatencyMs} ms fetch`}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSync}
                  disabled={syncingNow}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                  Sync
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Recent RAVE Transaction History */}
        <div>
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Verified RAVE History
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {pluralise(wallet?.receipts.length ?? 0, 'receipt')}
            </span>
          </div>

          <div className="space-y-2.5">
            {(wallet?.receipts ?? []).map((receipt: RaveReceipt) => {
              const isOpen = expandedReceiptId === receipt.id;
              const isBulk = receipt.type === 'bulk_coop_settlement';
              const splitParties = receipt.splitParties ?? [];
              const isSplit = splitParties.length > 1;
              const displayedCharge = isSplit
                ? receipt.personalShareSettled ?? receipt.totalSettled
                : receipt.totalSettled;
              const formattedDate = new Date(receipt.createdAt).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={receipt.id}
                  className="rounded-2xl border border-slate-200/90 bg-white p-3.5 dark:border-slate-800 dark:bg-[#12161C]"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedReceiptId(isOpen ? null : receipt.id)}
                    className="flex w-full items-start justify-between gap-3 text-left"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          isBulk
                            ? 'bg-slate-100 text-slate-700 dark:bg-[#1D2430] dark:text-slate-200'
                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                        }`}
                      >
                        {isBulk ? (
                          <Layers className="h-4 w-4" />
                        ) : isSplit ? (
                          <Users className="h-4 w-4" />
                        ) : (
                          <FileCheck2 className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {isBulk
                            ? receipt.counterpartyName
                            : `${receipt.pickupLabel} → ${receipt.dropoffLabel}`}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{receipt.allianceName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formattedDate}</span>
                        </div>
                        {isSplit && (
                          <div className="mt-1 text-[10.5px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                            Your share: {formatGBP(displayedCharge)} of{' '}
                            {formatGBP(receipt.totalSettled)} · Split {splitParties.length} ways
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <div className="text-right tabular-nums tracking-tight">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          {formatGBP(displayedCharge)}
                        </div>
                        <div className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                          {receipt.status === 'verified' ? 'RAVE verified' : 'Pending sync'}
                        </div>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-[11px] tabular-nums dark:border-slate-800">
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Agreement hash</span>
                        <span className="font-mono-tabular select-text text-slate-800 dark:text-slate-200">
                          {truncateKey(receipt.agreementHash, 10, 6)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Counterparty</span>
                        <span className="text-slate-800 dark:text-slate-200">
                          {receipt.counterpartyName}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Service Units</span>
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {receipt.distanceKm.toFixed(1)} km · {receipt.durationMin} min
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">
                          Co-op fee ({receipt.breakdown.coopFeePercent}%)
                        </span>
                        <span className="font-medium tracking-tight text-emerald-700 dark:text-emerald-400">
                          {formatGBP(receipt.breakdown.coopFeeAmount)}
                        </span>
                      </div>
                      {isSplit && (
                        <div className="mt-2 rounded-xl bg-slate-50 p-2.5 dark:bg-[#1A2029]">
                          <div className="mb-1.5 text-[10px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                            Multi-Party RAVE Shares ({splitParties.length} peers)
                          </div>
                          <div className="space-y-1">
                            {splitParties.map((party) => (
                              <div key={party.id} className="flex justify-between gap-2">
                                <span className="truncate text-slate-700 dark:text-slate-200">
                                  {party.isSelf ? `${party.name} (You)` : party.name}
                                  {party.exitLabel ? ` · ${party.exitLabel}` : ''}
                                </span>
                                <span className="shrink-0 font-semibold text-slate-900 dark:text-white">
                                  {formatGBP(party.settledAmount)} ({party.percent}%)
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {receipt.bundledTripsCount && (
                        <div className="flex justify-between">
                          <span className="text-slate-500 dark:text-slate-400">
                            Bundled trips
                          </span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {pluralise(receipt.bundledTripsCount, 'trip')} in single RAVE
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
