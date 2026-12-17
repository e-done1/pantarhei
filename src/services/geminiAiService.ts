/**
 * PantaRhei Tablet-Side Gemini AI Client (Voice Function Calling + Vision Bag Scanner)
 *
 * Strictly executes on the tablet using the locally configured API key.
 * UL Hardware Compliance: Exposes ONLY configuration & staging functions — NEVER
 * start/stop brew, steam, hot water, or flush commands.
 */

import {
  ALL_SAFE_AI_TOOLS,
  isAiConfigured,
  type AiConfig,
  type AiToolPermissionKey,
  type ScannedBeanDraft,
} from "../types/aiConfig.ts";
import { createTimeoutSignal } from "../utils/timeoutSignal.ts";

export interface GeminiFunctionDeclaration {
  name: AiToolPermissionKey;
  description: string;
  parameters: {
    type: "OBJECT";
    properties: Record<string, { type: string; description: string; enum?: string[] }>;
    required?: string[];
  };
}

export const GEMINI_COCKPIT_TOOL_DECLARATIONS: GeminiFunctionDeclaration[] = [
  {
    name: "set_profile",
    description: "Select and load an espresso extraction profile onto the DE1.",
    parameters: {
      type: "OBJECT",
      properties: {
        profileId: {
          type: "STRING",
          description: "Exact profile ID or title from the provided catalog list.",
        },
      },
      required: ["profileId"],
    },
  },
  {
    name: "set_bean",
    description: "Select an in-stock coffee bean bag from the Bean Cellar.",
    parameters: {
      type: "OBJECT",
      properties: {
        beanId: {
          type: "STRING",
          description: "Exact bean ID (or coffee name) from the provided Bean Cellar list.",
        },
      },
      required: ["beanId"],
    },
  },
  {
    name: "set_recipe",
    description: "Adjust espresso recipe parameters: dose in grams, target yield in grams, and/or grind setting.",
    parameters: {
      type: "OBJECT",
      properties: {
        doseGrams: { type: "NUMBER", description: "Coffee dose weight in grams (e.g. 18.5)." },
        targetYieldGrams: { type: "NUMBER", description: "Target beverage yield weight in grams (e.g. 40)." },
        grindSetting: { type: "STRING", description: "Grinder setting string (e.g. '4.2')." },
      },
    },
  },
  {
    name: "switch_barista",
    description: "Switch the active barista account on the tablet.",
    parameters: {
      type: "OBJECT",
      properties: {
        baristaId: {
          type: "STRING",
          description: "Exact barista ID or name from the Baristas list.",
        },
      },
      required: ["baristaId"],
    },
  },
  {
    name: "serve_customer",
    description: "Select the drinker/customer being served and optionally load their usual coffee & profile.",
    parameters: {
      type: "OBJECT",
      properties: {
        customerId: {
          type: "STRING",
          description: "Exact customer ID or full name from the Customers list.",
        },
        loadUsual: {
          type: "BOOLEAN",
          description: "True to automatically load the customer's favorite bean, profile, and recipe overrides.",
        },
      },
      required: ["customerId"],
    },
  },
  {
    name: "start_drink_workflow",
    description: "Switch cockpit Left Pane to Drink mode and stage a multi-step beverage workflow (e.g. Americano, Flat White, Cortado).",
    parameters: {
      type: "OBJECT",
      properties: {
        workflowId: {
          type: "STRING",
          description: "Exact workflow ID or drink name from the Drink Workflows list.",
        },
        comboId: {
          type: "STRING",
          description: "Optional saved Drink Combo ID.",
        },
      },
      required: ["workflowId"],
    },
  },
  {
    name: "set_steam_preset",
    description: "Select a milk-pitcher steam timer preset or adjust steam temperature, duration, or stop-at-milk temperature.",
    parameters: {
      type: "OBJECT",
      properties: {
        presetId: { type: "STRING", description: "Optional steam timer preset ID or name." },
        temperature: { type: "NUMBER", description: "Steam boiler temperature in °C (140-170)." },
        durationSeconds: { type: "NUMBER", description: "Steam auto-cutoff duration in seconds (10-90)." },
        stopAtTemperature: { type: "NUMBER", description: "Target milk stop temperature in °C (0 disables)." },
      },
    },
  },
  {
    name: "set_water_settings",
    description: "Configure hot water dispenser volume, temperature, and flow rate.",
    parameters: {
      type: "OBJECT",
      properties: {
        volumeMl: { type: "NUMBER", description: "Target hot water volume in mL (30-400)." },
        temperature: { type: "NUMBER", description: "Hot water temperature in °C (70-98)." },
        flowRate: { type: "NUMBER", description: "Flow rate in mL/s (1.5-8.0)." },
      },
    },
  },
  {
    name: "navigate_view",
    description: "Navigate the main cockpit pane to a specific section.",
    parameters: {
      type: "OBJECT",
      properties: {
        section: {
          type: "STRING",
          description: "Target view: graph, beans, profiles, history, or equipment.",
          enum: ["graph", "beans", "profiles", "history", "equipment"],
        },
      },
      required: ["section"],
    },
  },
];

