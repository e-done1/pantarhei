/**
 * PantaRhei Legacy Migration & Folder Sync Service
 *
 * Imports past shot history and extraction profiles from:
 * 1. Decaid Gateway REST API (/api/v1/profiles, /api/v1/shots)
 * 2. Original de1app folders ('history/' containing .shot files, 'profiles/' & 'profiles2/' containing .tcl files)
 * 3. Exported Decaid v2 JSON profiles and shot archives
 *
 * Strict Deduplication Guarantee:
 * Profiles from 'profiles2/' take priority over 'profiles/' to prevent duplicate
 * profile tiles in the Profile Drawer (PL presentation).
 */

import type { ProfileItem, ProfileStep, RecentProfileEntry } from "../types/profile.ts";
import type { ShotRecord } from "../types/shot.ts";
import type { ActiveEquipmentSelection } from "../types/equipment.ts";
import type { PantaBean, BeanBatchSummary } from "../types/bean.ts";
import {
  createNewBeanEntry,
  deductBeanDose,
  normalizeScaScore,
  normalizeSingleDosePortions,
} from "../types/bean.ts";
import type { TelemetryPoint } from "./telemetrySimulator.ts";
import { computePuckResistance } from "../utils/graphAnalytics.ts";
import { normalizeShotKey } from "../types/backup.ts";

function createTimeoutSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== "undefined" && typeof (AbortSignal as any).timeout === "function") {
    return (AbortSignal as any).timeout(ms);
  }
  if (typeof AbortController !== "undefined") {
    const controller = new AbortController();
    setTimeout(() => {
      try {
        controller.abort();
      } catch {
        // ignore
      }
    }, ms);
    return controller.signal;
  }
  return undefined;
}

export interface ProfileDeduplicationResult {
  uniqueProfiles: ProfileItem[];
  duplicateCount: number;
  profiles2OverridesCount: number;
  skippedExistingCount: number;
}

export interface ShotDeduplicationResult {
  uniqueShots: ShotRecord[];
  duplicateCount: number;
  skippedExistingCount: number;
}

export interface DecaidDiscoveredEquipment {
  grinders: string[];
  burrs: string[];
  baskets: string[];
  scales: string[];
  tampers: string[];
  distributors: string[];
}

export interface DecaidGatewaySyncResult {
  profiles: ProfileItem[];
  shots: ShotRecord[];
  beans: PantaBean[];
  equipment: DecaidDiscoveredEquipment;
  activeEquipment?: Partial<ActiveEquipmentSelection>;
  latestShot?: ShotRecord;
  latestShotProfileSteps?: ProfileStep[];
  recentProfiles?: RecentProfileEntry[];
  activeBean?: PantaBean;
  activeProfileTitle?: string;
  activeDose?: number;
  activeTargetYield?: number;
}

export interface MigrationBatchResult {
  importedProfiles: ProfileItem[];
  importedShots: ShotRecord[];
  profileStats: {
    totalParsed: number;
    uniqueAdded: number;
    duplicateCount: number;
    profiles2OverridesCount: number;
  };
  shotStats: {
    totalParsed: number;
    uniqueAdded: number;
    duplicateCount: number;
  };
  beans?: PantaBean[];
  equipment?: DecaidDiscoveredEquipment;
}

// -------------------------------------------------------------
// Terroir & Equipment Context Parsers
// -------------------------------------------------------------

export interface ParsedCoffeeDetails {
  name: string;
  roaster: string;
  countryOfOrigin: string;
  region?: string;
  process: string;
  varietal?: string[];
  altitude?: string;
}

export function parseCoffeeDetails(coffeeName?: string, roaster?: string): ParsedCoffeeDetails {
  if (!coffeeName || !coffeeName.trim()) {
    return {
      name: "Imported Coffee",
      roaster: (roaster && roaster.trim()) || "Unknown Roaster",
      countryOfOrigin: "Single Origin",
      process: "Washed",
    };
  }
  const raw = coffeeName.trim();

  // Known coffee origin countries
  const countries = [
    "Ethiopia", "Kenya", "Colombia", "Panama", "Guatemala", "Costa Rica",
    "Brazil", "Rwanda", "Burundi", "Honduras", "El Salvador", "Indonesia",
    "Yemen", "Ecuador", "Peru", "Mexico", "Tanzania", "Uganda"
  ];
  const country = countries.find((c) => new RegExp(`\\b${c}\\b`, "i").test(raw)) || "Single Origin";

  // Known processing methods
  const processes = [
    "Anaerobic Natural", "Anaerobic Washed", "Thermal Shock", "Double Fermentation",
    "Washed", "Natural", "Honey", "Wet Hulled"
  ];
  let process = "Washed";
  for (const p of processes) {
    if (new RegExp(`\\b${p}\\b`, "i").test(raw)) {
      process = p;
      break;
    }
  }

  // Altitude extraction (e.g. "1,900 - 2,300 masl", "2100m")
  const altMatch = raw.match(/([0-9,.\s-]+)\s*(?:masl|m\.a\.s\.l|m\b)/i);
  const altitude = altMatch ? altMatch[0].replace(/^[^0-9]+/, "").trim() : undefined;

  // Varietals extraction
  const varietalKeywords = [
    "Heirloom", "SL28", "SL34", "Ruiru11", "Batian", "Geisha", "Gesha",
    "Pink Bourbon", "Red Bourbon", "Yellow Bourbon", "Bourbon", "Caturra",
    "Castillo", "Typica", "Pacamara", "Catuai", "Kurume", "Dega", "Sidra",
    "Wush Wush", "Java"
  ];
  const foundVarietals = varietalKeywords.filter((v) => new RegExp(`\\b${v}\\b`, "i").test(raw));

  // Region / Area extraction
  const regionKeywords = [
    "Guji", "Yirgacheffe", "Sidama", "Nyeri", "Kirinyaga", "Inoi",
    "Hambela Wamena", "Hambela", "Huila", "Cauca", "Antioquia", "Boquete", "Tarrazu"
  ];
  const foundRegion = regionKeywords.find((r) => new RegExp(`\\b${r}\\b`, "i").test(raw));

  // Clean Lot Name (first segments before process/country/varietals)
  const segments = raw.split(/,\s*/);
  let name = segments[0] || "Imported Coffee";
  if (
    segments.length > 1 &&
    !processes.some((p) => segments[1].toLowerCase().includes(p.toLowerCase())) &&
    !countries.some((c) => segments[1].toLowerCase().includes(c.toLowerCase())) &&
    !varietalKeywords.some((v) => segments[1].toLowerCase().includes(v.toLowerCase()))
  ) {
    name = `${segments[0]}, ${segments[1]}`;
  }

  return {
    name: name.trim(),
    roaster: (roaster && roaster.trim()) || "Unknown Roaster",
    countryOfOrigin: country,
    region: foundRegion,
    process,
    varietal: foundVarietals.length > 0 ? foundVarietals : undefined,
    altitude,
  };
}

export interface ParsedEquipmentDetails {
  grinder?: string;
  burrs?: string;
  basket?: string;
  scale?: string;
  grindSetting: string;
  tampers: string[];
  distributors: string[];
}

export function parseEquipmentDetails(
  grinderModel?: string,
  grinderSetting?: string,
  scaleModel?: string
): ParsedEquipmentDetails {
  let grinder = grinderModel ? grinderModel.trim() : undefined;
  let burrs: string | undefined = undefined;
  let grind = "2.0";
  let basket: string | undefined = undefined;
  const tampers: string[] = [];
  const distributors: string[] = [];

  if (grinder) {
    // Normalize known typos like "Laom" -> "Lagom"
    grinder = grinder.replace(/\bLaom\b/gi, "Lagom");
    const burrMatch = grinder.match(/with\s+(.+)$/i);
    if (burrMatch) {
      burrs = burrMatch[1].replace(/burrs?$/i, "").trim();
      grinder = grinder.replace(/\s+with\s+.+$/i, "").trim();
    }
  }

  if (grinderSetting) {
    const s = grinderSetting.trim();

    // 1. Extract numeric grind setting (leading number or number followed by grind/setting)
    const grindMatch = s.match(/^\s*([0-9]+(?:\.[0-9]+)?)/i) || s.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:grind|setting)?/i);
    if (grindMatch) grind = grindMatch[1];

    // 2. Extract leveler / distributor (e.g. "6.5 mm spacers on leveler")
    const levelerMatch = s.match(/([^,+]+leveler[^,+]*|[^,+]*spacers[^,+]*)/i);
    if (levelerMatch) {
      distributors.push(levelerMatch[1].trim());
    }

    // 3. Extract tamper (e.g. "Bravo Tamper", "Decent Tamper")
    const tamperMatch = s.match(/([^,+]+tamper[^,+]*)/i);
    if (tamperMatch) {
      tampers.push(tamperMatch[1].trim());
    }

    // 4. Extract basket (e.g. "HE basket", "IMS 18g", "Wafo Spirit")
    const basketMatch = s.match(/([^,+]+basket[^,+]*|\b(?:HE|VST|IMS|Wafo|Decent\s+[CN]B)\b[^,+]*)/i);
    if (basketMatch) {
      let bStr = basketMatch[1].trim();
      if (/^HE\s*basket$/i.test(bStr)) bStr = "HE Basket";
      basket = bStr;
    }
  }

  return {
    grinder,
    burrs,
    basket: basket || (grinder ? "HE Basket" : undefined),
    scale: scaleModel || undefined,
    grindSetting: grind,
    tampers,
    distributors,
  };
}

// -------------------------------------------------------------
// Title & Key Normalization
// -------------------------------------------------------------

export function normalizeProfileTitle(title: string): string {
  if (!title) return "";
  const ascii = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "")
    .trim();
  if (ascii) return ascii;
  return title.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Extracts balanced brace { ... } block for a given keyword
 */
export function extractBracedBlock(text: string, keyword: string): string | null {
  const idx = text.indexOf(keyword);
  if (idx === -1) return null;
  const startBrace = text.indexOf("{", idx + keyword.length);
  if (startBrace === -1) return null;

  let depth = 1;
  let i = startBrace + 1;
  while (i < text.length && depth > 0) {
    if (text[i] === "\\") {
      i += 2;
      continue;
    }
    if (text[i] === "{") depth++;
    else if (text[i] === "}") depth--;
    i++;
  }
  if (depth === 0) {
    return text.substring(startBrace + 1, i - 1);
  }
  return null;
}

/**
 * Extracts top-level braced { ... } items from a block
 */
export function extractTopLevelBracedItems(block: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < block.length; i++) {
    if (block[i] === "\\") {
      i += 1;
      continue;
    }
    if (block[i] === "{") {
      if (depth === 0) start = i + 1;
      depth++;
    } else if (block[i] === "}") {
      depth--;
      if (depth === 0 && start !== -1) {
        items.push(block.substring(start, i));
        start = -1;
      }
    }
  }
  return items;
}

let parsedProfileSeq = 0;

// -------------------------------------------------------------
// TCL / JSON Profile Parser
// -------------------------------------------------------------

// -------------------------------------------------------------
// Decaid v2 JSON & Gateway Object Parsers
// -------------------------------------------------------------

export function parseDecaidProfile(item: any): ProfileItem | null {
  if (!item) return null;
  const p = item.profile || item;
  if (!p || (!p.title && !p.name)) return null;

  const title = String(p.title || p.name || "Imported Profile").trim();
  const notes = String(p.notes || "").trim();
  const author = String(p.author || "Decent").trim();
  const beverage_type = p.beverage_type || "espresso";
  const rawTankTemp =
    typeof p.tank_temperature === "number"
      ? p.tank_temperature
      : p.tank_temperature !== undefined && !isNaN(Number(p.tank_temperature))
      ? Number(p.tank_temperature)
      : 0;
  const tank_temperature = rawTankTemp > 0 && rawTankTemp < 70 ? rawTankTemp : 0;
  const target_temperature = Number(
    p.target_temperature ||
      p.steps?.[0]?.temperature ||
      (rawTankTemp >= 70 ? rawTankTemp : 0) ||
      93.0
  );
  const target_weight = Number(p.target_weight || p.final_desired_shot_weight || 36.0);
  const target_volume = Number(p.target_volume || 0);

  const steps: ProfileStep[] = Array.isArray(p.steps)
    ? p.steps.map((st: any) => ({
        name: st.name || "Extraction Step",
        pump: st.pump === "flow" ? "flow" : "pressure",
        transition: st.transition === "smooth" ? "smooth" : "fast",
        sensor: st.sensor === "water" ? "water" : "coffee",
        pressure: String(st.pressure ?? 0),
        flow: String(st.flow ?? 0),
        temperature: String(st.temperature ?? target_temperature),
        seconds: String(st.seconds ?? 10),
        volume: String(st.volume ?? 0),
        weight: String(st.weight ?? 0),
        exit: st.exit || undefined,
        limiter: st.limiter || undefined,
      }))
    : [];

  return {
    id: item.id || `profile-${normalizeProfileTitle(title)}-${Date.now()}`,
    title,
    author,
    category: beverage_type === "filter" ? "filter" : "custom",
    beverage_type,
    notes,
    target_temperature,
    tank_temperature,
    target_weight,
    target_volume,
    steps: steps.length > 0 ? steps : undefined,
    isCustom: true,
    createdAt: item.createdAt || new Date().toISOString(),
    updatedAt: item.updatedAt || new Date().toISOString(),
  };
}

