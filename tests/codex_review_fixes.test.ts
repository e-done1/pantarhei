import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createShotRecord,
  saveShotHistoryToStorage,
  type ShotRecord,
} from "../src/types/shot.ts";
import {
  mergeShots,
  previewBackupImport,
  type PantaRheiBackupEnvelope,
} from "../src/types/backup.ts";
import {
  assembleBackupSettingsPayload,
  buildBackupEnvelope,
  executeBackupImport,
  getAutoBackups,
  saveAutoBackup,
} from "../src/services/backupManager.ts";
import { DecaidClient } from "../src/services/decaidConnection.ts";
import { simulator } from "../src/services/telemetrySimulator.ts";
import { persistVisualizerSettings } from "../src/services/visualizerBridge.ts";

function createStorageMock(quotaErrorOnKeys?: Set<string>) {
  const map = new Map<string, string>();
  return {
    map,
    storage: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (quotaErrorOnKeys?.has(k)) {
          const err: any = new Error("QuotaExceededError: storage is full");
          err.name = "QuotaExceededError";
          throw err;
        }
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    },
  };
}

test("1. Compact rolling auto-backup replace_all preserves matching curves & full backup backfills empty curves", () => {
  const prevWin = (globalThis as any).window;
  const prevStorage = (globalThis as any).localStorage;
  const mock = createStorageMock();
  (globalThis as any).window = { localStorage: mock.storage };
  (globalThis as any).localStorage = mock.storage;

  try {
    const curvePoint = {
      timestamp: 1000,
      timeSeconds: 1.5,
      pressure: 8.5,
      targetPressure: 9.0,
      flow: 2.1,
      targetFlow: 2.2,
      weightFlow: 1.9,
      weight: 3.2,
      groupTemperature: 93,
      targetGroupTemp: 93,
      steamTemperature: 150,
      puckResistance: 4.0,
      phase: "extraction" as const,
      channelDetected: false,
    };

    const fullShot = createShotRecord({
      id: "shot-curve-1",
      telemetry: [curvePoint],
      profileTitle: "Blooming Espresso",
      targetDose: 18,
      targetYield: 36,
    });

    const fullEnvelope = buildBackupEnvelope({
      type: "full",
      settings: assembleBackupSettingsPayload({
        headerConfig: { titleText: "Cafe", subtitleText: "Test" } as any,
        clockPaletteId: "emerald",
        fluidEnabled: true,
        screensaverConfig: { enabled: true, timeoutMinutes: 10, dimmingLevel: 0.3, clockStyle: "analog" } as any,
        cockpitConfigs: {
          coffee: { dose: 18, targetYield: 36, profileId: "p1", ratioText: "1:2.0" },
          steam: { temperature: 150, flowRate: 1.2, durationSeconds: 45, autoPurge: true, autoPurgeSeconds: 3 },
          water: { temperature: 85, flowRate: 4, volumeMl: 150, autoStopOnScale: true },
          maintenance: { flushDurationSeconds: 3, flushVolumeMl: 40, preferredCleaningProfileId: "Clean", transportArmed: false },
        },
        deviceConfig: { host: "127.0.0.1", port: 8080, dontShowStartupModal: true },
      }),
      shots: [fullShot],
    });

    saveAutoBackup(fullEnvelope);
    const savedAuto = getAutoBackups();
    assert.equal(savedAuto.length, 1);
    assert.equal(savedAuto[0].envelope.compactTelemetry, true);
    assert.equal(savedAuto[0].envelope.data?.shots[0].telemetry.length, 0);

    const preview = previewBackupImport(savedAuto[0].envelope, {
      profiles: [],
      beans: [],
      shots: [fullShot],
    });
    assert.equal(preview.isCompact, true);

    const resReplace = executeBackupImport(
      savedAuto[0].envelope,
      { profiles: [], beans: [], shots: [fullShot] },
      "replace_all"
    );
    assert.equal(resReplace.success, true);
    assert.equal(resReplace.importedShots.length, 1);
    assert.equal(resReplace.importedShots[0].telemetry.length, 1, "Replace-all from compact backup must preserve matching curve");

    // Merging a complete full backup later backfills any shot whose telemetry is empty
    const strippedShot: ShotRecord = { ...fullShot, telemetry: [] };
    const mergedBackfill = mergeShots([strippedShot], [fullShot], "merge_deduplicate");
    assert.equal(mergedBackfill[0].telemetry.length, 1, "Complete backup merge must backfill empty curve");
  } finally {
    (globalThis as any).window = prevWin;
    (globalThis as any).localStorage = prevStorage;
  }
});

