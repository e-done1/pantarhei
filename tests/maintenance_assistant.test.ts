import assert from "node:assert/strict";
import {
  DEFAULT_CLEANING_PROFILE_TITLE,
  CLEANING_INTERVAL_PRESETS,
  DESCALE_INTERVAL_PRESETS,
  MAINTENANCE_STORAGE_KEY,
  getMaintenanceStatus,
  isCleaningProfile,
  loadMaintenanceConfig,
  type MachineMaintenanceConfig,
} from "../src/types/maintenance.ts";
import { decaid } from "../src/services/decaidConnection.ts";
import { simulator } from "../src/services/telemetrySimulator.ts";
import { getBundledCuratedProfiles } from "../src/services/profileSeeder.ts";

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const MS_PER_MONTH = MS_PER_DAY * 30.4375;

function testConstantsAndBundledProfile() {
  assert.equal(DEFAULT_CLEANING_PROFILE_TITLE, "Cleaning/Thorough Forward Flush");
  assert.deepEqual([...CLEANING_INTERVAL_PRESETS], [1, 2, 3, 7, 14]);
  assert.deepEqual([...DESCALE_INTERVAL_PRESETS], [1, 2, 3, 6]);

  const curated = getBundledCuratedProfiles();
  const cleaning = curated.find(
    (p) => p.title.trim().toLowerCase() === DEFAULT_CLEANING_PROFILE_TITLE.toLowerCase()
  );
  assert.ok(cleaning, "Bundled curated profiles must include Cleaning/Thorough Forward Flush");
  assert.equal(isCleaningProfile(cleaning.title, cleaning.beverage_type), true);
}

function testIsCleaningProfile() {
  assert.equal(isCleaningProfile("Cleaning/Thorough Forward Flush", "Cleaning"), true);
  assert.equal(isCleaningProfile("My Custom Rinse", "cleaning"), true);
  assert.equal(isCleaningProfile("Backflush 5x", "espresso"), true);
  assert.equal(isCleaningProfile("Forward Flush Routine", undefined), true);
  assert.equal(isCleaningProfile("Forward_Flush_v2", undefined), true);
  assert.equal(isCleaningProfile("Cleaning Profile", undefined), true);

  assert.equal(isCleaningProfile("Allongé", "espresso"), false);
  assert.equal(isCleaningProfile("Classic 9 Bar", "espresso"), false);
  assert.equal(isCleaningProfile("Turbo Bloom", "espresso"), false);
  assert.equal(isCleaningProfile("", ""), false);
  assert.equal(isCleaningProfile(null, null), false);
}

function testGetMaintenanceStatusAndToggles() {
  const now = 1_750_000_000_000;
  const base: MachineMaintenanceConfig = {
    cleaningIntervalDays: 2,
    lastCleaningTimestamp: now - 3 * MS_PER_DAY,
    cleaningReminderEnabled: true,
    autoLoadCleaningProfileWhenDue: true,
    cleaningProfileTitle: DEFAULT_CLEANING_PROFILE_TITLE,
    descaleIntervalMonths: 2,
    lastDescaleTimestamp: now - 3 * MS_PER_MONTH,
    descaleReminderEnabled: true,
  };

  // Both overdue and enabled
  const both = getMaintenanceStatus(base, now);
  assert.equal(both.isCleaningDue, true);
  assert.equal(both.isDescaleDue, true);
  assert.equal(both.primaryActionType, "both");
  assert.equal(both.badgeLabel, "Maintenance Due");

  // Cleaning muted -> only descale reported
  const cleanMuted = getMaintenanceStatus({ ...base, cleaningReminderEnabled: false }, now);
  assert.equal(cleanMuted.isCleaningDue, false);
  assert.equal(cleanMuted.isDescaleDue, true);
  assert.equal(cleanMuted.primaryActionType, "descale");
  assert.equal(cleanMuted.badgeLabel, "Descale Required");

  // Descale muted -> only cleaning reported
  const descaleMuted = getMaintenanceStatus({ ...base, descaleReminderEnabled: false }, now);
  assert.equal(descaleMuted.isCleaningDue, true);
  assert.equal(descaleMuted.isDescaleDue, false);
  assert.equal(descaleMuted.primaryActionType, "cleaning");
  assert.equal(descaleMuted.badgeLabel, "Clean Group Head");

  // Both muted -> none
  const bothMuted = getMaintenanceStatus(
    { ...base, cleaningReminderEnabled: false, descaleReminderEnabled: false },
    now
  );
  assert.equal(bothMuted.isCleaningDue, false);
  assert.equal(bothMuted.isDescaleDue, false);
  assert.equal(bothMuted.primaryActionType, "none");
  assert.equal(bothMuted.badgeLabel, null);

  // Live clock tick flips overdue
  const fresh: MachineMaintenanceConfig = {
    ...base,
    lastCleaningTimestamp: now,
    lastDescaleTimestamp: now,
  };
  assert.equal(getMaintenanceStatus(fresh, now + 1 * MS_PER_DAY).isCleaningDue, false);
  assert.equal(getMaintenanceStatus(fresh, now + 2 * MS_PER_DAY).isCleaningDue, true);
  assert.equal(getMaintenanceStatus(fresh, now + 2 * MS_PER_DAY).cleaningDaysRemaining, 0);
}

