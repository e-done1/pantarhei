import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  ALL_SAFE_AI_TOOLS,
  DEFAULT_AI_CONFIG,
  isAiConfigured,
  normalizeAiConfig,
  sanitizeAiConfigForBackup,
  VOICE_COMMAND_TREE,
} from "../src/types/aiConfig.ts";
import {
  buildCockpitAiSystemPrompt,
  GEMINI_COCKPIT_TOOL_DECLARATIONS,
  parseVoiceCommandWithGemini,
  scanCoffeeBagLabelWithGemini,
} from "../src/services/geminiAiService.ts";
import {
  computeVoiceDiffs,
  type CockpitRollbackSnapshot,
} from "../src/utils/voiceCommandExecutor.ts";
import {
  buildCompanionApkDownloadUrl,
  buildIosSiriShortcutGuide,
} from "../src/services/companionBridge.ts";

test("1. AiConfig normalization, backup secret scrubbing & Voice Command Subject Tree", () => {
  const cfg = normalizeAiConfig({
    enabled: true,
    geminiApiKey: "AIzaSy-secret-key-value-1234",
    geminiModel: "gemini-2.5-flash-lite",
    visionModel: "gemini-2.5-flash",
    voiceInputMode: "audio_direct",
  });
  assert.equal(isAiConfigured(cfg), true);

  const sanitized = sanitizeAiConfigForBackup(cfg);
  assert.equal("geminiApiKey" in sanitized, false);
  assert.equal(JSON.stringify(sanitized).includes("AIzaSy"), false);

  const subjects = VOICE_COMMAND_TREE.map((g) => g.subject);
  assert.equal(subjects.length >= 4, true);
  const treeTools = new Set(VOICE_COMMAND_TREE.flatMap((g) => g.items.map((i) => i.tool)));
  for (const t of ALL_SAFE_AI_TOOLS) {
    assert.equal(treeTools.has(t), true, `Expected tool ${t} in Phone Companion VOICE_COMMAND_TREE`);
  }
});

