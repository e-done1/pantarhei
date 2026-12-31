import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DE1_WATER_LEVEL_MM_CORRECTION,
  DE1_WATER_TANK_MAX_ML,
  DE1_WATER_TANK_MM_TO_ML,
  WATER_REFILL_MIN_RAW_MM,
  WATER_REFILL_MAX_RAW_MM,
  WATER_STABILIZER_MAX_WINDOW_MS,
  WATER_STABILIZER_MIN_INTERVAL_MS,
  WaterLevelStabilizer,
  applyWaterLevelCorrection,
  clampRefillRawMm,
  correctedMmToRawMm,
  formatWaterLevelLabel,
  getWaterLevelSeverity,
  isWaterLevelLow,
  nextWaterDisplayUnit,
  normalizeWaterRefillPrefs,
  waterMlToMm,
  waterMlToPercent,
  waterMmToMl,
  waterMmToPercent,
} from "../src/utils/waterLevel.ts";
import {
  collectLocalSettingsBundle,
  applySettingsBundleToLocal,
} from "../src/services/settingsPersistence.ts";
import { resolveGoButtonState } from "../src/services/cockpitWorkflow.ts";
import { DecaidClient } from "../src/services/decaidConnection.ts";
import type { MachineSnapshot } from "../src/services/telemetrySimulator.ts";

test("1. Water level +5mm correction & de1app CAD lookup table conversions", () => {
  assert.equal(DE1_WATER_LEVEL_MM_CORRECTION, 5);
  assert.equal(applyWaterLevelCorrection(7), 12);
  assert.equal(applyWaterLevelCorrection(9), 14);
  assert.equal(applyWaterLevelCorrection(-3), 5);

  assert.equal(waterMmToMl(0), 0);
  assert.equal(waterMmToMl(12), DE1_WATER_TANK_MM_TO_ML[12]); // 316 ml
  assert.equal(waterMmToMl(14), DE1_WATER_TANK_MM_TO_ML[14]); // 371 ml
  assert.equal(waterMmToMl(67), DE1_WATER_TANK_MAX_ML); // 2058 ml
  assert.equal(waterMmToMl(100), DE1_WATER_TANK_MAX_ML);

  // Fractional linear interpolation between 12mm (316) and 13mm (343)
  assert.ok(Math.abs(waterMmToMl(12.5) - 329.5) < 1e-6);

  // Tank percentage checks
  assert.equal(waterMmToPercent(0), 0);
  assert.equal(waterMmToPercent(67), 100);
  assert.ok(Math.abs(waterMmToPercent(12) - (316 / 2058) * 100) < 1e-6);
  assert.equal(Math.round(waterMmToPercent(12)), 15);
  assert.equal(Math.round(waterMmToPercent(14)), 18);

  // Inverse ml -> mm & ml -> %
  assert.equal(waterMlToMm(0), 0);
  assert.equal(waterMlToMm(316), 12);
  assert.equal(waterMlToMm(2058), 67);
  assert.equal(waterMlToPercent(1029), 50);
});

test("2. WaterLevelStabilizer handles immediate seed, 5-sample 2-5s window, trimming, and refill jump", () => {
  const stabilizer = new WaterLevelStabilizer();

  // Immediate reading on first frame
  assert.equal(stabilizer.push(7, 1000), 7);
  assert.equal(stabilizer.getSampleCount(), 1);

  // Burst of 10 noisy readings within 200ms (<500ms spacing) folds into bucket 0
  for (let i = 1; i <= 10; i += 1) {
    stabilizer.push(7.5, 1000 + i * 20);
  }
  assert.equal(stabilizer.getSampleCount(), 1);
  assert.equal(stabilizer.getWindowSpanMs(), 0);

  // Spaced readings >= 500ms apart build up 5 buckets spanning >= 2000ms
  stabilizer.push(8, 1600);
  stabilizer.push(7, 2200);
  stabilizer.push(15, 2800); // Single capacitive spike (+8 mm) -> trimmed when >= 3 buckets!
  const avg5 = stabilizer.push(8, 3400);
  assert.equal(stabilizer.getSampleCount(), 5);
  assert.ok(stabilizer.getWindowSpanMs() >= 4 * WATER_STABILIZER_MIN_INTERVAL_MS);
  assert.ok(stabilizer.getWindowSpanMs() <= WATER_STABILIZER_MAX_WINDOW_MS);

  // Bucket 0 mean = (7 + 10*7.5)/11 = 82/11 ≈ 7.4545; sorted = [7, 7.4545, 8, 8, 15] -> middle 3 = (7.4545+8+8)/3 ≈ 7.818
  const expectedB0 = (7 + 10 * 7.5) / 11;
  const expectedTrimmed = (expectedB0 + 8 + 8) / 3;
  assert.ok(avg5 !== null && Math.abs(avg5 - expectedTrimmed) < 1e-6);

  // Evict stale >5s readings when new reading arrives much later
  const laterAvg = stabilizer.push(9, 10000);
  assert.equal(stabilizer.getSampleCount(), 1);
  assert.equal(laterAvg, 9);

  // Rapid sustained manual refill (>= 10mm across 2 consecutive spaced readings) locks on quickly
  stabilizer.reset();
  stabilizer.push(7, 1000);
  stabilizer.push(7, 1600);
  stabilizer.push(7, 2200);
  stabilizer.push(35, 2800); // 1st jump observation
  const snapped = stabilizer.push(36, 3400); // 2nd jump confirms refill
  assert.equal(stabilizer.getSampleCount(), 2);
  assert.equal(snapped, 35.5);

  stabilizer.reset();
  assert.equal(stabilizer.getSampleCount(), 0);
  assert.equal(stabilizer.getSmoothedRawMm(), null);
});

