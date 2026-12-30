/**
 * PantaRhei Learned Stop-Early Drip Compensation & Virtual Scale Volume Fallback
 *
 * - Stop-Early Model: fits per-profile `fixedDripGrams + flowFactorSeconds * flowAtStop`
 *   using bounded exponential moving average updates from completed scaled shots.
 * - Virtual Scale Model: learns `waterInMl` required to hit a cup `yieldGrams`
 *   for `(beanName, profileTitle, dose)` so shots can stop by volume if the BLE scale is offline.
 */

import type { TelemetryPoint } from "../services/telemetrySimulator.ts";

import { scheduleSettingsBundleSync } from "../services/settingsPersistence.ts";

export const STOP_PREDICTION_STORAGE_KEY = "pantarhei_stop_prediction_v1";

export interface StopEarlyModel {
  fixedDripGrams: number;
  flowFactorSeconds: number;
  sampleCount: number;
  updatedAt: number;
}

export interface VirtualScaleModel {
  waterPerGramYield: number;     // (waterInMl - absorbedWaterMl) / yieldGrams
  absorbedPerGramDose: number;   // ml retained in puck per gram of dry dose
  sampleCount: number;
  lastWaterInMl: number;
  lastYieldGrams: number;
  updatedAt: number;
}

export interface StopPredictionStore {
  stopEarlyAutoTune: boolean;
  virtualScaleEnabled: boolean;
  stopEarlyModels: Record<string, StopEarlyModel>;
  virtualScaleModels: Record<string, VirtualScaleModel>;
}

export const DEFAULT_STOP_PREDICTION_STORE: StopPredictionStore = {
  stopEarlyAutoTune: false,
  virtualScaleEnabled: false,
  stopEarlyModels: {},
  virtualScaleModels: {},
};

function normalizeKey(str?: string): string {
  return (str || "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function buildVirtualScaleKey(params: {
  beanName?: string;
  profileTitle?: string;
}): string {
  return `${normalizeKey(params.beanName)}::${normalizeKey(params.profileTitle)}`;
}

export function loadStopPredictionStore(): StopPredictionStore {
  if (typeof localStorage === "undefined") {
    return {
      ...DEFAULT_STOP_PREDICTION_STORE,
      stopEarlyModels: {},
      virtualScaleModels: {},
    };
  }
  try {
    const raw = localStorage.getItem(STOP_PREDICTION_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_STOP_PREDICTION_STORE,
        stopEarlyModels: {},
        virtualScaleModels: {},
      };
    }
    const parsed = JSON.parse(raw);
    return {
      stopEarlyAutoTune: Boolean(parsed?.stopEarlyAutoTune),
      virtualScaleEnabled: Boolean(parsed?.virtualScaleEnabled),
      stopEarlyModels:
        parsed?.stopEarlyModels && typeof parsed.stopEarlyModels === "object"
          ? parsed.stopEarlyModels
          : {},
      virtualScaleModels:
        parsed?.virtualScaleModels && typeof parsed.virtualScaleModels === "object"
          ? parsed.virtualScaleModels
          : {},
    };
  } catch {
    return {
      ...DEFAULT_STOP_PREDICTION_STORE,
      stopEarlyModels: {},
      virtualScaleModels: {},
    };
  }
}

export function saveStopPredictionStore(store: StopPredictionStore): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STOP_PREDICTION_STORAGE_KEY, JSON.stringify(store));
    scheduleSettingsBundleSync();
  } catch {}
}

/**
 * Integrates DE1 inlet flow (ml/s) over time (s) to compute total water pumped into the puck.
 */
