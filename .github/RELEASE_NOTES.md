**PantaRhei** is a responsive, data-intensive **Decaid WebUI skin for Decent Espresso DE1 & Bengle machines**, built for home espresso enthusiasts, specialty bars, roasters, and profile developers.

### Highlights in `v1.1.4`
- **Bollinger-Style Reference Guardrail Tunnels (Live & Static Graphs)**: Reduced-opacity proportional tolerance corridors drawn behind Pressure, Water Flow, Weight Flow, and Weight using your active `±%` deviation thresholds and noise floors — with dashed outer rails, inner reference spread fill, and subtle dotted median spines. Projects ahead of the live cursor as a real-time steering tunnel (with a compact **`Tunnel (N)`** toolbar toggle pill), and renders on all static shot graphs (Cockpit Last-Shot, Post-Shot Summary, and Shot History Inspector), with independent **`Live Tunnel`** / **`Static Tunnel`** toggles in both the `Refs (N)` popover and **Settings → Reference Envelope & % Deviation Alerts**.
- **Role-Based Mobile Companion**: Drinker-only users see **`Check-In`** (with self-edit profile panel) and **`My Drinks`** (personal history); non-admin Baristas get all 5 barista tabs + Voice Control; the **Admin Barista** (first barista by default or reassigned via `Make Admin`) unlocks a dedicated **`Admin`** tab with **Settings-Only JSON** / **Full JSON** backup download & email (secrets scrubbed), 1-tap **Full Decaid Archive (`.zip`)**, and a searchable **Drinkers Directory** with clickable `tel:` phone links.
- **Admin-Only Private Phone Visibility**: Drinker phone numbers remain strictly hidden across standard tablet and phone views and are only exposed to the active Admin Barista (`CustomerSummaryPanel` on tablet and `Admin` tab on Mobile Companion).
- **Android Install App Prompt & PWA Manifest**: Added `public/companion-manifest.webmanifest` and an Android **Install PantaRhei App** banner inside Mobile Companion (`beforeinstallprompt` 1-tap install, APK download fallback when available, or Chrome *Add to Home screen* tip).
- **Clarified Transfer Tab UX**: Replaced the unlabeled input beside `Fetch` with a clearly explained **"Receive Staged Backup from Tablet"** card and horizontal auto-scrolling code input so long codes are never clipped.
- **Larger QR Codes & Tablet Polish**: Enlarged QR codes across Guest, Barista, Personal ID, Last Shot Summary (`+25%`), and Settings modals for faster phone scanning, alongside the full guest switching toolbar, drink-history-backed Cellar bean matching, camera-only QR scanner fallback, crisp circular PNG barista medallion, `<bean_name>_<dd>_<mm>_<yyyy>.png` shot card filenames, and persistent dose/yield/baristas/drinkers across skin updates.

### Highlights in `v1.1.3H`
- **Step Trigger Progression Legend**: Overdose-inspired step-exit progression rail aligned directly beneath graph vertical step lines, with metric-matched graph colors, right-pointing `→` progression arrows, and pressure units displayed clearly in **`bars`** (e.g., `>3 bars`, `<2.5 bars`).
  - **Interactive X-Aligned HTML Rail** on static graphs (Cockpit Last Shot, Shot History Inspector, and Post-Shot Summary): hover/click any trigger pill to shade its step span and view diagnostic details (`from → to · condition · actual value @ time`).
  - **Pure 2D Canvas Sub-Rail** on Live Extraction (showing the live armed next trigger) and exported **`1200×675` Shot Card PNGs**.
  - **Fallback-Timer & Final-Stop Classification**: Trailing `0.35s` frame window accounts for 10 Hz DE1 telemetry lag; timer fallbacks render dashed pills with `!`, and shot endings classify cleanly (`■ 38.2g`, `■ 60ml`, `■ 28s`, `■ Stop`), with 2-lane collision avoidance.
  - **Controls**: `Triggers` toggle pill on the cockpit/live legend bar (hidden in Simplicity Mode) and `showStepTriggers` checkbox under **Settings → Shot Card PNG** (enabled by default).

