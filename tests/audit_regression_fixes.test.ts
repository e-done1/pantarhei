import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { safeNum, clamp, medianOf, roundTo, formatSafeRatio } from "../src/utils/math.ts";
import {
  FLUID_DOCK_SIZE_OPTIONS,
  FLUID_DOCK_OPACITY_OPTIONS,
  DEFAULT_FLUID_DOCK_CONFIG,
  normalizeFluidDockConfig,
  resolveEffectiveFluidSize,
  isFluidDockCollapsed,
  FLUID_DOCK_CONFIG_STORAGE_KEY,
} from "../src/utils/fluidDockConfig.ts";
import {
  collectLocalSettingsBundle,
  applySettingsBundleToLocal,
} from "../src/services/settingsPersistence.ts";
import { generateUUID } from "../src/utils/id.ts";
import {
  computeShotDiffRows,
  findProfileStepStartTime,
} from "../src/utils/multiShotComparison.ts";
import { resolveCompanionRoleAccess } from "../src/utils/companionRoles.ts";
import { previewBackupImport } from "../src/types/backup.ts";
import { createShotRecord } from "../src/types/shot.ts";
import { APP_VERSION } from "../src/utils/appVersion.ts";
import { computeScrollHintState } from "../src/utils/scrollHint.ts";

// 1. Shared math helpers
assert.equal(safeNum(12.5, 0), 12.5);
assert.equal(safeNum(NaN, 7), 7);
assert.equal(safeNum(Infinity, 7), 7);
assert.equal(safeNum("42.5" as any, 0), 42.5);
assert.equal(safeNum("" as any, 3), 3);

assert.equal(clamp(15, 0, 10), 10);
assert.equal(clamp(-2, 0, 10), 0);
assert.equal(clamp(5, 0, 10), 5);

assert.equal(medianOf([]), 0);
assert.equal(medianOf([9, 1, 5]), 5);
assert.equal(medianOf([10, 2, 4, 8]), 6);

assert.equal(roundTo(3.14159, 2), 3.14);
assert.equal(roundTo(18.05, 1), 18.1);

assert.equal(formatSafeRatio(18, 36), "1:2.0");
assert.equal(formatSafeRatio(0, 36), "1:—");
assert.equal(formatSafeRatio(18, 0), "1:0.0");
assert.equal(formatSafeRatio(18, -5), "1:—");