test("3. Low-water rules, unit cycling, and waiting/plumbed formatting", () => {
  assert.equal(nextWaterDisplayUnit("mm"), "percent");
  assert.equal(nextWaterDisplayUnit("percent"), "ml");
  assert.equal(nextWaterDisplayUnit("ml"), "mm");

  // Plumbed tank never alerts low and always renders Plumbed
  assert.equal(
    isWaterLevelLow({ hasRefillKit: true, waterLevelMm: 0, waterRefillLevelMm: 10 }),
    false
  );
  assert.equal(
    formatWaterLevelLabel({ hasRefillKit: true, waterLevelMm: 0, unit: "percent" }),
    "Plumbed"
  );

  // Live connected before first water packet -> "--" and NOT low
  assert.equal(
    isWaterLevelLow({ hasRefillKit: false, waterLevelMm: undefined, waterLevelMl: 0, isLiveConnected: true }),
    false
  );
  assert.equal(
    formatWaterLevelLabel({ hasRefillKit: false, waterLevelMm: undefined, waterLevelMl: 0, isLiveConnected: true, unit: "mm" }),
    "--"
  );

  // Corrected threshold: raw 5 + 5 = 10mm vs refill 5 + 5 = 10mm (low); raw 7 + 5 = 12mm (not low)
  assert.equal(
    isWaterLevelLow({ waterLevelMm: 10, waterRefillLevelMm: 10, isLiveConnected: true }),
    true
  );
  assert.equal(
    isWaterLevelLow({ waterLevelMm: 12, waterRefillLevelMm: 10, isLiveConnected: true }),
    false
  );

  // Live formatting across mm / % / ml (corrected 12mm -> 316ml -> 15%)
  assert.equal(
    formatWaterLevelLabel({ waterLevelMm: 12, isLiveConnected: true, unit: "mm" }),
    "12 mm"
  );
  assert.equal(
    formatWaterLevelLabel({ waterLevelMm: 12, isLiveConnected: true, unit: "percent" }),
    "15%"
  );
  assert.equal(
    formatWaterLevelLabel({ waterLevelMm: 12, isLiveConnected: true, unit: "ml" }),
    "316 ml"
  );

  // Simulator mode fallback uses ml/inverse conversion across mm / % / ml
  assert.equal(
    formatWaterLevelLabel({ waterLevelMl: 1029, isLiveConnected: false, unit: "percent" }),
    "50%"
  );
  assert.equal(
    formatWaterLevelLabel({ waterLevelMl: 316, isLiveConnected: false, unit: "mm" }),
    "12 mm"
  );
  assert.equal(
    formatWaterLevelLabel({ waterLevelMl: 1450, isLiveConnected: false, unit: "ml" }),
    "1450 ml"
  );
});