export interface AiCockpitContext {
  activeBarista?: { id: string; name: string } | null;
  activeCustomer?: { id: string; fullName: string } | null;
  activeBean?: { id: string; name: string; roaster: string } | null;
  activeProfileTitle?: string;
  dose: number;
  targetYield: number;
  beans: Array<{ id: string; name: string; roaster: string; remainingGrams: number }>;
  profiles: Array<{ id: string; title: string }>;
  baristas: Array<{ id: string; name: string }>;
  customers: Array<{ id: string; fullName: string; defaultDrinkStyle?: string }>;
  workflows: Array<{ id: string; name: string; drinkStyle: string }>;
  steamPresets: Array<{ id: string; name: string; durationSeconds: number }>;
}

export interface ParsedVoiceToolCall {
  name: AiToolPermissionKey;
  args: Record<string, unknown>;
}

export interface ParseVoiceCommandResult {
  ok: boolean;
  interpretedText: string;
  calls: ParsedVoiceToolCall[];
  blockedTools?: string[];
  error?: string;
}

export function buildCockpitAiSystemPrompt(ctx: AiCockpitContext): string {
  const beansList = ctx.beans
    .slice(0, 40)
    .map((b) => `- ${b.id}: "${b.roaster} ${b.name}" (${Math.round(b.remainingGrams)}g left)`)
    .join("\n");
  const profilesList = ctx.profiles
    .slice(0, 50)
    .map((p) => `- ${p.id}: "${p.title}"`)
    .join("\n");
  const baristasList = ctx.baristas.map((b) => `- ${b.id}: "${b.name}"`).join("\n");
  const customersList = ctx.customers
    .slice(0, 50)
    .map((c) => `- ${c.id}: "${c.fullName}" (style: ${c.defaultDrinkStyle || "espresso"})`)
    .join("\n");
  const workflowsList = ctx.workflows
    .map((w) => `- ${w.id}: "${w.name}" (${w.drinkStyle})`)
    .join("\n");
  const steamList = ctx.steamPresets
    .map((s) => `- ${s.id}: "${s.name}" (${s.durationSeconds}s)`)
    .join("\n");

  return [
    "You are the PantaRhei DE1 Espresso Bar assistant running strictly on the local tablet.",
    "Interpret the barista's voice command (English, Hebrew, or mixed English/Hebrew) and emit the exact function calls needed to configure and stage the espresso cockpit.",
    "NEVER attempt to start or stop brewing, steaming, flushing, or dispensing hardware — only configure settings, profiles, beans, baristas, customers, and workflows.",
    "When the user says 'Make <drink> for <customer>' (e.g. 'Make an Americano for Maya'), emit BOTH serve_customer (loadUsual: true) AND start_drink_workflow for that drink if a matching workflow exists, without switching the active barista unless asked.",
    "Also summarize what you heard in a short plain-language sentence.",
    "",
    `CURRENT STATE: Barista=${ctx.activeBarista?.name || "None"}, Customer=${ctx.activeCustomer?.fullName || "Walk-in"}, Bean=${ctx.activeBean ? `${ctx.activeBean.roaster} ${ctx.activeBean.name}` : "None"}, Profile=${ctx.activeProfileTitle || "None"}, Dose=${ctx.dose}g, Yield=${ctx.targetYield}g`,
    "",
    "BARISTAS:",
    baristasList || "(none)",
    "CUSTOMERS:",
    customersList || "(none)",
    "IN-STOCK BEANS:",
    beansList || "(none)",
    "PROFILES:",
    profilesList || "(none)",
    "DRINK WORKFLOWS:",
    workflowsList || "(none)",
    "STEAM TIMER PRESETS:",
    steamList || "(none)",
  ].join("\n");
}

