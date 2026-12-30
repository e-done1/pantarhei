/**
 * PantaRhei 2-Way QR Payload Parser & Live Tablet Front-Camera Scanner
 *
 * Parses Shared Person (`pr:p:<id>`), Barista (`pr:u:<id>`), and Customer (`pr:c:<id>`)
 * tokens and decodes frames using Chromium `BarcodeDetector` with universal `jsqr` fallback.
 */

import jsQR from "jsqr";
import {
  createBaristaQrToken,
  createSharedPersonQrToken,
  type BaristaAccount,
} from "../types/barista.ts";
import {
  createCustomerQrToken,
  type CustomerProfile,
} from "../types/customer.ts";

export type PantaRheiQrKind = "barista" | "customer" | "person";

export interface ParsedPantaRheiQr {
  kind: PantaRheiQrKind;
  token: string;
  idPart: string;
  raw: string;
}

export interface ResolvedIdentityMatch {
  parsed: ParsedPantaRheiQr;
  barista: BaristaAccount | null;
  customer: CustomerProfile | null;
  effectiveRole: "barista" | "customer" | "both" | null;
}

export function resolveIdentityFromQr(
  parsed: ParsedPantaRheiQr | null,
  baristas: BaristaAccount[],
  customers: CustomerProfile[],
  preferredRole?: "barista" | "customer" | "any"
): ResolvedIdentityMatch | null {
  if (!parsed) return null;

  const findBarista = (): BaristaAccount | null => {
    return (
      baristas.find(
        (b) =>
          b.qrToken === parsed.token ||
          (parsed.kind === "person" &&
            (b.personId === parsed.idPart ||
              b.id === parsed.idPart ||
              createSharedPersonQrToken(b.personId || b.id) === parsed.token)) ||
          (parsed.kind === "barista" &&
            (b.id === parsed.idPart ||
              b.personId === parsed.idPart ||
              createBaristaQrToken(b.id) === parsed.token ||
              (Boolean(b.personId) && createBaristaQrToken(b.personId) === parsed.token)))
      ) || null
    );
  };

  const findCustomer = (): CustomerProfile | null => {
    return (
      customers.find(
        (c) =>
          c.qrToken === parsed.token ||
          (parsed.kind === "person" &&
            (c.personId === parsed.idPart ||
              c.id === parsed.idPart ||
              createSharedPersonQrToken(c.personId || c.id) === parsed.token)) ||
          (parsed.kind === "customer" &&
            (c.id === parsed.idPart ||
              c.personId === parsed.idPart ||
              createCustomerQrToken(c.id) === parsed.token ||
              (Boolean(c.personId) && createCustomerQrToken(c.personId) === parsed.token)))
      ) || null
    );
  };

  if (parsed.kind === "barista") {
    const barista = findBarista();
    return {
      parsed,
      barista,
      customer: null,
      effectiveRole: barista ? "barista" : null,
    };
  }

  if (parsed.kind === "customer") {
    const customer = findCustomer();
    return {
      parsed,
      barista: null,
      customer,
      effectiveRole: customer ? "customer" : null,
    };
  }

  // Unified shared person token `pr:p:<id>`
  const barista = findBarista();
  const customer = findCustomer();
  if (preferredRole === "barista") {
    return {
      parsed,
      barista,
      customer,
      effectiveRole: barista ? "barista" : null,
    };
  }
  if (preferredRole === "customer") {
    return {
      parsed,
      barista,
      customer,
      effectiveRole: customer ? "customer" : null,
    };
  }

  const effectiveRole: ResolvedIdentityMatch["effectiveRole"] =
    barista && customer ? "both" : barista ? "barista" : customer ? "customer" : null;

  return {
    parsed,
    barista,
    customer,
    effectiveRole,
  };
}

