---
name: ayat-test-automation
description: Write and execute deterministic Node unit tests, Python unittest suites, and multi-viewport Playwright browser checks.
domain: testing
version: 1
license: Apache-2.0
---

# ayat-test-automation (v1)

## Activation Criteria
test, unittest, playwright, verify, acceptance, qa

## Required Context
src/lib/ayatEngine.test.ts, ayat_runtime/tests/test_ayat_runtime.py.

## Permitted Operations
- run node --test
- run python unittest
- inspect live http://localhost:3000 via playwright-cli

## Forbidden Operations
- skip failing tests
- fake test assertions

## Expected Target Files
- `src/lib/ayatEngine.test.ts`
- `ayat_runtime/tests/test_ayat_runtime.py`

## Execution Instructions
Test every feature under real execution paths and check 1920x1080, 1440x900, 1280x800, and 390x844 layouts for overflow or console errors.

## Validation Command
`npm run test:unit && PYTHONPATH=ayat_runtime npm run test:python`

## Failure Recovery Procedure
Fail release candidate promotion cleanly on any non-zero exit or browser error.
