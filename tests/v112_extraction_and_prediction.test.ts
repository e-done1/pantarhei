import assert from "node:assert/strict";
import {
  alignTelemetrySeries,
  findFirstDropTime,
  findGoldenShot,
  inferStepExitReasons,
  sampleAlignedPointAt,
} from "../src/utils/shotComparison.ts";
import {
  DEFAULT_STOP_PREDICTION_STORE,
  computeShotWaterInMl,
  estimateStopEarlyOffset,
  predictVirtualScaleTargetVolumeMl,
  recordShotDripObservation,
  recordVirtualScaleObservation,
} from "../src/utils/stopPrediction.ts";
import type { TelemetryPoint } from "../src/services/telemetrySimulator.ts";
import type { ShotRecord } from "../src/types/shot.ts";
import type { ProfileStep } from "../src/types/profile.ts";

function makePt(overrides: Partial<TelemetryPoint>): TelemetryPoint {
  return {
    timestamp: 0,
    timeSeconds: 0,
    pressure: 0,
    targetPressure: 0,
    flow: 0,
    targetFlow: 0,
    weightFlow: 0,
    weight: 0,
    groupTemperature: 93,
    targetGroupTemp: 93,
    steamTemperature: 150,
    puckResistance: 0,
    phase: "extraction",
    profileFrame: 0,
    stepName: "Extract",
    channelDetected: false,
    ...overrides,
  };
}

function testFirstDropAlignmentAndSampling() {
  const shotA: TelemetryPoint[] = [
    makePt({ timeSeconds: 0, pressure: 2, flow: 4, weight: 0, weightFlow: 0, phase: "preinfusion" }),
    makePt({ timeSeconds: 5, pressure: 3, flow: 2, weight: 0.2, weightFlow: 0.1, phase: "preinfusion" }),
    makePt({ timeSeconds: 7, pressure: 6, flow: 1.8, weight: 0.6, weightFlow: 0.4, phase: "extraction" }),
    makePt({ timeSeconds: 17, pressure: 8, flow: 2.0, weight: 20.6, weightFlow: 2.0, phase: "extraction" }),
  ];
  assert.equal(findFirstDropTime(shotA), 7);

  const aligned = alignTelemetrySeries(shotA, true);
  assert.equal(aligned[0].alignedTime, -7);
  assert.equal(aligned[2].alignedTime, 0);
  assert.equal(aligned[3].alignedTime, 10);

  // Linear interpolation midway between 0s (6 bar, 0.6g) and 10s (8 bar, 20.6g)
  const mid = sampleAlignedPointAt(aligned, 5);
  assert.ok(mid);
  assert.ok(Math.abs(mid.pressure - 7) < 0.01);
  assert.ok(Math.abs(mid.weight - 10.6) < 0.01);
  assert.equal(sampleAlignedPointAt(aligned, 99), null);
}

function testGoldenShotResolution() {
  const dummyPts = [makePt({ timeSeconds: 0 }), makePt({ timeSeconds: 10 })];
  const baseShot = (overrides: Partial<ShotRecord>): ShotRecord =>
    ({
      id: "s",
      timestamp: 1000,
      dateFormatted: "today",
      beanId: "b1",
      beanName: "El Diviso",
      roaster: "Sey",
      process: "Washed",
      profileTitle: "Turbo Bloom",
      targetDose: 18,
      targetYield: 45,
      grindSetting: "4.0",
      waterTemperature: 93,
      actualDose: 18,
      actualYield: 45,
      ratio: 2.5,
      durationSeconds: 20,
      peakPressure: 6,
      avgPressure: 5,
      avgFlow: 2.5,
      channelDetected: false,
      channelCount: 0,
      rating: 9,
      tags: [],
      telemetry: dummyPts,
      ...overrides,
    }) as ShotRecord;

  const shots = [
    baseShot({ id: "prof-only", beanId: "b2", beanName: "Other", isGoldenShot: true, timestamp: 5000 }),
    baseShot({ id: "exact-old", beanId: "b1", beanName: "El Diviso", isGoldenShot: true, timestamp: 2000 }),
    baseShot({ id: "exact-new", beanId: "b1", beanName: "El Diviso", isGoldenShot: true, timestamp: 3000 }),
    baseShot({ id: "not-golden", beanId: "b1", beanName: "El Diviso", isGoldenShot: false, timestamp: 9000 }),
  ];

  assert.equal(
    findGoldenShot(shots, { beanId: "b1", beanName: "El Diviso", profileTitle: "Turbo Bloom" })?.id,
    "exact-new"
  );
  assert.equal(
    findGoldenShot(shots, { beanId: "b9", beanName: "Unknown", profileTitle: "Turbo Bloom" })?.id,
    "prof-only"
  );
  assert.equal(
    findGoldenShot(shots, { beanId: "b1", profileTitle: "Nonexistent" }),
    null
  );
}

