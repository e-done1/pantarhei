import React, { useState, useEffect, useRef } from "react";
import { Coffee } from "lucide-react";
import type { CafeHeaderConfig } from "../types/header.ts";
import {
  normalizeScreensaverCafeBrandMode,
  type ScreensaverConfig,
} from "../types/screensaver.ts";
import {
  createInitialScreensaverBubbles,
  stepScreensaverBubbles,
  type FloatingBubbleBody,
} from "../utils/screensaverPhysics.ts";
import {
  loadScreensaverImages,
  DEFAULT_OFFLINE_SCREENSAVER_IMAGES,
} from "../services/screensaverImageStore.ts";
import { dispatchCanvasRepaint } from "../hooks/useCanvasRepaintSignal.ts";
import { playSoundEvent } from "../services/soundEngine.ts";

interface ScreensaverOverlayProps {
  config: ScreensaverConfig;
  cafeHeader?: CafeHeaderConfig;
  isMachineActive: boolean; // True if espresso, steam, or rinse is running
  isMachineSleeping?: boolean;
  manualTriggerCount?: number;
  onActiveChange?: (active: boolean) => void;
  onScreensaverActivate?: () => void;
  onScreensaverWake?: () => void;
}

export const ScreensaverOverlay: React.FC<ScreensaverOverlayProps> = ({
  config,
  cafeHeader,
  isMachineActive,
  isMachineSleeping = false,
  manualTriggerCount = 0,
  onActiveChange,
  onScreensaverActivate,
  onScreensaverWake,
}) => {
  const [isActive, setIsActive] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [imagePool, setImagePool] = useState<string[]>(DEFAULT_OFFLINE_SCREENSAVER_IMAGES);
  const [time, setTime] = useState(new Date());

  // Load screensaver image pool (from custom picked folder or offline defaults)
  useEffect(() => {
    loadScreensaverImages().then((imgs) => {
      if (imgs && imgs.length > 0) {
        if (config.shuffle) {
          setImagePool([...imgs].sort(() => Math.random() - 0.5));
        } else {
          setImagePool(imgs);
        }
      }
    });
  }, [isActive, config.imageFolder, config.shuffle]);

  const brandMode = normalizeScreensaverCafeBrandMode(config.cafeBrandMode);
  const clockBubbleRef = useRef<HTMLDivElement | null>(null);
  const brandBubbleRef = useRef<HTMLDivElement | null>(null);
  const collisionSoundEnabledRef = useRef<boolean>(config.collisionSoundEnabled !== false);
  collisionSoundEnabledRef.current = config.collisionSoundEnabled !== false;
  const lastCollisionSoundAtRef = useRef<number>(0);

  const lastActivityRef = useRef<number>(Date.now());
  const wakingLockRef = useRef<boolean>(false);
  const wakePendingUntilRef = useRef<number>(0);
  const prevExternalSleepRef = useRef<boolean | undefined>(undefined);
  const lastManualTriggerRef = useRef<number>(manualTriggerCount);
  const justActivatedUntilRef = useRef<number>(0);
  const wasActiveRef = useRef<boolean>(false);

  // Force all mounted 2D graph canvases to repaint whenever the screensaver dismisses
  // (Android WebView can evict GPU-backed canvas bitmaps while occluded/dimmed).
  useEffect(() => {
    onActiveChange?.(isActive);
    if (wasActiveRef.current && !isActive) {
      dispatchCanvasRepaint("screensaver-wake");
    }
    wasActiveRef.current = isActive;
  }, [isActive, onActiveChange]);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const holdIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const cancelHoldWake = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    setHoldProgress(0);
  };

  const dismissAndWake = () => {
    cancelHoldWake();
    lastActivityRef.current = Date.now();
    if (!isActive || wakingLockRef.current || Date.now() < justActivatedUntilRef.current) return;
    wakingLockRef.current = true;
    wakePendingUntilRef.current = Date.now() + 2500;
    setIsActive(false);
    onScreensaverWake?.();
    setTimeout(() => {
      wakingLockRef.current = false;
    }, 400);
  };

  const startHoldWake = () => {
    if (!config.holdToWake) {
      dismissAndWake();
      return;
    }
    if (!isActive || wakingLockRef.current || Date.now() < justActivatedUntilRef.current) return;
    cancelHoldWake();
    const started = Date.now();
    const durationMs = 650;
    holdIntervalRef.current = setInterval(() => {
      setHoldProgress(Math.min(1, (Date.now() - started) / durationMs));
    }, 40);
    holdTimerRef.current = setTimeout(() => {
      cancelHoldWake();
      dismissAndWake();
    }, durationMs);
  };

  useEffect(() => () => cancelHoldWake(), []);

  // Manual Sleep / Screensaver trigger button
  useEffect(() => {
    if (manualTriggerCount > lastManualTriggerRef.current) {
      lastManualTriggerRef.current = manualTriggerCount;
      if (!isMachineActive) {
        justActivatedUntilRef.current = Date.now() + 450;
        lastActivityRef.current = Date.now();
        setIsActive(true);
        onScreensaverActivate?.();
      }
    }
  }, [manualTriggerCount, isMachineActive]);

  // Sync screensaver with external DE1 sleep / wake events (Apple Home, physical button)
  useEffect(() => {
    const prev = prevExternalSleepRef.current;
    if (isMachineActive) {
      if (isActive) {
        setIsActive(false);
      }
      lastActivityRef.current = Date.now();
    } else if (isMachineSleeping === true && prev !== true && Date.now() >= wakePendingUntilRef.current) {
      setIsActive(true);
    } else if (prev === true && isMachineSleeping === false) {
      wakePendingUntilRef.current = 0;
      lastActivityRef.current = Date.now();
      setIsActive(false);
    }
    prevExternalSleepRef.current = isMachineSleeping;
  }, [isMachineSleeping, isMachineActive, isActive]);

  // Activity tracking: Reset idle timer on explicit press/touch/key action (never pointermove).
  // When !holdToWake, let the overlay's own onClick handle dismissal so pointerdown/touchstart
  // cannot unmount the overlay before click fires and leak a ghost tap to buttons underneath.
  useEffect(() => {
    const handleUserActivity = () => {
      lastActivityRef.current = Date.now();
    };
    const handleKeyWake = () => {
      lastActivityRef.current = Date.now();
      if (isActive && !config.holdToWake) {
        dismissAndWake();
      }
    };
    const handleReturnToForeground = () => {
      if (
        config.nativeAndroidScreensaver &&
        isActive &&
        (typeof document === "undefined" || document.visibilityState === "visible")
      ) {
        dismissAndWake();
      }
    };

    window.addEventListener("pointerdown", handleUserActivity, { passive: true });
    window.addEventListener("touchstart", handleUserActivity, { passive: true });
    window.addEventListener("keydown", handleKeyWake, { passive: true });
    document.addEventListener("visibilitychange", handleReturnToForeground);
    window.addEventListener("focus", handleReturnToForeground);

    return () => {
      window.removeEventListener("pointerdown", handleUserActivity);
      window.removeEventListener("touchstart", handleUserActivity);
      window.removeEventListener("keydown", handleKeyWake);
      document.removeEventListener("visibilitychange", handleReturnToForeground);
      window.removeEventListener("focus", handleReturnToForeground);
    };
  }, [isActive, config.holdToWake, config.nativeAndroidScreensaver]);

  // Idle timer check loop
  useEffect(() => {
    if (!config.enabled) {
      return;
    }

    const interval = setInterval(() => {
      if (isMachineActive) {
        // Never trigger screensaver while pulling espresso, steaming, or rinsing!
        lastActivityRef.current = Date.now();
        if (isActive) setIsActive(false);
        return;
      }

      if (isMachineSleeping) {
        const autoReturnMin = Number(config.autoReturnDimMinutes) || 0;
        if (autoReturnMin > 0 && !isActive) {
          const idleMs = Date.now() - lastActivityRef.current;
          if (idleMs >= autoReturnMin * 60 * 1000) {
            setIsActive(true);
            onScreensaverActivate?.();
          }
        } else {
          lastActivityRef.current = Date.now();
        }
        return;
      }

      const idleMs = Date.now() - lastActivityRef.current;
      const timeoutMs = config.idleTimeoutMinutes * 60 * 1000;

      if (idleMs >= timeoutMs && !isActive) {
        setIsActive(true);
        onScreensaverActivate?.();
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [config.enabled, config.idleTimeoutMinutes, config.autoReturnDimMinutes, isMachineActive, isMachineSleeping, isActive]);

  // Live time ticker
  useEffect(() => {
    if (!isActive) return;
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, [isActive]);

  // Slideshow interval
  useEffect(() => {
    if (!isActive || imagePool.length === 0) return;
    const intervalSec = Math.max(5, config.slideshowIntervalSeconds || 15);
    const timer = setInterval(() => {
      setCurrentImageIndex((prev) => (prev + 1) % imagePool.length);
    }, intervalSec * 1000);

    return () => clearInterval(timer);
  }, [isActive, config.slideshowIntervalSeconds, imagePool.length]);

  // Smooth 60fps DVD-style 2D wall-bounce movement (both X & Y axes + elastic pair collisions)
  useEffect(() => {
    if (!isActive || !config.antiBurnInDrift || typeof window === "undefined") return;

    const getBounds = () => ({
      minX: 16,
      minY: 16,
      maxX: Math.max(240, window.innerWidth - 16),
      maxY: Math.max(200, window.innerHeight - 54),
    });

    const clockEl = clockBubbleRef.current;
    const brandEl = brandMode === "separate" ? brandBubbleRef.current : null;
    const bodies: FloatingBubbleBody[] = createInitialScreensaverBubbles({
      bounds: getBounds(),
      driftSpeed: config.driftSpeed,
      clockWidth: clockEl?.offsetWidth || 320,
      clockHeight: clockEl?.offsetHeight || 170,
      includeBrand: brandMode === "separate",
      brandWidth: brandEl?.offsetWidth || 340,
      brandHeight: brandEl?.offsetHeight || 96,
    });

    const applyTransforms = () => {
      if (clockBubbleRef.current && bodies[0]) {
        clockBubbleRef.current.style.transform = `translate3d(${bodies[0].x.toFixed(1)}px, ${bodies[0].y.toFixed(1)}px, 0)`;
      }
      if (brandBubbleRef.current && bodies[1]) {
        brandBubbleRef.current.style.transform = `translate3d(${bodies[1].x.toFixed(1)}px, ${bodies[1].y.toFixed(1)}px, 0)`;
      }
    };

    // Synchronous initial placement so frame 0 never flashes at (0, 0)
    applyTransforms();

    let rafId = 0;
    let lastTs = performance.now();
    let disposed = false;

    const tick = (nowTs: number) => {
      if (disposed) return;
      if (document.hidden) {
        lastTs = nowTs;
        rafId = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(0.05, Math.max(0, (nowTs - lastTs) / 1000));
      lastTs = nowTs;

      if (clockBubbleRef.current && bodies[0]) {
        const w = clockBubbleRef.current.offsetWidth;
        const h = clockBubbleRef.current.offsetHeight;
        if (w > 0) bodies[0].width = w;
        if (h > 0) bodies[0].height = h;
      }
      if (brandBubbleRef.current && bodies[1]) {
        const w = brandBubbleRef.current.offsetWidth;
        const h = brandBubbleRef.current.offsetHeight;
        if (w > 0) bodies[1].width = w;
        if (h > 0) bodies[1].height = h;
      }

      const { pairCollided } = stepScreensaverBubbles(bodies, dt, getBounds());
      if (pairCollided && collisionSoundEnabledRef.current && nowTs - lastCollisionSoundAtRef.current >= 350) {
        lastCollisionSoundAtRef.current = nowTs;
        playSoundEvent("screensaver_collide");
      }
      applyTransforms();
      rafId = requestAnimationFrame(tick);
    };

    const onResize = () => {
      stepScreensaverBubbles(bodies, 0, getBounds());
      applyTransforms();
    };
    const onVisibility = () => {
      lastTs = performance.now();
    };

    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isActive, config.antiBurnInDrift, config.driftSpeed, brandMode]);

  if (config.nativeAndroidScreensaver || !isActive) return null;

  // Format date & time components
  const hours = time.getHours().toString().padStart(2, "0");
  const minutes = time.getMinutes().toString().padStart(2, "0");
  const seconds = time.getSeconds().toString().padStart(2, "0");
  const dateFormatted = time.toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });

  const currentImg = imagePool[currentImageIndex % imagePool.length] || DEFAULT_OFFLINE_SCREENSAVER_IMAGES[0];

  const hasCustomTitle = Boolean(cafeHeader?.text?.trim());
  const brandTitle = cafeHeader?.text?.trim() || "Panta Rhei";
  const brandSubtitle =
    cafeHeader?.subtitleText?.trim() || (hasCustomTitle ? "" : "Everything Flows");
  const brandFontFamily = cafeHeader?.fontFamily || "inherit";
  const brandColor = cafeHeader?.color || "#f8fafc";
  const brandSubtitleColor = cafeHeader?.subtitleColor || "#fbbf24";
  const brandLetterSpacing = cafeHeader?.letterSpacing ?? 1.5;

  const brandContent = (inline: boolean) => (
    <div
      data-testid={inline ? "screensaver-brand-inline" : undefined}
      className={`flex items-center gap-3.5 ${
        inline ? "pb-3.5 mb-3.5 border-b border-white/10" : ""
      }`}
    >
      <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
        <Coffee className="w-5 h-5 text-amber-400" />
      </div>
      <div className="min-w-0">
        <div
          className={`${
            inline ? "text-xl sm:text-2xl" : "text-2xl sm:text-3xl"
          } font-bold leading-tight truncate`}
          style={{
            fontFamily: brandFontFamily,
            color: brandColor,
            letterSpacing: `${brandLetterSpacing}px`,
          }}
        >
          {brandTitle}
        </div>
        {brandSubtitle && (
          <div
            className="text-xs uppercase tracking-[0.22em] font-semibold mt-1 truncate"
            style={{ color: brandSubtitleColor }}
          >
            {brandSubtitle}
          </div>
        )}
      </div>
    </div>
  );

  const clockCardContent = (
    <div
      className="p-6 rounded-3xl bg-black/75 border border-white/10 shadow-2xl flex flex-col max-w-[82vw]"
      style={{ fontFamily: config.fontFamily || "monospace" }}
    >
      {brandMode === "combined" && brandContent(true)}

      {/* Date string */}
      <div
        className="text-base font-semibold tracking-wider uppercase mb-1"
        style={{ color: config.dateColor || "#94a3b8" }}
      >
        {dateFormatted}
      </div>

      {/* Digital Time: Hours : Minutes : Seconds */}
      <div className="text-6xl font-bold tracking-tight font-mono flex items-baseline space-x-1.5 leading-none">
        <span style={{ color: config.hoursColor || "#38bdf8" }}>{hours}</span>
        <span style={{ color: config.separatorsColor || "#64748b" }}>:</span>
        <span style={{ color: config.minutesColor || "#fbbf24" }}>{minutes}</span>
        <span style={{ color: config.separatorsColor || "#64748b" }}>:</span>
        <span className="text-4xl" style={{ color: config.secondsColor || "#f43f5e" }}>
          {seconds}
        </span>
      </div>

      {/* Subtle Machine Status Indicator */}
      <div className="flex items-center space-x-2 mt-3 text-xs text-slate-400 font-sans">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <span>{isMachineSleeping ? "Decent DE1 · Sleeping" : "Decent DE1 · Standing by"}</span>
      </div>
    </div>
  );

  const separateBrandCardContent = (
    <div className="px-6 py-5 rounded-3xl bg-black/75 border border-white/10 shadow-2xl max-w-[42vw] min-w-[240px]">
      {brandContent(false)}
    </div>
  );

  return (
    <div
      data-keep-dark="true"
      onPointerDown={config.holdToWake ? startHoldWake : undefined}
      onPointerUp={config.holdToWake ? cancelHoldWake : undefined}
      onPointerLeave={config.holdToWake ? cancelHoldWake : undefined}
      onPointerCancel={config.holdToWake ? cancelHoldWake : undefined}
      onClick={
        !config.holdToWake
          ? (e) => {
              e.stopPropagation();
              dismissAndWake();
            }
          : undefined
      }
      className="fixed inset-0 z-50 overflow-hidden bg-black select-none cursor-pointer animate-in fade-in duration-700"
    >
      {/* Background Slideshow Image with Dimming (avoid full-screen blur FBO on budget tablet GPUs) */}
      <div
        className="absolute inset-0 bg-center bg-no-repeat transition-opacity duration-1000 ease-in-out"
        style={{
          backgroundImage: `url('${currentImg}')`,
          backgroundSize: config.imageFit === "contain_blur" ? "contain" : "cover",
          opacity: Math.max(0.1, Math.min(1.0, config.dimmingLevel)),
        }}
      />

      {/* Subtle Ambient Vignette Overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/70 pointer-events-none" />

      {/* Floating Anti-Burn-In Bubbles */}
      {!config.antiBurnInDrift ? (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-5 max-w-[92vw]">
          {brandMode === "separate" && (
            <div data-testid="screensaver-brand-bubble">{separateBrandCardContent}</div>
          )}
          <div data-testid="screensaver-clock-bubble">{clockCardContent}</div>
        </div>
      ) : (
        <>
          <div
            ref={clockBubbleRef}
            data-testid="screensaver-clock-bubble"
            className="absolute top-0 left-0 will-change-transform"
          >
            {clockCardContent}
          </div>

          {brandMode === "separate" && (
            <div
              ref={brandBubbleRef}
              data-testid="screensaver-brand-bubble"
              className="absolute top-0 left-0 will-change-transform"
            >
              {separateBrandCardContent}
            </div>
          )}
        </>
      )}

      {/* Bottom Dismiss Hint */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-none">
        {config.holdToWake && holdProgress > 0 && (
          <div className="w-36 h-1.5 rounded-full bg-white/20 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all duration-75"
              style={{ width: `${Math.round(holdProgress * 100)}%` }}
            />
          </div>
        )}
        <div className="text-xs text-white/55 tracking-widest uppercase font-mono">
          {config.holdToWake ? "Press & hold to wake" : "Tap anywhere to wake"}
        </div>
      </div>
    </div>
  );
};
