**PantaRhei** is a responsive, data-intensive **Decaid WebUI skin for Decent Espresso DE1 & Bengle machines**, built for home espresso enthusiasts, specialty bars, roasters, and profile developers.

### Highlights in `v1.1.0`
- **Barista Accounts & 20 Illustrated Avatars**: Dedicated multi-barista workspaces (theme, Simplicity/Advanced mode, presets, profile visibility & sorting, personal gear overrides, optional 4-digit PIN, QR badges `<name>_id.png`, and configurable startup policy) featuring **20 diverse illustrated WebP avatars** across **12 Coffee Dojo Fighters** and **8 Coffee Zen Masters** plus a custom circular photo cropper.
- **Customers (Drinkers), Taste Memory & Unified Person QR (`pr:p:<id>`)**: Instant NFD phone & full-name search, adaptive drink cadence metrics (`cups/day`, `cups/week`, `cups/month`), Bean Cellar terroir matcher, **"Serve & Load Usual"** / **"Serve Only"** modes, and 1-tap linking for baristas who are also drinkers.
- **Two-Way LAN QR Identification & 5-Tab Mobile Companion (`?view=companion`)**: Tablet front-camera scanner (`BarcodeDetector` + `jsQR` fallback) and 5-tab mobile companion (**Check-In**, **Planner**, read-only **Live** + review, **Beans**, **Transfer** backup/profile sharing) with zero raw LAN IP exposure.
- **AI Voice Cockpit Control, Verify/Rollback & Companion APK (`companion-android/`)**: Tablet-only Gemini / OpenAI-compatible API key hub with strict UL safety guardrails, 9 toggleable tools, daily quota controls, atomic **Verify / Cancel (Rollback)** card, opt-in AI coffee bag label indexing, Apple Siri Shortcuts LAN setup guide, and native Android WebView wrapper APK.
- **Multi-Step Drink Workflows & Steam Timers**: Compact **`Manual | Drink`** left-pane switcher, 1-tap Next Step workflow runner, milk pitcher steam timers with `stopAtTemperature`, and Simplicity preset workflow linkage.
- **Light & Dark Themes, Decaid KV Sync & Shot Card PNG Studio**: Independent **Dark/Light** cockpit and PNG export themes, `decaidStore` cross-device persistence, custom PNG banner/watermark controls, and enlarged **`26×26px` illustrated barista avatar badges** carried into QR PNG shares (`&ba=`).
- **Telemetry, Hardware & Deep Hardening**: Expected target pressure/flow curve overlay, 5-frame outlier-trimmed stabilized water level monitor (`mm` / `%` / `ml`), `±0.1` / `±1.0` dose & yield step toggle, primary BLE scale & native Decaid grinder support with Smart Grind Memory, automatic bundled profile seeding (47 top-level profiles), and 28 comprehensive automated test suites.

---

### Installation in Decaid
1. **Recommended (Auto-Updates in Decaid)**:
   Open **Decaid Dashboard -> Skins -> Install from GitHub Release** and enter `e-done1/pantarhei` (asset `pantarhei.zip`).
2. **Manual ZIP Install**:
   Download `pantarhei.zip` from **Assets** below and install it via **Install from ZIP** in Decaid. (Optional: download `pantarhei-companion.apk` for Android LAN mic/camera voice companion support.)

### Compatibility
- **Target Platforms**: Decaid / ReaPrime (`0.9.x+`) and Streamline-Bridge REST & WebSocket API v1 (`rest_v1.yml`, `websocket_v1.yml`)
- **Optional Plugins**: `dye2.reaplugin`, Visualizer.coffee
