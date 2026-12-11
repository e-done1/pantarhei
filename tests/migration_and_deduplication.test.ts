import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseTclProfile,
  parseShotFile,
  deduplicateProfiles,
  deduplicateShots,
  normalizeProfileTitle,
  parseCoffeeDetails,
  parseEquipmentDetails,
  parseDecaidProfile,
  parseDecaidShot,
  convertDecaidMeasurementsToTelemetry,
  syncFromDecaidGateway,
  saveBeanToDecaid,
  reconcilePostShotBeanWeight,
  addNewBagBatchToDecaid,
  fetchDecaidBeanConsumption,
  type ProfileWithFolder,
} from "../src/services/legacyMigration.ts";
import type { PantaBean } from "../src/types/bean.ts";
import type { ProfileItem } from "../src/types/profile.ts";
import type { ShotRecord } from "../src/types/shot.ts";

test("Migration: normalizeProfileTitle normalizes titles ignoring case and punctuation", () => {
  assert.equal(normalizeProfileTitle("Gentle and Sweet"), "gentleandsweet");
  assert.equal(normalizeProfileTitle("Gentle & Sweet!"), "gentleandsweet");
  assert.equal(normalizeProfileTitle("E&B Super Fine"), "eandbsuperfine");
  assert.equal(normalizeProfileTitle("  Turbo Shot (6 bar)  "), "turboshot6bar");
});

test("Migration: parseTclProfile parses legacy de1app .tcl profile format", () => {
  const tclContent = `
advanced_shot {
  {exit_if 0 flow 4.0 volume 60 transition fast temperature 93.0 weight 0 name {Pre-infusion} pressure 3.0 sensor coffee pump flow seconds 6 exit_type pressure_over exit_pressure_over 3.5}
  {exit_if 0 flow 0 volume 0 transition smooth temperature 93.0 weight 0 name {Soak} pressure 0 sensor coffee pump flow seconds 4}
  {exit_if 0 flow 2.0 volume 0 transition smooth temperature 93.0 weight 0 name {Extraction} pressure 9.0 sensor coffee pump pressure seconds 25}
}
author {John Buckman}
beverage_type espresso
espresso_temperature 93.0
final_desired_shot_volume 0
final_desired_shot_weight 36.0
profile_notes {Classic gentle preinfusion curve into flat 9 bar extraction}
profile_title {Gentle and Sweet}
`;

  const profile = parseTclProfile(tclContent, "gentle_and_sweet.tcl", "profiles");
  assert.ok(profile, "Profile parsed successfully");
  assert.equal(profile.title, "Gentle and Sweet");
  assert.equal(profile.author, "John Buckman");
  assert.equal(profile.beverage_type, "espresso");
  assert.equal(profile.target_weight, 36.0);
  assert.equal(profile.target_temperature, 93.0);
  assert.ok(profile.notes?.includes("Classic gentle preinfusion"));
  assert.equal(profile.steps?.length, 3);
  assert.equal(profile.steps?.[0].name, "Pre-infusion");
  assert.equal(profile.steps?.[0].pump, "flow");
  assert.equal(profile.steps?.[2].name, "Extraction");
  assert.equal(profile.steps?.[2].pressure, "9.0");
});

test("Migration: parseTclProfile parses Decaid v2 JSON profile format", () => {
  const jsonContent = JSON.stringify({
    title: "Sey Flow Profile",
    author: "Sey Coffee",
    beverage_type: "espresso",
    tank_temperature: 94.0,
    target_weight: 45.0,
    notes: "High yield 1:2.5 light roast flow extraction",
    steps: [
      { name: "Preinfusion", pump: "flow", flow: "4.0", seconds: "8" },
      { name: "Decline", pump: "pressure", pressure: "6.0", seconds: "20" },
    ],
  });

  const profile = parseTclProfile(jsonContent, "sey_flow.json", "profiles_v2");
  assert.ok(profile);
  assert.equal(profile.title, "Sey Flow Profile");
  assert.equal(profile.author, "Sey Coffee");
  assert.equal(profile.target_temperature, 94.0);
  assert.equal(profile.target_weight, 45.0);
  assert.equal(profile.steps?.length, 2);
});

test("Migration: parseShotFile parses legacy de1app .shot file format", () => {
  const shotTcl = `
clock 1700000000
profile_title {Gentle and Sweet}
bean_brand {Sey Coffee}
bean_type {Worka Sakaro}
grinder_setting 4.2
espresso_notes {Sweet bergamot notes with silky finish}
espresso_elapsed {0.0 1.0 2.0 3.0 4.0 5.0 6.0 7.0 8.0 9.0 10.0}
espresso_pressure {0.0 1.5 2.8 3.2 3.1 3.0 8.5 9.0 8.8 8.4 8.0}
espresso_flow {0.0 3.8 4.0 3.9 4.0 3.8 2.1 1.9 1.8 1.9 2.0}
espresso_flow_weight {0.0 0.0 0.0 0.1 0.4 0.9 1.4 1.7 1.8 1.9 2.0}
espresso_weight {0.0 0.0 0.0 0.1 0.5 1.4 2.8 4.5 6.3 8.2 10.2}
espresso_temperature_basket {92.0 92.4 92.8 93.0 93.0 93.1 93.0 92.9 92.8 92.7 92.6}
`;

  const shot = parseShotFile(shotTcl, "20231114T120000.shot");
  assert.ok(shot, "Shot parsed successfully");
  assert.equal(shot.beanName, "Worka Sakaro");
  assert.equal(shot.roaster, "Sey Coffee");
  assert.equal(shot.profileTitle, "Gentle and Sweet");
  assert.equal(shot.grindSetting, "4.2");
  assert.equal(shot.timestamp, 1700000000000);
  assert.equal(shot.telemetry.length, 11);
  assert.equal(shot.peakPressure, 9.0);
  assert.ok(shot.avgPressure > 0);
  assert.ok(shot.avgFlow > 0);
  assert.equal(shot.actualYield, 10.2);
});