test("4. resolveGoButtonState respects live waterLevelMm, refillLevelMm, hasRefillKit, and pending connection", () => {
  const baseTelemetry = {
    isConnected: true,
    machineState: "idle" as const,
    groupTemperature: 93.0,
    targetGroupTemp: 93.0,
    steamTemperature: 150.0,
    targetSteamTemp: 150.0,
    waterLevelMl: 1250,
    isLiveConnected: true,
  };

  // Live low water blocks Go! even if waterLevelMl were stale/high
  const blocked = resolveGoButtonState(
    "coffee",
    {},
    { ...baseTelemetry, waterLevelMm: 9, waterRefillLevelMm: 10, waterLevelMl: 233 }
  );
  assert.equal(blocked.isReady, false);
  assert.equal(blocked.subLabel, "Water Low");
  assert.match(blocked.blockerReason || "", /9 mm/);

  // Plumbed refill kit bypasses water-level blocker
  const plumbed = resolveGoButtonState(
    "coffee",
    {},
    { ...baseTelemetry, waterLevelMm: 2, waterRefillLevelMm: 10, hasRefillKit: true }
  );
  assert.equal(plumbed.isReady, true);

  // Waiting for first live water packet (waterLevelMl=0, waterLevelMm=undefined) does not falsely block
  const waiting = resolveGoButtonState(
    "coffee",
    {},
    { ...baseTelemetry, waterLevelMl: 0, waterLevelMm: undefined, isLiveConnected: true }
  );
  assert.equal(waiting.isReady, true);
});

