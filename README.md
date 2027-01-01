# PantaRhei

**PantaRhei** (`v1.1.5`) is a high-craft, data-intensive Decaid web UI skin for Decent Espresso **DE1** and **Bengle** machines. Built for home espresso enthusiasts, specialty coffee bars, roasters, and profile developers, it brings together 60 FPS live extraction physics, a Hybrid Step Trigger Progression Legend (`>bars`, `ml/s`, `g →`), a Split-Pane Shot History Studio & 2–5 shot overlay comparator, percentage-based Reference Deviation Alerts with reduced-opacity **Bollinger-style Guardrail Tunnels** on live & static graphs (independent `Live Tunnel` / `Static Tunnel` toggles + live `Tunnel (N)` pill), an always-visible **`Ghost`** Golden Shot overlay pill, an interactive cockpit **`Steam`** popover, an Android WebView-safe **Aquatic Water Dock** with collapse handle, configurable **DE1 Water Tank Refill Cutoff** + 2-stage amber `Refill Soon`, a **4-group, 2-level Settings hierarchy** (`Hardware`, `Cockpit`, `People`, `System`), an inline & wide precision ruler slider with Smart Grind clustering, a 5-pack offline Tactile Sound Library, **2D wall-bounce screensaver physics** with hovering Home Cafe brand & collision chime, enlarged (~2×) hovering scroll-down hints, multi-barista & drinker (customer) profiles with privacy-safe summary cards and **role-gated LAN phone companion** (`Check-In`, `My Drinks`, 5 barista tabs, and **`Admin`** console with backups & phone links), an Android **Install App** prompt & enhanced native APK, **Madball MD1** (`v1.0.1`) 2-tab Bluetooth single-doser & calibration/EDR/auto-reconnect integration, 20 illustrated Coffee Dojo & Zen Master avatars, AI voice cockpit control with instant rollback, multi-step drink workflows, cold-storage Bean Cellar physics, Light & Dark themes, independent shot-card PNG studio controls, update-proof persistence with multi-layer backups, and full ecosystem interoperability.