export function parseDecaidShot(item: any): ShotRecord | null {
  if (!item) return null;

  // 1. Direct PantaRhei ShotRecord format
  const isDirectShotRecord = item.beanName !== undefined && item.profileTitle !== undefined;
  if (isDirectShotRecord) {
    return {
      id: item.id || `shot-${item.timestamp || Date.now()}`,
      timestamp: item.timestamp || Date.now(),
      dateFormatted: item.dateFormatted || new Date(item.timestamp || Date.now()).toLocaleDateString(),
      beanId: item.beanId || "bean-imported",
      beanName: item.beanName || "Imported Coffee",
      roaster: item.roaster || "Unknown Roaster",
      countryOfOrigin: item.countryOfOrigin,
      process: item.process,
      roastDate: item.roastDate,
      profileTitle: item.profileTitle || "Imported Profile",
      profileId: item.profileId,
      targetDose: item.targetDose || item.actualDose || 18.0,
      targetYield: item.targetYield || item.actualYield || 36.0,
      grindSetting: String(item.grindSetting || "4.0"),
      basket: item.basket || "CB",
      waterTemperature: item.waterTemperature || 93.0,
      equipment: item.equipment,
      actualDose: item.actualDose || 18.0,
      actualYield: item.actualYield || 36.0,
      ratio: item.ratio || (item.actualYield && item.actualDose ? Math.round((item.actualYield / item.actualDose) * 100) / 100 : 2.0),
      durationSeconds: item.durationSeconds || 28.0,
      peakPressure: item.peakPressure || 9.0,
      avgPressure: item.avgPressure || 6.5,
      avgFlow: item.avgFlow || 2.0,
      tds: item.tds,
      ey: item.ey,
      channelDetected: Boolean(item.channelDetected),
      channelCount: item.channelCount || 0,
      rating: item.rating || 8.0,
      tags: Array.isArray(item.tags) ? item.tags : ["Imported"],
      baristaNotes: item.baristaNotes || "",
      telemetry: Array.isArray(item.telemetry) ? item.telemetry : [],
    };
  }

  // 2. Decaid Gateway Shot structure: { id, timestamp, workflow: { name, profile, context }, annotations: { ... } }
  const ctx = item.workflow?.context || {};
  const annotations = item.annotations || {};

  const rawTimestamp = item.timestamp ? Date.parse(item.timestamp) : Date.now();
  const timestamp = isNaN(rawTimestamp) ? Date.now() : rawTimestamp;
  const dateFormatted = new Date(timestamp).toLocaleDateString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const coffee = parseCoffeeDetails(ctx.coffeeName, ctx.coffeeRoaster);
  const eq = parseEquipmentDetails(ctx.grinderModel, ctx.grinderSetting);
  const extras = annotations.extras || {};
  const ctxExtras = ctx.extras || {};
  const extraEq = extras.equipment || {};
  const extraEquipmentNames: string[] = Array.isArray(extras.equipmentNames)
    ? extras.equipmentNames.map(String)
    : [];
  const basketFromExtras =
    extras.basketName || ctxExtras.basketName || extraEq.basket || eq.basket;
  const grinderFromShot = extraEq.grinder || eq.grinder;
  const burrsFromShot = ctx.grinderBurrs || extraEq.burrs || eq.burrs;
  const tampersFromShot: string[] = Array.isArray(extraEq.tampers) && extraEq.tampers.length > 0
    ? extraEq.tampers
    : extraEquipmentNames.filter((n) => n.toLowerCase().includes("tamper")).length > 0
    ? extraEquipmentNames.filter((n) => n.toLowerCase().includes("tamper"))
    : eq.tampers;

  const targetDose = Number(ctx.targetDoseWeight || annotations.actualDoseWeight || 18.0);
  const targetYield = Number(ctx.targetYield || annotations.actualYield || 36.0);
  const actualDose = Number(annotations.actualDoseWeight || ctx.targetDoseWeight || 18.0);
  const actualYield = Number(annotations.actualYield || ctx.targetYield || 36.0);
  const ratio = actualDose > 0 ? Math.round((actualYield / actualDose) * 100) / 100 : 2.0;

  const profileTitle = item.workflow?.name || item.workflow?.profile?.title || "Decent Profile";
  const profileId = item.workflow?.id;

  const extraTags = Array.isArray(extras.tags) ? extras.tags.map(String) : [];
  const tags: string[] = extraTags.length > 0
    ? extraTags
    : [
        "Imported from Decaid",
        coffee.countryOfOrigin,
        coffee.process,
        coffee.roaster,
        grinderFromShot,
        burrsFromShot,
        basketFromExtras,
        ...tampersFromShot,
      ].filter(Boolean) as string[];

  const baristaNotesParts: string[] = [];
  if (annotations.espressoNotes) {
    baristaNotesParts.push(String(annotations.espressoNotes));
  } else {
    if (ctx.baristaName) baristaNotesParts.push(`Barista: ${ctx.baristaName}`);
    if (ctx.drinkerName) baristaNotesParts.push(`Drinker: ${ctx.drinkerName}`);
    if (ctx.grinderSetting) baristaNotesParts.push(`Prep: ${ctx.grinderSetting}`);
  }

  return {
    id: item.id || `decaid-${timestamp}`,
    timestamp,
    dateFormatted,
    beanId: String(ctxExtras.beanId || ctx.beanBatchId || `bean-${normalizeProfileTitle(coffee.name)}`),
    ...(typeof ctx.beanBatchId === "string" && ctx.beanBatchId.trim()
      ? { beanBatchId: ctx.beanBatchId.trim() }
      : {}),
    beanName: coffee.name,
    roaster: coffee.roaster,
    countryOfOrigin: coffee.countryOfOrigin,
    process: coffee.process,
    profileTitle,
    profileId,
    targetDose,
    targetYield,
    grindSetting: eq.grindSetting,
    basket: basketFromExtras || "CB",
    waterTemperature: 93.0,
    equipment: {
      grinder: grinderFromShot,
      burrs: burrsFromShot,
      basket: basketFromExtras,
      scale: extraEq.scale || eq.scale,
      tampers: tampersFromShot,
      distributors: Array.isArray(extraEq.distributors) ? extraEq.distributors : eq.distributors,
      wdt: Array.isArray(extraEq.wdt) ? extraEq.wdt : [],
      rdt: Array.isArray(extraEq.rdt) ? extraEq.rdt : [],
    },
    actualDose,
    actualYield,
    ratio,
    durationSeconds: 28.0,
    peakPressure: 9.0,
    avgPressure: 6.5,
    avgFlow: 2.0,
    channelDetected: false,
    channelCount: 0,
    rating: annotations.enjoyment ? Number(annotations.enjoyment) : 8.5,
    tds: annotations.drinkTds ? Number(annotations.drinkTds) : undefined,
    ey: annotations.drinkEy ? Number(annotations.drinkEy) : undefined,
    tags,
    baristaNotes: baristaNotesParts.join(" · "),
    ...(extras && typeof extras === "object" && !Array.isArray(extras) && Object.keys(extras).length > 0
      ? { extras: { ...extras } }
      : {}),
    telemetry: [],
  };
}

/**
 * Parses a profile from a .tcl or .json string
 */
export function parseTclProfile(
  content: string,
  filename?: string,
  sourceFolder?: "profiles" | "profiles2" | string
): ProfileItem | null {
  if (!content || !content.trim()) return null;
  const trimmed = content.trim();

  // 1. Try parsing as Decaid v2 JSON profile first
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      const decaidProf = parseDecaidProfile(parsed);
      if (decaidProf) {
        if (filename && decaidProf.title === "Imported Profile") {
          decaidProf.title = filename.replace(/\.(json|tcl)$/i, "");
        }
        return decaidProf;
      }
    } catch {}
  }

  // 2. Parse as Legacy de1app TCL format
  try {
    const extractField = (key: string): string => {
      // Matches: key {value} OR key "value" OR key value
      const regex = new RegExp(`(?:^|\\n)\\s*${key}\\s+(?:\\{([\\s\\S]*?)\\}|"([^"]*)"|(\\S+))`, "m");
      const match = trimmed.match(regex);
      if (!match) return "";
      return (match[1] ?? match[2] ?? match[3] ?? "").trim();
    };

    const titleField = extractField("profile_title") || extractField("title");
    const fallbackTitle = filename ? filename.replace(/\.(tcl|json)$/i, "").replace(/_/g, " ") : "Imported Profile";
    const title = titleField || fallbackTitle;

    const author = extractField("author") || "Decent Barista";
    const notes = extractField("profile_notes") || extractField("notes") || "";
    const beverageType = extractField("beverage_type") || "espresso";
    const targetTempStr = extractField("espresso_temperature") || extractField("tank_temperature");
    const targetWeightStr = extractField("final_desired_shot_weight") || extractField("target_weight");
    const targetVolumeStr = extractField("final_desired_shot_volume") || extractField("target_volume");

    // Extract steps from advanced_shot using balanced brace parser
    const steps: ProfileStep[] = [];
    const advBlock = extractBracedBlock(trimmed, "advanced_shot");

    if (advBlock) {
      const stepBlocks = extractTopLevelBracedItems(advBlock);

      for (const stepStr of stepBlocks) {
        const stepField = (k: string, def = "0"): string => {
          const r = new RegExp(`(?:^|\\s)${k}\\s+(?:\\{([\\s\\S]*?)\\}|"([^"]*)"|(\\S+))`);
          const m = stepStr.match(r);
          if (!m) return def;
          return (m[1] ?? m[2] ?? m[3] ?? def).trim();
        };

        const stepNum = (k: string, def: string): string => {
          const raw = stepField(k, def);
          const n = parseFloat(raw);
          return Number.isFinite(n) ? raw : def;
        };

        const stepName = stepField("name", "Extraction Step").replace(/[{}]/g, "");
        const pump = stepField("pump", "pressure") === "flow" ? "flow" : "pressure";
        const transition = stepField("transition", "smooth") === "fast" ? "fast" : "smooth";
        const sensor = stepField("sensor", "coffee") === "water" ? "water" : "coffee";
        const pressure = stepNum("pressure", "0");
        const flow = stepNum("flow", "0");
        const temperature = stepNum("temperature", Number.isFinite(parseFloat(targetTempStr)) ? targetTempStr : "93.0");
        const seconds = stepNum("seconds", "10");
        const volume = stepNum("volume", "0");
        const weight = stepNum("weight", "0");

        steps.push({
          name: stepName,
          pump,
          transition,
          sensor,
          pressure,
          flow,
          temperature,
          seconds,
          volume,
          weight,
        });
      }
    }

    const parsedTargetTemp = targetTempStr ? parseFloat(targetTempStr) : NaN;
    const parsedTargetWeight = targetWeightStr ? parseFloat(targetWeightStr) : NaN;
    const parsedTargetVol = targetVolumeStr ? parseFloat(targetVolumeStr) : NaN;
    const id = `tcl-${normalizeProfileTitle(title)}-${sourceFolder ? sourceFolder + "-" : ""}${Date.now()}-${++parsedProfileSeq}`;

    return {
      id,
      title: title.trim(),
      author: author.trim(),
      category: beverageType === "filter" ? "filter" : "custom",
      beverage_type: beverageType,
      notes: notes.trim(),
      target_temperature: Number.isFinite(parsedTargetTemp) ? parsedTargetTemp : 93.0,
      target_weight: Number.isFinite(parsedTargetWeight) ? parsedTargetWeight : 36.0,
      target_volume: Number.isFinite(parsedTargetVol) ? parsedTargetVol : 0,
      steps: steps.length > 0 ? steps : undefined,
      isCustom: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.warn(`[PantaRhei] Error parsing TCL profile (${filename}):`, err);
    return null;
  }
}

// -------------------------------------------------------------
// TCL / JSON Shot History Parser
// -------------------------------------------------------------

/**
 * Parses a shot history record from a .shot (TCL) or .json file
 */
