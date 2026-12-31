import assert from "node:assert/strict";
import { safeNum, clamp, medianOf, roundTo, formatSafeRatio } from "../src/utils/math.ts";
import { generateUUID } from "../src/utils/id.ts";
import {
  computeShotDiffRows,
  findProfileStepStartTime,
} from "../src/utils/multiShotComparison.ts";
import { resolveCompanionRoleAccess } from "../src/utils/companionRoles.ts";
import { previewBackupImport } from "../src/types/backup.ts";
import { createShotRecord } from "../src/types/shot.ts";
import { APP_VERSION } from "../src/utils/appVersion.ts";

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

console.log("✅ audit_regression_fixes.test.ts passed!");
