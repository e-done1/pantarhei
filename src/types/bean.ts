/**
 * PantaRhei Coffee Bean & Batch Types
 * Comprehensive data model for single-user inventory, deep terroir indexing,
 * multi-varietal lots, rest calculation, and batch cloning.
 */

import { getFreezerSlowdownFactor, type FreezerEquipmentItem } from "./equipment.ts";

export interface PantaBean {
  // Identity & Core Taxonomy
  id: string;                         // Unique ID (UUID or slug)
  name: string;                       // Lot / Coffee Name (e.g. "Worka Sakaro", "El Paraiso Diego Bermudez")
  roaster: string;                    // Roaster name (e.g. "Sey", "April", "Gardelli", "Tim Wendelboe")

  // Terroir, Origin & Farming (All Indexed & Searchable)
  countryOfOrigin: string;            // Country (e.g. "Ethiopia", "Colombia", "Kenya", "Panama")
  region?: string;                    // Area / Province / Washing Station (e.g. "Gedeb, Yirgacheffe", "Cauca, Piendamo")
  farm?: string;                      // Farm / Estate / Producer / Cooperative (e.g. "Finca El Paraiso", "Worka Cooperative")
  varietal?: string | string[];       // Single variety or multiple varieties (e.g. ["SL28", "SL34"], "Kurume, Dega", "Pink Bourbon")
  process: string;                    // Processing method (e.g. "Washed", "Natural", "Honey", "Anaerobic Washed", "Thermal Shock")
  altitude?: string;                  // Single altitude or range (e.g. "2100m", "1900-2200m")
  cropYear?: string;                  // Harvest / crop year (e.g. "2024", "2023/2024")

  // Sensory & Roasting
  roastDate: string;                  // YYYY-MM-DD
  roastProfile?: "Ultra-Light/Nordic" | "Light" | "Medium-Light" | "Medium" | "Dark";
  tastingNotes: string[];             // Granular flavor descriptors e.g. ["Bergamot", "Jasmine", "Peach", "Earl Grey"]
  recommendedRestDays: number;        // Suggested degassing rest window (e.g. 14-21 days)

  // Dynamic Batch & Inventory Tracking
  batchId?: string;                   // Linked Decaid BeanBatch UUID
  totalGrams: number;                 // Starting bag weight (e.g. 250g)
  remainingGrams: number;             // Decremented automatically per shot dose
  isFrozen: boolean;                  // Freezer storage flag
  frozenDate?: string;                // Date moved to freezer (preserves rest calculation)
  freezerId?: string;                 // Linked freezer equipment ID (e.g. "freezer-std", "freezer-deep")
  freezerName?: string;               // Friendly freezer name (e.g. "Standard Freezer", "Deep Freezer")
  freezerTempC?: number;              // Cabin temperature in Celsius (e.g. -18, -40, -25)
  thawedDate?: string;                // Date taken out of freezer

  // Dial-in Defaults & Equipment Pairing
  targetDose: number;                 // e.g. 18.0g
  targetYield: number;                // e.g. 45.0g
  targetGrind: string;                // e.g. "4.2" on Philos, "1.8" on P64
  preferredProfileId?: string;        // Linked Decaid / DE1 profile hash or title
  preferredBasket?: "CB" | "NB" | string; // Preferred basket geometry
  baristaNotes?: string;              // Custom notes on puck prep, water recipe, or extraction tips
  archived?: boolean;                 // Soft-archived when bag is empty
  createdAt: string;                  // ISO timestamp
  updatedAt: string;                  // ISO timestamp
}

export interface BeanQueryOptions {
  roaster?: string;
  countryOfOrigin?: string;
  varietal?: string;                  // Matches if the lot contains this specific variety
  process?: string;
  isFrozen?: boolean;
  inStock?: boolean;
  archived?: boolean;
}

export interface RestStatusResult {
  daysSinceRoast: number;
  recommendedRestDays: number;
  daysRemainingToPeak: number;
  status: "resting" | "peak" | "aging" | "frozen";
  label: string;
  roastAgeText: string;
  daysInFreezer?: number;
  freezerAgeText?: string;
  freezerTempC?: number;
  freezerSlowdownFactor?: number;
  actualAgingDays?: number;
  actualAgeText?: string;
  storageLabel: string;
  storageMethod: "room_temperature" | "freezer";
}

/**
 * Normalizes varietal input into an array of distinct variety strings.
 * Handles string[] directly, or splits delimited strings (e.g. "SL28, SL34", "Kurume / Dega", "Caturra + Castillo").
 */
