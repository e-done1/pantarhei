/**
 * DE1 Water Level Calibration, Tank CAD Conversion, and Stabilized Averaging
 *
 * Calibration & CAD lookup table match Decent's `de1app` (`vars.tcl`, `machine.tcl`,
 * `de1_comms.tcl`), compensating for the +5 mm offset between the capacitive level probe
 * and the physical tank uptake tube while Decaid emits raw `waterlevel / 256.0` mm.
 */

export const DE1_WATER_LEVEL_MM_CORRECTION = 5;
export const DE1_DEFAULT_REFILL_RAW_MM = 5;
export const WATER_REFILL_MIN_RAW_MM = 3;
export const WATER_REFILL_MAX_RAW_MM = 25;

export interface WaterRefillPreset {
  id: "de1app" | "balanced" | "conservative";
  label: string;
  rawMm: number;
}

export const WATER_REFILL_PRESETS: readonly WaterRefillPreset[] = [
  { id: "de1app", label: "de1app Default", rawMm: 5 },
  { id: "balanced", label: "Balanced", rawMm: 8 },
  { id: "conservative", label: "Conservative", rawMm: 15 },
];

export const WATER_REFILL_PREFS_STORAGE_KEY = "pantarhei_water_refill_prefs_v1";

export interface WaterRefillPrefs {
  refillRawMm?: number;
  warnSoonEnabled: boolean;
  warnSoonMarginMl: number;
}

export const DEFAULT_WATER_REFILL_PREFS: WaterRefillPrefs = {
  warnSoonEnabled: true,
  warnSoonMarginMl: 150,
};

export type WaterLevelSeverity = "plumbed" | "unknown" | "ok" | "soon" | "low";

export const DE1_WATER_TANK_MM_TO_ML: readonly number[] = [
  0, 16, 43, 70, 97, 124, 151, 179, 206, 233, 261, 288, 316, 343, 371, 398,
  426, 453, 481, 509, 537, 564, 592, 620, 648, 676, 704, 732, 760, 788, 816,
  844, 872, 900, 929, 957, 985, 1013, 1042, 1070, 1104, 1138, 1172, 1207, 1242,
  1277, 1312, 1347, 1382, 1417, 1453, 1488, 1523, 1559, 1594, 1630, 1665, 1701,
  1736, 1772, 1808, 1843, 1879, 1915, 1951, 1986, 2022, 2058,
];

export const DE1_WATER_TANK_MAX_ML = 2058;
export const DE1_WATER_TANK_MAX_MM = 67;

export const WATER_STABILIZER_TARGET_SAMPLES = 5;
export const WATER_STABILIZER_MIN_INTERVAL_MS = 500;
export const WATER_STABILIZER_MAX_WINDOW_MS = 5000;
export const WATER_STABILIZER_STEP_JUMP_MM = 10;

export type WaterDisplayUnit = "mm" | "percent" | "ml";
import { scheduleSettingsBundleSync } from "../services/settingsPersistence.ts";

export const WATER_DISPLAY_UNIT_STORAGE_KEY = "pantarhei_water_display_unit";

export function nextWaterDisplayUnit(unit: WaterDisplayUnit): WaterDisplayUnit {
  if (unit === "mm") return "percent";
  if (unit === "percent") return "ml";
  return "mm";
}

export function loadWaterDisplayUnit(): WaterDisplayUnit {
  if (typeof localStorage === "undefined") return "mm";
  try {
    const saved = localStorage.getItem(WATER_DISPLAY_UNIT_STORAGE_KEY);
    if (saved === "mm" || saved === "percent" || saved === "ml") {
      return saved;
    }
  } catch {}
  return "mm";
}

export function saveWaterDisplayUnit(unit: WaterDisplayUnit): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(WATER_DISPLAY_UNIT_STORAGE_KEY, unit);
    scheduleSettingsBundleSync();
  } catch {}
}

export function applyWaterLevelCorrection(rawMm: number): number {
  return Math.max(0, rawMm) + DE1_WATER_LEVEL_MM_CORRECTION;
}

