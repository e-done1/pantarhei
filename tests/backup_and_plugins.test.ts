import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { APP_VERSION } from "../src/utils/appVersion.ts";
import { computeAvailableCoffeeSummary } from "../src/types/bean.ts";
import {
  previewBackupImport,
  mergeProfiles,
  mergeBeans,
  mergeShots,
  normalizeProfileKey,
  normalizeBeanKey,
  normalizeShotKey,
  type PantaRheiSettingsPayload,
} from "../src/types/backup.ts";
import {
  assembleBackupSettingsPayload,
  buildBackupEnvelope,
  saveAutoBackup,
  getAutoBackups,
  executeBackupImport,
  mergeBaristasList,
  mergeCustomersList,
  downloadDecaidFullArchive,
  importDecaidFullArchive,
  loadSettingsSnapshotsFromDecaid,
  saveSettingsSnapshotToDecaid,
  deleteSettingsSnapshotFromDecaid,
  MAX_SETTINGS_SNAPSHOTS,
  SETTINGS_SNAPSHOTS_STORE_KEY,
} from "../src/services/backupManager.ts";
import {
  formatShotForDYE,
  syncShotToDYE,
  syncHistoryToDYE,
  loadDYESettings,
  saveDYESettings,
  DEFAULT_DYE_CONFIG,
} from "../src/services/dyeBridge.ts";
import {
  loadVisualizerSettings,
  saveVisualizerSettings,
  persistVisualizerSettings,
  testVisualizerConnection,
  DEFAULT_VISUALIZER_CONFIG,
} from "../src/services/visualizerBridge.ts";
import type { ProfileItem } from "../src/types/profile.ts";
import type { PantaBean } from "../src/types/bean.ts";
import type { ShotRecord } from "../src/types/shot.ts";
import { serializeShotToTcl, serializeShotToDecaidJson } from "../src/types/shot.ts";
import { decaid } from "../src/services/decaidConnection.ts";

const SAMPLE_SETTINGS: PantaRheiSettingsPayload = {
  headerConfig: {
    enabled: true,
    text: "Espresso Lab",
    fontFamily: "system-ui",
    fontSize: 28,
    color: "#ffffff",
  },
  clockPaletteId: "cyberpunk",
  fluidEnabled: true,
  screensaverConfig: {
    enabled: true,
    idleTimeoutMinutes: 5,
    imageFolder: "assets/screensaver",
    slideshowIntervalSeconds: 15,
    shuffle: true,
    dimmingLevel: 0.7,
    imageFit: "contain_blur",
    antiBurnInDrift: true,
    driftSpeed: "slow",
    fontFamily: "monospace",
    dateColor: "#ffffff",
    hoursColor: "#38bdf8",
    minutesColor: "#fbbf24",
    secondsColor: "#f43f5e",
    separatorsColor: "#64748b",
  },
  cockpitConfigs: {
    coffee: { dose: 18, targetYield: 36, profileId: "p1", ratioText: "1:2.0" },
    steam: { temperature: 150, flowRate: 1.2, durationSeconds: 45, autoPurge: true, autoPurgeSeconds: 3 },
    water: { temperature: 85, flowRate: 4, volumeMl: 150, autoStopOnScale: true },
    maintenance: { flushDurationSeconds: 3, flushVolumeMl: 40, preferredCleaningProfileId: "clean", transportArmed: false },
  },
  scaleConfig: { autoTareShot: true, autoTareCup: false },
  deviceConfig: { host: "192.168.1.100", port: 8080, dontShowStartupModal: false },
  pluginSettings: {
    visualizer: { userToken: "sample-token-12345678", autoUpload: true, visibility: "private" },
    dye2: { autoSyncActiveShots: true, includeTelemetrySamples: true },
  },
};

const SAMPLE_PROFILES: ProfileItem[] = [
  { id: "p1", title: "Sey Nordic Flow", author: "Sey", category: "flow", isCustom: true },
  { id: "p2", title: "Idan Strega Plus", author: "Idan", category: "lever", isCustom: false },
];

