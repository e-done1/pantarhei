/**
 * PantaRhei Describe Your Espresso (DYE2) Bridge
 *
 * Implements Decaid's official REST & DYE2 KV integration contracts:
 * - Pre-shot metadata & equipment written via PUT /api/v1/workflow
 * - Post-shot annotations & edits written via PUT /api/v1/shots/{id}
 *   using Decaid's ShotAnnotations schema (enjoyment on strict 0..10 scale)
 * - Read-only consumption of DYE2's KV store (/api/v1/store/dye2.reaplugin/*)
 *   honoring DYE2's single-writer rule (docs/KV_CONTRACT.md)
 */

import type { ShotRecord } from "../types/shot.ts";
import type { PantaBean } from "../types/bean.ts";
import type { ActiveEquipmentSelection } from "../types/equipment.ts";
import type { CoffeeDetailsSnapshot } from "./shotCardShare.ts";
import { createTimeoutSignal } from "../utils/timeoutSignal.ts";

export const DYE2_PLUGIN_ID = "dye2.reaplugin";
export const DYE2_DASHBOARD_PATH = `/api/v1/plugins/${DYE2_PLUGIN_ID}/dashboard`;

export type DYE2StoreKey = "autoFavourites" | "recipes" | "baskets" | "equipment";

export interface ShotAnnotationsPatch {
  actualDoseWeight?: number | null;
  actualYield?: number | null;
  drinkTds?: number | null;
  drinkEy?: number | null;
  enjoyment?: number | null;
  espressoNotes?: string | null;
  extras?: Record<string, unknown> | null;
}

export interface DecaidShotUpdatePayload {
  annotations: ShotAnnotationsPatch;
  workflow?: {
    context?: {
      targetDoseWeight?: number;
      targetYield?: number;
      coffeeName?: string;
      coffeeRoaster?: string;
      beanBatchId?: string;
      grinderModel?: string;
      grinderBurrs?: string;
      grinderSetting?: string;
      extras?: Record<string, unknown>;
    };
  };
}

export interface DYEPluginConfig {
  autoSyncActiveShots: boolean;
  syncHistoryOnStartup: boolean;
  includeTelemetrySamples: boolean;
  flavorWheelVersion: "SCA" | "CounterCulture" | "Custom";
}

export const DEFAULT_DYE_CONFIG: DYEPluginConfig = {
  autoSyncActiveShots: true,
  syncHistoryOnStartup: false,
  includeTelemetrySamples: true,
  flavorWheelVersion: "SCA",
};

import { scheduleSettingsBundleSync } from "./settingsPersistence.ts";

export const DYE_SETTINGS_STORAGE_KEY = "pantarhei_dye_plugin_settings";

export function loadDYESettings(): DYEPluginConfig {
  if (typeof window === "undefined") return DEFAULT_DYE_CONFIG;
  try {
    const raw = localStorage.getItem(DYE_SETTINGS_STORAGE_KEY);
    if (raw) return { ...DEFAULT_DYE_CONFIG, ...JSON.parse(raw) };
  } catch {}
  return DEFAULT_DYE_CONFIG;
}

export function saveDYESettings(cfg: DYEPluginConfig): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DYE_SETTINGS_STORAGE_KEY, JSON.stringify(cfg));
    scheduleSettingsBundleSync();
  } catch {}
}

/**
 * Enforces Decaid's strict 0-10 enjoyment scale (rest_v1.yml rejects >10 with HTTP 400).
 * Automatically converts legacy 0-100 scores when > 10.
 */
export function normalizeEnjoymentScore(rating: number | undefined): number | undefined {
  if (rating === undefined || rating === null || !Number.isFinite(rating)) return undefined;
  const scaled = rating > 10 ? rating / 10 : rating;
  const clamped = Math.max(0, Math.min(10, scaled));
  return Math.round(clamped * 10) / 10;
}

function slugEquipmentId(name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `eqp-${clean || "item"}`;
}

/**
 * Builds DYE2-compliant parallel equipmentIds / equipmentNames arrays + basket metadata.
 */
export function buildEquipmentExtras(equipment?: ActiveEquipmentSelection, basketOverride?: string): {
  equipmentIds: string[];
  equipmentNames: string[];
  basketName?: string;
} {
  const names: string[] = [];
  if (equipment?.scale) names.push(equipment.scale);
  if (equipment?.tampers) names.push(...equipment.tampers);
  if (equipment?.distributors) names.push(...equipment.distributors);
  if (equipment?.wdt) names.push(...equipment.wdt);
  if (equipment?.rdt) names.push(...equipment.rdt);

  const uniqueNames = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  const equipmentIds = uniqueNames.map(slugEquipmentId);
  const basketName = equipment?.basket || basketOverride || undefined;

  return {
    equipmentIds,
    equipmentNames: uniqueNames,
    ...(basketName ? { basketName } : {}),
  };
}

