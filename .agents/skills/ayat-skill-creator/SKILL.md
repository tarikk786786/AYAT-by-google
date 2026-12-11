---
name: ayat-skill-creator
description: Generate reusable, versioned SKILL.md modules with strict scope guards, validation commands, and isolated fixture tests.
domain: skills
version: 1
license: Apache-2.0
---

# ayat-skill-creator (v1)

## Activation Criteria
create skill, new skill, skill template, workflow capture

## Required Context
Needs repeating engineering pattern or missing domain capability.

## Permitted Operations
- write .agents/skills/<name>/SKILL.md
- create tests/spec.json
- register in SQLite

## Forbidden Operations
- overwrite v1 without snapshot
- create vague instructions without validation command

## Expected Target Files
- `.agents/skills/`

## Execution Instructions
Define slug, trigger keywords, permitted/forbidden boundaries, concrete execution steps, deterministic validation check, and write tests/spec.json.

## Validation Command
`python3 -c "import pathlib; assert pathlib.Path('.agents/skills').exists()"`

## Failure Recovery Procedure
Remove malformed skill draft before registration if frontmatter or spec validation fails.