test("Migration: deduplicateProfiles eliminates duplicates between profiles/ and profiles2/, prioritizing profiles2/", () => {
  // Scenario: Both profiles and profiles2 have "Gentle and Sweet", but profiles2 has user adjustments
  const stockProfile: ProfileItem = {
    id: "p-stock-1",
    title: "Gentle and Sweet",
    author: "Decent Stock",
    category: "flow",
    target_weight: 36,
    notes: "Stock factory recipe from profiles/",
    steps: [{ name: "Preinfusion", pump: "flow", flow: 4, seconds: 6 } as any],
  };

  const userEditedProfile: ProfileItem = {
    id: "p-user-1",
    title: "Gentle and Sweet", // EXACT SAME TITLE
    author: "My Espresso Lab",
    category: "custom",
    target_weight: 40,
    notes: "My dialed-in version from profiles2/",
    steps: [
      { name: "Preinfusion", pump: "flow", flow: 3.5, seconds: 8 } as any,
      { name: "Extraction", pump: "pressure", pressure: 8.5, seconds: 22 } as any,
    ],
  };

  const distinctProfile: ProfileItem = {
    id: "p-distinct",
    title: "Blooming Allonge",
    author: "Scott Rao",
    category: "allonge",
    target_weight: 80,
  };

  const incoming: ProfileWithFolder[] = [
    { profile: stockProfile, sourceFolder: "profiles" },
    { profile: userEditedProfile, sourceFolder: "profiles2" }, // profiles2 user edition
    { profile: distinctProfile, sourceFolder: "profiles" },
  ];

  const result = deduplicateProfiles(incoming, []);

  // Assertions:
  // 1. Total unique profiles must be 2 ("Gentle and Sweet" and "Blooming Allonge")
  assert.equal(result.uniqueProfiles.length, 2, "Only 2 unique profiles must be returned");

  // 2. The duplicate between profiles/ and profiles2/ was caught
  assert.equal(result.duplicateCount, 1, "Exactly 1 duplicate caught");
  assert.equal(result.profiles2OverridesCount, 1, "profiles2 took precedence over profiles");

  // 3. The chosen version of 'Gentle and Sweet' MUST be the user version from profiles2/
  const gentle = result.uniqueProfiles.find((p) => p.title === "Gentle and Sweet");
  assert.ok(gentle);
  assert.equal(gentle.author, "My Espresso Lab", "Author from profiles2 is retained");
  assert.equal(gentle.target_weight, 40, "Target weight from profiles2 is retained");
  assert.equal(gentle.steps?.length, 2, "Steps from profiles2 are retained");
});

test("Migration: deduplicateProfiles prevents duplicate PL tiles with existing library profiles", () => {
  const existingInLibrary: ProfileItem[] = [
    {
      id: "curated-1",
      title: "Turbo Shot",
      author: "Panta Curated",
      category: "turbo",
      isCustom: false,
    },
  ];

  const incoming: ProfileWithFolder[] = [
    {
      profile: {
        id: "inc-1",
        title: "Turbo Shot", // Same title
        author: "Old App",
        category: "turbo",
      },
      sourceFolder: "profiles",
    },
    {
      profile: {
        id: "inc-2",
        title: "Adaptive Flow Flat 6",
        author: "Decent",
        category: "flow",
      },
      sourceFolder: "profiles",
    },
  ];

  const result = deduplicateProfiles(incoming, existingInLibrary);
  assert.equal(result.uniqueProfiles.length, 1);
  assert.equal(result.uniqueProfiles[0].title, "Adaptive Flow Flat 6");
  assert.equal(result.skippedExistingCount, 1, "Duplicate in existing library was skipped");
});

test("Migration: deduplicateShots filters duplicate shots by timestamp and ID", () => {
  const existingShots: ShotRecord[] = [
    {
      id: "shot-100",
      timestamp: 1700000000000,
      dateFormatted: "Nov 14",
      beanId: "b1",
      beanName: "Worka",
      roaster: "Sey",
      profileTitle: "Turbo",
      targetDose: 18,
      targetYield: 36,
      grindSetting: "4.0",
      waterTemperature: 93,
      actualDose: 18,
      actualYield: 36,
      ratio: 2.0,
      durationSeconds: 25,
      peakPressure: 9,
      avgPressure: 6,
      avgFlow: 2,
      channelDetected: false,
      channelCount: 0,
      rating: 8,
      tags: [],
      telemetry: [],
    },
  ];

  const incomingShots: ShotRecord[] = [
    {
      ...existingShots[0],
      id: "shot-100", // exact duplicate ID
    },
    {
      ...existingShots[0],
      id: "shot-200", // different ID but same timestamp
      timestamp: 1700000000500, // within 1 second
    },
    {
      id: "shot-300",
      timestamp: 1700005000000, // new distinct shot
      dateFormatted: "Nov 14",
      beanId: "b2",
      beanName: "Gichathaini",
      roaster: "April",
      profileTitle: "Strega",
      targetDose: 18,
      targetYield: 45,
      grindSetting: "3.8",
      waterTemperature: 92,
      actualDose: 18,
      actualYield: 45,
      ratio: 2.5,
      durationSeconds: 30,
      peakPressure: 9,
      avgPressure: 6,
      avgFlow: 2,
      channelDetected: false,
      channelCount: 0,
      rating: 9,
      tags: [],
      telemetry: [],
    },
  ];

  const result = deduplicateShots(incomingShots, existingShots);
  assert.equal(result.uniqueShots.length, 1, "Only the 1 unique new shot is accepted");
  assert.equal(result.uniqueShots[0].id, "shot-300");
  assert.equal(result.skippedExistingCount, 2, "2 existing duplicate shots skipped");
});

