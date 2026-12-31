import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { generateShotCardBlob } from "../src/services/shotCardGenerator.ts";
import { buildShotCardFilename } from "../src/services/shotCardShare.ts";
import {
  DEFAULT_BAR_DISPLAY_PREFS,
  POST_SHOT_AUTO_CLOSE_OPTIONS,
  loadBarDisplayPrefs,
  normalizePostShotAutoCloseSeconds,
  saveBarDisplayPrefs,
} from "../src/utils/barAudioAndDisplay.ts";
import { DEFAULT_PNG_CARD_CONFIG } from "../src/types/pngCardConfig.ts";
import type { TelemetryPoint } from "../src/services/telemetrySimulator.ts";

test("generateShotCardBlob renders a large aspect-preserved circular barista medallion", async () => {
  const arcs: Array<{ x: number; y: number; r: number }> = [];
  const drawImages: Array<number[]> = [];
  const fillTexts: string[] = [];

  const mockCtx: Record<string, any> = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    imageSmoothingEnabled: false,
    imageSmoothingQuality: "low",
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
    strokeRect: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    stroke: () => {},
    fill: () => {},
    save: () => {},
    restore: () => {},
    clip: () => {},
    rect: () => {},
    arcTo: () => {},
    quadraticCurveTo: () => {},
    setLineDash: () => {},
    measureText: (t: string) => ({ width: String(t).length * 7 }),
    fillText: (t: string) => {
      fillTexts.push(String(t));
    },
    arc: (x: number, y: number, r: number) => {
      arcs.push({ x, y, r });
    },
    drawImage: (_img: any, ...args: number[]) => {
      drawImages.push(args);
    },
  };

  const prevDoc = (globalThis as any).document;
  const prevImage = (globalThis as any).Image;

  (globalThis as any).document = {
    createElement: (tag: string) => {
      if (tag === "canvas") {
        return {
          width: 1200,
          height: 675,
          getContext: () => mockCtx,
          toDataURL: () => "data:image/png;base64,AAAA",
          toBlob: (cb: (b: Blob) => void) => cb(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })),
        };
      }
      return {};
    },
  };

  // Non-square 400x256 image to verify center-square cropping avoids distortion
  (globalThis as any).Image = class MockImage {
    naturalWidth = 400;
    naturalHeight = 256;
    width = 400;
    height = 256;
    crossOrigin = "";
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_v: string) {
      queueMicrotask(() => this.onload?.());
    }
  };

  try {
    const pt: TelemetryPoint = {
      timestamp: 0,
      timeSeconds: 0,
      pressure: 8.5,
      targetPressure: 9,
      flow: 2.1,
      targetFlow: 2,
      weightFlow: 1.8,
      weight: 36,
      groupTemperature: 93,
      targetGroupTemp: 93,
      steamTemperature: 145,
      puckResistance: 4,
      phase: "extraction",
      channelDetected: false,
    };

    await generateShotCardBlob({
      history: [pt, { ...pt, timestamp: 25000, timeSeconds: 25 }],
      dose: 18,
      finalYield: 36,
      extractionTime: 25,
      peakPressure: 8.8,
      avgFlow: 2.1,
      tds: 9.2,
      eyPercentage: "18.4",
      rating: 9.1,
      tags: ["Sweet"],
      pngConfig: {
        ...DEFAULT_PNG_CARD_CONFIG,
        showBaristaAvatar: true,
        showBaristaName: true,
      },
      baristaName: "Idan Gafni",
      baristaAvatarDataUrl: "data:image/webp;base64,UklGRg==",
    });

    // Should draw a large circular medallion (radius >= 40, not the old 13px header icon)
    const largeArc = arcs.find((a) => a.r >= 40);
    assert.ok(largeArc, "Expected circular barista medallion arc with radius >= 40");
    assert.equal(largeArc.r, 46);

    // Stepped 2x downsample crops 400x256 -> square (72, 0, 256, 256) -> 128x128
    const downsampleDraw = drawImages.find(
      (args) => args.length === 8 && args[0] === 72 && args[2] === 256 && args[3] === 256
    );
    assert.ok(downsampleDraw, "Expected center-square downsample drawImage call (72, 0, 256, 256)");
    assert.equal(downsampleDraw[6], 128);
    assert.equal(downsampleDraw[7], 128);

    // Final medallion drawImage renders at 92x92
    const finalAvatarDraw = drawImages.find(
      (args) => args.length === 8 && args[6] === 92 && args[7] === 92
    );
    assert.ok(finalAvatarDraw, "Expected final medallion drawImage call rendered at 92x92");

    assert.equal(fillTexts.includes("BARISTA"), true);
    assert.equal(fillTexts.some((t) => t.includes("Idan")), true);
  } finally {
    (globalThis as any).document = prevDoc;
    (globalThis as any).Image = prevImage;
  }
});

