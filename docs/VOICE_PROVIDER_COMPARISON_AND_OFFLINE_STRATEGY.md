# AarogyaPod — Voice Provider Comparison & Offline Strategy (Milestone 9.1)

> **Honesty Rule:** Every capability, pricing reference, browser finding, and offline assessment below reflects what was directly inspected or tested on this Windows host (`AMD Ryzen 7 7435HS`, `15.82 GB RAM`, `USB2.0 HD UVC WebCam`, `Microphone Array (Realtek(R) Audio)`, `Speakers (Realtek(R) Audio)`). Unconfigured cloud credentials (`azure_speech_configured=false`, `google_cloud_speech_configured=false`, `online_gemini_stt_available=false`) and uninstalled local offline models (`local_offline_stt_available=false`, `local_offline_tts_available=false`) are never hidden or simulated.

---

## 1. Host OS & Browser Empirical Findings (Tested Directly)

| Layer | Tested Artifact | Kannada (`kn-IN`) | Hindi (`hi-IN`) | English (`en-IN` / `en-US`) |
| :--- | :--- | :--- | :--- | :--- |
| **Windows OS SAPI / WinRT (`AllVoices`)** | Local OS voices | None installed | None installed | `David`, `Zira`, `Mark` (`en-US`) |
| **Microsoft Edge `158.0.4370.61`** | `speechSynthesis` (online) | **PASS (`SPOKE_OK`)** — `Microsoft ಸಪ್ನಾ Online (Natural)` (`startMs: 2649ms`, `totalMs: 4599ms`), plus `ಗಗನ್` | **PASS (`SPOKE_OK`)** — `Microsoft स्वरा Online (Natural)` (`startMs: 180ms`, `totalMs: 2088ms`), plus `मधुर` | **PASS (`SPOKE_OK`)** — `Microsoft Neerja Online (Natural)` (`startMs: 214ms`, `totalMs: 2147ms`), plus `Prabhat` |
| **Google Chrome `158.0.8127.108`** | `speechSynthesis` (online) | **FAIL (`NO_VOICE`)** — `0` `kn` voices exposed by Chrome | **PASS (`SPOKE_OK`)** — `Google हिन्दी` (`startMs: 371ms`, `totalMs: 1398ms`) | **PASS (`SPOKE_OK`)** — falls back to `Microsoft David` (`42ms`) / `Google US English`; `0` exact `en-IN` voices |
| **Edge & Chrome Web Speech STT** | `webkitSpeechRecognition` | Opens stream (`LISTENING_OPEN`); real human spoken `kn-IN` word accuracy unverified without live human utterance | Opens stream (`LISTENING_OPEN`); real human spoken `hi-IN` word accuracy unverified without live human utterance | Opens stream (`LISTENING_OPEN`); real human spoken `en-IN` word accuracy unverified without live human utterance |

### Key Real-Hardware Bug Found & Fixed During M9.1 Verification
- On Chrome (`pre_gesture_tts`), un-gestured `speechSynthesis.speak()` immediately triggers `ERROR:not-allowed` (autoplay policy enforced). A trusted user gesture unlocks playback cleanly.
- On Edge, `Microsoft ಸಪ್ನಾ Online (Natural) - Kannada (India)` took **2,649 ms** to stream audio before firing `onstart`. The original `1,400 ms` watchdog in [speechSynthesisService.ts](../frontend/src/services/voice/speechSynthesisService.ts) would falsely classify cloud voices as `AUTOPLAY_BLOCKED`. The watchdog now scales automatically: `1400 ms` for local OS voices and `4500 ms` for cloud voices (`localService === false`).

---

## 2. Backend Multi-Provider Cloud Architecture (Google Chrome & Offline Kiosk Gap Closure)

Because Google Chrome on Windows has **zero local Kannada TTS voices** (`knVoicesCount: 0`), M9.1 adds backend-only multi-provider orchestration behind `GET /api/voice/status`, `POST /api/voice/transcribe`, and `POST /api/voice/synthesize` without exposing API keys to the frontend:

