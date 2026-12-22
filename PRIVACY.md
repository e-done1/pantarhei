# PantaRhei Data & Privacy Disclosure

**TL;DR:** **PantaRhei collects, tracks, and sends zero user data to any external server by default.**

There is no developer-operated backend, no analytics, no telemetry beacons, no crash reporting, no advertising, and no external CDN/font requests. All UI fonts (**Cinzel**, **Inter**, and **JetBrains Mono**), avatars, screensaver images, and bundled espresso profiles are self-hosted directly inside the skin package so PantaRhei runs 100% offline on a local Wi-Fi network.

---

## 1. Local-Only Storage & LAN Communication

Out of the box, PantaRhei communicates strictly with your browser and your local Decaid Gateway over your home/café LAN:

| Location | What Is Stored | Purpose |
| :--- | :--- | :--- |
| Browser `localStorage` | Theme, UI mode, clock/display preferences, graph visibility, presets, equipment catalog, barista/customer records (if created), bean/profile caches, Smart Grind Memory, and optional API keys/tokens (strictly on the tablet). | Instant UI startup and offline resilience. |
| Browser `IndexedDB` | Custom user-selected screensaver folder images (if picked). | Local ambient slideshow without uploading images anywhere. |
| Local Decaid Gateway (`/api/v1/*`, `/ws/v1/*`) | Machine telemetry, extraction profiles, shots, beans/batches, grinders, plugins, steam logs, and `decaidStore` KV records under `/api/v1/store/pantarhei/*` (plus `dye2.reaplugin` store if enabled). | Core DE1/Bengle operation and cross-device LAN sync with Decaid. |
| LAN Mobile Companion (`?view=companion`) | Device recognition cookie (`pr_companion_id`) and session nonce stored locally on your phone browser and tablet's Decaid KV relay. | 1-tap check-in, remote shot planner, read-only live monitor, bag photos, and local backup/profile transfer over Wi-Fi. |
| LAN Peer Backup Push | User-initiated HTTP POST to another local Decaid host's `/api/v1/store/pantarhei/network_backup_inbox`. | Optional local device-to-device migration (triggered manually only). |

---

## 2. Opt-In External Connections (All OFF by Default)

No outbound internet request is made unless you explicitly configure and trigger one of the optional integrations below:

| Integration | Default | Endpoint / Destination | What Is Sent | How to Opt Out |
| :--- | :---: | :--- | :--- | :--- |
| **Google Gemini AI Assistant** | **OFF** | `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` | Only when you enter a Gemini API key and trigger an AI action (see detailed breakdown below). | Leave the API key empty, remove it in **Settings → AI & Voice**, disable individual tools, set a daily quota limit, or point to a local LAN LLM. |
| **Custom OpenAI-Compatible AI** | **OFF** | User-configured base URL (`/v1/chat/completions`, e.g., local LM Studio on LAN) | Same payloads as Gemini AI, sent strictly to the URL you configured. | Leave the custom URL empty / disabled. |
| **Visualizer.coffee** | **OFF** | `https://visualizer.coffee` (`GET /api/user`, `GET /api/shots/<id>/profile`, and shot upload via Decaid's `visualizer.reaplugin`) | Bearer token on explicit connection test; shot telemetry, equipment, and optional barista notes on upload; shot ID on explicit profile import. | Leave token blank, disable auto-upload, and do not paste Visualizer URLs to import. |
| **Decaid Software & Firmware Updates** | Local call only | PantaRhei calls local Decaid `/api/v1/update` and `/api/v1/machine/firmware` | No personal data. Any outbound check against GitHub Releases is performed by Decaid itself, not by PantaRhei. | Manage update checks inside Decaid settings. |

### Detailed Breakdown: AI Assistant Connections (Gemini / Custom Endpoint)

Once you opt in by entering a Gemini API key (or custom endpoint) in **Settings → AI & Voice**, PantaRhei makes outbound requests **only** in response to explicit user actions:

1. **Connection Test (`testGeminiConnection`)** — Sends a minimal 1-token ping (`"Reply OK"`) when you press **Test Connection**.
2. **Voice Cockpit Control (`parseVoiceCommandWithGemini`)** — When you record or dictate a voice command, sends:
   - Your recorded audio clip (`audio/mp4`, `audio/webm`, or `audio/ogg`) or speech-to-text transcript.
   - Active cockpit context needed to match your request accurately: current recipe (dose/yield/profile), barista display names & IDs, customer display names & IDs with drink style, in-stock bean names/roasters/remaining grams, profile titles, drink workflow names, and steam preset names.
   - **Never sent to AI:** Customer phone numbers, barista PIN hashes, Visualizer tokens, or full shot history.
3. **AI Coffee Bag Label Scanner (`scanCoffeeBagLabelWithGemini`)** — Only when you tap **AI Read Bag**, sends the compressed front/back coffee bag JPEG photo(s) to extract structured bean metadata (name, roaster, origin, process, tasting notes, etc.) into an editable preview form.

**Key Handling & Safety Controls:**
- Your Gemini API key is stored **strictly on the tablet**, transmitted **only via the `x-goog-api-key` HTTP header** (never in URL query parameters), and **automatically scrubbed** from JSON backups, Decaid KV relays, and Mobile Companion phone URLs.
- AI tool execution obeys strict UL hardware safety: it can adjust settings/recipes/profiles/workflows but can **never** start or stop brewing, steaming, flushing, or water dispensing.
- You can revoke/delete your key at any time, toggle each of the 9 AI tools individually, cap daily requests via the **Daily Request Limit**, or use a **local LAN LLM** (such as LM Studio) so voice commands never leave your Wi-Fi network.

---

## 3. User-Initiated Shares, Shot Cards & Backups

- **Shot Card PNG & QR Shares (`?view=shot-card`)**: Rendered entirely in-browser (HTML5 Canvas) over your local LAN. Customer phone numbers are **never** placed on Shot Card PNGs or QR query URLs.
- **Email / Share Sheet (`mailto:` / `navigator.share`)**: Triggered strictly when you tap Share/Email; PantaRhei only hands data to your device's OS share sheet or mail client.
- **JSON Backups**: Automatically strip Gemini API keys, Visualizer tokens, and sensitive secrets. Barista PIN hashes are excluded/scrubbed, and backup export provides an **Anonymize Customer Phones** option.

---

## 4. Android Companion Wrapper (`companion-android/`)

The optional Kotlin WebView APK (`pantarhei-companion.apk`) is provided solely so Android phones can access native microphone, speech recognition, and camera APIs over plain `http://` LAN Wi-Fi without self-signed HTTPS certificates. It enforces a strict private-LAN/localhost origin allowlist (`isAllowedCompanionUrl` / `isSamePairedOrigin`), disables file access (`allowFileAccess = false`), disables Android cloud backup (`allowBackup = false`), and communicates only with your paired tablet.

---

## 5. Questions or Privacy Reports

If you find any unexpected network call or have privacy questions before or after submitting to Decent Commons, please open an issue at https://github.com/e-done1/pantarhei/issues.
