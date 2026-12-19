import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  Home,
  LocateFixed,
  MapPin,
  Plus,
  X,
} from 'lucide-react';
import {
  LocationOption,
  RegionalAlliance,
  SavedPlace,
} from '../services/holochainAdapter';

export type PlanFieldTarget =
  | { type: 'pickup' }
  | { type: 'dropoff' }
  | { type: 'stop'; index: number };

interface StopSlot {
  key: string;
  location: LocationOption | null;
  text: string;
}

interface PlanRideSheetProps {
  open: boolean;
  initialField: PlanFieldTarget;
  alliance: RegionalAlliance;
  pickup: LocationOption;
  stops: LocationOption[];
  dropoff: LocationOption | null;
  savedPlaces: SavedPlace[];
  searchLocations: (query: string) => Promise<LocationOption[]>;
  onSelectPickup: (loc: LocationOption) => void;
  onChangeStops: (stops: LocationOption[]) => void;
  onSelectDropoff: (loc: LocationOption) => void;
  onSwapLocations: () => void;
  onUseCurrentLocation: () => Promise<LocationOption>;
  onSetFieldOnMap: (target: PlanFieldTarget) => void;
  onClose: () => void;
}

const MAX_STOPS = 3;

function buildCustomAddressLocation(
  text: string,
  alliance: RegionalAlliance,
  offsetSeed: number
): LocationOption {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) % 997;
  }
  const latDelta = ((hash % 41) - 20) * 0.00055 + offsetSeed * 0.0018;
  const lngDelta = (((hash >> 3) % 41) - 20) * 0.00065 - offsetSeed * 0.0015;
  return {
    id: `custom-addr-${Date.now()}-${Math.abs(offsetSeed)}`,
    allianceId: alliance.id,
    name: text.trim(),
    address: `${text.trim()}, ${alliance.city}`,
    coords: {
      lat: Number((alliance.centre.lat + latDelta).toFixed(5)),
      lng: Number((alliance.centre.lng + lngDelta).toFixed(5)),
    },
    category: 'landmark',
  };
}

function isSameTarget(a: PlanFieldTarget, b: PlanFieldTarget): boolean {
  if (a.type !== b.type) return false;
  if (a.type === 'stop' && b.type === 'stop') return a.index === b.index;
  return true;
}

