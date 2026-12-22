/**
 * PantaRhei Multi-Barista Account & Workspace Preference Contracts
 *
 * Isolates UI theme, cockpit mode, presets, profile visibility/sorting,
 * and tool overrides per barista while keeping global hardware/cellar catalogs shared.
 */

import { generateUUID } from "./bean.ts";
import type { CafeHeaderConfig } from "./header.ts";
import type { SimplicityPresetSlots } from "./presets.ts";
import { createEmptyPresetSlots } from "./presets.ts";
import type { RecentProfileEntry } from "./profile.ts";
import type {
  ActiveEquipmentSelection,
  EquipmentInventory,
} from "./equipment.ts";
import {
  DEFAULT_GRAPH_VISIBILITY,
  type ChannelSensitivity,
  type GraphSeriesVisibility,
} from "../utils/graphAnalytics.ts";
import type { AppTheme } from "../utils/themePalette.ts";
import {
  normalizeBaristaSoundOverride,
  type BaristaSoundOverride,
} from "../services/soundEngine.ts";

export type BaristaAvatarPack = "dojo" | "zen";

export type BaristaCartoonPresetId =
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17
  | 18
  | 19
  | 20;

export type BaristaAvatar =
  | { kind: "cartoon"; presetId: BaristaCartoonPresetId }
  | { kind: "image"; dataUrl: string };

export const BARISTA_STRING_TOOL_CATEGORIES = [
  "grinders",
  "burrs",
  "baskets",
  "scales",
  "tampers",
  "distributors",
  "wdt",
  "rdt",
] as const;

export type BaristaToolCategory = (typeof BARISTA_STRING_TOOL_CATEGORIES)[number];

export interface BaristaToolOverrides {
  addedTools: Partial<Record<BaristaToolCategory, string[]>>;
  hiddenTools: Partial<Record<BaristaToolCategory, string[]>>;
  activeEquipment?: ActiveEquipmentSelection;
  puckPrepNotes?: string;
}

export interface BaristaProfileState {
  hiddenProfileIds: string[];
  recentProfileUsage: RecentProfileEntry[];
  profileUsageCounts: Record<string, number>;
}

export interface BaristaPreferences {
  theme: AppTheme;
  isSimplicityMode: boolean;
  simplicityPresets: SimplicityPresetSlots;
  clockPaletteId: string;
  fluidEnabled: boolean;
  graphVisibility: GraphSeriesVisibility;
  channelSensitivity: ChannelSensitivity;
  headerConfig?: CafeHeaderConfig;
  soundOverride?: BaristaSoundOverride;
}

export interface BaristaDefaults {
  defaultProfileId?: string;
  defaultProfileTitle?: string;
  defaultBeanId?: string;
  defaultDose?: number;
  defaultYield?: number;
  applyDefaultsOnSwitch: boolean;
}

export interface BaristaAccount {
  id: string;
  /** Shared person ID when this barista also has a linked drinker profile (`pr:p:<personId>`) */
  personId?: string;
  name: string;
  initials: string;
  avatar: BaristaAvatar;
  accentColor: string;
  isAdmin: boolean;
  pinHash?: string;
  usageCount: number;
  lastActiveAt?: number;
  createdAt: string;
  updatedAt: string;
  qrToken: string;
  companionDeviceIds: string[];
  preferences: BaristaPreferences;
  profileState: BaristaProfileState;
  defaults: BaristaDefaults;
  toolOverrides: BaristaToolOverrides;
}

export interface BaristaStartupPolicy {
  mode: "last_active" | "fixed";
  fixedBaristaId?: string;
}

export const BARISTAS_STORAGE_KEY = "pantarhei_baristas_v1";
export const ACTIVE_BARISTA_STORAGE_KEY = "pantarhei_active_barista_id";
export const BARISTA_STARTUP_STORAGE_KEY = "pantarhei_barista_startup_policy";

export const BARISTAS_STORE_KEY = "baristas_v1";
export const ACTIVE_BARISTA_STORE_KEY = "active_barista_id";
export const BARISTA_STARTUP_STORE_KEY = "barista_startup_policy";

