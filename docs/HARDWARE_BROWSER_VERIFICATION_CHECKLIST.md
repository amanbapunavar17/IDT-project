# AarogyaPod — Manual Hardware & Browser Verification Checklist (Milestone 9 & 9.1)

> **Mock Boundary Rule:** Automated tests verify logic and mocked callbacks/HTTP gateways. Real physical hardware (webcam, microphone RMS, speakers), browser speech synthesis, autoplay blocking, and offline fallback were probed directly on this Windows host in isolated Chrome and Edge temporary profiles on **2026-12-07**.

---

## Verified Host Environment & Peripherals
- **CPU / Memory:** AMD Ryzen 7 7435HS (8 cores / 16 threads), `15.82 GB` RAM (`5.2 GB` free)
- **Camera:** `USB2.0 HD UVC WebCam (3277:0029)` — OS Status `OK`
- **Microphone:** `Microphone Array (Realtek(R) Audio)` — OS Status `OK`
- **Speakers:** `Speakers (Realtek(R) Audio)` — OS Status `OK`
- **OS TTS (`System.Speech` / WinRT `AllVoices`):** `Microsoft David`, `Microsoft Zira`, `Microsoft Mark` (`en-US` only; `0` local `kn-IN` or `hi-IN` Windows OS voices)
- **Browsers Tested (Clean Temporary Profiles via CDP):**
  - **Microsoft Edge:** `158.0.4370.61` (`Edg/158.0.0.0`)
  - **Google Chrome:** `158.0.8127.108` (`Chrome/158.0.0.0`)
- **Backend Cloud Credentials Configured During Test:** None (`gemini_api_key=unset`, `azure_speech_key=unset`, `google_cloud_speech_api_key=unset`)

---

## Direct Device & Browser Verification Matrix (M9.1 Results)

| # | Capability / Flow | Edge `158.0` Result | Chrome `158.0` Result | Status | Notes / Honest Condition |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Clean Kiosk UI & Staff Isolation** | Title `Welcome \| AarogyaPod`, 0 top nav tabs, `StaffKioskSetupPanel` hidden before login (`setupBeforeLogin=false`) | Verified | **PASS** | Patient view shows robot + language cards only |
| 2 | **Physical Camera Capture & Canvas Motion (`USB2.0 HD UVC WebCam`)** | `getUserMedia` live (`640x480` & `320x240`, `readyState=4`, `meanLuma=144.95`, `frameDelta=3.06`) | `getUserMedia` live (`640x480`) | **PASS** | `camLive: true` on real hardware |
| 3 | **Physical Microphone Stream & Audio RMS (`Microphone Array (Realtek(R) Audio)`)** | `getUserMedia` live, `AnalyserNode` `micMaxRms=0.01262` | `getUserMedia` live (`micMaxRms=0`) | **PASS** (capture open) | Stream + hardware RMS verified |
| 4 | **Autoplay Block Detection & Recovery** | `ALLOWED_WITHOUT_GESTURE` in clean tab; gesture unlocks UI audio | `BLOCKED:not-allowed` pre-gesture -> unlocked after trusted user click | **PASS** | `kioskAudioActivation` detects & recovers from `not-allowed` |
| 5 | **Kannada (`kn-IN`) Speech Output (TTS)** | **PASS (`SPOKE_OK`)** — `Microsoft ಸಪ್ನಾ Online (Natural)` (`startMs: 2649ms`, `totalMs: 4599ms`) | **FAIL (`NO_VOICE`)** — Chrome exposes `0` `kn` voices | **PARTIAL / BROWSER-DEPENDENT** | Edge plays Kannada online natively; Chrome requires `AZURE_SPEECH_KEY` or `GOOGLE_CLOUD_SPEECH_API_KEY` for `/api/voice/synthesize` |
| 6 | **Hindi (`hi-IN`) Speech Output (TTS)** | **PASS (`SPOKE_OK`)** — `Microsoft स्वरा Online (Natural)` (`startMs: 180ms`, `totalMs: 2088ms`) | **PASS (`SPOKE_OK`)** — `Google हिन्दी` (`startMs: 371ms`, `totalMs: 1398ms`) | **PASS** (when online) | Both browsers speak Hindi when online |
| 7 | **English (`en-IN` / `en-US`) Speech Output (TTS)** | **PASS (`SPOKE_OK`)** — `Microsoft Neerja Online (Natural)` (`startMs: 214ms`, `totalMs: 2147ms`) | **PASS (`SPOKE_OK`)** — falls back to `Microsoft David` (`en-US`, `42ms`) | **PASS** | Local US voice works offline in Chrome |
| 8 | **Speech Interruption (`cancel()` + next utterance)** | **PASS** (`INTERRUPTED_AND_RECOVERED_OK`) | **PASS** (`INTERRUPTED_AND_RECOVERED_OK`) | **PASS** | 60ms delay prevents Chromium dropping next queued prompt |
| 9 | **Kannada (`kn-IN`) Speech Input (STT) Session Open** | `LISTENING_OPEN` | `LISTENING_OPEN` | **BLOCKED (live human voice)** | Engine opens cleanly; live spoken `kn-IN` transcript accuracy requires human speech test (and cloud STT fallback needs keys) |
| 10 | **Hindi (`hi-IN`) Speech Input (STT) Session Open** | `LISTENING_OPEN` | `LISTENING_OPEN` | **BLOCKED (live human voice)** | Engine opens cleanly; live spoken `hi-IN` transcript accuracy requires human speech test |
| 11 | **English (`en-IN`) Speech Input (STT) Session Open** | `LISTENING_OPEN` | `LISTENING_OPEN` | **BLOCKED (live human voice)** | Engine opens cleanly; live spoken `en-IN` transcript accuracy requires human speech test |
| 12 | **Cloud Multi-Provider API (`/api/voice/synthesize`, Azure/Google STT/TTS)** | Live API returned `503` unconfigured / mocked `httpx` tests pass | Live API returned `503` unconfigured | **BLOCKED (live cloud keys)** | Zero API keys in `.env`; live Azure/Google roundtrip pending credentials |
| 13 | **Offline Fallback (`Network.emulateNetworkConditions`)** | `navigator.onLine=false`, `showsOfflineNotice=true`, `hasTouchButtons=true` | `navigator.onLine=false`, `showsOfflineNotice=true`, `hasTouchButtons=true` | **PASS** | Offline touch screening works; `local_offline_stt/tts=false` reported honestly |

---

## Manual Human Bench Test Steps (To Verify Live Spoken Word Accuracy)
1. Ensure microphone input volume is unmuted in Windows Sound Settings, open **Microsoft Edge** at `http://127.0.0.1:5173/` (or Chrome once `AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION` are added to `backend/.env`), and click **Start Voice Checkup**.
2. Select **ಕನ್ನಡ (Kannada)** -> confirm prompt plays via speakers -> tap **Speak** -> speak `"ನನಗೆ ಎರಡು ದಿನಗಳಿಂದ ಜ್ವರ ಮತ್ತು ತಲೆನೋವು ಇದೆ"` -> confirm caption & structured M6 draft.
3. Switch to **हिन्दी (Hindi)** -> confirm prompt plays -> speak `"मुझे कल से बुखार और खांसी है"` -> confirm extracted symptoms.
4. Switch to **English** -> speak `"I have headache since today"` -> confirm extracted symptoms & complete M8 screening report + clean session reset.
