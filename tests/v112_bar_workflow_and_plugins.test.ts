import assert from "node:assert/strict";
import {
  MAX_BAG_SHORTCUT_PILLS,
  calculateSteamSecondsFromMilkWeight,
  clampUiScalePercent,
  selectBagShortcuts,
} from "../src/utils/barAudioAndDisplay.ts";
import {
  DEFAULT_STEAM_CONFIG,
  resolveEffectiveSteamHeaterEnabled,
} from "../src/types/cockpitTabs.ts";
import {
  computeProfileStepDiffs,
  parseVisualizerShareInput,
} from "../src/utils/visualizerImport.ts";
import { parseSkinAnswer } from "../src/services/pluginSurfaces.ts";
import type { PantaBean } from "../src/types/bean.ts";
import type { ProfileStep } from "../src/types/profile.ts";

function makeBean(overrides: Partial<PantaBean>): PantaBean {
  return {
    id: "b",
    name: "Bean",
    roaster: "Roaster",
    countryOfOrigin: "Ethiopia",
    process: "Washed",
    roastDate: "2026-12-01",
    tastingNotes: [],
    recommendedRestDays: 14,
    totalGrams: 250,
    remainingGrams: 150,
    isFrozen: false,
    targetDose: 18,
    targetYield: 36,
    targetGrind: "4.0",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-10T00:00:00.000Z",
    ...overrides,
  };
}

function testBagShortcutsAndUiScale() {
  const beans = [
    makeBean({ id: "active", name: "Active", isFavorite: true, updatedAt: "2026-12-20T00:00:00Z" }),
    makeBean({ id: "empty", name: "Empty", isFavorite: true, remainingGrams: 0, singleDosePortions: 0 }),
    makeBean({ id: "archived", name: "Old", isFavorite: true, archived: true }),
    makeBean({ id: "fav", name: "Fav Bag", isFavorite: true, updatedAt: "2026-12-05T00:00:00Z" }),
    makeBean({ id: "rec1", name: "Recent 1", isFavorite: false, updatedAt: "2026-12-19T00:00:00Z" }),
    makeBean({ id: "rec2", name: "Recent 2", isFavorite: false, updatedAt: "2026-12-18T00:00:00Z" }),
  ];

  const shortcuts = selectBagShortcuts(beans, "active", "favorites_recent", 3);
  assert.deepEqual(
    shortcuts.map((b) => b.id),
    ["fav", "rec1", "rec2"]
  );

  const favOnly = selectBagShortcuts(beans, "active", "favorites_only", 3);
  assert.deepEqual(
    favOnly.map((b) => b.id),
    ["fav"]
  );

  assert.deepEqual(selectBagShortcuts(beans, "active", "off", 3), []);

  // Hard cap: even if a caller passes maxCount = 10 with 6 in-stock favorites, cap strictly at 4
  const manyFavs = Array.from({ length: 6 }, (_, i) =>
    makeBean({
      id: `f${i}`,
      name: `Fav ${i}`,
      isFavorite: true,
      updatedAt: `2026-12-${String(10 + i).padStart(2, "0")}T00:00:00Z`,
    })
  );
  assert.equal(MAX_BAG_SHORTCUT_PILLS, 4);
  assert.equal(selectBagShortcuts(manyFavs, undefined, "favorites_recent", 10).length, 4);
  assert.equal(selectBagShortcuts(manyFavs, undefined, "favorites_only", 10).length, 4);

  assert.equal(clampUiScalePercent(50), 85);
  assert.equal(clampUiScalePercent(140), 115);
  assert.equal(clampUiScalePercent(105), 105);
}

