import type { TelemetryPoint } from "../services/telemetrySimulator.ts";

import { scheduleSettingsBundleSync } from "../services/settingsPersistence.ts";

export interface GraphSeriesVisibility {
  pressure: boolean;
  waterFlow: boolean;
  weightFlow: boolean;
  weight: boolean;
  dRdt: boolean;
  channelFlags: boolean;
}

export type ChannelSensitivity = "sensitive" | "moderate" | "low";

export interface DerivativePoint {
  timeSeconds: number;
  /** Scale-free log-resistance rate d(ln R)/dt in 1/s */
  dRdt: number;
  /** Net ln(R_now) - ln(R_windowStart) over the regression window */
  netLnDrop?: number;
  /** True only when every sample in the causal regression window had valid resistance */
  valid?: boolean;
  /** OLS slope of water flow (ml/s^2) over the regression window */
  flowAcc: number;
  /** OLS slope of pressure (bar/s) over the regression window */
  pressureDrop: number;
}

export interface ChannelingEvent {
  timeSeconds: number;
  pressure: number;
  flow: number;
  resistance: number;
  /** Scale-free log-resistance rate d(ln R)/dt in 1/s at confirmation */
  dRdt: number;
  /** OLS flow slope (ml/s^2) */
  flowAcc: number;
  /** OLS pressure slope (bar/s) */
  pressureDrop?: number;
  /** Dominant hydraulic control signature during the drop */
  mode?: "pressure" | "flow" | "mixed";
  severity: "minor" | "moderate" | "severe";
}

export const MIN_RESISTANCE_FLOW = 0.4;
export const MIN_RESISTANCE_PRESSURE = 0.5;
const OLS_WINDOW_SECONDS = 1.0;
const OLS_WINDOW_MAX_SPAN = 1.12;
const OLS_MIN_SPAN_SECONDS = 0.5;

const CHANNEL_THRESHOLDS: Record<
  ChannelSensitivity,
  { dLnRdt: number; netLnDrop: number }
> = {
  sensitive: { dLnRdt: -0.22, netLnDrop: -0.11 },
  moderate: { dLnRdt: -0.32, netLnDrop: -0.16 },
  low: { dLnRdt: -0.48, netLnDrop: -0.24 },
};

export const GRAPH_VISIBILITY_STORAGE_KEY = "pantarhei_graph_visibility";
export const CHANNEL_SENSITIVITY_STORAGE_KEY = "pantarhei_channel_sensitivity";

export const DEFAULT_GRAPH_VISIBILITY: GraphSeriesVisibility = {
  pressure: true,
  waterFlow: true,
  weightFlow: true,
  weight: true,
  dRdt: true,
  channelFlags: true,
};

const SERIES_PARAM_MAP: Array<[keyof GraphSeriesVisibility, string]> = [
  ["pressure", "p"],
  ["waterFlow", "f"],
  ["weightFlow", "wf"],
  ["weight", "w"],
  ["dRdt", "dr"],
  ["channelFlags", "ch"],
];

export function loadGraphVisibility(): GraphSeriesVisibility {
  try {
    if (typeof window === "undefined" || typeof localStorage === "undefined") {
      return { ...DEFAULT_GRAPH_VISIBILITY };
    }
    const raw = localStorage.getItem(GRAPH_VISIBILITY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GRAPH_VISIBILITY };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return { ...DEFAULT_GRAPH_VISIBILITY };
    }
    return {
      pressure: typeof parsed.pressure === "boolean" ? parsed.pressure : true,
      waterFlow: typeof parsed.waterFlow === "boolean" ? parsed.waterFlow : true,
      weightFlow: typeof parsed.weightFlow === "boolean" ? parsed.weightFlow : true,
      weight: typeof parsed.weight === "boolean" ? parsed.weight : true,
      dRdt: typeof parsed.dRdt === "boolean" ? parsed.dRdt : true,
      channelFlags: typeof parsed.channelFlags === "boolean" ? parsed.channelFlags : true,
    };
  } catch {
    return { ...DEFAULT_GRAPH_VISIBILITY };
  }
}

