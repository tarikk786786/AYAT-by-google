---
name: ayat-ui-ux-design
description: Enforce AYAT Emerald (#103B36), Champagne Gold (#C5A46D), Warm Ivory (#F7F2E7), and Charcoal (#171A1E) luxury editorial discipline.
domain: ui-ux
version: 1
license: Apache-2.0
---

# ayat-ui-ux-design (v1)

## Activation Criteria
design system, ui, ux, palette, typography, pill removal

## Required Context
index.html, src/index.css, Primitives.tsx.

## Permitted Operations
- update CSS design tokens
- refine layout hierarchy

## Forbidden Operations
- pill badge spam
- neon cyan/purple slop
- pulsing decorative dots

## Expected Target Files
- `index.html`
- `src/index.css`
- `src/components/ui/Primitives.tsx`

## Execution Instructions
Apply Cormorant Garamond headings, Plus Jakarta Sans UI, JetBrains Mono telemetry, zero static pills, and balanced viewport density across desktop & mobile.

## Validation Command
`npm run build`

## Failure Recovery Procedure
Restore prior stylesheet tokens if contrast drops below WCAG AA.
