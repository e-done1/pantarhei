/**
 * PantaRhei Backup Manager Service
 *
 * Handles creation, downloading, auto-backups, network peer transfers,
 * and executing imports with intelligent deduplication.
 */

import { APP_VERSION } from "../utils/appVersion.ts";
import type {
  BackupType,
  PantaRheiSettingsPayload,
  PantaRheiBackupEnvelope,
  ImportStrategy,
  ImportExecutionResult,
} from "../types/backup.ts";
import {
  isCompactBackupEnvelope,
  mergeProfiles,
  mergeBeans,
  mergeShots,
  sanitizeBackupSettings,
} from "../types/backup.ts";
import type { EquipmentInventory, ActiveEquipmentSelection } from "../types/equipment.ts";
import type { MachineMaintenanceConfig } from "../types/maintenance.ts";
import type { AppTheme } from "../utils/themePalette.ts";
import type { PngCardConfig } from "../types/pngCardConfig.ts";
import type { DrinkCombo, DrinkWorkflow, SteamTimerPreset } from "../types/drinkWorkflow.ts";
import type { SoundPreferences } from "./soundEngine.ts";
import type { PinnedReferenceRegistry, ReferenceAlertConfig } from "../utils/referenceEnvelope.ts";
import type { BarDisplayPrefs } from "../utils/barAudioAndDisplay.ts";
import type { StopPredictionStore } from "../utils/stopPrediction.ts";
import type { BaristaAccount, BaristaStartupPolicy } from "../types/barista.ts";
import type { CafeHeaderConfig } from "../types/header.ts";
import type { ScreensaverConfig } from "../types/screensaver.ts";
import type {
  CoffeeTabConfig,
  SteamTabConfig,
  WaterTabConfig,
  MaintenanceTabConfig,
} from "../types/cockpitTabs.ts";
import type { ProfileItem } from "../types/profile.ts";
import type { PantaBean } from "../types/bean.ts";
import type { ShotRecord } from "../types/shot.ts";
import { saveShotHistoryToStorage } from "../types/shot.ts";
import { scrubBaristasForBackup } from "../types/barista.ts";
import { anonymizeCustomerForBackup, type CustomerProfile } from "../types/customer.ts";
import { createTimeoutSignal } from "../utils/timeoutSignal.ts";
import type { PersistedSettingsBundle } from "./settingsPersistence.ts";
import type { SimplicityPresetSlots } from "../types/presets.ts";
import type { GrindMemoryEntry } from "./grindersService.ts";
import { decaidStore } from "./decaidStore.ts";

export const AUTO_BACKUPS_STORAGE_KEY = "pantarhei_auto_backups_list";
const MAX_AUTO_BACKUPS = 5;

export interface AutoBackupEntry {
  id: string;
  createdAt: string;
  type: BackupType;
  itemCounts: {
    profiles: number;
    beans: number;
    shots: number;
  };
  envelope: PantaRheiBackupEnvelope;
}

