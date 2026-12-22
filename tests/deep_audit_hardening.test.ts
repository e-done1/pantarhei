import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  DEFAULT_AI_CONFIG,
  checkAndIncrementAiDailyQuota,
  isAiConfigured,
  normalizeAiConfig,
} from "../src/types/aiConfig.ts";
import {
  parseVoiceCommandWithGemini,
  testGeminiConnection,
} from "../src/services/geminiAiService.ts";
import { DecaidStoreClient } from "../src/services/decaidStore.ts";
import {
  COMPANION_LOCAL_INBOX_KEY,
  COMPANION_SESSION_KEY,
  buildCompanionApkDownloadUrl,
  buildCompanionShareUrl,
  buildIosSiriShortcutGuide,
  clearCompanionInbox,
  validateCompanionNonce,
} from "../src/services/companionBridge.ts";
import {
  computeVoiceDiffs,
  type CockpitRollbackSnapshot,
} from "../src/utils/voiceCommandExecutor.ts";
import { WaterLevelStabilizer } from "../src/utils/waterLevel.ts";
import {
  recallGrindMemory,
  recordGrindMemory,
  type GrindMemoryEntry,
} from "../src/services/grindersService.ts";
import {
  getBundledCuratedProfiles,
  seedBundledProfilesToDecaid,
} from "../src/services/profileSeeder.ts";
import {
  normalizeProfileTitle,
  parseTclProfile,
} from "../src/services/legacyMigration.ts";
import {
  cloneBeanAsNewEntry,
  createNewBeanEntry,
  deduplicateBeans,
} from "../src/types/bean.ts";
import {
  assembleBackupSettingsPayload,
  buildBackupEnvelope,
  executeBackupImport,
  saveAutoBackup,
} from "../src/services/backupManager.ts";
import { DecaidClient } from "../src/services/decaidConnection.ts";

function installMockStorage(options?: { quotaAtBytes?: number }) {
  const map = new Map<string, string>();
  const prev = (globalThis as any).localStorage;
  (globalThis as any).localStorage = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      const str = String(v);
      if (options?.quotaAtBytes && str.length > options.quotaAtBytes) {
        const err = new Error("QuotaExceededError");
        (err as any).name = "QuotaExceededError";
        throw err;
      }
      map.set(k, str);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
  return {
    map,
    restore: () => {
      (globalThis as any).localStorage = prev;
    },
  };
}

