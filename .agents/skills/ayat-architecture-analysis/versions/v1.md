---
name: ayat-architecture-analysis
description: Enforce single-authority boundaries between React SPA, Express Gateway, and Python SQLite runtime.
domain: architecture
version: 1
license: Apache-2.0
---

# ayat-architecture-analysis (v1)

## Activation Criteria
architecture, boundary, single authority, ownership

## Required Context
Repository layout and API contract docs.

## Permitted Operations
- audit route delegation
- flag duplicate state stores

## Forbidden Operations
- split SQLite authority across duplicate Node/Python writers

## Expected Target Files
- `server.ts`
- `ayat_runtime/daemon.py`
- `ayat_runtime/ayat/api/app.py`

## Execution Instructions
Verify stateful persistence routes cleanly through Node gateway -> Python daemon -> SQLite WAL.

## Validation Command
`npm run ayat:doctor`

## Failure Recovery Procedure
Open defect record if unauthenticated or duplicate persistence paths are detected.