test("2. Gemini Function Calling (UL Safety, 'Make an Americano for Maya' audio/text) & Bag Scanner", async () => {
  // UL Safety verification: zero hardware start/stop functions exposed to AI
  const declaredNames = GEMINI_COCKPIT_TOOL_DECLARATIONS.map((d) => d.name);
  for (const forbidden of ["startEspresso", "startSteam", "startWater", "startFlush", "stop"]) {
    assert.equal(declaredNames.includes(forbidden as any), false);
  }

  const context = {
    activeBarista: { id: "b-idan", name: "Idan" },
    activeCustomer: null,
    activeBean: { id: "bean-1", name: "Worka", roaster: "Sey" },
    activeProfileTitle: "Londinium",
    dose: 18,
    targetYield: 36,
    beans: [{ id: "bean-1", name: "Worka", roaster: "Sey", remainingGrams: 180 }],
    profiles: [{ id: "p-1", title: "Londinium" }],
    baristas: [{ id: "b-idan", name: "Idan" }],
    customers: [{ id: "c-maya", fullName: "Maya Cohen", defaultDrinkStyle: "americano" }],
    workflows: [{ id: "wf-americano", name: "Americano", drinkStyle: "americano" }],
    steamPresets: [{ id: "steam-flatwhite-200", name: "200mL Flat White", durationSeconds: 26 }],
  };

  const prompt = buildCockpitAiSystemPrompt(context);
  assert.match(prompt, /Maya Cohen/);
  assert.match(prompt, /wf-americano/);

  // Test STT text mode with disabled tool filtering
  const cfg = normalizeAiConfig({
    ...DEFAULT_AI_CONFIG,
    enabled: true,
    geminiApiKey: "AIzaSy-test-key-9999",
    allowedTools: {
      ...DEFAULT_AI_CONFIG.allowedTools,
      navigate_view: false,
    },
  });

  const mockVoiceFetch = (async () =>
    ({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                { text: "Staging Americano for Maya." },
                {
                  functionCall: {
                    name: "serve_customer",
                    args: { customerId: "c-maya", loadUsual: true },
                  },
                },
                {
                  functionCall: {
                    name: "start_drink_workflow",
                    args: { workflowId: "wf-americano" },
                  },
                },
                {
                  functionCall: {
                    name: "navigate_view",
                    args: { section: "history" },
                  },
                },
              ],
            },
          },
        ],
      }),
    } as unknown as Response)) as typeof fetch;

  const parsedVoice = await parseVoiceCommandWithGemini({
    config: cfg,
    transcript: "Make an Americano for Maya",
    context,
    fetchImpl: mockVoiceFetch,
  });
  assert.equal(parsedVoice.ok, true);
  assert.equal(parsedVoice.calls.length, 2);
  assert.equal(parsedVoice.calls[0].name, "serve_customer");
  assert.equal(parsedVoice.calls[1].name, "start_drink_workflow");
  assert.deepEqual(parsedVoice.blockedTools, ["navigate_view"]);

  // Test direct audio mode (inlineData payload)
  let capturedBody: any = null;
  const parsedAudio = await parseVoiceCommandWithGemini({
    config: cfg,
    audioBase64: "AAAA",
    audioMimeType: "audio/mp4",
    context,
    fetchImpl: (async (_url: string, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body || "{}"));
      return mockVoiceFetch(_url, init);
    }) as typeof fetch,
  });
  assert.equal(parsedAudio.ok, true);
  assert.equal(capturedBody?.contents?.[0]?.parts?.[0]?.inlineData?.mimeType, "audio/mp4");

  // Test Gemini Vision coffee bag scanner normalization
  const scanned = await scanCoffeeBagLabelWithGemini({
    config: cfg,
    frontImageBase64: "/9j/front",
    backImageBase64: "/9j/back",
    fetchImpl: (async () =>
      ({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      name: "El Diviso Sidra",
                      roaster: "Peony",
                      countryOfOrigin: "Colombia",
                      region: "Huila",
                      process: "Washed",
                      varietal: ["Sidra"],
                      scaScore: 88.5,
                      totalGrams: 250,
                      tastingNotes: ["Jasmine", "Bergamot"],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      } as unknown as Response)) as typeof fetch,
  });
  assert.equal(scanned.ok, true);
  assert.equal(scanned.draft?.name, "El Diviso Sidra");
  assert.equal(scanned.draft?.roaster, "Peony");
  assert.deepEqual(scanned.draft?.varietal, ["Sidra"]);
  assert.equal(scanned.draft?.scaScore, 88.5);
});

test("3. computeVoiceDiffs builds accurate Verify / Cancel (Rollback) diffs", () => {
  const base: CockpitRollbackSnapshot = {
    activeBeanId: "b1",
    activeBeanName: "Sey Worka",
    activeProfileId: "p1",
    activeProfileTitle: "Londinium",
    dose: 18,
    targetYield: 36,
    grindSetting: "4.0",
    activeBaristaId: "idan",
    activeBaristaName: "Idan",
    activeCustomerId: null,
    activeCustomerName: undefined,
    leftPaneMode: "manual",
    activeTab: "coffee",
    activeDrinkRun: null,
    steamConfig: { temperature: 150, flowRate: 1.2, durationSeconds: 26, autoPurge: true },
    waterConfig: { temperature: 86, flowRate: 4.5, volumeMl: 110, autoStopOnScale: true },
    mainPaneView: "graph",
  };

  const after: CockpitRollbackSnapshot = {
    ...base,
    activeCustomerId: "maya",
    activeCustomerName: "Maya",
    dose: 19,
    targetYield: 42,
    leftPaneMode: "drink",
    activeDrinkRun: {
      workflowId: "wf-americano",
      workflowName: "Americano",
      stages: [
        { id: "s1", type: "espresso", label: "Pull Espresso" },
        { id: "s2", type: "hotWater", label: "110mL Hot Water" },
      ],
      currentStageIndex: 0,
      stageStatuses: ["ready", "pending"],
      startedAt: 1,
    },
  };

  const diffs = computeVoiceDiffs(base, after);
  assert.equal(diffs.length, 4);
  assert.deepEqual(diffs[0], { field: "Customer", before: "Walk-in", after: "Maya" });
  assert.deepEqual(diffs[1], { field: "Dose", before: "18.0g", after: "19.0g" });
  assert.deepEqual(diffs[2], { field: "Target Yield", before: "36.0g", after: "42.0g" });
  assert.deepEqual(diffs[3], {
    field: "Beverage Mode",
    before: "Manual",
    after: "Americano (2 steps)",
  });
});