function testLoadMaintenanceConfigBackwardCompatibility() {
  const prevWindow = (globalThis as any).window;
  const prevStorage = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  (globalThis as any).window = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  };

  try {
    // Legacy config lacking new fields
    store.set(
      MAINTENANCE_STORAGE_KEY,
      JSON.stringify({
        cleaningIntervalDays: 5,
        lastCleaningTimestamp: 123456,
        descaleIntervalMonths: 4,
        lastDescaleTimestamp: 654321,
      })
    );
    const loaded = loadMaintenanceConfig();
    assert.equal(loaded.cleaningIntervalDays, 5);
    assert.equal(loaded.lastCleaningTimestamp, 123456);
    assert.equal(loaded.descaleIntervalMonths, 4);
    assert.equal(loaded.lastDescaleTimestamp, 654321);
    assert.equal(loaded.cleaningReminderEnabled, true);
    assert.equal(loaded.autoLoadCleaningProfileWhenDue, true);
    assert.equal(loaded.cleaningProfileTitle, DEFAULT_CLEANING_PROFILE_TITLE);
    assert.equal(loaded.descaleReminderEnabled, true);

    // Explicit false values must persist
    store.set(
      MAINTENANCE_STORAGE_KEY,
      JSON.stringify({
        cleaningIntervalDays: 3,
        lastCleaningTimestamp: 111,
        cleaningReminderEnabled: false,
        autoLoadCleaningProfileWhenDue: false,
        cleaningProfileTitle: "Custom Clean",
        descaleIntervalMonths: 6,
        lastDescaleTimestamp: 222,
        descaleReminderEnabled: false,
      })
    );
    const loadedExplicit = loadMaintenanceConfig();
    assert.equal(loadedExplicit.cleaningReminderEnabled, false);
    assert.equal(loadedExplicit.autoLoadCleaningProfileWhenDue, false);
    assert.equal(loadedExplicit.cleaningProfileTitle, "Custom Clean");
    assert.equal(loadedExplicit.descaleReminderEnabled, false);
  } finally {
    (globalThis as any).window = prevWindow;
    (globalThis as any).localStorage = prevStorage;
  }
}

async function testStartDescaleSimulatorAndLive() {
  // 1. Simulator mode
  simulator.stop();
  const simRes = await decaid.startDescale();
  assert.equal(simRes.ok, true);
  assert.equal(simulator.machine.state, "descaling");
  assert.equal(simulator.machine.rawState, "descaling");
  assert.equal(simulator.machine.rawSubstate, "cleaningStart");
  assert.equal(simulator.machine.activity?.kind, "descaling");
  simulator.stop();
  assert.equal(simulator.machine.state, "idle");
  assert.equal(simulator.machine.activity?.kind, "idle");

  // 2. Live mode calls PUT /api/v1/machine/state/descaling directly (no GHC lock)
  const prevFetch = globalThis.fetch;
  const prevLive = (decaid as any).isLiveMachineConnected;
  const calls: Array<{ url: string; method?: string }> = [];
  (decaid as any).isLiveMachineConnected = true;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method });
    return new Response(null, { status: 200 });
  }) as typeof fetch;

  try {
    const liveRes = await decaid.startDescale();
    assert.equal(liveRes.ok, true);
    assert.equal(calls.length, 1);
    assert.ok(
      calls[0].url.endsWith("/api/v1/machine/state/descaling"),
      `Unexpected descale URL: ${calls[0].url}`
    );
    assert.equal(calls[0].method, "PUT");

    // Non-OK status returns ok:false with clear error
    globalThis.fetch = (async () => new Response(null, { status: 500 })) as typeof fetch;
    const errRes = await decaid.startDescale();
    assert.equal(errRes.ok, false);
    assert.ok(errRes.error && errRes.error.includes("500"));
  } finally {
    globalThis.fetch = prevFetch;
    (decaid as any).isLiveMachineConnected = prevLive;
  }
}

async function testStartAirPurgeSimulatorAndLive() {
  // 1. Simulator mode
  simulator.stop();
  const simRes = await decaid.startAirPurge();
  assert.equal(simRes.ok, true);
  assert.equal(simulator.machine.state, "airPurge");
  assert.equal(simulator.machine.rawState, "airPurge");
  assert.equal(simulator.machine.activity?.kind, "airPurge");
  simulator.stop();
  assert.equal(simulator.machine.state, "idle");
  assert.equal(simulator.machine.activity?.kind, "idle");

  // 2. Live mode calls PUT /api/v1/machine/state/airPurge directly (no GHC lock)
  const prevFetch = globalThis.fetch;
  const prevLive = (decaid as any).isLiveMachineConnected;
  const calls: Array<{ url: string; method?: string }> = [];
  (decaid as any).isLiveMachineConnected = true;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method });
    return new Response(null, { status: 200 });
  }) as typeof fetch;

  try {
    const liveRes = await decaid.startAirPurge();
    assert.equal(liveRes.ok, true);
    assert.equal(calls.length, 1);
    assert.ok(
      calls[0].url.endsWith("/api/v1/machine/state/airPurge"),
      `Unexpected airPurge URL: ${calls[0].url}`
    );
    assert.equal(calls[0].method, "PUT");

    // Non-OK status returns ok:false with clear error
    globalThis.fetch = (async () => new Response(null, { status: 500 })) as typeof fetch;
    const errRes = await decaid.startAirPurge();
    assert.equal(errRes.ok, false);
    assert.ok(errRes.error && errRes.error.includes("500"));
  } finally {
    globalThis.fetch = prevFetch;
    (decaid as any).isLiveMachineConnected = prevLive;
  }
}

async function main() {
  testConstantsAndBundledProfile();
  testIsCleaningProfile();
  testGetMaintenanceStatusAndToggles();
  testLoadMaintenanceConfigBackwardCompatibility();
  await testStartDescaleSimulatorAndLive();
  await testStartAirPurgeSimulatorAndLive();
  console.log("maintenance_assistant.test.ts: ALL TESTS PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
