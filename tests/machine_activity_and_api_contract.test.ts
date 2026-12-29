import assert from "node:assert/strict";
import { test } from "node:test";
import {
  deriveMachineActivity,
  isWarmingActivity,
  isHeaterOffActivity,
  isBrewingActivity,
  isActiveOpActivity,
  activityBadgeLabel,
  parseShotLifecycle,
} from "../src/services/machineActivity.ts";
import { sanitizeProfileForRea } from "../src/types/profile.ts";
import {
  DYE2_PLUGIN_ID,
  normalizeEnjoymentScore,
  formatShotForDYE,
  syncShotToDYE,
  readDYE2Store,
} from "../src/services/dyeBridge.ts";
import {
  setDecaidPluginEnabled,
  KNOWN_DECAID_PLUGINS,
} from "../src/types/plugin.ts";
import {
  DecaidClient,
  computeLiveResistanceRate,
  exitDecaidSkin,
  parseDecaidAppUpdateState,
  parseDecaidFirmwareCatalog,
  scaleAutoRetryDecision,
} from "../src/services/decaidConnection.ts";

test("deriveMachineActivity: maps all 20 Decaid states, substates, and predicates", () => {
  const states = [
    "booting",
    "busy",
    "idle",
    "sleeping",
    "heating",
    "preheating",
    "espresso",
    "hotWater",
    "flush",
    "steam",
    "steamRinse",
    "skipStep",
    "cleaning",
    "descaling",
    "calibration",
    "selfTest",
    "airPurge",
    "needsWater",
    "error",
    "fwUpgrade",
    "schedIdle",
    "disconnected",
    null,
  ];

  const substates = [
    "idle",
    "preparingForShot",
    "preinfusion",
    "pouring",
    "pouringDone",
    "cleaningStart",
    "cleaingGroup",
    "cleaningGroup",
    "cleanSoaking",
    "cleaningSteam",
    "pausedSteam",
    "puffing",
    "refillStopped",
    "errorNaN",
    "errorTSensor",
    "errorNoAC",
  ];

  for (const state of states) {
    for (const substate of substates) {
      const activity = deriveMachineActivity(state, substate);
      assert.ok(activity && activity.kind, `Expected valid activity for ${state}/${substate}`);
      assert.equal(typeof activityBadgeLabel(activity), "string");
    }
  }

  // Specific critical edge cases
  const heaterOff = deriveMachineActivity("idle", "errorNoAC");
  assert.deepEqual(heaterOff, { kind: "heaterOff" });
  assert.equal(isHeaterOffActivity(heaterOff), true);
  assert.equal(isWarmingActivity(heaterOff), false);
  assert.equal(isActiveOpActivity(heaterOff), false);

  const warming = deriveMachineActivity("idle", "preparingForShot");
  assert.deepEqual(warming, { kind: "warmingUp" });
  assert.equal(isWarmingActivity(warming), true);

  assert.deepEqual(deriveMachineActivity("idle", "errorTSensor"), {
    kind: "error",
    fault: "errorTSensor",
  });

  const brewHeat = deriveMachineActivity("espresso", "preparingForShot");
  assert.deepEqual(brewHeat, { kind: "espresso", phase: "heating" });
  assert.equal(isBrewingActivity(brewHeat), true);
  assert.equal(isActiveOpActivity(brewHeat), true);

  assert.deepEqual(deriveMachineActivity("espresso", "preinfusion"), {
    kind: "espresso",
    phase: "preinfusion",
  });
  assert.deepEqual(deriveMachineActivity("espresso", "pouring"), {
    kind: "espresso",
    phase: "pouring",
  });
  assert.deepEqual(deriveMachineActivity("espresso", "pouringDone"), {
    kind: "espresso",
    phase: "done",
  });

  assert.deepEqual(deriveMachineActivity("cleaning", "cleaingGroup"), {
    kind: "cleaning",
    phase: "group",
  });
  assert.deepEqual(deriveMachineActivity("cleaning", "cleaningGroup"), {
    kind: "cleaning",
    phase: "group",
  });
  assert.deepEqual(deriveMachineActivity("cleaning", "cleaningStart"), {
    kind: "cleaning",
    phase: "start",
  });
  assert.deepEqual(deriveMachineActivity("cleaning", "cleanSoaking"), {
    kind: "cleaning",
    phase: "soak",
  });
  assert.deepEqual(deriveMachineActivity("cleaning", "cleaningSteam"), {
    kind: "cleaning",
    phase: "steam",
  });
  const airPurgeActivity = deriveMachineActivity("airPurge", null);
  assert.deepEqual(airPurgeActivity, { kind: "airPurge" });
  assert.equal(isActiveOpActivity(airPurgeActivity), true);
  assert.equal(activityBadgeLabel(airPurgeActivity), "Transport Drain");
  assert.deepEqual(deriveMachineActivity("disconnected", null), { kind: "offline" });
  assert.deepEqual(deriveMachineActivity(null, null), { kind: "offline" });
});