export function getVarietalsList(varietalInput?: string | string[]): string[] {
  if (!varietalInput) return [];
  if (Array.isArray(varietalInput)) {
    return varietalInput.map((v) => v.trim()).filter((v) => v.length > 0);
  }
  return varietalInput
    .split(/[,/\\+&]|(?:\band\b)/i)
    .map((v) => v.trim())
    .filter((v) => v.length > 0);
}

/**
 * Formats multiple varieties into a clean, comma-separated display string
 */
export function formatVarietals(varietalInput?: string | string[]): string {
  const list = getVarietalsList(varietalInput);
  return list.join(", ");
}

/**
 * Generates a unique UUID with fallback for standard environments
 */
export function generateUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "bean_" + Date.now().toString(36) + "_" + Math.random().toString(36).substring(2, 9);
}

/**
 * Creates a brand new coffee lot entry from scratch with standard defaults
 */
export function createNewBeanEntry(params: {
  id?: string;
  batchId?: string;
  name: string;
  roaster: string;
  countryOfOrigin?: string;
  region?: string;
  farm?: string;
  varietal?: string | string[];
  process?: string;
  altitude?: string;
  cropYear?: string;
  roastDate?: string;
  roastProfile?: "Ultra-Light/Nordic" | "Light" | "Medium-Light" | "Medium" | "Dark";
  tastingNotes?: string[];
  recommendedRestDays?: number;
  totalGrams: number;
  remainingGrams?: number;
  isFrozen?: boolean;
  frozenDate?: string;
  freezerId?: string;
  freezerName?: string;
  freezerTempC?: number;
  targetDose?: number;
  targetYield?: number;
  targetGrind?: string;
  preferredProfileId?: string;
  preferredBasket?: string;
  baristaNotes?: string;
  archived?: boolean;
  createdAt?: string;
  updatedAt?: string;
}): PantaBean {
  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];

  return {
    id: params.id || generateUUID(),
    batchId: params.batchId,
    name: params.name.trim() || "Untitled Lot",
    roaster: params.roaster.trim() || "Unknown Roaster",
    countryOfOrigin: params.countryOfOrigin?.trim() || "Single Origin",
    region: params.region?.trim() || undefined,
    farm: params.farm?.trim() || undefined,
    varietal: params.varietal || "Heirloom",
    process: params.process || "Washed",
    altitude: params.altitude?.trim() || undefined,
    cropYear: params.cropYear || now.getFullYear().toString(),
    roastDate: params.roastDate || todayStr,
    roastProfile: params.roastProfile || "Light",
    tastingNotes: params.tastingNotes || [],
    recommendedRestDays: params.recommendedRestDays ?? 14,
    totalGrams: params.totalGrams || 250,
    remainingGrams: params.remainingGrams ?? (params.totalGrams || 250),
    isFrozen: Boolean(params.isFrozen),
    frozenDate: params.isFrozen ? (params.frozenDate || todayStr) : undefined,
    freezerId: params.isFrozen ? params.freezerId : undefined,
    freezerName: params.isFrozen ? params.freezerName : undefined,
    freezerTempC: params.isFrozen ? params.freezerTempC : undefined,
    targetDose: params.targetDose ?? 18.0,
    targetYield: params.targetYield ?? 36.0,
    targetGrind: params.targetGrind || "4.0",
    preferredProfileId: params.preferredProfileId,
    preferredBasket: params.preferredBasket,
    baristaNotes: params.baristaNotes,
    archived: Boolean(params.archived),
    createdAt: params.createdAt || now.toISOString(),
    updatedAt: params.updatedAt || now.toISOString(),
  };
}

/**
 * "Clone / Edit Old Coffee as New Entry" Action
 * Duplicates an existing coffee's terroir, origin, multi-varietal array, and dial-in parameters
 * while cleanly detaching batch specifics (new UUID, new roastDate, full remaining grams, unfrozen).
 */
export function cloneBeanAsNewEntry(source: PantaBean, overrides?: Partial<PantaBean>): PantaBean {
  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];
  const newId = generateUUID();

  // Clone varietal cleanly whether array or string
  const clonedVarietal = Array.isArray(source.varietal)
    ? [...source.varietal]
    : source.varietal;

  return {
    id: newId,
    name: source.name,
    roaster: source.roaster,
    countryOfOrigin: source.countryOfOrigin,
    region: source.region,
    farm: source.farm,
    varietal: clonedVarietal,
    process: source.process,
    altitude: source.altitude,
    cropYear: overrides?.cropYear ?? source.cropYear,
    roastDate: overrides?.roastDate ?? todayStr,
    roastProfile: source.roastProfile,
    tastingNotes: [...source.tastingNotes],
    recommendedRestDays: source.recommendedRestDays,
    totalGrams: overrides?.totalGrams ?? source.totalGrams,
    remainingGrams: overrides?.remainingGrams ?? (overrides?.totalGrams ?? source.totalGrams),
    isFrozen: false,
    frozenDate: undefined,
    freezerId: undefined,
    freezerName: undefined,
    freezerTempC: undefined,
    thawedDate: undefined,
    targetDose: source.targetDose,
    targetYield: source.targetYield,
    targetGrind: source.targetGrind,
    preferredProfileId: source.preferredProfileId,
    preferredBasket: source.preferredBasket,
    baristaNotes: source.baristaNotes,
    archived: false,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    ...overrides,
    batchId: overrides?.batchId,
  };
}

