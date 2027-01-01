/**
 * Pure 2D DVD-style wall-bounce physics for floating screensaver bubbles.
 * Keeps every bubble strictly inside viewport bounds and bounces pairs
 * elastically apart with a minimum breathing gap so they never overlap.
 */

export interface FloatingBubbleBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
}

export interface ScreensaverBounceBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type ScreensaverDriftSpeed = "slow" | "medium" | "dynamic";

export const DEFAULT_BUBBLE_COLLISION_GAP_PX = 0;

export interface ScreensaverStepResult {
  pairCollided: boolean;
}

/**
 * Returns diagonal travel speed in CSS pixels per second.
 */
export function resolveScreensaverDriftSpeedPx(driftSpeed: ScreensaverDriftSpeed): number {
  if (driftSpeed === "dynamic") return 88;
  if (driftSpeed === "medium") return 52;
  return 28;
}

function clampBubbleToWalls(body: FloatingBubbleBody, bounds: ScreensaverBounceBounds): void {
  const maxAllowedX = Math.max(bounds.minX, bounds.maxX - body.width);
  const maxAllowedY = Math.max(bounds.minY, bounds.maxY - body.height);

  if (body.x <= bounds.minX) {
    body.x = bounds.minX;
    body.vx = Math.abs(body.vx);
  } else if (body.x >= maxAllowedX) {
    body.x = maxAllowedX;
    body.vx = -Math.abs(body.vx);
  }

  if (body.y <= bounds.minY) {
    body.y = bounds.minY;
    body.vy = Math.abs(body.vy);
  } else if (body.y >= maxAllowedY) {
    body.y = maxAllowedY;
    body.vy = -Math.abs(body.vy);
  }
}

/**
 * Initializes the clock bubble (top-left, moving down-right) and optional
 * separate cafe brand bubble (bottom-right, moving up-left) inside `bounds`.
 */
export function createInitialScreensaverBubbles(opts: {
  bounds: ScreensaverBounceBounds;
  driftSpeed: ScreensaverDriftSpeed;
  clockWidth: number;
  clockHeight: number;
  includeBrand: boolean;
  brandWidth?: number;
  brandHeight?: number;
}): FloatingBubbleBody[] {
  const speed = resolveScreensaverDriftSpeedPx(opts.driftSpeed);
  const boundsW = Math.max(100, opts.bounds.maxX - opts.bounds.minX);
  const boundsH = Math.max(100, opts.bounds.maxY - opts.bounds.minY);

  const clock: FloatingBubbleBody = {
    x: opts.bounds.minX + Math.round(boundsW * 0.08),
    y: opts.bounds.minY + Math.round(boundsH * 0.09),
    vx: speed * 0.78,
    vy: speed * 0.62,
    width: Math.max(80, opts.clockWidth),
    height: Math.max(60, opts.clockHeight),
  };
  clampBubbleToWalls(clock, opts.bounds);

  if (!opts.includeBrand) {
    return [clock];
  }

  const bw = Math.max(80, opts.brandWidth ?? 340);
  const bh = Math.max(50, opts.brandHeight ?? 96);
  const brand: FloatingBubbleBody = {
    x: opts.bounds.maxX - bw - Math.round(boundsW * 0.08),
    y: opts.bounds.maxY - bh - Math.round(boundsH * 0.08),
    vx: -speed * 0.68,
    vy: -speed * 0.73,
    width: bw,
    height: bh,
  };
  clampBubbleToWalls(brand, opts.bounds);

  return [clock, brand];
}

/**
 * Advances all bubble positions by `dtSeconds` (clamped to <= 0.05s),
 * reflects cleanly off all 4 walls, and resolves pairwise padded AABB
 * collisions along the shallower penetration axis.
 */
export function stepScreensaverBubbles(
  bodies: FloatingBubbleBody[],
  dtSeconds: number,
  bounds: ScreensaverBounceBounds,
  minGapPx = DEFAULT_BUBBLE_COLLISION_GAP_PX
): ScreensaverStepResult {
  const dt = Math.max(0, Math.min(0.05, Number.isFinite(dtSeconds) ? dtSeconds : 0));
  if (bodies.length === 0) return { pairCollided: false };

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    clampBubbleToWalls(b, bounds);
  }

  let pairCollided = false;
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];

      const aCenterX = a.x + a.width / 2;
      const bCenterX = b.x + b.width / 2;
      const aCenterY = a.y + a.height / 2;
      const bCenterY = b.y + b.height / 2;

      const overlapX = a.width / 2 + b.width / 2 + minGapPx - Math.abs(bCenterX - aCenterX);
      const overlapY = a.height / 2 + b.height / 2 + minGapPx - Math.abs(bCenterY - aCenterY);

      if (overlapX > 0 && overlapY > 0) {
        pairCollided = true;
        if (overlapX < overlapY) {
          const dir = bCenterX >= aCenterX ? 1 : -1;
          const push = overlapX / 2 + 0.1;
          a.x -= dir * push;
          b.x += dir * push;
          const tempVx = a.vx;
          a.vx = b.vx;
          b.vx = tempVx;
          if ((b.vx - a.vx) * dir < 0) {
            const speedA = Math.abs(a.vx) || 20;
            const speedB = Math.abs(b.vx) || 20;
            a.vx = -dir * speedA;
            b.vx = dir * speedB;
          }
        } else {
          const dir = bCenterY >= aCenterY ? 1 : -1;
          const push = overlapY / 2 + 0.1;
          a.y -= dir * push;
          b.y += dir * push;
          const tempVy = a.vy;
          a.vy = b.vy;
          b.vy = tempVy;
          if ((b.vy - a.vy) * dir < 0) {
            const speedA = Math.abs(a.vy) || 20;
            const speedB = Math.abs(b.vy) || 20;
            a.vy = -dir * speedA;
            b.vy = dir * speedB;
          }
        }
        clampBubbleToWalls(a, bounds);
        clampBubbleToWalls(b, bounds);
      }
    }
  }
  return { pairCollided };
}
