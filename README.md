# PantaRhei

PantaRhei is a responsive, data-intensive web skin designed for Decaid on Decent Espresso DE1 and Bengle machines. Engineered for baristas, roasters, and profile developers, it combines live extraction physics, 60 FPS real-time telemetry, advanced bean inventory tracking, detailed equipment and puck prep management, intelligent maintenance scheduling, and seamless ecosystem integrations.

---

## Visual Tour & UI Showcase

| Main Cockpit, Active Doses & Real Step Graph | Live Real-Time Extraction Dashboard |
| :---: | :---: |
| ![PantaRhei Cockpit & Shot Graph](screenshots/01_cockpit_idle_and_graph.png) | ![Live Extraction Dashboard](screenshots/02_live_extraction_telemetry.png) |

| Post-Shot Summary & Instant QR Sharing | Bean Cellar: Weights, Single Doses & SCA Score |
| :---: | :---: |
| ![Post-Shot Sensory Evaluation & QR Card](screenshots/03_post_shot_summary_modal.png) | ![Specialty Bean Inventory & Rest Tracking](screenshots/04_bean_management.png) |

| Recent Profiles (Editable) & A–Z Library | Historical Extraction Archive |
| :---: | :---: |
| ![Recent Profiles & A-Z Decaid Library](screenshots/05_profile_library.png) | ![Shot History Archive](screenshots/06_shot_history.png) |

| Dedicated Shot Curve & Maximized Graph Inspector | Machine Maintenance & Pairing |
| :---: | :---: |
| ![Shot Dial-in & Maximized Curve Inspection](screenshots/07_shot_inspection_graph.png) | ![Machine Maintenance Assistant & Pairing](screenshots/08_machine_maintenance_and_pairing.png) |

| Equipment & Puck Prep Routine | DE1 Machine Connection & Setup Wizard |
| :---: | :---: |
| ![Equipment Inventory & Puck Prep Routine](screenshots/09_equipment_management.png) | ![DE1 Connection & Setup Wizard](screenshots/10_de1_connection_modal.png) |

| Simplicity Mode & 4 Quick-Shot Presets | Preset Recipe Editor (0.1g Precision) |
| :---: | :---: |
| ![Simplicity Mode & 4 Quick-Shot Presets](screenshots/11_simplicity_mode_presets.png) | ![Simplicity Preset Editor](screenshots/12_simplicity_preset_editor.png) |

---

## Key Features

### 1. Live Extraction & Telemetry Graphs
- **Real-Time Extraction Physics**: High-frequency 60 FPS telemetry visualizing pressure, water flow, gravimetric flow, temperature, scale weight, and puck resistance ($R = P/F^2$).
- **Dual Automotive Needle Gauges**: Real-time extraction meters displaying instant head pressure (0–9 bar) and flow rate (0–8 ml/s) needles with dynamic sweep geometry, digital telemetry, and peak hold indicators.
- **Step Names & Real DE1 Frame Mapping**: Maps live DE1 `profileFrame` indices directly to exact step names from `workflow.profile.steps` (both during extraction and in completed shot curves), automatically trims pre-shot boiler preheat (`preparingForShot`) samples so `0.0s` aligns with pouring start, renders non-overlapping timeline badges cleanly inside the plot bounds, and summarizes executed vs. exit-skipped steps (`Profile Steps (X/Y)`) in the graph footer.
- **Channeling Detection & dR/dt Derivative Math**: Automatically flags potential channeling using mathematical central difference derivative ($dR/dt$) monitoring puck resistance rate of change, displaying debounced warning badges directly on the graph.
- **Interactive Data Inspector**: Continuous point-by-point scrubbing window across both live and historical curves with sub-second spline interpolation, exposing exact pressure, flow, temperature, weight, and resistance data at every sub-second point along the timeline.
- **Cockpit Operation Modes & Safety Interlocks**: 4 dedicated operational tabs for Coffee, Steam, Hot Water, and Maintenance (flush/rinse/descale) with context-aware "Go!" button halos, water tank level protection (<250ml cutoff), heating blocker warnings, and UL safety compliance detection.