export function assembleBackupSettingsPayload(params: {
  theme?: AppTheme;
  pngCardConfig?: PngCardConfig;
  headerConfig: CafeHeaderConfig;
  clockPaletteId: string;
  fluidEnabled: boolean;
  screensaverConfig: ScreensaverConfig;
  cockpitConfigs: {
    coffee: CoffeeTabConfig;
    steam: SteamTabConfig;
    water: WaterTabConfig;
    maintenance: MaintenanceTabConfig;
  };
  scaleConfig?: {
    autoTareShot: boolean;
    autoTareCup: boolean;
  };
  deviceConfig: {
    host: string;
    port: number;
    dontShowStartupModal: boolean;
  };
  equipmentInventory?: EquipmentInventory;
  activeEquipment?: ActiveEquipmentSelection;
  machineMaintenanceConfig?: MachineMaintenanceConfig;
  baristaStartupPolicy?: BaristaStartupPolicy;
  drinkWorkflows?: DrinkWorkflow[];
  steamTimerPresets?: SteamTimerPreset[];
  drinkCombos?: DrinkCombo[];
  soundPrefs?: SoundPreferences;
  refAlertConfig?: ReferenceAlertConfig;
  pinnedRefRegistry?: PinnedReferenceRegistry;
  barDisplayPrefs?: BarDisplayPrefs;
  stopPredictionStore?: StopPredictionStore;
  simplicityMode?: boolean;
  simplicityPresets?: SimplicityPresetSlots;
  grindMemory?: GrindMemoryEntry[];
  settingsBundle?: PersistedSettingsBundle;
  baristas?: BaristaAccount[];
  customers?: CustomerProfile[];
  anonymizeCustomerPhones?: boolean;
  visualizerConfig?: Record<string, any>;
  dyeConfig?: Record<string, any>;
}): PantaRheiSettingsPayload {
  const safeCustomers = params.customers
    ? params.anonymizeCustomerPhones
      ? params.customers.map(anonymizeCustomerForBackup)
      : params.customers
    : undefined;
  return sanitizeBackupSettings({
    theme: params.theme,
    pngCardConfig: params.pngCardConfig,
    headerConfig: params.headerConfig,
    clockPaletteId: params.clockPaletteId,
    fluidEnabled: params.fluidEnabled,
    screensaverConfig: params.screensaverConfig,
    cockpitConfigs: params.cockpitConfigs,
    scaleConfig: params.scaleConfig || { autoTareShot: true, autoTareCup: false },
    deviceConfig: params.deviceConfig,
    equipmentInventory: params.equipmentInventory,
    activeEquipment: params.activeEquipment,
    machineMaintenanceConfig: params.machineMaintenanceConfig,
    ...(params.baristaStartupPolicy ? { baristaStartupPolicy: params.baristaStartupPolicy } : {}),
    ...(params.drinkWorkflows ? { drinkWorkflows: params.drinkWorkflows } : {}),
    ...(params.steamTimerPresets ? { steamTimerPresets: params.steamTimerPresets } : {}),
    ...(params.drinkCombos ? { drinkCombos: params.drinkCombos } : {}),
    ...(params.soundPrefs ? { soundPrefs: params.soundPrefs } : {}),
    ...(params.refAlertConfig ? { refAlertConfig: params.refAlertConfig } : {}),
    ...(params.pinnedRefRegistry ? { pinnedRefRegistry: params.pinnedRefRegistry } : {}),
    ...(params.barDisplayPrefs ? { barDisplayPrefs: params.barDisplayPrefs } : {}),
    ...(params.stopPredictionStore ? { stopPredictionStore: params.stopPredictionStore } : {}),
    ...(typeof params.simplicityMode === "boolean" ? { simplicityMode: params.simplicityMode } : {}),
    ...(params.simplicityPresets ? { simplicityPresets: params.simplicityPresets } : {}),
    ...(params.grindMemory ? { grindMemory: params.grindMemory } : {}),
    ...(params.settingsBundle ? { settingsBundle: params.settingsBundle } : {}),
    ...(params.baristas ? { baristas: scrubBaristasForBackup(params.baristas) } : {}),
    ...(safeCustomers ? { customers: safeCustomers } : {}),
    pluginSettings: {
      ...(params.visualizerConfig
        ? { visualizer: { ...params.visualizerConfig, userToken: "" } }
        : {}),
      ...(params.dyeConfig ? { dye2: params.dyeConfig } : {}),
    },
  });
}

/**
 * Creates a structured settings-only or full backup envelope
 */
