import React, { useCallback, useEffect, useRef, useState } from "react";
import { Download, Share2, RefreshCw, AlertTriangle, ExternalLink, CheckCircle2 } from "lucide-react";
import { generateShotCardBlob } from "../services/shotCardGenerator.ts";
import {
  fetchDecaidShotForCard,
  parseShotCardGraphPrefsFromSearch,
  resolveShotCardGatewayBaseUrl,
  type MobileShotCardPayload,
} from "../services/shotCardShare.ts";

interface RenderedShotCard {
  payload: MobileShotCardPayload;
  dataUrl: string;
  objectUrl: string;
  blob: Blob;
}

export const MobileShotCardView: React.FC = () => {
  const [rendered, setRendered] = useState<RenderedShotCard | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoDownloaded, setAutoDownloaded] = useState(false);
  const [canShareFile, setCanShareFile] = useState(false);
  const objectUrlRef = useRef<string | null>(null);
  const didAutoDownloadRef = useRef(false);

  const triggerDownload = useCallback((url: string, fileName: string) => {
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, []);

  const loadShotCard = useCallback(async (forceAutoDownload = false) => {
    setIsLoading(true);
    setError(null);

    try {
      const search = window.location.search;
      const params = new URLSearchParams(search);
      const requestedShotId = params.get("shotId");
      const gatewayBaseUrl = resolveShotCardGatewayBaseUrl(search, window.location.hostname);

      const payload = await fetchDecaidShotForCard(gatewayBaseUrl, requestedShotId);
      const { visibility, channelSensitivity } = parseShotCardGraphPrefsFromSearch(search);
      const { dataUrl, blob } = await generateShotCardBlob({
        ...payload,
        visibility,
        channelSensitivity,
      });

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const objectUrl = URL.createObjectURL(blob);
      objectUrlRef.current = objectUrl;

      let shareSupported = false;
      try {
        if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
          const testFile = new File([blob], payload.fileName, { type: "image/png" });
          shareSupported = Boolean(navigator.canShare?.({ files: [testFile] }));
        }
      } catch {
        shareSupported = false;
      }
      setCanShareFile(shareSupported);

      setRendered({ payload, dataUrl, objectUrl, blob });

      if (!didAutoDownloadRef.current || forceAutoDownload) {
        didAutoDownloadRef.current = true;
        try {
          triggerDownload(objectUrl, payload.fileName);
          setAutoDownloaded(true);
        } catch {
          setAutoDownloaded(false);
        }
      }
    } catch (err: any) {
      setError(
        err?.message ||
          "Could not reach Decaid Gateway on your local Wi-Fi. Make sure your phone and tablet are on the same network."
      );
    } finally {
      setIsLoading(false);
    }
  }, [triggerDownload]);

  useEffect(() => {
    void loadShotCard(false);
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [loadShotCard]);

  const handleShare = async () => {
    if (!rendered || typeof navigator === "undefined" || typeof navigator.share !== "function") {
      return;
    }
    try {
      const file = new File([rendered.blob], rendered.payload.fileName, { type: "image/png" });
      await navigator.share({
        title: `${rendered.payload.bean?.name || "Espresso"} Shot Card`,
        text: `${rendered.payload.dose.toFixed(1)}g → ${rendered.payload.finalYield.toFixed(1)}g in ${rendered.payload.extractionTime.toFixed(1)}s`,
        files: [file],
      });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div className="min-h-screen bg-[#07090d] text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-3xl rounded-2xl bg-slate-900/90 border border-slate-800 shadow-2xl overflow-hidden">
        {/* Top Bar */}
        <div className="px-4 py-3.5 sm:px-6 border-b border-slate-800/80 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-mono uppercase tracking-widest text-amber-400">
              PantaRhei · Shot Card PNG
            </div>
            <h1 className="text-base sm:text-lg font-bold text-white truncate mt-0.5">
              {rendered
                ? `${rendered.payload.bean?.name || "Latest Shot"} · ${rendered.payload.bean?.roaster || ""}`
                : "Preparing Shot Card..."}
            </h1>
            {rendered?.payload.profileTitle && (
              <p className="text-xs text-slate-400 truncate">
                {rendered.payload.profileTitle} · {rendered.payload.dose.toFixed(1)}g →{" "}
                {rendered.payload.finalYield.toFixed(1)}g ({rendered.payload.extractionTime.toFixed(1)}s)
              </p>
            )}
          </div>

          <a
            href="./"
            className="shrink-0 inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 border border-slate-700 transition-colors"
          >
            <span>Open Skin</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-4">
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center space-y-3 text-slate-300">
              <RefreshCw className="w-8 h-8 animate-spin text-amber-400" />
              <p className="text-sm font-medium">Loading shot telemetry and rendering 1200×675 PNG…</p>
            </div>
          ) : error ? (
            <div className="p-5 rounded-xl bg-rose-950/30 border border-rose-500/40 text-center space-y-3">
              <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto" />
              <div className="text-sm font-bold text-white">Unable to Load Shot Card</div>
              <p className="text-xs text-rose-200/80 max-w-md mx-auto">{error}</p>
              <button
                type="button"
                onClick={() => void loadShotCard(true)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center space-x-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          ) : rendered ? (
            <>
              <div className="rounded-xl overflow-hidden border border-slate-700/70 bg-black shadow-lg">
                <img
                  src={rendered.dataUrl}
                  alt={rendered.payload.fileName}
                  className="w-full h-auto block"
                />
              </div>

              {autoDownloaded && (
                <div className="flex items-center justify-center space-x-1.5 text-xs text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>PNG downloaded ({rendered.payload.fileName})</span>
                </div>
              )}

              <p className="text-center text-xs text-slate-400">
                Tap <span className="text-slate-200 font-medium">Download PNG</span> below, or press and hold the card image above to save directly to your photos.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => triggerDownload(rendered.objectUrl, rendered.payload.fileName)}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm inline-flex items-center space-x-2 cursor-pointer shadow-lg transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PNG</span>
                </button>

                {canShareFile && (
                  <button
                    type="button"
                    onClick={() => void handleShare()}
                    className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold text-sm inline-flex items-center space-x-2 cursor-pointer transition-colors"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Share Image</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void loadShotCard(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-sm inline-flex items-center space-x-2 cursor-pointer transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Refresh Latest</span>
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