test("PostShotSummaryModal enlarges QR in top-right and App closes summary on shot start", () => {
  const root = process.cwd();
  const modalSrc = fs.readFileSync(
    path.join(root, "src/components/PostShotSummaryModal.tsx"),
    "utf8"
  );
  const appSrc = fs.readFileSync(path.join(root, "src/App.tsx"), "utf8");

  assert.equal(/width:\s*400/.test(modalSrc), true);
  assert.equal(/margin:\s*2/.test(modalSrc), true);
  assert.equal(/errorCorrectionLevel:\s*"L"/.test(modalSrc), true);
  assert.equal(modalSrc.includes("w-[200px] h-[200px]"), true);
  assert.equal(modalSrc.includes('imageRendering: "pixelated"'), true);
  assert.equal(modalSrc.includes("Scan for Shot PNG"), true);
  assert.equal(modalSrc.includes("buildShotCardFilename"), true);

  assert.equal(appSrc.includes("wasMachineActiveRef"), true);
  assert.equal(appSrc.includes("showSummaryModal && !isExtracting"), true);
});

test("buildShotCardFilename formats <bean_name>_<dd>_<mm>_<yyyy>.png", () => {
  assert.equal(
    buildShotCardFilename("El Diviso", new Date(2026, 11, 30, 14, 5).getTime()),
    "El_Diviso_30_12_2026.png"
  );
  assert.equal(
    buildShotCardFilename("Worka Sakaro / Washed!", new Date(2026, 0, 5, 8, 0).getTime()),
    "Worka_Sakaro_Washed_05_01_2026.png"
  );
  assert.equal(
    buildShotCardFilename("", new Date(2026, 5, 9).getTime()),
    "shot_09_06_2026.png"
  );
});

test("PostShotSummaryModal auto-close preference & countdown wiring", () => {
  assert.equal(DEFAULT_BAR_DISPLAY_PREFS.postShotAutoCloseSeconds, 20);
  assert.deepEqual(POST_SHOT_AUTO_CLOSE_OPTIONS, [15, 20, 30, 0]);
  assert.equal(normalizePostShotAutoCloseSeconds(0), 0);
  assert.equal(normalizePostShotAutoCloseSeconds(15), 15);
  assert.equal(normalizePostShotAutoCloseSeconds(20), 20);
  assert.equal(normalizePostShotAutoCloseSeconds(30), 30);
  assert.equal(normalizePostShotAutoCloseSeconds(99), 20);
  assert.equal(normalizePostShotAutoCloseSeconds("bad"), 20);

  const prevLs = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
  };
  try {
    saveBarDisplayPrefs({ ...DEFAULT_BAR_DISPLAY_PREFS, postShotAutoCloseSeconds: 15 });
    assert.equal(loadBarDisplayPrefs().postShotAutoCloseSeconds, 15);
    saveBarDisplayPrefs({ ...DEFAULT_BAR_DISPLAY_PREFS, postShotAutoCloseSeconds: 0 });
    assert.equal(loadBarDisplayPrefs().postShotAutoCloseSeconds, 0);
  } finally {
    (globalThis as any).localStorage = prevLs;
  }

  const root = process.cwd();
  const modalSrc = fs.readFileSync(
    path.join(root, "src/components/PostShotSummaryModal.tsx"),
    "utf8"
  );
  const appSrc = fs.readFileSync(path.join(root, "src/App.tsx"), "utf8");
  assert.equal(modalSrc.includes("autoCloseSeconds"), true);
  assert.equal(modalSrc.includes("autoClosePaused"), true);
  assert.equal(modalSrc.includes("post-shot-done-btn"), true);
  assert.equal(appSrc.includes("summaryAutoCloseEnabled"), true);
});