### Highlights in `v1.1.3`
- **Split-Pane Shot History Studio**: Master-detail archive with KPI trend strip (`N shots · Avg Xs · Avg EY% · Best ★ @ Grind`), 1-tap **`Compare Last 3`**, touch-safe search, grouping (`All / Day / Bean`), compact/card density, cockpit-style channel pills (`Pressure`, `Flow`, `Wt Flow`, `Weight`, `Temp`, `dR/dt`, `Flags` + sensitivity), scrubbed readouts, step exit badges, and preserved 4-section Edit Shot form.
- **2–5 Shot Graph Overlay Comparator**: Distinct `#1–#5` color-coded legend pills (click to **Solo**, `★` Base, hide/show, `±0.5s` nudge), cockpit channel toggles + quick presets (`P + Flow`, `P Only`, `Flow`, `All Tech`), 4 alignment modes (`0.0s`, `1st Drop`, `Peak P`, `Profile Step`), `ΔP / ΔF` deviation sub-chart, synchronized cursor readouts, Light/Dark **"What Changed?" Diff Matrix**, and **`1280×860` comparison PNG export**.
- **Shared `(Bean + Profile)` Reference Envelope & Percentage-Based Deviation Alerts**: Quiet-by-default detection against 2–3 matching reference shots (`Auto` or `Custom Pinned`) with proportional **`%` thresholds** (`Strict 8%/12%`, `Normal 12%/18%`, `Relaxed 20%/28%`, custom `±5–40%` / `±5–50%` sliders) and low-pressure noise floors. Passive floating `Δ` pills + subtle dual-tone `deviation_alert` sound during live extraction; clickable `Δ` pills on static graphs revealing **shaded min–max bands**, **faint reference curves**, diagnostic summary bar, `Refs (N)` popover, Settings defaults card, and 1-tap **Open in Multi-Shot Comparator** handoff.
- **Video Walkthroughs (`v1.1.4`)**: [PantaRhei Cockpit Demo (v1.1.4)](https://youtu.be/MkpGYt-wxEE) · [Mobile Companion Demo (v1.1.4)](https://youtu.be/2fob1wm8SCo) *(previous `v1.1.2` demos: [Cockpit v1.1.2](https://youtu.be/P0oZ5_JNgFs) · [Companion v1.1.2](https://youtu.be/a_9yHD7cP44))*.

### Previous Highlights in `v1.1.2`
- **Tactile Sound Library & Per-Barista Audio Profiles**: 100% offline Web Audio synthesis with 5 sound packs (*Studio Glass*, *Zen Woodblock*, *Mechanical Brass*, *Analog Espresso*, *Minimal Tactile*), distinct per-event sounds (`Button Click`, `Ruler Tick`, `Barista Loaded`, `Drinker Loaded`, `Shot Start`, `Shot End`, plus utility cues), per-event overrides with instant preview, master volume, and per-barista `Inherit / Custom / Muted` profiles.
- **Precision Ruler Slider & Smart Grind Clustered Range Scanner**: Clicking Dose, Desired Yield, Grind, Steam, Water, Flush, TDS, or Shot Rating expands an inline constant-gap ruler (`0.1` resolution, `1×/5×/10×` speed, flick inertia, ratio/preset quick-jumps, tap-away + 8s auto-close) with one-tap **`⤢ Wide`** anchored flyout and built-in **`⌨` mini keypad** (keeping `±0.1/±1`, `−`, `+` intact). Smart Grind scans historical shots per grinder with 1D density clustering to filter out typo outliers and size tick gaps automatically.
- **Decent Commons Readiness — MIT License, Privacy Disclosure & 100% Offline Fonts**:
  - Declared the **MIT License** in `LICENSE`, `package.json`, and `README.md`.
  - Added [`PRIVACY.md`](PRIVACY.md) documenting local-only defaults and every opt-in outbound connection (all **Google Gemini AI** calls — connection test, voice cockpit control, bag label scanner — plus custom OpenAI-compatible endpoints and **Visualizer.coffee**), exact payloads sent, and opt-out controls.
  - Self-hosted **Cinzel**, **Inter**, and **JetBrains Mono** variable `.woff2` fonts (SIL OFL-1.1) inside the bundle and removed all external Google Fonts CDN links so PantaRhei makes **zero automatic internet requests on load**.
- **Dual Shot Comparison & Golden Shot Alignment**: Compare any two shots (or auto-matched Golden Shot) side-by-side with optional first-drop alignment and inferred step-exit badges.
- **Visual Profile Curve Editor & Visualizer.coffee Import**: Interactive drag-to-edit pressure/flow profile curve editor plus import from Visualizer.coffee share links, shot IDs, or pasted JSON with step-diff previews.
- **Stop-Early & Virtual Scale Prediction**: Learns shot drip offset and virtual-scale target volume (`computeShotWaterInMl`) for tighter stop-at-weight consistency.
- **Bar Workflow, Audio/Display Scaling & Dynamic Plugin Surfaces**: Configurable UI scale %, bar display/audio preferences, quick favorite/recent bag shortcut pills, dynamic Decaid plugin skin mounting (`pluginSurfaces.ts`), and automated ZIP package verification (`scripts/verify-zip-package.mjs`).

---

### Installation in Decaid
1. **Recommended (Auto-Updates in Decaid)**:
   Open **Decaid Dashboard -> Skins -> Install from GitHub Release** and enter `e-done1/pantarhei` (asset `pantarhei.zip`).
2. **Manual ZIP Install**:
   Download `pantarhei.zip` from **Assets** below and install it via **Install from ZIP** in Decaid. (Optional: download `pantarhei-companion.apk` for Android LAN mic/camera voice companion support.)

### Data & Privacy
Zero user data is collected or sent externally by default. See [`PRIVACY.md`](PRIVACY.md) for full details on optional opt-in integrations (**Google Gemini AI**, custom OpenAI-compatible LLM, **Visualizer.coffee**) and how to opt out.

### Compatibility & License
- **License**: [MIT License](LICENSE) (bundled fonts licensed under SIL OFL-1.1)
- **Target Platforms**: Decaid / ReaPrime (`0.9.x+`) and Streamline-Bridge REST & WebSocket API v1 (`rest_v1.yml`, `websocket_v1.yml`)
- **Optional Plugins**: `dye2.reaplugin`, Visualizer.coffee
