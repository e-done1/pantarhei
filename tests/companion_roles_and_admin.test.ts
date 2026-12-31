import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { resolveCompanionRoleAccess } from "../src/utils/companionRoles.ts";
import {
  createDeviceLinkCode,
  redeemDeviceLinkCode,
  type CompanionCatalogSnapshot,
  type CompanionIdentityRecord,
} from "../src/services/companionBridge.ts";

const makeCatalog = (adminId = "b-admin"): CompanionCatalogSnapshot => ({
  updatedAt: Date.now(),
  adminBaristaId: adminId,
  baristaRoles: [
    { id: "b-admin", name: "Idan", isAdmin: adminId === "b-admin", personId: "p-admin", qrToken: "pr:p:p-admin" },
    { id: "b-staff", name: "Maya", isAdmin: adminId === "b-staff", personId: "p-staff", qrToken: "pr:p:p-staff" },
  ],
  beans: [],
  profiles: [],
  workflows: [],
  recentShots: [],
});

test("resolveCompanionRoleAccess gates tabs & voice control by role", () => {
  const catalog = makeCatalog("b-admin");

  const guest = resolveCompanionRoleAccess(null, catalog);
  assert.deepEqual(guest.allowedTabs, ["checkin"]);
  assert.equal(guest.canUseVoiceControl, false);
  assert.equal(guest.isAdminBarista, false);

  const drinker: CompanionIdentityRecord = {
    deviceId: "dev-1",
    role: "customer",
    entityId: "c-1",
    customerId: "c-1",
    name: "John",
    qrToken: "pr:c:c-1",
    updatedAt: Date.now(),
  };
  const drinkerAccess = resolveCompanionRoleAccess(drinker, catalog);
  assert.deepEqual(drinkerAccess.allowedTabs, ["checkin", "history"]);
  assert.equal(drinkerAccess.isDrinker, true);
  assert.equal(drinkerAccess.isBarista, false);
  assert.equal(drinkerAccess.isAdminBarista, false);
  assert.equal(drinkerAccess.canUseVoiceControl, false);

  const staff: CompanionIdentityRecord = {
    deviceId: "dev-2",
    role: "both",
    entityId: "b-staff",
    baristaId: "b-staff",
    customerId: "c-staff",
    personId: "p-staff",
    name: "Maya",
    qrToken: "pr:p:p-staff",
    updatedAt: Date.now(),
  };
  const staffAccess = resolveCompanionRoleAccess(staff, catalog);
  assert.deepEqual(staffAccess.allowedTabs, ["checkin", "planner", "live", "beans", "transfer"]);
  assert.equal(staffAccess.isBarista, true);
  assert.equal(staffAccess.isAdminBarista, false);
  assert.equal(staffAccess.canUseVoiceControl, true);

  const admin: CompanionIdentityRecord = {
    deviceId: "dev-3",
    role: "both",
    entityId: "b-admin",
    baristaId: "b-admin",
    customerId: "c-admin",
    personId: "p-admin",
    name: "Idan",
    qrToken: "pr:p:p-admin",
    updatedAt: Date.now(),
  };
  const adminAccess = resolveCompanionRoleAccess(admin, catalog);
  assert.deepEqual(adminAccess.allowedTabs, ["checkin", "planner", "live", "beans", "transfer", "admin"]);
  assert.equal(adminAccess.isAdminBarista, true);
  assert.equal(adminAccess.canUseVoiceControl, true);

  // Reassigning admin rights to Maya moves Admin tab cleanly
  const reassignedCatalog = makeCatalog("b-staff");
  assert.equal(resolveCompanionRoleAccess(admin, reassignedCatalog).isAdminBarista, false);
  assert.equal(resolveCompanionRoleAccess(staff, reassignedCatalog).isAdminBarista, true);
});

