# Madball MD1 Single Doser — Decaid Plugin

Host-owned BLE sensor driver and control UI for the **Madball MD1** automatic coffee single doser (`madball-md1.reaplugin`).

## Installation in Decaid

1. **From GitHub Branch (Recommended — Auto-Updates):**
   - Open **Decaid Dashboard → Plugins → Install from GitHub Branch**
   - Enter repository `e-done1/pantarhei`, branch `madball-md1-plugin`
   - (Or `POST /api/v1/plugins/install/github-branch` with `{"repo":"e-done1/pantarhei","branch":"madball-md1-plugin"}`.)
2. **Manual ZIP Install:**
   - Download `madball-md1.reaplugin.zip` from the GitHub release assets (contains `manifest.json`, `plugin.js`, and `README.md` at archive root) and install via **Decaid → Plugins → Install from ZIP**.

## BLE Protocol Matching

- **Primary Service UUID:** `4d414442-414c-4c20-4d44-2d3100000000`
- **Weight Characteristic:** `0000859d-1212-efde-1523-785feabcd123` (`READ` / `NOTIFY`)
- **Configuration Characteristic:** `000085cf-1212-efde-1523-785feabcd123` (`WRITE` / `READ` / `NOTIFY`)

Matching uses the Primary Service UUID so renamed devices continue to be discovered automatically. Because the MD1 stops sending weight notifications while its screen is off, this driver intentionally does **not** run a notification-silence disconnect watchdog.

## Sensor REST & WebSocket API

Once connected, the MD1 appears in Decaid's standard device and sensor APIs as `plugin:madball-md1.reaplugin:madball-md1:<bleAddress>`:

- `GET /api/v1/devices`
- `GET /api/v1/sensors`
- `GET /api/v1/sensors/{id}`
- `POST /api/v1/sensors/{id}/execute`
- `ws://.../ws/v1/sensors/{id}/snapshot`

Supported `commandId` values:
- `start` (`{ weight?: number }`) — `STA` / `STA<weight>`
- `stop` — `STP`
- `pause` — `PAU`
- `resume` — `RES`
- `tare` — `TAR` (**executes only while MD1 screen is on**)
- `clear` — `CLR`
- `setConfig` (`brightness`, `targetMode`, `targetWeight1`, `targetWeight2`, `buzzer`, `autoMode`, `manualOffset`, `servoReverse`, `calibrationWeight`, `slowDownWeight`, `errorDirection`, `fnKeyFunction`, `autoOffSeconds`, `deviceName`) — single `CMD+VAL` or `CFGS,...` batch (`errorDirection` maps to `EDR` Error Direction: `EDR0` = ±0.1g bidirectional stop tolerance, default; `EDR1` = +0g positive-only stop, never under-dispense. Hopper clearing is controlled separately via `CLR` to start and `STP` to stop.)
- `autoCalibrate` — `ADC` (**executes only while MD1 screen is on**)
- `refreshConfig` — reads the `CFGS` snapshot

> Note: Setting `BRT`, `TGM`, `TG1`, `TG2`, `BUZ`, `ADJ`, `SER`, `SLW`, `EDR`, `FNK`, or `OFF` triggers the MD1 buzzer. `MOD` (`Auto-Cup`), `TGM`, `KWN`, and `ADC` are not persisted to NVS across power cycles.

## Plugin Settings

- **`AutoCupDefaultOn`** (boolean, default `true`): Automatically sends `MOD1` when the MD1 connects (if `CFGS` reports `MOD0`) so placing a cup auto-tares before dosing.

## Embedded Plugin HTTP Endpoints

- `GET /api/v1/plugins/madball-md1.reaplugin/ui` — Responsive control & calibration page (linked from Decaid native device settings).
- `GET /api/v1/plugins/madball-md1.reaplugin/status` — JSON status & live snapshots for connected MD1 units.
- `POST /api/v1/plugins/madball-md1.reaplugin/command` — Execute a control or configuration command (`GET` returns `405`).
- `GET /api/v1/plugins/madball-md1.reaplugin/skin` — Declarative Streamline/PantaRhei v1 header chip surface.
