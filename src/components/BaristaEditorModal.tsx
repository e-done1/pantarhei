import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  X,
  Upload,
  Download,
  Smartphone,
  QrCode,
  ShieldCheck,
  Check,
  ZoomIn,
  Move,
  Volume2,
  Play,
} from "lucide-react";
import {
  SOUND_PACKS,
  normalizeBaristaSoundOverride,
  playSoundEvent,
  type BaristaSoundOverride,
  type SoundPackId,
} from "../services/soundEngine.ts";
import type {
  BaristaAccount,
  BaristaAvatar,
  BaristaAvatarPack,
  BaristaCartoonPresetId,
} from "../types/barista.ts";
import type { PantaBean } from "../types/bean.ts";
import type { ProfileItem } from "../types/profile.ts";
import {
  BARISTA_CARTOON_PRESETS,
  buildIdentityQrFilename,
  downloadDataUrlPng,
  generateIdentityQrPng,
  getBaristaPresetById,
  renderCircularCroppedAvatar,
} from "../utils/baristaAvatars.ts";
import { BaristaAvatarBadge, resolveBaristaAvatarDataUrl } from "./BaristaAvatarBadge.tsx";
import { decaid } from "../services/decaidConnection.ts";
import { buildCompanionShareUrl, ensureCompanionSession } from "../services/companionBridge.ts";

export interface BaristaEditorSavePayload {
  id?: string;
  name: string;
  avatar: BaristaAvatar;
  pin?: string;
  clearPin?: boolean;
  defaultProfileId?: string;
  defaultProfileTitle?: string;
  defaultBeanId?: string;
  defaultDose?: number;
  defaultYield?: number;
  applyDefaultsOnSwitch: boolean;
  isAdmin?: boolean;
  soundOverride?: BaristaSoundOverride;
}

interface BaristaEditorModalProps {
  isOpen: boolean;
  editingBarista?: BaristaAccount | null;
  existingBaristas: BaristaAccount[];
  profiles: ProfileItem[];
  beans: PantaBean[];
  onClose: () => void;
  onSave: (payload: BaristaEditorSavePayload) => BaristaAccount;
  onLinkBaristaAsCustomer?: (barista: BaristaAccount) => void;
}

