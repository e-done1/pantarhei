import React, { useEffect, useRef, useState } from "react";
import { Camera, QrCode, X, AlertTriangle, CheckCircle2 } from "lucide-react";
import {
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
  const onCloseRef = useRef(onClose);
  const onScanResolvedRef = useRef(onScanResolved);
  const baristasRef = useRef(baristas);
  const customersRef = useRef(customers);
  onCloseRef.current = onClose;
  onScanResolvedRef.current = onScanResolved;
  baristasRef.current = baristas;
  customersRef.current = customers;

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [pendingDualQr, setPendingDualQr] = useState<ParsedPantaRheiQr | null>(null);
  const resolvedOnceRef = useRef(false);

  const isPausedForDual = Boolean(pendingDualQr);

  useEffect(() => {
    if (!isOpen) {
      resolvedOnceRef.current = false;
      setPendingDualQr(null);
      return;
    }
    if (isPausedForDual) return;
    resolvedOnceRef.current = false;
    setCameraError(null);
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

    const acceptParsed = (parsed: ParsedPantaRheiQr): boolean => {
      if (parsed.kind === "person") {
        if (mode === "barista" || mode === "customer") {
          finalizeResolution(parsed, mode);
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
        finalizeResolution(parsed, hasBarista ? "barista" : "customer");
        return true;
      }
      if (mode !== "any" && parsed.kind !== mode) {
        setStatusMessage(`Scanned a ${parsed.kind} QR, but expected a ${mode} QR.`);
        return false;
      }
      finalizeResolution(parsed);
      return true;
    };

    void startLiveQrScan({
      videoEl,
      facingMode: "user",
      onDetected: (_raw, parsed) => {
        if (cancelled || resolvedOnceRef.current) return true;
        if (!parsed) {
          setStatusMessage("Unrecognized QR code — hold a PantaRhei Shared, Barista, or Customer QR badge in view.");
          return false;
        }
        return acceptParsed(parsed);
      },
      onError: (msg) => {
        if (!cancelled) setCameraError(msg);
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
  }, [isOpen, mode, isPausedForDual]);

  if (!isOpen) return null;

  const handleInjectToken = (raw: string) => {
    const parsed = parsePantaRheiQrPayload(raw);
    if (!parsed) {
      setStatusMessage("Invalid token format. Expected pr:p:<id>, pr:u:<id>, or pr:c:<id>.");
      return;
    }
    if (parsed.kind === "person") {
      if (mode === "barista" || mode === "customer") {
        onScanResolved(parsed, mode);
        onClose();
        return;
      }
      const hasBarista = baristas.some(
        (b) => b.qrToken === parsed.token || b.personId === parsed.idPart || b.id === parsed.idPart
      );
      const hasCustomer = customers.some(
        (c) => c.qrToken === parsed.token || c.personId === parsed.idPart || c.id === parsed.idPart
      );
      if (hasBarista && hasCustomer) {
        setPendingDualQr(parsed);
        setStatusMessage("Shared Person QR recognized — choose how to check in below.");
        return;
      }
      onScanResolved(parsed, hasBarista ? "barista" : "customer");
      onClose();
      return;
    }
    if (mode !== "any" && parsed.kind !== mode) {
      setStatusMessage(`Token is for a ${parsed.kind}, expected ${mode}.`);
      return;
    }
    onScanResolved(parsed);
    onClose();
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
        <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-700/80 aspect-[4/3] flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${cameraError ? "hidden" : "block"}`}
          />
          {!cameraError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-48 h-48 rounded-2xl border-2 border-amber-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
          )}
          {cameraError && (
            <div className="p-6 text-center space-y-2 max-w-sm">
              <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
              <div className="text-xs font-bold text-white">Camera Unavailable</div>
              <p className="text-[11px] text-slate-400">{cameraError}</p>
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
