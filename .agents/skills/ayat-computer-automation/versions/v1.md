---
name: ayat-computer-automation
description: Manage Windows PyWinAuto / Playwright automation gates with HMAC approvals and emergency stop control.
domain: automation
version: 1
license: Apache-2.0
---

# ayat-computer-automation (v1)

## Activation Criteria
computer use, desktop, playwright, browser automation, emergency stop

## Required Context
ayat/automation/computer_use.py, NewFeatureScreens.tsx.

## Permitted Operations
- queue persisted SQLite tasks
- check emergency_stop lock
- require approval tokens

## Forbidden Operations
- execute unapproved desktop writes
- bypass emergency stop
- keep client-only stub queues

## Expected Target Files
- `ayat_runtime/ayat/automation/computer_use.py`
- `src/screens/NewFeatureScreens.tsx`

## Execution Instructions
Route every queued browser or desktop action through SQLite task persistence and HMAC permission verification.

## Validation Command
`PYTHONPATH=ayat_runtime npm run test:python`

## Failure Recovery Procedure
Engage computer_control.emergency_stop() immediately on safety violation.
