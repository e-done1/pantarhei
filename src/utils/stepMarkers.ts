import type { TelemetryPoint } from "../services/telemetrySimulator.ts";
import { getCanvasThemePalette, type AppTheme } from "./themePalette.ts";

export interface StepMarker {
  timeSeconds: number;
  name: string;
  frameIndex?: number;
}

export interface FirstStepLayout {
  name: string;
  endTime: number;
  endX: number;
  label: string;
  badgeW: number;
  badgeX: number;
  badgeY: number;
  tier: number;
  isActive: boolean;
}

export interface StepTransitionLayout {
  index: number;
  name: string;
  timeSeconds: number;
  lineX: number;
  badgeX: number;
  badgeY: number;
  lineStartY: number;
  lineEndY: number;
  label: string;
  width: number;
  tier: number;
  isActive: boolean;
}

export interface StepLayoutResult {
  firstStep: FirstStepLayout | null;
  transitions: StepTransitionLayout[];
  badgeH: number;
  tierStepH: number;
}

const GENERIC_STEP_NAMES = new Set([
  "pre-infusion",
  "preinfusion",
  "soak",
  "extraction",
  "pouring",
  "preparingforshot",
  "idle",
]);

export const drawRoundRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
  } else {
    const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
};

/**
 * Extracts ordered step transition markers from shot telemetry, preferring real
 * DE1 profile step names mapped by `profileFrame` over generic phase names.
 */
export function extractStepMarkers(
  telemetry: TelemetryPoint[],
  profileSteps?: Array<{ name?: string }>
): StepMarker[] {
  if (!Array.isArray(telemetry) || telemetry.length === 0) return [];

  const markers: StepMarker[] = [];
  let prevName = "";
  let prevFrame: number | undefined = undefined;

  for (const pt of telemetry) {
    const explicitStepName = pt.stepName?.trim();
    const explicitLower = explicitStepName?.toLowerCase() || "";

    if (pt.phase === "idle" || explicitLower === "preheating shot") {
      continue;
    }
    if (pt.phase === "done" && explicitLower === "done") {
      continue;
    }

    const frame =
      typeof pt.profileFrame === "number" && Number.isFinite(pt.profileFrame)
        ? pt.profileFrame
        : undefined;
    const profileStepName =
      frame !== undefined && Array.isArray(profileSteps)
        ? profileSteps[frame]?.name?.trim()
        : undefined;

    let displayName: string;
    if (profileStepName && (!explicitStepName || GENERIC_STEP_NAMES.has(explicitLower))) {
      displayName = profileStepName;
    } else if (explicitStepName) {
      displayName = explicitStepName;
    } else if (profileStepName) {
      displayName = profileStepName;
    } else {
      const rawPhase: string = pt.phase || "extraction";
      displayName =
        rawPhase === "preinfusion"
          ? "Pre-infusion"
          : rawPhase === "soak"
          ? "Soak"
          : rawPhase === "extraction"
          ? "Extraction"
          : rawPhase === "decline"
          ? "Decline"
          : rawPhase.charAt(0).toUpperCase() + rawPhase.slice(1);
    }

    const frameChanged = frame !== undefined && frame !== prevFrame;
    const nameChanged = frame === undefined && displayName !== prevName;

    if (markers.length === 0 || frameChanged || nameChanged) {
      prevName = displayName;
      prevFrame = frame;
      markers.push({
        timeSeconds: pt.timeSeconds,
        name: displayName,
        frameIndex: frame,
      });
    }
  }

  return markers;
}

/**
 * Computes height-aware, non-overlapping tier assignments and canvas coordinates
 * for the first profile step and all subsequent step transition lines/badges.
 */