// 2. UUID helper
const u1 = generateUUID();
const u2 = generateUUID();
assert.match(u1, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
assert.notEqual(u1, u2);

// 3. createShotRecord does not fabricate fake TDS / EY / rating / tags when omitted
const bareShot = createShotRecord({
  profileTitle: "Blooming Espresso",
  targetDose: 18,
  targetYield: 36,
  telemetry: [],
});
assert.equal(bareShot.tds, undefined);
assert.equal(bareShot.ey, 0);
assert.equal(bareShot.rating, 0);
assert.deepEqual(bareShot.tags, []);

// 4. multiShotComparison: exact stepName match before substring + hasDiff when one shot is "—"
const shotA = createShotRecord({
  profileTitle: "Blooming Espresso",
  targetDose: 18,
  targetYield: 36,
  tds: 9.2,
  telemetry: [
    { timestamp: 0, timeSeconds: 0, pressure: 2, targetPressure: 2, flow: 2, targetFlow: 2, weight: 0, weightFlow: 0, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 145, puckResistance: 1, phase: "preinfusion", stepName: "Pre-Decline", channelDetected: false },
    { timestamp: 5000, timeSeconds: 5, pressure: 3, targetPressure: 3, flow: 2, targetFlow: 2, weight: 1, weightFlow: 0.2, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 145, puckResistance: 1.5, phase: "extraction", stepName: "Decline", channelDetected: false },
    { timestamp: 12000, timeSeconds: 12, pressure: 8, targetPressure: 8, flow: 2, targetFlow: 2, weight: 12, weightFlow: 1.5, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 145, puckResistance: 4, phase: "extraction", stepName: "Tail", channelDetected: false },
  ],
});
const shotB = createShotRecord({
  profileTitle: "Blooming Espresso",
  targetDose: 18,
  targetYield: 36,
  telemetry: [],
});
assert.equal(findProfileStepStartTime(shotA.telemetry, "Decline"), 5);
const diffRows = computeShotDiffRows([shotA, shotB]);
const tdsRow = diffRows.find((r) => /tds/i.test(r.label));
assert.ok(tdsRow, "Expected TDS row in computeShotDiffRows");
assert.equal(tdsRow.hasDiff, true, "Measured TDS vs '—' must be flagged as hasDiff");

// 5. companionRoles: revoke deleted barista when catalog.baristaRoles is populated, and never match by qrToken
const deletedBaristaAccess = resolveCompanionRoleAccess(
  {
    deviceId: "dev-1",
    role: "barista",
    entityId: "b-deleted",
    baristaId: "b-deleted",
    name: "Deleted Barista",
    qrToken: "pr:u:secret-token",
    updatedAt: Date.now(),
  },
  {
    updatedAt: Date.now(),
    beans: [],
    profiles: [],
    workflows: [],
    recentShots: [],
    adminBaristaId: "b-admin",
    baristaRoles: [
      { id: "b-admin", name: "Admin", isAdmin: true, qrToken: "pr:u:secret-token" } as any,
    ],
  }
);
assert.equal(deletedBaristaAccess.isBarista, false, "Deleted barista must lose barista access and not match via qrToken");
assert.equal(deletedBaristaAccess.isAdminBarista, false);
assert.deepEqual(deletedBaristaAccess.allowedTabs, ["checkin", "history"]);

// Offline / empty catalog still preserves local role fallback
const offlineBaristaAccess = resolveCompanionRoleAccess(
  {
    deviceId: "dev-2",
    role: "barista",
    entityId: "b-1",
    baristaId: "b-1",
    name: "Local Barista",
    qrToken: "pr:u:local",
    updatedAt: Date.now(),
  },
  null
);
assert.equal(offlineBaristaAccess.isBarista, true);

// 6. Companion Admin backup envelope shape validates cleanly
const sampleEnvelope = {
  format: "pantarhei_backup",
  version: 1,
  id: "backup-20261231-test",
  type: "full",
  createdAt: new Date().toISOString(),
  appVersion: APP_VERSION,
  settings: {
    headerConfig: {},
    clockPaletteId: "amber",
    fluidEnabled: false,
    screensaverConfig: {},
    cockpitConfigs: { coffee: {}, steam: {}, water: {}, maintenance: {} },
    scaleConfig: { autoTareShot: true, autoTareCup: false },
    deviceConfig: { host: "", port: 8080, dontShowStartupModal: true },
    pluginSettings: {},
  },
  data: {
    profiles: [],
    beans: [],
    shots: [],
  },
};
const preview = previewBackupImport(sampleEnvelope, { profiles: [], beans: [], shots: [] });
assert.equal(preview.isValid, true, `Expected valid backup envelope, got: ${preview.error || ""}`);

// 7. Fluid water dock config, persistence round-trip & UI wiring
assert.deepEqual(FLUID_DOCK_SIZE_OPTIONS, [18, 10, 8, 0]);
assert.deepEqual(FLUID_DOCK_OPACITY_OPTIONS, [15, 30, 45, 60, 75]);
assert.deepEqual(normalizeFluidDockConfig(null), DEFAULT_FLUID_DOCK_CONFIG);
assert.deepEqual(normalizeFluidDockConfig({ sizePercent: 10, opacityPercent: 60 }), {
  sizePercent: 10,
  opacityPercent: 60,
});
assert.deepEqual(normalizeFluidDockConfig({ sizePercent: 42, opacityPercent: 99 }), DEFAULT_FLUID_DOCK_CONFIG);
assert.equal(resolveEffectiveFluidSize(false, { sizePercent: 18, opacityPercent: 60 }), 0);
assert.equal(resolveEffectiveFluidSize(true, { sizePercent: 0, opacityPercent: 60 }), 0);
assert.equal(resolveEffectiveFluidSize(true, { sizePercent: 8, opacityPercent: 30 }), 8);
assert.deepEqual(normalizeFluidDockConfig({ sizePercent: 18, opacityPercent: 45, collapsed: true }), {
  sizePercent: 18,
  opacityPercent: 45,
  collapsed: true,
});
assert.deepEqual(normalizeFluidDockConfig({ sizePercent: 18, opacityPercent: 45, collapsed: false }), {
  sizePercent: 18,
  opacityPercent: 45,
});
assert.equal(isFluidDockCollapsed({ sizePercent: 18, opacityPercent: 45 }), false);
assert.equal(isFluidDockCollapsed({ sizePercent: 18, opacityPercent: 45, collapsed: false }), false);
assert.equal(isFluidDockCollapsed({ sizePercent: 18, opacityPercent: 45, collapsed: true }), true);

const prevLs = (globalThis as any).localStorage;
const mockMap = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => mockMap.get(k) ?? null,
  setItem: (k: string, v: string) => mockMap.set(k, v),
  removeItem: (k: string) => mockMap.delete(k),
  clear: () => mockMap.clear(),
};
try {
  mockMap.set(FLUID_DOCK_CONFIG_STORAGE_KEY, JSON.stringify({ sizePercent: 10, opacityPercent: 75, collapsed: true }));
  const bundle = collectLocalSettingsBundle();
  assert.deepEqual(bundle.fluidDockConfig, { sizePercent: 10, opacityPercent: 75, collapsed: true });
  mockMap.clear();
  applySettingsBundleToLocal(bundle);
  assert.deepEqual(JSON.parse(mockMap.get(FLUID_DOCK_CONFIG_STORAGE_KEY) || "{}"), {
    sizePercent: 10,
    opacityPercent: 75,
    collapsed: true,
  });
} finally {
  (globalThis as any).localStorage = prevLs;
}