/**
 * Deducts a shot's dose from a bean's remainingGrams (clamped >= 0, 0.1g precision).
 */
export function deductBeanDose(
  bean: PantaBean,
  doseGrams: number,
  nowIso = new Date().toISOString()
): PantaBean {
  const currentRemaining =
    typeof bean.remainingGrams === "number" && Number.isFinite(bean.remainingGrams)
      ? bean.remainingGrams
      : bean.totalGrams || 250;
  const safeDose = Number.isFinite(doseGrams) && doseGrams > 0 ? doseGrams : 0;
  return {
    ...bean,
    remainingGrams: Math.max(0, Math.round((currentRemaining - safeDose) * 10) / 10),
    updatedAt: nowIso,
  };
}

/**
 * Computes rest days and window status dynamically against a reference date
 */
export function calculateRestDays(
  bean: PantaBean,
  referenceDate = new Date(),
  freezersList?: FreezerEquipmentItem[]
): RestStatusResult {
  const restTarget = bean.recommendedRestDays || 14;
  const roastTime = new Date(bean.roastDate).getTime();
  const refTime = referenceDate.getTime();
  const daysSinceRoast = Math.max(0, Math.floor((refTime - roastTime) / (1000 * 60 * 60 * 24)));
  const dayUnit = daysSinceRoast === 1 ? "day" : "days";
  const roastAgeText = `${daysSinceRoast} ${dayUnit} after roast`;

  if (!bean.isFrozen) {
    const storageMethod: "room_temperature" | "freezer" = "room_temperature";
    const storageLabel = "Room Temp";
    const actualAgingDays = daysSinceRoast;
    const actualAgeText = `${daysSinceRoast}d actual`;

    if (daysSinceRoast < restTarget) {
      const daysRemaining = restTarget - daysSinceRoast;
      return {
        daysSinceRoast,
        recommendedRestDays: restTarget,
        daysRemainingToPeak: daysRemaining,
        status: "resting",
        label: `Resting (Day ${daysSinceRoast}/${restTarget} — ${daysRemaining}d to peak)`,
        roastAgeText,
        actualAgingDays,
        actualAgeText,
        storageLabel,
        storageMethod,
      };
    }

    // Peak window is restTarget up to restTarget + 28 days (~4 weeks peak)
    const peakWindowEnd = restTarget + 28;
    if (daysSinceRoast <= peakWindowEnd) {
      return {
        daysSinceRoast,
        recommendedRestDays: restTarget,
        daysRemainingToPeak: 0,
        status: "peak",
        label: `Peak Window (Day ${daysSinceRoast})`,
        roastAgeText,
        actualAgingDays,
        actualAgeText,
        storageLabel,
        storageMethod,
      };
    }

    return {
      daysSinceRoast,
      recommendedRestDays: restTarget,
      daysRemainingToPeak: 0,
      status: "aging",
      label: `Aging (Day ${daysSinceRoast})`,
      roastAgeText,
      actualAgingDays,
      actualAgeText,
      storageLabel,
      storageMethod,
    };
  }

  // Bean IS FROZEN:
  // Determine cabin temperature and freezer label
  let cabinTemp = -18;
  let freezerDisplayName = bean.freezerName || "Freezer";

  if (typeof bean.freezerTempC === "number") {
    cabinTemp = bean.freezerTempC;
  } else if (bean.freezerId && freezersList && freezersList.length > 0) {
    const matched = freezersList.find((f) => f.id === bean.freezerId);
    if (matched) {
      cabinTemp = matched.temperatureC;
      freezerDisplayName = matched.name;
    }
  }

  const slowdownFactor = getFreezerSlowdownFactor(cabinTemp);
  const frozenTime = bean.frozenDate ? new Date(bean.frozenDate).getTime() : refTime;

  // Days rested at room temperature before being placed in freezer
  const daysRestedBeforeFreezer = Math.max(0, Math.floor((Math.min(refTime, frozenTime) - roastTime) / (1000 * 60 * 60 * 24)));

  // Days elapsed in freezer
  const daysInFreezer = Math.max(0, Math.floor((refTime - Math.max(roastTime, frozenTime)) / (1000 * 60 * 60 * 24)));

  // Actual physiological aging based on storage conditions
  const actualAgingDays = Math.round((daysRestedBeforeFreezer + daysInFreezer / slowdownFactor) * 10) / 10;
  const fDayUnit = daysInFreezer === 1 ? "day" : "days";
  const freezerAgeText = `${daysInFreezer} ${fDayUnit} in freezer`;
  const actualAgeText = `${actualAgingDays}d actual`;

  const storageMethod: "room_temperature" | "freezer" = "freezer";
  const storageLabel = bean.freezerName
    ? `${freezerDisplayName} (${cabinTemp}°C)`
    : (typeof bean.freezerTempC === "number" ? `Freezer (${cabinTemp}°C)` : "Freezer");

  return {
    daysSinceRoast,
    recommendedRestDays: restTarget,
    daysRemainingToPeak: 0,
    status: "frozen",
    label: `Frozen (${freezerAgeText} · ~${actualAgeText})`,
    roastAgeText,
    daysInFreezer,
    freezerAgeText,
    freezerTempC: cabinTemp,
    freezerSlowdownFactor: slowdownFactor,
    actualAgingDays,
    actualAgeText,
    storageLabel,
    storageMethod,
  };
}

