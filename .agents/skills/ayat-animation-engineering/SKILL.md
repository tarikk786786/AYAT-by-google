---
name: ayat-animation-engineering
description: Craft smooth hardware-accelerated Motion transitions respecting reduced-motion preferences and pointer targets.
domain: animation
version: 1
license: Apache-2.0
---

# ayat-animation-engineering (v1)

## Activation Criteria
animation, motion, transition, drawer, reduced motion

## Required Context
motion/react components and reducedMotion setting.

## Permitted Operations
- tune spring/cubic-bezier timings
- guard with reducedMotion

## Forbidden Operations
- infinite pulsing dots
- layout-thrashing width/height loops

## Expected Target Files
- `src/components/CopilotDrawer.tsx`
- `src/App.tsx`

## Execution Instructions
Animate transform and opacity only, cap drawer transitions under 240ms, and provide zero-duration fallback when reducedMotion is active.

## Validation Command
`npm run lint`

## Failure Recovery Procedure
Disable non-essential transforms when FPS drops under 30.
