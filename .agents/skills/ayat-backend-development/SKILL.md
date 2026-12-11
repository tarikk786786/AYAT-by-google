---
name: ayat-backend-development
description: Implement resilient Python 3.11+ services, JSON-RPC bridge handlers, and authenticated Express endpoints.
domain: backend
version: 1
license: Apache-2.0
---

# ayat-backend-development (v1)

## Activation Criteria
backend, api route, endpoint, daemon, json-rpc

## Required Context
bridge_cli.py, daemon.py, server.ts contracts.

## Permitted Operations
- edit ayat_runtime/
- edit server.ts
- add Python unit tests

## Forbidden Operations
- unauthenticated mutating endpoints
- shell=True injection

## Expected Target Files
- `server.ts`
- `ayat_runtime/daemon.py`
- `ayat_runtime/bridge_cli.py`

## Execution Instructions
Write typed Python service methods, expose via bridge_cli/daemon, wrap in Express with owner auth middleware, and test end-to-end.

## Validation Command
`PYTHONPATH=ayat_runtime npm run test:python`

## Failure Recovery Procedure
Rollback failed gateway route and preserve existing daemon process stability.
