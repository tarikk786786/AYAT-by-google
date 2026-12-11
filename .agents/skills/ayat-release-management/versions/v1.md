---
name: ayat-release-management
description: Stage verified release candidates with changelog evidence, test pass rates, and verified 1-click rollback packages.
domain: release
version: 1
license: Apache-2.0
---

# ayat-release-management (v1)

## Activation Criteria
release, stage, changelog, release candidate, promote

## Required Context
release_candidates table, engineering_runs snapshots.

## Permitted Operations
- create release_candidates row
- package SHA-256 rollback snapshot

## Forbidden Operations
- promote untested builds
- delete rollback archives prematurely

## Expected Target Files
- `ayat_runtime/ayat/evolve/evolution_engine.py`

## Execution Instructions
Record build status, test pass rate, modified files summary, and verified rollback manifest before staging any release candidate.

## Validation Command
`npm run build && npm run test:unit`

## Failure Recovery Procedure
Trigger verified rollback snapshot restore cleanly on post-stage regression.
