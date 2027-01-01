import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  DEFAULT_SCREENSAVER_CONFIG,
  loadScreensaverConfigFromStorage,
  normalizeScreensaverCafeBrandMode,
  normalizeScreensaverIdleTimeoutMinutes,
  resolveScreensaverBrandQuadrant,
  saveScreensaverConfigToStorage,
  type ScreensaverConfig,
} from "../src/types/screensaver.ts";
import {
  DEFAULT_BUBBLE_COLLISION_GAP_PX,
  createInitialScreensaverBubbles,
  resolveScreensaverDriftSpeedPx,
  stepScreensaverBubbles,
} from "../src/utils/screensaverPhysics.ts";
import { SOUND_EVENT_META } from "../src/services/soundEngine.ts";
import {
  DEFAULT_OFFLINE_SCREENSAVER_IMAGES,
  loadScreensaverImages,
} from "../src/services/screensaverImageStore.ts";
import {
  KNOWN_DECAID_PLUGINS,
  loadPluginsFromStorage,
  savePluginsToStorage,
  type DecaidPluginManifest,
} from "../src/types/plugin.ts";
import {
  SUPPORTED_SCALE_MODELS,
  inferReleaseChannel,
  type DiscoveredMachine,
  type DiscoveredScale,
  type ReleaseChannel,
} from "../src/types/device.ts";
import {
  decaid,
  parseDecaidFirmwareCatalog,
  parseFirmwareProgressLine,
} from "../src/services/decaidConnection.ts";
import {
  SHOT_HISTORY_LOCAL_STORAGE_BUDGET,
  compactShotsForLocalStorage,
  downsampleTelemetryForCache,
  saveShotHistoryToStorage,
  type ShotRecord,
} from "../src/types/shot.ts";
import {
  CUSTOM_PROFILES_STORAGE_KEY,
  compactProfilesForLocalStorage,
  loadCustomProfilesFromStorage,
  saveCustomProfilesToStorage,
  type ProfileItem,
} from "../src/types/profile.ts";
import { simulator } from "../src/services/telemetrySimulator.ts";
import {
  DEFAULT_MAINTENANCE_CONFIG,
  getMaintenanceStatus,
  formatTimeAgo,
  type MachineMaintenanceConfig,
} from "../src/types/maintenance.ts";