export function PlanRideSheet({
  open,
  initialField,
  alliance,
  pickup,
  stops,
  dropoff,
  savedPlaces,
  searchLocations,
  onSelectPickup,
  onChangeStops,
  onSelectDropoff,
  onSwapLocations,
  onUseCurrentLocation,
  onSetFieldOnMap,
  onClose,
}: PlanRideSheetProps) {
  const [activeField, setActiveField] = useState<PlanFieldTarget>(initialField);
  const [pickupText, setPickupText] = useState(pickup.name);
  const [dropoffText, setDropoffText] = useState(dropoff?.name ?? '');
  const [stopSlots, setStopSlots] = useState<StopSlot[]>([]);
  const [results, setResults] = useState<LocationOption[]>([]);
  const [loading, setLoading] = useState(false);

  const pickupInputRef = useRef<HTMLInputElement | null>(null);
  const dropoffInputRef = useRef<HTMLInputElement | null>(null);
  const stopInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const slotCounterRef = useRef(0);

  // Hydrate inputs and initial focus when sheet opens
  useEffect(() => {
    if (!open) return;
    setActiveField(initialField);
    setPickupText(pickup.name);
    setDropoffText(dropoff?.name ?? '');

    const initialSlots: StopSlot[] = stops.slice(0, MAX_STOPS).map((loc, idx) => ({
      key: `stop-${idx}-${loc.id}`,
      location: loc,
      text: loc.name,
    }));
    if (
      initialField.type === 'stop' &&
      initialField.index >= initialSlots.length &&
      initialSlots.length < MAX_STOPS
    ) {
      slotCounterRef.current += 1;
      initialSlots.push({
        key: `stop-new-${slotCounterRef.current}`,
        location: null,
        text: '',
      });
    }
    setStopSlots(initialSlots);

    const timer = setTimeout(() => {
      if (initialField.type === 'pickup') {
        pickupInputRef.current?.focus();
        pickupInputRef.current?.select();
      } else if (initialField.type === 'stop') {
        const el = stopInputRefs.current[initialField.index];
        el?.focus();
      } else {
        dropoffInputRef.current?.focus();
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [open, initialField, pickup.id, dropoff?.id, stops]);

  // Keep pickup & dropoff labels synced if swapped externally
  useEffect(() => {
    if (!open) return;
    setPickupText(pickup.name);
  }, [pickup.name, open]);

  useEffect(() => {
    if (!open) return;
    setDropoffText(dropoff?.name ?? '');
  }, [dropoff?.name, open]);

  const activeQuery = (() => {
    if (activeField.type === 'pickup') return pickupText;
    if (activeField.type === 'dropoff') return dropoffText;
    return stopSlots[activeField.index]?.text ?? '';
  })();

  const trimmedQuery = activeQuery.trim();

  // If the focused field still shows its already-selected place name unchanged, display the full directory
  const effectiveSearchQuery = (() => {
    if (activeField.type === 'pickup' && trimmedQuery === pickup.name) return '';
    if (activeField.type === 'dropoff' && dropoff && trimmedQuery === dropoff.name) return '';
    if (
      activeField.type === 'stop' &&
      stopSlots[activeField.index]?.location &&
      trimmedQuery === stopSlots[activeField.index]?.location?.name
    ) {
      return '';
    }
    return trimmedQuery;
  })();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    searchLocations(effectiveSearchQuery)
      .then((list) => {
        if (!cancelled) setResults(list);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, effectiveSearchQuery, searchLocations]);

  if (!open) return null;

  const commitFilledStops = (nextSlots: StopSlot[]) => {
    const filled = nextSlots
      .map((s) => s.location)
      .filter((loc): loc is LocationOption => Boolean(loc));
    onChangeStops(filled);
  };

  const handleAddStop = () => {
    if (stopSlots.length >= MAX_STOPS) return;
    slotCounterRef.current += 1;
    const newIndex = stopSlots.length;
    const nextSlots: StopSlot[] = [
      ...stopSlots,
      { key: `stop-slot-${slotCounterRef.current}`, location: null, text: '' },
    ];
    setStopSlots(nextSlots);
    setActiveField({ type: 'stop', index: newIndex });
    setTimeout(() => {
      stopInputRefs.current[newIndex]?.focus();
    }, 40);
  };

  const handleRemoveStop = (index: number) => {
    const nextSlots = stopSlots.filter((_, idx) => idx !== index);
    setStopSlots(nextSlots);
    commitFilledStops(nextSlots);
    if (activeField.type === 'stop' && activeField.index >= nextSlots.length) {
      setActiveField({ type: 'dropoff' });
    }
  };

  const handleMoveStop = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= stopSlots.length) return;
    const nextSlots = [...stopSlots];
    const [moved] = nextSlots.splice(index, 1);
    nextSlots.splice(targetIdx, 0, moved);
    setStopSlots(nextSlots);
    commitFilledStops(nextSlots);
    if (activeField.type === 'stop' && activeField.index === index) {
      setActiveField({ type: 'stop', index: targetIdx });
    }
  };

  const handleChooseLocation = (loc: LocationOption) => {
    if (activeField.type === 'pickup') {
      onSelectPickup(loc);
      setPickupText(loc.name);
      const firstEmptyStopIdx = stopSlots.findIndex((s) => !s.location);
      if (firstEmptyStopIdx !== -1) {
        setActiveField({ type: 'stop', index: firstEmptyStopIdx });
        setTimeout(() => stopInputRefs.current[firstEmptyStopIdx]?.focus(), 40);
      } else if (dropoff) {
        onClose();
      } else {
        setActiveField({ type: 'dropoff' });
        setTimeout(() => dropoffInputRef.current?.focus(), 40);
      }
      return;
    }

    if (activeField.type === 'stop') {
      const idx = activeField.index;
      const nextSlots = stopSlots.map((slot, i) =>
        i === idx ? { ...slot, location: loc, text: loc.name } : slot
      );
      setStopSlots(nextSlots);
      commitFilledStops(nextSlots);

      const nextEmptyIdx = nextSlots.findIndex((s) => !s.location);
      if (nextEmptyIdx !== -1) {
        setActiveField({ type: 'stop', index: nextEmptyIdx });
        setTimeout(() => stopInputRefs.current[nextEmptyIdx]?.focus(), 40);
      } else if (!dropoff) {
        setActiveField({ type: 'dropoff' });
        setTimeout(() => dropoffInputRef.current?.focus(), 40);
      }
      return;
    }

    // Final drop-off selected
    onSelectDropoff(loc);
    setDropoffText(loc.name);
    const hasEmptyStop = stopSlots.some((s) => !s.location);
    if (!hasEmptyStop) {
      onClose();
    } else {
      const idx = stopSlots.findIndex((s) => !s.location);
      setActiveField({ type: 'stop', index: idx });
      setTimeout(() => stopInputRefs.current[idx]?.focus(), 40);
    }
  };

  const handleCurrentLocation = async () => {
    const loc = await onUseCurrentLocation();
    setPickupText(loc.name);
    if (dropoff && stopSlots.every((s) => s.location)) {
      onClose();
    } else {
      setActiveField({ type: 'dropoff' });
      setTimeout(() => dropoffInputRef.current?.focus(), 40);
    }
  };

  const activeFieldLabel =
    activeField.type === 'pickup'
      ? 'pickup'
      : activeField.type === 'stop'
      ? `Stop ${activeField.index + 1}`
      : 'drop-off';

  const hasExactMatch = results.some(
    (loc) => loc.name.toLowerCase() === effectiveSearchQuery.toLowerCase()
  );

  const showCustomAddressRow = effectiveSearchQuery.length >= 2 && !hasExactMatch;
  const filledStopsCount = stopSlots.filter((s) => Boolean(s.location)).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Plan Your Ride"
      className="absolute inset-0 z-40 flex flex-col bg-white dark:bg-[#0D1117]"
    >
      {/* Top header */}
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2 select-none">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Plan Your Ride"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-800 transition-colors hover:bg-slate-200 dark:bg-[#1A2029] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              Plan Your Ride
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {alliance.name} · {filledStopsCount > 0 ? `${filledStopsCount} stop${filledStopsCount > 1 ? 's' : ''} added` : alliance.city}
            </p>
          </div>
        </div>

        {dropoff && (
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 shrink-0 items-center rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-emerald-700"
          >
            Done
          </button>
        )}
      </div>

      {/* Connected Multi-Stop Route Spine + Inputs */}
      <div className="border-b border-slate-200/80 px-4 pt-1.5 pb-3.5 dark:border-slate-800">
        <div className="space-y-1.5">
          {/* ROW 1: Pickup */}
          <div className="flex items-stretch gap-2">
            {/* Spine node: Emerald dot + bottom line */}
            <div className="relative flex w-5 shrink-0 flex-col items-center justify-center select-none" aria-hidden="true">
              <span className="z-10 h-2.5 w-2.5 rounded-full bg-emerald-600 ring-4 ring-emerald-500/20" />
              <span className="absolute top-1/2 bottom-[-10px] w-[1.5px] bg-slate-300 dark:bg-slate-700" />
            </div>

            {/* Pickup input */}
            <div className="relative flex min-w-0 flex-1 items-center">
              <input
                ref={pickupInputRef}
                type="text"
                value={pickupText}
                onFocus={() => setActiveField({ type: 'pickup' })}
                onChange={(e) => setPickupText(e.target.value)}
                placeholder="Pickup location"
                aria-label="Pickup location"
                className={`h-11 w-full rounded-xl pr-8 pl-3 text-sm font-medium transition-colors focus:outline-none ${
                  activeField.type === 'pickup'
                    ? 'bg-white text-slate-900 ring-2 ring-emerald-600 dark:bg-[#161B22] dark:text-white'
                    : 'bg-slate-100 text-slate-800 dark:bg-[#1A2029] dark:text-slate-200'
                }`}
              />
              {activeField.type === 'pickup' && pickupText.length > 0 && (
                <button
                  type="button"
                  aria-label="Clear pickup location"
                  onClick={() => {
                    setPickupText('');
                    pickupInputRef.current?.focus();
                  }}
                  className="absolute right-1.5 flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Swap pickup & final destination */}
            <button
              type="button"
              disabled={!dropoff}
              onClick={onSwapLocations}
              aria-label="Swap pickup and destination"
              title={dropoff ? 'Swap pickup and drop-off' : 'Choose a destination first to swap'}
              className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:bg-[#1A2029] dark:text-slate-200 dark:hover:bg-slate-800 select-none"
            >
              <ArrowUpDown className="h-4 w-4" />
            </button>
          </div>

          {/* MIDDLE ROWS: Intermediate Stops (1..3) */}
          {stopSlots.map((slot, index) => {
            const focused = isSameTarget(activeField, { type: 'stop', index });
            return (
              <div key={slot.key} className="flex items-stretch gap-2">
                {/* Spine node: top line + numbered badge + bottom line */}
                <div
                  className="relative flex w-5 shrink-0 flex-col items-center justify-center select-none"
                  aria-hidden="true"
                >
                  <span className="absolute top-[-10px] bottom-[-10px] w-[1.5px] bg-slate-300 dark:bg-slate-700" />
                  <span className="z-10 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white ring-2 ring-white dark:bg-emerald-500 dark:text-slate-950 dark:ring-[#0D1117]">
                    {index + 1}
                  </span>
                </div>

                {/* Stop input */}
                <div className="relative flex min-w-0 flex-1 items-center">
                  <input
                    ref={(el) => {
                      stopInputRefs.current[index] = el;
                    }}
                    type="text"
                    value={slot.text}
                    onFocus={() => setActiveField({ type: 'stop', index })}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStopSlots((prev) =>
                        prev.map((s, i) => (i === index ? { ...s, text: val } : s))
                      );
                    }}
                    placeholder={`Add stop ${index + 1}`}
                    aria-label={`Stop ${index + 1} location`}
                    className={`h-11 w-full rounded-xl pr-8 pl-3 text-sm font-medium transition-colors focus:outline-none ${
                      focused
                        ? 'bg-white text-slate-900 ring-2 ring-emerald-600 dark:bg-[#161B22] dark:text-white'
                        : 'bg-slate-100 text-slate-800 dark:bg-[#1A2029] dark:text-slate-200'
                    }`}
                  />
                  {focused && slot.text.length > 0 && (
                    <button
                      type="button"
                      aria-label={`Clear stop ${index + 1}`}
                      onClick={() => {
                        setStopSlots((prev) =>
                          prev.map((s, i) =>
                            i === index ? { ...s, text: '', location: null } : s
                          )
                        );
                        stopInputRefs.current[index]?.focus();
                      }}
                      className="absolute right-1.5 flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Reorder Up/Down + Remove Stop controls */}
                <div className="flex shrink-0 items-center gap-1 select-none">
                  {stopSlots.length > 1 && (
                    <div className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => handleMoveStop(index, -1)}
                        aria-label={`Move stop ${index + 1} up`}
                        className="flex h-5 w-7 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-30 dark:border-slate-700 dark:bg-[#1A2029] dark:text-slate-200"
                      >
                        <ChevronUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={index === stopSlots.length - 1}
                        onClick={() => handleMoveStop(index, 1)}
                        aria-label={`Move stop ${index + 1} down`}
                        className="flex h-5 w-7 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-30 dark:border-slate-700 dark:bg-[#1A2029] dark:text-slate-200"
                      >
                        <ChevronDown className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveStop(index)}
                    aria-label={`Remove stop ${index + 1}`}
                    className="flex h-11 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-[#1A2029] dark:text-slate-400 dark:hover:border-rose-900 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* LAST ROW: Final Destination + "+ Add stop" button alongside */}
          <div className="flex items-stretch gap-2">
            {/* Spine node: top line + dark square */}
            <div className="relative flex w-5 shrink-0 flex-col items-center justify-center select-none" aria-hidden="true">
              <span className="absolute top-[-10px] bottom-1/2 w-[1.5px] bg-slate-300 dark:bg-slate-700" />
              <span className="z-10 h-2.5 w-2.5 rounded-[2px] bg-slate-900 dark:bg-white" />
            </div>

            {/* Destination input */}
            <div className="relative flex min-w-0 flex-1 items-center">
              <input
                ref={dropoffInputRef}
                type="text"
                value={dropoffText}
                onFocus={() => setActiveField({ type: 'dropoff' })}
                onChange={(e) => setDropoffText(e.target.value)}
                placeholder="Where to?"
                aria-label="Where to destination"
                className={`h-11 w-full rounded-xl pr-8 pl-3 text-sm font-medium transition-colors focus:outline-none ${
                  activeField.type === 'dropoff'
                    ? 'bg-white text-slate-900 ring-2 ring-slate-900 dark:bg-[#161B22] dark:text-white dark:ring-white'
                    : 'bg-slate-100 text-slate-800 dark:bg-[#1A2029] dark:text-slate-200'
                }`}
              />
              {activeField.type === 'dropoff' && dropoffText.length > 0 && (
                <button
                  type="button"
                  aria-label="Clear destination"
                  onClick={() => {
                    setDropoffText('');
                    dropoffInputRef.current?.focus();
                  }}
                  className="absolute right-1.5 flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* "+ Add stop" button alongside destination input (up to 3 intermediate stops) */}
            {stopSlots.length < MAX_STOPS && (
              <button
                type="button"
                onClick={handleAddStop}
                aria-label="Add stop"
                className="flex h-11 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-emerald-500/50 hover:bg-emerald-50/70 hover:text-emerald-800 dark:border-slate-700 dark:bg-[#1A2029] dark:text-slate-100 dark:hover:border-emerald-500/50 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300 select-none"
              >
                <Plus className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Add stop</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable quick actions & filtered local UK street/landmark results */}
      <div className="sheet-scroll flex-1 overflow-y-auto px-4 py-3 pb-6">
        {/* Per-field quick actions: Current location (Pickup) & Set on map (Pickup, Stop 1-3, Drop-off) */}
        <div className="mb-3 space-y-1 select-none">
          {activeField.type === 'pickup' && (
            <button
              type="button"
              onClick={handleCurrentLocation}
              className="flex min-h-[46px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#161B22]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                <LocateFixed className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                  Use current location
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  Centred on your live GPS position in {alliance.city}
                </span>
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const target = activeField;
              onClose();
              onSetFieldOnMap(target);
            }}
            className="flex min-h-[46px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#161B22]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 dark:bg-[#1C222D] dark:text-slate-200">
              <Crosshair className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                Set {activeFieldLabel} on map
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Drag the map under the pin for exact kerbside accuracy
              </span>
            </span>
          </button>
        </div>

        {/* Saved Places (Home & Work) */}
        {!effectiveSearchQuery && savedPlaces.length > 0 && (
          <div className="mb-3.5 select-none">
            <div className="mb-1.5 px-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Saved places
            </div>
            <div className="grid grid-cols-2 gap-2">
              {savedPlaces.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() =>
                    handleChooseLocation({
                      id: place.id,
                      allianceId: place.allianceId,
                      name: place.name,
                      address: place.address,
                      coords: place.coords,
                      category: 'saved',
                    })
                  }
                  className="flex min-h-[54px] items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-left transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-[#161B22] dark:hover:bg-[#1E2530]"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-slate-700 shadow-xs dark:bg-[#232B38] dark:text-slate-200">
                    {place.label === 'Home' ? (
                      <Home className="h-4 w-4" />
                    ) : (
                      <Briefcase className="h-4 w-4" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-slate-900 dark:text-white">
                      {place.label}
                    </span>
                    <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {place.name}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Custom typed address confirmation row */}
        {showCustomAddressRow && (
          <div className="mb-2.5 select-none">
            <button
              type="button"
              onClick={() =>
                handleChooseLocation(
                  buildCustomAddressLocation(
                    effectiveSearchQuery,
                    alliance,
                    activeField.type === 'pickup'
                      ? 1
                      : activeField.type === 'stop'
                      ? activeField.index + 2
                      : -2
                  )
                )
              }
              className="flex min-h-[54px] w-full items-center gap-3 rounded-xl border border-emerald-600/30 bg-emerald-50/60 px-3 py-2.5 text-left transition-colors hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/50"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                <Plus className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">
                  Use “{effectiveSearchQuery}”
                </span>
                <span className="block truncate text-xs text-slate-600 dark:text-slate-300">
                  Set custom {activeFieldLabel} in {alliance.city}
                </span>
              </span>
            </button>
          </div>
        )}

        {/* Directory results */}
        <div className="select-none">
          <div className="mb-1 px-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {effectiveSearchQuery
              ? `Matching streets, landmarks & postcodes in ${alliance.city}`
              : `${alliance.city} streets & landmarks`}
          </div>

          {loading ? (
            <div className="space-y-2 py-2">
              <div className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-[#1A2029]" />
              <div className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-[#1A2029]" />
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {results
                .filter((loc) =>
                  activeField.type === 'dropoff' ? loc.id !== pickup.id : true
                )
                .map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => handleChooseLocation(loc)}
                    className="flex min-h-[54px] w-full items-center gap-3 rounded-lg px-1.5 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#161B22]"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-[#1C222D] dark:text-slate-300">
                      {loc.category === 'station' ? (
                        <Clock className="h-4 w-4" />
                      ) : (
                        <MapPin className="h-4 w-4" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {loc.name}
                      </span>
                      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                        {loc.address}
                      </span>
                    </span>
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
