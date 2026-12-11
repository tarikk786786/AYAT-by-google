---
name: ayat-performance-optimization
description: Benchmark cold boot, bundle size, SQLite query timing, WebGL FPS stability, and memory overhead.
domain: performance
version: 1
license: Apache-2.0
---

# ayat-performance-optimization (v1)

## Activation Criteria
performance, benchmark, latency, fps, optimize, bundle

## Required Context
Vite chunks, Three.js frame times, Python daemon startup.

## Permitted Operations
- measure pre/post runtime ms
- eliminate per-frame allocations
- tune FTS queries

## Forbidden Operations
- sacrifice correctness or error checks for speed

## Expected Target Files
- `src/components/VxeCore3D.tsx`
- `vite.config.ts`

## Execution Instructions
Measure baseline latency/FPS before patching, optimize only proven bottlenecks, and verify delta improvement.

## Validation Command
`npm run build`

## Failure Recovery Procedure
Revert micro-optimization if post-benchmark shows higher variance or broken visuals.