export function buildBackupEnvelope(params: {
  type: BackupType;
  settings: PantaRheiSettingsPayload;
  profiles?: ProfileItem[];
  beans?: PantaBean[];
  shots?: ShotRecord[];
  baristas?: BaristaAccount[];
  customers?: CustomerProfile[];
  anonymizeCustomerPhones?: boolean;
  sourceMachine?: {
    model?: string;
    serialNumber?: string;
    firmwareVersion?: string;
  };
}): PantaRheiBackupEnvelope {
  const now = new Date();
  const timestampSlug = now.toISOString().replace(/[:.]/g, "-");

  const envelope: PantaRheiBackupEnvelope = {
    format: "pantarhei_backup",
    version: 1,
    id: `backup-${timestampSlug}`,
    type: params.type,
    createdAt: now.toISOString(),
    appVersion: APP_VERSION,
    sourceMachine: params.sourceMachine,
    settings: sanitizeBackupSettings(params.settings),
  };

  if (params.type === "full") {
    const safeCustomers = params.customers
      ? params.anonymizeCustomerPhones
        ? params.customers.map(anonymizeCustomerForBackup)
        : params.customers
      : undefined;

    envelope.data = {
      profiles: params.profiles || [],
      beans: params.beans || [],
      shots: params.shots || [],
      ...(params.baristas ? { baristas: scrubBaristasForBackup(params.baristas) } : {}),
      ...(safeCustomers ? { customers: safeCustomers } : {}),
    };
  }

  return envelope;
}

/**
 * Generates and triggers browser download of backup file
 */
export function downloadBackupFile(envelope: PantaRheiBackupEnvelope): void {
  const dateStr = envelope.createdAt.slice(0, 10);
  const filename = `pantarhei_${envelope.type}_backup_${dateStr}_${envelope.id.slice(-6)}.json`;
  const json = JSON.stringify(envelope, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Pushes backup payload to another DE1 tablet or Decaid device on the local network
 */
export async function pushBackupToNetworkDevice(
  targetHost: string,
  targetPort: number,
  envelope: PantaRheiBackupEnvelope
): Promise<{ success: boolean; message: string }> {
  const endpoint = `http://${targetHost}:${targetPort}/api/v1/store/pantarhei/network_backup_inbox`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(envelope),
      signal: createTimeoutSignal(6000),
    });

    if (res.ok) {
      return {
        success: true,
        message: `Successfully transferred backup to ${targetHost}:${targetPort}`,
      };
    } else {
      return {
        success: false,
        message: `Device replied with HTTP status ${res.status}: ${res.statusText}`,
      };
    }
  } catch (err: any) {
    return {
      success: false,
      message: `Failed to reach target device at ${targetHost}:${targetPort}. Verify IP and ensure Decaid is active on target.`,
    };
  }
}

/**
 * Saves rolling auto-backup in local storage
 */
export function saveAutoBackup(envelope: PantaRheiBackupEnvelope): void {
  if (typeof window === "undefined") return;

  try {
    const existing = getAutoBackups();
    // Strip heavy shot telemetry curves so rolling auto-backups fit cleanly inside localStorage quota
    const compactEnvelope: PantaRheiBackupEnvelope = {
      ...envelope,
      compactTelemetry: true,
      settings: sanitizeBackupSettings(envelope.settings),
      ...(envelope.data
        ? {
            data: {
              ...envelope.data,
              shots: Array.isArray(envelope.data.shots)
                ? envelope.data.shots.map((s) => ({ ...s, telemetry: [] }))
                : [],
            },
          }
        : {}),
    };
    const entry: AutoBackupEntry = {
      id: compactEnvelope.id,
      createdAt: compactEnvelope.createdAt,
      type: compactEnvelope.type,
      itemCounts: {
        profiles: compactEnvelope.data?.profiles?.length || 0,
        beans: compactEnvelope.data?.beans?.length || 0,
        shots: compactEnvelope.data?.shots?.length || 0,
      },
      envelope: compactEnvelope,
    };

    const updated = [entry, ...existing.filter((e) => e.id !== entry.id)].slice(0, MAX_AUTO_BACKUPS);
    const tryPersist = (list: AutoBackupEntry[]): boolean => {
      try {
        localStorage.setItem(AUTO_BACKUPS_STORAGE_KEY, JSON.stringify(list));
        return true;
      } catch {
        return false;
      }
    };
    if (!tryPersist(updated)) {
      for (const maxKeep of [3, 1]) {
        if (updated.length >= maxKeep && tryPersist(updated.slice(0, maxKeep))) return;
      }
      console.warn("[PantaRhei] Auto-backup skipped: storage quota exceeded even after pruning.");
    }
  } catch (err) {
    console.warn("[PantaRhei] Auto-backup failed:", err);
  }
}

