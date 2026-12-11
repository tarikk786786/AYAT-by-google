---
name: ayat-technology-discovery
description: Scout Hacker News Algolia and open benchmarks for zero-cost local AI, WebGL, and voice tools.
domain: research
version: 1
license: Apache-2.0
---

# ayat-technology-discovery (v1)

## Activation Criteria
discover, technology radar, scout, benchmark comparison

## Required Context
Current hardware tier and runtime dependencies.

## Permitted Operations
- query free Algolia/GitHub endpoints
- score against AYAT criteria

## Forbidden Operations
- install paid SaaS tools
- auto-upgrade production deps without staging

## Expected Target Files
- `ayat_runtime/ayat/brain/research_discovery.py`

## Execution Instructions
Cross-check technical discussions against hardware compatibility and license freedom before recommending experiments.

## Validation Command
`PYTHONPATH=ayat_runtime python3 -m unittest ayat_runtime/tests/test_ayat_runtime.py`

## Failure Recovery Procedure
Defer unverified candidates to manual review queue.
