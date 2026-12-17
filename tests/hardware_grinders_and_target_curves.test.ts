import assert from "node:assert/strict";
import { test } from "node:test";
import {
  compareSemver,
  isConnectedGrinderDevice,
  isPrimaryEspressoScaleDevice,
  resolveScaleRecoveryPolicy,
  selectConnectedGrinder,
  selectPrimaryEspressoScale,
  shouldShowPreShotScaleWarning,
  type DecaidDeviceDescriptor,
} from "../src/utils/deviceRoles.ts";
import { scaleAutoRetryDecision } from "../src/services/decaidConnection.ts";
import {
  buildGrindMemoryKey,
  createDecaidGrinder,
  deleteDecaidGrinder,
  fetchDecaidGrinders,
  mergeDecaidGrindersIntoInventory,
  recallGrindMemory,
  recordGrindMemory,
  updateDecaidGrinder,
  type DecaidGrinder,
  type GrindMemoryEntry,
} from "../src/services/grindersService.ts";
import { DEFAULT_EQUIPMENT_INVENTORY } from "../src/types/equipment.ts";
import {
  buildExpectedProfileCurve,
  extractLiveTargetSegments,
} from "../src/utils/profileTargetCurve.ts";
import type { ProfileStep } from "../src/types/profile.ts";
import type { TelemetryPoint } from "../src/services/telemetrySimulator.ts";

test("1. BLE device role safeguard: isolates primary espresso scale from auxiliary scales and connected grinders", () => {
  const devices: DecaidDeviceDescriptor[] = [
    {
      id: "mac-aux-scale",
      name: "Dosing Cup Scale",
      type: "scale",
      state: "connected",
      connectionRole: "auxiliary",
    },
    {
      id: "ble-grinder-1",
      name: "Lagom P100 BLE",
      type: "grinder",
      state: "connected",
    },
    {
      id: "sensor-ref-1",
      name: "Optical Sensor",
      type: "sensor",
      state: "connected",
    },
    {
      id: "mac-primary-scale",
      name: "Main Espresso Scale",
      type: "scale",
      state: "connected",
      connectionRole: "primary",
    },
  ];

  assert.equal(isPrimaryEspressoScaleDevice(devices[0]), false);
  assert.equal(isPrimaryEspressoScaleDevice(devices[1]), false);
  assert.equal(isPrimaryEspressoScaleDevice(devices[2]), false);
  assert.equal(isPrimaryEspressoScaleDevice(devices[3]), true);

  assert.equal(isConnectedGrinderDevice(devices[1]), true);
  assert.equal(isConnectedGrinderDevice(devices[3]), false);

  const selectedScale = selectPrimaryEspressoScale(devices);
  assert.equal(selectedScale.connectedScale?.id, "mac-primary-scale");

  // Even when only an auxiliary scale and a connected grinder exist, primary scale stays null
  const auxAndGrinderOnly = devices.slice(0, 2);
  assert.equal(selectPrimaryEspressoScale(auxAndGrinderOnly).connectedScale, null);
  assert.equal(selectPrimaryEspressoScale(auxAndGrinderOnly).knownScale, null);

  const connectedGrinder = selectConnectedGrinder(devices);
  assert.equal(connectedGrinder?.id, "ble-grinder-1");
  assert.equal(connectedGrinder?.name, "Lagom P100 BLE");
});

test("2. Version-gated scale recovery: semver ordering and native vs client-assisted retry policy", () => {
  assert.equal(compareSemver("0.9.0", "0.9.0-beta.2"), 1);
  assert.equal(compareSemver("0.9.0-beta.2", "0.8.8"), 1);
  assert.equal(compareSemver("v0.8.8", "0.8.8"), 0);
  assert.equal(compareSemver("0.8.7", "0.8.8"), -1);

  const legacy = resolveScaleRecoveryPolicy("0.8.7");
  assert.equal(legacy.hasNativeScaleRecovery, false);
  assert.equal(legacy.hasEarlyScaleReconnect, false);
  assert.equal(legacy.mode, "client_assisted");

  const nativeV088 = resolveScaleRecoveryPolicy("0.8.8");
  assert.equal(nativeV088.hasNativeScaleRecovery, true);
  assert.equal(nativeV088.hasEarlyScaleReconnect, false);
  assert.equal(nativeV088.mode, "native_managed");

  const earlyBeta = resolveScaleRecoveryPolicy("0.9.0-beta.2");
  assert.equal(earlyBeta.hasNativeScaleRecovery, true);
  assert.equal(earlyBeta.hasEarlyScaleReconnect, true);

  // scaleAutoRetryDecision stops redundant polling when Decaid >= 0.8.8 manages recovery natively
  assert.equal(
    scaleAutoRetryDecision({
      scaleConnected: false,
      retryCount: 0,
      hasScaleId: true,
      scalePowerMode: "displayOff",
      machineAsleep: false,
      inWakeGrace: false,
      hostScanning: false,
      waitCount: 0,
      gatewayVersion: "0.8.8",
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
      inWakeGrace: false,
      hostScanning: false,
      waitCount: 0,
      gatewayVersion: "0.8.7",
    }),
    "retry"
  );
});