export function computeShotWaterInMl(telemetry: TelemetryPoint[]): number {
  if (!Array.isArray(telemetry) || telemetry.length < 2) return 0;
  let totalMl = 0;
  for (let i = 1; i < telemetry.length; i++) {
    const prev = telemetry[i - 1];
    const curr = telemetry[i];
    if (curr.phase === "idle" && prev.phase === "idle") continue;
    const t0 = typeof prev.timeSeconds === "number" && Number.isFinite(prev.timeSeconds) ? prev.timeSeconds : 0;
    const t1 = typeof curr.timeSeconds === "number" && Number.isFinite(curr.timeSeconds) ? curr.timeSeconds : 0;
    const dt = Math.max(0, Math.min(2.0, t1 - t0));
    const f0 = typeof prev.flow === "number" && Number.isFinite(prev.flow) ? Math.max(0, prev.flow) : 0;
    const f1 = typeof curr.flow === "number" && Number.isFinite(curr.flow) ? Math.max(0, curr.flow) : 0;
    totalMl += ((f0 + f1) * 0.5) * dt;
  }
  return Math.round(totalMl * 10) / 10;
}

/**
 * Updates the per-profile drip-after-stop model using a bounded EMA.
 * Ignores implausible outliers (< 0 or > 10g).
 */
export function recordShotDripObservation(
  store: StopPredictionStore,
  obs: {
    profileTitle: string;
    flowAtStop: number;
    measuredOvershootGrams: number;
    timestamp?: number;
  }
): StopPredictionStore {
  const key = normalizeKey(obs.profileTitle);
  if (!key) return store;
  const overshoot = obs.measuredOvershootGrams;
  const flow = Math.max(0.2, Math.min(8.0, Number.isFinite(obs.flowAtStop) ? obs.flowAtStop : 1.5));
  if (!Number.isFinite(overshoot) || overshoot < 0 || overshoot > 10) {
    return store;
  }

  const prev = store.stopEarlyModels[key];
  const now = obs.timestamp || Date.now();
  const clampedOver = Math.max(0.1, Math.min(6.0, overshoot));

  let nextModel: StopEarlyModel;
  if (!prev || prev.sampleCount <= 0) {
    // Seed 50% fixed, 50% flow-dependent so model adapts smoothly on subsequent pulls
    nextModel = {
      fixedDripGrams: Math.round((clampedOver * 0.5) * 100) / 100,
      flowFactorSeconds: Math.round(Math.min(2.5, Math.max(0.1, (clampedOver * 0.5) / flow)) * 100) / 100,
      sampleCount: 1,
      updatedAt: now,
    };
  } else {
    const predicted = prev.fixedDripGrams + prev.flowFactorSeconds * flow;
    const err = Math.max(-2.5, Math.min(2.5, clampedOver - predicted));
    const lr = prev.sampleCount < 4 ? 0.32 : 0.18;
    const nextFixed = Math.max(0, Math.min(4.0, prev.fixedDripGrams + lr * err * 0.5));
    const nextFactor = Math.max(0.05, Math.min(2.5, prev.flowFactorSeconds + (lr * err * 0.5) / flow));
    nextModel = {
      fixedDripGrams: Math.round(nextFixed * 100) / 100,
      flowFactorSeconds: Math.round(nextFactor * 100) / 100,
      sampleCount: prev.sampleCount + 1,
      updatedAt: now,
    };
  }

  return {
    ...store,
    stopEarlyModels: {
      ...store.stopEarlyModels,
      [key]: nextModel,
    },
  };
}

/**
 * Estimates stop-early offset in grams for a given profile and current flow rate.
 * Returns `null` when no observations exist yet for this profile.
 */
export function estimateStopEarlyOffset(
  store: StopPredictionStore,
  profileTitle: string,
  flowAtStop: number
): number | null {
  const key = normalizeKey(profileTitle);
  const model = store.stopEarlyModels[key];
  if (!model || model.sampleCount <= 0) return null;
  const flow = Math.max(0, Math.min(8.0, Number.isFinite(flowAtStop) ? flowAtStop : 1.5));
  const raw = model.fixedDripGrams + model.flowFactorSeconds * flow;
  return Math.round(Math.max(0.2, Math.min(6.0, raw)) * 10) / 10;
}

/**
 * Records a completed scaled shot's water-in vs cup yield to train the Virtual Scale model.
 */
