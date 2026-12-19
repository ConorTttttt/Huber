import { Check, MapPin, ShieldCheck, X } from 'lucide-react';
import { RegionalAlliance } from '../services/holochainAdapter';
import { formatGBP } from '../services/unytPricing';

interface AllianceSwitcherModalProps {
  open: boolean;
  alliances: RegionalAlliance[];
  activeAllianceId: string;
  onSelect: (allianceId: string) => void;
  onClose: () => void;
}

export function AllianceSwitcherModal({
  open,
  alliances,
  activeAllianceId,
  onSelect,
  onClose,
}: AllianceSwitcherModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Switch Regional Rideshare Alliance"
      className="absolute inset-0 z-50 flex items-end bg-slate-950/50 backdrop-blur-[2px]"
    >
      <div className="w-full rounded-t-3xl bg-white p-5 pb-7 shadow-2xl dark:bg-[#12161C] dark:text-slate-100">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />

        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Regional Alliance
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Each local co-operative sets transparent regional rates and fees.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close alliance switcher"
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          {alliances.map((alliance) => {
            const isActive = alliance.id === activeAllianceId;
            return (
              <button
                key={alliance.id}
                type="button"
                onClick={() => {
                  onSelect(alliance.id);
                  onClose();
                }}
                className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
                  isActive
                    ? 'border-emerald-600 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/35'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161B22] dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {alliance.name}
                    </span>
                    <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      · {alliance.feeSummary}
                    </span>
                  </div>
                  {isActive && (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>

                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {alliance.description}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    {alliance.city}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Base {formatGBP(alliance.priceSheet.baseFlagfall)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatGBP(alliance.priceSheet.ratePerKm)}/km
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatGBP(alliance.priceSheet.ratePerMin)}/min
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                    {alliance.activePeersCount} local peers
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
