---
name: ayat-3d-engineering
description: Engineer AYAT VXE 3D orbital core with Three.js brushed gold gimbals, emerald crystal shader/material, and software-GL pacing.
domain: 3d
version: 1
license: Apache-2.0
---

# ayat-3d-engineering (v1)

## Activation Criteria
3d, three.js, webgl, vxe, orb, shader

## Required Context
VxeCore3D.tsx and VxeOrb.tsx.

## Permitted Operations
- edit VxeCore3D.tsx
- edit VxeOrb.tsx
- run headless WebGL verification

## Forbidden Operations
- per-frame Vector3 allocations
- unbounded shadow maps
- fake telemetry fallbacks

## Expected Target Files
- `src/components/VxeCore3D.tsx`
- `src/components/VxeOrb.tsx`

## Execution Instructions
Use single-mount Three.js scene synced via React refs, Three.MathUtils.damp transitions, isSoftwareGl detection, and clean geometry/material disposal.

## Validation Command
`npm run build && npm run lint`

## Failure Recovery Procedure
Fallback cleanly to 2D VxeOrb canvas telemetry mode when WebGL context is unavailable.
