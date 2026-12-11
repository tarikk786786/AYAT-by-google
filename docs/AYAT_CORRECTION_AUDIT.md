# AYAT Studio — Correction Audit Report

**Project:** AYAT Studio — Unified Personal AI Control Console  
**Creator:** Tarik  
**Date:** 2026-12-10  

---

## 1. Identity Restoration Audit

A repository-wide case-insensitive scan verified that **zero** remnants of any mock-interview coach ("Cadence", interview prompts, candidate scoring rubrics, or unrelated sample messages) exist in `src/`, `server.ts`, `index.html`, or `metadata.json`.

- **Product Identity:** AYAT — Personal AI companion and operating environment.
- **Single-Authority Runtime Boundary:** AYAT Python remains the sole authoritative companion brain, memory store, and OS executor. AYAT Studio never fabricates AI chat replies when disconnected from Mode A local host.
- **Spoken Language Policy:** Strictly enforced as **Hinglish** and **Urdu (Script + Roman Urdu)** via `validateSpokenLanguage()`. Adding written Arabic typography support does not alter spoken language enforcement.

---

## 2. Root-Cause Fixes Completed

| Issue Identified | Root Cause | Applied Fix | Verification Result |
|---|---|---|---|
| Vite 8 native configLoader `__dirname` warning | `vite.config.ts` used CommonJS `__dirname` inside ESM TypeScript config | Replaced `__dirname` with native `import.meta.dirname` in `vite.config.ts` | Clean Vite build & startup with zero `__dirname` warnings |
| Browser `[vite] failed to connect to websocket` console error | Vite dev middleware attempted proxied HMR WebSocket inside AI Studio iframe | Disabled Vite HMR (`hmr: false`) in both `vite.config.ts` and `server.ts` and implemented a dedicated application WebSocket server at `/api/gateway/ws` using `ws` + SSE fallback `/api/gateway/events` | `0` console errors, `0` console warnings, live `WS LIVE` badge, verified `ws.connected` / `ws.pong` / `voice.state_acknowledged` frames |
| Missing Arabic & Urdu RTL script separation | Conversation & Command Center rendered Urdu/Arabic using generic LTR `Inter` without Nastaliq/Naskh fonts or `<bdi>` isolation | Loaded SIL OFL 1.1 Google Fonts `Noto Naskh Arabic` and `Noto Nastaliq Urdu`; built `src/lib/bidiScript.ts` + `src/components/BidiText.tsx`; added CSS logical properties (`border-e`, `text-start`, `ps-`, `pe-`) and LTR/RTL/Auto UI direction toggle | Computed fonts verified in Chromium: Arabic (`Noto Naskh Arabic`), Urdu (`Noto Nastaliq Urdu`, `line-height: 28.8px`), `31` `<bdi dir="ltr">` isolated spans |
| Deferred providers (`AIMLAPI`, `Sarvam`, `Vercel`) & incomplete 24-variable runtime config | Initial catalog deferred AIMLAPI/Sarvam/Vercel and lacked unified `/api/config/runtime`, `/api/providers/verify-all`, `/api/providers/infer`, `/api/speech/tts`, `/api/integrations/github/summary`, `/api/integrations/vercel/summary` | Activated all 14 providers in `sampleStudioData.ts`, implemented `src/lib/providerEngine.ts` (circuit breaker, SSRF-safe base URLs, 7 task profiles, 24-variable matrix) and full Express routes in `server.ts` | `14/14` unit tests passing; live Gemini auth & inference passing; honest `not_configured` reporting for unset keys |
| Contract mismatches found during live integration testing | Initial field-name mismatches on `/api/text/echo-utf8` (`text` vs `echoed`), `/api/speech/adapters` (`sttAdapters` vs `stt`), and WS `voice.state_change` payload wrapper | Aligned `ConversationScreen.tsx`, `VoiceLabScreen.tsx`, and `App.tsx` with authoritative `server.ts` schemas | Re-tested live: `7/7` UTF-8 echo pass, `3 STT / 2 TTS` adapters rendered, live WS voice state ack pass |
| Narrow mobile search placeholder clipping in `ConversationScreen` | Fixed `w-44` search input clipped trilingual placeholder at `390px` viewport | Changed to responsive `w-full sm:w-52` with concise `"Search / تلاش / بحث"` placeholder | Zero horizontal overflow (`overflowX: false`) on `390x844` |

---

## 3. Security Verification

- **No Secrets in Code or Repo:** Verified zero API key literals exist in `.env.example`, `src/`, `server.ts`, or `docs/`.
- **SSRF Protection:** `resolveSafeProviderBaseUrl()` strictly allows official HTTPS provider hosts; `/api/gateway/probe` blocks non-loopback Mode A URLs and blocks private/metadata IPs on Mode B.
- **Secret Redaction:** `redactSecrets()` strips `sk-`, `sk-or-v1-`, `gsk_`, `nvapi-`, `hf_`, `ghp_`, `github_pat_`, `vcp_`, `AIza`, `AQ.`, and `Bearer` tokens before logging or returning error strings.
