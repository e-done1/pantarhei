/**
 * PantaRhei Expected Profile Target Curve Builder
 *
 * Computes expected dotted pressure and flow curves from DE1 ProfileSteps
 * (matching Streamline's fast step / smooth linear ramp semantics + limiters),
 * anchored live when steps advance early, plus contiguous segment helpers for live points.
 */

import type { TelemetryPoint } from "../services/telemetrySimulator.ts";
import type { ProfileStep } from "../types/profile.ts";

export interface TargetCurvePoint {
  t: number;
  v: number;
}

export interface ExpectedProfileCurve {
  pressureSegments: TargetCurvePoint[][];
  flowSegments: TargetCurvePoint[][];
  totalDuration: number;
}

function appendSegmentPoint(
  segments: TargetCurvePoint[][],
  activeIdx: number,
  point: TargetCurvePoint
): number {
  if (activeIdx < 0) {
    segments.push([point]);
    return segments.length - 1;
  }
  segments[activeIdx].push(point);
  return activeIdx;
}

/**
 * Projects expected pressure & flow segments from DE1 `ProfileStep[]`.
 * When `activeStepIndex` & `activeStepStartTime` are passed during a live pull,
 * step N anchors to its real entry timestamp and steps N..end project forward.
 */
export function buildExpectedProfileCurve(
  steps?: ProfileStep[] | null,
  opts?: {
    activeStepIndex?: number;
    activeStepStartTime?: number;
    minTime?: number;
    maxDurationSeconds?: number;
  }
): ExpectedProfileCurve {
  const pressureSegments: TargetCurvePoint[][] = [];
  const flowSegments: TargetCurvePoint[][] = [];

  if (!Array.isArray(steps) || steps.length === 0) {
    return { pressureSegments, flowSegments, totalDuration: 0 };
  }

  const startIdx =
    typeof opts?.activeStepIndex === "number" &&
    Number.isInteger(opts.activeStepIndex) &&
    opts.activeStepIndex >= 0 &&
    opts.activeStepIndex < steps.length
      ? opts.activeStepIndex
      : 0;

  let tCursor =
    typeof opts?.activeStepStartTime === "number" && Number.isFinite(opts.activeStepStartTime)
      ? Math.max(0, opts.activeStepStartTime)
      : 0;

  // Estimate running baseline before startIdx so smooth transitions into activeStep have a start value
  let prevPressure = 0;
  let prevFlow = 0;
  for (let i = 0; i < startIdx; i++) {
    const s = steps[i];
    const limVal = s.limiter ? parseFloat(String(s.limiter.value)) : 0;
    if (s.pump === "flow") {
      const f = parseFloat(String(s.flow));
      if (Number.isFinite(f)) prevFlow = f;
      if (Number.isFinite(limVal) && limVal > 0) prevPressure = limVal;
    } else {
      const p = parseFloat(String(s.pressure));
      if (Number.isFinite(p)) prevPressure = p;
      if (Number.isFinite(limVal) && limVal > 0) prevFlow = limVal;
    }
  }

  let activePIdx = -1;
  let activeFIdx = -1;
  const maxDurCap = opts?.maxDurationSeconds ?? 180;

  for (let i = startIdx; i < steps.length; i++) {
    const s = steps[i];
    const dur = parseFloat(String(s.seconds));
    const stepDur = Number.isFinite(dur) && dur > 0 ? Math.min(dur, maxDurCap) : 0;
    if (stepDur <= 0) continue;

    const t0 = tCursor;
    const t1 = t0 + stepDur;
    const limVal = s.limiter ? parseFloat(String(s.limiter.value)) : 0;
    const hasLimiter = Number.isFinite(limVal) && limVal > 0;
    const isSmooth = s.transition === "smooth";

    if (s.pump === "flow") {
      const rawF = parseFloat(String(s.flow));
      const targetF = Number.isFinite(rawF) && rawF >= 0 ? rawF : prevFlow;
      const f0 = isSmooth ? prevFlow : targetF;
      activeFIdx = appendSegmentPoint(flowSegments, activeFIdx, { t: t0, v: f0 });
      activeFIdx = appendSegmentPoint(flowSegments, activeFIdx, { t: t1, v: targetF });
      prevFlow = targetF;

      if (hasLimiter) {
        activePIdx = appendSegmentPoint(pressureSegments, activePIdx, { t: t0, v: limVal });
        activePIdx = appendSegmentPoint(pressureSegments, activePIdx, { t: t1, v: limVal });
        prevPressure = limVal;
      } else {
        activePIdx = -1;
      }
    } else {
      const rawP = parseFloat(String(s.pressure));
      const targetP = Number.isFinite(rawP) && rawP >= 0 ? rawP : prevPressure;
      const p0 = isSmooth ? prevPressure : targetP;
      activePIdx = appendSegmentPoint(pressureSegments, activePIdx, { t: t0, v: p0 });
      activePIdx = appendSegmentPoint(pressureSegments, activePIdx, { t: t1, v: targetP });
      prevPressure = targetP;

      if (hasLimiter) {
        activeFIdx = appendSegmentPoint(flowSegments, activeFIdx, { t: t0, v: limVal });
        activeFIdx = appendSegmentPoint(flowSegments, activeFIdx, { t: t1, v: limVal });
        prevFlow = limVal;
      } else {
        activeFIdx = -1;
      }
    }

    tCursor = t1;
  }

  const clipFrom = typeof opts?.minTime === "number" && Number.isFinite(opts.minTime) ? opts.minTime : null;
  if (clipFrom === null) {
    return { pressureSegments, flowSegments, totalDuration: tCursor };
  }

  const clipSegments = (segs: TargetCurvePoint[][]): TargetCurvePoint[][] => {
    const out: TargetCurvePoint[][] = [];
    for (const seg of segs) {
      if (seg.length < 2) continue;
      const clipped: TargetCurvePoint[] = [];
      for (let i = 0; i < seg.length; i++) {
        const cur = seg[i];
        if (cur.t >= clipFrom) {
          if (clipped.length === 0 && i > 0 && seg[i - 1].t < clipFrom) {
            const prev = seg[i - 1];
            const span = Math.max(0.0001, cur.t - prev.t);
            const alpha = (clipFrom - prev.t) / span;
            clipped.push({ t: clipFrom, v: prev.v + alpha * (cur.v - prev.v) });
          }
          clipped.push(cur);
        }
      }
      if (clipped.length >= 2) out.push(clipped);
    }
    return out;
  };

  return {
    pressureSegments: clipSegments(pressureSegments),
    flowSegments: clipSegments(flowSegments),
    totalDuration: tCursor,
  };
}

/**
 * Splits elapsed telemetry points into contiguous segments where `targetPressure` or `targetFlow` > 0
 * so inactive target series never draw flat lines at y = 0.
 */
export function extractLiveTargetSegments(
  history: TelemetryPoint[],
  field: "targetPressure" | "targetFlow"
): TargetCurvePoint[][] {
  const segments: TargetCurvePoint[][] = [];
  let current: TargetCurvePoint[] = [];

  for (const pt of history) {
    const v = Number(pt?.[field]);
    const t = Number(pt?.timeSeconds);
    if (Number.isFinite(v) && v > 0.05 && Number.isFinite(t)) {
      current.push({ t, v });
    } else if (current.length > 0) {
      if (current.length >= 2) segments.push(current);
      current = [];
    }
  }
  if (current.length >= 2) {
    segments.push(current);
  }
  return segments;
}
