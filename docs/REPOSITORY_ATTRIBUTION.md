# AYAT Desktop Command Environment — Repository Attribution & License Register

AYAT remains one unified application with a single authoritative Python backend (`ayat_runtime/`) and Express gateway (`server.ts`). External repositories are used strictly as UI/architectural references or MIT-licensed React libraries without introducing duplicate AI brains, RAG databases, or cloud dependencies.

| Section | Reference / Package | License | Integration Boundary |
|---|---|---|---|
| 01. Main Desktop HUD | `pattanayakpratik/Cypher-AI` | MIT | Visual HUD layout reference only; implemented in AYAT React/TS (`HUDStage`, `HUDNav`, `HUDTelemetry`) |
| 02. 3D AI Core | `desertcache/samantha-ui` + `three` | MIT | Audio-reactive Three.js core (`VxeCore3D.tsx`, `VxeOrb.tsx`) driven by real AYAT state & audio amplitude |
| 03. Voice Command Center | `livekit-examples/agent-starter-react` | MIT | UI patterns only; connected to AYAT local Silero VAD / Whisper / Piper / Edge-TTS (no LiveKit Cloud) |
| 04. AI Agents & Observability | `langfuse/langfuse` | MIT (non-EE) | Trace/span UI (`AgentsObservabilityScreen.tsx`, `/api/agents`, `/api/agents/events`); no Langfuse DB |
| 05. Live Computer Workspace | `OpenHands/OpenHands` | MIT | Workspace UI patterns (`WorkspaceScreens.tsx`, `AyatTerminal.tsx`, `MonacoCodePanel.tsx`); no OpenHands runtime |
| 06. System Monitoring | `nicolargo/glances` | LGPL-3.0 | Telemetry data model reference only; uses local Node/Windows OS metrics (`/api/system/metrics`) |
| 07. Memory Center | `mandoof1/amnis` | MIT | Memory UI patterns (`TrustAndDataScreens.tsx`, `/api/memory/*`, `/api/memory/stats`); SQLite FTS5 authoritative |
| 08. AI Brain & Models | `BerriAI/litellm` | MIT (non-EE) | Model/provider UI patterns (`ProviderHubScreen.tsx`, `/api/models`); Python orchestrator authoritative |
| 09. Tools, MCP & Skills | `modelcontextprotocol/inspector` | Apache-2.0 / MIT | Inspection UI patterns (`NewFeatureScreens.tsx`, `/api/tools`, `/api/mcp/*`); AYAT vault authoritative |
| 10. Automation & Workflows | `xyflow/xyflow` (`@xyflow/react`) | MIT | Visual workflow canvas (`AutomationWorkflowScreen.tsx`, `/api/workflows`); executed by AYAT Python worker |
| 11. Research & Learning | `ai-khoj/khoj` | AGPL-3.0 | Workspace layout reference only; zero AGPL source copied (`NewFeatureScreens.tsx`, `/api/research/*`) |
| 12. Security & Permissions | `Infisical/infisical` | MIT (non-EE) | Audit & permissions UI patterns (`TrustAndDataScreens.tsx`, `/api/approvals`, `/api/audit`); AYAT vault authoritative |
| 13. Notifications | `emilkowalski/sonner` pattern | MIT | Lightweight non-blocking `ToastCenter.tsx` + persistent `/api/notifications` |
| 14. Design System & Desktop | `shadcn-ui/ui` + `src-tauri` | MIT / Apache-2.0 | Accessible primitives (`Primitives.tsx`) & Tauri v2 Windows desktop shell |
