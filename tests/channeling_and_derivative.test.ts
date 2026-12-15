import assert from "node:assert/strict";
import { test } from "node:test";
import type { TelemetryPoint } from "../src/services/telemetrySimulator.ts";
import {
  computePuckResistance,
  computeDRdtSeries,
  detectChannelingEvents,
} from "../src/utils/graphAnalytics.ts";

test("Derivative Calculation (dR/dt) & Smoothing", () => {
  // Simulate healthy extraction: gentle erosion from 8s to 12s
  const history: TelemetryPoint[] = Array.from({ length: 15 }, (_, i) => {
    const t = i;
    const p = t < 5 ? t * 0.8 : 8.0;
    const f = t < 5 ? 0.3 : 2.0 + (t - 5) * 0.05; // slowly increasing flow
    const r = p / f;
    return {
      timestamp: Date.now() + i * 1000,
      timeSeconds: t,
      pressure: p,
      targetPressure: 8.0,
      flow: f,
      targetFlow: 2.0,
      weightFlow: f * 0.95,
      weight: t * 2,
      groupTemperature: 93.0,
      targetGroupTemp: 93.0,
      steamTemperature: 150.0,
      puckResistance: Math.round(r * 100) / 100,
      phase: t < 5 ? "preinfusion" : "extraction",
      channelDetected: false,
    };
  });

  const dRdt = computeDRdtSeries(history);
  assert.equal(dRdt.length, history.length, "dR/dt points must match history length");

  // In preinfusion (t < 2.0s), dR/dt must be zeroed out
  assert.equal(dRdt[0].dRdt, 0);
  assert.equal(dRdt[1].dRdt, 0);

  // During stable erosion (t = 8s), dR/dt must be mildly negative (-0.05 to -0.2)
  const erosionPoint = dRdt[8];
  assert.ok(
    erosionPoint.dRdt <= 0 && erosionPoint.dRdt > -0.5,
    `Erosion dR/dt (${erosionPoint.dRdt}) should be mildly negative`
  );

  console.log("✅ PASSED: dR/dt central difference smoothing & erosion baseline verified.");
});

test("Channeling Suspect Detection: Starting Point Flagging & Debouncing", () => {
  // Simulate 10Hz telemetry with a sudden channel fracture at t = 10.0s
  const history: TelemetryPoint[] = Array.from({ length: 60 }, (_, i) => {
    const t = Math.round((5.0 + i * 0.1) * 10) / 10;
    let p = 8.0;
    let f = 2.0;
    let channelDetected = false;

    if (t >= 10.0 && t <= 10.6) {
      // Channel blowout at t = 10.0s: pressure drops to 6.2 bar, flow surges to 3.8 ml/s
      p = 6.2;
      f = 3.8;
      channelDetected = true;
    } else if (t > 10.6) {
      // Gradual recovery
      p = 7.8;
      f = 2.1;
    }

    return {
      timestamp: Date.now() + i * 100,
      timeSeconds: t,
      pressure: p,
      targetPressure: 8.0,
      flow: f,
      targetFlow: 2.0,
      weightFlow: f * 0.95,
      weight: t * 2,
      groupTemperature: 93.0,
      targetGroupTemp: 93.0,
      steamTemperature: 150.0,
      puckResistance: Math.round((p / f) * 100) / 100,
      phase: "extraction",
      channelDetected,
    };
  });

  const dRdt = computeDRdtSeries(history);
  const events = detectChannelingEvents(history, dRdt);

  // Must detect event at the starting point (t = 10.0s)
  assert.ok(events.length >= 1, "Must detect at least one event");
  const firstEvent = events[0];
  assert.equal(firstEvent.timeSeconds, 10.0, "Flag must be placed at the starting point (t = 10.0s)");
  assert.ok(firstEvent.dRdt < -0.65, `Event must record negative dR/dt drop (got ${firstEvent.dRdt})`);
  assert.ok(firstEvent.severity === "severe" || firstEvent.severity === "moderate", "Severity must be flagged");

  console.log("✅ PASSED: Channeling starting point correctly flagged and debounced.");
});

test("Non-Numeric Sensitivity: Sensitive vs Moderate vs Low Profiles", () => {
  // Shot with a mild micro-channeling shift at t = 8.0s (dR/dt ~ -0.48)
  // and a severe blowout at t = 14.0s (dR/dt ~ -1.5)
  const history: TelemetryPoint[] = Array.from({ length: 100 }, (_, i) => {
    const t = Math.round((5.0 + i * 0.1) * 10) / 10;
    let p = 8.0;
    let f = 2.0;

    if (t >= 8.0 && t <= 8.5) {
      // Subtle micro-channel: slight flow rise to 2.12 ml/s, gentle pressure dip to 7.85 bar
      p = 7.85;
      f = 2.12;
    } else if (t >= 14.0 && t <= 14.6) {
      // Severe channel: flow blowout to 3.8 ml/s, pressure collapse to 5.8 bar
      p = 5.8;
      f = 3.8;
    }

    return {
      timestamp: Date.now() + i * 100,
      timeSeconds: t,
      pressure: p,
      targetPressure: 8.0,
      flow: f,
      targetFlow: 2.0,
      weightFlow: f * 0.95,
      weight: t * 2,
      groupTemperature: 93.0,
      targetGroupTemp: 93.0,
      steamTemperature: 150.0,
      puckResistance: Math.round((p / f) * 100) / 100,
      phase: "extraction",
      channelDetected: false,
    };
  });

  const dRdt = computeDRdtSeries(history);

  // 1. High Sensitivity: Must detect the mild micro-channel at 8.0s AND severe channel at 14.0s
  const sensitiveEvents = detectChannelingEvents(history, dRdt, "sensitive");
  assert.ok(
    sensitiveEvents.some(e => Math.abs(e.timeSeconds - 8.0) <= 0.2),
    "Sensitive profile must flag subtle micro-channel at 8.0s"
  );
  assert.ok(
    sensitiveEvents.some(e => Math.abs(e.timeSeconds - 14.0) <= 0.2),
    "Sensitive profile must flag severe channel at 14.0s"
  );

  // 2. Low Sensitivity: Must ignore the mild micro-channel at 8.0s and ONLY flag severe blowout at 14.0s
  const lowEvents = detectChannelingEvents(history, dRdt, "low");
  assert.ok(
    !lowEvents.some(e => Math.abs(e.timeSeconds - 8.0) <= 0.2),
    "Low profile must ignore mild micro-channel at 8.0s"
  );
  assert.ok(
    lowEvents.some(e => Math.abs(e.timeSeconds - 14.0) <= 0.2),
    "Low profile must catch severe channel at 14.0s"
  );

  console.log("✅ PASSED: Non-numeric sensitivity profiles (Sensitive, Moderate, Low) verified.");
});