### Video Walkthroughs
- **[PantaRhei v1.1.4 — Cockpit & Workflow Demo (1:58)](https://youtu.be/MkpGYt-wxEE)** — Reference deviation alerts & Step Trigger Progression Rail, two-way QR barista (**Idan G.**) & drinker (**John Buckman**) check-in with `Link Phone` & Drinker Summary modal, `-45°C` Bean Cellar + Madball MD1 BLE Single-Dose Station, Wide Precision Dose & Smart Grind Rulers, live Peony/Flow extraction, Post-Shot Summary (enlarged QR), Shot History search & 5-shot overlay comparator, and Settings / Decaid `.zip` Archive backup.
- **[PantaRhei v1.1.4 — Mobile Companion Demo (0:53)](https://youtu.be/2fob1wm8SCo)** — Role-gated Drinker (**John Buckman**) & Admin Barista (**Idan G.**) walkthrough: Install App banner, `Check-In` self-edit, `My Drinks`, 1-time 6-digit Link Code pairing, AI Voice Control & Rollback, Shot Planner, UL-safe Live Monitor, AI Bag Label Scan, Transfer, and `Admin` Console (JSON/`.zip` backups & Drinkers Directory with `tel:` links).
- *Previous `v1.1.2` walkthroughs:* [Cockpit Demo (v1.1.2)](https://youtu.be/P0oZ5_JNgFs) · [Mobile Companion (v1.1.2)](https://youtu.be/a_9yHD7cP44)

---

## Visual Tour & UI Showcase

| Cockpit Overview: Aquatic Water Dock, Steam Pill, `Ghost` & `Δ` Alert | Bollinger Tunnel, Ref Curves & `%` Threshold Popover |
| :---: | :---: |
| ![PantaRhei Cockpit, Aquatic Water Dock & Telemetry](screenshots/01_cockpit_idle_and_graph.png) | ![Reference Envelope Band & Refs Popover](screenshots/22_reference_envelope_and_popover.png) |

| Split-Pane Shot History Studio & Channel Inspector | 2–5 Shot Overlay Comparator (`All Tech` & `1st Drop`) |
| :---: | :---: |
| ![Split-Pane Shot History Studio](screenshots/06_shot_history.png) | ![Multi-Shot Graph Overlay Comparator](screenshots/07_shot_inspection_graph.png) |

| Precision Ruler Slider & Built-In Keypad | Settings (`Cockpit → Brewing & Audio`): Ergonomics, Alerts & Sound |
| :---: | :---: |
| ![Precision Ruler Slider & Keypad](screenshots/23_precision_ruler_and_keypad.png) | ![Settings Brewing & Audio Tab](screenshots/24_settings_sound_and_ref_alerts.png) |

| Light Theme Cockpit & Multi-Step Drink Workflow | Live Extraction Dashboard, Guardrail Tunnel & `Tunnel (N)` Pill |
| :---: | :---: |
| ![Light Theme & Drink Workflow Runner](screenshots/13_light_theme_and_drink_workflow.png) | ![Live Extraction Dashboard](screenshots/02_live_extraction_telemetry.png) |

| Post-Shot Summary & Enlarged Top-Right QR (`+25%`) | Barista Switcher Sheet & Enlarged Companion QR |
| :---: | :---: |
| ![Post-Shot Sensory Evaluation & Enlarged QR Card](screenshots/03_post_shot_summary_modal.png) | ![Barista Switcher Sheet & Companion QR](screenshots/14_barista_switcher_sheet.png) |

| Drinker Summary Card, History Match & Guest Switcher | Customer (Drinker) Directory, Privacy & QR |
| :---: | :---: |
| ![Drinker Profile Summary & Guest Switcher](screenshots/25_customer_summary_and_switcher.png) | ![Customers Drawer, Admin Phone Privacy & Taste Memory](screenshots/15_customer_drawer_and_qr.png) |

| Barista Editor: 12 Coffee Dojo & 8 Zen Master Avatars | Tablet QR Scanner (Camera-Only Fallback) |
| :---: | :---: |
| ![Barista Editor & Coffee Dojo Avatars](screenshots/14b_barista_editor_dojo_avatars.png) | ![Tablet QR Scanner Open Camera Fallback](screenshots/16_tablet_qr_scanner_modal.png) |

| Mobile Companion (`?view=companion`): Admin, Install Banner & Voice | Mobile Companion Roles: Drinker, Admin & Barista |
| :---: | :---: |
| ![Mobile Companion Check-In, Admin Badge, Install Banner & Voice Tree](screenshots/20_mobile_companion_checkin_voice.png) | ![Mobile Companion Role Views](screenshots/26_mobile_companion_roles_and_admin.png) |

| Mobile Companion: Beans Cellar Camera & AI Label Scan | Settings: AI & Voice Hub, Safe Tool Permissions & APK QR |
| :---: | :---: |
| ![Mobile Companion Beans & Bag Scanner](screenshots/21_mobile_companion_beans_scanner.png) | ![Settings AI & Voice Tab](screenshots/17_settings_ai_and_voice.png) |

| Settings: Shot Card PNG Studio (`92×92` Medallion) | Settings (`System → Backup & Sync`): Export, `.zip` & Accordions |
| :---: | :---: |
| ![Settings Shot Card PNG Tab](screenshots/18_settings_shot_card_png.png) | ![Settings Backup & Server Restore Points](screenshots/27_settings_backup_and_restore_points.png) |

| Settings: Barista Roster & Admin Management | Bean Cellar: Weights, Single Doses & Madball MD1 |
| :---: | :---: |
| ![Settings Baristas Tab](screenshots/19_settings_baristas_management.png) | ![Specialty Bean Inventory & Madball MD1 Dosing](screenshots/04_bean_management.png) |

| Madball MD1: `Dosing Station` Tab & Auto-Batch Tally | Madball MD1: `Calibration & Settings` (`KWN`, `ADC`, `EDR`, Reconnect) |
| :---: | :---: |
| ![Madball MD1 Dosing Station Tab](screenshots/28_madball_md1_single_doser.png) | ![Madball MD1 Calibration, EDR & Auto-Reconnect Tab](screenshots/29_madball_md1_calibration_and_edr.png) |

| Settings (`Hardware → Connections & Pairing`) | Settings (`Hardware → Machine Care & Updates`): Water Cutoff |
| :---: | :---: |
| ![Settings Hardware Connections & Pairing](screenshots/30_settings_hardware_pairing.png) | ![Settings Machine Care & Water Tank Cutoff](screenshots/08_machine_maintenance_and_pairing.png) |

| Settings (`Cockpit → Screensaver`): Physics, Cafe Bubble & Chime | Recent Profiles (Editable) & A–Z Library |
| :---: | :---: |
| ![Settings Screensaver Physics & Brand Bubble](screenshots/31_settings_screensaver_physics.png) | ![Recent Profiles & A–Z Decaid Library](screenshots/05_profile_library.png) |

| Equipment & Puck Prep Routine | DE1 Machine Connection & Setup Wizard |
| :---: | :---: |
| ![Equipment Inventory & Puck Prep Routine](screenshots/09_equipment_management.png) | ![DE1 Connection & Setup Wizard](screenshots/10_de1_connection_modal.png) |

| Simplicity Mode & 4 Quick-Shot Presets | Preset Recipe Editor (`±0.1` / `±1` Toggle) |
| :---: | :---: |
| ![Simplicity Mode & 4 Quick-Shot Presets](screenshots/11_simplicity_mode_presets.png) | ![Simplicity Preset Editor](screenshots/12_simplicity_preset_editor.png) |

| Light/Dark Theme Split Overview | |
| :---: | :---: |
| ![Light and Dark Theme Split](screenshots/commons_light_dark_split.png) | |

---

## Key Features

### 1. Barista Accounts, 20 Illustrated Avatars & Per-Barista Workspaces
- **Bottom-Right Quick Barista Column & Frequent Switcher**: Located above the Exit button on the right rail, tapping the **Barista** circle opens a fast switcher showing your top 5 most frequent baristas first (plus full scrollable roster), a **`+`** button to add a barista, a Tablet **QR Scanner** trigger, and a **Mobile Companion QR** shortcut.
- **20 Illustrated Avatars (12 Coffee Dojo Fighters + 8 Coffee Zen Masters) & Custom Photo Cropper**: Choose between two diverse, hand-crafted chibi badge packs — **12 Coffee Dojo Fighters** armed with coffee weapons (Portafilter, French Press, Moka Pot, V60 Dripper, Coffee Bags, and Milk Jug in male/female pairs) and **8 Coffee Zen Masters** meditating over coffee rituals (Latte Art Zen Garden, Grind Particle Meditation, V60 Waterfall Focus, and Espresso Stream Telekinesis in male/female pairs) — or upload any photo and zoom/pan it cleanly inside the badge frame.

| Pack 1: Coffee Dojo Fighters (12) | Pack 2: Coffee Zen Masters (8) |
| :---: | :---: |
| ![Coffee Dojo Fighters Picker](screenshots/14b_barista_editor_dojo_avatars.png) | ![Coffee Zen Masters Picker](screenshots/14c_barista_editor_zen_masters.png) |
- **Isolated Per-Barista State**: Switching baristas saves and restores each user's preferred **Dark/Light Theme**, **Simplicity / Advanced Mode**, **4 Simplicity Presets**, **Clock Palette**, **Fluid Background**, **Graph Line Visibility**, **Channeling Sensitivity**, **Hidden vs. Visible Profiles**, **Most-Recent Profile Sorting**, and optional **Brewing Defaults on Switch** (default profile, coffee bean, dose, and target yield auto-pushed to DE1).
- **Administrator & Personal Gear Overrides**: The first registered barista is designated **Admin** (re-assignable in **Settings → Baristas**). Individual baristas can customize their own personal equipment/puck-prep tools recorded in DYE2 shot metadata without mutating the shared bar's global tool inventory; only an Admin removes global tools.
- **Optional 4-Digit Quick PIN & Offline QR Badges**: Keep switching 1-tap instant or protect specific accounts with an optional 4-digit PIN. Every barista gets a unique QR token (`pr:u:<id>`, or shared `pr:p:<id>`) and a 1-tap **`<barista_name>_id.png`** download button.
- **Configurable Startup Policy**: In **Settings → Baristas**, choose between restoring the **Last Active Barista** on reload or locking startup to a **Fixed Default Barista**.

### 2. Customers (Drinkers), Taste Memory & Unified Shared Identity (`pr:p:<id>`)
- **Phone & Full-Name Instant Search**: Tap the emerald **Customers (Drinkers)** button above the Barista button to search drinkers instantaneously by phone number (normalized digits) or full name/nickname (diacritic-insensitive NFD matching).
- **Adaptive Drink Cadence & Taste Memory**: Tracks each drinker's favorite drink style (`Flat White`, `Espresso`, `Americano`, `Cortado`, etc.), milk preference (`Oat`, `Whole`, `Almond`, etc.), notes, recipe overrides (dose/yield), preferred beans & profiles, total drinks served, and automatic cadence calculation (**cups/day**, **cups/week**, or **cups/month** based on history span).
- **Live Bean Cellar Stock & Smart Drink-History Bean Matcher**: When inspecting a drinker, PantaRhei checks whether their explicit favorite bean is in stock (`> 0g`); if depleted/archived, it ranks in-stock Bean Cellar bags matching their `preferredTerroirTags`, and falls back to **drink-history matching** from their past shots so returning guests always get a smart in-stock recommendation.
- **Privacy-Safe Drinker Summary Modal & Full Guest Switching (`CustomerSummaryModal`)**: Registering, checking in, or tapping the active Guest pill opens a centered summary card showing member-since date, last visit, drink cadence, preferences, Cellar match, and recent pulls with 1-tap `Re-Dial`. **Phone numbers are strictly hidden on shared views and revealed only when the active Barista has `Admin` rights** (both on the tablet and in the phone's `Admin` tab). A top toolbar provides instant guest switching (`Add Guest`, inline `Phone QR`, `Scan QR`, `Search Guests`, and quick-switch pills) without accidental sign-out.
- **Two Check-In Modes & Shared Person QR (`pr:p:<id>`)**:
  - **`Serve & Load Their Usual`**: Sets the active customer banner and immediately loads their favorite coffee, profile/workflow combo, and dose/yield overrides.
  - **`Serve Only`**: Attributes upcoming pulls to the drinker while keeping the currently loaded recipe intact.
  - **Shared Barista + Drinker ID**: Because many home espresso baristas are also drinkers, a single **1-tap Link as Barista / Link as Customer** action unifies both records under one **Shared Person QR (`pr:p:<id>`)** so one badge works for both roles.

### 3. Two-Way QR Identification & Role-Based LAN Mobile Companion (`?view=companion`)
PantaRhei supports **two-way QR workflows** directly over your local Wi-Fi network without internet access or exposing raw LAN IP addresses in phone UI screens:

- **Direction A — Scan QR by Tablet (Camera-Only Fallback in Decaid WebView):**
  - Tap **Scan QR** in the Barista Switcher, Customer Drawer, or Drinker Summary to open the scanner (uses Chromium `BarcodeDetector` with universal `jsQR` fallback plus an interactive **Emulator / Manual QR Simulate** box). Inside Decaid's WebView where live `getUserMedia` is restricted, it switches cleanly to a camera-only **`Open Camera`** capture button (`accept="image/*" capture`) with a **Front / Rear** toggle and zero clutter error banners.
  - Enlarged, high-scannability QR codes are used across Guest, Barista, Personal ID, Last Shot Summary (`+25%`), and Settings modals. Scanning `pr:u:<id>` switches the active Barista; `pr:c:<id>` loads or assigns the Customer; scanning a Shared Person QR (`pr:p:<id>`) lets you choose **Barista** or **Drinker** in 1 tap.
- **Direction B — Scan QR by Phone (LAN Mobile Companion, PWA Install & Tactile Audio):**
  - Scan the **Phone Companion Setup QR** from the Barista Editor, Customer Drawer, or Switcher to open `?view=companion` on your smartphone over LAN.
  - **Android Install App Banner & PWA Manifest**: Supporting Android phones display an **Install PantaRhei App** banner backed by `public/companion-manifest.webmanifest` (`beforeinstallprompt` 1-tap install, APK download fallback when staged, or Chrome *Add to Home screen* tip). Includes tactile Web Audio tap feedback with a header mute toggle mirroring your tablet sound preferences.
  - **Register or Check In**: New users enter their name, optional PIN/phone/usual drink, pick an illustrated **Coffee Dojo** or **Zen Master** badge (or crop a phone photo), and choose **Both (Barista + Drinker)**, **Barista only**, or **Drinker only**—creating the account on the tablet immediately and persisting a device recognition cookie (`pr_companion_id`) plus session nonce so future check-ins are 1-tap.
- **Role-Gated Tabs (`companionRoles.ts`)**:
  - **Unregistered**: **`Check-In`** only (no Voice Control).
  - **Drinker-Only**: **`Check-In`** (with inline **Edit My Drinker Profile**) + **`My Drinks`** (personal shot history filtered to the drinker) — no Voice Control or bar management tabs.
  - **Barista**: Full **5 barista tabs** (`Check-In`, `Planner`, `Live`, `Beans`, `Transfer`) + Voice Control (no `Admin` tab or drinker phone numbers).
  - **Admin Barista**: Adds the 6th **`Admin`** tab (first barista by default, or reassigned via `Make Admin`) with **Settings-Only JSON** & **Full JSON** backup Download/Email (secrets scrubbed), 1-tap **Full Decaid Archive (`.zip`)**, and a searchable **Drinkers Directory** with clickable `tel:` phone links.
- **Companion Tab Highlights**:
  1. **`Check-In`**: Displays your enlarged personal scannable QR badge (`pr:p:<id>` / `pr:u:<id>` / `pr:c:<id>`) alongside 1-tap wireless **As Barista / As Drinker / Both** check-in, profile registration, and drinker self-edit.
  2. **`My Drinks`** *(Drinkers)*: Searchable history of the signed-in drinker's own pulls with recipe details, ratings, and tasting notes.
  3. **`Planner`**: Remote shot planner to stage the next coffee bean, DE1 extraction profile, dose, yield, grind setting, and drink workflow (`PUT /api/v1/workflow` via tablet relay—automatically locked during active shots).
  4. **`Live`**: Real-time **read-only** shot monitor plotting pressure, flow, weight, temperature, and live mini curves while keeping **Start / Stop strictly on the DE1 and tablet for UL safety**. Transitions seamlessly into **Post-Shot Review** (rating, TDS%, tasting tags, barista notes).
  5. **`Beans`**: Browse active Bean Cellar bags, add or edit lots, snap cropped **Front Label** bag thumbnails, or attach **Back Label** photos for optional **AI Read Bag** form pre-fill.
  6. **`Transfer`**: Two-way sharing hub—upload `.json` / `.tcl` profiles straight from your phone into Decaid, search/view/export shot records, share/email JSON data, or paste a short transfer code in the **"Receive Staged Backup from Tablet"** card (with horizontal auto-scrolling input) to fetch a backup staged from *Tablet Settings → Backup → Phone Transfer QR*.
  7. **`Admin`** *(Admin Barista only)*: Download or email Settings-Only / Full JSON backups, grab the Full Decaid Archive (`.zip`), and search the full Drinkers Directory including clickable `tel:` phone numbers.

### 4. AI Voice Cockpit Control, Verify / Rollback & Companion Wrapper
- **Tablet-Only API Key Security**: Paste a Google Gemini API key (`AIza...`)—or configure a **Custom / Local OpenAI-Compatible Endpoint** (e.g., LM Studio on your LAN)—in **Settings → AI & Voice**. Keys are stored strictly on the tablet, sent only via HTTP headers (`x-goog-api-key` or `Authorization: Bearer`), and scrubbed automatically from all JSON backups, Decaid KV relays, and phone companion URLs.
- **Strict UL Hardware Safety & Tool Permissions**: Exposed AI function calls (`GEMINI_COCKPIT_TOOL_DECLARATIONS`) can switch profiles, select beans, edit dose/yield/grind, switch baristas, serve customers, stage drink workflows, set milk steam presets, adjust hot water settings, and navigate views—but can **never** trigger `startEspresso`, `startSteam`, `startWater`, `startFlush`, or `stop`. Each tool can be toggled individually alongside a **Daily Request Limit**.
- **Natural Commands + Phone Voice Command Subject Tree**: Say or dictate multi-intent commands in English or Hebrew—such as *"Make a Flat White for Maya"* or *"Change coffee to El Diviso, dose 18.5, yield 38"*. An expandable **Voice Commands Tree** directly below the mic bar shows every enabled capability by subject.
- **Apply Immediately + 1-Tap Verify / Cancel (Rollback)**: Voice changes apply live to the cockpit and push to DE1 immediately while displaying a **Verify / Cancel (Rollback)** card on your phone with exact before → after diffs (`Dose: 18.0g → 18.5g`, `Customer: Walk-in → Maya Cohen`, etc.). Tapping **Cancel / Rollback** atomically restores both tablet UI state and DE1 hardware workflow; starting an extraction auto-commits the snapshot.
- **Dual Capture Modes & Native Android Wrapper APK (`companion-android/`)**: Toggle between **Direct Audio → Gemini Multimodal** (great for specialty roaster names & Hebrew/English speech) and **Phone STT → LLM Text**. Because Android Chrome blocks `getUserMedia` mic capture over plain LAN `http://`, **Settings → AI & Voice** provides a scannable **Android Companion APK QR** that installs the tiny Kotlin WebView wrapper (`MainActivity.kt`) bridging native mic recording, hardware speech recognition, full-resolution `FileProvider` camera capture, TTS feedback, **`tel:` dialer forwarding** (`Intent.ACTION_DIAL`), **LAN HTTP `MediaStore.Downloads` saving** (for `.json` / `.zip` exports via `downloadUrlToDevice` & `setDownloadListener`), and **`FileProvider` Share/Email file attachments** (`saveTextFile`) over plain Wi-Fi.
- **iPhone Safari & Apple Shortcuts (`"Hey Siri"`)**: Dedicated card inside **Settings → AI & Voice** generates copyable **Tablet Inbox URL**, **`POST` JSON template**, and **Ack URL** steps so iPhone users can trigger hands-free `"Hey Siri, Panta Rhei"` voice cockpit commands via Apple Shortcuts over plain LAN Wi-Fi.

### 5. Multi-Step Drink Workflows, Milk Pitcher Steam Timers & Combos
- **Compact `Manual | Drink` Left-Pane Switcher**: Flip between **Manual** cockpit tabs (`Coffee`, `Steam`, `Water`, `Clean`) and **Drink** workflows right at the top of the left pane.
- **1-Tap Next Step Runner**: Built-in and custom multi-step workflows (e.g., *Flat White: Pull Espresso → Steam 200mL Milk*, *Americano: Pull Espresso → Dispense Hot Water*, *Cortado + Rinse*) walk baristas step-by-step—auto-staging each stage's profile, target yield, steam temperature/duration/stop-at-temp, or hot water volume before each step, then tracking DE1 completion cleanly (`Start Step 1` → `Stage Running · Advance` → `Next Step` → `Dismiss`).
- **Milk Pitcher Timers & Stop-at-Temp**: Quick pitcher timer chips (`200mL Flat White`, `120mL Cortado`, etc.) in the **Steam** tab configure steam flow, duration, heater preheat, and `stopAtTemperature`, alongside recent steam logs synced from `/api/v1/steams`.
- **Simplicity Preset Linkage**: Any Simplicity Mode quick-shot slot can optionally launch a linked multi-step drink workflow.

### 6. Light & Dark Themes, Decaid KV Sync & Shot Card PNG Studio
- **Header Switch-Clock & Theme Toggles**: The top-left cockpit stripe now pairs one compact clock switcher (`Simple` / `Advanced View`) directly beside a **Light Theme / Dark Theme** sun/moon button—propagating tokenized palettes seamlessly across React UI, SVG gauges, live charts, shot history graphs, and exported PNGs.
- **Cross-Device Decaid KV Store Persistence (`decaidStore`)**: Preferences, baristas, customers, PNG config, workflows, presets, AI non-secret preferences, and Smart Grind Memory persist through Decaid's `/api/v1/store/pantarhei/*` REST endpoints with synchronous `localStorage` fallback.
- **Independent Shot Card PNG Studio (`Settings → Shot Card PNG`)**:
  - Set the PNG export theme (**Dark PNG** or **Light PNG**) independently from your live cockpit theme.
  - Choose graphic overlays (**Minimal**, **Coffee Emblem**, **Telemetry Grid**, **Cafe Banner**), customize top banner text, toggle the *"PantaRhei"* wordmark, upload a **Bottom-Right Logo Watermark** (resized cleanly below plot lines with adjustable opacity), toggle **Barista Name & Crisp `92×92` Circular Avatar Medallion** (aspect-preserved center crop with stepped downsampling, synced to `?view=shot-card` QR links via `&ba=`) and **Customer Name** pills (`For: <First/Full Name>`—phone numbers never exported), choose which curve series, step triggers, and channeling sensitivity render in PNG/QR shares, and inspect a live 1200×675 preview. Exported PNG files automatically use `<bean_name>_<dd>_<mm>_<yyyy>.png`, and the Post-Shot Summary modal places an enlarged **`+25%` QR (`200×200px`)** at top-right while auto-closing whenever a new extraction starts (including GHC button press).

### 7. Split-Pane Shot History Studio & 2–5 Shot Overlay Comparator
- **Master-Detail History Studio**: Browse shots in a compact or card-density list grouped by **All**, **Day**, or **Bean**, paired with a live **Dial-In KPI Strip** (`N shots · Avg Xs · Avg EY% · Best ★ @ Grind`), 1-tap **`Compare Last 3`** shortcut, touch-safe search, quick filters (`Active Bean`, `Golden ★`, `9.0+`, `Clean`, `Channeled`, `My Shots`), and collapsible advanced facets.
- **Cockpit-Style Single-Shot Inspector**: Inspect any shot with the exact same toggleable channel pills as the live cockpit (`Pressure`, `Flow`, `Wt Flow`, `Weight`, `Temp`, `dR/dt`, `Flags` + `High / Med / Low` sensitivity), scrubbed hover readouts, step exit-reason badges, `Pin Ref` & `Golden ★` toggles, and the full 4-section Edit Shot form.
- **2–5 Shot Graph Overlay Comparator**: Select up to **5 shots** with distinct color-coded **`#1`–`#5` legend pills** (Amber, Cyan, Emerald, Violet, Rose — click to **Solo**, pick `★` Baseline, `Eye/EyeOff`, or nudge `±0.5s`). Features 4 alignment modes (`0.0s`, `1st Drop`, `Peak P`, `Profile Step`), `Color by Shot / Channel`, `P + Flow / P Only / Flow / All Tech` presets, toggleable **`ΔP` / `ΔF` deviation sub-chart**, synchronized cursor readouts, Light/Dark **"What Changed?" Diff Matrix**, and **`1280×860` comparison PNG export**.

### 8. Shared Reference Envelope & Percentage-Based Deviation Alerts
- **Quiet Until Something Drifts**: Automatically builds a reference envelope from 2–3 past shots sharing the same **`(Bean + Profile)`** pair (prioritizing **Pinned Refs → Golden Shots → clean highest-rated pulls**). Normal pulls stay visually clutter-free; meaningful drifts appear as localized floating **`ΔP`** / **`ΔF`** pills anchored right on the curve (first-drop aligned, sustained `≥ 0.8s`, capped at 3 pills).
- **Proportional `%` Thresholds**: Thresholds scale with the local reference median so low-pressure turbo/bloom pulls (e.g., `2 bar`) stay proportionally as sensitive as `7–9 bar` pulls. Configure **`Strict (8%/12%)`**, **`Normal (12%/18%)`**, **`Relaxed (20%/28%)`**, or custom **Pressure (`±5–40%`)** and **Flow (`±5–50%`)** sliders from either the graph's **`Refs (N)` popover** or **Settings → Appearance**.
- **Live Passive Cue vs. Static Tap-to-Overlay**: During live extraction, floating `Δ` pills stay non-interactive alongside an optional gentle dual-tone **`deviation_alert`** audio cue (disabled in Simplicity Mode). On static graphs (**Last Shot**, **Post-Shot Summary**, **History Inspector**), clicking any `Δ` pill immediately fades in the **shaded min–max envelope band**, **faint color-coded reference curves**, a diagnostic summary bar, and a 1-tap **`Open in Multi-Shot Comparator`** button.
- **Easy Reference Curation**: Pin/unpin up to 3 shots per `(Bean + Profile)` directly from the **`Refs (N)` popover**, **`Pin to Refs`** in Post-Shot Summary, or **`Pin Ref`** in the History Inspector (synced via `decaidStore`).

### 9. Precision Ruler Slider, Smart Grind Clustering & Tactile Sound Library
- **Precision Ruler Slider & Built-In Keypad**: Clicking **Dose**, **Desired Yield**, **Grind**, **Steam**, **Water**, **Flush**, **TDS**, or **Shot Rating** expands an inline constant-gap ruler (`0.1` resolution, `1× / 5× / 10×` sensitivity, flick inertia, ratio/preset quick-jumps, tap-away + 8s auto-close) with a **`⤢ Wide`** anchored flyout and built-in **`⌨` numeric keypad** — keeping `±0.1 / ±1`, `−`, and `+` buttons intact.
- **Smart Grind Clustered Range Scanner**: Scans historical shots per grinder using 1D density clustering to filter out typo outliers and size ruler tick gaps automatically around your real operating range.
- **Tactile Web Audio Sound Library (5 Offline Packs)**: Synthesized zero-asset Web Audio cues across **Studio Glass** (default), **Zen Woodblock**, **Mechanical Brass**, **Analog Espresso**, and **Minimal Tactile**, with distinct cues for `Button Click`, `Ruler Tick`, `Barista Loaded`, `Drinker Loaded`, `Shot Start`, `Shot End`, `Machine Ready`, `Water Low`, `Cleaning Due`, and `Ref Deviation Alert`. Supports master volume, per-event overrides with instant preview, and per-barista **`Inherit / Custom / Muted`** profiles.

### 10. Live Extraction Telemetry, Water Tank Stabilization & Hardware Bridge
- **Expected Target Pressure & Flow Curve Overlay**: Plots a subtle dotted reference curve directly from the active DE1 profile steps (`steps` pressure/flow, smooth vs. fast transitions, limiters, and exit triggers—even anchored mid-shot on live steps).
- **Golden Shot Ghost Trace & Stop-Early / Virtual Scale Prediction**: Always-visible **`Ghost ★`** pill on the cockpit graph overlays a faint dashed trace of your starred Golden Shot during live pulls (or opens a helpful **`No Golden Shot Set`** popover with a 1-tap button to open Shot History and star one), alongside learned drip-offset & virtual-scale volume prediction (`computeShotWaterInMl`).
- **Interactive Cockpit `Steam` Pill & Aquatic Water Dock**: Tap the cockpit `Steam` pill for an inline `Off / Auto / On` popover, target temperature stepper, and quick jump to the Steam tab. Along the bottom dock sits an Android WebView-safe **Aquatic Water Dock** (`<canvas>` optical ripples + sunlit caustics) with configurable **Dock Size (`18% / 10% / 8% / Off`)**, **Water Opacity (`15%–75%`)**, persistent **collapse drawer toggle** (`💧 ⌄ / ⌃`), and reliable theme-switch canvas repaints.
- **Enlarged (~2×) Hovering Scroll-Down Hints & Smart Post-Shot Auto-Close**: Scrollable tablet panes display tappable amber **`MORE`** / **`ACTIONS BELOW`** and compact arrow pills so hidden actions stay discoverable. Post-Shot Summary auto-closes cleanly after a configurable **`15s / 20s / 30s / Manual`** countdown (pausing on interaction; manual reopen via top-left QR has no countdown), and the `Refs (N)` popover clamps neatly inside the center pane via portal.
- **2D Wall-Bounce Screensaver Physics & Cafe Brand Bubble**: Anti-burn-in screensaver drifts diagonally with 2D wall-bounce & elastic bubble collision physics (`Slow / Medium / Dynamic`), hovering Home Cafe Title & Emblem (**`Separate Bubble` / `With Clock` / `Off`**), flush `0px` collision chime with toggle + **Test** button, and a **10–60 min** idle timeout step slider (5-min steps).
- **Hybrid Step Trigger Progression Legend (`>bars`, `ml/s`, `g →`)**: Overdose-inspired X-aligned step-exit rail beneath every graph with metric-matched colors, progression arrows, fallback-timer detection (dashed `!` pills), final-stop classification (`■ 48.4g`, `■ Stop`), and pressure clearly in **`bars`**. Interactive HTML rail with step-span shading on static graphs (**Cockpit Last Shot**, **Shot History Inspector**, **Post-Shot Summary**); pure 2D canvas 2-lane sub-rail with live armed trigger on **Live Extraction** and exported **`1200×675` Shot Card PNGs** (toggleable via `Triggers` pill or **Settings → Shot Card PNG**).
- **Real-Time Profile Step Markers & Height-Aware Badges**: Maps live DE1 `profileFrame` indices to step names, trims pre-shot boiler warmup (`preparingForShot`) so `0.0s` starts on pouring, renders non-overlapping step lines/badges, and logs executed vs. exit-skipped steps (`Profile Steps (X/Y)`).
- **Channeling Detection (`dR/dt`)**: Monitors puck resistance ($R = P/F^2$) derivative using true inter-frame deltas across Configurable Sensitivity (`High`, `Med`, `Low`) to flag suspected channeling events cleanly.
- **Stabilized Water Level Monitor & Unit Cycle (`mm` / `%` / `ml`)**: Averages 5 capacitive sensor frames over a 2–5 s outlier-trimmed window (dropping min/max to ignore pump slosh while locking quickly onto genuine refills). Click the top-right water badge anytime to cycle between **mm**, **%**, and **ml**.
- **`±0.1` / `±1.0` Dose & Yield Step Toggle & One-Off Toggle**: Toggle step granularity directly on Dose and Desired Yield controls, and flip **One-Off / Don't Track Next Shot** to pull guest/test shots without altering bean weights or dial-in history.
- **Primary Scale Protection & Version-Gated BLE Recovery**: Filters non-primary BLE scales, guards against `52x`/host conflicts, warns when pulling shot without a connected scale (if profile expects Stop-at-Weight), and enables Decaid's `connectPreferredScaleEarly` scan recovery cleanly based on gateway version.
- **Native Decaid Grinders & Smart Grind Memory**: Syncs managed grinders from `/api/v1/grinders` alongside automatic recall of your last dialed grind setting keyed by `(bean/batch, profileTitle, grinder)`.
- **Automatic Bundled Profile Seeding**: On connecting to a fresh Decaid instance, automatically seeds all 47 curated profiles (`SEY`, `Peony`, `Push`, `Tanat`, `Niche`, `Filter 3`, etc.) as top-level originals (`parentId: null`) to `/api/v1/profiles` while respecting profiles explicitly deleted in Decaid (`?visibility=deleted`).
- **Tablet-Friendly Search & Expandable Notes**: Profile and Bean drawers automatically compact headers while the soft touch keyboard is open so A–Z jump rails and search results stay visible, and long profile descriptions expand cleanly inline.

### 11. Equipment, Coffee Bean Cellar, Backups & Maintenance
- **Equipment & Cold Storage Catalog**: Track Grinders, Burrs, Baskets, Scales, Tampers, Distributors, WDT, RDT, and Freezers (including `-18°C` 12× and `-40°C` 50× physiological rest-aging physics), written to every shot and synced with **DYE2** (`dye2.reaplugin`) and **Visualizer.coffee**.
- **Coffee Bean Cellar**: Multi-bag lot tracking with FIFO/batch rollover, Single-Dose canister count tracking & consistency warnings, SCA score badges (`50–100`), cloned-lot workflow, and bag photo thumbnails.
- **Madball MD1 Bluetooth Single-Doser (`madball-md1.reaplugin` `v1.0.1`)**: Dedicated Decaid plugin (`madball-md1.reaplugin.zip` included in GitHub Releases) and redesigned **2-tab Single-Dose Station** (`Dosing Station` | `Calibration & Settings`). Install or enable it once in **Settings → Hardware → Connections & Pairing** (or **Settings → System → Plugins**); Bean Cellar **`MD1`** buttons and the Hardware popover shortcut stay hidden until installed or enabled. Supports **1 Tube** (single dose), **Set # Tubes** (auto-batch until N tubes), and **Full Bag** (auto-dose until depleted), prominent **Scale Calibration (`KWN`, `20/50/100/200g` presets)**, **Dose/Feedrate Calibration (`ADC`)**, **Error Direction (`EDR0` ±0.1g bidirectional / `EDR1` +0g positive-only)**, hopper clearing (`CLR` start / `STP` stop), slow-feed threshold (`SLW`, `0.1–6.0g`), isolated **Servo Direction (`SER0`/`SER1`)** controls (never clobbered by batch saves), **Auto-Cup (`MOD1`) ON by default** on connect, live disconnect detection (`reportDisconnected()` + `/ws/v1/devices`), single-scan discovery polling, and configurable **Auto-Connect / Auto-Reconnect** with `Retry Now` / `Stop` controls.
- **Guided Cleaning & Descale Assistant, Water Refill Cutoff & Firmware Monitoring**: Step-by-step cleaning/descale workflows with tablet safety warnings & SVG diagrams, DE1 **Water Tank Refill Cutoff** (`5–25 mm` hardware cutoff + 2-stage amber **`Refill Soon`** heads-up zone), initial-setup red-dot onboarding indicators (bubbling up to parent Settings tabs), plus live Decaid software & DE1 firmware version checks across `Stable`, `Beta`, and `Nightly` channels.
- **Update-Proof Persistence & Multi-Layer Deduplicated Backups**: Dose, Desired Yield, Baristas (with immutable QR IDs), Drinkers, sound prefs, theme, equipment, and all PantaRhei settings persist across skin and Decaid updates via Decaid KV (`decaidStore`). Backups cover three layers: (1) **Settings-Only or Full JSON** (rolling auto-backups, optional phone anonymization, strict secret/PIN scrubbing, safe merge, LAN push, and phone transfer QR); (2) **Server-Side Decaid KV Settings Restore Points** (up to 5 timestamped snapshots in `settings_snapshots_v1`); and (3) **1-Click Full Decaid Archive (`.zip`)** export/import (`store.json` + shots, beans, profiles, steams, grinders, and settings).

---

## Complete 4-Group, 12-Sub-Tab Settings Architecture

Settings uses a clean **2-level navigation hierarchy** (**4 Main Category Tabs** on Row 1 + **contextual Sub-Tab Bar** on Row 2), remembering the last sub-tab visited per group, bubbling red setup dots up to parent tabs, and collapsing secondary/advanced blocks into accordions:

| Main Tab | Sub-Tab | What You Configure |
| :---: | :--- | :--- |
| **Hardware** | **Connections & Pairing** | Decent DE1 host/port, specs, power & scan; Bluetooth Scale pairing, sleep mode & collapsed Supported Scale Models; **Madball MD1** BLE pairing, Auto-Connect/Reconnect/Auto-Cup toggles, and station shortcut. |
| **Hardware** | **Machine Care & Updates** | DE1 **Water Tank & Refill Warning** (hardware cutoff + 2-stage amber `Refill Soon`), Cleaning & Descale reminders, and DE1 Firmware / Decaid Software updates (`Stable`/`Beta`/`Nightly`). |
| **Hardware** | **Equipment** | Native `/api/v1/grinders` sync strip, global hardware catalog across 9 gear categories (with per-barista overrides vs. Admin global mutations), and Cold Storage & Freezers. |
| **Cockpit** | **Brewing & Audio** | Bar Ergonomics (UI scale, bag shortcut pills, Post-Shot Summary auto-close `15s/20s/30s/Manual`), Stop-Early Learning & Virtual Scale / Gateway Mode, **Reference Envelope & `%` Deviation Alerts**, and **Tactile Sound Library** (5 packs + collapsed Per-Event Overrides). |
| **Cockpit** | **Appearance** | Cockpit Light/Dark theme default, Home Cafe Banner title/subtitle/alignment/typography (with 68px height-fit monitor), digital clock palettes, and **Aquatic Water Dock** (`Size %` & `Opacity %`). |
| **Cockpit** | **Screensaver** | Ambient toggle & **10–60 min step slider**, **2D Wall-Bounce Drift & Speed**, **Bubble Collision Sound + Test**, Cafe Title & Emblem (`Separate Bubble / With Clock / Off`), collapsed Per-Section Color Pickers, bundled/custom wallpapers, and collapsed Sleep & Bar Safety. |
| **Cockpit** | **Shot Card PNG** | Independent Dark/Light PNG export theme, graphic overlay style, custom banner text, `"PantaRhei"` branding toggle, bottom-right logo watermark + opacity, Barista (`92×92` circular medallion) / Customer attribution toggles, graph lines, step triggers, sensitivity, and live 1200×675 preview. |
| **People** | **Baristas (N)** | Full barista roster management (`Add`, `Edit`, `Switch`, `Delete`, `Make Admin`), Coffee Dojo (12) & Zen Master (8) avatars + photo cropper, 4-digit PIN setup, startup policy (`Remember Last` vs `Fixed Default`), and QR badges. |
| **People** | **Customers (N)** | Customer (drinker) directory management, phone/name search, Admin-only private phone visibility, anonymization option for backups, drink counts, and Companion/ID QR generation. |
| **System** | **Plugins** | Declarative Plugin Surfaces toggle, Decaid native plugin toggles (incl. **`madball-md1.reaplugin` `v1.0.1`** with `Open MD1 Station` & `Calibration & EDR` shortcuts), **DYE2**, and **Visualizer.coffee**. |
| **System** | **Companion & AI** | **Android Wrapper APK download QR** & **iPhone Siri/Safari LAN Shortcut guide** (at top), tablet-only Gemini API key or Custom OpenAI-compatible LLM, capture mode, and collapsed **Exposed Cockpit Tools & Daily Limit**. |
| **System** | **Backup & Sync** | Export Full/Settings JSON, **1-click Full Decaid Archive (`.zip`)**, up to **5 Server-Side KV Restore Points**, Import with diff preview & Decaid Gateway sync, collapsed **LAN & Phone Transfer**, and collapsed **Rolling Auto-Backups**. |

---

## Resolution & Display

PantaRhei is optimized for the standard Decent DE1 landscape tablet resolution:
- **Target Resolution**: `1340 × 800`
- **Minimum Responsive Resolution**: `1005 × 552`
- **Mobile Companion (`?view=companion`)**: Responsive portrait layout (`360px+` mobile phones)

---

## Installation & Deployment

### Option A: 1-Click Install via Decaid (Recommended)
Decaid supports installing skins directly from GitHub Release assets:
1. On your Decent tablet, open **Decaid Settings** $\rightarrow$ **WebUI / Skins**.
2. Select **Install from GitHub Release** and enter:
   - **Repository**: `e-done1/pantarhei`
   - **Tag**: Select latest release (e.g. `v1.1.5`)
3. Decaid will automatically download, unpack `pantarhei.zip`, and activate the skin.

### Option B: Manual ZIP Installation
Every release and push automatically produces a validated `pantarhei.zip` via GitHub Actions (along with the optional `pantarhei-companion.apk` release artifact):
1. Download `pantarhei.zip` from [Releases](https://github.com/e-done1/pantarhei/releases).
2. In Decaid Settings, choose **Upload Skin ZIP** or extract the zip directly so `index.html` sits at:
   ```bash
   ~/decaid/skins/pantarhei/index.html
   ```
3. In Decaid Settings $\rightarrow$ Skins, select **PantaRhei**.

### Option C: Build from Source
If building locally on your workstation:
```bash
git clone https://github.com/e-done1/pantarhei.git
cd pantarhei
npm install
npm run check:api
npm run typecheck
npm test
npm run build
```
To build the Android Companion Wrapper APK locally (`companion-android/`):
```powershell
.\scripts\build-companion-apk.ps1
```
Package the built assets (`index.html` must sit directly at the root of `pantarhei.zip`) and deploy to your Decaid tablet.

---

## Development

- **Prerequisites**: Node.js 20+ and npm (Android Studio / JDK 17 optional for rebuilding `companion-android/` locally)
- **Install dependencies**: `npm install`
- **Decaid OpenAPI / AsyncAPI check**: `npm run check:api`
- **TypeScript typecheck**: `npm run typecheck`
- **Run full test suite (44 suites)**: `npm test`
- **Production build**: `npm run build`
- **Connect to Live Decaid Tablet during Development**:
  ```bash
  GATEWAY_HOST=192.168.1.120:8080 npm run dev
  ```
  Vite proxies `/api` and `/ws` directly to your Decent tablet or local Decaid simulator (`flutter run --dart-define=simulate=machine,scale`).

---

## Data & Privacy

**PantaRhei collects, tracks, and sends zero user data to any external server by default.** There is no analytics, telemetry, crash reporting, developer backend, or external CDN/font loading (all fonts, avatars, wallpapers, and bundled profiles are self-hosted inside the skin).

Outbound internet requests happen **only** when you explicitly configure and trigger an opt-in integration:
- **Google Gemini AI Assistant** (`generativelanguage.googleapis.com`, **OFF by default** until you enter an API key in **Settings → AI & Voice**): sends a minimal ping on **Test Connection**, voice audio/transcript plus active cockpit display context (never customer phone numbers or PIN hashes) on voice commands, or compressed bag JPEG photos on **AI Read Bag**. Keys are sent strictly via the `x-goog-api-key` header and automatically scrubbed from backups and phone URLs. You can disable individual tools, set a daily limit, remove the key anytime, or point to a local LAN OpenAI-compatible LLM (e.g., LM Studio).
- **Visualizer.coffee** (`visualizer.coffee`, **OFF by default**): sends your Bearer token only on explicit connection test, uploads shot telemetry/equipment/optional notes via Decaid's `visualizer.reaplugin` when enabled, or fetches a profile when you explicitly paste a Visualizer shot URL/ID.

See [PRIVACY.md](PRIVACY.md) for the complete breakdown of local storage, LAN companion communication, every opt-in outbound payload, and how to opt out.

---

## License

Released under the [MIT License](LICENSE). Bundled self-hosted UI fonts (**Cinzel**, **Inter**, and **JetBrains Mono**) are licensed under the SIL Open Font License 1.1 (OFL-1.1).
