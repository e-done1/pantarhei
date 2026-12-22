/**
 * PantaRhei Shot Comparison, First-Drop Alignment, Golden Shot & Step Exit-Reason Utilities
 *
 * Pure, deterministic helpers used by ShotHistoryDrawer, LiveExtractionDashboard,
 * and PostShotSummaryModal.
 */

import type { TelemetryPoint } from "../services/telemetrySimulator.ts";
import type { ProfileStep } from "../types/profile.ts";
import type { ShotRecord } from "../types/shot.ts";

export interface AlignedTelemetryPoint extends TelemetryPoint {
  alignedTime: number;
}

export interface SampledShotPoint {
  alignedTime: number;
  timeSeconds: number;
  pressure: number;
  flow: number;
  weightFlow: number;
  weight: number;
  groupTemperature: number;
  puckResistance: number;
}

export type StepExitKind = "exit_condition" | "time" | "weight" | "volume" | "end";

export interface StepExitSummary {
  frameIndex: number;
  name: string;
  startTime: number;
  endTime: number;
  durationSeconds: number;
  exitKind: StepExitKind;
  exitReason: string;
}

/**
 * Finds the first-drop timestamp (seconds) in a shot telemetry stream.
 * Primary criterion: cup weight >= 0.5g or gravimetric flow >= 0.2 g/s.
 * Fallback: first point after preinfusion, or 0 if unavailable.
 */
export function findFirstDropTime(telemetry: TelemetryPoint[]): number {
  if (!Array.isArray(telemetry) || telemetry.length === 0) return 0;

  for (const pt of telemetry) {
    const w = typeof pt.weight === "number" && Number.isFinite(pt.weight) ? pt.weight : 0;
    const wf =
      typeof pt.weightFlow === "number" && Number.isFinite(pt.weightFlow) ? pt.weightFlow : 0;
    if (w >= 0.5 || wf >= 0.2) {
      return typeof pt.timeSeconds === "number" && Number.isFinite(pt.timeSeconds)
        ? Math.max(0, pt.timeSeconds)
        : 0;
    }
  }

  for (const pt of telemetry) {
    if (pt.phase === "extraction" || pt.phase === "done") {
      return typeof pt.timeSeconds === "number" && Number.isFinite(pt.timeSeconds)
        ? Math.max(0, pt.timeSeconds)
        : 0;
    }
  }

  return 0;
}

/**
 * Returns telemetry with an `alignedTime` axis shifted so first drop sits at 0.0s
 * when `alignToFirstDrop` is enabled.
 */
