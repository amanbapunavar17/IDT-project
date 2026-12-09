# AarogyaPod — Multilingual Voice Assistant Guide (Milestone 7)

> **Clinical & Offline Honesty Notice:** Browser Web Speech Recognition is an optional input convenience for rural accessibility and **cannot** be assumed to work offline or across every browser/language. Spoken input NEVER sets clinical urgency or submits directly without explicit patient confirmation (`Confirm` / `Edit Text` / `Try Again`). All preliminary screening risk logic remains strictly governed by the M6 deterministic engine (`NOT_CLINICALLY_VALIDATED` pending clinician review).

---

## 1. Architecture Overview

Milestone 7 adds a modular frontend-only voice abstraction layer wrapped cleanly around Steps 1–6 of [SymptomAssessmentScreen.tsx](../frontend/src/screens/SymptomAssessmentScreen.tsx):

### Service Abstractions (`frontend/src/services/voice/`)
- **[voiceTypes.ts](../frontend/src/services/voice/voiceTypes.ts):** Shared contracts (`VoiceLocale` `'en-IN' | 'kn-IN' | 'hi-IN'`, `VoiceCapabilities`, `SpeechRecognitionProvider`, `SpeechSynthesisProvider`, `VoiceConsentStatus`, `VoiceErrorCode`).
- **[voiceCapabilityService.ts](../frontend/src/services/voice/voiceCapabilityService.ts):** Inspects browser Web Speech API availability (`SpeechRecognition` / `webkitSpeechRecognition`), speech synthesis (`speechSynthesis`), exact-language matching voices (never silently substituting English for Kannada or Hindi), `navigator.permissions` (`microphone`), `navigator.mediaDevices.enumerateDevices()`, and offline connectivity.
- **[speechRecognitionService.ts](../frontend/src/services/voice/speechRecognitionService.ts):** `BrowserSpeechRecognitionProvider`, `BackendAudioTranscriptionProvider`, and `CoordinatedSpeechRecognitionProvider` (timeouts, duplicate-transcript window suppression, `LANGUAGE_UNSUPPORTED`/`NETWORK_ERROR` fallback to `/api/voice/transcribe`, and normalized mapping for `not-allowed`, `audio-capture`, `network`, `no-speech`, and user `abort`).
- **[speechSynthesisService.ts](../frontend/src/services/voice/speechSynthesisService.ts):** `BrowserSpeechSynthesisProvider` (with dynamic autoplay watchdog: `1400ms` local voices / `4500ms` online cloud voices so `Microsoft ಸಪ್ನಾ Online` stream startup never triggers false autoplay blocks), `BackendNeuralSynthesisProvider` (`POST /api/voice/synthesize` Blob -> `<audio>` playback with `NotAllowedError` detection), and `CoordinatedSpeechSynthesisProvider` (exact locale browser voice preferred -> backend neural TTS fallback -> explicit `TTS_VOICE_UNAVAILABLE` without silent English substitution).
- **Backend Multi-Provider Speech Endpoints (`backend/app/api/routes/voice.py` & `backend/app/services/voice_service.py`):** `CoordinatedVoiceGateway` orchestrating `HttpAzureSpeechGateway`, `HttpGoogleCloudSpeechGateway`, and `HttpGeminiVoiceGateway` (server-side keys only) behind `GET /api/voice/status`, `POST /api/voice/transcribe`, and `POST /api/voice/synthesize`. See [VOICE_PROVIDER_COMPARISON_AND_OFFLINE_STRATEGY.md](./VOICE_PROVIDER_COMPARISON_AND_OFFLINE_STRATEGY.md).
- **[voiceService.ts](../frontend/src/services/voice/voiceService.ts):** Deterministic phrase-to-option mapper (`interpretSpokenAnswerForStep`) supporting English, Kannada, and Hindi symptom categories, duration, severity, progression, and warning questions—returning `ambiguous: true` whenever spoken words cannot match a single option cleanly.

