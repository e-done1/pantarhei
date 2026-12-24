import assert from "node:assert/strict";
import type { ShotRecord } from "../src/types/shot.ts";
import type { TelemetryPoint } from "../src/services/telemetrySimulator.ts";
import {
  DEFAULT_MULTI_COMPARE_VISIBILITY,
  FULL_TECH_VISIBILITY,
  MAX_COMPARE_SHOTS,
  SHOT_COMPARE_PALETTE,
  alignShotForCompare,
  computeDeltaCurveSeries,
  computeHistoryKpiSummary,
  computeShotDiffRows,
  extractSharedStepNames,
  findLastNShotsOfSameBean,
  findPeakPressureTime,
  findProfileStepStartTime,
  getShotColorHex,
  groupHistoryShots,
} from "../src/utils/multiShotComparison.ts";

function buildTelemetry(opts: {
  duration: number;
  peakP: number;
  peakAt: number;
  firstDropAt: number;
  channelAt?: number;
  stepNames?: string[];
}): TelemetryPoint[] {
  const pts: TelemetryPoint[] = [];
  const stepNames = opts.stepNames || ["Preinfusion", "Rise", "Decline"];
  for (let i = 0; i <= opts.duration * 5; i++) {
    const t = Number((i * 0.2).toFixed(2));
    const phase = t < opts.firstDropAt ? "preinfusion" : t >= opts.duration ? "done" : "extraction";
    const stepIdx = t < opts.firstDropAt ? 0 : t < opts.peakAt ? 1 : 2;
    const stepName = stepNames[Math.min(stepIdx, stepNames.length - 1)];

    let pressure =
      t < opts.peakAt
        ? (opts.peakP * t) / Math.max(0.2, opts.peakAt)
        : Math.max(3, opts.peakP - ((t - opts.peakAt) / Math.max(1, opts.duration - opts.peakAt)) * 3.5);
    let flow = t < opts.firstDropAt ? 1.8 : 2.1 + (t - opts.firstDropAt) * 0.03;

    // Simulate a sharp resistance drop / channeling spike when requested
    if (opts.channelAt !== undefined && t >= opts.channelAt && t <= opts.channelAt + 1.8) {
      pressure *= 0.65;
      flow *= 1.85;
    }

    const weight = t < opts.firstDropAt ? 0 : Number(((t - opts.firstDropAt) * 1.9).toFixed(2));
    const weightFlow = t < opts.firstDropAt ? 0 : 1.9;
    const puckResistance = flow > 0.4 ? Number((pressure / (flow * flow)).toFixed(3)) : 0;

    pts.push({
      timestamp: 1_700_000_000_000 + i * 200,
      timeSeconds: t,
      pressure: Number(pressure.toFixed(2)),
      targetPressure: opts.peakP,
      flow: Number(flow.toFixed(2)),
      targetFlow: 2.2,
      weightFlow,
      weight,
      groupTemperature: 93.0,
      targetGroupTemp: 93.0,
      steamTemperature: 155,
      puckResistance,
      phase,
      profileFrame: stepIdx,
      stepName,
      channelDetected: false,
    });
  }
  return pts;
}

function makeShot(id: string, overrides: Partial<ShotRecord> = {}): ShotRecord {
  const ts = overrides.timestamp ?? Date.now();
  return {
    id,
    timestamp: ts,
    dateFormatted: "Today, 09:00",
    beanId: "bean-1",
    beanName: "Chelchele Natural",
    roaster: "Peony",
    profileTitle: "Blooming Espresso",
    grindSetting: "4.2",
    basket: "CB 18g",
    waterTemperature: 93,
    actualDose: 18,
    actualYield: 36,
    targetYield: 36,
    ratio: 2.0,
    durationSeconds: 26,
    peakPressure: 8.5,
    avgFlow: 2.2,
    tds: 9.5,
    ey: 19.0,
    rating: 8.5,
    channelDetected: false,
    channelCount: 0,
    tags: ["Sweet", "Floral"],
    telemetry: buildTelemetry({ duration: 26, peakP: 8.5, peakAt: 10, firstDropAt: 6 }),
    ...overrides,
  };
}

