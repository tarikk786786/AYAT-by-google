---
name: ayat-security-review
description: Audit Bearer auth guards, scrypt passcodes, path confinement, secret redaction, SSRF blocks, and input validation.
domain: security
version: 1
license: Apache-2.0
---

# ayat-security-review (v1)

## Activation Criteria
security, audit, auth, token, ssrf, traversal, vulnerability

## Required Context
server.ts, permissions.py, ayatClient.ts, evolution_engine.py.

## Permitted Operations
- verify requireOwnerAuthIfEnabled coverage
- check path.resolve confinement
- scan for secret patterns

## Forbidden Operations
- localStorage bearer tokens
- shell=True with user data
- allow private IP redirects

## Expected Target Files
- `server.ts`
- `ayat_runtime/ayat/security/permissions.py`
- `src/lib/ayatClient.ts`

## Execution Instructions
Confirm every mutating route enforces owner auth when enabled, paths resolve strictly inside workspace/worktree roots, and secrets stay redacted.

## Validation Command
`npm run test:unit && PYTHONPATH=ayat_runtime npm run test:python`

## Failure Recovery Procedure
Block release candidate promotion immediately if any security gate fails.