/**
 * Retrieves rolling auto-backups
 */
export function getAutoBackups(): AutoBackupEntry[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = localStorage.getItem(AUTO_BACKUPS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}

  return [];
}

const toBackupEpochMs = (ts: unknown): number => {
  if (typeof ts === "number" && Number.isFinite(ts)) return ts;
  if (typeof ts === "string" && ts.trim()) {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

export function mergeBaristasList(
  cur: BaristaAccount[] = [],
  inc: BaristaAccount[] = [],
  strategy: ImportStrategy = "merge_deduplicate"
): BaristaAccount[] {
  if (strategy === "replace_all") {
    const curById = new Map(cur.map((b) => [b.id, b]));
    return inc.map((b) => {
      const prev = curById.get(b.id);
      return {
        ...b,
        ...(!b.pinHash && prev?.pinHash ? { pinHash: prev.pinHash } : {}),
      };
    });
  }
  const map = new Map<string, BaristaAccount>();
  for (const item of cur) if (item?.id) map.set(item.id, item);
  for (const item of inc) {
    if (!item?.id) continue;
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      const preferInc = toBackupEpochMs(item.updatedAt) >= toBackupEpochMs(existing.updatedAt);
      const primary = preferInc ? item : existing;
      const secondary = preferInc ? existing : item;
      map.set(item.id, {
        ...primary,
        ...(!primary.pinHash && secondary.pinHash ? { pinHash: secondary.pinHash } : {}),
        ...(!primary.personId && secondary.personId ? { personId: secondary.personId } : {}),
        ...(!primary.qrToken && secondary.qrToken ? { qrToken: secondary.qrToken } : {}),
        avatar: primary.avatar || secondary.avatar,
      });
    }
  }
  return Array.from(map.values());
}

export function mergeCustomersList(
  cur: CustomerProfile[] = [],
  inc: CustomerProfile[] = [],
  strategy: ImportStrategy = "merge_deduplicate"
): CustomerProfile[] {
  if (strategy === "replace_all") {
    const curById = new Map(cur.map((c) => [c.id, c]));
    return inc.map((c) => {
      const prev = curById.get(c.id);
      if (!prev) return c;
      return {
        ...c,
        phone: c.phone || prev.phone,
        phoneDigits: c.phoneDigits || prev.phoneDigits,
      };
    });
  }
  const map = new Map<string, CustomerProfile>();
  for (const item of cur) if (item?.id) map.set(item.id, item);
  for (const item of inc) {
    if (!item?.id) continue;
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      const preferInc = toBackupEpochMs(item.updatedAt) >= toBackupEpochMs(existing.updatedAt);
      const primary = preferInc ? item : existing;
      const secondary = preferInc ? existing : item;
      const firstCandidates = [existing.firstDrinkAt, item.firstDrinkAt].filter(
        (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
      );
      const lastCandidates = [existing.lastServedAt, item.lastServedAt].filter(
        (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
      );
      const orderA = existing.lastOrderSummary;
      const orderB = item.lastOrderSummary;
      const latestOrder =
        orderA && orderB
          ? (orderB.timestamp || 0) >= (orderA.timestamp || 0)
            ? orderB
            : orderA
          : orderB || orderA;

      map.set(item.id, {
        ...primary,
        phone: primary.phone || secondary.phone,
        phoneDigits: primary.phoneDigits || secondary.phoneDigits,
        ...(!primary.personId && secondary.personId ? { personId: secondary.personId } : {}),
        ...(!primary.qrToken && secondary.qrToken ? { qrToken: secondary.qrToken } : {}),
        totalDrinksServed: Math.max(
          existing.totalDrinksServed || 0,
          item.totalDrinksServed || 0
        ),
        ...(firstCandidates.length > 0 ? { firstDrinkAt: Math.min(...firstCandidates) } : {}),
        ...(lastCandidates.length > 0 ? { lastServedAt: Math.max(...lastCandidates) } : {}),
        ...(latestOrder ? { lastOrderSummary: latestOrder } : {}),
        favoriteShotIds: Array.from(
          new Set([...(existing.favoriteShotIds || []), ...(item.favoriteShotIds || [])])
        ),
        preferredBeanIds: Array.from(
          new Set([...(existing.preferredBeanIds || []), ...(item.preferredBeanIds || [])])
        ),
        preferredProfileIds: Array.from(
          new Set([...(existing.preferredProfileIds || []), ...(item.preferredProfileIds || [])])
        ),
        preferredTerroirTags: Array.from(
          new Set([...(existing.preferredTerroirTags || []), ...(item.preferredTerroirTags || [])])
        ),
        companionDeviceIds: Array.from(
          new Set([...(existing.companionDeviceIds || []), ...(item.companionDeviceIds || [])])
        ),
      });
    }
  }
  return Array.from(map.values());
}

/**
 * Executes the backup restore/import with specified strategy
 */
export function executeBackupImport(
  envelope: PantaRheiBackupEnvelope,
  current: {
    profiles: ProfileItem[];
    beans: PantaBean[];
    shots: ShotRecord[];
    baristas?: BaristaAccount[];
    customers?: CustomerProfile[];
  },
  strategy: ImportStrategy
): ImportExecutionResult {
  if (envelope.format !== "pantarhei_backup") {
    return {
      success: false,
      message: "Invalid backup format.",
      importedProfiles: current.profiles,
      importedBeans: current.beans,
      importedShots: current.shots,
    };
  }

  if (envelope.type === "settings" || !envelope.data) {
    const mergedBaristas = Array.isArray(envelope.settings?.baristas)
      ? mergeBaristasList(current.baristas, envelope.settings.baristas, "merge_deduplicate")
      : current.baristas
      ? [...current.baristas]
      : undefined;
    const mergedCustomers = Array.isArray(envelope.settings?.customers)
      ? mergeCustomersList(current.customers, envelope.settings.customers, "merge_deduplicate")
      : current.customers
      ? [...current.customers]
      : undefined;
    return {
      success: true,
      message: "Settings restored cleanly without modifying existing profiles, beans, or shots.",
      importedProfiles: [...current.profiles],
      importedBeans: [...current.beans],
      importedShots: [...current.shots],
      ...(mergedBaristas ? { importedBaristas: mergedBaristas } : {}),
      ...(mergedCustomers ? { importedCustomers: mergedCustomers } : {}),
      restoredSettings: envelope.settings,
    };
  }

  const hasProfiles = Array.isArray(envelope.data.profiles);
  const hasBeans = Array.isArray(envelope.data.beans);
  const hasShots = Array.isArray(envelope.data.shots);
  const isCompact = isCompactBackupEnvelope(envelope);

  const mergedProfiles = hasProfiles
    ? mergeProfiles(current.profiles, envelope.data.profiles, strategy)
    : [...current.profiles];
  const mergedBeans = hasBeans
    ? mergeBeans(current.beans, envelope.data.beans, strategy)
    : [...current.beans];
  const mergedShots = hasShots
    ? mergeShots(current.shots, envelope.data.shots, strategy, {
        preserveExistingTelemetry: isCompact,
      })
    : [...current.shots];

  const importedBaristas = Array.isArray(envelope.data.baristas)
    ? mergeBaristasList(current.baristas, envelope.data.baristas, strategy)
    : current.baristas;
  const importedCustomers = Array.isArray(envelope.data.customers)
    ? mergeCustomersList(current.customers, envelope.data.customers, strategy)
    : current.customers;

  // Persist updated shot history to storage and fail cleanly on quota errors
  const saveRes = saveShotHistoryToStorage(mergedShots);
  if (!saveRes.ok) {
    return {
      success: false,
      message: `Restore failed: unable to save shot history (${saveRes.error || "storage quota exceeded"}). Existing history was preserved.`,
      importedProfiles: [...current.profiles],
      importedBeans: [...current.beans],
      importedShots: [...current.shots],
    };
  }

  const newProfilesAdded = mergedProfiles.length - current.profiles.length;
  const newBeansAdded = mergedBeans.length - current.beans.length;
  const newShotsAdded = mergedShots.length - current.shots.length;

  const summary = strategy === "replace_all"
    ? `Clean restore completed: Restored ${mergedProfiles.length} profiles, ${mergedBeans.length} coffees, and ${mergedShots.length} shots.`
    : `Deduplication merge completed: Added ${newProfilesAdded > 0 ? newProfilesAdded : 0} new profiles, ${newBeansAdded > 0 ? newBeansAdded : 0} new coffees, and ${newShotsAdded > 0 ? newShotsAdded : 0} new shots without creating duplicates.`;

  return {
    success: true,
    message: summary,
    importedProfiles: mergedProfiles,
    importedBeans: mergedBeans,
    importedShots: mergedShots,
    ...(importedBaristas ? { importedBaristas } : {}),
    ...(importedCustomers ? { importedCustomers } : {}),
    restoredSettings: envelope.settings,
  };
}

// ---------------------------------------------------------------------------
// Option 2: Decaid Full Archive (.zip) Export & Import
// ---------------------------------------------------------------------------

function extractArchiveFilename(contentDisposition: string | null | undefined, fallback: string): string {
  if (!contentDisposition) return fallback;
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ""));
    } catch {}
  }
  const match = /filename="?([^";]+)"?/i.exec(contentDisposition);
  if (match?.[1]?.trim()) return match[1].trim();
  return fallback;
}