### 2. Auto QR & Offline Shot Sharing
- **Instant Shot Card & QR Sharing**: Automatically generates an offline QR code and downloadable 1200×675 shot summary card for the last shot.
- **Mobile Camera Scan**: Easily scan the QR code with any phone camera on the local network to download recipe parameters, extraction metrics, equipment setup, and shot curve images without requiring internet access or cloud logins.
- **Post-Shot Sensory Evaluation**: Interactive post-shot drawer capturing 1–5 star ratings, TDS%, calculated Extraction Yield (EY%), dial-in grind adjustments, and barista notes with instant synchronization to Decaid history and DYE2.

### 3. Equipment Management & Puck Preparation Routine
- **Complete Hardware & Cold Storage Catalog**: Dedicated equipment management tracking 9 distinct gear and storage categories:
  - **Grinders** (flat, conical, hybrid)
  - **Burr Sets** (geometry, diameter, coatings)
  - **Precision Baskets** (standard, high-extraction, nano-coated)
  - **Bluetooth Scales** (Decent, Felicita, Acaia, Bookoo)
  - **Tampers** (calibrated spring, palm, flat, convex)
  - **Distributors & Levelers**
  - **WDT Tools** (planetary, spinning, needle diameter)
  - **RDT Techniques** (sprays, droplets, mist)
  - **Cold Storage & Freezers** (Standard Freezer -18°C, Deep Freezer -40°C, and custom freezers with configurable cabin temperatures and aging slowdown physics)
- **Left Pane Quick Selection**: An interactive "Equipment & Prep" card on the left cockpit pane displays active gear at a glance. Tapping it opens the selection modal to quickly assign or swap tools.
- **Dynamic Next-Shot Persistence**: Changing equipment or prep techniques in the left pane updates immediately and applies automatically to the upcoming extraction without requiring restarts or menu navigation.
- **Recorded in Decaid Shot Files**: Every completed shot permanently records the active hardware gear and puck preparation routine into Decaid's system files—written to both Decaid JSON format and legacy TCL `.shot` files in the `history/` directory.
- **Editable in History View**: Baristas can reopen any past shot in the history drawer and click "Edit Shot" to modify equipment (Grinder, Burrs, Scale, Basket, Grind Size, Water Temp, Tampers, WDT Tools, RDT Prep, and Notes). Saving instantly updates the record, re-writes the Decaid shot file, and re-syncs to DYE2.

### 4. Coffee Bean Cellar & Storage Physics
- **Tagging & Terroir Metadata**: Comprehensive multi-criteria organization supporting custom tags, roaster, origin country, region, farm, varietals, process, roast date, crop year, and sensory tasting notes.
- **Resting Countdown & Aging Calculator**: Real-time counter showing elapsed calendar days off roast (`X days after roast`) and active resting countdown based on the roaster/barista recommended resting period (e.g. `Day 5/14 — 9d to rest`).
- **Cold Storage Physics & Multi-Freezer Stasis**: Advanced physics-based aging calculation based on freezer cabin temperature and freezing date:
  - **Freezer Date Tracking**: Date picker for the date/time placed in freezer (`Date Put in Freezer`) with "Today" shortcut and live counter (`❄️ X days in freezer`).
  - **Continuous Temperature Slowdown Physics**: -18°C slows aging by a factor of 12 (12 days in freezer = 1 day at room temp); $\le -40^\circ\text{C}$ slows aging by a factor of 50 (50 days in freezer = 1 day at room temp), continuously interpolated for intermediate and ultra-low freezers.
  - **Physiological "Actual" Aging Calculation**: Computes effective physiological aging ($D_{actual} = D_{room} + D_{frozen} / F$) and surfaces live effective aging tags (`⚡ ~Y.Yd actual`) on active bean cards in the left pane and the cellar drawer.
  - **Multi-Freezer Lot Assignment**: Supports multiple freezers with distinct cabin temperatures in equipment inventory, allowing each bean lot to be assigned to a specific freezer or ambient room storage.
