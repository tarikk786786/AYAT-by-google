---
name: ayat-self-repair
description: Diagnose failing builds, Python tracebacks, TypeScript errors, or runtime disconnects and apply minimal verified fixes.
domain: self-engineering
version: 1
license: Apache-2.0
---

# ayat-self-repair (v1)

## Activation Criteria
repair, fix bug, traceback, broken, error recovery, regression

## Required Context
Needs failing stderr/stack trace, recent audit events, and defect record.

## Permitted Operations
- parse AST/logs
- run isolated reproduction
- apply targeted patch

## Forbidden Operations
- delete user tests
- silence exceptions
- hardcode fake success

## Expected Target Files
- `ayat_runtime/tests/`
- `src/`
- `server.ts`

## Execution Instructions
Reproduce the failure deterministically first, isolate root cause, apply smallest surgical fix in worktree, and verify both failing case and full regression suite.

## Validation Command
`npm run test:unit && PYTHONPATH=ayat_runtime python3 -m unittest discover -s ayat_runtime/tests`

## Failure Recovery Procedure
Rollback candidate patch and escalate defect severity if two repair passes fail.