export function parsePantaRheiQrPayload(rawInput: string): ParsedPantaRheiQr | null {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const tokenParam = url.searchParams.get("prToken") || url.searchParams.get("idToken");
      if (tokenParam) {
        candidate = tokenParam.trim();
      }
    } catch {
      return null;
    }
  }

  if (candidate.startsWith("pr:p:") && candidate.length > 5) {
    return {
      kind: "person",
      token: candidate,
      idPart: candidate.slice(5),
      raw: trimmed,
    };
  }

  if (candidate.startsWith("pr:u:") && candidate.length > 5) {
    return {
      kind: "barista",
      token: candidate,
      idPart: candidate.slice(5),
      raw: trimmed,
    };
  }

  if (candidate.startsWith("pr:c:") && candidate.length > 5) {
    return {
      kind: "customer",
      token: candidate,
      idPart: candidate.slice(5),
      raw: trimmed,
    };
  }

  return null;
}

export function decodeQrFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number
): string | null {
  if (!data || width <= 0 || height <= 0) return null;
  const fn = (jsQR as unknown as { default?: typeof jsQR }).default || jsQR;
  const result = fn(data, width, height, { inversionAttempts: "attemptBoth" });
  return result?.data?.trim() || null;
}

export interface LiveQrScannerHandle {
  stop: () => void;
}

export async function startLiveQrScan(params: {
  videoEl: HTMLVideoElement;
  facingMode?: "user" | "environment";
  onDetected: (rawText: string, parsed: ParsedPantaRheiQr | null) => boolean | void;
  onError?: (message: string) => void;
}): Promise<LiveQrScannerHandle> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== "function"
  ) {
    const msg = "Camera API is unavailable in this browser context.";
    params.onError?.(msg);
    return { stop: () => {} };
  }

  let stopped = false;
  let stream: MediaStream | null = null;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const stop = () => {
    stopped = true;
    if (timerId) {
      clearTimeout(timerId);
      timerId = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
  };

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: params.facingMode || "user",
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
      audio: false,
    });

    if (stopped) {
      stop();
      return { stop };
    }

    params.videoEl.srcObject = stream;
    await params.videoEl.play().catch(() => {});

    const BarcodeDet = (globalThis as any).BarcodeDetector;
    const detector =
      typeof BarcodeDet === "function"
        ? new BarcodeDet({ formats: ["qr_code"] })
        : null;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const tick = async () => {
      if (stopped) return;
      let nextDelayMs = 180;
      try {
        const vw = params.videoEl.videoWidth || 0;
        const vh = params.videoEl.videoHeight || 0;

        if (vw > 0 && vh > 0) {
          if (detector) {
            try {
              const codes = await detector.detect(params.videoEl);
              if (Array.isArray(codes) && codes.length > 0 && codes[0]?.rawValue) {
                const rawVal = String(codes[0].rawValue).trim();
                const shouldStop = params.onDetected(rawVal, parsePantaRheiQrPayload(rawVal)) !== false;
                if (shouldStop) return;
                nextDelayMs = 950;
              }
            } catch {}
          }

          if (nextDelayMs === 180 && ctx) {
            const scale = Math.min(1, 480 / Math.max(vw, vh));
            const cw = Math.max(120, Math.round(vw * scale));
            const ch = Math.max(120, Math.round(vh * scale));
            if (canvas.width !== cw || canvas.height !== ch) {
              canvas.width = cw;
              canvas.height = ch;
            }
            ctx.drawImage(params.videoEl, 0, 0, cw, ch);
            const imgData = ctx.getImageData(0, 0, cw, ch);
            const decoded = decodeQrFromImageData(imgData.data, cw, ch);
            if (decoded) {
              const shouldStop = params.onDetected(decoded, parsePantaRheiQrPayload(decoded)) !== false;
              if (shouldStop) return;
              nextDelayMs = 950;
            }
          }
        }
      } catch {}

      if (!stopped) {
        timerId = setTimeout(() => {
          void tick();
        }, nextDelayMs);
      }
    };

    timerId = setTimeout(() => {
      void tick();
    }, 200);
  } catch (err: any) {
    stop();
    params.onError?.(
      err?.message || "Camera access denied or unavailable. Use Emulator QR inject below or allow camera permission."
    );
  }

  return { stop };
}
