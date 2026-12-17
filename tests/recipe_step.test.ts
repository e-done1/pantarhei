import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DOSE_STEP_STORAGE_KEY,
  YIELD_STEP_STORAGE_KEY,
  applyRecipeStep,
  formatStepScaleLabel,
  loadRecipeStepScale,
  saveRecipeStepScale,
  toggleRecipeStepScale,
} from "../src/utils/recipeStep.ts";

test("1. toggleRecipeStepScale & formatStepScaleLabel toggle between ±0.1 and ±1", () => {
  assert.equal(formatStepScaleLabel(0.1), "±0.1");
  assert.equal(formatStepScaleLabel(1), "±1");

  assert.equal(toggleRecipeStepScale(0.1), 1);
  assert.equal(toggleRecipeStepScale(1), 0.1);
});

test("2. applyRecipeStep preserves 0.1g/ml resolution during both fine and coarse jumps with clamping", () => {
  // Fine ±0.1 steps without floating-point artifacts
  let dose = 18.0;
  dose = applyRecipeStep(dose, 0.1, 10.0, 26.0);
  dose = applyRecipeStep(dose, 0.2, 10.0, 26.0);
  assert.equal(dose, 18.3);

  // Coarse ±1 steps keep decimal tenth intact
  dose = applyRecipeStep(dose, 1, 10.0, 26.0);
  assert.equal(dose, 19.3);
  dose = applyRecipeStep(dose, -1, 10.0, 26.0);
  assert.equal(dose, 18.3);

  // Integer jump 18.0 -> 20.0 in two taps
  let wholeDose = 18.0;
  wholeDose = applyRecipeStep(wholeDose, 1, 10.0, 26.0);
  wholeDose = applyRecipeStep(wholeDose, 1, 10.0, 26.0);
  assert.equal(wholeDose, 20.0);

  // Clamping for Dose [10.0, 26.0] and Yield [15.0, 100.0]
  assert.equal(applyRecipeStep(10.2, -1, 10.0, 26.0), 10.0);
  assert.equal(applyRecipeStep(25.5, 1, 10.0, 26.0), 26.0);
  assert.equal(applyRecipeStep(36.5, -1, 15.0, 100.0), 35.5);
  assert.equal(applyRecipeStep(15.2, -1, 15.0, 100.0), 15.0);
  assert.equal(applyRecipeStep(99.6, 1, 15.0, 100.0), 100.0);
});

test("3. loadRecipeStepScale & saveRecipeStepScale persist scale and default safely to 0.1", () => {
  assert.equal(loadRecipeStepScale(DOSE_STEP_STORAGE_KEY), 0.1);

  const prevStorage = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  try {
    assert.equal(loadRecipeStepScale(DOSE_STEP_STORAGE_KEY), 0.1);
    saveRecipeStepScale(DOSE_STEP_STORAGE_KEY, 1);
    saveRecipeStepScale(YIELD_STEP_STORAGE_KEY, 0.1);
    assert.equal(loadRecipeStepScale(DOSE_STEP_STORAGE_KEY), 1);
    assert.equal(loadRecipeStepScale(YIELD_STEP_STORAGE_KEY), 0.1);

    // Invalid value safely falls back to 0.1
    store.set(YIELD_STEP_STORAGE_KEY, "5");
    assert.equal(loadRecipeStepScale(YIELD_STEP_STORAGE_KEY), 0.1);
  } finally {
    (globalThis as any).localStorage = prevStorage;
  }
});
