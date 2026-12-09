# AarogyaPod — Voice-First Kiosk UX & Multilingual Voice Architecture (Milestone 9)

## 1. Design Philosophy: Voice-First Rural Healthcare Station

Milestone 9 transforms AarogyaPod from a form-driven multi-tab dashboard into a full-screen conversational healthcare station (**Aarogya Mitra**), tailored for elderly citizens, rural farmers, and visitors with limited digital literacy:
- **Zero Patient Login:** Patients walk up and begin in Kannada (`kn-IN`), Hindi (`hi-IN`), or English (`en-IN`).
- **Discreet Staff Separation:** Developer controls (`Test Offline Mode`), 10-tab navigation menus, hardware diagnostics, sync triggers, and staff review consoles are moved cleanly behind the discreet **Staff Console** lock control.
- **Persistent Animated Robot Avatar (`AarogyaRobot`):** Custom SVG medical robot supporting all 13 behavioral states (`IDLE`, `VISITOR_DETECTED`, `GREETING`, `LANGUAGE_SELECTION`, `LISTENING`, `PROCESSING`, `SPEAKING`, `ASKING_QUESTION`, `MEASUREMENT_GUIDANCE`, `ASSESSMENT`, `RESULT_EXPLANATION`, `ERROR`, `SESSION_ENDING`) with eye blinking, listening ripples, speaking waveform, and greeting wave—never obscuring controls or clinical text.

---

## 2. Root Causes Diagnosed & Remediated in M7 -> M9

| Subsystem | Observed Failure / Audit Finding | M9 Engineering Fix |
| :--- | :--- | :--- |
| **Voice UX Scope** | Voice box lived only inside M6 Steps 1–6; required repeated privacy clicks per screen. | Unified conversational workflow (`VoiceKioskScreen` + `conversationStateMachine.ts`) from Greeting -> Symptoms -> Follow-Ups -> Registration/Consent -> Vitals -> Report. |
| **Speech Synthesis (`speechSynthesis`)** | Chromium dropped utterances when `cancel()` fired immediately before `speak()`; cold `getVoices()` returned `[]` asynchronously; long summaries cut off; Windows host had zero local `kn-IN`/`hi-IN` SAPI voices installed (`David`/`Zira`/`Mark` `en-US` only). | Added `waitForSpeechVoices()` + `voiceschanged` sync, `60ms` cancel yield, sentence chunking (~175 chars), playback-start watchdog (`1400ms`), strict zero cross-language substitution, and per-locale diagnostics in `StaffKioskSetupPanel`. |
| **Browser Autoplay Blocking** | Unattended camera greetings calling `speechSynthesis.speak()` asynchronously fail Chrome autoplay policy. | Added `kioskAudioActivation` (`AudioContext` + `speechSynthesis.resume()` primer) unlocked once by staff + live `"Tap to Enable Robot Voice"` recovery banner if browser revokes activation. |
| **Kannada & Hindi Recognition** | `VoiceAssistant` lacked live interim captions (`interimResults = false`), lacked conversational multi-slot extraction (`"ನನಗೆ ಎರಡು ದಿನಗಳಿಂದ ಜ್ವರ ಮತ್ತು ತಲೆನೋವು ಇದೆ"`, Indic numerals `೦-೯`/`०-९`), and failed completely if Web Speech returned `language-not-supported`. | Added `interimResults = true` live captions, rolling silence timeout, expanded trilingual symptom/age/gender/consent parsers, and optional stateless online fallback `MediaRecorder` -> `POST /api/voice/transcribe` when `GEMINI_API_KEY` is active online. |

---

## 3. Honest Offline Boundaries & Medicine Safety

- **Offline Voice Honesty:** No offline STT (Vosk/Whisper) or offline neural TTS (Piper) binaries are bundled on the kiosk. `GET /api/voice/status` reports `local_offline_stt_available: false` and `local_offline_tts_available: false`. Offline patients seamlessly use touch chips and large keyboard/yes-no controls while local deterministic M6 rules, M5 sensors, and M8 SQLite reports continue operating offline.
- **No Autonomous AI Medication:** Gemini never selects diagnoses or medicines. Only authenticated doctors with assigned consultations (`POST /api/care-guidance`) can attach `DoctorCareGuidance` records (enforcing mandatory allergy and contraindication checks before saving any prescription fields). The patient kiosk displays approved guidance strictly **read-only**.
