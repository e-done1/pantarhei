import React, { useEffect, useRef } from "react";
import { ChevronDown, ChevronUp, Droplets } from "lucide-react";
import type { AppTheme } from "../utils/themePalette.ts";
import type {
  FluidDockOpacityPercent,
  FluidDockSizePercent,
} from "../utils/fluidDockConfig.ts";

interface FluidBackgroundProps {
  isExtractionActive: boolean;
  theme?: AppTheme;
  sizePercent?: FluidDockSizePercent;
  opacityPercent?: FluidDockOpacityPercent;
  isCollapsed?: boolean;
  onToggleCollapsed?: () => void;
}

const TAU = Math.PI * 2;
const SW = 160;
const SH = 44;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function causticPattern(u: number, v: number, t: number): number {
  const px = ((((u * TAU) % TAU) + TAU) % TAU) - 250.0;
  const py = ((((v * TAU) % TAU) + TAU) % TAU) - 250.0;
  let ix = px;
  let iy = py;
  let c = 1.0;
  const inten = 0.0056;
  for (let n = 0; n < 3; n++) {
    const ft = t * (1.0 - 3.5 / (n + 1));
    const nx = px + Math.cos(ft - ix) + Math.sin(ft + iy);
    const ny = py + Math.sin(ft - iy) + Math.cos(ft + ix);
    ix = nx;
    iy = ny;
    const dx = px / (Math.sin(ix + ft) / inten || 1e-4);
    const dy = py / (Math.cos(iy + ft) / inten || 1e-4);
    c += 1.0 / Math.sqrt(dx * dx + dy * dy + 1e-6);
  }
  c /= 3.0;
  const base = Math.max(0, 1.17 - c * Math.pow(Math.max(c, 1e-5), 0.38));
  const b2 = base * base;
  const b4 = b2 * b2;
  const val = b4 * b4;
  return val > 1.5 ? 1.5 : val;
}

/**
 * Calm, touch-reactive 2D `<canvas>` optical water dock combining slow 2D
 * wave-equation ripples (`c^2 = 0.075`, damping `0.991`) over refracted sunlit
 * caustics along the bottom viewport edge.
 *
 * Uses pure 2D `<canvas>` + reusable `ImageData` offscreen blitting (zero WebGL)
 * so it renders reliably on Android Flutter WebView Hybrid Composition without
 * GPU context contention with the telemetry graphs.
 * Strictly `pointer-events-none` so all bottom controls stay 100% tappable.
 */
