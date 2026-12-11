---
name: ayat-self-coding
description: Safely plan, patch, compile, and verify AYAT modules inside isolated staging worktrees without disrupting active user sessions.
domain: self-engineering
version: 1
license: Apache-2.0
---

# ayat-self-coding (v1)

## Activation Criteria
self-code, patch, implement feature, module, refactor

## Required Context
Needs architecture map, target file paths, owner autonomy level, and test harness.

## Permitted Operations
- read workspace files
- edit staging worktree
- run syntax & unit tests

## Forbidden Operations
- disable auth
- commit secrets
- bypass failing tests
- use paid APIs

## Expected Target Files
- `ayat_runtime/`
- `src/`
- `server.ts`

## Execution Instructions
Inspect architecture map and open defects first, claim file locks, stage changes inside an isolated worktree, verify pre/post metrics, and attach a rollback snapshot.

## Validation Command
`PYTHONPATH=ayat_runtime python3 -m unittest discover -s ayat_runtime/tests`

## Failure Recovery Procedure
Restore exact pre-patch SHA-256 snapshot and record unsuccessful diff in engineering_lessons.
