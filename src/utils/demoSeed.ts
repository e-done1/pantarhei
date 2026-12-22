/**
 * Opt-in Demo Dataset Bootstrapper (`?demo=seed` / `?demo=reset`)
 *
 * Strictly inert during normal visits. Only activates when the URL contains
 * `?demo=seed` (or `?demo=1`) to populate realistic specialty-coffee records
 * for browser testing without a live DE1/Decaid backend, or `?demo=reset`
 * to clear all `pantarhei_*` keys.
 */

import type { PantaBean } from "../types/bean.ts";
import type { ShotRecord } from "../types/shot.ts";
import { createBaristaAccount, BARISTAS_STORAGE_KEY, ACTIVE_BARISTA_STORAGE_KEY } from "../types/barista.ts";
import { createCustomerProfile, CUSTOMERS_STORAGE_KEY } from "../types/customer.ts";
import { SHOT_HISTORY_STORAGE_KEY } from "../types/shot.ts";
import { STOP_PREDICTION_STORAGE_KEY } from "./stopPrediction.ts";
import type { TelemetryPoint } from "../services/telemetrySimulator.ts";

const DEMO_PROFILE_PRIMARY = "SEY/Yes 2 Espresso (Big flat)";
const DEMO_PROFILE_SECONDARY = "SEY/Yes 2 Espresso (Big flat) Flat Flow 1.8";

function buildDemoTelemetry(params: {
  durationSec: number;
  firstDropSec: number;
  targetYield: number;
  peakPressure: number;
  steadyFlow: number;
  baseTimeMs: number;
}): TelemetryPoint[] {
  const pts: TelemetryPoint[] = [];
  let weight = 0;
  const extractDuration = Math.max(1, params.durationSec - params.firstDropSec);
  const avgWeightFlowAfterDrop = params.targetYield / extractDuration;

  for (let t = 0; t <= params.durationSec; t += 1) {
    const isPreinf = t < params.firstDropSec;
    const progress = isPreinf ? t / Math.max(1, params.firstDropSec) : (t - params.firstDropSec) / extractDuration;
    const profileFrame = isPreinf ? 0 : progress < 0.7 ? 1 : 2;
    const stepName = isPreinf ? "Pre-infusion" : profileFrame === 1 ? "Extraction" : "Decline";
    const pressure = isPreinf
      ? Math.round((0.8 + progress * 2.4) * 10) / 10
      : profileFrame === 1
      ? Math.round((params.peakPressure - progress * 0.8) * 10) / 10
      : Math.round(Math.max(3.2, params.peakPressure - 1.2 - (progress - 0.7) * 8) * 10) / 10;
    const flow = isPreinf
      ? Math.round((3.8 - progress * 1.4) * 10) / 10
      : Math.round((params.steadyFlow + (profileFrame === 2 ? 0.3 : Math.sin(t / 3) * 0.12)) * 10) / 10;

    let weightFlow = 0;
    if (!isPreinf) {
      weightFlow = Math.round(Math.max(0.4, avgWeightFlowAfterDrop * (0.9 + progress * 0.25)) * 10) / 10;
      weight = Math.min(params.targetYield, Math.round((weight + weightFlow) * 10) / 10);
    }
    if (t === params.durationSec) {
      weight = params.targetYield;
    }

    pts.push({
      timestamp: params.baseTimeMs + t * 1000,
      timeSeconds: t,
      pressure,
      targetPressure: isPreinf ? 2.5 : params.peakPressure,
      flow,
      targetFlow: isPreinf ? 3.5 : params.steadyFlow,
      weightFlow,
      weight,
      groupTemperature: Math.round((93.2 - progress * 0.4) * 10) / 10,
      targetGroupTemp: 93.0,
      steamTemperature: 150.0,
      puckResistance: flow >= 0.2 ? Math.round((pressure / (flow * flow)) * 100) / 100 : 0,
      phase: isPreinf ? "preinfusion" : t === params.durationSec ? "done" : "extraction",
      profileFrame,
      stepName,
      channelDetected: false,
    });
  }
  return pts;
}

