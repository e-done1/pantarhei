/**
 * PantaRhei Visualizer.coffee Profile Import, Bundled Original Lookup & Step Diff Utilities
 */

import type { ProfileItem, ProfileStep } from "../types/profile.ts";
import { getBundledCuratedProfiles } from "../services/profileSeeder.ts";
import { createTimeoutSignal } from "./timeoutSignal.ts";

export type ParsedVisualizerInput =
  | { kind: "json"; json: string }
  | { kind: "shot_id"; shotId: string }
  | { kind: "invalid"; error: string };

/**
 * Parses a Visualizer.coffee share link, bare shot UUID/slug, or pasted JSON profile.
 */
export function parseVisualizerShareInput(raw: string): ParsedVisualizerInput {
  const trimmed = (raw || "").trim();
  if (!trimmed) {
    return { kind: "invalid", error: "Paste a Visualizer.coffee shot URL, ID, or profile JSON." };
  }

  if (trimmed.startsWith("{")) {
    return { kind: "json", json: trimmed };
  }

  // Match https://visualizer.coffee/shots/<id> (with optional trailing slash/query/fragment)
  const urlMatch = /visualizer\.coffee\/(?:api\/)?shots\/([a-zA-Z0-9_-]{6,64})/i.exec(trimmed);
  if (urlMatch && urlMatch[1]) {
    return { kind: "shot_id", shotId: urlMatch[1] };
  }

  // Match bare UUID or Visualizer alphanumeric shot code
  if (/^[a-zA-Z0-9_-]{6,64}$/.test(trimmed)) {
    return { kind: "shot_id", shotId: trimmed };
  }

  return {
    kind: "invalid",
    error: "Unrecognized input. Use a Visualizer shot URL, ID code, or raw profile JSON.",
  };
}

function normalizeImportedProfile(data: any, fallbackSource?: string): ProfileItem | null {
  if (!data || typeof data !== "object") return null;
  const src = data.profile && typeof data.profile === "object" ? data.profile : data;
  const steps = Array.isArray(src.steps) ? src.steps : null;
  if (!steps || steps.length === 0) return null;

  const title = String(src.title || "Imported Profile").trim();
  const step0Temp = parseFloat(String(src.target_temperature ?? steps[0]?.temperature ?? 93));
  const targetWeight = parseFloat(String(src.target_weight ?? 36));
  const rawTank = parseFloat(String(src.tank_temperature ?? 0));

  return {
    id: `viz-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    author: String(src.author || "Visualizer.coffee").trim(),
    category: "custom",
    beverage_type: String(src.beverage_type || "espresso"),
    notes: String(
      src.notes || (fallbackSource ? `Imported from Visualizer (${fallbackSource})` : "")
    ).trim(),
    target_temperature: Number.isFinite(step0Temp) ? step0Temp : 93,
    tank_temperature: Number.isFinite(rawTank) && rawTank > 0 && rawTank < 70 ? rawTank : 0,
    target_weight: Number.isFinite(targetWeight) && targetWeight > 0 ? targetWeight : 36,
    target_volume: src.target_volume !== undefined ? Number(src.target_volume) || 0 : undefined,
    steps: steps.map((s: any, idx: number) => ({
      name: String(s?.name || `Step ${idx + 1}`),
      temperature: String(s?.temperature ?? (Number.isFinite(step0Temp) ? step0Temp.toFixed(1) : "93.0")),
      sensor: s?.sensor === "water" ? "water" : "coffee",
      pump: s?.pump === "flow" ? "flow" : "pressure",
      transition: s?.transition === "smooth" ? "smooth" : "fast",
      pressure: String(s?.pressure ?? "0"),
      flow: String(s?.flow ?? "0"),
      seconds: String(s?.seconds ?? "10"),
      volume: String(s?.volume ?? "100"),
      weight: String(s?.weight ?? "0"),
      ...(s?.exit && typeof s.exit === "object" ? { exit: s.exit } : {}),
      ...(s?.limiter && typeof s.limiter === "object" ? { limiter: s.limiter } : {}),
    })),
    isCustom: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Fetches or parses a profile from Visualizer.coffee share link/ID or pasted JSON.
 */
export async function importProfileFromVisualizer(
  raw: string
): Promise<{ ok: boolean; profile?: ProfileItem; error?: string }> {
  const parsed = parseVisualizerShareInput(raw);
  if (parsed.kind === "invalid") {
    return { ok: false, error: parsed.error };
  }

  if (parsed.kind === "json") {
    try {
      const data = JSON.parse(parsed.json);
      const profile = normalizeImportedProfile(data);
      if (!profile) {
        return { ok: false, error: "JSON does not contain valid DE1 profile steps." };
      }
      return { ok: true, profile };
    } catch {
      return { ok: false, error: "Invalid JSON syntax." };
    }
  }

  try {
    const url = `https://visualizer.coffee/api/shots/${encodeURIComponent(parsed.shotId)}/profile`;
    const res = await fetch(url, {
      signal: createTimeoutSignal(6000),
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `Visualizer returned HTTP ${res.status} for shot "${parsed.shotId}". Check that the shot is public.`,
      };
    }
    const data = await res.json();
    const profile = normalizeImportedProfile(data, parsed.shotId);
    if (!profile) {
      return { ok: false, error: "Downloaded data did not contain valid profile steps." };
    }
    return { ok: true, profile };
  } catch (e: any) {
    return {
      ok: false,
      error: e?.message || "Could not reach Visualizer.coffee — check internet connection.",
    };
  }
}

