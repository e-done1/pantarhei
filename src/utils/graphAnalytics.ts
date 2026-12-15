import type { TelemetryPoint } from "../services/telemetrySimulator.ts";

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
  dRdt: number;
  flowAcc: number;
  pressureDrop: number;
}

export interface ChannelingEvent {
  timeSeconds: number;
  pressure: number;
  flow: number;
  resistance: number;
  dRdt: number;
  flowAcc: number;
  severity: "minor" | "moderate" | "severe";
}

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
 */
export function computePuckResistance(pressure: number, flow: number): number {
  if (!Number.isFinite(pressure) || !Number.isFinite(flow)) return 0;
  return flow >= 0.2 && pressure > 0 ? Math.round((pressure / (flow * flow)) * 100) / 100 : 0;
}

/**
 * First-order derivative of puck resistance (dR/dt) smoothed with a backward time-based causal window (~0.3s).
 */
export function computeDRdtSeries(history: TelemetryPoint[]): DerivativePoint[] {
  if (!Array.isArray(history) || history.length < 3) return [];
  const N = history.length;
  const result: DerivativePoint[] = [];

  for (let i = 0; i < N; i++) {
    const pt = history[i];

    // Zero out pre-infusion wetting before flow establishes
    if (pt.timeSeconds < 2.0 || pt.flow < 0.2) {
      result.push({
        timeSeconds: pt.timeSeconds,
        dRdt: 0,
        flowAcc: 0,
        pressureDrop: 0,
      });
      continue;
    }

    // Time-based backward lookback (>= 0.25s) so 4Hz and 10Hz streams produce consistent rates
    let iPrev = -1;
    for (let j = i - 1; j >= 0; j--) {
      if (pt.timeSeconds - history[j].timeSeconds >= 0.25) {
        iPrev = j;
        break;
      }
    }

    if (iPrev >= 0 && history[iPrev].flow >= 0.2) {
      const dt = pt.timeSeconds - history[iPrev].timeSeconds;
      if (dt > 0.05) {
        const rPrev = history[iPrev].puckResistance;
        const rCurr = pt.puckResistance;
        const fPrev = history[iPrev].flow;
        const fCurr = pt.flow;
        const pPrev = history[iPrev].pressure;
        const pCurr = pt.pressure;

        const dRdt = (rCurr - rPrev) / dt;
        const flowAcc = (fCurr - fPrev) / dt;
        const pressureDrop = (pCurr - pPrev) / dt;

        result.push({
          timeSeconds: pt.timeSeconds,
          dRdt: Math.round(dRdt * 100) / 100,
          flowAcc: Math.round(flowAcc * 100) / 100,
          pressureDrop: Math.round(pressureDrop * 100) / 100,
        });
        continue;
      }
    }

    result.push({
      timeSeconds: pt.timeSeconds,
      dRdt: 0,
      flowAcc: 0,
      pressureDrop: 0,
    });
  }

  return result;
}

/**
 * Automated channeling suspects detection using non-numeric sensitivity profiles.
 */
export function detectChannelingEvents(
  history: TelemetryPoint[],
  dRdtSeries: DerivativePoint[],
  sensitivity: ChannelSensitivity = "moderate"
): ChannelingEvent[] {
  if (!Array.isArray(history) || history.length < 5 || dRdtSeries.length === 0) return [];

  const thresholds = {
    sensitive: { dRdt: -0.42, flowAcc: 0.12, pressureDrop: 0.05 },
    moderate: { dRdt: -0.65, flowAcc: 0.20, pressureDrop: 0.0 },
    low: { dRdt: -1.05, flowAcc: 0.40, pressureDrop: -0.10 },
  }[sensitivity];

  const events: ChannelingEvent[] = [];
  let lastEventTime = -10; // Debounce window to capture distinct start points

  for (let i = 2; i < history.length - 2; i++) {
    const pt = history[i];
    const dPoint = dRdtSeries[i];
    if (!dPoint) continue;

    if (pt.timeSeconds < 3.2) continue; // Past initial infusion wetting
    if (pt.flow < 0.8) continue; // Must have active extraction flow

    // Debounce window (1.8s) so only the starting point of the channel is flagged
    if (pt.timeSeconds - lastEventTime < 1.8) continue;

    const isDynamicChannel =
      dPoint.dRdt <= thresholds.dRdt &&
      dPoint.flowAcc >= thresholds.flowAcc &&
      dPoint.pressureDrop <= thresholds.pressureDrop;

    const isExplicitChannel = Boolean(pt.channelDetected);

    if (isDynamicChannel || isExplicitChannel) {
      lastEventTime = pt.timeSeconds;

      const severity: ChannelingEvent["severity"] =
        dPoint.dRdt <= -1.4 || dPoint.flowAcc >= 0.8
          ? "severe"
          : dPoint.dRdt <= -0.95 || dPoint.flowAcc >= 0.45
          ? "moderate"
          : "minor";

      events.push({
        timeSeconds: pt.timeSeconds,
        pressure: pt.pressure,
        flow: pt.flow,
        resistance: pt.puckResistance,
        dRdt: dPoint.dRdt,
        flowAcc: dPoint.flowAcc,
        severity,
      });
    }
  }

  return events;
}
