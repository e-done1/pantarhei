**PantaRhei** is a responsive, data-intensive **Decaid WebUI skin for Decent Espresso DE1 & Bengle machines**, built for home espresso enthusiasts, specialty bars, roasters, and profile developers.

### Highlights in `v1.1.1`
- **Scale-Free Channeling Detection (`d(ln R)/dt`)**: Sentinel-free puck resistance, 1.0s causal OLS log-derivative (`1/s`), mode-agnostic pressure/flow/mixed corroboration, transition/bloom/overshoot/persistence guards, and unified live + post-hoc detection validated across 4,240 recorded DE1 shots.
- **Guided Cleaning & Descale Assistant**: Theme-adaptive Dark/Light SVG diagrams for Group Head Forward Flush and 4-step DE1 Descale prep, auto-loaded cleaning profile with persistent tablet safety banner (`CLEANING PROFILE LOADED — DO NOT BREW COFFEE`), direct firmware descale (`PUT /api/v1/machine/state/descaling`, no GHC trigger required) with live phase progress, and exclusion of cleaning runs from espresso history and bean inventory.
- **Non-Overlapping Bottom Controls Bar**: Replaced the floating bottom-right overlay with a dedicated hybrid footer bar (`Barista` + `Guest` quick pills and pop-up `System ⌃` drawer for `Sleep`, `Settings`, and `Exit`) across Standard and Simplicity modes.
- **Initial-Setup Attention Dots**: Subtle red dot indicators on Gear & Prep, Maintenance triggers, Baristas, Customers, and Settings until configured, with one-tap `Confirm Defaults` and automatic detection for upgrading users.
- **Stability & Coverage**: Fixed live simulator step phase classification and extraction curve clipping, refreshed README screenshots, and expanded automated verification to 30 test suites.

---

### Installation in Decaid
1. **Recommended (Auto-Updates in Decaid)**:
   Open **Decaid Dashboard -> Skins -> Install from GitHub Release** and enter `e-done1/pantarhei` (asset `pantarhei.zip`).
2. **Manual ZIP Install**:
   Download `pantarhei.zip` from **Assets** below and install it via **Install from ZIP** in Decaid. (Optional: download `pantarhei-companion.apk` for Android LAN mic/camera voice companion support.)

### Compatibility
- **Target Platforms**: Decaid / ReaPrime (`0.9.x+`) and Streamline-Bridge REST & WebSocket API v1 (`rest_v1.yml`, `websocket_v1.yml`)
- **Optional Plugins**: `dye2.reaplugin`, Visualizer.coffee
