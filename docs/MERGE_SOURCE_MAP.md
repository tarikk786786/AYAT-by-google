# AYAT — Complete Merge Source Map, Licensing & Verification Register

Integration branch: `feat/ayat-complete-merge` (branched from canonical `origin/main` @ `6967cb0`, merging `feat/ayat-blueprint-ui-avatar` @ `778672d`).

## 1. Confirmed Sources

| Source | Lineage / Pinned Ref | License | Classification & Target AYAT Module | Runtime Deps | Verification |
|---|---|---|---|---|---|
| `tarikk786786/AYAT-by-google` | `origin/main` @ `6967cb0` + `feat/ayat-blueprint-ui-avatar` @ `778672d` | MIT / Project | Canonical single-brain runtime (`server.ts`, `ayat_runtime/`, `src/`, `AYAT.exe`) | Node 24, Python 3.12, SQLite | `tsc --noEmit`, `npm run test:unit`, `npm run build`, `unittest` |
| `FatihMakes/Mark-LVIII` | Frozen `feat/mark-lviii-blueprint-merge-2026-12-13` @ `ebe6c4c` (not merged); local `Mark-LVIII/` | **CC BY-NC 4.0** (reference-only) | Clean-room behavioral inspiration only; optional bridge in local `Mark-LVIII/` (`core/ayat_backend.py`) | PyQt6, `google-genai` (external) | `Mark-LVIII` `unittest` (24 tests) |
| `Desktop/AYAT-JARVIS` | Local standalone snapshot (not a git repo, `:8765`) | Project alias (`ONE_PROJECT.md`) | Already superseded/consolidated into `ayat_runtime/` + `server.ts` | Python, FastAPI/SQLite | `ONE_PROJECT.md` traceability |
| `jaredrhod/fullstack-agent` | Local clone (`../fullstack-agent/`, `ai-visualizer`, `backtalk`, `ai-memory-vault`, `barehands`) | **AGPL-3.0-or-later** | Optional companion stack; clean-room `.voice_state` signal-bus writer in `ayat_runtime/ayat/voice/signal_bus.py` | Python stdlib (`signal_bus.py`) | `TrueBargeInController` transition test |
| `MrYungCEO/infinibot-os` | Upstream GitHub (`MrYungCEO/infinibot-os`) | **FSL-1.1-ALv2** (source-available) | Reference-only; 4-column Task Kanban Board independently implemented in `src/screens/WorkspaceScreens.tsx` | React / TypeScript | `tsc --noEmit`, `npm run build` |
| 14 Dashboard UI References | `Cypher-AI`, `samantha-ui`, `agent-starter-react`, `langfuse`, `OpenHands`, `glances`, `amnis`, `litellm`, `inspector`, `xyflow`, `khoj`, `infisical`, `sonner`, `shadcn/ui` | MIT / Apache-2.0 / LGPL-3.0 / AGPL-3.0 (see `REPOSITORY_ATTRIBUTION.md`) | Frontend patterns + MIT packages (`three`, `@xyflow/react`, `recharts`, `lucide-react`) | Vite + React 19 | `npm run build`, `AgentsObservabilityScreen`, `AutomationWorkflowScreen` |

## 2. Spoken-Language Contract (Restored)
- Spoken input/output is restricted to **Hinglish** and **Urdu** (`ALLOWED_SPOKEN_LANGUAGES = ("hinglish", "urdu")`, `SpokenLanguage = 'hinglish' | 'urdu'`).
- Existing conversation history records in older languages remain readable without error.
- Local voice models: Faster-Whisper + Silero VAD + Piper (`hi_IN-priyamvada-medium.onnx` for Hinglish, `ur_PK-aegis_female-medium.onnx` for Urdu).
