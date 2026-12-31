import assert from "node:assert/strict";
import type { ShotRecord } from "../src/types/shot.ts";
import type { TelemetryPoint } from "../src/services/telemetrySimulator.ts";
import { SOUND_EVENT_META, SOUND_PACKS } from "../src/services/soundEngine.ts";
import {
  DEFAULT_REF_ALERT_CONFIG,
  REF_PRESET_THRESHOLDS,
  buildReferenceEnvelope,
  computeBollingerTunnelBounds,
  computeRefPopoverPosition,
  detectReferenceDeviations,
  makeBeanProfileKey,
  normalizeRefAlertConfig,
  resolveReferenceShots,
  shouldRenderReferenceTunnel,
  type PinnedReferenceRegistry,
} from "../src/utils/referenceEnvelope.ts";

function buildCurve(opts: {
  duration: number;
  pressureAt: (t: number) => number;
  flowAt: (t: number) => number;
  firstDropAt: number;
}): TelemetryPoint[] {
  const pts: TelemetryPoint[] = [];
  for (let i = 0; i <= opts.duration * 5; i++) {
    const t = Number((i * 0.2).toFixed(2));
    const p = opts.pressureAt(t);
    const f = opts.flowAt(t);
    const w = t < opts.firstDropAt ? 0 : Number(((t - opts.firstDropAt) * 1.8).toFixed(2));
    const wf = t < opts.firstDropAt ? 0 : 1.8;
    pts.push({
      timestamp: 1_700_000_000_000 + i * 200,
      timeSeconds: t,
      pressure: Number(p.toFixed(3)),
      targetPressure: 8,
      flow: Number(f.toFixed(3)),
      targetFlow: 2,
      weightFlow: wf,
      weight: w,
      groupTemperature: 93,
      targetGroupTemp: 93,
      steamTemperature: 155,
      puckResistance: f > 0.3 ? Number((p / (f * f)).toFixed(3)) : 0,
      phase: t < opts.firstDropAt ? "preinfusion" : t >= opts.duration ? "done" : "extraction",
      channelDetected: false,
    });
  }
  return pts;
}

function makeShot(id: string, telemetry: TelemetryPoint[], overrides: Partial<ShotRecord> = {}): ShotRecord {
  return {
    id,
    timestamp: overrides.timestamp ?? Date.now(),
    dateFormatted: "Today",
    beanId: "b1",
    beanName: "Chelchele Natural",
    roaster: "Peony",
    profileTitle: "Blooming Espresso",
    grindSetting: "4.0",
    basket: "CB 18g",
    waterTemperature: 93,
    actualDose: 18,
    actualYield: 36,
    targetYield: 36,
    ratio: 2.0,
    durationSeconds: 26,
    peakPressure: 8.0,
    avgFlow: 2.0,
    rating: 8.5,
    channelDetected: false,
    channelCount: 0,
    tags: [],
    telemetry,
    ...overrides,
  };
}

// 1. deviation_alert sound event exists & all 5 packs are defined
assert.ok(
  SOUND_EVENT_META.some((e) => e.id === "deviation_alert"),
  "soundEngine must expose deviation_alert event"
);
assert.equal(SOUND_PACKS.length, 5, "All 5 tactile sound packs must be present");

// 2. makeBeanProfileKey & normalizeRefAlertConfig
assert.equal(makeBeanProfileKey(" Chelchele ", "Blooming Espresso "), "chelchele::blooming espresso");
assert.equal(makeBeanProfileKey("", "Blooming"), "");
const cfg = normalizeRefAlertConfig({ pressurePct: 99, flowPct: 1, minDurationSeconds: 0.1 });
assert.equal(cfg.pressurePct, 40);
assert.equal(cfg.flowPct, 5);
assert.equal(cfg.minDurationSeconds, 0.4);

