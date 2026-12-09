# AarogyaPod — Camera Presence Detection Privacy & Limitations (Milestone 9)

> **Core Privacy Rule:** Presence detection is NOT facial recognition. AarogyaPod performs zero facial recognition, zero biometric feature extraction, zero identity matching, zero photo capture, and zero video transmission to cloud or AI services.

---

## 1. Implementation Architecture (`frontend/src/services/camera/`)

- **[cameraCapabilityService.ts](../frontend/src/services/camera/cameraCapabilityService.ts):** Inspects `navigator.mediaDevices.getUserMedia`, `navigator.permissions.query({ name: 'camera' })`, and `enumerateDevices()` video inputs without activating the camera automatically.
- **[cameraService.ts](../frontend/src/services/camera/cameraService.ts):** Opens low-resolution local video (`320×240`, `audio: false`) ONLY when authorized by staff in `StaffKioskSetupPanel`, detects camera disconnections cleanly (`track.onended`), and calls `track.stop()` on all tracks immediately when disabled or when a kiosk session ends cleanly.
- **[presenceDetectionService.ts](../frontend/src/services/camera/presenceDetectionService.ts):**
  - Samples downscaled in-memory grayscale luminance frames (`64×48` `<canvas>`) locally at ~3.3 Hz (`300ms` interval).
  - Computes pixel-delta ratio (`computeLuminanceDiffRatio`) purely in volatile RAM without writing frames to disk, `localStorage`, `sessionStorage`, or network APIs.
  - **Method Labeling:** Clearly labeled in code and UI as **`local_optical_motion_region`** (an optical motion/presence estimator fallback—never falsely marketed as skeletal or facial AI tracking).

---

## 2. Greeting Latch & Safe Departure Handling

1. **Debounced Detection:** Requires consecutive frames (`2` hits by default) exceeding the motion threshold before transitioning `no_visitor -> visitor_detected -> visitor_present`.
2. **One-Greeting-Per-Visit Lock:** Sets `greetingTriggeredThisVisit = true` on initial detection so the robot greets **once** and does not loop `"Namaste"` repeatedly while a patient speaks or sits in front of the station.
3. **Departure & Session Wipe:** After `departureGraceMs` (`25s` default) with no visitor motion while idle in session, triggers a polite **"Are you still here?"** prompt allowing the visitor to continue or triggering a complete frontend wipe (clearing active patient, report, `session_access_token`, voice queues, and resetting `AarogyaRobot` to `IDLE` while keeping saved SQLite/cloud records intact).
4. **Always-Available Manual Fallback:** If camera permission is denied, disconnected, or hardware has no webcam, the walk-up **"Start Voice Checkup"** touch button works immediately.