test("2. saveShotHistoryToStorage & executeBackupImport report quota errors instead of false success", () => {
  const prevWin = (globalThis as any).window;
  const prevStorage = (globalThis as any).localStorage;
  const existingShot = createShotRecord({ id: "existing-1", telemetry: [], profileTitle: "P1", targetDose: 18, targetYield: 36 });
  const incomingShot = createShotRecord({ id: "incoming-2", telemetry: [], profileTitle: "P2", targetDose: 19, targetYield: 38 });
  const mock = createStorageMock(new Set(["pantarhei_shot_history"]));
  (globalThis as any).window = { localStorage: mock.storage };
  (globalThis as any).localStorage = mock.storage;

  try {
    const writeRes = saveShotHistoryToStorage([incomingShot]);
    assert.equal(writeRes.ok, false);
    assert.ok(writeRes.error?.includes("QuotaExceededError"));

    const envelope: PantaRheiBackupEnvelope = buildBackupEnvelope({
      type: "full",
      settings: assembleBackupSettingsPayload({
        headerConfig: { titleText: "Cafe", subtitleText: "Test" } as any,
        clockPaletteId: "emerald",
        fluidEnabled: true,
        screensaverConfig: { enabled: true, timeoutMinutes: 10, dimmingLevel: 0.3, clockStyle: "analog" } as any,
        cockpitConfigs: {
          coffee: { dose: 18, targetYield: 36, profileId: "p1", ratioText: "1:2.0" },
          steam: { temperature: 150, flowRate: 1.2, durationSeconds: 45, autoPurge: true, autoPurgeSeconds: 3 },
          water: { temperature: 85, flowRate: 4, volumeMl: 150, autoStopOnScale: true },
          maintenance: { flushDurationSeconds: 3, flushVolumeMl: 40, preferredCleaningProfileId: "Clean", transportArmed: false },
        },
        deviceConfig: { host: "127.0.0.1", port: 8080, dontShowStartupModal: true },
      }),
      shots: [incomingShot],
    });

    const importRes = executeBackupImport(
      envelope,
      { profiles: [], beans: [], shots: [existingShot] },
      "replace_all"
    );
    assert.equal(importRes.success, false);
    assert.match(importRes.message, /Restore failed/i);
    assert.deepEqual(
      importRes.importedShots.map((s) => s.id),
      [existingShot.id],
      "Failed quota write must preserve prior shots cleanly"
    );
  } finally {
    (globalThis as any).window = prevWin;
    (globalThis as any).localStorage = prevStorage;
  }
});