// 3. Percentage scaling: 2 bar shot (0.18b drop = 9%) triggers Strict (8%), NOT Normal (12%)
const lowRef1 = makeShot("lr1", buildCurve({ duration: 24, firstDropAt: 5, pressureAt: () => 2.0, flowAt: () => 2.5 }));
const lowRef2 = makeShot("lr2", buildCurve({ duration: 24, firstDropAt: 5, pressureAt: () => 2.0, flowAt: () => 2.5 }));
const lowCur = buildCurve({
  duration: 24,
  firstDropAt: 5,
  pressureAt: (t) => (t >= 10 && t <= 14 ? 1.82 : 2.0), // -0.18b = -9%
  flowAt: () => 2.5,
});
const lowEnv = buildReferenceEnvelope([lowRef1, lowRef2], lowCur, { mode: "auto" });
assert.ok(lowEnv, "Low-pressure envelope must build");
const strictLowAlerts = detectReferenceDeviations(lowCur, lowEnv, {
  ...DEFAULT_REF_ALERT_CONFIG,
  preset: "strict",
  ...REF_PRESET_THRESHOLDS.strict,
});
const normalLowAlerts = detectReferenceDeviations(lowCur, lowEnv, {
  ...DEFAULT_REF_ALERT_CONFIG,
  preset: "normal",
  ...REF_PRESET_THRESHOLDS.normal,
});
assert.equal(strictLowAlerts.length, 1, "At 2 bar, -9% (-0.18b) must trigger Strict (8%)");
assert.equal(strictLowAlerts[0].metric, "pressure");
assert.ok(strictLowAlerts[0].deltaPct < -8 && strictLowAlerts[0].deltaPct > -10);
assert.equal(normalLowAlerts.length, 0, "At 2 bar, -9% must NOT trigger Normal (12%)");

// 4. Percentage scaling: 7 bar shot (-0.98b = -14%) triggers Normal (12%), NOT Relaxed (20%)
const hiRef1 = makeShot("hr1", buildCurve({ duration: 24, firstDropAt: 5, pressureAt: () => 7.0, flowAt: () => 2.0 }));
const hiRef2 = makeShot("hr2", buildCurve({ duration: 24, firstDropAt: 5, pressureAt: () => 7.0, flowAt: () => 2.0 }));
const hiCur = buildCurve({
  duration: 24,
  firstDropAt: 5,
  pressureAt: (t) => (t >= 10 && t <= 14 ? 6.02 : 7.0), // -0.98b = -14%
  flowAt: () => 2.0,
});
const hiEnv = buildReferenceEnvelope([hiRef1, hiRef2], hiCur, { mode: "auto" });
assert.equal(
  detectReferenceDeviations(hiCur, hiEnv, {
    ...DEFAULT_REF_ALERT_CONFIG,
    preset: "normal",
    ...REF_PRESET_THRESHOLDS.normal,
  }).length,
  1,
  "At 7 bar, -14% must trigger Normal (12%)"
);
assert.equal(
  detectReferenceDeviations(hiCur, hiEnv, {
    ...DEFAULT_REF_ALERT_CONFIG,
    preset: "relaxed",
    ...REF_PRESET_THRESHOLDS.relaxed,
  }).length,
  0,
  "At 7 bar, -14% must NOT trigger Relaxed (20%)"
);

// 5. Noise floor guard near 0 bar / 0 flow
const zeroRef1 = makeShot("zr1", buildCurve({ duration: 20, firstDropAt: 5, pressureAt: () => 0.1, flowAt: () => 0.1 }));
const zeroRef2 = makeShot("zr2", buildCurve({ duration: 20, firstDropAt: 5, pressureAt: () => 0.1, flowAt: () => 0.1 }));
const zeroCur = buildCurve({ duration: 20, firstDropAt: 5, pressureAt: () => 0.2, flowAt: () => 0.2 });
const zeroEnv = buildReferenceEnvelope([zeroRef1, zeroRef2], zeroCur, { mode: "auto" });
assert.equal(
  detectReferenceDeviations(zeroCur, zeroEnv, DEFAULT_REF_ALERT_CONFIG).length,
  0,
  "Tiny near-zero fluctuations must stay silent"
);

