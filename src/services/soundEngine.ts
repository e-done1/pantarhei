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
  | "deviation_alert"
  | "screensaver_collide";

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
export const SOURCE_GAIN_BOOST = 2.0;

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
  { id: "screensaver_collide", label: "Screensaver Bounce", description: "Soft chime when separate screensaver bubbles collide", primary: false },
] as const;

const VALID_PACK_IDS = new Set<SoundPackId>(SOUND_PACKS.map((p) => p.id));
const VALID_EVENT_IDS = new Set<SoundEventId>(SOUND_EVENT_META.map((e) => e.id));

export const DEFAULT_SOUND_PREFERENCES: SoundPreferences = {
  enabled: true,
  volume: 100,
  pack: "studio_glass",
  eventOverrides: {},
};

export function isValidSoundPackId(value: unknown): value is SoundPackId {
  return typeof value === "string" && VALID_PACK_IDS.has(value as SoundPackId);
}

export function clampSoundVolume(value: unknown, fallback = 100): number {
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
  if (raw.volume !== undefined) result.volume = clampSoundVolume(raw.volume, 100);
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
let masterOutputNode: AudioNode | null = null;
let masterOutputCtx: AudioContext | null = null;
let lastRulerTickAt = 0;
let lastPrimeWarmupAt = 0;

function getMasterOutputNode(audioCtx: AudioContext): AudioNode {
  if (masterOutputCtx !== audioCtx || !masterOutputNode) {
    masterOutputCtx = audioCtx;
    if (typeof audioCtx.createDynamicsCompressor === "function") {
      try {
        const limiter = audioCtx.createDynamicsCompressor();
        limiter.threshold.setValueAtTime(-3, audioCtx.currentTime);
        limiter.knee.setValueAtTime(6, audioCtx.currentTime);
        limiter.ratio.setValueAtTime(12, audioCtx.currentTime);
        limiter.attack.setValueAtTime(0.002, audioCtx.currentTime);
        limiter.release.setValueAtTime(0.08, audioCtx.currentTime);
        limiter.connect(audioCtx.destination);
        masterOutputNode = limiter;
      } catch {
        masterOutputNode = audioCtx.destination;
      }
    } else {
      masterOutputNode = audioCtx.destination;
    }
  }
  return masterOutputNode;
}

export interface SoundEngineStatus {
  supported: boolean;
  state: string;
  sampleRate: number | null;
}

export function getSoundEngineStatus(): SoundEngineStatus {
  if (typeof window === "undefined") {
    return { supported: false, state: "unsupported", sampleRate: null };
  }
  const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) {
    return { supported: false, state: "unsupported", sampleRate: null };
  }
  if (!sharedAudioCtx) {
    return { supported: true, state: "idle", sampleRate: null };
  }
  return {
    supported: true,
    state: String(sharedAudioCtx.state || "unknown"),
    sampleRate: typeof sharedAudioCtx.sampleRate === "number" ? sharedAudioCtx.sampleRate : null,
  };
}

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
 * Unlocks/resumes the singleton AudioContext on user gesture and plays a tiny
 * silent buffer (throttled) so Android WebView / AudioTrack wakes its speaker amp.
 */