test("Companion & identity modals include install banner, clear Transfer input, role gating, and enlarged QRs", () => {
  const root = process.cwd();
  const compSrc = fs.readFileSync(path.join(root, "src/components/MobileCompanionView.tsx"), "utf8");
  const baristaSrc = fs.readFileSync(path.join(root, "src/components/BaristaSwitcherModal.tsx"), "utf8");
  const summaryModalSrc = fs.readFileSync(path.join(root, "src/components/CustomerSummaryModal.tsx"), "utf8");
  const drawerSrc = fs.readFileSync(path.join(root, "src/components/CustomerDrawerModal.tsx"), "utf8");

  assert.equal(compSrc.includes("beforeinstallprompt"), true);
  assert.equal(compSrc.includes("Install PantaRhei App"), true);
  assert.equal(compSrc.includes("Receive Staged Backup from Tablet"), true);
  assert.equal(compSrc.includes("min-w-0 overflow-x-auto"), true);
  assert.equal(compSrc.includes("resolveCompanionRoleAccess"), true);
  assert.equal(compSrc.includes("handleAdminExportBackup"), true);
  assert.equal(compSrc.includes("loadAdminCustomers"), true);
  assert.equal(compSrc.includes("update_customer_profile"), true);

  // Security invariants on MobileCompanionView
  for (const forbidden of ["gwHost", "192.168.", "geminiApiKey", "startEspresso", "startSteam"]) {
    assert.equal(compSrc.includes(forbidden), false, `Forbidden string ${forbidden} in MobileCompanionView`);
  }

  // Enlarged QRs across Barista & Guest modals
  assert.equal(baristaSrc.includes("w-40 h-40"), true);
  assert.equal(summaryModalSrc.includes("w-40 h-40"), true);
  assert.equal(drawerSrc.includes("w-40 h-40"), true);

  // Naming consistency & Settings Add Drinker button
  assert.equal(compSrc.includes("Badge Avatar"), true);
  assert.equal(compSrc.includes("Dojo Badge"), false);
  const settingsSrc = fs.readFileSync(path.join(root, "src/components/SettingsModal.tsx"), "utf8");
  assert.equal(settingsSrc.includes("Add Drinker"), true);
  assert.equal(settingsSrc.includes("DeviceLinkCodeModal"), true);
  assert.equal(settingsSrc.includes("Link Phone"), true);
  assert.equal(compSrc.includes("redeemDeviceLinkCode"), true);

  // Unified single QR card with 3-option dropdown in BaristaEditorModal + Link Phone in bottom menus
  const editorSrc = fs.readFileSync(path.join(root, "src/components/BaristaEditorModal.tsx"), "utf8");
  assert.equal(editorSrc.includes("Choose QR Purpose"), true);
  assert.equal(editorSrc.includes("Link Existing Account"), true);
  assert.equal(editorSrc.includes("Barista ID Badge"), true);
  assert.equal(editorSrc.includes("New User Registration"), true);
  assert.equal(baristaSrc.includes("Link Phone"), true);
  assert.equal(summaryModalSrc.includes("Link Phone"), true);
});

test("One-time device link code is single-use, role-locked, and enforces expiry", async () => {
  const store = new Map<string, string>();
  const origLs = (globalThis as any).localStorage;
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
  };
  try {
    const rec = await createDeviceLinkCode(
      {
        role: "both",
        entityId: "b-idan",
        baristaId: "b-idan",
        customerId: "c-idan",
        personId: "p-idan",
        name: "Idan Gafni",
        qrToken: "pr:p:p-idan",
      },
      { ttlMs: 10_000 }
    );
    assert.equal(rec.code.length, 6);
    assert.match(rec.code, /^\d{6}$/, "Link code must be 6 digits");

    const first = await redeemDeviceLinkCode(rec.code, "dev-apk-1", {
      nowMs: rec.createdAt + 1000,
    });
    assert.equal(first.ok, true);
    if (first.ok) {
      assert.equal(first.identity.entityId, "b-idan");
      assert.equal(first.identity.role, "both");
      assert.equal(first.identity.deviceId, "dev-apk-1");
    }

    // Second redemption of same code must fail
    const second = await redeemDeviceLinkCode(rec.code, "dev-apk-2", {
      nowMs: rec.createdAt + 2000,
    });
    assert.equal(second.ok, false);

    // Expired code must fail
    const recExp = await createDeviceLinkCode(
      {
        role: "customer",
        entityId: "c-guest",
        customerId: "c-guest",
        name: "John",
        qrToken: "pr:c:john",
      },
      { ttlMs: 5_000 }
    );
    const expired = await redeemDeviceLinkCode(recExp.code, "dev-safari-1", {
      nowMs: recExp.createdAt + 6_000,
    });
    assert.equal(expired.ok, false);
  } finally {
    (globalThis as any).localStorage = origLs;
  }
});