test("3. assembleBackupSettingsPayload preserves non-secret equipment, PNG, DYE2 & maintenance settings and scrubs tokens", () => {
  const payload = assembleBackupSettingsPayload({
    theme: "light",
    pngCardConfig: { themeMode: "dark", showPantaRheiBrand: false } as any,
    headerConfig: { titleText: "Dojo", subtitleText: "Pull" } as any,
    clockPaletteId: "amber",
    fluidEnabled: false,
    screensaverConfig: { enabled: true, timeoutMinutes: 5, dimmingLevel: 0.2, clockStyle: "digital" } as any,
    cockpitConfigs: {
      coffee: { dose: 18, targetYield: 36, profileId: "p1", ratioText: "1:2.0" },
      steam: { temperature: 150, flowRate: 1.2, durationSeconds: 45, autoPurge: true, autoPurgeSeconds: 3 },
      water: { temperature: 85, flowRate: 4, volumeMl: 150, autoStopOnScale: true },
      maintenance: { flushDurationSeconds: 5, flushVolumeMl: 40, preferredCleaningProfileId: "Clean", transportArmed: false },
    },
    deviceConfig: { host: "10.0.0.5", port: 8080, dontShowStartupModal: true },
    equipmentInventory: { grinders: ["Lagom P64"] } as any,
    activeEquipment: { grinder: "Lagom P64" } as any,
    machineMaintenanceConfig: { descaleWarningDays: 90 } as any,
    visualizerConfig: { autoUpload: true, userToken: "secret-vis-token", username: "barista" },
    dyeConfig: { enabled: true, autoSync: true },
  });

  assert.equal(payload.theme, "light");
  assert.equal((payload.equipmentInventory as any)?.grinders?.[0], "Lagom P64");
  assert.equal((payload.activeEquipment as any)?.grinder, "Lagom P64");
  assert.equal((payload.machineMaintenanceConfig as any)?.descaleWarningDays, 90);
  assert.equal((payload.pngCardConfig as any)?.showPantaRheiBrand, false);
  assert.equal(payload.pluginSettings.dye2?.enabled, true);
  assert.equal(payload.pluginSettings.visualizer?.userToken, "");
  assert.equal(payload.pluginSettings.visualizer?.username, "barista");
});

test("4. DecaidClient stop/flush/deleteShot/visualizer handle live failures honestly and demo flush honors configured duration", async () => {
  const prevFetch = globalThis.fetch;
  const client = new DecaidClient();
  let simStopCalls = 0;
  const origSimStop = simulator.stop.bind(simulator);
  simulator.stop = () => {
    simStopCalls += 1;
    origSimStop();
  };

  try {
    (client as any).isLiveMachineConnected = true;

    // HTTP 503 on stop() must return false WITHOUT calling simulator.stop()
    globalThis.fetch = (async () => new Response("{}", { status: 503 })) as typeof fetch;
    assert.equal(await client.stop(), false);
    assert.equal(simStopCalls, 0);

    // Network rejection on stop() must also return false WITHOUT calling simulator.stop()
    globalThis.fetch = (async () => {
      throw new Error("Network down");
    }) as typeof fetch;
    assert.equal(await client.stop(), false);
    assert.equal(simStopCalls, 0);

    // HTTP 403 on startFlush() returns UL guidance; HTTP 503 returns error; deleteShot returns {ok: false}; persistVisualizerSettings returns false
    globalThis.fetch = (async () => new Response("{}", { status: 403 })) as typeof fetch;
    const ulFlush = await client.startFlush();
    assert.equal(ulFlush.ok, false);
    assert.equal(ulFlush.ulRestricted, true);
    assert.ok(ulFlush.error && ulFlush.error.length > 0);

    globalThis.fetch = (async () => new Response("{}", { status: 503 })) as typeof fetch;
    const errFlush = await client.startFlush();
    assert.equal(errFlush.ok, false);
    assert.match(errFlush.error || "", /503/);

    assert.deepEqual(await client.deleteShot("shot-1"), { ok: false });
    assert.equal(await persistVisualizerSettings("http://127.0.0.1:8080", { userToken: "x" } as any), false);

    // Offline Demo flush honors configured 8s duration instead of hardcoded 3s
    (client as any).isLiveMachineConnected = false;
    await client.updateRinseSettings({ flushDurationSeconds: 8 });
    const simFlush = await client.startFlush();
    assert.equal(simFlush.ok, true);
    assert.equal(simulator.machine.state, "rinse");

    const startedAt = (simulator as any).shotStartTime as number;
    (simulator as any).simulateRinseStep(startedAt + 3100);
    assert.equal(simulator.machine.state, "rinse", "8s demo flush must stay running at 3.1s");

    (simulator as any).simulateRinseStep(startedAt + 8100);
    assert.equal(simulator.machine.state, "idle", "8s demo flush stops once 8s elapsed");
  } finally {
    simulator.stop = origSimStop;
    simulator.stop();
    simulator.setRinseDuration(3);
    globalThis.fetch = prevFetch;
  }
});
