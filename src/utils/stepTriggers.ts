/**
 * PantaRhei Step Trigger Progression Engine & Canvas Sub-Rail Renderer
 *
 * Infers which profile condition triggered every step transition (pressure, flow,
 * weight, volume, timer, temperature, or manual stop), formats pressure clearly
 * using "bars", detects fallback-timer exits (when an intended exit condition
 * never fired), computes collision-free 2-lane rail placement, and renders the
 * progression sub-rail on 2D canvases (Live Extraction & Shot Card PNGs).
 */

import type { TelemetryPoint } from "../services/telemetrySimulator.ts";
import type { ProfileStep } from "../types/profile.ts";
import { drawRoundRect } from "./stepMarkers.ts";
import { getCanvasThemePalette, type AppTheme } from "./themePalette.ts";

export type StepTriggerMetric =
  | "pressure"
  | "flow"
  | "weight"
  | "weight_flow"
  | "volume"
  | "timer"
  | "temperature"
  | "manual"
  | "step";

export interface StepTriggerEvent {
  id: string;
  stepIndex: number;
  frameIndex: number;
  stepName: string;
  nextStepName?: string;
  startTime: number;
  endTime: number;
  durationSeconds: number;
  isFinal: boolean;
  metric: StepTriggerMetric;
  operator?: ">" | "<" | "⏱" | "■";
  targetValue?: number;
  actualValue?: number;
  unit: string;
  compactLabel: string;
  detailText: string;
  isFallbackTimer: boolean;
  fallbackHint?: string;
}

export interface ArmedLiveStepTrigger {
  stepName: string;
  metric: StepTriggerMetric;
  label: string;
  timeSeconds: number;
  progressRatio?: number;
}

export interface TriggerMetricColors {
  hex: string;
  bg: string;
  border: string;
  text: string;
}

import { scheduleSettingsBundleSync } from "../services/settingsPersistence.ts";

export const STEP_TRIGGERS_STORAGE_KEY = "pantarhei_show_step_triggers_v1";

export function loadShowStepTriggers(): boolean {
  try {
    if (typeof localStorage === "undefined") return true;
    const raw = localStorage.getItem(STEP_TRIGGERS_STORAGE_KEY);
    if (raw === null) return true;
    return raw !== "false";
  } catch {
    return true;
  }
}

export function saveShowStepTriggers(show: boolean): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STEP_TRIGGERS_STORAGE_KEY, show ? "true" : "false");
      scheduleSettingsBundleSync();
    }
  } catch {}
}

function safeNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function formatTriggerNumber(val: number): string {
  if (!Number.isFinite(val)) return "0";
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function getTriggerMetricUnit(type: string): string {
  switch (type) {
    case "pressure":
      return "bars";
    case "flow":
      return "ml/s";
    case "weight_flow":
      return "g/s";
    case "weight":
      return "g";
    case "volume":
      return "ml";
    case "timer":
      return "s";
    case "temperature":
      return "°C";
    default:
      return "";
  }
}

export function getTriggerMetricColors(
  metric: StepTriggerMetric,
  theme: AppTheme = "dark"
): TriggerMetricColors {
  const pal = getCanvasThemePalette(theme);
  const isLight = theme === "light";

  switch (metric) {
    case "pressure":
      return {
        hex: pal.pressure,
        bg: isLight ? "rgba(5,150,105,0.12)" : "rgba(16,185,129,0.16)",
        border: isLight ? "rgba(5,150,105,0.55)" : "rgba(52,211,153,0.58)",
        text: isLight ? "#047857" : "#6ee7b7",
      };
    case "flow":
      return {
        hex: pal.waterFlow,
        bg: isLight ? "rgba(2,132,199,0.12)" : "rgba(56,189,248,0.16)",
        border: isLight ? "rgba(2,132,199,0.55)" : "rgba(56,189,248,0.58)",
        text: isLight ? "#0369a1" : "#7dd3fc",
      };
    case "weight":
      return {
        hex: pal.weight,
        bg: isLight ? "rgba(124,58,237,0.11)" : "rgba(168,85,247,0.16)",
        border: isLight ? "rgba(124,58,237,0.5)" : "rgba(192,132,252,0.55)",
        text: isLight ? "#6d28d9" : "#d8b4fe",
      };
    case "weight_flow":
      return {
        hex: pal.weightFlow,
        bg: isLight ? "rgba(120,53,15,0.12)" : "rgba(180,83,9,0.22)",
        border: isLight ? "rgba(120,53,15,0.5)" : "rgba(217,119,6,0.6)",
        text: isLight ? "#78350f" : "#fbbf24",
      };
    case "volume":
      return {
        hex: isLight ? "#0e7490" : "#22d3ee",
        bg: isLight ? "rgba(8,145,178,0.12)" : "rgba(34,211,238,0.15)",
        border: isLight ? "rgba(8,145,178,0.55)" : "rgba(34,211,238,0.55)",
        text: isLight ? "#0e7490" : "#67e8f9",
      };
    case "timer":
      return {
        hex: isLight ? "#b45309" : "#fbbf24",
        bg: isLight ? "rgba(217,119,6,0.12)" : "rgba(245,158,11,0.16)",
        border: isLight ? "rgba(217,119,6,0.55)" : "rgba(251,191,36,0.55)",
        text: isLight ? "#92400e" : "#fcd34d",
      };
    case "temperature":
      return {
        hex: isLight ? "#ea580c" : "#fb923c",
        bg: isLight ? "rgba(234,88,12,0.12)" : "rgba(251,146,60,0.16)",
        border: isLight ? "rgba(234,88,12,0.55)" : "rgba(251,146,60,0.55)",
        text: isLight ? "#c2410c" : "#fdba74",
      };
    case "manual":
      return {
        hex: isLight ? "#e11d48" : "#fb7185",
        bg: isLight ? "rgba(225,29,72,0.11)" : "rgba(244,63,94,0.16)",
        border: isLight ? "rgba(225,29,72,0.5)" : "rgba(251,113,133,0.55)",
        text: isLight ? "#be123c" : "#fda4af",
      };
    default:
      return {
        hex: isLight ? "#475569" : "#94a3b8",
        bg: isLight ? "rgba(100,116,139,0.12)" : "rgba(148,163,184,0.14)",
        border: isLight ? "rgba(100,116,139,0.45)" : "rgba(148,163,184,0.45)",
        text: isLight ? "#334155" : "#cbd5e1",
      };
  }
}

function readMetricFromPoint(pt: TelemetryPoint, type: string): number | null {
  switch (type) {
    case "pressure":
      return safeNum(pt.pressure);
    case "flow":
      return safeNum(pt.flow);
    case "weight":
      return safeNum(pt.weight);
    case "temperature":
      return safeNum(pt.groupTemperature);
    default:
      return null;
  }
}

function exitTolerance(type: string): number {
  switch (type) {
    case "pressure":
      return 0.15;
    case "flow":
      return 0.12;
    case "weight":
      return 0.3;
    case "temperature":
      return 0.5;
    default:
      return 0.15;
  }
}

function integrateSpanVolumeMl(points: TelemetryPoint[]): number {
  let vol = 0;
  for (let i = 1; i < points.length; i++) {
    const dt = Math.max(
      0,
      Math.min(2, safeNum(points[i].timeSeconds) - safeNum(points[i - 1].timeSeconds))
    );
    vol += safeNum(points[i].flow) * dt;
  }
  return vol;
}

function getTrailingWindow(points: TelemetryPoint[], windowSec = 0.35): TelemetryPoint[] {
  if (points.length <= 3) return points;
  const endT = safeNum(points[points.length - 1].timeSeconds);
  const cutoff = endT - windowSec;
  const win = points.filter((p) => safeNum(p.timeSeconds) >= cutoff - 0.001);
  if (win.length >= 3) return win;
  return points.slice(-3);
}

/**
 * Extracts ordered step transition triggers aligned to exact step-move timestamps.
 * Inspects a trailing 0.35s window so 10 Hz DE1 frame lag never hides a real pressure/flow exit.
 */
export function extractStepTriggerProgression(
  telemetry: TelemetryPoint[],
  profileSteps?: Array<Partial<ProfileStep> & { name?: string }>,
  options?: {
    targetYield?: number;
    targetVolume?: number;
    isLive?: boolean;
  }
): StepTriggerEvent[] {
  if (!Array.isArray(telemetry) || telemetry.length === 0) return [];

  const activePoints = telemetry.filter((pt) => {
    if (pt.phase === "idle") return false;
    const nm = (pt.stepName || "").trim().toLowerCase();
    if (nm === "preheating shot" || nm === "preparingforshot") return false;
    if (pt.phase === "done" && nm === "done") return false;
    return true;
  });
  if (activePoints.length === 0) return [];

  interface Span {
    frameIndex: number;
    name: string;
    points: TelemetryPoint[];
  }

  const spans: Span[] = [];
  let prevFrame: number | undefined;
  let prevName = "";
  for (const pt of activePoints) {
    const hasFrame = typeof pt.profileFrame === "number" && Number.isFinite(pt.profileFrame);
    const frameIndex = hasFrame ? (pt.profileFrame as number) : 0;
    const stepDef = hasFrame && Array.isArray(profileSteps) ? profileSteps[frameIndex] : undefined;
    const explicit = pt.stepName?.trim();
    const name =
      (stepDef?.name && stepDef.name.trim()) ||
      explicit ||
      `Step ${frameIndex + 1}`;

    const changed = hasFrame ? frameIndex !== prevFrame : name !== prevName;
    if (spans.length === 0 || changed) {
      prevFrame = hasFrame ? frameIndex : undefined;
      prevName = name;
      spans.push({ frameIndex, name, points: [pt] });
    } else {
      spans[spans.length - 1].points.push(pt);
    }
  }

  const completedSpans = options?.isLive ? spans.slice(0, -1) : spans;
  if (completedSpans.length === 0) return [];

  return completedSpans.map((span, idx) => {
    const nextSpan = spans[idx + 1];
    const isFinal = !options?.isLive && idx === spans.length - 1;
    const firstPt = span.points[0];
    const lastPt = span.points[span.points.length - 1];
    const startTime = safeNum(firstPt.timeSeconds);
    const endTime = nextSpan ? safeNum(nextSpan.points[0].timeSeconds) : safeNum(lastPt.timeSeconds);
    const durationSeconds = Math.max(0, Math.round((endTime - startTime) * 10) / 10);
    const stepDef = Array.isArray(profileSteps) ? profileSteps[span.frameIndex] : undefined;
    const trailing = getTrailingWindow(span.points, 0.35);
    const transitionLabel = nextSpan ? `${span.name} → ${nextSpan.name}` : `${span.name} (End)`;
    const id = `trig-${idx}-${span.frameIndex}-${Math.round(endTime * 10)}`;

    // 1. Check final shot stop reason when !isLive
    if (isFinal) {
      const targetYieldNum = safeNum(options?.targetYield || stepDef?.weight, 0);
      const lastWeight = safeNum(lastPt.weight);
      if (targetYieldNum > 0 && lastWeight >= targetYieldNum - 1.0) {
        const tgtStr = formatTriggerNumber(targetYieldNum);
        return {
          id,
          stepIndex: idx,
          frameIndex: span.frameIndex,
          stepName: span.name,
          startTime,
          endTime,
          durationSeconds,
          isFinal: true,
          metric: "weight",
          operator: "■",
          targetValue: targetYieldNum,
          actualValue: lastWeight,
          unit: "g",
          compactLabel: `■ ${tgtStr}g`,
          detailText: `${transitionLabel} · Stop-at-Weight ${tgtStr}g reached (actual ${lastWeight.toFixed(1)}g at ${endTime.toFixed(1)}s)`,
          isFallbackTimer: false,
        };
      }

      const targetVolNum = safeNum(options?.targetVolume || stepDef?.volume, 0);
      const spanVol = integrateSpanVolumeMl(span.points);
      if (targetVolNum > 0 && spanVol >= targetVolNum * 0.92) {
        const tgtStr = formatTriggerNumber(targetVolNum);
        return {
          id,
          stepIndex: idx,
          frameIndex: span.frameIndex,
          stepName: span.name,
          startTime,
          endTime,
          durationSeconds,
          isFinal: true,
          metric: "volume",
          operator: "■",
          targetValue: targetVolNum,
          actualValue: spanVol,
          unit: "ml",
          compactLabel: `■ ${tgtStr}ml`,
          detailText: `${transitionLabel} · Volume limit ${tgtStr}ml reached (est. ${spanVol.toFixed(0)}ml at ${endTime.toFixed(1)}s)`,
          isFallbackTimer: false,
        };
      }

      const stepSec = safeNum(stepDef?.seconds, 0);
      if (stepSec > 0 && durationSeconds >= stepSec - 0.8) {
        const tgtStr = formatTriggerNumber(stepSec);
        return {
          id,
          stepIndex: idx,
          frameIndex: span.frameIndex,
          stepName: span.name,
          startTime,
          endTime,
          durationSeconds,
          isFinal: true,
          metric: "timer",
          operator: "■",
          targetValue: stepSec,
          actualValue: durationSeconds,
          unit: "s",
          compactLabel: `■ ${tgtStr}s`,
          detailText: `${transitionLabel} · Step timer ${tgtStr}s completed (${durationSeconds.toFixed(1)}s)`,
          isFallbackTimer: false,
        };
      }

      return {
        id,
        stepIndex: idx,
        frameIndex: span.frameIndex,
        stepName: span.name,
        startTime,
        endTime,
        durationSeconds,
        isFinal: true,
        metric: "manual",
        operator: "■",
        actualValue: durationSeconds,
        unit: "",
        compactLabel: "■ Stop",
        detailText: `${transitionLabel} · Manual / early stop after ${durationSeconds.toFixed(1)}s (${endTime.toFixed(1)}s total)`,
        isFallbackTimer: false,
      };
    }

    // 2. Non-final step exit condition (trailing 0.35s window catches 10 Hz DE1 lag)
    let missedExitHint: string | undefined;
    if (stepDef?.exit) {
      const exType = stepDef.exit.type;
      const exCond = stepDef.exit.condition;
      const targetVal = safeNum(stepDef.exit.value, NaN);
      const tol = exitTolerance(exType);
      const unit = getTriggerMetricUnit(exType);
      const op: ">" | "<" = exCond === "over" ? ">" : "<";

      if (Number.isFinite(targetVal)) {
        const values = trailing
          .map((pt) => readMetricFromPoint(pt, exType))
          .filter((v): v is number => v !== null && Number.isFinite(v));
        const actualVal =
          values.length > 0
            ? exCond === "over"
              ? Math.max(...values)
              : Math.min(...values)
            : null;
        const triggered =
          actualVal !== null &&
          (exCond === "over" ? actualVal >= targetVal - tol : actualVal <= targetVal + tol);

        const tgtStr = formatTriggerNumber(targetVal);
        const typeLabel =
          exType === "pressure"
            ? "Pressure"
            : exType === "flow"
            ? "Flow"
            : exType === "weight"
            ? "Weight"
            : "Temp";
        const shortType =
          exType === "pressure" ? "P" : exType === "flow" ? "F" : exType === "weight" ? "W" : "T";

        if (triggered && actualVal !== null) {
          const compactLabel = `${op}${tgtStr}${unit === "bars" ? " bars" : unit}`;
          return {
            id,
            stepIndex: idx,
            frameIndex: span.frameIndex,
            stepName: span.name,
            nextStepName: nextSpan?.name,
            startTime,
            endTime,
            durationSeconds,
            isFinal: false,
            metric: exType,
            operator: op,
            targetValue: targetVal,
            actualValue: actualVal,
            unit,
            compactLabel,
            detailText: `${transitionLabel} · ${typeLabel} ${op} ${tgtStr} ${unit} (actual ${actualVal.toFixed(exType === "weight" ? 1 : 2)} ${unit} at ${endTime.toFixed(1)}s)`,
            isFallbackTimer: false,
          };
        }

        const oppOp = exCond === "over" ? "<" : ">";
        missedExitHint = `${shortType}${oppOp}${tgtStr}${unit === "bars" ? " bars" : unit}`;
      }
    }

    // 3. Step weight limit
    const stepWeight = safeNum(stepDef?.weight, 0);
    if (stepWeight > 0 && safeNum(lastPt.weight) >= stepWeight - 0.8) {
      const tgtStr = formatTriggerNumber(stepWeight);
      return {
        id,
        stepIndex: idx,
        frameIndex: span.frameIndex,
        stepName: span.name,
        nextStepName: nextSpan?.name,
        startTime,
        endTime,
        durationSeconds,
        isFinal: false,
        metric: "weight",
        operator: ">",
        targetValue: stepWeight,
        actualValue: safeNum(lastPt.weight),
        unit: "g",
        compactLabel: `>${tgtStr}g`,
        detailText: `${transitionLabel} · Weight > ${tgtStr}g (actual ${safeNum(lastPt.weight).toFixed(1)}g at ${endTime.toFixed(1)}s)`,
        isFallbackTimer: false,
      };
    }

    // 4. Step volume limit
    const stepVol = safeNum(stepDef?.volume, 0);
    if (stepVol > 0) {
      const vol = integrateSpanVolumeMl(span.points);
      if (vol >= stepVol * 0.92) {
        const tgtStr = formatTriggerNumber(stepVol);
        return {
          id,
          stepIndex: idx,
          frameIndex: span.frameIndex,
          stepName: span.name,
          nextStepName: nextSpan?.name,
          startTime,
          endTime,
          durationSeconds,
          isFinal: false,
          metric: "volume",
          operator: ">",
          targetValue: stepVol,
          actualValue: vol,
          unit: "ml",
          compactLabel: `${tgtStr}ml`,
          detailText: `${transitionLabel} · Volume ${tgtStr}ml reached (est. ${vol.toFixed(0)}ml at ${endTime.toFixed(1)}s)`,
          isFallbackTimer: false,
        };
      }
    }

    // 5. Step timer (flagged as fallback timer if an intended exit condition never fired)
    const stepSec = safeNum(stepDef?.seconds, 0);
    if (stepSec > 0 && durationSeconds >= stepSec - 0.8) {
      const tgtStr = formatTriggerNumber(stepSec);
      const isFallback = Boolean(missedExitHint);
      return {
        id,
        stepIndex: idx,
        frameIndex: span.frameIndex,
        stepName: span.name,
        nextStepName: nextSpan?.name,
        startTime,
        endTime,
        durationSeconds,
        isFinal: false,
        metric: "timer",
        operator: "⏱",
        targetValue: stepSec,
        actualValue: durationSeconds,
        unit: "s",
        compactLabel: isFallback ? `⏱ ${tgtStr}s!` : `⏱ ${tgtStr}s`,
        detailText: isFallback
          ? `${transitionLabel} · Safety timer ${tgtStr}s ran out before exit (${missedExitHint})`
          : `${transitionLabel} · Timer ${tgtStr}s reached at ${endTime.toFixed(1)}s`,
        isFallbackTimer: isFallback,
        ...(isFallback ? { fallbackHint: missedExitHint } : {}),
      };
    }

    // 6. Generic fallback when profile step definitions are absent
    const durStr = formatTriggerNumber(durationSeconds);
    return {
      id,
      stepIndex: idx,
      frameIndex: span.frameIndex,
      stepName: span.name,
      nextStepName: nextSpan?.name,
      startTime,
      endTime,
      durationSeconds,
      isFinal: false,
      metric: "timer",
      operator: "⏱",
      actualValue: durationSeconds,
      unit: "s",
      compactLabel: `⏱ ${durStr}s`,
      detailText: `${transitionLabel} · Transitioned after ${durationSeconds.toFixed(1)}s (at ${endTime.toFixed(1)}s)`,
      isFallbackTimer: false,
    };
  });
}

/**
 * Returns the live active step's next armed exit condition for LiveExtractionDashboard.
 */
export function getArmedLiveStepTrigger(
  telemetry: TelemetryPoint[],
  profileSteps?: Array<Partial<ProfileStep> & { name?: string }>,
  targetYield?: number
): ArmedLiveStepTrigger | null {
  if (!Array.isArray(telemetry) || telemetry.length === 0) return null;
  const activePts = telemetry.filter((p) => p.phase !== "idle");
  if (activePts.length === 0) return null;

  const latest = activePts[activePts.length - 1];
  const frameIdx =
    typeof latest.profileFrame === "number" && Number.isFinite(latest.profileFrame)
      ? latest.profileFrame
      : 0;
  let spanStartT = safeNum(latest.timeSeconds);
  for (let i = activePts.length - 1; i >= 0; i--) {
    const f =
      typeof activePts[i].profileFrame === "number" && Number.isFinite(activePts[i].profileFrame)
        ? activePts[i].profileFrame
        : 0;
    if (f !== frameIdx) break;
    spanStartT = safeNum(activePts[i].timeSeconds);
  }
  const elapsed = Math.max(0, safeNum(latest.timeSeconds) - spanStartT);
  const stepDef = Array.isArray(profileSteps) ? profileSteps[frameIdx] : undefined;
  const stepName = stepDef?.name?.trim() || latest.stepName?.trim() || `Step ${frameIdx + 1}`;
  const timeSeconds = safeNum(latest.timeSeconds);

  if (stepDef?.exit) {
    const targetVal = safeNum(stepDef.exit.value, NaN);
    if (Number.isFinite(targetVal)) {
      const unit = getTriggerMetricUnit(stepDef.exit.type);
      const op = stepDef.exit.condition === "over" ? ">" : "<";
      const tgtStr = formatTriggerNumber(targetVal);
      return {
        stepName,
        metric: stepDef.exit.type,
        label: `next: ${op}${tgtStr}${unit === "bars" ? " bars" : unit}`,
        timeSeconds,
      };
    }
  }

  const stepWeight = safeNum(stepDef?.weight, 0);
  if (stepWeight > 0) {
    return {
      stepName,
      metric: "weight",
      label: `next: >${formatTriggerNumber(stepWeight)}g`,
      timeSeconds,
      progressRatio: Math.min(1, safeNum(latest.weight) / stepWeight),
    };
  }

  const stepSec = safeNum(stepDef?.seconds, 0);
  if (stepSec > 0) {
    return {
      stepName,
      metric: "timer",
      label: `⏱ ${elapsed.toFixed(1)}/${formatTriggerNumber(stepSec)}s`,
      timeSeconds,
      progressRatio: Math.min(1, elapsed / stepSec),
    };
  }

  const ty = safeNum(targetYield, 0);
  if (ty > 0) {
    return {
      stepName,
      metric: "weight",
      label: `■ ${formatTriggerNumber(ty)}g`,
      timeSeconds,
      progressRatio: Math.min(1, safeNum(latest.weight) / ty),
    };
  }

  return null;
}

/**
 * Assigns lane 0 or lane 1 greedily so tight back-to-back step triggers never collide.
 */
export function computeTriggerRailLanes(
  items: Array<{ xPx: number; widthPx: number }>,
  minGapPx = 10
): number[] {
  const laneRight: [number, number] = [-Infinity, -Infinity];
  return items.map((item) => {
    const left = item.xPx - item.widthPx / 2;
    const right = item.xPx + item.widthPx / 2;
    if (left >= laneRight[0] + minGapPx) {
      laneRight[0] = right;
      return 0;
    }
    if (left >= laneRight[1] + minGapPx) {
      laneRight[1] = right;
      return 1;
    }
    // Both occupied — place on the lane that frees earliest
    const lane = laneRight[0] <= laneRight[1] ? 0 : 1;
    laneRight[lane] = Math.max(laneRight[lane], right);
    return lane;
  });
}

/**
 * Pure 2D Canvas progression sub-rail rendered beneath the time ticks on Live
 * Extraction Dashboard and exported 1200x675 Shot Card PNGs.
 */
export function drawCanvasStepTriggerRail(
  ctx: CanvasRenderingContext2D,
  params: {
    triggers: StepTriggerEvent[];
    armedTrigger?: ArmedLiveStepTrigger | null;
    padLeft: number;
    plotW: number;
    plotBottomY: number;
    railTopY: number;
    maxSeconds: number;
    theme?: AppTheme;
    compact?: boolean;
  }
): void {
  const {
    triggers,
    armedTrigger,
    padLeft,
    plotW,
    plotBottomY,
    railTopY,
    maxSeconds,
    theme = "dark",
    compact = false,
  } = params;

  if (triggers.length === 0 && !armedTrigger) return;
  const safeMax = Math.max(1, maxSeconds);
  const isLight = theme === "light";
  const getX = (t: number) =>
    Math.max(padLeft, Math.min(padLeft + plotW, padLeft + (t / safeMax) * plotW));

  ctx.save();
  const fontSize = compact ? 8.5 : 9.5;
  ctx.font = `bold ${fontSize}px ui-monospace, monospace`;

  const pillH = compact ? 14 : 16;
  const laneGap = compact ? 16 : 18;
  const drafts = triggers.map((tr) => {
    const rawX = getX(tr.endTime);
    const label = tr.compactLabel;
    const textW = ctx.measureText(label).width;
    const widthPx = Math.max(36, textW + 10);
    const clampedX = Math.max(
      padLeft + widthPx / 2,
      Math.min(padLeft + plotW - widthPx / 2, rawX)
    );
    return { tr, rawX, clampedX, widthPx, label };
  });

  const lanes = computeTriggerRailLanes(
    drafts.map((d) => ({ xPx: d.clampedX, widthPx: d.widthPx })),
    compact ? 12 : 16
  );

  // Subtle horizontal rail spine
  const spineY = railTopY + pillH / 2;
  ctx.strokeStyle = isLight ? "rgba(100,116,139,0.28)" : "rgba(148,163,184,0.24)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padLeft, spineY);
  ctx.lineTo(padLeft + plotW, spineY);
  ctx.stroke();

  // Draw right-pointing arrows between consecutive triggers
  drafts.forEach((d, idx) => {
    const lane = lanes[idx];
    const y = railTopY + lane * laneGap;
    const colors = getTriggerMetricColors(d.tr.metric, theme);

    // Connecting stem from bottom of step line down to pill top
    ctx.save();
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(d.rawX, plotBottomY);
    ctx.lineTo(d.rawX, y);
    ctx.stroke();
    ctx.restore();

    // Right progression arrow indicator
    if (!d.tr.isFinal) {
      const next = drafts[idx + 1];
      const arrowStart = d.clampedX + d.widthPx / 2 + 2;
      const targetEnd = next ? next.clampedX - next.widthPx / 2 - 4 : Math.min(padLeft + plotW - 4, arrowStart + 18);
      const arrowEnd = Math.min(padLeft + plotW - 3, Math.max(arrowStart + 6, Math.min(targetEnd, arrowStart + 28)));
      if (arrowEnd > arrowStart + 3 && lane === 0) {
        const ay = y + pillH / 2;
        ctx.strokeStyle = colors.border;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(arrowStart, ay);
        ctx.lineTo(arrowEnd, ay);
        ctx.stroke();

        ctx.fillStyle = colors.hex;
        ctx.beginPath();
        ctx.moveTo(arrowEnd + 2, ay);
        ctx.lineTo(arrowEnd - 3, ay - 2.6);
        ctx.lineTo(arrowEnd - 3, ay + 2.6);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Pill box
    const px = d.clampedX - d.widthPx / 2;
    ctx.save();
    ctx.fillStyle = colors.bg;
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = d.tr.isFallbackTimer ? 1.2 : 1;
    if (d.tr.isFallbackTimer) ctx.setLineDash([2, 2]);
    ctx.beginPath();
    drawRoundRect(ctx, px, y, d.widthPx, pillH, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = colors.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(d.label, d.clampedX, y + pillH / 2 + 0.5);
  });

  // Optional live "armed" next trigger pill at live cursor X
  if (armedTrigger) {
    const colors = getTriggerMetricColors(armedTrigger.metric, theme);
    const label = armedTrigger.label;
    const textW = ctx.measureText(label).width;
    const widthPx = Math.max(46, textW + 10);
    const rawX = getX(armedTrigger.timeSeconds);
    const cx = Math.max(
      padLeft + widthPx / 2,
      Math.min(padLeft + plotW - widthPx / 2, rawX)
    );
    const lastDraft = drafts[drafts.length - 1];
    const collidesLane0 =
      lastDraft &&
      lanes[lanes.length - 1] === 0 &&
      cx - widthPx / 2 < lastDraft.clampedX + lastDraft.widthPx / 2 + 8;
    const y = railTopY + (collidesLane0 ? laneGap : 0);
    const px = cx - widthPx / 2;

    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.setLineDash([3, 2]);
    ctx.fillStyle = colors.bg;
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    drawRoundRect(ctx, px, y, widthPx, pillH, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = colors.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, cx, y + pillH / 2 + 0.5);
  }

  ctx.restore();
}