const SAMPLE_BEANS: PantaBean[] = [
  {
    id: "b1",
    name: "Worka Sakaro",
    roaster: "Sey",
    countryOfOrigin: "Ethiopia",
    process: "Washed",
    roastDate: "2026-11-01",
    totalGrams: 250,
    remainingGrams: 180,
    isFrozen: false,
    tastingNotes: ["Bergamot", "Jasmine"],
    recommendedRestDays: 21,
    targetDose: 18,
    targetYield: 45,
    targetGrind: "4.2",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

const SAMPLE_SHOTS: ShotRecord[] = [
  {
    id: "shot-1",
    timestamp: 1731790000000,
    dateFormatted: "Nov 16 · 14:00",
    beanId: "b1",
    beanName: "Worka Sakaro",
    roaster: "Sey",
    profileTitle: "Sey Nordic Flow",
    targetDose: 18,
    targetYield: 45,
    actualDose: 18,
    actualYield: 45.2,
    ratio: 2.51,
    durationSeconds: 22.4,
    peakPressure: 6.8,
    avgPressure: 5.2,
    avgFlow: 2.3,
    waterTemperature: 93,
    channelDetected: false,
    channelCount: 0,
    rating: 9.0,
    tags: ["Jasmine", "Floral"],
    telemetry: [],
    grindSetting: "4.2",
  },
];

test("Backup Envelope: Builds structured envelope for settings and full backups", () => {
  const settingsEnv = buildBackupEnvelope({
    type: "settings",
    settings: SAMPLE_SETTINGS,
  });
  assert.equal(settingsEnv.format, "pantarhei_backup");
  assert.equal(settingsEnv.version, 1);
  assert.equal(settingsEnv.type, "settings");
  assert.equal(settingsEnv.data, undefined);
  assert.equal(settingsEnv.settings.clockPaletteId, "cyberpunk");

  const fullEnv = buildBackupEnvelope({
    type: "full",
    settings: SAMPLE_SETTINGS,
    profiles: SAMPLE_PROFILES,
    beans: SAMPLE_BEANS,
    shots: SAMPLE_SHOTS,
    sourceMachine: { model: "Decent DE1Pro", serialNumber: "DE1-0842" },
  });
  assert.equal(fullEnv.type, "full");
  assert.ok(fullEnv.data);
  assert.equal(fullEnv.data.profiles.length, 2);
  assert.equal(fullEnv.data.beans.length, 1);
  assert.equal(fullEnv.data.shots.length, 1);
  assert.equal(fullEnv.sourceMachine?.serialNumber, "DE1-0842");
});

test("Deduplication: Normalization keys handle edge cases and whitespace", () => {
  const pKey1 = normalizeProfileKey({ id: "custom-1", title: "  Sey Nordic Flow  ", author: "Sey Coffee " });
  const pKey2 = normalizeProfileKey({ id: "custom-2", title: "sey nordic flow", author: "sey coffee" });
  assert.equal(pKey1, pKey2, "Normalizes profile title and author identically");

  const bKey1 = normalizeBeanKey({ name: "Worka Sakaro", roaster: "Sey", roastDate: "2026-11-01" });
  const bKey2 = normalizeBeanKey({ name: "  worka sakaro ", roaster: " sey ", roastDate: "2026-11-01" });
  assert.equal(bKey1, bKey2, "Normalizes coffee name, roaster, and roast date");

  const sKey1 = normalizeShotKey({ id: "shot-1" });
  const sKey2 = normalizeShotKey({ id: "shot-1" });
  assert.equal(sKey1, sKey2);
});

test("Deduplication: mergeProfiles preserves existing and inserts only new profiles", () => {
  const incoming: ProfileItem[] = [
    { id: "p1", title: "Sey Nordic Flow", author: "Sey", category: "flow", isCustom: true }, // DUPLICATE
    { id: "p3", title: "Scott Rao Blooming Allonge", author: "Scott Rao", category: "allonge", isCustom: true }, // NEW
  ];

  const merged = mergeProfiles(SAMPLE_PROFILES, incoming, "merge_deduplicate");
  assert.equal(merged.length, 3, "Only 1 new profile is inserted, duplicate is merged cleanly");
  assert.ok(merged.some((p) => p.title.includes("Scott Rao")));
});

test("Deduplication: mergeBeans prevents creating duplicate bags and updates info", () => {
  const incoming: PantaBean[] = [
    {
      ...SAMPLE_BEANS[0],
      id: "b-new-id", // different id but exact same coffee name, roaster & roast date
      remainingGrams: 160,
      tastingNotes: ["Bergamot", "Jasmine", "Peach"], // added peach
    },
    {
      id: "b2",
      name: "El Paraiso Lychee",
      roaster: "Manhattan",
      countryOfOrigin: "Colombia",
      process: "Thermal Shock",
      roastDate: "2026-10-28",
      totalGrams: 200,
      remainingGrams: 200,
      isFrozen: true,
      tastingNotes: ["Lychee"],
      recommendedRestDays: 14,
      targetDose: 16,
      targetYield: 64,
      targetGrind: "5.0",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  const merged = mergeBeans(SAMPLE_BEANS, incoming, "merge_deduplicate");
  assert.equal(merged.length, 2, "Only 1 new bean bag inserted, existing bag updated without duplication");
  const updatedWorka = merged.find((b) => b.name === "Worka Sakaro");
  assert.ok(updatedWorka?.tastingNotes.includes("Peach"), "Merged tasting notes");
});

test("Deduplication: mergeShots strictly ignores duplicate records", () => {
  const incoming: ShotRecord[] = [
    { ...SAMPLE_SHOTS[0] }, // DUPLICATE by ID
    {
      id: "shot-2",
      timestamp: 1731795000000,
      dateFormatted: "Nov 16 · 15:30",
      beanId: "b1",
      beanName: "Worka Sakaro",
      roaster: "Sey",
      profileTitle: "Sey Nordic Flow",
      targetDose: 18,
      targetYield: 45,
      actualDose: 18,
      actualYield: 45.0,
      ratio: 2.5,
      durationSeconds: 23.0,
      peakPressure: 6.9,
      avgPressure: 5.3,
      avgFlow: 2.2,
      waterTemperature: 93,
      channelDetected: false,
      channelCount: 0,
      rating: 9.2,
      tags: ["Floral"],
      telemetry: [],
      grindSetting: "4.2",
    },
  ];

  const merged = mergeShots(SAMPLE_SHOTS, incoming, "merge_deduplicate");
  assert.equal(merged.length, 2, "Duplicate shot-1 ignored; shot-2 added cleanly");
});

test("Import Preview: Generates accurate diff counts before import", () => {
  const fullEnv = buildBackupEnvelope({
    type: "full",
    settings: SAMPLE_SETTINGS,
    profiles: [
      SAMPLE_PROFILES[0], // existing
      { id: "p3", title: "Light Blooming", author: "Scott", category: "allonge" }, // new
    ],
    beans: [
      SAMPLE_BEANS[0], // existing
    ],
    shots: [
      SAMPLE_SHOTS[0], // duplicate
      { id: "shot-new", timestamp: 1731799000000, beanName: "New Coffee", durationSeconds: 25 } as any, // new
    ],
  });

  const preview = previewBackupImport(fullEnv, {
    profiles: SAMPLE_PROFILES,
    beans: SAMPLE_BEANS,
    shots: SAMPLE_SHOTS,
  });

  assert.equal(preview.isValid, true);
  assert.equal(preview.profilesDiff.newCount, 1);
  assert.equal(preview.profilesDiff.existingCount, 1);
  assert.equal(preview.beansDiff.newCount, 0);
  assert.equal(preview.beansDiff.existingCount, 1);
  assert.equal(preview.shotsDiff.newCount, 1);
  assert.equal(preview.shotsDiff.duplicateCount, 1);
});

test("DYE2 Integration: formatShotForDYE matches Decaid ShotAnnotations + WorkflowContext schema", () => {
  const dyePayload = formatShotForDYE(SAMPLE_SHOTS[0]);
  assert.equal(dyePayload.workflow?.context?.coffeeName, "Worka Sakaro");
  assert.equal(dyePayload.workflow?.context?.targetDoseWeight, 18);
  assert.equal(dyePayload.annotations.actualDoseWeight, 18);
  assert.equal(dyePayload.annotations.actualYield, 45.2);
  assert.equal(dyePayload.annotations.enjoyment, 9.0);
  const tags = dyePayload.annotations.extras?.tags as string[];
  assert.ok(tags.includes("Floral"));
});

test("DYE2 Integration: syncHistoryToDYE processes historical archive with progress via PUT /api/v1/shots/{id}", async () => {
  const originalFetch = globalThis.fetch;
  try {
    const requests: Array<{ url: string; method?: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), method: init?.method });
      return { ok: true, json: async () => ({ status: "ok" }) } as any;
    });
    let progressCount = 0;
    const result = await syncHistoryToDYE("http://localhost:8080", SAMPLE_SHOTS, (current, total) => {
      progressCount++;
      assert.equal(total, 1);
    });

    assert.equal(result.synced, 1);
    assert.equal(result.failed, 0);
    assert.equal(progressCount, 1);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, "PUT");
    assert.ok(requests[0].url.includes("/api/v1/shots/shot-1"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Visualizer Bridge: Token validation and settings management", async () => {
  const emptyRes = await testVisualizerConnection("");
  assert.equal(emptyRes.success, false);

  const validFormatRes = await testVisualizerConnection("mock-token-12345678901234567890");
  assert.equal(validFormatRes.success, true);
  assert.ok(validFormatRes.message.toLowerCase().includes("verified"));

  const cfg = loadVisualizerSettings();
  assert.equal(cfg.autoUpload, true);
  assert.equal(cfg.visibility, "private");
});

test("DYE2 Edit Synchronization: Edited shot TDS, EY, tasting notes, and recipe correctly update DYE2 payload", async () => {
  const originalShot: ShotRecord = {
    ...SAMPLE_SHOTS[0],
    tds: 8.5,
    ey: 17.0,
    rating: 7.5,
    tags: ["Nutty"],
    baristaNotes: "Initial pull",
  };

  // Barista updates TDS to 9.8%, recalculating EY = (36 * 9.8) / 18 = 19.6%
  const updatedShot: ShotRecord = {
    ...originalShot,
    tds: 9.8,
    ey: Math.round(((originalShot.actualYield * 9.8) / originalShot.actualDose) * 100) / 100,
    rating: 9.5,
    tags: ["Sweet", "Floral", "Bergamot"],
    baristaNotes: "VST refractometer reading 9.8% TDS. Very floral, sweet finish.",
    grindSetting: "4.0",
  };

  const dyePayload = formatShotForDYE(updatedShot);
  assert.equal(dyePayload.annotations.drinkTds, 9.8, "TDS updated in Decaid ShotAnnotations schema");
  assert.equal(dyePayload.annotations.drinkEy, 24.61, "EY% updated in Decaid ShotAnnotations schema");
  assert.equal(dyePayload.annotations.enjoyment, 9.5, "Sensory enjoyment updated on 0-10 scale");
  assert.deepEqual(dyePayload.annotations.extras?.tags, ["Sweet", "Floral", "Bergamot"], "Sensory tags updated");
  assert.equal(dyePayload.annotations.espressoNotes, "VST refractometer reading 9.8% TDS. Very floral, sweet finish.");
  assert.equal(dyePayload.workflow?.context?.grinderSetting, "4.0", "Grind setting updated");

  // Verify syncShotToDYE handles the edited shot without error
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () => ({ ok: true, json: async () => ({ status: "ok" }) } as any));
    const success = await syncShotToDYE("http://localhost:8080", updatedShot, false);
    assert.equal(success, true, "syncShotToDYE successfully dispatches edited record");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Interoperability: serializeShotToTcl serializes shot to official de1app TCL format for cross-skin compatibility", () => {
  const shot: ShotRecord = {
    ...SAMPLE_SHOTS[0],
    beanName: "Worka Sakaro",
    roaster: "Sey Coffee",
    profileTitle: "Sey Nordic Flow",
    actualDose: 18.0,
    actualYield: 36.4,
    grindSetting: "4.2",
    baristaNotes: "Very sweet and floral",
    rating: 9.2,
    tds: 9.6,
    ey: 21.2,
    telemetry: [
      {
        timestamp: 1700000000000,
        timeSeconds: 0.0,
        pressure: 0.0,
        targetPressure: 0,
        flow: 0.0,
        targetFlow: 0,
        weightFlow: 0.0,
        weight: 0.0,
        groupTemperature: 93.0,
        targetGroupTemp: 93.0,
        steamTemperature: 150.0,
        puckResistance: 0.0,
        phase: "preinfusion",
        channelDetected: false,
      },
      {
        timestamp: 1700000001000,
        timeSeconds: 1.0,
        pressure: 2.5,
        targetPressure: 0,
        flow: 4.0,
        targetFlow: 0,
        weightFlow: 0.0,
        weight: 0.0,
        groupTemperature: 93.0,
        targetGroupTemp: 93.0,
        steamTemperature: 150.0,
        puckResistance: 0.16,
        phase: "preinfusion",
        channelDetected: false,
      },
    ],
  };

  const tcl = serializeShotToTcl(shot);
  assert.ok(tcl.includes("clock"));
  assert.ok(tcl.includes("profile_title {Sey Nordic Flow}"));
  assert.ok(tcl.includes("bean_brand {Sey Coffee}"));
  assert.ok(tcl.includes("bean_type {Worka Sakaro}"));
  assert.ok(tcl.includes("grinder_dose_weight 18"));
  assert.ok(tcl.includes("grinder_setting 4.2"));
  assert.ok(tcl.includes("espresso_elapsed {0.0 1.0}"));
  assert.ok(tcl.includes("espresso_pressure {0.0 2.5}"));
  assert.ok(tcl.includes("espresso_flow {0.0 4.0}"));
  assert.ok(tcl.includes("drink_tds 9.6"));
});

test("Interoperability: decaid.saveShot writes shot to Decaid system-defined history location", async () => {
  const shot: ShotRecord = {
    ...SAMPLE_SHOTS[0],
    id: "shot-portability-test-1",
  };

  const res = await decaid.saveShot(shot);
  assert.equal(res.ok, true);
  assert.ok(res.locations);
  assert.ok(res.locations.some((l) => l.includes("history")));
});

test("Interoperability: decaid.saveProfile writes profiles to Decaid profiles_v2 and profiles2 folders", async () => {
  const profile: ProfileItem = {
    ...SAMPLE_PROFILES[0],
    title: "Portability Test Profile",
  };

  const res = await decaid.saveProfile(profile);
  assert.equal(res.ok, true);
  assert.ok(res.locations);
  assert.ok(res.locations.some((l) => l.includes("profiles_v2") || l.includes("profiles")));
});

test("Deduplication: mergeBeans protects newer local remainingGrams and preserves batchId", () => {
  const localDecremented: PantaBean[] = [
    {
      ...SAMPLE_BEANS[0],
      id: "bean-uuid-1",
      batchId: "batch-uuid-1",
      roastDate: "2026-11-01",
      totalGrams: 250,
      remainingGrams: 214,
      updatedAt: "2026-12-11T12:00:00Z",
    },
  ];

  // Case 1: Older remote or batchless synthetic 250g default must not overwrite local 214g
  const staleIncoming: PantaBean[] = [
    {
      ...SAMPLE_BEANS[0],
      id: "bean-uuid-1",
      roastDate: "2026-11-01T00:00:00Z",
      totalGrams: 250,
      remainingGrams: 250,
      updatedAt: "2026-12-11T13:00:00Z",
    },
  ];
  const mergedStale = mergeBeans(localDecremented, staleIncoming, "merge_deduplicate");
  assert.equal(mergedStale.length, 1);
  assert.equal(mergedStale[0].remainingGrams, 214, "Batchless 250g default does not overwrite decremented local weight");
  assert.equal(mergedStale[0].batchId, "batch-uuid-1", "Existing batchId is preserved");

  // Case 2: Older timestamp with a batch does not overwrite newer local weight
  const olderRemoteBatch: PantaBean[] = [
    {
      ...SAMPLE_BEANS[0],
      id: "bean-uuid-1",
      batchId: "batch-uuid-1",
      roastDate: "2026-11-01T00:00:00Z",
      totalGrams: 250,
      remainingGrams: 250,
      updatedAt: "2026-12-10T08:00:00Z",
    },
  ];
  const mergedOlder = mergeBeans(localDecremented, olderRemoteBatch, "merge_deduplicate");
  assert.equal(mergedOlder[0].remainingGrams, 214, "Older remote batch does not clobber newer local weight");

  // Case 3: Newer remote batch weightRemaining updates local weight
  const newerRemoteBatch: PantaBean[] = [
    {
      ...SAMPLE_BEANS[0],
      id: "bean-uuid-1",
      batchId: "batch-uuid-1",
      roastDate: "2026-11-01T00:00:00Z",
      totalGrams: 250,
      remainingGrams: 196,
      updatedAt: "2026-12-11T14:00:00Z",
    },
  ];
  const mergedNewer = mergeBeans(localDecremented, newerRemoteBatch, "merge_deduplicate");
  assert.equal(mergedNewer[0].remainingGrams, 196, "Newer remote batch weightRemaining updates local inventory");
});

test("Deduplication: mergeBeans self-heals legacy unweighted 250g phantom stock to 0g", () => {
  const poisonedLocal: PantaBean[] = [
    {
      ...SAMPLE_BEANS[0],
      id: "bean-hist-1",
      totalGrams: 250,
      remainingGrams: 250,
      weightTracked: undefined,
      updatedAt: "2026-12-11T15:00:00Z",
    },
  ];
  const decaidUnweighted: PantaBean[] = [
    {
      ...SAMPLE_BEANS[0],
      id: "bean-hist-1",
      batchId: "batch-hist-1",
      totalGrams: 0,
      remainingGrams: 0,
      weightTracked: false,
      updatedAt: "2026-11-17T00:00:00Z",
    },
  ];
  const healed = mergeBeans(poisonedLocal, decaidUnweighted, "merge_deduplicate");
  assert.equal(healed[0].remainingGrams, 0, "Unweighted historical bean self-heals from phantom 250g to 0g");
  assert.equal(healed[0].totalGrams, 0, "Unweighted historical bean resets totalGrams to 0g");
  assert.equal(healed[0].weightTracked, false);
});

test("Deduplication: mergeBeans collapses accumulated clones so only real tracked stock remains", () => {
  const elDivisoId = "3b25b316-ecaa-47a4-a83c-2f21348d8869";
  const histId = "9fef0fc0-5204-48ba-bb63-a272e9ffe5ed";
  const bloatedLocal: PantaBean[] = [
    { ...SAMPLE_BEANS[0], id: elDivisoId, name: "El Diviso", roaster: "Peony", roastDate: "2026-12-09", totalGrams: 250, remainingGrams: 250, weightTracked: undefined, updatedAt: "2026-12-09T21:00:00Z" },
    { ...SAMPLE_BEANS[0], id: "bean-el-diviso", name: "El Diviso", roaster: "Peony", roastDate: "2026-12-10", totalGrams: 250, remainingGrams: 250, weightTracked: undefined, updatedAt: "2026-12-10T10:00:00Z" },
    { ...SAMPLE_BEANS[0], id: "77777777-7777-4777-8777-777777777777", name: "El Diviso", roaster: "Peony", roastDate: "2026-12-11", totalGrams: 250, remainingGrams: 250, weightTracked: undefined, updatedAt: "2026-12-11T09:00:00Z" },
    { ...SAMPLE_BEANS[0], id: histId, name: "Benti Nenka", roaster: "Peony", roastDate: "2026-12-09", totalGrams: 250, remainingGrams: 250, weightTracked: undefined, updatedAt: "2026-12-09T21:00:00Z" },
    { ...SAMPLE_BEANS[0], id: histId, name: "Benti Nenka", roaster: "Peony", roastDate: "2026-12-11", totalGrams: 250, remainingGrams: 250, weightTracked: undefined, updatedAt: "2026-12-11T09:00:00Z" },
  ];

  const decaidIncoming: PantaBean[] = [
    { ...SAMPLE_BEANS[0], id: elDivisoId, batchId: "117bff41-3979-4646-96d4-76ad5b2e5a1f", name: "El Diviso", roaster: "Peony", roastDate: "2026-12-09", totalGrams: 250, remainingGrams: 70, weightTracked: true, updatedAt: "2026-12-11T18:19:48Z" },
    { ...SAMPLE_BEANS[0], id: histId, batchId: "352e57b4-5f31-4a4d-9e0c-5d13a922d962", name: "Benti Nenka", roaster: "Peony", roastDate: "2026-11-17", totalGrams: 0, remainingGrams: 0, weightTracked: false, updatedAt: "2026-12-11T18:25:00Z" },
  ];

  const merged = mergeBeans(bloatedLocal, decaidIncoming, "merge_deduplicate");
  assert.equal(merged.length, 2, "All 5 bloated entries collapse to 2 unique coffees");
  const summary = computeAvailableCoffeeSummary(merged);
  assert.equal(summary.formattedText, "1 coffee, 70g", "Only tracked El Diviso 70g remains in available stock");
});

test("Deduplication: mergeBeans preserves singleDosePortions including 0", () => {
  const newerEmptyTubes: PantaBean[] = [
    {
      ...SAMPLE_BEANS[0],
      id: "tube-merge-1",
      totalGrams: 180,
      remainingGrams: 0,
      singleDosePortions: 0,
      weightTracked: true,
      updatedAt: "2026-12-11T18:00:00Z",
    },
  ];
  const olderTubes: PantaBean[] = [
    {
      ...SAMPLE_BEANS[0],
      id: "tube-merge-1",
      totalGrams: 180,
      remainingGrams: 54,
      singleDosePortions: 3,
      weightTracked: true,
      updatedAt: "2026-12-11T10:00:00Z",
    },
  ];
  const merged = mergeBeans(newerEmptyTubes, olderTubes, "merge_deduplicate");
  assert.equal(merged[0].singleDosePortions, 0, "0 single doses is preserved and not overwritten by older count");
  assert.equal(merged[0].remainingGrams, 0);
});

test("Version Sync: APP_VERSION, backup envelopes, and skin manifests match package.json", () => {
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
  assert.equal(APP_VERSION, pkg.version);

  const env = buildBackupEnvelope({
    type: "settings",
    settings: SAMPLE_SETTINGS,
  });
  assert.equal(env.appVersion, pkg.version);

  for (const relPath of [
    "manifest.json",
    "skin-manifest.json",
    "public/manifest.json",
    "public/skin-manifest.json",
  ]) {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, relPath), "utf-8"));
    assert.equal(manifest.version, pkg.version, `${relPath} version must match package.json`);
  }
});

