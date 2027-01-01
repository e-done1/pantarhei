/**
 * Madball MD1 Single Doser — Decaid Plugin Client, Simulator & Dose Session Tracker
 *
 * Communicates with the `madball-md1.reaplugin` Decaid BLE sensor plugin through
 * Decaid's standard REST and WebSocket v1 endpoints.
 */

import { createTimeoutSignal } from "../utils/timeoutSignal.ts";
import { scheduleSettingsBundleSync } from "./settingsPersistence.ts";

export const MADBALL_PLUGIN_ID = "madball-md1.reaplugin";
export const MADBALL_DRIVER_ID = "madball-md1";
export const MADBALL_ENABLED_STORAGE_KEY = "pantarhei_madball_enabled_v1";
export const MADBALL_PREFS_STORAGE_KEY = "pantarhei_madball_prefs_v1";

export interface MadballPrefs {
  autoCupDefaultOn: boolean;
  autoConnectOnLaunch: boolean;
  autoReconnect: boolean;
  preferredDeviceId: string | null;
  preferredDeviceName: string | null;
  reconnectIntervalSec: number;
  maxReconnectAttempts: number;
}

export const DEFAULT_MADBALL_PREFS: MadballPrefs = {
  autoCupDefaultOn: true,
  autoConnectOnLaunch: true,
  autoReconnect: true,
  preferredDeviceId: null,
  preferredDeviceName: null,
  reconnectIntervalSec: 5,
  maxReconnectAttempts: 12,
};

function normalizeMadballPrefs(raw: unknown): MadballPrefs {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const intervalRaw = Number(obj.reconnectIntervalSec);
  const maxRaw = Number(obj.maxReconnectAttempts);
  return {
    autoCupDefaultOn: typeof obj.autoCupDefaultOn === "boolean" ? obj.autoCupDefaultOn : DEFAULT_MADBALL_PREFS.autoCupDefaultOn,
    autoConnectOnLaunch: typeof obj.autoConnectOnLaunch === "boolean" ? obj.autoConnectOnLaunch : DEFAULT_MADBALL_PREFS.autoConnectOnLaunch,
    autoReconnect: typeof obj.autoReconnect === "boolean" ? obj.autoReconnect : DEFAULT_MADBALL_PREFS.autoReconnect,
    preferredDeviceId:
      typeof obj.preferredDeviceId === "string" && obj.preferredDeviceId.trim()
        ? obj.preferredDeviceId.trim()
        : null,
    preferredDeviceName:
      typeof obj.preferredDeviceName === "string" && obj.preferredDeviceName.trim()
        ? obj.preferredDeviceName.trim()
        : null,
    reconnectIntervalSec: Number.isFinite(intervalRaw)
      ? Math.max(3, Math.min(60, Math.round(intervalRaw)))
      : DEFAULT_MADBALL_PREFS.reconnectIntervalSec,
    maxReconnectAttempts: Number.isFinite(maxRaw)
      ? Math.max(1, Math.min(50, Math.round(maxRaw)))
      : DEFAULT_MADBALL_PREFS.maxReconnectAttempts,
  };
}

export function loadMadballPrefs(): MadballPrefs {
  try {
    if (typeof localStorage === "undefined") return { ...DEFAULT_MADBALL_PREFS };
    const raw = localStorage.getItem(MADBALL_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MADBALL_PREFS };
    return normalizeMadballPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_MADBALL_PREFS };
  }
}

export function saveMadballPrefs(patch: Partial<MadballPrefs>): MadballPrefs {
  const merged = normalizeMadballPrefs({ ...loadMadballPrefs(), ...patch });
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(MADBALL_PREFS_STORAGE_KEY, JSON.stringify(merged));
      scheduleSettingsBundleSync();
    }
  } catch {}
  return merged;
}

export function rememberMadballDevice(id: string, name?: string): MadballPrefs {
  const trimmedId = id.trim();
  const trimmedName = typeof name === "string" && name.trim() ? name.trim() : null;
  if (!trimmedId) return loadMadballPrefs();
  return saveMadballPrefs({
    preferredDeviceId: trimmedId,
    ...(trimmedName ? { preferredDeviceName: trimmedName } : {}),
  });
}

export function isMadballTransportDisconnectError(message?: string | null): boolean {
  if (!message) return false;
  return /not connected|disconnected|gatt|status\s*(?:8|19|22|133)|closed|device not found|peripheral/i.test(
    String(message)
  );
}

export function loadMadballEnabledPref(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(MADBALL_ENABLED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

/** Persists whether Madball MD1 UI controls are enabled and schedules KV bundle sync. */
export function saveMadballEnabledPref(enabled: boolean): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(MADBALL_ENABLED_STORAGE_KEY, enabled ? "true" : "false");
      scheduleSettingsBundleSync();
    }
  } catch {}
}

