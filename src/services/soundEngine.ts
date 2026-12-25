/**
 * PantaRhei Tactile Web Audio Sound Library
 *
 * 100% offline synthesized Web Audio cues (0 KB external assets, zero network calls).
 * Supports 5 curated sound packs (Default + 4 alternatives), per-event overrides,
 * per-barista inherit/custom/muted profiles, singleton AudioContext priming,
 * and rate-limited ruler detent ticks.
 */

export type SoundPackId =
  | "studio_glass"
  | "zen_woodblock"
  | "mechanical_brass"
  | "analog_espresso"
  | "minimal_tactile";

export type SoundEventId =
  | "button_click"
  | "ruler_tick"
  | "barista_load"
  | "drinker_load"
  | "shot_start"
  | "shot_end"
  | "machine_ready"
  | "water_low"
  | "cleaning_due"
  | "deviation_alert";

export type SoundVariantChoice = "pack" | SoundPackId | "off";

export interface SoundPackMeta {
  id: SoundPackId;
  name: string;
  tagline: string;
}

export interface SoundEventMeta {
  id: SoundEventId;
  label: string;
  description: string;
  primary: boolean;
}

export interface SoundPreferences {
  enabled: boolean;
  volume: number; // 0..100
  pack: SoundPackId;
  eventOverrides: Partial<Record<SoundEventId, SoundVariantChoice>>;
}

export interface BaristaSoundOverride {
  mode: "inherit" | "custom" | "muted";
  pack?: SoundPackId;
  volume?: number; // 0..100
  eventOverrides?: Partial<Record<SoundEventId, SoundVariantChoice>>;
}

export const SOUND_PREFS_STORAGE_KEY = "pantarhei_sound_prefs_v1";
export const SOUND_PREFS_STORE_KEY = "sound_prefs_v1";

export const SOUND_PACKS: readonly SoundPackMeta[] = [
  { id: "studio_glass", name: "Studio Glass", tagline: "Default · crisp modern chimes" },
  { id: "zen_woodblock", name: "Zen Woodblock", tagline: "Organic bamboo & singing bowl" },
  { id: "mechanical_brass", name: "Mechanical Brass", tagline: "Aperture clicks & warm brass" },
  { id: "analog_espresso", name: "Analog Espresso", tagline: "Soft switches & warm synth" },
  { id: "minimal_tactile", name: "Minimal Tactile", tagline: "Ultra-quiet low micro-ticks" },
] as const;

export const SOUND_EVENT_META: readonly SoundEventMeta[] = [
  { id: "button_click", label: "Button Click", description: "Short tactile tap on UI buttons", primary: true },
  { id: "ruler_tick", label: "Ruler Tick", description: "Detent tick while sliding values", primary: true },
  { id: "barista_load", label: "Barista Loaded", description: "Warm ascending switch motif", primary: true },
  { id: "drinker_load", label: "Drinker Loaded", description: "Brighter welcome chime", primary: true },
  { id: "shot_start", label: "Shot Start", description: "Intentional extraction start pulse", primary: true },
  { id: "shot_end", label: "Shot End", description: "Resolving finish cadence", primary: true },
  { id: "machine_ready", label: "Machine Ready", description: "Warm-up complete notification", primary: false },
  { id: "water_low", label: "Water Low", description: "Gentle refill alert", primary: false },
  { id: "cleaning_due", label: "Cleaning Due", description: "Subtle maintenance reminder", primary: false },
  { id: "deviation_alert", label: "Ref Deviation Alert", description: "Subtle dual-tone cue when live shot drifts from reference band", primary: false },
] as const;

const VALID_PACK_IDS = new Set<SoundPackId>(SOUND_PACKS.map((p) => p.id));
const VALID_EVENT_IDS = new Set<SoundEventId>(SOUND_EVENT_META.map((e) => e.id));

export const DEFAULT_SOUND_PREFERENCES: SoundPreferences = {
  enabled: true,
  volume: 70,
  pack: "studio_glass",
  eventOverrides: {},
};

export function isValidSoundPackId(value: unknown): value is SoundPackId {
  return typeof value === "string" && VALID_PACK_IDS.has(value as SoundPackId);
}

