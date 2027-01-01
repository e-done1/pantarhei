/**
 * PantaRhei Declarative Plugin Surfaces Client (Streamline.js v1 Spec)
 *
 * Safely renders fixed UI hints/buttons declared by loaded Decaid plugins via
 * `GET /api/v1/plugins/{id}/skin` with optional WebSocket invalidation
 * (`ws/v1/plugins/{id}/{endpoint}`). Zero untrusted JavaScript is ever executed.
 */

import { createTimeoutSignal } from "../utils/timeoutSignal.ts";

export type PluginSurfaceKind = "header-button" | "tile-hint" | "tile-line";
export type PluginSurfaceTile = "grind" | "dose" | "yield" | "profile" | "bean";
export type PluginSurfaceActionType =
  | "open"
  | "set"
  | "step"
  | "stepsize"
  | "keepRatio"
  | "call";

export interface PluginSurfaceAction {
  type: PluginSurfaceActionType;
  view?: string;
  field?: string;
  value?: string | number | boolean;
  delta?: number;
  endpoint?: string;
  method?: "GET" | "POST" | "PUT";
}

export interface PluginSurfaceItem {
  pluginId: string;
  id: string;
  kind: PluginSurfaceKind;
  tile?: PluginSurfaceTile;
  label?: string;
  text: string;
  title?: string;
  image?: string;
  active?: boolean;
  action?: PluginSurfaceAction;
}

export interface ParsedPluginSkin {
  pluginId: string;
  version: 1;
  surfaces: PluginSurfaceItem[];
  liveEndpoint?: string;
}

const VALID_KINDS = new Set<PluginSurfaceKind>(["header-button", "tile-hint", "tile-line"]);
const VALID_TILES = new Set<PluginSurfaceTile>(["grind", "dose", "yield", "profile", "bean"]);
const VALID_ACTION_TYPES = new Set<PluginSurfaceActionType>([
  "open",
  "set",
  "step",
  "stepsize",
  "keepRatio",
  "call",
]);

function sanitizeText(raw: unknown, maxLen = 80): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, maxLen);
}

function sanitizeImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return undefined;
  // Block javascript:, vbscript:, data:text/html, and anything non-http(s)/safe-data-image
  if (/^(https?:\/\/|data:image\/(?:png|jpeg|jpg|webp|gif);base64,)/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function parseAction(raw: unknown): PluginSurfaceAction | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const type = String(obj.type || "") as PluginSurfaceActionType;
  if (!VALID_ACTION_TYPES.has(type)) return undefined;

  const action: PluginSurfaceAction = { type };
  if (typeof obj.view === "string" && /^[a-zA-Z0-9_-]{1,32}$/.test(obj.view)) {
    action.view = obj.view;
  }
  if (typeof obj.field === "string" && /^[a-zA-Z0-9_]{1,40}$/.test(obj.field)) {
    action.field = obj.field;
  }
  if (
    typeof obj.value === "string" ||
    typeof obj.value === "number" ||
    typeof obj.value === "boolean"
  ) {
    action.value =
      typeof obj.value === "string" ? sanitizeText(obj.value, 64) : obj.value;
  }
  if (typeof obj.delta === "number" && Number.isFinite(obj.delta) && Math.abs(obj.delta) <= 100) {
    action.delta = obj.delta;
  }
  if (typeof obj.endpoint === "string" && /^[a-zA-Z0-9_/-]{1,48}$/.test(obj.endpoint)) {
    action.endpoint = obj.endpoint;
  }
  if (obj.method === "GET" || obj.method === "POST" || obj.method === "PUT") {
    action.method = obj.method;
  }
  return action;
}

/**
 * Strictly validates an untrusted plugin `skin` HTTP response.
 * Drops invalid surface entries silently while keeping valid ones.
 */
