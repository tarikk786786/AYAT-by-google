---
name: ayat-regression-recovery
description: Execute verified 1-click SHA-256 snapshot rollback, restore SQLite backups, and synthesize durable engineering lessons.
domain: recovery
version: 1
license: Apache-2.0
---

# ayat-regression-recovery (v1)

## Activation Criteria
rollback, revert, restore, regression recovery, lesson

## Required Context
rollback_snapshot_path, worktrees, engineering_lessons.

## Permitted Operations
- restore exact SHA-256 snapshot
- mark release candidate rolled_back
- write engineering_lessons

## Forbidden Operations
- partial unchecked file overwrites

## Expected Target Files
- `ayat_runtime/ayat/evolve/evolution_engine.py`

## Execution Instructions
Verify snapshot checksums before and after restore, update run and release status to rolled_back, and log root-cause lesson.

## Validation Command
`PYTHONPATH=ayat_runtime npm run test:python`

## Failure Recovery Procedure
Restore SQLite backup snapshot if filesystem and DB states diverge.