// 6. Sustained duration filter (0.4s blip ignored) & max-3 clustering cap
const blipCur = buildCurve({
  duration: 24,
  firstDropAt: 5,
  pressureAt: (t) => (t >= 10 && t <= 10.4 ? 4.0 : 7.0),
  flowAt: () => 2.0,
});
assert.equal(
  detectReferenceDeviations(blipCur, hiEnv, DEFAULT_REF_ALERT_CONFIG).length,
  0,
  "Brief 0.4s blip must NOT trigger alert"
);

const manyCur = buildCurve({
  duration: 30,
  firstDropAt: 5,
  pressureAt: (t) =>
    (t >= 3 && t <= 4.5) ||
    (t >= 9 && t <= 10.5) ||
    (t >= 15 && t <= 16.5) ||
    (t >= 21 && t <= 22.5)
      ? 4.2
      : 7.0,
  flowAt: () => 2.0,
});
const manyEnv = buildReferenceEnvelope(
  [
    makeShot("mr1", buildCurve({ duration: 30, firstDropAt: 5, pressureAt: () => 7.0, flowAt: () => 2.0 })),
    makeShot("mr2", buildCurve({ duration: 30, firstDropAt: 5, pressureAt: () => 7.0, flowAt: () => 2.0 })),
  ],
  manyCur,
  { mode: "auto" }
);
const manyAlerts = detectReferenceDeviations(manyCur, manyEnv, DEFAULT_REF_ALERT_CONFIG);
assert.equal(manyAlerts.length, 3, "Alerts must be capped at 3 per shot");

// 7. First-drop alignment prevents false preinfusion shift alerts
const shiftedRef1 = makeShot("sr1", buildCurve({ duration: 28, firstDropAt: 5, pressureAt: (t) => (t < 5 ? 2 : 8), flowAt: () => 2 }));
const shiftedRef2 = makeShot("sr2", buildCurve({ duration: 28, firstDropAt: 5, pressureAt: (t) => (t < 5 ? 2 : 8), flowAt: () => 2 }));
const shiftedCur = buildCurve({ duration: 30, firstDropAt: 7, pressureAt: (t) => (t < 7 ? 2 : 8), flowAt: () => 2 });
const shiftedEnv = buildReferenceEnvelope([shiftedRef1, shiftedRef2], shiftedCur, { mode: "auto" });
assert.equal(shiftedEnv?.alignmentShiftActive, true, "First-drop shift must activate when both pass first drop");
assert.equal(
  detectReferenceDeviations(shiftedCur, shiftedEnv, DEFAULT_REF_ALERT_CONFIG).length,
  0,
  "Shifted identical extraction must produce 0 false alerts after first-drop alignment"
);

// 8. Shared (bean + profile) auto vs pinned resolution
const pool = [
  makeShot("p1", hiRef1.telemetry, { rating: 7.5, channelDetected: true }),
  makeShot("p2", hiRef1.telemetry, { rating: 9.0, channelDetected: false }),
  makeShot("p3", hiRef1.telemetry, { rating: 8.2, isGoldenShot: true, channelDetected: false }),
  makeShot("p4", hiRef1.telemetry, { rating: 9.5, channelDetected: false }),
  makeShot("other", hiRef1.telemetry, { beanName: "Different Bean" }),
];
const autoRes = resolveReferenceShots(pool, "Chelchele Natural", "Blooming Espresso", { maxRefs: 3 });
assert.equal(autoRes.mode, "auto");
assert.equal(autoRes.candidates.length, 4, "Must exclude shots from other beans");
assert.equal(autoRes.refShots[0].id, "p3", "Golden shot must rank first in auto mode");
assert.equal(autoRes.refShots[1].id, "p4", "Clean highest-rated shot must rank second");

const reg: PinnedReferenceRegistry = {
  [makeBeanProfileKey("Chelchele Natural", "Blooming Espresso")]: {
    mode: "pinned",
    shotIds: ["p1", "p2"],
    updatedAt: Date.now(),
  },
};
const pinRes = resolveReferenceShots(pool, "Chelchele Natural", "Blooming Espresso", { registry: reg });
assert.equal(pinRes.mode, "pinned");
assert.deepEqual(
  pinRes.refShots.map((s) => s.id),
  ["p1", "p2"],
  "Pinned registry must override auto selection"
);