export function primeSoundEngine(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended" || (ctx.state as string) === "interrupted") {
      void ctx.resume().catch(() => undefined);
    }
    const nowMs = Date.now();
    if (nowMs - lastPrimeWarmupAt >= 1500) {
      lastPrimeWarmupAt = nowMs;
      if (typeof ctx.createBuffer === "function" && typeof ctx.createBufferSource === "function") {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        src.buffer = buffer;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(ctx.currentTime);
      }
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
          ? 520
          : pack === "mechanical_brass"
          ? 1040
          : pack === "analog_espresso"
          ? 420
          : pack === "minimal_tactile"
          ? 480
          : 680;
      return [
        { freq: f, endFreq: f * 0.72, delay: 0, dur: 0.042, gain: 0.28 * volMul, type: wave },
        { freq: f * 2, endFreq: f * 1.45, delay: 0, dur: 0.026, gain: 0.09 * volMul, type: "sine" },
      ];
    }
    case "ruler_tick": {
      if (isMajor) {
        const f =
          pack === "zen_woodblock"
            ? 460
            : pack === "mechanical_brass"
            ? 880
            : pack === "analog_espresso"
            ? 360
            : pack === "minimal_tactile"
            ? 390
            : 580;
        return [
          { freq: f, endFreq: f * 0.75, delay: 0, dur: 0.044, gain: 0.26 * volMul, type: wave },
          { freq: f * 2, endFreq: f * 1.5, delay: 0, dur: 0.024, gain: 0.08 * volMul, type: "sine" },
        ];
      }
      const f =
        pack === "zen_woodblock"
          ? 760
          : pack === "mechanical_brass"
          ? 1320
          : pack === "analog_espresso"
          ? 700
          : pack === "minimal_tactile"
          ? 720
          : 920;
      return [{ freq: f, endFreq: f * 0.85, delay: 0, dur: 0.028, gain: 0.16 * volMul, type: "triangle" }];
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
        { freq: base, delay: 0, dur: 0.14, gain: 0.30 * volMul, type: wave },
        { freq: base * 1.25, delay: 0.09, dur: 0.22, gain: 0.32 * volMul, type: "sine" },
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
        { freq: base, delay: 0, dur: 0.105, gain: 0.28 * volMul, type: "sine" },
        { freq: base * 1.498, delay: 0.075, dur: 0.18, gain: 0.30 * volMul, type: "sine" },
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
        { freq: base, endFreq: base * 1.5, delay: 0, dur: 0.18, gain: 0.34 * volMul, type: wave },
        { freq: base * 2, delay: 0.11, dur: 0.18, gain: 0.22 * volMul, type: "sine" },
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
        { freq: base, delay: 0, dur: 0.15, gain: 0.30 * volMul, type: "sine" },
        { freq: base * 1.25, delay: 0.1, dur: 0.18, gain: 0.30 * volMul, type: wave },
        { freq: base * 1.5, delay: 0.21, dur: 0.32, gain: 0.32 * volMul, type: "sine" },
      ];
    }
    case "machine_ready": {
      const base = pack === "zen_woodblock" ? 440 : pack === "analog_espresso" ? 392 : 523.25;
      return [
        { freq: base, delay: 0, dur: 0.13, gain: 0.26 * volMul, type: "sine" },
        { freq: base * 1.26, delay: 0.11, dur: 0.2, gain: 0.28 * volMul, type: wave },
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
        { freq: base, delay: 0, dur: 0.085, gain: 0.25 * volMul, type: wave },
        { freq: base * ratio, delay: 0.085, dur: 0.12, gain: 0.24 * volMul, type: "sine" },
      ];
    }
    case "water_low": {
      const base = pack === "mechanical_brass" ? 493.88 : 440;
      return [
        { freq: base, delay: 0, dur: 0.15, gain: 0.28 * volMul, type: wave },
        { freq: base * 0.793, delay: 0.17, dur: 0.22, gain: 0.28 * volMul, type: "sine" },
      ];
    }
    case "cleaning_due": {
      const base = pack === "zen_woodblock" ? 587.33 : 659.25;
      return [
        { freq: base, delay: 0, dur: 0.12, gain: 0.24 * volMul, type: wave },
        { freq: base, delay: 0.16, dur: 0.15, gain: 0.24 * volMul, type: wave },
      ];
    }
    case "screensaver_collide": {
      const base =
        pack === "zen_woodblock"
          ? 587.33
          : pack === "mechanical_brass"
          ? 783.99
          : pack === "analog_espresso"
          ? 523.25
          : pack === "minimal_tactile"
          ? 659.25
          : 739.99;
      return [
        { freq: base, endFreq: base * 1.02, delay: 0, dur: 0.085, gain: 0.18 * volMul, type: wave },
        { freq: base * 1.498, endFreq: base * 1.46, delay: 0.022, dur: 0.095, gain: 0.11 * volMul, type: "sine" },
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
    100
  ) / 100;
  if (volumeScale <= 0) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  const scheduleNotes = (audioCtx: AudioContext) => {
    // 8ms lookahead avoids clipped attack transients on Android WebView render quanta
    const now = audioCtx.currentTime + 0.008;
    const output = getMasterOutputNode(audioCtx);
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
      const peak = Math.min(0.95, Math.max(0.001, note.gain * volumeScale * SOURCE_GAIN_BOOST));
      const attack = Math.min(0.003, note.dur * 0.2);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.dur);
      osc.connect(gain);
      gain.connect(output);
      if (typeof osc.addEventListener === "function") {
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
      }
      osc.start(t0);
      osc.stop(t0 + note.dur + 0.025);
    }
  };

  try {
    if (ctx.state === "suspended" || (ctx.state as string) === "interrupted") {
      const requestedAt = Date.now();
      const resumePromise = ctx.resume();
      if (resumePromise && typeof resumePromise.then === "function") {
        void resumePromise
          .then(() => {
            if (ctx.state !== "running") return;
            // Allow ruler ticks to play if context resumed promptly (<120ms) instead of dropping them
            if (event === "ruler_tick" && Date.now() - requestedAt > 120) return;
            try {
              scheduleNotes(ctx);
            } catch {}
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
