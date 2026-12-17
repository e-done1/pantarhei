import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addBagToBean,
  calculateRestDays,
  cloneBeanAsNewEntry,
  createNewBeanEntry,
  deductBeanDose,
  extractBeansFromShots,
  formatLocalDateYMD,
  parseLocalDateMidnight,
  deduplicateBeans,
  type PantaBean,
} from "../src/types/bean.ts";
import { mergeBeans, mergeShots, sanitizeBackupSettings } from "../src/types/backup.ts";
import { BeanSearchIndex } from "../src/services/beanSearch.ts";
import {
  saveBeanToDecaid,
  reconcilePostShotBeanWeight,
  addNewBagBatchToDecaid,
  parseDecaidShot,
} from "../src/services/legacyMigration.ts";
import { computeLiveResistanceRate, decaid, scaleAutoRetryDecision } from "../src/services/decaidConnection.ts";
import { deriveMachineActivity } from "../src/services/machineActivity.ts";
import { buildBackupEnvelope, executeBackupImport, saveAutoBackup, getAutoBackups, AUTO_BACKUPS_STORAGE_KEY } from "../src/services/backupManager.ts";
import { buildShotCardShareUrl, resolveShotCardGatewayBaseUrl } from "../src/services/shotCardShare.ts";
import { calculateStepLayout } from "../src/utils/stepMarkers.ts";
import { buildDecaidShotPatch, readDYE2Store } from "../src/services/dyeBridge.ts";
import { computePuckResistance } from "../src/utils/graphAnalytics.ts";
import { simulator } from "../src/services/telemetrySimulator.ts";
import { createShotRecord } from "../src/types/shot.ts";

// ---------------------------------------------------------------------------
// B1–B10: Beans Cellar Audit Regression & Bug-Hunting Tests
// ---------------------------------------------------------------------------

test("B-Audit: Local YYYY-MM-DD helpers, custom rest window, freezer label & thawedDate aging credit", () => {
  const jan10 = new Date(2026, 0, 10, 23, 55, 0);
  assert.equal(formatLocalDateYMD(jan10), "2026-01-10");
  assert.ok(parseLocalDateMidnight("2026-01-10") !== null);
  assert.equal(parseLocalDateMidnight("not-a-date"), null);

  // NaN roastDate never produces NaN restDays
  const brokenDateBean = createNewBeanEntry({
    name: "Invalid Roast Date Lot",
    roaster: "Test",
    roastDate: "invalid",
    totalGrams: 250,
    recommendedRestDays: 21,
  });
  const restInvalid = calculateRestDays(brokenDateBean, new Date(2026, 1, 1));
  assert.equal(restInvalid.daysSinceRoast, 0);
  assert.equal(restInvalid.recommendedRestDays, 21);
  assert.equal(restInvalid.status, "resting");
  assert.equal(restInvalid.daysRemainingToPeak, 21);

  // Frozen bean with custom freezer name uses resolved label
  const frozenBean = createNewBeanEntry({
    name: "Deep Frozen Gesha",
    roaster: "Apollo",
    roastDate: "2026-01-01",
    totalGrams: 250,
    isFrozen: true,
    frozenDate: "2026-01-10",
    freezerName: "Sub-Zero Chest",
    freezerTempC: -40,
  });
  const frozenRest = calculateRestDays(frozenBean, new Date(2026, 1, 10));
  assert.ok(frozenRest.storageLabel.includes("Sub-Zero Chest"));
  assert.ok(frozenRest.storageLabel.includes("-40"));

  // Thawed bean credits prior freezer time instead of claiming full calendar room-temp age
  const thawedBean: PantaBean = {
    ...frozenBean,
    isFrozen: false,
    frozenDate: "2026-01-05",
    thawedDate: "2026-02-05",
  };
  const thawedRest = calculateRestDays(thawedBean, new Date(2026, 1, 10));
  // Calendar days Jan 1 -> Feb 10 = 40d, but ~31d were frozen at -40C (50x slowdown) -> ~10.6d actual
  assert.ok(
    (thawedRest.actualAgingDays ?? 99) < 15,
    `Expected freezer credit (<15d), got ${thawedRest.actualAgingDays}`
  );
  assert.equal(thawedRest.daysSinceRoast, 40);
  assert.equal(thawedRest.status, "resting");
  assert.equal(thawedRest.actualAgeText, `${thawedRest.actualAgingDays}d actual`);
});