export function parseShotFile(content: string, filename?: string): ShotRecord | null {
  if (!content || !content.trim()) return null;
  const trimmed = content.trim();

  // 1. Try parsing as Decaid JSON Shot first
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      const decaidShot = parseDecaidShot(parsed);
      if (decaidShot) return decaidShot;
    } catch {}
  }

  // 2. Parse as Legacy de1app TCL .shot format
  try {
    const extractField = (key: string): string => {
      const regex = new RegExp(`(?:^|\\n)\\s*${key}\\s+(?:\\{([\\s\\S]*?)\\}|"([^"]*)"|(\\S+))`, "m");
      const match = trimmed.match(regex);
      if (!match) return "";
      return (match[1] ?? match[2] ?? match[3] ?? "").trim();
    };

    const extractArray = (key: string): number[] => {
      const regex = new RegExp(`(?:^|\\n)\\s*${key}\\s*\\{([\\s\\S]*?)\\}`, "m");
      const match = trimmed.match(regex);
      if (!match || !match[1]) return [];
      return match[1]
        .trim()
        .split(/\s+/)
        .map((v) => parseFloat(v))
        .filter((v) => !isNaN(v));
    };

    const clockStr = extractField("clock");
    const timestamp = clockStr ? parseInt(clockStr, 10) * 1000 : Date.now();
    const dateFormatted = new Date(timestamp).toLocaleDateString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    const beanName = extractField("bean_type") || extractField("coffee_name") || "Imported Coffee";
    const roaster = extractField("bean_brand") || extractField("roaster") || "Unknown Roaster";
    const profileTitle = extractField("profile_title") || "Decent Shot";
    const grindSetting = extractField("grinder_setting") || "4.0";
    const notes = extractField("espresso_notes") || "";
    const doseStr = extractField("grinder_dose_weight") || extractField("dose");
    const dose = doseStr ? parseFloat(doseStr) : 18.0;

    const grinderModel = extractField("grinder_model");
    const burrs = extractField("burrs");
    const basket = extractField("basket") || extractField("espresso_basket") || "CB";
    const scaleModel = extractField("scale_model");
    const puckPrep = extractField("espresso_puck_prep");
    const tampersStr = extractField("equipment_tampers");
    const distributorsStr = extractField("equipment_distributors");
    const wdtStr = extractField("equipment_wdt");
    const rdtStr = extractField("equipment_rdt");

    // Extract telemetry series
    const elapsed = extractArray("espresso_elapsed");
    const pressures = extractArray("espresso_pressure");
    const flows = extractArray("espresso_flow");
    const weightFlows = extractArray("espresso_flow_weight");
    const weights = extractArray("espresso_weight");
    const temps = extractArray("espresso_temperature_basket");

    const sampleCount = Math.max(elapsed.length, pressures.length, flows.length);
    const telemetry: TelemetryPoint[] = [];

    let peakP = 0;
    let sumP = 0;
    let sumF = 0;
    let maxWeight = 0;
    let maxTime = 0;

    for (let i = 0; i < sampleCount; i++) {
      const t = elapsed[i] !== undefined ? elapsed[i] : i * 0.1;
      const p = pressures[i] || 0;
      const f = flows[i] || 0;
      const wf = weightFlows[i] || 0;
      const w = weights[i] || 0;
      const temp = temps[i] || 93.0;

      if (p > peakP) peakP = p;
      sumP += p;
      sumF += f;
      if (w > maxWeight) maxWeight = w;
      if (t > maxTime) maxTime = t;

      telemetry.push({
        timestamp: timestamp + Math.round(t * 1000),
        timeSeconds: Math.round(t * 10) / 10,
        pressure: Math.round(p * 10) / 10,
        targetPressure: 0,
        flow: Math.round(f * 10) / 10,
        targetFlow: 0,
        weightFlow: Math.round(wf * 10) / 10,
        weight: Math.round(w * 10) / 10,
        groupTemperature: Math.round(temp * 10) / 10,
        targetGroupTemp: 93.0,
        steamTemperature: 150.0,
        puckResistance: computePuckResistance(p, f),
        phase: t < 6 ? "preinfusion" : "extraction",
        channelDetected: false,
      });
    }

    const durationSeconds = maxTime > 0 ? Math.round(maxTime * 10) / 10 : 28.0;
    const actualYield = maxWeight > 0 ? Math.round(maxWeight * 10) / 10 : 36.0;
    const avgPressure = sampleCount > 0 ? Math.round((sumP / sampleCount) * 10) / 10 : 6.0;
    const avgFlow = sampleCount > 0 ? Math.round((sumF / sampleCount) * 10) / 10 : 2.0;
    const ratio = dose > 0 ? Math.round((actualYield / dose) * 100) / 100 : 2.0;

    const shotId = `shot-legacy-${timestamp}-${Math.floor(Math.random() * 1000)}`;

    const equipment: ActiveEquipmentSelection | undefined =
      grinderModel || burrs || (basket && basket !== "CB") || scaleModel || puckPrep || tampersStr || distributorsStr || wdtStr || rdtStr
        ? {
            grinder: grinderModel || undefined,
            burrs: burrs || undefined,
            basket: basket || undefined,
            scale: scaleModel || undefined,
            tampers: tampersStr ? tampersStr.split(",").map((s) => s.trim()).filter(Boolean) : [],
            distributors: distributorsStr ? distributorsStr.split(",").map((s) => s.trim()).filter(Boolean) : [],
            wdt: wdtStr ? wdtStr.split(",").map((s) => s.trim()).filter(Boolean) : [],
            rdt: rdtStr ? rdtStr.split(",").map((s) => s.trim()).filter(Boolean) : puckPrep ? [puckPrep] : [],
          }
        : undefined;

    return {
      id: shotId,
      timestamp,
      dateFormatted,
      beanId: `bean-${normalizeProfileTitle(beanName)}`,
      beanName,
      roaster,
      profileTitle,
      targetDose: dose,
      targetYield: actualYield,
      grindSetting,
      basket,
      waterTemperature: temps[0] || 93.0,
      equipment,
      actualDose: dose,
      actualYield,
      ratio,
      durationSeconds,
      peakPressure: Math.round(peakP * 10) / 10,
      avgPressure,
      avgFlow,
      channelDetected: false,
      channelCount: 0,
      rating: 8.5,
      tags: ["Imported from de1app"],
      baristaNotes: notes,
      telemetry,
    };
  } catch (err) {
    console.warn(`[PantaRhei] Error parsing TCL shot (${filename}):`, err);
    return null;
  }
}

// -------------------------------------------------------------
// Intelligent Profile Deduplication Engine
// -------------------------------------------------------------

export interface ProfileWithFolder {
  profile: ProfileItem;
  sourceFolder?: "profiles" | "profiles2" | string;
}

/**
 * Deduplicates profiles ensuring:
 * 1. Entries in 'profiles2' OVERRIDE and REPLACE entries in 'profiles' with matching titles.
 * 2. Only ONE unique entry per normalized profile title exists.
 * 3. Does not duplicate profiles already in `existingProfiles` (e.g. curated profiles in PantaRhei).
 */
export function deduplicateProfiles(
  incoming: ProfileWithFolder[],
  existingProfiles: ProfileItem[] = []
): ProfileDeduplicationResult {
  let duplicateCount = 0;
  let profiles2OverridesCount = 0;
  let skippedExistingCount = 0;

  // Build index of existing profiles
  const existingMap = new Map<string, ProfileItem>();
  for (const p of existingProfiles) {
    const key = normalizeProfileTitle(p.title);
    if (key) existingMap.set(key, p);
  }

  // Temporary map to resolve between incoming profiles: key -> ProfileWithFolder
  const selectedMap = new Map<string, ProfileWithFolder>();

  // Process incoming profiles
  for (const item of incoming) {
    const key = normalizeProfileTitle(item.profile.title);
    if (!key) continue;

    const isProfiles2 = (item.sourceFolder || "").toLowerCase().includes("profiles2");
    const existingCandidate = selectedMap.get(key);

    if (!existingCandidate) {
      // First time seeing this profile in this batch
      selectedMap.set(key, item);
    } else {
      // Conflict: same normalized title!
      duplicateCount++;
      const candidateIsProfiles2 = (existingCandidate.sourceFolder || "").toLowerCase().includes("profiles2");

      if (isProfiles2 && !candidateIsProfiles2) {
        // Incoming is from profiles2 and candidate was from profiles -> profiles2 WINS!
        selectedMap.set(key, item);
        profiles2OverridesCount++;
      } else if (!isProfiles2 && candidateIsProfiles2) {
        // Candidate is already from profiles2, keep candidate and discard incoming profiles entry
      } else {
        // Both are from the same folder: keep whichever has steps or is richer
        if ((item.profile.steps?.length || 0) > (existingCandidate.profile.steps?.length || 0)) {
          selectedMap.set(key, item);
        }
      }
    }
  }

  // Now filter against existing profiles in the library (if exact duplicate exists, omit unless custom override)
  const uniqueProfiles: ProfileItem[] = [];

  for (const [key, item] of selectedMap.entries()) {
    const alreadyInLibrary = existingMap.get(key);
    if (alreadyInLibrary) {
      // Already present in current library
      if (item.profile.steps && item.profile.steps.length > 0 && !alreadyInLibrary.isCustom) {
        // Allow user's custom profile to replace stock factory profile
        uniqueProfiles.push({ ...item.profile, isCustom: true });
      } else {
        skippedExistingCount++;
      }
    } else {
      uniqueProfiles.push(item.profile);
    }
  }

  return {
    uniqueProfiles,
    duplicateCount,
    profiles2OverridesCount,
    skippedExistingCount,
  };
}

// -------------------------------------------------------------
// Shot Deduplication Engine
// -------------------------------------------------------------

export function deduplicateShots(
  incoming: ShotRecord[],
  existing: ShotRecord[] = []
): ShotDeduplicationResult {
  let duplicateCount = 0;
  let skippedExistingCount = 0;

  const existingKeys = new Set<string>();
  const existingTimestamps: number[] = [];

  for (const s of existing) {
    existingKeys.add(normalizeShotKey(s));
    if (s.id) existingKeys.add(s.id);
    if (s.timestamp) {
      existingTimestamps.push(s.timestamp);
    }
  }

  const uniqueShots: ShotRecord[] = [];
  const batchKeys = new Set<string>();
  const batchTimestamps: number[] = [];

  const isDuplicateTimestamp = (ts: number, list: number[]) => {
    return list.some((existingTs) => Math.abs(ts - existingTs) <= 2000);
  };

  for (const s of incoming) {
    const key = normalizeShotKey(s);

    if (
      existingKeys.has(key) ||
      (s.id && existingKeys.has(s.id)) ||
      (s.timestamp && isDuplicateTimestamp(s.timestamp, existingTimestamps))
    ) {
      skippedExistingCount++;
      continue;
    }

    if (
      batchKeys.has(key) ||
      (s.id && batchKeys.has(s.id)) ||
      (s.timestamp && isDuplicateTimestamp(s.timestamp, batchTimestamps))
    ) {
      duplicateCount++;
      continue;
    }

    batchKeys.add(key);
    if (s.id) batchKeys.add(s.id);
    if (s.timestamp) batchTimestamps.push(s.timestamp);
    uniqueShots.push(s);
  }

  return {
    uniqueShots,
    duplicateCount,
    skippedExistingCount,
  };
}

// -------------------------------------------------------------
// Decaid Gateway API Sync
// -------------------------------------------------------------

/**
 * Converts Decaid telemetry measurements into PantaRhei TelemetryPoint series
 */
