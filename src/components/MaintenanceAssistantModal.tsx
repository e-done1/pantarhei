import React, { useEffect, useState } from "react";
import {
  X,
  Sparkles,
  Droplets,
  AlertTriangle,
  CheckCircle2,
  Check,
  Play,
  Square,
  Bell,
  BellOff,
  RotateCcw,
  Wind,
} from "lucide-react";
import {
  CLEANING_INTERVAL_PRESETS,
  DESCALE_INTERVAL_PRESETS,
  DEFAULT_CLEANING_PROFILE_TITLE,
  formatTimeAgo,
  type MachineMaintenanceConfig,
  type MaintenanceStatus,
} from "../types/maintenance.ts";
import type { ProfileItem } from "../types/profile.ts";
import type { MachineActivity } from "../services/machineActivity.ts";
import type { AppTheme } from "../utils/themePalette.ts";
import { DescalePrepDiagram, GroupHeadCleanDiagram } from "./MaintenanceDiagrams.tsx";

export interface MaintenanceAssistantModalProps {
  isOpen: boolean;
  initialTab?: "cleaning" | "descale" | "transport";
  onClose: () => void;
  theme?: AppTheme;
  maintenanceConfig: MachineMaintenanceConfig;
  maintenanceStatus: MaintenanceStatus;
  onMaintenanceConfigChange: (config: MachineMaintenanceConfig) => void;
  availableCleaningProfiles: ProfileItem[];
  isCleaningProfileActive: boolean;
  activeProfileTitle: string;
  onLoadCleaningProfile: (titleOverride?: string) => void;
  onRestoreEspressoProfile: (markCleaned: boolean) => void;
  onTriggerFlush: (durationSeconds?: number) => Promise<void> | void;
  onStartDescale: () => Promise<{ ok: boolean; error?: string }>;
  onStartAirPurge?: () => Promise<{ ok: boolean; error?: string }>;
  onStopMachine: () => Promise<boolean> | void;
  machineActivity: MachineActivity;
}

const DESCALE_PREP_CHECKLIST = [
  "Slide out drip tray and remove the top slotted grate cover.",
  "Dissolve 300g citric acid in 1.5L warm water (v1.0 / v1.1 machines: max 5%).",
  "Insert solid unperforated blind basket and lock portafilter into group head.",
  "Slide water tank & open drip tray back into place under group head and steam wand.",
];

const TRANSPORT_SAFETY_CHECKLIST = [
  "Remove the water tank completely so the pumps draw air instead of water.",
  "Remove the portafilter from the group head.",
  "Remove the drip tray grate cover (or place a towel/catch bowl under group head & steam wand).",
  "Stand clear of hot water and steam discharge during the drain cycle.",
];

const FORWARD_FLUSH_STEPS = [
  "Insert a solid blind basket into your portafilter (NO coffee).",
  "Add 3g (½ tsp) espresso machine detergent powder to the blind basket and lock into group head.",
  "Press Start on the DE1 Group Head Controller (cleaning profile is pre-loaded on the tablet).",
  "When finished, remove the portafilter and flush water until it runs completely clear.",
  "Lock the empty blind portafilter back in (water only, no detergent) and run the profile a second time.",
  "Finish with a 20-second shower screen flush.",
];

const DESCALE_PHASE_ORDER = ["start", "group", "soak", "steam"] as const;
const DESCALE_PHASE_LABELS: Record<(typeof DESCALE_PHASE_ORDER)[number], string> = {
  start: "Starting",
  group: "Group Head",
  soak: "Soaking",
  steam: "Steam Wand",
};