export async function downloadDecaidFullArchive(
  baseUrl: string
): Promise<{ ok: boolean; filename?: string; bytes?: number; error?: string }> {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const fallbackName = `decent_export_${new Date().toISOString().slice(0, 10)}.zip`;
  try {
    const res = await fetch(`${cleanBase}/api/v1/data/export`, {
      method: "GET",
      signal: createTimeoutSignal(60000),
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson?.error) detail = String(errJson.error);
        else if (errJson?.message) detail = String(errJson.message);
      } catch {}
      return { ok: false, error: `Decaid export failed (${detail}).` };
    }

    const blob = await res.blob();
    const filename = extractArchiveFilename(
      res.headers?.get?.("Content-Disposition") || res.headers?.get?.("content-disposition"),
      fallbackName
    );

    if (typeof document !== "undefined" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    return { ok: true, filename, bytes: blob.size };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message ? `Could not reach Decaid export endpoint: ${err.message}` : "Could not reach Decaid export endpoint.",
    };
  }
}

export interface DecaidArchiveImportResult {
  ok: boolean;
  status: number;
  deferred?: boolean;
  importId?: string;
  partial?: boolean;
  message: string;
  details?: Record<string, unknown>;
}

export async function importDecaidFullArchive(
  baseUrl: string,
  file: Blob,
  onConflict: "skip" | "overwrite" = "overwrite"
): Promise<DecaidArchiveImportResult> {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  try {
    const res = await fetch(`${cleanBase}/api/v1/data/import?onConflict=${onConflict}`, {
      method: "POST",
      headers: { "Content-Type": "application/zip" },
      body: file,
      signal: createTimeoutSignal(120000),
    });

    let details: Record<string, unknown> | undefined;
    try {
      const parsed = await res.json();
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        details = parsed as Record<string, unknown>;
      }
    } catch {}

    if (res.status === 200) {
      return {
        ok: true,
        status: 200,
        message: "Decaid archive restored successfully. Reloading PantaRhei settings from Decaid KV...",
        details,
      };
    }

    if (res.status === 202) {
      const importId = typeof details?.importId === "string" ? details.importId : undefined;
      return {
        ok: true,
        status: 202,
        deferred: true,
        importId,
        message: "Decaid queued this archive import while plugin storage finishes initializing.",
        details,
      };
    }

    if (res.status === 207) {
      return {
        ok: true,
        status: 207,
        partial: true,
        message: "Decaid archive imported with partial warnings/errors — see details.",
        details,
      };
    }

    const errDetail =
      typeof details?.error === "string"
        ? details.error
        : typeof details?.message === "string"
        ? details.message
        : `HTTP ${res.status}`;
    return {
      ok: false,
      status: res.status,
      message: `Decaid archive import failed (${errDetail}).`,
      details,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      message: err?.message ? `Could not upload archive to Decaid: ${err.message}` : "Could not upload archive to Decaid.",
    };
  }
}

