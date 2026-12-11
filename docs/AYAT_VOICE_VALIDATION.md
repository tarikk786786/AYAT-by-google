# AYAT — Voice & True Barge-In Validation Report

## 1. Spoken Language Policy (Strictly Enforced)

- **Allowed Spoken Languages:** **Hinglish** and **Urdu** only.
- **Written-Only Arabic Policy:** Arabic (`ar`, `Noto Naskh Arabic`) is supported for reading, writing, translation, and Quranic/technical script display, and is never substituted as AYAT's spoken persona language.
- **Verification:** Enforced in `/ayat_runtime/ayat/voice/pipeline.py`, `/src/lib/ayatEngine.ts`, `VoiceLaboratoryScreen`, and verified by 14/14 passing TypeScript unit tests (`src/lib/ayatEngine.test.ts`).

## 2. True Barge-In Engine Verification (Live)

- **Controller:** `TrueBargeInController` (`/ayat_runtime/ayat/voice/pipeline.py`), invoked via `POST /api/voice/interrupt` and `CommandCenterScreen`'s `BARGE-IN` control.
- **Observed Live Test Output (`POST /api/voice/interrupt`):**
  - HTTP `200 OK`
  - `interrupted: true`
  - `flushedChunks: 3`
  - `ttsCancelled: true`
  - `latencyMs: 0.017`
  - `state: "listening"`
- **WebSocket Propagation:** Broadcasts a canonical `voice.barge_in` event envelope over `/api/gateway/ws` to synchronize all open UI views.

## 3. Cloud vs Windows Hardware Boundary (Honest Status)

| Voice Capability | Linux Cloud Preview | Local Windows 10/11 (Mode A) |
|---|---|---|
| `TrueBargeInController` state machine & TTS queue flush | **LIVE VERIFIED (`0.017 ms`)** | Ready |
| Hinglish & Urdu spoken language lock | **LIVE VERIFIED** | Ready |
| Browser WebAudio mic level monitor (opt-in) | UI Implemented | Ready |
| Cloud STT/TTS (`/api/voice/transcribe`, `/api/voice/synthesize`) | **BLOCKED_BY_EXTERNAL_CREDENTIALS** (awaits `SARVAM_API_KEY` or `GROQ_API_KEY`) | Active when keys configured |
| Local Silero VAD + `faster-whisper` + Piper Urdu + WASAPI Acoustic Echo Cancellation | **BLOCKED on Linux cloud container** (no audio hardware / Windows WASAPI) | Implemented in `/ayat_runtime/ayat/voice/` for Windows execution |
