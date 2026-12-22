import React from "react";
import type { CafeHeaderConfig } from "../types/header.ts";
import type { MaintenanceStatus } from "../types/maintenance.ts";
import { calculateHeaderFit } from "../services/headerFit.ts";
import { DigitalClock } from "./DigitalClock.tsx";
import { AnalogClock } from "./AnalogClock.tsx";
import {
  Paintbrush,
  Wrench,
  Play,
  Thermometer,
  CheckCircle2,
  Moon,
  Sun,
  PowerOff,
  AlertTriangle,
  Droplet,
  RefreshCw,
  Flame,
} from "lucide-react";
import { activityBadgeLabel, type MachineActivity } from "../services/machineActivity.ts";
import { adaptColorForTheme, type AppTheme } from "../utils/themePalette.ts";
import type { PluginSurfaceItem } from "../services/pluginSurfaces.ts";

interface HomeCafeHeaderProps {
  config: CafeHeaderConfig;
  onOpenSettings?: () => void;
  clockPaletteId?: string;
  hasUpdateAvailable?: boolean;
  onOpenUpdates?: () => void;
  maintenanceStatus?: MaintenanceStatus;
  onNavigateToMaintenance?: (type: "cleaning" | "descale" | "both" | "none") => void;
  isMachineConnected?: boolean;
  isSimulatorMode?: boolean;
  onOpenPairing?: () => void;
  onStartAction?: () => void;
  isExtracting?: boolean;
  groupTemperature?: number;
  targetGroupTemp?: number;
  isWarmingUp?: boolean;
  machineActivity?: MachineActivity;
  isSimplicityMode?: boolean;
  onToggleSimplicityMode?: () => void;
  theme?: AppTheme;
  onToggleTheme?: () => void;
  pluginHeaderSurfaces?: PluginSurfaceItem[];
  onPluginSurfaceAction?: (surface: PluginSurfaceItem) => void;
}