test("parseShotLifecycle: parses /ws/v1/machine/shotState lifecycle frames", () => {
  const pouring = parseShotLifecycle({ state: "pouring", shotId: "abc-123" });
  assert.ok(pouring);
  assert.equal(pouring.state, "pouring");
  assert.equal(pouring.shotId, "abc-123");

  const finished = parseShotLifecycle({ state: "finished", shotId: "abc-123", scaleLost: true });
  assert.ok(finished);
  assert.equal(finished.state, "finished");
  assert.equal(finished.scaleLost, true);

  const aborted = parseShotLifecycle({
    state: "idle",
    decision: { kind: "abort", reason: "noScale" },
  });
  assert.ok(aborted);
  assert.equal(aborted.decisionKind, "abort");
  assert.equal(aborted.decisionReason, "noScale");

  assert.equal(parseShotLifecycle({ state: "unknown" }), null);
});

test("sanitizeProfileForRea: enforces OpenAPI numeric types, tank_temperature default 0, and pump discriminator", () => {
  const raw = {
    title: "Test Flow Profile",
    version: "2",
    beverage_type: "espresso",
    target_weight: "36.5",
    target_volume: "42",
    target_volume_count_start: "2.9",
    tank_temperature: 93, // mistakenly copied brew temp should be zeroed
    type: "advanced",
    legacy_profile_type: "settings_2c",
    lang: "en",
    hidden: "0",
    steps: [
      {
        name: "Preinfuse",
        pump: "flow",
        transition: "fast",
        sensor: "coffee",
        temperature: "93.2",
        seconds: "10",
        volume: "0",
        pressure: "9.0",
        flow: "2.4",
      },
      {
        name: "Extract",
        pump: "pressure",
        transition: "smooth",
        sensor: "water",
        temperature: "92.0",
        seconds: "25",
        volume: "36",
        pressure: "8.5",
        flow: "1.8",
      },
    ],
  };

  const sanitized = sanitizeProfileForRea(raw);
  assert.equal(sanitized.target_weight, 36.5);
  assert.equal(sanitized.target_volume, 42);
  assert.equal(sanitized.target_volume_count_start, 2);
  assert.equal(sanitized.tank_temperature, 0);
  assert.equal(sanitized.type, undefined);
  assert.equal(sanitized.legacy_profile_type, undefined);
  assert.equal(sanitized.lang, undefined);
  assert.equal(sanitized.hidden, undefined);

  assert.equal(sanitized.steps[0].temperature, 93.2);
  assert.equal(sanitized.steps[0].seconds, 10);
  assert.equal(sanitized.steps[0].flow, 2.4);
  assert.equal("pressure" in sanitized.steps[0], false);

  assert.equal(sanitized.steps[1].pressure, 8.5);
  assert.equal("flow" in sanitized.steps[1], false);

  // Explicit low tank_temperature (e.g. 45C) from sourceProfile is preserved
  const withExplicitTank = sanitizeProfileForRea(raw, {
    id: "p1",
    title: "Warm Tank",
    author: "Test",
    category: "classic",
    tank_temperature: 45,
  } as any);
  assert.equal(withExplicitTank.tank_temperature, 45);

  // Poisoned high tank_temperature (>= 70C) from sourceProfile MUST be zeroed to 0
  for (const badTemp of [87, 93]) {
    const cleansed = sanitizeProfileForRea(raw, {
      id: "p2",
      title: "Poisoned",
      author: "Test",
      category: "peony",
      tank_temperature: badTemp,
    } as any);
    assert.equal(cleansed.tank_temperature, 0);
  }
});