export function clampSoundVolume(value: unknown, fallback = 70): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function normalizeEventOverrides(
  raw: unknown
): Partial<Record<SoundEventId, SoundVariantChoice>> {
  const out: Partial<Record<SoundEventId, SoundVariantChoice>> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_EVENT_IDS.has(k as SoundEventId)) continue;
    if (v === "off" || v === "pack" || isValidSoundPackId(v)) {
      if (v !== "pack") out[k as SoundEventId] = v;
    }
  }
  return out;
}

export function normalizeSoundPreferences(raw?: Partial<SoundPreferences> | null): SoundPreferences {
  const input = raw || {};
  return {
    enabled: typeof input.enabled === "boolean" ? input.enabled : DEFAULT_SOUND_PREFERENCES.enabled,
    volume: clampSoundVolume(input.volume, DEFAULT_SOUND_PREFERENCES.volume),
    pack: isValidSoundPackId(input.pack) ? input.pack : DEFAULT_SOUND_PREFERENCES.pack,
    eventOverrides: normalizeEventOverrides(input.eventOverrides),
  };
}

export function normalizeBaristaSoundOverride(
  raw?: Partial<BaristaSoundOverride> | null
): BaristaSoundOverride | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const mode = raw.mode === "custom" || raw.mode === "muted" ? raw.mode : "inherit";
  const result: BaristaSoundOverride = { mode };
  if (isValidSoundPackId(raw.pack)) result.pack = raw.pack;
  if (raw.volume !== undefined) result.volume = clampSoundVolume(raw.volume, 70);
  const overrides = normalizeEventOverrides(raw.eventOverrides);
  if (Object.keys(overrides).length > 0) result.eventOverrides = overrides;
  return result;
}

export function resolveEffectiveSoundPreferences(
  globalPrefs: SoundPreferences,
  baristaOverride?: BaristaSoundOverride | null
): SoundPreferences {
  const base = normalizeSoundPreferences(globalPrefs);
  if (!baristaOverride || baristaOverride.mode === "inherit") return base;
  if (baristaOverride.mode === "muted") {
    return { ...base, enabled: false };
  }
  return {
    enabled: true,
    volume: baristaOverride.volume !== undefined ? clampSoundVolume(baristaOverride.volume, base.volume) : base.volume,
    pack: isValidSoundPackId(baristaOverride.pack) ? baristaOverride.pack : base.pack,
    eventOverrides: {
      ...base.eventOverrides,
      ...normalizeEventOverrides(baristaOverride.eventOverrides),
    },
  };
}

export function resolveEventPack(prefs: SoundPreferences, event: SoundEventId): SoundPackId | null {
  if (!prefs.enabled || prefs.volume <= 0) return null;
  const ov = prefs.eventOverrides?.[event];
  if (ov === "off") return null;
  if (isValidSoundPackId(ov)) return ov;
  return isValidSoundPackId(prefs.pack) ? prefs.pack : "studio_glass";
}

export function loadSoundPreferences(): SoundPreferences {
  if (typeof localStorage === "undefined") return { ...DEFAULT_SOUND_PREFERENCES, eventOverrides: {} };
  try {
    const raw = localStorage.getItem(SOUND_PREFS_STORAGE_KEY);
    if (raw) {
      return normalizeSoundPreferences(JSON.parse(raw) as Partial<SoundPreferences>);
    }
  } catch {}
  return { ...DEFAULT_SOUND_PREFERENCES, eventOverrides: {} };
}

export function saveSoundPreferences(prefs: SoundPreferences): SoundPreferences {
  const normalized = normalizeSoundPreferences(prefs);
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(SOUND_PREFS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {}
  }
  return normalized;
}

// Active runtime preferences (automatically kept in sync by App.tsx with active barista override)
let activeSoundPrefs: SoundPreferences = { ...DEFAULT_SOUND_PREFERENCES, eventOverrides: {} };
let sharedAudioCtx: AudioContext | null = null;
let lastRulerTickAt = 0;

export function setActiveSoundPreferences(prefs: SoundPreferences): void {
  activeSoundPrefs = normalizeSoundPreferences(prefs);
}

export function getActiveSoundPreferences(): SoundPreferences {
  return activeSoundPrefs;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new AudioCtx();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Unlocks/resumes the singleton AudioContext on the first user gesture
 * so Android WebView / tablet browsers allow immediate sound playback.
 */
export function primeSoundEngine(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
  } catch {}
}

