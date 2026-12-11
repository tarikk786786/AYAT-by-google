---
name: ayat-api-connector-development
description: Build honest official REST connectors (GitHub, Vercel, Sarvam, HuggingFace) with zero false-success fallbacks.
domain: connectors
version: 1
license: Apache-2.0
---

# ayat-api-connector-development (v1)

## Activation Criteria
connector, github api, vercel api, sarvam, oauth

## Required Context
server.ts, app.py, WorkspaceScreens.tsx.

## Permitted Operations
- implement official REST probes
- return explicit blocked_by_external_credentials when unset

## Forbidden Operations
- claim dispatched=True without HTTP confirmation
- hardcode credentials

## Expected Target Files
- `server.ts`
- `ayat_runtime/ayat/api/app.py`

## Execution Instructions
Verify environment credential presence server-side, redact exceptions, and report honest status codes.

## Validation Command
`npm run ayat:doctor`

## Failure Recovery Procedure
Open circuit breaker for degraded remote API and display exact error message.