1. **Microsoft Azure AI Speech (Recommended Primary for Rural India):**
   - **Neural TTS (`POST /api/voice/synthesize`):** `kn-IN-SapnaNeural`, `hi-IN-SwaraNeural`, `en-IN-NeerjaNeural` (returns `audio/mpeg` + `X-Voice-Provider: azure_ai_speech`).
   - **STT (`POST /api/voice/transcribe`):** REST short-audio recognition for `kn-IN`, `hi-IN`, `en-IN`.
   - **Reference Pricing:** Free tier F0 includes 5 audio hours STT/month and 500k neural TTS chars/month; Standard S0 STT ~\$1.00/hour, Neural TTS \$15/1M chars.
   - **Env Vars (Backend `.env` only):** `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` (e.g., `centralindia`).
2. **Google Cloud Speech-to-Text & Cloud Text-to-Speech (Secondary / Fallback):**
   - **Neural/WaveNet TTS:** `kn-IN-Wavenet-A`, `hi-IN-Neural2-A`, `en-IN-Neural2-A` (returns MP3 decoded cleanly on backend).
   - **STT:** Speech-to-Text REST v1 (`WEBM_OPUS` / `OGG_OPUS` / `LINEAR16`) for `kn-IN`, `hi-IN`, `en-IN`.
   - **Reference Pricing:** STT V2 \$0.016/min; WaveNet \$4/1M chars, Neural2 \$16/1M chars.
   - **Env Vars (Backend `.env` only):** `GOOGLE_CLOUD_SPEECH_API_KEY`.
3. **Gemini API STT Fallback (`GEMINI_API_KEY`):**
   - Verbatim audio transcription when Azure and Google Cloud Speech are unconfigured. Does **not** provide neural TTS (`active_tts_provider` requires Azure or Google Cloud TTS, or Microsoft Edge browser neural voices).

> **Zero Silent Substitution:** If both the browser AND the backend lack a voice for `kn-IN` or `hi-IN`, [CoordinatedSpeechSynthesisProvider](../frontend/src/services/voice/speechSynthesisService.ts) returns `TTS_VOICE_UNAVAILABLE` rather than speaking Kannada text using an English voice.

---

## 3. True Offline Speech Feasibility Assessment (Target Hardware & Future Linux/RPi Kiosk)

Evaluated for this host (`AMD Ryzen 7 7435HS`, 8 cores / 16 threads, `15.82 GB` total / `~5.2 GB` free RAM, `207 GB` free `D:`):

| Engine | Kannada (`kn-IN`) Support | Hindi (`hi-IN`) Support | Footprint / Compute Fit | Status on Kiosk |
| :--- | :--- | :--- | :--- | :--- |
| **Vosk (Kaldi)** | **No official `kn` model** in Alpha Cephei registry | `vosk-model-small-hi-0.22` (42 MB download, ~300 MB RAM, Apache 2.0) | Very fast on CPU | Not installed (does not cover Kannada) |
| **Faster-Whisper (`CTranslate2 int8`)** | `small` (~500 MB) higher WER (~15–30%+); `medium` (~1.5 GB model, 3–5 GB RAM) slow on CPU (~2–6s latency) | `small` (~10–20% WER, 1–1.5 GB RAM) | Fits 8-core Ryzen `16 GB` host offline; tight on low-RAM Raspberry Pi | Not installed locally |
| **Piper TTS (`VITS ONNX`)** | `kn_IN` community checkpoint (`syspin`, CC-BY-4.0, ~60–70 MB) | `hi_IN-pratham` (MIT, ~60–65 MB) / `rohan` | <200 ms CPU inference at 22.05 kHz | Not installed locally |

### Current Operational Conclusion
- **Online Rural Clinic Kiosk (with Wi-Fi / 4G):** Use **Microsoft Edge** (zero extra cost for online `Sapna`/`Swara`/`Neerja` neural TTS) or **Google Chrome + Backend Azure AI Speech** (`AZURE_SPEECH_KEY` configured in `backend/.env`).
- **Strictly Offline Clinic Mode:** Voice STT/TTS reports **`local_offline_stt_available=false`** and **`local_offline_tts_available=false`** honestly; all M1–M9 walk-up screening, symptom rules, vitals, and reports continue 100% locally via large trilingual touch buttons + keyboard (`VoiceFallbackNotice`).
- **Recommended Phase-10/Hardware Offline Worker:** Run a separate local FastAPI/socket Python worker with `faster-whisper` (`small`/`medium` int8 on Ryzen) + `piper-tts` (`hi_IN` + `kn_IN` ONNX) and set `local_offline_stt_available=true` / `local_offline_tts_available=true` only after bench verification.
