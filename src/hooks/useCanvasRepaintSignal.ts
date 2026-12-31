import { useEffect, useState, type RefObject } from "react";

export const CANVAS_REPAINT_EVENT = "pantarhei:canvas-repaint";

let lastDispatchAt = 0;

function nudgeWebViewCompositor(): void {
  if (typeof document === "undefined" || !document.documentElement) return;
  try {
    const root = document.documentElement;
    root.style.transform = "translateZ(0)";
    // Force layout flush so Android WebView Hybrid Composition re-attaches the layer tree
    void root.offsetHeight;
    const clear = () => {
      try {
        root.style.transform = "";
      } catch {}
    };
    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(clear);
    } else {
      clear();
    }
  } catch {}
}

/**
 * Triggers all mounted graph `<canvas>` surfaces to repaint immediately,
 * on the next animation frame, and once more after 150ms (catching Android
 * WebView hybrid-composition surface re-attachment after screensaver wake or
 * display brightness transitions).
 */
export function dispatchCanvasRepaint(reason = "manual"): void {
  if (typeof window === "undefined") return;

  const now = Date.now();
  if (now - lastDispatchAt < 40) return;
  lastDispatchAt = now;

  nudgeWebViewCompositor();

  const fire = () => {
    try {
      window.dispatchEvent(
        new CustomEvent(CANVAS_REPAINT_EVENT, { detail: { reason } })
      );
    } catch {
      // Fallback for legacy environments without CustomEvent constructor
      try {
        const evt = document.createEvent("Event");
        evt.initEvent(CANVAS_REPAINT_EVENT, false, false);
        window.dispatchEvent(evt);
      } catch {}
    }
  };

  fire();

  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(() => fire());
  }

  window.setTimeout(() => fire(), 150);
}

/**
 * Returns a monotonically increasing tick whenever a `<canvas>` surface may
 * have been evicted by Android WebView / Chromium (e.g. screensaver wake,
 * tab visibility restore, window focus, pageshow, or GPU context restoration).
 * Include the returned tick in the canvas draw `useEffect` dependency array.
 */
export function useCanvasRepaintSignal(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  extraCanvasRef?: RefObject<HTMLCanvasElement | null>
): number {
  const [repaintTick, setRepaintTick] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    let rafId: number | null = null;
    let disposed = false;

    const bump = () => {
      if (disposed) return;
      setRepaintTick((t) => t + 1);
    };

    const bumpWithRaf = () => {
      bump();
      if (typeof window.requestAnimationFrame === "function") {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          bump();
        });
      }
    };

    const handleContextLost = (ev: Event) => {
      // Allow Chromium to restore the evicted 2D canvas surface automatically
      ev.preventDefault();
    };

    const handleContextRestored = () => {
      bumpWithRaf();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        bumpWithRaf();
      }
    };

    const handleWindowShowOrFocus = () => {
      bumpWithRaf();
    };

    const handleCustomRepaint = () => {
      bump();
    };

    const attached = new Set<HTMLCanvasElement>();
    const syncCanvasListeners = () => {
      const next = [canvasRef.current, extraCanvasRef?.current].filter(
        (el): el is HTMLCanvasElement => el !== null && el !== undefined
      );
      for (const el of next) {
        if (!attached.has(el)) {
          el.addEventListener("contextlost", handleContextLost);
          el.addEventListener("contextrestored", handleContextRestored);
          attached.add(el);
        }
      }
      for (const el of Array.from(attached)) {
        if (!next.includes(el)) {
          el.removeEventListener("contextlost", handleContextLost);
          el.removeEventListener("contextrestored", handleContextRestored);
          attached.delete(el);
        }
      }
    };

    syncCanvasListeners();
    const mo =
      typeof MutationObserver !== "undefined" && document.body
        ? new MutationObserver(syncCanvasListeners)
        : null;
    mo?.observe(document.body, { childList: true, subtree: true });

    let themeTimer: number | null = null;
    const themeMo =
      typeof MutationObserver !== "undefined" && document.documentElement
        ? new MutationObserver(() => {
            bumpWithRaf();
            if (themeTimer !== null) window.clearTimeout(themeTimer);
            themeTimer = window.setTimeout(() => {
              themeTimer = null;
              bump();
            }, 150);
          })
        : null;
    themeMo?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pageshow", handleWindowShowOrFocus);
    window.addEventListener("focus", handleWindowShowOrFocus);
    window.addEventListener(CANVAS_REPAINT_EVENT, handleCustomRepaint);

    return () => {
      disposed = true;
      mo?.disconnect();
      themeMo?.disconnect();
      if (themeTimer !== null) window.clearTimeout(themeTimer);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      for (const el of Array.from(attached)) {
        el.removeEventListener("contextlost", handleContextLost);
        el.removeEventListener("contextrestored", handleContextRestored);
      }
      attached.clear();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pageshow", handleWindowShowOrFocus);
      window.removeEventListener("focus", handleWindowShowOrFocus);
      window.removeEventListener(CANVAS_REPAINT_EVENT, handleCustomRepaint);
    };
  }, [canvasRef, extraCanvasRef]);

  return repaintTick;
}
