# AYAT Studio — Full API & Environment Variable Integration Report

**Product:** AYAT Studio — Unified Personal AI Control Console  
**Creator:** Tarik  
**Repository Reference:** `https://github.com/tarikk786786/ayat`  
**Audit Date:** 2026-12-10  
**Security Posture:** Zero raw secrets stored in `.env`, source code, frontend bundles, logs, or documentation. All credentials are read strictly from server-side `process.env` (AI Studio Secrets).

> **Important Security Action:** Any API keys previously shared in plain text during chat sessions must be rotated in their respective provider consoles and entered fresh into the **AI Studio Secrets** panel.

---

## 24-Variable Accountability Matrix

`VARIABLE → PROVIDER → CONFIGURATION → INTEGRATION → TEST RESULT → APPLICATION USAGE`

| # | Variable | Provider / Subsystem | Configuration Status (Cloud Container) | Integration Location | Observed Live Test Result | Application Usage |
|---|---|---|---|---|---|---|
| 1 | `AYAT_LOCAL_URL` | Local AYAT Runtime (Mode A) | Defaulted (`http://127.0.0.1:8000`) | `server.ts` → `/api/gateway/health`, `/api/gateway/probe` | `DISCONNECTED` (honest cloud-container loopback boundary) | Loopback bridge to local Windows AYAT Python daemon |
| 2 | `AYAT_PAIRED_RELAY_URL` | Paired Remote Relay (Mode B) | Unset (`standby`) | `server.ts` → `/api/gateway/probe` (strict HTTPS allowlist) | `DISCONNECTED` (explicitly requires Secrets allowlist) | Authenticated outbound HTTPS/WSS remote relay |
| 3 | `GEMINI_API_KEY` | Google Gemini API | **Configured (Server Secret)** | `server.ts` → `@google/genai` `/api/providers/gemini/test` & `/api/providers/infer` | **PASS** — Auth `healthy` (`5497ms`) + Live Hinglish inference (`gemini-2.5-flash`, `2398ms`, output: *"AYAT Studio gateway live hai, Tarik."*) | Primary multimodal LLM, research, structured output & failover |
| 4 | `OPENROUTER_API_KEY` | OpenRouter Gateway | Not set in Secrets | `server.ts` → `/api/providers/openrouter/test` & `/api/providers/infer` | `not_configured` (honest status, adapter wired) | Multi-model LLM gateway & default routing fallback |
| 5 | `OPENROUTER_BASE_URL` | OpenRouter Gateway | Defaulted (`https://openrouter.ai/api/v1`) | `src/lib/providerEngine.ts` → `resolveSafeProviderBaseUrl` | **PASS** — Official HTTPS host validated (SSRF-guarded) | Configurable official OpenRouter endpoint |
| 6 | `GROQ_API_KEY` | Groq Inference & Whisper | Not set in Secrets | `server.ts` → `/api/providers/groq/test`, `/infer` & `/api/speech/adapters` | `not_configured` (honest status, adapter wired) | Fast conversation LLM + cloud Whisper STT fallback |
| 7 | `GROQ_BASE_URL` | Groq Inference & Whisper | Defaulted (`https://api.groq.com/openai/v1`) | `src/lib/providerEngine.ts` → `resolveSafeProviderBaseUrl` | **PASS** — Official HTTPS host validated (SSRF-guarded) | Configurable official Groq OpenAI-compatible endpoint |
| 8 | `DEEPSEEK_API_KEY` | DeepSeek API | Not set in Secrets | `server.ts` → `/api/providers/deepseek/test` & `/api/providers/infer` | `not_configured` (honest status, adapter wired) | Complex reasoning & coding specialist router |
| 9 | `DEEPSEEK_BASE_URL` | DeepSeek API | Defaulted (`https://api.deepseek.com/v1`) | `src/lib/providerEngine.ts` → `resolveSafeProviderBaseUrl` | **PASS** — Official HTTPS host validated (SSRF-guarded) | Configurable official DeepSeek API endpoint |
| 10 | `NVIDIA_API_KEY` | NVIDIA NIM API | Not set in Secrets | `server.ts` → `/api/providers/nvidia_nim/test` & `/api/providers/infer` | `not_configured` (honest status, adapter wired) | High-throughput open-weight LLM & embeddings |
| 11 | `NVIDIA_BASE_URL` | NVIDIA NIM API | Defaulted (`https://integrate.api.nvidia.com/v1`) | `src/lib/providerEngine.ts` → `resolveSafeProviderBaseUrl` | **PASS** — Official HTTPS host validated (SSRF-guarded) | Configurable official NVIDIA NIM endpoint |
| 12 | `AIMLAPI_API_KEY` | AI/ML API | Not set in Secrets | `server.ts` → `/api/providers/aimlapi/test` & `/api/providers/infer` | `not_configured` (activated in catalog, adapter wired) | Additional multi-model LLM & failover pool |
| 13 | `HUGGINGFACE_TOKEN` | Hugging Face Hub & Inference | Not set in Secrets | `server.ts` → `/api/providers/huggingface/test` & `/api/providers/infer` | `not_configured` (honest status, adapter wired) | Model discovery (Piper Urdu weights) & open-weight inference |
| 14 | `SARVAM_API_KEY` | Sarvam AI (Hinglish/Urdu Speech) | Not set in Secrets | `server.ts` → `/api/providers/sarvam/test`, `/api/speech/tts`, `/api/speech/adapters` | `not_configured` (activated in catalog, Hinglish/Urdu guarded) | Cloud Hinglish/Urdu STT (Saarika) & TTS (Bulbul) |
| 15 | `GITHUB_TOKEN` | GitHub Official REST API | Not set in Secrets | `server.ts` → `/api/providers/github/test` & `/api/integrations/github/summary` | `not_configured` (read-only repo/branch/commit/PR inspector wired) | Authorized repository, branch, commit & PR inspection |
| 16 | `VERCEL_TOKEN` | Vercel Platform API | Not set in Secrets | `server.ts` → `/api/providers/vercel/test` & `/api/integrations/vercel/summary` | `not_configured` (activated, strictly read-only inspection wired) | Read-only project & deployment status monitoring |
| 17 | `ASSISTANT_NAME` | AYAT Companion Identity | Defaulted (`AYAT`) | `server.ts` → `/api/config/runtime` → `src/App.tsx` | **PASS** — Hydrated as `AYAT` | Dynamic companion display name across Studio UI |
| 18 | `OWNER_NAME` | AYAT Companion Identity | Defaulted (`Tarik`) | `server.ts` → `/api/config/runtime` → `src/App.tsx` | **PASS** — Hydrated as `Tarik` | Dynamic owner call-name across Companion & inference prompts |
| 19 | `DEFAULT_LLM_PROVIDER` | Provider Capability Router | Defaulted (`openrouter`) | `server.ts` → `/api/config/runtime` → `selectProviderForTask` | **PASS** — Unit + runtime verified | Preferred default LLM provider when Preserve Default is active |
| 20 | `DEFAULT_LLM_MODEL` | Provider Capability Router | Defaulted (`openai/gpt-4o-mini`) | `server.ts` → `/api/config/runtime` → `/api/providers/infer` | **PASS** — Unit + runtime verified | Preferred default LLM model identifier |
| 21 | `DEFAULT_TTS_PROVIDER` | Voice Laboratory | Defaulted (`edge_tts`) | `server.ts` → `/api/config/runtime` → `VoiceLabScreen` | **PASS** — Verified in `/api/speech/adapters` | Default Hinglish/Urdu speech synthesis engine |
| 22 | `DEFAULT_LANGUAGE_MODE` | Voice & Conversation Policy | Defaulted (`hinglish`) | `server.ts` → `/api/config/runtime` → `validateSpokenLanguage` | **PASS** — Locked strictly to `hinglish` or `urdu` | Active spoken language policy default |
| 23 | `WAKE_WORD_ENABLED` | Wake-Word Subsystem | Defaulted (`false`) | `server.ts` → `/api/config/runtime` → `VoiceLabScreen` | **PASS** — Hydrated into Voice Lab toggle | Controls default local openWakeWord state |
| 24 | `WAKE_WORD_PHRASE` | Wake-Word Subsystem | Defaulted (`Hey Ayat`) | `server.ts` → `/api/config/runtime` → `VoiceLabScreen` | **PASS** — Hydrated into Voice Lab input | Active local wake-word trigger phrase |

---

## Live Verification Summary

- **Runtime Config API (`GET /api/config/runtime`):** Returned all 24 variables with zero leaked secret values.
- **Bulk Provider Verification (`POST /api/providers/verify-all`):** Verified all 14 catalog providers (4 local runtime-only + 10 cloud). Gemini passed live auth (`healthy`, `5497ms`); remaining 9 unset cloud providers honestly reported `not_configured`.
- **Bounded Live Inference (`POST /api/providers/infer`):** Executed real request through `@google/genai` (`gemini-2.5-flash`, `2398ms`) with automatic circuit-breaker telemetry and failover readiness.
- **Activating Additional Keys:** Add rotated keys in AI Studio Secrets and click **Verify All Providers** in **Provider Hub** to test authentication, model discovery, and inference failover immediately without code edits.