test("Migration: parseCoffeeDetails extracts terroir, varietal, country and clean name", () => {
  const c1 = parseCoffeeDetails(
    "Benti Nenka, Hambela Wamena, Natural, Heirloom, Guji, Ethiopia, 1,900 - 2,300 masl",
    "Peony"
  );
  assert.equal(c1.name, "Benti Nenka, Hambela Wamena");
  assert.equal(c1.roaster, "Peony");
  assert.equal(c1.countryOfOrigin, "Ethiopia");
  assert.equal(c1.region, "Guji");
  assert.equal(c1.process, "Natural");
  assert.deepEqual(c1.varietal, ["Heirloom"]);
  assert.equal(c1.altitude, "1,900 - 2,300 masl");

  const c2 = parseCoffeeDetails(
    "AA Kerugoya, Washed SL28, SL34, Ruiru11, Batian, Inoi, Kenya 1,400 - 1,600 masl",
    "Peony"
  );
  assert.equal(c2.name, "AA Kerugoya");
  assert.equal(c2.roaster, "Peony");
  assert.equal(c2.countryOfOrigin, "Kenya");
  assert.equal(c2.region, "Inoi");
  assert.equal(c2.process, "Washed");
  assert.deepEqual(c2.varietal, ["SL28", "SL34", "Ruiru11", "Batian"]);
  assert.equal(c2.altitude, "1,400 - 1,600 masl");
});

test("Migration: parseEquipmentDetails extracts grinder, burrs, basket, tampers and distributors", () => {
  const eq = parseEquipmentDetails(
    "Laom P100 with 98mm HU burrs",
    "1.6 grind, 6.5 mm spacers on leveler + Bravo Tamper + HE basket"
  );
  assert.equal(eq.grinder, "Lagom P100", "Normalized typo Laom to Lagom");
  assert.equal(eq.burrs, "98mm HU");
  assert.equal(eq.grindSetting, "1.6");
  assert.equal(eq.basket, "HE Basket");
  assert.deepEqual(eq.tampers, ["Bravo Tamper"]);
  assert.deepEqual(eq.distributors, ["6.5 mm spacers on leveler"]);
});

test("Migration: parseDecaidProfile parses nested Decaid /api/v1/profiles payload", () => {
  const rawItem = {
    id: "profile:07041d13386060b1a9cc",
    profile: {
      version: "2",
      title: "Peony/FlowHUNB1.6",
      notes: "Peony Flow profile for Nordic roasts",
      author: "Decent",
      beverage_type: "espresso",
      target_weight: 34.0,
      steps: [
        { name: "Fill", pump: "flow", flow: 8.0, seconds: 2.0, temperature: 87.0 },
        { name: "Flow", pump: "flow", flow: 1.6, seconds: 20.0, temperature: 84.0 },
      ],
    },
  };

  const parsed = parseDecaidProfile(rawItem);
  assert.ok(parsed);
  assert.equal(parsed.title, "Peony/FlowHUNB1.6");
  assert.equal(parsed.author, "Decent");
  assert.equal(parsed.target_weight, 34.0);
  assert.equal(parsed.steps?.length, 2);
  assert.equal(parsed.steps?.[0].flow, "8");
});

test("Migration: parseDecaidShot parses Decaid Gateway shot item with context & annotations", () => {
  const rawShotItem = {
    id: "de1app-1794947129",
    timestamp: "2026-11-17T20:25:29Z",
    workflow: {
      id: "wf-1",
      name: "Peony/FlowHUNB1.8",
      context: {
        coffeeName: "Benti Nenka, Hambela Wamena, Natural, Heirloom, Guji, Ethiopia, 1,900 - 2,300 masl",
        coffeeRoaster: "Peony",
        grinderModel: "Laom P100 with 98mm HU burrs",
        grinderSetting: "1.6 grind, 6.5 mm spacers on leveler + Bravo Tamper + HE basket",
        targetDoseWeight: 18.6,
        targetYield: 34.0,
        baristaName: "Idan",
      },
    },
    annotations: {
      actualDoseWeight: 18.6,
      actualYield: 34.2,
      drinkTds: 0.0,
      drinkEy: 0.0,
      enjoyment: 8.5,
    },
  };

  const shot = parseDecaidShot(rawShotItem);
  assert.ok(shot);
  assert.equal(shot.id, "de1app-1794947129");
  assert.equal(shot.beanName, "Benti Nenka, Hambela Wamena");
  assert.equal(shot.roaster, "Peony");
  assert.equal(shot.countryOfOrigin, "Ethiopia");
  assert.equal(shot.process, "Natural");
  assert.equal(shot.actualDose, 18.6);
  assert.equal(shot.actualYield, 34.2);
  assert.equal(shot.grindSetting, "1.6");
  assert.equal(shot.basket, "HE Basket");
  assert.equal(shot.equipment?.grinder, "Lagom P100");
  assert.equal(shot.equipment?.burrs, "98mm HU");
  assert.deepEqual(shot.equipment?.tampers, ["Bravo Tamper"]);
  assert.deepEqual(shot.equipment?.distributors, ["6.5 mm spacers on leveler"]);
  assert.ok(shot.tags.includes("Ethiopia"));
  assert.ok(shot.tags.includes("Lagom P100"));
  assert.ok(shot.tags.includes("HE Basket"));
  assert.ok(shot.tags.includes("Bravo Tamper"));
  assert.ok(shot.baristaNotes.includes("Barista: Idan"));
});