// ---------------------------------------------------------------------------
// Option 3: Server-Side Settings Restore Points in Decaid KV
// ---------------------------------------------------------------------------

export const SETTINGS_SNAPSHOTS_STORE_KEY = "settings_snapshots_v1";
export const SETTINGS_SNAPSHOTS_LOCAL_KEY = "pantarhei_settings_snapshots_v1";
export const MAX_SETTINGS_SNAPSHOTS = 5;

export interface SettingsSnapshotEntry {
  id: string;
  label: string;
  createdAt: string;
  appVersion: string;
  settings: PantaRheiSettingsPayload;
}

export function normalizeSettingsSnapshots(raw: unknown): SettingsSnapshotEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: SettingsSnapshotEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Partial<SettingsSnapshotEntry>;
    if (typeof obj.id !== "string" || !obj.id.trim()) continue;
    if (typeof obj.createdAt !== "string" || !obj.createdAt.trim()) continue;
    if (!obj.settings || typeof obj.settings !== "object" || Array.isArray(obj.settings)) continue;
    valid.push({
      id: obj.id,
      label: typeof obj.label === "string" && obj.label.trim() ? obj.label.trim() : "Settings Snapshot",
      createdAt: obj.createdAt,
      appVersion: typeof obj.appVersion === "string" && obj.appVersion.trim() ? obj.appVersion : APP_VERSION,
      settings: sanitizeBackupSettings(obj.settings as PantaRheiSettingsPayload),
    });
  }
  valid.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return valid.slice(0, MAX_SETTINGS_SNAPSHOTS);
}