export const MaintenanceAssistantModal: React.FC<MaintenanceAssistantModalProps> = ({
  isOpen,
  initialTab = "cleaning",
  onClose,
  theme = "dark",
  maintenanceConfig,
  maintenanceStatus,
  onMaintenanceConfigChange,
  availableCleaningProfiles,
  isCleaningProfileActive,
  activeProfileTitle,
  onLoadCleaningProfile,
  onRestoreEspressoProfile,
  onTriggerFlush,
  onStartDescale,
  onStartAirPurge,
  onStopMachine,
  machineActivity,
}) => {
  const [tab, setTab] = useState<"cleaning" | "descale" | "transport">(initialTab);
  const [checkedPrep, setCheckedPrep] = useState<boolean[]>(() =>
    DESCALE_PREP_CHECKLIST.map(() => false)
  );
  const [checkedTransport, setCheckedTransport] = useState<boolean[]>(() =>
    TRANSPORT_SAFETY_CHECKLIST.map(() => false)
  );
  const [descaleBusy, setDescaleBusy] = useState(false);
  const [descaleError, setDescaleError] = useState<string | null>(null);
  const [transportBusy, setTransportBusy] = useState(false);
  const [transportError, setTransportError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setDescaleError(null);
      setTransportError(null);
      setCheckedTransport(TRANSPORT_SAFETY_CHECKLIST.map(() => false));
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isDescaling = machineActivity.kind === "descaling";
  const isAirPurging = machineActivity.kind === "airPurge";
  const needsWater = machineActivity.kind === "needsWater";
  const activeDescalePhaseIndex =
    isDescaling ? DESCALE_PHASE_ORDER.indexOf(machineActivity.phase) : -1;
  const cleaningEnabled = maintenanceConfig.cleaningReminderEnabled !== false;
  const descaleEnabled = maintenanceConfig.descaleReminderEnabled !== false;
  const autoLoadEnabled = maintenanceConfig.autoLoadCleaningProfileWhenDue !== false;
  const selectedCleaningTitle =
    maintenanceConfig.cleaningProfileTitle || DEFAULT_CLEANING_PROFILE_TITLE;
  const allPrepChecked = checkedPrep.every(Boolean);
  const allTransportChecked = checkedTransport.every(Boolean);

  const cleaningProfileOptions = (() => {
    const titles = new Set<string>();
    const list: string[] = [];
    for (const p of availableCleaningProfiles) {
      const t = (p.title || "").trim();
      if (t && !titles.has(t.toLowerCase())) {
        titles.add(t.toLowerCase());
        list.push(t);
      }
    }
    if (!titles.has(DEFAULT_CLEANING_PROFILE_TITLE.toLowerCase())) {
      list.unshift(DEFAULT_CLEANING_PROFILE_TITLE);
    }
    if (selectedCleaningTitle && !titles.has(selectedCleaningTitle.toLowerCase())) {
      list.push(selectedCleaningTitle);
    }
    return list;
  })();

  const handleStartDescaleClick = async () => {
    setDescaleError(null);
    setDescaleBusy(true);
    try {
      const res = await onStartDescale();
      if (!res.ok) {
        setDescaleError(res.error || "Could not start descale on the DE1.");
      }
    } catch (e: any) {
      setDescaleError(e?.message || "Unexpected error starting descale.");
    } finally {
      setDescaleBusy(false);
    }
  };

  const handleStartAirPurgeClick = async () => {
    if (!onStartAirPurge || !allTransportChecked) return;
    setTransportError(null);
    setTransportBusy(true);
    try {
      const res = await onStartAirPurge();
      if (!res.ok) {
        setTransportError(res.error || "Could not start Transport Mode on the DE1.");
      }
    } catch (e: any) {
      setTransportError(e?.message || "Unexpected error starting Transport Mode.");
    } finally {
      setTransportBusy(false);
    }
  };

  const handleMarkDescaledToday = () => {
    onMaintenanceConfigChange({
      ...maintenanceConfig,
      lastDescaleTimestamp: Date.now(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Maintenance Assistant"
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-decent-card border border-decent-border shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-decent-border bg-decent-dark/60 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {tab === "cleaning" ? (
              <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
            ) : tab === "descale" ? (
              <Droplets className="w-5 h-5 text-sky-400 shrink-0" />
            ) : (
              <Wind className="w-5 h-5 text-rose-400 shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                Maintenance Assistant
              </h2>
              <p className="text-[11px] text-decent-muted truncate">
                Guided DE1 cleaning, firmware descale, and transport air-purge
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Maintenance Assistant"
            className="p-1.5 rounded-lg text-decent-muted hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-4 sm:px-5 pt-3 pb-2 border-b border-decent-border/60 flex items-center gap-2 shrink-0 bg-decent-card">
          <button
            type="button"
            onClick={() => setTab("cleaning")}
            className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border transition-all ${
              tab === "cleaning"
                ? "bg-amber-500/20 border-amber-500/60 text-amber-300"
                : "bg-decent-dark/50 border-decent-border/50 text-decent-muted hover:text-white"
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Group Head Clean</span>
            {maintenanceStatus.isCleaningDue && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/30 text-rose-200">
                DUE
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab("descale")}
            className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border transition-all ${
              tab === "descale"
                ? "bg-sky-500/20 border-sky-500/60 text-sky-300"
                : "bg-decent-dark/50 border-decent-border/50 text-decent-muted hover:text-white"
            }`}
          >
            <Droplets className="w-4 h-4" />
            <span>Machine Descale</span>
            {isDescaling ? (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/40 text-sky-100 animate-pulse">
                RUNNING
              </span>
            ) : maintenanceStatus.isDescaleDue ? (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/30 text-rose-200">
                DUE
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setTab("transport")}
            className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border transition-all ${
              tab === "transport"
                ? "bg-rose-500/20 border-rose-500/60 text-rose-300"
                : "bg-decent-dark/50 border-decent-border/50 text-decent-muted hover:text-white"
            }`}
          >
            <Wind className="w-4 h-4" />
            <span>Transport</span>
            {isAirPurging && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/40 text-rose-100 animate-pulse">
                DRAINING
              </span>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {tab === "cleaning" ? (
            <>
              {/* High-visibility safety callout */}
              <div className="p-3.5 rounded-xl bg-rose-600/20 border-2 border-rose-500/70 flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs sm:text-sm font-black tracking-wide text-rose-200 uppercase">
                    DO NOT LOAD COFFEE — INSERT BLIND BASKET + 3g DETERGENT
                  </div>
                  <p className="text-[11px] sm:text-xs text-rose-100/90 mt-0.5">
                    Pressurized forward-flush pulses run at ~98°C. Always use a solid unperforated blind basket. Shots run with a cleaning profile are excluded from espresso history and bean inventory.
                  </p>
                </div>
              </div>

              {/* Approved theme-adaptive SVG diagram */}
              <div className="rounded-xl border border-decent-border/60 bg-decent-dark/40 p-2">
                <GroupHeadCleanDiagram theme={theme} />
              </div>

              {/* Preset & Reminder Controls */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-decent-dark/60 border border-decent-border/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">Cleaning Profile Preset</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                        maintenanceStatus.isCleaningDue
                          ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                          : !cleaningEnabled
                          ? "bg-slate-700/60 text-slate-300 border border-slate-600"
                          : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      }`}
                    >
                      {!cleaningEnabled
                        ? "Reminder Off"
                        : maintenanceStatus.isCleaningDue
                        ? `Due (${maintenanceStatus.cleaningDaysPassed}d ago)`
                        : `${maintenanceStatus.cleaningDaysRemaining}d remaining`}
                    </span>
                  </div>
                  <select
                    value={selectedCleaningTitle}
                    onChange={(e) =>
                      onMaintenanceConfigChange({
                        ...maintenanceConfig,
                        cleaningProfileTitle: e.target.value,
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-decent-card border border-decent-border text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    {cleaningProfileOptions.map((title) => (
                      <option key={title} value={title}>
                        {title}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center justify-between text-[11px] text-decent-muted">
                    <span>Active on DE1: <strong className="text-white">{activeProfileTitle}</strong></span>
                    <span className="font-mono">Last: {formatTimeAgo(maintenanceConfig.lastCleaningTimestamp)}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-decent-dark/60 border border-decent-border/60 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">Reminder Interval</span>
                    <button
                      type="button"
                      onClick={() =>
                        onMaintenanceConfigChange({
                          ...maintenanceConfig,
                          cleaningReminderEnabled: !cleaningEnabled,
                        })
                      }
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
                        cleaningEnabled
                          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                          : "bg-slate-700/50 text-slate-300 border-slate-600"
                      }`}
                    >
                      {cleaningEnabled ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />}
                      {cleaningEnabled ? "Enabled" : "Muted"}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {CLEANING_INTERVAL_PRESETS.map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() =>
                          onMaintenanceConfigChange({
                            ...maintenanceConfig,
                            cleaningIntervalDays: days,
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                          maintenanceConfig.cleaningIntervalDays === days
                            ? "bg-amber-500/25 border-amber-400 text-amber-200"
                            : "bg-decent-card border-decent-border text-decent-muted hover:text-white"
                        }`}
                      >
                        {days}d
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer select-none pt-0.5">
                    <input
                      type="checkbox"
                      checked={autoLoadEnabled}
                      onChange={(e) =>
                        onMaintenanceConfigChange({
                          ...maintenanceConfig,
                          autoLoadCleaningProfileWhenDue: e.target.checked,
                        })
                      }
                      className="accent-amber-500 rounded"
                    />
                    <span>Auto-load cleaning profile on tablet when due</span>
                  </label>
                </div>
              </div>

              {/* 6-step forward flush guide */}
              <div className="p-3.5 rounded-xl bg-decent-dark/60 border border-decent-border/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    6-Step Forward Flush Guide
                  </span>
                  <button
                    type="button"
                    onClick={() => void onTriggerFlush(20)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors active:scale-95"
                  >
                    <Droplets className="w-3.5 h-3.5" />
                    20s Flush
                  </button>
                </div>
                <ol className="space-y-1.5 text-xs text-slate-200">
                  {FORWARD_FLUSH_STEPS.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="w-5 h-5 rounded-full bg-amber-500/20 border border-amber-500/50 text-amber-300 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="leading-snug">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </>
          ) : tab === "descale" ? (
            <>
              {/* Citric acid safety notice */}
              <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/50 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-xs sm:text-sm font-bold text-amber-200">
                    Citric Acid Only — 1.5L warm water + 300g (DE1 v1.0 / v1.1: max 5%)
                  </div>
                  <p className="text-[11px] text-amber-100/85">
                    Starts DE1 autonomous firmware descale directly over Decaid (<code className="font-mono">PUT /api/v1/machine/state/descaling</code>) — no Group Head Controller press required.
                  </p>
                </div>
              </div>

              {/* Approved theme-adaptive SVG diagram */}
              <div className="rounded-xl border border-decent-border/60 bg-decent-dark/40 p-2">
                <DescalePrepDiagram theme={theme} />
              </div>

              {/* Live Firmware Progress Bar */}
              {(isDescaling || needsWater) && (
                <div className="p-3.5 rounded-xl bg-sky-500/15 border border-sky-400/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Droplets className="w-4 h-4 text-sky-300 animate-pulse" />
                      <span className="text-xs sm:text-sm font-bold text-sky-200">
                        {needsWater
                          ? "Water Tank Empty — Refill with Fresh Water"
                          : "DE1 Descale Cycle Running"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onStopMachine()}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                    >
                      <Square className="w-3 h-3" />
                      Stop Descale
                    </button>
                  </div>
                  {isDescaling && (
                    <div className="grid grid-cols-4 gap-2">
                      {DESCALE_PHASE_ORDER.map((phaseKey, idx) => {
                        const isActive = idx === activeDescalePhaseIndex;
                        const isDone = activeDescalePhaseIndex > idx;
                        return (
                          <div
                            key={phaseKey}
                            className={`px-2 py-1.5 rounded-lg border text-center text-[11px] font-bold transition-colors ${
                              isActive
                                ? "bg-sky-500/30 border-sky-300 text-white"
                                : isDone
                                ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                                : "bg-decent-dark/60 border-decent-border/50 text-decent-muted"
                            }`}
                          >
                            {DESCALE_PHASE_LABELS[phaseKey]}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {descaleError && (
                <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/60 text-rose-200 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{descaleError}</span>
                </div>
              )}

              {/* Checklist & Intervals */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-decent-dark/60 border border-decent-border/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white uppercase tracking-wider">
                      4-Step Prep Checklist
                    </span>
                    <span className="text-[10px] font-mono text-decent-muted">
                      {checkedPrep.filter(Boolean).length}/{DESCALE_PREP_CHECKLIST.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {DESCALE_PREP_CHECKLIST.map((item, idx) => (
                      <label
                        key={idx}
                        className="flex items-start gap-2 text-xs text-slate-200 cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={checkedPrep[idx]}
                          onChange={() =>
                            setCheckedPrep((prev) =>
                              prev.map((val, i) => (i === idx ? !val : val))
                            )
                          }
                          className="accent-sky-500 mt-0.5 shrink-0"
                        />
                        <span className={checkedPrep[idx] ? "line-through text-decent-muted" : ""}>
                          {item}
                        </span>
                      </label>
                    ))}
                  </div>
                  <p className="text-[11px] text-sky-300/90 pt-1 border-t border-decent-border/40">
                    After the citric acid pass finishes, rinse the tank, refill with <strong>fresh clean water</strong>, and run a second rinse pass to flush all residue.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-decent-dark/60 border border-decent-border/60 space-y-2.5 flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">Descale Reminder</span>
                      <button
                        type="button"
                        onClick={() =>
                          onMaintenanceConfigChange({
                            ...maintenanceConfig,
                            descaleReminderEnabled: !descaleEnabled,
                          })
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
                          descaleEnabled
                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                            : "bg-slate-700/50 text-slate-300 border-slate-600"
                        }`}
                      >
                        {descaleEnabled ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />}
                        {descaleEnabled ? "Enabled" : "Muted"}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {DESCALE_INTERVAL_PRESETS.map((months) => (
                        <button
                          key={months}
                          type="button"
                          onClick={() =>
                            onMaintenanceConfigChange({
                              ...maintenanceConfig,
                              descaleIntervalMonths: months,
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                            maintenanceConfig.descaleIntervalMonths === months
                              ? "bg-sky-500/25 border-sky-400 text-sky-200"
                              : "bg-decent-card border-decent-border text-decent-muted hover:text-white"
                          }`}
                        >
                          {months}m
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-decent-muted">
                      <span>
                        Status:{" "}
                        <strong
                          className={
                            !descaleEnabled
                              ? "text-slate-300"
                              : maintenanceStatus.isDescaleDue
                              ? "text-rose-300"
                              : "text-emerald-300"
                          }
                        >
                          {!descaleEnabled
                            ? "Muted"
                            : maintenanceStatus.isDescaleDue
                            ? `Due (${maintenanceStatus.descaleMonthsPassed}m ago)`
                            : `${maintenanceStatus.descaleMonthsRemaining}m remaining`}
                        </strong>
                      </span>
                      <span className="font-mono">
                        Last: {formatTimeAgo(maintenanceConfig.lastDescaleTimestamp)}
                      </span>
                    </div>
                  </div>
                  {!allPrepChecked && (
                    <p className="text-[10px] text-amber-300/90">
                      Tip: confirm all 4 prep steps before starting descale.
                    </p>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              {/* High-visibility safety callout */}
              <div className="p-3.5 rounded-xl bg-rose-600/20 border-2 border-rose-500/70 flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-xs sm:text-sm font-black tracking-wide text-rose-200 uppercase">
                    Transport Mode — Hot Water &amp; Steam Discharge
                  </div>
                  <p className="text-[11px] sm:text-xs text-rose-100/90">
                    Triggers DE1 firmware air-purge (<code className="font-mono">PUT /api/v1/machine/state/airPurge</code> / <code className="font-mono">TRAVEL DO</code>) to blow air and residual hot water/steam out of both boilers and thermoblocks for winter storage or shipping. No Group Head Controller press required.
                  </p>
                </div>
              </div>

              {/* Live Draining Banner */}
              {isAirPurging && (
                <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/60 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Wind className="w-5 h-5 text-rose-300 animate-pulse shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-rose-200">
                        DE1 Transport Air Purge Running — Expelling residual water
                      </div>
                      <p className="text-[11px] text-rose-100/80">
                        Wait until water and steam stop exiting the group head and steam wand, then power off to cool.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onStopMachine()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shrink-0"
                  >
                    <Square className="w-3 h-3" />
                    Stop Drain
                  </button>
                </div>
              )}

              {transportError && (
                <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/60 text-rose-200 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{transportError}</span>
                </div>
              )}

              {/* Required 4-Step Safety Arming Checklist */}
              <div className="p-4 rounded-xl bg-decent-dark/60 border border-decent-border/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Required Safety Arming Checklist
                  </span>
                  <span
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                      allTransportChecked
                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                        : "bg-rose-500/15 text-rose-300 border-rose-500/40"
                    }`}
                  >
                    {checkedTransport.filter(Boolean).length}/{TRANSPORT_SAFETY_CHECKLIST.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {TRANSPORT_SAFETY_CHECKLIST.map((item, idx) => (
                    <label
                      key={idx}
                      className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-100 cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={checkedTransport[idx]}
                        onChange={() =>
                          setCheckedTransport((prev) =>
                            prev.map((val, i) => (i === idx ? !val : val))
                          )
                        }
                        className="accent-rose-500 mt-0.5 shrink-0 w-4 h-4"
                      />
                      <span className={checkedTransport[idx] ? "line-through text-decent-muted" : ""}>
                        {item}
                      </span>
                    </label>
                  ))}
                </div>
                <p className="text-[11px] text-slate-300/90 pt-2 border-t border-decent-border/40">
                  Once the drain finishes, power off the DE1 and allow it to cool completely before packing. On next use, reinsert a full water tank — the machine will automatically refill its internal lines on startup.
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3 border-t border-decent-border bg-decent-dark/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {tab === "cleaning" ? (
            <>
              <button
                type="button"
                onClick={() => onRestoreEspressoProfile(false)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-decent-card hover:bg-white/10 border border-decent-border text-xs font-semibold text-slate-200 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Cancel &amp; Restore Coffee
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onLoadCleaningProfile(selectedCleaningTitle)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                    isCleaningProfileActive
                      ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                      : "bg-amber-500/25 hover:bg-amber-500/35 border-amber-400/60 text-amber-200"
                  }`}
                >
                  {isCleaningProfileActive ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Profile Loaded on DE1 ✓
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      Load Cleaning Profile
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onRestoreEspressoProfile(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Mark Cleaned &amp; Restore Espresso
                </button>
              </div>
            </>
          ) : tab === "descale" ? (
            <>
              <button
                type="button"
                onClick={handleMarkDescaledToday}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark Descaled Today
              </button>
              {isDescaling ? (
                <button
                  type="button"
                  onClick={() => void onStopMachine()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop Descale
                </button>
              ) : (
                <button
                  type="button"
                  disabled={descaleBusy}
                  onClick={() => void handleStartDescaleClick()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-bold transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  {descaleBusy ? "Starting Descale..." : "Start Descale Now"}
                </button>
              )}
            </>
          ) : (
            <>
              <span className="text-[11px] font-medium text-slate-300">
                {isAirPurging
                  ? "Drain cycle active — stand clear of hot discharge."
                  : allTransportChecked
                  ? "All 4 safety checks confirmed — ready to drain."
                  : "Confirm all 4 safety steps to unlock start."}
              </span>
              {isAirPurging ? (
                <button
                  type="button"
                  onClick={() => void onStopMachine()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop Transport Drain
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!allTransportChecked || transportBusy || !onStartAirPurge}
                  onClick={() => void handleStartAirPurgeClick()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  {transportBusy ? "Starting Drain..." : "Start Transport Drain"}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