export function isMadballAvailable(opts: {
  enabledPref: boolean;
  pluginInstalled: boolean;
  deviceCount?: number;
}): boolean {
  return Boolean(opts.enabledPref || opts.pluginInstalled || (opts.deviceCount ?? 0) > 0);
}
export const MADBALL_REPO = "e-done1/pantarhei";
export const MADBALL_PLUGIN_BRANCH = "madball-md1-plugin";

export type MadballTaskState = "stopped" | "running" | "paused";

export interface MadballSnapshot {
  weight: number;
  taskState: MadballTaskState;
  cupPresent: boolean;
  clearing: boolean;
  autoMode: boolean;
  targetMode: number;
  targetWeight1: number;
  targetWeight2: number;
  brightness: number;
  buzzer: boolean;
  manualOffset: number;
  servoReverse: boolean;
  calibrationWeight: number;
  slowDownWeight: number;
  errorDirection: number;
  fnKeyFunction: number;
  autoOffSeconds: number;
  deviceName: string;
  hardwareVersion: string;
  firmwareVersion: string;
  uid: string;
}

export interface MadballConfigUpdate {
  brightness?: number;
  targetMode?: number;
  targetWeight1?: number;
  targetWeight2?: number;
  buzzer?: boolean;
  autoMode?: boolean;
  manualOffset?: number;
  servoReverse?: boolean;
  calibrationWeight?: number;
  slowDownWeight?: number;
  errorDirection?: number;
  fnKeyFunction?: number;
  autoOffSeconds?: number;
  deviceName?: string;
}

export type MadballCommandId =
  | "start"
  | "stop"
  | "pause"
  | "resume"
  | "tare"
  | "clear"
  | "setConfig"
  | "autoCalibrate"
  | "refreshConfig";

export interface MadballPluginInstallStatus {
  installed: boolean;
  loaded: boolean;
  version?: string;
  error?: string;
}

export interface MadballDeviceSummary {
  id: string;
  name: string;
  state: "connected" | "connecting" | "disconnected" | "disconnecting" | "discovered";
  available: boolean;
  isSensorReady: boolean;
  snapshot?: MadballSnapshot;
}

export type MadballDosingMode = "single" | "count" | "full_bag";
export type MadballSessionAutoAction =
  | "single_complete"
  | "batch_count_reached"
  | "bag_remnant_reached"
  | null;

export interface SingleDoseRecord {
  id: string;
  index: number;
  weightGrams: number;
  targetGrams: number;
  kind: "normal" | "remnant";
  timestamp: number;
  source: "auto" | "manual";
}

export interface SingleDoseSessionState {
  targetDoseGrams: number;
  dosingMode: MadballDosingMode;
  targetTubeCount: number | null;
  isCompleted: boolean;
  records: SingleDoseRecord[];
  lastTaskState: MadballTaskState;
  lastCupPresent: boolean;
  peakWeightDuringRun: number;
  sawRunStart: boolean;
  stopCommandPending: boolean;
  awaitingCupRemoval: boolean;
  nextSeq: number;
}

export interface SingleDoseSessionSummary {
  completedCount: number;
  normalCount: number;
  remnantCount: number;
  totalWeighedGrams: number;
  averageDoseGrams: number;
  lastDeliveredGrams: number | null;
  remainingTubes: number | null;
  isTargetReached: boolean;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function cleanBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "");
}

function toWsBaseUrl(baseUrl: string): string {
  const clean = cleanBaseUrl(baseUrl);
  if (clean.startsWith("https://")) return "wss://" + clean.slice("https://".length);
  if (clean.startsWith("http://")) return "ws://" + clean.slice("http://".length);
  return clean;
}

export function createDefaultMadballSnapshot(deviceName = "Madball MD1"): MadballSnapshot {
  return {
    weight: 0.0,
    taskState: "stopped",
    cupPresent: false,
    clearing: false,
    autoMode: true,
    targetMode: 1,
    targetWeight1: 18.0,
    targetWeight2: 20.0,
    brightness: 80,
    buzzer: true,
    manualOffset: 0.0,
    servoReverse: true,
    calibrationWeight: 20.0,
    slowDownWeight: 1.5,
    errorDirection: 0,
    fnKeyFunction: 1,
    autoOffSeconds: 180,
    deviceName,
    hardwareVersion: "",
    firmwareVersion: "",
    uid: "",
  };
}