export async function loadSettingsSnapshotsFromDecaid(): Promise<SettingsSnapshotEntry[]> {
  const raw = await decaidStore.get<SettingsSnapshotEntry[]>(SETTINGS_SNAPSHOTS_STORE_KEY, {
    legacyLocalKey: SETTINGS_SNAPSHOTS_LOCAL_KEY,
    fallback: [],
  });
  return normalizeSettingsSnapshots(raw);
}

export async function saveSettingsSnapshotToDecaid(params: {
  label?: string;
  settings: PantaRheiSettingsPayload;
}): Promise<{ ok: boolean; synced: boolean; entry: SettingsSnapshotEntry; snapshots: SettingsSnapshotEntry[] }> {
  const existing = await loadSettingsSnapshotsFromDecaid();
  const now = new Date();
  const trimmedLabel = params.label?.trim();
  const entry: SettingsSnapshotEntry = {
    id: `snap-${now.getTime()}`,
    label: trimmedLabel || `Snapshot ${now.toLocaleString()}`,
    createdAt: now.toISOString(),
    appVersion: APP_VERSION,
    settings: sanitizeBackupSettings(params.settings),
  };
  const next = [entry, ...existing.filter((s) => s.id !== entry.id)].slice(0, MAX_SETTINGS_SNAPSHOTS);
  const res = await decaidStore.set(SETTINGS_SNAPSHOTS_STORE_KEY, next, {
    legacyLocalKey: SETTINGS_SNAPSHOTS_LOCAL_KEY,
  });
  return { ok: res.ok, synced: res.synced, entry, snapshots: next };
}

export async function deleteSettingsSnapshotFromDecaid(
  id: string
): Promise<{ ok: boolean; synced: boolean; snapshots: SettingsSnapshotEntry[] }> {
  const existing = await loadSettingsSnapshotsFromDecaid();
  const next = existing.filter((s) => s.id !== id);
  const res = await decaidStore.set(SETTINGS_SNAPSHOTS_STORE_KEY, next, {
    legacyLocalKey: SETTINGS_SNAPSHOTS_LOCAL_KEY,
  });
  return { ok: res.ok, synced: res.synced, snapshots: next };
}
