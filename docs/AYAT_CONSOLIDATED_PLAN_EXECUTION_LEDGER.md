# AYAT Consolidated Plan Execution Ledger

Source plan: `AYAT_Consolidated_Master_Plan_and_Prompt_Library_Complete_2026-12-12.pdf`  
Updated: 2026-12-12 (Asia/Kolkata)

Status key: `DISCOVERED` · `AUDITED` · `PLANNED` · `IMPLEMENTED` · `INTEGRATED` · `TESTED` · `VERIFIED` · `BLOCKED`

## Non-negotiables enforced

- One Python authority; Studio is control surface only
- 92 phases ≠ 92 frontend pages
- Spoken languages: Hinglish + Urdu only
- Free/OSS + local-first; no paid fallback
- No merge to `main` without owner approval
- No fake health / SAMPLE-as-live

## GitHub reconciliation (P0)

| Item | State | Evidence / action |
|---|---|---|
| `main` | `ff7fcdf` | Includes PR #20 factory proposal registry |
| PR #21 Factory Prompt 9 | MERGED earlier | Factory registry later extended on this branch with Studio UI and isolated artifact prep |
| PR #18 Portrait | OPEN · continued | This branch updates #18 |
| PR #19 Voice loop draft | OPEN DRAFT · PARTIAL vs main | SpeechIO already on main via #15/#16; #19 still has VoiceLab/pipeline deltas — keep draft, rebase carefully |
| PR #14 Ollama stream draft | OPEN DRAFT · **SUPERSEDED** | Empty diff vs `main` (NDJSON streaming already present) — recommend close |
| PR #1 sample-data cleanup | OPEN | Older; verify overlap with merged cleanup before acting |
| Windows voice hardware | BLOCKED | Requires physical mic/speaker/model assets on owner PC |

## Prompt library progress

| Prompt | Topic | Status |
|---|---|---|
| 1 | Master audit | AUDITED (this ledger + prior root audit) |
| 2 | 92-phase reconcile | AUDITED — phases remain backend capabilities |
| 3 | PR reconcile | IMPLEMENTED (this update) |
| 4 / 6 | Voice / barge-in | PARTIAL — local Faster-Whisper transcribed a WAV fixture; Piper not ready; microphone speech not recognized; hardware VERIFIED=false |
| 5 | Portrait + emotion | IMPLEMENTED on PR #18 branch (portrait default, VXE 2D, VXE 3D, compact) |
| 7 | Hindsight | EVALUATED — Cloud rejected; OSS stub only |
| 8 | Discovery registry | MERGED earlier (PR #10). Repo-level discovery workflows beyond the existing research engine were not added. |
| 9 | App/Capability Factory | INTEGRATED — merged main foundry screens/APIs with this branch's isolated artifact prep. Generated-code runner still disabled. Docker daemon unreachable. |
| 10–16 | Desktop / agents / ARTEX / SpecKit / security / perf / release | PARTIAL — existing PyInstaller/PySide6 packaging retained; Tauri not added |

## 2026-12-12 verification evidence

- Merge with `origin/main` kept companion navigation, local voice client functions, Windows-safe MCP command splitting, and main's factory foundry screens.
- Typecheck, 17 frontend unit tests, 53 Python tests, and production build passed on this Windows host after the merge and follow-up fixes.
- GitHub Actions frontend job passed on commit `950a5ad`. The Python job failed because the Ubuntu runner did not have NumPy, which local WAV decoding requires. CI now installs the already declared `numpy` dependency before the Python tests. The follow-up commit `989fe8b` passed both verification jobs.
- `/api/health` reported `mode_a_windows_local`, Python runtime healthy, schema 11.
- Companion Home showed Host connected, 2D portrait default, and the cooldown greeting text on desktop and mobile.
- Local Ollama `qwen2.5:3b` answered `/api/chat` and `/api/chat/stream`. A kept-open browser session streamed a Hinglish reply and returned to Ready.
- Hinglish replies that suggest Namaskar or use Devanagari are rejected and retried once. Live replies after that change stayed in Latin script.
- Application Factory showed live proposals, `exec=denied`, and sandbox `blocked_sandbox_daemon_unreachable`.
- Faster-Whisper is configured. Piper is not ready. Browser speech remains a labelled fallback.
- Microphone/speaker acceptance was not performed. `windowsHardwareVerified` stays false.
- Closing a chat stream cancelled the turn: the user message remained and no assistant reply was stored.
- `main` is two commits ahead of the local main checkout and was not merged into this branch's remote target. PR #18 remains the delivery branch.

## Definition of done reminder

A feature is done only when connected to the Python runtime, tested, limitations disclosed, and available in a reviewable PR. Build success alone is not completion. Hardware claims require Windows host evidence.