export function parseSkinAnswer(pluginId: string, raw: unknown): ParsedPluginSkin | null {
  const safePluginId = sanitizeText(pluginId, 64);
  if (!safePluginId || !raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1 || !Array.isArray(obj.surfaces)) {
    return null;
  }

  const surfaces: PluginSurfaceItem[] = [];
  for (const entry of obj.surfaces.slice(0, 12)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    const id = sanitizeText(item.id, 48);
    const kind = String(item.kind || "") as PluginSurfaceKind;
    const text = sanitizeText(item.text, 64);
    if (!id || !VALID_KINDS.has(kind) || !text) continue;

    let tile: PluginSurfaceTile | undefined;
    if (kind === "tile-hint" || kind === "tile-line") {
      const candidateTile = String(item.tile || "") as PluginSurfaceTile;
      if (!VALID_TILES.has(candidateTile)) continue;
      tile = candidateTile;
    }

    const parsed: PluginSurfaceItem = {
      pluginId: safePluginId,
      id,
      kind,
      text,
      ...(tile ? { tile } : {}),
      ...(sanitizeText(item.label, 32) ? { label: sanitizeText(item.label, 32) } : {}),
      ...(sanitizeText(item.title, 120) ? { title: sanitizeText(item.title, 120) } : {}),
      ...(sanitizeImageUrl(item.image) ? { image: sanitizeImageUrl(item.image) } : {}),
      ...(item.active === true ? { active: true } : {}),
      ...(parseAction(item.action) ? { action: parseAction(item.action) } : {}),
    };
    surfaces.push(parsed);
  }

  let liveEndpoint: string | undefined;
  if (obj.live && typeof obj.live === "object" && !Array.isArray(obj.live)) {
    const ep = (obj.live as Record<string, unknown>).endpoint;
    if (typeof ep === "string" && /^[a-zA-Z0-9_-]{1,40}$/.test(ep)) {
      liveEndpoint = ep;
    }
  }

  return {
    pluginId: safePluginId,
    version: 1,
    surfaces,
    ...(liveEndpoint ? { liveEndpoint } : {}),
  };
}

