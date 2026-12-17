/**
 * PantaRhei Bundled Profile Seeder & Gateway Startup Sync Guard
 *
 * Automatically injects PantaRhei's bundled signature profiles (`curated_profiles.json`:
 * Sey, Peony, Push, Kawa/Tanat, Filter3, Niche Turbo Bloom, HMC, Cleaning) into
 * Decaid's `/api/v1/profiles` library as top-level original profiles (`parentId: null`)
 * so they are immediately available across PantaRhei and any other Decaid skins.
 */

import curatedProfilesData from "../assets/profiles/curated_profiles.json";
import {
  sanitizeProfileForRea,
  serializeToDecaidV2,
  type ProfileItem,
} from "../types/profile.ts";
import type { ShotRecord } from "../types/shot.ts";
import type { DecaidGatewaySyncResult } from "./legacyMigration.ts";
import { createTimeoutSignal } from "../utils/timeoutSignal.ts";

export const BUNDLED_PROFILES_SEED_STORAGE_PREFIX =
  "pantarhei_bundled_profiles_seeded_v1::";

export interface ProfileSeedResult {
  attempted: number;
  injected: number;
  skippedExisting: number;
  failed: number;
  injectedTitles: string[];
  alreadySeeded?: boolean;
}

export function getBundledCuratedProfiles(): ProfileItem[] {
  const record = curatedProfilesData as Record<string, any[]>;
  const curated: ProfileItem[] = [];
  for (const [catKey, profileArray] of Object.entries(record)) {
    if (!Array.isArray(profileArray)) continue;
    profileArray.forEach((p, idx) => {
      const step0Temp = p?.steps?.[0]?.temperature
        ? parseFloat(p.steps[0].temperature)
        : 93.0;
      const rawTank = p?.tank_temperature ? parseFloat(p.tank_temperature) : 0;
      curated.push({
        id: `curated-${catKey}-${idx}-${p?.title || "untitled"}`,
        title: p?.title || "Untitled Profile",
        author: p?.author || "Decent",
        category: catKey,
        beverage_type: p?.beverage_type,
        notes: p?.notes,
        target_temperature: Number.isFinite(step0Temp) ? step0Temp : 93.0,
        tank_temperature:
          Number.isFinite(rawTank) && rawTank > 0 && rawTank < 70 ? rawTank : 0,
        target_weight: (() => {
          const parsedWeight = p?.target_weight ? parseFloat(p.target_weight) : NaN;
          return Number.isFinite(parsedWeight) && parsedWeight > 0 ? parsedWeight : 36.0;
        })(),
        steps: p?.steps,
        isCustom: false,
      });
    });
  }
  return curated;
}

function normalizeHostKey(baseUrl: string, overrideHostKey?: string): string {
  return (
    overrideHostKey ||
    baseUrl
      .replace(/^https?:\/\//i, "")
      .replace(/\/+$/, "")
      .toLowerCase()
  );
}

export function loadSeededProfileTitles(hostKey: string): Set<string> {
  if (typeof localStorage === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(
      `${BUNDLED_PROFILES_SEED_STORAGE_PREFIX}${hostKey}`
    );
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(
        parsed
          .map((t) => String(t || "").trim().toLowerCase())
          .filter(Boolean)
      );
    }
  } catch {}
  return new Set();
}

export function saveSeededProfileTitles(
  hostKey: string,
  titles: Set<string>
): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(
      `${BUNDLED_PROFILES_SEED_STORAGE_PREFIX}${hostKey}`,
      JSON.stringify(Array.from(titles))
    );
  } catch {}
}

function extractTitleSet(records: unknown): Set<string> {
  const titles = new Set<string>();
  if (!Array.isArray(records)) return titles;
  for (const rec of records) {
    if (!rec || typeof rec !== "object") continue;
    const rawTitle =
      (rec as any).profile?.title ?? (rec as any).title ?? "";
    const norm = String(rawTitle).trim().toLowerCase();
    if (norm) titles.add(norm);
  }
  return titles;
}

/**
 * Checks existing visible, hidden, and deleted Decaid profiles and injects any missing
 * bundled PantaRhei signature profiles as top-level original records (`parentId: null`).
 */