function getGeminiEndpoint(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;
}

function getGeminiHeaders(apiKey: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "x-goog-api-key": apiKey.trim(),
  };
}

function getOpenAiChatEndpoint(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, "");
  if (clean.endsWith("/chat/completions")) return clean;
  if (clean.endsWith("/v1")) return `${clean}/chat/completions`;
  return `${clean}/v1/chat/completions`;
}

function normalizeScannedBeanDraft(parsed: Record<string, any>): ScannedBeanDraft {
  const validRoastProfiles = [
    "Ultra-Light/Nordic",
    "Light",
    "Medium-Light",
    "Medium",
    "Dark",
  ];
  return {
    name: String(parsed.name || "").trim() || "Scanned Coffee",
    roaster: String(parsed.roaster || "").trim() || "Unknown Roaster",
    ...(typeof parsed.countryOfOrigin === "string" && parsed.countryOfOrigin.trim()
      ? { countryOfOrigin: parsed.countryOfOrigin.trim() }
      : {}),
    ...(typeof parsed.region === "string" && parsed.region.trim()
      ? { region: parsed.region.trim() }
      : {}),
    ...(typeof parsed.farm === "string" && parsed.farm.trim()
      ? { farm: parsed.farm.trim() }
      : {}),
    ...(typeof parsed.altitude === "string" && parsed.altitude.trim()
      ? { altitude: parsed.altitude.trim() }
      : {}),
    ...(Array.isArray(parsed.varietal)
      ? { varietal: parsed.varietal.map((v: unknown) => String(v).trim()).filter(Boolean) }
      : typeof parsed.varietal === "string" && parsed.varietal.trim()
      ? { varietal: parsed.varietal.split(/[,/]/).map((v: string) => v.trim()).filter(Boolean) }
      : {}),
    ...(typeof parsed.process === "string" && parsed.process.trim()
      ? { process: parsed.process.trim() }
      : {}),
    ...(typeof parsed.roastDate === "string" && parsed.roastDate.trim()
      ? { roastDate: parsed.roastDate.trim().slice(0, 10) }
      : {}),
    ...(validRoastProfiles.includes(parsed.roastProfile)
      ? { roastProfile: parsed.roastProfile }
      : {}),
    ...(typeof parsed.scaScore === "number" && parsed.scaScore > 0
      ? { scaScore: Math.round(parsed.scaScore * 10) / 10 }
      : {}),
    ...(typeof parsed.totalGrams === "number" && parsed.totalGrams > 0
      ? { totalGrams: Math.round(parsed.totalGrams) }
      : {}),
    ...(Array.isArray(parsed.tastingNotes)
      ? { tastingNotes: parsed.tastingNotes.map((t: unknown) => String(t).trim()).filter(Boolean) }
      : {}),
    ...(typeof parsed.baristaNotes === "string" && parsed.baristaNotes.trim()
      ? { baristaNotes: parsed.baristaNotes.trim() }
      : {}),
  };
}