test("dyeBridge: enjoyment normalization, DecaidShotUpdatePayload, PUT-only syncShotToDYE, and read-only store", async () => {
  assert.equal(normalizeEnjoymentScore(8.5), 8.5);
  assert.equal(normalizeEnjoymentScore(85), 8.5);
  assert.equal(normalizeEnjoymentScore(105), 10);
  assert.equal(normalizeEnjoymentScore(-2), 0);

  const payload = formatShotForDYE({
    id: "shot-xyz",
    timestamp: 1700000000000,
    beanName: "Worka Sakaro",
    roaster: "Sey",
    profileTitle: "Blooming",
    targetDose: 18,
    actualDose: 18.2,
    targetYield: 40,
    actualYield: 41.5,
    durationSeconds: 31,
    tds: 9.4,
    ey: 21.4,
    rating: 88,
    baristaNotes: undefined,
    equipment: {
      grinder: "Weber EG-1",
      burrs: "Ultra Low Fines",
      basket: "VST 18g",
      tampers: ["Force Tamper"],
    },
  } as any);

  assert.equal(payload.annotations.actualDoseWeight, 18.2);
  assert.equal(payload.annotations.actualYield, 41.5);
  assert.equal(payload.annotations.enjoyment, 8.8);
  assert.equal(payload.annotations.espressoNotes, "");
  assert.ok(Array.isArray(payload.annotations.extras?.equipmentIds));
  assert.ok(Array.isArray(payload.annotations.extras?.equipmentNames));
  assert.equal(
    (payload.annotations.extras?.equipmentIds as string[]).length,
    (payload.annotations.extras?.equipmentNames as string[]).length
  );

  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; method?: string; body?: string }> = [];
  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: String(input),
        method: init?.method,
        body: typeof init?.body === "string" ? init.body : undefined,
      });
      return { ok: true, json: async () => null } as any;
    }) as typeof fetch;

    const ok = await syncShotToDYE("http://localhost:8080", {
      id: "shot-xyz",
      timestamp: 1700000000000,
      beanName: "Worka",
      roaster: "Sey",
      profileTitle: "Blooming",
      targetDose: 18,
      actualDose: 18,
      targetYield: 36,
      actualYield: 36,
      durationSeconds: 28,
    } as any);

    assert.equal(ok, true);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, "PUT");
    assert.equal(requests[0].url, "http://localhost:8080/api/v1/shots/shot-xyz");
    assert.equal(requests[0].url.includes("/plugins/dye2/shots"), false);
    assert.equal(requests[0].url.includes("/annotation"), false);

    const storeItems = await readDYE2Store("http://localhost:8080", "recipes");
    assert.deepEqual(storeItems, []);
    assert.equal(requests[1].method, "GET");
    assert.equal(
      requests[1].url,
      `http://localhost:8080/api/v1/store/${DYE2_PLUGIN_ID}/recipes`
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("plugin: official .reaplugin IDs and POST enable/disable endpoints", async () => {
  const ids = KNOWN_DECAID_PLUGINS.map((p) => p.id);
  assert.equal(ids.includes("dye2.reaplugin"), true);
  assert.equal(ids.includes("visualizer.reaplugin"), true);

  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method?: string }> = [];
  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), method: init?.method });
      return { ok: true, json: async () => ({}) } as any;
    }) as typeof fetch;

    assert.equal(await setDecaidPluginEnabled("http://localhost:8080", "dye2.reaplugin", true), true);
    assert.equal(await setDecaidPluginEnabled("http://localhost:8080", "dye2.reaplugin", false), true);
    assert.equal(calls[0].method, "POST");
    assert.equal(calls[0].url, "http://localhost:8080/api/v1/plugins/dye2.reaplugin/enable");
    assert.equal(calls[1].method, "POST");
    assert.equal(calls[1].url, "http://localhost:8080/api/v1/plugins/dye2.reaplugin/disable");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("DecaidClient: setScreensaverIdle and startEspresso state guards & block_no_scale handling", async () => {
  const client = new DecaidClient();
  const calls: Array<{ url: string; method?: string }> = [];
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method });
      if (url.endsWith("/api/v1/machine/state/espresso")) {
        return {
          ok: false,
          status: 400,
          json: async () => ({
            type: "block_no_scale",
            details: "Stop-at-weight requires a connected scale.",
          }),
        } as any;
      }
      return { ok: true, status: 200, json: async () => ({}) } as any;
    }) as typeof fetch;

    (client as any).isLiveMachineConnected = true;
    (client as any).baseUrl = "http://localhost:8080";

    // 1. Sleeping -> setScreensaverIdle is a no-op (must NOT wake machine or re-issue sleep)
    (client as any).lastMachineSnapshot = {
      state: "sleeping",
      rawState: "sleeping",
      rawSubstate: "idle",
      activity: { kind: "sleeping" },
      groupTemperature: 25,
      targetGroupTemp: 93,
    };
    (client as any).machineInfo.state = "sleeping";
    await client.setScreensaverIdle();
    assert.equal(calls.length, 0);

    // 2. Idle -> setScreensaverIdle calls PUT /api/v1/machine/state/sleeping so Decaid sleeps scale display
    (client as any).lastMachineSnapshot.state = "idle";
    (client as any).lastMachineSnapshot.activity = { kind: "idle" };
    (client as any).machineInfo.state = "idle";
    await client.setScreensaverIdle();
    assert.equal(
      calls.some((c) => c.method === "PUT" && c.url.endsWith("/api/v1/machine/state/sleeping")),
      true
    );
    assert.equal((client as any).machineInfo.state, "sleeping");

    // 3. startEspresso pre-flight guards block without HTTP espresso call
    for (const guardKind of ["heaterOff", "sleeping", "needsWater", "warmingUp"] as const) {
      calls.length = 0;
      (client as any).lastMachineSnapshot = {
        state: guardKind === "sleeping" ? "sleeping" : guardKind === "needsWater" ? "needsWater" : "idle",
        activity: { kind: guardKind },
        groupTemperature: guardKind === "warmingUp" ? 72 : 93,
        targetGroupTemp: 93,
      };
      const blocked = await client.startEspresso(36);
      assert.equal(blocked.ok, false);
      assert.ok(blocked.error);
      assert.equal(calls.some((c) => c.url.endsWith("/api/v1/machine/state/espresso")), false);
    }

    // 4. Ready state with 400 block_no_scale surfaces error cleanly without throwing
    calls.length = 0;
    (client as any).lastMachineSnapshot = {
      state: "idle",
      rawState: "idle",
      rawSubstate: "idle",
      activity: { kind: "idle" },
      groupTemperature: 93,
      targetGroupTemp: 93,
    };
    const noScale = await client.startEspresso(36);
    assert.equal(noScale.ok, false);
    assert.ok(noScale.error?.includes("Stop-at-weight requires a connected scale"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("DecaidClient: connectLiveMachine hydrates state read-only and selectProfile strips steamSettings and >=70 tank_temperature", async () => {
  const client = new DecaidClient();
  const calls: Array<{ url: string; method?: string; body?: string }> = [];
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || "GET";
      const body = typeof init?.body === "string" ? init.body : undefined;
      calls.push({ url, method, body });

      if (url.endsWith("/api/v1/machine/state")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            state: { state: "heating", substate: "heatWaterHeater" },
            groupTemperature: 76.4,
            targetGroupTemperature: 87.0,
            steamTemperature: 132,
            targetSteamTemperature: 134,
          }),
        } as any;
      }
      if (url.endsWith("/api/v1/machine/info")) {
        return { ok: true, status: 200, json: async () => ({ model: "DE1PRO", GHC: true }) } as any;
      }
      if (url.endsWith("/api/v1/info")) {
        return { ok: true, status: 200, json: async () => ({ version: "0.9.3" }) } as any;
      }
      if (url.endsWith("/api/v1/machine/waterLevels")) {
        return { ok: true, status: 200, json: async () => ({ currentLevel: 30, refillLevel: 5 }) } as any;
      }
      if (url.endsWith("/api/v1/devices")) {
        return { ok: true, status: 200, json: async () => [] } as any;
      }
      if (url.endsWith("/api/v1/workflow") && method === "GET") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ name: "Peony/FlowHUNB1.6", steamSettings: { targetTemperature: 134 } }),
        } as any;
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) } as any;
    }) as typeof fetch;

    const connected = await client.connectLiveMachine("127.0.0.1", 8080);
    assert.equal(connected, true);

    // 1. connectLiveMachine must perform zero PUT/POST calls
    const writeCalls = calls.filter((c) => c.method && c.method !== "GET");
    assert.equal(writeCalls.length, 0, "connectLiveMachine must never issue PUT/POST writes");
    assert.equal(client.getMachineInfo().state, "heating");
    assert.equal(client.getMachineInfo().headTemp, 76.4);
    assert.equal(client.getMachineInfo().targetHeadTemp, 87.0);
    assert.equal(client.getMachineInfo().targetSteamTemp, 134);

    // 2. fetchWorkflow reads GET /api/v1/workflow
    const wf = await client.fetchWorkflow();
    assert.equal(wf?.name, "Peony/FlowHUNB1.6");

    // 3. selectProfile strips >=70 tank_temperature and omits steamSettings unless requested
    calls.length = 0;
    await client.selectProfile(
      {
        id: "peony-test",
        title: "Peony/FlowHUNB1.6",
        author: "Decent",
        category: "peony",
        target_temperature: 87,
        tank_temperature: 87,
        target_weight: 34,
        steps: [
          {
            name: "Fill",
            pump: "flow",
            transition: "fast",
            sensor: "coffee",
            temperature: "87.0",
            flow: "6.0",
            seconds: "6.0",
            volume: "100",
            weight: "0",
          },
        ],
      } as any,
      { dose: 18.6, targetYield: 34.0 }
    );

    const putWf = calls.find((c) => c.method === "PUT" && c.url.endsWith("/api/v1/workflow"));
    assert.ok(putWf?.body);
    const parsedBody = JSON.parse(putWf!.body!);
    assert.equal(parsedBody.profile.tank_temperature, 0);
    assert.equal("steamSettings" in parsedBody, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("DecaidClient: ensureGatewayModeTracking switches full->tracking and leaves tracking/disabled untouched", async () => {
  const client = new DecaidClient();
  const originalFetch = globalThis.fetch;
  let currentMode = "full";
  const posts: Array<{ url: string; body?: string }> = [];

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || "GET";
      if (url.endsWith("/api/v1/settings") && method === "GET") {
        return { ok: true, status: 200, json: async () => ({ gatewayMode: currentMode }) } as any;
      }
      if (url.endsWith("/api/v1/settings") && method === "POST") {
        posts.push({ url, body: typeof init?.body === "string" ? init.body : undefined });
        return { ok: true, status: 200, json: async () => ({}) } as any;
      }
      return { ok: true, status: 200, json: async () => ({}) } as any;
    }) as typeof fetch;

    (client as any).isLiveMachineConnected = true;
    (client as any).baseUrl = "http://localhost:8080";

    // 1. "full" -> switches to "tracking"
    currentMode = "full";
    assert.equal(await client.ensureGatewayModeTracking(), true);
    assert.equal(posts.length, 1);
    assert.deepEqual(JSON.parse(posts[0].body!), { gatewayMode: "tracking" });

    // 2. "tracking" and "disabled" -> zero POST writes
    posts.length = 0;
    currentMode = "tracking";
    assert.equal(await client.ensureGatewayModeTracking(), true);
    currentMode = "disabled";
    assert.equal(await client.ensureGatewayModeTracking(), true);
    assert.equal(posts.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("DecaidClient: resolveCompletedShotId rejects stale historical shots and accepts in-window shots", async () => {
  const client = new DecaidClient();
  const originalFetch = globalThis.fetch;
  const nowMs = Date.now();
  let mockLatestShot: any = {
    id: "de1app-old",
    timestamp: new Date(nowMs - 6 * 3600 * 1000).toISOString(),
  };

  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/v1/shots/latest")) {
        return { ok: true, status: 200, json: async () => mockLatestShot } as any;
      }
      return { ok: true, status: 200, json: async () => ({}) } as any;
    }) as typeof fetch;

    (client as any).isLiveMachineConnected = true;
    (client as any).baseUrl = "http://localhost:8080";

    // 1. Reject stale older shot
    client.clearLatestShotId();
    assert.equal(await client.resolveCompletedShotId(nowMs, 60, 15), null);
    assert.equal(client.getLatestShotId(), null);

    // 2. Accept newly persisted shot matching shotStartTimeMs window
    mockLatestShot = {
      id: "new-live-shot-uuid",
      timestamp: new Date(nowMs + 5000).toISOString(),
    };
    assert.equal(await client.resolveCompletedShotId(nowMs, 60, 15), "new-live-shot-uuid");
    assert.equal(client.getLatestShotId(), "new-live-shot-uuid");

    // 3. clearLatestShotId resets tracked ID and returns immediately once set via shotState
    client.clearLatestShotId();
    assert.equal(client.getLatestShotId(), null);
    (client as any).latestShotId = "ws-shot-uuid";
    assert.equal(await client.resolveCompletedShotId(nowMs, 60, 15), "ws-shot-uuid");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("DecaidClient: setScalePowerMode updates Decaid settings and disconnectScale/syncScaleInfo reset stale weight", async () => {
  const client = new DecaidClient();
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method?: string; body?: string }> = [];

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || "GET";
      calls.push({ url, method, body: typeof init?.body === "string" ? init.body : undefined });
      if (url.endsWith("/api/v1/devices") && method === "GET") {
        return { ok: true, status: 200, json: async () => [] } as any;
      }
      if (url.endsWith("/api/v1/scale/info") && method === "GET") {
        return { ok: true, status: 200, json: async () => ({ connected: false }) } as any;
      }
      return { ok: true, status: 200, json: async () => ({}) } as any;
    }) as typeof fetch;

    (client as any).isLiveMachineConnected = true;
    (client as any).baseUrl = "http://localhost:8080";

    // 1. setScalePowerMode("displayOff") posts {"scalePowerMode":"displayOff"} and caches value
    assert.equal(await client.setScalePowerMode("displayOff"), true);
    assert.equal(client.getScalePowerMode(), "displayOff");
    const postSettings = calls.find((c) => c.method === "POST" && c.url.endsWith("/api/v1/settings"));
    assert.ok(postSettings?.body);
    assert.deepEqual(JSON.parse(postSettings!.body!), { scalePowerMode: "displayOff" });

    // 2. disconnectScale() resets stale negative weight/flow back to 0
    (client as any).scaleStatus = "connected";
    (client as any).pairedScale = { id: "scale-1", name: "Decent Scale", model: "decent", address: "FF:22", batteryPercentage: 90, weightGrams: -240.7, isConnected: true };
    (client as any).lastScaleSnapshot = { weight: -240.7, weightFlow: -1.4, battery: 90, isTared: false };
    await client.disconnectScale();
    assert.equal(client.getScaleStatus(), "disconnected");
    assert.equal(client.getPairedScale(), null);
    assert.equal((client as any).lastScaleSnapshot.weight, 0);
    assert.equal((client as any).lastScaleSnapshot.weightFlow, 0);

    // 3. syncScaleInfo() resets stale negative weight when gateway reports no connected scale
    (client as any).scaleStatus = "connected";
    (client as any).pairedScale = { id: "scale-1", name: "Decent Scale", model: "decent", address: "FF:22", batteryPercentage: 90, weightGrams: -247.0, isConnected: true };
    (client as any).lastScaleSnapshot = { weight: -247.0, weightFlow: 0.2, battery: 90, isTared: false };
    await (client as any).syncScaleInfo();
    assert.equal(client.getScaleStatus(), "disconnected");
    assert.equal(client.getPairedScale(), null);
    assert.equal((client as any).lastScaleSnapshot.weight, 0);
    assert.equal((client as any).lastScaleSnapshot.weightFlow, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("exitDecaidSkin: uses decentApp bridge, /__decent/exit-dashboard on host/localhost, or window.close fallback", () => {
  // 1. Official Decaid JS bridge when present
  let bridgeCalled = false;
  assert.equal(
    exitDecaidSkin({
      __DECENT_HOST__: { app: "decent.app" },
      decentApp: {
        exitToDashboard: () => {
          bridgeCalled = true;
        },
      },
    }),
    "decentApp"
  );
  assert.equal(bridgeCalled, true);

  // 2. Fallback to /__decent/exit-dashboard when hosted on Decaid localhost without injected decentApp
  let assignedUrl = "";
  assert.equal(
    exitDecaidSkin({
      location: {
        hostname: "localhost",
        port: "27828",
        origin: "http://localhost:27828",
        assign: (u: string) => {
          assignedUrl = u;
        },
      },
    }),
    "exit-dashboard"
  );
  assert.equal(assignedUrl, "http://localhost:27828/__decent/exit-dashboard");

  // 3. External browser fallback -> window.close()
  let closed = false;
  assert.equal(
    exitDecaidSkin({
      location: {
        hostname: "192.168.31.41",
        port: "27828",
        origin: "http://192.168.31.41:27828",
      },
      close: () => {
        closed = true;
      },
    }),
    "window-close"
  );
  assert.equal(closed, true);
});

test("scaleAutoRetryDecision: enforces BLE safety stops, wake/scan waits, and bounded retries", () => {
  const base = {
    scaleConnected: false,
    retryCount: 0,
    hasScaleId: true,
    scalePowerMode: "displayOff" as const,
    machineAsleep: false,
    inWakeGrace: false,
    hostScanning: false,
    waitCount: 0,
  };

  assert.equal(scaleAutoRetryDecision(base), "retry");
  assert.equal(scaleAutoRetryDecision({ ...base, scaleConnected: true }), "stop");
  assert.equal(scaleAutoRetryDecision({ ...base, retryCount: 3 }), "stop");
  assert.equal(scaleAutoRetryDecision({ ...base, hasScaleId: false }), "stop");
  assert.equal(scaleAutoRetryDecision({ ...base, scalePowerMode: "disconnect" }), "stop");
  assert.equal(scaleAutoRetryDecision({ ...base, machineAsleep: true }), "stop");
  assert.equal(scaleAutoRetryDecision({ ...base, waitCount: 6 }), "stop");
  assert.equal(scaleAutoRetryDecision({ ...base, inWakeGrace: true }), "wait");
  assert.equal(scaleAutoRetryDecision({ ...base, hostScanning: true }), "wait");
});

test("DecaidClient: hydrates preferredScaleId from settings and reconnects registered scale", async () => {
  const client = new DecaidClient();
  const calls: Array<{ url: string; method?: string; body?: string }> = [];
  const originalFetch = globalThis.fetch;
  let connected = false;

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method, body: init?.body ? String(init.body) : undefined });

      if (url.endsWith("/api/v1/settings")) {
        return {
          ok: true,
          json: async () => ({
            preferredScaleId: "FF:22:07:21:50:70",
            scalePowerMode: "displayOff",
          }),
        } as any;
      }

      if (url.endsWith("/api/v1/devices")) {
        return {
          ok: true,
          json: async () => [
            {
              id: "FF:22:07:21:50:70",
              name: "Decent Scale",
              type: "scale",
              state: connected ? "connected" : "disconnected",
            },
          ],
        } as any;
      }

      if (url.endsWith("/api/v1/devices/connect")) {
        connected = true;
        return { ok: true, json: async () => ({}) } as any;
      }

      return { ok: true, json: async () => ({}) } as any;
    }) as typeof fetch;

    (client as any).isLiveMachineConnected = true;
    (client as any).baseUrl = "http://localhost:8080";

    const mode = await client.fetchScalePowerMode();
    assert.equal(mode, "displayOff");
    assert.equal(client.getPreferredScaleId(), "FF:22:07:21:50:70");

    const ok = await client.reconnectPreferredScale();
    assert.equal(ok, true);
    assert.equal(client.getScaleStatus(), "connected");
    assert.equal(client.getPairedScale()?.id, "FF:22:07:21:50:70");

    const connectCall = calls.find((c) => c.url.endsWith("/api/v1/devices/connect"));
    assert.ok(connectCall);
    assert.equal(connectCall.method, "PUT");
    assert.deepEqual(JSON.parse(connectCall.body || "{}"), { deviceId: "FF:22:07:21:50:70" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Decaid updates: parseDecaidAppUpdateState & parseDecaidFirmwareCatalog match OpenAPI schemas strictly", () => {
  // AppUpdateState: phase="available" with newer version
  assert.deepEqual(
    parseDecaidAppUpdateState(
      { phase: "available", currentVersion: "0.9.4", latestVersion: "0.9.5" },
      "0.9.4"
    ),
    { available: true, latestVersion: "0.9.5" }
  );

  // AppUpdateState: phase="idle" / "checking" / "error" or matching version must NOT trigger
  assert.deepEqual(
    parseDecaidAppUpdateState(
      { phase: "idle", currentVersion: "0.9.5", latestVersion: "0.9.5" },
      "0.9.5"
    ),
    { available: false, latestVersion: "0.9.5" }
  );
  assert.deepEqual(
    parseDecaidAppUpdateState(
      { phase: "available", currentVersion: "0.9.5", latestVersion: "v0.9.5" },
      "0.9.5"
    ),
    { available: false, latestVersion: "0.9.5" }
  );
  assert.deepEqual(
    parseDecaidAppUpdateState({ phase: "checking", currentVersion: "0.9.4", latestVersion: null }, "0.9.4"),
    { available: false, latestVersion: "0.9.4" }
  );

  // FirmwareCatalog: updateAvailable=true + machine present + applicable artifact
  assert.deepEqual(
    parseDecaidFirmwareCatalog(
      {
        updateAvailable: true,
        machine: { model: "DE1Pro", build: 1333 },
        recommendedArtifactId: "de1-1358",
        artifacts: [
          { id: "de1-1352", build: 1352, versionLabel: "1352", eligibility: { status: "applicable" } },
          { id: "de1-1358", build: 1358, versionLabel: "1358", eligibility: { status: "applicable" } },
        ],
      },
      "1333"
    ),
    { available: true, latestVersion: "1358", artifactId: "de1-1358" }
  );

  // FirmwareCatalog: machine=null or updateAvailable=false or same build -> false
  assert.deepEqual(
    parseDecaidFirmwareCatalog({ updateAvailable: false, machine: { model: "DE1Pro", build: 1358 }, artifacts: [] }, "1358"),
    { available: false, latestVersion: "1358" }
  );
  assert.deepEqual(
    parseDecaidFirmwareCatalog({ updateAvailable: true, machine: null, artifacts: [{ id: "de1-1358", versionLabel: "1358", eligibility: { status: "applicable" } }] }, "1333"),
    { available: false, latestVersion: "1333" }
  );
});