// 1. Palette & constants
assert.equal(MAX_COMPARE_SHOTS, 5, "MAX_COMPARE_SHOTS must be 5");
assert.equal(SHOT_COMPARE_PALETTE.length, 5, "Palette must define 5 distinct colors");
assert.notEqual(getShotColorHex(0, "dark"), getShotColorHex(1, "dark"));
assert.notEqual(getShotColorHex(0, "dark"), getShotColorHex(0, "light"));
assert.equal(DEFAULT_MULTI_COMPARE_VISIBILITY.pressure, true);
assert.equal(DEFAULT_MULTI_COMPARE_VISIBILITY.waterFlow, true);
assert.equal(DEFAULT_MULTI_COMPARE_VISIBILITY.dRdt, false);
assert.equal(FULL_TECH_VISIBILITY.dRdt, true);
assert.equal(FULL_TECH_VISIBILITY.channelFlags, true);

// 2. Peak pressure, profile step start, shared step names
const shotA = makeShot("s1", {
  grindSetting: "4.0",
  durationSeconds: 30,
  actualYield: 35,
  ey: 19.8,
  rating: 9.5,
  isGoldenShot: true,
  peakPressure: 9.0,
  telemetry: buildTelemetry({
    duration: 30,
    peakP: 9.0,
    peakAt: 12,
    firstDropAt: 7,
    stepNames: ["Preinfusion", "Ramp", "Decline"],
  }),
});
const shotB = makeShot("s2", {
  grindSetting: "4.4",
  durationSeconds: 22,
  actualYield: 38,
  ey: 18.2,
  rating: 7.5,
  peakPressure: 7.8,
  channelDetected: true,
  channelCount: 2,
  telemetry: buildTelemetry({
    duration: 22,
    peakP: 7.8,
    peakAt: 9,
    firstDropAt: 5,
    channelAt: 13,
    stepNames: ["Preinfusion", "Ramp", "Decline"],
  }),
});
const shotC = makeShot("s3", {
  beanName: "La Pradera Sidra",
  roaster: "Tanat",
  grindSetting: "3.8",
  durationSeconds: 28,
  ey: 20.1,
  rating: 9.0,
  timestamp: Date.now() - 86_400_000,
  telemetry: buildTelemetry({
    duration: 28,
    peakP: 8.2,
    peakAt: 11,
    firstDropAt: 6,
    stepNames: ["Preinfusion", "Soak", "Decline"],
  }),
});

assert.ok(Math.abs(findPeakPressureTime(shotA.telemetry) - 12) <= 0.25, "Peak pressure near 12s");
assert.ok(Math.abs(findProfileStepStartTime(shotA.telemetry, "Ramp") - 7) <= 0.25, "Ramp starts near 7s");
const shared = extractSharedStepNames([shotA, shotB, shotC]);
assert.equal(shared[0], "Preinfusion");
assert.ok(shared.includes("Decline"));

// 3. alignShotForCompare across all 4 modes + manual nudge + dRdt/channel shift
const alignStart = alignShotForCompare(shotA, "start");
assert.equal(alignStart.offsetSeconds, 0);

const alignFirstDrop = alignShotForCompare(shotA, "first_drop", { nudgeSeconds: 0.5 });
assert.ok(alignFirstDrop.firstDropSeconds > 0);
assert.equal(alignFirstDrop.nudgeSeconds, 0.5);
const expectedShift = 0.5 - alignFirstDrop.offsetSeconds;
assert.ok(Math.abs(alignFirstDrop.alignedTelemetry[0].alignedTime - expectedShift) < 0.01);

const alignPeak = alignShotForCompare(shotA, "peak_pressure");
assert.ok(Math.abs(alignPeak.offsetSeconds - 12) <= 0.25);

