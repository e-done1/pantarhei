import assert from "node:assert/strict";
import type { ProfileStep } from "../src/types/profile.ts";
import type { TelemetryPoint } from "../src/services/telemetrySimulator.ts";
import {
  computeTriggerRailLanes,
  extractStepTriggerProgression,
  formatTriggerNumber,
  getArmedLiveStepTrigger,
  getTriggerMetricColors,
  getTriggerMetricUnit,
} from "../src/utils/stepTriggers.ts";

function makePt(t: number, overrides: Partial<TelemetryPoint> = {}): TelemetryPoint {
  return {
    timestamp: 1_700_000_000_000 + t * 1000,
    timeSeconds: t,
    pressure: 3.0,
    targetPressure: 3.0,
    flow: 2.0,
    targetFlow: 2.0,
    weightFlow: 0,
    weight: 0,
    groupTemperature: 93,
    targetGroupTemp: 93,
    steamTemperature: 155,
    puckResistance: 1.0,
    phase: "extraction",
    profileFrame: 0,
    stepName: "Preinfusion",
    channelDetected: false,
    ...overrides,
  };
}

// 1. Unit formatting MUST use "bars" for pressure (never "b")
assert.equal(getTriggerMetricUnit("pressure"), "bars");
assert.equal(getTriggerMetricUnit("flow"), "ml/s");
assert.equal(getTriggerMetricUnit("weight"), "g");
assert.equal(getTriggerMetricUnit("volume"), "ml");
assert.equal(getTriggerMetricUnit("timer"), "s");
assert.equal(getTriggerMetricUnit("temperature"), "°C");
assert.equal(formatTriggerNumber(3.0), "3");
assert.equal(formatTriggerNumber(2.5), "2.5");

// 2. Metric colors are distinct across Dark/Light themes
assert.notEqual(
  getTriggerMetricColors("pressure", "dark").hex,
  getTriggerMetricColors("flow", "dark").hex
);
assert.notEqual(
  getTriggerMetricColors("weight", "light").hex,
  getTriggerMetricColors("timer", "light").hex
);

// 3. Trailing 0.35s window catches 10 Hz DE1 frame lag on pressure exit + formats "bars"
const steps: ProfileStep[] = [
  {
    name: "Preinfusion",
    temperature: "93",
    sensor: "coffee",
    pump: "flow",
    transition: "fast",
    pressure: "4.0",
    flow: "4.0",
    seconds: "12.0",
    volume: "0",
    weight: "0",
    exit: { type: "pressure", condition: "over", value: "3.0" },
  },
  {
    name: "Pressure Ramp",
    temperature: "93",
    sensor: "coffee",
    pump: "pressure",
    transition: "smooth",
    pressure: "8.0",
    flow: "0",
    seconds: "6.0",
    volume: "0",
    weight: "0",
    exit: { type: "flow", condition: "under", value: "1.5" },
  },
  {
    name: "Decline",
    temperature: "93",
    sensor: "coffee",
    pump: "pressure",
    transition: "smooth",
    pressure: "5.0",
    flow: "0",
    seconds: "30.0",
    volume: "0",
    weight: "0",
  },
];

// Step 0 hits 3.12 bar at 5.8s, drops slightly on last frame at 6.0s (2-frame lag before frame increments)
const lagTel: TelemetryPoint[] = [];
for (let i = 0; i <= 30; i++) {
  const t = Number((i * 0.2).toFixed(1));
  const p = t === 5.8 ? 3.12 : t === 6.0 ? 2.6 : 1.5;
  lagTel.push(makePt(t, { pressure: p, profileFrame: 0, stepName: "Preinfusion", phase: "preinfusion" }));
}
// Step 1 runs full 6.0s fallback timer without ever hitting flow < 1.5 ml/s
for (let i = 1; i <= 30; i++) {
  const t = Number((6.0 + i * 0.2).toFixed(1));
  lagTel.push(makePt(t, { pressure: 8.0, flow: 2.2, profileFrame: 1, stepName: "Pressure Ramp" }));
}
// Step 2 ends at Stop-at-Weight 38g
for (let i = 1; i <= 40; i++) {
  const t = Number((12.0 + i * 0.2).toFixed(1));
  lagTel.push(
    makePt(t, {
      pressure: 5.5,
      flow: 2.0,
      weight: Number(((i / 40) * 38.1).toFixed(1)),
      profileFrame: 2,
      stepName: "Decline",
    })
  );
}

const triggers = extractStepTriggerProgression(lagTel, steps, { targetYield: 38 });
assert.equal(triggers.length, 3, "Must emit 3 trigger events for 3-step shot");

assert.equal(triggers[0].metric, "pressure", "Trailing window must catch 3.12 bar exit despite 2.6 bar final frame");
assert.equal(triggers[0].compactLabel, ">3 bars", "Pressure label must display 'bars'");
assert.equal(triggers[0].isFallbackTimer, false);
assert.ok(triggers[0].detailText.includes("bars"));

assert.equal(triggers[1].metric, "timer", "Unmet flow exit must fall back to step timer");
assert.equal(triggers[1].isFallbackTimer, true, "Must flag fallback timer when exit condition never fired");
assert.ok(triggers[1].fallbackHint?.includes("1.5ml/s"), "Must include unmet exit hint");

assert.equal(triggers[2].isFinal, true);
assert.equal(triggers[2].metric, "weight", "Final step hitting targetYield must classify as Stop-at-Weight");
assert.equal(triggers[2].compactLabel, "■ 38g");

// 4. Final step classifies Manual / early stop cleanly when yield/vol/timer are unmet
const manualTel = [
  makePt(0, { profileFrame: 2, stepName: "Decline", weight: 0, flow: 2 }),
  makePt(2, { profileFrame: 2, stepName: "Decline", weight: 4, flow: 2 }),
  makePt(5, { profileFrame: 2, stepName: "Decline", weight: 10, flow: 2 }),
];
const manualTriggers = extractStepTriggerProgression(manualTel, steps, { targetYield: 38 });
assert.equal(manualTriggers.length, 1);
assert.equal(manualTriggers[0].metric, "manual");
assert.equal(manualTriggers[0].compactLabel, "■ Stop");

// 5. Live mode omits incomplete final step and getArmedLiveStepTrigger returns active next condition
const liveTriggers = extractStepTriggerProgression(lagTel, steps, { targetYield: 38, isLive: true });
assert.equal(liveTriggers.length, 2, "Live mode must emit only completed transitions");
const armed = getArmedLiveStepTrigger(
  [makePt(1.0, { profileFrame: 0, stepName: "Preinfusion" }), makePt(3.2, { profileFrame: 0, stepName: "Preinfusion" })],
  steps,
  38
);
assert.equal(armed?.label, "next: >3 bars", "Armed trigger must display next pressure exit using 'bars'");

// 6. computeTriggerRailLanes separates tight colliding pills onto lane 0 and lane 1
const lanes = computeTriggerRailLanes(
  [
    { xPx: 100, widthPx: 60 },
    { xPx: 120, widthPx: 60 },
    { xPx: 250, widthPx: 60 },
  ],
  10
);
assert.deepEqual(lanes, [0, 1, 0], "Colliding second pill must move to lane 1; spaced third pill returns to lane 0");

console.log("✅ step_trigger_progression.test.ts passed!");