export function alignTelemetrySeries(
  telemetry: TelemetryPoint[],
  alignToFirstDrop: boolean
): AlignedTelemetryPoint[] {
  if (!Array.isArray(telemetry) || telemetry.length === 0) return [];
  const offset = alignToFirstDrop ? findFirstDropTime(telemetry) : 0;
  return telemetry.map((pt) => ({
    ...pt,
    alignedTime:
      (typeof pt.timeSeconds === "number" && Number.isFinite(pt.timeSeconds) ? pt.timeSeconds : 0) -
      offset,
  }));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function safeNum(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

/**
 * Linearly interpolates a shot's aligned telemetry at `targetTime`.
 * Returns `null` when `targetTime` lies outside the series domain.
 */
export function sampleAlignedPointAt(
  aligned: AlignedTelemetryPoint[],
  targetTime: number
): SampledShotPoint | null {
  if (!Array.isArray(aligned) || aligned.length === 0 || !Number.isFinite(targetTime)) {
    return null;
  }

  const first = aligned[0];
  const last = aligned[aligned.length - 1];
  if (targetTime < first.alignedTime - 0.001 || targetTime > last.alignedTime + 0.001) {
    return null;
  }

  if (aligned.length === 1 || targetTime <= first.alignedTime) {
    return {
      alignedTime: first.alignedTime,
      timeSeconds: safeNum(first.timeSeconds),
      pressure: safeNum(first.pressure),
      flow: safeNum(first.flow),
      weightFlow: safeNum(first.weightFlow),
      weight: safeNum(first.weight),
      groupTemperature: safeNum(first.groupTemperature),
      puckResistance: safeNum(first.puckResistance),
    };
  }

  if (targetTime >= last.alignedTime) {
    return {
      alignedTime: last.alignedTime,
      timeSeconds: safeNum(last.timeSeconds),
      pressure: safeNum(last.pressure),
      flow: safeNum(last.flow),
      weightFlow: safeNum(last.weightFlow),
      weight: safeNum(last.weight),
      groupTemperature: safeNum(last.groupTemperature),
      puckResistance: safeNum(last.puckResistance),
    };
  }

  let lo = 0;
  let hi = aligned.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (aligned[mid].alignedTime <= targetTime) lo = mid;
    else hi = mid;
  }

  const a = aligned[lo];
  const b = aligned[hi];
  const span = b.alignedTime - a.alignedTime;
  const f = span > 1e-6 ? Math.max(0, Math.min(1, (targetTime - a.alignedTime) / span)) : 0;

  return {
    alignedTime: targetTime,
    timeSeconds: lerp(safeNum(a.timeSeconds), safeNum(b.timeSeconds), f),
    pressure: lerp(safeNum(a.pressure), safeNum(b.pressure), f),
    flow: lerp(safeNum(a.flow), safeNum(b.flow), f),
    weightFlow: lerp(safeNum(a.weightFlow), safeNum(b.weightFlow), f),
    weight: lerp(safeNum(a.weight), safeNum(b.weight), f),
    groupTemperature: lerp(safeNum(a.groupTemperature), safeNum(b.groupTemperature), f),
    puckResistance: lerp(safeNum(a.puckResistance), safeNum(b.puckResistance), f),
  };
}

/**
 * Selects the best benchmark Golden Shot for a bean + profile pair.
 * Priority: (beanId + profileTitle) -> (beanName + profileTitle) -> (profileTitle).
 * Within each tier, newest timestamp wins.
 */
export function findGoldenShot(
  shots: ShotRecord[],
  criteria: { beanId?: string; beanName?: string; profileTitle?: string }
): ShotRecord | null {
  if (!Array.isArray(shots) || shots.length === 0) return null;
  const profNorm = (criteria.profileTitle || "").trim().toLowerCase();
  const beanIdNorm = (criteria.beanId || "").trim();
  const beanNameNorm = (criteria.beanName || "").trim().toLowerCase();

  const golden = shots
    .filter((s) => s.isGoldenShot === true && Array.isArray(s.telemetry) && s.telemetry.length >= 2)
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  if (golden.length === 0) return null;

  if (beanIdNorm && profNorm) {
    const match = golden.find(
      (s) =>
        s.beanId === beanIdNorm &&
        (s.profileTitle || "").trim().toLowerCase() === profNorm
    );
    if (match) return match;
  }

  if (beanNameNorm && profNorm) {
    const match = golden.find(
      (s) =>
        (s.beanName || "").trim().toLowerCase() === beanNameNorm &&
        (s.profileTitle || "").trim().toLowerCase() === profNorm
    );
    if (match) return match;
  }

  if (profNorm) {
    const match = golden.find((s) => (s.profileTitle || "").trim().toLowerCase() === profNorm);
    if (match) return match;
  }

  return null;
}

function exitTypeUnit(type: string): string {
  switch (type) {
    case "pressure":
      return "bar";
    case "flow":
      return "ml/s";
    case "weight":
      return "g";
    case "temperature":
      return "°C";
    default:
      return "";
  }
}

function readMetricForExit(pt: TelemetryPoint, type: string): number | null {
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

/**
 * Infers why each profile step ended in a recorded shot (exit condition met,
 * step timer reached, target weight/volume hit, or end of shot).
 */
export function inferStepExitReasons(
  telemetry: TelemetryPoint[],
  profileSteps?: ProfileStep[]
): StepExitSummary[] {
  if (!Array.isArray(telemetry) || telemetry.length === 0) return [];

  const activePoints = telemetry.filter((pt) => pt.phase !== "idle");
  if (activePoints.length === 0) return [];

  interface Span {
    frameIndex: number;
    name: string;
    points: TelemetryPoint[];
  }

  const spans: Span[] = [];
  for (const pt of activePoints) {
    const frameIndex =
      typeof pt.profileFrame === "number" && Number.isFinite(pt.profileFrame)
        ? pt.profileFrame
        : 0;
    const stepDef = Array.isArray(profileSteps) ? profileSteps[frameIndex] : undefined;
    const name =
      (stepDef?.name && stepDef.name.trim()) ||
      (pt.stepName && pt.stepName.trim()) ||
      `Step ${frameIndex + 1}`;

    const last = spans[spans.length - 1];
    if (!last || last.frameIndex !== frameIndex) {
      spans.push({ frameIndex, name, points: [pt] });
    } else {
      last.points.push(pt);
    }
  }

  return spans.map((span, idx) => {
    const firstPt = span.points[0];
    const lastPt = span.points[span.points.length - 1];
    const startTime = safeNum(firstPt.timeSeconds);
    const endTime = safeNum(lastPt.timeSeconds);
    const durationSeconds = Math.max(0, Math.round((endTime - startTime) * 10) / 10);
    const stepDef = Array.isArray(profileSteps) ? profileSteps[span.frameIndex] : undefined;
    const isFinal = idx === spans.length - 1;

    if (stepDef?.exit) {
      const targetVal = Number(stepDef.exit.value);
      const metric = readMetricForExit(lastPt, stepDef.exit.type);
      const sym = stepDef.exit.condition === "over" ? ">" : "<";
      const unit = exitTypeUnit(stepDef.exit.type);
      const condTriggered =
        Number.isFinite(targetVal) &&
        metric !== null &&
        (stepDef.exit.condition === "over"
          ? metric >= targetVal - 0.15
          : metric <= targetVal + 0.15);

      if (condTriggered && !isFinal) {
        const shortType =
          stepDef.exit.type === "pressure"
            ? "P"
            : stepDef.exit.type === "flow"
            ? "F"
            : stepDef.exit.type === "weight"
            ? "W"
            : "T";
        return {
          frameIndex: span.frameIndex,
          name: span.name,
          startTime,
          endTime,
          durationSeconds,
          exitKind: "exit_condition",
          exitReason: `Exit: ${shortType} ${sym} ${targetVal}${unit ? ` ${unit}` : ""}`,
        };
      }
    }

    const stepWeightTarget = Number(stepDef?.weight);
    if (
      Number.isFinite(stepWeightTarget) &&
      stepWeightTarget > 0 &&
      safeNum(lastPt.weight) >= stepWeightTarget - 0.8
    ) {
      return {
        frameIndex: span.frameIndex,
        name: span.name,
        startTime,
        endTime,
        durationSeconds,
        exitKind: "weight",
        exitReason: `Weight ${stepWeightTarget.toFixed(0)}g`,
      };
    }

    const stepVolTarget = Number(stepDef?.volume);
    if (Number.isFinite(stepVolTarget) && stepVolTarget > 0) {
      let vol = 0;
      for (let i = 1; i < span.points.length; i++) {
        const dt = Math.max(0, Math.min(2, safeNum(span.points[i].timeSeconds) - safeNum(span.points[i - 1].timeSeconds)));
        vol += safeNum(span.points[i].flow) * dt;
      }
      if (vol >= stepVolTarget * 0.92) {
        return {
          frameIndex: span.frameIndex,
          name: span.name,
          startTime,
          endTime,
          durationSeconds,
          exitKind: "volume",
          exitReason: `Vol ${stepVolTarget.toFixed(0)}ml`,
        };
      }
    }

    const stepSecondsTarget = Number(stepDef?.seconds);
    if (
      Number.isFinite(stepSecondsTarget) &&
      stepSecondsTarget > 0 &&
      durationSeconds >= stepSecondsTarget - 0.8
    ) {
      return {
        frameIndex: span.frameIndex,
        name: span.name,
        startTime,
        endTime,
        durationSeconds,
        exitKind: "time",
        exitReason: `Timer ${stepSecondsTarget.toFixed(0)}s`,
      };
    }

    if (isFinal) {
      return {
        frameIndex: span.frameIndex,
        name: span.name,
        startTime,
        endTime,
        durationSeconds,
        exitKind: "end",
        exitReason: `Stopped · ${durationSeconds.toFixed(1)}s`,
      };
    }

    return {
      frameIndex: span.frameIndex,
      name: span.name,
      startTime,
      endTime,
      durationSeconds,
      exitKind: "time",
      exitReason: `${durationSeconds.toFixed(1)}s`,
    };
  });
}