/**
 * Finds the original bundled curated profile matching a title (case-insensitive).
 */
export function findBundledOriginalProfile(title?: string | null): ProfileItem | null {
  const norm = (title || "").trim().toLowerCase();
  if (!norm) return null;
  const curated = getBundledCuratedProfiles();
  return curated.find((p) => (p.title || "").trim().toLowerCase() === norm) || null;
}

/**
 * Computes human-readable step diff summary lines between original and draft steps.
 */
export function computeProfileStepDiffs(
  originalSteps: ProfileStep[],
  draftSteps: ProfileStep[]
): string[] {
  const diffs: string[] = [];
  const maxLen = Math.max(originalSteps.length, draftSteps.length);

  for (let i = 0; i < maxLen; i++) {
    const a = originalSteps[i];
    const b = draftSteps[i];
    if (!a && b) {
      diffs.push(`+ Step ${i + 1} "${b.name}" added`);
      continue;
    }
    if (a && !b) {
      diffs.push(`− Step ${i + 1} "${a.name}" removed`);
      continue;
    }
    if (!a || !b) continue;

    const changes: string[] = [];
    const pA = Number(a.pressure) || 0;
    const pB = Number(b.pressure) || 0;
    const fA = Number(a.flow) || 0;
    const fB = Number(b.flow) || 0;
    const sA = Number(a.seconds) || 0;
    const sB = Number(b.seconds) || 0;
    const tA = Number(a.temperature) || 0;
    const tB = Number(b.temperature) || 0;

    if (b.pump === "pressure" && Math.abs(pB - pA) >= 0.05) {
      changes.push(`${pA.toFixed(1)} → ${pB.toFixed(1)} bar`);
    }
    if (b.pump === "flow" && Math.abs(fB - fA) >= 0.05) {
      changes.push(`${fA.toFixed(1)} → ${fB.toFixed(1)} ml/s`);
    }
    if (Math.abs(sB - sA) >= 0.1) {
      changes.push(`${sA.toFixed(1)}s → ${sB.toFixed(1)}s`);
    }
    if (Math.abs(tB - tA) >= 0.1) {
      changes.push(`${tA.toFixed(1)}°C → ${tB.toFixed(1)}°C`);
    }

    if (changes.length > 0) {
      diffs.push(`Step ${i + 1} "${b.name || a.name}": ${changes.join(", ")}`);
    }
  }

  return diffs;
}
