**PantaRhei** is a responsive, data-intensive **Decaid WebUI skin for Decent Espresso DE1 & Bengle machines**, built for baristas, roasters, and profile dial-in workflows.

### Highlights in `v1.0.1`
- **Simplicity & Advanced Cockpit Modes**: Toggle between the full dual-gauge telemetry cockpit and a clean Saab-inspired Simplicity Mode with 4 customizable `0.1g`-precision presets, plus a collapsible left drawer for full-screen shot graph inspection.
- **60 FPS Live Telemetry & Channeling Physics**: Real-time pressure, flow, gravimetric flow, weight, temperature, and puck resistance ($R = P/F^2$) with $dR/dt$ channeling detection and continuous touch scrubbing.
- **Offline QR Shot Card PNG Sharing**: Scan the QR code on local Wi-Fi (`?view=shot-card`) to generate and download a 1200×675 PNG summary card hydrated with real bean origin, varietal, process, farm, altitude, profile, grinder setup, and extraction curves from Decaid.
- **Bean Cellar & Cold-Storage Aging Physics**: Multi-criteria terroir indexing, resting countdowns, freezer-temperature aging slowdown calculations ($-18^\circ\text{C}$ to $-40^\circ\text{C}$), and equipment/puck-prep tracking.
- **Decaid Power, Scale & Workflow Integration**: Proper DE1 `sleeping` / wake transitions paired with scale `displayOff` sleep management, safe bounded BLE scale auto-reconnect, automatic `tracking` gateway mode for Stop-At-Weight & pre-pour auto-tare, bottom-right `Sleep / Settings / Exit` quick buttons, and DYE2 (`dye2.reaplugin`) + Visualizer.coffee synchronization.
- **Dynamic Manifest Versioning**: Build-time and tag-driven manifest synchronization so Decaid displays the exact release version (`1.0.1`).

---

### Installation in Decaid
1. **Recommended (Auto-Updates in Decaid)**:
   Open **Decaid Dashboard -> Skins -> Install from GitHub Release** and enter `e-done1/pantarhei` (asset `pantarhei.zip`).
2. **Manual ZIP Install**:
   Download `pantarhei.zip` from **Assets** below and install it via **Install from ZIP** in Decaid.

### Compatibility
- **Target Platforms**: Decaid / ReaPrime (`0.9.x+`) and Streamline-Bridge REST & WebSocket API v1 (`rest_v1.yml`, `websocket_v1.yml`)
- **Optional Plugins**: `dye2.reaplugin`, Visualizer.coffee
