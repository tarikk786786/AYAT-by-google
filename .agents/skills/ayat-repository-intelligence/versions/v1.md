---
name: ayat-repository-intelligence
description: Continuously index AYAT source trees, API endpoints, database tables, dependencies, and duplicate implementations.
domain: architecture
version: 1
license: Apache-2.0
---

# ayat-repository-intelligence (v1)

## Activation Criteria
architecture map, scan repo, inventory, dependency graph

## Required Context
Full workspace root path.

## Permitted Operations
- read source AST
- inspect package.json
- upsert engineering_defects

## Forbidden Operations
- modify files during read-only scan
- follow symlink escapes outside root

## Expected Target Files
- `src/`
- `server.ts`
- `ayat_runtime/`
- `package.json`

## Execution Instructions
Walk frontend, gateway, and Python runtime trees, map routes and tables, run AST & local import checks, and flag incomplete or duplicated logic.

## Validation Command
`PYTHONPATH=ayat_runtime python3 -c "from ayat.evolve.architecture_map import ArchitectureBrain"`

## Failure Recovery Procedure
Skip unreadable binary artifacts gracefully and report partial scan warnings.
