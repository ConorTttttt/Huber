import {
  Car,
  ChevronLeft,
  ChevronRight,
  Globe2,
  Moon,
  Radio,
  Sun,
  User,
} from 'lucide-react';
import {
  AppMode,
  LatencyProfile,
  PeerSyncHealth,
  RegionalAlliance,
} from '../services/holochainAdapter';

interface DesktopSimPanelProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  appMode: AppMode;
  onModeChange: (mode: AppMode) => void;
  alliances: RegionalAlliance[];
  activeAllianceId: string;
  onAllianceChange: (id: string) => void;
  latencyProfile: LatencyProfile;
  onLatencyChange: (profile: LatencyProfile) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  syncHealth: PeerSyncHealth;
}

const LATENCY_OPTIONS: Array<{ value: LatencyProfile; label: string; detail: string }> = [
  { value: 'instant', label: 'Instant', detail: '45 ms local' },
  { value: 'normal', label: 'Normal', detail: '220 ms peer' },
  { value: 'slow', label: 'High Latency', detail: '1.2s Zero-Arc' },
  { value: 'offline', label: 'Offline', detail: 'Reconnecting' },
];

export function DesktopSimPanel({
  collapsed,
  onToggleCollapse,
  appMode,
  onModeChange,
  alliances,
  activeAllianceId,
  onAllianceChange,
  latencyProfile,
  onLatencyChange,
  darkMode,
  onToggleDarkMode,
  syncHealth,
}: DesktopSimPanelProps) {
  if (collapsed) {
    return (
      <aside className="hidden lg:flex lg:flex-col lg:items-center">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Expand simulation controls"
          className="flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-800 dark:bg-[#12161C] dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </aside>
    );
  }

  return (
    <aside
      aria-label="CoRide simulation controls"
      className="hidden w-[308px] shrink-0 flex-col rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm lg:flex dark:border-slate-800 dark:bg-[#12161C]"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
            CoRide
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Holochain & Unyt peer sandbox
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Collapse simulation panel"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="mt-5">
        <div className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Active Role
        </div>
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-[#1A2029]">
          <button
            type="button"
            onClick={() => onModeChange('rider')}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
              appMode === 'rider'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#262E3B] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Rider Mode
          </button>
          <button
            type="button"
            onClick={() => onModeChange('driver')}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
              appMode === 'driver'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#262E3B] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Car className="h-3.5 w-3.5" />
            Driver Mode
          </button>
        </div>
      </div>

      {/* Regional Alliance Switcher */}
      <div className="mt-5">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <Globe2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          Regional Alliance
        </div>
        <div className="space-y-1.5">
          {alliances.map((alliance) => {
            const active = alliance.id === activeAllianceId;
            return (
              <button
                key={alliance.id}
                type="button"
                onClick={() => onAllianceChange(alliance.id)}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  active
                    ? 'border-emerald-600 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/35'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-[#1A2029]'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {alliance.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {alliance.city} · {alliance.feeSummary}
                  </div>
                </div>
                {active && (
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Active
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Zero-Arc Peer Latency Simulator */}
      <div className="mt-5">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <Radio className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          Simulate Zero-Arc Peer Latency
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {LATENCY_OPTIONS.map((opt) => {
            const active = latencyProfile === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onLatencyChange(opt.value)}
                className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-950'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-[#1A2029]'
                }`}
              >
                <div className="text-xs font-semibold">{opt.label}</div>
                <div
                  className={`text-[10px] tabular-nums ${
                    active ? 'opacity-80' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {opt.detail}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Theme Toggle */}
      <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
        <div>
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Appearance
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {darkMode ? 'Obsidian dark' : 'Crisp light'}
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleDarkMode}
          aria-label="Toggle light and obsidian dark theme"
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          {darkMode ? 'Light' : 'Dark'}
        </button>
      </div>

      {/* Subtle footer note */}
      <div className="mt-auto pt-5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 tabular-nums">
        Zero-Arc node: {syncHealth.connectedPeers} peers · Client-side Unyt adapter (no central
        server).
      </div>
    </aside>
  );
}
