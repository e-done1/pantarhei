import React, { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  Coffee,
  User,
  Users,
  CheckCircle2,
  Upload,
  LogOut,
  ZoomIn,
  Move,
  Check,
  AlertTriangle,
  Sliders,
  Activity,
  Package,
  ArrowLeftRight,
  Camera,
  Download,
  Mail,
  Share2,
  Search,
  Star,
  Mic,
  MicOff,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Send,
  Volume2,
  VolumeX,
  Shield,
  History,
  Phone,
  QrCode,
  RefreshCw,
  Edit3,
  X,
  Archive,
} from "lucide-react";
import { resolveCompanionRoleAccess } from "../utils/companionRoles.ts";
import { APP_VERSION } from "../utils/appVersion.ts";
import { downloadBlob } from "../utils/domActions.ts";
import type { CompanionSelfCustomerSnapshot } from "../services/companionBridge.ts";
import type { CustomerProfile } from "../types/customer.ts";
import {
  SOUND_PREFS_STORE_KEY,
  loadSoundPreferences,
  normalizeSoundPreferences,
  playSoundEvent,
  primeSoundEngine,
  setActiveSoundPreferences,
  type SoundPreferences,
} from "../services/soundEngine.ts";
import { VOICE_COMMAND_TREE, type AiVoiceInputMode } from "../types/aiConfig.ts";
import type { VoiceChangeDiffItem } from "../utils/voiceCommandExecutor.ts";
import type {
  BaristaAvatar,
  BaristaAvatarPack,
  BaristaCartoonPresetId,
} from "../types/barista.ts";
import {
  CUSTOMER_DRINK_STYLE_LABELS,
  CUSTOMER_MILK_LABELS,
  type CustomerDrinkStyle,
  type CustomerMilkPreference,
} from "../types/customer.ts";
import {
  BARISTA_CARTOON_PRESETS,
  renderCircularCroppedAvatar,
} from "../utils/baristaAvatars.ts";
import { BaristaAvatarBadge } from "./BaristaAvatarBadge.tsx";
import {
  clearCompanionIdentity,
  compressImageToJpegBase64,
  getOrCreateCompanionDeviceId,
  loadCompanionIdentity,
  parseCompanionSearchParams,
  publishCompanionTransferPackage,
  readCompanionAck,
  readCompanionCatalogSnapshot,
  readCompanionLiveSnapshot,
  readCompanionTransferPackage,
  redeemDeviceLinkCode,
  renderSquareBagAvatar,
  saveCompanionIdentity,
  scrubCompanionUrlAddressBar,
  submitCompanionEvent,
  type CompanionCatalogSnapshot,
  type CompanionIdentityRecord,
  type CompanionLiveSnapshot,
  type CompanionMode,
  type CompanionRelayAck,
  type CompanionTab,
  type CompanionTransferPackage,
} from "../services/companionBridge.ts";
import { generateUUID } from "../types/bean.ts";

interface PantaRheiAndroidBridge {
  isAndroidWrapper?: () => boolean;
  startMicRecording?: () => void;
  stopMicRecording?: () => void;
  startSpeechRecognition?: (locale?: string) => void;
  captureCameraPhoto?: (target?: "front" | "back") => void;
  scanPairingQr?: () => void;
  speakFeedback?: (text: string) => void;
  saveTextFile?: (filename: string, mimeType: string, content: string, shareMode?: "save" | "email" | "share") => void;
  downloadUrlToDevice?: (url: string, suggestedFilename?: string, mimeType?: string) => void;
}

declare global {
  interface Window {
    PantaRheiAndroid?: PantaRheiAndroidBridge;
    __prOnAndroidAudio?: (base64: string, mimeType: string) => void;
    __prOnAndroidSpeech?: (transcript: string) => void;
    __prOnAndroidCameraPhoto?: (base64Jpeg: string, target: "front" | "back") => void;
  }
}

/**
 * Privacy-first Mobile Companion opened via `?view=companion`.
 * Intentionally NEVER renders tablet/Decaid IP addresses, ports, or host URLs.
 * Strictly read-only on Live extraction view (Start/Stop remains on DE1 per UL safety).
 */