- **Fast Inverted Multi-Token Search**: Real-time indexed search matching across origin country, region, farm, varietals, process, roast profile, tasting notes, and roaster, paired with instant in-stock filtering.
- **SCA Cupping Score Tracking**: Record SCA quality scores (`50–100`) on new beans, edits, and individual bags (`+ Bag`); bi-directionally synchronized with Decaid `BeanBatch.qualityScore`, indexed for instant search, displayed as emerald badges on inventory/left-pane cards, and rendered on shareable shot cards.
- **Single-Dose Canisters / Tubes Tracking**: Track both remaining bag weight and optional pre-weighed single-dose portions across Add, Clone, Edit, and `+ Bag` flows (synced to `BeanBatch.extras`). Whenever single doses are filled, every pulled shot (and quick `-1 dose` action) automatically decrements `1` dose alongside the declared shot weight, while pre-save validation checks `remainingWeight ÷ singleDoses` against your target dose and warns with **`Change #`** (return to adjust weight or dose count) or **`Ignore`**.
- **Multi-Bag Inventory, Availability & Consumption Stats**: Supports multiple active bags/roast dates per coffee with automatic batch rollover on brew, header/card **Available Coffee Summary** (`N coffees, Xg` across in-stock lots), and lifetime consumption totals (consumed weight, bags, and shot count).
- **Clone-via-Form Lot Duplication**: Cloning an existing bean opens the prefilled lot form so you can review roast date, storage method, remaining weight, SCA score, and single-dose tube count before activating the new batch.

### 5. Ecosystem & Plugins Integration
- **Decaid Plugin Architecture**: Direct bridge with Decaid's native plugin manager to coordinate external tools and services.
- **Describe Your Espresso (DYE2)**: Bi-directional synchronization with the DYE2 plugin (`dye2.reaplugin`). Synchronizes full extraction curves, TDS, extraction yield (EY%), sensory tasting descriptors, together with the active equipment inventory and puck prep technique for comprehensive sensory analysis.
- **Visualizer.coffee Integration**: Cloud export bridge with token authentication, automatic upload toggle, privacy visibility controls (public, unlisted, private), and default grinder/burr mappings to upload shot profiles and curves directly to Visualizer.coffee.

### 6. Backup & Cross-Skin Interoperability
- **Complete Backup Envelopes**: Export and restore full configuration archives including master settings, bean inventory, equipment profiles, screensaver preferences, and shot logs.
- **Smart Deduplication & Diff Preview**: Preview added, updated, and existing records before applying changes during backup restore, preventing duplicate entries across profiles, beans, and historical shots.
- **Cross-Skin Dual-Persistence**: Automatically dual-persists newly authored and edited profiles to both Decaid `profiles_v2/` and legacy `profiles/` / `profiles2/` folders, and writes shots to standard `history/` paths. This ensures seamless interoperability when switching between PantaRhei, DYE2, other Decaid skins, or the original de1app without losing data.
- **Onboarding Folder Sync & Migration**: Automatically scans, deduplicates, and migrates existing shot history and profile libraries on first launch, ensuring historical records and profiles from previous skins are immediately available.

### 7. Firmware & Software Update Management
- **System Version Monitoring**: Live detection and reporting of Decaid tablet software and DE1 machine firmware versions.
- **Daily Automated Checks**: Automatic daily verification for available software and firmware updates.
- **Smart Update Controls**: Dedicated update triggers in the Pairing tab (DE1 section) that remain gracefully disabled until an actual update is available.
- **Header Notification Badge**: When an update is detected, an "Update Available" notification indicator appears on the right pane below the clock, enabling one-click navigation directly to the Pairing settings to execute the update.
- **Release Channel Selection**: Configurable release stream support (Stable, Beta, and Nightly) to choose between proven stability and bleeding-edge experimental capabilities.

### 8. Machine Maintenance Assistant
- **Routine Maintenance Automation**: Assists baristas with essential machine hygiene and preventative care, tracking both daily cleaning cycles and long-term descaling schedules.
- **Group Head Cleaning Reminders**: Configurable reminder trigger (default: every 2 days, configurable from 1 to 30 days) to run a forward flush cleaning routine with a blind basket and cleaning detergent. Accurately tracks the timestamp of the last completed cleaning.
- **Machine Descaling Triggers**: Configurable monthly intervals (default: 2 months, configurable up to 12 months) tracking boiler and hydraulic circuit descaling.
- **Direct Easy Access & One-Click Context Switch**: When a cleaning or descale operation is due, a prominent notification button appears on the right pane directly below the "Update Available" badge. Clicking it immediately transitions the skin into the relevant cleaning context, pre-selecting the cleaning profile (`Cleaning/Thorough Forward Flush`) or descaling workflow.
- **Pairing Tab Integration**: Located cleanly between the Decent DE1 Connection card and the Bluetooth Scale Pairing card in Settings, providing interval sliders, elapsed time readouts, and one-tap "Mark Cleaned Today" / "Mark Descaled Today" actions.

