# AYAT — Dependency Map (measured 2026-12-14)

Two interpreters exist on this host; the daemon uses `py -3` (3.14.4).
Tests run under dev python 3.12.13. Presence below is per-interpreter evidence.

| Module | Daemon 3.14 (`py -3`) | Dev 3.12 | Used by |
|---|---|---|---|
| fastapi/uvicorn | ✅ | ✅ | ayat/api/app.py :8000 twin |
| sounddevice | ✅ | ✅ | voice capture (mic 1.5s live RMS 0.018) |
| faster_whisper | ✅ | ❌ | speech_io STT (no model path configured) |
| openwakeword | ✅ | ❌ | voice/wake_word.py (no hey_ayat.onnx bundled) |
| onnxruntime | ✅ | ✅ | Silero VAD (no silero_vad.onnx bundled) |
| pywinauto | ❌ | ✅ | computer_use list_windows — BLOCKED in daemon |
| playwright (python) | ✅ | ✅ | browser reads (chromium-1255 present) |
| dotenv | ✅ | ✅ | config._load_repo_dotenv (repo .env, override=False) |
| numpy | ✅ | ✅ | frame math |

Node: v24.15.0. Frontend deps in package.json (React 19, three 0.187,
vite 8.3, tailwind 4.3, tsx 4.21, express 4.21, ws 8.23, zustand 5).
Python deps pinned loosely in ayat_runtime/requirements.txt (annotated
licences; openwakeword + piper-tts commented optional — yet daemon env
already carries openwakeword, so requirements understate reality).

Env contract (repo .env keys): AYAT_LOCAL_ONLY_MODE, AYAT_OLLAMA_ENABLED,
AYAT_OLLAMA_BASE_URL/MODEL, DEFAULT_LLM_PROVIDER/MODEL, DEFAULT_TTS_PROVIDER,
DEFAULT_LANGUAGE_MODE, ASSISTANT_NAME, WAKE_WORD_ENABLED/PHRASE,
AYAT_WHISPER_MODEL_PATH/DEVICE/COMPUTE_TYPE, AYAT_PIPER_EXECUTABLE,
AYAT_PIPER_HINGLISH_MODEL_PATH, AYAT_PIPER_URDU_MODEL_PATH.
Gateway-side keys (configuredInEnv=true live): gemini, groq, openrouter,
deepseek, nvidia_nim, huggingface, github, vercel. sarvam/aimlapi unset.

Root causes tied to deps: P0-2 (ollama-first default), P0-3 (pywinauto
missing in 3.14), P0-4 (models not provisioned). No install was run in
Phase 0 — installs are owner/host actions, recorded as blockers.