test("B-Audit: cloneBeanAsNewEntry omits 0-portion leak & addBagToBean only treats >0g batches as stock", () => {
  const zeroTubeSource = createNewBeanEntry({
    name: "Zero Tube Source",
    roaster: "Sey",
    totalGrams: 250,
    remainingGrams: 0,
    singleDosePortions: 0,
  });
  const cloned = cloneBeanAsNewEntry(zeroTubeSource);
  assert.equal(cloned.singleDosePortions, undefined, "Must not leak singleDosePortions: 0 onto full cloned bag");

  const emptyUnarchived: PantaBean = {
    ...zeroTubeSource,
    archived: false,
    batches: [
      { id: "b-empty", weight: 250, weightRemaining: 0, archived: false, roastDate: "2026-01-01" },
    ],
  };
  const next = addBagToBean(emptyUnarchived, { weight: 300, remainingGrams: 300, roastDate: "2026-02-01" });
  assert.equal(next.batchId, next.batches![1].id, "New bag becomes active primary when prior unarchived bag has 0g");
  assert.equal(next.batches![0].archived, true, "0g batch is auto-archived when adding a new bag");
});

test("B-Audit: deductBeanDose multi-bag rollover decrements only active supplying batch, clears 0 remaining tubes, and syncs metadata", () => {
  const b1 = createNewBeanEntry({
    id: "uuid-bean-multi",
    batchId: "bag-1",
    name: "Multi Bag Geisha",
    roaster: "April",
    roastDate: "2026-01-01",
    scaScore: 87.5,
    totalGrams: 218,
    remainingGrams: 198,
    singleDosePortions: 11,
    batches: [
      {
        id: "bag-1",
        weight: 18,
        weightRemaining: 18,
        singleDosePortions: 1,
        roastDate: "2026-01-01",
        qualityScore: 87.5,
        frozen: true,
        frozenDate: "2026-01-10",
        archived: false,
        extras: { singleDosePortions: 1, rack: "A" },
      },
      {
        id: "bag-2",
        weight: 200,
        weightRemaining: 180,
        singleDosePortions: 10,
        roastDate: "2026-01-20",
        qualityScore: 90.25,
        frozen: false,
        archived: false,
        extras: { singleDosePortions: 10, rack: "B" },
      },
    ],
  });

  const afterRollover = deductBeanDose(b1, 18, "2026-02-01T10:00:00Z");
  assert.equal(afterRollover.batchId, "bag-2");
  assert.equal(afterRollover.batches![0].singleDosePortions, 0);
  assert.equal(afterRollover.batches![0].extras?.singleDosePortions, 0);
  assert.equal(afterRollover.batches![1].singleDosePortions, 10, "Bag 2 portions must stay 10");
  assert.equal(afterRollover.singleDosePortions, 10);
  assert.equal(afterRollover.roastDate, "2026-01-20", "Rollover updates primary roastDate");
  assert.equal(afterRollover.isFrozen, false, "Rollover adopts Bag 2 unfrozen state");
  assert.equal(afterRollover.frozenDate, undefined);
  assert.equal(afterRollover.scaScore, 90.25, "Rollover adopts Bag 2 SCA score");

  // Depleting a single-batch tube lot should keep singleDosePortions consistent (0 left on bag, undefined when no active single-dose batches)
  const singleTubeBean = createNewBeanEntry({
    id: "uuid-tube-only",
    batchId: "tb-1",
    name: "Last Tube",
    roaster: "Onyx",
    totalGrams: 18,
    remainingGrams: 18,
    singleDosePortions: 1,
    batches: [{ id: "tb-1", weight: 18, weightRemaining: 18, singleDosePortions: 1, archived: false }],
  });
  const depleted = deductBeanDose(singleTubeBean, 18);
  assert.equal(depleted.remainingGrams, 0);
  assert.equal(depleted.singleDosePortions, 0);
});

