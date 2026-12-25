import assert from "node:assert/strict";
import type { ShotRecord } from "../src/types/shot.ts";
import type { TelemetryPoint } from "../src/services/telemetrySimulator.ts";
import {
  DEFAULT_REF_ALERT_CONFIG,
  buildReferenceEnvelope,
  detectReferenceDeviations,
  makeBeanProfileKey,
  resolveReferenceShots,
  type PinnedReferenceRegistry,
} from "../src/utils/referenceEnvelope.ts";
import { computeSmartGrindRange } from "../src/utils/smartGrindRange.ts";
import {
  assembleBackupSettingsPayload,
  buildBackupEnvelope,
  executeBackupImport,
} from "../src/services/backupManager.ts";
import { DEFAULT_SOUND_PREFERENCES } from "../src/services/soundEngine.ts";
import { DEFAULT_BAR_DISPLAY_PREFS } from "../src/utils/barAudioAndDisplay.ts";
import { DEFAULT_STOP_PREDICTION_STORE } from "../src/utils/stopPrediction.ts";

function buildTelemetry(opts: {
  duration: number;
  firstDropAt: number;
  pressureAt: (t: number) => number;
  flowAt: (t: number) => number;
}): TelemetryPoint[] {
  const pts: TelemetryPoint[] = [];
  for (let i = 0; i <= opts.duration * 5; i++) {
    const t = Number((i * 0.2).toFixed(2));
    const p = opts.pressureAt(t);
    const f = opts.flowAt(t);
    pts.push({
      timestamp: 1_700_000_000_000 + i * 200,
      timeSeconds: t,
      pressure: p,
      targetPressure: 7,
      flow: f,
      targetFlow: 2,
      weightFlow: t < opts.firstDropAt ? 0 : 1.8,
      weight: t < opts.firstDropAt ? 0 : (t - opts.firstDropAt) * 1.8,
      groupTemperature: 93,
      targetGroupTemp: 93,
      steamTemperature: 155,
      puckResistance: f > 0.3 ? p / (f * f) : 0,
      phase: t < opts.firstDropAt ? "preinfusion" : "extraction",
      channelDetected: false,
    });
  }
  return pts;
}

function makeShot(id: string, tel: TelemetryPoint[], overrides: Partial<ShotRecord> = {}): ShotRecord {
  return {
    id,
    timestamp: overrides.timestamp ?? Date.now(),
    dateFormatted: "Today",
    beanId: "b1",
    beanName: "Chelchele",
    roaster: "Peony",
    profileTitle: "Blooming Espresso",
    grindSetting: "4.0",
    basket: "CB 18g",
    waterTemperature: 93,
    actualDose: 18,
    actualYield: 36,
    targetYield: 36,
    ratio: 2,
    durationSeconds: 26,
    peakPressure: 7,
    avgFlow: 2,
    rating: 9,
    channelDetected: false,
    channelCount: 0,
    tags: [],
    telemetry: tel,
    ...overrides,
  };
}

// 1. Explicit scalar currentFirstDropSeconds works identically with empty currentTelemetry
const ref1 = makeShot("r1", buildTelemetry({ duration: 26, firstDropAt: 5, pressureAt: () => 7, flowAt: () => 2 }));
const ref2 = makeShot("r2", buildTelemetry({ duration: 26, firstDropAt: 5, pressureAt: () => 7, flowAt: () => 2 }));
const scalarEnv = buildReferenceEnvelope([ref1, ref2], [], {
  mode: "auto",
  currentFirstDropSeconds: 7,
});
assert.ok(scalarEnv, "Scalar first-drop envelope should build without scanning full history");
assert.equal(scalarEnv.alignmentShiftActive, true);
assert.equal(scalarEnv.shiftedRefCurves[0].shiftSeconds, 2, "Ref at 5s must shift +2s to align to live 7s");

// 2. Sign-flip splitting: contiguous +25% spike immediately reversing into -25% collapse yields 2 distinct alerts
const swingTel = buildTelemetry({
  duration: 28,
  firstDropAt: 5,
  pressureAt: (t) => {
    if (t >= 10 && t < 12) return 9.0; // +28% above 7
    if (t >= 12 && t <= 16) return 5.0; // -28% below 7 (spaced >= 3s peak-to-peak? Let's place peak at ~15s)
    return 7.0;
  },
  flowAt: () => 2.0,
});
const swingEnv = buildReferenceEnvelope([ref1, ref2], swingTel, { mode: "auto" });
const swingAlerts = detectReferenceDeviations(swingTel, swingEnv, DEFAULT_REF_ALERT_CONFIG);
assert.equal(swingAlerts.length, 2, "Contiguous +28% -> -28% sign reversal must split into 2 alerts");
assert.ok(swingAlerts[0].deltaPct > 0, "First alert must be positive spike");
assert.ok(swingAlerts[1].deltaPct < 0, "Second alert must be negative collapse");

