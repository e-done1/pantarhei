import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DecaidStoreClient,
  isValidStoreKey,
} from "../src/services/decaidStore.ts";
import {
  adaptColorForTheme,
  getCanvasThemePalette,
  loadAppTheme,
  normalizeAppTheme,
  saveAppTheme,
  THEME_STORAGE_KEY,
} from "../src/utils/themePalette.ts";
import {
  buildShotCardShareUrl,
  parseShotCardGraphPrefsFromSearch,
  parseShotCardThemeFromSearch,
} from "../src/services/shotCardShare.ts";
import { generateShotCardBlob } from "../src/services/shotCardGenerator.ts";
import type { TelemetryPoint } from "../src/services/telemetrySimulator.ts";

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  const prev = (globalThis as any).localStorage;
  (globalThis as any).localStorage = mockStorage;
  return {
    store,
    restore: () => {
      (globalThis as any).localStorage = prev;
    },
  };
}

test("decaidStore: validates <=255-byte UTF-8 keys and uses POST/GET/DELETE with localStorage fallback", async () => {
  const storage = installMemoryLocalStorage();
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; method: string; headers?: any; body?: string }> = [];

  try {
    assert.equal(isValidStoreKey(""), false);
    assert.equal(isValidStoreKey("ui_theme"), true);
    assert.equal(isValidStoreKey("a".repeat(255)), true);
    assert.equal(isValidStoreKey("a".repeat(256)), false);
    assert.equal(isValidStoreKey("ק".repeat(128)), false); // 256 UTF-8 bytes

    let etagCounter = 0;
    let remoteMap: Record<string, unknown> = { ui_theme: "light" };

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      requests.push({
        url,
        method,
        headers: init?.headers,
        body: typeof init?.body === "string" ? init.body : undefined,
      });

      if (url.endsWith("/api/v1/store/pantarhei?full=1") && method === "GET") {
        const reqHeaders = (init?.headers || {}) as Record<string, string>;
        const currentTag = `"etag-${etagCounter}"`;
        if (reqHeaders["If-None-Match"] === currentTag) {
          return { ok: false, status: 304, headers: new Headers({ ETag: currentTag }) } as any;
        }
        return {
          ok: true,
          status: 200,
          headers: new Headers({ ETag: currentTag }),
          json: async () => remoteMap,
        } as any;
      }

      if (url.endsWith("/api/v1/store/pantarhei/ui_theme") && method === "POST") {
        etagCounter++;
        remoteMap.ui_theme = JSON.parse(String(init?.body || "null"));
        return { ok: true, status: 200, json: async () => ({}) } as any;
      }

      if (url.endsWith("/api/v1/store/pantarhei/ui_theme") && method === "GET") {
        return {
          ok: true,
          status: 200,
          json: async () => remoteMap.ui_theme,
        } as any;
      }

      if (url.endsWith("/api/v1/store/pantarhei/temp_flag") && method === "DELETE") {
        delete remoteMap.temp_flag;
        return { ok: true, status: 200, json: async () => ({}) } as any;
      }

      if (url.endsWith("/api/v1/store/pantarhei/transient_err")) {
        return { ok: false, status: 503, json: async () => ({ error: "capacity" }) } as any;
      }

      return { ok: false, status: 404, json: async () => ({}) } as any;
    }) as typeof fetch;

    const client = new DecaidStoreClient({
      getBaseUrl: () => "http://127.0.0.1:8080",
      isReachable: () => true,
    });

    // 1. ETag snapshot + 304 Not Modified
    const snap1 = await client.loadNamespaceSnapshot();
    assert.equal(snap1.status, "ok");
    if (snap1.status === "ok") {
      assert.equal(snap1.data.ui_theme, "light");
    }
    const snap2 = await client.loadNamespaceSnapshot();
    assert.equal(snap2.status, "not_modified");

    // 2. POST write mirrors to both kv key and legacy localStorage key
    const setRes = await client.set("ui_theme", "dark", { legacyLocalKey: THEME_STORAGE_KEY });
    assert.deepEqual(setRes, { ok: true, synced: true });
    assert.equal(storage.store.get(THEME_STORAGE_KEY), "dark");
    assert.equal(storage.store.get("pantarhei_kv_ui_theme"), JSON.stringify("dark"));
    assert.ok(
      requests.some(
        (r) => r.method === "POST" && r.url.endsWith("/api/v1/store/pantarhei/ui_theme")
      )
    );

    // 3. GET retrieves remote value
    const got = await client.get<string>("ui_theme", { legacyLocalKey: THEME_STORAGE_KEY });
    assert.equal(got, "dark");

    // 4. DELETE clears local and remote
    await client.set("temp_flag", true);
    const delRes = await client.remove("temp_flag");
    assert.deepEqual(delRes, { ok: true, synced: true });
    assert.equal(client.getLocal("temp_flag"), null);

    // 5. Offline / 503 fallback preserves local write
    const errRes = await client.set("transient_err", { a: 1 });
    assert.deepEqual(errRes, { ok: true, synced: false });
    assert.deepEqual(await client.get("transient_err"), { a: 1 });

    // 6. Rejects >255 byte key cleanly
    const tooLong = await client.set("x".repeat(300), 123);
    assert.deepEqual(tooLong, { ok: false, synced: false });
  } finally {
    globalThis.fetch = originalFetch;
    storage.restore();
  }
});