test("3. Pre-shot scale warning predicate triggers only when live brewing expects Stop-at-Weight without a scale", () => {
  assert.equal(
    shouldShowPreShotScaleWarning({
      activeTab: "coffee",
      isLiveConnected: true,
      scaleStatus: "disconnected",
      targetYield: 36,
    }),
    true
  );

  // Connected scale, simulator mode, non-coffee tab, or zero target yield never warns
  assert.equal(
    shouldShowPreShotScaleWarning({
      activeTab: "coffee",
      isLiveConnected: true,
      scaleStatus: "connected",
      targetYield: 36,
    }),
    false
  );
  assert.equal(
    shouldShowPreShotScaleWarning({
      activeTab: "coffee",
      isLiveConnected: false,
      scaleStatus: "disconnected",
      targetYield: 36,
    }),
    false
  );
  assert.equal(
    shouldShowPreShotScaleWarning({
      activeTab: "steam",
      isLiveConnected: true,
      scaleStatus: "disconnected",
      targetYield: 36,
    }),
    false
  );
  assert.equal(
    shouldShowPreShotScaleWarning({
      activeTab: "coffee",
      isLiveConnected: true,
      scaleStatus: "disconnected",
      targetYield: 0,
    }),
    false
  );
});

test("4. Native Decaid /api/v1/grinders CRUD & Smart Grind Memory keyed by bean + profile title", async () => {
  const origFetch = globalThis.fetch;
  const requests: Array<{ url: string; method: string }> = [];
  const serverGrinders: DecaidGrinder[] = [
    {
      id: "gr-1",
      model: "Option-O Lagom P64",
      burrs: "SSP Mizen Omni",
      archived: false,
      settingType: "numeric",
    },
  ];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || "GET").toUpperCase();
    requests.push({ url, method });
    if (url.endsWith("/api/v1/grinders") && method === "GET") {
      return new Response(JSON.stringify(serverGrinders), { status: 200 });
    }
    if (url.endsWith("/api/v1/grinders") && method === "POST") {
      const body = JSON.parse(String(init?.body || "{}"));
      const created: DecaidGrinder = {
        id: "gr-2",
        model: body.model,
        burrs: body.burrs || null,
        archived: false,
        settingType: body.settingType || "numeric",
      };
      serverGrinders.push(created);
      return new Response(JSON.stringify(created), { status: 201 });
    }
    if (url.includes("/api/v1/grinders/") && method === "PUT") {
      return new Response(JSON.stringify({ ...serverGrinders[0], burrs: "SSP Cast" }), {
        status: 200,
      });
    }
    if (url.includes("/api/v1/grinders/") && method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    return new Response("Not Found", { status: 404 });
  }) as typeof fetch;

  try {
    const fetched = await fetchDecaidGrinders("http://localhost:8080");
    assert.equal(fetched.length, 1);
    assert.equal(fetched[0].model, "Option-O Lagom P64");

    const mergedInv = mergeDecaidGrindersIntoInventory(DEFAULT_EQUIPMENT_INVENTORY, fetched);
    assert.equal(mergedInv.grinders.includes("Option-O Lagom P64"), true);
    assert.equal(mergedInv.burrs.includes("SSP Mizen Omni"), true);

    const created = await createDecaidGrinder("http://localhost:8080", { model: "Niche Duo" });
    assert.equal(created?.id, "gr-2");

    const updated = await updateDecaidGrinder("http://localhost:8080", "gr-1", { burrs: "SSP Cast" });
    assert.equal(updated?.burrs, "SSP Cast");

    const deleted = await deleteDecaidGrinder("http://localhost:8080", "gr-2");
    assert.equal(deleted, true);

    assert.deepEqual(
      requests.map((r) => `${r.method} ${new URL(r.url).pathname}`),
      [
        "GET /api/v1/grinders",
        "POST /api/v1/grinders",
        "PUT /api/v1/grinders/gr-1",
        "DELETE /api/v1/grinders/gr-2",
      ]
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  // Smart Grind Memory keyed by (bean, profileTitle)
  assert.equal(buildGrindMemoryKey("batch-42", "  Londonium "), "batch-42::londonium");

  let mem: GrindMemoryEntry[] = [];
  mem = recordGrindMemory(mem, {
    beanBatchId: "batch-42",
    beanId: "bean-ethiopia",
    beanName: "Worka Sakaro",
    profileTitle: "Blooming Espresso",
    grinderModel: "Option-O Lagom P64",
    setting: "2.4",
    timestamp: 1000,
  });

  // Exact match by batch + profileTitle (case-insensitive)
  const exact = recallGrindMemory(mem, {
    beanBatchId: "batch-42",
    profileTitle: "blooming espresso",
    grinderModel: "Option-O Lagom P64",
  });
  assert.equal(exact?.setting, "2.4");

  // New bag/batch of the same bean still recalls by beanId fallback
  const fallback = recallGrindMemory(mem, {
    beanBatchId: "batch-99",
    beanId: "bean-ethiopia",
    beanName: "Worka Sakaro",
    profileTitle: "Blooming Espresso",
    grinderModel: "Option-O Lagom P64",
  });
  assert.equal(fallback?.setting, "2.4");

  // Different grinder does not pollute match
  const wrongGrinder = recallGrindMemory(mem, {
    beanBatchId: "batch-42",
    profileTitle: "Blooming Espresso",
    grinderModel: "Niche Zero",
  });
  assert.equal(wrongGrinder, null);
});

