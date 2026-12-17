/**
 * PantaRhei Native Decaid Grinders (/api/v1/grinders) & Smart Grind Memory
 *
 * Syncs managed grinders with Decaid Gateway and recalls the last dialed grind
 * setting for `(beanBatchId | beanId | beanName, profileTitle, grinder)`.
 */

import { generateUUID } from "../types/bean.ts";
import type { EquipmentInventory } from "../types/equipment.ts";
import { decaidStore } from "./decaidStore.ts";
import { createTimeoutSignal } from "../utils/timeoutSignal.ts";

export interface DecaidGrinder {
  id: string;
  model: string;
  burrs?: string | null;
  burrSize?: number | null;
  burrType?: string | null;
  notes?: string | null;
  archived: boolean;
  settingType: "numeric" | "preset";
  settingValues?: string[] | null;
  settingSmallStep?: number | null;
  settingBigStep?: number | null;
  rpmSmallStep?: number | null;
  rpmBigStep?: number | null;
  createdAt?: string;
  updatedAt?: string;
  extras?: Record<string, unknown> | null;
}

export interface GrindMemoryEntry {
  id: string;
  beanKey: string;
  beanBatchId?: string;
  beanId?: string;
  beanName?: string;
  profileTitle: string;
  grinderId?: string;
  grinderModel?: string;
  setting: string;
  updatedAt: number;
}

export const GRIND_MEMORY_STORAGE_KEY = "pantarhei_grind_memory_v1";
export const GRIND_MEMORY_STORE_KEY = "grind_memory_v1";

function normalizeKeyPart(val?: string | null): string {
  return String(val || "")
    .trim()
    .toLowerCase();
}

export function buildGrindMemoryKey(beanKey: string, profileTitle: string): string {
  return `${normalizeKeyPart(beanKey)}::${normalizeKeyPart(profileTitle)}`;
}

export function loadGrindMemory(): GrindMemoryEntry[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(GRIND_MEMORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGrindMemory(entries: GrindMemoryEntry[]): void {
  const trimmed = entries.slice(0, 300);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(GRIND_MEMORY_STORAGE_KEY, JSON.stringify(trimmed));
    }
  } catch {}
  void decaidStore.set(GRIND_MEMORY_STORE_KEY, trimmed, {
    legacyLocalKey: GRIND_MEMORY_STORAGE_KEY,
  });
}

export function recordGrindMemory(
  entries: GrindMemoryEntry[],
  input: {
    beanBatchId?: string;
    beanId?: string;
    beanName?: string;
    profileTitle: string;
    grinderId?: string;
    grinderModel?: string;
    setting: string;
    timestamp?: number;
  }
): GrindMemoryEntry[] {
  const cleanSetting = String(input.setting || "").trim();
  const cleanProfile = String(input.profileTitle || "").trim();
  const beanKey =
    input.beanBatchId?.trim() ||
    input.beanId?.trim() ||
    normalizeKeyPart(input.beanName);
  if (!cleanSetting || !cleanProfile || !beanKey) {
    return entries;
  }

  const now = input.timestamp || Date.now();
  const compositeKey = buildGrindMemoryKey(beanKey, cleanProfile);
  const inId = normalizeKeyPart(input.grinderId);
  const inModel = normalizeKeyPart(input.grinderModel);

  const filtered = entries.filter((e) => {
    const samePair = buildGrindMemoryKey(e.beanKey, e.profileTitle) === compositeKey;
    if (!samePair) return true;
    const eId = normalizeKeyPart(e.grinderId);
    const eModel = normalizeKeyPart(e.grinderModel);
    if (!inId && !inModel && !eId && !eModel) return false;
    if (inId && eId && inId === eId) return false;
    if (inModel && eModel && inModel === eModel) return false;
    return true;
  });

  const nextEntry: GrindMemoryEntry = {
    id: generateUUID(),
    beanKey,
    ...(input.beanBatchId ? { beanBatchId: input.beanBatchId } : {}),
    ...(input.beanId ? { beanId: input.beanId } : {}),
    ...(input.beanName ? { beanName: input.beanName } : {}),
    profileTitle: cleanProfile,
    ...(input.grinderId ? { grinderId: input.grinderId } : {}),
    ...(input.grinderModel ? { grinderModel: input.grinderModel } : {}),
    setting: cleanSetting,
    updatedAt: now,
  };

  return [nextEntry, ...filtered].slice(0, 300);
}

/**
 * Recalls the most recent dialed grind setting for `(bean, profileTitle, grinder)`,
 * falling back cleanly from exact batchId -> beanId -> beanName so cloned profiles
 * and new bags of the same bean preserve grind memory.
 */