test("themePalette: dark/light tokens, luminance color adaptation, and local persistence work accurately", () => {
  const storage = installMemoryLocalStorage();
  try {
    assert.equal(normalizeAppTheme("light"), "light");
    assert.equal(normalizeAppTheme("dark"), "dark");
    assert.equal(normalizeAppTheme("sepia"), "dark");
    assert.equal(loadAppTheme(), "dark");

    saveAppTheme("light");
    assert.equal(loadAppTheme(), "light");

    const darkPal = getCanvasThemePalette("dark");
    const lightPal = getCanvasThemePalette("light");

    assert.equal(darkPal.pressure, "#10b981");
    assert.equal(lightPal.cardBgStart, "#ffffff");
    assert.equal(lightPal.plotBg, "#ffffff");
    assert.equal(lightPal.textPrimary, "#0f172a");
    assert.equal(lightPal.pressure, "#15803d");
    assert.equal(lightPal.waterFlow, "#0284c7");

    // Dark-first pale colors adapt cleanly in light mode while saturated colors remain
    assert.equal(adaptColorForTheme("#ffffff", "light"), "#0f172a");
    assert.equal(adaptColorForTheme("#fef3c7", "light", "#334155"), "#334155");
    assert.equal(adaptColorForTheme("#0284c7", "light"), "#0284c7");
    assert.equal(adaptColorForTheme("#ffffff", "dark"), "#ffffff");
  } finally {
    storage.restore();
  }
});