export function saveGraphVisibility(visibility: GraphSeriesVisibility): void {
  try {
    if (typeof window !== "undefined" && typeof localStorage !== "undefined") {
      localStorage.setItem(GRAPH_VISIBILITY_STORAGE_KEY, JSON.stringify(visibility));
      scheduleSettingsBundleSync();
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadChannelSensitivity(): ChannelSensitivity {
  try {
    if (typeof window === "undefined" || typeof localStorage === "undefined") {
      return "moderate";
    }
    const raw = localStorage.getItem(CHANNEL_SENSITIVITY_STORAGE_KEY);
    return parseChannelSensitivityParam(raw);
  } catch {
    return "moderate";
  }
}

export function saveChannelSensitivity(sensitivity: ChannelSensitivity): void {
  try {
    if (typeof window !== "undefined" && typeof localStorage !== "undefined") {
      localStorage.setItem(CHANNEL_SENSITIVITY_STORAGE_KEY, sensitivity);
      scheduleSettingsBundleSync();
    }
  } catch {
    // Ignore storage errors
  }
}

export function encodeGraphVisibilityParam(visibility: GraphSeriesVisibility): string {
  const codes = SERIES_PARAM_MAP.filter(([key]) => Boolean(visibility[key])).map(([, code]) => code);
  return codes.length > 0 ? codes.join(",") : "none";
}

export function parseGraphVisibilityParam(raw: string | null | undefined): GraphSeriesVisibility {
  if (raw == null || String(raw).trim() === "") {
    return { ...DEFAULT_GRAPH_VISIBILITY };
  }
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === "none") {
    return {
      pressure: false,
      waterFlow: false,
      weightFlow: false,
      weight: false,
      dRdt: false,
      channelFlags: false,
    };
  }
  const tokens = new Set(
    normalized
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
  return {
    pressure: tokens.has("p"),
    waterFlow: tokens.has("f"),
    weightFlow: tokens.has("wf"),
    weight: tokens.has("w"),
    dRdt: tokens.has("dr"),
    channelFlags: tokens.has("ch"),
  };
}

export function parseChannelSensitivityParam(raw: string | null | undefined): ChannelSensitivity {
  const normalized = String(raw || "").trim().toLowerCase();
  if (normalized === "sensitive" || normalized === "high") return "sensitive";
  if (normalized === "low") return "low";
  return "moderate";
}

/**
 * Computes puck resistance R = P / F^2 with a low-flow spike guard (flow >= 0.2 mL/s).
 * Returns 0 when undefined for display / legacy serialization compatibility.
 */
export function computePuckResistance(pressure: number, flow: number): number {
  if (!Number.isFinite(pressure) || !Number.isFinite(flow)) return 0;
  return flow >= 0.2 && pressure > 0 ? Math.round((pressure / (flow * flow)) * 100) / 100 : 0;
}

/**
 * Sentinel-free puck resistance R = P / F^2 for numerical analysis.
 * Returns null when pressure or flow are below reliable hydraulic thresholds
 * so undefined points can never leak into derivatives or logs as 0.
 */
export function computeValidPuckResistance(pressure: number, flow: number): number | null {
  if (!Number.isFinite(pressure) || !Number.isFinite(flow)) return null;
  if (flow < MIN_RESISTANCE_FLOW || pressure < MIN_RESISTANCE_PRESSURE) return null;
  return pressure / (flow * flow);
}

function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function isProfileTransition(prev: TelemetryPoint, cur: TelemetryPoint): boolean {
  const frameChanged =
    prev.profileFrame !== undefined &&
    cur.profileFrame !== undefined &&
    cur.profileFrame !== prev.profileFrame;
  const prevStep = typeof prev.stepName === "string" ? prev.stepName.trim() : "";
  const curStep = typeof cur.stepName === "string" ? cur.stepName.trim() : "";
  const stepChanged = prevStep.length > 0 && curStep.length > 0 && curStep !== prevStep;

  const pgPrev = Number.isFinite(prev.targetPressure) ? prev.targetPressure : -1;
  const pgCur = Number.isFinite(cur.targetPressure) ? cur.targetPressure : -1;
  const pgChanged =
    (pgCur <= 0) !== (pgPrev <= 0) ||
    (pgCur > 0 && pgPrev > 0 && Math.abs(pgCur - pgPrev) > 0.6);

  const fgPrev = Number.isFinite(prev.targetFlow) ? prev.targetFlow : -1;
  const fgCur = Number.isFinite(cur.targetFlow) ? cur.targetFlow : -1;
  const fgChanged =
    (fgCur <= 0) !== (fgPrev <= 0) ||
    (fgCur > 0 && fgPrev > 0 && Math.abs(fgCur - fgPrev) > 0.6);

  return frameChanged || stepChanged || pgChanged || fgChanged;
}

/**
 * Scale-free log-derivative of puck resistance d(ln R)/dt (in 1/s) computed via
 * a causal ~1.0s OLS linear regression directly from pressure and flow.
 * Strictly requires every sample in the regression window to have valid resistance
 * so bloom pauses or low-flow frames can never produce sentinel spikes.
 */
export function computeDRdtSeries(history: TelemetryPoint[]): DerivativePoint[] {
  if (!Array.isArray(history) || history.length < 2) return [];
  const n = history.length;
  const lnR: Array<number | null> = new Array(n);

  for (let i = 0; i < n; i++) {
    const pt = history[i];
    const r = computeValidPuckResistance(pt.pressure, pt.flow);
    lnR[i] = r !== null ? Math.log(r) : null;
  }

  const result: DerivativePoint[] = [];

  for (let i = 0; i < n; i++) {
    const pt = history[i];
    const tCur = pt.timeSeconds;

    if (!Number.isFinite(tCur) || tCur < 2.0 || lnR[i] === null) {
      result.push({
        timeSeconds: tCur,
        dRdt: 0,
        netLnDrop: 0,
        valid: false,
        flowAcc: 0,
        pressureDrop: 0,
      });
      continue;
    }

    const ts: number[] = [];
    const ys: number[] = [];
    const fs: number[] = [];
    const ps: number[] = [];
    let windowValid = true;

    for (let j = i; j >= 0; j--) {
      const dt = tCur - history[j].timeSeconds;
      if (dt > OLS_WINDOW_MAX_SPAN) break;
      const yVal = lnR[j];
      if (yVal === null || !Number.isFinite(history[j].timeSeconds)) {
        windowValid = false;
        break;
      }
      ts.push(history[j].timeSeconds);
      ys.push(yVal);
      fs.push(history[j].flow);
      ps.push(history[j].pressure);
    }

    if (windowValid && ts.length >= 2 && ts[0] - ts[ts.length - 1] >= OLS_MIN_SPAN_SECONDS) {
      const k = ts.length;
      let tSum = 0;
      let ySum = 0;
      let fSum = 0;
      let pSum = 0;
      for (let m = 0; m < k; m++) {
        tSum += ts[m];
        ySum += ys[m];
        fSum += fs[m];
        pSum += ps[m];
      }
      const tMean = tSum / k;
      const yMean = ySum / k;
      const fMean = fSum / k;
      const pMean = pSum / k;

      let den = 0;
      let numY = 0;
      let numF = 0;
      let numP = 0;
      for (let m = 0; m < k; m++) {
        const dx = ts[m] - tMean;
        den += dx * dx;
        numY += dx * (ys[m] - yMean);
        numF += dx * (fs[m] - fMean);
        numP += dx * (ps[m] - pMean);
      }

      if (den > 1e-6) {
        result.push({
          timeSeconds: tCur,
          dRdt: round3(numY / den),
          netLnDrop: round3(ys[0] - ys[k - 1]),
          valid: true,
          flowAcc: round3(numF / den),
          pressureDrop: round3(numP / den),
        });
        continue;
      }
    }

    result.push({
      timeSeconds: tCur,
      dRdt: 0,
      netLnDrop: 0,
      valid: false,
      flowAcc: 0,
      pressureDrop: 0,
    });
  }

  return result;
}

interface DetectInternalOptions {
  initialLastLowFlowTime?: number;
  extraTransitionTimes?: number[];
  initialLastEventTime?: number;
  onConfirmAtIndex?: (confirmIndex: number, event: ChannelingEvent) => void;
}

function classifyChannelSeverity(
  dLnRdt: number,
  flowAcc: number,
  pressureDrop: number
): ChannelingEvent["severity"] {
  if (dLnRdt <= -0.6 || (dLnRdt <= -0.48 && (flowAcc >= 0.6 || pressureDrop <= -0.6))) {
    return "severe";
  }
  if (dLnRdt <= -0.35) {
    return "moderate";
  }
  return "minor";
}

function detectChannelingEventsInternal(
  history: TelemetryPoint[],
  dRdtSeries: DerivativePoint[],
  sensitivity: ChannelSensitivity,
  options?: DetectInternalOptions
): ChannelingEvent[] {
  const n = history.length;
  if (!Array.isArray(history) || n < 5 || dRdtSeries.length === 0) return [];

  const thresholds = CHANNEL_THRESHOLDS[sensitivity];
  const transitionTimes: number[] = options?.extraTransitionTimes
    ? [...options.extraTransitionTimes]
    : [];

  for (let i = 1; i < n; i++) {
    if (isProfileTransition(history[i - 1], history[i])) {
      transitionTimes.push(history[i].timeSeconds);
    }
  }

  const events: ChannelingEvent[] = [];
  let lastLowFlowTime = options?.initialLastLowFlowTime ?? -99;
  let lastEventTime = options?.initialLastEventTime ?? -10;
  let streakCount = 0;
  let streakStartIdx = -1;

  const resetStreak = () => {
    streakCount = 0;
    streakStartIdx = -1;
  };

  for (let i = 0; i < n; i++) {
    const pt = history[i];
    const dPoint = dRdtSeries[i];
    const t = pt.timeSeconds;

    if (
      pt.flow < 0.45 ||
      pt.pressure < 0.5 ||
      pt.phase === "preinfusion" ||
      pt.phase === "soak"
    ) {
      if (pt.flow < 0.45 || pt.pressure < 0.5 || pt.phase === "soak") {
        lastLowFlowTime = t;
      }
      resetStreak();
      continue;
    }

    if (
      !dPoint ||
      dPoint.valid === false ||
      t < 3.2 ||
      pt.flow < 0.6 ||
      pt.pressure < 0.8
    ) {
      resetStreak();
      continue;
    }

    // Post-bloom / post-soak settle guard (2.2s)
    if (t - lastLowFlowTime < 2.2) {
      resetStreak();
      continue;
    }

    // Profile step-transition settle guard (1.6s)
    if (transitionTimes.some((tt) => t - tt >= 0 && t - tt <= 1.6)) {
      resetStreak();
      continue;
    }

    // Reject active pressure ramp-up
    if (dPoint.pressureDrop > 0.35) {
      resetStreak();
      continue;
    }

    // Reject intentional target-pressure decline ramps when flow is not accelerating
    if (Number.isFinite(pt.targetPressure) && pt.targetPressure > 0) {
      let j = i;
      while (j > 0 && t - history[j].timeSeconds < 0.8) {
        j--;
      }
      const prevTargetP = history[j].targetPressure;
      const dtGoal = t - history[j].timeSeconds;
      if (
        j < i &&
        Number.isFinite(prevTargetP) &&
        prevTargetP > 0 &&
        dtGoal > 0.2 &&
        (pt.targetPressure - prevTargetP) / dtGoal < -0.4 &&
        dPoint.flowAcc < 0.05
      ) {
        resetStreak();
        continue;
      }
    }

    // Post-compression overshoot guard: ignore relaxation right after steep positive R spike
    const priorSlopes: number[] = [];
    for (let j = i - 1; j >= 0; j--) {
      const dtBack = t - history[j].timeSeconds;
      if (dtBack > 3.8) break;
      const prevD = dRdtSeries[j];
      if (dtBack >= OLS_WINDOW_SECONDS && prevD && prevD.valid !== false) {
        priorSlopes.push(prevD.dRdt);
      }
    }
    if (priorSlopes.length >= 2 && medianOf(priorSlopes) > 0.3) {
      resetStreak();
      continue;
    }

    // Mode-agnostic hydraulic corroboration (works in both pressure- and flow-controlled frames)
    const hasFlowSurge = dPoint.flowAcc >= 0.08;
    const hasPressureCollapse = dPoint.pressureDrop <= -0.12;
    const netDrop = dPoint.netLnDrop !== undefined ? dPoint.netLnDrop : dPoint.dRdt;

    if (
      dPoint.dRdt <= thresholds.dLnRdt &&
      netDrop <= thresholds.netLnDrop &&
      (hasFlowSurge || hasPressureCollapse)
    ) {
      if (streakCount === 0) {
        streakStartIdx = i;
      }
      streakCount++;

      const onset = history[streakStartIdx];
      const sustainedSeconds = t - onset.timeSeconds;
      if (streakCount >= 2 && sustainedSeconds >= 0.18 && onset.timeSeconds - lastEventTime >= 2.0) {
        lastEventTime = onset.timeSeconds;
        const mode: ChannelingEvent["mode"] =
          hasFlowSurge && hasPressureCollapse
            ? "mixed"
            : hasPressureCollapse
            ? "flow"
            : "pressure";

        const event: ChannelingEvent = {
          timeSeconds: onset.timeSeconds,
          pressure: onset.pressure,
          flow: onset.flow,
          resistance: onset.puckResistance,
          dRdt: dPoint.dRdt,
          flowAcc: dPoint.flowAcc,
          pressureDrop: dPoint.pressureDrop,
          mode,
          severity: classifyChannelSeverity(dPoint.dRdt, dPoint.flowAcc, dPoint.pressureDrop),
        };
        events.push(event);
        options?.onConfirmAtIndex?.(i, event);
      }
    } else {
      resetStreak();
    }
  }

  return events;
}

/**
 * Automated channeling suspects detection using scale-free d(ln R)/dt thresholds,
 * mode-agnostic hydraulic corroboration, step-transition/bloom/overshoot guards,
 * and multi-frame persistence anchored to event onset.
 */
export function detectChannelingEvents(
  history: TelemetryPoint[],
  dRdtSeries: DerivativePoint[],
  sensitivity: ChannelSensitivity = "moderate"
): ChannelingEvent[] {
  return detectChannelingEventsInternal(history, dRdtSeries, sensitivity);
}

/**
 * Stateful causal live detector sharing the exact same OLS regression and guard logic
 * as post-hoc `detectChannelingEvents` while keeping O(1) bounded memory.
 */
export class LiveChannelingTracker {
  private buffer: TelemetryPoint[] = [];
  private prevPoint: TelemetryPoint | null = null;
  private prunedLastLowFlowTime = -99;
  private recentTransitionTimes: number[] = [];
  private lastConfirmedEventTime = -10;
  private readonly maxWindowSeconds = 6.5;
  private readonly maxPoints = 200;

  public reset(): void {
    this.buffer = [];
    this.prevPoint = null;
    this.prunedLastLowFlowTime = -99;
    this.recentTransitionTimes = [];
    this.lastConfirmedEventTime = -10;
  }

  public push(
    point: TelemetryPoint,
    sensitivity: ChannelSensitivity = "moderate"
  ): { dRdt: number; channelDetected: boolean; event?: ChannelingEvent } {
    if (this.prevPoint && point.timeSeconds < this.prevPoint.timeSeconds - 1.0) {
      this.reset();
    }

    if (this.prevPoint && isProfileTransition(this.prevPoint, point)) {
      this.recentTransitionTimes.push(point.timeSeconds);
    }
    this.prevPoint = point;

    this.buffer.push(point);

    while (
      this.buffer.length > this.maxPoints ||
      (this.buffer.length > 2 && point.timeSeconds - this.buffer[0].timeSeconds > this.maxWindowSeconds)
    ) {
      const removed = this.buffer.shift();
      if (
        removed &&
        (removed.flow < 0.45 || removed.pressure < 0.5 || removed.phase === "soak")
      ) {
        this.prunedLastLowFlowTime = Math.max(this.prunedLastLowFlowTime, removed.timeSeconds);
      }
    }

    this.recentTransitionTimes = this.recentTransitionTimes.filter(
      (tt) => point.timeSeconds - tt <= 2.5
    );

    const dSeries = computeDRdtSeries(this.buffer);
    const latest = dSeries.length > 0 ? dSeries[dSeries.length - 1] : null;
    const lastIdx = this.buffer.length - 1;
    let confirmedEvent: ChannelingEvent | undefined;

    detectChannelingEventsInternal(this.buffer, dSeries, sensitivity, {
      initialLastLowFlowTime: this.prunedLastLowFlowTime,
      extraTransitionTimes: this.recentTransitionTimes,
      initialLastEventTime: this.lastConfirmedEventTime,
      onConfirmAtIndex: (confirmIdx, event) => {
        if (confirmIdx === lastIdx) {
          confirmedEvent = event;
          this.lastConfirmedEventTime = event.timeSeconds;
        }
      },
    });

    return {
      dRdt: latest && latest.valid ? latest.dRdt : 0,
      channelDetected: Boolean(confirmedEvent),
      event: confirmedEvent,
    };
  }
}
