import {
  CalendarClock,
  Pencil,
  Repeat,
  ShieldCheck,
  Sparkles,
  Train,
  Trash2,
  X,
} from 'lucide-react';
import { ReservedRide } from '../services/holochainAdapter';
import { formatGBP } from '../services/unytPricing';
import { PeerAvatar } from './PeerAvatar';
import {
  formatDateHeading,
  formatShortTime,
  formatWeekdaySummary,
} from './ScheduleRideSheet';

interface UpcomingRidesDrawerProps {
  open: boolean;
  reservations: ReservedRide[];
  onModify: (reservation: ReservedRide) => void;
  onCancel: (reservationId: string) => void;
  onClose: () => void;
}

export function UpcomingRidesDrawer({
  open,
  reservations,
  onModify,
  onCancel,
  onClose,
}: UpcomingRidesDrawerProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Upcoming Rides"
      onClick={onClose}
      className="absolute inset-0 z-40 flex items-end bg-slate-950/50 backdrop-blur-[2px] select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88%] w-full flex-col rounded-t-3xl bg-white shadow-2xl dark:bg-[#12161C]"
      >
        {/* Header */}
        <div className="shrink-0 border-b border-slate-100 px-5 pt-3 pb-3 dark:border-slate-800">
          <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                Upcoming Rides
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {reservations.length === 0
                  ? 'No reserved peer journeys yet'
                  : `${reservations.length} locked Smart Agreement reservation${
                      reservations.length === 1 ? '' : 's'
                    }`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Upcoming Rides"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#1A2029] dark:text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Reservation List */}
        <div className="sheet-scroll flex-1 space-y-3 overflow-y-auto px-5 py-4 pb-6">
          {reservations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center dark:border-slate-800">
              <CalendarClock className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                No upcoming rides scheduled
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Tap “Now ▾” on the home screen to reserve a ride up to 90 days in advance.
              </p>
            </div>
          ) : (
            reservations.map((res) => {
              const pickupDt = new Date(res.recommendedPickupIso);
              const targetDt = new Date(res.schedule.scheduledIso);
              return (
                <article
                  key={res.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#161B22]"
                >
                  {/* Top time + locked fare row */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                        <CalendarClock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        <span>
                          {formatDateHeading(pickupDt)} · {formatShortTime(pickupDt)}
                        </span>
                      </div>
                      {res.schedule.mode === 'arrive_by' && (
                        <div className="mt-0.5 text-[11px] font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                          Arrive by {formatShortTime(targetDt)} (incl. 10 min buffer)
                        </div>
                      )}
                    </div>

                    <div className="text-right tabular-nums tracking-tight">
                      <div className="text-base font-bold text-slate-900 dark:text-white">
                        {formatGBP(res.lockedBreakdown.totalPaymentUnits)}
                      </div>
                      <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        Locked Smart Rate
                      </div>
                    </div>
                  </div>

                  {/* Route spine with numbered intermediate stops */}
                  <div className="mt-3 space-y-1.5 rounded-xl bg-white p-2.5 text-xs dark:bg-[#10141A]">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-600" />
                      <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                        {res.pickup.name}
                      </span>
                    </div>

                    {res.stops.map((stop, idx) => (
                      <div key={`${res.id}-stop-${idx}`} className="flex items-center gap-2">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[9px] font-bold text-white dark:bg-emerald-500 dark:text-slate-950">
                          {idx + 1}
                        </span>
                        <span className="truncate text-slate-600 dark:text-slate-300">
                          {stop.name}
                        </span>
                      </div>
                    ))}

                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 shrink-0 rounded-[2px] bg-slate-900 dark:bg-white" />
                      <span className="truncate font-semibold text-slate-900 dark:text-white">
                        {res.dropoff.name}
                      </span>
                    </div>
                  </div>

                  {/* Badges: Saver Window, Repeat Commute, Train/Flight Sync */}
                  {(res.schedule.flexibleWindow === 'flex_15m' ||
                    res.schedule.repeatDays.length > 0 ||
                    res.schedule.transitSyncCode) && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {res.schedule.flexibleWindow === 'flex_15m' && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[10.5px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <Sparkles className="h-3 w-3" />
                          ±15 min Saver (-5%)
                        </span>
                      )}
                      {res.schedule.repeatDays.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 px-2 py-1 text-[10.5px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          <Repeat className="h-3 w-3" />
                          {formatWeekdaySummary(res.schedule.repeatDays)}
                        </span>
                      )}
                      {res.schedule.transitSyncCode && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[10.5px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <Train className="h-3 w-3" />
                          {res.schedule.transitSyncCode} · Auto-adjusts
                        </span>
                      )}
                    </div>
                  )}

                  {/* Pre-matched driver row */}
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PeerAvatar
                        src={res.preMatchedDriver.avatarUrl}
                        name={res.preMatchedDriver.name}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {res.preMatchedDriver.name}
                        </div>
                        <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {res.preMatchedDriver.vehicleModel} ·{' '}
                          <span className="font-mono-tabular">
                            {res.preMatchedDriver.registrationPlate}
                          </span>
                        </div>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-100/80 px-2 py-1 text-[10.5px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                      <ShieldCheck className="h-3 w-3" />
                      Pre-matched
                    </span>
                  </div>

                  {/* Guarantee footer */}
                  <div className="mt-2 text-[10.5px] text-slate-500 dark:text-slate-400">
                    {res.inclusiveWaitMin} min inclusive wait · Free cancellation up to{' '}
                    {res.freeCancelBeforeMin} min before pickup
                  </div>

                  {/* Modify & Cancel actions */}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onModify(res)}
                      className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#12161C] dark:text-slate-100 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Modify
                    </button>
                    <button
                      type="button"
                      onClick={() => onCancel(res.id)}
                      className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
