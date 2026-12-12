import assert from "node:assert/strict";
import { test } from "node:test";
import type { TelemetryPoint } from "../src/services/telemetrySimulator.ts";
import {
  extractStepMarkers,
  calculateStepLayout,
  type StepMarker,
} from "../src/utils/stepMarkers.ts";

function makePoint(overrides: Partial<TelemetryPoint> & { timeSeconds: number }): TelemetryPoint {
  return {
    timestamp: Date.now(),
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
    channelDetected: false,
    ...overrides,
  };
}

test("Step Indications: First Step positioned between start and first step", () => {
  const padLeft = 48;
  const plotW = 600;
  const padTop = 24;
  const plotH = 260;
  const maxSeconds = 30;
  const mockMeasure = (str: string) => str.length * 5.5;

  const markers: StepMarker[] = [
    { timeSeconds: 0, name: "Pre-infusion" },
    { timeSeconds: 5.0, name: "Soak" },
    { timeSeconds: 8.0, name: "Extraction" },
    { timeSeconds: 18.0, name: "Decline" },
  ];

  const layout = calculateStepLayout({
    stepMarkers: markers,
    padLeft,
    plotW,
    padTop,
    plotH,
    finalTime: 28,
    maxSeconds,
    measureTextWidth: mockMeasure,
  });

  assert.ok(layout.firstStep, "First step must exist");
  assert.equal(layout.firstStep.name, "Pre-infusion");

  const x0 = padLeft;
  const x1 = padLeft + (5.0 / 30) * 600; // 148
  assert.ok(
    layout.firstStep.badgeX > x0 && layout.firstStep.badgeX < x1,
    `First step badgeX (${layout.firstStep.badgeX}) must be between start (${x0}) and first step line (${x1})`
  );
});

test("Step Indications: Crowded steps assigned different heights from top of axis", () => {
  const padLeft = 48;
  const plotW = 600;
  const padTop = 24;
  const plotH = 260;
  const maxSeconds = 30;
  const mockMeasure = (str: string) => str.length * 5.5;

  const markers: StepMarker[] = [
    { timeSeconds: 0, name: "Pre-infusion" },
    { timeSeconds: 4.0, name: "Soak" },
    { timeSeconds: 6.5, name: "Extraction" },
    { timeSeconds: 20.0, name: "Decline" },
  ];

  const layout = calculateStepLayout({
    stepMarkers: markers,
    padLeft,
    plotW,
    padTop,
    plotH,
    finalTime: 28,
    maxSeconds,
    measureTextWidth: mockMeasure,
  });

  const soak = layout.transitions.find((t) => t.name === "Soak")!;
  const extraction = layout.transitions.find((t) => t.name === "Extraction")!;
  const decline = layout.transitions.find((t) => t.name === "Decline")!;

  assert.ok(soak, "Soak transition exists");
  assert.ok(extraction, "Extraction transition exists");

  assert.notEqual(soak.tier, layout.firstStep!.tier, "Soak must be on a different tier than Pre-infusion");
  assert.notEqual(extraction.tier, soak.tier, "Extraction must be on a different tier than Soak when crowded");

  assert.notEqual(soak.badgeY, extraction.badgeY, "Crowded steps must have badges at different Y heights");
  assert.notEqual(soak.lineStartY, extraction.lineStartY, "Crowded steps must have lines starting at different heights");

  assert.equal(soak.lineStartY, soak.badgeY + 17, "Line must be glued right to the bottom of the Soak badge");
  assert.equal(extraction.lineStartY, extraction.badgeY + 17, "Line must be glued right to the bottom of the Extraction badge");

  assert.equal(decline.tier, 0, "Uncrowded step can return to Tier 0");
});

test("Step Indications: extractStepMarkers skips preheat/done, maps profileFrame, and handles duplicate step names", () => {
  const profileSteps = [
    { name: "Fill" },
    { name: "Bloom" },
    { name: "Ramp" },
    { name: "Ramp" },
  ];

  const liveStream: TelemetryPoint[] = [
    makePoint({ timeSeconds: 0, phase: "idle", stepName: "Preheating Shot", profileFrame: 0 }),
    makePoint({ timeSeconds: 0.1, phase: "preinfusion", stepName: "Pre-infusion", profileFrame: 0 }),
    makePoint({ timeSeconds: 2.5, phase: "preinfusion", stepName: "Pre-infusion", profileFrame: 0 }),
    makePoint({ timeSeconds: 4.0, phase: "soak", stepName: "Soak", profileFrame: 1 }),
    makePoint({ timeSeconds: 9.0, phase: "extraction", stepName: "Extraction", profileFrame: 2 }),
    makePoint({ timeSeconds: 14.0, phase: "extraction", stepName: "Extraction", profileFrame: 3 }),
    makePoint({ timeSeconds: 22.0, phase: "done", stepName: "Done", profileFrame: 3 }),
  ];

  const markers = extractStepMarkers(liveStream, profileSteps);
  assert.equal(markers.length, 4);
  assert.deepEqual(
    markers.map((m) => ({ name: m.name, t: m.timeSeconds, frame: m.frameIndex })),
    [
      { name: "Fill", t: 0.1, frame: 0 },
      { name: "Bloom", t: 4.0, frame: 1 },
      { name: "Ramp", t: 9.0, frame: 2 },
      { name: "Ramp", t: 14.0, frame: 3 },
    ]
  );

  // Incremental live updates: slice prefix should yield progressive markers
  const partialMarkers = extractStepMarkers(liveStream.slice(0, 4), profileSteps);
  assert.deepEqual(
    partialMarkers.map((m) => m.name),
    ["Fill", "Bloom"]
  );
});

