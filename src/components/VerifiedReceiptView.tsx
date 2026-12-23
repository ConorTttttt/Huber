import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  ShieldCheck,
  Star,
  Users,
} from 'lucide-react';
import { ActiveTrip, RaveReceipt } from '../services/holochainAdapter';
import { formatGBP, truncateKey } from '../services/unytPricing';
import { PeerAvatar } from './PeerAvatar';

interface VerifiedReceiptViewProps {
  trip: ActiveTrip;
  receipt: RaveReceipt;
  onSubmitFeedback: (
    receiptId: string,
    rating: number,
    tipAmount: number,
    endorsements: string[]
  ) => Promise<void>;
  onDone: () => void;
}

const TIP_OPTIONS = [0, 1, 2, 3];

const ENDORSEMENT_TAGS = [
  'Smooth driving',
  'Spotless vehicle',
  'Great route',
  'Friendly',
];

export function VerifiedReceiptView({
  trip,
  receipt,
  onSubmitFeedback,
  onDone,
}: VerifiedReceiptViewProps) {
  const [rating, setRating] = useState<number>(receipt.ratingGiven ?? 0);
  const [selectedTags, setSelectedTags] = useState<string[]>(receipt.endorsementsGiven ?? []);
  const [tipAmount, setTipAmount] = useState<number>(receipt.tipAmount ?? 0);
  const [splitDrawerOpen, setSplitDrawerOpen] = useState(true);
  const [techDrawerOpen, setTechDrawerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await onSubmitFeedback(receipt.id, rating > 0 ? rating : 5, tipAmount, selectedTags);
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  };

  const finalTotal = receipt.breakdown.totalPaymentUnits + tipAmount;
  const splitParties = receipt.splitParties ?? [];
  const isSplitReceipt = splitParties.length > 1;
  const personalBase =
    receipt.personalShareSettled != null
      ? receipt.personalShareSettled - receipt.tipAmount
      : receipt.breakdown.totalPaymentUnits;
  const personalTotal = personalBase + tipAmount;

  return (
    <div className="flex h-full flex-col bg-white select-none dark:bg-[#0D1117]">
      <div className="sheet-scroll flex-1 overflow-y-auto px-5 pt-4 pb-5">
        {/* Arrival confirmation header */}
        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <h1 className="mt-2.5 text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Arrived · {receipt.status === 'simulated' ? 'Demo payment' : 'Sync pending'}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {trip.pickup.name} to {trip.dropoff.name}
          </p>
          {receipt.stopLabels && receipt.stopLabels.length > 0 && (
            <p className="mt-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              Via {receipt.stopLabels.join(' · ')}
            </p>
          )}

          {/* Simulated receipt · No RAVE executed marker */}
          <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <FileCheck2 className="h-3.5 w-3.5" />
            <span>Simulated receipt · No RAVE executed</span>
          </div>
        </div>

        {/* Settled fare card */}
        <div className="mt-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#141921]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isSplitReceipt
                ? `Your share (${receipt.breakdown.paymentUnitCode})`
                : `Demo total (${receipt.breakdown.paymentUnitCode})`}
            </span>
            <span className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
              {formatGBP(isSplitReceipt ? personalTotal : finalTotal)}
            </span>
          </div>

          {isSplitReceipt && (
            <div className="mt-1.5 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11.5px] font-semibold text-emerald-900 tabular-nums dark:bg-emerald-950/50 dark:text-emerald-200">
              <Users className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                Your share: {formatGBP(personalTotal)} of {formatGBP(finalTotal)} · Split{' '}
                {splitParties.length} ways
              </span>
            </div>
          )}

          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-3 text-xs tabular-nums dark:border-slate-800">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Distance</div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {receipt.distanceKm.toFixed(1)} km
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Duration</div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {receipt.durationMin} min
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Driver payout</div>
              <div className="font-semibold tracking-tight text-emerald-700 dark:text-emerald-400">
                {formatGBP(receipt.breakdown.driverNetPayout + tipAmount)}
              </div>
            </div>
          </div>

          {/* Expandable Multi-Party RAVE Split Breakdown */}
          {isSplitReceipt && (
            <div className="mt-3 border-t border-slate-200/80 pt-2 dark:border-slate-800">
              <button
                type="button"
                aria-expanded={splitDrawerOpen}
                onClick={() => setSplitDrawerOpen((v) => !v)}
                className="flex min-h-[38px] w-full items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <span>Multi-party RAVE breakdown ({splitParties.length} peers)</span>
                {splitDrawerOpen ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                )}
              </button>

              {splitDrawerOpen && (
                <div className="mt-1.5 space-y-1.5 rounded-xl bg-white p-3 text-[11px] dark:bg-[#0D1117]">
                  {splitParties.map((party) => (
                    <div
                      key={party.id}
                      className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 last:border-b-0 last:pb-0 dark:border-slate-800/80"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                          <span className="truncate">
                            {party.isSelf ? `${party.name} (You)` : party.name}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                              party.status === 'settled'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                            }`}
                          >
                            {party.status === 'settled' ? 'Settled' : 'Pending sync'}
                          </span>
                        </div>
                        {party.exitLabel && (
                          <div className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                            Exited: {party.exitLabel}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 text-right tabular-nums tracking-tight">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {formatGBP(party.settledAmount)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {party.percent}%
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Expandable technical RAVE drawer */}
          <div className="mt-2.5 border-t border-slate-200/80 pt-2 dark:border-slate-800">
            <button
              type="button"
              aria-expanded={techDrawerOpen}
              onClick={() => setTechDrawerOpen((v) => !v)}
              className="flex min-h-[40px] w-full items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <span>Inspect RAVE technical proof & co-op split</span>
              {techDrawerOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {techDrawerOpen && (
              <div className="mt-2 space-y-2 rounded-xl bg-white p-3 text-[11px] dark:bg-[#0D1117]">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Agreement hash</span>
                  <span className="font-mono-tabular select-text text-slate-800 dark:text-slate-200">
                    {truncateKey(receipt.agreementHash, 10, 8)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Entry hash</span>
                  <span className="font-mono-tabular select-text text-slate-800 dark:text-slate-200">
                    {truncateKey(receipt.entryHash, 10, 8)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Service Units consumed</span>
                  <span className="font-medium tabular-nums text-slate-800 dark:text-slate-200">
                    {receipt.distanceKm.toFixed(2)} km · {receipt.durationMin} min
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Demo Payment Units</span>
                  <span className="font-medium tabular-nums tracking-tight text-slate-800 dark:text-slate-200">
                    {formatGBP(finalTotal)} {receipt.breakdown.paymentUnitCode}
                  </span>
                </div>
                {receipt.breakdown.poolDiscountAmount > 0 && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      Co-op Share (Pool · -{receipt.breakdown.poolDiscountPercent}%)
                    </span>
                    <span className="font-medium tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400">
                      -{formatGBP(receipt.breakdown.poolDiscountAmount)}
                    </span>
                  </div>
                )}
                {receipt.breakdown.stopCount > 0 && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      Multi-stop wait allowance
                    </span>
                    <span className="font-medium tabular-nums text-slate-800 dark:text-slate-200">
                      {receipt.breakdown.stopCount} stop{receipt.breakdown.stopCount > 1 ? 's' : ''} ·{' '}
                      {receipt.breakdown.freeWaitMinPerStop}m free/stop
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    Aggregated co-op fee ({receipt.breakdown.coopFeePercent}%)
                  </span>
                  <span className="font-medium tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400">
                    {formatGBP(receipt.breakdown.coopFeeAmount)} → {receipt.allianceName}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">Co-signatures</span>
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Simulated only
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Driver Peer Rating, Endorsement Tags & Permanent Tip Row */}
        <div className="mt-3.5 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#141921]">
          <div className="flex items-center gap-3">
            {trip.driver && (
              <PeerAvatar src={trip.driver.avatarUrl} name={trip.driver.name} />
            )}
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Rate your trip with {trip.driver?.name ?? receipt.counterpartyName}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {rating > 0
                  ? `${rating} out of 5 stars · Select highlights below`
                  : `Tap a star to endorse your peer driver in ${receipt.allianceName}`}
              </div>
            </div>
          </div>

          {/* 0 unselected stars initially */}
          <div
            className="mt-3.5 flex items-center justify-center gap-2"
            role="radiogroup"
            aria-label="Star rating"
          >
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                role="radio"
                aria-checked={rating === star}
                aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
                onClick={() => setRating(star)}
                className="flex h-11 w-11 items-center justify-center rounded-xl transition-transform active:scale-95"
              >
                <Star
                  className={`h-7 w-7 transition-colors ${
                    star <= rating
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-slate-300 dark:text-slate-700'
                  }`}
                />
              </button>
            ))}
          </div>

          {/* Selectable Peer Endorsement Tags */}
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {ENDORSEMENT_TAGS.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleTag(tag)}
                  className={`h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2029] dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>

          {/* Tip row permanently visible so layout never jumps */}
          <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
            <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              Add a direct tip (100% to driver)
            </div>
            <div className="grid grid-cols-4 gap-2">
              {TIP_OPTIONS.map((amt) => {
                const active = tipAmount === amt;
                return (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setTipAmount(amt)}
                    className={`h-10 rounded-xl border text-xs font-semibold tabular-nums tracking-tight transition-colors ${
                      active
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2029] dark:text-slate-200'
                    }`}
                  >
                    {amt === 0 ? 'No tip' : formatGBP(amt)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Footer CTA */}
      <div className="border-t border-slate-100 px-5 py-4 dark:border-slate-800">
        {submitted ? (
          <button
            type="button"
            onClick={onDone}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-slate-900 text-sm font-semibold text-white dark:bg-white dark:text-slate-950"
          >
            Back to home map
          </button>
        ) : (
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={onDone}
              className="flex h-12 items-center justify-center rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300"
            >
              Skip
            </button>
            <button
              type="button"
              disabled={submitting || (rating === 0 && tipAmount === 0 && selectedTags.length === 0)}
              onClick={handleSubmit}
              className="flex h-12 flex-1 items-center justify-center rounded-xl bg-emerald-600 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-45"
            >
              {submitting ? 'Signing receipt…' : 'Submit rating & finish'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
