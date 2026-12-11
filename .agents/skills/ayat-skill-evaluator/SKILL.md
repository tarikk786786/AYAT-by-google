---
name: ayat-skill-evaluator
description: Benchmark skills against isolated task fixtures and compute real pass-rate and latency telemetry.
domain: skills
version: 1
license: Apache-2.0
---

# ayat-skill-evaluator (v1)

## Activation Criteria
evaluate skill, benchmark skill, test skill, pass rate

## Required Context
Requires existing .agents/skills/<name>/SKILL.md and tests/spec.json.

## Permitted Operations
- read skill files
- execute deterministic spec assertions
- update pass_rate

## Forbidden Operations
- fabricate 100% score
- execute arbitrary network shells

## Expected Target Files
- `.agents/skills/`

## Execution Instructions
Parse SKILL.md sections, verify workspace assumptions in tests/spec.json, measure execution duration, and persist pass_rate and run_count in SQLite.

## Validation Command
`PYTHONPATH=ayat_runtime python3 -c "from ayat.evolve.skill_engine import SkillCreationEngine"`

## Failure Recovery Procedure
Mark skill degraded if evaluation drops below 0.70 threshold.
