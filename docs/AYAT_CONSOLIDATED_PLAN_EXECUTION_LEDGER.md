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
| 5 | Portrait + emotion | IMPLEMENTED on PR #18 branch (portrait, VXE 2D, VXE 3D, compact) |
| 7 | Hindsight | EVALUATED — Cloud rejected; OSS stub only |
| 8 | Discovery registry | MERGED earlier (PR #10) |
| 9 | App/Capability Factory | INTEGRATED — Studio UI + gateway + isolated artifact prep; generated-code runner still disabled |
| 10–16 | Desktop / agents / ARTEX / SpecKit / security / perf / release | PARTIAL — existing PyInstaller/PySide6 packaging retained; Tauri not added |

## 2026-12-12 verification evidence

- Typecheck, 17 frontend unit tests, 42 Python tests, and production build passed on this Windows host.
- `/api/health` reported Mode A local runtime with the Python daemon healthy.
- Desktop Voice Lab and Capability Factory showed `Local host` / `Host live`. Factory proposals stayed execution-disabled.
- Faster-Whisper transcribed a local WAV fixture through `/api/voice/transcribe`. Piper synthesis returned `not_configured`.
- Voice Lab used local STT and labelled browser speech fallback because Piper was not ready.
- Microphone capture opened, but captured speech was not recognized. Hardware listen/speak remains unverified.
- Conversation previously reached the Python brain and failed because no local Ollama model was loaded. Local-only mode did not fall back to cloud keys.
- A later mobile browser pass hit gateway HTTP 429 and correctly showed preview/disconnected instead of a fake live host.
- `windowsHardwareVerified` stays false. Detecting Windows is not treated as hardware acceptance.

## Definition of done reminder

A feature is done only when connected to the Python runtime, tested, limitations disclosed, and available in a reviewable PR. Build success alone is not completion. Hardware claims require Windows host evidence.