function seedDemoData(): void {
  const now = Date.now();
  const iso = (daysAgo: number) => new Date(now - daysAgo * 86_400_000).toISOString();
  const dateOnly = (daysAgo: number) => iso(daysAgo).slice(0, 10);

  const beans: PantaBean[] = [
    {
      id: "demo-bean-el-diviso",
      name: "El Diviso Sidra",
      roaster: "SEY",
      countryOfOrigin: "Colombia",
      region: "Huila",
      varietal: ["Sidra"],
      process: "Washed",
      roastDate: dateOnly(18),
      roastProfile: "Ultra-Light/Nordic",
      scaScore: 89.5,
      tastingNotes: ["Blood Orange", "Jasmine", "Honey"],
      recommendedRestDays: 14,
      totalGrams: 250,
      remainingGrams: 185,
      isFrozen: false,
      targetDose: 18.0,
      targetYield: 45.0,
      targetGrind: "4.2",
      preferredProfileId: DEMO_PROFILE_PRIMARY,
      preferredBasket: "CB 18g",
      isFavorite: false,
      createdAt: iso(16),
      updatedAt: iso(0),
    },
    {
      id: "demo-bean-worka",
      name: "Worka Sakaro",
      roaster: "Tim Wendelboe",
      countryOfOrigin: "Ethiopia",
      region: "Gedeb, Yirgacheffe",
      varietal: ["Heirloom"],
      process: "Washed",
      roastDate: dateOnly(21),
      roastProfile: "Light",
      scaScore: 88.5,
      tastingNotes: ["Bergamot", "White Peach", "Black Tea"],
      recommendedRestDays: 14,
      totalGrams: 250,
      remainingGrams: 210,
      isFrozen: false,
      targetDose: 18.5,
      targetYield: 46.0,
      targetGrind: "3.9",
      preferredProfileId: DEMO_PROFILE_SECONDARY,
      preferredBasket: "CB 18g",
      isFavorite: true,
      createdAt: iso(14),
      updatedAt: iso(1),
    },
    {
      id: "demo-bean-decaf",
      name: "Finca La Pradera Decaf",
      roaster: "Manhattan",
      countryOfOrigin: "Colombia",
      region: "Quindío",
      varietal: ["Caturra"],
      process: "EA Sugarcane Decaf",
      roastDate: dateOnly(15),
      roastProfile: "Medium-Light",
      scaScore: 86.0,
      tastingNotes: ["Caramel", "Milk Chocolate", "Baked Apple"],
      recommendedRestDays: 10,
      totalGrams: 250,
      remainingGrams: 140,
      isFrozen: false,
      targetDose: 18.0,
      targetYield: 36.0,
      targetGrind: "3.4",
      preferredProfileId: DEMO_PROFILE_PRIMARY,
      preferredBasket: "NB 18g",
      isFavorite: true,
      createdAt: iso(10),
      updatedAt: iso(2),
    },
    {
      id: "demo-bean-brazil",
      name: "Fazenda Rainha",
      roaster: "Square Mile",
      countryOfOrigin: "Brazil",
      region: "Mogiana",
      varietal: ["Yellow Bourbon"],
      process: "Pulped Natural",
      roastDate: dateOnly(12),
      roastProfile: "Medium",
      scaScore: 85.0,
      tastingNotes: ["Roasted Hazelnut", "Cocoa", "Brown Sugar"],
      recommendedRestDays: 10,
      totalGrams: 350,
      remainingGrams: 230,
      isFrozen: false,
      targetDose: 19.0,
      targetYield: 38.0,
      targetGrind: "3.1",
      preferredProfileId: DEMO_PROFILE_PRIMARY,
      preferredBasket: "NB 20g",
      isFavorite: false,
      createdAt: iso(9),
      updatedAt: iso(1),
    },
  ];

  const shot1Time = now - 3 * 3_600_000;
  const shot2Time = now - 1 * 3_600_000;
  const shot3Time = now - 26 * 3_600_000;

  const shot1Tel = buildDemoTelemetry({
    durationSec: 28,
    firstDropSec: 6,
    targetYield: 36.2,
    peakPressure: 7.4,
    steadyFlow: 1.9,
    baseTimeMs: shot1Time,
  });
  const shot2Tel = buildDemoTelemetry({
    durationSec: 32,
    firstDropSec: 8,
    targetYield: 38.4,
    peakPressure: 6.8,
    steadyFlow: 2.2,
    baseTimeMs: shot2Time,
  });
  const shot3Tel = buildDemoTelemetry({
    durationSec: 26,
    firstDropSec: 5,
    targetYield: 46.0,
    peakPressure: 6.2,
    steadyFlow: 2.4,
    baseTimeMs: shot3Time,
  });

  const shots: ShotRecord[] = [
    {
      id: "demo-shot-02",
      timestamp: shot2Time,
      dateFormatted: new Date(shot2Time).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      beanId: "demo-bean-el-diviso",
      beanName: "El Diviso Sidra",
      roaster: "SEY",
      countryOfOrigin: "Colombia",
      process: "Washed",
      profileTitle: DEMO_PROFILE_PRIMARY,
      targetDose: 18.0,
      targetYield: 38.0,
      grindSetting: "4.3",
      basket: "CB 18g",
      waterTemperature: 93.0,
      actualDose: 18.0,
      actualYield: 38.4,
      ratio: 2.13,
      durationSeconds: 32.0,
      peakPressure: 6.8,
      avgPressure: 5.5,
      avgFlow: 2.2,
      avgWeightFlow: 1.6,
      tds: 9.2,
      ey: 19.6,
      channelDetected: false,
      channelCount: 0,
      rating: 8.0,
      isGoldenShot: false,
      tags: ["Bright", "Floral", "Sweet"],
      baristaNotes: "Slightly slower first drop (+2s vs Golden) — juicy finish.",
      telemetry: shot2Tel,
    },
    {
      id: "demo-shot-01-golden",
      timestamp: shot1Time,
      dateFormatted: new Date(shot1Time).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      beanId: "demo-bean-el-diviso",
      beanName: "El Diviso Sidra",
      roaster: "SEY",
      countryOfOrigin: "Colombia",
      process: "Washed",
      profileTitle: DEMO_PROFILE_PRIMARY,
      targetDose: 18.0,
      targetYield: 36.0,
      grindSetting: "4.2",
      basket: "CB 18g",
      waterTemperature: 93.0,
      actualDose: 18.0,
      actualYield: 36.2,
      ratio: 2.01,
      durationSeconds: 28.0,
      peakPressure: 7.4,
      avgPressure: 6.0,
      avgFlow: 1.9,
      avgWeightFlow: 1.65,
      tds: 9.9,
      ey: 19.9,
      channelDetected: false,
      channelCount: 0,
      rating: 9.2,
      isGoldenShot: true,
      tags: ["Balanced", "Sweet", "High Clarity"],
      baristaNotes: "Benchmark Golden Shot — syrupy blood orange & clean jasmine.",
      telemetry: shot1Tel,
    },
    {
      id: "demo-shot-03",
      timestamp: shot3Time,
      dateFormatted: new Date(shot3Time).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      beanId: "demo-bean-worka",
      beanName: "Worka Sakaro",
      roaster: "Tim Wendelboe",
      countryOfOrigin: "Ethiopia",
      process: "Washed",
      profileTitle: DEMO_PROFILE_SECONDARY,
      targetDose: 18.5,
      targetYield: 46.0,
      grindSetting: "3.9",
      basket: "CB 18g",
      waterTemperature: 93.0,
      actualDose: 18.5,
      actualYield: 46.0,
      ratio: 2.49,
      durationSeconds: 26.0,
      peakPressure: 6.2,
      avgPressure: 5.1,
      avgFlow: 2.4,
      avgWeightFlow: 2.1,
      tds: 8.6,
      ey: 21.4,
      channelDetected: false,
      channelCount: 0,
      rating: 8.8,
      isGoldenShot: false,
      tags: ["Tea-like", "Bergamot", "Clean"],
      baristaNotes: "Crisp peach aroma on flat flow.",
      telemetry: shot3Tel,
    },
  ];

  const barista = createBaristaAccount({
    name: "Idan",
    isAdmin: true,
    accentColor: "#f59e0b",
  });
  const customer = createCustomerProfile({
    fullName: "Maya Cohen",
    defaultDrinkStyle: "flat_white",
    milkPreference: "oat",
    preferredBeanIds: ["demo-bean-brazil"],
    preferredTerroirTags: ["Chocolate", "Nutty"],
  });

  localStorage.setItem("pantarhei_beans_inventory", JSON.stringify(beans));
  localStorage.setItem("pantarhei_active_bean_id", beans[0].id);
  localStorage.setItem("pantarhei_active_profile_title", DEMO_PROFILE_PRIMARY);
  localStorage.setItem(SHOT_HISTORY_STORAGE_KEY, JSON.stringify(shots));
  localStorage.setItem("pantarhei_last_shot_history", JSON.stringify(shot2Tel));
  localStorage.setItem(
    "pantarhei_last_shot_summary",
    JSON.stringify({
      id: shots[0].id,
      extractionTime: shots[0].durationSeconds,
      yieldGrams: shots[0].actualYield,
      peakPressure: shots[0].peakPressure,
      eyPercentage: shots[0].ey,
      dose: shots[0].actualDose,
      avgFlow: shots[0].avgFlow,
    })
  );
  localStorage.setItem(BARISTAS_STORAGE_KEY, JSON.stringify([barista]));
  localStorage.setItem(ACTIVE_BARISTA_STORAGE_KEY, barista.id);
  localStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify([customer]));
  localStorage.setItem("pantarhei_dont_show_startup_connect", "true");
  localStorage.setItem(
    STOP_PREDICTION_STORAGE_KEY,
    JSON.stringify({
      stopEarlyAutoTune: true,
      virtualScaleEnabled: true,
      stopEarlyModels: {
        [DEMO_PROFILE_PRIMARY.toLowerCase()]: {
          fixedDripGrams: 0.9,
          flowFactorSeconds: 0.65,
          sampleCount: 6,
          updatedAt: now,
        },
      },
      virtualScaleModels: {
        [`el diviso sidra::${DEMO_PROFILE_PRIMARY.toLowerCase()}`]: {
          waterPerGramYield: 1.0,
          absorbedPerGramDose: 2.18,
          sampleCount: 5,
          lastWaterInMl: 75.4,
          lastYieldGrams: 36.2,
          updatedAt: now,
        },
        [`::${DEMO_PROFILE_PRIMARY.toLowerCase()}`]: {
          waterPerGramYield: 1.0,
          absorbedPerGramDose: 2.15,
          sampleCount: 8,
          lastWaterInMl: 75.0,
          lastYieldGrams: 36.0,
          updatedAt: now,
        },
      },
    })
  );
}

function resetDemoData(): void {
  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith("pantarhei_")) {
      keysToRemove.push(k);
    }
  }
  for (const k of keysToRemove) {
    localStorage.removeItem(k);
  }
}

export function applyDemoQueryIfRequested(): void {
  if (typeof window === "undefined" || typeof localStorage === "undefined") return;
  try {
    const url = new URL(window.location.href);
    const mode = url.searchParams.get("demo");
    if (!mode) return;

    if (mode === "seed" || mode === "1") {
      seedDemoData();
    } else if (mode === "reset") {
      resetDemoData();
    } else {
      return;
    }

    url.searchParams.delete("demo");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  } catch {}
}
