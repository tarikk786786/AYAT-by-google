# AYAT Studio — Frontend Architecture & Component Integration Report

## 1. Existing Repository Inspection Summary

A full audit of the existing AYAT repository confirms a multi-tier runtime architecture that must remain intact during frontend reconstruction:

- **Express API Gateway (`server.ts`)**: Exposes 60+ live REST endpoints, Server-Sent Events (`/api/gateway/events`, `/api/chat/stream`), and a WebSocket event bus (`/api/gateway/ws`) backed by environment-aware configuration (`src/server/authSecurity.ts`, `src/server/pythonRuntime.ts`).
- **Persistent Python Runtime (`ayat_runtime/daemon.py`)**: Supervised JSON-RPC stdio daemon hosting `AyatRuntimeContainer`, SQLite schema v3 with FTS5 (`companion_state`, `tool_executions`, `owner_auth`, `memories`, `tasks`, `schedules`, `messages`, `backups`, `audit_events`), centralized 18-step AI Brain (`orchestrator.py` + `llm_router.py`), real MCP JSON-RPC 2.0 client (`mcp_client.py`), persistent background worker (`task_worker.py`), and `TrueBargeInController` (`voice/pipeline.py`).
- **Current Frontend Gaps**:
  - The existing frontend (`src/App.tsx` and 10 monolithic screen files) mixes real SQLite/Python endpoints with legacy `SAMPLE_*` fixture fallbacks and lacks modular design-system primitives (`src/components/ui/*`).
  - Several live backend routes implemented in `server.ts` are unwired or under-surfaced in the UI: `GET /api/health`, `GET /api/health/ready`, `GET /api/worker/status`, `GET /api/tools/history`, `POST /api/mcp/servers/:id/probe`, `GET /api/voice/status`, `GET /api/computer/diagnostics`, `POST /api/computer/resume`, `GET/POST /api/auth/*`, and `POST /api/providers/:id/select`.
  - Dedicated interactive workspaces (real `xterm.js` runtime terminal, `monaco-editor` workspace/payload inspector, `recharts` live telemetry visualizations, `react-ai-voice-visualizer`-style Web Audio canvas waveform, and `assistant-ui`/`CopilotKit`-grade multi-session streaming thread + side copilot rail) are missing or incomplete.

---

## 2. Source-to-Architecture Component Mapping

| Primary Implementation Source / UX Reference | Architectural Role in AYAT Frontend | Target Module(s) |
| --- | --- | --- |
| **shadcn/ui (`shadcn-ui/ui`)** | Accessible headless primitives, consistent Tailwind v4 design tokens (`cn` helper, focus rings, hairline borders, crisp tabular numerals) | `src/lib/utils.ts`, `src/components/ui/Primitives.tsx` |
| **Kiranism Dashboard Starter** | Responsive 2-zone shell: collapsible 240px/64px desktop sidebar + mobile slide-over drawer, streamlined top bar, `Ctrl/Cmd+K` command palette, structured metric strips | `src/components/Sidebar.tsx`, `src/components/TopBar.tsx`, `src/components/CommandPalette.tsx` |
| **assistant-ui (`assistant-ui/assistant-ui`)** | Multi-session thread switcher, streaming markdown/BiDi message bubbles, inline tool execution & memory citation disclosures, copy/regenerate/speak actions, intelligent composer | `src/screens/ConversationScreen.tsx`, `src/components/BidiText.tsx` |
| **CopilotKit (`CopilotKit/CopilotKit`)** | Contextual right-hand/slide-over AYAT Live Copilot & Action Inspector drawer synced with active tasks, approvals, and live brain status across any workspace | `src/components/CopilotDrawer.tsx` |
| **Motion (`motiondivision/motion`)** | Reduced-motion-safe compositor-only (`transform`, `opacity`) screen transitions, drawer reveals, and subtle interactive micro-feedback | `src/App.tsx`, `src/components/ui/Primitives.tsx`, `src/components/CopilotDrawer.tsx` |
| **react-ai-voice-visualizer + LiveKit Agent Starter** | Live Web Audio `AnalyserNode` bar/waveform visualizer + Agent Control Dock (Mic mute/toggle, live barge-in/interrupt, device selectors, live voice-state track + 3D `VxeCore3D`) | `src/components/VoiceVisualizer.tsx`, `src/components/AgentVoiceDock.tsx`, `src/screens/VoiceLabScreen.tsx` |
| **Recharts (`recharts/recharts`)** | Live data visualizations strictly fed by real backend telemetry: live host CPU/RAM/event activity, provider latency & token metrics, and 92-phase specification distribution | `src/components/TelemetryCharts.tsx`, `src/screens/CommandCenterScreen.tsx`, `src/screens/ProviderHubScreen.tsx` |
| **React Flow (`xyflow/xyflow`)** | Live interactive topology mapping Owner Intent -> Python AI Brain -> FTS5 Memory -> Active SQLite Tasks -> Persistent Worker -> MCP Servers & Guardrails | `src/components/WorkflowGraph.tsx`, `src/screens/WorkspaceScreens.tsx` |
| **Monaco Editor (`microsoft/monaco-editor`)** | Live JSON/code/script inspector & argument editor for runtime tool invocations, MCP probing, runtime config viewing, and project file/code inspection (bundled locally, zero CDN dependency) | `src/components/MonacoCodePanel.tsx`, `src/screens/WorkspaceScreens.tsx`, `src/screens/OperationsScreens.tsx` |
| **xterm.js (`xtermjs/xterm.js`)** | Real interactive AYAT Runtime Terminal executing verified backend commands (`health`, `ready`, `worker`, `tools`, `run <tool>`, `memory <q>`, `tasks`, `mcp`, `audit`, `computer`, `providers`) and tailing live WS/SSE events | `src/components/AyatTerminal.tsx`, `src/screens/WorkspaceScreens.tsx` |
| **Open WebUI / LibreChat / LobeHub** | Clean dark-first obsidian/graphite surface hierarchy (`#090B10` / `#0E1117` / `#141923`), zero mock data or decorative telemetry noise, multilingual BiDi RTL (`Noto Naskh Arabic` / `Noto Nastaliq Urdu`), and LobeHub-style Agent/Skill/MCP cards | `src/index.css`, all screen modules |