export function convertDecaidMeasurementsToTelemetry(
  measurements: any[],
  baseTimestamp: number = Date.now(),
  profileSteps?: Array<{ name?: string; pump?: string }>
): TelemetryPoint[] {
  if (!Array.isArray(measurements) || measurements.length === 0) return [];

  const getSubstate = (m: any): string =>
    String(m?.machine?.state?.substate ?? m?.machine?.substate ?? "")
      .trim()
      .toLowerCase();
  const isPreheatSubstate = (substate: string): boolean =>
    substate === "preparingforshot" || substate === "heating" || substate === "preheating";

  const firstActiveIdx = measurements.findIndex((m) => !isPreheatSubstate(getSubstate(m)));
  const activeMeasurements =
    firstActiveIdx > 0 ? measurements.slice(firstActiveIdx) : measurements;

  const firstT = activeMeasurements[0]?.machine?.timestamp
    ? new Date(activeMeasurements[0].machine.timestamp).getTime()
    : baseTimestamp;

  return activeMeasurements.map((m: any, i: number) => {
    const rawT = m.machine?.timestamp
      ? new Date(m.machine.timestamp).getTime()
      : firstT + i * 250;
    const timeSeconds = Math.max(0, Math.round(((rawT - firstT) / 1000) * 10) / 10);
    const pressure = Math.round((m.machine?.pressure ?? 0) * 10) / 10;
    const targetPressure = m.machine?.targetPressure >= 0 ? Math.round(m.machine.targetPressure * 10) / 10 : 0;
    const flow = Math.round((m.machine?.flow ?? 0) * 10) / 10;
    const targetFlow = m.machine?.targetFlow >= 0 ? Math.round(m.machine.targetFlow * 10) / 10 : 0;
    const weight = Math.round((m.scale?.weight ?? 0) * 10) / 10;
    const weightFlow = Math.round((m.scale?.weightFlow ?? 0) * 10) / 10;
    const groupTemperature = Math.round((m.machine?.groupTemperature ?? 93.0) * 10) / 10;
    const targetGroupTemp = Math.round((m.machine?.targetGroupTemperature ?? 93.0) * 10) / 10;
    const steamTemperature = Math.round((m.machine?.steamTemperature ?? 0) * 10) / 10;
    const puckResistance = computePuckResistance(pressure, flow);

    const rawFrame =
      typeof m?.machine?.profileFrame === "number" && Number.isFinite(m.machine.profileFrame)
        ? Math.max(0, Math.round(m.machine.profileFrame))
        : typeof m?.machine?.frameNumber === "number" && Number.isFinite(m.machine.frameNumber)
        ? Math.max(0, Math.round(m.machine.frameNumber))
        : undefined;

    const profileStepName =
      rawFrame !== undefined &&
      Array.isArray(profileSteps) &&
      typeof profileSteps[rawFrame]?.name === "string" &&
      profileSteps[rawFrame].name!.trim()
        ? profileSteps[rawFrame].name!.trim()
        : undefined;
    const stepName =
      profileStepName ?? (rawFrame !== undefined ? `Step ${rawFrame + 1}` : undefined);

    const substate = getSubstate(m);
    let phase: TelemetryPoint["phase"];
    if (substate.includes("preinfusion")) {
      phase = "preinfusion";
    } else if (stepName && /soak|bloom|pause/i.test(stepName)) {
      phase = "soak";
    } else if (stepName && /pre.?infus|fill/i.test(stepName)) {
      phase = "preinfusion";
    } else if (rawFrame !== undefined) {
      phase = rawFrame === 0 && timeSeconds < 5 ? "preinfusion" : "extraction";
    } else {
      phase = timeSeconds < 5 ? "preinfusion" : "extraction";
    }

    return {
      timestamp: baseTimestamp + Math.round(timeSeconds * 1000),
      timeSeconds,
      pressure,
      targetPressure,
      flow,
      targetFlow,
      weightFlow,
      weight,
      groupTemperature,
      targetGroupTemp,
      steamTemperature,
      puckResistance,
      phase,
      ...(rawFrame !== undefined ? { profileFrame: rawFrame } : {}),
      ...(stepName ? { stepName } : {}),
      channelDetected: false,
    };
  });
}

