# Implementation Plan: 001 — AYAT Complete Merge & Windows Control Console

1. **Branching & Source Pinning**: Branch `feat/ayat-complete-merge` from `origin/main` (`6967cb0`), merge `feat/ayat-blueprint-ui-avatar` (`778672d`), and pin all source commits/licenses in `docs/MERGE_SOURCE_MAP.md`.
2. **Foundation Fixes**:
   - Restore Hinglish & Urdu only spoken contract in Python (`config.py`, `language_policy.py`) and TypeScript (`ayat.ts`, `ayatClient.ts`, `CommandCenterScreen.tsx`, `VoiceLabScreen.tsx`).
   - Fix connection handshake, mode routing isolation, health-polling mode preservation, and premature SSE stream interruption in `ayatClient.ts` + `App.tsx`.
3. **Console & Backend Completion**:
   - Wire `/api/agents`, `/api/agents/events`, `/api/memory/stats`, `/api/models`, `/api/workflows`, `/api/workflows/:id/run`, `/api/notifications` to real `ayat_runtime` ops (`memories.list`, `health`, `control_plane.status`, `tasks.create`, `audit.list`).
   - Expose global Emergency Stop (voice interrupt + control-plane emergency stop) in `HUDNav.tsx`.
4. **Verification**:
   - Automated: `tsc --noEmit`, `npm run test:unit`, `npm run build`, Python `unittest` suite.
   - Live Windows App: Verify `AYAT.exe` startup on `https://127.0.0.1:3100` and live API endpoints (memory, backup, task, tools, pairing, emergency stop, Hinglish TTS).
   - Hardware Checks: Label physical mic/speaker/barge-in room tests separately for owner execution on target PC.
