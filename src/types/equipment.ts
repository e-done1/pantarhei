/**
 * PantaRhei Equipment Inventory & Shot Preparation Metadata Types
 *
 * Tracks hardware gear catalogs (Grinders, Burrs, Baskets, Scales, Tampers,
 * Distributors, WDT tools, RDT preparations) and active gear selections per extraction.
 */

import { scheduleSettingsBundleSync } from "../services/settingsPersistence.ts";

export interface FreezerEquipmentItem {
  id: string;
  name: string;
  temperatureC: number;
}

export interface EquipmentInventory {
  grinders: string[];
  burrs: string[];
  baskets: string[];
  scales: string[];
  tampers: string[];
  distributors: string[];
  wdt: string[];
  rdt: string[];
  freezers: FreezerEquipmentItem[];
}

export interface ActiveEquipmentSelection {
  grinder?: string;
  burrs?: string;
  basket?: string;
  scale?: string;
  tampers: string[];
  distributors: string[];
  wdt: string[];
  rdt: string[];
  freezerId?: string;
  freezerTempC?: number;
}

/**
 * Calculates the aging slowdown factor based on freezer cabin temperature:
 * - At -18°C: slows aging by a factor of 12 (12 days in freezer = 1 day room temp)
 * - Below -40°C: slows aging by a factor of ~50 (50 days in freezer = 1 day room temp)
 * - Continuously interpolated across intermediate and ultra-low temperatures
 */
export function getFreezerSlowdownFactor(tempCelsius = -18): number {
  if (tempCelsius >= 0) return 1; // Room temperature or above freezing: no slowdown
  if (tempCelsius >= -18) {
    // Continuous scale between 0°C (factor 1) and -18°C (factor 12)
    const ratio = (-tempCelsius) / 18;
    return Math.round((1 + ratio * 11) * 10) / 10;
  }
  if (tempCelsius >= -40) {
    // Continuous scale between -18°C (factor 12) and -40°C (factor 50)
    const ratio = (-tempCelsius - 18) / (40 - 18);
    return Math.round((12 + ratio * 38) * 10) / 10;
  }
  // Below -40°C (e.g. -45°C, -80°C ultra-low freezer): at least 50, scaling up to 75 at -80°C
  const extraRatio = Math.min(1, (-tempCelsius - 40) / 40);
  return Math.round((50 + extraRatio * 25) * 10) / 10;
}

export const DEFAULT_FREEZERS: FreezerEquipmentItem[] = [
  {
    id: "freezer-std",
    name: "Standard Freezer",
    temperatureC: -18,
  },
  {
    id: "freezer-deep",
    name: "Deep Freezer",
    temperatureC: -40,
  },
];

export const DEFAULT_EQUIPMENT_INVENTORY: EquipmentInventory = {
  grinders: [
    "KafaTek Monolith Flat MAX",
    "Lagom P64",
    "Niche Zero",
    "Mazzer Philos",
    "Weber EG-1",
  ],
  burrs: [
    "Shuriken LM 98mm",
    "SSP 64mm Cast Red Speed",
    "Mazzer I200D 64mm",
    "Gorilla Gear 64mm",
  ],
  baskets: [
    "Decent CB 18g",
    "Decent NB 20g",
    "Wafo Spirit 18-20g",
    "IMS Competition 18g",
    "VST 18g Precision",
  ],
  scales: [
    "Decent Scale DS-104",
    "Acaia Lunar 2021",
    "Felicita Arc",
    "Bookoo Themis",
  ],
  tampers: [
    "Normcore V4 Spring 58.5mm",
    "Decent Calibrated Tamper",
    "Force Tamper 58.5mm",
    "Big-Step 58.55mm",
  ],
  distributors: [
    "Jack Precision Leveler",
    "Wedge 58.5mm Distributor",
    "OCD V3 Distributor",
  ],
  wdt: [
    "AutoComb Spinning WDT",
    "0.25mm 9-Prong Needle Tool",
    "Umikot Planetary WDT",
    "Moonraker WDT",
  ],
  rdt: [
    "2 Sprays Distilled Water",
    "1 Spray Ionized Droplet Mist",
    "Ross Droplet Technique (Single Drop)",
  ],
  freezers: DEFAULT_FREEZERS,
};

export const DEFAULT_ACTIVE_EQUIPMENT: ActiveEquipmentSelection = {
  grinder: "KafaTek Monolith Flat MAX",
  burrs: "Shuriken LM 98mm",
  basket: "Decent CB 18g",
  scale: "Decent Scale DS-104",
  tampers: ["Normcore V4 Spring 58.5mm"],
  distributors: [],
  wdt: ["AutoComb Spinning WDT"],
  rdt: ["2 Sprays Distilled Water"],
  freezerId: "freezer-std",
  freezerTempC: -18,
};