export function recordVirtualScaleObservation(
  store: StopPredictionStore,
  obs: {
    beanName?: string;
    profileTitle: string;
    dose: number;
    waterInMl: number;
    yieldGrams: number;
    timestamp?: number;
  }
): StopPredictionStore {
  const key = buildVirtualScaleKey(obs);
  const profileOnlyKey = buildVirtualScaleKey({ beanName: "", profileTitle: obs.profileTitle });
  if (!normalizeKey(obs.profileTitle)) return store;
  if (
    !Number.isFinite(obs.dose) ||
    obs.dose < 5 ||
    !Number.isFinite(obs.waterInMl) ||
    obs.waterInMl < 10 ||
    !Number.isFinite(obs.yieldGrams) ||
    obs.yieldGrams < 5
  ) {
    return store;
  }

  const retentionMl = Math.max(0, obs.waterInMl - obs.yieldGrams);
  const observedAbsorbPerG = Math.max(1.2, Math.min(3.5, retentionMl / obs.dose));
  const now = obs.timestamp || Date.now();

  const updateKey = (k: string): VirtualScaleModel => {
    const prev = store.virtualScaleModels[k];
    if (!prev || prev.sampleCount <= 0) {
      return {
        waterPerGramYield: 1.0,
        absorbedPerGramDose: Math.round(observedAbsorbPerG * 100) / 100,
        sampleCount: 1,
        lastWaterInMl: Math.round(obs.waterInMl * 10) / 10,
        lastYieldGrams: Math.round(obs.yieldGrams * 10) / 10,
        updatedAt: now,
      };
    }
    const alpha = prev.sampleCount < 4 ? 0.35 : 0.2;
    const blended = prev.absorbedPerGramDose * (1 - alpha) + observedAbsorbPerG * alpha;
    return {
      waterPerGramYield: 1.0,
      absorbedPerGramDose: Math.round(blended * 100) / 100,
      sampleCount: prev.sampleCount + 1,
      lastWaterInMl: Math.round(obs.waterInMl * 10) / 10,
      lastYieldGrams: Math.round(obs.yieldGrams * 10) / 10,
      updatedAt: now,
    };
  };

  return {
    ...store,
    virtualScaleModels: {
      ...store.virtualScaleModels,
      [key]: updateKey(key),
      [profileOnlyKey]: updateKey(profileOnlyKey),
    },
  };
}

/**
 * Predicts target water-in volume (ml) to reach `targetYield` grams without a scale.
 */
export function predictVirtualScaleTargetVolumeMl(
  store: StopPredictionStore,
  params: {
    beanName?: string;
    profileTitle?: string;
    dose: number;
    targetYield: number;
  }
): { targetVolumeMl: number; confidence: "learned" | "estimated"; sampleCount: number } {
  const dose = Number.isFinite(params.dose) && params.dose > 0 ? params.dose : 18.0;
  const targetYield =
    Number.isFinite(params.targetYield) && params.targetYield > 0 ? params.targetYield : 36.0;

  const exactKey = buildVirtualScaleKey(params);
  const profileOnlyKey = buildVirtualScaleKey({
    beanName: "",
    profileTitle: params.profileTitle,
  });
  const model = store.virtualScaleModels[exactKey] || store.virtualScaleModels[profileOnlyKey];

  if (model && model.sampleCount > 0) {
    const ml = dose * model.absorbedPerGramDose + targetYield * model.waterPerGramYield;
    return {
      targetVolumeMl: Math.round(Math.max(15, Math.min(350, ml))),
      confidence: "learned",
      sampleCount: model.sampleCount,
    };
  }

  // Standard espresso puck absorption fallback (~2.0 ml retained per gram of coffee)
  const fallbackMl = dose * 2.0 + targetYield;
  return {
    targetVolumeMl: Math.round(Math.max(15, Math.min(350, fallbackMl))),
    confidence: "estimated",
    sampleCount: 0,
  };
}