test("5. Expected dotted profile curve handles smooth ramps, fast steps, limiters & live anchoring", () => {
  const steps: ProfileStep[] = [
    {
      name: "Preinfusion",
      temperature: "93.0",
      sensor: "coffee",
      pump: "flow",
      transition: "fast",
      pressure: "3.0",
      flow: "4.0",
      seconds: "6",
      volume: "100",
      weight: "0",
      limiter: { value: "3.5", range: "0.6" },
    },
    {
      name: "Rise & Hold",
      temperature: "93.0",
      sensor: "coffee",
      pump: "pressure",
      transition: "smooth",
      pressure: "9.0",
      flow: "2.5",
      seconds: "10",
      volume: "100",
      weight: "0",
    },
    {
      name: "Decline",
      temperature: "91.0",
      sensor: "coffee",
      pump: "pressure",
      transition: "smooth",
      pressure: "6.0",
      flow: "2.0",
      seconds: "14",
      volume: "100",
      weight: "0",
    },
  ];

  const full = buildExpectedProfileCurve(steps);
  assert.equal(full.totalDuration, 30);
  // Step 0 pressure limiter (0..6 @ 3.5 bar) seamlessly connects into Step 1 smooth pressure ramp (3.5 -> 9.0) & Step 2 (9.0 -> 6.0)
  assert.equal(full.pressureSegments.length, 1);
  assert.equal(full.pressureSegments[0][0].v, 3.5);
  assert.equal(full.pressureSegments[0][full.pressureSegments[0].length - 1].v, 6);
  // Step 0 has flow 4.0 while Steps 1 & 2 have no flow limiter -> single flow segment covering 0..6s
  assert.equal(full.flowSegments.length, 1);
  assert.equal(full.flowSegments[0][1].t, 6);

  // Live anchoring when Decline started early at t = 12s, clipped from current t = 15s
  const anchored = buildExpectedProfileCurve(steps, {
    activeStepIndex: 2,
    activeStepStartTime: 12,
    minTime: 15,
  });
  assert.equal(anchored.pressureSegments.length, 1);
  assert.equal(anchored.pressureSegments[0][0].t, 15);
  // Linear interpolation between (t=12, P=9.0) and (t=26, P=6.0) at t=15: 9 - (3 * 3 / 14) ≈ 8.357
  assert.ok(Math.abs(anchored.pressureSegments[0][0].v - (9 - 9 / 14)) < 0.01);
  assert.equal(anchored.pressureSegments[0][1].t, 26);

  // Contiguous live target segment extractor drops zero channels
  const pts: TelemetryPoint[] = [
    { timestamp: 0, timeSeconds: 0, pressure: 0, targetPressure: 0, flow: 3.9, targetFlow: 4.0, weightFlow: 0, weight: 0, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 145, puckResistance: 0, phase: "preinfusion", channelDetected: false },
    { timestamp: 1000, timeSeconds: 1, pressure: 1, targetPressure: 0, flow: 4.0, targetFlow: 4.0, weightFlow: 0, weight: 0, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 145, puckResistance: 0.25, phase: "preinfusion", channelDetected: false },
    { timestamp: 6000, timeSeconds: 6, pressure: 8.8, targetPressure: 9.0, flow: 2.1, targetFlow: 0, weightFlow: 1.5, weight: 8, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 145, puckResistance: 4.2, phase: "extraction", channelDetected: false },
    { timestamp: 8000, timeSeconds: 8, pressure: 9.0, targetPressure: 9.0, flow: 2.2, targetFlow: 0, weightFlow: 1.8, weight: 12, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 145, puckResistance: 4.1, phase: "extraction", channelDetected: false },
  ];
  const pSegs = extractLiveTargetSegments(pts, "targetPressure");
  const fSegs = extractLiveTargetSegments(pts, "targetFlow");
  assert.equal(pSegs.length, 1);
  assert.equal(pSegs[0][0].t, 6);
  assert.equal(fSegs.length, 1);
  assert.equal(fSegs[0][1].t, 1);
});