export function calculateStepLayout(params: {
  stepMarkers: StepMarker[];
  padLeft: number;
  plotW: number;
  padTop: number;
  plotH: number;
  finalTime: number;
  maxSeconds: number;
  measureTextWidth: (text: string) => number;
  isLive?: boolean;
}): StepLayoutResult {
  const {
    stepMarkers,
    padLeft,
    plotW,
    padTop,
    plotH,
    finalTime,
    maxSeconds,
    measureTextWidth,
    isLive = false,
  } = params;

  const badgeH = 17;
  const tierStepH = 22;
  if (!stepMarkers || stepMarkers.length === 0) {
    return { firstStep: null, transitions: [], badgeH, tierStepH };
  }

  const safeMaxSeconds = maxSeconds > 0 ? maxSeconds : 1;
  const getX = (t: number) => padLeft + (t / safeMaxSeconds) * plotW;

  const firstStepName = stepMarkers[0].name;
  const firstStepEndTime = stepMarkers.length > 1 ? stepMarkers[1].timeSeconds : finalTime;
  const firstStepEndX = getX(firstStepEndTime);
  const firstStepWidthAvail = firstStepEndX - padLeft;

  const firstStepLabel =
    isLive && stepMarkers.length === 1
      ? firstStepName
      : firstStepWidthAvail > 90
      ? `${firstStepName} (0-${firstStepEndTime.toFixed(1)}s)`
      : firstStepName;

  const firstBadgeW = Math.max(54, measureTextWidth(firstStepLabel) + 14);
  const firstBadgeX = Math.max(
    padLeft + firstBadgeW / 2 + 2,
    Math.min(padLeft + plotW - firstBadgeW / 2 - 2, (padLeft + firstStepEndX) / 2)
  );

  const transitionDrafts = stepMarkers
    .slice(1)
    .map((marker, idx) => {
      const lineX = getX(marker.timeSeconds);
      const label = `${marker.name} (${marker.timeSeconds.toFixed(1)}s)`;
      const width = Math.max(60, measureTextWidth(label) + 14);
      const badgeX = Math.max(
        padLeft + width / 2 + 2,
        Math.min(padLeft + plotW - width / 2 - 2, lineX)
      );
      return {
        index: idx + 1,
        name: marker.name,
        timeSeconds: marker.timeSeconds,
        lineX,
        badgeX,
        label,
        width,
        tier: 0,
      };
    })
    .filter((item) => item.lineX > padLeft && item.lineX < padLeft + plotW - 6);

  const maxTier = Math.max(0, Math.floor((plotH - badgeH - 8) / tierStepH));

  const allLayoutItems: Array<{
    isFirstStep: boolean;
    badgeX: number;
    width: number;
    tier: number;
    draft?: (typeof transitionDrafts)[number];
  }> = [
    { isFirstStep: true, badgeX: firstBadgeX, width: firstBadgeW, tier: 0 },
    ...transitionDrafts.map((draft) => ({
      isFirstStep: false,
      badgeX: draft.badgeX,
      width: draft.width,
      tier: 0,
      draft,
    })),
  ];

  allLayoutItems.forEach((item, i) => {
    if (i === 0) {
      item.tier = 0;
      return;
    }
    const conflictingTiers = new Set<number>();
    for (let j = 0; j < i; j++) {
      const prev = allLayoutItems[j];
      const dist = Math.abs(item.badgeX - prev.badgeX);
      const minClearance = (item.width + prev.width) / 2 + 8;
      if (dist < minClearance) {
        conflictingTiers.add(prev.tier);
      }
    }
    let tier = 0;
    while (conflictingTiers.has(tier) && tier < maxTier) {
      tier++;
    }
    item.tier = tier;
    if (item.draft) {
      item.draft.tier = tier;
    }
  });

  const firstTier = allLayoutItems[0].tier;
  const firstBadgeY = padTop + 4 + firstTier * tierStepH;
  const firstIsActive = isLive && stepMarkers.length === 1;

  const transitions: StepTransitionLayout[] = transitionDrafts.map((item, idx) => {
    const badgeY = padTop + 4 + item.tier * tierStepH;
    const lineStartY = badgeY + badgeH;
    const lineEndY = padTop + plotH;
    return {
      ...item,
      badgeY,
      lineStartY,
      lineEndY,
      isActive: isLive && idx === transitionDrafts.length - 1,
    };
  });

  return {
    firstStep: {
      name: firstStepName,
      endTime: firstStepEndTime,
      endX: firstStepEndX,
      label: firstStepLabel,
      badgeW: firstBadgeW,
      badgeX: firstBadgeX,
      badgeY: firstBadgeY,
      tier: firstTier,
      isActive: firstIsActive,
    },
    transitions,
    badgeH,
    tierStepH,
  };
}