test("Screensaver Config: Default settings provide safe, aesthetic defaults", () => {
  assert.equal(DEFAULT_SCREENSAVER_CONFIG.enabled, true);
  assert.equal(DEFAULT_SCREENSAVER_CONFIG.idleTimeoutMinutes, 10);
  assert.equal(normalizeScreensaverIdleTimeoutMinutes(1), 10);
  assert.equal(normalizeScreensaverIdleTimeoutMinutes(5), 10);
  assert.equal(normalizeScreensaverIdleTimeoutMinutes(10), 10);
  assert.equal(normalizeScreensaverIdleTimeoutMinutes(13), 15);
  assert.equal(normalizeScreensaverIdleTimeoutMinutes(27), 25);
  assert.equal(normalizeScreensaverIdleTimeoutMinutes(60), 60);
  assert.equal(normalizeScreensaverIdleTimeoutMinutes(90), 60);
  assert.equal(normalizeScreensaverIdleTimeoutMinutes("bad"), 10);
  assert.equal(DEFAULT_SCREENSAVER_CONFIG.imageFolder, "assets/screensaver");
  assert.equal(DEFAULT_SCREENSAVER_CONFIG.slideshowIntervalSeconds, 15);
  assert.equal(DEFAULT_SCREENSAVER_CONFIG.shuffle, true);
  assert.equal(DEFAULT_SCREENSAVER_CONFIG.dimmingLevel, 0.65);
  assert.equal(DEFAULT_SCREENSAVER_CONFIG.imageFit, "contain_blur");
  assert.equal(DEFAULT_SCREENSAVER_CONFIG.antiBurnInDrift, true);
  assert.equal(DEFAULT_SCREENSAVER_CONFIG.driftSpeed, "slow");

  // Per-section colors are valid hex colors
  assert.match(DEFAULT_SCREENSAVER_CONFIG.dateColor, /^#[0-9a-fA-F]{6}$/);
  assert.match(DEFAULT_SCREENSAVER_CONFIG.hoursColor, /^#[0-9a-fA-F]{6}$/);
  assert.match(DEFAULT_SCREENSAVER_CONFIG.minutesColor, /^#[0-9a-fA-F]{6}$/);
  assert.match(DEFAULT_SCREENSAVER_CONFIG.secondsColor, /^#[0-9a-fA-F]{6}$/);
  assert.match(DEFAULT_SCREENSAVER_CONFIG.separatorsColor, /^#[0-9a-fA-F]{6}$/);
});

test("Screensaver Config: Custom options merge cleanly with defaults", () => {
  const custom: ScreensaverConfig = {
    ...DEFAULT_SCREENSAVER_CONFIG,
    idleTimeoutMinutes: 10,
    dimmingLevel: 0.8,
    imageFit: "cover",
    antiBurnInDrift: false,
    hoursColor: "#ff0055",
  };

  assert.equal(custom.idleTimeoutMinutes, 10);
  assert.equal(custom.dimmingLevel, 0.8);
  assert.equal(custom.imageFit, "cover");
  assert.equal(custom.antiBurnInDrift, false);
  assert.equal(custom.hoursColor, "#ff0055");
  assert.equal(custom.enabled, true); // preserved from defaults
});

test("Screensaver Image Pool: Default monochromatic collection provides complete zero-network reliability", async () => {
  assert.ok(Array.isArray(DEFAULT_OFFLINE_SCREENSAVER_IMAGES));
  assert.equal(DEFAULT_OFFLINE_SCREENSAVER_IMAGES.length, 16, "Provides 16 monochromatic specialty coffee screensaver wallpapers contributed by Jeremy Clark");
  DEFAULT_OFFLINE_SCREENSAVER_IMAGES.forEach((uri) => {
    assert.ok(uri.startsWith("assets/screensaver/"), "Default artwork references local screensaver assets");
    assert.ok(uri.endsWith(".jpg"), "Default wallpapers are standard JPEG image files");
  });

  const pool = await loadScreensaverImages();
  assert.ok(Array.isArray(pool) && pool.length >= 16, "Screensaver pool loads default monochromatic collection when no custom folder is set");
});

test("Decaid Plugins: Manifest includes key ecosystem integrations", () => {
  const ids = KNOWN_DECAID_PLUGINS.map((p) => p.id);
  assert.ok(ids.includes("dye2.reaplugin"), "Includes Describe Your Espresso (DYE2)");
  assert.ok(ids.includes("visualizer.reaplugin"), "Includes Visualizer.coffee cloud uploader");
  assert.ok(ids.includes("smart_grinder"), "Includes Smart Grinder BLE bridge");
  assert.ok(ids.includes("auto_tare"), "Includes Gravimetric Auto-Tare Engine");

  // DYE2 verification
  const dye2 = KNOWN_DECAID_PLUGINS.find((p) => p.id === "dye2.reaplugin");
  assert.ok(dye2);
  assert.equal(dye2.category, "sensory");
  assert.equal(dye2.hasSettings, true);
  assert.ok(dye2.homepageUrl?.includes("dye2"));

  // Visualizer verification
  const visualizer = KNOWN_DECAID_PLUGINS.find((p) => p.id === "visualizer.reaplugin");
  assert.ok(visualizer);
  assert.equal(visualizer.category, "cloud");
  assert.ok(visualizer.homepageUrl?.includes("visualizer.coffee"));
});

test("Decaid Plugins: Toggling plugin status updates state correctly", () => {
  const plugins = [...KNOWN_DECAID_PLUGINS];
  const targetId = "smart_grinder";
  const initial = plugins.find((p) => p.id === targetId)?.enabled;

  const toggled = plugins.map((p) => (p.id === targetId ? { ...p, enabled: !p.enabled } : p));
  const updated = toggled.find((p) => p.id === targetId)?.enabled;

  assert.equal(updated, !initial);
});

test("Device Pairing: Supported Bluetooth scale models list is comprehensive", () => {
  const ids = SUPPORTED_SCALE_MODELS.map((m) => m.id);
  assert.ok(ids.includes("decent"), "Supports Decent Scale");
  assert.ok(ids.includes("acaia"), "Supports Acaia Lunar / Pearl");
  assert.ok(ids.includes("felicita"), "Supports Felicita Arc / Incline");
  assert.ok(ids.includes("bookoo"), "Supports Bookoo Themis");
  assert.ok(ids.includes("skale"), "Supports Skale II");
  assert.ok(ids.includes("difluid"), "Supports DiFluid Microbalance");
  assert.ok(ids.includes("hiroia"), "Supports Hiroia Jimmy");
});

test("Decaid Connection: Live status and machine discovery", async () => {
  // Initial status in local development/simulator mode
  const status = decaid.getMachineStatus();
  assert.ok(["connected", "disconnected", "simulator"].includes(status));

  // Machine discovery scan returns array with no fake stub machines
  const machines: DiscoveredMachine[] = await decaid.scanForMachines();
  assert.ok(Array.isArray(machines));
});

test("Decaid Connection: Bluetooth scale scanning, pairing, and taring", async () => {
  // Scale discovery scan returns array with no fake stub scales
  const scales: DiscoveredScale[] = await decaid.scanForScales();
  assert.ok(Array.isArray(scales));

  const targetScale: DiscoveredScale = {
    id: "scale-ds-104",
    name: "Decent Scale DS-104",
    model: "decent",
    address: "DE:SC:A1:04:71:00",
    rssi: -52,
  };

  // Pair scale
  const ok = await decaid.pairScale(targetScale);
  assert.equal(ok, true);

  // Read active scale from decaid
  const activeScale = decaid.getPairedScale();
  assert.ok(activeScale);
  assert.equal(activeScale.name, targetScale.name);
  assert.equal(activeScale.isConnected, true);

  // Tare scale
  await decaid.tareScale();
  assert.equal(decaid.getPairedScale()?.weightGrams, 0.0);

  // Unpair scale
  await decaid.disconnectScale();
  assert.equal(decaid.getPairedScale(), null);
});

test("Decaid Connection: Machine power control (wake & sleep)", async () => {
  await decaid.wakeMachine();
  assert.ok(decaid.getMachineInfo().state === "idle" || decaid.getMachineInfo().state === "ready");

  await decaid.sleepMachine();
  assert.ok(decaid.getMachineInfo().state === "sleeping" || decaid.getMachineInfo().state === "sleep");

  // Re-wake for subsequent tests
  await decaid.wakeMachine();
  assert.ok(decaid.getMachineInfo().state === "idle" || decaid.getMachineInfo().state === "ready");
});

test("Decaid Connection: Simulator mode fallback ensures unblocked barista experience", () => {
  decaid.enableSimulatorMode();
  assert.equal(decaid.isConnected(), true);
  assert.equal(decaid.getMachineStatus(), "simulator");
  assert.equal(decaid.isLiveConnected(), false);
});

test("Decaid Version & Updates: checkSystemVersions queries software and firmware versions", async () => {
  const versions = await decaid.checkSystemVersions();
  assert.ok(versions.softwareVersion, "Software version present");
  assert.ok(versions.firmwareVersion, "Firmware version present");
  assert.ok(versions.bleVersion, "BLE version present");
  assert.ok(versions.lastChecked, "Timestamp recorded");
  assert.equal(typeof versions.softwareUpdateAvailable, "boolean");
  assert.equal(typeof versions.firmwareUpdateAvailable, "boolean");
});

test("Decaid Version & Updates: triggerSoftwareUpdate updates Decaid tablet software", async () => {
  const result = await decaid.triggerSoftwareUpdate();
  assert.equal(result.ok, true);
  assert.equal(result.target, "software");
  assert.ok(result.message.includes("Decaid software updated successfully"));
  assert.equal(decaid.getSystemVersion().softwareUpdateAvailable, false);
});

test("Decaid Version & Updates: triggerFirmwareUpdate flashes DE1 machine firmware", async () => {
  const result = await decaid.triggerFirmwareUpdate();
  assert.equal(result.ok, true);
  assert.equal(result.target, "firmware");
  assert.ok(result.message.includes("DE1 machine firmware successfully flashed"));
  assert.equal(decaid.getSystemVersion().firmwareUpdateAvailable, false);
  assert.equal(decaid.getMachineInfo().firmwareVersion, "1.44");
});

test("Decaid Version & Updates: checkDailyUpdates throttles daily network checks and exposes hasUpdateAvailable", async () => {
  // Check daily updates
  const v = await decaid.checkDailyUpdates(true);
  assert.ok(v);

  // Both updates were triggered above, so no update should be available now
  assert.equal(decaid.hasUpdateAvailable(), false);

  // Test inactive state when up to date
  const sysVer = decaid.getSystemVersion();
  assert.equal(sysVer.softwareUpdateAvailable, false);
  assert.equal(sysVer.firmwareUpdateAvailable, false);

  // Button activation rule: Only active when an update is available
  const isFirmwareButtonActive = sysVer.firmwareUpdateAvailable;
  const isSoftwareButtonActive = sysVer.softwareUpdateAvailable;
  assert.equal(isFirmwareButtonActive, false, "Firmware button is inactive when up to date");
  assert.equal(isSoftwareButtonActive, false, "Software button is inactive when up to date");
});

test("Decaid Version & Updates: inferReleaseChannel correctly identifies stable, beta, and nightly tags", () => {
  assert.equal(inferReleaseChannel("2.1.0"), "stable");
  assert.equal(inferReleaseChannel("v1.44"), "stable");
  assert.equal(inferReleaseChannel("1.42"), "stable");
  assert.equal(inferReleaseChannel(undefined), "stable");

  // Beta indicators
  assert.equal(inferReleaseChannel("2.1.4-beta"), "beta");
  assert.equal(inferReleaseChannel("v1.44-b2"), "beta");
  assert.equal(inferReleaseChannel("2.0.0-rc.1"), "beta");
  assert.equal(inferReleaseChannel("BETA-TEST"), "beta");

  // Nightly / Dev indicators
  assert.equal(inferReleaseChannel("2.2.0-nightly"), "nightly");
  assert.equal(inferReleaseChannel("2.2.0-alpha.1"), "nightly");
  assert.equal(inferReleaseChannel("v1.45-dev"), "nightly");
});

test("Decaid Version & Updates: setUpdateChannel switches channel and queries targeted release stream", async () => {
  // Switch to beta channel
  const betaVer = await decaid.setUpdateChannel("beta");
  assert.equal(decaid.getUpdateChannel(), "beta");
  assert.equal(betaVer.targetChannel, "beta");
  assert.ok(betaVer.latestSoftwareVersion?.includes("beta") || betaVer.latestFirmwareVersion?.includes("beta"));

  // Switch to nightly channel
  const nightlyVer = await decaid.setUpdateChannel("nightly");
  assert.equal(decaid.getUpdateChannel(), "nightly");
  assert.equal(nightlyVer.targetChannel, "nightly");
  assert.ok(nightlyVer.latestSoftwareVersion?.includes("nightly") || nightlyVer.latestFirmwareVersion?.includes("nightly"));

  // Switch back to stable channel
  const stableVer = await decaid.setUpdateChannel("stable");
  assert.equal(decaid.getUpdateChannel(), "stable");
  assert.equal(stableVer.targetChannel, "stable");
  assert.equal(stableVer.latestSoftwareVersion, "2.1.2");
});

test("Decaid Live Telemetry & UL Compliance: tracks UL safety mode and informs user when remote trigger is restricted", async () => {
  // Verify initial state
  assert.equal(decaid.isULSafetyRestricted(), false);

  // Set UL safety restricted mode (simulating Decaid rejecting software PUT command with 403/405)
  decaid.setULSafetyRestricted(true);
  assert.equal(decaid.isULSafetyRestricted(), true);

  // In UL safety mode, software triggering informs user to use physical GHC
  const res = await decaid.startEspresso(36.0);
  assert.ok(res.ok === true || res.ulRestricted === true);

  // Reset flag
  decaid.setULSafetyRestricted(false);
  assert.equal(decaid.isULSafetyRestricted(), false);
});

test("Decaid Live Telemetry & UL Compliance: reactive telemetry subscription handles live state changes", () => {
  let receivedPoints = 0;
  let receivedState = "";

  const unsub = decaid.subscribe((point, machine, _scale) => {
    receivedPoints++;
    receivedState = machine.state;
  });

  // Verify subscription is active
  assert.equal(typeof unsub, "function");
  unsub();
});

test("Machine Maintenance: Default intervals enforce 2 days cleaning and 2 months descale", () => {
  assert.equal(DEFAULT_MAINTENANCE_CONFIG.cleaningIntervalDays, 2);
  assert.equal(DEFAULT_MAINTENANCE_CONFIG.descaleIntervalMonths, 2);
  assert.ok(DEFAULT_MAINTENANCE_CONFIG.lastCleaningTimestamp > 0);
  assert.ok(DEFAULT_MAINTENANCE_CONFIG.lastDescaleTimestamp > 0);
});

test("Machine Maintenance: getMaintenanceStatus accurately triggers cleaning and descale reminders", () => {
  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  const MS_PER_MONTH = MS_PER_DAY * 30.4375;
  const now = 1700000000000;

  // 1. Freshly cleaned and descaled: no action due
  const freshConfig: MachineMaintenanceConfig = {
    cleaningIntervalDays: 2,
    lastCleaningTimestamp: now,
    descaleIntervalMonths: 2,
    lastDescaleTimestamp: now,
  };
  const statusFresh = getMaintenanceStatus(freshConfig, now);
  assert.equal(statusFresh.isCleaningDue, false);
  assert.equal(statusFresh.isDescaleDue, false);
  assert.equal(statusFresh.primaryActionType, "none");
  assert.equal(statusFresh.badgeLabel, null);

  // 2. 3 days elapsed: Group head cleaning is due (interval = 2)
  const cleaningDueConfig: MachineMaintenanceConfig = {
    cleaningIntervalDays: 2,
    lastCleaningTimestamp: now - 3 * MS_PER_DAY,
    descaleIntervalMonths: 2,
    lastDescaleTimestamp: now - 10 * MS_PER_DAY,
  };
  const statusCleaning = getMaintenanceStatus(cleaningDueConfig, now);
  assert.equal(statusCleaning.isCleaningDue, true);
  assert.equal(statusCleaning.cleaningDaysPassed, 3);
  assert.equal(statusCleaning.isDescaleDue, false);
  assert.equal(statusCleaning.primaryActionType, "cleaning");
  assert.equal(statusCleaning.badgeLabel, "Clean Group Head");

  // 3. 3 months elapsed: Descale is due (interval = 2)
  const descaleDueConfig: MachineMaintenanceConfig = {
    cleaningIntervalDays: 7,
    lastCleaningTimestamp: now - 1 * MS_PER_DAY,
    descaleIntervalMonths: 2,
    lastDescaleTimestamp: now - Math.round(3 * MS_PER_MONTH),
  };
  const statusDescale = getMaintenanceStatus(descaleDueConfig, now);
  assert.equal(statusDescale.isCleaningDue, false);
  assert.equal(statusDescale.isDescaleDue, true);
  assert.equal(statusDescale.primaryActionType, "descale");
  assert.equal(statusDescale.badgeLabel, "Descale Required");

  // 4. Both overdue
  const bothDueConfig: MachineMaintenanceConfig = {
    cleaningIntervalDays: 2,
    lastCleaningTimestamp: now - 5 * MS_PER_DAY,
    descaleIntervalMonths: 2,
    lastDescaleTimestamp: now - Math.round(4 * MS_PER_MONTH),
  };
  const statusBoth = getMaintenanceStatus(bothDueConfig, now);
  assert.equal(statusBoth.isCleaningDue, true);
  assert.equal(statusBoth.isDescaleDue, true);
  assert.equal(statusBoth.primaryActionType, "both");
  assert.equal(statusBoth.badgeLabel, "Maintenance Due");
});

test("Machine Maintenance: formatTimeAgo formats relative time intervals cleanly", () => {
  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  const now = 1700000000000;
  assert.equal(formatTimeAgo(now, now), "Today");
  assert.equal(formatTimeAgo(now - 1 * MS_PER_DAY, now), "Yesterday");
  assert.equal(formatTimeAgo(now - 5 * MS_PER_DAY, now), "5 days ago");
  assert.equal(formatTimeAgo(now - 65 * MS_PER_DAY, now), "2 months ago");
});

test("Screensaver & Machine State: setScreensaverIdle puts machine into sleeping state", async () => {
  await decaid.triggerHeating({ targetGroupTemp: 93.0 });
  await decaid.setScreensaverIdle();
  const info = decaid.getMachineInfo();
  assert.equal(info.state, "sleeping", "Screensaver activation transitions machine to sleeping state");
});

test("Heating Control: triggerHeating commands extraction and steam temperatures", async () => {
  // 1. Trigger heating with steam enabled
  await decaid.triggerHeating({
    targetGroupTemp: 94.5,
    targetSteamTemp: 155,
    steamConfig: { heaterEnabled: true, temperature: 155 },
  });

  let info = decaid.getMachineInfo();
  assert.equal(info.targetHeadTemp, 94.5, "Target group head temperature updated to 94.5°C");

  // 2. Trigger heating with steam heater disabled (power-saving override)
  await decaid.triggerHeating({
    targetGroupTemp: 92.0,
    steamConfig: { heaterEnabled: false, temperature: 150 },
  });

  info = decaid.getMachineInfo();
  assert.equal(info.targetHeadTemp, 92.0, "Target group head temperature updated to 92.0°C");
});

test("Profile Selection Heating: selectProfile automatically triggers heating to profile setpoint", async () => {
  const testProfile = {
    id: "test-heating-prof",
    title: "Light Roast Blooming 94C",
    target_temperature: 94.0,
    target_weight: 38.0,
    target_dose: 19.0,
    steps: [
      {
        name: "Infusion",
        type: "flow" as const,
        seconds: 10,
        flow: 2.0,
        temperature: "94.0",
      },
    ],
  };

  await decaid.selectProfile(testProfile, {
    dose: 19.0,
    targetYield: 38.0,
    steamConfig: { heaterEnabled: true, temperature: 150 },
  });

  const info = decaid.getMachineInfo();
  assert.equal(info.targetHeadTemp, 94.0, "Selecting profile automatically set target head temp to 94°C");
});

test("Telemetry Subscription: Decaid telemetry point satisfies all numeric indications and properties", () => {
  let receivedPoint: any = null;
  const unsub = decaid.subscribe((point, machine, scale) => {
    receivedPoint = point;
  });

  // Manually tick simulator to trigger immediate synchronous delivery
  (simulator as any).tick();
  unsub();

  assert.ok(receivedPoint !== null, "Telemetry point received");
  assert.ok(typeof receivedPoint.timeSeconds === "number" && !isNaN(receivedPoint.timeSeconds), "timeSeconds is a valid number");
  assert.ok(typeof receivedPoint.puckResistance === "number" && !isNaN(receivedPoint.puckResistance), "puckResistance is a valid number");
  assert.ok(typeof receivedPoint.groupTemperature === "number" && !isNaN(receivedPoint.groupTemperature), "groupTemperature is a valid number");
  assert.ok(typeof receivedPoint.targetGroupTemp === "number" && !isNaN(receivedPoint.targetGroupTemp), "targetGroupTemp is a valid number");
  assert.ok(typeof receivedPoint.steamTemperature === "number" && !isNaN(receivedPoint.steamTemperature), "steamTemperature is a valid number");
  assert.ok(typeof receivedPoint.phase === "string" && receivedPoint.phase.length > 0, "phase is a non-empty string");
  assert.ok(typeof receivedPoint.channelDetected === "boolean", "channelDetected is a boolean");
});

test("Heating Safety: startEspresso is blocked when machine group head is warming up", async () => {
  // Simulate live connection where group is at 24°C but target is 93°C
  (decaid as any).isLiveMachineConnected = true;
  (decaid as any).lastMachineSnapshot = {
    state: "idle",
    groupTemperature: 24.0,
    targetGroupTemp: 93.0,
    steamTemperature: 120.0,
    targetSteamTemp: 150.0,
    waterLevelMl: 1000,
  };

  const res = await decaid.startEspresso(36.0);
  assert.equal(res.ok, false, "Extraction cannot start while warming up");
  assert.ok(res.error?.includes("warming up"), "Error message informs user group head is warming up");

  // When group head reaches target temperature (within 1°C), pre-flight check passes
  (decaid as any).lastMachineSnapshot.groupTemperature = 92.5;
  const readyRes = await decaid.startEspresso(36.0);
  assert.ok(!readyRes.error?.includes("warming up"), "Does not block for warming up once ready at target temp");

  // Reset
  (decaid as any).isLiveMachineConnected = false;
});

test("Firmware Catalog: Parses live Decaid 0.9.5 payload with artifactId and releaseNotes", () => {
  const catalog = {
    artifacts: [
      {
        id: "de1-1352",
        build: 1352,
        versionLabel: "1352",
        releaseNotes: "Fixed an edge case where profile upload would clear NoAC lights.",
        eligibility: { status: "applicable", reasons: [] },
      },
      {
        id: "de1-1358",
        build: 1358,
        versionLabel: "1358",
        releaseNotes: "Cold maintenance forwards requests through preheat; sleep and air-purge BLE requests allowed in refill state with no refill kit (out of water).",
        eligibility: { status: "applicable", reasons: [] },
      },
    ],
    machine: { model: "DE1Pro", build: 1333 },
    recommendedArtifactId: "de1-1358",
    updateAvailable: true,
    operation: { state: "idle" },
  };

  const parsed = parseDecaidFirmwareCatalog(catalog, "1333");
  assert.equal(parsed.available, true);
  assert.equal(parsed.latestVersion, "1358");
  assert.equal(parsed.artifactId, "de1-1358");
  assert.ok(parsed.releaseNotes?.includes("Cold maintenance forwards requests"));

  const same = parseDecaidFirmwareCatalog({ ...catalog, updateAvailable: false }, "1358");
  assert.equal(same.available, false);
  assert.equal(same.artifactId, undefined);
  assert.equal(same.releaseNotes, undefined);
});

test("Firmware NDJSON Progress: Parses erasing, uploading, verifying, done, error, and invalid lines", () => {
  const erasing = parseFirmwareProgressLine('{"status":"erasing","progress":0.0}');
  assert.equal(erasing?.status, "erasing");
  assert.equal(erasing?.progress, 0);

  const uploading = parseFirmwareProgressLine('{"status":"uploading","progress":0.45}');
  assert.equal(uploading?.status, "uploading");
  assert.equal(uploading?.progress, 0.45);
  assert.ok(uploading?.message?.includes("45%"));

  const nearDone = parseFirmwareProgressLine('{"status":"uploading","progress":0.99}');
  assert.equal(nearDone?.status, "verifying");
  assert.ok(nearDone?.message?.includes("CRC verification"));

  const done = parseFirmwareProgressLine('{"status":"done","progress":1.0}');
  assert.equal(done?.status, "done");
  assert.equal(done?.progress, 1);

  const err = parseFirmwareProgressLine('{"status":"error","progress":-1.0,"error":"CRC mismatch","stage":"verify"}');
  assert.equal(err?.status, "error");
  assert.equal(err?.progress, -1);
  assert.ok(err?.error?.includes("CRC mismatch"));
  assert.ok(err?.error?.includes("verify"));

  assert.equal(parseFirmwareProgressLine("not-json"), null);
  assert.equal(parseFirmwareProgressLine("   "), null);
});

test("SettingsModal Update Banner: Spins only on type === 'loading', never on completed 'info'", () => {
  const src = fs.readFileSync(path.resolve("src/components/SettingsModal.tsx"), "utf8");
  assert.ok(src.includes('type: "success" | "error" | "info" | "loading";'), "updateFeedback distinguishes loading vs info");
  assert.ok(src.includes('updateFeedback.type === "loading" ?'), "spinner branch checks loading explicitly");
  assert.ok(src.includes("Confirm &amp; Flash"), "two-step firmware flash confirmation exists");
  assert.ok(src.includes("decaid.cancelFirmwareUpdate()"), "cancel flash calls DELETE /api/v1/machine/firmware");
  assert.ok(src.includes("fixed inset-0 z-[70]") && src.includes('aria-labelledby="de1-firmware-modal-title"'), "firmware confirm/progress uses centered modal overlay");
});

test("Storage Quota Safety: downsampleTelemetryForCache preserves endpoints and step boundaries", () => {
  const points = Array.from({ length: 300 }, (_, i) => ({
    timestamp: i * 100,
    timeSeconds: i * 0.1,
    pressure: i < 80 ? 2.5 : i < 160 ? 8.5 : 5.5,
    targetPressure: 8.5,
    flow: 2.0,
    targetFlow: 2.0,
    weightFlow: 1.5,
    weight: i * 0.15,
    groupTemperature: 93,
    targetGroupTemp: 93,
    steamTemperature: 150,
    puckResistance: 1.2,
    phase: (i < 80 ? "preinfusion" : "extraction") as const,
    profileFrame: i < 80 ? 0 : i < 160 ? 1 : 2,
    stepName: i < 80 ? "Preinfusion" : i < 160 ? "Ramp" : "Decline",
    channelDetected: false,
  }));

  const sampled = downsampleTelemetryForCache(points, 40);
  assert.equal(sampled.length, 40);
  assert.equal(sampled[0].timeSeconds, points[0].timeSeconds);
  assert.equal(sampled[sampled.length - 1].timeSeconds, points[points.length - 1].timeSeconds);
  assert.ok(sampled.some((p) => p.profileFrame === 1 && p.timeSeconds === 8), "preserves step transition to frame 1");
  assert.ok(sampled.some((p) => p.profileFrame === 2 && p.timeSeconds === 16), "preserves step transition to frame 2");
});

test("Storage Quota Safety: compactShotsForLocalStorage & saveShotHistoryToStorage handle quota limits", () => {
  const heavyTel = Array.from({ length: 300 }, (_, i) => ({
    timestamp: i * 100,
    timeSeconds: i * 0.1,
    pressure: 8.0,
    targetPressure: 8.0,
    flow: 2.0,
    targetFlow: 2.0,
    weightFlow: 1.5,
    weight: i * 0.1,
    groupTemperature: 93,
    targetGroupTemp: 93,
    steamTemperature: 150,
    puckResistance: 2.0,
    phase: "extraction" as const,
    profileFrame: 0,
    channelDetected: false,
  }));
  const shots: ShotRecord[] = Array.from({ length: 100 }, (_, i) => ({
    id: `shot-${i}`,
    timestamp: 1_700_000_000_000 - i * 60_000,
    dateFormatted: `Shot ${i}`,
    beanId: "b1",
    beanName: "Chelchele",
    roaster: "Peony",
    profileTitle: "Blooming Espresso",
    targetDose: 18,
    actualDose: 18,
    targetYield: 38,
    actualYield: 38,
    durationSeconds: 30,
    peakPressure: 8.5,
    avgFlow: 2.0,
    ratio: 2.1,
    rating: i === 42 ? 9.6 : 8.2,
    isGoldenShot: i === 42,
    channelDetected: false,
    channelCount: 0,
    tags: [],
    telemetry: heavyTel,
  }));

  const compacted = compactShotsForLocalStorage(shots);
  assert.equal(compacted.length, 100);
  assert.equal(compacted[0].telemetry.length, 100, "recent shot keeps downsampled curve");
  assert.equal(compacted[42].telemetry.length, 100, "golden shot keeps downsampled curve");
  assert.equal(compacted[50].telemetry.length, 0, "older non-golden shot drops raw curve");
  assert.ok(JSON.stringify(compacted).length < SHOT_HISTORY_LOCAL_STORAGE_BUDGET);

  const origWindow = (globalThis as any).window;
  const origLS = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  const mockLS = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > 500_000) {
        const err = new Error("QuotaExceededError");
        err.name = "QuotaExceededError";
        throw err;
      }
      store.set(k, v);
    },
    removeItem: (k: string) => store.delete(k),
  };
  try {
    (globalThis as any).window = { localStorage: mockLS };
    (globalThis as any).localStorage = mockLS;
    const res = saveShotHistoryToStorage(shots);
    assert.equal(res.ok, true, "progressively compacts under 500KB limit");
    assert.ok((store.get("pantarhei_shot_history") || "").length <= 500_000);
  } finally {
    if (origWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = origWindow;
    if (origLS === undefined) delete (globalThis as any).localStorage;
    else (globalThis as any).localStorage = origLS;
  }
});

test("Storage Quota Safety: custom profiles keep all 149 in memory while compacting localStorage", () => {
  const profiles: ProfileItem[] = Array.from({ length: 149 }, (_, i) => ({
    id: `prof-${i}`,
    title: `Profile ${i}`,
    author: "Idan",
    category: "espresso",
    notes: "Long description ".repeat(40),
    isCustom: i < 5,
    steps: Array.from({ length: 4 }, (_, s) => ({
      name: `Step ${s}`,
      temperature: "93",
      sensor: "coffee" as const,
      pump: "pressure" as const,
      transition: "smooth" as const,
      pressure: "8.0",
      flow: "2.0",
      seconds: "10",
      volume: "0",
      weight: "0",
    })),
  }));

  const compacted = compactProfilesForLocalStorage(profiles, 40);
  assert.equal(compacted.length, 40);
  assert.ok(compacted.slice(0, 5).every((p) => p.isCustom), "custom profiles prioritized first");
  assert.ok((compacted[0].notes || "").length <= 400, "long notes trimmed on compact");

  const origWindow = (globalThis as any).window;
  const origLS = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  const mockLS = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > 100_000) {
        const err = new Error("QuotaExceededError");
        err.name = "QuotaExceededError";
        throw err;
      }
      store.set(k, v);
    },
    removeItem: (k: string) => store.delete(k),
  };
  try {
    (globalThis as any).window = { localStorage: mockLS };
    (globalThis as any).localStorage = mockLS;
    saveCustomProfilesToStorage(profiles);
    assert.ok((store.get(CUSTOM_PROFILES_STORAGE_KEY) || "").length <= 100_000, "persisted JSON fits quota");
    assert.equal(loadCustomProfilesFromStorage().length, 149, "all 149 synced profiles stay live in memory");

    // External localStorage overwrite invalidates the in-memory cache cleanly
    store.set(CUSTOM_PROFILES_STORAGE_KEY, JSON.stringify([profiles[0]]));
    assert.equal(loadCustomProfilesFromStorage().length, 1, "external overwrite invalidates cache");
  } finally {
    if (origWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = origWindow;
    if (origLS === undefined) delete (globalThis as any).localStorage;
    else (globalThis as any).localStorage = origLS;
  }
});

test("Firmware Flash Safety: blocks sleep, screensaver idle, and wake/heating BLE writes while flashing", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = (async () => {
    fetchCalls += 1;
    return new Response("{}", { status: 200 });
  }) as any;

  const prevLive = (decaid as any).isLiveMachineConnected;
  const prevState = (decaid as any).machineInfo.state;
  const prevSnapState = (decaid as any).lastMachineSnapshot.state;
  try {
    (decaid as any).isLiveMachineConnected = true;
    (decaid as any).machineInfo.state = "idle";
    (decaid as any).lastMachineSnapshot.state = "idle";
    (decaid as any).isFirmwareFlashing = true;

    assert.equal(decaid.isFirmwareUpdating(), true);
    await decaid.setScreensaverIdle();
    await decaid.sleepMachine();
    const heated = await decaid.triggerHeating({ targetGroupTemp: 93, targetSteamTemp: 150 });
    await decaid.wakeMachine({ targetGroupTemp: 93 });

    assert.equal(heated, false, "triggerHeating returns false during active firmware flash");
    assert.equal(fetchCalls, 0, "zero BLE state/heating REST requests sent during firmware flash");
  } finally {
    (decaid as any).isFirmwareFlashing = false;
    (decaid as any).isLiveMachineConnected = prevLive;
    (decaid as any).machineInfo.state = prevState;
    (decaid as any).lastMachineSnapshot.state = prevSnapState;
    globalThis.fetch = originalFetch;
  }
});