export async function syncFromDecaidGateway(
  baseUrl: string = "http://localhost:8080",
  limit: number = 100
): Promise<DecaidGatewaySyncResult> {
  const result: DecaidGatewaySyncResult = {
    profiles: [],
    shots: [],
    beans: [],
    equipment: {
      grinders: [],
      burrs: [],
      baskets: [],
      scales: [],
      tampers: [],
      distributors: [],
    },
  };

  const discoveredBeansMap = new Map<string, PantaBean>();
  const grindersSet = new Set<string>();
  const burrsSet = new Set<string>();
  const basketsSet = new Set<string>();
  const scalesSet = new Set<string>();
  const tampersSet = new Set<string>();
  const distributorsSet = new Set<string>();

  // 1. Fetch profiles from Decaid
  try {
    const profRes = await fetch(`${baseUrl}/api/v1/profiles`, {
      headers: { "Content-Type": "application/json" },
      signal: createTimeoutSignal(5000),
    });
    if (profRes.ok) {
      const data = await profRes.json();
      const items = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
      for (const item of items) {
        const parsed = parseDecaidProfile(item);
        if (parsed) result.profiles.push(parsed);
      }
    }
  } catch (err) {
    console.warn("[PantaRhei] Decaid Gateway profiles endpoint unreachable:", err);
  }

  // 2. Fetch grinders & burrs inventory
  try {
    const gRes = await fetch(`${baseUrl}/api/v1/grinders`, {
      headers: { "Content-Type": "application/json" },
      signal: createTimeoutSignal(5000),
    });
    if (gRes.ok) {
      const data = await gRes.json();
      const items = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
      for (const g of items) {
        if (g.model) {
          const parsed = parseEquipmentDetails(g.model);
          if (parsed.grinder) grindersSet.add(parsed.grinder);
          if (parsed.burrs) burrsSet.add(parsed.burrs);
        }
      }
    }
  } catch (err) {
    console.warn("[PantaRhei] Decaid Gateway grinders endpoint unreachable:", err);
  }

  // 3. Fetch comprehensive beans & bean batches from Decaid / DYE database
  const rawBatchById = new Map<string, any>();
  try {
    let beansRes = await fetch(`${baseUrl}/api/v1/beans?includeArchived=true`, {
      method: "GET",
      headers: { "Content-Type": "application/json" },
      signal: createTimeoutSignal(5000),
    }).catch(() => null);
    if (!beansRes || !beansRes.ok) {
      beansRes = await fetch(`${baseUrl}/api/v1/beans`, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        signal: createTimeoutSignal(5000),
      }).catch(() => null);
    }
    const batchesRes = await fetch(`${baseUrl}/api/v1/bean-batches?includeArchived=true`, {
      method: "GET",
      headers: { "Content-Type": "application/json" },
      signal: createTimeoutSignal(5000),
    }).catch(() => null);

    let rawBeans: any[] = [];
    if (beansRes && beansRes.ok) {
      const data = await beansRes.json();
      rawBeans = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
    }

    let rawBatches: any[] = [];
    if (batchesRes && batchesRes.ok) {
      const data = await batchesRes.json();
      rawBatches = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
    }

    const batchesByBeanId = new Map<string, any[]>();
    for (const b of rawBatches) {
      if (b?.id) {
        rawBatchById.set(b.id, b);
      }
      if (b?.beanId) {
        const list = batchesByBeanId.get(b.beanId) || [];
        list.push(b);
        batchesByBeanId.set(b.beanId, list);
      }
    }

    for (const rb of rawBeans) {
      const beanBatches = batchesByBeanId.get(rb.id) || [];
      const batchesSummary: BeanBatchSummary[] = beanBatches
        .filter((b) => b && typeof b.id === "string")
        .map((b) => {
          const singleDoses = normalizeSingleDosePortions(b?.extras?.singleDosePortions);
          const hasExtrasObj = Boolean(b?.extras && typeof b.extras === "object" && !Array.isArray(b.extras));
          return {
            id: b.id,
            ...(typeof b.weight === "number" ? { weight: b.weight } : {}),
            ...(typeof b.weightRemaining === "number" ? { weightRemaining: b.weightRemaining } : {}),
            ...(singleDoses !== undefined ? { singleDosePortions: singleDoses } : {}),
            ...(typeof b.qualityScore === "number" && Number.isFinite(b.qualityScore)
              ? { qualityScore: b.qualityScore }
              : {}),
            ...(b.roastDate ? { roastDate: String(b.roastDate).split("T")[0] } : {}),
            frozen: Boolean(b.frozen),
            ...(b.freezeDate ? { frozenDate: String(b.freezeDate).split("T")[0] } : {}),
            ...(b.unfreezeDate ? { thawedDate: String(b.unfreezeDate).split("T")[0] } : {}),
            archived: Boolean(b.archived),
            ...(hasExtrasObj ? { extras: { ...b.extras } } : {}),
            ...(b.createdAt ? { createdAt: b.createdAt } : {}),
            ...(b.updatedAt ? { updatedAt: b.updatedAt } : {}),
          };
        });

      const nonArchivedBatches = beanBatches.filter((b) => !b?.archived);
      const activeWeightedBatches = batchesSummary.filter(
        (b) =>
          !b.archived &&
          ((typeof b.weight === "number" && b.weight > 0) ||
            (typeof b.weightRemaining === "number" && b.weightRemaining > 0))
      );
      const anyBatchWeighted = batchesSummary.some(
        (b) =>
          (typeof b.weight === "number" && b.weight > 0) ||
          (typeof b.weightRemaining === "number" && b.weightRemaining > 0)
      );

      const batch =
        selectPreferredBatch(
          nonArchivedBatches.filter(
            (b) =>
              (typeof b.weightRemaining === "number" && b.weightRemaining > 0) ||
              (typeof b.weight === "number" && b.weight > 0 && b.weightRemaining == null)
          )
        ) || selectPreferredBatch(beanBatches);
      const details = parseCoffeeDetails(rb.name, rb.roaster);
      const hasStructuredTerroir = Boolean(
        rb.country ||
          rb.region ||
          rb.processing ||
          rb.producer ||
          (Array.isArray(rb.variety) && rb.variety.length > 0) ||
          (Array.isArray(rb.altitude) && rb.altitude.length > 0)
      );
      const preservedName =
        hasStructuredTerroir && typeof rb.name === "string" && rb.name.trim()
          ? rb.name.trim()
          : details.name;
      const preservedRoaster =
        typeof rb.roaster === "string" && rb.roaster.trim() ? rb.roaster.trim() : details.roaster;
      const beanKey = `${normalizeProfileTitle(preservedName)}-${normalizeProfileTitle(preservedRoaster)}`;
      const fallbackBeanKey = `${normalizeProfileTitle(details.name)}-${normalizeProfileTitle(details.roaster)}`;

      let roastProfile: PantaBean["roastProfile"] = undefined;
      const rl = (batch?.roastLevel || "").toLowerCase();
      if (rl.includes("ultra") || rl.includes("nordic")) roastProfile = "Ultra-Light/Nordic";
      else if (rl.includes("medium_light") || rl.includes("medium-light")) roastProfile = "Medium-Light";
      else if (rl.includes("light")) roastProfile = "Light";
      else if (rl.includes("medium")) roastProfile = "Medium";
      else if (rl.includes("dark")) roastProfile = "Dark";

      const altitudeText = Array.isArray(rb.altitude) && rb.altitude.length > 0
        ? `${rb.altitude.join("-")}m`
        : details.altitude;

      const totalGrams =
        activeWeightedBatches.length > 0
          ? Math.round(
              activeWeightedBatches.reduce(
                (sum, b) =>
                  sum +
                  (typeof b.weight === "number" && b.weight > 0
                    ? b.weight
                    : b.weightRemaining ?? 0),
                0
              ) * 10
            ) / 10
          : anyBatchWeighted && typeof batch?.weight === "number" && batch.weight > 0
          ? batch.weight
          : 0;
      const remainingGrams =
        activeWeightedBatches.length > 0
          ? Math.round(
              activeWeightedBatches.reduce(
                (sum, b) =>
                  sum +
                  (typeof b.weightRemaining === "number"
                    ? b.weightRemaining
                    : b.weight ?? 0),
                0
              ) * 10
            ) / 10
          : 0;

      const rawRoastOrCreated = batch?.roastDate || batch?.createdAt || rb.createdAt;
      const roastDate = rawRoastOrCreated ? String(rawRoastOrCreated).split("T")[0] : undefined;
      const activeSingleDoseBatches = batchesSummary.filter(
        (b) => !b.archived && typeof b.singleDosePortions === "number"
      );
      const singleDosePortions =
        activeSingleDoseBatches.length > 0
          ? activeSingleDoseBatches.reduce((sum, b) => sum + (b.singleDosePortions ?? 0), 0)
          : undefined;
      const scaScore = normalizeScaScore(
        batch?.qualityScore ?? beanBatches.find((b) => typeof b?.qualityScore === "number")?.qualityScore
      );
      const beanUpdatedTs = Date.parse(rb.updatedAt || "") || 0;
      const batchUpdatedTs = Date.parse(batch?.updatedAt || "") || 0;
      const bestUpdatedAt =
        batchUpdatedTs >= beanUpdatedTs && batch?.updatedAt
          ? batch.updatedAt
          : rb.updatedAt;

      const resolvedFrozenDate = batch?.freezeDate ? String(batch.freezeDate).split("T")[0] : undefined;
      const resolvedThawedDate = batch?.unfreezeDate ? String(batch.unfreezeDate).split("T")[0] : undefined;
      const resolvedCropYear =
        typeof batch?.harvestDate === "string" && batch.harvestDate.trim()
          ? batch.harvestDate.trim()
          : undefined;
      const resolvedFarm =
        typeof rb.producer === "string" && rb.producer.trim() ? rb.producer.trim() : undefined;
      const resolvedBagImage =
        typeof batch?.extras?.bagImageDataUrl === "string" && batch.extras.bagImageDataUrl.trim()
          ? batch.extras.bagImageDataUrl.trim()
          : batchesSummary.find(
              (b) => typeof b.extras?.bagImageDataUrl === "string" && String(b.extras.bagImageDataUrl).trim()
            )?.extras?.bagImageDataUrl as string | undefined;

      const beanEntry = createNewBeanEntry({
        id: rb.id,
        batchId: batch?.id,
        batches: batchesSummary.length > 0 ? batchesSummary : undefined,
        weightTracked: anyBatchWeighted,
        name: preservedName,
        roaster: preservedRoaster,
        countryOfOrigin: rb.country || details.countryOfOrigin,
        region: rb.region || details.region,
        farm: resolvedFarm,
        process: rb.processing || details.process,
        varietal: Array.isArray(rb.variety) && rb.variety.length > 0 ? rb.variety : details.varietal,
        altitude: altitudeText,
        cropYear: resolvedCropYear,
        roastDate,
        roastProfile,
        scaScore,
        isFrozen: Boolean(batch?.frozen),
        frozenDate: resolvedFrozenDate,
        thawedDate: resolvedThawedDate,
        baristaNotes: rb.notes || undefined,
        ...(resolvedBagImage ? { bagImageDataUrl: resolvedBagImage } : {}),
        archived: Boolean(rb.archived),
        createdAt: rb.createdAt,
        updatedAt: bestUpdatedAt,
        totalGrams,
        remainingGrams,
        singleDosePortions,
      });

      if (!discoveredBeansMap.has(beanKey)) {
        discoveredBeansMap.set(beanKey, beanEntry);
      }
      if (fallbackBeanKey !== beanKey && !discoveredBeansMap.has(fallbackBeanKey)) {
        discoveredBeansMap.set(fallbackBeanKey, beanEntry);
      }
      if (rb.id) {
        discoveredBeansMap.set(`id-${rb.id}`, beanEntry);
      }
      for (const b of beanBatches) {
        if (b?.id) {
          discoveredBeansMap.set(`batch-${b.id}`, beanEntry);
        }
      }
    }
  } catch (err) {
    console.warn("[PantaRhei] Decaid Gateway beans/batches endpoint unreachable:", err);
  }

  // 4. Fetch historical shots from Decaid
  try {
    const shotRes = await fetch(`${baseUrl}/api/v1/shots?limit=${limit}`, {
      headers: { "Content-Type": "application/json" },
      signal: createTimeoutSignal(6000),
    });
    if (shotRes.ok) {
      const data = await shotRes.json();
      const items = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
      for (const item of items) {
        const shot = parseDecaidShot(item);
        if (!shot) continue;
        result.shots.push(shot);

        // Discovered Equipment Indexing
        if (shot.equipment) {
          if (shot.equipment.grinder) grindersSet.add(shot.equipment.grinder);
          if (shot.equipment.burrs) burrsSet.add(shot.equipment.burrs);
          if (shot.equipment.basket) basketsSet.add(shot.equipment.basket);
          if (shot.equipment.scale) scalesSet.add(shot.equipment.scale);
          for (const t of shot.equipment.tampers || []) tampersSet.add(t);
          for (const d of shot.equipment.distributors || []) distributorsSet.add(d);
        }

        // Fallback bean discovery if beans endpoint didn't populate it
        const ctx = item.workflow?.context || {};
        const shotLinkedBean =
          (ctx.beanBatchId && discoveredBeansMap.has(`batch-${ctx.beanBatchId}`)) ||
          (ctx.extras?.beanId && discoveredBeansMap.has(`id-${ctx.extras.beanId}`));
        const coffee = parseCoffeeDetails(ctx.coffeeName, ctx.coffeeRoaster);
        const beanKey = `${normalizeProfileTitle(coffee.name)}-${normalizeProfileTitle(coffee.roaster)}`;
        if (!shotLinkedBean && coffee.name && !discoveredBeansMap.has(beanKey)) {
          const shotIso = new Date(shot.timestamp).toISOString();
          const newBean = createNewBeanEntry({
            name: coffee.name,
            roaster: coffee.roaster,
            countryOfOrigin: coffee.countryOfOrigin,
            region: coffee.region,
            process: coffee.process,
            varietal: coffee.varietal,
            altitude: coffee.altitude,
            weightTracked: false,
            totalGrams: 0,
            remainingGrams: 0,
            targetDose: shot.targetDose,
            targetYield: shot.targetYield,
            targetGrind: shot.grindSetting,
            preferredProfileId: shot.profileTitle,
            preferredBasket: shot.basket,
            createdAt: shotIso,
            updatedAt: shotIso,
          });
          discoveredBeansMap.set(beanKey, newBean);
        }
      }

      // Collect genuinely recent distinct profile titles from shot history (paginating up to 6 distinct)
      const recentProfMap = new Map<string, RecentProfileEntry>();
      const recordRecent = (title?: string, ts?: number) => {
        const trimmed = (title || "").trim();
        if (!trimmed) return;
        const key = trimmed.toLowerCase();
        const safeTs = typeof ts === "number" && Number.isFinite(ts) ? ts : 0;
        const prev = recentProfMap.get(key);
        if (!prev || safeTs > prev.timestamp) {
          recentProfMap.set(key, { title: trimmed, timestamp: safeTs });
        }
      };
      for (const s of result.shots) {
        recordRecent(s.profileTitle, s.timestamp);
      }

      if (recentProfMap.size < 6 && items.length >= limit) {
        const pageSize = 100;
        let offset = items.length;
        for (let page = 0; page < 10 && recentProfMap.size < 6; page++) {
          try {
            const pageRes = await fetch(
              `${baseUrl}/api/v1/shots?limit=${pageSize}&offset=${offset}`,
              {
                headers: { "Content-Type": "application/json" },
                signal: createTimeoutSignal(4000),
              }
            );
            if (!pageRes.ok) break;
            const pageData = await pageRes.json().catch(() => null);
            const pageItems: any[] = Array.isArray(pageData)
              ? pageData
              : Array.isArray(pageData?.items)
              ? pageData.items
              : [];
            if (pageItems.length === 0) break;
            for (const pItem of pageItems) {
              const title =
                pItem?.workflow?.name || pItem?.workflow?.profile?.title;
              const rawTs = pItem?.timestamp ? Date.parse(pItem.timestamp) : NaN;
              recordRecent(title, Number.isFinite(rawTs) ? rawTs : 0);
            }
            offset += pageItems.length;
            if (pageItems.length < pageSize) break;
          } catch {
            break;
          }
        }
      }

      if (recentProfMap.size > 0) {
        result.recentProfiles = Array.from(recentProfMap.values()).sort(
          (a, b) => b.timestamp - a.timestamp
        );
      }
    }
  } catch (err) {
    console.warn("[PantaRhei] Decaid Gateway shots endpoint unreachable:", err);
  }

  // 5. Fetch telemetry and details for the latest shot to ensure seamless cockpit transition!
  if (result.shots.length > 0) {
    const latestShot = result.shots[0];
    try {
      const detailRes = await fetch(`${baseUrl}/api/v1/shots/${encodeURIComponent(latestShot.id)}`, {
        headers: { "Content-Type": "application/json" },
        signal: createTimeoutSignal(5000),
      });
      if (detailRes.ok) {
        const detail = await detailRes.json();
        const detailSteps: ProfileStep[] | undefined = Array.isArray(detail?.workflow?.profile?.steps)
          ? detail.workflow.profile.steps
          : undefined;
        if (detailSteps && detailSteps.length > 0) {
          result.latestShotProfileSteps = detailSteps;
        }
        if (detail.measurements && Array.isArray(detail.measurements)) {
          const telemetry = convertDecaidMeasurementsToTelemetry(
            detail.measurements,
            latestShot.timestamp,
            detailSteps
          );
          if (telemetry.length > 0) {
            latestShot.telemetry = telemetry;
            const finalPt = telemetry[telemetry.length - 1];
            const peakP = telemetry.reduce((max, pt) => Math.max(max, pt.pressure), 0);
            const sumFlow = telemetry.reduce((sum, pt) => sum + pt.flow, 0);
            latestShot.durationSeconds = finalPt.timeSeconds;
            latestShot.peakPressure = peakP;
            latestShot.avgFlow = Math.round((sumFlow / telemetry.length) * 10) / 10;
            if (detail.annotations?.actualYield || finalPt.weight > 0) {
              latestShot.actualYield = detail.annotations?.actualYield || finalPt.weight;
            }
          }
        }

        if (detail.annotations?.actualDoseWeight) {
          latestShot.actualDose = Number(detail.annotations.actualDoseWeight);
        }
        if (detail.annotations?.enjoyment) {
          latestShot.rating = Number(detail.annotations.enjoyment);
        }
        if (detail.annotations?.drinkEy) {
          latestShot.ey = Number(detail.annotations.drinkEy);
        }
        if (detail.annotations?.drinkTds) {
          latestShot.tds = Number(detail.annotations.drinkTds);
        }

        // Equipment from latest shot context
        const ctx = detail.workflow?.context || {};
        if (ctx.targetDoseWeight) latestShot.targetDose = Number(ctx.targetDoseWeight);
        if (ctx.targetYield) latestShot.targetYield = Number(ctx.targetYield);

        if (ctx.grinderModel || ctx.grinderSetting) {
          const eqParsed = parseEquipmentDetails(ctx.grinderModel, ctx.grinderSetting);
          latestShot.equipment = {
            ...(latestShot.equipment || {
              wdt: [],
              rdt: [],
              tampers: [],
              distributors: [],
            }),
            grinder: eqParsed.grinder || latestShot.equipment?.grinder || "",
            burrs: eqParsed.burrs ?? latestShot.equipment?.burrs ?? "",
            basket: eqParsed.basket ?? latestShot.equipment?.basket ?? "",
            scale: eqParsed.scale ?? latestShot.equipment?.scale ?? "",
            tampers: eqParsed.tampers.length > 0 ? eqParsed.tampers : (latestShot.equipment?.tampers || []),
            distributors:
              eqParsed.distributors.length > 0
                ? eqParsed.distributors
                : (latestShot.equipment?.distributors || []),
          };
          if (eqParsed.grindSetting) {
            latestShot.grindSetting = eqParsed.grindSetting;
          }
        }

        // Find active bean
        let matchedBean: PantaBean | undefined = undefined;
        if (ctx.beanBatchId && discoveredBeansMap.has(`batch-${ctx.beanBatchId}`)) {
          matchedBean = discoveredBeansMap.get(`batch-${ctx.beanBatchId}`);
          const shotBatch = rawBatchById.get(ctx.beanBatchId);
          if (matchedBean && shotBatch && !shotBatch.archived) {
            matchedBean.batchId = shotBatch.id;
            const hasBatchWeight =
              (typeof shotBatch.weight === "number" && shotBatch.weight > 0) ||
              typeof shotBatch.weightRemaining === "number";
            if (hasBatchWeight && (!matchedBean.batches || matchedBean.batches.length <= 1)) {
              if (typeof shotBatch.weight === "number" && shotBatch.weight > 0) {
                matchedBean.totalGrams = shotBatch.weight;
              }
              if (typeof shotBatch.weightRemaining === "number" && shotBatch.weightRemaining >= 0) {
                matchedBean.remainingGrams = shotBatch.weightRemaining;
              }
              matchedBean.weightTracked = true;
            }
            if (shotBatch.roastDate) {
              matchedBean.roastDate = String(shotBatch.roastDate).split("T")[0];
            }
            if (typeof shotBatch.qualityScore === "number") {
              matchedBean.scaScore = normalizeScaScore(shotBatch.qualityScore);
            }
            if (
              (!matchedBean.batches || matchedBean.batches.length <= 1) &&
              shotBatch.extras &&
              typeof shotBatch.extras === "object" &&
              !Array.isArray(shotBatch.extras) &&
              "singleDosePortions" in shotBatch.extras
            ) {
              matchedBean.singleDosePortions = normalizeSingleDosePortions(shotBatch.extras.singleDosePortions);
            }
            if (shotBatch.updatedAt) {
              const currentTs = Date.parse(matchedBean.updatedAt || "") || 0;
              const batchTs = Date.parse(shotBatch.updatedAt || "") || 0;
              if (batchTs > currentTs) {
                matchedBean.updatedAt = shotBatch.updatedAt;
              }
            }
          }
        } else if (ctx.extras?.beanId && discoveredBeansMap.has(`id-${ctx.extras.beanId}`)) {
          matchedBean = discoveredBeansMap.get(`id-${ctx.extras.beanId}`);
        } else if (ctx.coffeeName) {
          const coffee = parseCoffeeDetails(ctx.coffeeName, ctx.coffeeRoaster);
          const beanKey = `${normalizeProfileTitle(coffee.name)}-${normalizeProfileTitle(coffee.roaster)}`;
          matchedBean = discoveredBeansMap.get(beanKey);
        }

        if (matchedBean) {
          const nextDose = latestShot.actualDose || latestShot.targetDose;
          const nextYield = latestShot.actualYield || latestShot.targetYield;
          if (typeof nextDose === "number" && nextDose > 0) matchedBean.targetDose = nextDose;
          if (typeof nextYield === "number" && nextYield > 0) matchedBean.targetYield = nextYield;
          if (latestShot.grindSetting && latestShot.grindSetting.trim()) {
            matchedBean.targetGrind = latestShot.grindSetting.trim();
          }
          if (latestShot.profileTitle && latestShot.profileTitle.trim()) {
            matchedBean.preferredProfileId = latestShot.profileTitle.trim();
          }
          if (latestShot.basket && latestShot.basket.trim()) {
            matchedBean.preferredBasket = latestShot.basket.trim();
          }
          result.activeBean = matchedBean;
        }
      }
    } catch (err) {
      console.warn("[PantaRhei] Error fetching latest shot detail for telemetry transition:", err);
    }

    result.latestShot = latestShot;
    result.activeProfileTitle = latestShot.profileTitle;
    result.activeDose = latestShot.actualDose || latestShot.targetDose;
    result.activeTargetYield = latestShot.actualYield || latestShot.targetYield;

    if (latestShot.equipment) {
      result.activeEquipment = {
        grinder: latestShot.equipment.grinder,
        burrs: latestShot.equipment.burrs,
        basket: latestShot.equipment.basket,
        scale: latestShot.equipment.scale,
        tampers: latestShot.equipment.tampers || [],
        distributors: latestShot.equipment.distributors || [],
        wdt: [],
        rdt: [],
      };
    }
  }

  // Deduplicate by bean.id while preserving all distinct UUID beans from Decaid and fallback shot beans
  const uniqueBeansList: PantaBean[] = [];
  const seenIds = new Set<string>();
  for (const bean of discoveredBeansMap.values()) {
    if (!seenIds.has(bean.id)) {
      seenIds.add(bean.id);
      uniqueBeansList.push(bean);
    }
  }
  result.beans = uniqueBeansList;

  // If activeBean still not assigned, pick first bean
  if (!result.activeBean && result.beans.length > 0) {
    result.activeBean = result.beans[0];
  }

  result.equipment = {
    grinders: Array.from(grindersSet),
    burrs: Array.from(burrsSet),
    baskets: Array.from(basketsSet),
    scales: Array.from(scalesSet),
    tampers: Array.from(tampersSet),
    distributors: Array.from(distributorsSet),
  };

  return result;
}

