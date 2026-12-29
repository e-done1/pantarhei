/**
 * PantaRhei Profile Management & Decaid Profile Types
 *
 * Provides typed data contracts, step definitions, factories, and persistence
 * helpers for Decaid extraction profiles and custom barista profiles.
 */

export type PumpMode = "pressure" | "flow";
export type SensorTarget = "coffee" | "water";
export type TransitionType = "fast" | "smooth";
export type BeverageType = "espresso" | "filter" | "tea_portafilter" | "allonge" | "pourover" | "cleaning";

export interface ProfileStepExit {
  type: "pressure" | "flow" | "weight" | "temperature";
  condition: "over" | "under";
  value: string | number;
}

export interface ProfileStepLimiter {
  value: string | number;
  range: string | number;
}

export interface ProfileStep {
  name: string;
  temperature: string | number;
  sensor: SensorTarget;
  pump: PumpMode;
  transition: TransitionType;
  pressure: string | number;
  flow: string | number;
  seconds: string | number;
  volume: string | number;
  weight: string | number;
  exit?: ProfileStepExit;
  limiter?: ProfileStepLimiter;
}

export interface ProfileItem {
  id: string;
  title: string;
  author: string;
  category: string;
  beverage_type?: BeverageType | string;
  notes?: string;
  target_temperature?: number | string;
  tank_temperature?: number;
  target_weight?: number | string;
  target_volume?: number | string;
  target_dose?: number | string;
  steps?: ProfileStep[];
  isCustom?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export const COMMON_PROFILE_CATEGORIES = [
  "sey",
  "peony",
  "push",
  "tanat",
  "kawa",
  "filter3",
  "hmc",
  "turbo",
  "espresso",
  "flow",
  "lever",
  "filter",
  "allonge",
  "strega",
  "cleaning",
] as const;

export const COMMON_BEVERAGE_TYPES: { id: BeverageType; label: string }[] = [
  { id: "espresso", label: "Espresso" },
  { id: "filter", label: "Filter 2.0 / Pourover" },
  { id: "allonge", label: "Allongé" },
  { id: "tea_portafilter", label: "Tea / Extraction" },
  { id: "cleaning", label: "Cleaning / Rinse" },
];

/**
 * Standard 4-step modern extraction recipe for new profiles
 */
export function createDefaultProfileSteps(targetTemp: number = 93.0): ProfileStep[] {
  return [
    {
      name: "Pre-infusion",
      temperature: targetTemp.toFixed(1),
      sensor: "coffee",
      pump: "flow",
      transition: "fast",
      pressure: "3.00",
      flow: "4.0",
      seconds: "6.00",
      volume: "60.00",
      weight: "0",
      exit: {
        type: "pressure",
        condition: "over",
        value: "3.50",
      },
    },
    {
      name: "Soak / Bloom",
      temperature: targetTemp.toFixed(1),
      sensor: "coffee",
      pump: "flow",
      transition: "fast",
      pressure: "2.00",
      flow: "0.0",
      seconds: "4.00",
      volume: "0.00",
      weight: "0",
    },
    {
      name: "Ramp & Extraction",
      temperature: targetTemp.toFixed(1),
      sensor: "coffee",
      pump: "pressure",
      transition: "smooth",
      pressure: "9.00",
      flow: "2.2",
      seconds: "18.00",
      volume: "100.00",
      weight: "0",
      limiter: {
        value: "2.8",
        range: "0.5",
      },
    },
    {
      name: "Taper / Decline",
      temperature: (targetTemp - 2.0).toFixed(1),
      sensor: "coffee",
      pump: "pressure",
      transition: "smooth",
      pressure: "6.00",
      flow: "1.8",
      seconds: "8.00",
      volume: "80.00",
      weight: "0",
    },
  ];
}

/**
 * Factory for creating a fresh custom extraction profile
 */
export function createNewProfile(overrides?: Partial<ProfileItem>): ProfileItem {
  const id = `custom-profile-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const now = new Date().toISOString();
  const defaultTemp = 93.0;

  return {
    id,
    title: "New Extraction Profile",
    author: "Barista",
    category: "espresso",
    beverage_type: "espresso",
    notes: "Custom extraction profile dialed in on PantaRhei.",
    target_temperature: defaultTemp,
    target_dose: 18.0,
    target_weight: 36.0,
    target_volume: 120,
    steps: createDefaultProfileSteps(defaultTemp),
    isCustom: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

/**
 * Clone an existing profile into a new independent custom profile
 */
export function cloneProfile(source: ProfileItem, newTitle?: string): ProfileItem {
  const id = `custom-profile-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const now = new Date().toISOString();

  return {
    ...source,
    id,
    title: newTitle || `${source.title} (Copy)`,
    isCustom: true,
    steps: source.steps ? JSON.parse(JSON.stringify(source.steps)) : createDefaultProfileSteps(),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * LocalStorage Key for custom PantaRhei profiles
 */
export const CUSTOM_PROFILES_STORAGE_KEY = "pantarhei_custom_profiles";

export const CUSTOM_PROFILES_LOCAL_STORAGE_BUDGET = 1_200_000;

let cachedCustomProfiles: ProfileItem[] | null = null;
let lastPersistedCustomProfilesRaw: string | null = null;

/**
 * Compacts profiles for quota-safe localStorage persistence while preserving
 * custom barista profiles first and deduplicating by normalized title.
 */
export function compactProfilesForLocalStorage(
  profiles: ProfileItem[],
  maxCount?: number
): ProfileItem[] {
  const seen = new Set<string>();
  const deduped: ProfileItem[] = [];
  for (const p of profiles) {
    if (!p || !p.title) continue;
    const key = p.title.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(
      p.notes && p.notes.length > 400
        ? { ...p, notes: `${p.notes.slice(0, 397)}...` }
        : p
    );
  }
  if (typeof maxCount === "number" && deduped.length > maxCount) {
    const ordered = [
      ...deduped.filter((p) => p.isCustom),
      ...deduped.filter((p) => !p.isCustom),
    ];
    return ordered.slice(0, maxCount);
  }
  return deduped;
}

/**
 * Load custom profiles from memory cache (when synced profiles exceed localStorage
 * quota) or local storage with error safety.
 */
export function loadCustomProfilesFromStorage(): ProfileItem[] {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(CUSTOM_PROFILES_STORAGE_KEY) : null;
    if (cachedCustomProfiles && raw !== null && raw === lastPersistedCustomProfilesRaw) {
      return cachedCustomProfiles;
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    cachedCustomProfiles = list;
    lastPersistedCustomProfilesRaw = raw;
    return list;
  } catch (err) {
    console.warn("[PantaRhei] Failed to load custom profiles from storage:", err);
    return cachedCustomProfiles || [];
  }
}

/**
 * Save custom profiles to memory cache (keeping all synced profiles live) and
 * progressively compact for WebView localStorage quota safety.
 */
export function saveCustomProfilesToStorage(profiles: ProfileItem[]): void {
  cachedCustomProfiles = profiles;
  if (typeof window === "undefined") return;

  const tiers: Array<() => ProfileItem[]> = [
    () => profiles,
    () => compactProfilesForLocalStorage(profiles),
    () => compactProfilesForLocalStorage(profiles, 80),
    () => compactProfilesForLocalStorage(profiles, 40),
    () => compactProfilesForLocalStorage(profiles.filter((p) => p.isCustom)),
  ];

  let lastErr: any = null;
  for (let i = 0; i < tiers.length; i++) {
    try {
      const json = JSON.stringify(tiers[i]());
      if (i === 0 && json.length > CUSTOM_PROFILES_LOCAL_STORAGE_BUDGET) {
        continue;
      }
      localStorage.setItem(CUSTOM_PROFILES_STORAGE_KEY, json);
      lastPersistedCustomProfilesRaw = json;
      return;
    } catch (err) {
      lastErr = err;
    }
  }

  console.error("[PantaRhei] Failed to save custom profiles to storage:", lastErr);
}

export const RECENT_PROFILES_STORAGE_KEY = "pantarhei_recent_profiles";

export interface RecentProfileEntry {
  title: string;
  timestamp: number;
}

export function compareProfileTitlesAZ(
  a: Pick<ProfileItem, "title">,
  b: Pick<ProfileItem, "title">
): number {
  return (a.title || "").trim().localeCompare((b.title || "").trim(), undefined, {
    sensitivity: "base",
    numeric: true,
  });
}

/**
 * Deduplicates profile library keeping custom/Decaid profiles first and skipping
 * curated entries whose trimmed lowercase title already exists.
 */
export function deduplicateProfileLibrary(
  customProfiles: ProfileItem[],
  curatedProfiles: ProfileItem[]
): ProfileItem[] {
  const seen = new Set<string>();
  const combined: ProfileItem[] = [];
  for (const p of [...customProfiles, ...curatedProfiles]) {
    if (!p || typeof p.title !== "string") continue;
    const key = p.title.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    combined.push(p);
  }
  return combined;
}

export function mergeRecentProfileUsage(
  existing: RecentProfileEntry[],
  incoming: RecentProfileEntry[],
  maxEntries: number = 24
): RecentProfileEntry[] {
  const map = new Map<string, RecentProfileEntry>();
  for (const raw of [...existing, ...incoming]) {
    if (!raw || typeof raw.title !== "string") continue;
    const title = raw.title.trim();
    if (!title) continue;
    const key = title.toLowerCase();
    const ts = typeof raw.timestamp === "number" && Number.isFinite(raw.timestamp) ? raw.timestamp : 0;
    const prev = map.get(key);
    if (!prev || ts >= prev.timestamp) {
      map.set(key, {
        title: prev && prev.timestamp > ts ? prev.title : title,
        timestamp: Math.max(prev?.timestamp ?? 0, ts),
      });
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.timestamp - a.timestamp || compareProfileTitlesAZ(a, b))
    .slice(0, maxEntries);
}

export function loadRecentProfileUsage(): RecentProfileEntry[] {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(RECENT_PROFILES_STORAGE_KEY) : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const normalized: RecentProfileEntry[] = [];
    parsed.forEach((item, idx) => {
      if (typeof item === "string" && item.trim()) {
        normalized.push({ title: item.trim(), timestamp: Math.max(1, parsed.length - idx) });
      } else if (item && typeof item.title === "string" && item.title.trim()) {
        normalized.push({
          title: item.title.trim(),
          timestamp:
            typeof item.timestamp === "number" && Number.isFinite(item.timestamp)
              ? item.timestamp
              : Math.max(1, parsed.length - idx),
        });
      }
    });
    return mergeRecentProfileUsage([], normalized);
  } catch {
    return [];
  }
}

export function saveRecentProfileUsage(entries: RecentProfileEntry[]): void {
  try {
    if (typeof window !== "undefined") {
      localStorage.setItem(RECENT_PROFILES_STORAGE_KEY, JSON.stringify(entries));
    }
  } catch {}
}

export function recordRecentProfileUsage(
  title: string,
  timestamp: number = Date.now(),
  maxEntries: number = 24
): RecentProfileEntry[] {
  const trimmed = title.trim();
  if (!trimmed) return loadRecentProfileUsage();
  const updated = mergeRecentProfileUsage(
    loadRecentProfileUsage(),
    [{ title: trimmed, timestamp }],
    maxEntries
  );
  saveRecentProfileUsage(updated);
  return updated;
}

/**
 * Resolves genuinely most-recently-used profiles (capped at maxCount, never backfilled with unused/dummy profiles).
 */
export function resolveRecentProfiles(params: {
  allProfiles: ProfileItem[];
  shots?: Array<{ profileTitle?: string; timestamp?: number }>;
  recentUsage?: RecentProfileEntry[];
  activeProfileTitle?: string;
  maxCount?: number;
  includeHidden?: boolean;
  hiddenProfileIds?: Set<string>;
}): ProfileItem[] {
  const {
    allProfiles,
    shots = [],
    recentUsage = [],
    activeProfileTitle,
    maxCount = 6,
    includeHidden = false,
    hiddenProfileIds,
  } = params;

  const usageMap = new Map<string, number>();
  for (const entry of recentUsage) {
    const key = (entry.title || "").trim().toLowerCase();
    if (!key) continue;
    const ts = typeof entry.timestamp === "number" && Number.isFinite(entry.timestamp) ? entry.timestamp : 0;
    const prev = usageMap.get(key);
    if (prev === undefined || ts > prev) {
      usageMap.set(key, ts);
    }
  }
  for (const shot of shots) {
    const key = (shot.profileTitle || "").trim().toLowerCase();
    if (!key) continue;
    const ts = typeof shot.timestamp === "number" && Number.isFinite(shot.timestamp) ? shot.timestamp : 0;
    const prev = usageMap.get(key);
    if (prev === undefined || ts > prev) {
      usageMap.set(key, ts);
    }
  }
  const activeKey = (activeProfileTitle || "").trim().toLowerCase();
  if (activeKey && !usageMap.has(activeKey)) {
    usageMap.set(activeKey, Date.now());
  }

  if (usageMap.size === 0) return [];

  const profileByTitle = new Map<string, ProfileItem>();
  for (const p of allProfiles) {
    if (!p?.title) continue;
    if (!includeHidden && hiddenProfileIds?.has(p.id)) continue;
    const key = p.title.trim().toLowerCase();
    if (!profileByTitle.has(key)) {
      profileByTitle.set(key, p);
    }
  }

  return Array.from(usageMap.entries())
    .map(([key, ts]) => ({ profile: profileByTitle.get(key), ts }))
    .filter((entry): entry is { profile: ProfileItem; ts: number } => Boolean(entry.profile))
    .sort((a, b) => b.ts - a.ts || compareProfileTitlesAZ(a.profile, b.profile))
    .slice(0, maxCount)
    .map((entry) => entry.profile);
}

/**
 * Generate a safe, standard filename for saving to profiles or profiles_v2
 */
export function generateProfileFilename(title: string, extension: "json" | "tcl"): string {
  if (extension === "json") {
    const sanitized = title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    return `${sanitized || "custom_profile"}.json`;
  } else {
    // Legacy DE1 .tcl filename: keeps spaces and readable title
    const sanitized = title
      .trim()
      .replace(/[<>:"/\\|?*]/g, "")
      .replace(/\s+/g, " ")
      .toLowerCase();
    return `${sanitized || "custom_profile"}.tcl`;
  }
}

/**
 * Serializes a PantaRhei Profile into standard Decaid v2 JSON format
 * Matches Decaid's defaultProfiles/*.json structure.
 */
/**
 * Clamps DE1 water-tank preheat temperature to valid operating range (0 or < 70°C).
 * High values (>= 70°C, mistakenly copied from brew temperature) make DE1 firmware
 * enter `heatWaterTank` and run the pump continuously during warmup.
 */
export function sanitizeTankTemperature(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 && num < 70 ? num : 0;
}

export function serializeToDecaidV2(profile: ProfileItem): Record<string, any> {
  const steps = (profile.steps || createDefaultProfileSteps()).map((step) => ({
    name: step.name || "Step",
    temperature: String(step.temperature || profile.target_temperature || "93.0"),
    sensor: step.sensor || "coffee",
    pump: step.pump || "pressure",
    transition: step.transition || "smooth",
    pressure: String(step.pressure || "0"),
    flow: String(step.flow || "0"),
    seconds: String(step.seconds || "10"),
    volume: String(step.volume || "0"),
    weight: String(step.weight || "0"),
    ...(step.exit ? { exit: step.exit } : {}),
    ...(step.limiter ? { limiter: step.limiter } : {}),
  }));

  return {
    version: "2",
    title: profile.title.trim() || "Untitled Profile",
    author: profile.author?.trim() || "Barista",
    notes: profile.notes?.trim() || "",
    beverage_type: profile.beverage_type || "espresso",
    steps,
    tank_temperature: String(sanitizeTankTemperature(profile.tank_temperature)),
    target_weight: String(profile.target_weight || "36"),
    target_volume: String(profile.target_volume || "0"),
    target_volume_count_start: "0",
    legacy_profile_type: "settings_2c",
    type: "advanced",
    lang: "",
    hidden: "",
    reference_file: "",
    changes_since_last_espresso: "",
  };
}

/**
 * Strips legacy TCL fields and enforces Decaid OpenAPI schemas
 * (rest_v1.yml#/components/schemas/Profile & ProfileStep) before PUT /workflow or POST /profiles.
 */
const VALID_BEVERAGE_TYPES = new Set([
  "espresso",
  "calibrate",
  "cleaning",
  "manual",
  "pourover",
]);

function toFiniteNumber(val: unknown, fallback = 0): number {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

export function sanitizeProfileForRea(
  profileData: Record<string, any>,
  sourceProfile?: ProfileItem
): Record<string, any> {
  const profile = JSON.parse(JSON.stringify(profileData));
  profile.version = String(profile.version || "2");

  const explicitTankTemp =
    sourceProfile?.tank_temperature ??
    (profile._explicitTankTemp !== undefined ? profile._explicitTankTemp : undefined);
  delete profile._explicitTankTemp;

  for (const k of [
    "type",
    "legacy_profile_type",
    "lang",
    "hidden",
    "reference_file",
    "changes_since_last_espresso",
  ]) {
    delete profile[k];
  }

  // Enforce Profile.beverage_type enum
  const rawBev = String(profile.beverage_type || "espresso").toLowerCase();
  profile.beverage_type = VALID_BEVERAGE_TYPES.has(rawBev) ? rawBev : "espresso";

  // Coerce Profile top-level numeric/integer fields per rest_v1.yml
  if (profile.target_weight !== undefined && profile.target_weight !== null) {
    profile.target_weight = toFiniteNumber(profile.target_weight, 36);
  }
  if (profile.target_volume !== undefined && profile.target_volume !== null) {
    profile.target_volume = toFiniteNumber(profile.target_volume, 0);
  }
  profile.target_volume_count_start = Math.trunc(
    toFiniteNumber(profile.target_volume_count_start, 0)
  );

  // tank_temperature is the water-tank preheat setpoint (typically 0), NOT brew temperature
  if (explicitTankTemp !== undefined && explicitTankTemp !== null) {
    profile.tank_temperature = sanitizeTankTemperature(explicitTankTemp);
  } else {
    profile.tank_temperature = sanitizeTankTemperature(profile.tank_temperature);
  }

  if (Array.isArray(profile?.steps)) {
    for (const step of profile.steps) {
      step.pump = step.pump === "flow" ? "flow" : "pressure";
      step.transition = step.transition === "smooth" ? "smooth" : "fast";
      step.sensor = step.sensor === "water" ? "water" : "coffee";

      step.temperature = toFiniteNumber(step.temperature, 93);
      step.seconds = toFiniteNumber(step.seconds, 10);
      step.volume = toFiniteNumber(step.volume, 0);
      if (step.weight !== undefined && step.weight !== null && step.weight !== "") {
        step.weight = toFiniteNumber(step.weight, 0);
      } else {
        delete step.weight;
      }

      if (step.pump === "flow") {
        step.flow = toFiniteNumber(step.flow, 0);
        delete step.pressure;
      } else {
        step.pressure = toFiniteNumber(step.pressure, 0);
        delete step.flow;
      }

      if (step.limiter) {
        const limVal = toFiniteNumber(step.limiter.value, 0);
        if (limVal <= 0) {
          delete step.limiter;
        } else {
          step.limiter = {
            value: limVal,
            range: toFiniteNumber(step.limiter.range, 1.0),
          };
        }
      }

      if (step.exit) {
        if (step.exit.type !== "pressure" && step.exit.type !== "flow") {
          delete step.exit;
        } else {
          step.exit = {
            type: step.exit.type,
            condition: step.exit.condition === "under" ? "under" : "over",
            value: toFiniteNumber(step.exit.value, 0),
          };
        }
      }
    }
  }

  return profile;
}

/**
 * Serializes a PantaRhei Profile into Decent DE1 legacy TCL format
 * Suitable for saving to the legacy `profiles` directory
 */
export function serializeToDecaidTcl(profile: ProfileItem): string {
  const escapeTcl = (val: string | number | undefined): string => {
    if (val === undefined || val === null) return "{}";
    const str = String(val);
    if (str.includes(" ") || str.includes("{") || str.includes("}") || str === "") {
      return `{${str.replace(/[{}]/g, "")}}`;
    }
    return str;
  };

  const stepsTcl = (profile.steps || createDefaultProfileSteps()).map((step) => {
    const hasExit = Boolean(step.exit);
    const exitIf = hasExit ? 1 : 0;
    const exitType = step.exit ? `${step.exit.type}_${step.exit.condition}` : "";
    const exitVal = step.exit ? step.exit.value : "0";

    const parts = [
      `exit_if ${exitIf}`,
      `flow ${step.flow || 0}`,
      `volume ${step.volume || 0}`,
      `transition ${step.transition || "smooth"}`,
      `temperature ${step.temperature || profile.target_temperature || 93.0}`,
      `weight ${step.weight || 0}`,
      `name {${String(step.name || "Step").replace(/[{}]/g, "")}}`,
      `pressure ${step.pressure || 0}`,
      `sensor ${step.sensor || "coffee"}`,
      `pump ${step.pump || "pressure"}`,
      `seconds ${step.seconds || 10}`,
    ];

    if (hasExit) {
      parts.push(`exit_type ${exitType}`);
      if (step.exit?.type === "pressure") parts.push(`exit_pressure_${step.exit.condition} ${exitVal}`);
      if (step.exit?.type === "flow") parts.push(`exit_flow_${step.exit.condition} ${exitVal}`);
    }

    return `{${parts.join(" ")}}`;
  });

  const lines = [
    `advanced_shot {${stepsTcl.join(" ")}}`,
    `author ${escapeTcl(profile.author || "Barista")}`,
    `beverage_type ${escapeTcl(profile.beverage_type || "espresso")}`,
    `espresso_temperature ${profile.target_temperature || 93.0}`,
    `final_desired_shot_volume ${profile.target_volume || 0}`,
    `final_desired_shot_weight ${profile.target_weight || 36.0}`,
    `profile_notes ${escapeTcl(profile.notes || "")}`,
    `profile_title ${escapeTcl(profile.title || "Untitled Profile")}`,
  ];

  return lines.join("\n") + "\n";
}