test("Migration: convertDecaidMeasurementsToTelemetry maps live Decaid telemetry frames", () => {
  const measurements = [
    {
      machine: {
        timestamp: "2026-11-17T20:25:29.007Z",
        flow: 0,
        pressure: 0,
        targetFlow: -1,
        targetPressure: -1,
        groupTemperature: 87.0,
        targetGroupTemperature: 87.0,
        steamTemperature: 0,
      },
      scale: {
        timestamp: "2026-11-17T20:25:29.007Z",
        weight: 0,
        weightFlow: 0,
      },
    },
    {
      machine: {
        timestamp: "2026-11-17T20:25:31.007Z",
        flow: 4.5,
        pressure: 2.1,
        targetFlow: 4.5,
        targetPressure: -1,
        groupTemperature: 88.0,
        targetGroupTemperature: 88.0,
        steamTemperature: 0,
      },
      scale: {
        timestamp: "2026-11-17T20:25:31.007Z",
        weight: 1.2,
        weightFlow: 0.6,
      },
    },
    {
      machine: {
        timestamp: "2026-11-17T20:25:49.007Z",
        flow: 1.8,
        pressure: 3.3,
        targetFlow: 1.8,
        targetPressure: -1,
        groupTemperature: 84.5,
        targetGroupTemperature: 84.0,
        steamTemperature: 0,
      },
      scale: {
        timestamp: "2026-11-17T20:25:49.007Z",
        weight: 32.5,
        weightFlow: 1.8,
      },
    },
  ];

  const telemetry = convertDecaidMeasurementsToTelemetry(measurements, 1794947129000);
  assert.equal(telemetry.length, 3);
  assert.equal(telemetry[0].timeSeconds, 0);
  assert.equal(telemetry[0].pressure, 0);
  assert.equal(telemetry[0].phase, "preinfusion");

  assert.equal(telemetry[1].timeSeconds, 2.0);
  assert.equal(telemetry[1].pressure, 2.1);
  assert.equal(telemetry[1].flow, 4.5);
  assert.equal(telemetry[1].weight, 1.2);
  assert.equal(telemetry[1].weightFlow, 0.6);
  assert.equal(telemetry[1].phase, "preinfusion");

  assert.equal(telemetry[2].timeSeconds, 20.0);
  assert.equal(telemetry[2].pressure, 3.3);
  assert.equal(telemetry[2].flow, 1.8);
  assert.equal(telemetry[2].weight, 32.5);
  assert.equal(telemetry[2].weightFlow, 1.8);
  assert.equal(telemetry[2].phase, "extraction");
  assert.ok(telemetry[2].puckResistance > 0);
});

