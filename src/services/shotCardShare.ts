import type { PantaBean } from "../types/bean.ts";
import type { ShotRecord } from "../types/shot.ts";
import type { ShotCardOptions } from "./shotCardGenerator.ts";
import type { TelemetryPoint } from "./telemetrySimulator.ts";
import { convertDecaidMeasurementsToTelemetry, parseDecaidShot } from "./legacyMigration.ts";
import {
  encodeGraphVisibilityParam,
  parseChannelSensitivityParam,
  parseGraphVisibilityParam,
  type ChannelSensitivity,
  type GraphSeriesVisibility,
} from "../utils/graphAnalytics.ts";
import { normalizeAppTheme, type AppTheme } from "../utils/themePalette.ts";
import {
  encodePngConfigParam,
  parsePngConfigParam,
  type PngCardConfig,
} from "../types/pngCardConfig.ts";
import type { BaristaCartoonPresetId } from "../types/barista.ts";

export interface BuildShotCardShareUrlParams {
  hostIp?: string | null;
  protocol?: string | null;
  webPort?: string | number | null;
  gatewayPort?: number | null;
  shotId?: string | null;
  fallbackHostname?: string | null;
  visibility?: GraphSeriesVisibility;
  channelSensitivity?: ChannelSensitivity;
  theme?: AppTheme;
  pngConfig?: PngCardConfig;
  baristaName?: string | null;
  baristaAvatarPresetId?: number | null;
  customerName?: string | null;
}

export interface MobileShotCardPayload extends ShotCardOptions {
  shotId: string;
  parsedShot: ShotRecord;
  fileName: string;
  profileSteps?: Array<{ name?: string }>;
  baristaName?: string;
  customerName?: string;
}

export interface CoffeeDetailsSnapshot {
  countryOfOrigin?: string;
  region?: string;
  farm?: string;
  altitude?: string;
  varietal?: string | string[];
  process?: string;
  roastDate?: string;
  scaScore?: number;
  tastingNotes?: string[];
}

export function isLoopbackHost(host?: string | null): boolean {
  if (!host) return true;
  const normalized = host.trim().toLowerCase();
  return (
    !normalized ||
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "0.0.0.0" ||
    normalized === "::1" ||
    normalized === "[::1]"
  );
}

export function normalizeStringList(val: unknown): string[] {
  const parts = Array.isArray(val)
    ? val.map(String)
    : typeof val === "string"
    ? val.split(/[,/·]+/)
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    const clean = raw.trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

export function formatAltitudeRange(altitude: unknown): string | undefined {
  if (Array.isArray(altitude)) {
    const nums = altitude.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length === 0) return undefined;
    if (nums.length === 1 || nums[0] === nums[1]) {
      return `${Math.round(nums[0])}m`;
    }
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    return `${Math.round(min)}–${Math.round(max)}m`;
  }
  if (typeof altitude === "number" && Number.isFinite(altitude) && altitude > 0) {
    return `${Math.round(altitude)}m`;
  }
  if (typeof altitude === "string" && altitude.trim()) {
    const trimmed = altitude.trim();
    return /^\d+(\s*-\s*\d+)?$/.test(trimmed) ? `${trimmed}m` : trimmed;
  }
  return undefined;
}

function scoreDecaidBeanMatch(bean: any): number {
  let score = bean?.archived ? 0 : 100;
  if (Array.isArray(bean?.variety) && bean.variety.length > 0) score += 10;
  if (bean?.processing) score += 5;
  if (bean?.country) score += 5;
  if (bean?.region) score += 2;
  if (bean?.producer) score += 2;
  if (Array.isArray(bean?.altitude) && bean.altitude.length > 0) score += 2;
  if (bean?.notes) score += 2;
  return score;
}

function findMatchingDecaidBean(beans: any[], name?: string, roaster?: string): any | null {
  const targetName = String(name || "").trim().toLowerCase();
  if (!targetName) return null;
  const targetRoaster = String(roaster || "").trim().toLowerCase();

  const byName = beans.filter((b) => String(b?.name || "").trim().toLowerCase() === targetName);
  if (byName.length === 0) return null;

  const exactRoaster = targetRoaster
    ? byName.filter((b) => String(b?.roaster || "").trim().toLowerCase() === targetRoaster)
    : [];
  const pool = exactRoaster.length > 0 ? exactRoaster : byName;
  return [...pool].sort((a, b) => scoreDecaidBeanMatch(b) - scoreDecaidBeanMatch(a))[0] || null;
}