test("Settings-Only JSON: round-trips settingsBundle, simplicityMode, simplicityPresets, grindMemory & scrubs secrets", () => {
  const assembled = assembleBackupSettingsPayload({
    headerConfig: SAMPLE_SETTINGS.headerConfig,
    clockPaletteId: SAMPLE_SETTINGS.clockPaletteId,
    fluidEnabled: SAMPLE_SETTINGS.fluidEnabled,
    screensaverConfig: SAMPLE_SETTINGS.screensaverConfig,
    cockpitConfigs: SAMPLE_SETTINGS.cockpitConfigs,
    scaleConfig: SAMPLE_SETTINGS.scaleConfig,
    deviceConfig: SAMPLE_SETTINGS.deviceConfig,
    simplicityMode: true,
    simplicityPresets: [
      {
        slotIndex: 0,
        name: "Morning",
        beanId: "b1",
        beanName: "Worka Sakaro",
        profileId: "p1",
        profileTitle: "Peony Flow",
        dose: 18,
        output: 45,
      },
      null,
      null,
      null,
    ],
    grindMemory: [
      {
        id: "gm-1",
        beanKey: "worka",
        profileTitle: "Peony Flow",
        grinderId: "eg-1",
        grinderModel: "EG-1",
        setting: "4.2",
        updatedAt: 1731790000000,
      },
    ],
    settingsBundle: {
      version: 1,
      updatedAt: "2026-12-30T10:00:00.000Z",
      channelSensitivity: "sensitive",
      stepTriggersVisible: false,
      waterDisplayUnit: "percent",
      leftPanePresets: { steamTemp: [140, 155], waterTemp: [85, 92], waterVol: [120, 200] },
      visualizerPrefs: {
        enabled: true,
        autoUpload: true,
        username: "idan",
        password: "TOP_SECRET_PASSWORD",
        userToken: "SECRET_TOKEN",
        apiKey: "SECRET_KEY",
      },
    },
    visualizerConfig: {
      username: "idan",
      password: "TOP_SECRET_PASSWORD",
      userToken: "SECRET_TOKEN",
    },
  });

  const env = buildBackupEnvelope({ type: "settings", settings: assembled });
  assert.equal(env.type, "settings");
  assert.equal(env.settings.simplicityMode, true);
  assert.equal(env.settings.simplicityPresets?.[0]?.name, "Morning");
  assert.equal(env.settings.grindMemory?.[0]?.setting, "4.2");
  assert.equal(env.settings.settingsBundle?.channelSensitivity, "sensitive");
  assert.equal(env.settings.settingsBundle?.stepTriggersVisible, false);
  assert.equal(env.settings.settingsBundle?.waterDisplayUnit, "percent");
  assert.deepEqual(env.settings.settingsBundle?.leftPanePresets?.steamTemp, [140, 155]);

  // Secrets must be scrubbed from both pluginSettings and settingsBundle
  assert.equal(env.settings.pluginSettings?.visualizer?.password, "");
  assert.equal(env.settings.pluginSettings?.visualizer?.userToken, "");
  assert.equal(env.settings.settingsBundle?.visualizerPrefs?.username, "idan");
  assert.equal(env.settings.settingsBundle?.visualizerPrefs?.password, undefined);
  assert.equal(env.settings.settingsBundle?.visualizerPrefs?.userToken, undefined);
  assert.equal(env.settings.settingsBundle?.visualizerPrefs?.apiKey, undefined);

  const imported = executeBackupImport(
    env,
    { profiles: SAMPLE_PROFILES, beans: SAMPLE_BEANS, shots: SAMPLE_SHOTS },
    "merge_deduplicate"
  );
  assert.equal(imported.success, true);
  assert.equal(imported.importedProfiles.length, SAMPLE_PROFILES.length);
  assert.equal(imported.importedBeans.length, SAMPLE_BEANS.length);
  assert.equal(imported.importedShots.length, SAMPLE_SHOTS.length);
  assert.equal(imported.restoredSettings?.simplicityMode, true);
  assert.equal(imported.restoredSettings?.settingsBundle?.channelSensitivity, "sensitive");
});

