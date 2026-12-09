import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SIMPLICITY_MODE_STORAGE_KEY,
  SIMPLICITY_PRESETS_STORAGE_KEY,
  createEmptyPresetSlots,
  loadSimplicityMode,
  saveSimplicityMode,
  loadSimplicityPresets,
  saveSimplicityPresets,
  updatePresetSlot,
  clearPresetSlot,
  formatPresetRatio,
  type SimplicityPresetSlots,
} from "../src/types/presets.ts";

function installMemoryStorage(): () => void {
  const original = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
  return () => {
    if (original === undefined) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = original;
    }
  };
}

test("Simplicity Presets: createEmptyPresetSlots initializes 4 null slots", () => {
  assert.deepEqual(createEmptyPresetSlots(), [null, null, null, null]);
});

test("Simplicity Mode: saveSimplicityMode and loadSimplicityMode roundtrip via localStorage", () => {
  const restore = installMemoryStorage();
  try {
    assert.equal(loadSimplicityMode(), false);
    saveSimplicityMode(true);
    assert.equal((globalThis as any).localStorage.getItem(SIMPLICITY_MODE_STORAGE_KEY), "true");
    assert.equal(loadSimplicityMode(), true);
    saveSimplicityMode(false);
    assert.equal(loadSimplicityMode(), false);
  } finally {
    restore();
  }
});

test("Simplicity Presets: updatePresetSlot clamps dose/output, handles blank names, and does not mutate input", () => {
  const initial = createEmptyPresetSlots();

  const step1 = updatePresetSlot(initial, 0, {
    name: "   ",
    beanId: "b1",
    beanName: "Worka Sakaro",
    beanRoaster: "Sey",
    profileId: "p1",
    profileTitle: "Blooming Espresso",
    dose: 2.1, // clamped to 5
    output: 310.7, // clamped to 200
  });

  assert.deepEqual(initial, [null, null, null, null]);
  assert.equal(step1[0]?.name, "Preset 1");
  assert.equal(step1[0]?.dose, 5);
  assert.equal(step1[0]?.output, 200);

  const step2 = updatePresetSlot(step1, 2, {
    name: "Morning Turbo",
    beanId: "b2",
    beanName: "Las Lajas",
    profileId: "p2",
    profileTitle: "Turbo Shot",
    dose: 18.24,
    output: 54.46,
  });

  assert.equal(step2[2]?.slotIndex, 2);
  assert.equal(step2[2]?.name, "Morning Turbo");
  assert.equal(step2[2]?.dose, 18.2);
  assert.equal(step2[2]?.output, 54.5);

  const cleared = clearPresetSlot(step2, 0);
  assert.equal(cleared[0], null);
  assert.equal(cleared[2]?.name, "Morning Turbo");
});

test("Simplicity Presets: saveSimplicityPresets & loadSimplicityPresets roundtrip and tolerate malformed JSON", () => {
  const restore = installMemoryStorage();
  try {
    let slots: SimplicityPresetSlots = createEmptyPresetSlots();
    slots = updatePresetSlot(slots, 1, {
      name: "Daily Gesha",
      beanId: "b-gesha",
      beanName: "Gesha Village",
      beanRoaster: "April",
      profileId: "p-filter",
      profileTitle: "Filter 2.1",
      dose: 18.5,
      output: 40.7,
    });

    saveSimplicityPresets(slots);
    const loaded = loadSimplicityPresets();
    assert.equal(loaded[0], null);
    assert.equal(loaded[1]?.name, "Daily Gesha");
    assert.equal(loaded[1]?.beanName, "Gesha Village");
    assert.equal(loaded[1]?.dose, 18.5);
    assert.equal(loaded[1]?.output, 40.7);
    assert.equal(loaded[2], null);
    assert.equal(loaded[3], null);

    (globalThis as any).localStorage.setItem(SIMPLICITY_PRESETS_STORAGE_KEY, "{not valid json");
    assert.deepEqual(loadSimplicityPresets(), [null, null, null, null]);
  } finally {
    restore();
  }
});

test("Simplicity Presets: formatPresetRatio computes 1:X ratios and handles zero dose safely", () => {
  assert.equal(formatPresetRatio(18, 40), "1:2.2");
  assert.equal(formatPresetRatio(20, 40), "1:2.0");
  assert.equal(formatPresetRatio(0, 40), "1:2.0");
});
