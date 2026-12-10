import type { PantaBean } from "../types/bean.ts";
import type { ShotRecord } from "../types/shot.ts";
import type { ShotCardOptions } from "./shotCardGenerator.ts";
import type { TelemetryPoint } from "./telemetrySimulator.ts";
import { convertDecaidMeasurementsToTelemetry, parseDecaidShot } from "./legacyMigration.ts";

export interface BuildShotCardShareUrlParams {
  hostIp?: string | null;
  webPort?: string | number | null;
  gatewayPort?: number | null;
  shotId?: string | null;
  fallbackHostname?: string | null;
}

export interface MobileShotCardPayload extends ShotCardOptions {
  shotId: string;
  parsedShot: ShotRecord;
  fileName: string;
}

function isLoopbackHost(host?: string | null): boolean {
  if (!host) return true;
  const normalized = host.trim().toLowerCase();
  return !normalized || normalized === "localhost" || normalized === "127.0.0.1" || normalized === "0.0.0.0";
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
  const port = params.webPort != null && String(params.webPort).trim() !== ""
    ? String(params.webPort).trim()
    : "27828";

  const url = new URL(`http://${host}:${port}/`);
  url.searchParams.set("view", "shot-card");

  if (params.gatewayPort && Number.isFinite(params.gatewayPort) && params.gatewayPort !== 8080) {
    url.searchParams.set("gw", String(Math.round(params.gatewayPort)));
  }

  if (params.shotId && params.shotId.trim()) {
    url.searchParams.set("shotId", params.shotId.trim());
  }

  return url.toString();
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
  return `http://${host}:${port}`;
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
 * `/api/v1/shots/{id}` when `/shots/latest` omits `measurements`) and computes
 * telemetry-backed infographic metrics for `generateShotCardBlob`.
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

  const history: TelemetryPoint[] = Array.isArray(rawShot?.measurements) && rawShot.measurements.length > 0
    ? convertDecaidMeasurementsToTelemetry(rawShot.measurements, parsed.timestamp)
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

  const filteredTags = (parsed.tags || [])
    .filter((t) => t && t !== "Imported from Decaid")
    .slice(0, 6);

  const bean: PantaBean = {
    id: parsed.beanId,
    name: parsed.beanName,
    roaster: parsed.roaster,
    countryOfOrigin: parsed.countryOfOrigin || "Single Origin",
    process: parsed.process || "Espresso",
    roastDate: parsed.roastDate || "",
    totalGrams: 0,
    remainingGrams: 0,
    isFrozen: false,
    tastingNotes: filteredTags,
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

  return {
    shotId: String(rawShot?.id || parsed.id),
    parsedShot: {
      ...parsed,
      actualDose: dose,
      actualYield: finalYield,
      durationSeconds: extractionTime,
      peakPressure,
      avgFlow,
      rating,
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
    shotTimestamp: parsed.timestamp,
    grinderSummary: grinderParts.join(" · ") || undefined,
    fileName: buildShotCardFilename(bean.name, parsed.timestamp),
  };
}
