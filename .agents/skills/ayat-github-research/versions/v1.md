---
name: ayat-github-research
description: Query official free GitHub REST search APIs to evaluate permissive open-source agent, voice, and UI patterns.
domain: research
version: 1
license: Apache-2.0
---

# ayat-github-research (v1)

## Activation Criteria
github, open source, repo research, discover repo

## Required Context
Topic query and SPDX permissive license allowlist.

## Permitted Operations
- read public GitHub API metadata
- verify SPDX license

## Forbidden Operations
- ingest proprietary/GPL-incompatible paid SDKs
- leak GITHUB_TOKEN

## Expected Target Files
- `ayat_runtime/ayat/brain/research_discovery.py`

## Execution Instructions
Search GitHub with permissive license filtering (MIT/Apache-2.0/BSD/ISC), rank by stars and freshness, and store review cards in SQLite.

## Validation Command
`PYTHONPATH=ayat_runtime python3 -m unittest ayat_runtime/tests/test_ayat_runtime.py`

## Failure Recovery Procedure
Fallback cleanly when rate-limited or offline and surface honest status.