test("B-Audit: mergeDuplicatePair, mergeBeans, and mergeShots preserve distinct UUID lots, metadata & annotations", () => {
  const uuid1 = "11111111-1111-4111-8111-111111111111";
  const uuid2 = "22222222-2222-4222-8222-222222222222";

  const lotJan = createNewBeanEntry({
    id: uuid1,
    name: "Worka Sakaro",
    roaster: "Sey",
    roastDate: "2026-01-05",
    weightTracked: true,
    totalGrams: 250,
    remainingGrams: 100,
  });
  const lotFeb = createNewBeanEntry({
    id: uuid2,
    name: "Worka Sakaro",
    roaster: "Sey",
    roastDate: "2026-02-05",
    weightTracked: true,
    totalGrams: 250,
    remainingGrams: 250,
  });

  // Two distinct UUID lots with different roast dates and no batchId must NOT collapse in mergeBeans
  const mergedDifferentLots = mergeBeans([lotJan], [lotFeb], "merge_deduplicate");
  assert.equal(mergedDifferentLots.length, 2, "Distinct tracked UUID lots with different roast dates must remain separate");

  // deduplicateBeans merges duplicate pair metadata cleanly & drops local-batch-* when real batches exist
  const pairMerged = deduplicateBeans([
    lotJan,
    {
      ...lotJan,
      region: "Gedeb",
      farm: "Worka Coop",
      altitude: "2,100m",
      baristaNotes: "Use 96C",
      batches: [
        { id: `local-batch-${uuid1}`, weight: 250, weightRemaining: 100, archived: false },
        { id: "real-batch-uuid", weight: 250, weightRemaining: 120, archived: false },
      ],
    },
  ])[0];
  assert.equal(pairMerged.region, "Gedeb");
  assert.equal(pairMerged.farm, "Worka Coop");
  assert.equal(pairMerged.baristaNotes, "Use 96C");
  assert.equal(pairMerged.batches?.some((b) => b.id.startsWith("local-batch-")), false);
  assert.equal(pairMerged.remainingGrams, 120);

  // mergeShots adopts newer annotation fields when shot ID already exists
  const baseShot = createShotRecord({ telemetry: [], profileTitle: "Adaptive", targetDose: 18, targetYield: 36 });
  const annotatedShot = { ...baseShot, rating: 9.5, tds: 9.8, ey: 20.1, tags: ["Jasmine"], baristaNotes: "Syrupy" };
  const mergedShots = mergeShots([baseShot], [annotatedShot], "merge_deduplicate");
  assert.equal(mergedShots.length, 1);
  assert.equal(mergedShots[0].rating, 9.5);
  assert.equal(mergedShots[0].tds, 9.8);
  assert.equal(mergedShots[0].baristaNotes, "Syrupy");
});

test("B-Audit: BeanSearchIndex handles diacritics, comma altitudes, short-token guard & roaster dedup", () => {
  const b1 = createNewBeanEntry({
    name: "São João",
    roaster: "La Cabra",
    countryOfOrigin: "Brazil",
    altitude: "1,850 - 2,100m",
    roastProfile: "Ultra-Light/Nordic",
    freezerName: "Garage Deep Freeze",
    baristaNotes: "Crème brûlée sweetness",
    isFrozen: true,
    totalGrams: 250,
  });
  const b2 = createNewBeanEntry({
    name: "Cordoba Pink Bourbon",
    roaster: "la cabra",
    countryOfOrigin: "Colombia",
    totalGrams: 250,
  });
  const idx = new BeanSearchIndex([b1, b2]);

  assert.equal(idx.search("Sao Joao").length, 1, "ASCII search matches diacritic bean name");
  assert.equal(idx.search("creme brulee").length, 1, "Searches normalized baristaNotes");
  assert.equal(idx.search("1950m").length, 1, "Parses comma-separated altitude range 1,850-2,100m");
  assert.equal(idx.search("frozen Garage").length, 1, "Indexes frozen flag and freezerName");
  assert.equal(idx.search("ultra-light").length, 1, "Indexes roastProfile");
  assert.equal(idx.search("la").length, 2, "Matches 'La Cabra' without throwing");
  assert.equal(idx.getUniqueRoasters().length, 1, "Deduplicates roasters case-insensitively");

  // extractBeansFromShots keys by name+roaster & preserves countryOfOrigin
  const shots = [
    createShotRecord({ telemetry: [], profileTitle: "P1", targetDose: 18, targetYield: 36, bean: b1 }),
    createShotRecord({ telemetry: [], profileTitle: "P1", targetDose: 18, targetYield: 36, bean: { ...b1, roaster: "Other Roaster" } }),
  ];
  const extracted = extractBeansFromShots(shots);
  assert.equal(extracted.length, 2, "Same bean name under two roasters extracts two entries");
  assert.equal(extracted[0].countryOfOrigin, "Brazil");
});