test("shotCardShare & shotCardGenerator: encodes theme=light in QR URLs and renders light PNG shot cards", async () => {
  const defaultUrl = buildShotCardShareUrl({
    hostIp: "192.168.1.25",
    webPort: "27828",
    gatewayPort: 8080,
    theme: "dark",
  });
  assert.equal(defaultUrl.includes("theme="), false);
  assert.equal(parseShotCardThemeFromSearch(new URL(defaultUrl).search), "dark");

  const lightUrl = buildShotCardShareUrl({
    hostIp: "192.168.1.25",
    webPort: "27828",
    gatewayPort: 8080,
    theme: "light",
  });
  assert.ok(lightUrl.includes("theme=light"), `Expected theme=light in ${lightUrl}`);
  assert.equal(parseShotCardThemeFromSearch(new URL(lightUrl).search), "light");
  assert.equal(parseShotCardGraphPrefsFromSearch(new URL(lightUrl).search).theme, "light");

  const originalDocument = (globalThis as any).document;
  const strokeColors: string[] = [];
  const fillColors: string[] = [];

  const mockCtx: any = {
    _fillStyle: "",
    get fillStyle() {
      return this._fillStyle;
    },
    set fillStyle(val: any) {
      this._fillStyle = val;
      if (typeof val === "string") fillColors.push(val);
    },
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    arcTo: () => {},
    roundRect: () => {},
    setLineDash: () => {},
    save: () => {},
    restore: () => {},
    fill: () => {},
    stroke: function () {
      strokeColors.push(String(this.strokeStyle));
    },
    fillText: () => {},
    measureText: (text: string) => ({ width: String(text).length * 6 }),
  };

  const history: TelemetryPoint[] = [0, 2, 4, 6, 8, 10].map((t, idx) => ({
    timestamp: 1000 + t * 1000,
    timeSeconds: t,
    pressure: t < 3 ? 2.0 : 8.5 - idx * 0.2,
    targetPressure: t < 3 ? 2.0 : 8.5,
    flow: 2.0 + idx * 0.15,
    targetFlow: 2.0,
    weightFlow: 0.2 + idx * 0.35,
    weight: t * 3.2,
    groupTemperature: 93,
    targetGroupTemp: 93,
    steamTemperature: 150,
    puckResistance: t < 3 ? 0.5 : 2.1 - idx * 0.15,
    phase: t < 3 ? "preinfusion" : "extraction",
    profileFrame: t < 3 ? 0 : 1,
    stepName: t < 3 ? "Preinfusion" : "Infusion",
  }));

  try {
    (globalThis as any).document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => mockCtx,
        toDataURL: () => "data:image/png;base64,MOCK",
        toBlob: (cb: (b: Blob) => void) => cb(new Blob(["ok"], { type: "image/png" })),
      }),
    };

    await generateShotCardBlob({
      history,
      dose: 18,
      finalYield: 36,
      extractionTime: 25,
      peakPressure: 8.6,
      avgFlow: 2.0,
      tds: 9.0,
      eyPercentage: "18.0",
      rating: 8.5,
      tags: ["Sweet"],
      visibility: {
        pressure: true,
        waterFlow: true,
        weightFlow: true,
        weight: true,
        dRdt: true,
        channelFlags: true,
      },
      theme: "light",
    });

    assert.ok(fillColors.includes("#ffffff"), "Expected white card/plot fill in light theme PNG");
    assert.ok(strokeColors.includes("#15803d"), "Expected light-mode forest green pressure curve (#15803d)");
    assert.ok(strokeColors.includes("#0284c7"), "Expected light-mode deep sky flow curve (#0284c7)");
    assert.ok(strokeColors.includes("#e11d48"), "Expected light-mode crimson dR/dt curve (#e11d48)");
  } finally {
    (globalThis as any).document = originalDocument;
  }
});