const BARISTA_ACCENTS = [
  "#f59e0b",
  "#10b981",
  "#38bdf8",
  "#a855f7",
  "#f43f5e",
  "#14b8a6",
  "#eab308",
  "#6366f1",
];

export function deriveBaristaInitials(name: string): string {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "BR";
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] || ""}${parts[parts.length - 1][0] || ""}`.toUpperCase();
}

export function hashBaristaPin(pin: string): string {
  const normalized = String(pin || "").trim();
  if (!normalized) return "";
  // Deterministic non-reversible digest (salted FNV-1a 64-bit split) for local 4-digit PIN checks
  const salted = `pr-pin-v1:${normalized}:pantarhei`;
  let h1 = 2166136261;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < salted.length; i++) {
    const c = salted.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 ^= c * (i + 1);
    h2 = Math.imul(h2, 16777619) >>> 0;
  }
  return `h1:${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

export function verifyBaristaPin(pin: string, pinHash?: string): boolean {
  if (!pinHash) return true;
  return hashBaristaPin(pin) === pinHash;
}

export function createBaristaQrToken(id?: string): string {
  const raw = (id || generateUUID()).replace(/[^a-zA-Z0-9-]/g, "").slice(0, 16);
  return `pr:u:${raw}`;
}

export function createSharedPersonQrToken(personId?: string): string {
  const raw = (personId || generateUUID()).replace(/[^a-zA-Z0-9-]/g, "").slice(0, 16);
  return `pr:p:${raw}`;
}

export function derivePersonIdFromQrToken(qrToken?: string | null): string | undefined {
  const trimmed = String(qrToken || "").trim();
  if (trimmed.startsWith("pr:p:") && trimmed.length > 5) {
    return trimmed.slice(5);
  }
  return undefined;
}

export function createBaristaAccount(params: {
  name: string;
  existingBaristas?: BaristaAccount[];
  avatar?: BaristaAvatar;
  accentColor?: string;
  isAdmin?: boolean;
  pin?: string;
  preferences?: Partial<BaristaPreferences>;
  profileState?: Partial<BaristaProfileState>;
  defaults?: Partial<BaristaDefaults>;
  toolOverrides?: Partial<BaristaToolOverrides>;
  companionDeviceIds?: string[];
  id?: string;
  personId?: string;
  qrToken?: string;
}): BaristaAccount {
  const existing = params.existingBaristas || [];
  const id = params.id || generateUUID();
  const nowIso = new Date().toISOString();
  const name = String(params.name || "Barista").trim() || "Barista";
  const presetIndex = ((existing.length % 20) + 1) as BaristaCartoonPresetId;
  const accentColor =
    params.accentColor || BARISTA_ACCENTS[existing.length % BARISTA_ACCENTS.length];

  const isAdmin =
    typeof params.isAdmin === "boolean" ? params.isAdmin : existing.length === 0;
  const resolvedPersonId =
    params.personId?.trim() || derivePersonIdFromQrToken(params.qrToken);

  return {
    id,
    ...(resolvedPersonId ? { personId: resolvedPersonId } : {}),
    name,
    initials: deriveBaristaInitials(name),
    avatar: params.avatar || { kind: "cartoon", presetId: presetIndex },
    accentColor,
    isAdmin,
    ...(params.pin && params.pin.trim() ? { pinHash: hashBaristaPin(params.pin) } : {}),
    usageCount: 0,
    lastActiveAt: Date.now(),
    createdAt: nowIso,
    updatedAt: nowIso,
    qrToken: params.qrToken || createBaristaQrToken(id),
    companionDeviceIds: Array.isArray(params.companionDeviceIds)
      ? [...params.companionDeviceIds]
      : [],
    preferences: {
      theme: params.preferences?.theme === "light" ? "light" : "dark",
      isSimplicityMode: Boolean(params.preferences?.isSimplicityMode),
      simplicityPresets:
        params.preferences?.simplicityPresets || createEmptyPresetSlots(),
      clockPaletteId: params.preferences?.clockPaletteId || "cyberpunk",
      fluidEnabled:
        typeof params.preferences?.fluidEnabled === "boolean"
          ? params.preferences.fluidEnabled
          : true,
      graphVisibility: params.preferences?.graphVisibility
        ? { ...DEFAULT_GRAPH_VISIBILITY, ...params.preferences.graphVisibility }
        : { ...DEFAULT_GRAPH_VISIBILITY },
      channelSensitivity: params.preferences?.channelSensitivity || "moderate",
      ...(params.preferences?.headerConfig
        ? { headerConfig: params.preferences.headerConfig }
        : {}),
      ...(params.preferences?.soundOverride
        ? { soundOverride: normalizeBaristaSoundOverride(params.preferences.soundOverride) }
        : {}),
    },
    profileState: {
      hiddenProfileIds: [...(params.profileState?.hiddenProfileIds || [])],
      recentProfileUsage: [...(params.profileState?.recentProfileUsage || [])],
      profileUsageCounts: { ...(params.profileState?.profileUsageCounts || {}) },
    },
    defaults: {
      defaultProfileId: params.defaults?.defaultProfileId,
      defaultProfileTitle: params.defaults?.defaultProfileTitle,
      defaultBeanId: params.defaults?.defaultBeanId,
      defaultDose: params.defaults?.defaultDose,
      defaultYield: params.defaults?.defaultYield,
      applyDefaultsOnSwitch:
        typeof params.defaults?.applyDefaultsOnSwitch === "boolean"
          ? params.defaults.applyDefaultsOnSwitch
          : true,
    },
    toolOverrides: {
      addedTools: { ...(params.toolOverrides?.addedTools || {}) },
      hiddenTools: { ...(params.toolOverrides?.hiddenTools || {}) },
      ...(params.toolOverrides?.activeEquipment
        ? { activeEquipment: params.toolOverrides.activeEquipment }
        : {}),
      ...(params.toolOverrides?.puckPrepNotes
        ? { puckPrepNotes: params.toolOverrides.puckPrepNotes }
        : {}),
    },
  };
}

export function sortBaristasByFrequency(baristas: BaristaAccount[]): BaristaAccount[] {
  return [...baristas].sort((a, b) => {
    const usageDiff = (b.usageCount || 0) - (a.usageCount || 0);
    if (usageDiff !== 0) return usageDiff;
    const recencyDiff = (b.lastActiveAt || 0) - (a.lastActiveAt || 0);
    if (recencyDiff !== 0) return recencyDiff;
    return a.name.localeCompare(b.name);
  });
}

export function reassignAdminBarista(
  baristas: BaristaAccount[],
  adminBaristaId: string
): BaristaAccount[] {
  if (!baristas.some((b) => b.id === adminBaristaId)) {
    return ensureSingleAdminBarista(baristas);
  }
  return baristas.map((b) => ({
    ...b,
    isAdmin: b.id === adminBaristaId,
    updatedAt: new Date().toISOString(),
  }));
}

export function ensureSingleAdminBarista(baristas: BaristaAccount[]): BaristaAccount[] {
  if (baristas.length === 0) return [];
  const firstAdmin = baristas.find((b) => b.isAdmin);
  const chosenId = firstAdmin ? firstAdmin.id : baristas[0].id;
  return baristas.map((b) => ({
    ...b,
    isAdmin: b.id === chosenId,
  }));
}

export function canMutateGlobalEquipment(
  activeBarista: BaristaAccount | undefined,
  allBaristas: BaristaAccount[]
): boolean {
  // When no baristas exist yet, machine works in single-owner mode and edits go straight to global inventory
  if (!allBaristas || allBaristas.length === 0) return true;
  return Boolean(activeBarista?.isAdmin);
}

export function effectiveEquipmentForBarista(
  globalInventory: EquipmentInventory,
  barista?: BaristaAccount | null
): EquipmentInventory {
  if (!barista) return globalInventory;

  const mergeCategory = (category: BaristaToolCategory): string[] => {
    const base = globalInventory[category] || [];
    const added = barista.toolOverrides?.addedTools?.[category] || [];
    const hidden = new Set(
      (barista.toolOverrides?.hiddenTools?.[category] || []).map((v) => v.toLowerCase())
    );
    const combined: string[] = [];
    const seen = new Set<string>();
    for (const item of [...base, ...added]) {
      const trimmed = String(item || "").trim();
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (hidden.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      combined.push(trimmed);
    }
    return combined;
  };

  return {
    grinders: mergeCategory("grinders"),
    burrs: mergeCategory("burrs"),
    baskets: mergeCategory("baskets"),
    scales: mergeCategory("scales"),
    tampers: mergeCategory("tampers"),
    distributors: mergeCategory("distributors"),
    wdt: mergeCategory("wdt"),
    rdt: mergeCategory("rdt"),
    freezers: globalInventory.freezers || [],
  };
}

export function addBaristaPersonalTool(
  barista: BaristaAccount,
  category: BaristaToolCategory,
  toolName: string
): BaristaAccount {
  const trimmed = toolName.trim();
  if (!trimmed) return barista;
  const prevAdded = barista.toolOverrides.addedTools[category] || [];
  const prevHidden = barista.toolOverrides.hiddenTools[category] || [];
  const nextHidden = prevHidden.filter(
    (item) => item.toLowerCase() !== trimmed.toLowerCase()
  );
  const nextAdded = prevAdded.some((item) => item.toLowerCase() === trimmed.toLowerCase())
    ? prevAdded
    : [...prevAdded, trimmed];

  return {
    ...barista,
    updatedAt: new Date().toISOString(),
    toolOverrides: {
      ...barista.toolOverrides,
      addedTools: { ...barista.toolOverrides.addedTools, [category]: nextAdded },
      hiddenTools: { ...barista.toolOverrides.hiddenTools, [category]: nextHidden },
    },
  };
}

export function hideBaristaTool(
  barista: BaristaAccount,
  category: BaristaToolCategory,
  toolName: string
): BaristaAccount {
  const trimmed = toolName.trim();
  if (!trimmed) return barista;
  const prevAdded = barista.toolOverrides.addedTools[category] || [];
  const prevHidden = barista.toolOverrides.hiddenTools[category] || [];
  const nextAdded = prevAdded.filter(
    (item) => item.toLowerCase() !== trimmed.toLowerCase()
  );
  const nextHidden = prevHidden.some((item) => item.toLowerCase() === trimmed.toLowerCase())
    ? prevHidden
    : [...prevHidden, trimmed];

  return {
    ...barista,
    updatedAt: new Date().toISOString(),
    toolOverrides: {
      ...barista.toolOverrides,
      addedTools: { ...barista.toolOverrides.addedTools, [category]: nextAdded },
      hiddenTools: { ...barista.toolOverrides.hiddenTools, [category]: nextHidden },
    },
  };
}

export function scrubBaristasForBackup(baristas: BaristaAccount[]): BaristaAccount[] {
  return baristas.map((b) => {
    const { pinHash: _omitted, ...rest } = b;
    return { ...rest };
  });
}

export function loadBaristasFromStorage(): BaristaAccount[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(BARISTAS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? ensureSingleAdminBarista(parsed) : [];
  } catch {
    return [];
  }
}

export function saveBaristasToStorage(baristas: BaristaAccount[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(BARISTAS_STORAGE_KEY, JSON.stringify(baristas));
  } catch {}
}

export function loadActiveBaristaIdFromStorage(): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(ACTIVE_BARISTA_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function saveActiveBaristaIdToStorage(id: string | null): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (id) {
      localStorage.setItem(ACTIVE_BARISTA_STORAGE_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_BARISTA_STORAGE_KEY);
    }
  } catch {}
}

export function loadBaristaStartupPolicy(): BaristaStartupPolicy {
  try {
    if (typeof localStorage === "undefined") return { mode: "last_active" };
    const raw = localStorage.getItem(BARISTA_STARTUP_STORAGE_KEY);
    if (!raw) return { mode: "last_active" };
    const parsed = JSON.parse(raw);
    return parsed?.mode === "fixed"
      ? { mode: "fixed", fixedBaristaId: parsed.fixedBaristaId }
      : { mode: "last_active" };
  } catch {
    return { mode: "last_active" };
  }
}

export function saveBaristaStartupPolicy(policy: BaristaStartupPolicy): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(BARISTA_STARTUP_STORAGE_KEY, JSON.stringify(policy));
  } catch {}
}
