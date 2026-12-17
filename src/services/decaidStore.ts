/**
 * PantaRhei Decaid Key-Value Store Client (`/api/v1/store/pantarhei/*`)
 *
 * Persists skin configuration and cross-device state in Decaid's REST KV store
 * with synchronous `localStorage` mirroring and offline fallback.
 */

import { decaid } from "./decaidConnection.ts";
import { createTimeoutSignal } from "../utils/timeoutSignal.ts";

export const DECAID_STORE_NAMESPACE = "pantarhei";
export const MAX_STORE_KEY_BYTES = 255;

export type StoreSnapshotResult =
  | { status: "ok"; data: Record<string, unknown>; etag?: string }
  | { status: "not_modified"; etag?: string }
  | { status: "offline" };

export interface StoreAccessOptions<T = unknown> {
  legacyLocalKey?: string;
  fallback?: T;
  /** Return null cleanly when the live gateway returns HTTP 404 (prevents deleted key resurrection). */
  nullOnNotFound?: boolean;
}

export interface DecaidStoreClientOptions {
  namespace?: string;
  getBaseUrl?: () => string;
  isReachable?: () => boolean;
}

export function isValidStoreKey(key: string): boolean {
  if (typeof key !== "string" || key.length === 0) return false;
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(key).length <= MAX_STORE_KEY_BYTES;
  }
  return unescape(encodeURIComponent(key)).length <= MAX_STORE_KEY_BYTES;
}

function kvStorageKey(namespace: string, key: string): string {
  return `${namespace}_kv_${key}`;
}

function readLocalStorageRaw(storageKey: string): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function writeLocalStorageRaw(storageKey: string, raw: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(storageKey, raw);
  } catch {}
}

function removeLocalStorageRaw(storageKey: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(storageKey);
  } catch {}
}

export class DecaidStoreClient {
  private readonly namespace: string;
  private readonly getBaseUrl: () => string;
  private readonly isReachable: () => boolean;
  private lastSnapshotEtag: string | null = null;

  constructor(options?: DecaidStoreClientOptions) {
    this.namespace = options?.namespace || DECAID_STORE_NAMESPACE;
    this.getBaseUrl = options?.getBaseUrl || (() => decaid.getBaseUrl());
    this.isReachable = options?.isReachable || (() => decaid.isGatewayReachable());
  }

  public getLocal<T>(key: string, legacyLocalKey?: string): T | null {
    const kvRaw = readLocalStorageRaw(kvStorageKey(this.namespace, key));
    if (kvRaw !== null) {
      try {
        return JSON.parse(kvRaw) as T;
      } catch {}
    }

    if (legacyLocalKey) {
      const legacyRaw = readLocalStorageRaw(legacyLocalKey);
      if (legacyRaw !== null) {
        try {
          return JSON.parse(legacyRaw) as T;
        } catch {
          return legacyRaw as unknown as T;
        }
      }
    }

    return null;
  }

  public setLocal<T>(key: string, value: T, legacyLocalKey?: string): void {
    try {
      const serialized = JSON.stringify(value);
      writeLocalStorageRaw(kvStorageKey(this.namespace, key), serialized);
      if (legacyLocalKey) {
        const legacySerialized =
          typeof value === "string" || typeof value === "boolean" || typeof value === "number"
            ? String(value)
            : serialized;
        writeLocalStorageRaw(legacyLocalKey, legacySerialized);
      }
    } catch {}
  }

  public removeLocal(key: string, legacyLocalKey?: string): void {
    removeLocalStorageRaw(kvStorageKey(this.namespace, key));
    if (legacyLocalKey) {
      removeLocalStorageRaw(legacyLocalKey);
    }
  }

  public async get<T>(key: string, options?: StoreAccessOptions<T>): Promise<T | null> {
    const localVal = this.getLocal<T>(key, options?.legacyLocalKey);
    if (!isValidStoreKey(key) || !this.isReachable()) {
      return localVal ?? options?.fallback ?? null;
    }

    const baseUrl = this.getBaseUrl();
    const encodedKey = encodeURIComponent(key);

    try {
      const res = await fetch(`${baseUrl}/api/v1/store/${this.namespace}/${encodedKey}`, {
        method: "GET",
        signal: createTimeoutSignal(5000),
      });

      if (res.ok) {
        const parsed = (await res.json()) as T;
        this.setLocal(key, parsed, options?.legacyLocalKey);
        return parsed;
      }
      if (res.status === 404 && options?.nullOnNotFound) {
        this.removeLocal(key, options?.legacyLocalKey);
        return options?.fallback ?? null;
      }
    } catch {
      // Fall back to local storage mirror
    }

    return localVal ?? options?.fallback ?? null;
  }