const fluidSrc = fs.readFileSync(path.resolve(process.cwd(), "src/components/FluidBackground.tsx"), "utf8");
assert.ok(fluidSrc.includes("pointer-events-none"), "FluidBackground must stay pointer-events-none");
assert.ok(fluidSrc.includes('getContext("2d"'), "FluidBackground must use pure 2D canvas (WebView safe)");
assert.ok(fluidSrc.includes("0.075 * lap"), "FluidBackground must use calm c^2=0.075 wave propagation");
assert.ok(fluidSrc.includes("causticPattern"), "FluidBackground must include sunlit caustics rendering");
assert.ok(fluidSrc.includes("fluid-dock-drawer-toggle"), "FluidBackground must render drawer toggle button");
assert.ok(fluidSrc.includes("onToggleCollapsed"), "FluidBackground must accept onToggleCollapsed callback");
assert.ok(fluidSrc.includes("aria-expanded"), "FluidBackground drawer toggle must expose aria-expanded");

const repaintSrc = fs.readFileSync(path.resolve(process.cwd(), "src/hooks/useCanvasRepaintSignal.ts"), "utf8");
assert.ok(repaintSrc.includes('"data-theme"'), "useCanvasRepaintSignal must observe data-theme attribute changes");
const appSrc = fs.readFileSync(path.resolve(process.cwd(), "src/App.tsx"), "utf8");
assert.ok(appSrc.includes('dispatchCanvasRepaint("theme-change")'), "App must dispatch canvas repaint on theme change");

const settingsSrc = fs.readFileSync(path.resolve(process.cwd(), "src/components/SettingsModal.tsx"), "utf8");
assert.ok(settingsSrc.includes("Dock Size (Bottom %)"), "SettingsModal must expose bottom dock size control");
assert.ok(settingsSrc.includes("Water Opacity"), "SettingsModal must expose water opacity control");

const centerPaneSrc = fs.readFileSync(path.resolve(process.cwd(), "src/components/CenterStatusPane.tsx"), "utf8");
assert.ok(centerPaneSrc.includes("cockpit-steam-pill"), "CenterStatusPane must expose interactive steam pill");
assert.ok(centerPaneSrc.includes("cockpit-steam-popover"), "CenterStatusPane must render steam heater popover");
assert.ok(centerPaneSrc.includes("cockpit-steam-open-tab"), "CenterStatusPane must provide jump button to Steam tab");
assert.ok(centerPaneSrc.includes("onOpenSteamTab"), "CenterStatusPane must accept onOpenSteamTab prop");
assert.ok(appSrc.includes("onOpenSteamTab="), "App must wire onOpenSteamTab into CenterStatusPane");
assert.ok(
  appSrc.includes("resolveEffectiveSteamHeaterEnabled(newConfig, hasMilkContextRef.current)"),
  "App handleSteamConfigChange must resolve heaterMode/auto via resolveEffectiveSteamHeaterEnabled"
);

const refOverlaySrc = fs.readFileSync(
  path.resolve(process.cwd(), "src/components/ReferenceOverlayControls.tsx"),
  "utf8"
);
assert.ok(refOverlaySrc.includes("createPortal"), "RefPillAndPopover must render via portal");
assert.ok(
  refOverlaySrc.includes("computeRefPopoverPosition"),
  "RefPillAndPopover must use computeRefPopoverPosition layout solver"
);
assert.ok(
  refOverlaySrc.includes("data-ref-popover-bounds"),
  "RefPillAndPopover must query enclosing data-ref-popover-bounds"
);
assert.ok(refOverlaySrc.includes("ref-popover-panel"), "RefPillAndPopover must expose ref-popover-panel testid");
assert.equal(
  refOverlaySrc.includes("absolute right-0 top-full"),
  false,
  "RefPillAndPopover must no longer use un-clamped absolute right-0 top-full positioning"
);