function testStepExitReasonInference() {
  const steps: ProfileStep[] = [
    {
      name: "Pre-infusion",
      temperature: "93",
      sensor: "coffee",
      pump: "flow",
      transition: "fast",
      pressure: "3",
      flow: "4",
      seconds: "15",
      volume: "100",
      weight: "0",
      exit: { type: "pressure", condition: "over", value: "3.0" },
    },
    {
      name: "Hold",
      temperature: "93",
      sensor: "coffee",
      pump: "pressure",
      transition: "smooth",
      pressure: "8",
      flow: "4",
      seconds: "20",
      volume: "100",
      weight: "36",
    },
  ];
  const pts: TelemetryPoint[] = [
    makePt({ timeSeconds: 0, profileFrame: 0, pressure: 1.0, phase: "preinfusion" }),
    makePt({ timeSeconds: 4.5, profileFrame: 0, pressure: 3.1, phase: "preinfusion" }),
    makePt({ timeSeconds: 5.0, profileFrame: 1, pressure: 8.0, weight: 2, phase: "extraction" }),
    makePt({ timeSeconds: 22.0, profileFrame: 1, pressure: 7.5, weight: 36.2, phase: "extraction" }),
  ];

  const summaries = inferStepExitReasons(pts, steps);
  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].exitKind, "exit_condition");
  assert.ok(summaries[0].exitReason.includes("P > 3"));
  assert.equal(summaries[1].exitKind, "weight");
}

function testStopEarlyAndVirtualScaleLearning() {
  let store = {
    ...DEFAULT_STOP_PREDICTION_STORE,
    stopEarlyModels: {},
    virtualScaleModels: {},
  };

  assert.equal(estimateStopEarlyOffset(store, "Classic 9 Bar", 2.0), null);
  store = recordShotDripObservation(store, {
    profileTitle: "Classic 9 Bar",
    flowAtStop: 2.0,
    measuredOvershootGrams: 2.4,
  });
  const est = estimateStopEarlyOffset(store, "Classic 9 Bar", 2.0);
  assert.ok(est !== null && est >= 2.0 && est <= 2.8, `Expected ~2.4g, got ${est}`);

  // Virtual scale water integration (1s samples = realistic continuous telemetry)
  const pts: TelemetryPoint[] = [
    ...Array.from({ length: 11 }, (_, s) => makePt({ timeSeconds: s, flow: 2.0 })),
    ...Array.from({ length: 15 }, (_, idx) => {
      const s = 11 + idx;
      return makePt({ timeSeconds: s, flow: 2.0 + ((idx + 1) / 15) * 1.0 });
    }),
  ];
  const waterMl = computeShotWaterInMl(pts); // 20 + 37.5 = 57.5 ml
  assert.ok(Math.abs(waterMl - 57.5) < 0.2, `Expected ~57.5ml, got ${waterMl}`);

  // Large telemetry gap (>2s) must be clamped safely to prevent runaway integration
  const gapPts: TelemetryPoint[] = [
    makePt({ timeSeconds: 0, flow: 2.0 }),
    makePt({ timeSeconds: 100, flow: 2.0 }),
  ];
  assert.equal(computeShotWaterInMl(gapPts), 4.0);

  // Before learning: fallback estimate = 18 * 2.0 + 36 = 72 ml
  const fallback = predictVirtualScaleTargetVolumeMl(store, {
    beanName: "El Diviso",
    profileTitle: "Classic 9 Bar",
    dose: 18,
    targetYield: 36,
  });
  assert.equal(fallback.confidence, "estimated");
  assert.equal(fallback.targetVolumeMl, 72);

  // Record 1 scaled shot: 80 ml in for 18 g dose -> 36 g yield => retention = 44 ml (2.44 ml/g)
  store = recordVirtualScaleObservation(store, {
    beanName: "El Diviso",
    profileTitle: "Classic 9 Bar",
    dose: 18,
    waterInMl: 80,
    yieldGrams: 36,
  });
  const learned = predictVirtualScaleTargetVolumeMl(store, {
    beanName: "El Diviso",
    profileTitle: "Classic 9 Bar",
    dose: 18,
    targetYield: 36,
  });
  assert.equal(learned.confidence, "learned");
  assert.equal(learned.targetVolumeMl, 80);
}

testFirstDropAlignmentAndSampling();
testGoldenShotResolution();
testStepExitReasonInference();
testStopEarlyAndVirtualScaleLearning();
console.log("v112_extraction_and_prediction.test.ts: ALL TESTS PASSED");