export async function fetchPluginSkinSurfaces(
  baseUrl: string,
  pluginId: string,
  timeoutMs = 2000
): Promise<ParsedPluginSkin | null> {
  try {
    const res = await fetch(`${baseUrl}/api/v1/plugins/${encodeURIComponent(pluginId)}/skin`, {
      signal: createTimeoutSignal(timeoutMs),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return parseSkinAnswer(pluginId, data);
  } catch {
    return null;
  }
}

export type PluginSurfaceListener = (surfaces: PluginSurfaceItem[]) => void;

export class PluginSurfaceManager {
  private baseUrl = "";
  private active = false;
  private surfaces: PluginSurfaceItem[] = [];
  private listeners = new Set<PluginSurfaceListener>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private sockets = new Map<string, WebSocket>();
  private refreshTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private lastRefreshMs = 0;
  private visibilityHandler: (() => void) | null = null;

  public subscribe(listener: PluginSurfaceListener): () => void {
    this.listeners.add(listener);
    listener([...this.surfaces]);
    return () => this.listeners.delete(listener);
  }

  public getSurfaces(): PluginSurfaceItem[] {
    return [...this.surfaces];
  }

  public start(baseUrl: string): void {
    this.stop();
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.active = true;
    void this.refreshAll(true);

    this.pollTimer = setInterval(() => {
      void this.refreshAll(false);
    }, 60_000);
    if (this.pollTimer && typeof (this.pollTimer as any).unref === "function") {
      (this.pollTimer as any).unref();
    }

    if (typeof document !== "undefined") {
      this.visibilityHandler = () => {
        if (document.visibilityState === "visible") {
          void this.refreshAll(false);
        }
      };
      document.addEventListener("visibilitychange", this.visibilityHandler);
    }
  }

  public stop(): void {
    this.active = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (typeof document !== "undefined" && this.visibilityHandler) {
      document.removeEventListener("visibilitychange", this.visibilityHandler);
      this.visibilityHandler = null;
    }
    for (const timer of this.refreshTimers.values()) {
      clearTimeout(timer);
    }
    this.refreshTimers.clear();
    for (const ws of this.sockets.values()) {
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      } catch {}
    }
    this.sockets.clear();
    if (this.surfaces.length > 0) {
      this.surfaces = [];
      this.emit();
    }
  }

  private emit(): void {
    const snapshot = [...this.surfaces];
    for (const l of this.listeners) {
      l(snapshot);
    }
  }

  public async refreshAll(force = false): Promise<void> {
    if (!this.active || !this.baseUrl) return;
    const now = Date.now();
    if (!force && now - this.lastRefreshMs < 2000) return;
    this.lastRefreshMs = now;

    try {
      const res = await fetch(`${this.baseUrl}/api/v1/plugins`, {
        signal: createTimeoutSignal(2500),
      });
      if (!res.ok || !this.active) return;
      const list = await res.json();
      if (!Array.isArray(list) || !this.active) return;

      const enabledSkinPlugins = list
        .filter((p: any) => {
          if (!p || typeof p.id !== "string" || p.enabled === false) return false;
          if (Array.isArray(p.api)) {
            return p.api.some((ep: any) => ep && ep.id === "skin");
          }
          return true;
        })
        .map((p: any) => String(p.id));

      const results = await Promise.all(
        enabledSkinPlugins.map((id) => fetchPluginSkinSurfaces(this.baseUrl, id, 2000))
      );
      if (!this.active) return;

      const nextSurfaces: PluginSurfaceItem[] = [];
      const activeSocketKeys = new Set<string>();

      for (const skin of results) {
        if (!skin) continue;
        nextSurfaces.push(...skin.surfaces);
        if (skin.liveEndpoint) {
          const sockKey = `${skin.pluginId}::${skin.liveEndpoint}`;
          activeSocketKeys.add(sockKey);
          this.ensureLiveSocket(skin.pluginId, skin.liveEndpoint, sockKey);
        }
      }

      for (const [key, ws] of this.sockets.entries()) {
        if (!activeSocketKeys.has(key)) {
          try {
            ws.close();
          } catch {}
          this.sockets.delete(key);
        }
      }

      this.surfaces = nextSurfaces;
      this.emit();
    } catch {
      if (this.surfaces.length > 0 && this.active) {
        this.surfaces = [];
        this.emit();
      }
    }
  }

  private ensureLiveSocket(pluginId: string, endpoint: string, sockKey: string): void {
    if (typeof WebSocket === "undefined" || !this.active) return;
    const existing = this.sockets.get(sockKey);
    if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) {
      return;
    }

    try {
      const parsed = new URL(this.baseUrl);
      const wsProtocol = parsed.protocol === "https:" ? "wss:" : "ws:";
      const wsHost = parsed.host;
      const ws = new WebSocket(
        `${wsProtocol}//${wsHost}/ws/v1/plugins/${encodeURIComponent(pluginId)}/${encodeURIComponent(endpoint)}`
      );
      ws.onopen = () => {
        this.scheduleCoalescedRefresh(sockKey, pluginId);
      };
      ws.onmessage = () => {
        this.scheduleCoalescedRefresh(sockKey, pluginId);
      };
      ws.onclose = () => {
        this.sockets.delete(sockKey);
      };
      ws.onerror = () => {
        try {
          ws.close();
        } catch {}
      };
      this.sockets.set(sockKey, ws);
    } catch {}
  }

  public async refreshSinglePlugin(pluginId: string): Promise<void> {
    if (!this.active || !this.baseUrl || !pluginId) return;
    const skin = await fetchPluginSkinSurfaces(this.baseUrl, pluginId, 2000);
    if (!this.active) return;
    const next = this.surfaces.filter((s) => s.pluginId !== pluginId);
    if (skin && skin.surfaces.length > 0) {
      next.push(...skin.surfaces);
    }
    this.surfaces = next;
    this.emit();
  }

  private scheduleCoalescedRefresh(sockKey: string, pluginId: string): void {
    if (!this.active) return;
    if (this.refreshTimers.has(sockKey)) return;
    const timer = setTimeout(() => {
      this.refreshTimers.delete(sockKey);
      void this.refreshSinglePlugin(pluginId);
    }, 250);
    this.refreshTimers.set(sockKey, timer);
  }
}

export const pluginSurfaceManager = new PluginSurfaceManager();
