/**
 * Recipe Stepper Scale Helpers (±0.1 g/ml fine resolution & ±1 g/ml coarse jumps)
 */

export type RecipeStepScale = 0.1 | 1;

import { scheduleSettingsBundleSync } from "../services/settingsPersistence.ts";

export const DOSE_STEP_STORAGE_KEY = "pantarhei_dose_step_scale";
export const YIELD_STEP_STORAGE_KEY = "pantarhei_yield_step_scale";

export function toggleRecipeStepScale(current: RecipeStepScale): RecipeStepScale {
  return current === 1 ? 0.1 : 1;
}

export function formatStepScaleLabel(step: RecipeStepScale): string {
  return step === 1 ? "±1" : "±0.1";
}

export function applyRecipeStep(
  value: number,
  delta: number,
  min: number,
  max: number
): number {
  const safeVal = Number.isFinite(value) ? value : min;
  const next = Math.round((safeVal + delta) * 10) / 10;
  return Math.max(min, Math.min(max, next));
}

export function loadRecipeStepScale(storageKey: string): RecipeStepScale {
  if (typeof localStorage === "undefined") return 0.1;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === "1") return 1;
    if (saved === "0.1") return 0.1;
  } catch {}
  return 0.1;
}

export function saveRecipeStepScale(
  storageKey: string,
  step: RecipeStepScale
): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(storageKey, String(step));
    scheduleSettingsBundleSync();
  } catch {}
}