const alignStep = alignShotForCompare(shotA, "profile_step", { stepName: "Ramp" });
assert.ok(Math.abs(alignStep.offsetSeconds - 7) <= 0.25);

const alignChannel = alignShotForCompare(shotB, "first_drop", { sensitivity: "sensitive" });
assert.ok(alignChannel.dRdtSeries.length > 0, "dR/dt series should be computed");
if (alignChannel.channelEvents.length > 0) {
  const ev = alignChannel.channelEvents[0];
  assert.ok(
    Math.abs(ev.alignedTime - (ev.timeSeconds - alignChannel.offsetSeconds)) < 0.01,
    "Channel events must shift with alignment offset"
  );
}

// 4. Delta curve calculation
const baseAligned = alignShotForCompare(shotA, "first_drop");
const deltaP = computeDeltaCurveSeries(alignChannel.alignedTelemetry, baseAligned.alignedTelemetry, "pressure", 0.5);
assert.ok(deltaP.length > 5, "Delta pressure curve should contain overlapping samples");
const deltaSelf = computeDeltaCurveSeries(baseAligned.alignedTelemetry, baseAligned.alignedTelemetry, "flow", 1.0);
assert.ok(deltaSelf.every((pt) => Math.abs(pt.delta) < 0.001), "Self delta must be 0");

// 5. KPI Summary, Grouping & Compare Last 3
const nowMs = Date.now();
const sToday1 = makeShot("t1", { timestamp: nowMs - 1000, rating: 9.5, grindSetting: "4.0", ey: 20.0, durationSeconds: 30 });
const sToday2 = makeShot("t2", { timestamp: nowMs - 2000, rating: 8.0, grindSetting: "4.2", ey: 18.0, durationSeconds: 26 });
const sYesterday = makeShot("y1", {
  timestamp: nowMs - 86_400_000,
  beanName: "La Pradera Sidra",
  roaster: "Tanat",
  rating: 9.0,
  grindSetting: "3.8",
  ey: 19.0,
  durationSeconds: 28,
});

const kpi = computeHistoryKpiSummary([sToday1, sToday2, sYesterday]);
assert.equal(kpi.count, 3);
assert.equal(kpi.avgDuration, 28);
assert.equal(kpi.avgEy, 19);
assert.equal(kpi.bestShot?.id, "t1");
assert.equal(kpi.topGrind, "4.0");

assert.equal(groupHistoryShots([sToday1, sToday2, sYesterday], "none", nowMs).length, 1);
const byDay = groupHistoryShots([sToday1, sToday2, sYesterday], "day", nowMs);
assert.equal(byDay.length, 2);
assert.equal(byDay[0].label, "Today");
assert.equal(byDay[1].label, "Yesterday");

const byBean = groupHistoryShots([sToday1, sToday2, sYesterday], "bean", nowMs);
assert.equal(byBean.length, 2);

const last2SameBean = findLastNShotsOfSameBean([sToday1, sToday2, sYesterday], "Chelchele Natural", 3);
assert.equal(last2SameBean.length, 2);
assert.ok(last2SameBean.every((s) => s.beanName === "Chelchele Natural"));

// 6. Diff Matrix rows
const diffRows = computeShotDiffRows([shotA, shotB], shotA.id);
const grindRow = diffRows.find((r) => r.key === "grind");
assert.ok(grindRow && grindRow.hasDiff, "Grind row must flag diff between 4.0 and 4.4");
assert.equal(grindRow?.cells[0].isBaseline, true);
assert.equal(grindRow?.cells[1].deltaText, "+0.4");

const profileRow = diffRows.find((r) => r.key === "profile");
assert.ok(profileRow && !profileRow.hasDiff, "Identical profile should not flag diff");

const timeRow = diffRows.find((r) => r.key === "time");
assert.equal(timeRow?.cells[1].deltaText, "-8.0s");

console.log("✅ history_browser_and_multishot_compare.test.ts passed!");