export async function parseVoiceCommandWithGemini(params: {
  config: AiConfig;
  transcript?: string;
  audioBase64?: string;
  audioMimeType?: string;
  context: AiCockpitContext;
  fetchImpl?: typeof fetch;
}): Promise<ParseVoiceCommandResult> {
  const { config, transcript, audioBase64, audioMimeType, context } = params;
  const doFetch = params.fetchImpl || fetch;

  if (!isAiConfigured(config)) {
    return {
      ok: false,
      interpretedText: transcript || "",
      calls: [],
      error:
        config.provider === "openai_compatible"
          ? "Custom OpenAI-compatible URL & model are not configured."
          : "Gemini API key is not configured on the tablet.",
    };
  }

  const allowedDeclarations = GEMINI_COCKPIT_TOOL_DECLARATIONS.filter(
    (d) => config.allowedTools[d.name] !== false
  );

  // OpenAI-compatible / Local LM Studio path
  if (config.provider === "openai_compatible") {
    if (!transcript || !transcript.trim()) {
      return {
        ok: false,
        interpretedText: "",
        calls: [],
        error: "OpenAI-compatible providers require STT text mode (switch Phone Mic Capture to STT).",
      };
    }
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (config.geminiApiKey.trim()) {
        headers.Authorization = `Bearer ${config.geminiApiKey.trim()}`;
      }
      const res = await doFetch(getOpenAiChatEndpoint(config.customBaseUrl!), {
        method: "POST",
        headers,
        signal: createTimeoutSignal(15000),
        body: JSON.stringify({
          model: config.customModel!,
          temperature: 0.1,
          messages: [
            { role: "system", content: buildCockpitAiSystemPrompt(context) },
            { role: "user", content: transcript.trim() },
          ],
          tools: allowedDeclarations.map((d) => ({
            type: "function",
            function: {
              name: d.name,
              description: d.description,
              parameters: {
                type: "object",
                properties: Object.fromEntries(
                  Object.entries(d.parameters.properties).map(([k, v]) => [
                    k,
                    { ...v, type: v.type.toLowerCase() },
                  ])
                ),
                ...(d.parameters.required ? { required: d.parameters.required } : {}),
              },
            },
          })),
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        return {
          ok: false,
          interpretedText: transcript,
          calls: [],
          error: `Custom AI error (${res.status}): ${txt.slice(0, 140)}`,
        };
      }
      const data = (await res.json()) as any;
      const msg = data?.choices?.[0]?.message || {};
      const calls: ParsedVoiceToolCall[] = [];
      const blockedTools: string[] = [];
      for (const tc of Array.isArray(msg.tool_calls) ? msg.tool_calls : []) {
        const fnName = String(tc?.function?.name || "") as AiToolPermissionKey;
        const isSafe = ALL_SAFE_AI_TOOLS.includes(fnName);
        const isPermitted = config.allowedTools[fnName] !== false;
        if (isSafe && isPermitted) {
          let parsedArgs: Record<string, unknown> = {};
          try {
            parsedArgs =
              typeof tc.function.arguments === "string"
                ? JSON.parse(tc.function.arguments)
                : tc.function.arguments || {};
          } catch {}
          calls.push({ name: fnName, args: parsedArgs });
        } else if (fnName) {
          blockedTools.push(fnName);
        }
      }
      return {
        ok: true,
        interpretedText: transcript.trim(),
        calls,
        ...(blockedTools.length > 0 ? { blockedTools } : {}),
      };
    } catch (e: any) {
      return {
        ok: false,
        interpretedText: transcript || "",
        calls: [],
        error: e?.message || "Failed to contact custom AI endpoint.",
      };
    }
  }

  const userParts: Array<Record<string, unknown>> = [];
  if (audioBase64 && audioBase64.trim()) {
    userParts.push({
      inlineData: {
        mimeType: audioMimeType || "audio/mp4",
        data: audioBase64.trim(),
      },
    });
    userParts.push({
      text:
        transcript && transcript.trim()
          ? `Barista audio command (hint: ${transcript.trim()}). Transcribe briefly and emit the cockpit tool calls.`
          : "Listen to this barista voice command, briefly state what you understood, and emit the matching cockpit tool calls.",
    });
  } else if (transcript && transcript.trim()) {
    userParts.push({ text: transcript.trim() });
  } else {
    return {
      ok: false,
      interpretedText: "",
      calls: [],
      error: "No voice audio or transcript received.",
    };
  }

  try {
    const res = await doFetch(
      getGeminiEndpoint(config.geminiModel || "gemini-2.5-flash-lite"),
      {
        method: "POST",
        headers: getGeminiHeaders(config.geminiApiKey),
        signal: createTimeoutSignal(15000),
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: buildCockpitAiSystemPrompt(context) }],
          },
          contents: [{ role: "user", parts: userParts }],
          tools: [
            {
              functionDeclarations: allowedDeclarations,
            },
          ],
          toolConfig: {
            functionCallingConfig: {
              mode: "AUTO",
            },
          },
          generationConfig: {
            temperature: 0.1,
          },
        }),
      }
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      return {
        ok: false,
        interpretedText: transcript || "",
        calls: [],
        error: `Gemini error (${res.status}): ${errBody.slice(0, 140) || "Request failed"}`,
      };
    }

    const data = (await res.json()) as any;
    const candidateParts = data?.candidates?.[0]?.content?.parts || [];
    const calls: ParsedVoiceToolCall[] = [];
    const blockedTools: string[] = [];
    const textChunks: string[] = [];

    for (const part of candidateParts) {
      if (typeof part?.text === "string" && part.text.trim()) {
        textChunks.push(part.text.trim());
      }
      if (part?.functionCall?.name) {
        const fnName = String(part.functionCall.name) as AiToolPermissionKey;
        const isSafe = ALL_SAFE_AI_TOOLS.includes(fnName);
        const isPermitted = config.allowedTools[fnName] !== false;
        if (isSafe && isPermitted) {
          calls.push({
            name: fnName,
            args:
              part.functionCall.args && typeof part.functionCall.args === "object"
                ? part.functionCall.args
                : {},
          });
        } else {
          blockedTools.push(fnName);
        }
      }
    }

    const interpretedText =
      transcript?.trim() || textChunks.join(" ") || (calls.length > 0 ? "Voice command parsed" : "");

    return {
      ok: true,
      interpretedText,
      calls,
      ...(blockedTools.length > 0 ? { blockedTools } : {}),
    };
  } catch (e: any) {
    return {
      ok: false,
      interpretedText: transcript || "",
      calls: [],
      error: e?.message || "Failed to contact Gemini API.",
    };
  }
}