export function waterMmToMl(correctedMm: number): number {
  const clamped = Math.max(0, Math.min(DE1_WATER_TANK_MAX_MM, correctedMm));
  const lo = Math.floor(clamped);
  const hi = Math.ceil(clamped);
  if (lo === hi) {
    return DE1_WATER_TANK_MM_TO_ML[lo];
  }
  const frac = clamped - lo;
  return (
    DE1_WATER_TANK_MM_TO_ML[lo] +
    (DE1_WATER_TANK_MM_TO_ML[hi] - DE1_WATER_TANK_MM_TO_ML[lo]) * frac
  );
}

export function waterMmToPercent(correctedMm: number): number {
  const pct = (waterMmToMl(correctedMm) / DE1_WATER_TANK_MAX_ML) * 100;
  return Math.max(0, Math.min(100, pct));
}

export function waterMlToMm(ml: number): number {
  const clamped = Math.max(0, Math.min(DE1_WATER_TANK_MAX_ML, ml));
  for (let i = 0; i < DE1_WATER_TANK_MM_TO_ML.length - 1; i += 1) {
    const loMl = DE1_WATER_TANK_MM_TO_ML[i];
    const hiMl = DE1_WATER_TANK_MM_TO_ML[i + 1];
    if (clamped <= hiMl) {
      const span = hiMl - loMl;
      if (span <= 0) return i;
      return i + (clamped - loMl) / span;
    }
  }
  return DE1_WATER_TANK_MAX_MM;
}

export function waterMlToPercent(ml: number): number {
  const pct = (Math.max(0, ml) / DE1_WATER_TANK_MAX_ML) * 100;
  return Math.max(0, Math.min(100, pct));
}

export function clampRefillRawMm(rawMm: number): number {
  if (!Number.isFinite(rawMm)) return DE1_DEFAULT_REFILL_RAW_MM;
  return Math.max(WATER_REFILL_MIN_RAW_MM, Math.min(WATER_REFILL_MAX_RAW_MM, Math.round(rawMm)));
}

export function correctedMmToRawMm(correctedMm: number): number {
  if (!Number.isFinite(correctedMm)) return 0;
  return Math.max(0, correctedMm - DE1_WATER_LEVEL_MM_CORRECTION);
}

export function normalizeWaterRefillPrefs(raw: unknown): WaterRefillPrefs {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_WATER_REFILL_PREFS };
  }
  const obj = raw as Record<string, unknown>;
  const refillRawMm =
    typeof obj.refillRawMm === "number" && Number.isFinite(obj.refillRawMm)
      ? clampRefillRawMm(obj.refillRawMm)
      : undefined;
  const warnSoonEnabled =
    typeof obj.warnSoonEnabled === "boolean"
      ? obj.warnSoonEnabled
      : DEFAULT_WATER_REFILL_PREFS.warnSoonEnabled;
  const marginRaw =
    typeof obj.warnSoonMarginMl === "number" && Number.isFinite(obj.warnSoonMarginMl)
      ? obj.warnSoonMarginMl
      : DEFAULT_WATER_REFILL_PREFS.warnSoonMarginMl;
  const warnSoonMarginMl = Math.max(50, Math.min(400, Math.round(marginRaw)));
  return {
    ...(refillRawMm !== undefined ? { refillRawMm } : {}),
    warnSoonEnabled,
    warnSoonMarginMl,
  };
}

export function loadWaterRefillPrefs(): WaterRefillPrefs {
  if (typeof localStorage === "undefined") return { ...DEFAULT_WATER_REFILL_PREFS };
  try {
    const raw = localStorage.getItem(WATER_REFILL_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WATER_REFILL_PREFS };
    return normalizeWaterRefillPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_WATER_REFILL_PREFS };
  }
}

export function saveWaterRefillPrefs(prefs: WaterRefillPrefs): WaterRefillPrefs {
  const normalized = normalizeWaterRefillPrefs(prefs);
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(WATER_REFILL_PREFS_STORAGE_KEY, JSON.stringify(normalized));
      scheduleSettingsBundleSync();
    } catch {}
  }
  return normalized;
}