export function extractCoffeeDetails(
  bean?: PantaBean | null
): CoffeeDetailsSnapshot | undefined {
  if (!bean) return undefined;
  const details: CoffeeDetailsSnapshot = {};
  if (bean.countryOfOrigin?.trim()) details.countryOfOrigin = bean.countryOfOrigin.trim();
  if (bean.region?.trim()) details.region = bean.region.trim();
  if (bean.farm?.trim()) details.farm = bean.farm.trim();
  if (bean.altitude?.trim()) details.altitude = bean.altitude.trim();
  if (Array.isArray(bean.varietal) ? bean.varietal.length > 0 : Boolean(bean.varietal?.trim())) {
    details.varietal = Array.isArray(bean.varietal)
      ? bean.varietal.map((v) => String(v).trim()).filter(Boolean)
      : bean.varietal?.trim();
  }
  if (bean.process?.trim()) details.process = bean.process.trim();
  if (bean.roastDate?.trim()) details.roastDate = bean.roastDate.trim();
  if (typeof bean.scaScore === "number" && Number.isFinite(bean.scaScore) && bean.scaScore > 0) {
    details.scaScore = bean.scaScore;
  }
  if (Array.isArray(bean.tastingNotes) && bean.tastingNotes.length > 0) {
    details.tastingNotes = bean.tastingNotes.map((t) => String(t).trim()).filter(Boolean);
  }
  return Object.keys(details).length > 0 ? details : undefined;
}

/**
 * Builds pre-shot WorkflowContext metadata aligned with Decaid & DYE2.
 */
export function buildDYE2WorkflowContext(params: {
  dose?: number;
  targetYield?: number;
  coffeeName?: string;
  coffeeRoaster?: string;
  beanBatchId?: string;
  beanId?: string;
  coffeeDetails?: CoffeeDetailsSnapshot;
  grinderId?: string;
  grinderModel?: string;
  grinderBurrs?: string;
  grinderSetting?: string;
  basketId?: string;
  basketName?: string;
  equipment?: ActiveEquipmentSelection;
  baristaId?: string;
  baristaName?: string;
  customerId?: string;
  customerName?: string;
  drinkStyle?: string;
}): Record<string, unknown> {
  const extras: Record<string, unknown> = {};
  if (params.beanId) extras.beanId = params.beanId;
  if (params.coffeeDetails && Object.keys(params.coffeeDetails).length > 0) {
    extras.coffeeDetails = params.coffeeDetails;
  }
  if (params.basketId) extras.basketId = params.basketId;
  if (params.basketName || params.equipment?.basket) {
    extras.basketName = params.basketName || params.equipment?.basket;
  }
  const eq = buildEquipmentExtras(params.equipment, params.basketName);
  if (eq.equipmentNames.length > 0) {
    extras.equipmentIds = eq.equipmentIds;
    extras.equipmentNames = eq.equipmentNames;
  }
  if (params.baristaId) extras.baristaId = params.baristaId;
  if (params.baristaName?.trim()) extras.baristaName = params.baristaName.trim();
  if (params.customerId) extras.customerId = params.customerId;
  if (params.customerName?.trim()) extras.customerName = params.customerName.trim();
  if (params.drinkStyle?.trim()) extras.drinkStyle = params.drinkStyle.trim();

  return {
    ...(params.targetYield != null && Number.isFinite(params.targetYield)
      ? { targetYield: params.targetYield }
      : {}),
    ...(params.dose != null && Number.isFinite(params.dose)
      ? { targetDoseWeight: params.dose }
      : {}),
    ...(params.coffeeName ? { coffeeName: params.coffeeName } : {}),
    ...(params.coffeeRoaster ? { coffeeRoaster: params.coffeeRoaster } : {}),
    ...(params.beanBatchId ? { beanBatchId: params.beanBatchId } : {}),
    ...(params.grinderId ? { grinderId: params.grinderId } : {}),
    ...(params.grinderModel || params.equipment?.grinder
      ? { grinderModel: params.grinderModel || params.equipment?.grinder }
      : {}),
    ...(params.grinderBurrs || params.equipment?.burrs
      ? { grinderBurrs: params.grinderBurrs || params.equipment?.burrs }
      : {}),
    ...(params.grinderSetting ? { grinderSetting: params.grinderSetting } : {}),
    ...(Object.keys(extras).length > 0 ? { extras } : {}),
  };
}

