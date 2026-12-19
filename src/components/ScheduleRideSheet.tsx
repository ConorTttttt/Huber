import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  Check,
  Clock,
  Repeat,
  ShieldCheck,
  Sparkles,
  Train,
  X,
} from 'lucide-react';
import {
  FlexibleWindow,
  RideScheduleConfig,
  ScheduleMode,
  SchedulePreset,
  WeekdayCode,
} from '../services/holochainAdapter';
import {
  calculateRecommendedPickupTime,
  roundUpToNext5Min,
} from '../services/unytPricing';

const WEEKDAYS: WeekdayCode[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FIVE_MIN_OPTIONS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => i);

const TRANSIT_SUGGESTIONS = [
  'Avanti 9S47 · Lancaster',
  'BA1386 · MAN',
  'LNER 1N14 · Piccadilly',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatShortTime(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatDateHeading(date: Date, nowRef = new Date()): string {
  const todayKey = toLocalDateKey(nowRef);
  const tomorrow = new Date(nowRef);
  tomorrow.setDate(nowRef.getDate() + 1);
  const tomorrowKey = toLocalDateKey(tomorrow);
  const key = toLocalDateKey(date);

  if (key === todayKey) return 'Today';
  if (key === tomorrowKey) return 'Tomorrow';
  return date.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function formatSchedulePillLabel(config: RideScheduleConfig): string {
  if (config.preset === 'now') return 'Now';
  if (config.preset === 'in_15m' && config.mode === 'pickup_at') return 'In 15m';
  if (config.preset === 'in_30m' && config.mode === 'pickup_at') return 'In 30m';
  if (config.preset === 'in_60m' && config.mode === 'pickup_at') return 'In 1h';

  const dt = new Date(config.scheduledIso);
  const timeStr = formatShortTime(dt);
  const dayStr = formatDateHeading(dt);
  const compactDay =
    dayStr === 'Today' ? '' : dayStr === 'Tomorrow' ? 'Tmrw ' : `${dayStr.replace(/^[A-Za-z]+,\s*/, '')} `;
  if (config.mode === 'arrive_by') {
    return `${compactDay}Arr ${timeStr}`.trim();
  }
  return `${compactDay}${timeStr}`.trim();
}

export function formatWeekdaySummary(days: WeekdayCode[]): string {
  if (days.length === 0) return '';
  const weekdaysOnly: WeekdayCode[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  if (
    days.length === 5 &&
    weekdaysOnly.every((d) => days.includes(d))
  ) {
    return 'Mon–Fri';
  }
  if (days.length === 7) return 'Every day';
  return days.join(', ');
}

interface ScheduleRideSheetProps {
  open: boolean;
  value: RideScheduleConfig;
  estimatedDurationMin: number;
  cityName: string;
  onApply: (config: RideScheduleConfig) => void;
  onClose: () => void;
}

export function ScheduleRideSheet({
  open,
  value,
  estimatedDurationMin,
  cityName,
  onApply,
  onClose,
}: ScheduleRideSheetProps) {
  const [preset, setPreset] = useState<SchedulePreset>(value.preset);
  const [mode, setMode] = useState<ScheduleMode>(value.mode);
  const [dateKey, setDateKey] = useState<string>(() =>
    toLocalDateKey(new Date(value.scheduledIso))
  );
  const [hour, setHour] = useState<number>(() => new Date(value.scheduledIso).getHours());
  const [minute, setMinute] = useState<number>(() => {
    const m = new Date(value.scheduledIso).getMinutes();
    return Math.floor(m / 5) * 5;
  });
  const [flexibleWindow, setFlexibleWindow] = useState<FlexibleWindow>(value.flexibleWindow);
  const [repeatEnabled, setRepeatEnabled] = useState<boolean>(value.repeatDays.length > 0);
  const [repeatDays, setRepeatDays] = useState<WeekdayCode[]>(value.repeatDays);
  const [transitEnabled, setTransitEnabled] = useState<boolean>(Boolean(value.transitSyncCode));
  const [transitCode, setTransitCode] = useState<string>(value.transitSyncCode ?? '');

  // Generate selectable dates from today up to 90 days ahead
  const dateOptions = useMemo(() => {
    const base = new Date();
    base.setHours(0, 0, 0, 0);
    const list: Array<{ key: string; date: Date; shortLabel: string; fullLabel: string }> = [];
    for (let offset = 0; offset <= 90; offset += 1) {
      const d = new Date(base);
      d.setDate(base.getDate() + offset);
      const key = toLocalDateKey(d);
      const shortLabel =
        offset === 0
          ? 'Today'
          : offset === 1
          ? 'Tomorrow'
          : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
      const fullLabel =
        offset === 0
          ? `Today · ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
          : offset === 1
          ? `Tomorrow · ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
          : d.toLocaleDateString('en-GB', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              year: offset > 45 ? 'numeric' : undefined,
            });
      list.push({ key, date: d, shortLabel, fullLabel });
    }
    return list;
  }, [open]);

  // Sync local draft whenever opened
  useEffect(() => {
    if (!open) return;
    const baseDate =
      value.preset === 'now'
        ? roundUpToNext5Min(new Date(Date.now() + 15 * 60 * 1000))
        : new Date(value.scheduledIso);
    setPreset(value.preset);
    setMode(value.mode);
    setDateKey(toLocalDateKey(baseDate));
    setHour(baseDate.getHours());
    setMinute(Math.floor(baseDate.getMinutes() / 5) * 5);
    setFlexibleWindow(value.flexibleWindow);
    setRepeatEnabled(value.repeatDays.length > 0);
    setRepeatDays(value.repeatDays);
    setTransitEnabled(Boolean(value.transitSyncCode));
    setTransitCode(value.transitSyncCode ?? '');
  }, [open, value]);

  if (!open) return null;

  const selectedDate = (() => {
    const [y, m, d] = dateKey.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, hour, minute, 0, 0);
  })();

  const routeDuration = Math.max(8, estimatedDurationMin || 15);
  const recommendedPickupDate = calculateRecommendedPickupTime(
    selectedDate.toISOString(),
    routeDuration,
    10
  );

  const handleSelectPreset = (nextPreset: SchedulePreset) => {
    setPreset(nextPreset);
    if (nextPreset === 'now') {
      setMode('pickup_at');
      setFlexibleWindow('exact');
      return;
    }
    const offsetMin =
      nextPreset === 'in_15m' ? 15 : nextPreset === 'in_30m' ? 30 : 60;
    const target = roundUpToNext5Min(new Date(Date.now() + offsetMin * 60 * 1000));
    setDateKey(toLocalDateKey(target));
    setHour(target.getHours());
    setMinute(target.getMinutes());
  };

  const handleSwitchMode = (nextMode: ScheduleMode) => {
    setMode(nextMode);
    if (preset === 'now') {
      const lead = nextMode === 'arrive_by' ? routeDuration + 25 : 30;
      const target = roundUpToNext5Min(new Date(Date.now() + lead * 60 * 1000));
      setPreset('custom');
      setDateKey(toLocalDateKey(target));
      setHour(target.getHours());
      setMinute(target.getMinutes());
    }
  };

  const handleToggleDay = (day: WeekdayCode) => {
    setRepeatDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleApply = () => {
    const isNow = preset === 'now';
    onApply({
      preset,
      mode: isNow ? 'pickup_at' : mode,
      scheduledIso: isNow ? new Date().toISOString() : selectedDate.toISOString(),
      flexibleWindow: isNow ? 'exact' : flexibleWindow,
      repeatDays: isNow || !repeatEnabled ? [] : repeatDays,
      transitSyncCode:
        !isNow && transitEnabled && transitCode.trim()
          ? transitCode.trim()
          : undefined,
    });
    onClose();
  };

  const isReserved = preset !== 'now';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Schedule Ride"
      onClick={onClose}
      className="absolute inset-0 z-40 flex items-end bg-slate-950/50 backdrop-blur-[2px] select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[91%] w-full flex-col rounded-t-3xl bg-white shadow-2xl dark:bg-[#12161C]"
      >
        {/* Handle & Header */}
        <div className="shrink-0 border-b border-slate-100 px-5 pt-3 pb-3 dark:border-slate-800">
          <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                Schedule Ride
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Reserve up to 90 days ahead with locked local co-op rates
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Schedule Ride"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#1A2029] dark:text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="sheet-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* 1. Quick Presets */}
          <div>
            <div className="mb-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Quick departure
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'now', label: 'Leave now' },
                  { id: 'in_15m', label: 'In 15 min' },
                  { id: 'in_30m', label: 'In 30 min' },
                  { id: 'in_60m', label: 'In 1 hour' },
                ] as const
              ).map((item) => {
                const active = preset === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectPreset(item.id)}
                    className={`flex h-10 items-center justify-center rounded-xl border px-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2029] dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Mode Toggle: Pick up at vs Arrive by */}
          <div>
            <div
              role="tablist"
              aria-label="Scheduling mode"
              className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#1A2029]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'pickup_at'}
                onClick={() => handleSwitchMode('pickup_at')}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  mode === 'pickup_at'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-[#262E3B] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Clock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Pick up at
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'arrive_by'}
                onClick={() => handleSwitchMode('arrive_by')}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  mode === 'arrive_by'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-[#262E3B] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <CalendarClock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Arrive by
              </button>
            </div>
          </div>

          {/* 3. Date & Time Picker (Today up to 90 days ahead, 5-min intervals) */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#161B22]">
            <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {mode === 'arrive_by' ? 'Target arrival date & time' : 'Pickup date & time'}
              </span>
              <span>Up to 90 days ahead</span>
            </div>

            {/* Quick scrollable next-7-days strip */}
            <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-1">
              {dateOptions.slice(0, 7).map((opt) => {
                const selected = dateKey === opt.key && isReserved;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setDateKey(opt.key);
                      setPreset('custom');
                    }}
                    className={`h-8 shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      selected
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1E2530] dark:text-slate-200'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Full 90-day date selector + 5-min interval time selectors */}
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-6">
                <label
                  htmlFor="coride-schedule-date"
                  className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400"
                >
                  Date (next 90 days)
                </label>
                <select
                  id="coride-schedule-date"
                  aria-label="Select ride date"
                  value={dateKey}
                  onChange={(e) => {
                    setDateKey(e.target.value);
                    setPreset('custom');
                  }}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-[#12161C] dark:text-white"
                >
                  {dateOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.fullLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-3">
                <label
                  htmlFor="coride-schedule-hour"
                  className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400"
                >
                  Hour
                </label>
                <select
                  id="coride-schedule-hour"
                  aria-label="Select hour"
                  value={hour}
                  onChange={(e) => {
                    setHour(Number(e.target.value));
                    setPreset('custom');
                  }}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900 tabular-nums focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-[#12161C] dark:text-white"
                >
                  {HOUR_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {pad2(h)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-3">
                <label
                  htmlFor="coride-schedule-minute"
                  className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400"
                >
                  Min (5m)
                </label>
                <select
                  id="coride-schedule-minute"
                  aria-label="Select minute"
                  value={minute}
                  onChange={(e) => {
                    setMinute(Number(e.target.value));
                    setPreset('custom');
                  }}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900 tabular-nums focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-[#12161C] dark:text-white"
                >
                  {FIVE_MIN_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      :{pad2(m)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Automatic recommended pickup callout when "Arrive by" is selected */}
            {mode === 'arrive_by' && isReserved && (
              <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-emerald-600/30 bg-emerald-50/75 px-3 py-2.5 text-xs dark:border-emerald-500/30 dark:bg-emerald-950/35">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <div>
                  <div className="font-bold text-emerald-900 tabular-nums dark:text-emerald-200">
                    Recommended pickup: {formatShortTime(recommendedPickupDate)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-emerald-800/85 dark:text-emerald-300/80">
                    Calculated from your {routeDuration} min route + 10 min arrival buffer.
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 4. Flexible Window Toggle: Exact time vs ±15 min Co-op Saver Window */}
          <div>
            <div className="mb-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Pickup window
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={flexibleWindow === 'exact'}
                onClick={() => {
                  setFlexibleWindow('exact');
                  if (preset === 'now') handleSelectPreset('in_30m');
                }}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  flexibleWindow === 'exact'
                    ? 'border-slate-900 bg-slate-900/5 dark:border-white dark:bg-white/5'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161B22]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Exact time
                  </span>
                  {flexibleWindow === 'exact' && (
                    <Check className="h-3.5 w-3.5 text-slate-900 dark:text-white" />
                  )}
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                  Driver arrives at your chosen minute
                </p>
              </button>

              <button
                type="button"
                aria-pressed={flexibleWindow === 'flex_15m'}
                onClick={() => {
                  setFlexibleWindow('flex_15m');
                  if (preset === 'now') handleSelectPreset('in_30m');
                }}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  flexibleWindow === 'flex_15m'
                    ? 'border-emerald-600 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/30'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161B22]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    ±15 min Saver
                  </span>
                  <span className="rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    -5%
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                  Co-op Saver Window · Flexible peer dispatch
                </p>
              </button>
            </div>
          </div>

          {/* 5. Collapsible Optional Toggle: Repeat Commute */}
          <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#161B22]">
            <button
              type="button"
              aria-expanded={repeatEnabled}
              onClick={() => {
                const next = !repeatEnabled;
                setRepeatEnabled(next);
                if (next) {
                  if (preset === 'now') handleSelectPreset('in_60m');
                  if (repeatDays.length === 0) {
                    setRepeatDays(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
                  }
                }
              }}
              className="flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 dark:bg-[#232B38] dark:text-slate-200">
                  <Repeat className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-xs font-bold text-slate-900 dark:text-white">
                    Repeat Commute
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    {repeatEnabled && repeatDays.length > 0
                      ? `Recurring · ${formatWeekdaySummary(repeatDays)}`
                      : 'Create a recurring peer reservation'}
                  </span>
                </span>
              </span>
              <span
                className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                  repeatEnabled ? 'bg-emerald-600 justify-end' : 'bg-slate-200 dark:bg-slate-700 justify-start'
                }`}
              >
                <span className="h-5 w-5 rounded-full bg-white shadow-xs" />
              </span>
            </button>

            {repeatEnabled && (
              <div className="border-t border-slate-100 px-3.5 pt-2.5 pb-3.5 dark:border-slate-800">
                <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Select days</span>
                  <button
                    type="button"
                    onClick={() => setRepeatDays(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])}
                    className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Weekdays (Mon–Fri)
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {WEEKDAYS.map((day) => {
                    const active = repeatDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleToggleDay(day)}
                        className={`h-9 rounded-lg border text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2029] dark:text-slate-300'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 6. Collapsible Optional Toggle: Sync with Train / Flight */}
          <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#161B22]">
            <button
              type="button"
              aria-expanded={transitEnabled}
              onClick={() => {
                const next = !transitEnabled;
                setTransitEnabled(next);
                if (next && preset === 'now') {
                  handleSelectPreset('in_60m');
                }
              }}
              className="flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 dark:bg-[#232B38] dark:text-slate-200">
                  <Train className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-xs font-bold text-slate-900 dark:text-white">
                    Sync with Train / Flight
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    {transitEnabled && transitCode.trim()
                      ? transitCode.trim()
                      : `UK rail or airport arrival in ${cityName}`}
                  </span>
                </span>
              </span>
              <span
                className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                  transitEnabled ? 'bg-emerald-600 justify-end' : 'bg-slate-200 dark:bg-slate-700 justify-start'
                }`}
              >
                <span className="h-5 w-5 rounded-full bg-white shadow-xs" />
              </span>
            </button>

            {transitEnabled && (
              <div className="border-t border-slate-100 px-3.5 pt-2.5 pb-3.5 dark:border-slate-800">
                <input
                  type="text"
                  value={transitCode}
                  onChange={(e) => setTransitCode(e.target.value)}
                  placeholder="e.g. Avanti 9S47 · Lancaster or BA1386 · MAN"
                  aria-label="Train or flight service code"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 select-text focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#12161C] dark:text-white"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {TRANSIT_SUGGESTIONS.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setTransitCode(sample)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1E2530] dark:text-slate-300"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
                <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <Sparkles className="h-3 w-3" />
                  <span>Pickup auto-adjusts for delays</span>
                </div>
              </div>
            )}
          </div>

          {/* Reserve Guarantee Summary */}
          {isReserved && (
            <div className="flex items-start gap-2.5 rounded-2xl bg-slate-50 px-3.5 py-3 text-[11px] text-slate-600 dark:bg-[#1A2029] dark:text-slate-300">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="space-y-0.5">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Locked Smart Agreement Rate
                </div>
                <div>
                  15 min inclusive wait time · Free cancellation up to 60 min before pickup
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Confirm CTA */}
        <div className="shrink-0 border-t border-slate-100 px-5 pt-3 pb-4 dark:border-slate-800">
          <button
            type="button"
            onClick={handleApply}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-emerald-600 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 active:scale-[0.99]"
          >
            {isReserved
              ? mode === 'arrive_by'
                ? `Set Arrive by ${formatShortTime(selectedDate)}`
                : `Confirm schedule · ${formatDateHeading(selectedDate)} ${formatShortTime(selectedDate)}`
              : 'Leave now'}
          </button>
        </div>
      </div>
    </div>
  );
}