export function isWaterLevelLow(params: {
  hasRefillKit?: boolean;
  waterLevelMm?: number;
  waterRefillLevelMm?: number;
  waterLevelMl?: number;
  isLiveConnected?: boolean;
  minWaterLevelMl?: number;
}): boolean {
  if (params.hasRefillKit) return false;
  if (typeof params.waterLevelMm === "number") {
    const thresholdMm =
      typeof params.waterRefillLevelMm === "number"
        ? params.waterRefillLevelMm
        : applyWaterLevelCorrection(DE1_DEFAULT_REFILL_RAW_MM);
    return params.waterLevelMm <= thresholdMm;
  }
  if (params.isLiveConnected) {
    return false;
  }
  return (params.waterLevelMl ?? 0) < (params.minWaterLevelMl ?? 250);
}

export function getWaterLevelSeverity(params: {
  hasRefillKit?: boolean;
  waterLevelMm?: number;
  waterRefillLevelMm?: number;
  waterLevelMl?: number;
  isLiveConnected?: boolean;
  minWaterLevelMl?: number;
  warnSoonEnabled?: boolean;
  warnSoonMarginMl?: number;
}): WaterLevelSeverity {
  if (params.hasRefillKit) return "plumbed";
  if (params.isLiveConnected && typeof params.waterLevelMm !== "number") return "unknown";
  if (isWaterLevelLow(params)) return "low";
  if (params.warnSoonEnabled !== false) {
    const marginMl =
      typeof params.warnSoonMarginMl === "number" && Number.isFinite(params.warnSoonMarginMl)
        ? Math.max(0, params.warnSoonMarginMl)
        : DEFAULT_WATER_REFILL_PREFS.warnSoonMarginMl;
    const currentMl =
      typeof params.waterLevelMm === "number"
        ? waterMmToMl(params.waterLevelMm)
        : (params.waterLevelMl ?? 0);
    const cutoffMl =
      typeof params.waterLevelMm === "number"
        ? waterMmToMl(
            typeof params.waterRefillLevelMm === "number"
              ? params.waterRefillLevelMm
              : applyWaterLevelCorrection(DE1_DEFAULT_REFILL_RAW_MM)
          )
        : (params.minWaterLevelMl ?? 250);
    if (currentMl <= cutoffMl + marginMl) {
      return "soon";
    }
  }
  return "ok";
}

export function formatWaterLevelLabel(params: {
  hasRefillKit?: boolean;
  waterLevelMm?: number;
  waterLevelMl?: number;
  isLiveConnected?: boolean;
  unit: WaterDisplayUnit;
}): string {
  if (params.hasRefillKit) return "Plumbed";
  if (typeof params.waterLevelMm === "number") {
    if (params.unit === "percent") {
      return `${Math.round(waterMmToPercent(params.waterLevelMm))}%`;
    }
    if (params.unit === "ml") {
      return `${Math.round(waterMmToMl(params.waterLevelMm))} ml`;
    }
    return `${Math.round(params.waterLevelMm)} mm`;
  }
  if (params.isLiveConnected) {
    return "--";
  }
  const ml = params.waterLevelMl ?? 0;
  if (params.unit === "percent") {
    return `${Math.round(waterMlToPercent(ml))}%`;
  }
  if (params.unit === "mm") {
    return `${Math.round(waterMlToMm(ml))} mm`;
  }
  return `${Math.round(ml)} ml`;
}

interface WaterBucket {
  sum: number;
  count: number;
  value: number;
  timestampMs: number;
}

interface PendingJump {
  direction: 1 | -1;
  value: number;
  timestampMs: number;
}

/**
 * Stabilizes noisy capacitive DE1 water-level frames using 5 spaced buckets over
 * a 2–5 s sliding window, outlier-trimmed normalization (drops min/max when >= 3 buckets),
 * and fast step-jump lock-on for genuine manual refills or drains.
 */
export class WaterLevelStabilizer {
  private buckets: WaterBucket[] = [];
  private pendingJump: PendingJump | null = null;

