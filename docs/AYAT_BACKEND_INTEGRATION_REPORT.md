# AYAT Studio — Backend & Real-Time Integration Report

**Server Entrypoint:** `/server.ts` (Express + `http.createServer` + `ws.WebSocketServer` + Vite middleware in dev / static `dist/` in prod)  
**Pure Provider Engine:** `/src/lib/providerEngine.ts`  
**Typed Client Bridge:** `/src/lib/ayatClient.ts`

---

## 1. Real-Time Transport Architecture (WebSocket + SSE)

- **Dedicated WebSocket Endpoint (`ws://host/api/gateway/ws`):**
  - Emits canonical `CanonicalEventEnvelope` JSON frames (`schemaVersion: "1.0"`).
  - Handles client `ping` → `ws.pong`, `voice.state_change` → `voice.state_acknowledged`, and 30-second `ws.heartbeat`.
  - Frontend (`src/App.tsx`) connects automatically with exponential backoff reconnection (`1s → 2s → 4s → 8s`, capped at `10s`) and clean teardown on unmount.
- **SSE Companion Stream (`GET /api/gateway/events`):**
  - Remains active as a zero-error fallback if a reverse proxy drops WebSockets.
- **Vite HMR Isolation:**
  - `vite.config.ts` and `server.ts` explicitly set `hmr: false`, eliminating stale `[vite] failed to connect to websocket` console errors in Cloud Run previews.

---

## 2. Unified Server-Side Provider Registry & Routing

All 14 providers (4 local-first AYAT runtime engines + 10 cloud APIs including **Gemini**, **OpenRouter**, **Groq**, **DeepSeek**, **NVIDIA NIM**, **AI/ML API**, **Hugging Face**, **Sarvam AI**, **GitHub**, and **Vercel**) are active and wired to real server-side adapters.

### Verified Endpoints

| Method & Route | Purpose | Observed Verification |
|---|---|---|
| `GET /api/config/runtime` | Hydrates 8 dynamic identity/default settings, validated base URLs, and 24-variable matrix | `200 OK` — 24 variables, `ASSISTANT_NAME=AYAT`, `OWNER_NAME=Tarik`, zero secrets leaked |
| `GET /api/gateway/health` | Reports gateway health, cloud vs local environment, configured provider count | `200 OK` — Honest `cloud_preview` & `localAyatReachable: false` |
| `POST /api/gateway/probe` | SSRF-safe Mode A (`127.0.0.1`) / Mode B (`AYAT_PAIRED_RELAY_URL`) health check | Enforces loopback-only for Mode A and HTTPS allowlist for Mode B |
| `GET /api/providers` | Returns authoritative provider catalog merged with live `process.env` & circuit metrics | `200 OK` — 14 providers returned |
| `POST /api/providers/:id/test` | Real auth + model discovery probe per provider with timeouts, retries & redaction | Live `gemini` returned `healthy` (`5497ms`); unset providers returned `not_configured` |
| `POST /api/providers/verify-all` | Parallel verification of all 14 providers | `200 OK` — Gemini `healthy`, 4 local `local_runtime_only`, 9 unset `not_configured` |
| `POST /api/providers/:id/reset-circuit` | Resets open circuit breaker for a provider | Verified via unit tests + route wiring |
| `POST /api/providers/infer` | Bounded live inference across configured providers with automatic failover & token estimation | `200 OK` — Live `@google/genai` (`gemini-2.5-flash`, `2398ms`) returned Hinglish confirmation |
| `GET /api/speech/adapters` | Returns live readiness of faster-whisper, Groq Whisper, Sarvam Saarika, Piper/Edge TTS, Sarvam Bulbul | `200 OK` — `3 STT / 2 TTS` adapters reported accurately |
| `POST /api/speech/tts` | Real Sarvam AI Bulbul TTS adapter (strictly Hinglish/Urdu guarded) | Returns honest `503 not_configured` until `SARVAM_API_KEY` is added to Secrets |
| `GET /api/integrations/github/summary` | Real GitHub REST repo, branch, commit & open PR inspection (`DeveloperWorkforceScreen`) | Returns honest `configured: false` until `GITHUB_TOKEN` is added to Secrets |
| `GET /api/integrations/vercel/summary` | Strictly read-only Vercel projects & deployments inspection (`DeveloperWorkforceScreen`) | Returns honest `configured: false` until `VERCEL_TOKEN` is added to Secrets |
| `POST /api/gateway/validate-config` | Validates Silero VAD parameters and Hinglish/Urdu spoken language contract | Verified via unit & gateway tests |
| `POST /api/text/echo-utf8` | UTF-8 + ZWNJ (`\u200C`) + ZWJ (`\u200D`) preservation verification | `7/7` exact byte-for-byte round-trip PASS |

---

## 3. Reliability & Circuit Breaker Semantics

Implemented in `src/lib/providerEngine.ts` and verified in `src/lib/ayatEngine.test.ts`:
- **Circuit Breaker:** Opens after 3 consecutive failures (`cooldownMs = 60_000`), transitions to `half_open` after cooldown, closes on first success, and supports manual reset via UI/API.
- **Task-Specific Routing:** Supports all 7 task profiles (`fast_conversation`, `complex_reasoning`, `coding`, `research`, `structured_output`, `stt`, `tts`), manual provider override, `DEFAULT_LLM_PROVIDER` preservation, and automatic bypass of `open`-circuit providers.