export const FluidBackground: React.FC<FluidBackgroundProps> = ({
  isExtractionActive,
  theme = "dark",
  sizePercent = 18,
  opacityPercent = 45,
  isCollapsed = false,
  onToggleCollapsed,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const themeRef = useRef<AppTheme>(theme);
  const opacityRef = useRef<number>(opacityPercent / 100);

  themeRef.current = theme;
  opacityRef.current = Math.max(0.05, Math.min(1, opacityPercent / 100));

  useEffect(() => {
    if (sizePercent <= 0 || isCollapsed) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    // Reusable offscreen pixel buffer (zero per-frame allocations)
    const offscreen = document.createElement("canvas");
    offscreen.width = SW;
    offscreen.height = SH;
    const offCtx = offscreen.getContext("2d", { alpha: true });
    if (!offCtx) return;
    const imgData = offCtx.createImageData(SW, SH);
    const pixels = imgData.data;

    let curr = new Float32Array(SW * SH);
    let prev = new Float32Array(SW * SH);

    const dropImpulse = (nx: number, dockNy: number, radius = 4.6, strength = 0.48) => {
      const cx = Math.floor(nx * (SW - 1));
      const cy = Math.floor(dockNy * (SH - 1));
      const rx = radius * 1.1;
      const ry = radius * 1.45;
      const yMin = Math.max(1, Math.floor(cy - ry));
      const yMax = Math.min(SH - 2, Math.ceil(cy + ry));
      const xMin = Math.max(1, Math.floor(cx - rx));
      const xMax = Math.min(SW - 2, Math.ceil(cx + rx));
      for (let y = yMin; y <= yMax; y++) {
        const dy = (y - cy) / ry;
        const dy2 = dy * dy;
        const row = y * SW;
        for (let x = xMin; x <= xMax; x++) {
          const dx = (x - cx) / rx;
          const d2 = dx * dx + dy2;
          if (d2 <= 1.0) {
            prev[row + x] -= strength * (1.0 - Math.sqrt(d2));
          }
        }
      }
    };

    const stepWaves = () => {
      // Ultra-calm c^2 = 0.075 reflecting-pool wave propagation
      for (let y = 1; y < SH - 1; y++) {
        const row = y * SW;
        for (let x = 1; x < SW - 1; x++) {
          const i = row + x;
          const lap = prev[i - 1] + prev[i + 1] + prev[i - SW] + prev[i + SW] - 4.0 * prev[i];
          curr[i] = (2.0 * prev[i] - curr[i] + 0.075 * lap) * 0.991;
        }
      }
      const tmp = prev;
      prev = curr;
      curr = tmp;
    };

    let dockFrac = 0.86;
    let displayW = 800;
    let displayH = 140;
    let aspect = 5.7;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(1.5, (typeof window !== "undefined" ? window.devicePixelRatio : 1) || 1);
      const cssW = Math.max(200, rect.width);
      const cssH = Math.max(36, rect.height);
      displayW = Math.round(cssW * dpr);
      displayH = Math.round(cssH * dpr);
      aspect = cssW / Math.max(1, cssH);
      if (canvas.width !== displayW || canvas.height !== displayH) {
        canvas.width = displayW;
        canvas.height = displayH;
      }
      dockFrac = Math.max(0.55, Math.min(0.92, (cssH - 20) / cssH));
    };

    resize();
    window.addEventListener("resize", resize);

    let activePointer = false;
    const triggerFromEvent = (e: PointerEvent, isTap: boolean) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const localY = e.clientY - rect.top;
      if (localY < -12 || localY > rect.height + 8) return;
      const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
      const nyFromBottom = 1.0 - localY / rect.height;
      const dockNy = Math.max(0.08, Math.min(0.92, nyFromBottom / Math.max(dockFrac, 0.2)));
      dropImpulse(nx, dockNy, isTap ? 5.0 : 3.6, isTap ? 0.52 : 0.22);
    };

    const onPointerDown = (e: PointerEvent) => {
      activePointer = true;
      triggerFromEvent(e, true);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!activePointer && e.pointerType === "touch") return;
      if (activePointer) triggerFromEvent(e, false);
    };
    const onPointerUp = () => {
      activePointer = false;
    };

    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("pointercancel", onPointerUp, { passive: true });

    // Light vectors normalized once
    const l1Len = Math.hypot(-0.32, 0.62, 1.72);
    const h1x = -0.32 / l1Len;
    const h1y = 0.62 / l1Len;
    const h1z = 1.72 / l1Len;
    const l2Len = Math.hypot(0.55, 0.38, 1.74);
    const h2x = 0.55 / l2Len;
    const h2y = 0.38 / l2Len;
    const h2z = 1.74 / l2Len;

    let disposed = false;
    let rafId = 0;
    let frameCount = 0;
    const startMs = performance.now();

    // Gentle initial swells so the dock feels alive immediately
    dropImpulse(0.28, 0.5, 4.6, 0.56);
    dropImpulse(0.72, 0.45, 4.2, 0.48);

    const renderFrame = (nowMs: number) => {
      if (disposed || isExtractionActive || document.hidden) {
        rafId = 0;
        return;
      }

      frameCount++;
      const t = (nowMs - startMs) * 0.001;
      if (frameCount % 210 === 0) {
        dropImpulse(0.10 + Math.random() * 0.80, 0.28 + Math.random() * 0.48, 5.0, 0.36);
      }
      stepWaves();

      const isLight = themeRef.current === "light";
      const opacity = opacityRef.current;
      const tC1 = t * 0.11;
      const tC2 = t * 0.08;
      const drift1x = t * 0.0065;
      const drift1y = t * 0.0018;
      const drift2x = t * 0.0045;
      const drift2y = -t * 0.0032;
      const waveT1 = t * 0.25;
      const waveT2 = t * 0.18;
      const surfRow = Math.min(SH - 1, Math.floor(0.85 * (SH - 1))) * SW;

      for (let py = 0; py < SH; py++) {
        // Flip Y so uvY = 0 is bottom edge, uvY = 1 is top edge
        const uvY = 1.0 - py / (SH - 1);
        const hDownRow = Math.max(0, SH - 1 - py - 1) * SW;
        const hUpRow = Math.min(SH - 1, SH - 1 - py + 1) * SW;
        const rowOff = py * SW * 4;

        for (let px = 0; px < SW; px++) {
          const uvX = px / (SW - 1);
          const centerH = prev[surfRow + px] * 0.052;
          const waveSurf =
            dockFrac +
            0.012 * Math.sin(uvX * 8.5 + waveT1) +
            0.008 * Math.cos(uvX * 15.0 - waveT2) +
            centerH;

          const dockY = clamp01(uvY / Math.max(waveSurf, 0.01));
          const inside = 1.0 - smoothstep(waveSurf - 0.06, waveSurf + 0.09, uvY);
          const rimGlow = Math.exp(-Math.abs(uvY - waveSurf) * 38.0);
          const subRim = Math.exp(-Math.abs(uvY - (waveSurf - 0.06)) * 20.0);
          const aboveGlow = uvY >= waveSurf ? Math.exp(-(uvY - waveSurf) * 18.0) : 0.0;

          if (inside < 0.004 && rimGlow < 0.01 && aboveGlow < 0.01) {
            const pIdx = rowOff + px * 4;
            pixels[pIdx] = 0;
            pixels[pIdx + 1] = 0;
            pixels[pIdx + 2] = 0;
            pixels[pIdx + 3] = 0;
            continue;
          }

          const sy = Math.min(SH - 1, Math.max(0, Math.round(dockY * (SH - 1))));
          const rowS = sy * SW;
          const xL = px > 0 ? px - 1 : 0;
          const xR = px < SW - 1 ? px + 1 : SW - 1;
          const hL = prev[rowS + xL];
          const hR = prev[rowS + xR];
          const hD = prev[hDownRow + px];
          const hU = prev[hUpRow + px];

          const rawNx = (hL - hR) * 14.0;
          const rawNy = (hD - hU) * 14.0;
          const invLen = 1.0 / Math.sqrt(rawNx * rawNx + rawNy * rawNy + 1.0);
          const nx = rawNx * invLen;
          const ny = rawNy * invLen;
          const nz = invLen;
          const slope = Math.sqrt(nx * nx + ny * ny);

          const refrU = uvX * aspect * 0.24 + nx * 0.095;
          const refrV = dockY * 0.82 + ny * 0.095;
          const c1 = causticPattern(refrU + drift1x, refrV + drift1y, tC1);
          const c2 = causticPattern(refrU * 1.38 - drift2x + 1.7, refrV * 1.38 - drift2y + 1.7, tC2);
          const caust = Math.min(1.25, c1 * 0.68 + c2 * 0.40);

          const d1 = Math.max(0, nx * h1x + ny * h1y + nz * h1z);
          const d1_2 = d1 * d1;
          const d1_4 = d1_2 * d1_2;
          const d1_8 = d1_4 * d1_4;
          const d1_16 = d1_8 * d1_8;
          const spec1 = d1_16 * d1_16;

          const d2 = Math.max(0, nx * h2x + ny * h2y + nz * h2z);
          const d2_2 = d2 * d2;
          const d2_4 = d2_2 * d2_2;
          const d2_8 = d2_4 * d2_4;
          const spec2 = d2_8 * d2_8;

          const fBase = 1.0 - nz;
          const fresnel = fBase * fBase * fBase;
          const caustMix = smoothstep(0.32, 1.15, caust);

          let wr: number;
          let wg: number;
          let wb: number;
          let rr: number;
          let rg: number;
          let rb: number;
          let rimA: number;
          let gr: number;
          let gg: number;
          let gb: number;

          if (isLight) {
            const invC = 1.0 - Math.min(1.0, caust * 0.95);
            wr = 0.58 + (0.80 - 0.58) * dockY - 0.12 * invC * 0.28 + caust * 0.50 - 0.10 * fresnel * 0.22 + spec1 * 0.55 + 0.20 * spec2 * 0.18 + 0.12 * slope * 0.16 + subRim * 0.34;
            wg = 0.81 + (0.92 - 0.81) * dockY - 0.07 * invC * 0.28 + caust * 0.50 - 0.18 * fresnel * 0.22 + spec1 * 0.55 + 0.60 * spec2 * 0.18 + 0.46 * slope * 0.16 + subRim * 0.34;
            wb = 0.92 + (0.97 - 0.92) * dockY - 0.02 * invC * 0.28 + caust * 0.50 - 0.24 * fresnel * 0.22 + spec1 * 0.55 + 0.80 * spec2 * 0.18 + 0.66 * slope * 0.16 + subRim * 0.34;
            rr = 1.0; rg = 1.0; rb = 1.0;
            rimA = rimGlow * 0.58 * opacity;
            gr = 0.20; gg = 0.52; gb = 0.68;
          } else {
            const cR = 0.06 + (0.48 - 0.06) * caustMix;
            const cG = 0.42 + (0.88 - 0.42) * caustMix;
            const cB = 0.62 + (0.98 - 0.62) * caustMix;
            wr = 0.025 + (0.055 - 0.025) * dockY + cR * caust * 0.62 + 0.28 * fresnel * 0.42 + 0.84 * spec1 * 0.55 + 0.30 * spec2 * 0.22 + 0.06 * slope * 0.22 + 0.45 * subRim * 0.18;
            wg = 0.115 + (0.245 - 0.115) * dockY + cG * caust * 0.62 + 0.76 * fresnel * 0.42 + 0.95 * spec1 * 0.55 + 0.72 * spec2 * 0.22 + 0.30 * slope * 0.22 + 0.86 * subRim * 0.18;
            wb = 0.195 + (0.355 - 0.195) * dockY + cB * caust * 0.62 + 0.94 * fresnel * 0.42 + 1.00 * spec1 * 0.55 + 0.94 * spec2 * 0.22 + 0.46 * slope * 0.22 + 1.00 * subRim * 0.18;
            rr = 0.62; rg = 0.91; rb = 1.0;
            rimA = rimGlow * 0.46 * opacity;
            gr = 0.08; gg = 0.28; gb = 0.42;
          }

          wr = clamp01(wr);
          wg = clamp01(wg);
          wb = clamp01(wb);

          const waterA = inside * opacity;
          const glowA = aboveGlow * 0.24 * opacity;
          const outA = clamp01(waterA + rimA * (1.0 - waterA * 0.35) + glowA * (1.0 - waterA));

          const pIdx = rowOff + px * 4;
          if (outA <= 0.002) {
            pixels[pIdx] = 0;
            pixels[pIdx + 1] = 0;
            pixels[pIdx + 2] = 0;
            pixels[pIdx + 3] = 0;
          } else {
            const invOut = 1.0 / outA;
            const outR = (wr * waterA + rr * rimA + gr * glowA * (1.0 - waterA)) * invOut;
            const outG = (wg * waterA + rg * rimA + gg * glowA * (1.0 - waterA)) * invOut;
            const outB = (wb * waterA + rb * rimA + gb * glowA * (1.0 - waterA)) * invOut;
            pixels[pIdx] = Math.min(255, Math.round(clamp01(outR) * 255));
            pixels[pIdx + 1] = Math.min(255, Math.round(clamp01(outG) * 255));
            pixels[pIdx + 2] = Math.min(255, Math.round(clamp01(outB) * 255));
            pixels[pIdx + 3] = Math.round(outA * 255);
          }
        }
      }

      offCtx.putImageData(imgData, 0, 0);
      ctx.clearRect(0, 0, displayW, displayH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(offscreen, 0, 0, displayW, displayH);

      rafId = requestAnimationFrame(renderFrame);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!isExtractionActive && !disposed && !rafId) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    if (!isExtractionActive && !document.hidden) {
      rafId = requestAnimationFrame(renderFrame);
    }

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isExtractionActive, sizePercent, isCollapsed]);

  if (sizePercent <= 0) return null;

  return (
    <>
      <div
        ref={containerRef}
        style={{ height: `calc(${sizePercent}vh + 20px)` }}
        className={`fixed left-0 right-0 bottom-0 z-[25] pointer-events-none overflow-hidden select-none transition-[transform,opacity] duration-300 ease-out ${
          isCollapsed ? "translate-y-full opacity-0" : "translate-y-0 opacity-100"
        }`}
        aria-hidden="true"
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>

      {onToggleCollapsed && (
        <div
          style={{ bottom: isCollapsed ? "0px" : `calc(${sizePercent}vh - 4px)` }}
          className="fixed left-0 right-0 z-[26] pointer-events-none flex justify-center transition-[bottom] duration-300 ease-out"
        >
          <button
            type="button"
            data-testid="fluid-dock-drawer-toggle"
            onClick={onToggleCollapsed}
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? "Show water dock effect" : "Hide water dock effect"}
            title={isCollapsed ? "Show Aquatic Water Dock" : "Hide Aquatic Water Dock"}
            className={`pointer-events-auto cursor-pointer select-none flex items-center justify-center gap-1.5 backdrop-blur-md transition-all active:scale-95 ${
              isCollapsed
                ? "h-[22px] px-4 rounded-t-xl border border-b-0"
                : "h-6 px-3.5 rounded-full border"
            } ${
              theme === "light"
                ? "bg-white/90 hover:bg-sky-50/95 border-sky-500/55 hover:border-sky-600/80 text-sky-700 hover:text-sky-900 shadow-[0_2px_10px_rgba(14,116,144,0.2)]"
                : "bg-slate-900/90 hover:bg-slate-800/95 border-sky-400/55 hover:border-sky-300/80 text-sky-300 hover:text-sky-100 shadow-[0_2px_10px_rgba(2,6,23,0.65)]"
            }`}
          >
            <Droplets className="w-3 h-3 shrink-0" />
            {isCollapsed ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>
        </div>
      )}
    </>
  );
};