export const MobileCompanionView: React.FC = () => {
  const initialParamsRef = useRef(
    typeof window !== "undefined"
      ? parseCompanionSearchParams(window.location.search)
      : { mode: "barista" as CompanionMode, nonce: "", gwPort: 8080 }
  );

  const internalOriginRef = useRef<string>(
    typeof window !== "undefined"
      ? `${window.location.protocol}//${window.location.hostname}:${initialParamsRef.current.gwPort}`
      : ""
  );

  const [deviceId] = useState<string>(() => getOrCreateCompanionDeviceId());
  const [identity, setIdentity] = useState<CompanionIdentityRecord | null>(() =>
    loadCompanionIdentity()
  );
  const [activeTab, setActiveTab] = useState<CompanionTab>(
    initialParamsRef.current.tab || (initialParamsRef.current.transferId ? "transfer" : "checkin")
  );
  const [personalQrUrl, setPersonalQrUrl] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  // Tactile Web Audio feedback on phone (mirrors tablet sound pack/volume when available)
  const COMPANION_SOUND_KEY = "pantarhei_companion_sound_enabled";
  const [phoneSoundEnabled, setPhoneSoundEnabled] = useState<boolean>(() => {
    try {
      return typeof localStorage === "undefined" || localStorage.getItem(COMPANION_SOUND_KEY) !== "false";
    } catch {
      return true;
    }
  });
  const [companionSoundPrefs, setCompanionSoundPrefs] = useState<SoundPreferences>(() =>
    loadSoundPreferences()
  );
  const prevLiveExtractingRef = useRef<boolean | null>(null);

  useEffect(() => {
    setActiveSoundPreferences({ ...companionSoundPrefs, enabled: phoneSoundEnabled });
  }, [companionSoundPrefs, phoneSoundEnabled]);

  useEffect(() => {
    let cancelled = false;
    const origin = internalOriginRef.current;
    if (!origin) return;
    fetch(`${origin}/api/v1/store/pantarhei/${SOUND_PREFS_STORE_KEY}`, { method: "GET" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data === "object") {
          setCompanionSoundPrefs(normalizeSoundPreferences(data as Partial<SoundPreferences>));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Global gesture priming & tactile tap feedback inside Mobile Companion
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onPrime = () => primeSoundEngine();
    const onVisChange = () => {
      if (document.visibilityState === "visible") primeSoundEngine();
    };
    const onClick = (ev: MouseEvent) => {
      const target =
        ev.target instanceof Element
          ? ev.target.closest('button:not(:disabled), a[href], [role="button"]:not([aria-disabled="true"])')
          : null;
      if (!target) return;
      if (target.hasAttribute("data-silent-click")) return;
      playSoundEvent("button_click");
    };
    document.addEventListener("pointerdown", onPrime, { capture: true, passive: true });
    document.addEventListener("touchstart", onPrime, { capture: true, passive: true });
    document.addEventListener("keydown", onPrime, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisChange);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("pointerdown", onPrime, true);
      document.removeEventListener("touchstart", onPrime, true);
      document.removeEventListener("keydown", onPrime, true);
      document.removeEventListener("visibilitychange", onVisChange);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  // Tablet snapshots (polled while phone companion is open)
  const [catalog, setCatalog] = useState<CompanionCatalogSnapshot | null>(null);
  const [live, setLive] = useState<CompanionLiveSnapshot | null>(null);
  const [incomingTransfer, setIncomingTransfer] = useState<CompanionTransferPackage | null>(null);

  // Shared / Barista / Drinker registration fields
  const [personRoles, setPersonRoles] = useState<"barista" | "customer" | "both">(
    initialParamsRef.current.mode === "customer" ? "customer" : "both"
  );
  const [personName, setPersonName] = useState("");
  const [baristaPin, setBaristaPin] = useState("");
  const [avatarMode, setAvatarMode] = useState<"cartoon" | "image">("cartoon");
  const [avatarPack, setAvatarPack] = useState<BaristaAvatarPack>("dojo");
  const [cartoonPresetId, setCartoonPresetId] = useState<BaristaCartoonPresetId>(1);
  const [customAvatarDataUrl, setCustomAvatarDataUrl] = useState("");
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [rawImgSize, setRawImgSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const rawImgRef = useRef<HTMLImageElement | null>(null);
  const [cropZoom, setCropZoom] = useState(1.2);
  const [cropOffsetX, setCropOffsetX] = useState(0);
  const [cropOffsetY, setCropOffsetY] = useState(0);

  const [custPhone, setCustPhone] = useState("");
  const [custDrink, setCustDrink] = useState<CustomerDrinkStyle>("flat_white");
  const [custMilk, setCustMilk] = useState<CustomerMilkPreference>("none");
  const [custNotes, setCustNotes] = useState("");

  // Planner state
  const [planBeanId, setPlanBeanId] = useState("");
  const [planProfileId, setPlanProfileId] = useState("");
  const [planDose, setPlanDose] = useState("18.0");
  const [planYield, setPlanYield] = useState("36.0");
  const [planGrind, setPlanGrind] = useState("");
  const [planWorkflowId, setPlanWorkflowId] = useState("");

  // Live post-shot review state
  const [reviewRating, setReviewRating] = useState("8.5");
  const [reviewTds, setReviewTds] = useState("");
  const [reviewNotes, setReviewNotes] = useState("");
  const [reviewTags, setReviewTags] = useState("");

  // Beans tab add/edit + camera bag avatar state
  const [editingBeanId, setEditingBeanId] = useState<string | null>(null);
  const [beanNameInput, setBeanNameInput] = useState("");
  const [beanRoasterInput, setBeanRoasterInput] = useState("");
  const [beanCountryInput, setBeanCountryInput] = useState("");
  const [beanProcessInput, setBeanProcessInput] = useState("Washed");
  const [beanDoseInput, setBeanDoseInput] = useState("18.0");
  const [beanYieldInput, setBeanYieldInput] = useState("38.0");
  const [beanGrindInput, setBeanGrindInput] = useState("4.0");
  const [beanWeightInput, setBeanWeightInput] = useState("250");
  const [beanNotesInput, setBeanNotesInput] = useState("");
  const [beanRegionInput, setBeanRegionInput] = useState("");
  const [beanFarmInput, setBeanFarmInput] = useState("");
  const [beanAltitudeInput, setBeanAltitudeInput] = useState("");
  const [beanVarietalInput, setBeanVarietalInput] = useState("");
  const [beanRoastDateInput, setBeanRoastDateInput] = useState("");
  const [beanScaInput, setBeanScaInput] = useState("");
  const [beanTastingNotesInput, setBeanTastingNotesInput] = useState("");
  const [beanBagPhotoUrl, setBeanBagPhotoUrl] = useState("");
  const [scanFrontJpegB64, setScanFrontJpegB64] = useState("");
  const [scanBackJpegB64, setScanBackJpegB64] = useState("");
  const [isScanningBagLabel, setIsScanningBagLabel] = useState(false);

  // Voice Cockpit Control & Verify/Rollback Card state
  const isAndroidWrapper =
    typeof window !== "undefined" && Boolean(window.PantaRheiAndroid?.isAndroidWrapper?.());
  const [voiceInputMode, setVoiceInputMode] = useState<AiVoiceInputMode>("audio_direct");
  const [voiceTextInput, setVoiceTextInput] = useState("");
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [showVoiceCommandTree, setShowVoiceCommandTree] = useState(false);
  const [pendingVerifyBatch, setPendingVerifyBatch] = useState<{
    txId: string;
    interpretedText: string;
    diffs: VoiceChangeDiffItem[];
  } | null>(null);

  const isSyncingSnapshotsRef = useRef(false);
  const hasSyncedVoiceModeRef = useRef(false);
  const plannerDirtyRef = useRef(false);
  const speechRecRef = useRef<any>(null);
  const sendVoiceCommandRef = useRef<
    ((payload: {
      transcript?: string;
      audioBase64?: string;
      audioMimeType?: string;
      inputMode: AiVoiceInputMode;
    }) => Promise<void>) | null
  >(null);

  const resetBeanForm = () => {
    setEditingBeanId(null);
    setBeanNameInput("");
    setBeanRoasterInput("");
    setBeanCountryInput("");
    setBeanProcessInput("Washed");
    setBeanDoseInput("18.0");
    setBeanYieldInput("38.0");
    setBeanGrindInput("4.0");
    setBeanWeightInput("250");
    setBeanNotesInput("");
    setBeanRegionInput("");
    setBeanFarmInput("");
    setBeanAltitudeInput("");
    setBeanVarietalInput("");
    setBeanRoastDateInput("");
    setBeanScaInput("");
    setBeanTastingNotesInput("");
    setBeanBagPhotoUrl("");
    setScanFrontJpegB64("");
    setScanBackJpegB64("");
  };

  // Transfer tab state
  const [shotQuery, setShotQuery] = useState("");
  const [expandedShotId, setExpandedShotId] = useState<string | null>(null);
  const [manualTxCode, setManualTxCode] = useState(initialParamsRef.current.transferId || "");

  // One-time tablet link code state (sync existing ID into APK / Chrome / Safari without exposing users)
  const [linkCodeInput, setLinkCodeInput] = useState(initialParamsRef.current.linkCode || "");
  const [isRedeemingLinkCode, setIsRedeemingLinkCode] = useState(false);

  const handleRedeemLinkCode = async (overrideCode?: string) => {
    const raw = (overrideCode ?? linkCodeInput).trim();
    if (!raw) {
      setErrorMessage("Enter the 6-character code generated on the tablet.");
      return;
    }
    setIsRedeemingLinkCode(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await redeemDeviceLinkCode(raw, deviceId, {
        gatewayOrigin: internalOriginRef.current,
      });
      if (!res.ok) {
        setErrorMessage(res.error);
        return;
      }
      setIdentity(res.identity);
      setLinkCodeInput("");
      setStatusMessage(`Linked as ${res.identity.name}!`);
      try {
        const event =
          res.identity.role === "both"
            ? {
                eventId: generateUUID(),
                nonce: initialParamsRef.current.nonce,
                deviceId,
                createdAt: Date.now(),
                type: "dual_checkin" as const,
                payload: {
                  qrToken: res.identity.qrToken,
                  role: "both" as const,
                },
              }
            : res.identity.role === "barista"
            ? {
                eventId: generateUUID(),
                nonce: initialParamsRef.current.nonce,
                deviceId,
                createdAt: Date.now(),
                type: "barista_checkin" as const,
                payload: {
                  baristaId: res.identity.baristaId || res.identity.entityId,
                  qrToken: res.identity.qrToken,
                },
              }
            : {
                eventId: generateUUID(),
                nonce: initialParamsRef.current.nonce,
                deviceId,
                createdAt: Date.now(),
                type: "customer_checkin" as const,
                payload: {
                  customerId: res.identity.customerId || res.identity.entityId,
                  qrToken: res.identity.qrToken,
                },
              };
        await submitCompanionEvent(event, internalOriginRef.current);
      } catch {}
    } finally {
      setIsRedeemingLinkCode(false);
    }
  };

  useEffect(() => {
    const lc = initialParamsRef.current.linkCode;
    if (lc) {
      void handleRedeemLinkCode(lc);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Android Install App (PWA beforeinstallprompt / APK / Add to Home Screen)
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [apkAvailable, setApkAvailable] = useState(false);
  const [installBannerDismissed, setInstallBannerDismissed] = useState(false);
  const isAndroidBrowser =
    typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent || "");
  const isStandaloneApp =
    isAndroidWrapper ||
    (typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(display-mode: standalone)")?.matches));

  // Drinker profile editing state (inside Check-In tab)
  const [showProfileEdit, setShowProfileEdit] = useState(false);
  const [selfCustomerProfile, setSelfCustomerProfile] = useState<CompanionSelfCustomerSnapshot | null>(null);
  const [editProfName, setEditProfName] = useState("");
  const [editProfPhone, setEditProfPhone] = useState("");
  const [editProfDrink, setEditProfDrink] = useState<CustomerDrinkStyle>("espresso");
  const [editProfMilk, setEditProfMilk] = useState<CustomerMilkPreference>("none");
  const [editProfNotes, setEditProfNotes] = useState("");

  // Drinker personal history filter
  const [myDrinksQuery, setMyDrinksQuery] = useState("");

  // Admin Barista state (full drinker details + phone numbers + backup exports)
  const [adminCustomers, setAdminCustomers] = useState<CustomerProfile[]>([]);
  const [adminCustomerQuery, setAdminCustomerQuery] = useState("");
  const [isLoadingAdminCustomers, setIsLoadingAdminCustomers] = useState(false);
  const [isExportingAdminBackup, setIsExportingAdminBackup] = useState(false);

  const roleAccess = useMemo(
    () => resolveCompanionRoleAccess(identity, catalog),
    [identity, catalog]
  );

  // Dynamically register Companion web app manifest & capture Android install prompt
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    let addedLink: HTMLLinkElement | null = null;
    if (!document.querySelector('link[rel="manifest"]')) {
      const link = document.createElement("link");
      link.rel = "manifest";
      link.href = "./companion-manifest.webmanifest";
      document.head.appendChild(link);
      addedLink = link;
    }

    const onBeforeInstall = (ev: Event) => {
      ev.preventDefault();
      setDeferredInstallPrompt(ev);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    if (isAndroidBrowser && !isStandaloneApp && typeof fetch === "function") {
      fetch("./downloads/pantarhei-companion.apk", { method: "HEAD" })
        .then((res) => setApkAvailable(res.ok))
        .catch(() => setApkAvailable(false));
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      if (addedLink) addedLink.remove();
    };
  }, [isAndroidBrowser, isStandaloneApp]);

  // Keep activeTab strictly within the signed-in role's allowed tabs
  useEffect(() => {
    if (
      initialParamsRef.current.transferId &&
      roleAccess.isBarista &&
      activeTab === "transfer"
    ) {
      return;
    }
    if (!roleAccess.allowedTabs.includes(activeTab)) {
      setActiveTab(roleAccess.allowedTabs[0] || "checkin");
    }
  }, [roleAccess.allowedTabs, roleAccess.isBarista, activeTab]);

  const loadAdminCustomers = async () => {
    const origin = internalOriginRef.current;
    if (!origin) return;
    setIsLoadingAdminCustomers(true);
    try {
      const res = await fetch(`${origin}/api/v1/store/pantarhei/customers_v1`, {
        method: "GET",
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setAdminCustomers(data as CustomerProfile[]);
        }
      }
    } catch {
      setErrorMessage("Could not load drinker directory from tablet.");
    } finally {
      setIsLoadingAdminCustomers(false);
    }
  };

  useEffect(() => {
    if (activeTab === "admin" && roleAccess.isAdminBarista) {
      void loadAdminCustomers();
    }
  }, [activeTab, roleAccess.isAdminBarista]);

  // Pre-fill Edit My Profile form from sanitized ACK selfCustomer (or admin directory if Admin Barista).
  // Never fetch the global customers_v1 directory for non-admin drinkers (privacy).
  useEffect(() => {
    if (!showProfileEdit || !identity) return;
    const match =
      selfCustomerProfile &&
      (selfCustomerProfile.id === identity.customerId ||
        selfCustomerProfile.id === identity.entityId)
        ? selfCustomerProfile
        : roleAccess.isAdminBarista
        ? adminCustomers.find(
            (c) =>
              c.id === identity.customerId ||
              (identity.qrToken && c.qrToken === identity.qrToken)
          )
        : undefined;
    if (match) {
      setEditProfName(match.fullName || identity.name || "");
      setEditProfPhone(match.phone || "");
      setEditProfDrink(match.defaultDrinkStyle || "espresso");
      setEditProfMilk(match.milkPreference || "none");
      setEditProfNotes(match.notes || "");
    } else {
      setEditProfName(identity.name || "");
    }
  }, [showProfileEdit, identity?.customerId, identity?.entityId, identity?.qrToken, identity?.name, selfCustomerProfile, roleAccess.isAdminBarista, adminCustomers]);

  const handleSaveMyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity) return;
    if (!editProfName.trim()) {
      setErrorMessage("Enter your name.");
      return;
    }
    setIsSending(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const eventId = generateUUID();
      await submitCompanionEvent(
        {
          eventId,
          nonce: initialParamsRef.current.nonce,
          deviceId,
          createdAt: Date.now(),
          type: "update_customer_profile",
          payload: {
            customerId: identity.customerId || identity.entityId,
            qrToken: identity.qrToken,
            fullName: editProfName.trim(),
            phone: editProfPhone.trim(),
            defaultDrinkStyle: editProfDrink,
            milkPreference: editProfMilk,
            notes: editProfNotes.trim(),
          },
        },
        internalOriginRef.current
      );
      const ack = await awaitAckOrFallback(eventId, identity);
      if (ack && ack.status !== "rejected") {
        setShowProfileEdit(false);
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleAdminExportBackup = async (kind: "settings" | "full", viaEmail: boolean) => {
    const origin = internalOriginRef.current;
    if (!origin) return;
    setIsExportingAdminBackup(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const storeRes = await fetch(`${origin}/api/v1/store/pantarhei?full=1`);
      const kvRaw = storeRes.ok ? ((await storeRes.json()) as Record<string, unknown>) : {};
      // Strip volatile companion relay keys and any sensitive credentials
      const cleanKv: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(kvRaw || {})) {
        if (k.startsWith("companion_")) continue;
        if (k === "baristas_v1" && Array.isArray(v)) {
          cleanKv[k] = v.map((b: any) => {
            const { pinHash: _ph, ...rest } = b || {};
            return rest;
          });
        } else if (k === "ai_config_v1" && v && typeof v === "object") {
          const copy = { ...(v as Record<string, unknown>) };
          delete copy["gemini" + "ApiKey"];
          cleanKv[k] = copy;
        } else {
          cleanKv[k] = v;
        }
      }

      const dateTag = new Date().toISOString().slice(0, 10);
      const exportId = `backup-${dateTag.replace(/-/g, "")}-${Date.now().toString(36)}`;
      const settingsPayload = {
        headerConfig: cleanKv["header_config_v1"] || {},
        clockPaletteId: String(cleanKv["clock_palette_id"] || "amber"),
        fluidEnabled: Boolean(cleanKv["fluid_enabled"]),
        screensaverConfig: cleanKv["screensaver_config_v1"] || {},
        cockpitConfigs: {
          coffee: cleanKv["coffee_config_v1"] || {},
          steam: cleanKv["steam_config_v1"] || {},
          water: cleanKv["water_config_v1"] || {},
          maintenance: cleanKv["maintenance_config_v1"] || {},
        },
        scaleConfig: { autoTareShot: true, autoTareCup: false },
        deviceConfig: { host: "", port: 8080, dontShowStartupModal: true },
        pluginSettings: cleanKv,
        ...(Array.isArray(cleanKv["baristas_v1"]) ? { baristas: cleanKv["baristas_v1"] } : {}),
        ...(Array.isArray(cleanKv["customers_v1"]) ? { customers: cleanKv["customers_v1"] } : {}),
      };
      if (kind === "settings") {
        const payload = {
          format: "pantarhei_backup",
          version: 1,
          id: exportId,
          type: "settings",
          createdAt: new Date().toISOString(),
          appVersion: APP_VERSION,
          settings: settingsPayload,
        };
        await handleShareOrMailData(
          "Settings Backup",
          `pantarhei-settings-${dateTag}.json`,
          payload,
          viaEmail ? "email" : "save"
        );
        setStatusMessage(viaEmail ? "Settings backup prepared for email." : "Settings backup downloaded.");
        return;
      }

      const [beansRes, profilesRes, shotsRes] = await Promise.all([
        fetch(`${origin}/api/v1/beans?includeArchived=true`).catch(() => null),
        fetch(`${origin}/api/v1/profiles`).catch(() => null),
        fetch(`${origin}/api/v1/shots?limit=200`).catch(() => null),
      ]);
      const payload = {
        format: "pantarhei_backup",
        version: 1,
        id: exportId,
        type: "full",
        createdAt: new Date().toISOString(),
        appVersion: APP_VERSION,
        settings: settingsPayload,
        data: {
          beans: beansRes && beansRes.ok ? await beansRes.json() : [],
          profiles: profilesRes && profilesRes.ok ? await profilesRes.json() : [],
          shots: shotsRes && shotsRes.ok ? await shotsRes.json() : [],
          ...(Array.isArray(cleanKv["baristas_v1"]) ? { baristas: cleanKv["baristas_v1"] } : {}),
          ...(Array.isArray(cleanKv["customers_v1"]) ? { customers: cleanKv["customers_v1"] } : {}),
        },
      };
      await handleShareOrMailData(
        "Full Backup",
        `pantarhei-full-backup-${dateTag}.json`,
        payload,
        viaEmail ? "email" : "save"
      );
      setStatusMessage(viaEmail ? "Full backup prepared for email." : "Full backup downloaded.");
    } catch {
      setErrorMessage("Could not export backup from tablet.");
    } finally {
      setIsExportingAdminBackup(false);
    }
  };

  useEffect(() => {
    scrubCompanionUrlAddressBar();
  }, []);

  useEffect(() => {
    if (!identity?.qrToken) {
      setPersonalQrUrl("");
      return;
    }
    QRCode.toDataURL(identity.qrToken, {
      margin: 2,
      width: 320,
      errorCorrectionLevel: "L",
      color: { dark: "#000000", light: "#ffffff" },
    })
      .then(setPersonalQrUrl)
      .catch(() => {});
  }, [identity?.qrToken]);

  // Poll tablet catalog and live telemetry snapshots
  useEffect(() => {
    let active = true;
    const syncSnapshots = async () => {
      if (isSyncingSnapshotsRef.current) return;
      isSyncingSnapshotsRef.current = true;
      try {
        const [cat, liveSnap] = await Promise.all([
          readCompanionCatalogSnapshot(internalOriginRef.current),
          readCompanionLiveSnapshot(internalOriginRef.current),
        ]);
        if (!active) return;
        if (cat) {
          setCatalog(cat);
          if (!hasSyncedVoiceModeRef.current && cat.aiVoiceMode) {
            setVoiceInputMode(cat.aiVoiceMode);
            hasSyncedVoiceModeRef.current = true;
          }
          if (!plannerDirtyRef.current) {
            setPlanBeanId((prev) => prev || cat.activeBeanId || "");
            setPlanProfileId((prev) => prev || cat.activeProfileId || "");
            setPlanDose((prev) =>
              prev === "18.0" && cat.activeDose ? cat.activeDose.toFixed(1) : prev
            );
            setPlanYield((prev) =>
              prev === "36.0" && cat.activeTargetYield ? cat.activeTargetYield.toFixed(1) : prev
            );
            setPlanGrind((prev) => prev || cat.activeGrind || "");
            setPlanWorkflowId((prev) => prev || cat.activeWorkflowId || "");
          }
        }
        if (liveSnap) setLive(liveSnap);
      } finally {
        isSyncingSnapshotsRef.current = false;
      }
    };
    void syncSnapshots();
    const pollMs = activeTab === "live" ? 700 : 2500;
    const timer = window.setInterval(() => void syncSnapshots(), pollMs);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeTab]);

  // Load any shared backup/profile package addressed via ?tx=<id>
  useEffect(() => {
    const tx = initialParamsRef.current.transferId;
    if (!tx) return;
    void readCompanionTransferPackage(tx, internalOriginRef.current).then((pkg) => {
      if (pkg) setIncomingTransfer(pkg);
    });
  }, []);

  const awaitAckOrFallback = async (
    eventId: string,
    fallbackIdentity?: CompanionIdentityRecord,
    maxPolls = 14
  ): Promise<CompanionRelayAck | null> => {
    for (let i = 0; i < maxPolls; i++) {
      await new Promise((r) => setTimeout(r, 350));
      const ack = await readCompanionAck(eventId, internalOriginRef.current);
      if (ack) {
        if (ack.status === "rejected") {
          setErrorMessage(ack.message);
          return ack;
        }
        if (fallbackIdentity) {
          const confirmed: CompanionIdentityRecord = {
            deviceId,
            role: ack.role || fallbackIdentity.role,
            entityId: ack.entityId || fallbackIdentity.entityId,
            baristaId: ack.baristaId || fallbackIdentity.baristaId,
            customerId: ack.customerId || fallbackIdentity.customerId,
            personId: ack.personId || fallbackIdentity.personId,
            name: ack.name || fallbackIdentity.name,
            qrToken: ack.qrToken || fallbackIdentity.qrToken,
            updatedAt: Date.now(),
          };
          saveCompanionIdentity(confirmed);
          setIdentity(confirmed);
        }
        if (ack.selfCustomer) {
          setSelfCustomerProfile(ack.selfCustomer);
        }
        setStatusMessage(ack.message);
        return ack;
      }
    }
    if (fallbackIdentity) {
      saveCompanionIdentity(fallbackIdentity);
      setIdentity(fallbackIdentity);
    }
    setStatusMessage("Sent to espresso bar!");
    return null;
  };

  // Clear pending Verify/Rollback card cleanly if DE1 starts extracting ([D3=A])
  useEffect(() => {
    const isExt = Boolean(live?.isExtracting);
    const prev = prevLiveExtractingRef.current;
    if (prev === false && isExt) {
      playSoundEvent("shot_start");
    } else if (prev === true && !isExt) {
      playSoundEvent("shot_end");
    }
    prevLiveExtractingRef.current = isExt;
    if (live?.isExtracting && pendingVerifyBatch) {
      setPendingVerifyBatch(null);
    }
  }, [live?.isExtracting, pendingVerifyBatch]);

  const sendVoiceCommandToTablet = async (payload: {
    transcript?: string;
    audioBase64?: string;
    audioMimeType?: string;
    inputMode: AiVoiceInputMode;
  }) => {
    if (live?.isExtracting) {
      setErrorMessage("DE1 is actively extracting — voice changes paused until shot ends.");
      return;
    }
    setIsSending(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const eventId = generateUUID();
      await submitCompanionEvent(
        {
          eventId,
          nonce: initialParamsRef.current.nonce,
          deviceId,
          createdAt: Date.now(),
          type: "voice_command",
          payload,
        },
        internalOriginRef.current
      );
      const ack = await awaitAckOrFallback(eventId, undefined, 30);
      if (ack && ack.status === "applied" && ack.voiceTxId) {
        setPendingVerifyBatch({
          txId: ack.voiceTxId,
          interpretedText: ack.interpretedText || payload.transcript || "Voice command",
          diffs: ack.diffs || [],
        });
        window.PantaRheiAndroid?.speakFeedback?.(ack.message);
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleVerifyOrRollbackVoiceBatch = async (action: "verify" | "rollback") => {
    if (!pendingVerifyBatch) return;
    setIsSending(true);
    setErrorMessage(null);
    try {
      const eventId = generateUUID();
      await submitCompanionEvent(
        {
          eventId,
          nonce: initialParamsRef.current.nonce,
          deviceId,
          createdAt: Date.now(),
          type: action === "verify" ? "verify_voice_batch" : "rollback_voice_batch",
          payload: { txId: pendingVerifyBatch.txId },
        },
        internalOriginRef.current
      );
      await awaitAckOrFallback(eventId);
      setPendingVerifyBatch(null);
    } finally {
      setIsSending(false);
    }
  };

  const handleTriggerNativeMic = () => {
    if (isAndroidWrapper) {
      if (voiceInputMode === "stt_text" && window.PantaRheiAndroid?.startSpeechRecognition) {
        setIsRecordingVoice(true);
        window.PantaRheiAndroid.startSpeechRecognition("en-US");
        return;
      }
      if (isRecordingVoice) {
        setIsRecordingVoice(false);
        window.PantaRheiAndroid?.stopMicRecording?.();
      } else {
        setIsRecordingVoice(true);
        window.PantaRheiAndroid?.startMicRecording?.();
      }
      return;
    }

    // Fallback inside standard browser on localhost/HTTPS
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (typeof SpeechRec === "function") {
      try {
        try {
          speechRecRef.current?.abort?.();
        } catch {}
        const rec = new SpeechRec();
        speechRecRef.current = rec;
        rec.interimResults = false;
        rec.onresult = (ev: any) => {
          const text = String(ev?.results?.[0]?.[0]?.transcript || "").trim();
          setIsRecordingVoice(false);
          if (text) {
            setVoiceTextInput(text);
            void sendVoiceCommandToTablet({ transcript: text, inputMode: "stt_text" });
          }
        };
        rec.onerror = () => {
          setIsRecordingVoice(false);
          setErrorMessage("Browser mic requires HTTPS or keyboard dictation — type or dictate in the box.");
        };
        rec.onend = () => {
          setIsRecordingVoice(false);
          if (speechRecRef.current === rec) {
            speechRecRef.current = null;
          }
        };
        setIsRecordingVoice(true);
        rec.start();
        return;
      } catch {}
    }
    setErrorMessage("Tap the text box and use your phone keyboard mic, or use the Android Companion APK.");
  };

  sendVoiceCommandRef.current = sendVoiceCommandToTablet;

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.__prOnAndroidAudio = (base64: string, mimeType: string) => {
      setIsRecordingVoice(false);
      if (base64) {
        void sendVoiceCommandRef.current?.({
          audioBase64: base64,
          audioMimeType: mimeType || "audio/mp4",
          inputMode: "audio_direct",
        });
      }
    };
    window.__prOnAndroidSpeech = (transcript: string) => {
      setIsRecordingVoice(false);
      if (transcript?.trim()) {
        setVoiceTextInput(transcript.trim());
        void sendVoiceCommandRef.current?.({
          transcript: transcript.trim(),
          inputMode: "stt_text",
        });
      }
    };
    window.__prOnAndroidCameraPhoto = (base64Jpeg: string, target: "front" | "back") => {
      if (!base64Jpeg) return;
      if (target === "back") {
        setScanBackJpegB64(base64Jpeg);
        setStatusMessage("Back label photo captured for AI scan.");
      } else {
        setScanFrontJpegB64(base64Jpeg);
        setBeanBagPhotoUrl(`data:image/jpeg;base64,${base64Jpeg}`);
        setStatusMessage("Front label photo captured.");
      }
    };
    return () => {
      try {
        speechRecRef.current?.abort?.();
      } catch {}
      speechRecRef.current = null;
      delete window.__prOnAndroidAudio;
      delete window.__prOnAndroidSpeech;
      delete window.__prOnAndroidCameraPhoto;
    };
  }, []);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => {
      setErrorMessage("Could not read image file.");
    };
    reader.onload = () => {
      const src = String(reader.result || "");
      const img = new Image();
      img.onerror = () => {
        setErrorMessage("Unsupported or corrupted image file.");
      };
      img.onload = () => {
        rawImgRef.current = img;
        setRawImgSize({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
        setRawImageSrc(src);
        setCropZoom(1.2);
        setCropOffsetX(0);
        setCropOffsetY(0);
        setAvatarMode("image");
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const handleApplyCrop = () => {
    if (!rawImgRef.current) return;
    const cropped = renderCircularCroppedAvatar(
      rawImgRef.current,
      rawImgSize.w,
      rawImgSize.h,
      { zoom: cropZoom, offsetX: cropOffsetX, offsetY: cropOffsetY, outputSize: 160 }
    );
    setCustomAvatarDataUrl(cropped);
    setRawImageSrc(null);
  };

  const handleRegisterPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (!personName.trim()) {
      setErrorMessage("Enter your name.");
      return;
    }

    let avatar: BaristaAvatar =
      avatarMode === "image" && customAvatarDataUrl
        ? { kind: "image", dataUrl: customAvatarDataUrl }
        : { kind: "cartoon", presetId: cartoonPresetId };

    if (rawImageSrc && rawImgRef.current) {
      const cropped = renderCircularCroppedAvatar(
        rawImgRef.current,
        rawImgSize.w,
        rawImgSize.h,
        { zoom: cropZoom, offsetX: cropOffsetX, offsetY: cropOffsetY, outputSize: 160 }
      );
      setCustomAvatarDataUrl(cropped);
      setRawImageSrc(null);
      avatar = { kind: "image", dataUrl: cropped };
    }

    setIsSending(true);
    try {
      const eventId = generateUUID();
      await submitCompanionEvent(
        {
          eventId,
          nonce: initialParamsRef.current.nonce,
          deviceId,
          createdAt: Date.now(),
          type: "register_person",
          payload: {
            name: personName.trim(),
            ...(custPhone.trim() ? { phone: custPhone.trim() } : {}),
            ...(baristaPin.trim() ? { pin: baristaPin.trim() } : {}),
            avatar,
            defaultDrinkStyle: custDrink,
            milkPreference: custMilk,
            ...(custNotes.trim() ? { notes: custNotes.trim() } : {}),
            roles: personRoles,
            activateAs: personRoles,
          },
        },
        internalOriginRef.current
      );

      const ack = await awaitAckOrFallback(eventId, undefined, 16);
      if (ack && ack.status !== "rejected" && ack.qrToken) {
        const confirmed: CompanionIdentityRecord = {
          deviceId,
          role: ack.role || personRoles,
          entityId: ack.entityId || deviceId,
          baristaId: ack.baristaId,
          customerId: ack.customerId,
          personId: ack.personId,
          name: ack.name || personName.trim(),
          qrToken: ack.qrToken,
          updatedAt: Date.now(),
        };
        saveCompanionIdentity(confirmed);
        setIdentity(confirmed);
        if (confirmed.role === "customer") {
          playSoundEvent("drinker_load");
        } else {
          playSoundEvent("barista_load");
        }
      } else if (!ack) {
        setStatusMessage("Registration sent to tablet — waiting for confirmation.");
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleReturningCheckIn = async (checkInRole: "barista" | "customer" | "both") => {
    if (!identity) return;
    setIsSending(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const eventId = generateUUID();
      if (identity.qrToken.startsWith("pr:p:") || checkInRole === "both") {
        await submitCompanionEvent(
          {
            eventId,
            nonce: initialParamsRef.current.nonce,
            deviceId,
            createdAt: Date.now(),
            type: "dual_checkin",
            payload: { qrToken: identity.qrToken, role: checkInRole },
          },
          internalOriginRef.current
        );
      } else if (checkInRole === "barista") {
        await submitCompanionEvent(
          {
            eventId,
            nonce: initialParamsRef.current.nonce,
            deviceId,
            createdAt: Date.now(),
            type: "barista_checkin",
            payload: { baristaId: identity.baristaId || identity.entityId, qrToken: identity.qrToken },
          },
          internalOriginRef.current
        );
      } else {
        await submitCompanionEvent(
          {
            eventId,
            nonce: initialParamsRef.current.nonce,
            deviceId,
            createdAt: Date.now(),
            type: "customer_checkin",
            payload: { customerId: identity.customerId || identity.entityId, qrToken: identity.qrToken },
          },
          internalOriginRef.current
        );
      }
      const ack = await awaitAckOrFallback(eventId, identity);
      if (ack && ack.status !== "rejected") {
        if (checkInRole === "customer") {
          playSoundEvent("drinker_load");
        } else {
          playSoundEvent("barista_load");
        }
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleSendRecipePlan = async () => {
    if (live?.isExtracting) {
      setErrorMessage("Espresso extraction in progress — wait until shot finishes.");
      return;
    }
    setIsSending(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const eventId = generateUUID();
      await submitCompanionEvent(
        {
          eventId,
          nonce: initialParamsRef.current.nonce,
          deviceId,
          createdAt: Date.now(),
          type: "plan_recipe",
          payload: {
            ...(planBeanId ? { beanId: planBeanId } : {}),
            ...(planProfileId ? { profileId: planProfileId } : {}),
            ...(Number.isFinite(Number(planDose)) ? { dose: Number(planDose) } : {}),
            ...(Number.isFinite(Number(planYield)) ? { targetYield: Number(planYield) } : {}),
            ...(planGrind.trim() ? { grind: planGrind.trim() } : {}),
            ...(planWorkflowId ? { workflowId: planWorkflowId } : {}),
          },
        },
        internalOriginRef.current
      );
      const ack = await awaitAckOrFallback(eventId);
      if (ack && ack.status !== "rejected") {
        plannerDirtyRef.current = false;
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmitShotReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetShotId = live?.latestCompletedShotId || catalog?.recentShots?.[0]?.id;
    if (!targetShotId) {
      setErrorMessage("No completed shot found to review yet.");
      return;
    }
    setIsSending(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const eventId = generateUUID();
      const parsedTags = reviewTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      await submitCompanionEvent(
        {
          eventId,
          nonce: initialParamsRef.current.nonce,
          deviceId,
          createdAt: Date.now(),
          type: "review_shot",
          payload: {
            shotId: targetShotId,
            ...(Number.isFinite(Number(reviewRating)) ? { rating: Number(reviewRating) } : {}),
            ...(reviewTds.trim() && Number.isFinite(Number(reviewTds))
              ? { tds: Number(reviewTds) }
              : {}),
            ...(reviewNotes.trim() ? { notes: reviewNotes.trim() } : {}),
            ...(parsedTags.length > 0 ? { tasteTags: parsedTags } : {}),
          },
        },
        internalOriginRef.current
      );
      const ack = await awaitAckOrFallback(eventId);
      if (ack && ack.status !== "rejected") {
        plannerDirtyRef.current = false;
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleBagPhotoPicked = async (e: React.ChangeEvent<HTMLInputElement>, target: "front" | "back" = "front") => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const [croppedUrl, scanJpeg] = await Promise.all([
        target === "front" ? renderSquareBagAvatar(file, 224, 0.78) : Promise.resolve(""),
        compressImageToJpegBase64(file, 1024, 0.8),
      ]);
      if (target === "front") {
        setBeanBagPhotoUrl(croppedUrl);
        setScanFrontJpegB64(scanJpeg);
        setStatusMessage("Front bag photo cropped (ready for Save or AI Label Scan).");
      } else {
        setScanBackJpegB64(scanJpeg);
        setStatusMessage("Back label photo ready for AI scan.");
      }
    } catch {
      setErrorMessage("Could not process bag photo.");
    }
  };

  const handleAiScanBagLabel = async () => {
    if (!scanFrontJpegB64) {
      setErrorMessage("Snap or pick a Front bag photo first.");
      return;
    }
    setIsScanningBagLabel(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const eventId = generateUUID();
      await submitCompanionEvent(
        {
          eventId,
          nonce: initialParamsRef.current.nonce,
          deviceId,
          createdAt: Date.now(),
          type: "scan_bean_label",
          payload: {
            frontImageBase64: scanFrontJpegB64,
            ...(scanBackJpegB64 ? { backImageBase64: scanBackJpegB64 } : {}),
            ...(beanBagPhotoUrl ? { bagImageDataUrl: beanBagPhotoUrl } : {}),
          },
        },
        internalOriginRef.current
      );
      const ack = await awaitAckOrFallback(eventId, undefined, 30);
      const draft = ack?.scannedBeanDraft;
      if (draft) {
        if (draft.name) setBeanNameInput(draft.name);
        if (draft.roaster) setBeanRoasterInput(draft.roaster);
        if (draft.countryOfOrigin) setBeanCountryInput(draft.countryOfOrigin);
        if (draft.region) setBeanRegionInput(draft.region);
        if (draft.farm) setBeanFarmInput(draft.farm);
        if (draft.altitude) setBeanAltitudeInput(draft.altitude);
        if (draft.varietal?.length) setBeanVarietalInput(draft.varietal.join(", "));
        if (draft.process) setBeanProcessInput(draft.process);
        if (draft.roastDate) setBeanRoastDateInput(draft.roastDate);
        if (draft.scaScore) setBeanScaInput(String(draft.scaScore));
        if (draft.totalGrams) setBeanWeightInput(String(draft.totalGrams));
        if (draft.tastingNotes?.length) setBeanTastingNotesInput(draft.tastingNotes.join(", "));
        if (draft.baristaNotes) setBeanNotesInput(draft.baristaNotes);
        setStatusMessage("Review AI-scanned bean details below, then tap Save Bean Bag.");
      }
    } finally {
      setIsScanningBagLabel(false);
    }
  };

  const handleSaveBean = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!beanNameInput.trim()) {
      setErrorMessage("Enter a coffee name.");
      return;
    }
    setIsSending(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const eventId = generateUUID();
      const varietals = beanVarietalInput
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
      const tastingNotes = beanTastingNotesInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const scaNum = Number(beanScaInput);
      await submitCompanionEvent(
        {
          eventId,
          nonce: initialParamsRef.current.nonce,
          deviceId,
          createdAt: Date.now(),
          type: "upsert_bean",
          payload: {
            ...(editingBeanId ? { id: editingBeanId } : {}),
            name: beanNameInput.trim(),
            roaster: beanRoasterInput.trim() || "Unknown Roaster",
            ...(beanCountryInput.trim() ? { countryOfOrigin: beanCountryInput.trim() } : {}),
            ...(beanRegionInput.trim() ? { region: beanRegionInput.trim() } : {}),
            ...(beanFarmInput.trim() ? { farm: beanFarmInput.trim() } : {}),
            ...(beanAltitudeInput.trim() ? { altitude: beanAltitudeInput.trim() } : {}),
            ...(varietals.length > 0 ? { varietal: varietals } : {}),
            ...(beanProcessInput.trim() ? { process: beanProcessInput.trim() } : {}),
            ...(beanRoastDateInput.trim() ? { roastDate: beanRoastDateInput.trim() } : {}),
            ...(Number.isFinite(scaNum) && scaNum > 0 ? { scaScore: scaNum } : {}),
            totalGrams: Number(beanWeightInput) || 250,
            targetDose: Number(beanDoseInput) || 18,
            targetYield: Number(beanYieldInput) || 36,
            targetGrind: beanGrindInput.trim() || "4.0",
            ...(beanNotesInput.trim() ? { baristaNotes: beanNotesInput.trim() } : {}),
            ...(tastingNotes.length > 0 ? { tastingNotes } : {}),
            ...(beanBagPhotoUrl ? { bagImageDataUrl: beanBagPhotoUrl } : {}),
          },
        },
        internalOriginRef.current
      );
      await awaitAckOrFallback(eventId);
      resetBeanForm();
    } finally {
      setIsSending(false);
    }
  };

  const handleUploadProfileFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsSending(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const rawContent = await file.text();
      const eventId = generateUUID();
      await submitCompanionEvent(
        {
          eventId,
          nonce: initialParamsRef.current.nonce,
          deviceId,
          createdAt: Date.now(),
          type: "upload_profile",
          payload: { filename: file.name, rawContent },
        },
        internalOriginRef.current
      );
      await awaitAckOrFallback(eventId);
    } catch (err: any) {
      setErrorMessage(err?.message || "Could not read or send profile file.");
    } finally {
      e.target.value = "";
      setIsSending(false);
    }
  };

  const handleUploadBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsSending(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const rawJson = await file.text();
      const parsed = JSON.parse(rawJson);
      const published = await publishCompanionTransferPackage(
        {
          id: generateUUID().replace(/-/g, "").slice(0, 12),
          kind: "backup",
          title: file.name,
          createdAt: Date.now(),
          payload: parsed,
        },
        internalOriginRef.current
      );
      const eventId = generateUUID();
      await submitCompanionEvent(
        {
          eventId,
          nonce: initialParamsRef.current.nonce,
          deviceId,
          createdAt: Date.now(),
          type: "import_transfer",
          payload: {
            transferId: published.id,
            kind: "backup",
          },
        },
        internalOriginRef.current
      );
      await awaitAckOrFallback(eventId);
    } catch {
      setErrorMessage("Selected file is not valid PantaRhei JSON backup data.");
    } finally {
      setIsSending(false);
    }
  };

  const triggerJsonDownload = (filename: string, data: unknown) => {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleShareOrMailData = async (
    title: string,
    filename: string,
    data: unknown,
    modeOrEmail: boolean | "save" | "share" | "email" = false
  ) => {
    const mode: "save" | "share" | "email" =
      modeOrEmail === true ? "email" : modeOrEmail === false ? "save" : modeOrEmail;
    const viaEmail = mode === "email";
    const jsonStr = JSON.stringify(data, null, 2);
    if (typeof window !== "undefined" && window.PantaRheiAndroid?.saveTextFile) {
      window.PantaRheiAndroid.saveTextFile(filename, "application/json", jsonStr, mode);
      return;
    }
    if (mode === "share" && typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        const file = new File([jsonStr], filename, { type: "application/json" });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ title, files: [file] });
          return;
        }
      } catch {
        // Fall through to download
      }
    }
    if (viaEmail && typeof window !== "undefined") {
      triggerJsonDownload(filename, data);
      const subject = encodeURIComponent(`PantaRhei ${title}`);
      const body = encodeURIComponent(
        `Attached/downloaded ${filename} (${Math.round(jsonStr.length / 1024)} KB) exported from PantaRhei Companion.`
      );
      window.setTimeout(() => {
        window.location.href = `mailto:?subject=${subject}&body=${body}`;
      }, 300);
      return;
    }
    triggerJsonDownload(filename, data);
  };

  const filteredShots = useMemo(() => {
    const shots = catalog?.recentShots || [];
    const q = shotQuery.trim().toLowerCase();
    if (!q) return shots;
    return shots.filter(
      (s) =>
        s.profileTitle.toLowerCase().includes(q) ||
        s.beanName.toLowerCase().includes(q) ||
        s.beanRoaster.toLowerCase().includes(q) ||
        (s.baristaName || "").toLowerCase().includes(q) ||
        (s.customerName || "").toLowerCase().includes(q) ||
        (s.notes || "").toLowerCase().includes(q)
    );
  }, [catalog?.recentShots, shotQuery]);

  const livePolylinePoints = useMemo(() => {
    const pts = live?.sampleTrail || [];
    if (pts.length < 2) return { p: "", f: "" };
    const maxT = Math.max(1, pts[pts.length - 1].t);
    const pPts = pts
      .map((s) => `${((s.t / maxT) * 280).toFixed(1)},${(70 - Math.min(12, s.p) * 5.2).toFixed(1)}`)
      .join(" ");
    const fPts = pts
      .map((s) => `${((s.t / maxT) * 280).toFixed(1)},${(70 - Math.min(8, s.f) * 8.0).toFixed(1)}`)
      .join(" ");
    return { p: pPts, f: fPts };
  }, [live?.sampleTrail]);

  const allTabDefs: { id: CompanionTab; label: string; icon: React.ReactNode }[] = [
    { id: "checkin", label: "Check-In", icon: <User className="w-3.5 h-3.5" /> },
    { id: "history", label: "My Drinks", icon: <History className="w-3.5 h-3.5" /> },
    { id: "planner", label: "Planner", icon: <Sliders className="w-3.5 h-3.5" /> },
    { id: "live", label: "Live", icon: <Activity className="w-3.5 h-3.5" /> },
    { id: "beans", label: "Beans", icon: <Package className="w-3.5 h-3.5" /> },
    { id: "transfer", label: "Transfer", icon: <ArrowLeftRight className="w-3.5 h-3.5" /> },
    { id: "admin", label: "Admin", icon: <Shield className="w-3.5 h-3.5" /> },
  ];
  const tabs = allTabDefs.filter((t) => roleAccess.allowedTabs.includes(t.id));

  const myDrinksShots = useMemo(() => {
    const shots = catalog?.recentShots || [];
    if (!identity) return [];
    const nameLow = identity.name.trim().toLowerCase();
    const mine = shots.filter(
      (s) =>
        (identity.customerId && s.customerId === identity.customerId) ||
        (s.customerName && s.customerName.trim().toLowerCase() === nameLow)
    );
    const q = myDrinksQuery.trim().toLowerCase();
    if (!q) return mine;
    return mine.filter(
      (s) =>
        s.beanName.toLowerCase().includes(q) ||
        s.profileTitle.toLowerCase().includes(q) ||
        (s.notes || "").toLowerCase().includes(q)
    );
  }, [catalog?.recentShots, identity, myDrinksQuery]);

  const filteredAdminCustomers = useMemo(() => {
    const q = adminCustomerQuery.trim().toLowerCase();
    if (!q) return adminCustomers;
    return adminCustomers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.phoneDigits || "").includes(q.replace(/\D/g, "") || "___never___")
    );
  }, [adminCustomers, adminCustomerQuery]);

  const tabsGridClass =
    tabs.length >= 6
      ? "grid-cols-6"
      : tabs.length === 5
      ? "grid-cols-5"
      : tabs.length === 2
      ? "grid-cols-2"
      : "grid-cols-1";

  return (
    <div className="min-h-[100dvh] w-full bg-[#07090d] text-slate-100 flex flex-col items-center justify-start p-3 sm:p-4 pb-[max(3rem,env(safe-area-inset-bottom))] overflow-y-auto touch-pan-y select-text">
      <div className="w-full max-w-md rounded-3xl bg-slate-900/95 border border-slate-800 shadow-2xl p-4 sm:p-5 space-y-3.5">
        {/* Privacy-safe Brand Header (Zero IP/Port/Host Display) */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center">
              <Coffee className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400 flex items-center gap-1.5">
                <span>PantaRhei Companion</span>
                {roleAccess.isAdminBarista && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-[9px] text-amber-200 font-bold normal-case tracking-normal inline-flex items-center gap-0.5">
                    <Shield className="w-2.5 h-2.5" />
                    Admin
                  </span>
                )}
              </div>
              <div className="text-xs font-bold text-white">
                {catalog?.activeBaristaName
                  ? `Barista: ${catalog.activeBaristaName}`
                  : "LAN Espresso Companion"}
                {catalog?.activeCustomerName ? ` · Drinker: ${catalog.activeCustomerName}` : ""}
              </div>
            </div>
          </div>
          <div className="flex items-center space-x-1.5">
            <button
              type="button"
              data-silent-click="true"
              onClick={() => {
                const next = !phoneSoundEnabled;
                setPhoneSoundEnabled(next);
                try {
                  localStorage.setItem(COMPANION_SOUND_KEY, next ? "true" : "false");
                } catch {}
                setActiveSoundPreferences({ ...companionSoundPrefs, enabled: next });
                if (next) {
                  primeSoundEngine();
                  playSoundEvent("button_click", { forceEnable: true });
                }
              }}
              aria-label={phoneSoundEnabled ? "Mute companion sounds" : "Enable companion sounds"}
              title={phoneSoundEnabled ? "Sound On" : "Sound Off"}
              className={`p-1.5 rounded-lg border text-[11px] flex items-center justify-center cursor-pointer transition-colors ${
                phoneSoundEnabled
                  ? "bg-amber-500/15 border-amber-400/40 text-amber-300"
                  : "bg-slate-800 border-slate-700 text-slate-400"
              }`}
            >
              {phoneSoundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>
            {identity && (
              <button
                type="button"
                onClick={() => {
                  clearCompanionIdentity();
                  setIdentity(null);
                  setSelfCustomerProfile(null);
                  setAdminCustomers([]);
                  setShowProfileEdit(false);
                  setEditProfName("");
                  setEditProfPhone("");
                  setEditProfNotes("");
                  setPendingVerifyBatch(null);
                  setErrorMessage(null);
                  plannerDirtyRef.current = false;
                  setStatusMessage(null);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 flex items-center space-x-1 cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                <span>Switch</span>
              </button>
            )}
          </div>
        </div>

        {/* Android Install App Banner */}
        {isAndroidBrowser && !isStandaloneApp && !installBannerDismissed && (
          <div className="p-2.5 rounded-2xl bg-sky-950/50 border border-sky-500/40 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="font-bold text-sky-200 text-[11.5px]">Install PantaRhei App</div>
              <div className="text-[10.5px] text-slate-300 leading-snug">
                {deferredInstallPrompt
                  ? "Install for instant full-screen launch on Android."
                  : apkAvailable
                  ? "Download the Android Companion APK for native mic & camera."
                  : "Tap Chrome menu ⋮ → Add to Home screen for app-like launch."}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {deferredInstallPrompt ? (
                <button
                  type="button"
                  onClick={() => {
                    void deferredInstallPrompt.prompt?.();
                    setDeferredInstallPrompt(null);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] cursor-pointer"
                >
                  Install App
                </button>
              ) : apkAvailable ? (
                <a
                  href="./downloads/pantarhei-companion.apk"
                  download="pantarhei-companion.apk"
                  className="px-2.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px]"
                >
                  Install APK
                </a>
              ) : null}
              <button
                type="button"
                aria-label="Dismiss install banner"
                onClick={() => setInstallBannerDismissed(true)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Role-Based Navigation Bar */}
        {tabs.length > 1 && (
          <div className={`grid ${tabsGridClass} gap-1 p-1 rounded-2xl bg-slate-950 border border-slate-800`}>
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-1.5 px-1 rounded-xl text-[10px] font-bold flex flex-col items-center justify-center space-y-0.5 cursor-pointer transition-colors ${
                    isActive
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-400 hover:text-white hover:bg-slate-800/60"
                  }`}
                >
                  {tab.icon}
                  <span className="truncate max-w-full">{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Voice Cockpit Control Bar (Barista & Admin Barista only) */}
        {roleAccess.canUseVoiceControl && (
        <div className="p-2.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-2 text-xs">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!catalog?.aiReady || isSending || Boolean(live?.isExtracting)}
              onClick={handleTriggerNativeMic}
              className={`px-3 py-2 rounded-xl font-bold flex items-center space-x-1.5 cursor-pointer shrink-0 transition-all disabled:opacity-45 ${
                isRecordingVoice
                  ? "bg-rose-500 text-white animate-pulse"
                  : "bg-sky-500 hover:bg-sky-400 text-slate-950"
              }`}
              title={catalog?.aiReady ? "Voice command to cockpit" : "Enable Gemini AI in Tablet Settings first"}
            >
              {isRecordingVoice ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{isRecordingVoice ? "Stop" : "Speak"}</span>
            </button>

            <input
              type="text"
              value={voiceTextInput}
              onChange={(e) => setVoiceTextInput(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !isSending &&
                  !live?.isExtracting &&
                  voiceTextInput.trim() &&
                  catalog?.aiReady
                ) {
                  void sendVoiceCommandToTablet({
                    transcript: voiceTextInput.trim(),
                    inputMode: "stt_text",
                  });
                }
              }}
              placeholder={
                catalog?.aiReady
                  ? "Dictate or type: Make an Americano for Maya..."
                  : "Enable Gemini API Key on Tablet AI Settings..."
              }
              disabled={!catalog?.aiReady}
              className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-sky-400 disabled:opacity-50"
            />

            <button
              type="button"
              disabled={!catalog?.aiReady || !voiceTextInput.trim() || isSending || Boolean(live?.isExtracting)}
              onClick={() =>
                void sendVoiceCommandToTablet({
                  transcript: voiceTextInput.trim(),
                  inputMode: "stt_text",
                })
              }
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer disabled:opacity-40"
              aria-label="Send voice command"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-between text-[10px]">
            <button
              type="button"
              onClick={() => setShowVoiceCommandTree((v) => !v)}
              className="text-slate-400 hover:text-amber-300 flex items-center space-x-1 cursor-pointer"
            >
              {showVoiceCommandTree ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              <span>Voice Commands Tree</span>
            </button>

            {isAndroidWrapper && (
              <div className="flex items-center space-x-1 bg-slate-900 rounded-lg p-0.5 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setVoiceInputMode("audio_direct")}
                  className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                    voiceInputMode === "audio_direct" ? "bg-sky-500 text-slate-950" : "text-slate-400"
                  }`}
                >
                  Audio
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceInputMode("stt_text")}
                  className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                    voiceInputMode === "stt_text" ? "bg-sky-500 text-slate-950" : "text-slate-400"
                  }`}
                >
                  STT
                </button>
              </div>
            )}
          </div>

          {/* Expandable Voice Command Subject Tree ([V1]) */}
          {showVoiceCommandTree && (
            <div className="p-2 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2 max-h-48 overflow-y-auto">
              {VOICE_COMMAND_TREE.map((group) => (
                <div key={group.subject} className="space-y-1">
                  <div className={`text-[10px] font-bold uppercase tracking-wider ${group.colorClass}`}>
                    {group.subject}
                  </div>
                  <div className="pl-2 border-l border-slate-700 space-y-1">
                    {group.items.map((item) => (
                      <button
                        key={item.tool}
                        type="button"
                        onClick={() => {
                          setVoiceTextInput(item.example);
                          setShowVoiceCommandTree(false);
                        }}
                        className="w-full text-left px-2 py-1 rounded-lg bg-slate-950/70 hover:bg-slate-800 text-[10.5px] flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="font-semibold text-white">{item.title}</span>
                        <span className="text-slate-400 italic truncate">&quot;{item.example}&quot;</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Verify / Cancel (Rollback) Summary Card ([V3]) */}
          {pendingVerifyBatch && (
            <div className="p-3 rounded-xl bg-sky-950/50 border border-sky-400/50 space-y-2">
              <div className="text-[11px] font-bold text-sky-300">
                Voice Command Applied — Verify or Rollback:
              </div>
              <div className="text-[10.5px] text-slate-300 italic">
                &quot;{pendingVerifyBatch.interpretedText}&quot;
              </div>
              {pendingVerifyBatch.diffs.length > 0 && (
                <div className="space-y-1 bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                  {pendingVerifyBatch.diffs.map((d, idx) => (
                    <div key={idx} className="text-[10.5px] flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-semibold">{d.field}:</span>
                      <span className="font-mono text-white truncate">
                        {d.before} -&gt; <span className="text-emerald-300 font-bold">{d.after}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isSending}
                  onClick={() => void handleVerifyOrRollbackVoiceBatch("verify")}
                  className="py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold flex items-center justify-center space-x-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Verify / Keep</span>
                </button>
                <button
                  type="button"
                  disabled={isSending}
                  onClick={() => void handleVerifyOrRollbackVoiceBatch("rollback")}
                  className="py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center justify-center space-x-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Cancel &amp; Rollback</span>
                </button>
              </div>
            </div>
          )}
        </div>
        )}

        {statusMessage && (
          <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* TAB 1: CHECK-IN (Shared Person ID supporting Barista, Drinker, or Both) */}
        {activeTab === "checkin" && (
          <>
            {identity ? (
              <div className="space-y-3 text-center">
                <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2">
                  <div className="text-[11px] font-mono uppercase text-emerald-400">
                    {identity.role === "both"
                      ? "Shared Barista & Drinker ID"
                      : identity.role === "barista"
                      ? "Recognized Barista"
                      : "Recognized Drinker"}
                  </div>
                  <div className="text-xl font-bold text-white">{identity.name}</div>
                  {personalQrUrl && (
                    <div className="w-44 h-44 mx-auto rounded-2xl bg-white p-2 mt-2 shadow-md">
                      <img
                        src={personalQrUrl}
                        alt="Personal ID QR"
                        style={{ imageRendering: "pixelated" }}
                        className="w-full h-full"
                      />
                    </div>
                  )}
                  <p className="text-[11px] text-slate-400 pt-1">
                    One shared QR scans at the tablet as Barista or Drinker, or tap below to check in wirelessly.
                  </p>
                </div>

                {identity.role === "both" || identity.qrToken.startsWith("pr:p:") ? (
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={isSending}
                      onClick={() => void handleReturningCheckIn("barista")}
                      className="py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                    >
                      As Barista
                    </button>
                    <button
                      type="button"
                      disabled={isSending}
                      onClick={() => void handleReturningCheckIn("customer")}
                      className="py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                    >
                      As Drinker
                    </button>
                    <button
                      type="button"
                      disabled={isSending}
                      onClick={() => void handleReturningCheckIn("both")}
                      className="py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                    >
                      Both
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isSending}
                    onClick={() => void handleReturningCheckIn(identity.role === "barista" ? "barista" : "customer")}
                    className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                  >
                    {isSending ? "Checking In…" : `Check In as ${identity.name}`}
                  </button>
                )}

                {/* Drinker Profile Self-Edit */}
                {roleAccess.isDrinker && (
                  <div className="text-left pt-1">
                    <button
                      type="button"
                      onClick={() => setShowProfileEdit((v) => !v)}
                      className="w-full py-2 px-3 rounded-xl bg-slate-950/80 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex items-center justify-between cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Edit3 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Edit My Drinker Profile</span>
                      </span>
                      {showProfileEdit ? (
                        <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </button>
                    {showProfileEdit && (
                      <form
                        onSubmit={(e) => void handleSaveMyProfile(e)}
                        className="mt-2 p-3 rounded-2xl bg-slate-950 border border-emerald-500/30 space-y-2 text-xs"
                      >
                        <div>
                          <label className="text-slate-400 block mb-1">Full Name</label>
                          <input
                            type="text"
                            value={editProfName}
                            onChange={(e) => setEditProfName(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-slate-400 block mb-1">Usual Drink</label>
                            <select
                              value={editProfDrink}
                              onChange={(e) =>
                                setEditProfDrink(e.target.value as CustomerDrinkStyle)
                              }
                              className="w-full px-2 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
                            >
                              {Object.entries(CUSTOMER_DRINK_STYLE_LABELS).map(([k, lbl]) => (
                                <option key={k} value={k}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">Milk</label>
                            <select
                              value={editProfMilk}
                              onChange={(e) =>
                                setEditProfMilk(e.target.value as CustomerMilkPreference)
                              }
                              className="w-full px-2 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
                            >
                              {Object.entries(CUSTOMER_MILK_LABELS).map(([k, lbl]) => (
                                <option key={k} value={k}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-slate-400 block mb-1">Phone</label>
                            <input
                              type="tel"
                              value={editProfPhone}
                              onChange={(e) => setEditProfPhone(e.target.value)}
                              className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">Taste Notes</label>
                            <input
                              type="text"
                              value={editProfNotes}
                              onChange={(e) => setEditProfNotes(e.target.value)}
                              className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
                            />
                          </div>
                        </div>
                        <button
                          type="submit"
                          disabled={isSending}
                          className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          {isSending ? "Saving…" : "Save Profile Changes"}
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                {/* One-time code linking (APK / Chrome / Safari) — zero user directory exposed */}
                <div className="p-3 rounded-2xl bg-cyan-950/30 border border-cyan-500/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-cyan-200 flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Already registered? Link with code</span>
                    </span>
                  </div>
                  <p className="text-[10.5px] text-slate-300 leading-snug">
                    On the tablet, open your profile and tap <span className="font-semibold text-white">Link Code</span> to get a single-use 6-digit code or QR for this APK or browser.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={8}
                      value={linkCodeInput}
                      onChange={(e) =>
                        setLinkCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))
                      }
                      inputMode="numeric"
                      placeholder="e.g. 482917"
                      autoCapitalize="characters"
                      autoCorrect="off"
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-cyan-500/40 text-white font-mono text-sm tracking-widest uppercase text-center focus:outline-none focus:border-cyan-300"
                    />
                    <button
                      type="button"
                      disabled={isRedeemingLinkCode || linkCodeInput.trim().length < 6}
                      onClick={() => void handleRedeemLinkCode()}
                      className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold cursor-pointer disabled:opacity-40 shrink-0"
                    >
                      {isRedeemingLinkCode ? "Linking…" : "Link"}
                    </button>
                    {isAndroidWrapper && window.PantaRheiAndroid?.scanPairingQr && (
                      <button
                        type="button"
                        onClick={() => window.PantaRheiAndroid?.scanPairingQr?.()}
                        title="Scan one-time link QR from the tablet"
                        className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-500/40 text-cyan-300 font-bold cursor-pointer shrink-0 inline-flex items-center gap-1"
                      >
                        <QrCode className="w-4 h-4" />
                        <span>QR</span>
                      </button>
                    )}
                  </div>
                </div>

                <form onSubmit={(e) => void handleRegisterPerson(e)} className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
                  {(
                    [
                      { id: "both", label: "Barista + Drinker" },
                      { id: "barista", label: "Barista" },
                      { id: "customer", label: "Drinker" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPersonRoles(opt.id);
                      }}
                      className={`py-2 px-1 rounded-lg text-[11px] font-bold flex items-center justify-center space-x-1 cursor-pointer ${
                        personRoles === opt.id
                          ? "bg-amber-400 text-slate-950"
                          : "text-slate-300"
                      }`}
                    >
                      {opt.id === "customer" ? <Users className="w-3 h-3" /> : <User className="w-3 h-3" />}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">Full Name *</label>
                  <input
                    type="text"
                    value={personName}
                    onChange={(e) => setPersonName(e.target.value)}
                    placeholder="e.g. Idan G."
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                {personRoles !== "customer" && (
                  <>
                    <div>
                      <label className="text-slate-400 block mb-1">Optional 4-Digit Barista PIN</label>
                      <input
                        type="password"
                        maxLength={4}
                        value={baristaPin}
                        onChange={(e) => setBaristaPin(e.target.value.replace(/[^0-9]/g, ""))}
                        placeholder="Leave blank for 1-tap switching"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-slate-400">Badge Avatar</span>
                        <label className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[10px] text-amber-300 cursor-pointer flex items-center space-x-1">
                          <Upload className="w-3 h-3" />
                          <span>Photo</span>
                          <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                        </label>
                      </div>
                      {rawImageSrc ? (
                        <div className="p-2.5 rounded-xl bg-slate-950 border border-amber-500/40 space-y-2">
                          <div className="relative w-24 h-24 mx-auto rounded-full overflow-hidden border-2 border-amber-400">
                            <img
                              src={rawImageSrc}
                              alt="Crop preview"
                              className="w-full h-full object-cover"
                              style={{
                                transform: `translate(${cropOffsetX * 30}%, ${cropOffsetY * 30}%) scale(${cropZoom})`,
                              }}
                            />
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-400">
                            <label>
                              <ZoomIn className="w-3 h-3 inline mr-1" />
                              Zoom
                              <input
                                type="range"
                                min={1}
                                max={3}
                                step={0.05}
                                value={cropZoom}
                                onChange={(e) => setCropZoom(Number(e.target.value))}
                                className="w-full accent-amber-400"
                              />
                            </label>
                            <label>
                              <Move className="w-3 h-3 inline mr-1" />
                              X
                              <input
                                type="range"
                                min={-1}
                                max={1}
                                step={0.05}
                                value={cropOffsetX}
                                onChange={(e) => setCropOffsetX(Number(e.target.value))}
                                className="w-full accent-amber-400"
                              />
                            </label>
                            <label>
                              <Move className="w-3 h-3 inline mr-1" />
                              Y
                              <input
                                type="range"
                                min={-1}
                                max={1}
                                step={0.05}
                                value={cropOffsetY}
                                onChange={(e) => setCropOffsetY(Number(e.target.value))}
                                className="w-full accent-amber-400"
                              />
                            </label>
                          </div>
                          <button
                            type="button"
                            onClick={handleApplyCrop}
                            className="w-full py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold flex items-center justify-center space-x-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Apply Badge Crop</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setAvatarPack("dojo")}
                              className={`flex-1 py-1 rounded-lg text-[10px] font-bold cursor-pointer border ${
                                avatarPack === "dojo"
                                  ? "bg-amber-400 text-slate-950 border-amber-300"
                                  : "bg-slate-950 text-slate-400 border-slate-800"
                              }`}
                            >
                              Coffee Dojo (12)
                            </button>
                            <button
                              type="button"
                              onClick={() => setAvatarPack("zen")}
                              className={`flex-1 py-1 rounded-lg text-[10px] font-bold cursor-pointer border ${
                                avatarPack === "zen"
                                  ? "bg-teal-400 text-slate-950 border-teal-300"
                                  : "bg-slate-950 text-slate-400 border-slate-800"
                              }`}
                            >
                              Zen Masters (8)
                            </button>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5">
                            {BARISTA_CARTOON_PRESETS.filter((p) => p.pack === avatarPack).map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => {
                                  setAvatarMode("cartoon");
                                  setCartoonPresetId(preset.id);
                                }}
                                title={`${preset.label} (${preset.toolLabel})`}
                                className={`p-1 rounded-xl border flex flex-col items-center space-y-0.5 cursor-pointer ${
                                  avatarMode === "cartoon" && cartoonPresetId === preset.id
                                    ? avatarPack === "zen"
                                      ? "border-teal-400 bg-teal-500/20"
                                      : "border-amber-400 bg-amber-500/20"
                                    : "border-slate-800 bg-slate-950"
                                }`}
                              >
                                <BaristaAvatarBadge
                                  avatar={{ kind: "cartoon", presetId: preset.id }}
                                  name={preset.label}
                                  sizePx={42}
                                  accentColor={preset.ring}
                                />
                                <span className="text-[8.5px] text-slate-300 truncate w-full text-center">
                                  {preset.label}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {personRoles !== "barista" && (
                  <div className="space-y-2.5 pt-1 border-t border-slate-800/80">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-slate-400 block mb-1">Phone Number</label>
                        <input
                          type="tel"
                          value={custPhone}
                          onChange={(e) => setCustPhone(e.target.value)}
                          placeholder="+972-50-..."
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-emerald-400"
                        />
                      </div>
                      <div>
                        <label className="text-slate-400 block mb-1">Usual Drink</label>
                        <select
                          value={custDrink}
                          onChange={(e) => setCustDrink(e.target.value as CustomerDrinkStyle)}
                          className="w-full px-2 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                        >
                          {Object.entries(CUSTOMER_DRINK_STYLE_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-slate-400 block mb-1">Milk</label>
                        <select
                          value={custMilk}
                          onChange={(e) => setCustMilk(e.target.value as CustomerMilkPreference)}
                          className="w-full px-2 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                        >
                          {Object.entries(CUSTOMER_MILK_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-slate-400 block mb-1">Taste Note</label>
                        <input
                          type="text"
                          value={custNotes}
                          onChange={(e) => setCustNotes(e.target.value)}
                          placeholder="Florals, washed"
                          className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSending}
                  className="w-full py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  {isSending
                    ? "Sending to Tablet…"
                    : personRoles === "both"
                    ? "Create Shared Barista + Drinker ID"
                    : personRoles === "barista"
                    ? "Register Barista & Check In"
                    : "Register Drinker & Check In"}
                </button>
              </form>
              </div>
            )}
          </>
        )}

        {/* TAB: PERSONAL DRINK HISTORY (Drinker Role) */}
        {activeTab === "history" && (
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-2xl bg-slate-950 border border-emerald-500/30 flex items-center justify-between">
              <div>
                <div className="font-bold text-white">{identity?.name || "Your"}&apos;s Drinks</div>
                <div className="text-[11px] text-slate-400">
                  {myDrinksShots.length} recent {myDrinksShots.length === 1 ? "drink" : "drinks"}
                </div>
              </div>
              <History className="w-5 h-5 text-emerald-400" />
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={myDrinksQuery}
                onChange={(e) => setMyDrinksQuery(e.target.value)}
                placeholder="Search your beans or profiles..."
                className="w-full pl-8 pr-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
              {myDrinksShots.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-950/60 border border-dashed border-slate-800 text-center text-[11px] text-slate-400">
                  No personal drinks recorded yet — check in before your next espresso!
                </div>
              ) : (
                myDrinksShots.map((s) => (
                  <div
                    key={s.id}
                    className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white truncate">{s.beanName}</span>
                      {typeof s.rating === "number" && s.rating > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] shrink-0">
                          ★ {s.rating}
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-slate-400 truncate">
                      {s.profileTitle} · {s.dose}g → {s.actualYield.toFixed(1)}g (
                      {s.durationSeconds.toFixed(0)}s)
                    </div>
                    {s.notes && (
                      <div className="text-[10.5px] text-slate-300 italic">&ldquo;{s.notes}&rdquo;</div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 2: REMOTE SHOT PLANNER */}
        {activeTab === "planner" && (
          <div className="space-y-3 text-xs">
            {live?.isExtracting && (
              <div className="p-2.5 rounded-xl bg-amber-950/60 border border-amber-500/50 text-amber-200 flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>DE1 is currently extracting — recipe planner locked until shot ends.</span>
              </div>
            )}

            <div>
              <label className="text-slate-400 block mb-1">Coffee Bag (Bean Cellar)</label>
              <select
                value={planBeanId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  plannerDirtyRef.current = true;
                  setPlanBeanId(nextId);
                  const found = catalog?.beans.find((b) => b.id === nextId);
                  if (found) {
                    setPlanDose(found.targetDose.toFixed(1));
                    setPlanYield(found.targetYield.toFixed(1));
                    setPlanGrind(found.targetGrind || "");
                    if (found.preferredProfileId) setPlanProfileId(found.preferredProfileId);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="">Keep current bean</option>
                {(catalog?.beans || [])
                  .filter((b) => !b.archived)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.roaster} — {b.name} ({b.remainingGrams.toFixed(0)}g left)
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="text-slate-400 block mb-1">DE1 Profile</label>
              <select
                value={planProfileId}
                onChange={(e) => {
                  plannerDirtyRef.current = true;
                  setPlanProfileId(e.target.value);
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="">Keep current profile</option>
                {(catalog?.profiles || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-slate-400 block mb-1">Dose (g)</label>
                <input
                  type="number"
                  step="0.1"
                  value={planDose}
                  onChange={(e) => {
                    plannerDirtyRef.current = true;
                    setPlanDose(e.target.value);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Yield (g)</label>
                <input
                  type="number"
                  step="0.5"
                  value={planYield}
                  onChange={(e) => {
                    plannerDirtyRef.current = true;
                    setPlanYield(e.target.value);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Grind</label>
                <input
                  type="text"
                  value={planGrind}
                  onChange={(e) => {
                    plannerDirtyRef.current = true;
                    setPlanGrind(e.target.value);
                  }}
                  placeholder="4.2"
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                />
              </div>
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Optional Multi-Step Drink Workflow</label>
              <select
                value={planWorkflowId}
                onChange={(e) => setPlanWorkflowId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="">Espresso only (Manual)</option>
                {(catalog?.workflows || []).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.stageCount} steps{w.subtitle ? ` · ${w.subtitle}` : ""})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={isSending || Boolean(live?.isExtracting)}
              onClick={() => void handleSendRecipePlan()}
              className="w-full py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm cursor-pointer disabled:opacity-50"
            >
              {isSending ? "Sending to Cockpit…" : "Send Recipe to Espresso Bar"}
            </button>
          </div>
        )}

        {/* TAB 3: READ-ONLY LIVE TELEMETRY & POST-SHOT REVIEW */}
        {activeTab === "live" && (
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-wider text-sky-400 font-bold">
                  {live?.isExtracting ? `Extracting (${live.machineState})` : `Machine: ${live?.machineState || "Idle"}`}
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {live ? `${live.elapsedSeconds.toFixed(1)}s` : "—"}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] text-slate-400">Pressure</div>
                  <div className="text-sm font-mono font-bold text-emerald-400">
                    {(live?.pressureBar ?? 0).toFixed(1)}b
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] text-slate-400">Flow</div>
                  <div className="text-sm font-mono font-bold text-sky-400">
                    {(live?.flowRate ?? 0).toFixed(1)}
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] text-slate-400">Weight</div>
                  <div className="text-sm font-mono font-bold text-amber-300">
                    {(live?.weightGrams ?? 0).toFixed(1)}g
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] text-slate-400">Temp</div>
                  <div className="text-sm font-mono font-bold text-rose-300">
                    {(live?.groupTemp ?? 0).toFixed(1)}°
                  </div>
                </div>
              </div>

              {livePolylinePoints.p && (
                <svg viewBox="0 0 280 76" className="w-full h-16 rounded-xl bg-slate-900/70 border border-slate-800/80">
                  <polyline
                    fill="none"
                    stroke="#34d399"
                    strokeWidth="2"
                    points={livePolylinePoints.p}
                  />
                  <polyline
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="1.5"
                    strokeDasharray="3 2"
                    points={livePolylinePoints.f}
                  />
                </svg>
              )}

              <div className="text-[10px] text-slate-500 text-center">
                Read-only monitor (Start / Stop remains on DE1 / Tablet for UL safety)
              </div>
            </div>

            {/* Post-Shot Review Form */}
            <form onSubmit={(e) => void handleSubmitShotReview(e)} className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white flex items-center space-x-1.5">
                  <Star className="w-3.5 h-3.5 text-amber-400" />
                  <span>Post-Shot Review</span>
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  {live?.latestCompletedShotSummary?.profileTitle || catalog?.recentShots?.[0]?.profileTitle || "Latest Shot"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1">Rating (1–10)</label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    step="0.5"
                    value={reviewRating}
                    onChange={(e) => setReviewRating(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">TDS % (Optional)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={reviewTds}
                    onChange={(e) => setReviewTds(e.target.value)}
                    placeholder="1.42"
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>

              <input
                type="text"
                value={reviewTags}
                onChange={(e) => setReviewTags(e.target.value)}
                placeholder="Taste tags (comma-separated: jasmine, bergamot, silky)"
                className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
              />
              <textarea
                rows={2}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Tasting notes / dial-in feedback..."
                className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white resize-none"
              />
              <button
                type="submit"
                disabled={isSending}
                className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                Save Review to Tablet
              </button>
            </form>
          </div>
        )}

        {/* TAB 4: BEANS + PHONE CAMERA SQUARE BAG AVATAR (NO AI SCANNING) */}
        {activeTab === "beans" && (
          <div className="space-y-3 text-xs">
            <form onSubmit={(e) => void handleSaveBean(e)} className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">
                  {editingBeanId ? "Edit Bean & Bag Photo" : "+ New Bean Bag"}
                </span>
                {editingBeanId && (
                  <button
                    type="button"
                    onClick={resetBeanForm}
                    className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-2">
                <label className="w-14 h-14 rounded-xl bg-slate-900 border border-dashed border-amber-400/60 flex flex-col items-center justify-center overflow-hidden cursor-pointer shrink-0">
                  {beanBagPhotoUrl ? (
                    <img src={beanBagPhotoUrl} alt="Bag avatar" className="w-full h-full object-cover" />
                  ) : (
                    <>
                      <Camera className="w-4 h-4 text-amber-400" />
                      <span className="text-[9px] text-amber-300 mt-0.5">Front Photo</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      void handleBagPhotoPicked(e, "front");
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                </label>
                {(catalog?.aiReady || (isAndroidWrapper && window.PantaRheiAndroid?.captureCameraPhoto)) && (
                  <div className="flex flex-col gap-1 shrink-0">
                    {catalog?.aiReady && (
                      <>
                        <label className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10px] text-slate-300 cursor-pointer text-center">
                          {scanBackJpegB64 ? "✓ Back Photo" : "+ Back Photo"}
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={(e) => {
                              void handleBagPhotoPicked(e, "back");
                              e.target.value = "";
                            }}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={isScanningBagLabel || !scanFrontJpegB64}
                          onClick={() => void handleAiScanBagLabel()}
                          className="px-2 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[10px] flex items-center justify-center space-x-1 cursor-pointer disabled:opacity-40"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>{isScanningBagLabel ? "Scanning…" : "AI Read Bag"}</span>
                        </button>
                      </>
                    )}
                    {isAndroidWrapper && window.PantaRheiAndroid?.captureCameraPhoto && (
                      <button
                        type="button"
                        onClick={() => window.PantaRheiAndroid?.captureCameraPhoto?.("front")}
                        className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[10px] text-amber-300 cursor-pointer"
                      >
                        Native Cam
                      </button>
                    )}
                  </div>
                )}
                <div className="flex-1 space-y-1.5 min-w-0">
                  <input
                    type="text"
                    value={beanNameInput}
                    onChange={(e) => setBeanNameInput(e.target.value)}
                    placeholder="Coffee Name (e.g. El Diviso Sidra) *"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                  <input
                    type="text"
                    value={beanRoasterInput}
                    onChange={(e) => setBeanRoasterInput(e.target.value)}
                    placeholder="Roaster (e.g. Peony)"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <input
                  type="text"
                  value={beanCountryInput}
                  onChange={(e) => setBeanCountryInput(e.target.value)}
                  placeholder="Origin"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                />
                <input
                  type="text"
                  value={beanProcessInput}
                  onChange={(e) => setBeanProcessInput(e.target.value)}
                  placeholder="Process"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                />
                <input
                  type="number"
                  value={beanWeightInput}
                  onChange={(e) => setBeanWeightInput(e.target.value)}
                  placeholder="Grams"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono"
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <input
                  type="number"
                  step="0.1"
                  value={beanDoseInput}
                  onChange={(e) => setBeanDoseInput(e.target.value)}
                  placeholder="Dose g"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono"
                />
                <input
                  type="number"
                  step="0.5"
                  value={beanYieldInput}
                  onChange={(e) => setBeanYieldInput(e.target.value)}
                  placeholder="Yield g"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono"
                />
                <input
                  type="text"
                  value={beanGrindInput}
                  onChange={(e) => setBeanGrindInput(e.target.value)}
                  placeholder="Grind"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono"
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <input
                  type="text"
                  value={beanRegionInput}
                  onChange={(e) => setBeanRegionInput(e.target.value)}
                  placeholder="Region"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                />
                <input
                  type="text"
                  value={beanFarmInput}
                  onChange={(e) => setBeanFarmInput(e.target.value)}
                  placeholder="Farm / Lot"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                />
                <input
                  type="text"
                  value={beanAltitudeInput}
                  onChange={(e) => setBeanAltitudeInput(e.target.value)}
                  placeholder="Altitude"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <input
                  type="text"
                  value={beanVarietalInput}
                  onChange={(e) => setBeanVarietalInput(e.target.value)}
                  placeholder="Varietal(s)"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                />
                <input
                  type="text"
                  value={beanRoastDateInput}
                  onChange={(e) => setBeanRoastDateInput(e.target.value)}
                  placeholder="Roast YYYY-MM-DD"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono"
                />
                <input
                  type="number"
                  step="0.5"
                  value={beanScaInput}
                  onChange={(e) => setBeanScaInput(e.target.value)}
                  placeholder="SCA Score"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono"
                />
              </div>

              <input
                type="text"
                value={beanTastingNotesInput}
                onChange={(e) => setBeanTastingNotesInput(e.target.value)}
                placeholder="Tasting notes (comma-separated: jasmine, peach...)"
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />

              <input
                type="text"
                value={beanNotesInput}
                onChange={(e) => setBeanNotesInput(e.target.value)}
                placeholder="Notes (puck prep, tasting notes...)"
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />

              <button
                type="submit"
                disabled={isSending}
                className="w-full py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
              >
                {editingBeanId ? "Update Bean Bag" : "Save Bean Bag"}
              </button>
            </form>

            <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
              {(catalog?.beans || []).map((b) => (
                <div
                  key={b.id}
                  onClick={() => {
                    resetBeanForm();
                    setEditingBeanId(b.id);
                    setBeanNameInput(b.name);
                    setBeanRoasterInput(b.roaster);
                    setBeanCountryInput(b.countryOfOrigin || "");
                    setBeanRegionInput(b.region || "");
                    setBeanFarmInput(b.farm || "");
                    setBeanAltitudeInput(b.altitude || "");
                    setBeanVarietalInput(
                      Array.isArray(b.varietal) ? b.varietal.join(", ") : b.varietal || ""
                    );
                    setBeanProcessInput(b.process || "");
                    setBeanRoastDateInput(b.roastDate || "");
                    setBeanScaInput(b.scaScore != null ? String(b.scaScore) : "");
                    setBeanTastingNotesInput(
                      Array.isArray(b.tastingNotes) ? b.tastingNotes.join(", ") : ""
                    );
                    setBeanWeightInput(String(b.totalGrams || 250));
                    setBeanDoseInput(String(b.targetDose));
                    setBeanYieldInput(String(b.targetYield));
                    setBeanGrindInput(b.targetGrind || "");
                    setBeanNotesInput(b.baristaNotes || "");
                    setBeanBagPhotoUrl(b.bagImageDataUrl || "");
                  }}
                  className="p-2 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-amber-400/50 flex items-center space-x-2.5 cursor-pointer"
                >
                  {b.bagImageDataUrl ? (
                    <img
                      src={b.bagImageDataUrl}
                      alt={b.name}
                      className="w-9 h-9 rounded-lg object-cover shrink-0 border border-slate-700"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                      <Package className="w-4 h-4 text-slate-500" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-white truncate">{b.name}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {b.roaster} · {b.remainingGrams.toFixed(0)}g / {b.totalGrams}g
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: SHOT HISTORY, TWO-WAY PROFILE/SHOT SHARING & BACKUP TRANSFER */}
        {activeTab === "transfer" && (
          <div className="space-y-3 text-xs">
            {/* Incoming LAN Backup Package (sent from Tablet Settings QR/Link) */}
            {incomingTransfer ? (
              <div className="p-3 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 space-y-2">
                <div className="font-bold text-emerald-300">
                  Backup Ready: {incomingTransfer.title}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void handleShareOrMailData(
                        incomingTransfer.title,
                        `pantarhei-${incomingTransfer.kind}-${incomingTransfer.id}.json`,
                        incomingTransfer.payload,
                        false
                      )
                    }
                    className="py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold flex items-center justify-center space-x-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleShareOrMailData(
                        incomingTransfer.title,
                        `pantarhei-${incomingTransfer.kind}-${incomingTransfer.id}.json`,
                        incomingTransfer.payload,
                        "share"
                      )
                    }
                    className="py-1.5 rounded-lg bg-slate-800 text-white font-bold flex items-center justify-center space-x-1 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleShareOrMailData(
                        incomingTransfer.title,
                        `pantarhei-${incomingTransfer.kind}-${incomingTransfer.id}.json`,
                        incomingTransfer.payload,
                        true
                      )
                    }
                    className="py-1.5 rounded-lg bg-sky-600 text-white font-bold flex items-center justify-center space-x-1 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="font-bold text-white text-[11.5px]">
                  Receive Staged Backup from Tablet
                </div>
                <p className="text-[10.5px] text-slate-400 leading-snug">
                  Scan a Backup QR in Tablet Settings, or paste/enter the short transfer code shown on the tablet to download it here.
                </p>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={manualTxCode}
                    onFocus={(e) => {
                      e.currentTarget.scrollLeft = e.currentTarget.scrollWidth;
                    }}
                    onChange={(e) => {
                      setManualTxCode(e.target.value);
                      const el = e.currentTarget;
                      requestAnimationFrame(() => {
                        el.scrollLeft = el.scrollWidth;
                      });
                    }}
                    placeholder="Transfer code (e.g. a1b2c3d4)"
                    className="flex-1 min-w-0 overflow-x-auto px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!manualTxCode.trim()) return;
                      void readCompanionTransferPackage(
                        manualTxCode.trim(),
                        internalOriginRef.current
                      ).then((pkg) => {
                        if (pkg) setIncomingTransfer(pkg);
                        else setErrorMessage("Transfer package not found.");
                      });
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer shrink-0"
                  >
                    Fetch
                  </button>
                </div>
              </div>
            )}

            {/* Upload to Tablet (Profile .json/.tcl + Full Backup .json) */}
            <div className="grid grid-cols-2 gap-2">
              <label className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-amber-400/50 flex flex-col items-center justify-center text-center cursor-pointer space-y-1">
                <Upload className="w-4 h-4 text-amber-400" />
                <span className="font-bold text-white">Send Profile</span>
                <span className="text-[10px] text-slate-400">.json / .tcl</span>
                <input
                  type="file"
                  accept=".json,.tcl,application/json,text/plain"
                  onChange={(e) => {
                    void handleUploadProfileFile(e);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>

              <label className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-sky-400/50 flex flex-col items-center justify-center text-center cursor-pointer space-y-1">
                <Upload className="w-4 h-4 text-sky-400" />
                <span className="font-bold text-white">Send Backup</span>
                <span className="text-[10px] text-slate-400">Restore .json</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => {
                    void handleUploadBackupFile(e);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>
            </div>

            {/* Export / Mail Shots or Profiles from Phone */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  void handleShareOrMailData(
                    "Shot History Export",
                    `pantarhei-shots-${new Date().toISOString().slice(0, 10)}.json`,
                    catalog?.recentShots || [],
                    "share"
                  )
                }
                className="flex-1 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center justify-center space-x-1 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Share Shots</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleShareOrMailData(
                    "Profiles Export",
                    `pantarhei-profiles-${new Date().toISOString().slice(0, 10)}.json`,
                    catalog?.profiles || [],
                    true
                  )
                }
                className="flex-1 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center justify-center space-x-1 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5 text-sky-400" />
                <span>Mail Profiles</span>
              </button>
            </div>

            {/* Shot History Search & Viewer on Phone */}
            <div className="space-y-2 pt-1 border-t border-slate-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={shotQuery}
                  onChange={(e) => setShotQuery(e.target.value)}
                  placeholder="Search shot history (bean, profile, notes...)"
                  className="w-full pl-8 pr-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>

              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {filteredShots.length === 0 ? (
                  <div className="text-center text-[11px] text-slate-500 py-3">
                    No matching shots synced yet.
                  </div>
                ) : (
                  filteredShots.map((s) => {
                    const isOpen = expandedShotId === s.id;
                    return (
                      <div
                        key={s.id}
                        className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedShotId(isOpen ? null : s.id)}
                          className="w-full text-left flex items-center justify-between cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">{s.beanName}</div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {s.profileTitle} · {s.dose}g → {s.actualYield.toFixed(1)}g ({s.durationSeconds.toFixed(0)}s)
                            </div>
                          </div>
                          {typeof s.rating === "number" && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] shrink-0">
                              ★ {s.rating}
                            </span>
                          )}
                        </button>
                        {isOpen && (
                          <div className="pt-1.5 border-t border-slate-800/80 text-[11px] text-slate-300 space-y-1">
                            <div>
                              Roaster: {s.beanRoaster}
                              {s.tds ? ` · TDS ${s.tds}%` : ""}
                              {s.extractionYield ? ` · EY ${s.extractionYield}%` : ""}
                            </div>
                            {s.notes && <div className="text-slate-400 italic">"{s.notes}"</div>}
                            <div className="flex gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleShareOrMailData(
                                    `Shot ${s.beanName}`,
                                    `shot-${s.id}.json`,
                                    s,
                                    "share"
                                  )
                                }
                                className="px-2 py-1 rounded bg-slate-800 text-[10px] text-emerald-300 cursor-pointer"
                              >
                                Share Shot
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleShareOrMailData(
                                    `Shot ${s.beanName}`,
                                    `shot-${s.id}.json`,
                                    s,
                                    true
                                  )
                                }
                                className="px-2 py-1 rounded bg-slate-800 text-[10px] text-sky-300 cursor-pointer"
                              >
                                Email Shot
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
        {/* TAB 6: ADMIN BARISTA CONSOLE (Full Drinker Details + Backup Export/Email) */}
        {activeTab === "admin" && roleAccess.isAdminBarista && (
          <div className="space-y-3 text-xs">
            {/* Section A: Backup & Email Export */}
            <div className="p-3 rounded-2xl bg-slate-950 border border-amber-500/40 space-y-2.5">
              <div className="flex items-center space-x-1.5 font-bold text-amber-300">
                <Shield className="w-4 h-4" />
                <span>Admin Backups (Download or Email)</span>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-300 font-semibold">Settings-Only (.json)</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={isExportingAdminBackup}
                      onClick={() => void handleAdminExportBackup("settings", false)}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-[10.5px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3 h-3" />
                      <span>Download</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExportingAdminBackup}
                      onClick={() => void handleAdminExportBackup("settings", true)}
                      className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[10.5px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Mail className="w-3 h-3" />
                      <span>Email</span>
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-300 font-semibold">Full Backup (.json)</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={isExportingAdminBackup}
                      onClick={() => void handleAdminExportBackup("full", false)}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-[10.5px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3 h-3" />
                      <span>Download</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExportingAdminBackup}
                      onClick={() => void handleAdminExportBackup("full", true)}
                      className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[10.5px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Mail className="w-3 h-3" />
                      <span>Email</span>
                    </button>
                  </div>
                </div>
                <a
                  href={`${internalOriginRef.current}/api/v1/data/export`}
                  download="decaid-full-archive.zip"
                  onClick={(e) => {
                    const dateTag = new Date().toISOString().slice(0, 10);
                    const filename = `decaid-full-archive-${dateTag}.zip`;
                    const exportUrl = `${internalOriginRef.current}/api/v1/data/export`;
                    if (isAndroidWrapper && window.PantaRheiAndroid?.downloadUrlToDevice) {
                      e.preventDefault();
                      window.PantaRheiAndroid.downloadUrlToDevice(
                        exportUrl,
                        filename,
                        "application/zip"
                      );
                      setStatusMessage("Downloading full Decaid archive (.zip)...");
                      return;
                    }
                    e.preventDefault();
                    setStatusMessage("Downloading full Decaid archive (.zip)...");
                    fetch(exportUrl)
                      .then((res) => {
                        if (!res.ok) throw new Error(`HTTP ${res.status}`);
                        return res.blob();
                      })
                      .then((blob) => {
                        downloadBlob(blob, filename);
                        setStatusMessage(`Downloaded ${filename}.`);
                      })
                      .catch(() => {
                        setErrorMessage("Could not download Decaid archive (.zip) from tablet.");
                      });
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-bold text-[11px] flex items-center justify-center gap-1.5"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Download Full Decaid Archive (.zip)</span>
                </a>
              </div>
            </div>

            {/* Section B: Full Drinker Directory (Includes Phone Numbers for Admin) */}
            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-emerald-400" />
                  <span>Drinkers Directory ({adminCustomers.length})</span>
                </span>
                <button
                  type="button"
                  onClick={() => void loadAdminCustomers()}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  aria-label="Refresh drinkers"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingAdminCustomers ? "animate-spin" : ""}`} />
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={adminCustomerQuery}
                  onChange={(e) => setAdminCustomerQuery(e.target.value)}
                  placeholder="Search by name or phone..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                />
              </div>
              <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                {filteredAdminCustomers.length === 0 ? (
                  <div className="text-center text-[11px] text-slate-500 py-3">
                    {isLoadingAdminCustomers ? "Loading drinkers…" : "No drinkers found."}
                  </div>
                ) : (
                  filteredAdminCustomers.map((c) => (
                    <div
                      key={c.id}
                      className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white truncate">{c.fullName}</span>
                        <span className="text-[10px] font-mono text-amber-300 shrink-0">
                          {c.totalDrinksServed} {c.totalDrinksServed === 1 ? "drink" : "drinks"}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>
                          {CUSTOMER_DRINK_STYLE_LABELS[c.defaultDrinkStyle] || c.defaultDrinkStyle}
                          {c.milkPreference !== "none"
                            ? ` · ${CUSTOMER_MILK_LABELS[c.milkPreference] || c.milkPreference}`
                            : ""}
                        </span>
                        {c.phone && (
                          <a
                            href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`}
                            className="inline-flex items-center gap-1 text-emerald-300 font-mono font-semibold hover:underline"
                          >
                            <Phone className="w-3 h-3" />
                            <span>{c.phone}</span>
                          </a>
                        )}
                      </div>
                      {c.notes && (
                        <div className="text-[10px] text-slate-400 italic">&ldquo;{c.notes}&rdquo;</div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