async function resolveDecaidBeanDetails(
  base: string,
  rawShot: any,
  parsed: ShotRecord
): Promise<{
  countryOfOrigin: string;
  region?: string;
  farm?: string;
  altitude?: string;
  varietal?: string[];
  process: string;
  roastDate: string;
  scaScore?: number;
  tastingNotes: string[];
}> {
  const ctx = rawShot?.workflow?.context || {};
  const ctxExtras = ctx.extras || {};
  const coffeeDetails: CoffeeDetailsSnapshot =
    ctxExtras.coffeeDetails && typeof ctxExtras.coffeeDetails === "object"
      ? ctxExtras.coffeeDetails
      : {};

  let matchedBean: any = null;
  let batchRoastDate = "";
  let batchQualityScore: number | undefined;

  // 1. Direct lookup via beanBatchId -> /api/v1/bean-batches/{id} -> /api/v1/beans/{beanId}
  const batchId = typeof ctx.beanBatchId === "string" ? ctx.beanBatchId.trim() : "";
  if (batchId) {
    try {
      const batchRes = await fetch(`${base}/api/v1/bean-batches/${encodeURIComponent(batchId)}`);
      if (batchRes.ok) {
        const batch = await batchRes.json();
        if (batch?.roastDate) {
          batchRoastDate = String(batch.roastDate).slice(0, 10);
        }
        if (typeof batch?.qualityScore === "number" && Number.isFinite(batch.qualityScore) && batch.qualityScore > 0) {
          batchQualityScore = Math.round(batch.qualityScore * 100) / 100;
        }
        if (batch?.beanId) {
          const beanRes = await fetch(`${base}/api/v1/beans/${encodeURIComponent(String(batch.beanId))}`);
          if (beanRes.ok) {
            matchedBean = await beanRes.json();
          }
        }
      }
    } catch {}
  }

  // 2. Direct lookup via workflow.context.extras.beanId -> /api/v1/beans/{id}
  const ctxBeanId = typeof ctxExtras.beanId === "string" ? ctxExtras.beanId.trim() : "";
  if (!matchedBean && ctxBeanId) {
    try {
      const beanRes = await fetch(`${base}/api/v1/beans/${encodeURIComponent(ctxBeanId)}`);
      if (beanRes.ok) {
        matchedBean = await beanRes.json();
      }
    } catch {}
  }

  // 3. Name + Roaster lookup from /api/v1/beans when shot only stores a local PantaRhei UUID
  if (!matchedBean) {
    try {
      const listRes = await fetch(`${base}/api/v1/beans?includeArchived=true`);
      if (listRes.ok) {
        const beans = await listRes.json();
        if (Array.isArray(beans)) {
          matchedBean = findMatchingDecaidBean(
            beans,
            ctx.coffeeName || parsed.beanName,
            ctx.coffeeRoaster || parsed.roaster
          );
        }
      }
    } catch {}
  }

  const varietalList = normalizeStringList(
    coffeeDetails.varietal ?? matchedBean?.variety
  );
  const tastingNotes = normalizeStringList(
    coffeeDetails.tastingNotes ?? matchedBean?.notes
  );

  return {
    countryOfOrigin: String(
      coffeeDetails.countryOfOrigin || matchedBean?.country || parsed.countryOfOrigin || ""
    ).trim(),
    region:
      String(coffeeDetails.region || matchedBean?.region || "").trim() || undefined,
    farm:
      String(coffeeDetails.farm || matchedBean?.producer || "").trim() || undefined,
    altitude:
      formatAltitudeRange(coffeeDetails.altitude ?? matchedBean?.altitude) || undefined,
    varietal: varietalList.length > 0 ? varietalList : undefined,
    process: String(
      coffeeDetails.process || matchedBean?.processing || parsed.process || ""
    ).trim(),
    roastDate: String(
      coffeeDetails.roastDate || batchRoastDate || parsed.roastDate || ""
    ).trim(),
    scaScore:
      typeof coffeeDetails.scaScore === "number" && Number.isFinite(coffeeDetails.scaScore) && coffeeDetails.scaScore > 0
        ? coffeeDetails.scaScore
        : batchQualityScore,
    tastingNotes,
  };
}

/**
 * Builds the LAN share URL encoded in PantaRhei QR codes so scanning opens
 * the lightweight `?view=shot-card` PNG generator instead of the full skin.
 */