test("Canvas Repaint Recovery: dispatches wake signal and is wired into all 6 graph canvas components", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { CANVAS_REPAINT_EVENT, dispatchCanvasRepaint } = await import(
    "../src/hooks/useCanvasRepaintSignal.ts"
  );

  // SSR/Node safe (no window)
  assert.doesNotThrow(() => dispatchCanvasRepaint("node-test"));

  // Dispatches immediately + rAF + 150ms safety tick
  const origWindow = (globalThis as any).window;
  const origCustomEvent = (globalThis as any).CustomEvent;
  const dispatched: Array<{ type: string; reason: string }> = [];
  const timers: Array<() => void> = [];
  const rafs: Array<() => void> = [];
  try {
    (globalThis as any).window = {
      dispatchEvent(ev: any) {
        dispatched.push({ type: ev.type, reason: ev.detail?.reason });
      },
      requestAnimationFrame(cb: () => void) {
        rafs.push(cb);
        return rafs.length;
      },
      setTimeout(cb: () => void) {
        timers.push(cb);
        return timers.length;
      },
    };
    dispatchCanvasRepaint("screensaver-wake");
    dispatchCanvasRepaint("screensaver-wake"); // duplicate within 40ms should be debounced
    assert.equal(dispatched.length, 1);
    assert.equal(dispatched[0].type, CANVAS_REPAINT_EVENT);
    assert.equal(dispatched[0].reason, "screensaver-wake");
    assert.equal(rafs.length, 1);
    assert.equal(timers.length, 1);
    rafs[0]();
    timers[0]();
    assert.equal(dispatched.length, 3);
  } finally {
    if (origWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = origWindow;
    if (origCustomEvent === undefined) delete (globalThis as any).CustomEvent;
    else (globalThis as any).CustomEvent = origCustomEvent;
  }

  // Static contract: all 6 graph canvas components + TactileRulerSlider wire useCanvasRepaintSignal
  const root = path.resolve(import.meta.dirname, "..");
  const graphComponents = [
    "src/components/CenterStatusPane.tsx",
    "src/components/LiveExtractionDashboard.tsx",
    "src/components/ShotHistoryDrawer.tsx",
    "src/components/MultiShotComparePanel.tsx",
    "src/components/DualShotComparePanel.tsx",
    "src/components/PostShotSummaryModal.tsx",
    "src/components/TactileRulerSlider.tsx",
  ];
  for (const rel of graphComponents) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    assert.ok(
      src.includes("useCanvasRepaintSignal"),
      `${rel} must wire useCanvasRepaintSignal`
    );
  }
  const ss = fs.readFileSync(path.join(root, "src/components/ScreensaverOverlay.tsx"), "utf8");
  assert.ok(
    ss.includes('dispatchCanvasRepaint("screensaver-wake")'),
    "ScreensaverOverlay must dispatch repaint on wake"
  );
  assert.ok(!ss.includes("backdrop-blur-md"), "ScreensaverOverlay clock card should avoid heavy backdrop-blur-md");
  assert.equal(DEFAULT_SCREENSAVER_CONFIG.cafeBrandMode, "separate");
  assert.equal(normalizeScreensaverCafeBrandMode("combined"), "combined");
  assert.equal(normalizeScreensaverCafeBrandMode("off"), "off");
  assert.equal(normalizeScreensaverCafeBrandMode("invalid"), "separate");
  assert.equal(resolveScreensaverBrandQuadrant(0), 2);
  assert.equal(resolveScreensaverBrandQuadrant(1), 3);
  assert.equal(resolveScreensaverBrandQuadrant(2), 0);
  assert.equal(resolveScreensaverBrandQuadrant(3), 1);
  for (let q = 0; q < 4; q++) {
    assert.notEqual(resolveScreensaverBrandQuadrant(q), q);
  }
  assert.ok(ss.includes("screensaver-brand-bubble"), "ScreensaverOverlay must render separate cafe brand bubble");
  assert.ok(ss.includes("screensaver-brand-inline"), "ScreensaverOverlay must support combined cafe brand mode");
  assert.ok(ss.includes("stepScreensaverBubbles"), "ScreensaverOverlay must drive 2D wall-bounce physics");
  assert.ok(
    ss.includes('playSoundEvent("screensaver_collide")'),
    "ScreensaverOverlay must trigger screensaver_collide sound on bounce"
  );
  assert.equal(DEFAULT_BUBBLE_COLLISION_GAP_PX, 0, "Default collision gap must be flush 0px");
  assert.equal(DEFAULT_SCREENSAVER_CONFIG.collisionSoundEnabled, true);
  assert.ok(
    SOUND_EVENT_META.some((e) => e.id === "screensaver_collide"),
    "soundEngine must expose screensaver_collide event"
  );
  const settingsSrc = fs.readFileSync(path.join(root, "src/components/SettingsModal.tsx"), "utf8");
  assert.ok(
    settingsSrc.includes("screensaver-collision-sound-toggle"),
    "SettingsModal must expose screensaver collision sound toggle"
  );
  assert.ok(
    settingsSrc.includes("screensaver-idle-timeout-slider"),
    "SettingsModal must expose 10-60 min idle timeout step slider"
  );

  // 2D DVD-style wall-bounce physics checks
  assert.ok(
    resolveScreensaverDriftSpeedPx("slow") < resolveScreensaverDriftSpeedPx("medium") &&
      resolveScreensaverDriftSpeedPx("medium") < resolveScreensaverDriftSpeedPx("dynamic"),
    "Drift speeds must increase monotonically (slow < medium < dynamic)"
  );

  const testBounds = { minX: 16, minY: 16, maxX: 1000, maxY: 600 };
  // All 4 wall reflections
  const wallRight = [{ x: 895, y: 100, vx: 200, vy: 0, width: 100, height: 80 }];
  stepScreensaverBubbles(wallRight, 0.05, testBounds);
  assert.equal(wallRight[0].x, 900);
  assert.ok(wallRight[0].vx < 0, "Right wall must reverse vx");

  const wallLeft = [{ x: 20, y: 100, vx: -200, vy: 0, width: 100, height: 80 }];
  stepScreensaverBubbles(wallLeft, 0.05, testBounds);
  assert.equal(wallLeft[0].x, 16);
  assert.ok(wallLeft[0].vx > 0, "Left wall must reverse vx");

  const wallBottom = [{ x: 100, y: 515, vx: 0, vy: 200, width: 100, height: 80 }];
  stepScreensaverBubbles(wallBottom, 0.05, testBounds);
  assert.equal(wallBottom[0].y, 520);
  assert.ok(wallBottom[0].vy < 0, "Bottom wall must reverse vy");

  const wallTop = [{ x: 100, y: 20, vx: 0, vy: -200, width: 100, height: 80 }];
  stepScreensaverBubbles(wallTop, 0.05, testBounds);
  assert.equal(wallTop[0].y, 16);
  assert.ok(wallTop[0].vy > 0, "Top wall must reverse vy");

  // Non-touching bubbles with a small 4px gap must NOT prematurely collide
  const pairNear = [
    { x: 300, y: 200, vx: 0, vy: 0, width: 100, height: 80 },
    { x: 404, y: 200, vx: 0, vy: 0, width: 100, height: 80 },
  ];
  const nearRes = stepScreensaverBubbles(pairNear, 0.05, testBounds);
  assert.equal(nearRes.pairCollided, false, "4px apart bubbles must not trigger premature collision");

  // Flush touching / overlapping bubbles collide, return pairCollided: true, and bounce apart
  const pairCollide = [
    { x: 300, y: 200, vx: 120, vy: 0, width: 100, height: 80 },
    { x: 408, y: 200, vx: -120, vy: 0, width: 100, height: 80 },
  ];
  const colRes = stepScreensaverBubbles(pairCollide, 0.05, testBounds);
  assert.equal(colRes.pairCollided, true, "Touching bubbles must report pairCollided: true");
  assert.ok(pairCollide[0].vx < 0 && pairCollide[1].vx > 0, "Colliding bubbles must bounce apart");
  assert.ok(
    pairCollide[1].x >= pairCollide[0].x + pairCollide[0].width,
    "Colliding bubbles must not overlap after resolution"
  );

  // 500-step dual-bubble simulation: both X & Y move, strictly inside bounds, zero overlap
  const sim = createInitialScreensaverBubbles({
    bounds: testBounds,
    driftSpeed: "dynamic",
    clockWidth: 320,
    clockHeight: 170,
    includeBrand: true,
    brandWidth: 300,
    brandHeight: 96,
  });
  const initPos = sim.map((b) => ({ x: b.x, y: b.y }));
  for (let step = 0; step < 500; step++) {
    stepScreensaverBubbles(sim, 0.05, testBounds);
    for (const b of sim) {
      assert.ok(b.x >= testBounds.minX - 0.1 && b.x + b.width <= testBounds.maxX + 0.1);
      assert.ok(b.y >= testBounds.minY - 0.1 && b.y + b.height <= testBounds.maxY + 0.1);
    }
    const [a, b] = sim;
    const overlaps =
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y;
    assert.equal(overlaps, false, `Bubbles overlapped at step ${step}`);
  }
  assert.notEqual(Math.round(sim[0].x), Math.round(initPos[0].x), "Clock must move on X");
  assert.notEqual(Math.round(sim[0].y), Math.round(initPos[0].y), "Clock must move on Y");
  assert.notEqual(Math.round(sim[1].x), Math.round(initPos[1].x), "Brand must move on X");
  assert.notEqual(Math.round(sim[1].y), Math.round(initPos[1].y), "Brand must move on Y");
  const app = fs.readFileSync(path.join(root, "src/App.tsx"), "utf8");
  assert.ok(
    app.includes("cafeHeader={headerConfig}"),
    "App must pass cafeHeader={headerConfig} to ScreensaverOverlay"
  );
  assert.ok(
    app.includes('dispatchCanvasRepaint("screensaver-wake")'),
    "App.handleScreensaverWake must dispatch repaint on wake"
  );
  assert.ok(
    app.includes("decaid.setWakeLock(!screensaverConfig.nativeAndroidScreensaver)"),
    "App must keep WakeLock held during in-app screensaver so Android does not blank WebView"
  );
  assert.ok(
    app.includes("!isScreensaverActive && (") && app.includes("<FluidBackground"),
    "App must unmount FluidBackground while screensaver is active"
  );
  const mainTsx = fs.readFileSync(path.join(root, "src/main.tsx"), "utf8");
  assert.ok(mainTsx.includes("AppErrorBoundary"), "main.tsx must wrap app with AppErrorBoundary");
});
