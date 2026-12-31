import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, RefreshCw, ShieldCheck, Smartphone, X } from "lucide-react";
import { decaid } from "../services/decaidConnection.ts";
import {
  buildCompanionShareUrl,
  createDeviceLinkCode,
  ensureCompanionSession,
  type CompanionLinkCodeRecord,
  type CompanionMode,
} from "../services/companionBridge.ts";

export interface DeviceLinkTarget {
  role: CompanionMode;
  entityId: string;
  baristaId?: string;
  customerId?: string;
  personId?: string;
  name: string;
  qrToken: string;
}

interface DeviceLinkCodeModalProps {
  isOpen: boolean;
  target: DeviceLinkTarget | null;
  onClose: () => void;
}

const ROLE_LABELS: Record<CompanionMode, string> = {
  barista: "Barista",
  customer: "Drinker",
  both: "Barista & Drinker",
};

const ROLE_BADGE_CLASSES: Record<CompanionMode, string> = {
  barista: "bg-amber-500/20 border-amber-400/50 text-amber-300",
  customer: "bg-emerald-500/20 border-emerald-400/50 text-emerald-300",
  both: "bg-sky-500/20 border-sky-400/50 text-sky-300",
};

export const DeviceLinkCodeModal: React.FC<DeviceLinkCodeModalProps> = ({
  isOpen,
  target,
  onClose,
}) => {
  const [record, setRecord] = useState<CompanionLinkCodeRecord | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const generateCode = async (t: DeviceLinkTarget) => {
    setIsGenerating(true);
    setCopied(false);
    setQrDataUrl("");
    try {
      const next = await createDeviceLinkCode({
        role: t.role,
        entityId: t.entityId,
        baristaId: t.baristaId,
        customerId: t.customerId,
        personId: t.personId,
        name: t.name,
        qrToken: t.qrToken,
      });
      setRecord(next);
      setNowMs(Date.now());

      try {
        const session = await ensureCompanionSession();
        const baseUrl = buildCompanionShareUrl({
          hostIp:
            decaid.getGatewayLocalIp() ||
            (typeof window !== "undefined" ? window.location.hostname : "localhost"),
          protocol: typeof window !== "undefined" ? window.location.protocol : "http:",
          fallbackHostname:
            typeof window !== "undefined" ? window.location.hostname : "localhost",
          webPort: typeof window !== "undefined" ? window.location.port : "27828",
          basePath: typeof window !== "undefined" ? window.location.pathname : "/",
          gatewayPort: decaid.getPort(),
          mode: t.role === "customer" ? "customer" : "barista",
          nonce: session.nonce,
          tab: "checkin",
        });
        const linkUrl = `${baseUrl}&lc=${encodeURIComponent(next.code)}`;
        const url = await QRCode.toDataURL(linkUrl, {
          margin: 2,
          width: 320,
          errorCorrectionLevel: "L",
          color: { dark: "#000000", light: "#ffffff" },
        });
        setQrDataUrl(url);
      } catch {}
    } finally {
      setIsGenerating(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !target) {
      setRecord(null);
      setQrDataUrl("");
      return;
    }
    void generateCode(target);
  }, [isOpen, target?.entityId, target?.role]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen || !record) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, record]);

  if (!isOpen || !target) return null;

  const remainingSec = record
    ? Math.max(0, Math.floor((record.expiresAt - nowMs) / 1000))
    : 0;
  const isExpired = Boolean(record && remainingSec === 0);
  const mm = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");
  const formattedCode = record
    ? `${record.code.slice(0, 3)} ${record.code.slice(3)}`
    : "--- ---";

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-decent-panel border border-decent-border shadow-2xl p-5 space-y-4 text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                Link Phone / APK
              </h3>
              <p className="text-[11px] text-decent-muted truncate">
                One-time code for {target.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close link code"
            className="p-1.5 rounded-xl bg-decent-dark border border-decent-border text-decent-muted hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span
            className={`px-2.5 py-1 rounded-full border text-[10.5px] font-bold ${ROLE_BADGE_CLASSES[target.role]}`}
          >
            Role: {ROLE_LABELS[target.role]}
          </span>
          <span
            className={`font-mono text-[11px] font-bold ${
              isExpired ? "text-rose-400" : "text-slate-300"
            }`}
          >
            {isExpired ? "Expired" : `Expires in ${mm}:${ss}`}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-2">
          <div className="text-[10px] uppercase tracking-widest text-slate-400 font-semibold">
            Enter in APK, Chrome, or Safari
          </div>
          <div className="text-3xl font-mono font-extrabold tracking-[0.22em] text-amber-300 select-all">
            {isGenerating ? "··· ···" : formattedCode}
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              disabled={!record || isExpired}
              onClick={async () => {
                if (!record) return;
                try {
                  await navigator.clipboard?.writeText(record.code);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                } catch {}
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? "Copied" : "Copy Code"}</span>
            </button>
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => void generateCode(target)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isGenerating ? "animate-spin" : ""}`} />
              <span>New Code</span>
            </button>
          </div>
        </div>

        {qrDataUrl && !isExpired && (
          <div className="flex flex-col items-center gap-1.5">
            <div className="p-2 rounded-2xl bg-white shadow">
              <img
                src={qrDataUrl}
                alt="One-time device link QR"
                className="w-36 h-36"
                style={{ imageRendering: "pixelated" }}
              />
            </div>
            <span className="text-[10px] text-decent-muted">
              Or scan directly with APK, Chrome, or Safari
            </span>
          </div>
        )}

        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-[10.5px] text-emerald-200 leading-snug">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            Single-use and locked to this profile. No list of baristas or drinkers is ever exposed to unregistered devices.
          </span>
        </div>
      </div>
    </div>
  );
};