  public async set<T>(
    key: string,
    value: T,
    options?: Pick<StoreAccessOptions<T>, "legacyLocalKey"> & { skipLargeLocalMirror?: boolean }
  ): Promise<{ ok: boolean; synced: boolean }> {
    const body = JSON.stringify(value);
    const skipLocal = Boolean(options?.skipLargeLocalMirror && body.length > 250_000);
    if (!skipLocal) {
      this.setLocal(key, value, options?.legacyLocalKey);
    }

    if (!isValidStoreKey(key)) {
      return { ok: false, synced: false };
    }
    if (!this.isReachable()) {
      return { ok: true, synced: false };
    }

    const baseUrl = this.getBaseUrl();
    const encodedKey = encodeURIComponent(key);

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(`${baseUrl}/api/v1/store/${this.namespace}/${encodedKey}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          signal: createTimeoutSignal(5500),
        });
        if (res.ok) {
          this.lastSnapshotEtag = null;
          return { ok: true, synced: true };
        }
        if ((res.status === 503 || res.status === 504) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        return { ok: true, synced: false };
      } catch {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 200));
          continue;
        }
      }
    }

    return { ok: true, synced: false };
  }

  public async remove(
    key: string,
    options?: Pick<StoreAccessOptions, "legacyLocalKey">
  ): Promise<{ ok: boolean; synced: boolean }> {
    this.removeLocal(key, options?.legacyLocalKey);

    if (!isValidStoreKey(key)) {
      return { ok: false, synced: false };
    }
    if (!this.isReachable()) {
      return { ok: true, synced: false };
    }

    const baseUrl = this.getBaseUrl();
    const encodedKey = encodeURIComponent(key);

    try {
      const res = await fetch(`${baseUrl}/api/v1/store/${this.namespace}/${encodedKey}`, {
        method: "DELETE",
        signal: createTimeoutSignal(5000),
      });
      if (res.ok) {
        this.lastSnapshotEtag = null;
        return { ok: true, synced: true };
      }
    } catch {}

    return { ok: true, synced: false };
  }

  public async listKeys(): Promise<string[]> {
    if (!this.isReachable()) return [];
    const baseUrl = this.getBaseUrl();

    try {
      const res = await fetch(`${baseUrl}/api/v1/store/${this.namespace}`, {
        method: "GET",
        signal: createTimeoutSignal(5000),
      });
      if (res.ok) {
        const keys = await res.json();
        return Array.isArray(keys) ? keys.filter((k): k is string => typeof k === "string") : [];
      }
    } catch {}

    return [];
  }

  public async loadNamespaceSnapshot(): Promise<StoreSnapshotResult> {
    if (!this.isReachable()) return { status: "offline" };
    const baseUrl = this.getBaseUrl();

    try {
      const headers: Record<string, string> = {};
      if (this.lastSnapshotEtag) {
        headers["If-None-Match"] = this.lastSnapshotEtag;
      }

      const res = await fetch(`${baseUrl}/api/v1/store/${this.namespace}?full=1`, {
        method: "GET",
        headers,
        signal: createTimeoutSignal(5500),
      });

      if (res.status === 304) {
        return {
          status: "not_modified",
          etag: this.lastSnapshotEtag ?? undefined,
        };
      }

      if (res.ok) {
        const etag = res.headers?.get?.("ETag") || res.headers?.get?.("etag") || undefined;
        if (etag) this.lastSnapshotEtag = etag;
        const data = await res.json();
        if (data && typeof data === "object" && !Array.isArray(data)) {
          return { status: "ok", data: data as Record<string, unknown>, etag };
        }
        return { status: "ok", data: {}, etag };
      }
    } catch {}

    return { status: "offline" };
  }

  public resetEtagCache(): void {
    this.lastSnapshotEtag = null;
  }
}

export const decaidStore = new DecaidStoreClient();