export async function seedBundledProfilesToDecaid(
  baseUrl: string,
  bundledProfiles?: ProfileItem[],
  options?: { force?: boolean; hostKey?: string }
): Promise<ProfileSeedResult> {
  const profiles = bundledProfiles ?? getBundledCuratedProfiles();
  const hostKey = normalizeHostKey(baseUrl, options?.hostKey);
  const previouslySeeded = options?.force
    ? new Set<string>()
    : loadSeededProfileTitles(hostKey);

  const pending = profiles.filter(
    (p) => !previouslySeeded.has(p.title.trim().toLowerCase())
  );

  if (pending.length === 0) {
    return {
      attempted: 0,
      injected: 0,
      skippedExisting: profiles.length,
      failed: 0,
      injectedTitles: [],
      alreadySeeded: true,
    };
  }

  let existingTitles: Set<string>;
  try {
    const visRes = await fetch(`${baseUrl}/api/v1/profiles?includeHidden=true`, {
      signal: createTimeoutSignal(4000),
    });
    if (!visRes.ok) {
      return {
        attempted: 0,
        injected: 0,
        skippedExisting: 0,
        failed: pending.length,
        injectedTitles: [],
      };
    }
    existingTitles = extractTitleSet(await visRes.json());
  } catch {
    return {
      attempted: 0,
      injected: 0,
      skippedExisting: 0,
      failed: pending.length,
      injectedTitles: [],
    };
  }

  // Respect profiles explicitly deleted in Decaid so we never resurrect them
  try {
    const delRes = await fetch(`${baseUrl}/api/v1/profiles?visibility=deleted`, {
      signal: createTimeoutSignal(3000),
    });
    if (delRes.ok) {
      for (const title of extractTitleSet(await delRes.json())) {
        existingTitles.add(title);
      }
    } else if (delRes.status !== 400 && delRes.status !== 404) {
      return {
        attempted: 0,
        injected: 0,
        skippedExisting: 0,
        failed: pending.length,
        injectedTitles: [],
      };
    }
  } catch {
    return {
      attempted: 0,
      injected: 0,
      skippedExisting: 0,
      failed: pending.length,
      injectedTitles: [],
    };
  }

  let attempted = 0;
  let injected = 0;
  let skippedExisting = 0;
  let failed = 0;
  const injectedTitles: string[] = [];

  for (const prof of pending) {
    const normTitle = prof.title.trim().toLowerCase();
    if (!normTitle) continue;

    if (existingTitles.has(normTitle)) {
      skippedExisting += 1;
      previouslySeeded.add(normTitle);
      continue;
    }

    attempted += 1;
    try {
      const v2Json = serializeToDecaidV2(prof);
      const sanitized = sanitizeProfileForRea(v2Json, prof);
      const res = await fetch(`${baseUrl}/api/v1/profiles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: sanitized,
          parentId: null,
          metadata: {
            source: "pantarhei",
            bundled: true,
            category: prof.category,
          },
        }),
        signal: createTimeoutSignal(4000),
      });

      if (res.ok) {
        injected += 1;
        injectedTitles.push(prof.title);
        existingTitles.add(normTitle);
        previouslySeeded.add(normTitle);
      } else if (res.status === 409) {
        skippedExisting += 1;
        existingTitles.add(normTitle);
        previouslySeeded.add(normTitle);
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }

  saveSeededProfileTitles(hostKey, previouslySeeded);

  return {
    attempted,
    injected,
    skippedExisting,
    failed,
    injectedTitles,
  };
}

export function hasGatewaySyncPayload(
  data: Partial<DecaidGatewaySyncResult> | null | undefined
): { hasData: boolean; realShots: ShotRecord[] } {
  const realShots = (data?.shots || []).filter(
    (s) => s && typeof s.id === "string" && !s.id.startsWith("shot-20261116-")
  );
  const hasEquipment = Boolean(
    data?.equipment &&
      Object.values(data.equipment).some(
        (arr) => Array.isArray(arr) && arr.length > 0
      )
  );
  const hasData = Boolean(
    realShots.length > 0 ||
      (data?.profiles?.length ?? 0) > 0 ||
      (data?.beans?.length ?? 0) > 0 ||
      data?.activeProfileTitle ||
      data?.activeBean ||
      hasEquipment
  );
  return { hasData, realShots };
}