export async function scanCoffeeBagLabelWithGemini(params: {
  config: AiConfig;
  frontImageBase64: string;
  backImageBase64?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; draft?: ScannedBeanDraft; error?: string }> {
  const { config, frontImageBase64, backImageBase64 } = params;
  const doFetch = params.fetchImpl || fetch;

  if (!isAiConfigured(config)) {
    return {
      ok: false,
      error:
        config.provider === "openai_compatible"
          ? "Custom OpenAI-compatible URL & model are not configured."
          : "Gemini API key is not configured on the tablet.",
    };
  }

  const stripPrefix = (raw: string) => raw.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "").trim();
  const frontClean = stripPrefix(frontImageBase64);
  if (!frontClean) {
    return { ok: false, error: "Front coffee bag photo is required." };
  }

  const instructionText = [
    "Extract structured specialty coffee bag details from these label photo(s) as strict JSON.",
    "Fields:",
    "- name (string, coffee/lot name)",
    "- roaster (string, roaster brand name)",
    "- countryOfOrigin (string, e.g. Colombia, Ethiopia, Kenya)",
    "- region (string, optional)",
    "- farm (string, producer/farm/estate, optional)",
    "- altitude (string, e.g. 1900m, optional)",
    "- varietal (array of strings, optional)",
    "- process (string, e.g. Washed, Natural, Honey, Anaerobic, optional)",
    "- roastDate (YYYY-MM-DD, optional)",
    "- roastProfile (one of: Ultra-Light/Nordic, Light, Medium-Light, Medium, Dark, optional)",
    "- scaScore (number 0-100, optional)",
    "- totalGrams (number, e.g. 250 or 200 or 1000, optional)",
    "- tastingNotes (array of short note strings, optional)",
    "- baristaNotes (string summary of extra label info, optional)",
  ].join("\n");

  if (config.provider === "openai_compatible") {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (config.geminiApiKey.trim()) {
        headers.Authorization = `Bearer ${config.geminiApiKey.trim()}`;
      }
      const userContent: Array<Record<string, unknown>> = [
        { type: "text", text: instructionText },
        { type: "image_url", image_url: { url: `data:image/jpeg;base64,${frontClean}` } },
      ];
      if (backImageBase64 && stripPrefix(backImageBase64)) {
        userContent.push({
          type: "image_url",
          image_url: { url: `data:image/jpeg;base64,${stripPrefix(backImageBase64)}` },
        });
      }
      const res = await doFetch(getOpenAiChatEndpoint(config.customBaseUrl!), {
        method: "POST",
        headers,
        signal: createTimeoutSignal(20000),
        body: JSON.stringify({
          model: config.customModel!,
          temperature: 0.1,
          messages: [{ role: "user", content: userContent }],
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        return { ok: false, error: `Custom Vision error (${res.status}): ${errBody.slice(0, 140)}` };
      }
      const data = (await res.json()) as any;
      const rawText = String(data?.choices?.[0]?.message?.content || "").trim();
      const cleanedJson = rawText.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
      const parsed = JSON.parse(cleanedJson) as Record<string, any>;
      return { ok: true, draft: normalizeScannedBeanDraft(parsed) };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to parse coffee bag label." };
    }
  }

  const parts: Array<Record<string, unknown>> = [
    {
      text: instructionText,
    },
    {
      inlineData: {
        mimeType: "image/jpeg",
        data: frontClean,
      },
    },
  ];

  if (backImageBase64 && stripPrefix(backImageBase64)) {
    parts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: stripPrefix(backImageBase64),
      },
    });
  }

  try {
    const res = await doFetch(
      getGeminiEndpoint(config.visionModel || "gemini-2.5-flash"),
      {
        method: "POST",
        headers: getGeminiHeaders(config.geminiApiKey),
        signal: createTimeoutSignal(20000),
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      return {
        ok: false,
        error: `Gemini Vision error (${res.status}): ${errBody.slice(0, 140)}`,
      };
    }

    const data = (await res.json()) as any;
    const rawText = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
    const cleanedJson = rawText.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
    const parsed = JSON.parse(cleanedJson) as Record<string, any>;

    return { ok: true, draft: normalizeScannedBeanDraft(parsed) };
  } catch (e: any) {
    return {
      ok: false,
      error: e?.message || "Failed to parse coffee bag label with Gemini.",
    };
  }
}

