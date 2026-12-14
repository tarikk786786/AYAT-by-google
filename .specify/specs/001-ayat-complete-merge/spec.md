# Specification: 001 — AYAT Complete Merge & Windows Control Console

## Sources & License Register
See `docs/MERGE_SOURCE_MAP.md` and `docs/REPOSITORY_ATTRIBUTION.md`:
- `tarikk786786/AYAT-by-google` (`origin/main` @ `6967cb0`, `feat/ayat-blueprint-ui-avatar` @ `778672d`)
- `FatihMakes/Mark-LVIII` (CC BY-NC 4.0 — reference-only, clean-room behavioral port; frozen `ebe6c4c` not merged)
- `Desktop/AYAT-JARVIS` (project alias per `docs/ONE_PROJECT.md`)
- `jaredrhod/fullstack-agent` (AGPL-3.0-or-later — optional companion stack; `.voice_state` signal-bus clean-room)
- `MrYungCEO/infinibot-os` (FSL-1.1-ALv2 — reference-only; 4-column Task Kanban Board independently implemented)

## Functional Requirements
1. **Connection & Routing Integrity**:
   - `probeAyatRuntime` establishes reachability first and marks `connected` only after authenticated `/api/runtime/capabilities` handshake.
   - `assertActionAllowedForMode` blocks `preview` and unconfigured `paired_remote` actions from hitting the wrong runtime.
   - Health polling preserves user's `connectionMode` selection and updates reachability independently.
   - `streamChatMessage` detects premature stream close (`onInterrupted`), preserving partial text separately from `onCancelled`.
2. **Hinglish & Urdu Voice Contract**:
   - `ALLOWED_SPOKEN_LANGUAGES = ("hinglish", "urdu")` enforced across `config.py`, `language_policy.py`, `ayat.ts`, `ayatClient.ts`, `CommandCenterScreen.tsx`, and `VoiceLabScreen.tsx`.
3. **Complete 13-Section Windows Console**:
   - Command Center, Voice & Audio, Brain/Models/Providers, Tasks/Agents/Workflows (7 agents + XYFlow + 4-column Kanban), Workspace/Terminal, Tools/MCP/Skills, Memory, Research & Factory, Security/Approvals/Emergency Stop, Paired Devices, System/Backups, Settings, and 92-Phase Verification.
4. **Global Emergency Stop**:
   - Visible in `HUDNav` across all screens, calling `POST /api/voice/interrupt` + `POST /api/control-plane/emergency-stop` and surfacing real cancellation status.