test("5. DecaidClient fixes: wsWaterLevels telemetry emit, disconnect reset, and 504 no-fake-1250ml fallback", async () => {
  const prevWindow = (globalThis as any).window;
  const prevStorage = (globalThis as any).localStorage;
  const prevWebSocket = (globalThis as any).WebSocket;
  const prevFetch = globalThis.fetch;

  const createdSockets: Array<{ url: string; onmessage: ((ev: { data: string }) => void) | null; close: () => void }> = [];

  class MockWebSocket {
    public url: string;
    public readyState = 1;
    public onopen: (() => void) | null = null;
    public onmessage: ((ev: { data: string }) => void) | null = null;
    public onclose: (() => void) | null = null;
    public onerror: (() => void) | null = null;
    constructor(url: string) {
      this.url = url;
      createdSockets.push(this as any);
    }
    close(): void {
      this.readyState = 3;
    }
    send(): void {}
  }

  const storageMap = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => storageMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storageMap.set(k, v);
    },
    removeItem: (k: string) => {
      storageMap.delete(k);
    },
  };

  // Construct before stubbing window so constructor doesn't fire background connect
  const client = new DecaidClient();

  (globalThis as any).window = {
    location: { protocol: "http:", hostname: "127.0.0.1" },
  };
  (globalThis as any).WebSocket = MockWebSocket;

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/api/v1/machine/state")) {
      return new Response(
        JSON.stringify({
          state: { state: "idle", substate: "ready" },
          groupTemperature: 93,
          targetGroupTemperature: 93,
          steamTemperature: 150,
          targetSteamTemperature: 150,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.endsWith("/api/v1/machine/waterLevels")) {
      // Simulate initial 504 timeout on connect (Bug #3)
      return new Response("Gateway Timeout", { status: 504 });
    }
    if (url.endsWith("/api/v1/machine/info")) {
      return new Response(JSON.stringify({ GHC: false, extra: { refillKit: false } }), { status: 200 });
    }
    if (url.endsWith("/api/v1/info")) {
      return new Response(JSON.stringify({ version: "0.9.0", localIp: "192.168.1.50" }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  }) as typeof fetch;

  let unsub: (() => void) | null = null;
  try {
    const snapshots: MachineSnapshot[] = [];
    unsub = client.subscribe((_pt, machine) => {
      snapshots.push(machine);
    });

    const connected = await client.connectLiveMachine("127.0.0.1", 8080);
    assert.equal(connected, true);

    // Bug #3: after 504 on /waterLevels, machineInfo has undefined mm and 0 ml (NOT fake 1250 ml!)
    assert.equal(client.getMachineInfo().waterLevelMm, undefined);
    assert.equal(client.getMachineInfo().waterLevelMl, 0);
    assert.equal(client.getWaterLevels(), null);

    // Bug #1: /ws/v1/machine/waterLevels push immediately notifies telemetry listeners with +5mm correction
    const waterWs = createdSockets.find((s) => s.url.includes("/ws/v1/machine/waterLevels"));
    assert.ok(waterWs && typeof waterWs.onmessage === "function");
    waterWs.onmessage!({
      data: JSON.stringify({ currentLevel: 7, refillLevel: 5 }),
    });

    assert.equal(snapshots.length, 1);
    assert.equal(snapshots[0].waterLevelMm, 12); // 7 + 5 mm correction
    assert.equal(snapshots[0].waterRefillLevelMm, 10); // 5 + 5 mm
    assert.equal(snapshots[0].waterLevelMl, DE1_WATER_TANK_MM_TO_ML[12]); // 316 ml

    // Bug #2: disconnectLiveMachine clears stale lastWaterLevels and waterLevelMm
    client.disconnectLiveMachine();
    assert.equal(client.getWaterLevels(), null);
    assert.equal(client.getMachineInfo().waterLevelMm, undefined);
    assert.equal(client.getMachineInfo().waterLevelMl, 0);
  } finally {
    if (unsub) unsub();
    client.disconnectLiveMachine();
    (globalThis as any).window = prevWindow;
    (globalThis as any).localStorage = prevStorage;
    (globalThis as any).WebSocket = prevWebSocket;
    globalThis.fetch = prevFetch;
  }
});

test("6. Water refill threshold clamping, prefs normalization, 2-stage severity & GO readiness", () => {
  assert.equal(clampRefillRawMm(0), WATER_REFILL_MIN_RAW_MM);
  assert.equal(clampRefillRawMm(40), WATER_REFILL_MAX_RAW_MM);
  assert.equal(clampRefillRawMm(7.6), 8);
  assert.equal(clampRefillRawMm(NaN), 5);
  assert.equal(correctedMmToRawMm(10), 5);
  assert.equal(correctedMmToRawMm(3), 0);

  const def = normalizeWaterRefillPrefs(null);
  assert.equal(def.warnSoonEnabled, true);
  assert.equal(def.warnSoonMarginMl, 150);
  const clamped = normalizeWaterRefillPrefs({
    refillRawMm: 1,
    warnSoonEnabled: false,
    warnSoonMarginMl: 999,
  });
  assert.equal(clamped.refillRawMm, WATER_REFILL_MIN_RAW_MM);
  assert.equal(clamped.warnSoonEnabled, false);
  assert.equal(clamped.warnSoonMarginMl, 400);

  // 2-stage severity checks (cutoff = 10mm tank = 261ml; margin = 150ml -> soon <= 411ml)
  assert.equal(
    getWaterLevelSeverity({ hasRefillKit: true, waterLevelMm: 0, waterRefillLevelMm: 10 }),
    "plumbed"
  );
  assert.equal(
    getWaterLevelSeverity({ isLiveConnected: true, waterLevelMm: undefined }),
    "unknown"
  );
  assert.equal(
    getWaterLevelSeverity({ isLiveConnected: true, waterLevelMm: 10, waterRefillLevelMm: 10 }),
    "low"
  );
  // 12mm corrected = 316ml <= 261 + 150 (411ml) -> amber "soon"
  assert.equal(
    getWaterLevelSeverity({
      isLiveConnected: true,
      waterLevelMm: 12,
      waterRefillLevelMm: 10,
      warnSoonEnabled: true,
      warnSoonMarginMl: 150,
    }),
    "soon"
  );
  // 18mm corrected = 481ml > 411ml -> "ok"
  assert.equal(
    getWaterLevelSeverity({
      isLiveConnected: true,
      waterLevelMm: 18,
      waterRefillLevelMm: 10,
      warnSoonEnabled: true,
      warnSoonMarginMl: 150,
    }),
    "ok"
  );
  // Disabling warnSoonEnabled suppresses "soon" above cutoff
  assert.equal(
    getWaterLevelSeverity({
      isLiveConnected: true,
      waterLevelMm: 12,
      waterRefillLevelMm: 10,
      warnSoonEnabled: false,
      warnSoonMarginMl: 150,
    }),
    "ok"
  );

  // Non-blocking invariant: GO button remains READY during "soon", blocked only on "low"
  const soonGo = resolveGoButtonState("coffee", {}, {
    isConnected: true,
    machineState: "idle",
    groupTemperature: 93,
    targetGroupTemp: 93,
    steamTemperature: 150,
    targetSteamTemp: 150,
    waterLevelMl: 316,
    waterLevelMm: 12,
    waterRefillLevelMm: 10,
    isLiveConnected: true,
    hasRefillKit: false,
  });
  assert.equal(soonGo.isReady, true, "GO button must stay ready during amber Refill Soon state");

  const lowGo = resolveGoButtonState("coffee", {}, {
    isConnected: true,
    machineState: "idle",
    groupTemperature: 93,
    targetGroupTemp: 93,
    steamTemperature: 150,
    targetSteamTemp: 150,
    waterLevelMl: 261,
    waterLevelMm: 10,
    waterRefillLevelMm: 10,
    isLiveConnected: true,
    hasRefillKit: false,
  });
  assert.equal(lowGo.isReady, false, "GO button must block when water is at/below hardware cutoff");
});

test("7. DecaidClient.setWaterRefillLevel (simulator & live POST) + settingsPersistence round-trip", async () => {
  const client = new DecaidClient();
  // Simulator mode updates local threshold cleanly
  const simRes = await client.setWaterRefillLevel(2);
  assert.equal(simRes.ok, true);
  assert.equal(simRes.appliedRawMm, WATER_REFILL_MIN_RAW_MM);
  assert.equal(client.getWaterRefillRawMm(), WATER_REFILL_MIN_RAW_MM);
  assert.equal(client.getMachineInfo().waterRefillLevelMm, WATER_REFILL_MIN_RAW_MM + DE1_WATER_LEVEL_MM_CORRECTION);

  // Live POST test
  const prevFetch = globalThis.fetch;
  const prevWindow = (globalThis as any).window;
  const prevStorage = (globalThis as any).localStorage;
  const prevWebSocket = (globalThis as any).WebSocket;
  const store = new Map<string, string>();
  const localStorageMock = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
  };
  (globalThis as any).localStorage = localStorageMock;
  (globalThis as any).window = { localStorage: localStorageMock, setTimeout, clearTimeout, dispatchEvent: () => true };
  (globalThis as any).WebSocket = class {
    public readyState = 1;
    public onopen: (() => void) | null = null;
    public onmessage: ((ev: { data: string }) => void) | null = null;
    public onclose: (() => void) | null = null;
    public onerror: (() => void) | null = null;
    close() {}
    send() {}
  };

  const postedBodies: Array<{ url: string; body: string }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === "POST" && url.endsWith("/api/v1/machine/waterLevels")) {
      postedBodies.push({ url, body: String(init.body || "") });
      return new Response(null, { status: 202 });
    }
    if (url.endsWith("/api/v1/machine/waterLevels")) {
      return new Response(JSON.stringify({ currentLevel: 17.3, refillLevel: 15 }), { status: 200 });
    }
    if (url.endsWith("/api/v1/machine/info")) {
      return new Response(JSON.stringify({ GHC: false, extra: { refillKit: false } }), { status: 200 });
    }
    if (url.endsWith("/api/v1/info")) {
      return new Response(JSON.stringify({ version: "1.0.0", localIp: "192.168.1.50" }), { status: 200 });
    }
    if (url.endsWith("/api/v1/settings")) {
      return new Response(JSON.stringify({ gatewayMode: "tracking" }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  }) as typeof fetch;

  try {
    await client.connectLiveMachine("127.0.0.1", 8080);
    const liveRes = await client.setWaterRefillLevel(5);
    assert.equal(liveRes.ok, true);
    assert.equal(liveRes.appliedRawMm, 5);
    assert.equal(postedBodies.length, 1);
    assert.deepEqual(JSON.parse(postedBodies[0].body), { refillLevel: 5 });
    assert.equal(client.getMachineInfo().waterRefillLevelMm, 10);

    // settingsPersistence round-trip
    store.set(
      "pantarhei_water_refill_prefs_v1",
      JSON.stringify({ refillRawMm: 8, warnSoonEnabled: true, warnSoonMarginMl: 200 })
    );
    const bundle = collectLocalSettingsBundle();
    assert.deepEqual(bundle.waterRefillPrefs, {
      refillRawMm: 8,
      warnSoonEnabled: true,
      warnSoonMarginMl: 200,
    });
    store.clear();
    applySettingsBundleToLocal(bundle);
    assert.deepEqual(JSON.parse(store.get("pantarhei_water_refill_prefs_v1") || "{}"), {
      refillRawMm: 8,
      warnSoonEnabled: true,
      warnSoonMarginMl: 200,
    });
  } finally {
    client.disconnectLiveMachine();
    (globalThis as any).window = prevWindow;
    (globalThis as any).localStorage = prevStorage;
    (globalThis as any).WebSocket = prevWebSocket;
    globalThis.fetch = prevFetch;
  }
});