---

## 3. Complete Backend API & Real-Time Wiring Plan

Every screen connects directly to real `server.ts` endpoints via typed helpers in `src/lib/ayatClient.ts` with automatic Bearer session injection (`ayat_owner_token` in memory/`sessionStorage`) when owner authentication is enabled:

1. **System Health, Worker & Daemon Diagnostics**:
   - `GET /api/health`, `GET /api/health/live`, `GET /api/health/ready`, `GET /api/runtime/status`, `GET /api/runtime/capabilities`, `GET /api/system/metrics`, `GET /api/worker/status`.
2. **Owner Authentication & Safety Gates**:
   - `GET /api/auth/status`, `POST /api/auth/claim`, `POST /api/auth/login`, `POST /api/auth/logout`.
   - `GET /api/computer/diagnostics`, `POST /api/computer/emergency-stop`, `POST /api/computer/resume`.
   - `GET /api/approvals`, `POST /api/approvals/:id/decide`.
3. **Conversation, Memory & Companion**:
   - `GET /api/conversation/history?sessionId=...`, `POST /api/chat/stream`, `POST /api/chat`, `POST /api/conversation/clear`.
   - `GET /api/memory`, `POST /api/memory/store`, `PATCH /api/memory/:id`, `DELETE /api/memory/:id`, `GET /api/memory/export`.
   - `GET /api/companion`, `PATCH /api/companion`.
4. **Providers, Speech & Voice Pipeline**:
   - `GET /api/providers`, `POST /api/providers/:id/test`, `POST /api/providers/verify-all`, `POST /api/providers/:id/reset-circuit`, `POST /api/providers/:id/select`, `POST /api/providers/infer`.
   - `GET /api/voice/status`, `POST /api/voice/interrupt`, `POST /api/voice/synthesize`, `GET /api/speech/adapters`, `POST /api/speech/tts`.
5. **Tools, MCP, Tasks, Schedules, Backups & External Ops**:
   - `GET /api/tools`, `POST /api/tools/:id/execute`, `GET /api/tools/history`.
   - `GET /api/mcp/servers`, `POST /api/mcp/servers/connect`, `POST /api/mcp/servers/disconnect`, `POST /api/mcp/servers/:id/probe`.
   - `GET /api/tasks`, `POST /api/tasks`, `POST /api/tasks/:id/pause|resume|cancel`.
   - `GET /api/schedules`, `POST /api/schedules`, `POST /api/schedules/:id/toggle`, `DELETE /api/schedules/:id`.
   - `GET /api/backups`, `POST /api/backups/create`, `POST /api/backups/:id/verify`.
   - `GET /api/integrations`, `GET /api/integrations/github/summary`, `GET /api/integrations/vercel/summary`.
6. **Live Event Infrastructure**:
   - Primary WebSocket (`/api/gateway/ws`) with exponential backoff reconnection (`1s` -> `10s`) and automatic SSE (`/api/gateway/events`) + SQLite audit (`/api/audit`) synchronization.

---

## 4. Strict Anti-Mock & Truthfulness Rules

- Remove `SAMPLE_*` default mixing from production screens; show explicit real backend empty states, unconfigured credential states, or Mode A Windows-host boundaries instead of fabricated rows, fake logs, or dummy metrics.
- Preserve all 26 navigation screens (`ScreenId`) plus unified workspace tabs (`Terminal`, `Code & Config`, `Browser`, `Desktop`) so zero existing capability is lost.
- Keep `vite` + `tsx server.ts` build pipeline intact, ensure Vite handles `monaco-editor` workers locally without external CDN reliance, and verify desktop (`1440×900`), tablet (`768×1024`), and mobile (`390×844`) viewports in headless Chromium.