export async function testGeminiConnection(
  config: AiConfig,
  fetchImpl?: typeof fetch
): Promise<{ ok: boolean; message: string }> {
  const doFetch = fetchImpl || fetch;
  if (config.provider === "openai_compatible") {
    if (!config.customBaseUrl?.trim() || !config.customModel?.trim()) {
      return { ok: false, message: "Enter custom endpoint URL and model first." };
    }
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (config.geminiApiKey.trim()) {
        headers.Authorization = `Bearer ${config.geminiApiKey.trim()}`;
      }
      const res = await doFetch(getOpenAiChatEndpoint(config.customBaseUrl), {
        method: "POST",
        headers,
        signal: createTimeoutSignal(10000),
        body: JSON.stringify({
          model: config.customModel,
          messages: [{ role: "user", content: "Reply with OK" }],
          max_tokens: 8,
          temperature: 0,
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        return { ok: false, message: `HTTP ${res.status}: ${txt.slice(0, 120)}` };
      }
      return { ok: true, message: `Connected (${config.customModel})` };
    } catch (e: any) {
      return { ok: false, message: e?.message || "Network error testing custom endpoint." };
    }
  }

  if (!config.geminiApiKey.trim()) {
    return { ok: false, message: "Enter a Gemini API key first." };
  }
  try {
    const res = await doFetch(
      getGeminiEndpoint(config.geminiModel || "gemini-2.5-flash-lite"),
      {
        method: "POST",
        headers: getGeminiHeaders(config.geminiApiKey),
        signal: createTimeoutSignal(10000),
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "Reply with OK" }] }],
          generationConfig: { maxOutputTokens: 8, temperature: 0 },
        }),
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return { ok: false, message: `HTTP ${res.status}: ${txt.slice(0, 120)}` };
    }
    return { ok: true, message: `Connected (${config.geminiModel})` };
  } catch (e: any) {
    return { ok: false, message: e?.message || "Network error testing Gemini API." };
  }
}