test("Server-Side Settings Restore Points: save, load, delete, cap at 5, and scrub secrets in Decaid KV", async () => {
  const prevStorage = (globalThis as any).localStorage;
  const prevFetch = globalThis.fetch;
  const mem = new Map<string, string>();
  const remote = new Map<string, unknown>();

  const prevReachable = decaid.isGatewayReachable;
  const prevBaseUrl = decaid.getBaseUrl;
  (decaid as any).isGatewayReachable = () => true;
  (decaid as any).getBaseUrl = () => "http://127.0.0.1:8080";

  (globalThis as any).localStorage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => mem.set(k, String(v)),
    removeItem: (k: string) => mem.delete(k),
    clear: () => mem.clear(),
  };

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || "GET").toUpperCase();
    if (url.endsWith(`/api/v1/store/pantarhei/${SETTINGS_SNAPSHOTS_STORE_KEY}`)) {
      if (method === "POST") {
        remote.set(SETTINGS_SNAPSHOTS_STORE_KEY, JSON.parse(String(init?.body || "[]")));
        return { ok: true, status: 200, json: async () => ({}) } as any;
      }
      if (method === "GET") {
        if (!remote.has(SETTINGS_SNAPSHOTS_STORE_KEY)) {
          return { ok: false, status: 404, json: async () => ({}) } as any;
        }
        return { ok: true, status: 200, json: async () => remote.get(SETTINGS_SNAPSHOTS_STORE_KEY) } as any;
      }
    }
    return { ok: false, status: 404, json: async () => ({}) } as any;
  }) as typeof fetch;

  try {
    let lastId = "";
    for (let i = 1; i <= MAX_SETTINGS_SNAPSHOTS + 2; i++) {
      const saved = await saveSettingsSnapshotToDecaid({
        label: `Snap ${i}`,
        settings: {
          ...SAMPLE_SETTINGS,
          pluginSettings: {
            visualizer: { username: "idan", password: "SECRET", userToken: "TOK" },
          },
        },
      });
      assert.equal(saved.ok, true);
      assert.equal(saved.synced, true);
      lastId = saved.entry.id;
      await new Promise((r) => setTimeout(r, 5));
    }

    const loaded = await loadSettingsSnapshotsFromDecaid();
    assert.equal(loaded.length, MAX_SETTINGS_SNAPSHOTS);
    assert.equal(loaded[0].label, `Snap ${MAX_SETTINGS_SNAPSHOTS + 2}`);
    assert.equal(loaded[0].settings.pluginSettings?.visualizer?.password, "");
    assert.equal(loaded[0].settings.pluginSettings?.visualizer?.userToken, "");

    const afterDelete = await deleteSettingsSnapshotFromDecaid(lastId);
    assert.equal(afterDelete.snapshots.length, MAX_SETTINGS_SNAPSHOTS - 1);
    assert.ok(!afterDelete.snapshots.some((s) => s.id === lastId));
  } finally {
    globalThis.fetch = prevFetch;
    (globalThis as any).localStorage = prevStorage;
    (decaid as any).isGatewayReachable = prevReachable;
    (decaid as any).getBaseUrl = prevBaseUrl;
  }
});