export const HomeCafeHeader: React.FC<HomeCafeHeaderProps> = ({
  config,
  onOpenSettings,
  clockPaletteId,
  hasUpdateAvailable = false,
  onOpenUpdates,
  maintenanceStatus,
  onNavigateToMaintenance,
  isMachineConnected = false,
  isSimulatorMode = false,
  onOpenPairing,
  onStartAction,
  isExtracting = false,
  groupTemperature = 93.0,
  targetGroupTemp = 93.0,
  isWarmingUp = false,
  machineActivity,
  isSimplicityMode = false,
  onToggleSimplicityMode,
  theme = "dark",
  onToggleTheme,
  pluginHeaderSurfaces = [],
  onPluginSurfaceAction,
}) => {
  const isCompactHeight = typeof window !== "undefined" && window.innerHeight < 650;
  const fit = calculateHeaderFit(config, {
    maxHeight: isCompactHeight ? 44 : 52,
  });

  const hasCafeTitle = config.enabled && Boolean(config.text && config.text.trim());
  const headerHeight = hasCafeTitle ? Math.max(44, fit.stripeHeight) : 44;

  return (
    <header
      className="w-full flex items-center justify-between transition-all duration-300 border-b border-slate-700/80 bg-slate-950 px-3 lg:px-5 relative select-none shrink-0 shadow-lg"
      style={{
        height: `${headerHeight}px`,
        maxHeight: `${Math.max(52, fit.maxAllowedHeight)}px`,
      }}
    >
      {/* 1. Left Corner: Single Target-Mode Clock Toggle + Moon/Sun Theme Toggle */}
      <div className="flex items-center space-x-1.5 shrink-0 z-20">
        {isSimplicityMode ? (
          <button
            type="button"
            onClick={onToggleSimplicityMode}
            disabled={!onToggleSimplicityMode}
            aria-pressed={true}
            aria-label="Switch to Advanced View"
            title="Switch to Advanced View (Standard Telemetry)"
            className="px-2 py-0.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/90 hover:border-amber-400/70 shadow-sm transition-all cursor-pointer active:scale-95 flex items-center space-x-1.5 focus:outline-none disabled:cursor-default"
          >
            <DigitalClock paletteId={clockPaletteId} compact theme={theme} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleSimplicityMode}
            disabled={!onToggleSimplicityMode}
            aria-pressed={false}
            aria-label="Switch to Simplicity Mode"
            title="Switch to Simplicity Mode (Saab Night-Panel view with 4 shot presets)"
            className="px-2 py-0.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/90 hover:border-amber-400/70 shadow-sm transition-all cursor-pointer active:scale-95 flex items-center space-x-1.5 focus:outline-none disabled:cursor-default"
          >
            <AnalogClock size={30} muted={false} paletteId={clockPaletteId} theme={theme} />
            <span className="hidden sm:inline text-[9.5px] font-mono font-bold uppercase tracking-widest text-slate-300">
              Simple
            </span>
          </button>
        )}

        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            aria-pressed={theme === "light"}
            aria-label={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
            title={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
            className="px-2.5 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/90 hover:border-amber-400/70 flex items-center justify-center space-x-1.5 shadow-sm transition-all cursor-pointer active:scale-95 focus:outline-none"
          >
            {theme === "dark" ? (
              <>
                <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="hidden sm:inline text-[9.5px] font-mono font-bold uppercase tracking-widest text-slate-300 whitespace-nowrap">
                  Light Theme
                </span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-indigo-400 shrink-0" />
                <span className="hidden sm:inline text-[9.5px] font-mono font-bold uppercase tracking-widest text-slate-300 whitespace-nowrap">
                  Dark Theme
                </span>
              </>
            )}
          </button>
        )}
      </div>

      {/* 2. Center: Customizable Cafe Title & Subtitle */}
      {hasCafeTitle ? (
        <div
          onClick={onOpenSettings}
          className={`flex-1 min-w-0 flex flex-col items-center justify-center leading-tight px-2 text-center group ${
            onOpenSettings ? "cursor-pointer hover:opacity-90" : ""
          }`}
          title={onOpenSettings ? "Click to customize home cafe title, font and colors" : undefined}
        >
          <h1
            className="font-bold tracking-wider transition-all duration-200 truncate select-none text-center max-w-full"
            style={{
              fontFamily: config.fontFamily || "inherit",
              fontSize: `${Math.min(fit.actualFontSize, 18)}px`,
              color: adaptColorForTheme(config.color || "#f8fafc", theme, "#0f172a"),
              letterSpacing: `${config.letterSpacing || 1.5}px`,
              textShadow: theme === "light" ? "none" : "0 2px 8px rgba(0,0,0,0.4)",
            }}
          >
            {config.text}
          </h1>
          {config.subtitleText && (
            <span
              className="tracking-widest uppercase select-none font-medium truncate max-w-full mt-0.5"
              style={{
                fontSize: `${Math.max(8.5, Math.round(fit.actualFontSize * 0.45))}px`,
                color: adaptColorForTheme(config.subtitleColor || "#94a3b8", theme, "#475569"),
              }}
            >
              {config.subtitleText}
            </span>
          )}
        </div>
      ) : (
        <div className="flex-1 min-w-0" />
      )}

      {/* 3. Right Corner: Action Buttons in a line based on relevance */}
      <div className="flex items-center space-x-1 sm:space-x-1.5 shrink-0 z-20">
        {/* Declarative Decaid Plugin Header Surfaces (zero untrusted JS) */}
        {pluginHeaderSurfaces.slice(0, 3).map((surface) => (
          <button
            key={`${surface.pluginId}:${surface.id}`}
            type="button"
            onClick={() => surface.action && onPluginSurfaceAction?.(surface)}
            title={surface.title || surface.label || surface.text}
            className={`px-2 py-1 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all shrink-0 ${
              surface.active
                ? "bg-sky-500/25 border-sky-400 text-sky-200"
                : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200"
            } ${surface.action ? "cursor-pointer active:scale-95" : "cursor-default"}`}
          >
            {surface.image && (
              <img src={surface.image} alt="" className="w-4 h-4 rounded object-cover shrink-0" />
            )}
            <span className="max-w-[96px] truncate">{surface.text}</span>
          </button>
        ))}

        {/* Cleaning Due Alert Button */}
        {maintenanceStatus?.isCleaningDue && (
          <button
            type="button"
            onClick={() => onNavigateToMaintenance?.("cleaning")}
            className="px-2 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 border-2 border-rose-500 text-rose-300 hover:text-rose-100 text-xs font-bold flex items-center space-x-1 transition-all cursor-pointer shadow-md active:scale-95"
            title={maintenanceStatus.tooltipText || "Group head cleaning overdue. Click to run cleaning routine."}
          >
            <Wrench className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="hidden md:inline">Clean Head</span>
            <span className="md:hidden">Clean</span>
          </button>
        )}

        {/* Descale Due Alert Button */}
        {maintenanceStatus?.isDescaleDue && (
          <button
            type="button"
            onClick={() => onNavigateToMaintenance?.("descale")}
            className="px-2 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 border-2 border-amber-500 text-amber-300 hover:text-amber-100 text-xs font-bold flex items-center space-x-1 transition-all cursor-pointer shadow-md active:scale-95"
            title={maintenanceStatus.tooltipText || "Machine descaling overdue. Click to run descaling routine."}
          >
            <Wrench className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="hidden md:inline">Descale Due</span>
            <span className="md:hidden">Descale</span>
          </button>
        )}

        {/* Update Available Indicator Button (High Contrast, No Blinking) */}
        {hasUpdateAvailable && (
          <button
            type="button"
            onClick={onOpenUpdates}
            className="px-2 sm:px-2.5 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 border-2 border-amber-400 text-amber-300 hover:text-white text-xs font-bold flex items-center space-x-1 transition-all cursor-pointer shadow-md active:scale-95"
            title="Software or firmware updates are available. Click to open updates."
          >
            <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0 shadow-[0_0_8px_#f59e0b]" />
            <span className="hidden sm:inline font-extrabold tracking-wide">Update Available</span>
            <span className="sm:hidden font-extrabold tracking-wide">Update</span>
          </button>
        )}

        {/* In Emulator/Simulator mode: keep the simulator action button */}
        {isSimulatorMode && onStartAction && !isExtracting && (
          machineActivity?.kind === "sleeping" ? (
            <button
              type="button"
              disabled
              className="px-2.5 sm:px-3 py-1 rounded-xl bg-slate-900 border border-indigo-500/50 text-indigo-300 text-xs font-semibold flex items-center space-x-1 cursor-not-allowed opacity-80 shadow-md"
              title="Machine is sleeping. Wake from screensaver before running simulated extraction."
            >
              <Moon className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
              <span className="font-bold">Sleeping</span>
            </button>
          ) : isWarmingUp ? (
            <button
              type="button"
              disabled
              className="px-2.5 sm:px-3 py-1 rounded-xl bg-slate-900 border border-amber-500/60 text-amber-300 text-xs font-semibold flex items-center space-x-1 cursor-not-allowed opacity-80 shadow-md"
              title={`Group head warming up (${groupTemperature.toFixed(1)}°C / ${targetGroupTemp.toFixed(1)}°C). Extraction unavailable until ready.`}
            >
              <Thermometer className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-pulse" />
              <span className="font-bold">Heating...</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartAction}
              className="px-2.5 sm:px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-black text-xs flex items-center space-x-1 shadow-md active:scale-95 transition-all border border-emerald-300 cursor-pointer"
              title="Start simulated extraction (Simulator Mode)"
            >
              <Play className="w-3.5 h-3.5 fill-current text-slate-950" />
              <span className="hidden sm:inline">Simulate Shot</span>
              <span className="sm:hidden">Go!</span>
            </button>
          )
        )}

        {/* When NOT in emulator mode: replaces the irrelevant Go button with state-aware status */}
        {!isSimulatorMode && isMachineConnected && !isExtracting && (() => {
          const kind = machineActivity?.kind;
          if (kind === "sleeping") {
            return (
              <button
                type="button"
                onClick={onOpenPairing}
                className="px-2.5 sm:px-3 py-1 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-indigo-500/50 text-indigo-200 text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer shadow-md active:scale-95"
                title={`DE1 is sleeping (${groupTemperature.toFixed(1)}°C). Tap to inspect or wake.`}
              >
                <Moon className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                <span className="font-extrabold tracking-wide uppercase">SLEEPING</span>
                <span className="hidden sm:inline font-mono text-[11px] text-slate-400 font-medium">
                  {groupTemperature.toFixed(1)}°C
                </span>
              </button>
            );
          }
          if (kind === "heaterOff") {
            return (
              <button
                type="button"
                onClick={onOpenPairing}
                className="px-2.5 sm:px-3 py-1 rounded-xl bg-rose-950/80 hover:bg-rose-900/90 border border-rose-500/70 text-rose-200 text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer shadow-md active:scale-95"
                title="DE1 front heater switch is off (errorNoAC). Turn on heater switch before brewing."
              >
                <PowerOff className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                <span className="font-extrabold tracking-wide uppercase">HEATER OFF</span>
                <span className="hidden sm:inline font-mono text-[11px] text-rose-200/80 font-medium">No AC</span>
              </button>
            );
          }
          if (kind === "error" && machineActivity?.kind === "error") {
            return (
              <button
                type="button"
                onClick={onOpenPairing}
                className="px-2.5 sm:px-3 py-1 rounded-xl bg-red-950/90 hover:bg-red-900 border border-red-500 text-red-200 text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer shadow-md active:scale-95"
                title={`DE1 reported fault: ${machineActivity.fault}. Tap for status.`}
              >
                <AlertTriangle className="w-3.5 h-3.5 text-red-300 shrink-0" />
                <span className="font-extrabold tracking-wide uppercase">FAULT: {machineActivity.fault}</span>
              </button>
            );
          }
          if (kind === "needsWater") {
            return (
              <button
                type="button"
                onClick={onOpenPairing}
                className="px-2.5 sm:px-3 py-1 rounded-xl bg-rose-950/80 hover:bg-rose-900/90 border border-sky-400/80 text-sky-100 text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer shadow-md active:scale-95"
                title="Water tank needs refilling before extraction."
              >
                <Droplet className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span className="font-extrabold tracking-wide uppercase">REFILL WATER</span>
              </button>
            );
          }
          if (kind === "fwUpgrade") {
            return (
              <button
                type="button"
                onClick={onOpenPairing}
                className="px-2.5 sm:px-3 py-1 rounded-xl bg-purple-950/80 hover:bg-purple-900/80 border border-purple-400/70 text-purple-200 text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer shadow-md active:scale-95"
                title="DE1 firmware upgrade in progress."
              >
                <RefreshCw className="w-3.5 h-3.5 text-purple-300 shrink-0 animate-spin" />
                <span className="font-extrabold tracking-wide uppercase">FW UPDATE</span>
              </button>
            );
          }
          if (kind === "calibration" || kind === "selfTest" || kind === "busy") {
            return (
              <button
                type="button"
                onClick={onOpenPairing}
                className="px-2.5 sm:px-3 py-1 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-sky-500/60 text-sky-200 text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer shadow-md active:scale-95"
                title={`DE1 status: ${activityBadgeLabel(machineActivity!)}`}
              >
                <RefreshCw className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span className="font-extrabold tracking-wide uppercase">{activityBadgeLabel(machineActivity!)}</span>
              </button>
            );
          }
          if (
            kind === "steam" ||
            kind === "hotWater" ||
            kind === "flush" ||
            kind === "steamRinse" ||
            kind === "cleaning" ||
            kind === "descaling" ||
            kind === "airPurge"
          ) {
            return (
              <button
                type="button"
                onClick={onOpenPairing}
                className="px-2.5 sm:px-3 py-1 rounded-xl bg-amber-950/75 hover:bg-amber-900/80 border border-sky-400/60 text-amber-200 text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer shadow-md active:scale-95 animate-pulse"
                title={`Active operation: ${activityBadgeLabel(machineActivity!)}`}
              >
                <Flame className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="font-extrabold tracking-wide uppercase">{activityBadgeLabel(machineActivity!)}</span>
              </button>
            );
          }
          if (kind === "booting" || kind === "warmingUp" || isWarmingUp) {
            return (
              <button
                type="button"
                onClick={onOpenPairing}
                className="px-2.5 sm:px-3 py-1 rounded-xl bg-amber-950/70 hover:bg-amber-900/80 border border-amber-500/60 text-amber-300 text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer shadow-md active:scale-95"
                title={`Group head warming up (${groupTemperature.toFixed(1)}°C / ${targetGroupTemp.toFixed(1)}°C). Extraction is disabled until ready. Tap to view status.`}
              >
                <Thermometer className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-pulse" />
                <span className="font-extrabold tracking-wide uppercase">Heating</span>
                <span className="hidden sm:inline font-mono text-[11px] text-amber-200/90 font-medium">
                  {groupTemperature.toFixed(1)}°C → {targetGroupTemp.toFixed(1)}°C
                </span>
                <span className="sm:hidden font-mono text-[10px] text-amber-200/90 font-medium">
                  {groupTemperature.toFixed(0)}°→{targetGroupTemp.toFixed(0)}°
                </span>
              </button>
            );
          }
          return (
            <button
              type="button"
              onClick={onOpenPairing}
              className="px-2.5 sm:px-3 py-1 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-500/60 text-emerald-300 text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer shadow-md active:scale-95"
              title={`Group head ready at ${groupTemperature.toFixed(1)}°C. Ready for extraction. Tap to view status.`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="font-extrabold tracking-wide uppercase">Ready</span>
              <span className="hidden sm:inline font-mono text-[11px] text-emerald-200/90 font-medium">
                {groupTemperature.toFixed(1)}°C
              </span>
            </button>
          );
        })()}

        {/* Machine Pairing / Connection Status Indicator (High Contrast: White on Slate-900) */}
        {isMachineConnected && !isSimulatorMode && (
          <button
            type="button"
            onClick={onOpenPairing}
            className="px-2.5 sm:px-3 py-1 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-emerald-500/50 text-emerald-300 text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer shadow-sm active:scale-95"
            title="Decent DE1 Connected. Tap to view status."
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_6px_#10b981]" />
            <span className="hidden md:inline font-bold">DE1 Connected</span>
            <span className="md:hidden font-bold">DE1</span>
          </button>
        )}

        {!isMachineConnected && !isSimulatorMode && (
          <button
            type="button"
            onClick={onOpenPairing}
            className="px-2.5 sm:px-3 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 border-2 border-amber-500 text-white text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer shadow-md active:scale-95"
            title="Machine disconnected. Click to open connection and pair."
          >
            <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0 shadow-[0_0_8px_#f59e0b]" />
            <span className="hidden md:inline text-white font-extrabold tracking-wide">Disconnected · Tap to Pair</span>
            <span className="md:hidden text-white font-extrabold tracking-wide">Pair DE1</span>
          </button>
        )}

        {isSimulatorMode && (
          <button
            type="button"
            onClick={onOpenPairing}
            className="px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-sky-400 text-sky-300 text-[11px] font-mono flex items-center space-x-1 cursor-pointer transition-all"
            title="Running in local simulator mode. Click to open connection settings."
          >
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse"></span>
            <span className="font-bold">Simulator</span>
          </button>
        )}

        {/* Appearance Customizer Icon */}
        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-1.5 rounded-lg text-decent-muted hover:text-white hover:bg-decent-card/50 transition-colors cursor-pointer"
            title="Customize Home Cafe Header & Appearance"
          >
            <Paintbrush className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </header>
  );
};
