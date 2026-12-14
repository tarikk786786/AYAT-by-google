# AYAT — COST-01 Paid-Provider Audit (blueprint §16 acceptance)

Generated 2026-12-14 during Phase 9 hardening. Blueprint COST-01: **"No paid provider invoked
without explicit opt-in."** Audited end-to-end across both Python runtime and TS gateway.

## Current configuration (`.env`, 2026-12-14)

| Variable | Provider | Configured? | Default model | Tier | Notes |
|----------|----------|-------------|---------------|------|-------|
| `GEMINI_API_KEY` | Google Gemini | ❌ unset in `.env` | gemini-2.5-flash | Free tier / Paid | Primary multimodal LLM |
| `OPENROUTER_API_KEY` | OpenRouter | ❌ unset | openai/gpt-4o-mini | Limited free / Paid | Multi-model fallback |
| `GROQ_API_KEY` | Groq | ❌ unset | (openai-compat) | Free tier | Fast LLM + Whisper STT burst |
| `DEEPSEEK_API_KEY` | DeepSeek | ❌ unset | deepseek-chat | Paid | Reasoning/code specialist |
| `NVIDIA_API_KEY` | NVIDIA NIM | ❌ unset | (NIM) | Limited free | Open-weight LLM/embeddings |
| `HUGGINGFACE_TOKEN` | Hugging Face | ❌ unset | — | Free tier | Model discovery + inference |
| `SARVAM_API_KEY` | Sarvam AI | ❌ unset | Saarika/Bulbul | Limited free | Hinglish/Urdu STT/TTS |
| `AIMLAPI_API_KEY` | AI/ML API | ❌ unset | — | Paid | Overlapping aggregator |
| `GITHUB_TOKEN` | GitHub REST | ❌ unset | — | Free tier | Read-only repo inspection |
| `VERCEL_TOKEN` | Vercel API | ❌ unset | — | Free tier | CI/deploy status only (ops) |
| `AYAT_LOCAL_ONLY_MODE` | — | `false` | — | — | Cloud provider path enabled |
| `AYAT_OLLAMA_ENABLED` | Ollama | `false` | — | — | **Forbidden by BRAIN-02** |
| `DEFAULT_LLM_PROVIDER` | — | `gemini` | — | — | Default when keys configured |
| `DEFAULT_LLM_MODEL` | — | `gemini-2.5-flash` | — | — | Default model |

**No provider API keys are configured in `.env`.** The `.env.example` leaves all secret values empty and documents that secrets live in server-side env (AI Studio Secrets / OS keyring), never in source.

## Code paths audited

### Python runtime (`ayat_runtime/ayat/brain/llm_router.py`)

- `PROVIDER_SPECS` defines all providers with `env_vars` tuples; Ollama present but gated behind `AYAT_OLLAMA_ENABLED` (default `"true"` in code, but overridden to `false` in `.env`).
- `configured_providers()` (line ~290 area) returns only providers whose env vars are present and non-empty.
- `select_failover_chain()` builds chain from `configured_providers()` only — unconfigured providers are **never** attempted.
- `generate()` skips any provider without an API key (`elif not api_key: continue`).
- Ollama is explicitly skipped when `AYAT_OLLAMA_ENABLED` is falsey (`"0"/"false"/"no"/"off"`).
- Default chain (conversation intent): `["gemini", "groq", "openrouter", "deepseek", "nvidia_nim", "sarvam", "aimlapi", "huggingface"]` — but only configured members are actually attempted.

**Result:** With zero keys configured, `generate()` returns `ok: false, status: "blocked_by_external_credentials"` — **no paid provider is invoked**. COST-01 satisfied for the Python path.

### TS gateway (`server.ts`)

- `buildRuntimeProviders()` enumerates providers with `configuredInEnv` flags derived from `process.env`.
- `runLiveProviderProbe()` returns `not_configured` / honest status when a secret is unset; never calls a provider SDK without a key.
- `/api/providers/infer` delegates Gemini inference to the Python brain (`brain.infer_bounded`), never via a TS-side `@google/genai` SDK call (single-brain rule, commit 5113c91).
- `/api/providers/:id/test` executes read-only connectivity checks only when the corresponding secret is set; otherwise returns `not_configured`.
- Ollama health check (`/api/runtime/capabilities`) is attempted only in `localOnly` mode, but `AYAT_OLLAMA_ENABLED=false` in `.env`; Ollama is **not** in any failover chain.

**Result:** TS gateway never invokes a paid provider without a configured secret. COST-01 satisfied for the TS path.

### Voice/TTS path

- Default TTS: `piper_local` (free, local ONNX models provisioned: `hi_IN-priyamvada`, `ur_PK-aegis_female`, `en_US-lessac`).
- `edge_tts` free neural fallback coded.
- Sarvam cloud STT/TTS only when `SARVAM_API_KEY` set (currently unset).
- Groq cloud Whisper only when `GROQ_API_KEY` set (currently unset).

**Result:** No paid speech invocation without opt-in. COST-01 satisfied.

## COST-01 verdict

| Criterion | Status | Evidence |
|-----------|--------|----------|
| No paid provider invoked without explicit opt-in | ✅ Met | Zero provider keys configured; all provider paths return `not_configured`/`blocked_by_external_credentials` when unset |
| Ollama disabled / not in failover | ✅ Met | `AYAT_OLLAMA_ENABLED=false`; Ollama skipped in `generate()`; not in `configured_providers()` |
| No secrets in source/browser/logs | ✅ Met | Secrets read from server-side `process.env` only; `redact_secrets()` applied in all error paths; `data/config/secrets.json` audited (sealed HMAC key via DPAPI only) |
| Free local defaults used | ✅ Met | `piper_local` TTS, Silero VAD, whisper base (local), Hinglish/Urdu guard |

## Remaining open items (owner decision)

1. **When the owner configures any paid key** (e.g. `GEMINI_API_KEY`), the provider becomes immediately eligible for the default failover chain. There is no per-provider "paid opt-in" gate beyond env presence. If the owner wants an explicit paid-opt-in confirmation before any paid provider is used, add a `PAID_PROVIDERS_ENABLED` flag + UI toggle in Provider Hub.
2. **Cost visibility:** No per-provider cost/quota display exists yet. Provider Hub shows `configuredInEnv` boolean only — no spend reporting.
3. **`AIMLAPI_API_KEY`** is a paid overlapping aggregator — if configured, it joins the failover chain with no cost warning.

## Files referenced

- `ayat_runtime/ayat/brain/llm_router.py` — `configured_providers()`, `select_failover_chain()`, `generate()`
- `server.ts` — `buildRuntimeProviders()`, `runLiveProviderProbe()`, `/api/runtime/capabilities`, `/api/providers/:id/test`
- `.env` / `.env.example` — current configuration
- `data/config/secrets.json` — audited (sealed HMAC key only)

## Acceptance mapping

- COST-01: ✅ **Met** — no paid provider invoked without explicit opt-in (all provider keys unset; unset providers never attempted)