test("B-Audit: saveBeanToDecaid 404-only POST, explicit null clearing & multi-bag per-batch PUT; reconcilePostShotBeanWeight guards", async () => {
  const origFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body: any }> = [];
  const beanUuid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

  try {
    // 1. PUT HTTP 500 must NOT POST a duplicate bean
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const urlStr = String(url);
      const method = init?.method || "GET";
      calls.push({ url: urlStr, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (urlStr.endsWith(`/api/v1/beans/${beanUuid}`) && method === "PUT") {
        return { ok: false, status: 500 } as any;
      }
      return { ok: true, json: async () => ({ id: "unexpected-post" }) } as any;
    }) as any;

    const failedPutRes = await saveBeanToDecaid("http://mock:8080", createNewBeanEntry({ id: beanUuid, name: "Err Bean", roaster: "R", totalGrams: 250 }));
    assert.equal(failedPutRes, null);
    assert.equal(calls.some((c) => c.method === "POST"), false, "Must NOT fallback to POST on non-404 PUT error");

    // 2. Multi-bag PUT sends each batch's own weight/weightRemaining + explicit null for cleared fields
    calls.length = 0;
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const urlStr = String(url);
      const method = init?.method || "GET";
      calls.push({ url: urlStr, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return { ok: true, json: async () => ({ id: beanUuid }) } as any;
    }) as any;

    const multiBean = createNewBeanEntry({
      id: beanUuid,
      batchId: "b-1",
      name: "Cleared Terroir",
      roaster: "Sey",
      farm: "El Paraiso",
      cropYear: "2025",
      region: "",
      totalGrams: 400,
      remainingGrams: 250,
      batches: [
        { id: "b-1", weight: 200, weightRemaining: 50, archived: false },
        { id: "b-2", weight: 200, weightRemaining: 200, archived: false },
      ],
    });
    await saveBeanToDecaid("http://mock:8080", multiBean);
    const beanPut = calls.find((c) => c.url.endsWith(`/api/v1/beans/${beanUuid}`) && c.method === "PUT");
    assert.equal(beanPut?.body?.producer, "El Paraiso");
    assert.equal(beanPut?.body?.region, null, "Cleared region sends explicit null on PUT");
    const bag1Put = calls.find((c) => c.url.endsWith("/api/v1/bean-batches/b-1") && c.method === "PUT");
    const bag2Put = calls.find((c) => c.url.endsWith("/api/v1/bean-batches/b-2") && c.method === "PUT");
    assert.equal(bag1Put?.body?.weightRemaining, 50, "Bag 1 keeps its own 50g, not aggregate 250g");
    assert.equal(bag2Put?.body?.weightRemaining, 200, "Bag 2 keeps its own 200g");

    // 3. reconcilePostShotBeanWeight skips unweighted 0g bean & rejects 0.1g false skip
    calls.length = 0;
    const unweightedBean = createNewBeanEntry({
      id: "unweighted-slug",
      name: "Unweighted",
      roaster: "R",
      weightTracked: false,
      totalGrams: 0,
      remainingGrams: 0,
    });
    const skipped = await reconcilePostShotBeanWeight("http://mock:8080", unweightedBean, 0, 18);
    assert.equal(skipped.updatedRemotely, false);
    assert.equal(calls.length, 0, "Unweighted 0g bean makes zero Decaid calls");

    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const urlStr = String(url);
      const method = init?.method || "GET";
      calls.push({ url: urlStr, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (urlStr.endsWith("/api/v1/bean-batches/b-drift") && method === "GET") {
        return { ok: true, json: async () => ({ id: "b-drift", weight: 250, weightRemaining: 199.9 }) } as any;
      }
      return { ok: true, json: async () => ({ id: "b-drift" }) } as any;
    }) as any;
    const recDrift = await reconcilePostShotBeanWeight(
      "http://mock:8080",
      createNewBeanEntry({ id: beanUuid, batchId: "b-drift", name: "Drift", roaster: "R", totalGrams: 250, remainingGrams: 200 }),
      200,
      18
    );
    assert.equal(recDrift.remainingGrams, 182);
    const driftPut = calls.find((c) => c.url.endsWith("/api/v1/bean-batches/b-drift") && c.method === "PUT");
    assert.equal(driftPut?.body?.weightRemaining, 182, "Tiny 0.1g drift must NOT skip deducting 18g dose");

    // 4. addNewBagBatchToDecaid unarchives bean and archives 0g historical bags
    calls.length = 0;
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const urlStr = String(url);
      const method = init?.method || "GET";
      calls.push({ url: urlStr, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (urlStr.endsWith(`/api/v1/beans/${beanUuid}/batches`) && method === "POST") {
        return { ok: true, json: async () => ({ id: "new-zero-batch", weight: 250 }) } as any;
      }
      return { ok: true, json: async () => ({ id: beanUuid }) } as any;
    }) as any;
    await addNewBagBatchToDecaid(
      "http://mock:8080",
      createNewBeanEntry({ id: beanUuid, archived: true, name: "Restocked", roaster: "R", totalGrams: 250, remainingGrams: 0 }),
      { weight: 250, remainingGrams: 0 }
    );
    const unarchPut = calls.find((c) => c.url.endsWith(`/api/v1/beans/${beanUuid}`) && c.method === "PUT");
    assert.equal(unarchPut?.body?.archived, false, "addNewBagBatchToDecaid unarchives parent bean");
    const zeroBagPut = calls.find((c) => c.url.endsWith("/api/v1/bean-batches/new-zero-batch") && c.method === "PUT");
    assert.equal(zeroBagPut?.body?.archived, true, "0g historical bag is archived automatically");
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// O1–O6: Connection, Telemetry Rate, Activity & Discovery Audit Tests
// ---------------------------------------------------------------------------

test("O-Audit: computeLiveResistanceRate uses actual inter-frame dt, deriveMachineActivity & scaleAutoRetryDecision", () => {
  // 50ms inter-frame delta (fast Decaid burst) vs 200ms burst
  const r50 = computeLiveResistanceRate(4.0, 3.8, 1000, 1050);
  const r200 = computeLiveResistanceRate(4.0, 3.8, 1000, 1200);
  assert.ok(Math.abs(r50 - -4.0) < 1e-9, `0.2 drop over 0.05s = -4.0 bar/(ml/s)^2/s, got ${r50}`);
  assert.ok(Math.abs(r200 - -1.0) < 1e-9, `0.2 drop over 0.2s = -1.0 bar/(ml/s)^2/s, got ${r200}`);
  assert.equal(computeLiveResistanceRate(0, 4.0, 0, 1000), 0, "Skips initial frame when prevTimestamp is 0");

  // errorNoAC & error* substates override active operational states
  assert.deepEqual(deriveMachineActivity("espresso", "errorNoAC"), { kind: "heaterOff" });
  assert.deepEqual(deriveMachineActivity("steam", "errorTSensor"), { kind: "error", fault: "errorTSensor" });
  assert.deepEqual(deriveMachineActivity("steam", "idle"), { kind: "steam", phase: "steaming" });
  assert.deepEqual(deriveMachineActivity("steam", "puffing"), { kind: "steam", phase: "purging" });

  // scaleAutoRetryDecision
  assert.equal(
    scaleAutoRetryDecision({
      scaleConnected: false,
      retryCount: 0,
      hasScaleId: true,
      scalePowerMode: "displayOff",
      machineAsleep: true,
      inWakeGrace: false,
      hostScanning: false,
      waitCount: 0,
    }),
    "stop"
  );
  assert.equal(
    scaleAutoRetryDecision({
      scaleConnected: false,
      retryCount: 0,
      hasScaleId: true,
      scalePowerMode: "displayOff",
      machineAsleep: false,
      inWakeGrace: true,
      hostScanning: false,
      waitCount: 0,
    }),
    "wait"
  );
});

test("O-Audit: DecaidClient discovery ?connect=false, usb-hds:any guard & saveProfile error honesty", async () => {
  const origFetch = globalThis.fetch;
  const requested: Array<{ url: string; method: string; body?: any }> = [];

  try {
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const urlStr = String(url);
      const method = init?.method || "GET";
      requested.push({
        url: urlStr,
        method,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });

      if (urlStr.endsWith("/api/v1/machine/state")) {
        return { ok: true, json: async () => ({ state: { state: "idle", substate: "idle" }, groupTemperature: 93 }) } as any;
      }
      if (urlStr.includes("/api/v1/devices/scan")) {
        return { ok: true, json: async () => [] } as any;
      }
      if (urlStr.endsWith("/api/v1/devices")) {
        return {
          ok: true,
          json: async () => [
            { id: "/dev/ttyACM0", name: "DE1 USB", type: "machine", state: "disconnected" },
            { id: "AA:BB:CC:DD:EE:FF", name: "Decent Scale", type: "scale", state: "disconnected" },
          ],
        } as any;
      }
      if (urlStr.endsWith("/api/v1/profiles") && method === "POST") {
        return { ok: false, status: 500 } as any;
      }
      return { ok: true, json: async () => ({}) } as any;
    }) as any;

    await decaid.connectLiveMachine("127.0.0.1", 8080);

    // 1. scanForMachines passes ?connect=false and maps /dev/ttyACM0 to "usb"
    requested.length = 0;
    const machines = await decaid.scanForMachines();
    assert.ok(requested.some((r) => r.url.includes("/api/v1/devices/scan?connect=false")));
    assert.equal(machines[0]?.connectionType, "usb");

    // 2. Pair a scale, then scanForScales must NOT clobber connected status
    await decaid.pairScale({ id: "scale-1", name: "Decent Scale", model: "decent", address: "scale-1", rssi: -55 });
    assert.equal(decaid.getScaleStatus(), "connected");
    await decaid.scanForScales();
    assert.equal(decaid.getScaleStatus(), "connected", "scanForScales must preserve active connected scale status");

    // 3. usb-hds:any family selector must NEVER hit PUT /api/v1/devices/connect
    await decaid.disconnectScale();
    (decaid as any).preferredScaleId = "usb-hds:any";
    requested.length = 0;
    await decaid.reconnectPreferredScale({ triggerScan: false });
    assert.ok(
      requested.some((r) => r.url.includes("/api/v1/devices/scan?connect=true&connectPreferredScaleEarly=true"))
    );
    assert.equal(
      requested.some((r) => r.url.endsWith("/api/v1/devices/connect") && r.body?.deviceId === "usb-hds:any"),
      false,
      "Must NEVER pass usb-hds:any family selector to PUT /api/v1/devices/connect"
    );

    // 4. saveProfile returns ok: false on live HTTP 500
    const profRes = await decaid.saveProfile({
      id: "prof-fail",
      title: "Fail Test",
      author: "Tester",
      target_temperature: 93,
      target_weight: 36,
      steps: [],
      isCustom: true,
    });
    assert.equal(profRes.ok, false);
    assert.ok(profRes.error?.includes("500"));
  } finally {
    decaid.disconnectLiveMachine();
    globalThis.fetch = origFetch;
  }
});