export function recallGrindMemory(
  entries: GrindMemoryEntry[],
  query: {
    beanBatchId?: string;
    beanId?: string;
    beanName?: string;
    profileTitle?: string;
    grinderId?: string;
    grinderModel?: string;
  }
): GrindMemoryEntry | null {
  const targetProf = normalizeKeyPart(query.profileTitle);
  if (!targetProf || entries.length === 0) return null;

  const targetGrinderId = normalizeKeyPart(query.grinderId);
  const targetGrinderModel = normalizeKeyPart(query.grinderModel);
  const hasGrinderFilter = Boolean(targetGrinderId || targetGrinderModel);

  const matchesProfile = entries.filter(
    (e) => normalizeKeyPart(e.profileTitle) === targetProf
  );
  if (matchesProfile.length === 0) return null;

  const matchesGrinder = (e: GrindMemoryEntry): boolean => {
    if (!hasGrinderFilter) return true;
    const eId = normalizeKeyPart(e.grinderId);
    const eModel = normalizeKeyPart(e.grinderModel);
    if (!eId && !eModel) return true;
    if (targetGrinderId && eId && targetGrinderId === eId) return true;
    if (targetGrinderModel && eModel && targetGrinderModel === eModel) return true;
    return false;
  };

  const sorted = [...matchesProfile]
    .filter(matchesGrinder)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  if (sorted.length === 0) return null;

  const batchNorm = normalizeKeyPart(query.beanBatchId);
  if (batchNorm) {
    const batchHit = sorted.find(
      (e) => normalizeKeyPart(e.beanBatchId) === batchNorm || normalizeKeyPart(e.beanKey) === batchNorm
    );
    if (batchHit) return batchHit;
  }

  const beanIdNorm = normalizeKeyPart(query.beanId);
  if (beanIdNorm) {
    const idHit = sorted.find(
      (e) => normalizeKeyPart(e.beanId) === beanIdNorm || normalizeKeyPart(e.beanKey) === beanIdNorm
    );
    if (idHit) return idHit;
  }

  const beanNameNorm = normalizeKeyPart(query.beanName);
  if (beanNameNorm) {
    const nameHit = sorted.find(
      (e) => normalizeKeyPart(e.beanName) === beanNameNorm || normalizeKeyPart(e.beanKey) === beanNameNorm
    );
    if (nameHit) return nameHit;
  }

  return null;
}

export function mergeDecaidGrindersIntoInventory(
  inventory: EquipmentInventory,
  grinders: DecaidGrinder[]
): EquipmentInventory {
  const active = (Array.isArray(grinders) ? grinders : []).filter((g) => !g.archived && g.model?.trim());
  if (active.length === 0) return inventory;

  const existingModels = new Set(inventory.grinders.map((g) => g.trim().toLowerCase()));
  const existingBurrs = new Set(inventory.burrs.map((b) => b.trim().toLowerCase()));

  const nextGrinders = [...inventory.grinders];
  const nextBurrs = [...inventory.burrs];

  for (const g of active) {
    const model = g.model.trim();
    if (model && !existingModels.has(model.toLowerCase())) {
      existingModels.add(model.toLowerCase());
      nextGrinders.push(model);
    }
    const burr = g.burrs?.trim();
    if (burr && !existingBurrs.has(burr.toLowerCase())) {
      existingBurrs.add(burr.toLowerCase());
      nextBurrs.push(burr);
    }
  }

  return {
    ...inventory,
    grinders: nextGrinders,
    burrs: nextBurrs,
  };
}

export async function fetchDecaidGrinders(
  baseUrl: string,
  includeArchived = false
): Promise<DecaidGrinder[]> {
  try {
    const qs = includeArchived ? "?includeArchived=true" : "";
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/v1/grinders${qs}`, {
      signal: createTimeoutSignal(4000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? (data as DecaidGrinder[]) : [];
  } catch {
    return [];
  }
}

export async function createDecaidGrinder(
  baseUrl: string,
  payload: {
    model: string;
    burrs?: string | null;
    burrSize?: number | null;
    burrType?: string | null;
    notes?: string | null;
    settingType?: "numeric" | "preset";
    settingValues?: string[] | null;
    settingSmallStep?: number | null;
    settingBigStep?: number | null;
  }
): Promise<DecaidGrinder | null> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/v1/grinders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        settingType: "numeric",
        ...payload,
      }),
      signal: createTimeoutSignal(5000),
    });
    if (!res.ok) return null;
    return (await res.json()) as DecaidGrinder;
  } catch {
    return null;
  }
}

export async function updateDecaidGrinder(
  baseUrl: string,
  id: string,
  payload: Partial<DecaidGrinder>
): Promise<DecaidGrinder | null> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/v1/grinders/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: createTimeoutSignal(5000),
    });
    if (!res.ok) return null;
    return (await res.json()) as DecaidGrinder;
  } catch {
    return null;
  }
}

export async function deleteDecaidGrinder(baseUrl: string, id: string): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/v1/grinders/${encodeURIComponent(id)}`, {
      method: "DELETE",
      signal: createTimeoutSignal(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
