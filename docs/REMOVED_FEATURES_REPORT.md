# AYAT Studio — Removed, Simplified, or Disconnected Features Report

## 1. Git Forensics Scope Note

The workspace provided for this restoration does **not** contain a `.git` folder (`fatal: not a git repository`). Therefore, no historical commit hashes are inferred or invented. Findings below reflect direct comparison between the authoritative 92-phase AYAT Master Specification (`/public/assets/aistudio/AYAT_Ultimate_Agent_Executable_Master_Specification_c8384756.md`) and the pre-restoration codebase state.

## 2. Features Previously Missing, Stubbed, or Disconnected (Now Restored)

1. **Three.js 3D Interactive Neural Core (`VxeCore3D`)**:
   - *Previous State:* Only a 2D SVG orb existed.
   - *Restored:* Implemented an 8-part composite Three.js WebGL core (`/src/components/VxeCore3D.tsx`) with `RoomEnvironment`, audio-reactive pulsing, pointer orbit drag, software-GL frame pacing, reduced-motion fallback, and a live `3D WebGL / 2D HUD` toggle.
2. **Visual Agent & Workflow Node Graph (`@xyflow/react`)**:
   - *Previous State:* `TaskCenterScreen` displayed static cards only.
   - *Restored:* Mounted a live `@xyflow/react` workflow topology reflecting real SQLite task states (`running`, `paused`, `cancelled`, `queued`) wired between `Owner Intent -> AYAT Unified Brain -> SQLite FTS5 Memory -> Tasks -> Permission Gate + Audit SQLite`.
3. **Python SQLite Persistence Bridge**:
   - *Previous State:* Express `/server.ts` did not invoke `/ayat_runtime/` SQLite storage; memory, tasks, schedules, MCP, approvals, and backups were UI-only or sample fixtures.
   - *Restored:* Built `/ayat_runtime/bridge_cli.py` and wired `/server.ts` directly into SQLite WAL Schema v2 with Unicode61 FTS5 search, secret blocking, and SHA-256 restore drills.
4. **Live SSE Token Streaming (`/api/chat/stream`)**:
   - *Previous State:* Non-streaming `/api/chat` only.
   - *Restored:* Real SSE streaming connected to Gemini 2.5 Flash + automatic FTS5 memory recall + SQLite transcript persistence.
5. **Four Dedicated Operational Screens**:
   - *Previous State:* Only 22 screens in navigation.
   - *Restored:* Added `Browser Automation`, `Schedules & Alerts`, `Multi-Display`, and `Audit & Event Logs` (`/src/screens/NewFeatureScreens.tsx`), bringing total live-navigable screens to **26**.
6. **Live Host Telemetry (`/api/system/metrics`)**:
   - *Previous State:* Static hardware snapshot only in preview mode.
   - *Restored:* Live Node OS CPU/RAM/uptime telemetry displayed in Command Center and Hardware & System.

## 3. Unrelated Legacy Artifacts Confirmed Absent

- Zero references to any mock-interview coach, generic SaaS boilerplate, or fabricated hardware metrics remain in the codebase.
