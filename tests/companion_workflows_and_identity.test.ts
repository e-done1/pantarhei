import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  createBaristaAccount,
  createSharedPersonQrToken,
  derivePersonIdFromQrToken,
} from "../src/types/barista.ts";
import { createCustomerProfile } from "../src/types/customer.ts";
import { cloneBeanAsNewEntry, createNewBeanEntry } from "../src/types/bean.ts";
import { normalizePreset } from "../src/types/presets.ts";
import {
  abortDrinkRun,
  advanceToNextStage,
  DEFAULT_DRINK_WORKFLOWS,
  DEFAULT_STEAM_TIMER_PRESETS,
  getStageSummaryLabel,
  markStageFinished,
  markStageRunning,
  normalizeDrinkWorkflow,
  skipCurrentStage,
  startDrinkRun,
} from "../src/types/drinkWorkflow.ts";
import {
  parsePantaRheiQrPayload,
  resolveIdentityFromQr,
} from "../src/utils/qrScanner.ts";
import {
  buildCompanionShareUrl,
  parseCompanionSearchParams,
  publishCompanionCatalogSnapshot,
  publishCompanionLiveSnapshot,
  publishCompanionTransferPackage,
  readCompanionCatalogSnapshot,
  readCompanionLiveSnapshot,
  readCompanionTransferPackage,
} from "../src/services/companionBridge.ts";

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const orig = (globalThis as any).localStorage;
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    get length() {
      return store.size;
    },
  };
  return {
    restore: () => {
      (globalThis as any).localStorage = orig;
    },
  };
}

test("1. Unified Shared Person QR (pr:p:<id>) resolves Barista, Drinker, and Both seamlessly", () => {
  const sharedToken = createSharedPersonQrToken("idan-42");
  assert.equal(sharedToken, "pr:p:idan-42");
  assert.equal(derivePersonIdFromQrToken(sharedToken), "idan-42");

  const parsed = parsePantaRheiQrPayload(sharedToken);
  assert.equal(parsed?.kind, "person");
  assert.equal(parsed?.idPart, "idan-42");

  const barista = createBaristaAccount({
    name: "Idan",
    personId: "idan-42",
    qrToken: sharedToken,
  });
  const customer = createCustomerProfile({
    fullName: "Idan G",
    personId: "idan-42",
    qrToken: sharedToken,
    defaultWorkflowId: "wf-flat-white",
  });

  const matchAny = resolveIdentityFromQr(parsed, [barista], [customer], "any");
  assert.equal(matchAny?.effectiveRole, "both");
  assert.equal(matchAny?.barista?.id, barista.id);
  assert.equal(matchAny?.customer?.id, customer.id);

  const matchBarista = resolveIdentityFromQr(parsed, [barista], [customer], "barista");
  assert.equal(matchBarista?.effectiveRole, "barista");
  assert.equal(matchBarista?.barista?.id, barista.id);

  const matchCustomer = resolveIdentityFromQr(parsed, [barista], [customer], "customer");
  assert.equal(matchCustomer?.effectiveRole, "customer");
  assert.equal(matchCustomer?.customer?.id, customer.id);

  // Backwards compatibility with legacy tokens
  const legacyBarista = createBaristaAccount({ name: "Legacy B", id: "b-legacy" });
  const parsedLegacyB = parsePantaRheiQrPayload(legacyBarista.qrToken);
  const resolvedLegacyB = resolveIdentityFromQr(parsedLegacyB, [legacyBarista], [customer]);
  assert.equal(resolvedLegacyB?.effectiveRole, "barista");
  assert.equal(resolvedLegacyB?.barista?.id, "b-legacy");

  // Immutable printed QR cards: old pr:u:/pr:c: card MUST still resolve after linking to pr:p:
  const singleBarista = createBaristaAccount({ name: "Printed B", id: "barista-1234567890-abcdef" });
  const printedBaristaQr = singleBarista.qrToken; // pr:u:...
  const singleCustomer = createCustomerProfile({ fullName: "Printed C", id: "customer-9876543210-zyxwvu" });
  const printedCustomerQr = singleCustomer.qrToken; // pr:c:...

  const sharedAfterLink = createSharedPersonQrToken(singleBarista.id);
  const linkedBarista = { ...singleBarista, personId: singleBarista.id, qrToken: sharedAfterLink };
  const linkedCustomer = { ...singleCustomer, personId: singleBarista.id, qrToken: sharedAfterLink };

  const matchOldBaristaCard = resolveIdentityFromQr(
    parsePantaRheiQrPayload(printedBaristaQr),
    [linkedBarista],
    [linkedCustomer],
    "barista"
  );
  assert.equal(matchOldBaristaCard?.effectiveRole, "barista");
  assert.equal(matchOldBaristaCard?.barista?.id, linkedBarista.id);

  const matchOldCustomerCard = resolveIdentityFromQr(
    parsePantaRheiQrPayload(printedCustomerQr),
    [linkedBarista],
    [linkedCustomer],
    "customer"
  );
  assert.equal(matchOldCustomerCard?.effectiveRole, "customer");
  assert.equal(matchOldCustomerCard?.customer?.id, linkedCustomer.id);
});

