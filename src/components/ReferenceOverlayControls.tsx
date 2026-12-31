import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Eye, EyeOff, Layers, RotateCcw, Star, Volume2, X } from "lucide-react";
import type { ShotRecord } from "../types/shot.ts";
import { getShotColorHex } from "../utils/multiShotComparison.ts";
import {
  REF_PRESET_THRESHOLDS,
  computeRefPopoverPosition,
  type PinnedReferenceRegistry,
  type RefPopoverLayout,
  type ReferenceAlertConfig,
  type ReferenceAlertPreset,
  type ReferenceDeviationAlert,
  type ReferenceResolution,
} from "../utils/referenceEnvelope.ts";
import type { AppTheme } from "../utils/themePalette.ts";

interface RefPillAndPopoverProps {
  resolution: ReferenceResolution;
  alertCount: number;
  showOverlay: boolean;
  onToggleOverlay: () => void;
  config: ReferenceAlertConfig;
  onUpdateConfig?: (next: ReferenceAlertConfig) => void;
  registry: PinnedReferenceRegistry;
  onUpdateRegistry?: (next: PinnedReferenceRegistry) => void;
  currentShotId?: string;
  onOpenInComparator?: (shotIds: string[]) => void;
  beanName?: string;
  profileTitle?: string;
  theme?: AppTheme;
}

