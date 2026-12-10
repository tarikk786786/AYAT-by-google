# AYAT Studio — Verification & Test Report

## Automated Verification Scope

1. **Unit Tests (`src/lib/ayatEngine.test.ts` via `node:test`)**:
   - Exact 92-phase integrity check (Phases 1..92, Phase 91 optional, Phase 92 build-time only).
   - Spoken-language contract enforcement (accepts Hinglish & Urdu only; rejects Hindi-only, Odia, English-only).
   - Voice state machine & True Barge-In transition validation (`speaking -> interrupting -> listening`, rejects invalid jumps).
   - Secret redaction across Gemini, OpenRouter, DeepSeek, Groq, NVIDIA, Hugging Face, GitHub, and Vercel token formats.
   - Canonical event envelope deduplication & chronological ordering.
   - Capability-based provider routing (prefers local-first/free-tier; excludes deferred overlapping aggregators).
   - Consequential action approval-gate enforcement and Silero VAD schema validation.
   - Web Audio RMS level calculation bounds.
2. **Build & Type Checking**: `npm run build` (`vite build`) and `npm run lint` (`tsc --noEmit`).
3. **Browser & Responsive Visual Verification**: Playwright desktop (`1440x900`) and mobile (`390x844`) inspection with zero console errors.

## Honest Verification Boundary

- Cloud preview verifies UI rendering, gateway routes, server-side provider health checks (when env secrets exist), and client/server unit contracts.
- Real Windows WASAPI acoustic barge-in, Piper ONNX local audio synthesis, Windows UIA desktop control, and local mpv IPC **cannot** be hardware-verified inside a Linux cloud container and remain explicitly marked pending local Windows execution.
