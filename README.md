# AYAT Studio — Unified Personal AI Control Console

AYAT Studio is the dark-first, responsive React + TypeScript control console and Integration Gateway for the authoritative **AYAT** Python personal AI companion and operating environment.

## Key Architectural Guarantees

- **Single Authority**: AYAT's Python runtime remains the sole brain, memory store, voice pipeline, and desktop execution host. Studio never replaces AYAT with a second chatbot or browser database.
- **Three Honest Connection Modes**:
  - **Mode A (Local AYAT)**: Authenticated loopback connection (`http://127.0.0.1:8000`) when running on your local machine.
  - **Mode B (Paired Remote Access)**: Outbound HTTPS/WSS relay with short-lived tokens and instant device revocation.
  - **Mode C (Preview / Disconnected)**: Default inside cloud preview containers, displaying an explicit `DISCONNECTED` host state while serving real live SQLite and configured cloud API integrations.
- **Spoken-Language Contract**: Strictly **Hinglish** and **Urdu** (script + Roman Urdu).
- **Unified Multi-Provider Capability Router**: Integrates local-first open-source voice engines alongside server-side official API adapters (Gemini, Groq, OpenRouter, DeepSeek, NVIDIA NIM, Hugging Face, optional Sarvam AI, GitHub) while deferring redundant aggregators.

## Quick Start

```bash
npm install
npm run dev
```

Configure cloud provider credentials exclusively via server environment variables (see `.env.example` or AI Studio Secrets) — never paste raw API keys into source files or browser storage.

## Verification

```bash
npx --yes tsx --test src/lib/ayatEngine.test.ts
npm run build
npm run lint
```