test("Migration: syncFromDecaidGateway indexes beans, equipment, and transitions latest shot", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async (url: string | URL | Request) => {
      const urlStr = url.toString();

      if (urlStr.endsWith("/api/v1/profiles")) {
        return {
          ok: true,
          json: async () => [{ id: "prof-1", profile: { title: "Peony/FlowHUNB1.8", steps: [] } }],
        } as any;
      }

      if (urlStr.endsWith("/api/v1/grinders")) {
        return {
          ok: true,
          json: async () => [
            { id: "g-1", model: "Laom P100 with 98mm HU burrs" },
            { id: "g-2", model: "Niche Zero" },
          ],
        } as any;
      }

      if (urlStr.endsWith("/api/v1/beans")) {
        return {
          ok: true,
          json: async () => [
            {
              id: "bean-123",
              name: "Benti Nenka, Hambela Wamena, Natural, Heirloom, Guji, Ethiopia, 1,900 - 2,300 masl",
              roaster: "Peony",
              decaf: false,
              archived: false,
            },
            {
              id: "bean-456",
              name: "AA Kerugoya, Washed SL28, SL34, Inoi, Kenya",
              roaster: "Peony",
              decaf: false,
              archived: false,
            },
          ],
        } as any;
      }

      if (urlStr.includes("/api/v1/bean-batches")) {
        return {
          ok: true,
          json: async () => [
            {
              id: "batch-1",
              beanId: "bean-123",
              roastLevel: "light",
              qualityScore: 88.5,
              frozen: false,
              archived: false,
            },
            {
              id: "batch-2",
              beanId: "bean-456",
              roastLevel: "light",
              frozen: true,
              archived: false,
            },
          ],
        } as any;
      }

      if (urlStr.includes("/api/v1/shots?limit=")) {
        return {
          ok: true,
          json: async () => ({
            items: [
              {
                id: "de1app-1794947129",
                timestamp: "2026-11-17T20:25:29.000Z",
                workflow: {
                  name: "Peony/FlowHUNB1.8",
                  context: {
                    coffeeName: "Benti Nenka, Hambela Wamena, Natural, Heirloom, Guji, Ethiopia, 1,900 - 2,300 masl",
                    coffeeRoaster: "Peony",
                    beanBatchId: "batch-1",
                    grinderModel: "Laom P100 with 98mm HU burrs",
                    grinderSetting: "1.6 grind, 6.5 mm spacers on leveler + Bravo Tamper + HE basket",
                    targetDoseWeight: 18.6,
                    targetYield: 34.0,
                  },
                },
                annotations: {
                  actualDoseWeight: 18.6,
                  actualYield: 34.2,
                },
              },
            ],
            total: 1,
          }),
        } as any;
      }

      if (urlStr.includes("/api/v1/shots/de1app-1794947129")) {
        return {
          ok: true,
          json: async () => ({
            id: "de1app-1794947129",
            timestamp: "2026-11-17T20:25:29.000Z",
            measurements: [
              {
                machine: { timestamp: "2026-11-17T20:25:29.007Z", flow: 0, pressure: 0 },
                scale: { timestamp: "2026-11-17T20:25:29.007Z", weight: 0, weightFlow: 0 },
              },
              {
                machine: { timestamp: "2026-11-17T20:25:50.525Z", flow: 1.85, pressure: 3.27 },
                scale: { timestamp: "2026-11-17T20:25:50.525Z", weight: 32.5, weightFlow: 1.87 },
              },
            ],
            workflow: {
              context: {
                coffeeName: "Benti Nenka, Hambela Wamena, Natural, Heirloom, Guji, Ethiopia, 1,900 - 2,300 masl",
                coffeeRoaster: "Peony",
                beanBatchId: "batch-1",
                grinderModel: "Laom P100 with 98mm HU burrs",
                grinderSetting: "1.6 grind, 6.5 mm spacers on leveler + Bravo Tamper + HE basket",
                targetDoseWeight: 18.6,
                targetYield: 34.0,
              },
            },
            annotations: {
              actualDoseWeight: 18.6,
              actualYield: 34.2,
              enjoyment: 8.5,
            },
          }),
        } as any;
      }

      return { ok: false, status: 404 } as any;
    }) as any;

    const result = await syncFromDecaidGateway("http://mock-gateway:8080", 10);

    // Verify profiles
    assert.equal(result.profiles.length, 1);
    assert.equal(result.profiles[0].title, "Peony/FlowHUNB1.8");

    // Verify equipment discovery
    assert.ok(result.equipment.grinders.includes("Lagom P100"));
    assert.ok(result.equipment.grinders.includes("Niche Zero"));
    assert.ok(result.equipment.burrs.includes("98mm HU"));

    // Verify beans inventory from /api/v1/beans & /api/v1/bean-batches
    assert.equal(result.beans.length, 2);
    const b1 = result.beans.find((b) => b.id === "bean-123");
    assert.ok(b1);
    assert.equal(b1.batchId, "batch-1");
    assert.equal(b1.weightTracked, false, "Unweighted Decaid batch does not fabricate 250g stock");
    assert.equal(b1.remainingGrams, 0, "Unweighted Decaid batch defaults remainingGrams to 0");
    assert.equal(b1.name, "Benti Nenka, Hambela Wamena");
    assert.equal(b1.roaster, "Peony");
    assert.equal(b1.countryOfOrigin, "Ethiopia");
    assert.equal(b1.process, "Natural");
    assert.equal(b1.roastProfile, "Light");
    assert.equal(b1.scaScore, 88.5, "Hydrates BeanBatch.qualityScore into scaScore");
    assert.equal(b1.isFrozen, false);

    const b2 = result.beans.find((b) => b.id === "bean-456");
    assert.ok(b2);
    assert.equal(b2.countryOfOrigin, "Kenya");
    assert.equal(b2.isFrozen, true);

    // Verify latest shot transition
    assert.ok(result.latestShot);
    assert.equal(result.latestShot.telemetry.length, 2);
    assert.equal(result.latestShot.durationSeconds, 21.5);
    assert.equal(result.latestShot.peakPressure, 3.3);
    assert.equal(result.latestShot.actualDose, 18.6);
    assert.equal(result.latestShot.actualYield, 34.2);

    // Verify active transition states
    assert.ok(result.activeBean);
    assert.equal(result.activeBean.id, "bean-123");
    assert.equal(result.activeBean.targetDose, 18.6);
    assert.equal(result.activeBean.targetYield, 34.2);
    assert.equal(result.activeBean.targetGrind, "1.6");
    assert.equal(result.activeProfileTitle, "Peony/FlowHUNB1.8");
    assert.equal(result.activeDose, 18.6);
    assert.equal(result.activeTargetYield, 34.2);

    assert.ok(result.activeEquipment);
    assert.equal(result.activeEquipment.grinder, "Lagom P100");
    assert.equal(result.activeEquipment.burrs, "98mm HU");
    assert.equal(result.activeEquipment.basket, "HE Basket");
    assert.deepEqual(result.activeEquipment.tampers, ["Bravo Tamper"]);
    assert.deepEqual(result.activeEquipment.distributors, ["6.5 mm spacers on leveler"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Migration: saveBeanToDecaid persists weightRemaining on existing and newly created batches", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body?: any }> = [];

  try {
    // 1. Existing batchId -> PUT /api/v1/beans/{id} + PUT /api/v1/bean-batches/{batchId}
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url;
      const method = init?.method || "GET";
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url: urlStr, method, body });
      return { ok: true, json: async () => ({ id: "batch-existing" }) } as any;
    }) as any;

    const existingBean: PantaBean = {
      id: "11111111-1111-4111-8111-111111111111",
      batchId: "22222222-2222-4222-8222-222222222222",
      name: "Worka Sakaro",
      roaster: "Sey",
      countryOfOrigin: "Ethiopia",
      process: "Washed",
      roastDate: "2026-11-01",
      roastProfile: "Light",
      scaScore: 87.75,
      tastingNotes: [],
      recommendedRestDays: 14,
      totalGrams: 250,
      remainingGrams: 214,
      isFrozen: false,
      targetDose: 18,
      targetYield: 36,
      targetGrind: "4.0",
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-12-11T10:00:00Z",
    };

    const res1 = await saveBeanToDecaid("http://mock:8080", existingBean);
    assert.deepEqual(res1, {
      beanId: "11111111-1111-4111-8111-111111111111",
      batchId: "22222222-2222-4222-8222-222222222222",
    });
    const batchPut = calls.find((c) => c.url.includes("/api/v1/bean-batches/22222222") && c.method === "PUT");
    assert.ok(batchPut);
    assert.equal(batchPut.body.weight, 250);
    assert.equal(batchPut.body.weightRemaining, 214);
    assert.equal(batchPut.body.qualityScore, 87.75);

    // 2. Missing batch -> creates bean/batch and follows up with PUT weightRemaining
    calls.length = 0;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url;
      const method = init?.method || "GET";
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url: urlStr, method, body });

      if (urlStr.endsWith("/api/v1/beans") && method === "POST") {
        return { ok: true, json: async () => ({ id: "bean-created-1" }) } as any;
      }
      if (urlStr.endsWith("/api/v1/beans/bean-created-1/batches") && method === "GET") {
        return { ok: true, json: async () => [] } as any;
      }
      if (urlStr.endsWith("/api/v1/beans/bean-created-1/batches") && method === "POST") {
        return { ok: true, json: async () => ({ id: "batch-created-1" }) } as any;
      }
      if (urlStr.endsWith("/api/v1/bean-batches/batch-created-1") && method === "PUT") {
        return { ok: true, json: async () => ({ id: "batch-created-1", weightRemaining: 232 }) } as any;
      }
      return { ok: false, status: 404 } as any;
    }) as any;

    const newBean: PantaBean = {
      ...existingBean,
      id: "bean-local-slug",
      batchId: undefined,
      remainingGrams: 232,
    };
    const res2 = await saveBeanToDecaid("http://mock:8080", newBean);
    assert.deepEqual(res2, { beanId: "bean-created-1", batchId: "batch-created-1" });
    const postBatch = calls.find((c) => c.url.endsWith("/api/v1/beans/bean-created-1/batches") && c.method === "POST");
    assert.ok(postBatch);
    assert.equal(postBatch.body.weightRemaining, undefined, "POST batch omits weightRemaining per OpenAPI schema");
    const followUpPut = calls.find((c) => c.url.endsWith("/api/v1/bean-batches/batch-created-1") && c.method === "PUT");
    assert.ok(followUpPut);
    assert.equal(followUpPut.body.weightRemaining, 232);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Migration: reconcilePostShotBeanWeight updates Decaid when unchanged and avoids double-deduction", async () => {
  const originalFetch = globalThis.fetch;
  const bean: PantaBean = {
    id: "11111111-1111-4111-8111-111111111111",
    batchId: "batch-1",
    name: "Benti Nenka",
    roaster: "Peony",
    countryOfOrigin: "Ethiopia",
    process: "Natural",
    roastDate: "2026-11-01",
    tastingNotes: [],
    recommendedRestDays: 14,
    totalGrams: 250,
    remainingGrams: 250,
    isFrozen: false,
    targetDose: 18,
    targetYield: 36,
    targetGrind: "4.0",
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-12-11T10:00:00Z",
  };

  try {
    // 1. Remote batch still at 250g -> sends PUT weightRemaining: 232
    let putBody: any = null;
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      if ((init?.method || "GET") === "GET") {
        return { ok: true, json: async () => ({ id: "batch-1", weight: 250, weightRemaining: 250 }) } as any;
      }
      putBody = JSON.parse(String(init?.body));
      return { ok: true, json: async () => ({ id: "batch-1", weight: 250, weightRemaining: 232 }) } as any;
    }) as any;

    const r1 = await reconcilePostShotBeanWeight("http://mock:8080", bean, 250, 18);
    assert.equal(r1.remainingGrams, 232);
    assert.equal(r1.updatedRemotely, true);
    assert.equal(putBody?.weightRemaining, 232);

    // 2. Remote batch already decremented to 231.5g by Decaid/DYE2 -> adopts 231.5 without PUT
    let putCalled = false;
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      if ((init?.method || "GET") === "PUT") {
        putCalled = true;
      }
      return { ok: true, json: async () => ({ id: "batch-1", weight: 250, weightRemaining: 231.5 }) } as any;
    }) as any;

    const r2 = await reconcilePostShotBeanWeight("http://mock:8080", bean, 250, 18);
    assert.equal(r2.remainingGrams, 231.5);
    assert.equal(putCalled, false, "Does not overwrite or double-deduct when Decaid already decremented");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Migration: addNewBagBatchToDecaid archives depleted batch and creates new BeanBatch", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body?: any }> = [];

  try {
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url;
      const method = init?.method || "GET";
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url: urlStr, method, body });

      if (urlStr.endsWith("/api/v1/beans/11111111-1111-4111-8111-111111111111") && method === "PUT") {
        return { ok: true, json: async () => ({ id: "11111111-1111-4111-8111-111111111111" }) } as any;
      }
      if (urlStr.endsWith("/api/v1/bean-batches/old-batch-1") && method === "PUT") {
        return { ok: true, json: async () => ({ id: "old-batch-1", archived: true }) } as any;
      }
      if (urlStr.endsWith("/api/v1/beans/11111111-1111-4111-8111-111111111111/batches") && method === "POST") {
        return { ok: true, json: async () => ({ id: "new-batch-2", weight: 250, weightRemaining: 250 }) } as any;
      }
      return { ok: false, status: 404 } as any;
    }) as any;

    const emptyBean: PantaBean = {
      id: "11111111-1111-4111-8111-111111111111",
      batchId: "old-batch-1",
      name: "El Diviso",
      roaster: "Peony",
      countryOfOrigin: "Colombia",
      process: "Washed",
      roastDate: "2026-12-01",
      roastProfile: "Light",
      tastingNotes: [],
      recommendedRestDays: 14,
      totalGrams: 250,
      remainingGrams: 0,
      isFrozen: false,
      targetDose: 18.6,
      targetYield: 34,
      targetGrind: "1.4",
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-11T10:00:00Z",
    };

    const res = await addNewBagBatchToDecaid("http://mock:8080", emptyBean, {
      weight: 250,
      remainingGrams: 250,
      roastDate: "2026-12-10",
      scaScore: 89.5,
      isFrozen: false,
    });
    assert.deepEqual(res, {
      beanId: "11111111-1111-4111-8111-111111111111",
      batchId: "new-batch-2",
      archivedOldBatchId: "old-batch-1",
    });
    const archivedPut = calls.find((c) => c.url.endsWith("/api/v1/bean-batches/old-batch-1") && c.method === "PUT");
    assert.equal(archivedPut?.body?.archived, true);
    const createdPost = calls.find((c) => c.url.endsWith("/batches") && c.method === "POST");
    assert.equal(createdPost?.body?.weight, 250);
    assert.equal(createdPost?.body?.qualityScore, 89.5);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Migration: fetchDecaidBeanConsumption falls back to coffeeName when beanId has 0 linked shots", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async (url: string | URL | Request) => {
      const urlStr = typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url;
      if (urlStr.includes("beanId=")) {
        return { ok: true, json: async () => ({ items: [], total: 0 }) } as any;
      }
      if (urlStr.includes("coffeeName=El%20Diviso")) {
        return {
          ok: true,
          json: async () => ({
            items: [
              { id: "s1", workflow: { context: { coffeeRoaster: "Peony", targetDoseWeight: 18.6 } }, annotations: { actualDoseWeight: 18.6 } },
              { id: "s2", workflow: { context: { coffeeRoaster: "Peony", targetDoseWeight: 18.7 } }, annotations: { actualDoseWeight: 18.7 } },
              { id: "s3", workflow: { context: { coffeeRoaster: "Other Roaster", targetDoseWeight: 20 } }, annotations: { actualDoseWeight: 20 } },
            ],
            total: 3,
          }),
        } as any;
      }
      return { ok: false, status: 404 } as any;
    }) as any;

    const bean: PantaBean = {
      id: "3b25b316-ecaa-47a4-a83c-2f21348d8869",
      name: "El Diviso",
      roaster: "Peony",
      countryOfOrigin: "Colombia",
      process: "Washed",
      roastDate: "2026-12-10",
      tastingNotes: [],
      recommendedRestDays: 14,
      totalGrams: 0,
      remainingGrams: 0,
      isFrozen: false,
      targetDose: 18.6,
      targetYield: 34,
      targetGrind: "1.4",
      createdAt: "2026-12-10T00:00:00Z",
      updatedAt: "2026-12-10T00:00:00Z",
    };

    const stats = await fetchDecaidBeanConsumption("http://mock:8080", bean);
    assert.deepEqual(stats, { shotCount: 2, consumedGrams: 37.3 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Migration: singleDosePortions syncs via BeanBatch.extras on hydrate, save, addBag, and post-shot reconcile", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body?: any }> = [];

  try {
    // 1. Hydrate BeanBatch.extras.singleDosePortions while preserving unrelated extras
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url;
      const method = init?.method || "GET";
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url: urlStr, method, body });

      if (urlStr.endsWith("/api/v1/profiles")) return { ok: true, json: async () => [] } as any;
      if (urlStr.endsWith("/api/v1/beans")) {
        return {
          ok: true,
          json: async () => [
            {
              id: "11111111-1111-4111-8111-111111111111",
              name: "El Diviso",
              roaster: "Peony",
              country: "Colombia",
              processing: "Washed",
              archived: false,
            },
          ],
        } as any;
      }
      if (urlStr.includes("/api/v1/bean-batches?includeArchived=true")) {
        return {
          ok: true,
          json: async () => [
            {
              id: "batch-tube-1",
              beanId: "11111111-1111-4111-8111-111111111111",
              weight: 216,
              weightRemaining: 180,
              extras: { singleDosePortions: 10, tubeRack: "Top" },
              frozen: false,
              archived: false,
            },
          ],
        } as any;
      }
      if (urlStr.includes("/api/v1/shots?")) return { ok: true, json: async () => [] } as any;
      if (urlStr.endsWith("/api/v1/beans/11111111-1111-4111-8111-111111111111") && method === "PUT") {
        return { ok: true, json: async () => ({ id: "11111111-1111-4111-8111-111111111111" }) } as any;
      }
      if (urlStr.endsWith("/api/v1/bean-batches/batch-tube-1") && method === "GET") {
        return {
          ok: true,
          json: async () => ({
            id: "batch-tube-1",
            weight: 216,
            weightRemaining: 162, // Already decremented by Decaid
            extras: { singleDosePortions: 10, tubeRack: "Top" },
          }),
        } as any;
      }
      if (urlStr.endsWith("/api/v1/bean-batches/batch-tube-1") && method === "PUT") {
        return { ok: true, json: async () => ({ id: "batch-tube-1" }) } as any;
      }
      if (urlStr.endsWith("/api/v1/beans/11111111-1111-4111-8111-111111111111/batches") && method === "POST") {
        return { ok: true, json: async () => ({ id: "batch-tube-2", weight: 180, weightRemaining: 180 }) } as any;
      }
      return { ok: false, status: 404 } as any;
    }) as any;

    const synced = await syncFromDecaidGateway("http://mock:8080");
    assert.equal(synced.beans.length, 1);
    const hydrated = synced.beans[0];
    assert.equal(hydrated.singleDosePortions, 10);
    assert.deepEqual(hydrated.batches?.[0]?.extras, { singleDosePortions: 10, tubeRack: "Top" });

    // 2. saveBeanToDecaid updates singleDosePortions without clobbering tubeRack
    await saveBeanToDecaid("http://mock:8080", { ...hydrated, singleDosePortions: 8 });
    const savePut = calls.find((c) => c.url.endsWith("/api/v1/bean-batches/batch-tube-1") && c.method === "PUT");
    assert.deepEqual(savePut?.body?.extras, { singleDosePortions: 8, tubeRack: "Top" });

    // 3. saveBeanToDecaid clears only singleDosePortions when reverting to bag mode
    calls.length = 0;
    await saveBeanToDecaid("http://mock:8080", { ...hydrated, singleDosePortions: undefined });
    const clearPut = calls.find((c) => c.url.endsWith("/api/v1/bean-batches/batch-tube-1") && c.method === "PUT");
    assert.deepEqual(clearPut?.body?.extras, { tubeRack: "Top" });

    // 4. reconcilePostShotBeanWeight updates extras.singleDosePortions even when Decaid already decremented weightRemaining
    calls.length = 0;
    const rec = await reconcilePostShotBeanWeight("http://mock:8080", hydrated, 180, 18);
    assert.equal(rec.remainingGrams, 162);
    assert.equal(rec.singleDosePortions, 9);
    const recPut = calls.find((c) => c.url.endsWith("/api/v1/bean-batches/batch-tube-1") && c.method === "PUT");
    assert.equal(recPut?.body?.weightRemaining, undefined, "Does not resend weightRemaining when remote already decremented");
    assert.deepEqual(recPut?.body?.extras, { singleDosePortions: 9, tubeRack: "Top" });

    // 5. addNewBagBatchToDecaid sends extras.singleDosePortions
    calls.length = 0;
    await addNewBagBatchToDecaid("http://mock:8080", hydrated, {
      weight: 180,
      remainingGrams: 180,
      singleDosePortions: 10,
      roastDate: "2026-12-11",
    });
    const bagPost = calls.find((c) => c.url.endsWith("/batches") && c.method === "POST");
    assert.deepEqual(bagPost?.body?.extras, { singleDosePortions: 10 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Migration: convertDecaidMeasurementsToTelemetry trims preheat and maps 6-step DE1 profileFrame names", () => {
  const steps = [
    { name: "Fill Protection", pump: "flow" },
    { name: "Fill Fast Ramp Up", pump: "flow" },
    { name: "Fill Regulation", pump: "flow" },
    { name: "Pause", pump: "flow" },
    { name: "Pressure Fill", pump: "pressure" },
    { name: "Flow", pump: "flow" },
  ];

  const measurements = [
    // Leading DE1 preparingForShot frame (often reports profileFrame: 5 before pouring starts)
    {
      machine: {
        timestamp: "2026-12-11T18:14:22.100Z",
        state: { state: "espresso", substate: "preparingForShot" },
        flow: 0.35,
        pressure: 0.01,
        profileFrame: 5,
      },
      scale: { weight: 0, weightFlow: 0 },
    },
    {
      machine: {
        timestamp: "2026-12-11T18:14:32.100Z",
        state: { state: "espresso", substate: "pouring" },
        flow: 4.1,
        pressure: 0.2,
        profileFrame: 0,
      },
      scale: { weight: 0, weightFlow: 0 },
    },
    {
      machine: {
        timestamp: "2026-12-11T18:14:34.100Z",
        state: { state: "espresso", substate: "pouring" },
        flow: 5.2,
        pressure: 0.9,
        profileFrame: 3,
      },
      scale: { weight: 0.3, weightFlow: 0.2 },
    },
    {
      machine: {
        timestamp: "2026-12-11T18:14:35.100Z",
        state: { state: "espresso", substate: "pouring" },
        flow: 4.4,
        pressure: 2.5,
        profileFrame: 4,
      },
      scale: { weight: 0.9, weightFlow: 0.6 },
    },
    {
      machine: {
        timestamp: "2026-12-11T18:14:36.100Z",
        state: { state: "espresso", substate: "pouring" },
        flow: 1.8,
        pressure: 3.1,
        profileFrame: 5,
      },
      scale: { weight: 2.4, weightFlow: 1.5 },
    },
  ];

  const telemetry = convertDecaidMeasurementsToTelemetry(measurements, 1797012872100, steps);
  assert.equal(telemetry.length, 4, "Leading preparingForShot frames are trimmed");
  assert.equal(telemetry[0].timeSeconds, 0);
  assert.equal(telemetry[0].profileFrame, 0);
  assert.equal(telemetry[0].stepName, "Fill Protection");
  assert.equal(telemetry[0].phase, "preinfusion");

  assert.equal(telemetry[1].timeSeconds, 2.0);
  assert.equal(telemetry[1].profileFrame, 3);
  assert.equal(telemetry[1].stepName, "Pause");
  assert.equal(telemetry[1].phase, "soak");

  assert.equal(telemetry[2].timeSeconds, 3.0);
  assert.equal(telemetry[2].profileFrame, 4);
  assert.equal(telemetry[2].stepName, "Pressure Fill");
  assert.equal(telemetry[2].phase, "preinfusion");

  assert.equal(telemetry[3].timeSeconds, 4.0);
  assert.equal(telemetry[3].profileFrame, 5);
  assert.equal(telemetry[3].stepName, "Flow");
  assert.equal(telemetry[3].phase, "extraction");
});

