import { useState } from 'react';
import { FastForward, ShieldCheck, Sparkles, X } from 'lucide-react';
import { RiderProfileType } from '../services/holochainAdapter';

export interface SimActionItem {
  id: string;
  label: string;
  description: string;
  onTrigger: () => void;
}

export interface SimToggleItem {
  id: string;
  label: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
}

interface FloatingSimPillProps {
  actions: SimActionItem[];
  toggles?: SimToggleItem[];
  riderProfile?: RiderProfileType;
  onRiderProfileChange?: (profile: RiderProfileType) => void;
  topOffsetClass?: string;
  placement?: 'top-right' | 'bottom-right';
}

export function FloatingSimPill({
  actions,
  toggles = [],
  riderProfile,
  onRiderProfileChange,
  topOffsetClass = 'top-16',
  placement = 'top-right',
}: FloatingSimPillProps) {
  const [open, setOpen] = useState(false);

  const hasContent =
    actions.length > 0 || toggles.length > 0 || Boolean(onRiderProfileChange);
  if (!hasContent) return null;

  const isBottom = placement === 'bottom-right';

  return (
    <div
      className={`pointer-events-auto absolute right-4 z-30 flex items-end select-none ${
        isBottom ? 'bottom-4 flex-col-reverse' : `${topOffsetClass} flex-col`
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Open demo simulation controls"
        className="flex h-8 items-center gap-1.5 rounded-full border border-slate-300/80 bg-white/95 px-2.5 text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur-md transition-colors hover:bg-white dark:border-slate-700/80 dark:bg-[#161B22]/95 dark:text-slate-200 dark:hover:bg-[#1E2530]"
      >
        <Sparkles className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
        <span>Sim</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Simulation shortcuts"
          className={`${
            isBottom ? 'mb-1.5' : 'mt-1.5'
          } w-64 rounded-2xl border border-slate-200/90 bg-white/95 p-2.5 shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-[#161B22]/95`}
        >
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              Demo simulation
            </span>
            <button
              type="button"
              aria-label="Close simulation popover"
              onClick={() => setOpen(false)}
              className="flex h-6 w-6 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <X className="h-3 w-3" />
            </button>
          </div>

          {/* Rider Profile Switcher (for testing Women Driver/Rider Preferences) */}
          {onRiderProfileChange && riderProfile && (
            <div className="mb-2 rounded-xl bg-slate-50 p-2 dark:bg-[#1E2530]">
              <div className="mb-1.5 flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                <span>Rider Profile</span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { id: 'standard', label: 'Standard Rider' },
                    { id: 'verified_woman', label: 'Verified Woman' },
                  ] as const
                ).map((opt) => {
                  const active = riderProfile === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onRiderProfileChange(opt.id)}
                      className={`h-8 rounded-lg px-2 text-[10.5px] font-semibold transition-colors ${
                        active
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-[#12161C] dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Simulation Toggles (e.g. Low supply nearby) */}
          {toggles.length > 0 && (
            <div className="mb-2 space-y-1.5">
              {toggles.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="switch"
                  aria-checked={item.checked}
                  onClick={() => item.onToggle(!item.checked)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-left text-[11px] font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#12161C] dark:text-slate-200"
                >
                  <span className="leading-snug">{item.label}</span>
                  <span
                    className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                      item.checked ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow-2xs transition-transform ${
                        item.checked ? 'translate-x-4.5' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Contextual Fast-Forward & Peer Approval Actions */}
          {actions.length > 0 && (
            <div className="space-y-1">
              {actions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => {
                    action.onTrigger();
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-left text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
                >
                  <FastForward className="h-3.5 w-3.5 shrink-0 text-emerald-400 dark:text-emerald-600" />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold">{action.label}</div>
                    <div className="truncate text-[10px] opacity-75">{action.description}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
