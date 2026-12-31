import React, { useEffect, useRef, useState } from "react";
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
}

const VERT_SRC = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

// Calm WebGL optical water ribbon:
// - Dedicated 160x48 2D wave-equation heightfield (c^2 = 0.075, damping 0.991)
// - Two-layer slow-drifting sunlit caustics optically refracted by live ripple normals
// - Soft dual-light Fresnel specular crests & feathered premultiplied alpha meniscus
const FRAG_SRC = `
  precision highp float;
  varying vec2 vUv;
  uniform vec2 uRes;
  uniform float uTime;
  uniform float uLight;
  uniform float uOpacity;
  uniform float uDockFrac;
  uniform sampler2D uHeight;
  uniform vec2 uTexel;

  float causticPattern(vec2 uv, float t) {
    vec2 p = mod(uv * 6.2831853, 6.2831853) - 250.0;
    vec2 i = p;
    float c = 1.0;
    float inten = 0.0056;
    for (int n = 0; n < 5; n++) {
      float ft = t * (1.0 - (3.5 / float(n + 1)));
      i = p + vec2(
        cos(ft - i.x) + sin(ft + i.y),
        sin(ft - i.y) + cos(ft + i.x)
      );
      c += 1.0 / length(vec2(
        p.x / (sin(i.x + ft) / inten),
        p.y / (cos(i.y + ft) / inten)
      ));
    }
    c /= 5.0;
    c = 1.17 - pow(max(c, 0.0), 1.38);
    return clamp(pow(abs(c), 7.5), 0.0, 1.5);
  }

  vec3 sampleDockNormal(vec2 dUv, float strength) {
    float hL = texture2D(uHeight, clamp(dUv - vec2(uTexel.x, 0.0), 0.0, 1.0)).r;
    float hR = texture2D(uHeight, clamp(dUv + vec2(uTexel.x, 0.0), 0.0, 1.0)).r;
    float hD = texture2D(uHeight, clamp(dUv - vec2(0.0, uTexel.y), 0.0, 1.0)).r;
    float hU = texture2D(uHeight, clamp(dUv + vec2(0.0, uTexel.y), 0.0, 1.0)).r;
    return normalize(vec3((hL - hR) * strength, (hD - hU) * strength, 1.0));
  }

  void main() {
    vec2 uv = vUv;
    float aspect = uRes.x / max(uRes.y, 1.0);

    // Gently breathing meniscus near the top of the dock band
    float centerHeight = (texture2D(uHeight, vec2(uv.x, 0.85)).r - 0.5) * 0.055;
    float waveSurf = uDockFrac
      + 0.012 * sin(uv.x * 8.5 + uTime * 0.25)
      + 0.008 * cos(uv.x * 15.0 - uTime * 0.18)
      + centerHeight;

    float dockY = clamp(uv.y / max(waveSurf, 0.01), 0.0, 1.0);
    vec2 dUv = vec2(uv.x, dockY);

    // Soft feathered top mask so water melts cleanly into the cockpit (alpha = 0 above)
    float inside = smoothstep(waveSurf + 0.09, waveSurf - 0.06, uv.y);
    float rimGlow = exp(-abs(uv.y - waveSurf) * 38.0);
    float subRim = exp(-abs(uv.y - (waveSurf - 0.06)) * 20.0);
    float aboveGlow = exp(-max(uv.y - waveSurf, 0.0) * 18.0) * step(waveSurf, uv.y);

    // 1) Calm Optical Ripple normals (dock aspect ratio -> circular swells)
    vec3 n = sampleDockNormal(dUv, 15.0);
    float slope = length(n.xy);

    // 2) Slow-drifting Sunlit Caustics refracted underneath by ripple normals
    vec2 caustBase = vec2(uv.x * aspect * 0.24, dockY * 0.82);
    vec2 refrUv = caustBase + n.xy * 0.095;
    float c1 = causticPattern(refrUv + vec2(uTime * 0.0065, uTime * 0.0018), uTime * 0.11);
    float c2 = causticPattern(refrUv * 1.38 - vec2(uTime * 0.0045, -uTime * 0.0032) + 1.7, uTime * 0.08);
    float caust = clamp(c1 * 0.68 + c2 * 0.40, 0.0, 1.25);

    // 3) Soft dual-light Fresnel specular shading
    vec3 viewDir = vec3(0.0, 0.0, 1.0);
    vec3 h1 = normalize(normalize(vec3(-0.32, 0.62, 0.72)) + viewDir);
    vec3 h2 = normalize(normalize(vec3(0.55, 0.38, 0.74)) + viewDir);
    float spec1 = pow(max(dot(n, h1), 0.0), 48.0);
    float spec2 = pow(max(dot(n, h2), 0.0), 28.0);
    float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);

    vec3 darkWater = mix(vec3(0.025, 0.115, 0.195), vec3(0.055, 0.245, 0.355), dockY)
      + mix(vec3(0.06, 0.42, 0.62), vec3(0.48, 0.88, 0.98), smoothstep(0.32, 1.15, caust)) * caust * 0.62
      + vec3(0.28, 0.76, 0.94) * fresnel * 0.42
      + vec3(0.84, 0.95, 1.0) * spec1 * 0.55
      + vec3(0.30, 0.72, 0.94) * spec2 * 0.22
      + vec3(0.06, 0.30, 0.46) * slope * 0.22
      + vec3(0.45, 0.86, 1.0) * subRim * 0.18;

    vec3 lightWater = mix(vec3(0.58, 0.81, 0.92), vec3(0.80, 0.92, 0.97), dockY)
      - vec3(0.12, 0.07, 0.02) * (1.0 - clamp(caust * 0.95, 0.0, 1.0)) * 0.28
      + vec3(1.0, 1.0, 1.0) * caust * 0.50
      - vec3(0.10, 0.18, 0.24) * fresnel * 0.22
      + vec3(1.0, 1.0, 1.0) * spec1 * 0.55
      + vec3(0.20, 0.60, 0.80) * spec2 * 0.18
      + vec3(0.12, 0.46, 0.66) * slope * 0.16
      + vec3(1.0, 1.0, 1.0) * subRim * 0.34;

    vec3 waterCol = clamp(mix(darkWater, lightWater, uLight), 0.0, 1.0);
    float waterAlpha = inside * uOpacity;

    // Soft meniscus edge & faint upward ambient glow (premultiplied alpha)
    vec3 rimCol = mix(vec3(0.62, 0.91, 1.0), vec3(1.0, 1.0, 1.0), uLight);
    float rimAlpha = rimGlow * (uLight > 0.5 ? 0.58 : 0.46) * uOpacity;
    vec3 glowCol = mix(vec3(0.08, 0.28, 0.42), vec3(0.20, 0.52, 0.68), uLight);
    float glowAlpha = aboveGlow * 0.24 * uOpacity;

    float outAlpha = clamp(waterAlpha + rimAlpha * (1.0 - waterAlpha * 0.35) + glowAlpha * (1.0 - waterAlpha), 0.0, 1.0);
    vec3 outPremul = waterCol * waterAlpha + rimCol * rimAlpha + glowCol * glowAlpha * (1.0 - waterAlpha);

    gl_FragColor = vec4(clamp(outPremul, 0.0, outAlpha), outAlpha);
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Calm, touch-reactive WebGL aquatic water dock combining slow 2D optical ripples
 * over refracted sunlit caustics along the bottom viewport edge.
 * Strictly `pointer-events-none` so all bottom controls stay 100% tappable.
 * Automatically pauses during live extraction or when the tab is hidden.
 */
export const FluidBackground: React.FC<FluidBackgroundProps> = ({
  isExtractionActive,
  theme = "dark",
  sizePercent = 18,
  opacityPercent = 45,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const themeRef = useRef<AppTheme>(theme);
  const opacityRef = useRef<number>(opacityPercent / 100);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  themeRef.current = theme;
  opacityRef.current = Math.max(0.05, Math.min(1, opacityPercent / 100));

  useEffect(() => {
    if (sizePercent <= 0) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const gl =
      (canvas.getContext("webgl", {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        powerPreference: "default",
      }) as WebGLRenderingContext | null) ||
      (canvas.getContext("experimental-webgl", {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
      }) as WebGLRenderingContext | null);

    if (!gl) {
      setWebglUnavailable(true);
      return;
    }
    setWebglUnavailable(false);

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      setWebglUnavailable(true);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setWebglUnavailable(true);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setWebglUnavailable(true);
      return;
    }
    gl.useProgram(prog);

    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "uRes");
    const uTime = gl.getUniformLocation(prog, "uTime");
    const uLight = gl.getUniformLocation(prog, "uLight");
    const uOpacity = gl.getUniformLocation(prog, "uOpacity");
    const uDockFrac = gl.getUniformLocation(prog, "uDockFrac");
    const uHeight = gl.getUniformLocation(prog, "uHeight");
    const uTexel = gl.getUniformLocation(prog, "uTexel");

    // Dedicated dock-proportioned 2D Wave Heightfield (160x48, ultra-calm reflecting-pool glide)
    const SW = 160;
    const SH = 48;
    let curr = new Float32Array(SW * SH);
    let prev = new Float32Array(SW * SH);
    const texData = new Uint8Array(SW * SH);
    texData.fill(128);

    const hTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, hTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, SW, SH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, texData);

    const dropImpulse = (nx: number, dockNy: number, radius = 4.6, strength = 0.48) => {
      const cx = Math.floor(nx * (SW - 1));
      const cy = Math.floor(dockNy * (SH - 1));
      const rx = radius * 1.1;
      const ry = radius * 1.45;
      for (let y = Math.max(1, Math.floor(cy - ry)); y <= Math.min(SH - 2, Math.ceil(cy + ry)); y++) {
        for (let x = Math.max(1, Math.floor(cx - rx)); x <= Math.min(SW - 2, Math.ceil(cx + rx)); x++) {
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          const d2 = dx * dx + dy * dy;
          if (d2 <= 1.0) {
            prev[y * SW + x] -= strength * (1.0 - Math.sqrt(d2));
          }
        }
      }
    };

    const stepWaves = () => {
      // Ultra-calm c^2 = 0.075 reflecting-pool wave propagation at full 60fps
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
      for (let i = 0; i < SW * SH; i++) {
        texData[i] = Math.max(0, Math.min(255, Math.round(128 + prev[i] * 124)));
      }
      gl.bindTexture(gl.TEXTURE_2D, hTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SW, SH, gl.LUMINANCE, gl.UNSIGNED_BYTE, texData);
    };

    let dockFrac = 0.86;
    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(1.5, (typeof window !== "undefined" ? window.devicePixelRatio : 1) || 1);
      const w = Math.max(200, Math.round(rect.width * dpr));
      const h = Math.max(36, Math.round(rect.height * dpr));
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      const actualH = Math.max(1, rect.height);
      // Reserve 20px headroom for the feathered meniscus wave & glow
      dockFrac = Math.max(0.55, Math.min(0.92, (actualH - 20) / actualH));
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

    let disposed = false;
    let rafId = 0;
    let frameCount = 0;
    let contextLost = false;
    const startMs = performance.now();

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      contextLost = true;
      setWebglUnavailable(true);
    };
    canvas.addEventListener("webglcontextlost", onContextLost);

    gl.clearColor(0, 0, 0, 0);
    // Gentle initial swells so the dock feels alive immediately
    dropImpulse(0.28, 0.5, 4.6, 0.48);
    dropImpulse(0.72, 0.45, 4.2, 0.40);

    const render = (nowMs: number) => {
      if (disposed || contextLost || isExtractionActive || document.hidden) {
        rafId = 0;
        return;
      }
      frameCount++;
      const t = (nowMs - startMs) * 0.001;
      if (frameCount % 210 === 0) {
        dropImpulse(0.10 + Math.random() * 0.80, 0.28 + Math.random() * 0.48, 5.0, 0.34);
      }
      stepWaves();

      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uLight, themeRef.current === "light" ? 1.0 : 0.0);
      gl.uniform1f(uOpacity, opacityRef.current);
      gl.uniform1f(uDockFrac, dockFrac);
      gl.uniform1i(uHeight, 0);
      gl.uniform2f(uTexel, 1.0 / SW, 1.0 / SH);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      rafId = requestAnimationFrame(render);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!isExtractionActive && !disposed && !contextLost && !rafId) {
        rafId = requestAnimationFrame(render);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    if (!isExtractionActive && !document.hidden) {
      rafId = requestAnimationFrame(render);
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
      canvas.removeEventListener("webglcontextlost", onContextLost);
      if (!contextLost) {
        gl.deleteTexture(hTex);
        gl.deleteBuffer(quad);
        gl.deleteProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      }
    };
  }, [isExtractionActive, sizePercent]);

  if (sizePercent <= 0) return null;

  const opacityAlpha = Math.max(0.05, Math.min(1, opacityPercent / 100));

  return (
    <div
      ref={containerRef}
      style={{ height: `calc(${sizePercent}vh + 20px)` }}
      className="fixed left-0 right-0 bottom-0 z-[25] pointer-events-none overflow-hidden select-none"
      aria-hidden="true"
    >
      {webglUnavailable ? (
        <div
          className="absolute inset-x-0 bottom-0 top-[20px] transition-opacity duration-300"
          style={{
            opacity: opacityAlpha,
            background:
              theme === "light"
                ? "linear-gradient(180deg, rgba(224,242,254,0) 0%, rgba(125,211,252,0.45) 45%, rgba(56,189,248,0.65) 100%)"
                : "linear-gradient(180deg, rgba(14,116,144,0) 0%, rgba(14,116,144,0.42) 45%, rgba(8,47,73,0.72) 100%)",
          }}
        />
      ) : (
        <canvas ref={canvasRef} className="w-full h-full block" />
      )}
    </div>
  );
};