export function parseMadballSnapshot(raw: unknown): MadballSnapshot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const weight = Number(obj.weight);
  if (!Number.isFinite(weight)) return null;

  const taskRaw = String(obj.taskState ?? "stopped").toLowerCase();
  const taskState: MadballTaskState =
    taskRaw === "running" || taskRaw === "paused" ? taskRaw : "stopped";

  return {
    weight: round1(weight),
    taskState,
    cupPresent: Boolean(obj.cupPresent),
    clearing: Boolean(obj.clearing),
    autoMode: Boolean(obj.autoMode),
    targetMode: Number(obj.targetMode) === 2 ? 2 : 1,
    targetWeight1: Number.isFinite(Number(obj.targetWeight1)) ? round1(Number(obj.targetWeight1)) : 18.0,
    targetWeight2: Number.isFinite(Number(obj.targetWeight2)) ? round1(Number(obj.targetWeight2)) : 20.0,
    brightness: Number.isFinite(Number(obj.brightness)) ? Math.trunc(Number(obj.brightness)) : 80,
    buzzer: obj.buzzer === undefined ? true : Boolean(obj.buzzer),
    manualOffset: Number.isFinite(Number(obj.manualOffset)) ? Math.round(Number(obj.manualOffset) * 100) / 100 : 0.0,
    servoReverse: Boolean(obj.servoReverse),
    calibrationWeight: Number.isFinite(Number(obj.calibrationWeight)) ? round1(Number(obj.calibrationWeight)) : 100.0,
    slowDownWeight: Number.isFinite(Number(obj.slowDownWeight)) ? round1(Number(obj.slowDownWeight)) : 1.5,
    errorDirection: Number.isFinite(Number(obj.errorDirection)) ? Math.trunc(Number(obj.errorDirection)) : 0,
    fnKeyFunction: Number.isFinite(Number(obj.fnKeyFunction)) ? Math.trunc(Number(obj.fnKeyFunction)) : 0,
    autoOffSeconds: Number.isFinite(Number(obj.autoOffSeconds)) ? Math.trunc(Number(obj.autoOffSeconds)) : 120,
    deviceName: typeof obj.deviceName === "string" && obj.deviceName.trim() ? obj.deviceName : "Madball MD1",
    hardwareVersion: typeof obj.hardwareVersion === "string" ? obj.hardwareVersion : "",
    firmwareVersion: typeof obj.firmwareVersion === "string" ? obj.firmwareVersion : "",
    uid: typeof obj.uid === "string" ? obj.uid : "",
  };
}

export function isMadballDeviceRecord(device: { id?: string; name?: string; vendor?: string }): boolean {
  const id = String(device.id ?? "");
  if (id.startsWith(`plugin:${MADBALL_PLUGIN_ID}:`)) return true;
  const vendor = String(device.vendor ?? "").toLowerCase();
  return vendor === "madball";
}