assert.ok(centerPaneSrc.includes("cockpit-golden-ghost-btn"), "CenterStatusPane must expose Ghost golden shot button");
assert.ok(centerPaneSrc.includes("no-golden-shot-popover"), "CenterStatusPane must show popup when no golden shot is set");
assert.ok(centerPaneSrc.includes("no-golden-open-history-btn"), "No-golden popup must provide button to open History");
assert.ok(centerPaneSrc.includes("findGoldenShot"), "CenterStatusPane must resolve golden shot via findGoldenShot");
assert.ok(appSrc.includes("onOpenHistory="), "App must pass onOpenHistory to CenterStatusPane");

// 8. Reusable scroll-down hint helper & wiring across primary tablet panes
assert.deepEqual(
  computeScrollHintState({ scrollTop: 0, scrollHeight: 400, clientHeight: 400 }),
  { hasMoreBelow: false, hasMoreAbove: false }
);
assert.deepEqual(
  computeScrollHintState({ scrollTop: 0, scrollHeight: 800, clientHeight: 400 }),
  { hasMoreBelow: true, hasMoreAbove: false }
);
assert.deepEqual(
  computeScrollHintState({ scrollTop: 200, scrollHeight: 800, clientHeight: 400 }),
  { hasMoreBelow: true, hasMoreAbove: true }
);
assert.deepEqual(
  computeScrollHintState({ scrollTop: 395, scrollHeight: 800, clientHeight: 400 }),
  { hasMoreBelow: false, hasMoreAbove: true }
);
for (const rel of [
  "src/components/ShotHistoryDrawer.tsx",
  "src/components/LeftMenuPane.tsx",
  "src/components/SettingsModal.tsx",
  "src/components/BeanDrawer.tsx",
  "src/components/ProfileDrawer.tsx",
  "src/components/EquipmentSelectionModal.tsx",
]) {
  const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
  assert.ok(src.includes("ScrollHintArea"), `${rel} must wire ScrollHintArea`);
}

// 9. SettingsModal 2-level navigation hierarchy (4 main groups + 12 sub-tabs)
const {
  SETTINGS_GROUPS,
  getSettingsGroupForTab,
  getSubTabsForGroup,
  getDefaultTabForGroup,
} = await import("../src/utils/settingsNavigation.ts");
assert.equal(SETTINGS_GROUPS.length, 4, "SETTINGS_GROUPS must have exactly 4 primary groups");
assert.deepEqual(
  SETTINGS_GROUPS.map((g) => g.id),
  ["hardware", "cockpit", "people", "system"]
);
const allSubTabIds = SETTINGS_GROUPS.flatMap((g) => g.subTabs.map((s) => s.id));
assert.equal(allSubTabIds.length, 12, "Must expose 12 total sub-tabs");
assert.equal(new Set(allSubTabIds).size, 12, "All 12 sub-tab IDs must be unique");
assert.equal(getSettingsGroupForTab("pairing"), "hardware");
assert.equal(getSettingsGroupForTab("machine_care"), "hardware");
assert.equal(getSettingsGroupForTab("equipment"), "hardware");
assert.equal(getSettingsGroupForTab("brewing"), "cockpit");
assert.equal(getSettingsGroupForTab("appearance"), "cockpit");
assert.equal(getSettingsGroupForTab("screensaver"), "cockpit");
assert.equal(getSettingsGroupForTab("png_card"), "cockpit");
assert.equal(getSettingsGroupForTab("baristas"), "people");
assert.equal(getSettingsGroupForTab("customers"), "people");
assert.equal(getSettingsGroupForTab("plugins"), "system");
assert.equal(getSettingsGroupForTab("ai"), "system");
assert.equal(getSettingsGroupForTab("backup"), "system");
assert.equal(getSubTabsForGroup("hardware").length, 3);
assert.equal(getDefaultTabForGroup("hardware"), "pairing");
assert.ok(settingsSrc.includes('activeTab === "machine_care"'), "SettingsModal must render machine_care tab");
assert.ok(settingsSrc.includes('activeTab === "brewing"'), "SettingsModal must render brewing tab");
assert.ok(settingsSrc.includes("data-settings-group={group.id}"), "SettingsModal must render 4 group tabs");
assert.ok(settingsSrc.includes("CollapsibleSection"), "SettingsModal must use CollapsibleSection for secondary blocks");
assert.ok(
  appSrc.includes('onOpenUpdates={() => handleOpenSettingsWithTab("machine_care")}'),
  "App onOpenUpdates must route to machine_care"
);
assert.ok(
  appSrc.includes('setSettingsInitialTab("machine_care")'),
  "App water settings link must route to machine_care"
);

console.log("✅ audit_regression_fixes.test.ts passed!");
