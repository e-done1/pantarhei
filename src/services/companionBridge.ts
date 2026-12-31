/**
 * PantaRhei Mobile Companion Bridge & Cookie Identity Relay
 *
 * Enables 2-way QR pairing between Tablet and Mobile Companion over Decaid KV
 * (`/api/v1/store/pantarhei/companion_*`) with localStorage cross-tab mirroring
 * for zero-backend Simulator / Emulator testing, and zero IP/port leakage in UI.
 */

import { generateUUID } from "../types/bean.ts";
import type { BaristaAvatar } from "../types/barista.ts";
import type { CustomerDrinkStyle, CustomerMilkPreference } from "../types/customer.ts";
import type { AiVoiceInputMode, ScannedBeanDraft } from "../types/aiConfig.ts";
import type { VoiceChangeDiffItem } from "../utils/voiceCommandExecutor.ts";
import { decaidStore, DecaidStoreClient } from "./decaidStore.ts";
import { isLoopbackHost } from "./shotCardShare.ts";

export const COMPANION_SESSION_KEY = "companion_session";
export const COMPANION_INBOX_KEY = "companion_inbox";
export const COMPANION_ACK_KEY = "companion_ack";
export const COMPANION_CATALOG_KEY = "companion_catalog";
export const COMPANION_LIVE_KEY = "companion_live";
export const COMPANION_TRANSFER_PREFIX = "companion_transfer_";
export const COMPANION_LINK_PREFIX = "companion_link_";
export const COMPANION_LINK_TTL_MS = 10 * 60_000;

export const COMPANION_DEVICE_COOKIE = "pr_companion_id";
export const COMPANION_IDENTITY_STORAGE_KEY = "pantarhei_companion_identity_v1";
export const COMPANION_LOCAL_INBOX_KEY = "pantarhei_companion_local_inbox";
export const COMPANION_LOCAL_ACK_KEY = "pantarhei_companion_local_ack";
export const COMPANION_LOCAL_CATALOG_KEY = "pantarhei_companion_local_catalog";
export const COMPANION_LOCAL_LIVE_KEY = "pantarhei_companion_local_live";
export const COMPANION_LOCAL_TRANSFER_PREFIX = "pantarhei_companion_local_transfer_";
export const COMPANION_LOCAL_LINK_PREFIX = "pantarhei_companion_local_link_";