export function buildShotCardShareUrl(params: BuildShotCardShareUrlParams): string {
  const host = !isLoopbackHost(params.hostIp)
    ? String(params.hostIp).trim()
    : params.fallbackHostname && params.fallbackHostname.trim()
    ? params.fallbackHostname.trim()
    : "localhost";
  const formattedHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  const rawProto = String(params.protocol || "").trim().toLowerCase();
  const proto = rawProto === "https:" || rawProto === "https" ? "https:" : "http:";
  const port = params.webPort != null && String(params.webPort).trim() !== ""
    ? String(params.webPort).trim()
    : "27828";
  const isDefaultPort = (proto === "http:" && port === "80") || (proto === "https:" && port === "443");

  const url = isDefaultPort
    ? new URL(`${proto}//${formattedHost}/`)
    : new URL(`${proto}//${formattedHost}:${port}/`);
  url.searchParams.set("view", "shot-card");

  if (params.gatewayPort && Number.isFinite(params.gatewayPort) && params.gatewayPort !== 8080) {
    url.searchParams.set("gw", String(Math.round(params.gatewayPort)));
  }

  if (params.shotId && params.shotId.trim()) {
    url.searchParams.set("shotId", params.shotId.trim());
  }

  if (params.visibility) {
    url.searchParams.set("lines", encodeGraphVisibilityParam(params.visibility));
  }

  if (params.channelSensitivity && params.channelSensitivity !== "moderate") {
    url.searchParams.set("sens", params.channelSensitivity);
  }

  const effectiveTheme: AppTheme = params.pngConfig
    ? params.pngConfig.themeMode === "light"
      ? "light"
      : "dark"
    : params.theme === "light"
    ? "light"
    : "dark";

  if (effectiveTheme === "light") {
    url.searchParams.set("theme", "light");
  }

  const safePresetId =
    typeof params.baristaAvatarPresetId === "number" &&
    Number.isInteger(params.baristaAvatarPresetId) &&
    params.baristaAvatarPresetId >= 1 &&
    params.baristaAvatarPresetId <= 20
      ? params.baristaAvatarPresetId
      : undefined;

  if (params.pngConfig) {
    url.searchParams.set("png", encodePngConfigParam(params.pngConfig));
    if (params.pngConfig.customHeaderTitle?.trim()) {
      url.searchParams.set("ht", params.pngConfig.customHeaderTitle.trim().slice(0, 42));
    }
    if (params.pngConfig.customFooterTag?.trim()) {
      url.searchParams.set("ft", params.pngConfig.customFooterTag.trim().slice(0, 48));
    }
    if (params.pngConfig.showBaristaName && params.baristaName?.trim()) {
      url.searchParams.set("bn", params.baristaName.trim().slice(0, 28));
    }
    if (params.pngConfig.showBaristaAvatar !== false && safePresetId) {
      url.searchParams.set("ba", String(safePresetId));
    }
    if (params.pngConfig.showCustomerName && params.customerName?.trim()) {
      url.searchParams.set("cn", params.customerName.trim().slice(0, 28));
    }
  } else {
    if (params.baristaName?.trim()) {
      url.searchParams.set("bn", params.baristaName.trim().slice(0, 28));
    }
    if (safePresetId) {
      url.searchParams.set("ba", String(safePresetId));
    }
    if (params.customerName?.trim()) {
      url.searchParams.set("cn", params.customerName.trim().slice(0, 28));
    }
  }

  return url.toString();
}

export function parseShotCardThemeFromSearch(search: string): AppTheme {
  const params = new URLSearchParams(search || "");
  return normalizeAppTheme(params.get("theme"));
}

export function parseShotCardGraphPrefsFromSearch(search: string): {
  visibility: GraphSeriesVisibility;
  channelSensitivity: ChannelSensitivity;
  theme: AppTheme;
  pngConfig?: PngCardConfig;
  baristaName?: string;
  baristaAvatarPresetId?: BaristaCartoonPresetId;
  customerName?: string;
} {
  const params = new URLSearchParams(search || "");
  const visibility = parseGraphVisibilityParam(params.get("lines"));
  const channelSensitivity = parseChannelSensitivityParam(params.get("sens"));
  const theme = normalizeAppTheme(params.get("theme"));
  const rawPng = params.get("png");
  const headerTitleParam = params.get("ht")?.trim() || undefined;
  const footerTagParam = params.get("ft")?.trim() || undefined;
  const pngConfig = rawPng
    ? parsePngConfigParam(rawPng, {
        visibility,
        channelSensitivity,
        themeMode: theme,
        ...(headerTitleParam ? { customHeaderTitle: headerTitleParam } : {}),
        ...(footerTagParam ? { customFooterTag: footerTagParam } : {}),
      })
    : undefined;
  const baristaName = params.get("bn")?.trim() || undefined;
  const rawBa = Number(params.get("ba"));
  const baristaAvatarPresetId =
    Number.isInteger(rawBa) && rawBa >= 1 && rawBa <= 20
      ? (rawBa as BaristaCartoonPresetId)
      : undefined;
  const customerName = params.get("cn")?.trim() || undefined;
  return {
    visibility: pngConfig?.visibility || visibility,
    channelSensitivity,
    theme,
    ...(pngConfig ? { pngConfig } : {}),
    ...(baristaName ? { baristaName } : {}),
    ...(baristaAvatarPresetId ? { baristaAvatarPresetId } : {}),
    ...(customerName ? { customerName } : {}),
  };
}