// 9. Bollinger tunnel defaults, bounds math & visibility gating
assert.equal(DEFAULT_REF_ALERT_CONFIG.showTunnelOnLive, true);
assert.equal(DEFAULT_REF_ALERT_CONFIG.showTunnelOnStatic, true);
const tunnelOffCfg = normalizeRefAlertConfig({ showTunnelOnLive: false, showTunnelOnStatic: false });
assert.equal(tunnelOffCfg.showTunnelOnLive, false);
assert.equal(tunnelOffCfg.showTunnelOnStatic, false);
const tunnelDefaultCfg = normalizeRefAlertConfig({});
assert.equal(tunnelDefaultCfg.showTunnelOnLive, true);
assert.equal(tunnelDefaultCfg.showTunnelOnStatic, true);

// Envelope populates weightFlow & weight stats
const envWithWf = buildReferenceEnvelope([hiRef1, hiRef2], [], { mode: "auto" });
assert.ok(envWithWf && envWithWf.bins.length > 0);
const midBin = envWithWf.bins.find((b) => b.timeSeconds >= 10 && b.wfMed > 0);
assert.ok(midBin, "Expected a post-first-drop bin with positive wfMed");
assert.ok(midBin.wfMax >= midBin.wfMed && midBin.wfMed >= midBin.wfMin);
assert.ok(midBin.wMax >= midBin.wMed && midBin.wMed >= midBin.wMin);

// Proportional scaling: 2 bar vs 8 bar tunnel half-width
const lowBarBin = {
  timeSeconds: 10,
  pMin: 2, pMax: 2, pMed: 2,
  fMin: 2, fMax: 2, fMed: 2,
  wfMin: 1.5, wfMax: 1.5, wfMed: 1.5,
  wMin: 12, wMax: 12, wMed: 12,
  count: 2,
};
const highBarBin = {
  ...lowBarBin,
  pMin: 8, pMax: 8, pMed: 8,
};
const lowB = computeBollingerTunnelBounds(lowBarBin, DEFAULT_REF_ALERT_CONFIG);
const highB = computeBollingerTunnelBounds(highBarBin, DEFAULT_REF_ALERT_CONFIG);
const lowWidthP = lowB.pressure.high - lowB.pressure.low;
const highWidthP = highB.pressure.high - highB.pressure.low;
assert.ok(Math.abs(lowWidthP - 2 * 2 * 0.12) < 0.001, `Expected 2b tunnel width ~0.48, got ${lowWidthP}`);
assert.ok(Math.abs(highWidthP - 2 * 8 * 0.12) < 0.001, `Expected 8b tunnel width ~1.92, got ${highWidthP}`);
assert.ok(highWidthP > lowWidthP * 3.5, "8 bar tunnel must scale proportionally wider than 2 bar tunnel");
assert.ok(lowB.flow.high > lowB.flow.coreHigh && lowB.flow.low < lowB.flow.coreLow);
assert.ok(lowB.weightFlow.high > lowB.weightFlow.coreHigh && lowB.weightFlow.low < lowB.weightFlow.coreLow);
assert.ok(lowB.weight.high > lowB.weight.coreHigh && lowB.weight.low < lowB.weight.coreLow);

// Non-negative lower clamping & single pinned ref produces non-zero tunnel
const nearZeroBin = {
  ...lowBarBin,
  pMin: 0.05, pMax: 0.05, pMed: 0.05,
  fMin: 0.05, fMax: 0.05, fMed: 0.05,
  wfMin: 0, wfMax: 0, wfMed: 0,
  wMin: 0, wMax: 0, wMed: 0,
};
const nearZeroB = computeBollingerTunnelBounds(nearZeroBin, DEFAULT_REF_ALERT_CONFIG);
assert.equal(nearZeroB.pressure.low, 0);
assert.ok(nearZeroB.pressure.high >= 0.169, `Expected >= 0.17 (within float eps), got ${nearZeroB.pressure.high}`);
assert.equal(nearZeroB.flow.low, 0);
assert.equal(nearZeroB.weightFlow.low, 0);
assert.equal(nearZeroB.weight.low, 0);

