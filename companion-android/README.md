# PantaRhei Android Companion Wrapper (`companion-android/`)

Lightweight Kotlin + WebView APK that pairs once via the PantaRhei tablet QR code and gives the `?view=companion` web app direct access to Android Microphone, Android SpeechRecognizer, and Camera over **plain `http://` LAN Wi-Fi** (no HTTPS certificates required).

## Native JS Bridge (`window.PantaRheiAndroid`)
- `isAndroidWrapper()` — returns `true` inside the APK
- `startMicRecording()` / `stopMicRecording()` — captures AAC audio (`audio/mp4`) and sends Base64 to `window.__prOnAndroidAudio` for Gemini Multimodal
- `startSpeechRecognition(localeTag)` — runs Android OS speech-to-text and delivers transcript to `window.__prOnAndroidSpeech`
- `captureCameraPhoto(target)` — captures compressed JPEG Base64 for Bag Photo & AI Bag Label Scan
- `scanPairingQr()` — re-pairs with another DE1 tablet
- `speakFeedback(text)` — speaks short confirmation summaries
- `saveTextFile(filename, mimeType, content, shareMode)` — saves JSON backups/exports to `Downloads` (API 29+) or attaches them via Android Share/Email (`FileProvider`)
- `downloadUrlToDevice(url, suggestedFilename, mimeType)` — downloads paired-host LAN files (such as Full Decaid Archive `.zip`) over HTTP into `Downloads` (or Share chooser fallback)

## Building Locally
Run from the repository root (requires Android SDK Platform 35 & JDK 17+ + Gradle):
```powershell
.\scripts\build-companion-apk.ps1
```
Output APK is copied to `public/downloads/pantarhei-companion.apk` so the tablet serves it directly for the scannable download QR in **Settings → AI & Voice**.