/**
 * Resolves the Decaid Gateway REST origin (`http://<hostname>:<gwPort>`) for
 * mobile browsers opening `?view=shot-card` from the tablet's WebUI origin.
 */
export function resolveShotCardGatewayBaseUrl(
  search: string,
  locationHostname: string
): string {
  const params = new URLSearchParams(search || "");
  const gwRaw = params.get("gw");
  const parsedPort = gwRaw ? Number(gwRaw) : 8080;
  const port =
    Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535
      ? parsedPort
      : 8080;
  const host = locationHostname && locationHostname.trim() ? locationHostname.trim() : "localhost";
  const formattedHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  return `http://${formattedHost}:${port}`;
}

export function buildShotCardFilename(coffeeName: string, timestamp: number): string {
  const slug = String(coffeeName || "shot")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32) || "shot";
  const dt = new Date(Number.isFinite(timestamp) ? timestamp : Date.now());
  const pad = (n: number) => String(n).padStart(2, "0");
  const datePart = `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}_${pad(dt.getHours())}${pad(dt.getMinutes())}`;
  return `pantarhei_${slug}_${datePart}.png`;
}

function normalizeEnjoymentRating(rawEnjoyment: unknown): number {
  const n = Number(rawEnjoyment);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n > 10 ? Math.round((n / 10) * 10) / 10 : Math.round(n * 10) / 10;
}

/**
 * Fetches the requested shot (or `/api/v1/shots/latest`, following up with
 * `/api/v1/shots/{id}` when `/shots/latest` omits `measurements`), hydrates real
 * coffee metadata from `/api/v1/beans` & `workflow.context.extras.coffeeDetails`,
 * and computes telemetry-backed infographic metrics for `generateShotCardBlob`.
 */
