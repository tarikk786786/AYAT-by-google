---
name: ayat-skill-evolution
description: Refine low-performing or stale skills into v2+ while archiving v1 snapshots and guarding against score regressions.
domain: skills
version: 1
license: Apache-2.0
---

# ayat-skill-evolution (v1)

## Activation Criteria
evolve skill, upgrade skill, v2, improve skill, retire skill

## Required Context
Needs evaluation history and verified lessons from engineering runs.

## Permitted Operations
- archive versions/vN.md
- write improved SKILL.md
- compare vN vs vN+1

## Forbidden Operations
- delete previous version history
- promote worse version

## Expected Target Files
- `.agents/skills/`

## Execution Instructions
Copy current SKILL.md into versions/vN.md, incorporate empirical lesson heuristics into vN+1, run evaluator, and auto-revert if pass_rate regresses.

## Validation Command
`PYTHONPATH=ayat_runtime python3 -c "from ayat.evolve.skill_engine import SkillCreationEngine"`

## Failure Recovery Procedure
Restore versions/vN.md verbatim if benchmark does not improve.
