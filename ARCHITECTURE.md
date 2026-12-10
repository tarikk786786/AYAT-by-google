# AYAT Studio — Architecture

## Three-Layer System Design

1. **Layer 1 — Authoritative AYAT Python Runtime (`github.com/tarikk786786/ayat`)**
   - Owns AI orchestration, personal memory (SQLite), Silero VAD (`0.5 / 250ms / 700ms / 30s`), Piper Urdu / Edge TTS / VEXYL, faster-whisper, openWakeWord, MCP stdio tools, desktop automation, and OS keyring credentials.
2. **Layer 2 — AYAT Integration Gateway (`server.ts`)**
   - Express + Vite server running on port `3000`.
   - Exposes typed REST health/probe routes, Server-Sent Events (`/api/gateway/events`) using canonical event envelopes, config schema validation, and server-side live connectivity tests for the Unified Provider Registry.
   - Enforces rate limiting, security headers, SSRF protection on runtime probes, and secret redaction.
3. **Layer 3 — AYAT Studio Frontend (`src/`)**
   - Dark-first obsidian/graphite React 19 + TypeScript + Tailwind v4 SPA.
   - Single unified HTML5 Canvas visual core (`src/components/VxeOrb.tsx`) subscribing to canonical `VoiceState`, with reduced-motion and hidden-tab pause.
   - 21 dedicated control screens + Complete 92-Phase Requirements Tracker + `Ctrl+K` Command Palette + Global Consequential Approval Modal.

## Unified Multi-Provider Selection Architecture

| Provider | Role | Selection | Pricing Tier | Env Variable |
|---|---|---|---|---|
| Silero VAD / faster-whisper / Piper Urdu / openWakeWord | Local voice foundation | Selected (Primary Local) | Local Free | None (Local Host) |
| Google Gemini (`@google/genai`) | Primary multimodal LLM, search grounding, embeddings | Selected | Free Tier / Paid | `GEMINI_API_KEY` |
| Groq | Ultra-low-latency LLM + Whisper STT burst fallback | Selected | Free Tier | `GROQ_API_KEY` |
| OpenRouter | Multi-model failover gateway (`openai/gpt-4o-mini`) | Selected | Limited Free / Paid | `OPENROUTER_API_KEY` |
| DeepSeek | Deep reasoning & code synthesis specialist | Selected | Paid | `DEEPSEEK_API_KEY` |
| NVIDIA NIM | Open-weight LLM, vision, dense embeddings | Selected | Limited Free | `NVIDIA_API_KEY` |
| Hugging Face | Open-weight model discovery & inference fallback | Selected | Free Tier | `HUGGINGFACE_TOKEN` |
| Sarvam AI | Specialized Hinglish STT/TTS | Optional | Limited Free | `SARVAM_API_KEY` |
| GitHub REST API | Repo inspection, releases, daily research scouting | Selected | Free Tier | `GITHUB_TOKEN` |
| AI/ML API | Overlapping LLM aggregator | Deferred (Standby) | Paid | `AIMLAPI_API_KEY` |
| Vercel API | CI/Deployment status only (not runtime AI) | Deferred (Ops Only) | Free Tier | `VERCEL_TOKEN` |