export const RefPillAndPopover: React.FC<RefPillAndPopoverProps> = ({
  resolution,
  alertCount,
  showOverlay,
  onToggleOverlay,
  config,
  onUpdateConfig,
  registry,
  onUpdateRegistry,
  currentShotId,
  onOpenInComparator,
  beanName,
  profileTitle,
  theme = "dark",
}) => {
  const isLight = theme === "light";
  const [isOpen, setIsOpen] = useState(false);
  const [popoverLayout, setPopoverLayout] = useState<RefPopoverLayout | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(() => {
    if (!buttonRef.current || typeof window === "undefined") return;
    const buttonRect = buttonRef.current.getBoundingClientRect();
    const boundsEl = buttonRef.current.closest("[data-ref-popover-bounds]");
    const boundsRect = boundsEl ? boundsEl.getBoundingClientRect() : null;
    setPopoverLayout(
      computeRefPopoverPosition({
        buttonRect,
        boundsRect,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        preferredWidth: 320,
        padding: 10,
      })
    );
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    const onResizeOrScroll = () => updatePosition();
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResizeOrScroll);
    window.addEventListener("scroll", onResizeOrScroll, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResizeOrScroll);
      window.removeEventListener("scroll", onResizeOrScroll, true);
    };
  }, [isOpen, updatePosition]);

  const refIds = resolution.refShots.map((s) => s.id);
  const hasRefs = resolution.refShots.length > 0;

  const applyPreset = (preset: Exclude<ReferenceAlertPreset, "custom">) => {
    if (!onUpdateConfig) return;
    onUpdateConfig({
      ...config,
      preset,
      pressurePct: REF_PRESET_THRESHOLDS[preset].pressurePct,
      flowPct: REF_PRESET_THRESHOLDS[preset].flowPct,
    });
  };

  const toggleCandidatePin = (shotId: string) => {
    if (!onUpdateRegistry || !resolution.key) return;
    const entry = registry[resolution.key];
    const maxRefs = Math.max(1, Math.min(3, config.maxRefs || 3));
    const candidateIds = new Set(resolution.candidates.map((c) => c.id));
    // Read existing pinned IDs filtered to visible candidates so stale excluded shots don't silently lock out toggling
    const rawIds =
      entry?.mode === "pinned"
        ? [...entry.shotIds]
        : [...resolution.refShots.map((s) => s.id)];
    const currentIds = rawIds.filter((id) => candidateIds.has(id) || id === currentShotId);
    const exists = currentIds.includes(shotId);
    let nextIds: string[];
    if (exists) {
      nextIds = currentIds.filter((id) => id !== shotId);
    } else if (currentIds.length >= maxRefs) {
      // Swap out the oldest pinned ref when picking past maxRefs so the tap always responds
      nextIds = [...currentIds.slice(-(maxRefs - 1)), shotId];
    } else {
      nextIds = [...currentIds, shotId];
    }
    const nextReg: PinnedReferenceRegistry = { ...registry };
    const remainingVisible = nextIds.filter((id) => candidateIds.has(id));
    if (remainingVisible.length === 0) {
      delete nextReg[resolution.key];
    } else {
      nextReg[resolution.key] = {
        mode: "pinned",
        shotIds: nextIds.slice(0, maxRefs),
        updatedAt: Date.now(),
      };
    }
    onUpdateRegistry(nextReg);
  };

  const resetToAuto = () => {
    if (!onUpdateRegistry || !resolution.key) return;
    const nextReg: PinnedReferenceRegistry = { ...registry };
    delete nextReg[resolution.key];
    onUpdateRegistry(nextReg);
  };

  const openComparator = () => {
    if (!onOpenInComparator) return;
    const ids = [
      ...(currentShotId ? [currentShotId] : []),
      ...resolution.refShots.map((s) => s.id),
    ];
    const unique = Array.from(new Set(ids)).slice(0, 5);
    if (unique.length >= 2) {
      setIsOpen(false);
      onOpenInComparator(unique);
    }
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        data-testid="ref-pill-button"
        onClick={() =>
          setIsOpen((prev) => {
            if (!prev) updatePosition();
            return !prev;
          })
        }
        className={`flex items-center space-x-1 px-1.5 sm:px-2 py-0.5 rounded-md border font-mono text-[9px] sm:text-[10px] transition-all cursor-pointer shrink-0 ${
          showOverlay || (config.enabled && config.showTunnelOnStatic && hasRefs)
            ? isLight
              ? "bg-amber-100 border-amber-500 text-amber-900 font-bold shadow-sm"
              : "bg-amber-500/25 border-amber-400 text-amber-200 font-bold shadow-sm"
            : alertCount > 0 && config.enabled
            ? isLight
              ? "bg-amber-50 border-amber-400 text-amber-800 font-bold"
              : "bg-amber-500/15 border-amber-500/60 text-amber-300 font-bold"
            : isLight
            ? "bg-white border-slate-300 text-slate-600 hover:border-slate-400"
            : "bg-decent-surface border-decent-border/60 text-decent-muted hover:text-slate-200"
        }`}
        title="Configure reference shots, guardrail tunnels & % deviation thresholds"
      >
        <Layers className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
        <span>Refs ({resolution.refShots.length})</span>
        {alertCount > 0 && config.enabled && (
          <span className="px-1 rounded bg-rose-500 text-white text-[8.5px] font-extrabold leading-tight">
            {alertCount}
          </span>
        )}
        {showOverlay || (config.enabled && config.showTunnelOnStatic && hasRefs) ? (
          <Eye className="w-2.5 h-2.5 opacity-80" />
        ) : (
          <EyeOff className="w-2.5 h-2.5 opacity-60" />
        )}
      </button>

      {isOpen && popoverLayout && (() => {
        const panel = (
          <div
            ref={popoverRef}
            data-testid="ref-popover-panel"
            style={{
              left: popoverLayout.left,
              top: popoverLayout.top,
              bottom: popoverLayout.bottom,
              width: popoverLayout.width,
              maxHeight: popoverLayout.maxHeight,
            }}
            className={`fixed z-[70] overflow-y-auto rounded-2xl border shadow-2xl p-3 space-y-2.5 text-[11px] backdrop-blur-md ${
              isLight
                ? "bg-white/98 border-slate-300 text-slate-900"
                : "bg-slate-950/95 border-slate-700 text-slate-100"
            }`}
          >
          {/* Header */}
          <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-slate-500/25">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-bold text-xs">
                <Layers className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Reference Set</span>
                <span
                  className={`text-[9px] font-mono uppercase px-1.5 py-0.2 rounded border ${
                    resolution.mode === "pinned"
                      ? "bg-cyan-500/15 border-cyan-500/50 text-cyan-500"
                      : "bg-amber-500/15 border-amber-500/50 text-amber-500"
                  }`}
                >
                  {resolution.mode === "pinned" ? "Pinned" : "Auto"}
                </span>
              </div>
              <div className={`text-[9.5px] truncate mt-0.5 ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                {beanName || "—"} · {profileTitle || "—"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-0.5 rounded hover:bg-slate-500/20 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Alerts + Overlay + Live Sound toggles */}
          <div className="flex flex-wrap items-center gap-1.5">
            {onUpdateConfig && (
              <button
                type="button"
                onClick={() => onUpdateConfig({ ...config, enabled: !config.enabled })}
                className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                  config.enabled
                    ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-500"
                    : isLight
                    ? "bg-slate-100 border-slate-300 text-slate-500"
                    : "bg-slate-900 border-slate-700 text-slate-400"
                }`}
              >
                Alerts: {config.enabled ? "ON" : "OFF"}
              </button>
            )}
            <button
              type="button"
              disabled={!hasRefs}
              onClick={onToggleOverlay}
              className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                showOverlay
                  ? "bg-amber-500/25 border-amber-400 text-amber-500"
                  : isLight
                  ? "bg-slate-100 border-slate-300 text-slate-700"
                  : "bg-slate-900 border-slate-700 text-slate-300"
              }`}
              title="Overlay individual reference shot curves and diagnostic summary bar"
            >
              {showOverlay ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>{showOverlay ? "Hide Ref Curves" : "Show Ref Curves"}</span>
            </button>
            {onUpdateConfig && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({ ...config, showTunnelOnLive: !config.showTunnelOnLive })
                  }
                  className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                    config.showTunnelOnLive
                      ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-500"
                      : isLight
                      ? "bg-slate-100 border-slate-300 text-slate-500"
                      : "bg-slate-900 border-slate-700 text-slate-400"
                  }`}
                  title="Show Bollinger guardrail tunnel on Live extraction graph"
                >
                  <Layers className="w-3 h-3" />
                  <span>Live Tunnel</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({ ...config, showTunnelOnStatic: !config.showTunnelOnStatic })
                  }
                  className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                    config.showTunnelOnStatic
                      ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-500"
                      : isLight
                      ? "bg-slate-100 border-slate-300 text-slate-500"
                      : "bg-slate-900 border-slate-700 text-slate-400"
                  }`}
                  title="Show Bollinger guardrail tunnel on static shot graphs"
                >
                  <Layers className="w-3 h-3" />
                  <span>Static Tunnel</span>
                </button>
              </>
            )}
            {onUpdateConfig && (
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({ ...config, liveSoundEnabled: !config.liveSoundEnabled })
                }
                className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                  config.liveSoundEnabled
                    ? "bg-sky-500/20 border-sky-500/60 text-sky-500"
                    : isLight
                    ? "bg-slate-100 border-slate-300 text-slate-500"
                    : "bg-slate-900 border-slate-700 text-slate-400"
                }`}
                title="Play subtle dual-tone sound when live shot drifts outside ref band"
              >
                <Volume2 className="w-3 h-3" />
                <span>Live Cue</span>
              </button>
            )}
          </div>

          {/* % Sensitivity Presets + Sliders */}
          {onUpdateConfig && (
            <div className={`p-2 rounded-xl border space-y-1.5 ${isLight ? "bg-slate-50 border-slate-200" : "bg-slate-900/70 border-slate-800"}`}>
              <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono">
                {(["strict", "normal", "relaxed"] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`flex-1 py-0.5 rounded border font-bold capitalize cursor-pointer ${
                      config.preset === preset
                        ? "bg-amber-500/25 border-amber-400 text-amber-500"
                        : isLight
                        ? "bg-white border-slate-300 text-slate-600"
                        : "bg-slate-950 border-slate-700 text-slate-400"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
                <label className="space-y-0.5">
                  <div className="flex justify-between">
                    <span className={isLight ? "text-slate-600" : "text-slate-400"}>Pressure</span>
                    <span className="font-bold text-emerald-500">±{config.pressurePct}%</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={40}
                    step={1}
                    value={config.pressurePct}
                    onChange={(e) =>
                      onUpdateConfig({
                        ...config,
                        preset: "custom",
                        pressurePct: parseInt(e.target.value, 10),
                      })
                    }
                    className="w-full accent-emerald-500 h-1 cursor-pointer"
                  />
                </label>
                <label className="space-y-0.5">
                  <div className="flex justify-between">
                    <span className={isLight ? "text-slate-600" : "text-slate-400"}>Flow</span>
                    <span className="font-bold text-sky-500">±{config.flowPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={50}
                    step={1}
                    value={config.flowPct}
                    onChange={(e) =>
                      onUpdateConfig({
                        ...config,
                        preset: "custom",
                        flowPct: parseInt(e.target.value, 10),
                      })
                    }
                    className="w-full accent-sky-500 h-1 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Candidate Shot Picker */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className={`text-[9.5px] font-mono uppercase tracking-wider font-bold ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                Matching Shots (max 3)
              </span>
              {resolution.mode === "pinned" && onUpdateRegistry && (
                <button
                  type="button"
                  onClick={resetToAuto}
                  className="text-[9.5px] text-amber-500 hover:underline flex items-center gap-0.5 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Reset Auto</span>
                </button>
              )}
            </div>

            {resolution.candidates.length === 0 ? (
              <div className={`p-2 rounded-lg border text-[10px] ${isLight ? "bg-slate-50 border-slate-200 text-slate-500" : "bg-slate-900/60 border-slate-800 text-slate-400"}`}>
                Need 2+ past shots with this exact bean &amp; profile to build a reference band.
              </div>
            ) : (
              <div className="max-h-40 overflow-y-auto space-y-1 pr-0.5">
                {resolution.candidates.slice(0, 12).map((cand) => {
                  const idx = refIds.indexOf(cand.id);
                  const selected = idx >= 0;
                  const hex = selected ? getShotColorHex(idx, theme) : undefined;
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => toggleCandidatePin(cand.id)}
                      className={`w-full px-2 py-1 rounded-lg border flex items-center justify-between gap-2 text-left transition-all cursor-pointer ${
                        selected
                          ? isLight
                            ? "bg-amber-50 border-amber-400"
                            : "bg-slate-800/90 border-slate-600"
                          : isLight
                          ? "bg-white border-slate-200 hover:border-slate-300"
                          : "bg-slate-900/60 border-slate-800 hover:border-slate-700"
                      }`}
                      style={selected ? { borderColor: hex } : undefined}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded flex items-center justify-center text-[8.5px] font-mono font-bold shrink-0 border"
                          style={
                            selected
                              ? { backgroundColor: hex, borderColor: hex, color: "#0f172a" }
                              : { borderColor: isLight ? "#cbd5e1" : "#475569" }
                          }
                        >
                          {selected ? idx + 1 : ""}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-[10px] font-mono font-bold truncate">
                            {cand.isGoldenShot && (
                              <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400 shrink-0" />
                            )}
                            <span>{cand.dateFormatted}</span>
                            {cand.grindSetting && <span className="opacity-70">@{cand.grindSetting}</span>}
                          </div>
                          <div className={`text-[9px] font-mono ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                            {(Number.isFinite(cand.actualDose) ? cand.actualDose : 0).toFixed(1)}→{(Number.isFinite(cand.actualYield) ? cand.actualYield : 0).toFixed(1)}g · {(Number.isFinite(cand.durationSeconds) ? cand.durationSeconds : 0).toFixed(0)}s · ★{(Number.isFinite(cand.rating) ? cand.rating : 0).toFixed(1)}
                          </div>
                        </div>
                      </div>
                      {cand.channelDetected && (
                        <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {onOpenInComparator && hasRefs && (
            <button
              type="button"
              onClick={openComparator}
              className="w-full py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Open in Multi-Shot Comparator</span>
            </button>
          )}
          </div>
        );
        return typeof document !== "undefined" ? createPortal(panel, document.body) : panel;
      })()}
    </div>
  );
};

interface FloatingDeviationBadgesProps {
  alerts: ReferenceDeviationAlert[];
  interactive: boolean;
  activeAlertId?: string | null;
  onSelectAlert?: (alert: ReferenceDeviationAlert) => void;
  getLeftPct: (timeSeconds: number) => number;
  getTopPct: (alert: ReferenceDeviationAlert) => number;
  theme?: AppTheme;
}

export const FloatingDeviationBadges: React.FC<FloatingDeviationBadgesProps> = ({
  alerts,
  interactive,
  activeAlertId,
  onSelectAlert,
  getLeftPct,
  getTopPct,
  theme = "dark",
}) => {
  if (!alerts || alerts.length === 0) return null;
  const isLight = theme === "light";

  return (
    <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
      {alerts.map((alert) => {
        const left = Math.max(10, Math.min(86, getLeftPct(alert.timeSeconds)));
        const top = Math.max(22, Math.min(82, getTopPct(alert)));
        const isSelected = activeAlertId === alert.id;
        const colorCls =
          alert.severity === "strong"
            ? isLight
              ? "bg-rose-600/95 border-rose-300 text-white"
              : "bg-rose-500/90 border-rose-200/80 text-white"
            : isLight
            ? "bg-amber-500/95 border-amber-200 text-slate-950"
            : "bg-amber-400/90 border-amber-100/80 text-slate-950";

        if (!interactive) {
          return (
            <div
              key={alert.id}
              style={{ left: `${left}%`, top: `${top}%` }}
              className={`absolute -translate-x-1/2 -translate-y-full px-2 py-0.5 rounded-full border font-mono text-[9.5px] font-extrabold shadow-lg backdrop-blur-sm flex items-center gap-1 pointer-events-none ${colorCls}`}
              title={alert.detail}
            >
              <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
              <span>{alert.label}</span>
            </div>
          );
        }

        return (
          <button
            key={alert.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectAlert?.(alert);
            }}
            style={{ left: `${left}%`, top: `${top}%` }}
            className={`absolute -translate-x-1/2 -translate-y-full px-2 py-0.5 rounded-full border font-mono text-[9.5px] font-extrabold shadow-lg backdrop-blur-sm flex items-center gap-1 pointer-events-auto cursor-pointer transition-transform hover:scale-105 ${colorCls} ${
              isSelected ? "ring-2 ring-white/90 scale-105" : ""
            }`}
            title={`${alert.detail} — Click to toggle reference band overlay`}
          >
            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
            <span>{alert.label}</span>
          </button>
        );
      })}
    </div>
  );
};

interface RefOverlayDiagnosticBarProps {
  refShots: ShotRecord[];
  activeAlert: ReferenceDeviationAlert | null;
  alignmentShiftActive?: boolean;
  currentShotId?: string;
  onOpenInComparator?: (shotIds: string[]) => void;
  onClose: () => void;
  theme?: AppTheme;
}

export const RefOverlayDiagnosticBar: React.FC<RefOverlayDiagnosticBarProps> = ({
  refShots,
  activeAlert,
  alignmentShiftActive,
  currentShotId,
  onOpenInComparator,
  onClose,
  theme = "dark",
}) => {
  const isLight = theme === "light";
  const handleOpen = () => {
    if (!onOpenInComparator) return;
    const ids = [
      ...(currentShotId ? [currentShotId] : []),
      ...refShots.map((s) => s.id),
    ];
    const unique = Array.from(new Set(ids)).slice(0, 5);
    if (unique.length >= 2) onOpenInComparator(unique);
  };

  return (
    <div
      className={`px-2.5 py-1.5 rounded-xl border text-[10px] font-mono flex flex-wrap items-center justify-between gap-2 shrink-0 ${
        isLight
          ? "bg-amber-50/95 border-amber-300 text-slate-800"
          : "bg-slate-950/90 border-amber-500/45 text-slate-200"
      }`}
    >
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {activeAlert ? (
          <span className={activeAlert.severity === "strong" ? "text-rose-500 font-bold" : "text-amber-500 font-bold"}>
            {activeAlert.detail}
          </span>
        ) : (
          <span className="font-bold text-amber-500">
            Reference Band ({refShots.length}){alignmentShiftActive ? " · 1st-drop aligned" : ""}
          </span>
        )}
        <div className="flex flex-wrap items-center gap-1">
          {refShots.map((s, idx) => (
            <span
              key={s.id}
              className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded border text-[9.5px] ${
                isLight ? "bg-white border-slate-300" : "bg-slate-900 border-slate-700"
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: getShotColorHex(idx, theme) }}
              />
              <span>@{s.grindSetting || "?"}</span>
              <span className="opacity-70">{(Number.isFinite(s.durationSeconds) ? s.durationSeconds : 0).toFixed(0)}s</span>
            </span>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {onOpenInComparator && refShots.length >= 1 && (
          <button
            type="button"
            onClick={handleOpen}
            className="px-2 py-0.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center gap-1 cursor-pointer"
          >
            <Layers className="w-3 h-3" />
            <span>Open in Multi-Shot Comparator</span>
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className={`p-0.5 rounded border cursor-pointer ${
            isLight ? "border-slate-300 hover:bg-slate-200" : "border-slate-700 hover:bg-slate-800"
          }`}
          title="Hide reference overlay"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};