// -------------------------------------------------------------
// Asynchronous File & Folder Processor
// -------------------------------------------------------------

export async function processMigrationFiles(
  files: FileList | File[],
  existingProfiles: ProfileItem[] = [],
  existingShots: ShotRecord[] = []
): Promise<MigrationBatchResult> {
  const fileArray = Array.from(files);
  const rawProfiles: ProfileWithFolder[] = [];
  const rawShots: ShotRecord[] = [];

  for (const file of fileArray) {
    const path = (file as any).webkitRelativePath || file.name;
    const lowerPath = path.toLowerCase();

    // Determine folder origin
    let sourceFolder: "profiles" | "profiles2" | string = "other";
    if (lowerPath.includes("profiles2") || lowerPath.includes("profiles 2")) {
      sourceFolder = "profiles2";
    } else if (lowerPath.includes("profiles") || lowerPath.includes("profiles_v2")) {
      sourceFolder = "profiles";
    } else if (lowerPath.includes("history")) {
      sourceFolder = "history";
    }

    try {
      const content = await file.text();

      // Check if it's a shot file
      if (lowerPath.endsWith(".shot") || (sourceFolder === "history" && lowerPath.endsWith(".json"))) {
        const shot = parseShotFile(content, file.name);
        if (shot) rawShots.push(shot);
      }
      // Check if it's a profile file
      else if (lowerPath.endsWith(".tcl") || lowerPath.endsWith(".json") || sourceFolder === "profiles" || sourceFolder === "profiles2") {
        const profile = parseTclProfile(content, file.name, sourceFolder);
        if (profile) {
          rawProfiles.push({ profile, sourceFolder });
        }
      }
    } catch (e) {
      console.warn(`[PantaRhei] Failed to read file ${file.name}:`, e);
    }
  }

  // Run Deduplication
  const dedupProfiles = deduplicateProfiles(rawProfiles, existingProfiles);
  const dedupShots = deduplicateShots(rawShots, existingShots);

  return {
    importedProfiles: dedupProfiles.uniqueProfiles,
    importedShots: dedupShots.uniqueShots,
    profileStats: {
      totalParsed: rawProfiles.length,
      uniqueAdded: dedupProfiles.uniqueProfiles.length,
      duplicateCount: dedupProfiles.duplicateCount,
      profiles2OverridesCount: dedupProfiles.profiles2OverridesCount,
    },
    shotStats: {
      totalParsed: rawShots.length,
      uniqueAdded: dedupShots.uniqueShots.length,
      duplicateCount: dedupShots.duplicateCount,
    },
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function selectPreferredBatch(batches: any[]): any | undefined {
  if (!Array.isArray(batches) || batches.length === 0) return undefined;
  const sorted = [...batches].sort((a, b) => {
    const aArchived = Boolean(a?.archived) ? 1 : 0;
    const bArchived = Boolean(b?.archived) ? 1 : 0;
    if (aArchived !== bArchived) return aArchived - bArchived;
    const aTs = Date.parse(a?.updatedAt || a?.createdAt || a?.roastDate || "") || 0;
    const bTs = Date.parse(b?.updatedAt || b?.createdAt || b?.roastDate || "") || 0;
    return bTs - aTs;
  });
  return sorted[0];
}

function toIsoDateTime(dateStr?: string): string | undefined {
  if (!dateStr || typeof dateStr !== "string") return undefined;
  const trimmed = dateStr.trim();
  if (!trimmed) return undefined;
  if (trimmed.includes("T")) return trimmed;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed}T00:00:00Z`;
  return undefined;
}

function buildExtrasWithSingleDosePortions(
  existingExtras: unknown,
  singleDosePortions: number | undefined,
  bagImageDataUrl?: string
): { shouldSend: boolean; extras: Record<string, unknown> | null } {
  const base: Record<string, unknown> =
    existingExtras && typeof existingExtras === "object" && !Array.isArray(existingExtras)
      ? { ...(existingExtras as Record<string, unknown>) }
      : {};
  let changed = false;
  if (bagImageDataUrl && bagImageDataUrl.trim()) {
    base.bagImageDataUrl = bagImageDataUrl.trim();
    changed = true;
  } else if (bagImageDataUrl !== undefined && "bagImageDataUrl" in base) {
    delete base.bagImageDataUrl;
    changed = true;
  }
  if (singleDosePortions !== undefined) {
    base.singleDosePortions = singleDosePortions;
    changed = true;
  } else if ("singleDosePortions" in base) {
    delete base.singleDosePortions;
    changed = true;
  }
  if (changed) {
    return {
      shouldSend: true,
      extras: Object.keys(base).length > 0 ? base : null,
    };
  }
  return { shouldSend: false, extras: null };
}

function toDecaidRoastLevel(profile?: PantaBean["roastProfile"]): string | undefined {
  switch (profile) {
    case "Ultra-Light/Nordic":
      return "ultra-light";
    case "Light":
      return "light";
    case "Medium-Light":
      return "medium-light";
    case "Medium":
      return "medium";
    case "Dark":
      return "dark";
    default:
      return undefined;
  }
}

function buildDecaidBatchPayload(params: {
  weight: number;
  weightRemaining?: number;
  scaScore?: number;
  roastDateIso?: string;
  roastLevel?: string;
  harvestDate?: string;
  frozen: boolean;
  freezeDateIso?: string;
  unfreezeDateIso?: string;
  archived?: boolean;
  extrasResult?: { shouldSend: boolean; extras: Record<string, unknown> | null };
  isUpdate: boolean;
}): Record<string, unknown> {
  if (params.isUpdate) {
    return {
      weight: params.weight,
      ...(params.weightRemaining !== undefined ? { weightRemaining: params.weightRemaining } : {}),
      qualityScore: params.scaScore !== undefined ? params.scaScore : null,
      roastDate: params.roastDateIso ?? null,
      roastLevel: params.roastLevel ?? null,
      harvestDate: params.harvestDate ?? null,
      frozen: params.frozen,
      freezeDate: params.freezeDateIso ?? null,
      unfreezeDate: params.unfreezeDateIso ?? null,
      ...(params.archived !== undefined ? { archived: Boolean(params.archived) } : {}),
      ...(params.extrasResult?.shouldSend ? { extras: params.extrasResult.extras } : {}),
    };
  }
  return {
    weight: params.weight,
    ...(params.scaScore !== undefined ? { qualityScore: params.scaScore } : {}),
    ...(params.roastDateIso ? { roastDate: params.roastDateIso } : {}),
    ...(params.roastLevel ? { roastLevel: params.roastLevel } : {}),
    ...(params.harvestDate ? { harvestDate: params.harvestDate } : {}),
    frozen: params.frozen,
    ...(params.freezeDateIso ? { freezeDate: params.freezeDateIso } : {}),
    ...(params.unfreezeDateIso ? { unfreezeDate: params.unfreezeDateIso } : {}),
    ...(params.extrasResult?.shouldSend && params.extrasResult.extras ? { extras: params.extrasResult.extras } : {}),
  };
}

export interface SaveBeanToDecaidResult {
  beanId: string;
  batchId?: string;
}

/**
 * Persists a PantaBean and its active BeanBatch (weight / weightRemaining / roast metadata)
 * back to Decaid Gateway (/api/v1/beans & /api/v1/bean-batches) so DYE2 and
 * other skins stay synchronized when beans are created, edited, or consumed in PantaRhei.
 */
export async function saveBeanToDecaid(
  baseUrl: string,
  bean: PantaBean,
  options?: { skipBatchSync?: boolean }
): Promise<SaveBeanToDecaidResult | null> {
  if (!bean.name || !bean.roaster) return null;

  const variety = Array.isArray(bean.varietal)
    ? bean.varietal
    : typeof bean.varietal === "string" && bean.varietal.trim()
    ? bean.varietal.split(/[,/]/).map((s) => s.trim()).filter(Boolean)
    : undefined;

  let altitudeNumbers: number[] | undefined;
  if (typeof bean.altitude === "string") {
    const matches = bean.altitude.replace(/,/g, "").match(/\d{3,4}/g);
    if (matches && matches.length > 0) {
      altitudeNumbers = matches.slice(0, 2).map((n) => parseInt(n, 10));
    }
  }

  const createPayload: Record<string, unknown> = {
    roaster: bean.roaster,
    name: bean.name,
    ...(bean.countryOfOrigin?.trim() ? { country: bean.countryOfOrigin.trim() } : {}),
    ...(bean.region?.trim() ? { region: bean.region.trim() } : {}),
    ...(bean.farm?.trim() ? { producer: bean.farm.trim() } : {}),
    ...(bean.process?.trim() ? { processing: bean.process.trim() } : {}),
    ...(variety && variety.length > 0 ? { variety } : {}),
    ...(altitudeNumbers ? { altitude: altitudeNumbers } : {}),
    ...(bean.baristaNotes?.trim() ? { notes: bean.baristaNotes.trim() } : {}),
    ...(bean.archived !== undefined ? { archived: Boolean(bean.archived) } : {}),
  };

  const updatePayload: Record<string, unknown> = {
    roaster: bean.roaster,
    name: bean.name,
    country: bean.countryOfOrigin?.trim() || null,
    region: bean.region?.trim() || null,
    producer: bean.farm?.trim() || null,
    processing: bean.process?.trim() || null,
    variety: variety && variety.length > 0 ? variety : null,
    altitude: altitudeNumbers ?? null,
    notes: bean.baristaNotes?.trim() || null,
    ...(bean.archived !== undefined ? { archived: Boolean(bean.archived) } : {}),
  };

  let canonicalBeanId: string | null = null;
  let shouldPostCreate = !bean.id || !UUID_REGEX.test(bean.id);
  try {
    if (bean.id && UUID_REGEX.test(bean.id)) {
      const res = await fetch(`${baseUrl}/api/v1/beans/${encodeURIComponent(bean.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatePayload),
        signal: createTimeoutSignal(4000),
      });
      if (res.ok) {
        canonicalBeanId = bean.id;
      } else if (res.status === 404) {
        shouldPostCreate = true;
      } else {
        return null;
      }
    }

    if (!canonicalBeanId && shouldPostCreate) {
      const createRes = await fetch(`${baseUrl}/api/v1/beans`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createPayload),
        signal: createTimeoutSignal(4000),
      });
      if (!createRes.ok) return null;
      const created = await createRes.json().catch(() => null);
      canonicalBeanId = created?.id || null;
    }
  } catch {
    return null;
  }

  if (!canonicalBeanId) return null;
  if (options?.skipBatchSync) {
    return { beanId: canonicalBeanId, ...(bean.batchId ? { batchId: bean.batchId } : {}) };
  }

  const roastLevel = toDecaidRoastLevel(bean.roastProfile);
  const harvestDate = bean.cropYear?.trim() || undefined;

  // Multi-bag beans: sync each individual batch with its own weight/dates instead of overwriting Bag 1 with aggregate totals
  if (bean.batches && bean.batches.length > 1) {
    let resolvedBatchId = bean.batchId;
    try {
      for (const b of bean.batches) {
        const bWeight =
          typeof b.weight === "number" && Number.isFinite(b.weight) && b.weight > 0
            ? b.weight
            : 250;
        const bRemaining =
          typeof b.weightRemaining === "number" && Number.isFinite(b.weightRemaining) && b.weightRemaining >= 0
            ? Math.min(bWeight, Math.round(b.weightRemaining * 10) / 10)
            : bWeight;
        const bRoastDateIso = toIsoDateTime(b.roastDate ?? bean.roastDate);
        const bFrozen = Boolean(b.frozen ?? bean.isFrozen);
        const bFreezeDateIso = toIsoDateTime(b.frozenDate ?? bean.frozenDate);
        const bUnfreezeDateIso = !bFrozen ? toIsoDateTime(b.thawedDate ?? bean.thawedDate) : undefined;
        const bScaScore = normalizeScaScore(b.qualityScore ?? bean.scaScore);
        const bSingleDose = normalizeSingleDosePortions(b.singleDosePortions);
        const isPrimaryBatch =
          b.id === bean.batchId ||
          (!bean.batchId && !b.archived && b === bean.batches.find((x) => !x.archived));
        const bExtrasResult = buildExtrasWithSingleDosePortions(
          b.extras,
          bSingleDose,
          isPrimaryBatch ? (bean.bagImageDataUrl || "") : ""
        );
        const bArchived = Boolean(b.archived);

        if (b.id && !b.id.startsWith("local-batch-")) {
          const putRes = await fetch(
            `${baseUrl}/api/v1/bean-batches/${encodeURIComponent(b.id)}`,
            {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(
                buildDecaidBatchPayload({
                  weight: bWeight,
                  weightRemaining: bRemaining,
                  scaScore: bScaScore,
                  roastDateIso: bRoastDateIso,
                  roastLevel,
                  harvestDate,
                  frozen: bFrozen,
                  freezeDateIso: bFreezeDateIso,
                  unfreezeDateIso: bUnfreezeDateIso,
                  archived: bArchived,
                  extrasResult: bExtrasResult,
                  isUpdate: true,
                })
              ),
              signal: createTimeoutSignal(4000),
            }
          );
          if (putRes.ok && !resolvedBatchId && !bArchived) {
            resolvedBatchId = b.id;
          }
        } else {
          const createRes = await fetch(
            `${baseUrl}/api/v1/beans/${encodeURIComponent(canonicalBeanId)}/batches`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(
                buildDecaidBatchPayload({
                  weight: bWeight,
                  scaScore: bScaScore,
                  roastDateIso: bRoastDateIso,
                  roastLevel,
                  harvestDate,
                  frozen: bFrozen,
                  freezeDateIso: bFreezeDateIso,
                  unfreezeDateIso: bUnfreezeDateIso,
                  extrasResult: bExtrasResult,
                  isUpdate: false,
                })
              ),
              signal: createTimeoutSignal(4000),
            }
          );
          if (createRes.ok) {
            const created = await createRes.json().catch(() => null);
            if (created?.id) {
              if (bRemaining !== bWeight || bArchived) {
                await fetch(
                  `${baseUrl}/api/v1/bean-batches/${encodeURIComponent(created.id)}`,
                  {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      weightRemaining: bRemaining,
                      archived: bArchived,
                    }),
                    signal: createTimeoutSignal(4000),
                  }
                ).catch(() => null);
              }
              if (bean.batchId === b.id || (!resolvedBatchId && !bArchived)) {
                resolvedBatchId = created.id;
              }
            }
          }
        }
      }
    } catch {
      // Fall back to canonicalBeanId if batch sync partially fails
    }
    return { beanId: canonicalBeanId, ...(resolvedBatchId ? { batchId: resolvedBatchId } : {}) };
  }

  const totalWeight =
    typeof bean.totalGrams === "number" && Number.isFinite(bean.totalGrams) && bean.totalGrams > 0
      ? bean.totalGrams
      : 250;
  const remainingWeight =
    typeof bean.remainingGrams === "number" && Number.isFinite(bean.remainingGrams) && bean.remainingGrams >= 0
      ? Math.min(totalWeight, Math.round(bean.remainingGrams * 10) / 10)
      : totalWeight;
  const roastDateIso = toIsoDateTime(bean.roastDate);
  const freezeDateIso = toIsoDateTime(bean.frozenDate);
  const unfreezeDateIso = !bean.isFrozen ? toIsoDateTime(bean.thawedDate) : undefined;

  const scaScore = normalizeScaScore(bean.scaScore);
  const singleDosePortions = normalizeSingleDosePortions(bean.singleDosePortions);
  const activeBatch =
    bean.batches?.find((b) => b.id === bean.batchId) ||
    bean.batches?.find((b) => !b.archived);
  const extrasResult = buildExtrasWithSingleDosePortions(
    activeBatch?.extras,
    singleDosePortions,
    bean.bagImageDataUrl || ""
  );

  const batchUpdatePayload = buildDecaidBatchPayload({
    weight: totalWeight,
    weightRemaining: remainingWeight,
    scaScore,
    roastDateIso,
    roastLevel,
    harvestDate,
    frozen: Boolean(bean.isFrozen),
    freezeDateIso,
    unfreezeDateIso,
    archived: bean.archived,
    extrasResult,
    isUpdate: true,
  });

  try {
    if (bean.batchId && !bean.batchId.startsWith("local-batch-")) {
      const putBatchRes = await fetch(
        `${baseUrl}/api/v1/bean-batches/${encodeURIComponent(bean.batchId)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(batchUpdatePayload),
          signal: createTimeoutSignal(4000),
        }
      );
      if (putBatchRes.ok) {
        return { beanId: canonicalBeanId, batchId: bean.batchId };
      }
    }

    const listBatchesRes = await fetch(
      `${baseUrl}/api/v1/beans/${encodeURIComponent(canonicalBeanId)}/batches`,
      {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        signal: createTimeoutSignal(4000),
      }
    );
    if (listBatchesRes.ok) {
      const listData = await listBatchesRes.json().catch(() => null);
      const items = Array.isArray(listData)
        ? listData
        : Array.isArray(listData?.items)
        ? listData.items
        : [];
      const existingBatch = selectPreferredBatch(items);
      if (existingBatch?.id) {
        const putExistingRes = await fetch(
          `${baseUrl}/api/v1/bean-batches/${encodeURIComponent(existingBatch.id)}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(batchUpdatePayload),
            signal: createTimeoutSignal(4000),
          }
        );
        if (putExistingRes.ok) {
          return { beanId: canonicalBeanId, batchId: existingBatch.id };
        }
      }
    }

    const createBatchPayload = buildDecaidBatchPayload({
      weight: totalWeight,
      scaScore,
      roastDateIso,
      roastLevel,
      harvestDate,
      frozen: Boolean(bean.isFrozen),
      freezeDateIso,
      unfreezeDateIso,
      extrasResult,
      isUpdate: false,
    });
    const createBatchRes = await fetch(
      `${baseUrl}/api/v1/beans/${encodeURIComponent(canonicalBeanId)}/batches`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createBatchPayload),
        signal: createTimeoutSignal(4000),
      }
    );
    if (createBatchRes.ok) {
      const createdBatch = await createBatchRes.json().catch(() => null);
      if (createdBatch?.id) {
        if (remainingWeight !== totalWeight || bean.archived) {
          await fetch(
            `${baseUrl}/api/v1/bean-batches/${encodeURIComponent(createdBatch.id)}`,
            {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                weightRemaining: remainingWeight,
                ...(bean.archived !== undefined ? { archived: Boolean(bean.archived) } : {}),
              }),
              signal: createTimeoutSignal(4000),
            }
          ).catch(() => null);
        }
        return { beanId: canonicalBeanId, batchId: createdBatch.id };
      }
    }
  } catch {
    // Gracefully fall back to beanId when batch sync is unavailable
  }

  return { beanId: canonicalBeanId };
}