// shouldRenderReferenceTunnel gating rules
assert.equal(shouldRenderReferenceTunnel(envWithWf, DEFAULT_REF_ALERT_CONFIG, "live"), true);
assert.equal(shouldRenderReferenceTunnel(envWithWf, DEFAULT_REF_ALERT_CONFIG, "static"), true);
// Decoupled from alert enabled toggle: turning deviation alerts off still renders guardrail tunnels
assert.equal(
  shouldRenderReferenceTunnel(envWithWf, normalizeRefAlertConfig({ enabled: false }), "live"),
  true
);
assert.equal(
  shouldRenderReferenceTunnel(envWithWf, normalizeRefAlertConfig({ enabled: false }), "static"),
  true
);
assert.equal(
  shouldRenderReferenceTunnel(envWithWf, normalizeRefAlertConfig({ showTunnelOnLive: false }), "live"),
  false
);
assert.equal(
  shouldRenderReferenceTunnel(envWithWf, normalizeRefAlertConfig({ showTunnelOnLive: false }), "static"),
  true
);
const singleAutoEnv = buildReferenceEnvelope([hiRef1], [], { mode: "auto" });
const singlePinnedEnv = buildReferenceEnvelope([hiRef1], [], { mode: "pinned" });
assert.equal(shouldRenderReferenceTunnel(singleAutoEnv, DEFAULT_REF_ALERT_CONFIG, "live"), false);
assert.equal(shouldRenderReferenceTunnel(singlePinnedEnv, DEFAULT_REF_ALERT_CONFIG, "live"), true);

// 10. Clamped RefPillAndPopover layout keeps wrapped row-2 popovers strictly inside center pane
const row2LeftBtn = computeRefPopoverPosition({
  buttonRect: { left: 370, right: 440, top: 196, bottom: 218, width: 70 },
  boundsRect: { left: 356, right: 1268, top: 110, bottom: 750 },
  viewportWidth: 1280,
  viewportHeight: 800,
});
assert.equal(row2LeftBtn.left, 366, "Row-2 left-edge button must clamp inside center pane left bound");
assert.equal(row2LeftBtn.top, 224);
assert.equal(row2LeftBtn.width, 320);

const row1RightBtn = computeRefPopoverPosition({
  buttonRect: { left: 1180, right: 1255, top: 168, bottom: 190, width: 75 },
  boundsRect: { left: 356, right: 1268, top: 110, bottom: 750 },
  viewportWidth: 1280,
  viewportHeight: 800,
});
assert.equal(row1RightBtn.left, 938, "Right-edge button must clamp inside center pane right bound");
assert.equal(row1RightBtn.left + row1RightBtn.width, 1258);

const bottomBtn = computeRefPopoverPosition({
  buttonRect: { left: 600, right: 675, top: 700, bottom: 722, width: 75 },
  boundsRect: { left: 356, right: 1268, top: 110, bottom: 750 },
  viewportWidth: 1280,
  viewportHeight: 800,
});
assert.equal(bottomBtn.top, undefined, "Bottom trigger must flip popover above button");
assert.equal(bottomBtn.bottom, 800 - 700 + 6);

const narrowPane = computeRefPopoverPosition({
  buttonRect: { left: 400, right: 470, top: 160, bottom: 182, width: 70 },
  boundsRect: { left: 360, right: 620, top: 80, bottom: 540 },
  viewportWidth: 640,
  viewportHeight: 552,
});
assert.equal(narrowPane.width, 240, "Narrow container must shrink popover width to fit bounds");
assert.equal(narrowPane.left, 370);

console.log("✅ reference_envelope_and_deviation_alerts.test.ts passed!");