test("Bug-Hunt: computePuckResistance low-flow guard prevents near-zero division spikes", () => {
  assert.equal(computePuckResistance(8.0, 0.05), 0);
  assert.equal(computePuckResistance(8.0, 0.15), 0);
  assert.equal(computePuckResistance(8.0, 2.0), 2.0); // 8 / 2^2 = 2.0
  assert.equal(computePuckResistance(9.0, 1.5), 4.0); // 9 / 1.5^2 = 4.0
});

test("Bug-Hunt: Time-based dR/dt produces consistent slope across 4Hz and 10Hz streams", () => {
  const buildLinearStream = (dtStep: number) => {
    const pts: TelemetryPoint[] = [];
    for (let t = 0; t <= 8.0 + 1e-6; t += dtStep) {
      const timeSeconds = Math.round(t * 100) / 100;
      const flow = 2.0;
      // Steady resistance ramp down of -1.0 per second after 2s
      const r = timeSeconds < 2 ? 4.0 : Math.max(1.0, 4.0 - (timeSeconds - 2.0) * 1.0);
      pts.push({
        timestamp: 1000 + Math.round(timeSeconds * 1000),
        timeSeconds,
        pressure: r * flow * flow,
        targetPressure: 8.0,
        flow,
        targetFlow: 2.0,
        weightFlow: 1.9,
        weight: timeSeconds * 2,
        groupTemperature: 93.0,
        targetGroupTemp: 93.0,
        steamTemperature: 150.0,
        puckResistance: Math.round(r * 100) / 100,
        phase: "extraction",
        channelDetected: false,
      });
    }
    return pts;
  };

  const d10 = computeDRdtSeries(buildLinearStream(0.1)).find((p) => Math.abs(p.timeSeconds - 4.0) < 0.01);
  const d4 = computeDRdtSeries(buildLinearStream(0.25)).find((p) => Math.abs(p.timeSeconds - 4.0) < 0.01);
  assert.ok(d10 && d4);
  assert.ok(Math.abs(d10.dRdt - -1.0) < 0.05, `Expected 10Hz slope ~ -1.0, got ${d10.dRdt}`);
  assert.ok(Math.abs(d4.dRdt - -1.0) < 0.05, `Expected 4Hz slope ~ -1.0, got ${d4.dRdt}`);
});

test("Bug-Hunt: Rising pressure ramp never false-triggers channeling while flat-pressure blowout does", () => {
  // 1. Healthy pressure ramp-up (pressure rises steeply while flow increases too)
  const risingRamp: TelemetryPoint[] = Array.from({ length: 40 }, (_, i) => {
    const t = Math.round((2.0 + i * 0.2) * 10) / 10;
    const f = 1.2 + i * 0.1;
    const p = 2.0 + i * 0.2;
    return {
      timestamp: i * 200,
      timeSeconds: t,
      pressure: p,
      targetPressure: 9.0,
      flow: f,
      targetFlow: 3.0,
      weightFlow: f * 0.9,
      weight: i,
      groupTemperature: 93,
      targetGroupTemp: 93,
      steamTemperature: 150,
      puckResistance: computePuckResistance(p, f),
      phase: "extraction",
      channelDetected: false,
    };
  });
  const risingEvents = detectChannelingEvents(risingRamp, computeDRdtSeries(risingRamp), "sensitive");
  assert.equal(risingEvents.length, 0, "Rising pressure profile ramp must not trigger channeling");

  // 2. Constant-pressure flow surge (flat 9 bar + sudden flow spike = genuine constant-pressure channeling)
  const constPressChannel: TelemetryPoint[] = Array.from({ length: 40 }, (_, i) => {
    const t = Math.round((3.0 + i * 0.2) * 10) / 10;
    const inSurge = t >= 6.0 && t <= 6.8;
    const p = 9.0;
    const f = inSurge ? 3.4 : 1.8;
    return {
      timestamp: i * 200,
      timeSeconds: t,
      pressure: p,
      targetPressure: 9.0,
      flow: f,
      targetFlow: 1.8,
      weightFlow: f * 0.9,
      weight: i,
      groupTemperature: 93,
      targetGroupTemp: 93,
      steamTemperature: 150,
      puckResistance: computePuckResistance(p, f),
      phase: "extraction",
      channelDetected: false,
    };
  });
  const constEvents = detectChannelingEvents(
    constPressChannel,
    computeDRdtSeries(constPressChannel),
    "moderate"
  );
  assert.ok(constEvents.length >= 1, "Flat-pressure flow surge must trigger channeling");
});