export async function checkMadballPluginStatus(
  baseUrl: string,
  timeoutMs = 3000
): Promise<MadballPluginInstallStatus> {
  const url = `${cleanBaseUrl(baseUrl)}/api/v1/plugins`;
  try {
    const res = await fetch(url, { signal: createTimeoutSignal(timeoutMs) });
    if (!res.ok) {
      return { installed: false, loaded: false, error: `HTTP ${res.status}` };
    }
    const list = await res.json();
    if (!Array.isArray(list)) {
      return { installed: false, loaded: false, error: "Invalid plugins response" };
    }
    const found = list.find((item: any) => item && item.id === MADBALL_PLUGIN_ID);
    if (!found) {
      return { installed: false, loaded: false };
    }
    return {
      installed: true,
      loaded: Boolean(found.loaded),
      version: typeof found.version === "string" ? found.version : undefined,
    };
  } catch (err) {
    return {
      installed: false,
      loaded: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function installMadballPluginFromGitHub(
  baseUrl: string,
  opts: {
    mode?: "release" | "branch";
    repo?: string;
    branch?: string;
    assetName?: string;
  } = {},
  timeoutMs = 25000
): Promise<{ ok: boolean; version?: string; error?: string }> {
  const mode = opts.mode ?? "branch";
  const repo = opts.repo ?? MADBALL_REPO;
  const endpoint =
    mode === "branch"
      ? `${cleanBaseUrl(baseUrl)}/api/v1/plugins/install/github-branch`
      : `${cleanBaseUrl(baseUrl)}/api/v1/plugins/install/github-release`;

  const body =
    mode === "branch"
      ? { repo, branch: opts.branch ?? MADBALL_PLUGIN_BRANCH }
      : { repo, assetName: opts.assetName ?? "madball-md1.reaplugin.zip" };

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: createTimeoutSignal(timeoutMs),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: String((data as any)?.error || `HTTP ${res.status}`) };
    }
    return {
      ok: true,
      version: typeof (data as any)?.version === "string" ? (data as any).version : undefined,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function listMadballDevices(
  baseUrl: string,
  timeoutMs = 3000
): Promise<MadballDeviceSummary[]> {
  const clean = cleanBaseUrl(baseUrl);
  const byId = new Map<string, MadballDeviceSummary>();

  const [devRes, sensorRes] = await Promise.allSettled([
    fetch(`${clean}/api/v1/devices`, { signal: createTimeoutSignal(timeoutMs) }),
    fetch(`${clean}/api/v1/sensors`, { signal: createTimeoutSignal(timeoutMs) }),
  ]);

  if (devRes.status === "fulfilled" && devRes.value.ok) {
    const devs = await devRes.value.json().catch(() => []);
    if (Array.isArray(devs)) {
      for (const d of devs) {
        if (!d || typeof d !== "object") continue;
        const id = String((d as any).id ?? "");
        const name = String((d as any).name ?? "Madball MD1");
        if (!isMadballDeviceRecord({ id, name })) continue;
        const rawState = String((d as any).state ?? "discovered").toLowerCase();
        const state: MadballDeviceSummary["state"] =
          rawState === "connected" ||
          rawState === "connecting" ||
          rawState === "disconnected" ||
          rawState === "disconnecting"
            ? rawState
            : "discovered";
        byId.set(id, {
          id,
          name,
          state,
          available: (d as any).available !== false,
          isSensorReady: false,
        });
      }
    }
  }

  if (sensorRes.status === "fulfilled" && sensorRes.value.ok) {
    const sensors = await sensorRes.value.json().catch(() => []);
    if (Array.isArray(sensors)) {
      for (const s of sensors) {
        if (!s || typeof s !== "object") continue;
        const id = String((s as any).id ?? "");
        const info = (s as any).info && typeof (s as any).info === "object" ? (s as any).info : {};
        const name = String(info.name ?? "Madball MD1");
        const vendor = String(info.vendor ?? "");
        if (!isMadballDeviceRecord({ id, name, vendor })) continue;
        const existing = byId.get(id);
        byId.set(id, {
          id,
          name: existing?.name || name,
          state: existing?.state === "connecting" ? "connecting" : "connected",
          available: true,
          isSensorReady: true,
          snapshot: existing?.snapshot,
        });
      }
    }
  }

  return Array.from(byId.values());
}

export async function scanForMadballDevices(baseUrl: string, timeoutMs = 6000): Promise<boolean> {
  try {
    const res = await fetch(`${cleanBaseUrl(baseUrl)}/api/v1/devices/scan?connect=false`, {
      signal: createTimeoutSignal(timeoutMs),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function scanAndWaitForMadballDevices(
  baseUrl: string,
  opts: {
    waitMs?: number;
    pollMs?: number;
    targetDeviceId?: string | null;
    scanTimeoutMs?: number;
  } = {}
): Promise<MadballDeviceSummary[]> {
  const waitMs = Math.max(0, opts.waitMs ?? 3500);
  const pollMs = Math.max(100, opts.pollMs ?? 650);
  const targetId = opts.targetDeviceId || null;

  await scanForMadballDevices(baseUrl, opts.scanTimeoutMs ?? 6000);
  const deadline = Date.now() + waitMs;
  let list = await listMadballDevices(baseUrl);
  const hasMatch = (items: MadballDeviceSummary[]) =>
    targetId ? items.some((d) => d.id === targetId) : items.length > 0;

  while (!hasMatch(list) && Date.now() < deadline) {
    const remaining = Math.max(0, deadline - Date.now());
    await new Promise((r) => setTimeout(r, Math.min(pollMs, remaining)));
    list = await listMadballDevices(baseUrl);
  }
  return list;
}

export async function reconnectMadballDevice(
  baseUrl: string,
  opts: {
    preferredDeviceId?: string | null;
    forceResetStale?: boolean;
    waitMs?: number;
    pollMs?: number;
  } = {}
): Promise<{ ok: boolean; device?: MadballDeviceSummary; devices: MadballDeviceSummary[]; error?: string }> {
  const preferredId = opts.preferredDeviceId || null;
  let devices = await listMadballDevices(baseUrl);
  const pickTarget = (items: MadballDeviceSummary[]) =>
    (preferredId ? items.find((d) => d.id === preferredId) : undefined) || items[0] || null;

  let target = pickTarget(devices);

  if (target && target.state === "connected" && target.isSensorReady && !opts.forceResetStale) {
    return { ok: true, device: target, devices };
  }

  if (target && (target.state === "connected" && (!target.isSensorReady || opts.forceResetStale))) {
    await disconnectMadballDevice(baseUrl, target.id);
    devices = await listMadballDevices(baseUrl);
    target = pickTarget(devices);
  }

  if (target && target.state !== "connected") {
    const directRes = await connectMadballDevice(baseUrl, target.id);
    if (directRes.ok) {
      devices = await listMadballDevices(baseUrl);
      const updated = pickTarget(devices);
      if (updated && updated.state === "connected") {
        return { ok: true, device: updated, devices };
      }
      return { ok: true, device: target, devices };
    }
  }

  // Fallback: run a single scan-and-wait pass (covers MD1's ~0.6s BLE advertising interval)
  devices = await scanAndWaitForMadballDevices(baseUrl, {
    targetDeviceId: preferredId,
    waitMs: opts.waitMs ?? 3500,
    pollMs: opts.pollMs ?? 650,
  });
  target = pickTarget(devices);
  if (!target) {
    return { ok: false, devices, error: "Madball MD1 not found during BLE scan" };
  }
  if (target.state === "connected" && target.isSensorReady && !opts.forceResetStale) {
    return { ok: true, device: target, devices };
  }
  const connRes = await connectMadballDevice(baseUrl, target.id);
  if (!connRes.ok) {
    return { ok: false, device: target, devices, error: connRes.error || "Connect failed" };
  }
  devices = await listMadballDevices(baseUrl);
  const connected = pickTarget(devices) || target;
  return { ok: true, device: connected, devices };
}

export async function connectMadballDevice(
  baseUrl: string,
  deviceId: string,
  timeoutMs = 15000
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${cleanBaseUrl(baseUrl)}/api/v1/devices/connect`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId }),
      signal: createTimeoutSignal(timeoutMs),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { ok: false, error: String((data as any)?.error || `HTTP ${res.status}`) };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function disconnectMadballDevice(
  baseUrl: string,
  deviceId: string,
  timeoutMs = 8000
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${cleanBaseUrl(baseUrl)}/api/v1/devices/disconnect`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId }),
      signal: createTimeoutSignal(timeoutMs),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { ok: false, error: String((data as any)?.error || `HTTP ${res.status}`) };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function executeMadballCommand(
  baseUrl: string,
  deviceId: string,
  commandId: MadballCommandId,
  params: Record<string, unknown> = {},
  timeoutMs = 10000
): Promise<{ ok: boolean; command?: string; snapshot?: MadballSnapshot; error?: string }> {
  const url = `${cleanBaseUrl(baseUrl)}/api/v1/sensors/${encodeURIComponent(deviceId)}/execute`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commandId, params }),
      signal: createTimeoutSignal(timeoutMs),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || (data as any)?.status === "error") {
      return {
        ok: false,
        error: String((data as any)?.message || (data as any)?.error || `HTTP ${res.status}`),
      };
    }
    const result = (data as any)?.result && typeof (data as any).result === "object"
      ? (data as any).result
      : {};
    const snapshot = parseMadballSnapshot(result.snapshot) ?? undefined;
    return {
      ok: true,
      command: typeof result.command === "string" ? result.command : undefined,
      snapshot,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function subscribeMadballSnapshot(
  baseUrl: string,
  deviceId: string,
  onSnapshot: (snapshot: MadballSnapshot) => void,
  onStateChange?: (state: "open" | "closed" | "error") => void
): () => void {
  let closed = false;
  let ws: WebSocket | null = null;
  const url = `${toWsBaseUrl(baseUrl)}/ws/v1/sensors/${encodeURIComponent(deviceId)}/snapshot`;

  try {
    ws = new WebSocket(url);
    ws.onopen = () => {
      if (!closed) onStateChange?.("open");
    };
    ws.onmessage = (event) => {
      if (closed) return;
      try {
        const parsed = JSON.parse(String(event.data));
        const snap = parseMadballSnapshot(parsed);
        if (snap) onSnapshot(snap);
      } catch {}
    };
    ws.onerror = () => {
      if (!closed) onStateChange?.("error");
    };
    ws.onclose = () => {
      if (!closed) onStateChange?.("closed");
    };
  } catch {
    onStateChange?.("error");
  }

  return () => {
    closed = true;
    if (ws) {
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      } catch {}
      ws = null;
    }
  };
}

/* ============================================================================
 * Pure Single-Dose Session Tracker
 * ============================================================================ */

function clampTubeCount(val: number | null | undefined, fallback = 10): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(500, n);
}

export function createSingleDoseSession(
  targetDoseGrams: number,
  options?: { dosingMode?: MadballDosingMode; targetTubeCount?: number | null }
): SingleDoseSessionState {
  const safeTarget = Number.isFinite(targetDoseGrams) && targetDoseGrams > 0 ? round1(targetDoseGrams) : 18.0;
  const dosingMode: MadballDosingMode = options?.dosingMode ?? "full_bag";
  const targetTubeCount: number | null =
    dosingMode === "single"
      ? 1
      : dosingMode === "count"
      ? clampTubeCount(options?.targetTubeCount, 10)
      : null;

  return {
    targetDoseGrams: safeTarget,
    dosingMode,
    targetTubeCount,
    isCompleted: false,
    records: [],
    lastTaskState: "stopped",
    lastCupPresent: false,
    peakWeightDuringRun: 0,
    sawRunStart: false,
    stopCommandPending: false,
    awaitingCupRemoval: false,
    nextSeq: 1,
  };
}

export function setSessionDosingMode(
  session: SingleDoseSessionState,
  dosingMode: MadballDosingMode,
  targetTubeCount?: number | null
): SingleDoseSessionState {
  const nextTargetCount: number | null =
    dosingMode === "single"
      ? 1
      : dosingMode === "count"
      ? clampTubeCount(targetTubeCount ?? session.targetTubeCount, 10)
      : null;
  const isCompleted = nextTargetCount !== null && session.records.length >= nextTargetCount;
  return {
    ...session,
    dosingMode,
    targetTubeCount: nextTargetCount,
    isCompleted,
  };
}

export function classifyDoseWeight(weightGrams: number, targetGrams: number): "normal" | "remnant" {
  const tolerance = Math.max(1.5, targetGrams * 0.15);
  if (weightGrams < targetGrams - tolerance) {
    return "remnant";
  }
  return "normal";
}

export function markSessionStopCommand(session: SingleDoseSessionState): SingleDoseSessionState {
  return {
    ...session,
    stopCommandPending: true,
  };
}

export function setSessionTargetDose(
  session: SingleDoseSessionState,
  targetDoseGrams: number
): SingleDoseSessionState {
  const safeTarget = Number.isFinite(targetDoseGrams) && targetDoseGrams > 0 ? round1(targetDoseGrams) : session.targetDoseGrams;
  return {
    ...session,
    targetDoseGrams: safeTarget,
  };
}

export function processMadballSnapshotForSession(
  session: SingleDoseSessionState,
  snapshot: MadballSnapshot,
  nowMs = Date.now()
): {
  session: SingleDoseSessionState;
  loggedRecord: SingleDoseRecord | null;
  autoAction: MadballSessionAutoAction;
} {
  let next: SingleDoseSessionState = session;
  let loggedRecord: SingleDoseRecord | null = null;
  let autoAction: MadballSessionAutoAction = null;

  // Release anti-double-count latch when cup is removed
  if (!snapshot.cupPresent && next.awaitingCupRemoval) {
    next = { ...next, awaitingCupRemoval: false };
  }

  // Track dosing start
  if (snapshot.taskState === "running" && !snapshot.clearing) {
    if (next.lastTaskState !== "running") {
      next = {
        ...next,
        sawRunStart: true,
        stopCommandPending: false,
        awaitingCupRemoval: false,
        peakWeightDuringRun:
          next.lastTaskState === "paused"
            ? Math.max(next.peakWeightDuringRun, snapshot.weight)
            : Math.max(0, snapshot.weight),
      };
    } else if (snapshot.weight > next.peakWeightDuringRun) {
      next = { ...next, peakWeightDuringRun: snapshot.weight };
    }
  } else if (snapshot.taskState === "paused" && !snapshot.clearing) {
    if (snapshot.weight > next.peakWeightDuringRun) {
      next = { ...next, peakWeightDuringRun: snapshot.weight };
    }
  }

  // Detect automatic completion on running/paused -> stopped transition
  const finishedTask =
    (next.lastTaskState === "running" || (next.lastTaskState === "paused" && next.sawRunStart)) &&
    snapshot.taskState === "stopped";

  if (finishedTask) {
    const delivered = round1(Math.max(snapshot.weight, next.peakWeightDuringRun));
    const shouldLog =
      next.sawRunStart &&
      !next.stopCommandPending &&
      !snapshot.clearing &&
      !next.awaitingCupRemoval &&
      !(next.dosingMode === "count" && next.isCompleted) &&
      delivered >= 1.0;

    if (shouldLog) {
      const record: SingleDoseRecord = {
        id: `dose-${nowMs}-${next.nextSeq}`,
        index: next.records.length + 1,
        weightGrams: delivered,
        targetGrams: next.targetDoseGrams,
        kind: classifyDoseWeight(delivered, next.targetDoseGrams),
        timestamp: nowMs,
        source: "auto",
      };
      loggedRecord = record;
      const nextRecords = [...next.records, record];
      let isCompleted = next.isCompleted;
      if (next.dosingMode === "single" && nextRecords.length >= 1) {
        isCompleted = true;
        autoAction = "single_complete";
      } else if (
        next.dosingMode === "count" &&
        next.targetTubeCount !== null &&
        nextRecords.length >= next.targetTubeCount
      ) {
        isCompleted = true;
        autoAction = "batch_count_reached";
      } else if (next.dosingMode === "full_bag" && record.kind === "remnant") {
        autoAction = "bag_remnant_reached";
      }
      next = {
        ...next,
        records: nextRecords,
        isCompleted,
        nextSeq: next.nextSeq + 1,
        awaitingCupRemoval: snapshot.cupPresent,
      };
    }

    next = {
      ...next,
      sawRunStart: false,
      stopCommandPending: false,
      peakWeightDuringRun: 0,
    };
  }

  // If hopper clearing started, ensure we don't treat it as a finished dose
  if (snapshot.clearing && (next.sawRunStart || next.peakWeightDuringRun > 0)) {
    next = {
      ...next,
      sawRunStart: false,
      peakWeightDuringRun: 0,
    };
  }

  next = {
    ...next,
    lastTaskState: snapshot.taskState,
    lastCupPresent: snapshot.cupPresent,
  };

  return { session: next, loggedRecord, autoAction };
}

export function recordManualSingleDose(
  session: SingleDoseSessionState,
  weightGrams: number,
  nowMs = Date.now()
): SingleDoseSessionState {
  const safeWeight = round1(weightGrams);
  if (!Number.isFinite(safeWeight) || safeWeight < 0.5) return session;
  const record: SingleDoseRecord = {
    id: `dose-${nowMs}-${session.nextSeq}`,
    index: session.records.length + 1,
    weightGrams: safeWeight,
    targetGrams: session.targetDoseGrams,
    kind: classifyDoseWeight(safeWeight, session.targetDoseGrams),
    timestamp: nowMs,
    source: "manual",
  };
  const nextRecords = [...session.records, record];
  return {
    ...session,
    records: nextRecords,
    isCompleted: session.targetTubeCount !== null && nextRecords.length >= session.targetTubeCount,
    nextSeq: session.nextSeq + 1,
  };
}

export function undoLastSingleDose(session: SingleDoseSessionState): SingleDoseSessionState {
  if (session.records.length === 0) return session;
  const nextRecords = session.records.slice(0, -1);
  return {
    ...session,
    records: nextRecords,
    isCompleted: session.targetTubeCount !== null && nextRecords.length >= session.targetTubeCount,
  };
}

export function removeSingleDoseRecord(
  session: SingleDoseSessionState,
  recordId: string
): SingleDoseSessionState {
  const filtered = session.records
    .filter((r) => r.id !== recordId)
    .map((r, idx) => ({ ...r, index: idx + 1 }));
  return {
    ...session,
    records: filtered,
    isCompleted: session.targetTubeCount !== null && filtered.length >= session.targetTubeCount,
  };
}

export function summarizeSingleDoseSession(session: SingleDoseSessionState): SingleDoseSessionSummary {
  const completedCount = session.records.length;
  const remainingTubes =
    session.targetTubeCount !== null
      ? Math.max(0, session.targetTubeCount - completedCount)
      : null;
  const isTargetReached =
    session.targetTubeCount !== null && completedCount >= session.targetTubeCount;

  if (completedCount === 0) {
    return {
      completedCount: 0,
      normalCount: 0,
      remnantCount: 0,
      totalWeighedGrams: 0,
      averageDoseGrams: 0,
      lastDeliveredGrams: null,
      remainingTubes,
      isTargetReached,
    };
  }
  const totalWeighedGrams = round1(
    session.records.reduce((sum, r) => sum + r.weightGrams, 0)
  );
  const remnantCount = session.records.filter((r) => r.kind === "remnant").length;
  return {
    completedCount,
    normalCount: completedCount - remnantCount,
    remnantCount,
    totalWeighedGrams,
    averageDoseGrams: round1(totalWeighedGrams / completedCount),
    lastDeliveredGrams: session.records[completedCount - 1].weightGrams,
    remainingTubes,
    isTargetReached,
  };
}

/* ============================================================================
 * Built-in Offline Demo Simulator (matches real MD1 state transitions)
 * ============================================================================ */

export class MadballSimulator {
  private snapshot: MadballSnapshot = {
    ...createDefaultMadballSnapshot("Madball MD1 (Demo)"),
    cupPresent: true,
    hardwareVersion: "SIM-1.0",
    firmwareVersion: "SIM-2.1",
    uid: "SIM-MD1-0001",
  };
  private targetWeight = 18.0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private clearTimer: ReturnType<typeof setTimeout> | null = null;
  private autoCupTimer: ReturnType<typeof setTimeout> | null = null;
  private onUpdate: (snapshot: MadballSnapshot) => void;

  constructor(onUpdate: (snapshot: MadballSnapshot) => void) {
    this.onUpdate = onUpdate;
  }

  public getSnapshot(): MadballSnapshot {
    return { ...this.snapshot };
  }

  private emit(): void {
    this.onUpdate({ ...this.snapshot });
  }

  private stopTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public start(weight?: number): void {
    this.stopTimer();
    const desired =
      typeof weight === "number" && Number.isFinite(weight) && weight > 0
        ? round1(weight)
        : this.snapshot.targetMode === 2
        ? this.snapshot.targetWeight2
        : this.snapshot.targetWeight1;
    this.targetWeight = desired;
    this.snapshot = {
      ...this.snapshot,
      weight: 0.0,
      taskState: "running",
      clearing: false,
      cupPresent: true,
    };
    this.emit();

    this.timer = setInterval(() => {
      if (this.snapshot.taskState !== "running") return;
      const remaining = this.targetWeight - this.snapshot.weight;
      if (remaining <= 0.05) {
        this.snapshot = {
          ...this.snapshot,
          weight: round1(this.targetWeight),
          taskState: "stopped",
        };
        this.stopTimer();
        this.emit();
        return;
      }
      const step = remaining <= this.snapshot.slowDownWeight ? 0.1 : Math.min(0.6, remaining * 0.25);
      this.snapshot = {
        ...this.snapshot,
        weight: round1(Math.min(this.targetWeight, this.snapshot.weight + step)),
      };
      this.emit();
    }, 50);
  }

  public pause(): void {
    if (this.snapshot.taskState !== "running") return;
    this.stopTimer();
    this.snapshot = { ...this.snapshot, taskState: "paused" };
    this.emit();
  }

  public resume(): void {
    if (this.snapshot.taskState !== "paused") return;
    this.snapshot = { ...this.snapshot, taskState: "running" };
    this.emit();
    const resumeTarget = this.targetWeight;
    const currentWeight = this.snapshot.weight;
    this.stopTimer();
    this.snapshot = { ...this.snapshot, weight: currentWeight };
    this.timer = setInterval(() => {
      if (this.snapshot.taskState !== "running") return;
      const remaining = resumeTarget - this.snapshot.weight;
      if (remaining <= 0.05) {
        this.snapshot = { ...this.snapshot, weight: round1(resumeTarget), taskState: "stopped" };
        this.stopTimer();
        this.emit();
        return;
      }
      const step = remaining <= this.snapshot.slowDownWeight ? 0.1 : Math.min(0.6, remaining * 0.25);
      this.snapshot = {
        ...this.snapshot,
        weight: round1(Math.min(resumeTarget, this.snapshot.weight + step)),
      };
      this.emit();
    }, 50);
  }

  public stop(): void {
    this.stopTimer();
    this.snapshot = { ...this.snapshot, taskState: "stopped", clearing: false };
    this.emit();
  }

  public tare(): void {
    this.snapshot = { ...this.snapshot, weight: 0.0 };
    this.emit();
  }

  public clear(): void {
    this.stopTimer();
    if (this.clearTimer) {
      clearTimeout(this.clearTimer);
      this.clearTimer = null;
    }
    this.snapshot = { ...this.snapshot, clearing: true, taskState: "running" };
    this.emit();
    this.clearTimer = setTimeout(() => {
      this.clearTimer = null;
      this.snapshot = { ...this.snapshot, clearing: false, taskState: "stopped" };
      this.emit();
    }, 1200);
  }

  public toggleCup(): void {
    const nextPresent = !this.snapshot.cupPresent;
    this.snapshot = {
      ...this.snapshot,
      cupPresent: nextPresent,
      weight: nextPresent ? 0.0 : this.snapshot.weight,
    };
    this.emit();
    if (this.autoCupTimer) {
      clearTimeout(this.autoCupTimer);
      this.autoCupTimer = null;
    }
    if (nextPresent && this.snapshot.autoMode && this.snapshot.taskState === "stopped") {
      this.autoCupTimer = setTimeout(() => {
        this.autoCupTimer = null;
        if (this.snapshot.cupPresent && this.snapshot.autoMode && this.snapshot.taskState === "stopped") {
          this.start();
        }
      }, 250);
    }
  }

  public updateConfig(patch: MadballConfigUpdate): void {
    this.snapshot = {
      ...this.snapshot,
      ...(patch.brightness !== undefined ? { brightness: patch.brightness } : {}),
      ...(patch.targetMode !== undefined ? { targetMode: patch.targetMode } : {}),
      ...(patch.targetWeight1 !== undefined ? { targetWeight1: round1(patch.targetWeight1) } : {}),
      ...(patch.targetWeight2 !== undefined ? { targetWeight2: round1(patch.targetWeight2) } : {}),
      ...(patch.buzzer !== undefined ? { buzzer: patch.buzzer } : {}),
      ...(patch.autoMode !== undefined ? { autoMode: patch.autoMode } : {}),
      ...(patch.manualOffset !== undefined ? { manualOffset: patch.manualOffset } : {}),
      ...(patch.servoReverse !== undefined ? { servoReverse: patch.servoReverse } : {}),
      ...(patch.calibrationWeight !== undefined ? { calibrationWeight: round1(patch.calibrationWeight) } : {}),
      ...(patch.slowDownWeight !== undefined ? { slowDownWeight: round1(patch.slowDownWeight) } : {}),
      ...(patch.errorDirection !== undefined ? { errorDirection: patch.errorDirection } : {}),
      ...(patch.fnKeyFunction !== undefined ? { fnKeyFunction: patch.fnKeyFunction } : {}),
      ...(patch.autoOffSeconds !== undefined ? { autoOffSeconds: patch.autoOffSeconds } : {}),
      ...(patch.deviceName !== undefined ? { deviceName: patch.deviceName } : {}),
    };
    this.emit();
  }

  public dispose(): void {
    this.stopTimer();
    if (this.clearTimer) {
      clearTimeout(this.clearTimer);
      this.clearTimer = null;
    }
    if (this.autoCupTimer) {
      clearTimeout(this.autoCupTimer);
      this.autoCupTimer = null;
    }
  }
}