test("settingsPersistence: round-trips all PantaRhei settings across origin/port wipe while scrubbing secrets", async () => {
  const {
    SETTINGS_BUNDLE_STORE_KEY,
    SETTINGS_HYDRATED_EVENT,
    collectLocalSettingsBundle,
    applySettingsBundleToLocal,
    hasNonDefaultLocalSettings,
  } = await import("../src/services/settingsPersistence.ts");

  const storage = installMemoryLocalStorage();
  const origWindow = (globalThis as any).window;
  let hydratedEvents = 0;
  try {
    (globalThis as any).window = {
      dispatchEvent(ev: any) {
        if (ev?.type === SETTINGS_HYDRATED_EVENT) hydratedEvents += 1;
      },
    };
    assert.equal(SETTINGS_BUNDLE_STORE_KEY, "pantarhei_settings_bundle_v1");

    localStorage.setItem("pantarhei_screensaver_config", JSON.stringify({ enabled: true, idleTimeoutMinutes: 15 }));
    localStorage.setItem("pantarhei_bar_display_prefs_v1", JSON.stringify({ uiScalePercent: 105, audioCuesEnabled: true }));
    localStorage.setItem("pantarhei_equipment_inventory", JSON.stringify({ grinders: ["EG-1"] }));
    localStorage.setItem("pantarhei_active_equipment_selection", JSON.stringify({ grinder: "EG-1" }));
    localStorage.setItem("pantarhei_machine_maintenance_config", JSON.stringify({ cleaningIntervalDays: 5 }));
    localStorage.setItem("pantarhei_graph_visibility", JSON.stringify({ pressure: true, dRdt: false }));
    localStorage.setItem("pantarhei_channel_sensitivity", "sensitive");
    localStorage.setItem("pantarhei_show_step_triggers_v1", "false");
    localStorage.setItem("pantarhei_water_display_unit", "percent");
    localStorage.setItem("pantarhei_stop_prediction_v1", JSON.stringify({ enabled: true }));
    localStorage.setItem("pantarhei_dye_plugin_settings", JSON.stringify({ enabled: true }));
    localStorage.setItem(
      "pantarhei_visualizer_settings",
      JSON.stringify({ enabled: true, autoUpload: true, username: "idan", password: "SUPER_SECRET_PASSWORD" })
    );
    localStorage.setItem("pantarhei_custom_profile_categories", JSON.stringify(["My Filter"]));
    localStorage.setItem("pantarhei_hidden_profile_ids", JSON.stringify(["old-prof"]));
    localStorage.setItem("pantarhei_history_custom_coffee_tags", JSON.stringify(["Geisha"]));
    localStorage.setItem("pantarhei_history_custom_profile_tags", JSON.stringify(["Turbo"]));
    localStorage.setItem("pantarhei_steam_temp_presets", JSON.stringify([140, 155]));
    localStorage.setItem("pantarhei_water_temp_presets", JSON.stringify([80, 92]));
    localStorage.setItem("pantarhei_water_vol_presets", JSON.stringify([100, 200]));
    localStorage.setItem("pantarhei_dose_step_scale", "1");
    localStorage.setItem("pantarhei_yield_step_scale", "0.1");
    localStorage.setItem("pantarhei_dont_show_startup_connect", "true");
    localStorage.setItem("pantarhei_onboarding_completed", "true");
    localStorage.setItem("pantarhei_high_contrast_telemetry", "true");
    localStorage.setItem("pantarhei_active_bean_id", "bean-42");
    localStorage.setItem("pantarhei_active_profile_title", "Peony Flow");

    assert.equal(hasNonDefaultLocalSettings(), true);
    const bundle = collectLocalSettingsBundle();
    assert.equal((bundle.visualizerPrefs as any)?.password, undefined, "Visualizer password must be scrubbed");
    assert.equal(bundle.visualizerPrefs?.username, "idan");

    // Simulate Decaid ephemeral port change / fresh WebView origin wipe
    storage.store.clear();
    // Seed a local password to verify merge preserves existing local secret
    localStorage.setItem("pantarhei_visualizer_settings", JSON.stringify({ password: "LOCAL_ONLY_PW" }));

    const applied = applySettingsBundleToLocal(bundle);
    assert.ok(applied);
    assert.equal(hydratedEvents, 1);
    assert.deepEqual(JSON.parse(localStorage.getItem("pantarhei_screensaver_config")!), {
      enabled: true,
      idleTimeoutMinutes: 15,
    });
    assert.equal(localStorage.getItem("pantarhei_channel_sensitivity"), "sensitive");
    assert.equal(localStorage.getItem("pantarhei_show_step_triggers_v1"), "false");
    assert.equal(localStorage.getItem("pantarhei_water_display_unit"), "percent");
    assert.equal(localStorage.getItem("pantarhei_dose_step_scale"), "1");
    assert.equal(localStorage.getItem("pantarhei_high_contrast_telemetry"), "true");
    assert.equal(localStorage.getItem("pantarhei_active_profile_title"), "Peony Flow");
    assert.deepEqual(JSON.parse(localStorage.getItem("pantarhei_steam_temp_presets")!), [140, 155]);
    const restoredVz = JSON.parse(localStorage.getItem("pantarhei_visualizer_settings")!);
    assert.equal(restoredVz.username, "idan");
    assert.equal(restoredVz.password, "LOCAL_ONLY_PW", "Existing local secret must be preserved");
  } finally {
    storage.restore();
    if (origWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = origWindow;
  }
});

test("dose & targetYield persistence: preserves KV values across skin update and syncs both to Decaid workflow", async () => {
  const { resolveBootCoffeeConfig, isValidPersistedCoffeeConfig } = await import(
    "../src/services/settingsPersistence.ts"
  );
  const { decaid } = await import("../src/services/decaidConnection.ts");
  const fs = await import("node:fs");
  const path = await import("node:path");

  // 1. Persisted KV values always win over stale workflow or shot defaults
  assert.equal(isValidPersistedCoffeeConfig({ dose: 18.6, targetYield: 35.2 }), true);
  assert.equal(isValidPersistedCoffeeConfig({ dose: 0, targetYield: 35.2 }), false);
  const preserved = resolveBootCoffeeConfig({
    persisted: { dose: 18.6, targetYield: 35.2, ratioText: "1:1.9", profileId: "peony" },
    incomingDose: 18.0,
    incomingYield: 34.9,
    incomingProfileId: "other",
    fallback: { dose: 18.0, targetYield: 36.0, ratioText: "1:2.0", profileId: "default" },
  });
  assert.equal(preserved.dose, 18.6);
  assert.equal(preserved.targetYield, 35.2);
  assert.equal(preserved.preservedPersisted, true);

  // 2. Fresh install with no persisted config uses incoming workflow values
  const fresh = resolveBootCoffeeConfig({
    persisted: null,
    incomingDose: 19.0,
    incomingYield: 42.0,
    incomingProfileId: "sey",
    fallback: { dose: 18.0, targetYield: 36.0, ratioText: "1:2.0", profileId: "default" },
  });
  assert.equal(fresh.dose, 19.0);
  assert.equal(fresh.targetYield, 42.0);
  assert.equal(fresh.profileId, "sey");
  assert.equal(fresh.preservedPersisted, false);

  // 3. setWorkflowDoseAndYield sends both fields via PUT /api/v1/workflow
  const origFetch = globalThis.fetch;
  let capturedBody: any = null;
  let capturedUrl = "";
  let capturedMethod = "";
  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedMethod = String(init?.method || "GET");
      capturedBody = JSON.parse(String(init?.body || "{}"));
      return { ok: true, status: 200, json: async () => ({}) } as any;
    }) as typeof fetch;

    const ok = await decaid.setWorkflowDoseAndYield({ targetDoseWeight: 18.6, targetYield: 35.2 });
    assert.equal(ok, true);
    assert.ok(capturedUrl.endsWith("/api/v1/workflow"));
    assert.equal(capturedMethod, "PUT");
    assert.deepEqual(capturedBody, {
      context: { targetDoseWeight: 18.6, targetYield: 35.2 },
    });
  } finally {
    globalThis.fetch = origFetch;
  }

  // 4. Static contract check in App.tsx
  const appSrc = fs.readFileSync(path.resolve(import.meta.dirname, "../src/App.tsx"), "utf8");
  assert.ok(appSrc.includes("setWorkflowDoseAndYield"), "App must sync both dose and targetYield to workflow");
  assert.ok(appSrc.includes("isAutoSync: true"), "runAutoSync must mark auto-sync so coffeeConfig is not clobbered");
  assert.ok(appSrc.includes("resolveBootCoffeeConfig"), "Workflow boot sync must preserve persisted coffee_config");
});
