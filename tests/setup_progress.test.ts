import assert from "node:assert/strict";
import {
  ACTIVE_EQUIPMENT_STORAGE_KEY,
  EQUIPMENT_INVENTORY_STORAGE_KEY,
} from "../src/types/equipment.ts";
import { MAINTENANCE_STORAGE_KEY } from "../src/types/maintenance.ts";
import {
  SETUP_PROGRESS_STORAGE_KEY,
  computeSetupAttentionIndicators,
  loadInitialSetupProgress,
  mergeInitialSetupProgress,
} from "../src/types/setupProgress.ts";

function withMockLocalStorage(fn: (store: Map<string, string>) => void): void {
  const prevStorage = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  try {
    fn(store);
  } finally {
    (globalThis as any).localStorage = prevStorage;
  }
}

function testFreshInstallAndBackgroundSyncSafety() {
  withMockLocalStorage((store) => {
    const initial = loadInitialSetupProgress();
    assert.deepEqual(initial, {
      gearConfigured: false,
      maintenanceConfigured: false,
    });
    assert.ok(
      store.has(SETUP_PROGRESS_STORAGE_KEY),
      "Baseline must be persisted immediately on first load"
    );

    // Simulate background Decaid grinder sync writing EQUIPMENT_INVENTORY_STORAGE_KEY
    store.set(EQUIPMENT_INVENTORY_STORAGE_KEY, JSON.stringify({ grinders: ["Niche Zero"] }));

    const reloaded = loadInitialSetupProgress();
    assert.deepEqual(reloaded, {
      gearConfigured: false,
      maintenanceConfigured: false,
    });
  });
}

function testExistingUserUpgradeInference() {
  withMockLocalStorage((store) => {
    store.set(EQUIPMENT_INVENTORY_STORAGE_KEY, JSON.stringify({ grinders: ["Lagom P64"] }));
    store.set(MAINTENANCE_STORAGE_KEY, JSON.stringify({ cleaningIntervalDays: 2 }));

    const upgraded = loadInitialSetupProgress();
    assert.deepEqual(upgraded, {
      gearConfigured: true,
      maintenanceConfigured: true,
    });
    assert.equal(
      JSON.parse(store.get(SETUP_PROGRESS_STORAGE_KEY) || "{}").gearConfigured,
      true
    );
  });

  withMockLocalStorage((store) => {
    store.set(ACTIVE_EQUIPMENT_STORAGE_KEY, JSON.stringify({ grinder: "Weber EG-1" }));

    const gearOnly = loadInitialSetupProgress();
    assert.deepEqual(gearOnly, {
      gearConfigured: true,
      maintenanceConfigured: false,
    });
  });
}

function testMergeInitialSetupProgress() {
  assert.deepEqual(
    mergeInitialSetupProgress(
      { gearConfigured: false, maintenanceConfigured: false },
      { gearConfigured: true }
    ),
    { gearConfigured: true, maintenanceConfigured: false }
  );
  assert.deepEqual(
    mergeInitialSetupProgress(
      { gearConfigured: false, maintenanceConfigured: true },
      { gearConfigured: false, maintenanceConfigured: false }
    ),
    { gearConfigured: false, maintenanceConfigured: true }
  );
  assert.deepEqual(
    mergeInitialSetupProgress(
      { gearConfigured: true, maintenanceConfigured: false },
      null
    ),
    { gearConfigured: true, maintenanceConfigured: false }
  );
}

function testComputeSetupAttentionIndicators() {
  assert.deepEqual(
    computeSetupAttentionIndicators({
      progress: { gearConfigured: false, maintenanceConfigured: false },
      baristasCount: 0,
      customersCount: 0,
    }),
    {
      gear: true,
      maintenance: true,
      barista: true,
      customers: true,
      settings: true,
      any: true,
    }
  );

  assert.deepEqual(
    computeSetupAttentionIndicators({
      progress: { gearConfigured: true, maintenanceConfigured: false },
      baristasCount: 1,
      customersCount: 0,
    }),
    {
      gear: false,
      maintenance: true,
      barista: false,
      customers: true,
      settings: true,
      any: true,
    }
  );

  assert.deepEqual(
    computeSetupAttentionIndicators({
      progress: { gearConfigured: true, maintenanceConfigured: true },
      baristasCount: 2,
      customersCount: 3,
    }),
    {
      gear: false,
      maintenance: false,
      barista: false,
      customers: false,
      settings: false,
      any: false,
    }
  );

  assert.deepEqual(
    computeSetupAttentionIndicators({
      progress: { gearConfigured: true, maintenanceConfigured: true },
      baristasCount: 0,
      customersCount: 1,
    }),
    {
      gear: false,
      maintenance: false,
      barista: true,
      customers: false,
      settings: false,
      any: true,
    }
  );
}

testFreshInstallAndBackgroundSyncSafety();
testExistingUserUpgradeInference();
testMergeInitialSetupProgress();
testComputeSetupAttentionIndicators();
console.log("setup_progress.test.ts: ALL TESTS PASSED");