/**
 * Draws dashed vertical step transition lines starting right below each badge.
 */
export function drawStepTransitionLines(
  ctx: CanvasRenderingContext2D,
  layout: StepLayoutResult,
  theme: AppTheme = "dark"
): void {
  const pal = getCanvasThemePalette(theme);
  layout.transitions.forEach((item) => {
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = item.isActive ? pal.stepLineActive : pal.stepLine;
    ctx.lineWidth = item.isActive ? 1.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(item.lineX, item.lineStartY);
    ctx.lineTo(item.lineX, item.lineEndY);
    ctx.stroke();
    ctx.restore();
  });
}

/**
 * Draws step name pill badges (and first-step interval guide) above curves.
 */
export function drawStepBadges(
  ctx: CanvasRenderingContext2D,
  layout: StepLayoutResult,
  padLeft: number,
  theme: AppTheme = "dark"
): void {
  const { firstStep, transitions, badgeH } = layout;
  const pal = getCanvasThemePalette(theme);

  if (firstStep) {
    const firstBoxX = firstStep.badgeX - firstStep.badgeW / 2;
    const firstBoxY = firstStep.badgeY;

    if (firstStep.endX > padLeft) {
      const x0 = padLeft;
      const x1 = firstStep.endX;
      const midY = firstBoxY + badgeH / 2;

      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = pal.stepFirstGuide;
      ctx.lineWidth = 1;

      if (firstBoxX - (x0 + 4) > 6) {
        ctx.beginPath();
        ctx.moveTo(x0 + 2, midY);
        ctx.lineTo(firstBoxX - 4, midY);
        ctx.stroke();
      }
      if (x1 - 4 - (firstBoxX + firstStep.badgeW) > 6) {
        ctx.beginPath();
        ctx.moveTo(firstBoxX + firstStep.badgeW + 4, midY);
        ctx.lineTo(x1 - 4, midY);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.fillStyle = pal.stepBadgeBg;
    ctx.strokeStyle = firstStep.isActive
      ? pal.stepBadgeBorderActive
      : pal.stepFirstGuide;
    ctx.lineWidth = 1;
    ctx.beginPath();
    drawRoundRect(ctx, firstBoxX, firstBoxY, firstStep.badgeW, badgeH, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pal.stepBadgeTextActive;
    ctx.font = "bold 9px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(firstStep.label, firstStep.badgeX, firstBoxY + badgeH / 2);
  }

  transitions.forEach((item) => {
    const boxX = item.badgeX - item.width / 2;
    const boxY = item.badgeY;

    // Metallic anchor dot connecting line to badge
    ctx.fillStyle = pal.stepDot;
    ctx.beginPath();
    ctx.arc(item.lineX, item.lineStartY, 2, 0, Math.PI * 2);
    ctx.fill();

    // If line is offset due to plot-edge clamping, draw connecting bridge
    if (Math.abs(item.lineX - item.badgeX) > 1) {
      ctx.save();
      ctx.strokeStyle = pal.stepFirstGuide;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(item.lineX, item.lineStartY);
      ctx.lineTo(item.badgeX, item.badgeY + badgeH);
      ctx.stroke();
      ctx.restore();
    }

    // Pill badge glued right on top of the vertical line
    ctx.fillStyle = pal.stepBadgeBg;
    ctx.strokeStyle = item.isActive
      ? pal.stepBadgeBorderActive
      : pal.stepBadgeBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    drawRoundRect(ctx, boxX, boxY, item.width, badgeH, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = item.isActive ? pal.stepBadgeTextActive : pal.stepBadgeText;
    ctx.font = "bold 9px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(item.label, item.badgeX, boxY + badgeH / 2);
  });
}
