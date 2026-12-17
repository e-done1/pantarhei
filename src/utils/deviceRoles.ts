/**
 * PantaRhei Primary vs. Auxiliary BLE Safeguards, Version-Gated Scale Recovery & Pre-Shot Warning
 *
 * Keeps primary espresso scale binding strictly isolated from auxiliary scales,
 * connected BLE grinders, and non-scale sensors without brand-specific string hacks.
 */

import type { CockpitTabId } from "../types/cockpitTabs.ts";
import type { ScaleConnectionStatus } from "../types/device.ts";

export interface DecaidDeviceDescriptor {
  id: string;
  name?: string;
  type: string;
  state?: string;
  connectionRole?: string;
  rssi?: number;
}

export interface ConnectedRuntimeGrinder {
  id: string;
  name: string;
  state: string;
}

export interface ScaleRecoveryPolicy {
  gatewayVersion: string;
  hasNativeScaleRecovery: boolean;
  hasEarlyScaleReconnect: boolean;
  mode: "native_managed" | "client_assisted";
}

export function isPrimaryEspressoScaleDevice(
  device?: Partial<DecaidDeviceDescriptor> | null
): boolean {
  if (!device || device.type !== "scale") return false;
  const role = String(device.connectionRole || "").trim().toLowerCase();
  if (role === "auxiliary") return false;
  return Boolean(device.id);
}

export function isConnectedGrinderDevice(
  device?: Partial<DecaidDeviceDescriptor> | null
): boolean {
  return Boolean(device && device.type === "grinder" && device.state === "connected" && device.id);
}

export function selectPrimaryEspressoScale<T extends DecaidDeviceDescriptor>(
  devices: T[],
  preferredScaleId?: string | null
): {
  connectedScale: T | null;
  knownScale: T | null;
} {
  const candidates = (Array.isArray(devices) ? devices : []).filter((d) =>
    isPrimaryEspressoScaleDevice(d)
  );
  if (candidates.length === 0) {
    return { connectedScale: null, knownScale: null };
  }

  const connected = candidates.filter((d) => d.state === "connected");
  const preferredConnected = preferredScaleId
    ? connected.find((d) => d.id === preferredScaleId)
    : undefined;
  const connectedScale = preferredConnected || connected[0] || null;

  const preferredKnown = preferredScaleId
    ? candidates.find((d) => d.id === preferredScaleId)
    : undefined;
  const knownScale = preferredKnown || connectedScale || candidates[0] || null;

  return { connectedScale, knownScale };
}

export function selectConnectedGrinder<T extends DecaidDeviceDescriptor>(
  devices: T[]
): ConnectedRuntimeGrinder | null {
  const found = (Array.isArray(devices) ? devices : []).find((d) =>
    isConnectedGrinderDevice(d)
  );
  if (!found) return null;
  return {
    id: found.id,
    name: found.name || "Connected Grinder",
    state: found.state || "connected",
  };
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  preTokens: Array<string | number>;
}

function parseSemver(raw?: string | null): ParsedSemver | null {
  const cleaned = String(raw || "")
    .trim()
    .replace(/^v(?=\d)/i, "");
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d+)\.(\d+)(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?/);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = match[3] ? Number(match[3]) : 0;
  const preTokens = match[4]
    ? match[4].split(".").map((tok) => (/^\d+$/.test(tok) ? Number(tok) : tok.toLowerCase()))
    : [];
  return { major, minor, patch, preTokens };
}

/**
 * Standard SemVer comparison (release > pre-release, e.g. 0.9.0 > 0.9.0-beta.2 > 0.8.8).
 * Returns -1, 0, or 1.
 */
export function compareSemver(a?: string | null, b?: string | null): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  const aHasPre = pa.preTokens.length > 0;
  const bHasPre = pb.preTokens.length > 0;
  if (!aHasPre && !bHasPre) return 0;
  if (!aHasPre && bHasPre) return 1;
  if (aHasPre && !bHasPre) return -1;

  const len = Math.max(pa.preTokens.length, pb.preTokens.length);
  for (let i = 0; i < len; i++) {
    const ta = pa.preTokens[i];
    const tb = pb.preTokens[i];
    if (ta === undefined) return -1;
    if (tb === undefined) return 1;
    if (ta === tb) continue;
    if (typeof ta === "number" && typeof tb === "number") {
      return ta > tb ? 1 : -1;
    }
    if (typeof ta === "number") return -1;
    if (typeof tb === "number") return 1;
    return ta > tb ? 1 : -1;
  }
  return 0;
}

/**
 * Decaid >= 0.8.8 handles preferred scale recovery natively via ScaleWatch;
 * Decaid >= 0.9.0-beta.2 supports `connectPreferredScaleEarly=true` on `/devices/scan`.
 */
export function resolveScaleRecoveryPolicy(gatewayVersion?: string | null): ScaleRecoveryPolicy {
  const cleaned = String(gatewayVersion || "").trim();
  if (!cleaned || !parseSemver(cleaned)) {
    return {
      gatewayVersion: cleaned,
      hasNativeScaleRecovery: false,
      hasEarlyScaleReconnect: true,
      mode: "client_assisted",
    };
  }
  const hasNativeScaleRecovery = compareSemver(cleaned, "0.8.8") >= 0;
  const hasEarlyScaleReconnect = compareSemver(cleaned, "0.9.0-beta.2") >= 0;
  return {
    gatewayVersion: cleaned,
    hasNativeScaleRecovery,
    hasEarlyScaleReconnect,
    mode: hasNativeScaleRecovery ? "native_managed" : "client_assisted",
  };
}

export function shouldShowPreShotScaleWarning(params: {
  activeTab: CockpitTabId;
  isLiveConnected: boolean;
  scaleStatus: ScaleConnectionStatus;
  targetYield: number;
}): boolean {
  return (
    params.activeTab === "coffee" &&
    params.isLiveConnected &&
    params.scaleStatus !== "connected" &&
    Number(params.targetYield) > 0
  );
}