export const BaristaEditorModal: React.FC<BaristaEditorModalProps> = ({
  isOpen,
  editingBarista,
  existingBaristas,
  profiles,
  beans,
  onClose,
  onSave,
  onLinkBaristaAsCustomer,
}) => {
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [clearPin, setClearPin] = useState(false);
  const [avatarMode, setAvatarMode] = useState<"cartoon" | "image">("cartoon");
  const [avatarPack, setAvatarPack] = useState<BaristaAvatarPack>("dojo");
  const [cartoonPresetId, setCartoonPresetId] = useState<BaristaCartoonPresetId>(1);
  const [customAvatarDataUrl, setCustomAvatarDataUrl] = useState<string>("");

  // Interactive circular cropper state
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [rawImgSize, setRawImgSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const rawImageRef = useRef<HTMLImageElement | null>(null);
  const [cropZoom, setCropZoom] = useState(1.2);
  const [cropOffsetX, setCropOffsetX] = useState(0);
  const [cropOffsetY, setCropOffsetY] = useState(0);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const [defaultProfileTitle, setDefaultProfileTitle] = useState("");
  const [defaultBeanId, setDefaultBeanId] = useState("");
  const [defaultDose, setDefaultDose] = useState<string>("18.0");
  const [defaultYield, setDefaultYield] = useState<string>("36.0");
  const [applyDefaultsOnSwitch, setApplyDefaultsOnSwitch] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [soundMode, setSoundMode] = useState<"inherit" | "custom" | "muted">("inherit");
  const [soundPack, setSoundPack] = useState<SoundPackId>("studio_glass");
  const [soundVolume, setSoundVolume] = useState<number>(70);
  const [formError, setFormError] = useState<string | null>(null);

  const [badgeQrUrl, setBadgeQrUrl] = useState<string>("");
  const [companionQrUrl, setCompanionQrUrl] = useState<string>("");
  const [savedAccount, setSavedAccount] = useState<BaristaAccount | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setPin("");
    setClearPin(false);
    setRawImageSrc(null);
    setCropZoom(1.2);
    setCropOffsetX(0);
    setCropOffsetY(0);

    if (editingBarista) {
      const latest = existingBaristas.find((b) => b.id === editingBarista.id) || editingBarista;
      setSavedAccount(latest);
      setName(latest.name);
      if (latest.avatar.kind === "image") {
        setAvatarMode("image");
        setCustomAvatarDataUrl(latest.avatar.dataUrl);
      } else {
        setAvatarMode("cartoon");
        setAvatarPack(getBaristaPresetById(latest.avatar.presetId).pack);
        setCartoonPresetId(latest.avatar.presetId);
        setCustomAvatarDataUrl("");
      }
      setDefaultProfileTitle(latest.defaults.defaultProfileTitle || "");
      setDefaultBeanId(latest.defaults.defaultBeanId || "");
      setDefaultDose(
        latest.defaults.defaultDose != null
          ? String(latest.defaults.defaultDose)
          : "18.0"
      );
      setDefaultYield(
        latest.defaults.defaultYield != null
          ? String(latest.defaults.defaultYield)
          : "36.0"
      );
      setApplyDefaultsOnSwitch(latest.defaults.applyDefaultsOnSwitch);
      setIsAdmin(latest.isAdmin);
      const ov = normalizeBaristaSoundOverride(latest.preferences.soundOverride);
      setSoundMode(ov?.mode || "inherit");
      setSoundPack(ov?.pack || "studio_glass");
      setSoundVolume(ov?.volume ?? 70);
    } else {
      setSavedAccount(null);
      setName("");
      const nextPreset = ((existingBaristas.length % 20) + 1) as BaristaCartoonPresetId;
      setAvatarMode("cartoon");
      setAvatarPack(getBaristaPresetById(nextPreset).pack);
      setCartoonPresetId(nextPreset);
      setCustomAvatarDataUrl("");
      setDefaultProfileTitle("");
      setDefaultBeanId("");
      setDefaultDose("18.0");
      setDefaultYield("36.0");
      setApplyDefaultsOnSwitch(true);
      setIsAdmin(existingBaristas.length === 0);
      setSoundMode("inherit");
      setSoundPack("studio_glass");
      setSoundVolume(70);
    }
  }, [isOpen, editingBarista?.id, editingBarista?.qrToken, editingBarista?.personId]);

  // Generate Mobile Companion Registration QR + ID QR preview
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const buildQrs = async () => {
      try {
        const session = await ensureCompanionSession();
        const companionUrl = buildCompanionShareUrl({
          hostIp: decaid.getGatewayLocalIp() || (typeof window !== "undefined" ? window.location.hostname : "localhost"),
          protocol: typeof window !== "undefined" ? window.location.protocol : "http:",
          fallbackHostname:
            typeof window !== "undefined" ? window.location.hostname : "localhost",
          webPort: typeof window !== "undefined" ? window.location.port : "27828",
          basePath: typeof window !== "undefined" ? window.location.pathname : "/",
          gatewayPort: decaid.getPort(),
          mode: "barista",
          nonce: session.nonce,
        });
        const qr = await QRCode.toDataURL(companionUrl, {
          margin: 1,
          width: 140,
          color: { dark: "#000000", light: "#ffffff" },
        });
        if (!cancelled) setCompanionQrUrl(qr);

        const activeToken = savedAccount?.qrToken;
        if (activeToken) {
          const idQr = await QRCode.toDataURL(activeToken, {
            margin: 1,
            width: 130,
            color: { dark: "#000000", light: "#ffffff" },
          });
          if (!cancelled) setBadgeQrUrl(idQr);
        } else {
          setBadgeQrUrl("");
        }
      } catch {}
    };
    void buildQrs();
    return () => {
      cancelled = true;
    };
  }, [isOpen, savedAccount?.qrToken]);

  if (!isOpen) return null;

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        rawImageRef.current = img;
        setRawImgSize({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
        setRawImageSrc(result);
        setCropZoom(1.2);
        setCropOffsetX(0);
        setCropOffsetY(0);
        setAvatarMode("image");
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const handleApplyCrop = () => {
    if (!rawImageRef.current) return;
    const cropped = renderCircularCroppedAvatar(
      rawImageRef.current,
      rawImgSize.w,
      rawImgSize.h,
      { zoom: cropZoom, offsetX: cropOffsetX, offsetY: cropOffsetY, outputSize: 160 }
    );
    setCustomAvatarDataUrl(cropped);
    setRawImageSrc(null);
  };

  const currentAvatar: BaristaAvatar =
    avatarMode === "image" && customAvatarDataUrl
      ? { kind: "image", dataUrl: customAvatarDataUrl }
      : { kind: "cartoon", presetId: cartoonPresetId };

  const commitSave = (shouldClose: boolean): BaristaAccount | null => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError("Please enter a barista name.");
      return null;
    }
    if (pin.trim() && !/^\d{4}$/.test(pin.trim())) {
      setFormError("Optional PIN must be exactly 4 digits.");
      return null;
    }

    let finalAvatar = currentAvatar;
    if (rawImageSrc && rawImageRef.current) {
      const cropped = renderCircularCroppedAvatar(
        rawImageRef.current,
        rawImgSize.w,
        rawImgSize.h,
        { zoom: cropZoom, offsetX: cropOffsetX, offsetY: cropOffsetY, outputSize: 160 }
      );
      setCustomAvatarDataUrl(cropped);
      setRawImageSrc(null);
      finalAvatar = { kind: "image", dataUrl: cropped };
    }

    const matchedProf = profiles.find(
      (p) => p.title.toLowerCase() === defaultProfileTitle.trim().toLowerCase()
    );
    const parsedDose = parseFloat(defaultDose);
    const parsedYield = parseFloat(defaultYield);

    const saved = onSave({
      id: savedAccount?.id || editingBarista?.id,
      name: trimmedName,
      avatar: finalAvatar,
      ...(pin.trim() ? { pin: pin.trim() } : {}),
      ...(clearPin ? { clearPin: true } : {}),
      defaultProfileId: matchedProf?.id,
      defaultProfileTitle: defaultProfileTitle.trim() || undefined,
      defaultBeanId: defaultBeanId || undefined,
      defaultDose: Number.isFinite(parsedDose) && parsedDose > 0 ? parsedDose : undefined,
      defaultYield: Number.isFinite(parsedYield) && parsedYield > 0 ? parsedYield : undefined,
      applyDefaultsOnSwitch,
      isAdmin,
      soundOverride:
        soundMode === "inherit"
          ? { mode: "inherit" }
          : soundMode === "muted"
          ? { mode: "muted" }
          : { mode: "custom", pack: soundPack, volume: soundVolume },
    });
    setSavedAccount(saved);
    if (shouldClose) onClose();
    return saved;
  };

  const handleDownloadIdPng = async () => {
    const account = savedAccount || commitSave(false);
    if (!account) return;
    const png = await generateIdentityQrPng({
      role: "barista",
      name: account.name,
      qrToken: account.qrToken,
      subtitle: account.defaults.defaultProfileTitle
        ? `Default: ${account.defaults.defaultProfileTitle}`
        : account.isAdmin
        ? "Administrator Barista"
        : "Barista",
      avatarDataUrl: resolveBaristaAvatarDataUrl(account.avatar),
      initials: account.initials,
      accentColor: account.accentColor,
    });
    downloadDataUrlPng(png.dataUrl, buildIdentityQrFilename(account.name));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-3xl bg-decent-surface border border-decent-border shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-decent-border/60 pb-3">
          <div className="flex items-center space-x-3">
            <BaristaAvatarBadge
              name={name || "New Barista"}
              avatar={currentAvatar}
              isAdmin={isAdmin}
              sizePx={44}
            />
            <div>
              <h2 className="text-base font-bold text-white">
                {editingBarista ? `Edit Barista — ${editingBarista.name}` : "Add New Barista"}
              </h2>
              <p className="text-[11px] text-decent-muted">
                Personal theme, presets, equipment overrides &amp; QR badge
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {formError && (
          <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Left 2 cols: Form & Avatar Picker */}
          <div className="md:col-span-2 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-decent-muted block mb-1">
                  Barista Name *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Idan"
                  className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] text-decent-muted block mb-1">
                  Optional 4-Digit PIN
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={pin}
                    onChange={(e) => {
                      setPin(e.target.value.replace(/\D/g, "").slice(0, 4));
                      setClearPin(false);
                    }}
                    placeholder={editingBarista?.pinHash ? "•••• (unchanged)" : "No PIN (1-tap)"}
                    className="flex-1 px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  {editingBarista?.pinHash && (
                    <button
                      type="button"
                      onClick={() => {
                        setClearPin(true);
                        setPin("");
                      }}
                      className={`px-2 py-2 rounded-xl text-[10px] font-bold border cursor-pointer ${
                        clearPin
                          ? "bg-rose-600 text-white border-rose-400"
                          : "bg-slate-800 text-slate-300 border-slate-700"
                      }`}
                    >
                      Remove PIN
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Avatar Mode Tabs */}
            <div className="p-3 rounded-2xl bg-decent-card border border-decent-border/70 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Badge Avatar
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarMode("cartoon");
                      setAvatarPack("dojo");
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      avatarMode === "cartoon" && avatarPack === "dojo"
                        ? "bg-amber-400 text-slate-950"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    Coffee Dojo (12)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarMode("cartoon");
                      setAvatarPack("zen");
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      avatarMode === "cartoon" && avatarPack === "zen"
                        ? "bg-teal-400 text-slate-950"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    Zen Masters (8)
                  </button>
                  <label className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer inline-flex items-center space-x-1">
                    <Upload className="w-3 h-3" />
                    <span>Upload Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {rawImageSrc ? (
                <div className="space-y-3 p-3 rounded-xl bg-slate-950/60 border border-slate-700">
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span className="flex items-center space-x-1 font-semibold">
                      <Move className="w-3.5 h-3.5 text-amber-400" />
                      <span>Drag image to center inside circle</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleApplyCrop}
                      className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center space-x-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Apply Crop</span>
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div
                      className="relative w-36 h-36 rounded-full overflow-hidden border-2 border-amber-400 bg-slate-900 cursor-move shrink-0 touch-none"
                      onPointerDown={(e) => {
                        dragStartRef.current = {
                          x: e.clientX,
                          y: e.clientY,
                          ox: cropOffsetX,
                          oy: cropOffsetY,
                        };
                      }}
                      onPointerMove={(e) => {
                        if (!dragStartRef.current) return;
                        const dx = (e.clientX - dragStartRef.current.x) / 60;
                        const dy = (e.clientY - dragStartRef.current.y) / 60;
                        setCropOffsetX(Math.max(-1, Math.min(1, dragStartRef.current.ox + dx)));
                        setCropOffsetY(Math.max(-1, Math.min(1, dragStartRef.current.oy + dy)));
                      }}
                      onPointerUp={() => {
                        dragStartRef.current = null;
                      }}
                    >
                      <img
                        src={rawImageSrc}
                        alt="Crop preview"
                        draggable={false}
                        className="w-full h-full object-cover pointer-events-none select-none"
                        style={{
                          transform: `translate(${cropOffsetX * 32}px, ${cropOffsetY * 32}px) scale(${cropZoom})`,
                        }}
                      />
                    </div>

                    <div className="flex-1 w-full space-y-2 text-[11px]">
                      <div className="flex items-center space-x-2">
                        <ZoomIn className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-slate-300 w-12">Zoom</span>
                        <input
                          type="range"
                          min={1}
                          max={3}
                          step={0.05}
                          value={cropZoom}
                          onChange={(e) => setCropZoom(parseFloat(e.target.value))}
                          className="flex-1 accent-amber-400"
                        />
                      </div>
                      <div className="flex items-center space-x-2">
                        <span className="text-slate-400 w-16">Pan X</span>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={cropOffsetX}
                          onChange={(e) => setCropOffsetX(parseFloat(e.target.value))}
                          className="flex-1 accent-amber-400"
                        />
                      </div>
                      <div className="flex items-center space-x-2">
                        <span className="text-slate-400 w-16">Pan Y</span>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={cropOffsetY}
                          onChange={(e) => setCropOffsetY(parseFloat(e.target.value))}
                          className="flex-1 accent-amber-400"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className={
                    avatarPack === "dojo"
                      ? "grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2"
                      : "grid grid-cols-2 sm:grid-cols-4 gap-2"
                  }
                >
                  {BARISTA_CARTOON_PRESETS.filter((p) => p.pack === avatarPack).map((preset) => {
                    const selected =
                      avatarMode === "cartoon" && cartoonPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setAvatarMode("cartoon");
                          setCartoonPresetId(preset.id);
                        }}
                        title={`${preset.label} (${preset.toolLabel})`}
                        className={`p-1.5 rounded-xl border flex flex-col items-center space-y-1 cursor-pointer transition-all ${
                          selected
                            ? avatarPack === "zen"
                              ? "bg-teal-500/20 border-teal-400 shadow"
                              : "bg-amber-500/20 border-amber-400 shadow"
                            : "bg-decent-dark border-decent-border hover:border-slate-500"
                        }`}
                      >
                        <BaristaAvatarBadge
                          name={preset.label}
                          avatar={{ kind: "cartoon", presetId: preset.id }}
                          sizePx={56}
                          accentColor={preset.ring}
                        />
                        <span className="text-[9.5px] font-semibold text-white truncate w-full text-center">
                          {preset.label}
                        </span>
                        <span
                          className={`text-[8.5px] truncate w-full text-center ${
                            avatarPack === "zen" ? "text-teal-300/80" : "text-amber-300/80"
                          }`}
                        >
                          {preset.toolLabel} · {preset.gender === "male" ? "♂" : "♀"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Brewing Defaults */}
            <div className="p-3 rounded-2xl bg-decent-card border border-decent-border/70 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Brewing Defaults on Switch
                </span>
                <label className="flex items-center space-x-2 cursor-pointer text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={applyDefaultsOnSwitch}
                    onChange={(e) => setApplyDefaultsOnSwitch(e.target.checked)}
                    className="rounded accent-amber-400"
                  />
                  <span>Auto-push default recipe to DE1</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-decent-muted block mb-1">
                    Default Profile
                  </label>
                  <select
                    value={defaultProfileTitle}
                    onChange={(e) => setDefaultProfileTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-xs text-white"
                  >
                    <option value="">Keep current profile</option>
                    {profiles.slice(0, 60).map((p) => (
                      <option key={p.id} value={p.title}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-decent-muted block mb-1">
                    Default Coffee Bean
                  </label>
                  <select
                    value={defaultBeanId}
                    onChange={(e) => setDefaultBeanId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-xs text-white"
                  >
                    <option value="">Keep current bean</option>
                    {beans
                      .filter((b) => !b.archived)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.roaster})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-decent-muted block mb-1">
                    Default Dose (g)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={defaultDose}
                    onChange={(e) => setDefaultDose(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-xs text-white"
                  />
                </div>

                <div>
                  <label className="text-[11px] text-decent-muted block mb-1">
                    Default Yield (g)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={defaultYield}
                    onChange={(e) => setDefaultYield(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-xs text-white"
                  />
                </div>
              </div>

              {existingBaristas.length > 0 && (
                <label className="flex items-center space-x-2 text-[11px] text-amber-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={isAdmin}
                    onChange={(e) => setIsAdmin(e.target.checked)}
                    className="rounded accent-amber-400"
                  />
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Designate as Administrator Barista (can remove tools globally)</span>
                </label>
              )}
            </div>

            {/* Per-Barista Tactile Sound Override */}
            <div className="p-3 rounded-2xl bg-decent-card border border-decent-border/70 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-sky-400" />
                  <span>Tactile Sound Profile</span>
                </span>
                <div className="inline-flex p-0.5 rounded-lg bg-decent-dark border border-decent-border text-[10.5px] font-bold">
                  {(
                    [
                      { id: "inherit", label: "Inherit Global" },
                      { id: "custom", label: "Custom" },
                      { id: "muted", label: "Muted" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-silent-click="true"
                      onClick={() => setSoundMode(opt.id)}
                      className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                        soundMode === opt.id
                          ? opt.id === "muted"
                            ? "bg-rose-600 text-white"
                            : "bg-sky-500 text-slate-950"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {soundMode === "custom" && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center pt-1">
                  <select
                    value={soundPack}
                    onChange={(e) => setSoundPack(e.target.value as SoundPackId)}
                    className="sm:col-span-5 px-2.5 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white"
                  >
                    {SOUND_PACKS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <div className="sm:col-span-5 flex items-center gap-2 text-[11px] text-slate-300">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={soundVolume}
                      onChange={(e) => setSoundVolume(Number(e.target.value))}
                      className="flex-1 accent-sky-400 cursor-pointer"
                    />
                    <span className="font-mono w-9 text-right">{soundVolume}%</span>
                  </div>
                  <button
                    type="button"
                    data-silent-click="true"
                    onClick={() =>
                      playSoundEvent("barista_load", {
                        packOverride: soundPack,
                        volumeOverride: soundVolume,
                        forceEnable: true,
                      })
                    }
                    className="sm:col-span-2 py-1.5 px-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    <span>Test</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Col: 2-Way QR (Companion Registration + Downloadable ID Badge PNG) */}
          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-decent-card border border-decent-border/70 flex flex-col items-center text-center space-y-2">
              <div className="flex items-center space-x-1.5 text-[11px] font-bold text-sky-300 uppercase tracking-wider">
                <Smartphone className="w-3.5 h-3.5" />
                <span>Phone Companion Setup</span>
              </div>
              <p className="text-[10px] text-decent-muted leading-snug">
                Scan with phone camera to enter name, crop photo &amp; register via Mobile Companion.
              </p>
              <div className="w-32 h-32 rounded-xl bg-white p-1.5 flex items-center justify-center">
                {companionQrUrl ? (
                  <img src={companionQrUrl} alt="Companion QR" className="w-full h-full" />
                ) : (
                  <span className="text-[10px] text-slate-500">Generating…</span>
                )}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-decent-card border border-decent-border/70 flex flex-col items-center text-center space-y-2">
              <div className="flex items-center space-x-1.5 text-[11px] font-bold text-amber-300 uppercase tracking-wider">
                <QrCode className="w-3.5 h-3.5" />
                <span>Barista ID Badge QR</span>
              </div>
              {badgeQrUrl ? (
                <div className="w-28 h-28 rounded-xl bg-white p-1.5 flex items-center justify-center">
                  <img src={badgeQrUrl} alt="Barista ID QR" className="w-full h-full" />
                </div>
              ) : (
                <div className="text-[10px] text-decent-muted py-3">
                  Save barista to generate downloadable QR badge (
                  <code>{buildIdentityQrFilename(name || "barista")}</code>)
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleDownloadIdPng()}
                className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download {buildIdentityQrFilename(name || "barista")}</span>
              </button>

              {(savedAccount?.personId || editingBarista?.personId) ? (
                <div className="text-[10px] font-mono text-sky-300 bg-sky-950/50 border border-sky-500/40 rounded-lg px-2 py-1">
                  Shared Person QR Linked (Barista + Drinker)
                </div>
              ) : onLinkBaristaAsCustomer && (savedAccount || editingBarista) ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = savedAccount || editingBarista;
                    if (target) onLinkBaristaAsCustomer(target);
                  }}
                  className="w-full py-1.5 px-2.5 rounded-xl bg-sky-900/50 hover:bg-sky-800/70 border border-sky-500/40 text-sky-200 font-bold text-[11px] cursor-pointer"
                >
                  Also Link as Drinker (Shared QR)
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-decent-border/60">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => commitSave(true)}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
          >
            {editingBarista ? "Save Barista" : "Create Barista"}
          </button>
        </div>
      </div>
    </div>
  );
};
