**PantaRhei** is a responsive, data-intensive **Decaid WebUI skin for Decent Espresso DE1 & Bengle machines**, built for baristas, roasters, and profile dial-in workflows.

### Highlights in `v1.0.2`
- **Wide Fixes Round — Beans Cellar & Decaid Batch Sync**: Local-timezone date handling with DST/NaN-safe rest physics, multi-bag FIFO rollover and per-batch Decaid sync, diacritic & comma-altitude (`2,100m`) search indexing, explicit `null` field clearing, and unweighted `0g` bag preservation.
- **Non-Blocking Onboarding & Decaid Connection Hardening**: Replaced the blocking startup modal with the non-blocking `DeviceStatusPopover`, added WebSocket lifecycle/identity guards and an 8s snapshot watchdog, `connectGeneration` mutex, passive `?connect=false` discovery, `usb-hds:any` scale reconnect guards, and honest profile-save and update error handling.
- **Telemetry, Channeling Physics & Shot Lifecycle**: Unified `computePuckResistance` (`flow >= 0.2`), time-based backward `dR/dt` with non-rising pressure channeling thresholds, `skipStep` shot-timer continuity, error-state precedence in `machineActivity`, and reactive QR/PNG shot card generation.
- **Backups, Settings & Bridges**: Scrubbed credentials (`userToken`/passwords/tokens) on export, protected bean and shot libraries during settings-only `replace_all` imports, updated Visualizer/DYE2 payloads, and added `"fastest"` shot history sorting.
- **Adversarial Bug-Hunting Test Suite**: Added `tests/audit_bug_hunting.test.ts` and wired real `src/utils/graphAnalytics.ts` functions into `tests/channeling_and_derivative.test.ts`.
- **Dynamic Manifest Versioning**: Build-time and tag-driven manifest synchronization so Decaid displays the exact release version (`1.0.2`).

---

### Installation in Decaid
1. **Recommended (Auto-Updates in Decaid)**:
   Open **Decaid Dashboard -> Skins -> Install from GitHub Release** and enter `e-done1/pantarhei` (asset `pantarhei.zip`).
2. **Manual ZIP Install**:
   Download `pantarhei.zip` from **Assets** below and install it via **Install from ZIP** in Decaid.

### Compatibility
- **Target Platforms**: Decaid / ReaPrime (`0.9.x+`) and Streamline-Bridge REST & WebSocket API v1 (`rest_v1.yml`, `websocket_v1.yml`)
- **Optional Plugins**: `dye2.reaplugin`, Visualizer.coffee