test("DecaidClient: disconnected/connecting states never fabricate phantom update available bubbles", async () => {
  const client = new DecaidClient();
  assert.equal(client.getMachineStatus(), "disconnected");
  assert.equal(client.hasUpdateAvailable(), false);

  const verDisconnected = await client.checkSystemVersions();
  assert.equal(verDisconnected.softwareUpdateAvailable, false);
  assert.equal(verDisconnected.firmwareUpdateAvailable, false);
  assert.equal(client.hasUpdateAvailable(), false);

  const verDaily = await client.checkDailyUpdates(true);
  assert.equal(verDaily.softwareUpdateAvailable, false);
  assert.equal(verDaily.firmwareUpdateAvailable, false);
  assert.equal(client.hasUpdateAvailable(), false);

  // Even if live checkSystemVersions fails on network error, it must NOT fall back to simulator mock updates
  const originalFetch = globalThis.fetch;
  try {
    (client as any).isLiveMachineConnected = true;
    (client as any).machineStatus = "connected";
    globalThis.fetch = (async () => {
      throw new Error("Network timeout");
    }) as typeof fetch;

    const verFailedLive = await client.checkSystemVersions();
    assert.equal(verFailedLive.softwareUpdateAvailable, false);
    assert.equal(verFailedLive.firmwareUpdateAvailable, false);
    assert.equal(client.hasUpdateAvailable(), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("computeLiveResistanceRate: divides by actual inter-frame elapsed time instead of fixed 100ms tick", () => {
  // Fast mid-extraction frame (40ms): ΔR = -0.10 => -2.5 /s (trips -1.5 threshold; fixed 0.1s would understate as -1.0)
  const fastRate = computeLiveResistanceRate(2.0, 1.9, 1000, 1040);
  assert.ok(Math.abs(fastRate - -2.5) < 1e-6, `Expected -2.5, got ${fastRate}`);
  assert.ok(fastRate < -1.5, "Sub-100ms channeling drop must trip -1.5 threshold");

  // Slower frame (200ms): ΔR = -0.20 => -1.0 /s
  const slowRate = computeLiveResistanceRate(2.0, 1.8, 1000, 1200);
  assert.ok(Math.abs(slowRate - -1.0) < 1e-6, `Expected -1.0, got ${slowRate}`);

  // Guard cases: initial frame (prevTs=0), duplicate timestamp (dt=0), burst <10ms (dt=5ms), out-of-order (dt<0)
  assert.equal(computeLiveResistanceRate(0, 2.0, 0, 1000), 0);
  assert.equal(computeLiveResistanceRate(2.0, 1.5, 1000, 1000), 0);
  assert.equal(computeLiveResistanceRate(2.0, 1.5, 1000, 1005), 0);
  assert.equal(computeLiveResistanceRate(2.0, 1.5, 1050, 1000), 0);
  // Sentinel 0 guards: undefined resistance transitioning to/from 0 must never produce spike rates
  assert.equal(computeLiveResistanceRate(20.0, 0, 1000, 1100), 0);
  assert.equal(computeLiveResistanceRate(0, 2.0, 1000, 1100), 0);
});