interface ToneSpec {
  freq: number;
  endFreq?: number;
  delay: number;
  dur: number;
  gain: number;
  type?: OscillatorType;
}

function buildPattern(event: SoundEventId, pack: SoundPackId, isMajor = false): ToneSpec[] {
  const volMul =
    pack === "minimal_tactile" ? 0.5 : pack === "mechanical_brass" ? 0.65 : pack === "analog_espresso" ? 0.85 : 1.0;

  const wave: OscillatorType =
    pack === "zen_woodblock"
      ? "triangle"
      : pack === "mechanical_brass"
      ? "triangle"
      : pack === "analog_espresso"
      ? "sine"
      : "sine";

  switch (event) {
    case "button_click": {
      const f =
        pack === "zen_woodblock"
          ? 410
          : pack === "mechanical_brass"
          ? 920
          : pack === "analog_espresso"
          ? 290
          : pack === "minimal_tactile"
          ? 340
          : 540;
      return [{ freq: f, endFreq: f * 0.7, delay: 0, dur: 0.025, gain: 0.065 * volMul, type: wave }];
    }
    case "ruler_tick": {
      if (isMajor) {
        const f =
          pack === "zen_woodblock"
            ? 370
            : pack === "mechanical_brass"
            ? 780
            : pack === "analog_espresso"
            ? 235
            : pack === "minimal_tactile"
            ? 260
            : 490;
        return [{ freq: f, endFreq: f * 0.74, delay: 0, dur: 0.028, gain: 0.06 * volMul, type: wave }];
      }
      const f =
        pack === "zen_woodblock"
          ? 540
          : pack === "mechanical_brass"
          ? 1180
          : pack === "analog_espresso"
          ? 340
          : pack === "minimal_tactile"
          ? 315
          : 660;
      return [{ freq: f, endFreq: f * 0.86, delay: 0, dur: 0.016, gain: 0.032 * volMul, type: "sine" }];
    }
    case "barista_load": {
      const base =
        pack === "zen_woodblock"
          ? 392
          : pack === "mechanical_brass"
          ? 440
          : pack === "analog_espresso"
          ? 330
          : pack === "minimal_tactile"
          ? 370
          : 493.88;
      return [
        { freq: base, delay: 0, dur: 0.13, gain: 0.08 * volMul, type: wave },
        { freq: base * 1.25, delay: 0.09, dur: 0.21, gain: 0.085 * volMul, type: "sine" },
      ];
    }
    case "drinker_load": {
      const base =
        pack === "zen_woodblock"
          ? 523.25
          : pack === "mechanical_brass"
          ? 587.33
          : pack === "analog_espresso"
          ? 440
          : pack === "minimal_tactile"
          ? 493.88
          : 659.25;
      return [
        { freq: base, delay: 0, dur: 0.095, gain: 0.072 * volMul, type: "sine" },
        { freq: base * 1.498, delay: 0.075, dur: 0.17, gain: 0.078 * volMul, type: "sine" },
      ];
    }
    case "shot_start": {
      const base =
        pack === "zen_woodblock"
          ? 293.66
          : pack === "mechanical_brass"
          ? 392
          : pack === "analog_espresso"
          ? 246.94
          : pack === "minimal_tactile"
          ? 277.18
          : 349.23;
      return [
        { freq: base, endFreq: base * 1.5, delay: 0, dur: 0.18, gain: 0.085 * volMul, type: wave },
        { freq: base * 2, delay: 0.11, dur: 0.17, gain: 0.048 * volMul, type: "sine" },
      ];
    }
    case "shot_end": {
      const base =
        pack === "zen_woodblock"
          ? 523.25
          : pack === "mechanical_brass"
          ? 659.25
          : pack === "analog_espresso"
          ? 493.88
          : pack === "minimal_tactile"
          ? 440
          : 587.33;
      return [
        { freq: base, delay: 0, dur: 0.15, gain: 0.08 * volMul, type: "sine" },
        { freq: base * 1.25, delay: 0.1, dur: 0.17, gain: 0.078 * volMul, type: wave },
        { freq: base * 1.5, delay: 0.21, dur: 0.32, gain: 0.082 * volMul, type: "sine" },
      ];
    }
    case "machine_ready": {
      const base = pack === "zen_woodblock" ? 440 : pack === "analog_espresso" ? 392 : 523.25;
      return [
        { freq: base, delay: 0, dur: 0.12, gain: 0.065 * volMul, type: "sine" },
        { freq: base * 1.26, delay: 0.11, dur: 0.19, gain: 0.065 * volMul, type: wave },
      ];
    }
    case "deviation_alert": {
      const base =
        pack === "zen_woodblock"
          ? 520
          : pack === "mechanical_brass"
          ? 640
          : pack === "analog_espresso"
          ? 415
          : pack === "minimal_tactile"
          ? 440
          : 587.33;
      const ratio = pack === "mechanical_brass" ? 0.84 : 0.89;
      return [
        { freq: base, delay: 0, dur: 0.075, gain: 0.06 * volMul, type: wave },
        { freq: base * ratio, delay: 0.085, dur: 0.11, gain: 0.055 * volMul, type: "sine" },
      ];
    }
    case "water_low": {
      const base = pack === "mechanical_brass" ? 493.88 : 440;
      return [
        { freq: base, delay: 0, dur: 0.15, gain: 0.07 * volMul, type: wave },
        { freq: base * 0.793, delay: 0.17, dur: 0.22, gain: 0.07 * volMul, type: "sine" },
      ];
    }
    case "cleaning_due": {
      const base = pack === "zen_woodblock" ? 587.33 : 659.25;
      return [
        { freq: base, delay: 0, dur: 0.11, gain: 0.055 * volMul, type: wave },
        { freq: base, delay: 0.16, dur: 0.14, gain: 0.055 * volMul, type: wave },
      ];
    }
  }
}