export interface ReconcilePostShotBeanWeightResult {
  beanId?: string;
  batchId?: string;
  remainingGrams: number;
  singleDosePortions?: number;
  updatedRemotely: boolean;
}

/**
 * Reconciles a bean batch's weightRemaining with Decaid after a shot finishes.
 * Checks GET /api/v1/bean-batches/{id} first so if Decaid/DYE2 already decremented
 * the batch on shot completion, PantaRhei adopts that value without double-deducting.
 */
export async function reconcilePostShotBeanWeight(
  baseUrl: string,
  bean: PantaBean,
  preShotRemainingGrams: number,
  doseGrams: number
): Promise<ReconcilePostShotBeanWeightResult> {
  const hasSingleDosePortions =
    typeof bean.singleDosePortions === "number" &&
    Number.isFinite(bean.singleDosePortions) &&
    bean.singleDosePortions > 0;
  if ((bean.weightTracked === false || (bean.totalGrams ?? 0) <= 0) && !hasSingleDosePortions) {
    return {
      beanId: bean.id,
      batchId: bean.batchId,
      remainingGrams: Math.max(0, bean.remainingGrams ?? 0),
      ...(typeof bean.singleDosePortions === "number" ? { singleDosePortions: bean.singleDosePortions } : {}),
      updatedRemotely: false,
    };
  }

  const safePreShot =
    typeof preShotRemainingGrams === "number" && Number.isFinite(preShotRemainingGrams)
      ? preShotRemainingGrams
      : bean.totalGrams || 250;
  const safeDose = Number.isFinite(doseGrams) && doseGrams > 0 ? doseGrams : 0;
  const expectedRemaining = Math.max(0, Math.round((safePreShot - safeDose) * 10) / 10);
  const nextSingleDosePortions =
    typeof bean.singleDosePortions === "number" && Number.isFinite(bean.singleDosePortions)
      ? safeDose > 0
        ? Math.max(0, Math.round(bean.singleDosePortions) - 1)
        : Math.round(bean.singleDosePortions)
      : undefined;

  const activeBatches = (bean.batches || []).filter((b) => !b.archived);
  if (activeBatches.length > 1) {
    const deducted = deductBeanDose(bean, safeDose);
    let anyOk = false;
    let totalResolvedRemaining = 0;
    for (const nextBatch of deducted.batches || []) {
      const prevBatch = (bean.batches || []).find((b) => b.id === nextBatch.id);
      const batchChanged =
        prevBatch &&
        (prevBatch.weightRemaining !== nextBatch.weightRemaining ||
          prevBatch.singleDosePortions !== nextBatch.singleDosePortions ||
          Boolean(prevBatch.archived) !== Boolean(nextBatch.archived));

      if (batchChanged && nextBatch.id && !nextBatch.id.startsWith("local-batch-")) {
        let remoteAlreadyDecremented = false;
        let remoteExtras: unknown = nextBatch.extras;
        let resolvedBatchRemaining = nextBatch.weightRemaining ?? 0;

        try {
          const getRes = await fetch(
            `${baseUrl}/api/v1/bean-batches/${encodeURIComponent(nextBatch.id)}`,
            {
              method: "GET",
              headers: { "Content-Type": "application/json" },
              signal: createTimeoutSignal(4000),
            }
          );
          if (getRes.ok) {
            const remoteBatch = await getRes.json().catch(() => null);
            if (remoteBatch?.extras && typeof remoteBatch.extras === "object" && !Array.isArray(remoteBatch.extras)) {
              remoteExtras = remoteBatch.extras;
            }
            const prevRem = prevBatch.weightRemaining ?? prevBatch.weight ?? 0;
            const nextRem = nextBatch.weightRemaining ?? 0;
            if (
              safeDose > 0 &&
              typeof remoteBatch?.weightRemaining === "number" &&
              Number.isFinite(remoteBatch.weightRemaining) &&
              remoteBatch.weightRemaining <= nextRem + 0.05 &&
              remoteBatch.weightRemaining < prevRem - 0.05
            ) {
              remoteAlreadyDecremented = true;
              resolvedBatchRemaining = Math.max(0, Math.round(remoteBatch.weightRemaining * 10) / 10);
              anyOk = true;
            }
          }
        } catch {}

        if (!nextBatch.archived) {
          totalResolvedRemaining += resolvedBatchRemaining;
        }

        const putBody: Record<string, unknown> = {
          ...(!remoteAlreadyDecremented
            ? {
                ...(typeof nextBatch.weight === "number" && nextBatch.weight > 0
                  ? { weight: nextBatch.weight }
                  : {}),
                weightRemaining: nextBatch.weightRemaining ?? 0,
              }
            : {}),
          ...(typeof nextBatch.singleDosePortions === "number"
            ? {
                extras: {
                  ...(remoteExtras && typeof remoteExtras === "object" && !Array.isArray(remoteExtras)
                    ? (remoteExtras as Record<string, unknown>)
                    : {}),
                  singleDosePortions: nextBatch.singleDosePortions,
                },
              }
            : {}),
          ...(nextBatch.archived !== undefined ? { archived: Boolean(nextBatch.archived) } : {}),
        };

        if (Object.keys(putBody).length > 0) {
          try {
            const putRes = await fetch(
              `${baseUrl}/api/v1/bean-batches/${encodeURIComponent(nextBatch.id)}`,
              {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(putBody),
                signal: createTimeoutSignal(4000),
              }
            );
            if (putRes.ok) anyOk = true;
          } catch {}
        }
      } else if (!nextBatch.archived) {
        totalResolvedRemaining += nextBatch.weightRemaining ?? nextBatch.weight ?? 0;
      }
    }
    return {
      beanId: bean.id,
      batchId: deducted.batchId,
      remainingGrams: Math.round(totalResolvedRemaining * 10) / 10,
      ...(deducted.singleDosePortions !== undefined
        ? { singleDosePortions: deducted.singleDosePortions }
        : {}),
      updatedRemotely: anyOk,
    };
  }

  if (bean.batchId && !bean.batchId.startsWith("local-batch-")) {
    try {
      const getRes = await fetch(
        `${baseUrl}/api/v1/bean-batches/${encodeURIComponent(bean.batchId)}`,
        {
          method: "GET",
          headers: { "Content-Type": "application/json" },
          signal: createTimeoutSignal(4000),
        }
      );
      if (getRes.ok) {
        const remoteBatch = await getRes.json().catch(() => null);
        const remoteAlreadyDecremented =
          safeDose > 0 &&
          typeof remoteBatch?.weightRemaining === "number" &&
          Number.isFinite(remoteBatch.weightRemaining) &&
          remoteBatch.weightRemaining <= expectedRemaining + 0.05 &&
          remoteBatch.weightRemaining < safePreShot - 0.05;
        const resolvedRemaining = remoteAlreadyDecremented
          ? Math.max(0, Math.round(remoteBatch.weightRemaining * 10) / 10)
          : expectedRemaining;

        const activeBatchWeight =
          activeBatches.find((b) => b.id === bean.batchId)?.weight ||
          bean.totalGrams ||
          250;
        const putBody: Record<string, unknown> = {
          ...(!remoteAlreadyDecremented
            ? {
                weight: activeBatchWeight,
                weightRemaining: expectedRemaining,
              }
            : {}),
          ...(typeof nextSingleDosePortions === "number"
            ? {
                extras: {
                  ...(remoteBatch?.extras && typeof remoteBatch.extras === "object" && !Array.isArray(remoteBatch.extras)
                    ? remoteBatch.extras
                    : {}),
                  singleDosePortions: nextSingleDosePortions,
                },
              }
            : {}),
        };

        let putOk = remoteAlreadyDecremented;
        if (Object.keys(putBody).length > 0) {
          const putRes = await fetch(
            `${baseUrl}/api/v1/bean-batches/${encodeURIComponent(bean.batchId)}`,
            {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(putBody),
              signal: createTimeoutSignal(4000),
            }
          );
          putOk = remoteAlreadyDecremented || putRes.ok;
        }
        if (putOk) {
          return {
            beanId: bean.id,
            batchId: bean.batchId,
            remainingGrams: resolvedRemaining,
            ...(nextSingleDosePortions !== undefined
              ? { singleDosePortions: nextSingleDosePortions }
              : {}),
            updatedRemotely: true,
          };
        }
      }
    } catch {
      // Fall through to saveBeanToDecaid fallback
    }
  }

  const saved = await saveBeanToDecaid(baseUrl, {
    ...bean,
    remainingGrams: expectedRemaining,
    ...(nextSingleDosePortions !== undefined ? { singleDosePortions: nextSingleDosePortions } : {}),
  });
  return {
    beanId: saved?.beanId ?? bean.id,
    batchId: saved?.batchId,
    remainingGrams: expectedRemaining,
    ...(nextSingleDosePortions !== undefined ? { singleDosePortions: nextSingleDosePortions } : {}),
    updatedRemotely: Boolean(saved?.batchId),
  };
}