### 9. Profile Suite & Editor
- **Decaid v2 Profile Builder & Editor**: Visual designer for building and fine-tuning multi-step profiles, configuring step names, pump modes (Flow Control vs. Pressure Control), target pressure/flow values, step duration timers, target temperature, target dose, and target yield.
- **Real Recent Profiles (Editable Cards) & A–Z Library**: Surfaces up to **6 genuinely most-recently-used profiles** (from actual Decaid shot history, selections, clones, and presets—never dummy placeholders) as full cards with direct **Edit**, **Clone**, **Download**, and **Hide/Show** actions, followed by a deduplicated library sorted naturally A–Z (`sensitivity: "base"`, numeric-aware).
- **47 Included Release Profiles & Decaid Sync**: Combines Decaid `/api/v1/profiles` with curated profiles authored by Idan Gafni covering modern specialty styles (SEY Coffee flat and constant flow, Push MaX-Traction, Peony lever and multi-stage, Filter 3 brews, Tanat Witch HUnt, and Niche Turbo Bloom).
- **Profile Visibility & Organization**: Hide or unhide profiles with one-tap eye icons, assign custom category tags, and search with relevance-ranked instant matching.

### 10. Customizable Ambient Screensaver & Floating Clock
- **Idle Activation Delay**: Configurable inactivity timer (1, 2, 5, 10, 15, or 30 minutes) before the screensaver engages.
- **Default Monochromatic Collection (Special Thanks)**: Includes 16 bundled monochromatic specialty coffee and Decent espresso wallpapers formatted for tablet displays. *Special thanks to **Jeremy Clark** for generously contributing these default screensaver images.*
- **Local Image Folder Selection**: Dedicated folder picker allowing baristas to choose any local folder containing images (e.g. tablet photo gallery, custom roast and cafe photography). Automatically scans, previews, and caches the image pool in IndexedDB for persistent slideshow playback.
- **Dimming & Visual Presentation**: Adjustable screen dimming (10% to 100%) and image fit styling (`contain_blur` with ambient backdrop glow, or full `cover`).
- **Anti-Burn-In Protection**: Dynamic clock drifting across display quadrants with adjustable drift speeds (slow, medium, dynamic) to protect tablet and OLED panels from static image burn-in.
- **Multi-Zone Clock Color Customization**: Complete color personalization with dedicated hex color pickers for every section of the floating clock:
  - Date
  - Hours
  - Minutes
  - Seconds
  - Separators / Colons
- **Typography Selection**: Choose between monospaced, modern sans-serif, or classic terminal font styles.
- **Responsive Wakeup**: Instant wakeup on touchscreen tap, pointer movement, or automated machine events (such as boiler pre-heating or extraction initiation).

### 11. Home Cafe Header & Space Protection
- **Customizable Cafe Identity**: Personalize your coffee bar with custom cafe title and subtitle directly from Settings Appearance.
- **Strict 68px Vertical Height Clamping**: Guaranteed space protection ensuring the header stripe never exceeds 68px, preventing vertical scrollbars on standard 1340×800 DE1 landscape tablet screens.
- **Intelligent Auto-Downscaling**: Automatically recalculates and scales typography (from 72px down to safe bounds) when lengthy names or subtitles are entered, alerting the barista with real-time fit status.

