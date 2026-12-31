import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_SOUND_PREFERENCES,
  SOUND_EVENT_META,
  SOUND_PACKS,
  SOURCE_GAIN_BOOST,
  getSoundEngineStatus,
  normalizeBaristaSoundOverride,
  normalizeSoundPreferences,
  playSoundEvent,
  primeSoundEngine,
  resolveEffectiveSoundPreferences,
  resolveEventPack,
  setActiveSoundPreferences,
} from "../src/services/soundEngine.ts";
import { computeSmartGrindRange } from "../src/utils/smartGrindRange.ts";
import {
  computePixelsPerUnit,
  computeRatioYieldPresets,
  computeRulerTicks,
  snapRulerValue,
} from "../src/utils/rulerMath.ts";
import type { ShotRecord } from "../src/types/shot.ts";

console.log("=== Testing Tactile Sound Library, Smart Grind Range & Ruler Math ===");

// 1. Sound Packs & Events completeness
assert.equal(SOUND_PACKS.length, 5, "Should expose Default + 4 alternative sound packs");
assert.equal(SOUND_PACKS[0].id, "studio_glass", "Studio Glass should be default pack");
assert.equal(SOURCE_GAIN_BOOST, 2.0, "Source gain boost should be 2.0x");
assert.equal(DEFAULT_SOUND_PREFERENCES.volume, 100, "Default source volume should be 100%");
assert.ok(SOUND_EVENT_META.length >= 9, "Should expose all 6 primary + 3 utility events");
for (const ev of ["button_click", "ruler_tick", "barista_load", "drinker_load", "shot_start", "shot_end"]) {
  assert.ok(
    SOUND_EVENT_META.some((m) => m.id === ev && m.primary),
    `Expected primary sound event: ${ev}`
  );
}

// 2. Sound normalization & resolution
const norm = normalizeSoundPreferences({
  enabled: true,
  volume: 145, // should clamp to 100
  pack: "zen_woodblock",
  eventOverrides: {
    button_click: "mechanical_brass",
    drinker_load: "off",
    shot_end: "pack",
  },
});
assert.equal(norm.volume, 100);
assert.equal(norm.pack, "zen_woodblock");
assert.equal(norm.eventOverrides.button_click, "mechanical_brass");
assert.equal(norm.eventOverrides.drinker_load, "off");
assert.equal(norm.eventOverrides.shot_end, undefined, "'pack' override should drop back to pack default");

assert.equal(resolveEventPack(norm, "barista_load"), "zen_woodblock");
assert.equal(resolveEventPack(norm, "button_click"), "mechanical_brass");
assert.equal(resolveEventPack(norm, "drinker_load"), null);
assert.equal(resolveEventPack({ ...norm, enabled: false }, "barista_load"), null);
assert.equal(resolveEventPack({ ...norm, volume: 0 }, "barista_load"), null);

// 3. Per-barista sound override resolution
const inherited = resolveEffectiveSoundPreferences(norm, { mode: "inherit" });
assert.deepEqual(inherited, norm);

const muted = resolveEffectiveSoundPreferences(norm, { mode: "muted" });
assert.equal(muted.enabled, false);
assert.equal(resolveEventPack(muted, "shot_start"), null);

const customBarista = resolveEffectiveSoundPreferences(
  DEFAULT_SOUND_PREFERENCES,
  normalizeBaristaSoundOverride({
    mode: "custom",
    pack: "analog_espresso",
    volume: 45,
    eventOverrides: { ruler_tick: "minimal_tactile" },
  })
);
assert.equal(customBarista.enabled, true);
assert.equal(customBarista.pack, "analog_espresso");
assert.equal(customBarista.volume, 45);
assert.equal(resolveEventPack(customBarista, "barista_load"), "analog_espresso");
assert.equal(resolveEventPack(customBarista, "ruler_tick"), "minimal_tactile");

// Safe no-op in Node (no AudioContext)
primeSoundEngine();
playSoundEvent("button_click");
playSoundEvent("ruler_tick", { isMajor: true });
playSoundEvent("shot_start", { packOverride: "mechanical_brass", forceEnable: true });

// 4. Smart Grind Clustered Range Scanner
const mkShot = (grindSetting: string | number, grinder = "Monolith Flat"): ShotRecord =>
  ({
    id: `s-${Math.random()}`,
    timestamp: Date.now(),
    profileTitle: "Test",
    beanName: "Test",
    beanRoaster: "Test",
    targetDose: 18,
    actualDose: 18,
    targetYield: 36,
    actualYield: 36,
    durationSeconds: 28,
    ratio: 2,
    peakPressure: 8,
    avgFlow: 2,
    ey: 20,
    rating: 8,
    grindSetting: String(grindSetting),
    equipment: { grinder },
  } as unknown as ShotRecord);