function testSmartSteamAndMilkWeightTimer() {
  assert.equal(resolveEffectiveSteamHeaterEnabled({ ...DEFAULT_STEAM_CONFIG, heaterMode: "off" }, true), false);
  assert.equal(resolveEffectiveSteamHeaterEnabled({ ...DEFAULT_STEAM_CONFIG, heaterMode: "on" }, false), true);
  assert.equal(resolveEffectiveSteamHeaterEnabled({ ...DEFAULT_STEAM_CONFIG, heaterMode: "auto" }, false), false);
  assert.equal(resolveEffectiveSteamHeaterEnabled({ ...DEFAULT_STEAM_CONFIG, heaterMode: "auto" }, true), true);

  const smallPitcher = calculateSteamSecondsFromMilkWeight(100, 1.2, 150);
  const largePitcher = calculateSteamSecondsFromMilkWeight(250, 1.2, 150);
  assert.ok(smallPitcher >= 12 && smallPitcher < largePitcher && largePitcher <= 95);
}

function testVisualizerInputAndStepDiffs() {
  assert.deepEqual(parseVisualizerShareInput("https://visualizer.coffee/shots/abc12345-xyz"), {
    kind: "shot_id",
    shotId: "abc12345-xyz",
  });
  assert.deepEqual(parseVisualizerShareInput("abc12345-xyz"), {
    kind: "shot_id",
    shotId: "abc12345-xyz",
  });
  assert.equal(parseVisualizerShareInput('{"title":"X","steps":[]}').kind, "json");
  assert.equal(parseVisualizerShareInput("not a valid link!").kind, "invalid");

  const orig: ProfileStep[] = [
    { name: "Fill", temperature: "93", sensor: "coffee", pump: "flow", transition: "fast", pressure: "3", flow: "4", seconds: "8", volume: "100", weight: "0" },
    { name: "Hold", temperature: "93", sensor: "coffee", pump: "pressure", transition: "smooth", pressure: "9.0", flow: "4", seconds: "18", volume: "100", weight: "36" },
  ];
  const draft: ProfileStep[] = [
    orig[0],
    { ...orig[1], pressure: "8.0", seconds: "22" },
  ];
  const diffs = computeProfileStepDiffs(orig, draft);
  assert.equal(diffs.length, 1);
  assert.ok(diffs[0].includes("9.0 → 8.0 bar"));
  assert.ok(diffs[0].includes("18.0s → 22.0s"));
}

function testPluginSurfacesValidationAndSecurity() {
  const parsed = parseSkinAnswer("my-plugin", {
    version: 1,
    live: { endpoint: "changed" },
    surfaces: [
      {
        id: "hdr",
        kind: "header-button",
        text: "Grinder Ready",
        image: "https://example.com/icon.png",
        action: { type: "open", view: "settings" },
      },
      {
        id: "xss-img",
        kind: "header-button",
        text: "Safe Text",
        image: "javascript:alert(1)",
        action: { type: "invalid-action" },
      },
      {
        id: "grind-hint",
        kind: "tile-hint",
        tile: "grind",
        text: "Last 6.4",
        active: true,
        action: { type: "set", field: "grinderSetting", value: 6.4 },
      },
      {
        id: "bad-tile",
        kind: "tile-hint",
        tile: "evil",
        text: "Dropped",
      },
    ],
  });

  assert.ok(parsed);
  assert.equal(parsed.liveEndpoint, "changed");
  assert.equal(parsed.surfaces.length, 3);
  assert.equal(parsed.surfaces[0].image, "https://example.com/icon.png");
  assert.equal(parsed.surfaces[1].image, undefined);
  assert.equal(parsed.surfaces[1].action, undefined);
  assert.equal(parsed.surfaces[2].tile, "grind");
  assert.equal(parsed.surfaces[2].active, true);

  assert.equal(parseSkinAnswer("my-plugin", { version: 2, surfaces: [] }), null);
  assert.equal(parseSkinAnswer("", { version: 1, surfaces: [] }), null);
}

testBagShortcutsAndUiScale();
testSmartSteamAndMilkWeightTimer();
testVisualizerInputAndStepDiffs();
testPluginSurfacesValidationAndSecurity();
console.log("v112_bar_workflow_and_plugins.test.ts: ALL TESTS PASSED");