export const EQUIPMENT_INVENTORY_STORAGE_KEY = "pantarhei_equipment_inventory";
export const ACTIVE_EQUIPMENT_STORAGE_KEY = "pantarhei_active_equipment_selection";

export function loadEquipmentInventory(): EquipmentInventory {
  if (typeof window === "undefined") return DEFAULT_EQUIPMENT_INVENTORY;
  try {
    const raw = localStorage.getItem(EQUIPMENT_INVENTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        grinders: Array.isArray(parsed.grinders) ? parsed.grinders : DEFAULT_EQUIPMENT_INVENTORY.grinders,
        burrs: Array.isArray(parsed.burrs) ? parsed.burrs : DEFAULT_EQUIPMENT_INVENTORY.burrs,
        baskets: Array.isArray(parsed.baskets) ? parsed.baskets : DEFAULT_EQUIPMENT_INVENTORY.baskets,
        scales: Array.isArray(parsed.scales) ? parsed.scales : DEFAULT_EQUIPMENT_INVENTORY.scales,
        tampers: Array.isArray(parsed.tampers) ? parsed.tampers : DEFAULT_EQUIPMENT_INVENTORY.tampers,
        distributors: Array.isArray(parsed.distributors) ? parsed.distributors : DEFAULT_EQUIPMENT_INVENTORY.distributors,
        wdt: Array.isArray(parsed.wdt) ? parsed.wdt : DEFAULT_EQUIPMENT_INVENTORY.wdt,
        rdt: Array.isArray(parsed.rdt) ? parsed.rdt : DEFAULT_EQUIPMENT_INVENTORY.rdt,
        freezers: Array.isArray(parsed.freezers) && parsed.freezers.length > 0
          ? parsed.freezers.map((f: any, idx: number) => {
              if (typeof f === "string") {
                const isDeep = f.toLowerCase().includes("deep") || f.includes("-40");
                return {
                  id: `freezer-${idx}`,
                  name: f,
                  temperatureC: isDeep ? -40 : -18,
                };
              }
              return {
                id: f.id || `freezer-${idx}`,
                name: f.name || "Freezer",
                temperatureC: typeof f.temperatureC === "number" ? f.temperatureC : -18,
              };
            })
          : DEFAULT_FREEZERS,
      };
    }
  } catch {}
  return DEFAULT_EQUIPMENT_INVENTORY;
}

export function saveEquipmentInventory(inv: EquipmentInventory): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(EQUIPMENT_INVENTORY_STORAGE_KEY, JSON.stringify(inv));
    scheduleSettingsBundleSync();
  } catch {}
}

export function loadActiveEquipment(): ActiveEquipmentSelection {
  if (typeof window === "undefined") return DEFAULT_ACTIVE_EQUIPMENT;
  try {
    const raw = localStorage.getItem(ACTIVE_EQUIPMENT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        grinder: parsed.grinder,
        burrs: parsed.burrs,
        basket: parsed.basket,
        scale: parsed.scale,
        tampers: Array.isArray(parsed.tampers) ? parsed.tampers : [],
        distributors: Array.isArray(parsed.distributors) ? parsed.distributors : [],
        wdt: Array.isArray(parsed.wdt) ? parsed.wdt : [],
        rdt: Array.isArray(parsed.rdt) ? parsed.rdt : [],
        freezerId: parsed.freezerId || DEFAULT_ACTIVE_EQUIPMENT.freezerId,
        freezerTempC: typeof parsed.freezerTempC === "number" ? parsed.freezerTempC : DEFAULT_ACTIVE_EQUIPMENT.freezerTempC,
      };
    }
  } catch {}
  return DEFAULT_ACTIVE_EQUIPMENT;
}

export function saveActiveEquipment(active: ActiveEquipmentSelection): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(ACTIVE_EQUIPMENT_STORAGE_KEY, JSON.stringify(active));
    scheduleSettingsBundleSync();
  } catch {}
}

/**
 * Returns a human-readable one-line summary of the selected equipment for the cockpit bubble
 */
export function formatEquipmentSummary(eq: ActiveEquipmentSelection): string {
  const parts: string[] = [];
  if (eq.grinder) {
    if (eq.burrs) {
      parts.push(`${eq.grinder} (${eq.burrs})`);
    } else {
      parts.push(eq.grinder);
    }
  }
  if (eq.basket) parts.push(eq.basket);
  if (eq.wdt && eq.wdt.length > 0) parts.push(`WDT: ${eq.wdt.join(", ")}`);
  if (eq.tampers && eq.tampers.length > 0) parts.push(eq.tampers[0]);
  if (eq.rdt && eq.rdt.length > 0) parts.push(eq.rdt[0]);

  if (parts.length === 0) return "No gear selected";
  return parts.join(" · ");
}
