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
| PR #21 Factory Prompt 9 | OPEN · CI SUCCESS · MERGEABLE | https://github.com/tarikk786786/AYAT-by-google/pull/21 — awaiting owner merge |
| PR #18 Portrait | OPEN · rebased onto `main` · continued | This branch updates #18 |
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
| 4 / 6 | Voice / barge-in | PARTIAL on main; hardware VERIFIED=false |
| 5 | Portrait + emotion | IMPLEMENTED on PR #18 branch (shared expression engine + honesty labels) |
| 7 | Hindsight | EVALUATED — Cloud rejected; OSS stub only |
| 8 | Discovery registry | MERGED earlier (PR #10) |
| 9 | App/Capability Factory | IMPLEMENTED in PR #21 (CI green); sandbox codegen runner still limited |
| 10–16 | Desktop / agents / ARTEX / SpecKit / security / perf / release | PLANNED — not claimed complete |

## Definition of done reminder

A feature is done only when connected to the Python runtime, tested, limitations disclosed, and available in a reviewable PR. Build success alone is not completion. Hardware claims require Windows host evidence.
