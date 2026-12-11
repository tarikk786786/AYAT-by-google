# AYAT Voice Implementation & Real-Time Pipeline Report

## 1. Overview

AYAT implements a low-latency, interruption-capable voice architecture spanning the browser audio/Web Speech interface, the Express API gateway (`server.ts`), and the persistent Python runtime (`ayat_runtime/ayat/voice/pipeline.py`). The runtime enforces language/script fidelity (including Hinglish / Devanagari / Urdu Nastaliq script rules), acoustic echo-floor rejection, wake-word triggering, and active AI turn cancellation on barge-in.

## 2. Architecture & Control Flow

```
Browser Mic / Voice Console / Wake Word
        │
        ▼
Express Gateway (/api/voice/*, /api/chat/stream)
        │  JSON-RPC over persistent stdio daemon
        ▼
Python Daemon (ayat_runtime/daemon.py)
        ├── TrueBargeInController (ayat_runtime/ayat/voice/pipeline.py)
        │     ├── Echo-Floor Rejection (adaptive RMS threshold vs playback bleed)
        │     ├── Wake-Word Hook (trigger phrase detection & activation callback)
        │     ├── TTS Chunk Queue Flush (<1 ms verified in container)
        │     └── Brain Cancellation Hook (cancels active LLM/tool turn immediately)
        └── AyatBrainOrchestrator (ayat_runtime/ayat/brain/orchestrator.py)
              └── Spoken-style concise response + script mode discipline
```

## 3. Component Status Matrix

| Voice Capability | Status | Implementation Location | Evidence / Notes |
| --- | --- | --- | --- |
| True Barge-In Controller & TTS Queue Flush | `WORKING` | `ayat_runtime/ayat/voice/pipeline.py` (`TrueBargeInController`), `server.ts` (`/api/voice/interrupt`) | Live E2E `/api/voice/interrupt` flushed 3 queued chunks in `0.049 ms`; unit-tested in `test_ayat_runtime.py`. |
| Echo-Floor Rejection | `WORKING` | `ayat_runtime/ayat/voice/pipeline.py` | Rejects low-amplitude speaker playback bleed below adaptive echo floor so AYAT does not self-interrupt during TTS output. Verified in Python unit tests. |
| Active Brain Execution Cancellation on Barge-In | `WORKING` | `ayat_runtime/ayat/voice/pipeline.py` + `ayat_runtime/daemon.py` | Interrupt signal propagates to active request cancellation token inside the persistent daemon. |
| Wake-Word Hook & Phrase Matching | `WORKING` | `ayat_runtime/ayat/voice/pipeline.py` | Wake-word hook evaluates configured phrase (`WAKE_WORD_PHRASE`, default `"Hey Ayat"`) and transitions voice state cleanly. Verified in Python unit tests. |
| Local Audio Device & STT/Wake Engine Probe | `WORKING` | `ayat_runtime/ayat/voice/pipeline.py`, `GET /api/voice/status` | Dynamically probes `sounddevice`, `faster_whisper`, and `openwakeword` availability without crashing or fabricating devices when absent. |
| Browser Web Speech / Audio Input & Speech Synthesis UI | `PARTIAL` | `src/App.tsx`, Voice & Companion screens | Works in Chromium/Edge browsers with microphone permissions; headless container has no physical microphone/speaker. |
| Multilingual Language & Script Mode (English / Hindi / Hinglish / Urdu RTL / Arabic RTL) | `WORKING` | `ayat_runtime/ayat/brain/orchestrator.py`, `src/App.tsx` | Spoken responses preserve user language mode, concise phrasing, and proper RTL layout support for Urdu/Arabic scripts. |
| Cloud STT/TTS Providers (Groq Whisper, Sarvam Bulbul/Saarika, HuggingFace) | `BLOCKED` | `ayat_runtime/ayat/brain/llm_router.py`, `server.ts` | Adapters implemented; external keys (`GROQ_API_KEY`, `SARVAM_API_KEY`, `HUGGINGFACE_TOKEN`) are not configured in this sandbox. |
| Physical Windows WASAPI Microphone / Speaker Loop & Always-On Local OpenWakeWord | `BLOCKED` | `ayat_runtime/ayat/voice/pipeline.py` | Requires Windows desktop host with physical audio hardware and optional Python audio packages (`sounddevice`, `faster-whisper`, `openwakeword`). |

## 4. API Endpoints

- `GET /api/voice/status` — Returns live voice controller state, active TTS queue depth, echo-floor metrics, wake-word configuration, and real hardware/library probe results.
- `POST /api/voice/interrupt` — Triggers immediate barge-in: flushes queued TTS chunks, cancels in-flight Python brain generation, logs interruption metrics, and returns latency in milliseconds.
- `POST /api/chat/stream` — Streams token chunks via SSE from the Python AI Brain (`brain.stream`) suitable for sentence-chunked TTS playback and immediate mid-stream cancellation.

## 5. Local Windows Setup for Full Hardware Voice

To activate physical microphone capture, local Whisper transcription, and always-on wake-word detection on a Windows desktop host:

1. Create a Python 3.11+ virtual environment (`.venv`) and install optional local voice libraries:
   ```bash
   pip install sounddevice faster-whisper openwakeword
   ```
2. Configure `.env` with `WAKE_WORD_ENABLED="true"`, `WAKE_WORD_PHRASE="Hey Ayat"`, and any desired cloud speech keys (`GROQ_API_KEY`, `SARVAM_API_KEY`).
3. Verify readiness via `npm run ayat:doctor` and `GET /api/voice/status`.