/**
 * Formats a PantaRhei ShotRecord into Decaid's canonical PUT /api/v1/shots/{id} patch
 * compatible with DYE2 (ShotAnnotations 0-10 enjoyment, empty string cleared notes,
 * and parallel equipmentIds/equipmentNames).
 */
export function buildDecaidShotPatch(shot: ShotRecord): DecaidShotUpdatePayload {
  const eqExtras = buildEquipmentExtras(shot.equipment, shot.basket);
  const enjoyment = normalizeEnjoymentScore(shot.rating);

  const extras: Record<string, unknown> = {
    ...(shot.extras && typeof shot.extras === "object" && !Array.isArray(shot.extras)
      ? shot.extras
      : {}),
    equipmentIds: eqExtras.equipmentIds,
    equipmentNames: eqExtras.equipmentNames,
    tags: Array.isArray(shot.tags) ? shot.tags : [],
    ...(eqExtras.basketName ? { basketName: eqExtras.basketName } : {}),
    ...(shot.equipment ? { equipment: shot.equipment } : {}),
  };

  return {
    annotations: {
      actualDoseWeight: shot.actualDose,
      actualYield: shot.actualYield,
      ...(shot.tds !== undefined ? { drinkTds: shot.tds } : {}),
      ...(shot.ey !== undefined ? { drinkEy: shot.ey } : {}),
      ...(enjoyment !== undefined ? { enjoyment } : {}),
      // Explicitly send "" rather than null/omitted so cleared notes do not fall back to pre-shot context note
      espressoNotes: shot.baristaNotes ?? "",
      extras,
    },
    workflow: {
      context: {
        targetDoseWeight: shot.targetDose,
        targetYield: shot.targetYield,
        coffeeName: shot.beanName,
        coffeeRoaster: shot.roaster,
        ...(shot.beanBatchId ? { beanBatchId: shot.beanBatchId } : {}),
        ...(shot.equipment?.grinder ? { grinderModel: shot.equipment.grinder } : {}),
        ...(shot.equipment?.burrs ? { grinderBurrs: shot.equipment.burrs } : {}),
        ...(shot.grindSetting ? { grinderSetting: shot.grindSetting } : {}),
      },
    },
  };
}

/**
 * Canonical formatter alias exported for tests and callers.
 */
export function formatShotForDYE(shot: ShotRecord, _includeSamples = true): DecaidShotUpdatePayload {
  return buildDecaidShotPatch(shot);
}

/**
 * Reads a DYE2 KV store collection strictly read-only (`GET /api/v1/store/dye2.reaplugin/{key}`).
 * Never writes back, honoring DYE2's single-writer rule in docs/KV_CONTRACT.md.
 * Coerces HTTP 200 `null` or non-array responses to `[]`.
 */
export async function readDYE2Store<T = Record<string, unknown>>(
  baseUrl: string,
  key: DYE2StoreKey
): Promise<T[]> {
  try {
    const res = await fetch(`${baseUrl}/api/v1/store/${DYE2_PLUGIN_ID}/${encodeURIComponent(key)}`, {
      method: "GET",
      signal: createTimeoutSignal(3000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? (data as T[]) : [];
  } catch {
    return [];
  }
}

/**
 * Updates a Decaid-persisted shot record via PUT /api/v1/shots/{id},
 * which emits Decaid's native events.shots update that DYE2 listens to.
 */
export async function syncShotToDYE(
  baseUrl: string,
  shot: ShotRecord,
  includeSamples = false
): Promise<boolean> {
  if (!shot.id) return false;
  const payload = formatShotForDYE(shot, includeSamples);

  try {
    const res = await fetch(`${baseUrl}/api/v1/shots/${encodeURIComponent(shot.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: createTimeoutSignal(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Synchronizes historical shot edits to Decaid/DYE2 via PUT /api/v1/shots/{id}
 */
export async function syncHistoryToDYE(
  baseUrl: string,
  shots: ShotRecord[],
  onProgress?: (synced: number, total: number) => void
): Promise<{ synced: number; failed: number }> {
  let synced = 0;
  let failed = 0;
  const total = shots.length;

  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    const success = await syncShotToDYE(baseUrl, s, false);
    if (success) {
      synced++;
    } else {
      failed++;
    }
    if (onProgress) {
      onProgress(i + 1, total);
    }
  }

  return { synced, failed };
}
