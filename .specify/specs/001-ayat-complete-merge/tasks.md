# Tasks & Test Matrix: 001 — AYAT Complete Merge

## Implementation Tasks
- [x] T001 Initialize GitHub Spec Kit (`.specify/`) and author constitution, spec, plan, tasks.
- [x] T002 Branch `feat/ayat-complete-merge` from `origin/main` (`6967cb0`) and merge `feat/ayat-blueprint-ui-avatar`.
- [x] T003 Pin all sources and licenses in `docs/MERGE_SOURCE_MAP.md` and `docs/REPOSITORY_ATTRIBUTION.md`.
- [x] T004 Restore Hinglish & Urdu only spoken-language scope (`config.py`, `language_policy.py`, `ayat.ts`, `ayatClient.ts`, `CommandCenterScreen.tsx`, `VoiceLabScreen.tsx`).
- [x] T005 Fix connection handshake, mode routing guard, health-polling preservation, and premature stream interruption (`ayatClient.ts`, `App.tsx`).
- [x] T006 Align `server.ts` bridge ops (`memories.list`, `health`, `control_plane.status`, `tasks.create`, `audit.list`) and 4-column Task Kanban Board (`WorkspaceScreens.tsx`).
- [ ] T007 Add global Emergency Stop + Voice Interrupt control in `HUDNav.tsx`.

## Test Tasks (Environment, Inputs, Pass Criteria, Failure Case, Evidence)
- [x] T101 **TypeScript & Build**: `npx tsc --noEmit && npm run build` | Pass: exit 0, `dist/` produced | Fail: any TS or bundle error.
- [x] T102 **Spoken Language Contract (TS + Python)**: `validateSpokenLanguage` / `validate_spoken_language` with `hinglish`, `urdu`, `hindi`, `english` | Pass: `hinglish`/`urdu` true, `hindi`/`english` `unsupported_language` | Evidence: `npm run test:unit` (19/19), `test_ayat_runtime`, `test_speech_io`.
- [x] T103 **Connection & Stream Interruption**: `assertActionAllowedForMode` & `streamChatMessage` premature EOF vs `AbortController` | Pass: `preview` blocked, `onInterrupted` preserves partial text, `onCancelled` fires on abort | Evidence: `ayatEngine.test.ts` (19/19).
- [ ] T104 **Live End-to-End API & EXE Verification**: Launch `AYAT.exe` (`https://127.0.0.1:3100`), exercise `/api/memory/store` + search + stats, `/api/backups/create` + verify, `/api/tasks`, `/api/tools`, `/api/devices/pairing/challenge`, `/api/control-plane/emergency-stop` + resume, `/api/voice/synthesize` | Pass: all return `ok: true` with real SQLite/runtime state.
- [ ] T105 **Physical Hardware Acceptance (Owner Windows PC)**: Physical mic capture, Hinglish & Urdu speaker playback, audible barge-in, wake word | Status: Pending owner room test (`hardwarePlaybackVerified: false` in automated suite).