test("O-Audit: silent connectLiveMachine while disconnected skips 'connecting' state & UI jump notifications", async () => {
  const origFetch = globalThis.fetch;
  const observedStatuses: string[] = [];
  decaid.disconnectLiveMachine();
  assert.equal(decaid.getMachineStatus(), "disconnected");

  const unsub = decaid.addDeviceListener(() => {
    observedStatuses.push(decaid.getMachineStatus());
  });

  try {
    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED");
    }) as any;

    // Silent background auto-reconnect while already disconnected must NOT flap through "connecting"
    const silentOk = await decaid.connectLiveMachine("127.0.0.1", 8080, { silent: true });
    assert.equal(silentOk, false);
    assert.equal(decaid.getMachineStatus(), "disconnected");
    assert.deepEqual(observedStatuses, [], "Silent retry while already disconnected emits 0 status-flap events");

    // Manual non-silent connect must still transition through "connecting" -> "disconnected"
    const manualOk = await decaid.connectLiveMachine("127.0.0.1", 8080);
    assert.equal(manualOk, false);
    assert.equal(observedStatuses[0], "connecting");
    assert.equal(observedStatuses[observedStatuses.length - 1], "disconnected");
  } finally {
    unsub();
    decaid.disconnectLiveMachine();
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// G1–G14: Backup, Share URL, Step Markers, DYE2 & Simulator Tests
// ---------------------------------------------------------------------------

test("G-Audit: Settings-only replace_all backup preserves library, scrubs tokens, and strips auto-backup telemetry", () => {
  const secretToken = "vis-super-secret-token";
  const settings: any = {
    headerConfig: { enabled: true, text: "Test", fontFamily: "sans-serif", fontSize: 24, color: "#fff", letterSpacing: 1, subtitleText: "", subtitleColor: "#ccc" },
    clockPaletteId: "cyberpunk",
    fluidEnabled: true,
    screensaverConfig: { enabled: true, idleTimeoutMinutes: 10, slideshowIntervalSeconds: 15, showClock: true, dimmingLevel: 0.3, antiBurnInDrift: true, driftSpeed: "slow", shuffle: false, imageFolder: "" },
    cockpitConfigs: { coffee: {}, steam: {}, water: {}, maintenance: {} },
    scaleConfig: { autoTareShot: true, autoTareCup: false },
    deviceConfig: { host: "localhost", port: 8080, dontShowStartupModal: true },
    pluginSettings: { visualizer: { userToken: secretToken, autoUpload: true, visibility: "private" } },
  };

  const sanitized = sanitizeBackupSettings(settings);
  assert.equal(sanitized.pluginSettings.visualizer.userToken, "", "sanitizeBackupSettings must scrub userToken");
  assert.equal(settings.pluginSettings.visualizer.userToken, secretToken, "Input settings object must not be mutated");

  const bean = createNewBeanEntry({ name: "Keep Bean", roaster: "Keep Roaster", totalGrams: 250 });
  const shot = createShotRecord({
    telemetry: [
      { timestamp: 1, timeSeconds: 1, pressure: 9, targetPressure: 9, flow: 2, targetFlow: 2, weightFlow: 1.8, weight: 2, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 150, puckResistance: 2.25, phase: "extraction", channelDetected: false },
    ],
    profileTitle: "Keep Profile",
    targetDose: 18,
    targetYield: 36,
    bean,
  });

  const settingsEnv = buildBackupEnvelope({ type: "settings", settings });
  assert.equal(settingsEnv.settings.pluginSettings.visualizer.userToken, "");

  // Settings-only restore under replace_all MUST NOT wipe profiles, beans, or shots
  const restored = executeBackupImport(
    settingsEnv,
    {
      profiles: [{ id: "p1", title: "Keep Profile", author: "A", target_temperature: 93, target_weight: 36, steps: [], isCustom: true }],
      beans: [bean],
      shots: [shot],
    },
    "replace_all"
  );
  assert.equal(restored.success, true);
  assert.equal(restored.importedProfiles.length, 1);
  assert.equal(restored.importedBeans.length, 1);
  assert.equal(restored.importedShots.length, 1);

  // saveAutoBackup strips telemetry arrays when window/localStorage is present
  const prevWin = (globalThis as any).window;
  const prevLs = (globalThis as any).localStorage;
  const mem = new Map<string, string>();
  try {
    (globalThis as any).window = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
    };
    const fullEnv = buildBackupEnvelope({ type: "full", settings, profiles: [], beans: [bean], shots: [shot] });
    saveAutoBackup(fullEnv);
    const saved = getAutoBackups();
    assert.equal(saved.length, 1);
    assert.equal(saved[0].envelope.data?.shots[0].telemetry.length, 0, "Auto-backup must strip telemetry points");
    mem.delete(AUTO_BACKUPS_STORAGE_KEY);
  } finally {
    (globalThis as any).window = prevWin;
    (globalThis as any).localStorage = prevLs;
  }
});