// Fine decimal dial with two extreme outlier typos (42.0 and 0.1)
const fineShots = [
  mkShot(4.0),
  mkShot(4.1),
  mkShot(4.2),
  mkShot(4.2),
  mkShot(4.3),
  mkShot(4.4),
  mkShot(4.2),
  mkShot(42.0), // typo outlier!
  mkShot(0.1),  // mishap outlier!
];
const fineRange = computeSmartGrindRange(fineShots, {
  activeGrinder: "Monolith Flat",
  currentValue: "4.2",
});
assert.equal(fineRange.hasCluster, true);
assert.equal(fineRange.step, 0.1);
assert.equal(fineRange.majorStep, 0.5);
assert.equal(fineRange.decimals, 1);
assert.equal(fineRange.ignoredOutliers, 2, "Should reject 42.0 and 0.1 outliers");
assert.ok(fineRange.coreMin >= 3.0 && fineRange.coreMax <= 5.5, `Unexpected core range: ${fineRange.coreMin}-${fineRange.coreMax}`);
assert.ok(fineRange.presets.includes(4.2), "Should include most frequent setting 4.2");

// Medium dial cluster (Niche Zero 15..22 vs DF64 32..38)
const multiGrinderShots = [
  mkShot(15, "Niche Zero"),
  mkShot(16, "Niche Zero"),
  mkShot(17, "Niche Zero"),
  mkShot(32, "DF64"),
  mkShot(34, "DF64"),
  mkShot(35, "DF64"),
  mkShot(36, "DF64"),
  mkShot(95, "DF64"), // outlier
];
const dfRange = computeSmartGrindRange(multiGrinderShots, {
  activeGrinder: "DF64",
  currentValue: "34",
});
assert.equal(dfRange.hasCluster, true);
assert.equal(dfRange.ignoredOutliers, 1);
assert.ok(dfRange.coreMin <= 32 && dfRange.coreMax >= 36);

// Micron wide dial (EK43 / Mahlkönig)
const micronShots = [mkShot(420), mkShot(440), mkShot(450), mkShot(460), mkShot(470), mkShot(1400)];
const micronRange = computeSmartGrindRange(micronShots, { currentValue: "450" });
assert.equal(micronRange.step, 10);
assert.equal(micronRange.majorStep, 50);
assert.equal(micronRange.decimals, 0);
assert.equal(micronRange.ignoredOutliers, 1);

// Empty history fallback
const emptyRange = computeSmartGrindRange([], { currentValue: "5.2" });
assert.equal(emptyRange.hasCluster, false);
assert.equal(emptyRange.step, 0.1);
assert.ok(emptyRange.presets.includes(5.2));

// 5. Ruler Math helpers
assert.equal(snapRulerValue(18.14, 10, 26, 0.1, 1), 18.1);
assert.equal(snapRulerValue(18.16, 10, 26, 0.1, 1), 18.2);
assert.equal(snapRulerValue(99, 10, 26, 0.1, 1), 26);
assert.equal(snapRulerValue(2, 10, 26, 0.1, 1), 10);

const px1 = computePixelsPerUnit({ step: 0.1, widthPx: 300, speed: 1 });
const px5 = computePixelsPerUnit({ step: 0.1, widthPx: 300, speed: 5 });
const px10 = computePixelsPerUnit({ step: 0.1, widthPx: 300, speed: 10 });
assert.ok(px1 > px5 && px5 > px10, "Higher speed multiplier should compress pixels per unit");

const ticks = computeRulerTicks({
  value: 38.0,
  min: 15.0,
  max: 100.0,
  step: 0.1,
  majorStep: 0.5,
  decimals: 1,
  widthPx: 300,
  speed: 1,
});
assert.ok(ticks.length > 15);
const tick38 = ticks.find((t) => t.value === 38.0);
const tick385 = ticks.find((t) => t.value === 38.5);
const tick381 = ticks.find((t) => t.value === 38.1);
assert.equal(tick38?.kind, "whole");
assert.equal(tick385?.kind, "half");
assert.equal(tick381?.kind, "minor");
assert.equal(tick38?.offsetPx, 0);

// Constant pixel gap check between consecutive 0.1 ticks
const tick382 = ticks.find((t) => t.value === 38.2)!;
const gap1 = Math.abs(tick381!.offsetPx - tick38!.offsetPx);
const gap2 = Math.abs(tick382.offsetPx - tick381!.offsetPx);
assert.ok(Math.abs(gap1 - gap2) < 0.05, `Expected constant tick gap, got ${gap1} vs ${gap2}`);

const ratioPresets = computeRatioYieldPresets(18, 15, 100);
assert.equal(ratioPresets.length, 5);
assert.equal(ratioPresets[1].label, "1:2");
assert.equal(ratioPresets[1].value, 36);
assert.equal(ratioPresets[1].wideLabel, "1:2 · 36g");

console.log("✅ All tactile sound, smart grind cluster & ruler math tests passed!");