export interface CompanionLinkCodeRecord {
  code: string;
  role: CompanionMode;
  entityId: string;
  baristaId?: string;
  customerId?: string;
  personId?: string;
  name: string;
  qrToken: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

export type CompanionMode = "barista" | "customer" | "both";
export type CompanionTab = "checkin" | "history" | "planner" | "live" | "beans" | "transfer" | "admin";

export interface CompanionSession {
  nonce: string;
  createdAt: number;
}

export interface CompanionIdentityRecord {
  deviceId: string;
  role: CompanionMode;
  entityId: string;
  baristaId?: string;
  customerId?: string;
  personId?: string;
  name: string;
  qrToken: string;
  updatedAt: number;
}

export interface CompanionCatalogBeanSummary {
  id: string;
  name: string;
  roaster: string;
  countryOfOrigin?: string;
  region?: string;
  farm?: string;
  altitude?: string;
  varietal?: string | string[];
  process?: string;
  roastDate?: string;
  scaScore?: number;
  tastingNotes?: string[];
  baristaNotes?: string;
  remainingGrams: number;
  totalGrams: number;
  targetDose: number;
  targetYield: number;
  targetGrind: string;
  preferredProfileId?: string;
  bagImageDataUrl?: string;
  isFrozen?: boolean;
  archived?: boolean;
}

export interface CompanionCatalogProfileSummary {
  id: string;
  title: string;
  author?: string;
  beverageType?: string;
  notes?: string;
}

export interface CompanionCatalogWorkflowSummary {
  id: string;
  name: string;
  drinkStyle: string;
  subtitle?: string;
  stageCount: number;
}

export interface CompanionCatalogShotSummary {
  id: string;
  timestamp: number;
  profileTitle: string;
  beanName: string;
  beanRoaster: string;
  dose: number;
  actualYield: number;
  durationSeconds: number;
  rating?: number;
  tds?: number;
  extractionYield?: number;
  notes?: string;
  baristaName?: string;
  customerId?: string;
  customerName?: string;
}

export interface CompanionCatalogBaristaRole {
  id: string;
  name: string;
  isAdmin: boolean;
  personId?: string;
  qrToken?: string;
}

export interface CompanionCatalogSnapshot {
  updatedAt: number;
  activeBeanId?: string;
  activeProfileId?: string;
  activeDose?: number;
  activeTargetYield?: number;
  activeGrind?: string;
  activeWorkflowId?: string;
  activeBaristaName?: string;
  activeCustomerName?: string;
  adminBaristaId?: string;
  baristaRoles?: CompanionCatalogBaristaRole[];
  aiReady?: boolean;
  aiVoiceMode?: AiVoiceInputMode;
  beans: CompanionCatalogBeanSummary[];
  profiles: CompanionCatalogProfileSummary[];
  workflows: CompanionCatalogWorkflowSummary[];
  recentShots: CompanionCatalogShotSummary[];
}

export interface CompanionLiveSnapshot {
  updatedAt: number;
  machineState: string;
  isExtracting: boolean;
  elapsedSeconds: number;
  pressureBar: number;
  flowRate: number;
  weightGrams: number;
  targetYield: number;
  groupTemp: number;
  steamTemp: number;
  activeProfileTitle?: string;
  activeBeanName?: string;
  latestCompletedShotId?: string;
  latestCompletedShotSummary?: {
    id: string;
    profileTitle: string;
    beanName: string;
    dose: number;
    actualYield: number;
    durationSeconds: number;
    rating?: number;
    tds?: number;
    notes?: string;
  };
  sampleTrail?: Array<{ t: number; p: number; f: number; w: number }>;
}

export interface CompanionTransferPackage {
  id: string;
  kind: "backup" | "profile" | "shots";
  title: string;
  createdAt: number;
  payload: unknown;
}

export type CompanionRelayEvent =
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "register_barista";
      payload: {
        name: string;
        pin?: string;
        avatar: BaristaAvatar;
        accentColor?: string;
        defaultProfileTitle?: string;
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "barista_checkin";
      payload: {
        baristaId?: string;
        qrToken?: string;
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "register_customer";
      payload: {
        fullName: string;
        nickname?: string;
        phone?: string;
        notes?: string;
        defaultDrinkStyle: CustomerDrinkStyle;
        milkPreference: CustomerMilkPreference;
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "customer_checkin";
      payload: {
        customerId?: string;
        qrToken?: string;
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "register_person";
      payload: {
        name: string;
        phone?: string;
        pin?: string;
        avatar: BaristaAvatar;
        accentColor?: string;
        defaultDrinkStyle?: CustomerDrinkStyle;
        milkPreference?: CustomerMilkPreference;
        notes?: string;
        roles: "barista" | "customer" | "both";
        activateAs?: "barista" | "customer" | "both";
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "dual_checkin";
      payload: {
        qrToken: string;
        role: "barista" | "customer" | "both";
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "plan_recipe";
      payload: {
        beanId?: string;
        profileId?: string;
        dose?: number;
        targetYield?: number;
        grind?: string;
        workflowId?: string;
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "review_shot";
      payload: {
        shotId: string;
        rating?: number;
        tds?: number;
        notes?: string;
        tasteTags?: string[];
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "upsert_bean";
      payload: {
        id?: string;
        name: string;
        roaster: string;
        countryOfOrigin?: string;
        region?: string;
        farm?: string;
        altitude?: string;
        varietal?: string[];
        process?: string;
        roastDate?: string;
        roastProfile?: "Ultra-Light/Nordic" | "Light" | "Medium-Light" | "Medium" | "Dark";
        scaScore?: number;
        totalGrams?: number;
        remainingGrams?: number;
        targetDose?: number;
        targetYield?: number;
        targetGrind?: string;
        baristaNotes?: string;
        tastingNotes?: string[];
        bagImageDataUrl?: string;
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "voice_command";
      payload: {
        transcript?: string;
        audioBase64?: string;
        audioMimeType?: string;
        inputMode: AiVoiceInputMode;
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "verify_voice_batch";
      payload: {
        txId: string;
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "rollback_voice_batch";
      payload: {
        txId: string;
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "scan_bean_label";
      payload: {
        frontImageBase64: string;
        backImageBase64?: string;
        bagImageDataUrl?: string;
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "upload_profile";
      payload: {
        filename: string;
        rawContent: string;
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "import_transfer";
      payload: {
        transferId?: string;
        kind: "backup" | "profile" | "shots";
        rawJson?: string;
      };
    }
  | {
      eventId: string;
      nonce: string;
      deviceId: string;
      createdAt: number;
      type: "update_customer_profile";
      payload: {
        customerId?: string;
        qrToken?: string;
        fullName?: string;
        phone?: string;
        defaultDrinkStyle?: CustomerDrinkStyle;
        milkPreference?: CustomerMilkPreference;
        notes?: string;
      };
    };

export interface CompanionSelfCustomerSnapshot {
  id: string;
  fullName: string;
  phone?: string;
  defaultDrinkStyle: CustomerDrinkStyle;
  milkPreference: CustomerMilkPreference;
  notes?: string;
}

export interface CompanionRelayAck {
  eventId: string;
  status: "applied" | "rejected";
  message: string;
  entityId?: string;
  baristaId?: string;
  customerId?: string;
  personId?: string;
  qrToken?: string;
  name?: string;
  role?: CompanionMode;
  selfCustomer?: CompanionSelfCustomerSnapshot;
  voiceTxId?: string;
  interpretedText?: string;
  diffs?: VoiceChangeDiffItem[];
  scannedBeanDraft?: ScannedBeanDraft;
  processedAt: number;
}

function resolveCompanionBasePath(pathname?: string | null): string {
  const raw = String(pathname || "").trim();
  if (!raw || raw === "/") return "/";
  const idx = raw.lastIndexOf("/");
  if (idx <= 0) return "/";
  return raw.slice(0, idx + 1);
}

export function buildCompanionApkDownloadUrl(params: {
  hostIp?: string | null;
  protocol?: string | null;
  webPort?: string | number | null;
  fallbackHostname?: string | null;
  basePath?: string | null;
}): string {
  const host = !isLoopbackHost(params.hostIp)
    ? String(params.hostIp).trim()
    : params.fallbackHostname && params.fallbackHostname.trim()
    ? params.fallbackHostname.trim()
    : "localhost";
  const formattedHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  const rawProto = String(params.protocol || "").trim().toLowerCase();
  const proto = rawProto === "https:" || rawProto === "https" ? "https:" : "http:";
  const hasExplicitPort = params.webPort !== undefined && params.webPort !== null;
  const port = hasExplicitPort ? String(params.webPort).trim() : "27828";
  const isDefaultPort =
    port === "" ||
    (proto === "http:" && port === "80") ||
    (proto === "https:" && port === "443");
  const origin = isDefaultPort
    ? `${proto}//${formattedHost}`
    : `${proto}//${formattedHost}:${port}`;
  const basePath = resolveCompanionBasePath(params.basePath);
  return `${origin}${basePath}downloads/pantarhei-companion.apk`;
}

export function buildIosSiriShortcutGuide(params: {
  hostIp?: string | null;
  protocol?: string | null;
  gatewayPort?: number | null;
  fallbackHostname?: string | null;
  nonce?: string;
}): {
  inboxEndpoint: string;
  ackEndpoint: string;
  sampleBodyJson: string;
  steps: string[];
} {
  const host = !isLoopbackHost(params.hostIp)
    ? String(params.hostIp).trim()
    : params.fallbackHostname && params.fallbackHostname.trim()
    ? params.fallbackHostname.trim()
    : "localhost";
  const formattedHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  const proto = String(params.protocol || "").toLowerCase() === "https:" ? "https:" : "http:";
  const port =
    params.gatewayPort && Number.isFinite(params.gatewayPort)
      ? Math.round(params.gatewayPort)
      : 8080;
  const origin = `${proto}//${formattedHost}:${port}`;
  const inboxEndpoint = `${origin}/api/v1/store/pantarhei/${COMPANION_INBOX_KEY}`;
  const ackEndpoint = `${origin}/api/v1/store/pantarhei/${COMPANION_ACK_KEY}`;
  const sampleBodyJson = JSON.stringify(
    {
      eventId: "siri-cmd",
      nonce: params.nonce || "",
      deviceId: "iphone-siri",
      createdAt: 0,
      type: "voice_command",
      payload: {
        transcript: "<Dictated Text>",
        inputMode: "stt_text",
      },
    },
    null,
    2
  );
  return {
    inboxEndpoint,
    ackEndpoint,
    sampleBodyJson,
    steps: [
      "Open Apple Shortcuts on iPhone -> '+' -> Add Action 'Dictate Text' (supports English & Hebrew).",
      "Add 'Get Contents of URL' -> Method POST -> Header Content-Type: application/json -> paste the Tablet Inbox URL above with Request Body = File/JSON from the sample template (replace eventId with Current Date & transcript with Dictated Text).",
      "Add 'Wait 2 seconds' -> 'Get Contents of URL' (GET) on the Ack URL above and use 'Speak Text' on dictionary key 'message'.",
      "Say 'Hey Siri, Panta Rhei' (or map to Action Button) — works over plain LAN Wi-Fi with zero HTTPS certs.",
    ],
  };
}

export function buildCompanionShareUrl(params: {
  hostIp?: string | null;
  protocol?: string | null;
  webPort?: string | number | null;
  gatewayPort?: number | null;
  fallbackHostname?: string | null;
  basePath?: string | null;
  mode?: CompanionMode;
  nonce?: string;
  tab?: CompanionTab;
  transferId?: string;
}): string {
  const host = !isLoopbackHost(params.hostIp)
    ? String(params.hostIp).trim()
    : params.fallbackHostname && params.fallbackHostname.trim()
    ? params.fallbackHostname.trim()
    : "localhost";
  const formattedHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  const rawProto = String(params.protocol || "").trim().toLowerCase();
  const proto = rawProto === "https:" || rawProto === "https" ? "https:" : "http:";
  const hasExplicitPort = params.webPort !== undefined && params.webPort !== null;
  const port = hasExplicitPort ? String(params.webPort).trim() : "27828";
  const isDefaultPort =
    port === "" ||
    (proto === "http:" && port === "80") ||
    (proto === "https:" && port === "443");
  const basePath = resolveCompanionBasePath(params.basePath);

  const url = isDefaultPort
    ? new URL(`${proto}//${formattedHost}${basePath}`)
    : new URL(`${proto}//${formattedHost}:${port}${basePath}`);
  url.searchParams.set("view", "companion");
  if (params.mode) {
    url.searchParams.set("m", params.mode);
  }
  if (params.nonce) {
    url.searchParams.set("t", params.nonce);
  }
  if (params.gatewayPort && Number.isFinite(params.gatewayPort) && params.gatewayPort !== 8080) {
    url.searchParams.set("gw", String(Math.round(params.gatewayPort)));
  }
  if (params.tab) {
    url.searchParams.set("tab", params.tab);
  }
  if (params.transferId) {
    url.searchParams.set("tx", params.transferId);
  }
  return url.toString();
}

export function parseCompanionSearchParams(search: string): {
  mode: CompanionMode;
  nonce: string;
  gwPort: number;
  tab?: CompanionTab;
  transferId?: string;
  linkCode?: string;
} {
  const params = new URLSearchParams(search || "");
  const rawM = params.get("m");
  const m: CompanionMode =
    rawM === "customer" ? "customer" : rawM === "both" ? "both" : "barista";
  const nonce = (params.get("t") || "").trim();
  const gwRaw = Number(params.get("gw"));
  const gwPort =
    Number.isInteger(gwRaw) && gwRaw >= 1 && gwRaw <= 65535 ? gwRaw : 8080;
  const rawTab = params.get("tab");
  const validTabs: CompanionTab[] = ["checkin", "history", "planner", "live", "beans", "transfer", "admin"];
  const tab = validTabs.includes(rawTab as CompanionTab) ? (rawTab as CompanionTab) : undefined;
  const tx = (params.get("tx") || "").trim() || undefined;
  const linkCode = (params.get("lc") || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "") || undefined;
  return {
    mode: m,
    nonce,
    gwPort,
    ...(tab ? { tab } : {}),
    ...(tx ? { transferId: tx } : {}),
    ...(linkCode ? { linkCode } : {}),
  };
}

/**
 * Scrubs pairing tokens/ports from the browser URL bar once captured into memory
 * so no machine IP/port or query nonce lingers visibly on the phone screen.
 */
export function scrubCompanionUrlAddressBar(): void {
  try {
    if (typeof window === "undefined" || typeof window.history?.replaceState !== "function") {
      return;
    }
    const cleanPath = window.location.pathname || "/";
    window.history.replaceState({}, "", `${cleanPath}?view=companion`);
  } catch {}
}

function readCookie(name: string): string | null {
  try {
    if (typeof document === "undefined" || !document.cookie) return null;
    const prefix = `${name}=`;
    const parts = document.cookie.split(";");
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
  } catch {}
  return null;
}

function writeCookie(name: string, value: string, maxAgeSeconds = 31536000): void {
  try {
    if (typeof document === "undefined") return;
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax`;
  } catch {}
}

export function getOrCreateCompanionDeviceId(): string {
  const fromCookie = readCookie(COMPANION_DEVICE_COOKIE);
  if (fromCookie && fromCookie.length >= 6) return fromCookie;

  try {
    if (typeof localStorage !== "undefined") {
      const stored = localStorage.getItem(COMPANION_DEVICE_COOKIE);
      if (stored && stored.length >= 6) {
        writeCookie(COMPANION_DEVICE_COOKIE, stored);
        return stored;
      }
    }
  } catch {}

  const fresh = generateUUID();
  writeCookie(COMPANION_DEVICE_COOKIE, fresh);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(COMPANION_DEVICE_COOKIE, fresh);
    }
  } catch {}
  return fresh;
}

export function saveCompanionIdentity(identity: CompanionIdentityRecord): void {
  writeCookie(COMPANION_DEVICE_COOKIE, identity.deviceId);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(COMPANION_DEVICE_COOKIE, identity.deviceId);
      localStorage.setItem(COMPANION_IDENTITY_STORAGE_KEY, JSON.stringify(identity));
    }
  } catch {}
}

export function loadCompanionIdentity(): CompanionIdentityRecord | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(COMPANION_IDENTITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CompanionIdentityRecord;
    if (parsed && parsed.entityId && parsed.name && parsed.qrToken) {
      return parsed;
    }
  } catch {}
  return null;
}

export function clearCompanionIdentity(): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(COMPANION_IDENTITY_STORAGE_KEY);
    }
  } catch {}
}

export function createClientForOrigin(gatewayOrigin?: string): DecaidStoreClient {
  if (!gatewayOrigin) return decaidStore;
  return new DecaidStoreClient({
    getBaseUrl: () => gatewayOrigin,
    isReachable: () => true,
  });
}

export async function ensureCompanionSession(
  store: DecaidStoreClient = decaidStore
): Promise<CompanionSession> {
  const existing = store.getLocal<CompanionSession>(COMPANION_SESSION_KEY);
  if (existing?.nonce && Date.now() - existing.createdAt < 12 * 60 * 60 * 1000) {
    return existing;
  }
  const session: CompanionSession = {
    nonce: generateUUID().replace(/-/g, "").slice(0, 12),
    createdAt: Date.now(),
  };
  await store.set(COMPANION_SESSION_KEY, session);
  return session;
}

export async function validateCompanionNonce(
  nonce: string,
  store: DecaidStoreClient = decaidStore,
  options?: { allowKnownReturningDevice?: boolean }
): Promise<boolean> {
  const cleanNonce = String(nonce || "").trim();
  const localSess = store.getLocal<CompanionSession>(COMPANION_SESSION_KEY);
  const remoteSess = localSess ? localSess : await store.get<CompanionSession>(COMPANION_SESSION_KEY);
  const expected = remoteSess?.nonce || localSess?.nonce || "";

  if (!expected) {
    // Only before any companion session exists can an unsigned offline call pass
    return true;
  }
  if (cleanNonce && cleanNonce === expected) {
    return true;
  }
  // Returning cookie-verified devices may re-check in on clean URL reload without query nonce
  if (!cleanNonce && options?.allowKnownReturningDevice) {
    return true;
  }
  return false;
}

export async function submitCompanionEvent(
  event: CompanionRelayEvent,
  gatewayOrigin?: string
): Promise<{ ok: boolean; synced: boolean }> {
  const store = createClientForOrigin(gatewayOrigin);
  return store.set(COMPANION_INBOX_KEY, event, {
    legacyLocalKey: COMPANION_LOCAL_INBOX_KEY,
    skipLargeLocalMirror: true,
  });
}

export async function readCompanionInboxEvent(
  store: DecaidStoreClient = decaidStore
): Promise<CompanionRelayEvent | null> {
  return store.get<CompanionRelayEvent>(COMPANION_INBOX_KEY, {
    legacyLocalKey: COMPANION_LOCAL_INBOX_KEY,
    nullOnNotFound: true,
  });
}

export async function clearCompanionInbox(
  store: DecaidStoreClient = decaidStore
): Promise<void> {
  await store.remove(COMPANION_INBOX_KEY, {
    legacyLocalKey: COMPANION_LOCAL_INBOX_KEY,
  });
}

export async function acknowledgeCompanionEvent(
  ack: CompanionRelayAck,
  store: DecaidStoreClient = decaidStore
): Promise<void> {
  await store.set(COMPANION_ACK_KEY, ack, {
    legacyLocalKey: COMPANION_LOCAL_ACK_KEY,
  });
}

export async function readCompanionAck(
  eventId: string,
  gatewayOrigin?: string
): Promise<CompanionRelayAck | null> {
  const store = createClientForOrigin(gatewayOrigin);
  const ack = await store.get<CompanionRelayAck>(COMPANION_ACK_KEY, {
    legacyLocalKey: COMPANION_LOCAL_ACK_KEY,
  });
  return ack && ack.eventId === eventId ? ack : null;
}

export async function publishCompanionCatalogSnapshot(
  snapshot: CompanionCatalogSnapshot,
  store: DecaidStoreClient = decaidStore
): Promise<{ ok: boolean; synced: boolean }> {
  return store.set(COMPANION_CATALOG_KEY, snapshot, {
    legacyLocalKey: COMPANION_LOCAL_CATALOG_KEY,
    skipLargeLocalMirror: true,
  });
}

export async function readCompanionCatalogSnapshot(
  gatewayOrigin?: string
): Promise<CompanionCatalogSnapshot | null> {
  const store = createClientForOrigin(gatewayOrigin);
  return store.get<CompanionCatalogSnapshot>(COMPANION_CATALOG_KEY, {
    legacyLocalKey: COMPANION_LOCAL_CATALOG_KEY,
  });
}

export async function publishCompanionLiveSnapshot(
  snapshot: CompanionLiveSnapshot,
  store: DecaidStoreClient = decaidStore
): Promise<{ ok: boolean; synced: boolean }> {
  return store.set(COMPANION_LIVE_KEY, snapshot, {
    legacyLocalKey: COMPANION_LOCAL_LIVE_KEY,
  });
}

export async function readCompanionLiveSnapshot(
  gatewayOrigin?: string
): Promise<CompanionLiveSnapshot | null> {
  const store = createClientForOrigin(gatewayOrigin);
  return store.get<CompanionLiveSnapshot>(COMPANION_LIVE_KEY, {
    legacyLocalKey: COMPANION_LOCAL_LIVE_KEY,
  });
}

export async function publishCompanionTransferPackage(
  pkg: CompanionTransferPackage,
  gatewayOrigin?: string
): Promise<{ id: string; ok: boolean; synced: boolean }> {
  const shortId = (pkg.id || generateUUID().replace(/-/g, "").slice(0, 12)).slice(0, 32);
  const normalized: CompanionTransferPackage = { ...pkg, id: shortId };
  const store = createClientForOrigin(gatewayOrigin);
  const res = await store.set(`${COMPANION_TRANSFER_PREFIX}${shortId}`, normalized, {
    legacyLocalKey: `${COMPANION_LOCAL_TRANSFER_PREFIX}${shortId}`,
    skipLargeLocalMirror: true,
  });
  return { id: shortId, ...res };
}

export async function readCompanionTransferPackage(
  transferId: string,
  gatewayOrigin?: string
): Promise<CompanionTransferPackage | null> {
  const shortId = String(transferId || "").trim().slice(0, 32);
  if (!shortId) return null;
  const store = createClientForOrigin(gatewayOrigin);
  return store.get<CompanionTransferPackage>(`${COMPANION_TRANSFER_PREFIX}${shortId}`, {
    legacyLocalKey: `${COMPANION_LOCAL_TRANSFER_PREFIX}${shortId}`,
  });
}

/**
 * Center-crops an image File/Blob into a compact square WebP/JPEG data URL
 * suitable for storing inside BeanBatch.extras.bagImageDataUrl.
 */
export async function renderSquareBagAvatar(
  file: Blob,
  sizePx = 224,
  quality = 0.78
): Promise<string> {
  if (typeof window === "undefined") {
    throw new Error("Image cropping requires a browser environment.");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode selected photo."));
      el.src = objectUrl;
    });
    const side = Math.max(1, Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - side) / 2));
    const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - side) / 2));
    const canvas = document.createElement("canvas");
    canvas.width = sizePx;
    canvas.height = sizePx;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");
    ctx.drawImage(img, sx, sy, side, side, 0, 0, sizePx, sizePx);
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Scales an image File/Blob down to `maxDimension` JPEG base64 (without data URL prefix)
 * for LAN transmission to the tablet Gemini Vision bag label scanner.
 */
export async function compressImageToJpegBase64(
  file: Blob,
  maxDimension = 1024,
  quality = 0.8
): Promise<string> {
  if (typeof window === "undefined") {
    throw new Error("Image compression requires a browser environment.");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image."));
      el.src = objectUrl;
    });
    const w = img.naturalWidth || img.width || 1;
    const h = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxDimension / Math.max(w, h));
    const outW = Math.max(1, Math.round(w * scale));
    const outH = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");
    ctx.drawImage(img, 0, 0, outW, outH);
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    return dataUrl.replace(/^data:image\/jpeg;base64,/, "");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const LINK_CODE_ALPHABET = "0123456789";

export function normalizeDeviceLinkCode(raw: string): string {
  return String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
}

export function generateDeviceLinkCode(length = 6): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let code = "";
  for (let i = 0; i < length; i++) {
    code += LINK_CODE_ALPHABET[bytes[i] % LINK_CODE_ALPHABET.length];
  }
  return code;
}

export async function createDeviceLinkCode(
  input: Omit<CompanionLinkCodeRecord, "code" | "createdAt" | "expiresAt" | "used">,
  options?: { ttlMs?: number; gatewayOrigin?: string }
): Promise<CompanionLinkCodeRecord> {
  const now = Date.now();
  const code = generateDeviceLinkCode(6);
  const record: CompanionLinkCodeRecord = {
    ...input,
    code,
    createdAt: now,
    expiresAt: now + (options?.ttlMs ?? COMPANION_LINK_TTL_MS),
    used: false,
  };
  const key = `${COMPANION_LINK_PREFIX}${code}`;
  const localKey = `${COMPANION_LOCAL_LINK_PREFIX}${code}`;
  const client = createClientForOrigin(options?.gatewayOrigin);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(localKey, JSON.stringify(record));
    }
  } catch {}
  try {
    await client.set(key, record);
  } catch {}
  return record;
}

export async function redeemDeviceLinkCode(
  rawCode: string,
  deviceId: string,
  options?: { gatewayOrigin?: string; nowMs?: number }
): Promise<
  | { ok: true; identity: CompanionIdentityRecord }
  | { ok: false; error: string }
> {
  const code = normalizeDeviceLinkCode(rawCode);
  if (code.length !== 6) {
    return { ok: false, error: "Enter the 6-character code generated on the tablet." };
  }
  const now = options?.nowMs ?? Date.now();
  const key = `${COMPANION_LINK_PREFIX}${code}`;
  const localKey = `${COMPANION_LOCAL_LINK_PREFIX}${code}`;
  const client = createClientForOrigin(options?.gatewayOrigin);

  let record: CompanionLinkCodeRecord | null = null;
  try {
    const remote = await client.get<CompanionLinkCodeRecord>(key, {
      nullOnNotFound: true,
    });
    if (remote && typeof remote === "object" && remote.code === code) {
      record = remote;
    }
  } catch {}
  if (!record) {
    try {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem(localKey) : null;
      if (raw) {
        const parsed = JSON.parse(raw) as CompanionLinkCodeRecord;
        if (parsed && parsed.code === code) record = parsed;
      }
    } catch {}
  }

  if (!record) {
    return { ok: false, error: "Invalid or already used link code. Generate a fresh code on the tablet." };
  }
  if (record.used) {
    return { ok: false, error: "This link code has already been used. Generate a new code on the tablet." };
  }
  if (now > record.expiresAt) {
    try {
      await client.remove(key);
    } catch {}
    try {
      if (typeof localStorage !== "undefined") localStorage.removeItem(localKey);
    } catch {}
    return { ok: false, error: "This link code expired. Generate a new code on the tablet." };
  }

  // Consume code immediately (single-use)
  try {
    await client.remove(key);
  } catch {}
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(localKey);
  } catch {}

  const identity: CompanionIdentityRecord = {
    deviceId,
    role: record.role,
    entityId: record.entityId,
    ...(record.baristaId ? { baristaId: record.baristaId } : {}),
    ...(record.customerId ? { customerId: record.customerId } : {}),
    ...(record.personId ? { personId: record.personId } : {}),
    name: record.name,
    qrToken: record.qrToken,
    updatedAt: now,
  };
  saveCompanionIdentity(identity);
  return { ok: true, identity };
}