test("G-Audit: IPv6 & port-80/443 share URLs, stepMarkers firstIsActive, DYE2 extras & Simulator tank clamping", async () => {
  // Share URL IPv6 bracketing & port-80/443 omission
  const urlPort80 = buildShotCardShareUrl({ hostIp: "192.168.1.50", protocol: "http:", webPort: 80 });
  assert.equal(urlPort80.startsWith("http://192.168.1.50/?"), true);
  const urlIpv6 = buildShotCardShareUrl({ hostIp: "fd00::42", protocol: "https:", webPort: 443 });
  assert.equal(urlIpv6.startsWith("https://[fd00::42]/?"), true);
  assert.equal(resolveShotCardGatewayBaseUrl("?gw=8080", "fd00::42"), "http://[fd00::42]:8080");

  // stepMarkers firstIsActive false on historical shots and multi-step live shots
  const multiStepLayout = calculateStepLayout({
    stepMarkers: [
      { timeSeconds: 0, name: "Fill" },
      { timeSeconds: 5, name: "Infuse" },
    ],
    padLeft: 40,
    plotW: 400,
    padTop: 20,
    plotH: 200,
    finalTime: 28,
    maxSeconds: 30,
    measureTextWidth: (t) => t.length * 6,
    isLive: false,
  });
  assert.equal(multiStepLayout.firstStep?.isActive, false);

  const singleHistoricalLayout = calculateStepLayout({
    stepMarkers: [{ timeSeconds: 0, name: "Fill" }],
    padLeft: 40,
    plotW: 400,
    padTop: 20,
    plotH: 200,
    finalTime: 28,
    maxSeconds: 30,
    measureTextWidth: (t) => t.length * 6,
    isLive: false,
  });
  assert.equal(singleHistoricalLayout.firstStep?.isActive, false, "Completed shot single step must NOT render as active");

  // DYE2 buildDecaidShotPatch preserves beanBatchId & extras; readDYE2Store sends GET without Content-Type
  const parsed = parseDecaidShot({
    id: "shot-dye-1",
    timestamp: "2026-02-01T12:00:00Z",
    workflow: { name: "Adaptive", context: { coffeeName: "Worka", beanBatchId: "batch-xyz" } },
    annotations: { actualDoseWeight: 18, actualYield: 36, enjoyment: 8.5, extras: { customFlag: 42 } },
  });
  assert.ok(parsed);
  assert.equal(parsed.beanBatchId, "batch-xyz");
  const patch = buildDecaidShotPatch(parsed);
  assert.equal(patch.workflow?.context?.beanBatchId, "batch-xyz");
  assert.equal((patch.annotations.extras as any)?.customFlag, 42);

  const origFetch = globalThis.fetch;
  try {
    let seenHeaders: any;
    globalThis.fetch = (async (_u: any, init?: RequestInit) => {
      seenHeaders = init?.headers;
      return { ok: true, json: async () => [] } as any;
    }) as any;
    await readDYE2Store("http://mock:8080", "equipment");
    assert.equal(seenHeaders, undefined, "GET readDYE2Store should not force Content-Type header");
  } finally {
    globalThis.fetch = origFetch;
  }

  // Simulator clamps waterLevelMl >= 0 and guards resistance spikes
  const prevWater = simulator.machine.waterLevelMl;
  try {
    simulator.machine.waterLevelMl = 0.05;
    (simulator as any).simulateSteamStep();
    assert.equal(simulator.machine.waterLevelMl >= 0, true);
    simulator.machine.waterLevelMl = 0.1;
    (simulator as any).simulateWaterStep();
    assert.equal(simulator.machine.waterLevelMl >= 0, true);
    assert.equal(computePuckResistance(8.5, 0.1), 0);
  } finally {
    simulator.stop();
    simulator.machine.waterLevelMl = prevWater;
  }
});