/**
 * Returns clean storage method and roast age strings for coffee cards
 */
export function getStorageAndRoastAge(
  bean: PantaBean,
  referenceDate = new Date(),
  freezersList?: FreezerEquipmentItem[]
): {
  daysSinceRoast: number;
  roastAgeText: string;
  daysInFreezer?: number;
  freezerAgeText?: string;
  freezerTempC?: number;
  freezerSlowdownFactor?: number;
  actualAgingDays?: number;
  actualAgeText?: string;
  storageMethod: "room_temperature" | "freezer";
  storageLabel: string;
  isFrozen: boolean;
} {
  const rest = calculateRestDays(bean, referenceDate, freezersList);
  return {
    daysSinceRoast: rest.daysSinceRoast,
    roastAgeText: rest.roastAgeText,
    daysInFreezer: rest.daysInFreezer,
    freezerAgeText: rest.freezerAgeText,
    freezerTempC: rest.freezerTempC,
    freezerSlowdownFactor: rest.freezerSlowdownFactor,
    actualAgingDays: rest.actualAgingDays,
    actualAgeText: rest.actualAgeText,
    storageMethod: rest.storageMethod,
    storageLabel: rest.storageLabel,
    isFrozen: !!bean.isFrozen,
  };
}

export const BEANS_STORAGE_KEY = "pantarhei_beans_inventory";

export function loadBeansFromStorage(fallback: PantaBean[] = []): PantaBean[] {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(BEANS_STORAGE_KEY) || localStorage.getItem("pantarhei_beans");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter((b: PantaBean) => b && typeof b.id === "string" && typeof b.name === "string");
      }
    }
  } catch {}
  return fallback;
}

export function saveBeansToStorage(beans: PantaBean[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(BEANS_STORAGE_KEY, JSON.stringify(beans));
  } catch {}
}

/**
 * Extracts unique coffee beans from shot history records so historical beans are never lost.
 */
export function extractBeansFromShots(
  shots: Array<{ beanId?: string; beanName?: string; roaster?: string; profileTitle?: string; timestamp?: string | number; tags?: string[] }>
): PantaBean[] {
  const map = new Map<string, PantaBean>();
  for (const s of shots) {
    const name = (s.beanName || "").trim();
    if (!name || map.has(name.toLowerCase())) continue;

    const beanId = s.beanId || `bean-${name.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;
    const roastDate = typeof s.timestamp === "string"
      ? s.timestamp.split("T")[0]
      : typeof s.timestamp === "number"
      ? new Date(s.timestamp).toISOString().split("T")[0]
      : new Date().toISOString().split("T")[0];

    const bean = createNewBeanEntry({
      id: beanId,
      name,
      roaster: s.roaster || "Decaid Synced",
      countryOfOrigin: s.roaster?.toLowerCase().includes("ethiopia") ? "Ethiopia" : "Single Origin",
      roastDate,
      totalGrams: 250,
      remainingGrams: 250,
      preferredProfileId: s.profileTitle,
      tastingNotes: s.tags && s.tags.length > 0 ? s.tags : ["Sweet", "Balanced"],
    });
    map.set(name.toLowerCase(), bean);
  }
  return Array.from(map.values());
}

