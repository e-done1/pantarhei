/**
 * Pure scroll-overflow state helper for deciding when to show
 * hovering scroll-down / scroll-up hint affordances.
 */

export interface ScrollHintState {
  hasMoreBelow: boolean;
  hasMoreAbove: boolean;
}

export function computeScrollHintState(args: {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  thresholdPx?: number;
}): ScrollHintState {
  const { scrollTop, scrollHeight, clientHeight, thresholdPx = 12 } = args;
  if (
    !Number.isFinite(scrollTop) ||
    !Number.isFinite(scrollHeight) ||
    !Number.isFinite(clientHeight)
  ) {
    return { hasMoreBelow: false, hasMoreAbove: false };
  }
  const threshold = Math.max(0, thresholdPx);
  if (scrollHeight - clientHeight <= threshold) {
    return { hasMoreBelow: false, hasMoreAbove: false };
  }
  return {
    hasMoreAbove: scrollTop > threshold,
    hasMoreBelow: scrollTop + clientHeight < scrollHeight - threshold,
  };
}