### 12. Hardware Connection Architecture & 3-Step Setup Wizard
- **Native Decaid BLE Ownership**: Android grants exclusive Bluetooth Low Energy (BLE) peripheral access to Decaid (`net.tadel.reaprime`). Pairing the Decent DE1 machine and Bluetooth scale is handled exclusively within Decaid's native device manager (`Decaid Settings → Devices`).
- **High-Performance Gateway Client**: Panta Rhei operates as a web UI client connecting directly to Decaid's local Gateway service over HTTP (`http://127.0.0.1:8080/api/v1/`) and WebSocket (`ws://127.0.0.1:8080/ws/v1/`). There is zero BLE collision or "double connection" risk because the skin communicates through Decaid rather than opening raw GATT sockets.
- **Dynamic Connection Detection & Auto-Reconnect**: Panta Rhei continuously monitors Decaid's machine state and scale stream. If Decaid reconnects to the DE1 or scale, the skin automatically detects the link and updates the cockpit status badge (`[● DE1 Connected]`) without requiring page refreshes.
- **Target Yield Stop-at-Weight Sync**: Adjusting target yield or selecting a recipe in Panta Rhei immediately synchronizes `context.targetYield` via `PUT /api/v1/workflow` in Decaid, establishing a single source of truth for automated gravimetric cutoffs during extraction.
- **3-Step Welcome & Setup Wizard**:
  - **Step 1: DE1 Machine & Gateway**: Validates local gateway reachability (`127.0.0.1:8080`), reports real live machine metadata (model, serial, firmware version, and heating/ready state), and provides clear guidance if Decaid is not yet paired.
  - **Step 2: Bluetooth Scale Status**: Live gravimetric weight feed, battery percentage, and one-tap tare (`0.0g`) for supported scales (Decent Scale, Acaia Lunar, Felicita Arc, Bookoo Themis, Skale II, DiFluid Microbalance, Hiroia Jimmy), with an easy "Skip (No Scale)" bypass for non-gravimetric setups.
  - **Step 3: One-Tap Decaid Data Sync**: Single-action importer pulling your complete profile library (`/api/v1/profiles`), past extraction history (`/api/v1/shots`), coffee beans (`/api/v1/beans`), and equipment inventory (`/api/v1/grinders`, etc.) from Decaid into Panta Rhei.

### 13. Built-in Decaid Simulator Fallback
- **Built-in Decaid Simulator Fallback**: Full offline simulation engine producing realistic DE1 pressure, flow, gravimetric scale weight, resistance, and channeling telemetry, enabling skin evaluation, feature development, and demonstration without physical machine connection.

### 14. Simplicity Mode (Saab Night-Panel View) & Pane Maximize
- **Header Clock Toggle (`Simple` / `Advanced View`)**: Click the grayed-out analog clock labeled `Simple` beside the main digital clock to enter **Simplicity Mode**—highlighting the analog clock while minimizing and dimming the digital clock to `Advanced View` for a calm, distraction-free Night-Panel layout (click again anytime to return).
- **4 Customizable Quick-Shot Presets**: Simplicity Mode replaces the telemetry graph with a scannable QR code and 4 large recipe cards—each storing a custom button title above the card, **Coffee**, **Profile**, **Dose**, and **Output** (`0.1g` precision), plus a dedicated **Edit Preset** button below. Tapping any configured preset loads the entire recipe and prepares the DE1 immediately.
- **Full-Width Graph Maximize Toggle**: A centered `<` / `>` handle on the divider between the left pane and the main pane collapses or restores the left panel so you can inspect telemetry curves across the full tablet display.

---

## Resolution & Display

PantaRhei is optimized for the standard Decent DE1 landscape tablet resolution:
- **Target Resolution**: `1340 × 800`
- **Minimum Responsive Resolution**: `1005 × 552`

---

## Installation & Deployment

### Option A: 1-Click Install via Decaid (Recommended)
Decaid supports installing skins directly from GitHub Release assets:
1. On your Decent tablet, open **Decaid Settings** $\rightarrow$ **WebUI / Skins**.
2. Select **Install from GitHub Release** and enter:
   - **Repository**: `e-done1/pantarhei`
   - **Tag**: Select latest release (e.g. `v1.0.1`)
3. Decaid will automatically download, unpack `pantarhei.zip`, and activate the skin.

### Option B: Manual ZIP Installation
Every release and push automatically produces a validated `pantarhei.zip` via GitHub Actions:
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
npm test
npm run build
```
Package the built assets (`index.html` must sit directly at the root of the archive):
```bash
cd dist
zip -r ../pantarhei.zip .
cd ..
```
Deploy `pantarhei.zip` to your Decaid tablet.

---

## Development

- **Prerequisites**: Node.js 20+ and npm
- **Install dependencies**: `npm install`
- **Run test suite**: `npm test`
- **Production build**: `npm run build`
- **Connect to Live Decaid Tablet during Development**:
  ```bash
  GATEWAY_HOST=192.168.1.120:8080 npm run dev
  ```
  Vite will proxy `/api` and `/ws` directly to your Decent tablet or local Decaid simulator (`flutter run --dart-define=simulate=machine,scale`).