// 3. Smart Grind isolates brand-new 0-1000 um grinder from 20 historical 0-10 Lagom P64 shots
const legacyShots: ShotRecord[] = Array.from({ length: 20 }, (_, i) =>
  makeShot(`old-${i}`, ref1.telemetry, {
    grindSetting: (3.8 + (i % 5) * 0.1).toFixed(1),
    equipment: { grinder: "Lagom P64", tampers: [], distributors: [], wdt: [], rdt: [] },
  })
);
const newGrinderRange = computeSmartGrindRange(legacyShots, {
  activeGrinder: "Weber EG-1 Micron",
  currentValue: "450",
});
assert.ok(newGrinderRange.max >= 1000, `New 450um grinder must NOT inherit 0-12 scale (got max=${newGrinderRange.max})`);
assert.equal(newGrinderRange.step, 10, "450um grinder must use micron step=10");
assert.equal(newGrinderRange.hasCluster, false, "0 shots on new grinder must report hasCluster=false");

// 4. Backup & Restore preserves soundPrefs, refAlertConfig, pinnedRefRegistry, barDisplayPrefs, stopPredictionStore
const key = makeBeanProfileKey("Chelchele", "Blooming Espresso");
const customRefCfg = { ...DEFAULT_REF_ALERT_CONFIG, preset: "strict" as const, pressurePct: 8, flowPct: 12 };
const customPinned: PinnedReferenceRegistry = {
  [key]: { mode: "pinned", shotIds: ["r1", "r2"], updatedAt: 1_700_000_000_000 },
};
const customSound = { ...DEFAULT_SOUND_PREFERENCES, pack: "zen_woodblock" as const, volume: 45 };
const customDisplay = { ...DEFAULT_BAR_DISPLAY_PREFS, uiScalePercent: 105 };
const customStop = { ...DEFAULT_STOP_PREDICTION_STORE, lastUpdatedAt: 1_700_000_000_000 };

const settingsPayload = assembleBackupSettingsPayload({
  headerConfig: {
    cafeName: "Test Bar",
    subtitle: "Sub",
    fontFamily: "Inter",
    titleSize: "md",
    alignment: "center",
    showClocks: true,
    showBadge: true,
  } as any,
  clockPaletteId: "cyberpunk",
  fluidEnabled: true,
  screensaverConfig: {} as any,
  cockpitConfigs: {} as any,
  deviceConfig: { host: "127.0.0.1", port: 8080, dontShowStartupModal: true },
  soundPrefs: customSound,
  refAlertConfig: customRefCfg,
  pinnedRefRegistry: customPinned,
  barDisplayPrefs: customDisplay,
  stopPredictionStore: customStop,
});

const env = buildBackupEnvelope({ type: "settings", settings: settingsPayload });
const imported = executeBackupImport(env, { profiles: [], beans: [], shots: [] }, "merge_deduplicate");
assert.equal(imported.success, true);
assert.equal(imported.restoredSettings?.soundPrefs?.pack, "zen_woodblock");
assert.equal(imported.restoredSettings?.soundPrefs?.volume, 45);
assert.equal(imported.restoredSettings?.refAlertConfig?.preset, "strict");
assert.deepEqual(imported.restoredSettings?.pinnedRefRegistry?.[key]?.shotIds, ["r1", "r2"]);
assert.equal(imported.restoredSettings?.barDisplayPrefs?.uiScalePercent, 105);
assert.equal(imported.restoredSettings?.stopPredictionStore?.lastUpdatedAt, 1_700_000_000_000);

// 5. Pinned shot stays in registry even when excluding currentShotId from resolution
const resExcludingR1 = resolveReferenceShots([ref1, ref2], "Chelchele", "Blooming Espresso", {
  excludeShotId: "r1",
  registry: customPinned,
});
assert.equal(resExcludingR1.mode, "pinned");
assert.deepEqual(resExcludingR1.refShots.map((s) => s.id), ["r2"], "Excluding inspected shot r1 must only hide r1 from view");
assert.deepEqual(customPinned[key].shotIds, ["r1", "r2"], "Original shared registry must stay intact");

console.log("✅ v113_review_fixes.test.ts passed!");
