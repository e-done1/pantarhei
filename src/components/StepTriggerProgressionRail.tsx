import React, { useMemo } from "react";
import { ArrowRight } from "lucide-react";
import {
  computeTriggerRailLanes,
  getTriggerMetricColors,
  type StepTriggerEvent,
} from "../utils/stepTriggers.ts";
import type { AppTheme } from "../utils/themePalette.ts";

interface StepTriggerProgressionRailProps {
  triggers: StepTriggerEvent[];
  maxSeconds: number;
  padLeftPx: number;
  padRightPx: number;
  containerWidthPx: number;
  selectedTriggerId?: string | null;
  onSelectTrigger?: (trigger: StepTriggerEvent | null) => void;
  theme?: AppTheme;
}

/**
 * Interactive X-aligned HTML progression legend positioned directly beneath
 * static graph step-move lines. Each trigger pill is color-matched to its
 * metric curve, displays clear units ("bars" for pressure), ends with a
 * right-pointing progression arrow, and reveals detailed actual-vs-target
 * diagnostics on hover or tap.
 */
export const StepTriggerProgressionRail: React.FC<StepTriggerProgressionRailProps> = ({
  triggers,
  maxSeconds,
  padLeftPx,
  padRightPx,
  containerWidthPx,
  selectedTriggerId,
  onSelectTrigger,
  theme = "dark",
}) => {
  const isLight = theme === "light";
  const safeMax = Math.max(1, maxSeconds);
  const plotW = Math.max(140, containerWidthPx - padLeftPx - padRightPx);

  const layout = useMemo(() => {
    if (!triggers || triggers.length === 0) {
      return { items: [], hasLane1: false };
    }

    const drafts = triggers.map((tr) => {
      const ratio = Math.max(0, Math.min(1, tr.endTime / safeMax));
      const rawX = ratio * plotW;
      // Approximate rendered pill width (~6.2px/char + padding + arrow room)
      const arrowExtra = tr.isFinal ? 0 : 14;
      const widthPx = Math.max(48, Math.round(tr.compactLabel.length * 6.4 + 16 + arrowExtra));
      const clampedX = Math.max(
        widthPx / 2,
        Math.min(plotW - widthPx / 2, rawX)
      );
      return { tr, rawX, clampedX, widthPx };
    });

    const lanes = computeTriggerRailLanes(
      drafts.map((d) => ({ xPx: d.clampedX, widthPx: d.widthPx })),
      8
    );

    const hasLane1 = lanes.some((l) => l === 1);
    return {
      items: drafts.map((d, idx) => ({ ...d, lane: lanes[idx] })),
      hasLane1,
    };
  }, [triggers, safeMax, plotW]);

  const activeTrigger = useMemo(
    () => triggers.find((t) => t.id === selectedTriggerId) || null,
    [triggers, selectedTriggerId]
  );

  if (triggers.length === 0) return null;

  return (
    <div className="w-full shrink-0 select-none">
      {/* X-aligned progression rail mirroring canvas plot margins */}
      <div
        className={`relative rounded-b-xl border-x border-b overflow-hidden ${
          isLight
            ? "bg-slate-50/90 border-slate-200"
            : "bg-slate-950/75 border-slate-800/70"
        }`}
        style={{ height: layout.hasLane1 ? 48 : 28 }}
      >
        <div
          className="relative h-full"
          style={{ marginLeft: padLeftPx, marginRight: padRightPx }}
        >
          {/* Subtle progression baseline spine */}
          <div
            className={`absolute left-0 right-0 h-px ${
              isLight ? "bg-slate-300/70" : "bg-slate-700/60"
            }`}
            style={{ top: 13 }}
          />

          {layout.items.map(({ tr, rawX, clampedX, lane }) => {
            const colors = getTriggerMetricColors(tr.metric, theme);
            const isSelected = selectedTriggerId === tr.id;
            const leftPct = Math.max(0, Math.min(100, (clampedX / plotW) * 100));
            const rawPct = Math.max(0, Math.min(100, (rawX / plotW) * 100));
            const topPx = lane === 0 ? 4 : 25;

            return (
              <React.Fragment key={tr.id}>
                {/* Vertical connector hairline aligned strictly to the step-move line */}
                <div
                  className="absolute top-0 w-px pointer-events-none"
                  style={{
                    left: `${rawPct}%`,
                    height: topPx + 1,
                    backgroundColor: colors.border,
                    opacity: isSelected ? 1 : 0.7,
                  }}
                />

                {/* Pill + Progression Arrow */}
                <div
                  className="absolute -translate-x-1/2 flex items-center gap-0.5"
                  style={{ left: `${leftPct}%`, top: topPx }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      onSelectTrigger?.(isSelected ? null : tr)
                    }
                    onMouseEnter={() => onSelectTrigger?.(tr)}
                    title={tr.detailText}
                    style={{
                      backgroundColor: colors.bg,
                      borderColor: colors.border,
                      color: colors.text,
                    }}
                    className={`px-1.5 py-0.5 rounded-md border font-mono text-[9.5px] font-bold leading-none whitespace-nowrap cursor-pointer transition-all ${
                      tr.isFallbackTimer ? "border-dashed" : ""
                    } ${
                      isSelected
                        ? "ring-2 ring-white/80 scale-105 shadow-md z-20"
                        : "hover:scale-105 z-10"
                    }`}
                  >
                    {tr.compactLabel}
                  </button>

                  {!tr.isFinal && (
                    <ArrowRight
                      className="w-2.5 h-2.5 shrink-0 opacity-85"
                      style={{ color: colors.hex }}
                    />
                  )}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Selected / Hovered Step Diagnostic Strip */}
      {activeTrigger && (
        <div
          className={`mt-1 px-2.5 py-1 rounded-lg border text-[10px] font-mono flex items-center justify-between gap-2 ${
            isLight
              ? "bg-white border-slate-300 text-slate-800"
              : "bg-slate-900/90 border-slate-700 text-slate-200"
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: getTriggerMetricColors(activeTrigger.metric, theme).hex,
              }}
            />
            <span className="truncate">{activeTrigger.detailText}</span>
          </span>
          {activeTrigger.isFallbackTimer && (
            <span className="px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-500/50 text-amber-500 font-bold text-[9px] shrink-0">
              Fallback Timer
            </span>
          )}
        </div>
      )}
    </div>
  );
};