  public push(rawMm: number, timestampMs = Date.now()): number | null {
    if (!Number.isFinite(rawMm)) {
      return this.getSmoothedRawMm();
    }
    const val = Math.max(0, rawMm);
    const lastBeforePrune =
      this.buckets.length > 0 ? this.buckets[this.buckets.length - 1] : null;
    const effectiveTs =
      lastBeforePrune && timestampMs < lastBeforePrune.timestampMs
        ? lastBeforePrune.timestampMs
        : timestampMs;

    this.buckets = this.buckets.filter(
      (b) => effectiveTs - b.timestampMs <= WATER_STABILIZER_MAX_WINDOW_MS
    );

    if (this.buckets.length === 0) {
      this.buckets.push({ sum: val, count: 1, value: val, timestampMs: effectiveTs });
      this.pendingJump = null;
      return this.getSmoothedRawMm();
    }

    const last = this.buckets[this.buckets.length - 1];
    if (effectiveTs - last.timestampMs < WATER_STABILIZER_MIN_INTERVAL_MS) {
      last.sum += val;
      last.count += 1;
      last.value = last.sum / last.count;
      return this.getSmoothedRawMm();
    }

    const prevAvg = this.getSmoothedRawMm() ?? last.value;
    if (
      this.pendingJump &&
      effectiveTs - this.pendingJump.timestampMs <= WATER_STABILIZER_MAX_WINDOW_MS &&
      Math.abs(val - this.pendingJump.value) < WATER_STABILIZER_STEP_JUMP_MM
    ) {
      this.buckets = [
        {
          sum: this.pendingJump.value,
          count: 1,
          value: this.pendingJump.value,
          timestampMs: this.pendingJump.timestampMs,
        },
        { sum: val, count: 1, value: val, timestampMs: effectiveTs },
      ];
      this.pendingJump = null;
    } else if (Math.abs(val - prevAvg) >= WATER_STABILIZER_STEP_JUMP_MM) {
      const dir: 1 | -1 = val > prevAvg ? 1 : -1;
      if (
        this.pendingJump &&
        this.pendingJump.direction === dir &&
        effectiveTs - this.pendingJump.timestampMs <= WATER_STABILIZER_MAX_WINDOW_MS
      ) {
        this.buckets = [
          {
            sum: this.pendingJump.value,
            count: 1,
            value: this.pendingJump.value,
            timestampMs: this.pendingJump.timestampMs,
          },
          { sum: val, count: 1, value: val, timestampMs: effectiveTs },
        ];
        this.pendingJump = null;
      } else {
        this.pendingJump = { direction: dir, value: val, timestampMs: effectiveTs };
        this.buckets.push({ sum: val, count: 1, value: val, timestampMs: effectiveTs });
      }
    } else {
      this.pendingJump = null;
      this.buckets.push({ sum: val, count: 1, value: val, timestampMs: effectiveTs });
    }

    if (this.buckets.length > WATER_STABILIZER_TARGET_SAMPLES) {
      this.buckets = this.buckets.slice(-WATER_STABILIZER_TARGET_SAMPLES);
    }

    return this.getSmoothedRawMm();
  }

  public getSmoothedRawMm(): number | null {
    if (this.buckets.length === 0) return null;
    const vals = this.buckets.map((b) => b.value);
    if (vals.length <= 2) {
      const sum = vals.reduce((acc, v) => acc + v, 0);
      return sum / vals.length;
    }
    const sorted = [...vals].sort((a, b) => a - b);
    const trimmed = sorted.slice(1, -1);
    const sum = trimmed.reduce((acc, v) => acc + v, 0);
    return sum / trimmed.length;
  }

  public getSampleCount(): number {
    return this.buckets.length;
  }

  public getWindowSpanMs(): number {
    if (this.buckets.length <= 1) return 0;
    return this.buckets[this.buckets.length - 1].timestampMs - this.buckets[0].timestampMs;
  }

  public reset(): void {
    this.buckets = [];
    this.pendingJump = null;
  }
}