test("Step Indications: Live mode keeps step-0 label stable, prevents tier overlaps, and re-projects as X-axis grows", () => {
  const padLeft = 48;
  const plotW = 700;
  const padTop = 24;
  const plotH = 260;
  const mockMeasure = (str: string) => str.length * 5.5;

  // Frame 1 (still in step 0): label stays stable without oscillating time range
  const step0Only: StepMarker[] = [{ timeSeconds: 0.2, name: "Pre-infusion", frameIndex: 0 }];
  const tick1 = calculateStepLayout({
    stepMarkers: step0Only,
    padLeft,
    plotW,
    padTop,
    plotH,
    finalTime: 2.1,
    maxSeconds: 35,
    measureTextWidth: mockMeasure,
    isLive: true,
  });
  const tick2 = calculateStepLayout({
    stepMarkers: step0Only,
    padLeft,
    plotW,
    padTop,
    plotH,
    finalTime: 4.8,
    maxSeconds: 35,
    measureTextWidth: mockMeasure,
    isLive: true,
  });

  assert.equal(tick1.firstStep?.label, "Pre-infusion");
  assert.equal(tick2.firstStep?.label, "Pre-infusion");
  assert.equal(tick1.firstStep?.isActive, true);
  assert.equal(tick1.transitions.length, 0);

  // Rapid crowded live step moves at 3.0s, 5.2s, 7.1s, 9.0s
  const rapidMarkers: StepMarker[] = [
    { timeSeconds: 0.1, name: "Fill", frameIndex: 0 },
    { timeSeconds: 3.0, name: "Pressure Hold", frameIndex: 1 },
    { timeSeconds: 5.2, name: "Infusion Ramp", frameIndex: 2 },
    { timeSeconds: 7.1, name: "Peak Flow", frameIndex: 3 },
    { timeSeconds: 9.0, name: "Decline", frameIndex: 4 },
  ];

  const liveLayout35 = calculateStepLayout({
    stepMarkers: rapidMarkers,
    padLeft,
    plotW,
    padTop,
    plotH,
    finalTime: 12.0,
    maxSeconds: 35,
    measureTextWidth: mockMeasure,
    isLive: true,
  });

  assert.equal(liveLayout35.firstStep?.isActive, false);
  assert.equal(liveLayout35.transitions.length, 4);
  assert.equal(liveLayout35.transitions[3].isActive, true);
  assert.equal(liveLayout35.transitions[2].isActive, false);

  // Verify no two badges on the same tier horizontally overlap
  const allPlaced = [
    {
      left: liveLayout35.firstStep!.badgeX - liveLayout35.firstStep!.badgeW / 2,
      right: liveLayout35.firstStep!.badgeX + liveLayout35.firstStep!.badgeW / 2,
      tier: liveLayout35.firstStep!.tier,
      name: liveLayout35.firstStep!.name,
    },
    ...liveLayout35.transitions.map((t) => ({
      left: t.badgeX - t.width / 2,
      right: t.badgeX + t.width / 2,
      tier: t.tier,
      name: t.name,
    })),
  ];

  for (let i = 0; i < allPlaced.length; i++) {
    for (let j = i + 1; j < allPlaced.length; j++) {
      if (allPlaced[i].tier === allPlaced[j].tier) {
        const separated =
          allPlaced[i].right + 6 <= allPlaced[j].left ||
          allPlaced[j].right + 6 <= allPlaced[i].left;
        assert.ok(
          separated,
          `Badges '${allPlaced[i].name}' and '${allPlaced[j].name}' overlap on tier ${allPlaced[i].tier}`
        );
      }
    }
  }

  // Dynamic X-axis expansion (35s -> 45s): lineX shifts left proportionally
  const liveLayout45 = calculateStepLayout({
    stepMarkers: rapidMarkers,
    padLeft,
    plotW,
    padTop,
    plotH,
    finalTime: 41.0,
    maxSeconds: 45,
    measureTextWidth: mockMeasure,
    isLive: true,
  });

  assert.ok(
    liveLayout45.transitions[0].lineX < liveLayout35.transitions[0].lineX,
    "Expanding maxSeconds from 35s to 45s must re-project existing step lines proportionally"
  );
});
