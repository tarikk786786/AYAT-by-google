# AYAT — API & Provider Integration Report

## 1. Environment Variable Configuration Status (Observed Live)

All environment variables are documented in `/.env.example` and checked dynamically via `GET /api/config/env-status` and `GET /api/providers`.

| Provider / Service | Environment Variable(s) | Live Container Status | Implementation Details |
|---|---|---|---|
| **Google Gemini** | `GEMINI_API_KEY` | **CONFIGURED & LIVE VERIFIED** | `@google/genai` (`gemini-2.5-flash`), live SSE streaming (`/api/chat/stream`), SQLite FTS5 memory recall & transcript persistence |
| **OpenRouter** | `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL` | `BLOCKED_BY_EXTERNAL_CREDENTIALS` | Real OpenAI-compatible server adapter wired into failover router & `/api/providers/test` |
| **Groq** | `GROQ_API_KEY`, `GROQ_BASE_URL` | `BLOCKED_BY_EXTERNAL_CREDENTIALS` | Real fast-inference adapter & Whisper STT hook |
| **DeepSeek** | `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL` | `BLOCKED_BY_EXTERNAL_CREDENTIALS` | Real chat adapter wired into failover router |
| **NVIDIA NIM** | `NVIDIA_API_KEY`, `NVIDIA_BASE_URL` | `BLOCKED_BY_EXTERNAL_CREDENTIALS` | Real OpenAI-compatible NIM adapter |
| **AIMLAPI** | `AIMLAPI_API_KEY` | `BLOCKED_BY_EXTERNAL_CREDENTIALS` | Real adapter wired into provider registry |
| **HuggingFace** | `HUGGINGFACE_TOKEN` | `BLOCKED_BY_EXTERNAL_CREDENTIALS` | Inference API adapter registered |
| **Sarvam AI** | `SARVAM_API_KEY` | `BLOCKED_BY_EXTERNAL_CREDENTIALS` | Indic/Hinglish/Urdu speech adapter wired to `/api/voice/transcribe` & `/api/voice/synthesize` |
| **GitHub** | `GITHUB_TOKEN` | `BLOCKED_BY_EXTERNAL_CREDENTIALS` | Connector status reported via `/api/integrations` |
| **Vercel** | `VERCEL_TOKEN` | `BLOCKED_BY_EXTERNAL_CREDENTIALS` | Connector status reported via `/api/integrations` |
| **AYAT Mode A / B** | `AYAT_LOCAL_URL`, `AYAT_PAIRED_RELAY_URL` | `DISCONNECTED` (Mode C Preview) | Ready to pair with local Windows Python FastAPI runtime |

## 2. Failover & Selection Behavior

- Users can switch active providers at runtime via `POST /api/providers/:id/select`, persisted in SQLite `app_settings` and broadcast over WebSocket.
- Unconfigured providers never fabricate fake replies; they transparently report `not_configured` / `BLOCKED_BY_EXTERNAL_CREDENTIALS` and fall back to configured providers (currently Gemini).