export async function fetchDecaidShotForCard(
  gatewayBaseUrl: string,
  shotId?: string | null
): Promise<MobileShotCardPayload> {
  const base = gatewayBaseUrl.replace(/\/+$/, "");
  let rawShot: any = null;

  if (shotId && shotId.trim()) {
    const res = await fetch(`${base}/api/v1/shots/${encodeURIComponent(shotId.trim())}`);
    if (res.ok) {
      rawShot = await res.json();
    }
  }

  if (!rawShot) {
    const latestRes = await fetch(`${base}/api/v1/shots/latest`);
    if (!latestRes.ok) {
      throw new Error(`Could not load latest shot from Decaid (${latestRes.status})`);
    }
    const latest = await latestRes.json();
    rawShot = latest;

    if (
      latest?.id &&
      (!Array.isArray(latest.measurements) || latest.measurements.length === 0)
    ) {
      const fullRes = await fetch(`${base}/api/v1/shots/${encodeURIComponent(String(latest.id))}`);
      if (fullRes.ok) {
        rawShot = await fullRes.json();
      }
    }
  }

  const parsed = parseDecaidShot(rawShot);
  if (!parsed) {
    throw new Error("No recorded shot found on Decaid Gateway");
  }

  const resolvedCoffee = await resolveDecaidBeanDetails(base, rawShot, parsed);

  const history: TelemetryPoint[] = Array.isArray(rawShot?.measurements) && rawShot.measurements.length > 0
    ? convertDecaidMeasurementsToTelemetry(
        rawShot.measurements,
        parsed.timestamp,
        rawShot?.workflow?.profile?.steps
      )
    : parsed.telemetry;

  const extractionTime =
    history.length > 0 ? history[history.length - 1].timeSeconds : parsed.durationSeconds;
  const peakPressure =
    history.length > 0
      ? history.reduce((max, pt) => Math.max(max, pt.pressure), 0)
      : parsed.peakPressure;

  const activeFlowPoints = history.filter((pt) => pt.flow > 0.05);
  const flowSource = activeFlowPoints.length > 0 ? activeFlowPoints : history;
  const avgFlow =
    flowSource.length > 0
      ? flowSource.reduce((sum, pt) => sum + pt.flow, 0) / flowSource.length
      : parsed.avgFlow;

  const rawAnnotationsYield = Number(rawShot?.annotations?.actualYield);
  const maxTelemetryWeight = history.reduce((max, pt) => Math.max(max, pt.weight), 0);
  const finalYield =
    Number.isFinite(rawAnnotationsYield) && rawAnnotationsYield > 0
      ? rawAnnotationsYield
      : maxTelemetryWeight > 0
      ? maxTelemetryWeight
      : parsed.actualYield;

  const rawDose =
    Number(rawShot?.annotations?.actualDoseWeight) ||
    Number(rawShot?.workflow?.context?.targetDoseWeight) ||
    parsed.actualDose;
  const dose = Number.isFinite(rawDose) && rawDose > 0 ? rawDose : 18.0;

  const tds = parsed.tds != null && Number.isFinite(parsed.tds) && parsed.tds > 0 ? parsed.tds : 0;
  const eyPercentage =
    parsed.ey != null && Number.isFinite(parsed.ey) && parsed.ey > 0
      ? parsed.ey.toFixed(1)
      : tds > 0 && dose > 0
      ? ((finalYield * tds) / dose).toFixed(1)
      : "—";

  const rating = normalizeEnjoymentRating(rawShot?.annotations?.enjoyment);

  const rawAnnotationTags = normalizeStringList(rawShot?.annotations?.extras?.tags);
  const filteredTags = (
    rawAnnotationTags.length > 0 ? rawAnnotationTags : resolvedCoffee.tastingNotes
  ).slice(0, 6);

  const bean: PantaBean = {
    id: parsed.beanId,
    name: parsed.beanName,
    roaster: parsed.roaster === "Unknown Roaster" ? "" : parsed.roaster,
    countryOfOrigin: resolvedCoffee.countryOfOrigin,
    region: resolvedCoffee.region,
    farm: resolvedCoffee.farm,
    altitude: resolvedCoffee.altitude,
    varietal: resolvedCoffee.varietal,
    process: resolvedCoffee.process,
    roastDate: resolvedCoffee.roastDate,
    scaScore: resolvedCoffee.scaScore,
    totalGrams: 0,
    remainingGrams: 0,
    isFrozen: false,
    tastingNotes: resolvedCoffee.tastingNotes,
    recommendedRestDays: 0,
    targetDose: dose,
    targetYield: parsed.targetYield,
    targetGrind: parsed.grindSetting,
    createdAt: new Date(parsed.timestamp).toISOString(),
    updatedAt: new Date(parsed.timestamp).toISOString(),
  };

  const grinderParts = [
    parsed.equipment?.grinder,
    parsed.equipment?.burrs,
    parsed.grindSetting ? `@ ${parsed.grindSetting}` : "",
  ].filter(Boolean);

  const extrasObj = rawShot?.workflow?.context?.extras;
  const baristaName =
    typeof extrasObj?.baristaName === "string" && extrasObj.baristaName.trim()
      ? extrasObj.baristaName.trim()
      : undefined;
  const customerName =
    typeof extrasObj?.customerName === "string" && extrasObj.customerName.trim()
      ? extrasObj.customerName.trim()
      : undefined;

  return {
    shotId: String(rawShot?.id || parsed.id),
    parsedShot: {
      ...parsed,
      countryOfOrigin: resolvedCoffee.countryOfOrigin || parsed.countryOfOrigin,
      process: resolvedCoffee.process || parsed.process,
      roastDate: resolvedCoffee.roastDate || parsed.roastDate,
      actualDose: dose,
      actualYield: finalYield,
      durationSeconds: extractionTime,
      peakPressure,
      avgFlow,
      rating,
      tags: filteredTags,
      telemetry: history,
    },
    bean,
    history,
    dose,
    finalYield,
    extractionTime,
    peakPressure,
    avgFlow,
    tds,
    eyPercentage,
    rating,
    tags: filteredTags,
    profileTitle: parsed.profileTitle,
    profileSteps: Array.isArray(rawShot?.workflow?.profile?.steps)
      ? rawShot.workflow.profile.steps
      : undefined,
    shotTimestamp: parsed.timestamp,
    grinderSummary: grinderParts.join(" · ") || undefined,
    fileName: buildShotCardFilename(bean.name, parsed.timestamp),
    ...(baristaName ? { baristaName } : {}),
    ...(customerName ? { customerName } : {}),
  };
}
