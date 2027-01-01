import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { computeScrollHintState } from "../utils/scrollHint.ts";
import type { AppTheme } from "../utils/themePalette.ts";

interface ScrollHintOverlayProps {
  scrollRef: React.RefObject<HTMLElement | null>;
  theme?: AppTheme;
  label?: string;
  compact?: boolean;
}

/**
 * Floating bottom gradient fade + tappable bouncing down-arrow pill rendered
 * whenever `scrollRef` has content below the visible fold. Disappears cleanly
 * once the user scrolls to the bottom.
 */
export const ScrollHintOverlay: React.FC<ScrollHintOverlayProps> = ({
  scrollRef,
  theme,
  label,
  compact = false,
}) => {
  const [hasMoreBelow, setHasMoreBelow] = useState(false);

  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (!el) {
      setHasMoreBelow(false);
      return;
    }
    const next = computeScrollHintState({
      scrollTop: el.scrollTop,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    });
    setHasMoreBelow((prev) => (prev === next.hasMoreBelow ? prev : next.hasMoreBelow));
  }, [scrollRef]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    let rafId = 0;
    const scheduleMeasure = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        measure();
      });
    };

    scheduleMeasure();
    el.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", scheduleMeasure);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(scheduleMeasure);
      ro.observe(el);
    }

    let mo: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined") {
      mo = new MutationObserver(scheduleMeasure);
      mo.observe(el, { childList: true, subtree: true });
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      el.removeEventListener("scroll", measure);
      window.removeEventListener("resize", scheduleMeasure);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [scrollRef, measure]);

  if (!hasMoreBelow) return null;

  const isLight =
    theme !== undefined
      ? theme === "light"
      : typeof document !== "undefined" &&
        document.documentElement.getAttribute("data-theme") === "light";

  const handleScrollDown = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({
      top: Math.max(180, Math.round(el.clientHeight * 0.72)),
      behavior: "smooth",
    });
  };

  return (
    <>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-9 rounded-b-xl z-10 ${
          isLight
            ? "bg-gradient-to-t from-white/90 via-white/35 to-transparent"
            : "bg-gradient-to-t from-slate-950/80 via-slate-950/30 to-transparent"
        }`}
      />
      <button
        type="button"
        data-testid="scroll-more-below-btn"
        onClick={handleScrollDown}
        aria-label="Scroll down for more content"
        title="Scroll down to view more controls"
        className={`absolute bottom-1.5 left-1/2 -translate-x-1/2 z-20 pointer-events-auto rounded-full border backdrop-blur-md shadow-lg flex items-center gap-1 font-bold tracking-wide cursor-pointer active:scale-95 transition-all ${
          compact ? "px-2 py-0.5 text-[9.5px]" : "px-2.5 py-0.5 text-[10px]"
        } ${
          isLight
            ? "bg-white/95 hover:bg-amber-50 border-amber-500/70 text-amber-800"
            : "bg-slate-900/90 hover:bg-slate-800 border-amber-400/70 text-amber-300"
        }`}
      >
        <ChevronDown className="w-3.5 h-3.5 animate-bounce shrink-0" />
        {!compact && <span>{label || "More"}</span>}
      </button>
    </>
  );
};

interface ScrollHintAreaProps {
  className?: string;
  wrapperClassName?: string;
  theme?: AppTheme;
  label?: string;
  compact?: boolean;
  contentProps?: React.HTMLAttributes<HTMLDivElement> & {
    [key: `data-${string}`]: string | undefined;
  };
  children: React.ReactNode;
}

/**
 * Drop-in scrollable pane wrapper that automatically shows a hovering
 * downward-arrow button whenever more content lies below the fold.
 */
export const ScrollHintArea: React.FC<ScrollHintAreaProps> = ({
  className = "flex-1 overflow-y-auto min-h-0",
  wrapperClassName = "flex-1 min-h-0 flex flex-col",
  theme,
  label,
  compact = false,
  contentProps,
  children,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  return (
    <div className={`relative ${wrapperClassName}`}>
      <div ref={scrollRef} className={className} {...contentProps}>
        {children}
      </div>
      <ScrollHintOverlay
        scrollRef={scrollRef}
        theme={theme}
        label={label}
        compact={compact}
      />
    </div>
  );
};