test("4. APK Download URL, iPhone Siri Guide, Phone Safety & Android Wrapper Structure", () => {
  const apkUrl = buildCompanionApkDownloadUrl({
    hostIp: "192.168.1.44",
    protocol: "http:",
    webPort: 27828,
  });
  assert.equal(apkUrl, "http://192.168.1.44:27828/downloads/pantarhei-companion.apk");

  const siri = buildIosSiriShortcutGuide({
    hostIp: "192.168.1.44",
    gatewayPort: 8080,
    nonce: "siri123",
  });
  assert.match(siri.inboxEndpoint, /\/api\/v1\/store\/pantarhei\/companion_inbox$/);
  assert.match(siri.sampleBodyJson, /"voice_command"/);

  // Verify Phone UI safety invariants
  const companionSrc = fs.readFileSync(
    path.resolve("src/components/MobileCompanionView.tsx"),
    "utf8"
  );
  assert.equal(companionSrc.includes("gwHost"), false);
  assert.equal(companionSrc.includes("192.168."), false);
  assert.equal(companionSrc.includes("geminiApiKey"), false);
  assert.equal(companionSrc.includes("startEspresso"), false);
  assert.equal(companionSrc.includes("startSteam"), false);
  assert.match(companionSrc, /Voice Commands Tree/);
  assert.match(companionSrc, /Verify \/ Keep/);
  assert.match(companionSrc, /Cancel &amp; Rollback/);

  // Verify companion-android Kotlin wrapper files & bridge methods exist
  const ktPath = path.resolve("companion-android/app/src/main/java/com/pantarhei/companion/MainActivity.kt");
  const manifestPath = path.resolve("companion-android/app/src/main/AndroidManifest.xml");
  assert.equal(fs.existsSync(ktPath), true);
  assert.equal(fs.existsSync(manifestPath), true);

  const ktSrc = fs.readFileSync(ktPath, "utf8");
  assert.match(ktSrc, /PantaRheiAndroid/);
  assert.match(ktSrc, /startMicRecording/);
  assert.match(ktSrc, /startSpeechRecognition/);
  assert.match(ktSrc, /captureCameraPhoto/);
  assert.match(ktSrc, /Intent\.ACTION_DIAL/);
  assert.match(ktSrc, /scheme == "tel"/);
  assert.match(ktSrc, /setDownloadListener/);
  assert.match(ktSrc, /saveTextFile/);
  assert.match(ktSrc, /downloadUrlToDevice/);
  assert.match(ktSrc, /isSamePairedHost/);
  assert.match(ktSrc, /MediaStore\.Downloads/);
  assert.match(ktSrc, /ClipData\.newRawUri/);
  assert.match(companionSrc, /saveTextFile/);
  assert.match(companionSrc, /downloadUrlToDevice/);

  const manifestSrc = fs.readFileSync(manifestPath, "utf8");
  assert.match(manifestSrc, /RECORD_AUDIO/);
  assert.match(manifestSrc, /usesCleartextTraffic="true"/);
});