test("2. Multi-Step Drink Workflows, 1-Tap Next Step Runner, Steam Timers & Preset Linkage", () => {
  assert.equal(DEFAULT_STEAM_TIMER_PRESETS.length >= 3, true);
  assert.equal(DEFAULT_DRINK_WORKFLOWS.length >= 3, true);

  // Clamp stages at max 3
  const oversized = normalizeDrinkWorkflow({
    id: "custom-4",
    name: "Too Long",
    drinkStyle: "custom",
    stages: [
      { id: "s1", type: "espresso", label: "Shot" },
      { id: "s2", type: "steam", label: "Milk" },
      { id: "s3", type: "hotWater", label: "Water" },
      { id: "s4", type: "flush", label: "Rinse" },
    ],
  });
  assert.equal(oversized.stages.length, 3);

  const flatWhite = DEFAULT_DRINK_WORKFLOWS.find((w) => w.id === "wf-flat-white")!;
  let run = startDrinkRun(flatWhite, 1000);
  assert.equal(run.currentStageIndex, 0);
  assert.deepEqual(run.stageStatuses, ["ready", "pending"]);

  run = markStageRunning(run);
  assert.equal(run.stageStatuses[0], "running");

  run = markStageFinished(run, 2000);
  assert.equal(run.stageStatuses[0], "completed");
  assert.equal(run.completedAt, undefined);

  run = advanceToNextStage(run, 2500);
  assert.equal(run.currentStageIndex, 1);
  assert.deepEqual(run.stageStatuses, ["completed", "ready"]);
  assert.match(getStageSummaryLabel(run.stages[1]), /Steam 200mL Milk/);

  run = skipCurrentStage(run, 3000);
  assert.deepEqual(run.stageStatuses, ["completed", "skipped"]);
  assert.equal(run.completedAt, 3000);

  const aborted = abortDrinkRun(startDrinkRun(flatWhite, 100), 200);
  assert.equal(aborted.aborted, true);
  assert.equal(aborted.completedAt, 200);

  // SimplicityPreset preserves linked workflowId & comboId
  const normalizedPreset = normalizePreset(
    {
      slotIndex: 0,
      name: "Morning Flat White",
      beanId: "b1",
      beanName: "El Diviso",
      profileId: "p1",
      profileTitle: "Londinium",
      dose: 18,
      output: 36,
      workflowId: "wf-flat-white",
      comboId: "combo-morning",
    },
    0
  );
  assert.equal(normalizedPreset?.workflowId, "wf-flat-white");
  assert.equal(normalizedPreset?.comboId, "combo-morning");
});