// 5. Web Audio mock verification: warm-up buffer, audible linear-attack gains, positive lookahead
{
  const origWindow = (globalThis as any).window;
  let resumeCalls = 0;
  let warmupStarted = false;
  let compressorConnectedToDest = false;
  const connectedTargets: unknown[] = [];
  let mockCompressor: any = null;
  const scheduledGains: Array<{ peak: number; attackAt: number; startAt: number }> = [];
  class MockAudioContext {
    state = "suspended";
    sampleRate = 48000;
    currentTime = 1.0;
    destination = { __dest: true };
    async resume() {
      resumeCalls += 1;
      this.state = "running";
    }
    createDynamicsCompressor() {
      const param = () => ({ setValueAtTime() {} });
      mockCompressor = {
        __compressor: true,
        threshold: param(),
        knee: param(),
        ratio: param(),
        attack: param(),
        release: param(),
        connect: (target: any) => {
          if (target?.__dest) compressorConnectedToDest = true;
        },
      };
      return mockCompressor;
    }
    createBuffer() {
      return {};
    }
    createBufferSource() {
      return {
        buffer: null,
        connect() {},
        start() {
          warmupStarted = true;
        },
      };
    }
    createOscillator() {
      return {
        type: "sine",
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        addEventListener() {},
        start() {},
        stop() {},
      };
    }
    createGain() {
      const entry = { peak: 0, attackAt: 0, startAt: 0 };
      let pushed = false;
      return {
        gain: {
          setValueAtTime(_v: number, t: number) {
            entry.startAt = t;
          },
          linearRampToValueAtTime(v: number, t: number) {
            entry.peak = v;
            entry.attackAt = t;
            if (!pushed) {
              scheduledGains.push(entry);
              pushed = true;
            }
          },
          exponentialRampToValueAtTime() {},
        },
        connect(target: unknown) {
          connectedTargets.push(target);
        },
        disconnect() {},
      };
    }
  }
  try {
    (globalThis as any).window = { AudioContext: MockAudioContext };
    assert.equal(getSoundEngineStatus().supported, true);
    primeSoundEngine();
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(resumeCalls >= 1, "primeSoundEngine must resume suspended AudioContext");
    assert.equal(warmupStarted, true, "primeSoundEngine must play silent warm-up buffer");
    assert.equal(getSoundEngineStatus().state, "running");

    setActiveSoundPreferences({ enabled: true, volume: 70, pack: "studio_glass", eventOverrides: {} });
    playSoundEvent("button_click");
    playSoundEvent("ruler_tick", { isMajor: false });
    assert.ok(scheduledGains.length >= 2, "Expected button_click and ruler_tick notes scheduled");
    assert.ok(scheduledGains[0].peak >= 0.35, `button_click peak at 70% too quiet: ${scheduledGains[0].peak}`);
    assert.ok(scheduledGains[0].startAt > 1.0, "Expected positive lookahead start time");
    const tickNote = scheduledGains[scheduledGains.length - 1];
    assert.ok(tickNote.peak >= 0.20, `ruler_tick peak at 70% too quiet: ${tickNote.peak}`);
    assert.equal(compressorConnectedToDest, true, "Master limiter must connect to AudioContext.destination");
    assert.ok(
      connectedTargets.some((t) => t === mockCompressor),
      "Voices must route through master dynamics compressor limiter"
    );

    const beforeFull = scheduledGains.length;
    setActiveSoundPreferences({ enabled: true, volume: 100, pack: "studio_glass", eventOverrides: {} });
    playSoundEvent("button_click");
    assert.ok(scheduledGains.length > beforeFull, "Expected full-volume button_click note");
    const fullClick = scheduledGains[beforeFull];
    assert.ok(fullClick.peak >= 0.50 && fullClick.peak <= 0.95, `Unexpected 100% click peak: ${fullClick.peak}`);
    console.log("✅ Web Audio warm-up, limiter, lookahead & 2x boosted gain test passed!");
  } finally {
    if (origWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = origWindow;
  }
}

// 6. TactileRulerSlider uses a single HiDPI 2D canvas with clearRect & repaint signal
{
  const root = path.resolve(import.meta.dirname, "..");
  const rulerSrc = fs.readFileSync(path.join(root, "src/components/TactileRulerSlider.tsx"), "utf8");
  assert.ok(rulerSrc.includes("<canvas ref={canvasRef}"), "TactileRulerSlider must render ticks on <canvas>");
  assert.ok(rulerSrc.includes("ctx.clearRect("), "TactileRulerSlider must clearRect full canvas every frame");
  assert.ok(rulerSrc.includes("useCanvasRepaintSignal"), "TactileRulerSlider must wire useCanvasRepaintSignal");
  assert.ok(!rulerSrc.includes("rounded-t-[1px]"), "TactileRulerSlider must not render DOM tick divs");
  console.log("✅ TactileRulerSlider HiDPI canvas contract passed!");

  const leftPaneSrc = fs.readFileSync(path.join(root, "src/components/LeftMenuPane.tsx"), "utf8");
  assert.ok(leftPaneSrc.includes("isGrindFreeText"), "LeftMenuPane grind setting must avoid auto-opening OS keyboard");
  assert.ok(leftPaneSrc.includes('onClick={() => toggleRuler("grind")}'), "Grind button must open tactile ruler directly");
  console.log("✅ LeftMenuPane keyboard-free grind ruler trigger test passed!");
}