test("Migration: syncFromDecaidGateway paginates recentProfiles and hydrates latestShotProfileSteps", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async (url: string | URL | Request) => {
      const urlStr = typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url;
      if (urlStr.endsWith("/api/v1/profiles")) return { ok: true, json: async () => [] } as any;
      if (urlStr.endsWith("/api/v1/grinders") || urlStr.endsWith("/api/v1/beans") || urlStr.includes("/bean-batches")) {
        return { ok: true, json: async () => [] } as any;
      }
      if (urlStr.includes("/api/v1/shots?limit=2&offset=0") || urlStr.endsWith("/api/v1/shots?limit=2")) {
        return {
          ok: true,
          json: async () => ({
            items: [
              { id: "s1", timestamp: "2026-12-11T18:00:00Z", workflow: { name: "Prof A", context: {} } },
              { id: "s2", timestamp: "2026-12-11T17:00:00Z", workflow: { name: "Prof A", context: {} } },
            ],
          }),
        } as any;
      }
      if (urlStr.includes("/api/v1/shots?limit=100&offset=2")) {
        return {
          ok: true,
          json: async () => ({
            items: [
              { id: "s3", timestamp: "2026-12-11T16:00:00Z", workflow: { name: "Prof B", context: {} } },
              { id: "s4", timestamp: "2026-12-11T15:00:00Z", workflow: { name: "Prof C", context: {} } },
              { id: "s5", timestamp: "2026-12-11T14:00:00Z", workflow: { name: "Prof D", context: {} } },
              { id: "s6", timestamp: "2026-12-11T13:00:00Z", workflow: { name: "Prof E", context: {} } },
              { id: "s7", timestamp: "2026-12-11T12:00:00Z", workflow: { name: "Prof F", context: {} } },
            ],
          }),
        } as any;
      }
      if (urlStr.endsWith("/api/v1/shots/s1")) {
        return {
          ok: true,
          json: async () => ({
            id: "s1",
            workflow: {
              name: "Prof A",
              profile: {
                title: "Prof A",
                steps: [{ name: "Fill Protection" }, { name: "Main Flow" }],
              },
              context: {},
            },
            measurements: [
              { machine: { timestamp: "2026-12-11T18:00:00Z", state: { substate: "pouring" }, profileFrame: 0, flow: 6, pressure: 0.5 }, scale: { weight: 0, weightFlow: 0 } },
              { machine: { timestamp: "2026-12-11T18:00:05Z", state: { substate: "pouring" }, profileFrame: 1, flow: 1.8, pressure: 4.0 }, scale: { weight: 10, weightFlow: 1.8 } },
            ],
          }),
        } as any;
      }
      return { ok: false, status: 404 } as any;
    }) as any;

    const res = await syncFromDecaidGateway("http://mock:8080", 2);
    assert.deepEqual(
      res.recentProfiles?.map((r) => r.title),
      ["Prof A", "Prof B", "Prof C", "Prof D", "Prof E", "Prof F"]
    );
    assert.equal(res.latestShotProfileSteps?.length, 2);
    assert.equal(res.latestShot?.telemetry?.[0].stepName, "Fill Protection");
    assert.equal(res.latestShot?.telemetry?.[1].stepName, "Main Flow");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
