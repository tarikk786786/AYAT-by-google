# Hindsight Memory Evaluation (Prompt 7)

**Date:** 2026-12-12  
**Decision:** **Do not integrate Hindsight Cloud.** Keep AYAT `MemoryService` canonical. Optional OSS self-host remains `PROPOSED` only.

## Sources checked

- https://docs.hindsight.ai/ — Cloud (paid credits), Inference (paid), Enterprise, and Open Source (MIT self-host)
- https://github.com/hindsightai/hindsight — upstream project pointer

## Cost / license gate (AYAT free-first)

| Offering | Cost class | Allowed under AYAT default? |
|---|---|---|
| Hindsight Cloud | Paid credits | **No** |
| Hindsight Inference | Paid credits | **No** |
| Hindsight Enterprise | Commercial | **No** without explicit owner approval |
| Open-source self-host | MIT (claimed) | **Maybe later** after license artifact, retention, bank isolation, and local resource proof |

## Architecture rule

- One canonical memory authority: `ayat_runtime/ayat/memory/service.py`
- Adapter stub: `ayat_runtime/ayat/memory/hindsight_adapter.py`
- Adapter defaults: `enabled=false`, retain/recall/reflect all return `disabled`
- No automatic package install, no secrets to Hindsight, no second truth store

## Next proof required before any enablement

1. Confirm OSS release tarball/license and transitive deps.
2. Local docker/compose or bare install on Windows/Linux with resource measurements (8 GB target).
3. Bank isolation, deletion/export, and retention tests.
4. Adapter contract tests that prove AYAT remains authoritative on conflict.
5. Owner written approval to leave local-only mode for that integration.

## Status

`EVALUATED` · `NOT_INTEGRATED` · `NOT_VERIFIED`