### Accessible UI Components (`frontend/src/components/voice/`)
- **[VoiceAssistant.tsx](../frontend/src/components/voice/VoiceAssistant.tsx):** Main coordinator integrated into Steps 1–6 of M6 symptom intake.
- **[VoiceLanguageSelector.tsx](../frontend/src/components/voice/VoiceLanguageSelector.tsx):** Synchronizes active `en-IN` / `kn-IN` / `hi-IN` voice selection with `KioskContext` and reports voice availability honestly.
- **[VoiceControlButton.tsx](../frontend/src/components/voice/VoiceControlButton.tsx):** Large `kiosk-touch-target` buttons for audio guidance and speech capture.
- **[ListeningIndicator.tsx](../frontend/src/components/voice/ListeningIndicator.tsx):** Live accessible status (`aria-live="polite"`) displaying speaking/listening state and microphone permission state.
- **[VoiceFallbackNotice.tsx](../frontend/src/components/voice/VoiceFallbackNotice.tsx):** Clear fallback alert explaining permission denial, missing microphone, unsupported browser/language, offline network, or empty audio with a one-tap **Switch to Manual Input** action.
- **[SpeechRecognitionResult.tsx](../frontend/src/components/voice/SpeechRecognitionResult.tsx) & [VoiceConfirmation.tsx](../frontend/src/components/voice/VoiceConfirmation.tsx):** Displays raw recognized text, reads it back aloud where TTS exists, allows editing (`Edit Text`), and enforces mandatory confirmation (**Confirm**, **Try Again**, **Edit Text**, **Switch to Manual Input**).

---

## 2. Supported Browser Capabilities & Languages

- **Target Languages / Locales:**
  - English (`en-IN`)
  - Kannada (`kn-IN`)
  - Hindi (`hi-IN`)
- **Browser Support:**
  - Works best on desktop/laptop Chromium browsers (Google Chrome / Microsoft Edge) with Web Speech API support and installed OS/browser language voices.
  - Not all browsers or OS installations include `kn-IN` or `hi-IN` voice packs or Web Speech recognition support. When missing, AarogyaPod reports unavailability clearly without silently substituting another language and keeps all touch/text inputs active.

---

## 3. Microphone Permissions, Privacy & Consent

- **Explicit Consent Gate:** Before starting speech recognition, `VoiceAssistant` presents an explicit consent card explaining that browser speech recognition may send audio over an external network when online, and allows declining (`Decline & Use Manual Input`) without interrupting screening.
- **Data Minimization:**
  - AarogyaPod does **not** record, store, or transmit raw audio files.
  - Raw transcripts are held only in ephemeral React component state until confirmed into M6 structured fields or cleared.
  - Patient identity fields (`full_name`, `mobile_number`, `patient_code`) are never attached to speech requests.
  - Audio is never sent to Gemini in Milestone 7.

---

## 4. Speech Recognition & Offline Limitations

- **Offline Behavior:**
  - Browser Web Speech Recognition (`SpeechRecognition` / `webkitSpeechRecognition`) generally depends on browser vendor cloud endpoints and is **not** treated as offline-capable. When AarogyaPod is offline (`!effectiveOnline`), `VoiceAssistant` surfaces `OFFLINE_STT_UNAVAILABLE` and guides the user to M6 touch/text inputs.
  - Browser Speech Synthesis (`speechSynthesis`) works offline **only** if a matching local OS/browser voice for `en-IN` / `kn-IN` / `hi-IN` is actually installed; otherwise `TTS_VOICE_UNAVAILABLE` is reported cleanly.
- **No Auto-Submit Safety Rule:** Spoken transcripts never alter M6 clinical risk directly or auto-advance/submit the screening form.

---

## 5. Testing Instructions

Automated tests mock browser `SpeechRecognition`, `SpeechSynthesisUtterance`, `speechSynthesis`, `navigator.mediaDevices`, and `navigator.permissions` in jsdom:

```powershell
cd d:\IDT\frontend
npm run typecheck
npm test
npm run build
```

> **Note:** Physical microphone capture and acoustic speaker output require manual testing on a laptop/kiosk with an enabled microphone and OS voices installed for `en-IN`, `kn-IN`, and `hi-IN`; hardware tests are not claimed from mocked unit tests.

---

## 6. Future ESP32 / Kiosk Hardware Microphone & Speaker Integration

When deploying AarogyaPod on the kiosk hardware station (Raspberry Pi / Linux or Windows kiosk enclosure):
1. Connect USB array microphone and amplified speaker/audio DAC as the system default audio input/output devices (managed at the OS audio layer for laptop/Raspberry Pi browsers, freeing ESP32-WROOM-32 GPIO pins for MAX30102/DS18B20/emergency switch).
2. For true offline STT/TTS on embedded Linux kiosks (future enhancement), implement `OfflineVoskRecognitionProvider` and `PiperSynthesisProvider` adhering to `SpeechRecognitionProvider` and `SpeechSynthesisProvider` in `frontend/src/services/voice/voiceTypes.ts` behind a local edge WebSocket/REST worker—requiring zero changes to M6 `SymptomAssessmentScreen` or `VoiceConfirmation`.