export function playSoundEvent(
  event: SoundEventId,
  opts?: {
    isMajor?: boolean;
    packOverride?: SoundPackId;
    volumeOverride?: number;
    forceEnable?: boolean;
  }
): void {
  if (typeof window === "undefined") return;

  if (event === "ruler_tick") {
    const nowPerf = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (nowPerf - lastRulerTickAt < 32) return;
    lastRulerTickAt = nowPerf;
  }

  const effectivePrefs: SoundPreferences = opts?.forceEnable
    ? {
        ...activeSoundPrefs,
        enabled: true,
        volume: opts.volumeOverride !== undefined ? clampSoundVolume(opts.volumeOverride) : activeSoundPrefs.volume,
        pack: opts.packOverride || activeSoundPrefs.pack,
      }
    : activeSoundPrefs;

  const pack = opts?.packOverride && opts.forceEnable
    ? opts.packOverride
    : resolveEventPack(effectivePrefs, event);
  if (!pack) return;

  const volumeScale = clampSoundVolume(
    opts?.volumeOverride !== undefined ? opts.volumeOverride : effectivePrefs.volume,
    70
  ) / 100;
  if (volumeScale <= 0) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  const scheduleNotes = (audioCtx: AudioContext) => {
    const now = audioCtx.currentTime;
    const notes = buildPattern(event, pack, Boolean(opts?.isMajor));
    for (const note of notes) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = note.type || "sine";
      const t0 = now + note.delay;
      osc.frequency.setValueAtTime(note.freq, t0);
      if (note.endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, note.endFreq), t0 + note.dur);
      }
      const peak = Math.max(0.0002, note.gain * volumeScale);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.01, note.dur * 0.35));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.addEventListener(
        "ended",
        () => {
          try {
            osc.disconnect();
            gain.disconnect();
          } catch {}
        },
        { once: true }
      );
      osc.start(t0);
      osc.stop(t0 + note.dur + 0.025);
    }
  };

  try {
    if (ctx.state === "suspended") {
      // Avoid queuing stale ticks while suspended; resume and play non-tick cues cleanly once running
      const resumePromise = ctx.resume();
      if (event === "ruler_tick") {
        void resumePromise.catch(() => undefined);
        return;
      }
      if (resumePromise && typeof resumePromise.then === "function") {
        void resumePromise
          .then(() => {
            if (ctx.state === "running") {
              try {
                scheduleNotes(ctx);
              } catch {}
            }
          })
          .catch(() => undefined);
        return;
      }
    }
    scheduleNotes(ctx);
  } catch {
    // Sound is strictly progressive enhancement; never throw into UI flows.
  }
}
