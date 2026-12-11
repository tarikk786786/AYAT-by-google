---
name: ayat-database-engineering
description: Maintain SQLite WAL schema migrations, pre-migration backups, Unicode61 FTS5 indexing, and PRAGMA integrity checks.
domain: database
version: 1
license: Apache-2.0
---

# ayat-database-engineering (v1)

## Activation Criteria
sqlite, migration, fts5, schema, backup, database

## Required Context
ayat_runtime/ayat/db/database.py, ayat/ops/backup_update.py.

## Permitted Operations
- append forward versioned migrations
- create pre-migration backups
- run integrity checks

## Forbidden Operations
- destructive DROP TABLE on user tables
- store unredacted API secrets in memories

## Expected Target Files
- `ayat_runtime/ayat/db/database.py`
- `ayat_runtime/ayat/ops/backup_update.py`

## Execution Instructions
Always increment MIGRATIONS monotonically, copy a .bak backup before schema change, and verify Unicode61 Arabic/Urdu tokenization.

## Validation Command
`PYTHONPATH=ayat_runtime npm run test:python`

## Failure Recovery Procedure
Restore pre-migration .bak snapshot if migration transaction raises.