test("Decaid Full Archive (.zip): export parses Content-Disposition and import handles 200/202/207/400", async () => {
  const prevFetch = globalThis.fetch;
  const requests: Array<{ url: string; method: string; contentType?: string }> = [];

  try {
    // 1. Export succeeds and parses filename
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      requests.push({
        url,
        method,
        contentType: (init?.headers as Record<string, string> | undefined)?.["Content-Type"],
      });

      if (url.endsWith("/api/v1/data/export") && method === "GET") {
        return new Response(new Blob(["PK\x03\x04ZIP"], { type: "application/zip" }), {
          status: 200,
          headers: {
            "Content-Type": "application/zip",
            "Content-Disposition": 'attachment; filename="decent_export_20261230.zip"',
          },
        });
      }
      if (url.endsWith("/api/v1/data/import?onConflict=overwrite") && method === "POST") {
        return new Response(JSON.stringify({ ok: true, sections: { store: "ok" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: "unexpected" }), { status: 400 });
    }) as typeof fetch;

    const exp = await downloadDecaidFullArchive("http://127.0.0.1:8080/");
    assert.equal(exp.ok, true);
    assert.equal(exp.filename, "decent_export_20261230.zip");
    assert.ok((exp.bytes || 0) > 0);

    const imp200 = await importDecaidFullArchive(
      "http://127.0.0.1:8080",
      new Blob(["PK\x03\x04ZIP"], { type: "application/zip" }),
      "overwrite"
    );
    assert.equal(imp200.ok, true);
    assert.equal(imp200.status, 200);
    assert.equal(imp200.deferred, undefined);

    // 2. Deferred 202
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ importId: "imp-42" }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    const imp202 = await importDecaidFullArchive("http://127.0.0.1:8080", new Blob(["ZIP"]), "skip");
    assert.equal(imp202.ok, true);
    assert.equal(imp202.status, 202);
    assert.equal(imp202.deferred, true);
    assert.equal(imp202.importId, "imp-42");

    // 3. Partial 207
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ warnings: ["one warning"] }), {
        status: 207,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    const imp207 = await importDecaidFullArchive("http://127.0.0.1:8080", new Blob(["ZIP"]), "overwrite");
    assert.equal(imp207.ok, true);
    assert.equal(imp207.status, 207);
    assert.equal(imp207.partial, true);

    // 4. Error 400
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: "Invalid backup archive" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    const imp400 = await importDecaidFullArchive("http://127.0.0.1:8080", new Blob(["BAD"]), "overwrite");
    assert.equal(imp400.ok, false);
    assert.equal(imp400.status, 400);
    assert.ok(imp400.message.includes("Invalid backup archive"));
    assert.equal(requests[1]?.contentType, "application/zip");
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("Settings-Only JSON & Merge Helpers: persist Baristas and Drinkers with immutable QR IDs while scrubbing PINs", async () => {
  const { createBaristaAccount } = await import("../src/types/barista.ts");
  const { createCustomerProfile } = await import("../src/types/customer.ts");

  const localBarista = {
    ...createBaristaAccount({ name: "Idan Local", id: "b-idan-1", personId: "p-idan", qrToken: "pr:p:p-idan" }),
    pinHash: "local-secret-pin-hash",
    updatedAt: "2026-12-29T10:00:00.000Z",
  };
  const offlineBarista = createBaristaAccount({ name: "Offline Barista", id: "b-offline-2" });
  const localCustomer = createCustomerProfile({
    fullName: "Maya Drinker",
    id: "c-maya-1",
    personId: "p-maya",
    qrToken: "pr:p:p-maya",
    phone: "+972-50-5551234",
  });
  const offlineCustomer = createCustomerProfile({ fullName: "Offline Drinker", id: "c-offline-2" });

  // Build Settings-Only envelope carrying identities
  const assembled = assembleBackupSettingsPayload({
    headerConfig: SAMPLE_SETTINGS.headerConfig,
    clockPaletteId: SAMPLE_SETTINGS.clockPaletteId,
    fluidEnabled: SAMPLE_SETTINGS.fluidEnabled,
    screensaverConfig: SAMPLE_SETTINGS.screensaverConfig,
    cockpitConfigs: SAMPLE_SETTINGS.cockpitConfigs,
    scaleConfig: SAMPLE_SETTINGS.scaleConfig,
    deviceConfig: SAMPLE_SETTINGS.deviceConfig,
    baristas: [localBarista],
    customers: [localCustomer],
  });
  const env = buildBackupEnvelope({ type: "settings", settings: assembled });

  // PIN hash must be scrubbed, immutable QR IDs must be preserved
  assert.equal(env.settings.baristas?.[0]?.pinHash, undefined);
  assert.equal(env.settings.baristas?.[0]?.id, "b-idan-1");
  assert.equal(env.settings.baristas?.[0]?.personId, "p-idan");
  assert.equal(env.settings.baristas?.[0]?.qrToken, "pr:p:p-idan");
  assert.equal(env.settings.customers?.[0]?.id, "c-maya-1");
  assert.equal(env.settings.customers?.[0]?.personId, "p-maya");
  assert.equal(env.settings.customers?.[0]?.qrToken, "pr:p:p-maya");

  // Restoring Settings-Only merges non-destructively with offline accounts & preserves local PIN hash
  const restored = executeBackupImport(
    env,
    {
      profiles: SAMPLE_PROFILES,
      beans: SAMPLE_BEANS,
      shots: SAMPLE_SHOTS,
      baristas: [localBarista, offlineBarista],
      customers: [localCustomer, offlineCustomer],
    },
    "replace_all"
  );
  assert.equal(restored.success, true);
  assert.equal(restored.importedBaristas?.length, 2);
  assert.equal(restored.importedCustomers?.length, 2);
  const idanRestored = restored.importedBaristas?.find((b) => b.id === "b-idan-1");
  assert.equal(idanRestored?.pinHash, "local-secret-pin-hash");
  assert.equal(idanRestored?.qrToken, "pr:p:p-idan");

  // Direct merge helper check
  const mergedB = mergeBaristasList([offlineBarista], [{ ...localBarista, pinHash: undefined }], "merge_deduplicate");
  assert.equal(mergedB.length, 2);
  const mergedC = mergeCustomersList([offlineCustomer], [localCustomer], "merge_deduplicate");
  assert.equal(mergedC.length, 2);
});