export interface AddNewBagBatchResult {
  beanId: string;
  batchId?: string;
  archivedOldBatchId?: string;
}

/**
 * Adds a new BeanBatch (bag) under an existing Decaid Bean, archiving the previous empty batch if depleted.
 */
export async function addNewBagBatchToDecaid(
  baseUrl: string,
  bean: PantaBean,
  newBag: {
    weight: number;
    remainingGrams?: number;
    singleDosePortions?: number;
    roastDate?: string;
    roastProfile?: PantaBean["roastProfile"];
    scaScore?: number;
    isFrozen?: boolean;
    frozenDate?: string;
  }
): Promise<AddNewBagBatchResult | null> {
  const savedBean = await saveBeanToDecaid(
    baseUrl,
    { ...bean, archived: false },
    { skipBatchSync: true }
  );
  const canonicalBeanId =
    savedBean?.beanId || (bean.id && UUID_REGEX.test(bean.id) ? bean.id : null);
  if (!canonicalBeanId) return null;

  let archivedOldBatchId: string | undefined;
  const depletedBatchIds = new Set<string>();
  for (const b of bean.batches || []) {
    if (!b.archived && (b.weightRemaining ?? 0) <= 0 && b.id && !b.id.startsWith("local-batch-")) {
      depletedBatchIds.add(b.id);
    }
  }
  if (bean.batchId && !bean.batchId.startsWith("local-batch-") && (bean.remainingGrams ?? 0) <= 0) {
    depletedBatchIds.add(bean.batchId);
  }
  for (const oldBatchId of depletedBatchIds) {
    try {
      const archRes = await fetch(
        `${baseUrl}/api/v1/bean-batches/${encodeURIComponent(oldBatchId)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ archived: true, weightRemaining: 0 }),
          signal: createTimeoutSignal(4000),
        }
      );
      if (archRes.ok && !archivedOldBatchId) {
        archivedOldBatchId = oldBatchId;
      }
    } catch {}
  }

  const safeWeight =
    typeof newBag.weight === "number" && Number.isFinite(newBag.weight) && newBag.weight > 0
      ? newBag.weight
      : 250;
  const safeRemaining =
    typeof newBag.remainingGrams === "number" &&
    Number.isFinite(newBag.remainingGrams) &&
    newBag.remainingGrams >= 0
      ? Math.min(safeWeight, Math.round(newBag.remainingGrams * 10) / 10)
      : safeWeight;
  const roastDateIso = toIsoDateTime(newBag.roastDate);
  const roastLevel = toDecaidRoastLevel(newBag.roastProfile ?? bean.roastProfile);
  const bagQualityScore = normalizeScaScore(newBag.scaScore ?? bean.scaScore);
  const bagSingleDoses = normalizeSingleDosePortions(newBag.singleDosePortions);
  const freezeDateIso = newBag.isFrozen ? toIsoDateTime(newBag.frozenDate) : undefined;

  try {
    const createRes = await fetch(
      `${baseUrl}/api/v1/beans/${encodeURIComponent(canonicalBeanId)}/batches`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weight: safeWeight,
          ...(bagQualityScore !== undefined ? { qualityScore: bagQualityScore } : {}),
          ...(bagSingleDoses !== undefined ? { extras: { singleDosePortions: bagSingleDoses } } : {}),
          ...(roastDateIso ? { roastDate: roastDateIso } : {}),
          ...(roastLevel ? { roastLevel } : {}),
          frozen: Boolean(newBag.isFrozen),
          ...(freezeDateIso ? { freezeDate: freezeDateIso } : {}),
        }),
        signal: createTimeoutSignal(4000),
      }
    );
    if (!createRes.ok) {
      return { beanId: canonicalBeanId, archivedOldBatchId };
    }
    const createdBatch = await createRes.json().catch(() => null);
    if (createdBatch?.id && (safeRemaining !== safeWeight || safeRemaining <= 0)) {
      await fetch(
        `${baseUrl}/api/v1/bean-batches/${encodeURIComponent(createdBatch.id)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            weightRemaining: safeRemaining,
            ...(safeRemaining <= 0 ? { archived: true } : {}),
          }),
          signal: createTimeoutSignal(4000),
        }
      ).catch(() => null);
    }
    return {
      beanId: canonicalBeanId,
      batchId: createdBatch?.id,
      archivedOldBatchId,
    };
  } catch {
    return { beanId: canonicalBeanId, archivedOldBatchId };
  }
}

/**
 * Queries Decaid shot history for a specific bean to compute total lifetime shots and grams consumed.
 */
export async function fetchDecaidBeanConsumption(
  baseUrl: string,
  bean: PantaBean
): Promise<{ shotCount: number; consumedGrams: number } | null> {
  const seenIds = new Set<string>();
  let totalConsumed = 0;

  const paginateShots = async (queryKey: "beanId" | "coffeeName", queryValue: string) => {
    const maxPages = 20;
    const pageSize = 100;
    const normRoaster = (bean.roaster || "").trim().toLowerCase();

    for (let page = 0; page < maxPages; page++) {
      const offset = page * pageSize;
      const url =
        queryKey === "beanId"
          ? `${baseUrl}/api/v1/shots?beanId=${encodeURIComponent(queryValue)}&limit=${pageSize}&offset=${offset}`
          : `${baseUrl}/api/v1/shots?coffeeName=${encodeURIComponent(queryValue)}&limit=${pageSize}&offset=${offset}`;

      const res = await fetch(url, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        signal: createTimeoutSignal(5000),
      });
      if (!res.ok) break;
      const data = await res.json().catch(() => null);
      const items: any[] = Array.isArray(data)
        ? data
        : Array.isArray(data?.items)
        ? data.items
        : [];
      if (items.length === 0) break;

      for (const s of items) {
        const sid = typeof s?.id === "string" ? s.id : `${s?.timestamp || ""}-${seenIds.size}`;
        if (seenIds.has(sid)) continue;
        if (queryKey === "coffeeName") {
          const sRoaster = String(s?.workflow?.context?.coffeeRoaster || "").trim().toLowerCase();
          if (normRoaster && sRoaster && sRoaster !== normRoaster) continue;
        }
        seenIds.add(sid);
        const dose = Number(
          s?.annotations?.actualDoseWeight ??
            s?.workflow?.context?.targetDoseWeight ??
            bean.targetDose ??
            18.0
        );
        if (Number.isFinite(dose) && dose > 0) {
          totalConsumed += dose;
        }
      }

      const totalAvailable = typeof data?.total === "number" ? data.total : undefined;
      if (items.length < pageSize || (totalAvailable !== undefined && offset + items.length >= totalAvailable)) {
        break;
      }
    }
  };

  try {
    if (bean.id && UUID_REGEX.test(bean.id)) {
      await paginateShots("beanId", bean.id);
    }
    if (seenIds.size === 0 && bean.name?.trim()) {
      await paginateShots("coffeeName", bean.name.trim());
    }
    return {
      shotCount: seenIds.size,
      consumedGrams: Math.round(totalConsumed * 10) / 10,
    };
  } catch {
    return null;
  }
}