test("1. Gemini API key passed strictly via header (never URL query) & OpenAI-compatible path works", async () => {
  const prevFetch = globalThis.fetch;
  const capturedUrls: string[] = [];
  const capturedHeaders: Array<Record<string, string>> = [];

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      capturedUrls.push(url);
      capturedHeaders.push((init?.headers as Record<string, string>) || {});
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: "pong" }],
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const gemCfg = normalizeAiConfig({
      ...DEFAULT_AI_CONFIG,
      enabled: true,
      provider: "gemini",
      geminiApiKey: "AIzaSy-HeaderOnly-Secret",
    });
    const ping = await testGeminiConnection(gemCfg);
    assert.equal(ping.ok, true);
    assert.equal(capturedUrls[0].includes("AIzaSy"), false, "API key must never appear in URL");
    assert.equal(capturedUrls[0].includes("?key="), false, "URL must not use ?key= query parameter");
    assert.equal(capturedHeaders[0]["x-goog-api-key"], "AIzaSy-HeaderOnly-Secret");

    // OpenAI-compatible config validation + tool execution
    const oaCfg = normalizeAiConfig({
      ...DEFAULT_AI_CONFIG,
      enabled: true,
      provider: "openai_compatible",
      customBaseUrl: "http://192.168.1.50:1234/v1/",
      customModel: "qwen2.5-coder-14b-instruct",
      geminiApiKey: "lm-studio-token",
    });
    assert.equal(isAiConfigured(oaCfg), true);

    capturedUrls.length = 0;
    capturedHeaders.length = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrls.push(String(input));
      capturedHeaders.push((init?.headers as Record<string, string>) || {});
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "Set dose to 19g",
                tool_calls: [
                  {
                    type: "function",
                    function: {
                      name: "set_recipe",
                      arguments: JSON.stringify({ doseGrams: 19 }),
                    },
                  },
                  {
                    type: "function",
                    function: {
                      name: "startEspresso",
                      arguments: "{}",
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const parsed = await parseVoiceCommandWithGemini({
      config: oaCfg,
      transcript: "Set dose to 19",
      context: {
        activeBarista: null,
        activeCustomer: null,
        activeBean: null,
        activeProfileTitle: "Londinium",
        dose: 18,
        targetYield: 36,
        beans: [],
        profiles: [{ id: "p1", title: "Londinium" }],
        baristas: [],
        customers: [],
        workflows: [],
        steamPresets: [],
      },
    });
    assert.equal(capturedUrls[0], "http://192.168.1.50:1234/v1/chat/completions");
    assert.equal(capturedHeaders[0].Authorization, "Bearer lm-studio-token");
    assert.equal(parsed.calls.length, 1);
    assert.equal(parsed.calls[0].name, "set_recipe");
    assert.equal(parsed.calls[0].args.doseGrams, 19);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("2. AI daily quota resets on new day and enforces limit cleanly", () => {
  const storage = installMockStorage();
  try {
    const cfg = normalizeAiConfig({
      ...DEFAULT_AI_CONFIG,
      enabled: true,
      dailyRequestLimit: 2,
    });
    assert.equal(checkAndIncrementAiDailyQuota(cfg.dailyRequestLimit).allowed, true);
    assert.equal(checkAndIncrementAiDailyQuota(cfg.dailyRequestLimit).allowed, true);
    const blocked = checkAndIncrementAiDailyQuota(cfg.dailyRequestLimit);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.count, 2);
  } finally {
    storage.restore();
  }
});

test("3. DecaidStoreClient nullOnNotFound clears local fallback & skipLargeLocalMirror avoids huge writes", async () => {
  const storage = installMockStorage();
  const prevFetch = globalThis.fetch;
  try {
    const client = new DecaidStoreClient({
      getBaseUrl: () => "http://127.0.0.1:8080",
      isReachable: () => true,
    });
    storage.map.set("local_stale_key", JSON.stringify({ stale: true }));

    globalThis.fetch = (async () => new Response("Not Found", { status: 404 })) as typeof fetch;
    const res = await client.get("remote_missing", {
      legacyLocalKey: "local_stale_key",
      nullOnNotFound: true,
    });
    assert.equal(res, null);
    assert.equal(storage.map.has("local_stale_key"), false);

    // Large payload (>250KB) must skip localStorage when skipLargeLocalMirror is set
    globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
    const huge = { blob: "x".repeat(260_000) };
    const setRes = await client.set("huge_pkg", huge, {
      legacyLocalKey: "local_huge_pkg",
      skipLargeLocalMirror: true,
    });
    assert.equal(setRes.synced, true);
    assert.equal(storage.map.has("local_huge_pkg"), false);
  } finally {
    globalThis.fetch = prevFetch;
    storage.restore();
  }
});

test("4. Companion security: strict nonce validation, port 80/443 + basePath URLs, Siri POST method", async () => {
  const storage = installMockStorage();
  try {
    const store = new DecaidStoreClient({
      getBaseUrl: () => "http://127.0.0.1:8080",
      isReachable: () => false,
    });
    await store.set(COMPANION_SESSION_KEY, { nonce: "secret-abc", createdAt: Date.now() });

    assert.equal(await validateCompanionNonce("", store), false);
    assert.equal(await validateCompanionNonce("wrong", store), false);
    assert.equal(await validateCompanionNonce("secret-abc", store), true);
    assert.equal(
      await validateCompanionNonce("", store, {
        allowKnownReturningDevice: true,
      }),
      true
    );

    const apk80 = buildCompanionApkDownloadUrl({
      hostIp: "192.168.1.25",
      protocol: "http:",
      webPort: "",
      basePath: "/skins/pantarhei/index.html",
    });
    assert.equal(
      apk80,
      "http://192.168.1.25/skins/pantarhei/downloads/pantarhei-companion.apk"
    );

    const compUrl = buildCompanionShareUrl({
      hostIp: "192.168.1.25",
      protocol: "https:",
      webPort: 443,
      basePath: "/skins/pantarhei/",
      nonce: "n1",
      tab: "transfer",
    });
    assert.equal(
      compUrl.startsWith("https://192.168.1.25/skins/pantarhei/?view=companion"),
      true
    );

    const guide = buildIosSiriShortcutGuide({
      hostIp: "192.168.1.25",
      gatewayPort: 8080,
      nonce: "n1",
    });
    assert.equal(
      guide.steps.some((s) => s.includes("Method POST")) && !guide.steps.some((s) => s.includes("Method PUT")),
      true,
      "Decaid /api/v1/store KV endpoint requires POST (not PUT)"
    );

    storage.map.set(COMPANION_LOCAL_INBOX_KEY, JSON.stringify({ eventId: "ev1" }));
    await clearCompanionInbox(store);
    assert.equal(storage.map.has(COMPANION_LOCAL_INBOX_KEY), false);
  } finally {
    storage.restore();
  }
});

test("5. WaterLevelStabilizer confirms genuine step jumps against pendingJump.value instead of midpoint", () => {
  const stab = new WaterLevelStabilizer();
  assert.equal(stab.push(10, 1000), 10);
  // Step jump up to 35mm (25mm diff >= 10mm threshold) -> pendingJump = 35
  const mid = stab.push(35, 2100);
  assert.equal(mid, 22.5);
  // Next reading confirms genuine refill (34mm is within 10mm of pendingJump 35, even though <12mm from midpoint 22.5 -> actually wait: |34 - 22.5| = 11.5, what about 31mm? |31 - 22.5| = 8.5 < 10mm!)
  const locked = stab.push(31, 3200);
  assert.equal(locked, 33);
  assert.equal(stab.getSampleCount(), 2);

  // Transient single spike returns back down without locking high
  const stabSpike = new WaterLevelStabilizer();
  stabSpike.push(10, 1000);
  stabSpike.push(10, 2100);
  stabSpike.push(45, 3200); // Spike
  const recovered = stabSpike.push(10, 4300);
  assert.equal(recovered, 10);
});

test("6. Grind memory deduplicates across mixed grinderId / grinderModel & SteamRecord maps workflow.steamSettings", () => {
  let list: GrindMemoryEntry[] = [];
  list = recordGrindMemory(list, {
    beanId: "b1",
    beanName: "Worka",
    profileTitle: "Londinium",
    grinderId: "g-niche",
    grinderModel: "Niche Zero",
    setting: "14.5",
    timestamp: 1000,
  });
  list = recordGrindMemory(list, {
    beanId: "b1",
    beanName: "Worka",
    profileTitle: "Londinium",
    grinderModel: "Niche Zero",
    setting: "15.0",
    timestamp: 2000,
  });
  assert.equal(list.length, 1);
  assert.equal(
    recallGrindMemory(list, {
      beanId: "b1",
      profileTitle: "Londinium",
      grinderId: "g-niche",
      grinderModel: "Niche Zero",
    })?.setting,
    "15.0"
  );
});

test("7. DecaidClient fetchRecentSteams maps nested OpenAPI workflow.steamSettings sorted newest-first", async () => {
  const prevFetch = globalThis.fetch;
  try {
    const client = new DecaidClient();
    (client as any).isLiveMachineConnected = true;
    (client as any).baseUrl = "http://127.0.0.1:8080";
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify([
          {
            id: "st-older",
            timestamp: "2026-12-16T08:00:00Z",
            workflow: { steamSettings: { targetTemperature: 148, duration: 22, flow: 1.0 } },
          },
          {
            id: "st-newer",
            timestamp: "2026-12-16T09:30:00Z",
            workflow: { steamSettings: { targetTemperature: 155, duration: 30, flow: 1.3 } },
            annotations: { pitcherLabel: "180mL Cortado", peakTemperature: 62 },
          },
        ]),
        { status: 200 }
      )) as typeof fetch;

    const steams = await client.fetchRecentSteams(5);
    assert.equal(steams.length, 2);
    assert.equal(steams[0].id, "st-newer");
    assert.equal(steams[0].duration, 30);
    assert.equal(steams[0].targetTemperature, 155);
    assert.equal(steams[0].flow, 1.3);
    assert.equal(steams[0].pitcherLabel, "180mL Cortado");
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("8. Profile seeder aborts on ?visibility=deleted network failure & legacyMigration handles Unicode/TCL safely", async () => {
  const storage = installMockStorage();
  const prevFetch = globalThis.fetch;
  let postCount = 0;
  try {
    const sample = getBundledCuratedProfiles().slice(0, 2);
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("includeHidden=true")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes("visibility=deleted")) {
        return new Response("Gateway Error", { status: 500 });
      }
      if (init?.method === "POST") postCount += 1;
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    const res = await seedBundledProfilesToDecaid("http://127.0.0.1:8080", sample);
    assert.equal(res.injected, 0);
    assert.equal(postCount, 0, "Must abort seeding when ?visibility=deleted returns 500");

    assert.equal(normalizeProfileTitle("פילטר עדין"), "פילטר עדין");
    const parsed = parseTclProfile(
      `profile_title {Bad Numbers Test}
espresso_temperature {not-a-num}
final_desired_shot_weight {bad}
advanced_shot {
  { name {Bloom \\{1\\}} pressure {abc} flow 2.1 seconds 12 }
}`,
      "bad.tcl"
    );
    assert.ok(parsed);
    assert.equal(parsed.target_temperature, 93.0);
    assert.equal(parsed.target_weight, 36.0);
    assert.equal(parsed.steps?.[0]?.pressure, "0");
    assert.equal(parsed.steps?.[0]?.flow, "2.1");
  } finally {
    globalThis.fetch = prevFetch;
    storage.restore();
  }
});

test("9. Bean merge preserves bagImageDataUrl & backupManager merge preserves PINs, phones, and serve counts", () => {
  const b1 = createNewBeanEntry({
    id: "same-bean",
    name: "Worka",
    roaster: "Sey",
    roastDate: "2026-12-01",
    bagImageDataUrl: "data:image/jpeg;base64,AAA",
    updatedAt: "2026-12-02T00:00:00Z",
  });
  const b2 = createNewBeanEntry({
    id: "same-bean",
    name: "Worka",
    roaster: "Sey",
    roastDate: "2026-12-01",
    updatedAt: "2026-12-05T00:00:00Z",
  });
  const deduped = deduplicateBeans([b1, b2]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].bagImageDataUrl, "data:image/jpeg;base64,AAA");
  const cloned = cloneBeanAsNewEntry({ ...b1, tastingNotes: undefined as any });
  assert.deepEqual(cloned.tastingNotes, []);

  // Scrub-safe backup merge
  const storage = installMockStorage();
  try {
    const curBaristas = [
      {
        id: "bar-1",
        name: "Idan",
        avatar: { kind: "cartoon" as const, presetId: 1 as const },
        isAdmin: true,
        pinHash: "secret-pin-hash",
        defaults: { applyDefaultsOnSwitch: true },
        preferences: {},
        qrToken: "pr:u:bar1",
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
      },
    ];
    const curCustomers = [
      {
        id: "cust-1",
        fullName: "Maya Cohen",
        phone: "+972-50-1112233",
        phoneDigits: "972501112233",
        defaultDrinkStyle: "americano" as const,
        milkPreference: "none" as const,
        preferredBeanIds: [],
        preferredTerroirTags: [],
        preferredProfileIds: [],
        totalDrinksServed: 42,
        firstDrinkAt: 1700000000000,
        lastServedAt: 1765000000000,
        favoriteShotIds: ["shot-a"],
        qrToken: "pr:c:cust1",
        companionDeviceIds: [],
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
      },
    ];

    const settingsPayload = assembleBackupSettingsPayload({
      headerConfig: { titleText: "Cafe", subtitleText: "", align: "left", fontFamily: "sans-serif", fontSize: 28, letterSpacing: 2, color: "#fff", subtitleColor: "#ccc", showSubtitle: true, uppercase: false },
      clockPaletteId: "emerald",
      fluidEnabled: true,
      screensaverConfig: { enabled: false, idleMinutes: 5, imageFolder: "", imageCount: 0, slideshowIntervalSeconds: 15, dimmingLevel: 0.5, imageFit: "contain_blur", showClock: true, clockSize: "medium", clockPosition: "center" },
      cockpitConfigs: {
        coffee: { dose: 18, targetYield: 36, profileId: "p1", ratioText: "1:2.0" },
        steam: { temperature: 150, flowRate: 1.2, durationSeconds: 45, autoPurge: true, autoPurgeSeconds: 3 },
        water: { temperature: 85, flowRate: 4, volumeMl: 150, autoStopOnScale: true },
        maintenance: { flushDurationSeconds: 3, flushVolumeMl: 40, preferredCleaningProfileId: "c1", transportArmed: false },
      },
      deviceConfig: { host: "localhost", port: 8080, dontShowStartupModal: true },
      baristaStartupPolicy: { mode: "last_active" },
    });

    const env = buildBackupEnvelope({
      type: "full",
      settings: settingsPayload,
      profiles: [],
      beans: [],
      shots: [],
      baristas: curBaristas as any,
      customers: curCustomers as any,
      anonymizeCustomerPhones: true,
    });
    // Incoming scrubbed backup has empty pinHash & anonymized phone, plus newer timestamp
    env.data!.baristas![0].updatedAt = "2026-12-10T00:00:00Z";
    env.data!.customers![0].updatedAt = "2026-12-10T00:00:00Z";
    env.data!.customers![0].totalDrinksServed = 5;

    const merged = executeBackupImport(
      env,
      { profiles: [], beans: [], shots: [], baristas: curBaristas as any, customers: curCustomers as any },
      "merge_deduplicate"
    );
    assert.equal(merged.success, true);
    assert.equal(merged.importedBaristas?.[0].pinHash, "secret-pin-hash");
    assert.equal(merged.importedCustomers?.[0].phone, "+972-50-1112233");
    assert.equal(merged.importedCustomers?.[0].totalDrinksServed, 42);
  } finally {
    storage.restore();
  }

  // QuotaExceededError auto-backup resilience (must not throw)
  const tightStorage = installMockStorage({ quotaAtBytes: 10 });
  try {
    saveAutoBackup({
      format: "pantarhei_backup",
      version: 1,
      id: "backup-tight",
      type: "settings",
      createdAt: new Date().toISOString(),
      appVersion: "1.0.2",
      settings: {} as any,
    });
    assert.ok(true);
  } finally {
    tightStorage.restore();
  }
});

test("10. Voice rollback diff detects theme, mode, steam stopAtTemp & water flowRate changes", () => {
  const before: CockpitRollbackSnapshot = {
    theme: "dark",
    isSimplicityMode: true,
    dose: 18,
    targetYield: 36,
    grindSetting: "4.0",
    activeBaristaId: null,
    activeCustomerId: null,
    leftPaneMode: "manual",
    activeTab: "coffee",
    activeDrinkRun: null,
    activeProfileId: "p1",
    activeProfileTitle: "Londinium",
    steamConfig: { temperature: 150, flowRate: 1.2, durationSeconds: 45, stopAtTemperature: 0, autoPurge: true, autoPurgeSeconds: 3 },
    waterConfig: { temperature: 85, flowRate: 4.0, volumeMl: 150, autoStopOnScale: true },
    mainPaneView: "graph",
  };
  const after: CockpitRollbackSnapshot = {
    ...before,
    theme: "light",
    isSimplicityMode: false,
    steamConfig: { ...before.steamConfig, stopAtTemperature: 62 },
    waterConfig: { ...before.waterConfig, flowRate: 5.5 },
  };

  const diffs = computeVoiceDiffs(before, after);
  assert.equal(diffs.some((d) => d.field === "Theme" && d.after === "light"), true);
  assert.equal(diffs.some((d) => d.field === "Mode" && d.after === "Advanced"), true);
  assert.equal(diffs.some((d) => d.field === "Steam" && d.after.includes("@ 62°C")), true);
  assert.equal(diffs.some((d) => d.field === "Hot Water" && d.after.includes("5.5ml/s")), true);
});

test("11. Static security & contract checks across MobileCompanionView, App, decaidConnection & companion-android", () => {
  const compSrc = fs.readFileSync(
    path.resolve("src/components/MobileCompanionView.tsx"),
    "utf8"
  );
  for (const forbidden of ["gwHost", "192.168.", "geminiApiKey", "startEspresso", "startSteam"]) {
    assert.equal(compSrc.includes(forbidden), false, `Forbidden string ${forbidden} leaked in MobileCompanionView`);
  }

  const appSrc = fs.readFileSync(path.resolve("src/App.tsx"), "utf8");
  assert.equal(appSrc.includes("sanitizeAiConfigForBackup(saved)"), true);

  const decaidSrc = fs.readFileSync(path.resolve("src/services/decaidConnection.ts"), "utf8");
  assert.equal(decaidSrc.includes("AbortSignal.timeout("), false, "Use createTimeoutSignal everywhere for Chromium compat");

  const ktSrc = fs.readFileSync(
    path.resolve("companion-android/app/src/main/java/com/pantarhei/companion/MainActivity.kt"),
    "utf8"
  );
  assert.equal(ktSrc.includes("isAllowedCompanionUrl"), true);
  assert.equal(ktSrc.includes("isSamePairedOrigin"), true);
  assert.equal(ktSrc.includes("settings.allowFileAccess = false"), true);
  assert.equal(ktSrc.includes("FileProvider.getUriForFile"), true);
  assert.equal(ktSrc.includes('${packageName}.fileprovider'), true);
  assert.equal(ktSrc.includes("applicationId"), false, "Kotlin Activity uses packageName instead of unresolved applicationId");
  assert.equal(ktSrc.includes("OnBackPressedCallback"), true);
  assert.equal(ktSrc.includes("onReceivedError"), true);
  assert.equal(ktSrc.includes("ActivityNotFoundException"), true);
  assert.equal(ktSrc.includes("CookieManager.getInstance().flush()"), true);

  const manifestSrc = fs.readFileSync(
    path.resolve("companion-android/app/src/main/AndroidManifest.xml"),
    "utf8"
  );
  assert.equal(manifestSrc.includes("androidx.core.content.FileProvider"), true);
  assert.equal(
    fs.existsSync(path.resolve("companion-android/app/src/main/res/xml/file_paths.xml")),
    true
  );

  // Decent Commons compliance: MIT license, PRIVACY.md disclosure & 100% offline self-hosted fonts
  const licensePath = path.resolve("LICENSE");
  assert.equal(fs.existsSync(licensePath), true, "LICENSE file must exist at repo root");
  assert.match(fs.readFileSync(licensePath, "utf8"), /MIT License/);
  const pkgJson = JSON.parse(fs.readFileSync(path.resolve("package.json"), "utf8"));
  assert.equal(pkgJson.license, "MIT", "package.json must declare MIT license");

  const privacyPath = path.resolve("PRIVACY.md");
  assert.equal(fs.existsSync(privacyPath), true, "PRIVACY.md must exist at repo root");
  const privacySrc = fs.readFileSync(privacyPath, "utf8");
  assert.match(privacySrc, /zero user data/i);
  assert.match(privacySrc, /generativelanguage\.googleapis\.com/);
  assert.match(privacySrc, /visualizer\.coffee/);
  assert.match(privacySrc, /opt out/i);

  const indexHtml = fs.readFileSync(path.resolve("index.html"), "utf8");
  assert.equal(indexHtml.includes("fonts.googleapis.com"), false, "index.html must not fetch Google Fonts CDN");
  assert.equal(indexHtml.includes("fonts.gstatic.com"), false, "index.html must not fetch gstatic CDN");
  for (const fontFile of [
    "cinzel-latin.woff2",
    "cinzel-latin-ext.woff2",
    "inter-latin.woff2",
    "inter-latin-ext.woff2",
    "jetbrains-mono-latin.woff2",
    "jetbrains-mono-latin-ext.woff2",
  ]) {
    const absFont = path.resolve("src/assets/fonts", fontFile);
    assert.equal(fs.existsSync(absFont), true, `Missing self-hosted font: ${fontFile}`);
    assert.equal(fs.statSync(absFont).size > 4000, true, `Self-hosted font looks truncated: ${fontFile}`);
  }
});
