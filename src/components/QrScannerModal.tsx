import React, { useEffect, useRef, useState } from "react";
import { Camera, QrCode, X, AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import {
  decodeQrFromImageBlob,
  parsePantaRheiQrPayload,
  startLiveQrScan,
  type ParsedPantaRheiQr,
} from "../utils/qrScanner.ts";
import type { BaristaAccount } from "../types/barista.ts";
import type { CustomerProfile } from "../types/customer.ts";

interface QrScannerModalProps {
  isOpen: boolean;
  mode?: "any" | "barista" | "customer";
  baristas: BaristaAccount[];
  customers: CustomerProfile[];
  onClose: () => void;
  onScanResolved: (parsed: ParsedPantaRheiQr, chosenRole?: "barista" | "customer") => void;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  isOpen,
  mode = "any",
  baristas,
  customers,
  onClose,
  onScanResolved,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  const onScanResolvedRef = useRef(onScanResolved);
  const baristasRef = useRef(baristas);
  const customersRef = useRef(customers);
  onCloseRef.current = onClose;
  onScanResolvedRef.current = onScanResolved;
  baristasRef.current = baristas;
  customersRef.current = customers;

  const [liveCameraFallback, setLiveCameraFallback] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [isDecodingPhoto, setIsDecodingPhoto] = useState(false);
  const [manualToken, setManualToken] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [pendingDualQr, setPendingDualQr] = useState<ParsedPantaRheiQr | null>(null);
  const resolvedOnceRef = useRef(false);

  const isPausedForDual = Boolean(pendingDualQr);

  const resolveParsedQr = (
    parsed: ParsedPantaRheiQr,
    finish: (p: ParsedPantaRheiQr, role?: "barista" | "customer") => void
  ): boolean => {
    if (parsed.kind === "person") {
      if (mode === "barista" || mode === "customer") {
        finish(parsed, mode);
        return true;
      }
      const hasBarista = baristasRef.current.some(
        (b) => b.qrToken === parsed.token || b.personId === parsed.idPart || b.id === parsed.idPart
      );
      const hasCustomer = customersRef.current.some(
        (c) => c.qrToken === parsed.token || c.personId === parsed.idPart || c.id === parsed.idPart
      );
      if (hasBarista && hasCustomer) {
        setPendingDualQr(parsed);
        setStatusMessage("Shared Person QR recognized — choose how to check in below.");
        return true;
      }
      finish(parsed, hasBarista ? "barista" : "customer");
      return true;
    }
    if (mode !== "any" && parsed.kind !== mode) {
      setStatusMessage(`Scanned a ${parsed.kind} QR, but expected a ${mode} QR.`);
      return false;
    }
    finish(parsed);
    return true;
  };

  useEffect(() => {
    if (!isOpen) {
      resolvedOnceRef.current = false;
      setPendingDualQr(null);
      setLiveCameraFallback(false);
      setIsDecodingPhoto(false);
      return;
    }
    if (isPausedForDual) return;
    resolvedOnceRef.current = false;
    setLiveCameraFallback(false);
    setStatusMessage(null);
    const videoEl = videoRef.current;
    if (!videoEl) return;

    let activeHandle: { stop: () => void } | null = null;
    let cancelled = false;

    const finalizeResolution = (parsed: ParsedPantaRheiQr, role?: "barista" | "customer") => {
      if (resolvedOnceRef.current) return;
      resolvedOnceRef.current = true;
      cancelled = true;
      activeHandle?.stop();
      onScanResolvedRef.current(parsed, role);
      onCloseRef.current();
    };

    void startLiveQrScan({
      videoEl,
      facingMode,
      onDetected: (_raw, parsed) => {
        if (cancelled || resolvedOnceRef.current) return true;
        if (!parsed) {
          setStatusMessage("Unrecognized QR code — hold a PantaRhei Shared, Barista, or Customer QR badge in view.");
          return false;
        }
        return resolveParsedQr(parsed, finalizeResolution);
      },
      onError: () => {
        if (!cancelled) setLiveCameraFallback(true);
      },
    }).then((handle) => {
      if (cancelled) {
        handle.stop();
      } else {
        activeHandle = handle;
      }
    });

    return () => {
      cancelled = true;
      activeHandle?.stop();
    };
  }, [isOpen, mode, isPausedForDual, facingMode]);

  if (!isOpen) return null;

  const finishImmediate = (parsed: ParsedPantaRheiQr, role?: "barista" | "customer") => {
    onScanResolved(parsed, role);
    onClose();
  };

  const handleCameraPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setStatusMessage(null);
    setIsDecodingPhoto(true);
    try {
      const raw = await decodeQrFromImageBlob(file);
      if (!raw) {
        setStatusMessage(
          "No QR code detected — hold the QR card or phone clearly in focus and tap Open Camera again."
        );
        return;
      }
      const parsed = parsePantaRheiQrPayload(raw);
      if (!parsed) {
        setStatusMessage(
          "Unrecognized QR code — hold a PantaRhei Shared, Barista, or Customer QR badge in view."
        );
        return;
      }
      resolveParsedQr(parsed, finishImmediate);
    } finally {
      setIsDecodingPhoto(false);
    }
  };

  const handleInjectToken = (raw: string) => {
    const parsed = parsePantaRheiQrPayload(raw);
    if (!parsed) {
      setStatusMessage("Invalid token format. Expected pr:p:<id>, pr:u:<id>, or pr:c:<id>.");
      return;
    }
    resolveParsedQr(parsed, finishImmediate);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-3xl bg-decent-surface border border-decent-border shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-decent-border/60 pb-3">
          <div className="flex items-center space-x-2">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center">
              <Camera className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                {mode === "barista"
                  ? "Scan Barista ID QR"
                  : mode === "customer"
                  ? "Scan Customer ID QR"
                  : "Scan Barista / Customer QR"}
              </h3>
              <p className="text-[11px] text-decent-muted">
                Hold QR badge in front of the tablet camera
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR scanner"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Camera Viewfinder */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture={facingMode}
          onChange={(e) => void handleCameraPhotoChange(e)}
          className="hidden"
        />
        <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-700/80 aspect-[4/3] flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${liveCameraFallback ? "hidden" : "block"}`}
          />
          {!liveCameraFallback && (
            <>
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-48 h-48 rounded-2xl border-2 border-amber-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              </div>
              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) => (m === "user" ? "environment" : "user"))
                }
                className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-slate-950/80 hover:bg-slate-900 border border-slate-600/80 text-[10px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3 text-amber-400" />
                <span>{facingMode === "user" ? "Front" : "Rear"}</span>
              </button>
            </>
          )}
          {liveCameraFallback && (
            <div className="p-6 text-center space-y-3 max-w-sm flex flex-col items-center">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center">
                <Camera className="w-7 h-7 text-amber-400" />
              </div>
              <button
                type="button"
                disabled={isDecodingPhoto}
                onClick={() => cameraInputRef.current?.click()}
                className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-sm font-bold flex items-center gap-2 shadow-lg active:scale-95 transition-all cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>{isDecodingPhoto ? "Reading QR..." : "Open Camera"}</span>
              </button>
              <p className="text-[11px] text-slate-400">
                Point the camera at the QR card or phone screen
              </p>
              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) => (m === "user" ? "environment" : "user"))
                }
                className="px-3 py-1 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3 text-amber-400" />
                <span>{facingMode === "user" ? "Front Camera" : "Rear Camera"}</span>
              </button>
            </div>
          )}
        </div>

        {statusMessage && (
          <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200 flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
            <span>{statusMessage}</span>
          </div>
        )}

        {pendingDualQr && (
          <div className="p-3 rounded-2xl bg-sky-950/40 border border-sky-500/40 space-y-2">
            <div className="text-[11px] font-bold text-sky-300 uppercase tracking-wider">
              Shared Identity — Check In As:
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onScanResolved(pendingDualQr, "barista");
                  onClose();
                }}
                className="py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
              >
                Barista
              </button>
              <button
                type="button"
                onClick={() => {
                  onScanResolved(pendingDualQr, "customer");
                  onClose();
                }}
                className="py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
              >
                Drinker
              </button>
            </div>
          </div>
        )}

        {/* Emulator / Quick-Test QR Injection */}
        <div className="p-3 rounded-2xl bg-decent-card border border-decent-border/70 space-y-2.5">
          <div className="flex items-center space-x-1.5 text-[11px] font-mono uppercase tracking-wider text-sky-400 font-bold">
            <QrCode className="w-3.5 h-3.5" />
            <span>Emulator / Manual QR Simulate</span>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="Paste pr:p:..., pr:u:... or pr:c:... token"
              className="flex-1 px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white focus:outline-none focus:border-amber-400"
            />
            <button
              type="button"
              onClick={() => handleInjectToken(manualToken)}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer flex items-center space-x-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Simulate</span>
            </button>
          </div>

          {(baristas.length > 0 || customers.length > 0) && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {(mode === "any" || mode === "barista") &&
                baristas.slice(0, 4).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleInjectToken(b.qrToken)}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-500/30 text-[10px] font-mono text-amber-300 cursor-pointer"
                  >
                    Barista: {b.name}
                  </button>
                ))}
              {(mode === "any" || mode === "customer") &&
                customers.slice(0, 4).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleInjectToken(c.qrToken)}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-emerald-500/30 text-[10px] font-mono text-emerald-300 cursor-pointer"
                  >
                    Guest: {c.fullName}
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
