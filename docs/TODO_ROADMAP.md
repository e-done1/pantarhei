# PantaRhei AI & Roadmap Status

This document tracks PantaRhei's tablet-only AI & Voice features and upcoming future enhancements.

---

## 1. Gemini / AI API Key Hub (Implemented — Future Expansions Below)
- Implemented dedicated **AI & Voice** tab in `SettingsModal` (`ai_config_v1`, scrubbed from exports via `sanitizeAiConfigForBackup`), with Gemini model selectors (`gemini-2.5-flash-lite` / `gemini-2.5-flash`), tool permission toggles, daily request limit field, Android Wrapper APK Download QR, and iPhone Siri Shortcut LAN setup guide.
- **Upcoming:** Per-barista permission tiers, telemetry usage counters, and custom OpenAI-compatible / local LM Studio LLM provider execution.

---

## 2. Voice Control & Hands-Free Navigation (Implemented — Future Expansions Below)
- Implemented typed Gemini Function Calling across 9 UL-safe cockpit tools (`set_profile`, `set_bean`, `set_recipe`, `switch_barista`, `serve_customer`, `start_drink_workflow`, `set_steam_preset`, `set_water_settings`, `navigate_view`) + atomic `CockpitRollbackSnapshot` Verify / Cancel (Rollback) card + Android LAN WebView wrapper (`companion-android/`).
- **Upcoming:** Tablet-local continuous wake-word listening and post-shot spoken extraction dial-in feedback.

---

## 3. Future Opt-In AI Coffee Bag Label Indexing (Implemented — Future Expansions Below)
- Implemented Phone Companion camera Front + Back bag label scan (`scan_bean_label` + `scanCoffeeBagLabelWithGemini`) populating an editable confirmation card alongside square-cropped `bagImageDataUrl` thumbnails.
- **Upcoming:** Multi-bag batch barcode recognition and automatic roaster website lookup.