test("3. Companion 5-Tab URL/Transfer Round-Trips, Bean Bag Image Preservation & UL Safety Checks", async () => {
  const storage = installMemoryLocalStorage();
  try {
    const shareUrl = buildCompanionShareUrl({
      hostIp: "192.168.1.55",
      protocol: "http:",
      webPort: 27828,
      gatewayPort: 8080,
      mode: "both",
      nonce: "nonce123",
      tab: "transfer",
      transferId: "tx999",
    });
    const parsedParams = parseCompanionSearchParams(new URL(shareUrl).search);
    assert.equal(parsedParams.mode, "both");
    assert.equal(parsedParams.tab, "transfer");
    assert.equal(parsedParams.transferId, "tx999");

    await publishCompanionCatalogSnapshot({
      updatedAt: Date.now(),
      activeDose: 18.5,
      activeTargetYield: 40,
      beans: [],
      profiles: [],
      workflows: [],
      recentShots: [],
    });
    const cat = await readCompanionCatalogSnapshot();
    assert.equal(cat?.activeDose, 18.5);

    await publishCompanionLiveSnapshot({
      updatedAt: Date.now(),
      machineState: "espresso",
      isExtracting: true,
      elapsedSeconds: 12.4,
      pressureBar: 8.6,
      flowRate: 2.1,
      weightGrams: 18.2,
      targetYield: 38,
      groupTemp: 93.1,
      steamTemp: 150,
    });
    const live = await readCompanionLiveSnapshot();
    assert.equal(live?.isExtracting, true);
    assert.equal(live?.pressureBar, 8.6);

    const txRes = await publishCompanionTransferPackage({
      id: "backup-abc",
      kind: "backup",
      title: "Test Backup",
      createdAt: Date.now(),
      payload: { format: "pantarhei_backup", type: "full" },
    });
    assert.equal(txRes.id, "backup-abc");
    const txLoaded = await readCompanionTransferPackage("backup-abc");
    assert.equal(txLoaded?.title, "Test Backup");

    // Bean bag photo preserved across cloneBeanAsNewEntry
    const bean = createNewBeanEntry({
      name: "Worka",
      roaster: "Sey",
      bagImageDataUrl: "data:image/jpeg;base64,/9j/test",
    });
    const cloned = cloneBeanAsNewEntry(bean);
    assert.equal(cloned.bagImageDataUrl, "data:image/jpeg;base64,/9j/test");

    // Static privacy & UL safety audit on MobileCompanionView.tsx
    const companionSrc = fs.readFileSync(
      path.resolve("src/components/MobileCompanionView.tsx"),
      "utf8"
    );
    assert.equal(companionSrc.includes("gwHost"), false);
    assert.equal(companionSrc.includes("192.168."), false);
    assert.equal(companionSrc.includes("startEspresso"), false);
    assert.equal(companionSrc.includes("startSteam"), false);
  } finally {
    storage.restore();
  }
});

test("4. docs/TODO_ROADMAP.md removes Flow Calibration and tracks AI Key Hub & Voice Navigation", () => {
  const roadmap = fs.readFileSync(path.resolve("docs/TODO_ROADMAP.md"), "utf8");
  assert.equal(roadmap.includes("Flow Calibration"), false);
  assert.equal(roadmap.includes("flowMultiplier"), false);
  assert.match(roadmap, /Gemini \/ AI API Key Hub/i);
  assert.match(roadmap, /Voice Control & Hands-Free Navigation/i);
  assert.match(roadmap, /Future Opt-In AI Coffee Bag Label Indexing/i);
});

test("5. Mobile Companion & Shot Card unlock vertical scrolling cleanly", () => {
  const mainSrc = fs.readFileSync(path.resolve("src/main.tsx"), "utf8");
  assert.ok(
    mainSrc.includes('document.body.classList.remove("overflow-hidden", "h-screen"'),
    "main.tsx must unlock body scroll classes for mobile views"
  );
  assert.ok(
    mainSrc.includes("isShotCardView || isCompanionView"),
    "main.tsx must apply scroll unlock to both companion and shot-card views"
  );
  const companionSrc = fs.readFileSync(path.resolve("src/components/MobileCompanionView.tsx"), "utf8");
  assert.ok(
    companionSrc.includes("min-h-[100dvh]") &&
      companionSrc.includes("overflow-y-auto") &&
      companionSrc.includes("touch-pan-y"),
    "MobileCompanionView root container must allow vertical touch scrolling with 100dvh"
  );
});

test("6. Mobile Companion wires tactile Web Audio feedback & header mute toggle", () => {
  const companionSrc = fs.readFileSync(path.resolve("src/components/MobileCompanionView.tsx"), "utf8");
  for (const needle of [
    "primeSoundEngine",
    'playSoundEvent("button_click")',
    'playSoundEvent("barista_load")',
    'playSoundEvent("drinker_load")',
    'playSoundEvent("shot_start")',
    'playSoundEvent("shot_end")',
    "Volume2",
    "VolumeX",
  ]) {
    assert.ok(
      companionSrc.includes(needle),
      `MobileCompanionView must include ${needle}`
    );
  }
});
